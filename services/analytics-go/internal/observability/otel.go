package observability

import (
	"crypto/rand"
	"encoding/hex"
	"log/slog"
	"net/http"
	"os"
	"strings"
)

// NewLogger cria logger JSON estruturado para stdout sem expor segredos ou payloads crus.
func NewLogger() *slog.Logger {
	return slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{
		Level: slog.LevelInfo,
	}))
}

// ExtractOrCreateTrace garante propagação W3C traceparent e X-Request-Id.
func ExtractOrCreateTrace(r *http.Request) (traceparent string, requestID string) {
	reqID := strings.TrimSpace(r.Header.Get("X-Request-Id"))
	if reqID == "" || len(reqID) > 128 {
		reqID = randomHex(12)
	}
	tp := strings.TrimSpace(r.Header.Get("traceparent"))
	if !strings.HasPrefix(tp, "00-") || len(tp) < 55 {
		traceID := randomHex(16)
		spanID := randomHex(8)
		tp = "00-" + traceID + "-" + spanID + "-01"
	}
	return tp, reqID
}

func randomHex(nBytes int) string {
	b := make([]byte, nBytes)
	if _, err := rand.Read(b); err != nil {
		return "0000000000000000"
	}
	return hex.EncodeToString(b)
}
