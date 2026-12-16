package ingest

import (
	"adtis-v4/services/analytics-go/internal/events"
	"adtis-v4/services/analytics-go/internal/metrics"
	"adtis-v4/services/analytics-go/internal/storage"
	"context"
	"errors"
	"fmt"
	"github.com/jackc/pgx/v5/pgconn"
	"sync/atomic"
	"testing"
	"time"
)

type persisterFunc func(context.Context, []events.Event) error

func (f persisterFunc) PersistBatch(ctx context.Context, batch []events.Event) error {
	return f(ctx, batch)
}

func TestPersistenceFailureNeverProcessesOrPoisonsDedupe(t *testing.T) {
	var calls atomic.Int32
	ring, c := storage.NewRingStore(), metrics.NewCollector()
	p := NewPipeline(8, ring, c, nil, RateLimitConfig{}, persisterFunc(func(context.Context, []events.Event) error {
		if calls.Add(1) == 1 {
			return &pgconn.PgError{Code: "23514"}
		}
		return nil
	}))
	defer p.Shutdown()
	batch := []events.Event{{EventID: "retry-same-id", Category: "business", Name: "company_saved"}}
	result, err := p.Submit("test", batch)
	if err == nil || result.Accepted != 0 || ring.Indicators(1).StoredEvents != 0 || c.Snapshot(0, 0, 0).EventsProcessed != 0 {
		t.Fatal("failed write was acknowledged or processed")
	}
	result, err = p.Submit("test", batch)
	if err != nil || result.Accepted != 1 || result.Deduped != 0 {
		t.Fatalf("failed event could not be retried: %+v %v", result, err)
	}
	result, err = p.Submit("test", batch)
	if err != nil || result.Accepted != 0 || result.Deduped != 1 || calls.Load() != 2 {
		t.Fatalf("duplicate repersisted: %+v %v", result, err)
	}
}

func TestTemporaryFailureRetriesSameBatchBeforeAcknowledging(t *testing.T) {
	var calls atomic.Int32
	ring, c := storage.NewRingStore(), metrics.NewCollector()
	p := NewPipeline(8, ring, c, nil, RateLimitConfig{}, persisterFunc(func(_ context.Context, b []events.Event) error {
		if len(b) != 1 || b[0].EventID != "kept" {
			t.Fatal("batch changed during retry")
		}
		if c.Snapshot(0, 0, 0).EventsProcessed != 0 {
			t.Fatal("processed before commit")
		}
		if calls.Add(1) < 3 {
			return &pgconn.PgError{Code: "57P01"}
		}
		return nil
	}))
	defer p.Shutdown()
	r, e := p.Submit("test", []events.Event{{EventID: "kept", Category: "business", Name: "saved"}})
	if e != nil || r.Accepted != 1 || calls.Load() != 3 || ring.Indicators(1).StoredEvents != 1 {
		t.Fatalf("retry failed: %+v %v", r, e)
	}
}

func TestBoundedRetriesAndContextCancellation(t *testing.T) {
	var calls atomic.Int32
	p := NewPipeline(8, storage.NewRingStore(), metrics.NewCollector(), nil, RateLimitConfig{}, persisterFunc(func(context.Context, []events.Event) error { calls.Add(1); return &pgconn.PgError{Code: "08006"} }))
	defer p.Shutdown()
	batch := []events.Event{{EventID: "failure", Category: "business", Name: "saved"}}
	r, e := p.Submit("test", batch)
	if e == nil || r.Accepted != 0 || calls.Load() != 3 {
		t.Fatalf("unbounded retry or false acknowledgement: %+v %v calls=%d", r, e, calls.Load())
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	_, e = p.SubmitContext(ctx, "test", batch)
	if e == nil || calls.Load() != 3 {
		t.Fatal("cancelled request wrote to storage")
	}
}

func TestShutdownCancelsUnacknowledgedWritesAndRejectsNewSubmissions(t *testing.T) {
	entered := make(chan struct{})
	p := NewPipeline(8, storage.NewRingStore(), metrics.NewCollector(), nil, RateLimitConfig{}, persisterFunc(func(ctx context.Context, _ []events.Event) error { close(entered); <-ctx.Done(); return ctx.Err() }))
	result := make(chan error, 1)
	go func() {
		r, e := p.Submit("test", []events.Event{{EventID: "during-stop", Category: "business", Name: "saved"}})
		if r.Accepted != 0 {
			result <- errors.New("uncommitted acknowledged")
		} else {
			result <- e
		}
	}()
	<-entered
	done := make(chan struct{})
	go func() { p.Shutdown(); close(done) }()
	select {
	case <-done:
	case <-time.After(time.Second):
		t.Fatal("shutdown blocked")
	}
	if <-result == nil {
		t.Fatal("write cancellation reported success")
	}
	r, e := p.Submit("test", []events.Event{{EventID: "after-stop", Category: "traffic", Name: "page_view"}})
	if e == nil || r.Accepted != 0 {
		t.Fatal("accepted after shutdown")
	}
}

func TestCriticalEventsRequireConfirmedPersistence(t *testing.T) {
	p := NewPipeline(8, storage.NewRingStore(), metrics.NewCollector(), nil, RateLimitConfig{})
	defer p.Shutdown()
	result, err := p.Submit("test", []events.Event{{EventID: "critical-1", Category: "business", Name: "company_created"}})
	if err == nil || result.Accepted != 0 {
		t.Fatalf("critical event acknowledged without durable storage: %+v, %v", result, err)
	}
}

func TestInvalidBatchCannotPartiallyAccept(t *testing.T) {
	c := metrics.NewCollector()
	p := NewPipeline(8, storage.NewRingStore(), c, nil, RateLimitConfig{})
	defer p.Shutdown()
	result, err := p.Submit("test", []events.Event{{EventID: "valid", Category: "traffic", Name: "page_view"}, {Category: "invalid", Name: "bad"}})
	if err == nil || result.Accepted != 0 {
		t.Fatalf("invalid batch partially accepted: %+v, %v", result, err)
	}
}

func TestFullVolatileQueueDoesNotMarkRejectedEventAsDuplicate(t *testing.T) {
	p := NewPipeline(1, storage.NewRingStore(), metrics.NewCollector(), nil, RateLimitConfig{})
	// Stop consumers so overload is deterministic; no timer or scheduler dependency.
	p.cancelWorkers()
	p.wg.Wait()
	defer p.Shutdown()
	p.queue <- events.Event{EventID: "occupier"}
	batch := []events.Event{{EventID: "queue-retry", Category: "traffic", Name: "page_view"}}
	r, e := p.Submit("test", batch)
	if e != nil || !r.Overloaded || r.Accepted != 0 {
		t.Fatalf("queue did not reject: %+v %v", r, e)
	}
	<-p.queue
	r, e = p.Submit("test", batch)
	if e != nil || r.Accepted != 1 || r.Deduped != 0 {
		t.Fatalf("rejected event incorrectly deduped: %+v %v", r, e)
	}
}

func TestOverloadBoundsInFlightBatches(t *testing.T) {
	release := make(chan struct{})
	entered := make(chan struct{}, 1)
	p := NewPipeline(8, storage.NewRingStore(), metrics.NewCollector(), nil, RateLimitConfig{}, persisterFunc(func(ctx context.Context, _ []events.Event) error {
		select {
		case entered <- struct{}{}:
		default:
		}
		select {
		case <-release:
			return nil
		case <-ctx.Done():
			return ctx.Err()
		}
	}))
	defer p.Shutdown()
	done := make(chan struct{}, WorkerConcurrency)
	for i := 0; i < WorkerConcurrency; i++ {
		go func(i int) {
			p.Submit("test", []events.Event{{EventID: fmt.Sprint(i), Category: "business", Name: "saved"}})
			done <- struct{}{}
		}(i)
	}
	<-entered
	deadline := time.Now().Add(time.Second)
	for len(p.slots) < WorkerConcurrency && time.Now().Before(deadline) {
		time.Sleep(time.Millisecond)
	}
	r, e := p.Submit("test", []events.Event{{EventID: "overflow", Category: "business", Name: "saved"}})
	close(release)
	for i := 0; i < WorkerConcurrency; i++ {
		<-done
	}
	if e != nil || !r.Overloaded || r.Accepted != 0 {
		t.Fatalf("unbounded admission: %+v %v", r, e)
	}
}

func TestLimiterReclaimsExpiredActorsAtCapacity(t *testing.T) {
	l := newRateLimiter(RateLimitConfig{})
	for i := 0; i < 4096; i++ {
		l.buckets[fmt.Sprint(i)] = &bucketState{lastRefill: time.Now().Add(-3 * time.Minute)}
	}
	if !l.allow("new-actor", 1) {
		t.Fatal("expired actors permanently block new actors")
	}
}

type confirmedPersister struct{}

func (confirmedPersister) PersistBatch(context.Context, []events.Event) error { return nil }
func (confirmedPersister) PersistBatchConfirmed(context.Context, []events.Event) ([]events.Event, error) {
	return nil, nil
}
func TestDatabaseDuplicateIsNotPublishedAfterMemoryDedupeLoss(t *testing.T) {
	ring, c := storage.NewRingStore(), metrics.NewCollector()
	p := NewPipeline(8, ring, c, nil, RateLimitConfig{}, confirmedPersister{})
	defer p.Shutdown()
	r, e := p.Submit("test", []events.Event{{EventID: "already-in-db", Category: "business", Name: "saved"}})
	if e != nil || r.Accepted != 0 || r.Deduped != 1 || ring.Indicators(1).StoredEvents != 0 || c.Snapshot(0, 0, 0).EventsProcessed != 0 {
		t.Fatalf("database duplicate published: %+v %v", r, e)
	}
}
func TestAdmissionDeadlineIsRetryable(t *testing.T) {
	p := NewPipeline(8, storage.NewRingStore(), metrics.NewCollector(), nil, RateLimitConfig{})
	defer p.Shutdown()
	p.serial <- struct{}{}
	defer func() { <-p.serial }()
	ctx, cancel := context.WithTimeout(context.Background(), time.Millisecond)
	defer cancel()
	_, e := p.SubmitContext(ctx, "test", []events.Event{{EventID: "wait", Category: "traffic", Name: "view"}})
	if !errors.Is(e, ErrPersistenceUnavailable) {
		t.Fatalf("valid event classified as validation failure: %v", e)
	}
}
