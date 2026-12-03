package ingest

import (
	"context"
	"errors"
	"sync"
	"time"

	"adtis-v4/services/analytics-go/internal/events"
	"adtis-v4/services/analytics-go/internal/metrics"
	"adtis-v4/services/analytics-go/internal/realtime"
	"adtis-v4/services/analytics-go/internal/storage"
)

const (
	DefaultQueueCap   = 4096
	BatchMaxSize      = 64
	FlushInterval     = 200 * time.Millisecond
	DedupeTTL         = 5 * time.Minute
	MaxDedupeEntries  = 50000
	WorkerConcurrency = 4
)

type RateLimitConfig struct {
	RefillPerSec float64
	Burst        float64
}

type bucketState struct {
	tokens     float64
	lastRefill time.Time
}

type tokenBucketLimiter struct {
	mu      sync.Mutex
	rate    float64
	burst   float64
	buckets map[string]*bucketState
}

func newRateLimiter(cfg RateLimitConfig) *tokenBucketLimiter {
	if cfg.RefillPerSec <= 0 {
		cfg.RefillPerSec = 50000
	}
	if cfg.Burst <= 0 {
		cfg.Burst = 50000
	}
	return &tokenBucketLimiter{
		rate:    cfg.RefillPerSec,
		burst:   cfg.Burst,
		buckets: make(map[string]*bucketState),
	}
}

func (l *tokenBucketLimiter) allow(key string, cost float64) bool {
	now := time.Now()
	l.mu.Lock()
	defer l.mu.Unlock()

	if len(l.buckets) >= 4096 {
		cutoff := now.Add(-2 * time.Minute)
		for k, b := range l.buckets {
			if b.lastRefill.Before(cutoff) {
				delete(l.buckets, k)
			}
		}
	}

	b, ok := l.buckets[key]
	if !ok {
		if len(l.buckets) >= 4096 {
			return false
		}
		b = &bucketState{tokens: l.burst, lastRefill: now}
		l.buckets[key] = b
	} else {
		elapsed := now.Sub(b.lastRefill).Seconds()
		b.tokens += elapsed * l.rate
		if b.tokens > l.burst {
			b.tokens = l.burst
		}
		b.lastRefill = now
	}

	if b.tokens < cost {
		return false
	}
	b.tokens -= cost
	return true
}

// Pipeline processa eventos em lote com controle de taxa, deduplicação e backpressure explícito.
type BatchPersister interface {
	PersistBatch(context.Context, []events.Event) error
}

var ErrPersistenceUnavailable = errors.New("PERSISTENCE_UNAVAILABLE")
var ErrDurabilityRequired = errors.New("DURABLE_STORAGE_REQUIRED")
var ErrStopping = errors.New("PIPELINE_STOPPING")

type Pipeline struct {
	queue   chan events.Event
	store   *storage.RingStore
	pgStore BatchPersister
	metrics *metrics.Collector
	hub     *realtime.SSEHub
	limiter *tokenBucketLimiter

	dedupeMu sync.Mutex
	dedupe   map[string]time.Time

	wg            sync.WaitGroup
	cancel        context.CancelFunc
	cancelWorkers context.CancelFunc
	ctx           context.Context
	lifecycle     sync.Mutex
	stopping      bool
	active        sync.WaitGroup
	slots         chan struct{}
	serial        chan struct{}
}

type IngestResult struct {
	Accepted    int    `json:"accepted"`
	Durability  string `json:"durability"`
	Deduped     int    `json:"deduped"`
	RateLimited bool   `json:"rate_limited,omitempty"`
	Overloaded  bool   `json:"overloaded,omitempty"`
}

func NewPipeline(queueCap int, store *storage.RingStore, collector *metrics.Collector, hub *realtime.SSEHub, rl RateLimitConfig, pgStores ...BatchPersister) *Pipeline {
	if queueCap <= 0 {
		queueCap = DefaultQueueCap
	}
	var pg BatchPersister
	if len(pgStores) > 0 {
		pg = pgStores[0]
		if concrete, ok := pg.(*storage.PostgresStore); ok && concrete == nil {
			pg = nil
		}
	}
	ctx, cancel := context.WithCancel(context.Background())
	workerCtx, cancelWorkers := context.WithCancel(context.Background())
	p := &Pipeline{
		queue:         make(chan events.Event, queueCap),
		store:         store,
		pgStore:       pg,
		metrics:       collector,
		hub:           hub,
		limiter:       newRateLimiter(rl),
		dedupe:        make(map[string]time.Time),
		cancel:        cancel,
		cancelWorkers: cancelWorkers,
		ctx:           ctx,
		slots:         make(chan struct{}, WorkerConcurrency),
		serial:        make(chan struct{}, 1),
	}
	for i := 0; i < WorkerConcurrency; i++ {
		p.wg.Add(1)
		go p.runWorker(workerCtx)
	}
	return p
}

func (p *Pipeline) QueueDepth() int    { return len(p.queue) }
func (p *Pipeline) QueueCapacity() int { return cap(p.queue) }

// Submit acknowledges durable events only after a successful PostgreSQL commit.
// Memory mode is explicitly volatile and accepts only disposable telemetry.
func (p *Pipeline) Submit(clientKey string, batch []events.Event) (IngestResult, error) {
	return p.SubmitContext(context.Background(), clientKey, batch)
}

func (p *Pipeline) SubmitContext(parent context.Context, clientKey string, batch []events.Event) (IngestResult, error) {
	result := IngestResult{Durability: "volatile"}
	if p.pgStore != nil {
		result.Durability = "postgres_confirmed"
	}
	if err := parent.Err(); err != nil {
		return result, err
	}
	if len(batch) == 0 {
		return result, nil
	}
	if len(batch) > 200 {
		return result, errors.New("BATCH_TOO_LARGE")
	}
	validated := make([]events.Event, 0, len(batch))
	for _, raw := range batch {
		ev, err := events.ValidateAndSanitize(raw)
		if err != nil {
			return result, err
		}
		if p.pgStore == nil && (ev.Category == "business" || ev.Category == "child_system" || ev.Durability == "critical") {
			return result, ErrDurabilityRequired
		}
		validated = append(validated, ev)
	}
	if !p.limiter.allow(clientKey, float64(len(validated))) {
		p.metrics.IncRateLimited(int64(len(validated)))
		result.RateLimited = true
		return result, nil
	}
	p.lifecycle.Lock()
	if p.stopping {
		p.lifecycle.Unlock()
		return result, ErrStopping
	}
	select {
	case p.slots <- struct{}{}:
		p.active.Add(1)
	default:
		p.lifecycle.Unlock()
		result.Overloaded = true
		return result, nil
	}
	p.lifecycle.Unlock()
	defer func() { <-p.slots; p.active.Done() }()
	ctx, cancel := context.WithTimeout(parent, 10*time.Second)
	defer cancel()
	stopCancel := context.AfterFunc(p.ctx, cancel)
	defer stopCancel()
	select {
	case p.serial <- struct{}{}:
		defer func() { <-p.serial }()
	case <-ctx.Done():
		return result, ErrPersistenceUnavailable
	}
	p.metrics.IncReceived(int64(len(validated)))
	pending := make([]events.Event, 0, len(validated))
	seen := make(map[string]bool, len(validated))
	for _, ev := range validated {
		if seen[ev.EventID] || p.wasAccepted(ev.EventID) {
			result.Deduped++
			continue
		}
		seen[ev.EventID] = true
		pending = append(pending, ev)
	}
	if p.pgStore != nil {
		if len(pending) > 0 {
			inserted, err := p.persist(ctx, pending)
			if err != nil {
				return IngestResult{Durability: result.Durability}, ErrPersistenceUnavailable
			}
			if len(inserted) > 0 {
				p.publish(inserted)
			}
			result.Accepted = len(inserted)
			result.Deduped += len(pending) - len(inserted)
			for _, ev := range pending {
				p.rememberAccepted(ev.EventID)
			}
		}
	} else {
		for _, ev := range pending {
			select {
			case p.queue <- ev:
				result.Accepted++
				p.rememberAccepted(ev.EventID)
			default:
				p.metrics.IncDropped(int64(len(pending) - result.Accepted))
				result.Overloaded = true
				return result, nil
			}
		}
	}
	p.metrics.IncDeduped(int64(result.Deduped))
	return result, nil
}

func (p *Pipeline) persist(ctx context.Context, batch []events.Event) ([]events.Event, error) {
	var inserted []events.Event
	var err error
	for attempt := 0; attempt < 3; attempt++ {
		if e := ctx.Err(); e != nil {
			return nil, e
		}
		if attempt > 0 {
			p.metrics.IncPersistenceRetry()
			timer := time.NewTimer(time.Duration(attempt*attempt) * 80 * time.Millisecond)
			select {
			case <-ctx.Done():
				timer.Stop()
				return nil, ctx.Err()
			case <-timer.C:
			}
		}
		if confirmed, ok := p.pgStore.(interface {
			PersistBatchConfirmed(context.Context, []events.Event) ([]events.Event, error)
		}); ok {
			inserted, err = confirmed.PersistBatchConfirmed(ctx, batch)
		} else {
			err = p.pgStore.PersistBatch(ctx, batch)
			inserted = batch
		}
		if err == nil {
			return inserted, nil
		}
		p.metrics.IncPersistenceFailure()
		if !storage.IsRetryableWrite(err) {
			return nil, err
		}
	}
	return nil, err
}

func (p *Pipeline) wasAccepted(id string) bool {
	p.dedupeMu.Lock()
	defer p.dedupeMu.Unlock()
	expiry, ok := p.dedupe[id]
	return ok && time.Now().Before(expiry)
}

func (p *Pipeline) rememberAccepted(eventID string) {
	if eventID == "" {
		return
	}
	now := time.Now()
	p.dedupeMu.Lock()
	defer p.dedupeMu.Unlock()

	if exp, ok := p.dedupe[eventID]; ok && now.Before(exp) {
		return
	}
	if len(p.dedupe) >= MaxDedupeEntries {
		for k, exp := range p.dedupe {
			if now.After(exp) {
				delete(p.dedupe, k)
			}
		}
		if len(p.dedupe) >= MaxDedupeEntries {
			// Evicção limitada de segurança caso haja rajada extrema
			cleared := 0
			for k := range p.dedupe {
				delete(p.dedupe, k)
				cleared++
				if cleared >= 10000 {
					break
				}
			}
		}
	}
	p.dedupe[eventID] = now.Add(DedupeTTL)
	return
}

func (p *Pipeline) publish(batch []events.Event) {
	p.store.AppendBatch(batch)
	p.metrics.IncProcessed(int64(len(batch)))
	if p.hub != nil && p.hub.ClientCount() > 0 {
		p.hub.Broadcast("analytics_batch", map[string]any{"count": len(batch), "latest": batch[len(batch)-1], "flushed_at": time.Now().UTC().Format(time.RFC3339)})
	}
}

func (p *Pipeline) runWorker(ctx context.Context) {
	defer p.wg.Done()
	ticker := time.NewTicker(FlushInterval)
	defer ticker.Stop()

	buf := make([]events.Event, 0, BatchMaxSize)
	flush := func() {
		if len(buf) == 0 {
			return
		}
		batch := make([]events.Event, len(buf))
		copy(batch, buf)
		buf = buf[:0]

		p.publish(batch)
	}

	for {
		select {
		case <-ctx.Done():
			for {
				select {
				case ev := <-p.queue:
					buf = append(buf, ev)
					if len(buf) >= BatchMaxSize {
						flush()
					}
				default:
					flush()
					return
				}
			}
		case ev := <-p.queue:
			buf = append(buf, ev)
			if len(buf) >= BatchMaxSize {
				flush()
			}
		case <-ticker.C:
			flush()
		}
	}
}

func (p *Pipeline) Shutdown() {
	p.lifecycle.Lock()
	p.stopping = true
	p.cancel()
	p.lifecycle.Unlock()
	p.active.Wait()
	p.cancelWorkers()
	p.wg.Wait()
}
