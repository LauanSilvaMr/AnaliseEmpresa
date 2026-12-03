package metrics

import (
	"fmt"
	"math"
	"runtime"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

const (
	latencyRingCap = 4096
	rpsWindowCap   = 32768
)

// Snapshot representa as métricas em tempo real de desempenho, runtime Go e persistência.
type Snapshot struct {
	DBWriteDurationMs    float64  `json:"db_write_duration_ms"`
	DBConnections        int32    `json:"db_connections"`
	CPUPercentSinceStart *float64 `json:"cpu_percent_since_start"`
	CPUSeconds           *float64 `json:"cpu_seconds"`
	Workers              int      `json:"workers"`
	PersistenceFailures  int64    `json:"persistence_failures"`
	PersistenceRetries   int64    `json:"persistence_retries"`
	UptimeSeconds        int64    `json:"uptime_seconds"`
	TotalRequests        int64    `json:"total_requests"`
	ErrorRequests        int64    `json:"error_requests"`
	ErrorRatePct         float64  `json:"error_rate_pct"`
	RPS                  float64  `json:"rps"`
	P50Ms                float64  `json:"p50_ms"`
	P95Ms                float64  `json:"p95_ms"`
	P99Ms                float64  `json:"p99_ms"`
	AvgMs                float64  `json:"avg_ms"`
	EventsReceived       int64    `json:"events_received"`
	EventsProcessed      int64    `json:"events_processed"`
	EventsDeduped        int64    `json:"events_deduped"`
	EventsLimited        int64    `json:"events_rate_limited"`
	EventsDropped        int64    `json:"events_dropped"`
	QueueDepth           int      `json:"queue_depth"`
	QueueCapacity        int      `json:"queue_capacity"`
	ActiveSSE            int      `json:"active_sse_clients"`
	Goroutines           int      `json:"goroutines"`
	HeapAllocMB          float64  `json:"heap_alloc_mb"`
	SysMemMB             float64  `json:"sys_mem_mb"`
	NumGC                uint32   `json:"num_gc"`
	StorageMode          string   `json:"storage_mode"`
	DBPersistedEvents    int64    `json:"db_persisted_events"`
	DBWriteErrors        int64    `json:"db_write_errors"`
	RecoveredEvents      int64    `json:"recovered_events"`
	CheckpointSeq        int64    `json:"checkpoint_seq"`
}

func FormatPrometheus(s Snapshot) string {
	var b strings.Builder
	lines := []string{
		"# HELP adtis_go_requests_total Total de requisições HTTP processadas pelo núcleo Go",
		"# TYPE adtis_go_requests_total counter",
		fmt.Sprintf("adtis_go_requests_total %d", s.TotalRequests),
		"# HELP adtis_go_request_errors_total Total de respostas HTTP 4xx/5xx no núcleo Go",
		"# TYPE adtis_go_request_errors_total counter",
		fmt.Sprintf("adtis_go_request_errors_total %d", s.ErrorRequests),
		"# HELP adtis_go_http_rps Taxa de requisições por segundo (janela 10s)",
		"# TYPE adtis_go_http_rps gauge",
		fmt.Sprintf("adtis_go_http_rps %.2f", s.RPS),
		"# HELP adtis_go_latency_ms Percentis de latência HTTP em milissegundos",
		"# TYPE adtis_go_latency_ms gauge",
		fmt.Sprintf(`adtis_go_latency_ms{quantile="0.50"} %.2f`, s.P50Ms),
		fmt.Sprintf(`adtis_go_latency_ms{quantile="0.95"} %.2f`, s.P95Ms),
		fmt.Sprintf(`adtis_go_latency_ms{quantile="0.99"} %.2f`, s.P99Ms),
		"# HELP adtis_go_events_processed_total Eventos processados em lote",
		"# TYPE adtis_go_events_processed_total counter",
		fmt.Sprintf("adtis_go_events_processed_total %d", s.EventsProcessed),
		"# HELP adtis_go_events_dropped_total Eventos descartados por sobrecarga",
		"# TYPE adtis_go_events_dropped_total counter",
		fmt.Sprintf("adtis_go_events_dropped_total %d", s.EventsDropped),
		"# HELP adtis_go_db_persisted_events_total Eventos persistidos no PostgreSQL",
		"# TYPE adtis_go_db_persisted_events_total counter",
		fmt.Sprintf("adtis_go_db_persisted_events_total %d", s.DBPersistedEvents),
		fmt.Sprintf("adtis_go_persistence_failures_total %d", s.PersistenceFailures),
		fmt.Sprintf("adtis_go_persistence_retries_total %d", s.PersistenceRetries),
		"# HELP adtis_go_queue_depth Profundidade atual da fila de ingestão",
		"# TYPE adtis_go_queue_depth gauge",
		fmt.Sprintf("adtis_go_queue_depth %d", s.QueueDepth),
		"# HELP adtis_go_sse_clients Clientes SSE conectados",
		"# TYPE adtis_go_sse_clients gauge",
		fmt.Sprintf("adtis_go_sse_clients %d", s.ActiveSSE),
		"# HELP adtis_go_goroutines Goroutines ativas",
		"# TYPE adtis_go_goroutines gauge",
		fmt.Sprintf("adtis_go_goroutines %d", s.Goroutines),
		"# HELP adtis_go_heap_alloc_mb Memória heap em megabytes",
		"# TYPE adtis_go_heap_alloc_mb gauge",
		fmt.Sprintf("adtis_go_heap_alloc_mb %.2f", s.HeapAllocMB),
	}
	b.WriteString(strings.Join(lines, "\n"))
	b.WriteByte('\n')
	return b.String()
}

type Collector struct {
	initialCPU          *float64
	persistenceFailures atomic.Int64
	persistenceRetries  atomic.Int64
	startedAt           time.Time

	totalReq  atomic.Int64
	errorReq  atomic.Int64
	evRecv    atomic.Int64
	evProc    atomic.Int64
	evDeduped atomic.Int64
	evLimited atomic.Int64
	evDropped atomic.Int64

	latMu   sync.Mutex
	latRing []float64
	latPos  int
	latFull bool

	rpsMu    sync.Mutex
	reqTimes []int64
	reqPos   int
	reqFull  bool
}

func NewCollector() *Collector {
	return &Collector{
		initialCPU: processCPUSeconds(), startedAt: time.Now(),
		latRing:  make([]float64, latencyRingCap),
		reqTimes: make([]int64, rpsWindowCap),
	}
}

func (c *Collector) RecordRequest(durationMs float64, statusCode int) {
	c.totalReq.Add(1)
	if statusCode >= 400 {
		c.errorReq.Add(1)
	}

	c.latMu.Lock()
	c.latRing[c.latPos] = durationMs
	c.latPos = (c.latPos + 1) % latencyRingCap
	if c.latPos == 0 {
		c.latFull = true
	}
	c.latMu.Unlock()

	nowNs := time.Now().UnixNano()
	c.rpsMu.Lock()
	c.reqTimes[c.reqPos] = nowNs
	c.reqPos = (c.reqPos + 1) % rpsWindowCap
	if c.reqPos == 0 {
		c.reqFull = true
	}
	c.rpsMu.Unlock()
}

func (c *Collector) IncReceived(n int64)    { c.evRecv.Add(n) }
func (c *Collector) IncPersistenceFailure() { c.persistenceFailures.Add(1) }
func (c *Collector) IncPersistenceRetry()   { c.persistenceRetries.Add(1) }
func (c *Collector) IncProcessed(n int64)   { c.evProc.Add(n) }
func (c *Collector) IncDeduped(n int64)     { c.evDeduped.Add(n) }
func (c *Collector) IncRateLimited(n int64) { c.evLimited.Add(n) }
func (c *Collector) IncDropped(n int64)     { c.evDropped.Add(n) }

func (c *Collector) Snapshot(queueDepth, queueCap, activeSSE int) Snapshot {
	total := c.totalReq.Load()
	errors := c.errorReq.Load()
	errRate := 0.0
	if total > 0 {
		errRate = round2(float64(errors) * 100.0 / float64(total))
	}

	p50, p95, p99, avg := c.computeLatencies()
	rps := c.computeRPS()

	var ms runtime.MemStats
	runtime.ReadMemStats(&ms)

	cpuSeconds := processCPUSeconds()
	var cpuPercent *float64
	if cpuSeconds != nil && c.initialCPU != nil {
		pct := round2((*cpuSeconds - *c.initialCPU) / time.Since(c.startedAt).Seconds() * 100)
		cpuPercent = &pct
	}
	return Snapshot{
		CPUPercentSinceStart: cpuPercent,
		CPUSeconds:           cpuSeconds,
		PersistenceFailures:  c.persistenceFailures.Load(),
		PersistenceRetries:   c.persistenceRetries.Load(),
		UptimeSeconds:        int64(time.Since(c.startedAt).Seconds()),
		TotalRequests:        total,
		ErrorRequests:        errors,
		ErrorRatePct:         errRate,
		RPS:                  rps,
		P50Ms:                p50,
		P95Ms:                p95,
		P99Ms:                p99,
		AvgMs:                avg,
		EventsReceived:       c.evRecv.Load(),
		EventsProcessed:      c.evProc.Load(),
		EventsDeduped:        c.evDeduped.Load(),
		EventsLimited:        c.evLimited.Load(),
		EventsDropped:        c.evDropped.Load(),
		QueueDepth:           queueDepth,
		QueueCapacity:        queueCap,
		ActiveSSE:            activeSSE,
		Goroutines:           runtime.NumGoroutine(),
		HeapAllocMB:          round2(float64(ms.HeapAlloc) / (1024 * 1024)),
		SysMemMB:             round2(float64(ms.Sys) / (1024 * 1024)),
		NumGC:                ms.NumGC,
		StorageMode:          "memory",
	}
}

func (c *Collector) computeLatencies() (p50, p95, p99, avg float64) {
	c.latMu.Lock()
	n := c.latPos
	if c.latFull {
		n = latencyRingCap
	}
	if n == 0 {
		c.latMu.Unlock()
		return 0, 0, 0, 0
	}
	cp := make([]float64, n)
	copy(cp, c.latRing[:n])
	c.latMu.Unlock()

	sum := 0.0
	for _, v := range cp {
		sum += v
	}
	sort.Float64s(cp)
	avg = round2(sum / float64(n))
	p50 = round2(percentile(cp, 0.50))
	p95 = round2(percentile(cp, 0.95))
	p99 = round2(percentile(cp, 0.99))
	return
}

func (c *Collector) computeRPS() float64 {
	cutoff := time.Now().Add(-10 * time.Second).UnixNano()
	c.rpsMu.Lock()
	n := c.reqPos
	if c.reqFull {
		n = rpsWindowCap
	}
	count := 0
	for i := 0; i < n; i++ {
		if c.reqTimes[i] >= cutoff {
			count++
		}
	}
	c.rpsMu.Unlock()
	return round2(float64(count) / 10.0)
}

func percentile(sorted []float64, p float64) float64 {
	if len(sorted) == 0 {
		return 0
	}
	idx := int(math.Ceil(p*float64(len(sorted)))) - 1
	if idx < 0 {
		idx = 0
	}
	if idx >= len(sorted) {
		idx = len(sorted) - 1
	}
	return sorted[idx]
}

func round2(v float64) float64 {
	return math.Round(v*100) / 100
}
