package auth

import (
	"crypto/hmac"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"net/http"
	"net/url"
	"os"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	MaxClockSkewSeconds = 60
	MinSecretLength     = 32
	ReplayWindow        = 120 * time.Second
	MaxReplayEntries    = 100000
	EmptyBodySHA256     = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
)

var (
	ErrWeakOrMissingSecret = errors.New("ANALYTICS_GO_SECRET ou ANALYTICS_GO_KEYS ausente ou abaixo do padrão mínimo de segurança (mínimo 32 caracteres com alta entropia)")
)

var forbiddenDefaultSecrets = map[string]bool{
	"adtis-go-internal-dev-secret": true,
	"dev-secret":                   true,
	"changeme":                     true,
	"secret":                       true,
}

// Identity representa o contexto institucional e de serviço validado por assinatura HMAC v2.
type Identity struct {
	ServiceID    string
	ActorID      string
	Context      string
	Capabilities []string
	KeyID        string
	RequestID    string
	AuthVersion  string
}

func (id Identity) HasCap(capName string) bool {
	for _, c := range id.Capabilities {
		if c == capName {
			return true
		}
	}
	return false
}

// AuthResult detalha código de erro seguro sem vazar segredos.
type AuthResult struct {
	Identity Identity
	OK       bool
	Status   int
	Code     string
}

// Config parametriza chaves rotacionáveis, serviços permitidos e janela anti-replay.
type Config struct {
	Keys            map[string]string
	AllowedServices []string
	AllowLegacyV1   bool
}

// Verifier valida assinaturas HMAC canônicas Node <-> Go, anti-replay, revogação e escopo.
type Verifier struct {
	keys            map[string][]byte
	allowedServices map[string]bool
	allowLegacyV1   bool

	mu             sync.RWMutex
	revokedActors  map[string]time.Time
	revokedService map[string]time.Time

	replayMu sync.Mutex
	replay   map[string]time.Time
}

func ValidateSecretEntropy(secret string) error {
	s := strings.TrimSpace(secret)
	if len(s) < MinSecretLength {
		return ErrWeakOrMissingSecret
	}
	if forbiddenDefaultSecrets[strings.ToLower(s)] {
		return ErrWeakOrMissingSecret
	}
	uniq := make(map[rune]struct{}, 16)
	for _, r := range s {
		uniq[r] = struct{}{}
	}
	if len(uniq) < 8 {
		return ErrWeakOrMissingSecret
	}
	return nil
}

func NewVerifierFromEnv() (*Verifier, error) {
	keys := make(map[string]string)
	if rawKeys := strings.TrimSpace(os.Getenv("ANALYTICS_GO_KEYS")); rawKeys != "" {
		for _, pair := range strings.Split(rawKeys, ",") {
			part := strings.SplitN(strings.TrimSpace(pair), ":", 2)
			if len(part) == 2 && strings.TrimSpace(part[0]) != "" && strings.TrimSpace(part[1]) != "" {
				keys[strings.TrimSpace(part[0])] = strings.TrimSpace(part[1])
			}
		}
	}
	if single := strings.TrimSpace(os.Getenv("ANALYTICS_GO_SECRET")); single != "" {
		if _, exists := keys["default"]; !exists {
			keys["default"] = single
		}
	}

	rawServices := strings.TrimSpace(os.Getenv("ANALYTICS_GO_ALLOWED_SERVICES"))
	if rawServices == "" {
		rawServices = "adtis-node-core,adtis-bench"
	}
	allowed := strings.Split(rawServices, ",")
	allowLegacy := os.Getenv("ANALYTICS_GO_ALLOW_LEGACY_V1") == "1"

	return NewVerifier(Config{
		Keys:            keys,
		AllowedServices: allowed,
		AllowLegacyV1:   allowLegacy,
	})
}

func NewVerifier(cfg Config) (*Verifier, error) {
	if len(cfg.Keys) == 0 {
		return nil, ErrWeakOrMissingSecret
	}
	parsedKeys := make(map[string][]byte, len(cfg.Keys))
	for kid, rawSec := range cfg.Keys {
		cleanKid := strings.TrimSpace(kid)
		if cleanKid == "" {
			continue
		}
		if err := ValidateSecretEntropy(rawSec); err != nil {
			return nil, err
		}
		parsedKeys[cleanKid] = []byte(strings.TrimSpace(rawSec))
	}
	if len(parsedKeys) == 0 {
		return nil, ErrWeakOrMissingSecret
	}

	allowed := make(map[string]bool)
	if len(cfg.AllowedServices) == 0 {
		allowed["adtis-node-core"] = true
		allowed["adtis-bench"] = true
	} else {
		for _, svc := range cfg.AllowedServices {
			if c := strings.TrimSpace(svc); c != "" {
				allowed[c] = true
			}
		}
	}

	return &Verifier{
		keys:            parsedKeys,
		allowedServices: allowed,
		allowLegacyV1:   cfg.AllowLegacyV1,
		revokedActors:   make(map[string]time.Time),
		revokedService:  make(map[string]time.Time),
		replay:          make(map[string]time.Time),
	}, nil
}

// NormalizeQuery ordena deterministicamente chaves e valores da query string para assinatura canônica idêntica entre Node e Go.
func NormalizeQuery(rawQuery string) string {
	if strings.TrimSpace(rawQuery) == "" {
		return ""
	}
	vals, err := url.ParseQuery(rawQuery)
	if err != nil {
		return rawQuery
	}
	for k, list := range vals {
		if len(list) > 1 {
			cp := append([]string(nil), list...)
			sort.Strings(cp)
			vals[k] = cp
		}
	}
	return vals.Encode()
}

// NormalizeCaps ordena e deduplica capacidades para assinatura canônica.
func NormalizeCaps(capsRaw string) (string, []string) {
	if strings.TrimSpace(capsRaw) == "" {
		return "", nil
	}
	seen := make(map[string]bool)
	var out []string
	for _, c := range strings.Split(capsRaw, ",") {
		t := strings.TrimSpace(c)
		if t != "" && !seen[t] {
			seen[t] = true
			out = append(out, t)
		}
	}
	sort.Strings(out)
	return strings.Join(out, ","), out
}

func BodySHA256Hex(body []byte) string {
	if len(body) == 0 {
		return EmptyBodySHA256
	}
	sum := sha256.Sum256(body)
	return hex.EncodeToString(sum[:])
}

// CanonicalV2String gera a representação canônica única entre Node.js e Go.
func CanonicalV2String(method, urlPath, rawQuery, ts, serviceID, requestID, actor, ctx, sortedCaps, bodySha string) string {
	normQuery := NormalizeQuery(rawQuery)
	return strings.Join([]string{
		"v2",
		strings.ToUpper(strings.TrimSpace(method)),
		urlPath,
		normQuery,
		strings.TrimSpace(ts),
		strings.TrimSpace(serviceID),
		strings.TrimSpace(requestID),
		strings.TrimSpace(actor),
		strings.TrimSpace(ctx),
		sortedCaps,
		strings.ToLower(strings.TrimSpace(bodySha)),
	}, "\n")
}

// SignV2 calcula a assinatura HMAC-SHA256 v2.
func SignV2(secret, method, urlPath, rawQuery, ts, serviceID, requestID, actor, ctx, capsCSV, bodySha string) string {
	sortedCaps, _ := NormalizeCaps(capsCSV)
	canonical := CanonicalV2String(method, urlPath, rawQuery, ts, serviceID, requestID, actor, ctx, sortedCaps, bodySha)
	mac := hmac.New(sha256.New, []byte(secret))
	_, _ = mac.Write([]byte(canonical))
	return hex.EncodeToString(mac.Sum(nil))
}

func (v *Verifier) VerifyRequest(r *http.Request) (Identity, bool) {
	res := v.VerifyRequestWithBody(r, nil)
	return res.Identity, res.OK
}

func (v *Verifier) VerifyRequestWithBody(r *http.Request, rawBody []byte) AuthResult {
	version := strings.TrimSpace(r.Header.Get("X-ADTIS-Auth-Version"))
	if version == "" {
		if v.allowLegacyV1 {
			return v.verifyLegacyV1(r)
		}
		return AuthResult{Status: http.StatusUnauthorized, Code: "AUTH_VERSION_REQUIRED"}
	}
	if version != "v2" {
		return AuthResult{Status: http.StatusUnauthorized, Code: "UNSUPPORTED_AUTH_VERSION"}
	}

	keyID := strings.TrimSpace(r.Header.Get("X-ADTIS-Key-Id"))
	if keyID == "" {
		keyID = "default"
	}
	secretKey, keyExists := v.keys[keyID]
	if !keyExists {
		return AuthResult{Status: http.StatusUnauthorized, Code: "UNKNOWN_KEY_ID"}
	}

	tsStr := strings.TrimSpace(r.Header.Get("X-ADTIS-Internal-Ts"))
	sigHex := strings.TrimSpace(r.Header.Get("X-ADTIS-Internal-Sig"))
	serviceID := strings.TrimSpace(r.Header.Get("X-ADTIS-Service"))
	reqID := strings.TrimSpace(r.Header.Get("X-ADTIS-Request-Id"))
	actor := strings.TrimSpace(r.Header.Get("X-ADTIS-Actor"))
	ctx := strings.TrimSpace(r.Header.Get("X-ADTIS-Context"))
	capsHeader := strings.TrimSpace(r.Header.Get("X-ADTIS-Caps"))
	bodyShaHeader := strings.ToLower(strings.TrimSpace(r.Header.Get("X-ADTIS-Body-Sha256")))

	if tsStr == "" || sigHex == "" || serviceID == "" || reqID == "" || actor == "" || bodyShaHeader == "" {
		return AuthResult{Status: http.StatusUnauthorized, Code: "MISSING_AUTH_HEADERS"}
	}
	if len(reqID) < 8 || len(reqID) > 128 {
		return AuthResult{Status: http.StatusUnauthorized, Code: "INVALID_REQUEST_ID"}
	}
	if !v.allowedServices[serviceID] {
		return AuthResult{Status: http.StatusUnauthorized, Code: "UNTRUSTED_SERVICE"}
	}
	if v.IsServiceRevoked(serviceID) {
		return AuthResult{Status: http.StatusUnauthorized, Code: "SERVICE_REVOKED"}
	}
	if v.IsRevoked(actor) {
		return AuthResult{Status: http.StatusUnauthorized, Code: "ACTOR_REVOKED"}
	}
	if ctx != "INTERNAL" && ctx != "ENTERPRISE" {
		return AuthResult{Status: http.StatusUnauthorized, Code: "INVALID_CONTEXT"}
	}

	tsSec, err := strconv.ParseInt(tsStr, 10, 64)
	if err != nil {
		return AuthResult{Status: http.StatusUnauthorized, Code: "INVALID_TIMESTAMP"}
	}
	nowSec := time.Now().Unix()
	if nowSec-tsSec > MaxClockSkewSeconds || tsSec-nowSec > MaxClockSkewSeconds {
		return AuthResult{Status: http.StatusUnauthorized, Code: "TIMESTAMP_EXPIRED"}
	}

	actualBodySha := BodySHA256Hex(rawBody)
	if len(bodyShaHeader) != 64 || subtle.ConstantTimeCompare([]byte(actualBodySha), []byte(bodyShaHeader)) != 1 {
		return AuthResult{Status: http.StatusUnauthorized, Code: "BODY_DIGEST_MISMATCH"}
	}

	sigBytes, err := hex.DecodeString(sigHex)
	if err != nil || len(sigBytes) != sha256.Size {
		return AuthResult{Status: http.StatusUnauthorized, Code: "INVALID_SIGNATURE_FORMAT"}
	}

	sortedCaps, capsSlice := NormalizeCaps(capsHeader)
	canonical := CanonicalV2String(
		r.Method,
		r.URL.Path,
		r.URL.RawQuery,
		tsStr,
		serviceID,
		reqID,
		actor,
		ctx,
		sortedCaps,
		actualBodySha,
	)
	mac := hmac.New(sha256.New, secretKey)
	_, _ = mac.Write([]byte(canonical))
	expected := mac.Sum(nil)

	if !hmac.Equal(sigBytes, expected) {
		return AuthResult{Status: http.StatusUnauthorized, Code: "INVALID_SIGNATURE"}
	}

	if !v.consumeReplayToken(serviceID + ":" + reqID) {
		return AuthResult{Status: http.StatusUnauthorized, Code: "REPLAY_DETECTED"}
	}

	return AuthResult{
		OK:     true,
		Status: http.StatusOK,
		Identity: Identity{
			ServiceID:    serviceID,
			ActorID:      actor,
			Context:      ctx,
			Capabilities: capsSlice,
			KeyID:        keyID,
			RequestID:    reqID,
			AuthVersion:  "v2",
		},
	}
}

func (v *Verifier) verifyLegacyV1(r *http.Request) AuthResult {
	secretKey, ok := v.keys["default"]
	if !ok {
		for _, k := range v.keys {
			secretKey = k
			break
		}
	}
	tsStr := strings.TrimSpace(r.Header.Get("X-ADTIS-Internal-Ts"))
	sigHex := strings.TrimSpace(r.Header.Get("X-ADTIS-Internal-Sig"))
	actor := strings.TrimSpace(r.Header.Get("X-ADTIS-Actor"))
	ctx := strings.TrimSpace(r.Header.Get("X-ADTIS-Context"))
	capsRaw := strings.TrimSpace(r.Header.Get("X-ADTIS-Caps"))

	if tsStr == "" || sigHex == "" || actor == "" {
		return AuthResult{Status: http.StatusUnauthorized, Code: "MISSING_AUTH_HEADERS"}
	}
	tsSec, err := strconv.ParseInt(tsStr, 10, 64)
	if err != nil {
		return AuthResult{Status: http.StatusUnauthorized, Code: "INVALID_TIMESTAMP"}
	}
	nowSec := time.Now().Unix()
	if nowSec-tsSec > MaxClockSkewSeconds || tsSec-nowSec > MaxClockSkewSeconds {
		return AuthResult{Status: http.StatusUnauthorized, Code: "TIMESTAMP_EXPIRED"}
	}
	sigBytes, err := hex.DecodeString(sigHex)
	if err != nil || len(sigBytes) != sha256.Size {
		return AuthResult{Status: http.StatusUnauthorized, Code: "INVALID_SIGNATURE_FORMAT"}
	}
	canonical := strings.ToUpper(r.Method) + "\n" + r.URL.Path + "\n" + tsStr + "\n" + actor + "\n" + ctx + "\n" + capsRaw
	mac := hmac.New(sha256.New, secretKey)
	_, _ = mac.Write([]byte(canonical))
	if !hmac.Equal(sigBytes, mac.Sum(nil)) {
		return AuthResult{Status: http.StatusUnauthorized, Code: "INVALID_SIGNATURE"}
	}
	if v.IsRevoked(actor) {
		return AuthResult{Status: http.StatusUnauthorized, Code: "ACTOR_REVOKED"}
	}
	_, capsSlice := NormalizeCaps(capsRaw)
	return AuthResult{
		OK:     true,
		Status: http.StatusOK,
		Identity: Identity{
			ServiceID:    "legacy-v1",
			ActorID:      actor,
			Context:      ctx,
			Capabilities: capsSlice,
			KeyID:        "default",
			AuthVersion:  "v1",
		},
	}
}

func (v *Verifier) consumeReplayToken(replayKey string) bool {
	now := time.Now()
	v.replayMu.Lock()
	defer v.replayMu.Unlock()

	if exp, exists := v.replay[replayKey]; exists && now.Before(exp) {
		return false
	}
	if len(v.replay) >= MaxReplayEntries {
		for k, exp := range v.replay {
			if now.After(exp) {
				delete(v.replay, k)
			}
		}
		if len(v.replay) >= MaxReplayEntries {
			removed := 0
			for k := range v.replay {
				delete(v.replay, k)
				removed++
				if removed >= 20000 {
					break
				}
			}
		}
	}
	v.replay[replayKey] = now.Add(ReplayWindow)
	return true
}

func (v *Verifier) Revoke(actorID string, ttl time.Duration) {
	v.revokeEntry(v.revokedActors, actorID, ttl)
}

func (v *Verifier) RevokeService(serviceID string, ttl time.Duration) {
	v.revokeEntry(v.revokedService, serviceID, ttl)
}

func (v *Verifier) revokeEntry(target map[string]time.Time, key string, ttl time.Duration) {
	clean := strings.TrimSpace(key)
	if clean == "" {
		return
	}
	if ttl <= 0 {
		ttl = 15 * time.Minute
	}
	v.mu.Lock()
	defer v.mu.Unlock()
	if len(target) > 10000 {
		now := time.Now()
		for k, exp := range target {
			if exp.Before(now) {
				delete(target, k)
			}
		}
	}
	target[clean] = time.Now().Add(ttl)
}

func (v *Verifier) IsRevoked(actorID string) bool {
	return v.isEntryRevoked(v.revokedActors, actorID)
}

func (v *Verifier) IsServiceRevoked(serviceID string) bool {
	return v.isEntryRevoked(v.revokedService, serviceID)
}

func (v *Verifier) isEntryRevoked(target map[string]time.Time, key string) bool {
	clean := strings.TrimSpace(key)
	if clean == "" {
		return false
	}
	v.mu.RLock()
	exp, ok := target[clean]
	v.mu.RUnlock()
	if !ok {
		return false
	}
	if time.Now().After(exp) {
		v.mu.Lock()
		delete(target, clean)
		v.mu.Unlock()
		return false
	}
	return true
}
