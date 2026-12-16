package storage_test

import (
	"adtis-v4/services/analytics-go/internal/events"
	"adtis-v4/services/analytics-go/internal/ingest"
	"adtis-v4/services/analytics-go/internal/metrics"
	"adtis-v4/services/analytics-go/internal/storage"
	"context"
	"github.com/jackc/pgx/v5/pgxpool"
	"os"
	"os/exec"
	"testing"
	"time"
)

func disposableStore(t *testing.T) (*storage.PostgresStore, *pgxpool.Pool) {
	t.Helper()
	if os.Getenv("ADTIS_GO_TEST_DISPOSABLE") != "1" {
		t.Skip("requires explicit networkless disposable PostgreSQL runner")
	}
	root, e := pgxpool.New(context.Background(), "postgres://postgres@127.0.0.1/adtis_v2_test?sslmode=disable")
	if e != nil {
		t.Fatal(e)
	}
	var db string
	if e = root.QueryRow(context.Background(), "SELECT current_database()").Scan(&db); e != nil || db != "adtis_v2_test" {
		t.Fatal("disposable database identity mismatch")
	}
	s, e := storage.NewPostgresStoreFromEnv(context.Background())
	if e != nil || s == nil {
		t.Fatalf("store startup: %v", e)
	}
	t.Cleanup(func() { s.Close(); root.Close() })
	return s, root
}

func TestPostgresAtomicRollbackDedupAndRecovery(t *testing.T) {
	s, root := disposableStore(t)
	ctx := context.Background()
	_, e := root.Exec(ctx, `CREATE FUNCTION analytics.test_reject_event() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.event_id='go-fail-second' THEN RAISE EXCEPTION 'isolated write fault' USING ERRCODE='23514'; END IF; RETURN NEW; END $$;
 CREATE TRIGGER test_reject_event BEFORE INSERT ON analytics.events FOR EACH ROW EXECUTE FUNCTION analytics.test_reject_event()`)
	if e != nil {
		t.Fatal(e)
	}
	defer root.Exec(ctx, "DROP TRIGGER test_reject_event ON analytics.events; DROP FUNCTION analytics.test_reject_event()")
	a := events.Event{EventID: "go-atomic-first", Category: "business", Name: "company_saved", Timestamp: time.Now().UTC()}
	b := a
	b.EventID = "go-fail-second"
	if e = s.PersistBatch(ctx, []events.Event{a, b}); e == nil {
		t.Fatal("faulty batch reported success")
	}
	var count int
	root.QueryRow(ctx, "SELECT count(*) FROM analytics.events WHERE event_id='go-atomic-first'").Scan(&count)
	if count != 0 || s.Stats().PersistedTotal != 0 {
		t.Fatal("partial batch committed or metrics advanced")
	}
	if e = s.PersistBatch(ctx, []events.Event{a}); e != nil {
		t.Fatal(e)
	}
	if e = s.PersistBatch(ctx, []events.Event{a}); e != nil {
		t.Fatal(e)
	}
	root.QueryRow(ctx, "SELECT count(*) FROM analytics.events WHERE event_id='go-atomic-first'").Scan(&count)
	if count != 1 || s.Stats().PersistedTotal != 1 {
		t.Fatal("duplicate row or duplicate persisted metric")
	}
	ring := storage.NewRingStore()
	n, _, e := s.RecoverRecent(ctx, ring, 100)
	if e != nil || n < 1 {
		t.Fatalf("recovery failed: %d %v", n, e)
	}
	collector := metrics.NewCollector()
	pipeline := ingest.NewPipeline(8, ring, collector, nil, ingest.RateLimitConfig{}, s)
	defer pipeline.Shutdown()
	before := ring.Indicators(100).StoredEvents
	result, e := pipeline.Submit("replayed-after-recovery", []events.Event{a})
	if e != nil || result.Accepted != 0 || result.Deduped != 1 || ring.Indicators(100).StoredEvents != before || collector.Snapshot(0, 0, 0).EventsProcessed != 0 {
		t.Fatalf("replay inflated recovered state: %+v %v", result, e)
	}
}

func TestPostgresTimeoutAndConnectionRecovery(t *testing.T) {
	s, root := disposableStore(t)
	ctx := context.Background()
	conn, e := root.Acquire(ctx)
	if e != nil {
		t.Fatal(e)
	}
	defer conn.Release()
	if _, e = conn.Exec(ctx, "BEGIN; LOCK TABLE analytics.events IN ACCESS EXCLUSIVE MODE"); e != nil {
		t.Fatal(e)
	}
	ev := events.Event{EventID: "go-timeout", Category: "business", Name: "saved", Timestamp: time.Now().UTC()}
	short, cancel := context.WithTimeout(ctx, 30*time.Millisecond)
	e = s.PersistBatch(short, []events.Event{ev})
	cancel()
	conn.Exec(ctx, "ROLLBACK")
	if e == nil {
		t.Fatal("locked transaction reported success")
	}
	root.Exec(ctx, "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name='adtis-go-isolated'")
	p := ingest.NewPipeline(8, storage.NewRingStore(), metrics.NewCollector(), nil, ingest.RateLimitConfig{}, s)
	defer p.Shutdown()
	if result, e := p.Submit("test", []events.Event{ev}); e != nil || result.Accepted != 1 {
		t.Fatalf("connection not recovered through pipeline: %+v %v", result, e)
	}
	var count int
	root.QueryRow(ctx, "SELECT count(*) FROM analytics.events WHERE event_id='go-timeout'").Scan(&count)
	if count != 1 {
		t.Fatal("retry lost or duplicated event")
	}
}

func TestProcessRestartRecovery(t *testing.T) {
	s, _ := disposableStore(t)
	ctx := context.Background()
	if os.Getenv("ADTIS_GO_TEST_PHASE") == "recover" {
		ring := storage.NewRingStore()
		_, _, e := s.RecoverRecent(ctx, ring, 100)
		if e != nil {
			t.Fatal(e)
		}
		found := false
		for _, ev := range ring.Indicators(100).RecentEvents {
			if ev.EventID == "go-process-recovery" {
				found = true
			}
		}
		if !found {
			t.Fatal("event acknowledged by previous process was not recovered")
		}
	} else {
		if e := s.PersistBatch(ctx, []events.Event{{EventID: "go-process-recovery", Category: "business", Name: "saved", Timestamp: time.Now().UTC()}}); e != nil {
			t.Fatal(e)
		}
	}
}

func TestPostgresRestartPreservesAcceptedEvents(t *testing.T) {
	s, root := disposableStore(t)
	ctx := context.Background()
	event := events.Event{EventID: "go-db-restart-before", Category: "business", Name: "saved", Timestamp: time.Now().UTC()}
	p := ingest.NewPipeline(8, storage.NewRingStore(), metrics.NewCollector(), nil, ingest.RateLimitConfig{}, s)
	defer p.Shutdown()
	if result, e := p.Submit("restart", []events.Event{event}); e != nil || result.Accepted != 1 {
		t.Fatalf("initial commit: %+v %v", result, e)
	}
	if output, e := exec.Command("runuser", "-u", "postgres", "--", "pg_ctl", "-D", os.Getenv("PGDATA"), "-m", "fast", "-l", "/tmp/adtis-isolated-postgres-restart.log", "-w", "restart").CombinedOutput(); e != nil {
		t.Fatalf("disposable restart failed: %v %s", e, output)
	}
	event.EventID = "go-db-restart-after"
	if result, e := p.Submit("restart", []events.Event{event}); e != nil || result.Accepted != 1 {
		t.Fatalf("post-restart commit: %+v %v", result, e)
	}
	var count int
	// The verification connection predates the restart too; discard its stale backend.
	for attempt := 0; attempt < 5; attempt++ {
		if root.Ping(ctx) == nil {
			break
		}
		time.Sleep(20 * time.Millisecond)
	}
	if e := root.QueryRow(ctx, "SELECT count(*) FROM analytics.events WHERE event_id IN ('go-db-restart-before','go-db-restart-after')").Scan(&count); e != nil || count != 2 {
		t.Fatalf("accepted event lost after restart: count=%d err=%v", count, e)
	}
}
