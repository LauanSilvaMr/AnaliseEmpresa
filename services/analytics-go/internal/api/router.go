package api

import (
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"adtis-v4/services/analytics-go/internal/auth"
	"adtis-v4/services/analytics-go/internal/events"
	"adtis-v4/services/analytics-go/internal/ingest"
	"adtis-v4/services/analytics-go/internal/metrics"
	"adtis-v4/services/analytics-go/internal/observability"
	"adtis-v4/services/analytics-go/internal/realtime"
	"adtis-v4/services/analytics-go/internal/storage"
	"adtis-v4/services/analytics-go/internal/workers"
)

const MaxBodyBytes = 128 * 1024

type RouterDeps struct {
	RequireDB bool
	Verifier  *auth.Verifier
	Collector *metrics.Collector
	Store     *storage.RingStore
	PgStore   *storage.PostgresStore
	Pipeline  *ingest.Pipeline
	Hub       *realtime.SSEHub
	Monitor   *workers.MonitorWorker
	Logger    *slog.Logger
}

func snapshotWithStorage(deps RouterDeps) metrics.Snapshot {
	snap := deps.Collector.Snapshot(deps.Pipeline.QueueDepth(), deps.Pipeline.QueueCapacity(), deps.Hub.ClientCount())
	snap.Workers = ingest.WorkerConcurrency
	if deps.PgStore != nil {
		st := deps.PgStore.Stats()
		snap.StorageMode = "postgres"
		snap.DBPersistedEvents = st.PersistedTotal
		snap.DBWriteDurationMs = st.WriteDurationMs
		snap.DBConnections = st.Connections
		snap.DBWriteErrors = st.WriteErrors
		snap.RecoveredEvents = st.RecoveredTotal
		snap.CheckpointSeq = st.CheckpointSeq
	}
	return snap
}

func NewRouter(deps RouterDeps) http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /v1/health", func(w http.ResponseWriter, r *http.Request) {
		snap := snapshotWithStorage(deps)
		writeJSON(w, http.StatusOK, map[string]any{
			"status":         "ok",
			"service":        "adtis-analytics-go",
			"storage_mode":   snap.StorageMode,
			"uptime_seconds": snap.UptimeSeconds,
			"goroutines":     snap.Goroutines,
			"queue_depth":    snap.QueueDepth,
		})
	})

	mux.HandleFunc("GET /v1/ready", func(w http.ResponseWriter, r *http.Request) {
		snap := snapshotWithStorage(deps)
		if deps.RequireDB && deps.PgStore == nil {
			writeJSON(w, http.StatusServiceUnavailable, map[string]any{"ready": false, "status": "degraded", "error": "POSTGRES_REQUIRED"})
			return
		}
		if deps.PgStore != nil {
			if err := deps.PgStore.Ping(r.Context()); err != nil {
				writeJSON(w, http.StatusServiceUnavailable, map[string]any{
					"ready":        false,
					"service":      "adtis-analytics-go",
					"storage_mode": "postgres_degraded",
					"error":        "POSTGRES_UNAVAILABLE",
				})
				return
			}
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"ready":            true,
			"service":          "adtis-analytics-go",
			"storage_mode":     snap.StorageMode,
			"recovered_events": snap.RecoveredEvents,
			"checkpoint_seq":   snap.CheckpointSeq,
		})
	})

	mux.HandleFunc("GET /v1/metrics", requireInternalAdmin(deps, false, func(w http.ResponseWriter, r *http.Request, _ auth.Identity, _ []byte) {
		writeJSON(w, http.StatusOK, snapshotWithStorage(deps))
	}))

	mux.HandleFunc("GET /v1/metrics/prometheus", requireInternalAdmin(deps, false, func(w http.ResponseWriter, r *http.Request, _ auth.Identity, _ []byte) {
		snap := snapshotWithStorage(deps)
		w.Header().Set("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(metrics.FormatPrometheus(snap)))
	}))

	mux.HandleFunc("GET /v1/indicators", requireInternalAdmin(deps, false, func(w http.ResponseWriter, r *http.Request, _ auth.Identity, _ []byte) {
		limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
		source := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("source")))
		if source == "postgres" && deps.PgStore != nil {
			summary, err := deps.PgStore.QueryIndicators(r.Context(), limit)
			if err == nil {
				writeJSON(w, http.StatusOK, summary)
				return
			}
		}
		summary := deps.Store.Indicators(limit)
		writeJSON(w, http.StatusOK, summary)
	}))

	mux.HandleFunc("GET /v1/workers/status", requireInternalAdmin(deps, false, func(w http.ResponseWriter, r *http.Request, _ auth.Identity, _ []byte) {
		status := deps.Monitor.Status()
		if deps.PgStore != nil {
			status["postgres"] = deps.PgStore.Stats()
		}
		writeJSON(w, http.StatusOK, status)
	}))

	mux.HandleFunc("POST /v1/events/ingest", requireInternalContext(deps, true, func(w http.ResponseWriter, r *http.Request, id auth.Identity, raw []byte) {
		var payload struct {
			Events []events.Event `json:"events"`
			Event  *events.Event  `json:"event"`
		}
		if err := json.Unmarshal(raw, &payload); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]any{"error": "INVALID_JSON"})
			return
		}

		batch := payload.Events
		if len(batch) == 0 && payload.Event != nil {
			batch = []events.Event{*payload.Event}
		}
		if len(batch) == 0 {
			writeJSON(w, http.StatusUnprocessableEntity, map[string]any{"error": "EMPTY_EVENTS"})
			return
		}
		if len(batch) > 200 {
			writeJSON(w, http.StatusUnprocessableEntity, map[string]any{"error": "BATCH_TOO_LARGE"})
			return
		}

		clientKey := id.ActorID
		if clientKey == "" {
			clientKey = r.RemoteAddr
		}
		res, err := deps.Pipeline.SubmitContext(r.Context(), clientKey, batch)
		if err != nil {
			if errors.Is(err, ingest.ErrPersistenceUnavailable) || errors.Is(err, ingest.ErrDurabilityRequired) || errors.Is(err, ingest.ErrStopping) {
				writeJSON(w, http.StatusServiceUnavailable, map[string]any{"error": "PERSISTENCE_UNAVAILABLE", "retryable": true, "result": res})
				return
			}
			writeJSON(w, http.StatusUnprocessableEntity, map[string]any{"error": "INVALID_EVENT", "message": err.Error()})
			return
		}
		if res.RateLimited {
			writeJSON(w, http.StatusTooManyRequests, map[string]any{"error": "RATE_LIMIT_EXCEEDED", "result": res})
			return
		}
		if res.Overloaded {
			writeJSON(w, http.StatusTooManyRequests, map[string]any{"error": "BACKPRESSURE_OVERLOAD", "result": res})
			return
		}
		writeJSON(w, http.StatusAccepted, map[string]any{"ok": true, "result": res})
	}))

	mux.HandleFunc("GET /v1/stream", func(w http.ResponseWriter, r *http.Request) {
		authRes := deps.Verifier.VerifyRequestWithBody(r, nil)
		if !authRes.OK {
			writeJSON(w, http.StatusUnauthorized, map[string]any{"error": authRes.Code})
			return
		}
		if authRes.Identity.Context != "INTERNAL" || !authRes.Identity.HasCap("superadmin.manage") {
			writeJSON(w, http.StatusForbidden, map[string]any{"error": "FORBIDDEN_INSUFFICIENT_SCOPE"})
			return
		}
		snap := snapshotWithStorage(deps)
		deps.Hub.ServeSSE(w, r, authRes.Identity.ActorID, map[string]any{
			"service":   "adtis-analytics-go",
			"actor":     authRes.Identity.ActorID,
			"metrics":   snap,
			"connected": true,
		})
	})

	mux.HandleFunc("POST /v1/auth/revoke", requireInternalAdmin(deps, true, func(w http.ResponseWriter, r *http.Request, _ auth.Identity, raw []byte) {
		var body struct {
			ActorID    string `json:"actor_id"`
			ServiceID  string `json:"service_id"`
			TTLSeconds int    `json:"ttl_seconds"`
		}
		if err := json.Unmarshal(raw, &body); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]any{"error": "INVALID_BODY"})
			return
		}
		actorID := strings.TrimSpace(body.ActorID)
		serviceID := strings.TrimSpace(body.ServiceID)
		if actorID == "" && serviceID == "" {
			writeJSON(w, http.StatusUnprocessableEntity, map[string]any{"error": "INVALID_REVOCATION_TARGET"})
			return
		}
		ttl := 15 * time.Minute
		if body.TTLSeconds > 0 {
			ttl = time.Duration(body.TTLSeconds) * time.Second
		}
		disconnected := 0
		if actorID != "" {
			deps.Verifier.Revoke(actorID, ttl)
			disconnected = deps.Hub.DisconnectActor(actorID)
		}
		if serviceID != "" {
			deps.Verifier.RevokeService(serviceID, ttl)
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"revoked":          true,
			"actor_id":         actorID,
			"service_id":       serviceID,
			"sse_disconnected": disconnected,
		})
	}))

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		tp, reqID := observability.ExtractOrCreateTrace(r)
		w.Header().Set("traceparent", tp)
		w.Header().Set("X-Request-Id", reqID)
		w.Header().Set("X-Content-Type-Options", "nosniff")

		if r.URL.Path == "/v1/stream" {
			mux.ServeHTTP(w, r)
			return
		}

		rw := &statusRecorder{ResponseWriter: w, status: http.StatusOK}
		mux.ServeHTTP(rw, r)

		elapsedMs := float64(time.Since(start).Microseconds()) / 1000.0
		deps.Collector.RecordRequest(elapsedMs, rw.status)
		if rw.status >= 500 && deps.Logger != nil {
			deps.Logger.Error("http_request_error",
				slog.String("method", r.Method),
				slog.String("path", r.URL.Path),
				slog.Int("status", rw.status),
				slog.String("request_id", reqID),
				slog.Float64("duration_ms", elapsedMs),
			)
		}
	})
}

func requireInternalAdmin(deps RouterDeps, readBody bool, next func(http.ResponseWriter, *http.Request, auth.Identity, []byte)) http.HandlerFunc {
	return requireAuthorized(deps, readBody, true, next)
}

func requireInternalContext(deps RouterDeps, readBody bool, next func(http.ResponseWriter, *http.Request, auth.Identity, []byte)) http.HandlerFunc {
	return requireAuthorized(deps, readBody, false, next)
}

func requireAuthorized(deps RouterDeps, readBody bool, requireSuperadminCap bool, next func(http.ResponseWriter, *http.Request, auth.Identity, []byte)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var rawBody []byte
		if readBody {
			bodyReader := io.LimitReader(r.Body, MaxBodyBytes+1)
			raw, err := io.ReadAll(bodyReader)
			if err != nil {
				writeJSON(w, http.StatusBadRequest, map[string]any{"error": "BODY_READ_ERROR"})
				return
			}
			if len(raw) > MaxBodyBytes {
				writeJSON(w, http.StatusRequestEntityTooLarge, map[string]any{"error": "PAYLOAD_TOO_LARGE"})
				return
			}
			rawBody = raw
		}

		authRes := deps.Verifier.VerifyRequestWithBody(r, rawBody)
		if !authRes.OK {
			writeJSON(w, http.StatusUnauthorized, map[string]any{"error": authRes.Code})
			return
		}
		if authRes.Identity.Context != "INTERNAL" {
			writeJSON(w, http.StatusForbidden, map[string]any{"error": "FORBIDDEN_INSUFFICIENT_SCOPE"})
			return
		}
		if requireSuperadminCap && !authRes.Identity.HasCap("superadmin.manage") {
			writeJSON(w, http.StatusForbidden, map[string]any{"error": "FORBIDDEN_INSUFFICIENT_SCOPE"})
			return
		}
		next(w, r, authRes.Identity, rawBody)
	}
}

type statusRecorder struct {
	http.ResponseWriter
	status int
}

func (s *statusRecorder) WriteHeader(code int) {
	s.status = code
	s.ResponseWriter.WriteHeader(code)
}

func writeJSON(w http.ResponseWriter, status int, data any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(data)
}
