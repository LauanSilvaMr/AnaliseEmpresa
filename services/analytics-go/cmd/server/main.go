package main

import (
	"context"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	"adtis-v4/services/analytics-go/internal/api"
	"adtis-v4/services/analytics-go/internal/auth"
	"adtis-v4/services/analytics-go/internal/ingest"
	"adtis-v4/services/analytics-go/internal/metrics"
	"adtis-v4/services/analytics-go/internal/observability"
	"adtis-v4/services/analytics-go/internal/realtime"
	"adtis-v4/services/analytics-go/internal/storage"
	"adtis-v4/services/analytics-go/internal/workers"
)

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

func envInt(key string, fallback int) int {
	if v, err := strconv.Atoi(os.Getenv(key)); err == nil && v > 0 {
		return v
	}
	return fallback
}

func main() {
	if len(os.Args) == 2 && os.Args[1] == "--healthcheck" {
		client := http.Client{Timeout: 3 * time.Second}
		response, err := client.Get("http://127.0.0.1:" + envOr("ANALYTICS_GO_PORT", "3105") + "/v1/ready")
		if err != nil {
			os.Exit(1)
		}
		response.Body.Close()
		if response.StatusCode != http.StatusOK {
			os.Exit(1)
		}
		return
	}
	logger := observability.NewLogger()
	host := envOr("ANALYTICS_GO_HOST", "127.0.0.1")
	port := envOr("ANALYTICS_GO_PORT", "3105")
	rateLimit := float64(envInt("ANALYTICS_GO_RATE_LIMIT", 50000))
	queueCap := envInt("ANALYTICS_GO_QUEUE_CAP", ingest.DefaultQueueCap)

	verifier, err := auth.NewVerifierFromEnv()
	if err != nil {
		logger.Error("adtis_analytics_go_security_config_error", slog.String("error", err.Error()))
		os.Exit(1)
	}

	collector := metrics.NewCollector()
	ringStore := storage.NewRingStore()

	bootCtx, bootCancel := context.WithTimeout(context.Background(), 8*time.Second)
	pgStore, pgErr := storage.NewPostgresStoreFromEnv(bootCtx)
	bootCancel()
	if pgErr != nil || pgStore == nil && os.Getenv("ANALYTICS_GO_REQUIRE_DB") == "1" {
		logger.Error("adtis_analytics_go_postgres_init_failed")
		if os.Getenv("ANALYTICS_GO_REQUIRE_DB") == "1" {
			os.Exit(1)
		}
	}

	if pgStore == nil && os.Getenv("ANALYTICS_GO_REQUIRE_DB") == "1" {
		logger.Error("adtis_analytics_go_postgres_init_failed", slog.String("error", "POSTGRES_CONFIG_REQUIRED"))
		os.Exit(1)
	}

	if pgStore != nil {
		recCtx, recCancel := context.WithTimeout(context.Background(), 6*time.Second)
		recovered, checkpointSeq, recErr := pgStore.RecoverRecent(recCtx, ringStore, storage.MaxStoredEvents)
		recCancel()
		if recErr != nil {
			logger.Warn("adtis_analytics_go_recovery_warning")
			if os.Getenv("ANALYTICS_GO_REQUIRE_DB") == "1" {
				pgStore.Close()
				os.Exit(1)
			}
		} else {
			logger.Info("adtis_analytics_go_recovered",
				slog.Int("recovered_events", recovered),
				slog.Int64("checkpoint_seq", checkpointSeq),
			)
		}
	}

	hub := realtime.NewSSEHub(realtime.DefaultMaxClients)
	pipeline := ingest.NewPipeline(queueCap, ringStore, collector, hub, ingest.RateLimitConfig{
		RefillPerSec: rateLimit,
		Burst:        rateLimit,
	}, pgStore)
	monitor := workers.NewMonitorWorker(collector, pipeline, hub, 30*time.Second)
	monitor.Start()

	handler := api.NewRouter(api.RouterDeps{
		RequireDB: os.Getenv("ANALYTICS_GO_REQUIRE_DB") == "1",
		Verifier:  verifier,
		Collector: collector,
		Store:     ringStore,
		PgStore:   pgStore,
		Pipeline:  pipeline,
		Hub:       hub,
		Monitor:   monitor,
		Logger:    logger,
	})

	addr := host + ":" + port
	srv := &http.Server{
		Addr:              addr,
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)

	go func() {
		storageMode := "memory"
		if pgStore != nil {
			storageMode = "postgres"
		}
		logger.Info("adtis_analytics_go_listening",
			slog.String("addr", addr),
			slog.String("storage_mode", storageMode),
		)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			logger.Error("adtis_analytics_go_fatal", slog.String("error", err.Error()))
			os.Exit(1)
		}
	}()

	<-stop
	logger.Info("adtis_analytics_go_shutting_down")
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = srv.Shutdown(ctx)
	monitor.Stop()
	pipeline.Shutdown()
	if pgStore != nil {
		pgStore.Close()
	}
	logger.Info("adtis_analytics_go_stopped")
}
