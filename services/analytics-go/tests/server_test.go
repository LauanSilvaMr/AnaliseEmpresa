package tests

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"adtis-v4/services/analytics-go/internal/api"
	"adtis-v4/services/analytics-go/internal/auth"
	"adtis-v4/services/analytics-go/internal/events"
	"adtis-v4/services/analytics-go/internal/ingest"
	"adtis-v4/services/analytics-go/internal/metrics"
	"adtis-v4/services/analytics-go/internal/realtime"
	"adtis-v4/services/analytics-go/internal/storage"
	"adtis-v4/services/analytics-go/internal/workers"
)

const testStrongSecret = "9b2f7e4c1d8a5063f9e2b1c4d7a8e0f19b2f7e4c1d8a5063f9e2b1c4d7a8e0f1"

var reqSeq atomic.Uint64

func signedV2Request(method, targetURL, actor, ctx, caps string, body []byte) *http.Request {
	return signedV2WithOptions(testStrongSecret, "default", "adtis-node-core", method, targetURL, actor, ctx, caps, body, fmt.Sprintf("req-%d-%d", time.Now().UnixNano(), reqSeq.Add(1)), time.Now().Unix())
}

func signedV2WithOptions(secret, keyID, serviceID, method, targetURL, actor, ctx, caps string, body []byte, reqID string, tsSec int64) *http.Request {
	req, _ := http.NewRequest(method, targetURL, bytes.NewReader(body))
	if len(body) > 0 {
		req.Header.Set("Content-Type", "application/json")
	}
	ts := strconv.FormatInt(tsSec, 10)
	bodySha := auth.BodySHA256Hex(body)
	sortedCaps, _ := auth.NormalizeCaps(caps)
	sig := auth.SignV2(secret, method, req.URL.Path, req.URL.RawQuery, ts, serviceID, reqID, actor, ctx, sortedCaps, bodySha)

	req.Header.Set("X-ADTIS-Auth-Version", "v2")
	req.Header.Set("X-ADTIS-Key-Id", keyID)
	req.Header.Set("X-ADTIS-Service", serviceID)
	req.Header.Set("X-ADTIS-Request-Id", reqID)
	req.Header.Set("X-ADTIS-Internal-Ts", ts)
	req.Header.Set("X-ADTIS-Body-Sha256", bodySha)
	req.Header.Set("X-ADTIS-Actor", actor)
	req.Header.Set("X-ADTIS-Context", ctx)
	req.Header.Set("X-ADTIS-Caps", sortedCaps)
	req.Header.Set("X-ADTIS-Internal-Sig", sig)
	return req
}

func newTestServer(queueCap int, rl ingest.RateLimitConfig, requireDB ...bool) (*httptest.Server, func()) {
	verifier, err := auth.NewVerifier(auth.Config{
		Keys: map[string]string{
			"default": testStrongSecret,
			"rot-2":   "c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8",
		},
		AllowedServices: []string{"adtis-node-core", "adtis-bench"},
	})
	if err != nil {
		panic(err)
	}
	collector := metrics.NewCollector()
	store := storage.NewRingStore()
	hub := realtime.NewSSEHub(200)
	pipeline := ingest.NewPipeline(queueCap, store, collector, hub, rl)
	monitor := workers.NewMonitorWorker(collector, pipeline, hub, 5*time.Second)
	monitor.Start()

	router := api.NewRouter(api.RouterDeps{
		RequireDB: len(requireDB) > 0 && requireDB[0],
		Verifier:  verifier,
		Collector: collector,
		Store:     store,
		Pipeline:  pipeline,
		Hub:       hub,
		Monitor:   monitor,
	})
	srv := httptest.NewServer(router)
	cleanup := func() {
		srv.Close()
		monitor.Stop()
		pipeline.Shutdown()
	}
	return srv, cleanup
}

func TestRequiredDatabaseCannotReportReadyInMemoryMode(t *testing.T) {
	srv, cleanup := newTestServer(8, ingest.RateLimitConfig{}, true)
	defer cleanup()
	for path, want := range map[string]int{"/v1/health": 200, "/v1/ready": 503} {
		resp, e := http.Get(srv.URL + path)
		if e != nil {
			t.Fatal(e)
		}
		resp.Body.Close()
		if resp.StatusCode != want {
			t.Fatalf("%s: got %d want %d", path, resp.StatusCode, want)
		}
	}
}

func TestSecretPolicyRejectsDefaultOrWeakSecrets(t *testing.T) {
	if _, err := auth.NewVerifier(auth.Config{Keys: map[string]string{"default": "adtis-go-internal-dev-secret"}}); err == nil {
		t.Fatalf("expected error for forbidden default secret")
	}
	if _, err := auth.NewVerifier(auth.Config{Keys: map[string]string{"default": "too-short-secret"}}); err == nil {
		t.Fatalf("expected error for short secret < 32 chars")
	}
	if _, err := auth.NewVerifier(auth.Config{Keys: map[string]string{"default": strings.Repeat("a", 40)}}); err == nil {
		t.Fatalf("expected error for low entropy secret")
	}
	if _, err := auth.NewVerifier(auth.Config{Keys: map[string]string{}}); err == nil {
		t.Fatalf("expected error when no keys configured")
	}
}

func TestHMACv2AllSecurityAndRoutingCases(t *testing.T) {
	srv, cleanup := newTestServer(1024, ingest.RateLimitConfig{RefillPerSec: 1000, Burst: 1000})
	defer cleanup()

	// 1. Health & Ready endpoints publicly accessible
	for _, path := range []string{"/v1/health", "/v1/ready"} {
		resp, err := http.Get(srv.URL + path)
		if err != nil || resp.StatusCode != http.StatusOK {
			t.Fatalf("expected 200 on %s, got resp=%v err=%v", path, resp, err)
		}
		_ = resp.Body.Close()
	}

	// 2. Unauthenticated rejected (401)
	unauth, err := http.Get(srv.URL + "/v1/metrics")
	if err != nil || unauth.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected 401 on unauth /v1/metrics")
	}
	_ = unauth.Body.Close()

	// 3. GET without query (200) and GET with unsorted query params normalized consistently (200)
	okNoQ := signedV2Request("GET", srv.URL+"/v1/metrics", "superadmin", "INTERNAL", "superadmin.manage", nil)
	r1, err := http.DefaultClient.Do(okNoQ)
	if err != nil || r1.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on GET without query, got %v %v", r1, err)
	}
	_ = r1.Body.Close()

	okWithQ := signedV2Request("GET", srv.URL+"/v1/indicators?source=memory&limit=12", "superadmin", "INTERNAL", "superadmin.manage", nil)
	r2, err := http.DefaultClient.Do(okWithQ)
	if err != nil || r2.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on GET with query string, got %v %v", r2, err)
	}
	_ = r2.Body.Close()

	// 4. Query tampering rejected (401)
	tamperQ := signedV2Request("GET", srv.URL+"/v1/indicators?limit=12", "superadmin", "INTERNAL", "superadmin.manage", nil)
	tamperQ.URL.RawQuery = "limit=999"
	r3, err := http.DefaultClient.Do(tamperQ)
	if err != nil || r3.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected 401 when query is tampered after signing")
	}
	_ = r3.Body.Close()

	// 5. POST JSON body tampering rejected (401 BODY_DIGEST_MISMATCH)
	origBody := []byte(`{"events":[{"category":"product","name":"ok_ev"}]}`)
	tamperedBody := []byte(`{"events":[{"category":"product","name":"tampered_ev"}]}`)
	tamperBodyReq := signedV2Request("POST", srv.URL+"/v1/events/ingest", "superadmin", "INTERNAL", "superadmin.manage", origBody)
	tamperBodyReq.Body = io.NopCloser(bytes.NewReader(tamperedBody))
	tamperBodyReq.ContentLength = int64(len(tamperedBody))
	tamperBodyReq.GetBody = nil
	r4, err := http.DefaultClient.Do(tamperBodyReq)
	if err != nil || r4.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected 401 when JSON body is modified after signing, got resp=%v err=%v", r4, err)
	}
	_ = r4.Body.Close()

	// 6. Expired timestamp rejected (401)
	expReq := signedV2WithOptions(testStrongSecret, "default", "adtis-node-core", "GET", srv.URL+"/v1/metrics", "superadmin", "INTERNAL", "superadmin.manage", nil, "req-exp-1234", time.Now().Unix()-300)
	r5, err := http.DefaultClient.Do(expReq)
	if err != nil || r5.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected 401 on expired timestamp")
	}
	_ = r5.Body.Close()

	// 7. Invalid signature rejected (401)
	badSig := signedV2Request("GET", srv.URL+"/v1/metrics", "superadmin", "INTERNAL", "superadmin.manage", nil)
	badSig.Header.Set("X-ADTIS-Internal-Sig", strings.Repeat("0", 64))
	r6, err := http.DefaultClient.Do(badSig)
	if err != nil || r6.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected 401 on bad signature")
	}
	_ = r6.Body.Close()

	// 8. Replay / duplicate Request-Id rejected on 2nd call (401)
	fixedReqID := "req-replay-unique-9999"
	rep1 := signedV2WithOptions(testStrongSecret, "default", "adtis-node-core", "GET", srv.URL+"/v1/metrics", "superadmin", "INTERNAL", "superadmin.manage", nil, fixedReqID, time.Now().Unix())
	rr1, _ := http.DefaultClient.Do(rep1)
	if rr1.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on first request with Request-Id")
	}
	_ = rr1.Body.Close()
	rep2 := signedV2WithOptions(testStrongSecret, "default", "adtis-node-core", "GET", srv.URL+"/v1/metrics", "superadmin", "INTERNAL", "superadmin.manage", nil, fixedReqID, time.Now().Unix())
	rr2, _ := http.DefaultClient.Do(rep2)
	if rr2.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected 401 on replayed Request-Id, got %d", rr2.StatusCode)
	}
	_ = rr2.Body.Close()

	// 9. Key rotation (`rot-2`) accepted (200)
	rotReq := signedV2WithOptions("c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8", "rot-2", "adtis-node-core", "GET", srv.URL+"/v1/metrics/prometheus", "superadmin", "INTERNAL", "superadmin.manage", nil, "req-rot-12345", time.Now().Unix())
	rProm, err := http.DefaultClient.Do(rotReq)
	if err != nil || rProm.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 on Prometheus metrics with rotated key, got %v %v", rProm, err)
	}
	promBytes, _ := io.ReadAll(rProm.Body)
	_ = rProm.Body.Close()
	if !strings.Contains(string(promBytes), "adtis_go_requests_total") {
		t.Fatalf("expected Prometheus text format, got %s", string(promBytes))
	}

	// 10. ENTERPRISE context blocked from admin metrics & ingest (403 FORBIDDEN_INSUFFICIENT_SCOPE)
	entReq := signedV2Request("GET", srv.URL+"/v1/metrics", "gestor1", "ENTERPRISE", "enterprise.profile.read", nil)
	rEnt, _ := http.DefaultClient.Do(entReq)
	if rEnt.StatusCode != http.StatusForbidden {
		t.Fatalf("expected 403 for ENTERPRISE context on /v1/metrics, got %d", rEnt.StatusCode)
	}
	_ = rEnt.Body.Close()

	// 11. INTERNAL actor missing superadmin.manage capability blocked from /v1/indicators (403)
	noCapReq := signedV2Request("GET", srv.URL+"/v1/indicators?limit=5", "analista1", "INTERNAL", "startup.read,evaluation.read", nil)
	rNoCap, _ := http.DefaultClient.Do(noCapReq)
	if rNoCap.StatusCode != http.StatusForbidden {
		t.Fatalf("expected 403 for insufficient capability, got %d", rNoCap.StatusCode)
	}
	_ = rNoCap.Body.Close()

	// 12. Service revocation blocks subsequent requests from that service_id (401)
	revBody, _ := json.Marshal(map[string]any{"service_id": "adtis-bench", "ttl_seconds": 60})
	revSvc := signedV2Request("POST", srv.URL+"/v1/auth/revoke", "superadmin", "INTERNAL", "superadmin.manage", revBody)
	rRev, _ := http.DefaultClient.Do(revSvc)
	if rRev.StatusCode != http.StatusOK {
		t.Fatalf("expected 200 revoking service, got %d", rRev.StatusCode)
	}
	_ = rRev.Body.Close()

	afterRevSvc := signedV2WithOptions(testStrongSecret, "default", "adtis-bench", "GET", srv.URL+"/v1/metrics", "superadmin", "INTERNAL", "superadmin.manage", nil, "req-svc-rev-123", time.Now().Unix())
	rDeniedSvc, _ := http.DefaultClient.Do(afterRevSvc)
	if rDeniedSvc.StatusCode != http.StatusUnauthorized {
		t.Fatalf("expected 401 after service revocation, got %d", rDeniedSvc.StatusCode)
	}
	_ = rDeniedSvc.Body.Close()
}

func TestIngestSanitizeDedupAndIndicators(t *testing.T) {
	srv, cleanup := newTestServer(1024, ingest.RateLimitConfig{RefillPerSec: 1000, Burst: 1000})
	defer cleanup()

	ev := events.Event{
		EventID:   "evt-fixed-dedupe-1",
		Category:  "product",
		Name:      "disec_score_saved",
		Module:    "disec",
		Route:     "/central-analise",
		SessionID: "sess-abc",
		Metadata: map[string]any{
			"pillar":       "maturity",
			"user_cpf":     "123.456.789-00",
			"api_token":    "secret-should-strip",
			"safe_numeric": 4.5,
		},
	}
	body, _ := json.Marshal(map[string]any{
		"events": []events.Event{ev, ev},
	})

	req := signedV2Request("POST", srv.URL+"/v1/events/ingest", "superadmin", "INTERNAL", "superadmin.manage", body)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("ingest failed: %v", err)
	}
	var resPayload struct {
		OK     bool                `json:"ok"`
		Result ingest.IngestResult `json:"result"`
	}
	_ = json.NewDecoder(resp.Body).Decode(&resPayload)
	_ = resp.Body.Close()

	if resp.StatusCode != http.StatusAccepted {
		t.Fatalf("expected 202, got %d", resp.StatusCode)
	}
	if resPayload.Result.Accepted != 1 || resPayload.Result.Deduped != 1 {
		t.Fatalf("expected accepted=1 deduped=1, got %+v", resPayload.Result)
	}

	time.Sleep(280 * time.Millisecond)

	indReq := signedV2Request("GET", srv.URL+"/v1/indicators?limit=10", "superadmin", "INTERNAL", "superadmin.manage", nil)
	indResp, err := http.DefaultClient.Do(indReq)
	if err != nil {
		t.Fatalf("indicators failed: %v", err)
	}
	var summary storage.IndicatorSummary
	_ = json.NewDecoder(indResp.Body).Decode(&summary)
	_ = indResp.Body.Close()

	if summary.StoredEvents != 1 || summary.ByCategory["product"] != 1 {
		t.Fatalf("unexpected indicator summary: %+v", summary)
	}
	meta := summary.RecentEvents[0].Metadata
	if _, hasCPF := meta["user_cpf"]; hasCPF {
		t.Fatalf("expected user_cpf stripped from metadata")
	}
	if _, hasToken := meta["api_token"]; hasToken {
		t.Fatalf("expected api_token stripped from metadata")
	}
}

func TestRateLimitMonitorAndSSERevocation(t *testing.T) {
	srv, cleanup := newTestServer(256, ingest.RateLimitConfig{RefillPerSec: 2, Burst: 2})
	defer cleanup()

	mReq := signedV2Request("GET", srv.URL+"/v1/workers/status", "superadmin", "INTERNAL", "superadmin.manage", nil)
	mResp, err := http.DefaultClient.Do(mReq)
	if err != nil {
		t.Fatalf("worker status failed: %v", err)
	}
	var mStatus struct {
		TotalTicks int64 `json:"total_ticks"`
	}
	_ = json.NewDecoder(mResp.Body).Decode(&mStatus)
	_ = mResp.Body.Close()
	if mStatus.TotalTicks < 1 {
		t.Fatalf("expected monitor startup tick >= 1, got %d", mStatus.TotalTicks)
	}

	rlBody, _ := json.Marshal(map[string]any{
		"events": []events.Event{
			{Category: "traffic", Name: "p1"},
			{Category: "traffic", Name: "p2"},
			{Category: "traffic", Name: "p3"},
		},
	})
	rlReq := signedV2Request("POST", srv.URL+"/v1/events/ingest", "actor-rl", "INTERNAL", "superadmin.manage", rlBody)
	rlResp, err := http.DefaultClient.Do(rlReq)
	if err != nil {
		t.Fatalf("rl ingest failed: %v", err)
	}
	_ = rlResp.Body.Close()
	if rlResp.StatusCode != http.StatusTooManyRequests {
		t.Fatalf("expected 429 RATE_LIMIT_EXCEEDED, got %d", rlResp.StatusCode)
	}

	ctx1, cancel1 := context.WithCancel(context.Background())
	defer cancel1()
	sseReq := signedV2Request("GET", srv.URL+"/v1/stream", "revoked-actor", "INTERNAL", "superadmin.manage", nil).WithContext(ctx1)
	sseResp, err := http.DefaultClient.Do(sseReq)
	if err != nil {
		t.Fatalf("SSE connect failed: %v", err)
	}
	defer sseResp.Body.Close()

	reader := bufio.NewReader(sseResp.Body)
	firstLine, err := reader.ReadString('\n')
	if err != nil || !strings.Contains(firstLine, "event: connected") {
		t.Fatalf("expected initial SSE connected event, got %q err=%v", firstLine, err)
	}

	revBody, _ := json.Marshal(map[string]any{"actor_id": "revoked-actor", "ttl_seconds": 60})
	revReq := signedV2Request("POST", srv.URL+"/v1/auth/revoke", "superadmin", "INTERNAL", "superadmin.manage", revBody)
	revResp, err := http.DefaultClient.Do(revReq)
	if err != nil {
		t.Fatalf("revoke call failed: %v", err)
	}
	var revResult struct {
		Revoked         bool `json:"revoked"`
		SSEDisconnected int  `json:"sse_disconnected"`
	}
	_ = json.NewDecoder(revResp.Body).Decode(&revResult)
	_ = revResp.Body.Close()
	if !revResult.Revoked || revResult.SSEDisconnected < 1 {
		t.Fatalf("expected revoked=true sse_disconnected>=1, got %+v", revResult)
	}
}
