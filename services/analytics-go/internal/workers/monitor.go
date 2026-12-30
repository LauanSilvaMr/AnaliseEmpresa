package workers

import (
	"context"
	"sync"
	"time"

	"adtis-v4/services/analytics-go/internal/ingest"
	"adtis-v4/services/analytics-go/internal/metrics"
	"adtis-v4/services/analytics-go/internal/realtime"
)

// MonitorTick registra cada ciclo periódico/horário executado pelo worker em Go.
type MonitorTick struct {
	TickID       int64   `json:"tick_id"`
	Kind         string  `json:"kind"`
	RecordedAt   string  `json:"recorded_at"`
	RPS          float64 `json:"rps"`
	P95Ms        float64 `json:"p95_ms"`
	P99Ms        float64 `json:"p99_ms"`
	QueueDepth   int     `json:"queue_depth"`
	DroppedTotal int64   `json:"dropped_total"`
	ActiveSSE    int     `json:"active_sse_clients"`
	Goroutines   int     `json:"goroutines"`
	HeapAllocMB  float64 `json:"heap_alloc_mb"`
}

type MonitorWorker struct {
	collector *metrics.Collector
	pipeline  *ingest.Pipeline
	hub       *realtime.SSEHub
	interval  time.Duration

	mu          sync.RWMutex
	ticks       []MonitorTick
	tickSeq     int64
	lastHourKey string
	cancel      context.CancelFunc
	wg          sync.WaitGroup
}

func NewMonitorWorker(collector *metrics.Collector, pipeline *ingest.Pipeline, hub *realtime.SSEHub, interval time.Duration) *MonitorWorker {
	if interval <= 0 {
		interval = 30 * time.Second
	}
	return &MonitorWorker{
		collector: collector,
		pipeline:  pipeline,
		hub:       hub,
		interval:  interval,
		ticks:     make([]MonitorTick, 0, 24),
	}
}

func (w *MonitorWorker) Start() {
	ctx, cancel := context.WithCancel(context.Background())
	w.cancel = cancel
	// Primeiro tick imediato no startup para evitar estado vazio/IDLE
	w.RunTick("startup_checkpoint")

	w.wg.Add(1)
	go func() {
		defer w.wg.Done()
		ticker := time.NewTicker(w.interval)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				hourKey := time.Now().UTC().Format("2006-01-02T15")
				kind := "periodic_health"
				w.mu.RLock()
				prevHour := w.lastHourKey
				w.mu.RUnlock()
				if prevHour != hourKey {
					kind = "hourly_checkpoint"
				}
				w.RunTick(kind)
			}
		}
	}()
}

func (w *MonitorWorker) RunTick(kind string) MonitorTick {
	snap := w.collector.Snapshot(w.pipeline.QueueDepth(), w.pipeline.QueueCapacity(), w.hub.ClientCount())
	now := time.Now().UTC()
	hourKey := now.Format("2006-01-02T15")

	w.mu.Lock()
	w.tickSeq++
	w.lastHourKey = hourKey
	tick := MonitorTick{
		TickID:       w.tickSeq,
		Kind:         kind,
		RecordedAt:   now.Format(time.RFC3339),
		RPS:          snap.RPS,
		P95Ms:        snap.P95Ms,
		P99Ms:        snap.P99Ms,
		QueueDepth:   snap.QueueDepth,
		DroppedTotal: snap.EventsDropped,
		ActiveSSE:    snap.ActiveSSE,
		Goroutines:   snap.Goroutines,
		HeapAllocMB:  snap.HeapAllocMB,
	}
	w.ticks = append([]MonitorTick{tick}, w.ticks...)
	if len(w.ticks) > 24 {
		w.ticks = w.ticks[:24]
	}
	w.mu.Unlock()

	if w.hub != nil && w.hub.ClientCount() > 0 {
		w.hub.Broadcast("monitor_tick", tick)
	}
	return tick
}

func (w *MonitorWorker) Status() map[string]any {
	w.mu.RLock()
	defer w.mu.RUnlock()
	cp := make([]MonitorTick, len(w.ticks))
	copy(cp, w.ticks)
	return map[string]any{
		"status":        "RUNNING",
		"interval_sec":  int(w.interval.Seconds()),
		"total_ticks":   w.tickSeq,
		"last_hour_key": w.lastHourKey,
		"recent_ticks":  cp,
	}
}

func (w *MonitorWorker) Stop() {
	if w.cancel != nil {
		w.cancel()
	}
	w.wg.Wait()
}
