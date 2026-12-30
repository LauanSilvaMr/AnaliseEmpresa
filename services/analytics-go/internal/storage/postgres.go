package storage

import (
	"context"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/url"
	"os"
	"strconv"
	"strings"
	"sync/atomic"
	"time"

	"adtis-v4/services/analytics-go/internal/events"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

const queryTimeout = 3 * time.Second

// PostgresStore persiste eventos idempotentemente em analytics.events (PostgreSQL 16 TLS)
// e reconstrói indicadores no startup após reinicializações.
type PostgresStore struct {
	pool        *pgxpool.Pool
	environment string

	writeNanos     atomic.Int64
	persistedTotal atomic.Int64
	writeErrors    atomic.Int64
	recoveredTotal atomic.Int64
	checkpointSeq  atomic.Int64
}

type PostgresStats struct {
	WriteDurationMs float64 `json:"db_write_duration_ms"`
	Connections     int32   `json:"db_connections"`
	Configured      bool    `json:"configured"`
	PersistedTotal  int64   `json:"db_persisted_events"`
	WriteErrors     int64   `json:"db_write_errors"`
	RecoveredTotal  int64   `json:"recovered_events"`
	CheckpointSeq   int64   `json:"checkpoint_seq"`
}

func NewPostgresStoreFromEnv(ctx context.Context) (*PostgresStore, error) {
	connStr := strings.TrimSpace(os.Getenv("ANALYTICS_GO_DATABASE_URL"))
	host := strings.TrimSpace(os.Getenv("DB_HOST"))
	port := strings.TrimSpace(os.Getenv("DB_PORT"))
	dbName := strings.TrimSpace(os.Getenv("DB_NAME"))
	user := strings.TrimSpace(os.Getenv("DB_APP_USER"))
	if user == "" {
		user = "app_api"
	}
	pass := os.Getenv("DB_APP_PASSWORD")

	if connStr == "" {
		if host == "" || dbName == "" || pass == "" || host == "never-connect.invalid" {
			return nil, nil
		}
		if port == "" {
			port = "5432"
		}
		u := &url.URL{
			Scheme: "postgres",
			User:   url.UserPassword(user, pass),
			Host:   host + ":" + port,
			Path:   "/" + dbName,
		}
		connStr = u.String()
	}

	cfg, err := pgxpool.ParseConfig(connStr)
	if err != nil {
		return nil, fmt.Errorf("invalid postgres config: %w", err)
	}
	cfg.MaxConns = 10
	cfg.MinConns = 1
	cfg.MaxConnLifetime = 30 * time.Minute
	cfg.MaxConnIdleTime = 5 * time.Minute
	cfg.ConnConfig.ConnectTimeout = 4 * time.Second

	tlsCfg, err := buildTLSConfig(cfg.ConnConfig.Host)
	if err != nil {
		return nil, err
	}
	// Never fall back to plaintext or an unverified alternate host after TLS failure.
	// This service uses one explicitly configured PostgreSQL destination.
	cfg.ConnConfig.TLSConfig = tlsCfg
	cfg.ConnConfig.Fallbacks = nil

	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, fmt.Errorf("pgxpool init failed: %w", err)
	}

	pingCtx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	if err := pool.Ping(pingCtx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("postgres ping failed: %w", err)
	}

	envName := strings.TrimSpace(os.Getenv("NODE_ENV"))
	if envName != "production" {
		envName = "staging"
	}

	return &PostgresStore{
		pool:        pool,
		environment: envName,
	}, nil
}

func buildTLSConfig(serverName string) (*tls.Config, error) {
	if os.Getenv("ANALYTICS_GO_DB_SSL_DISABLE") == "1" {
		if os.Getenv("ANALYTICS_GO_REQUIRE_DB") == "1" || os.Getenv("NODE_ENV") == "production" {
			return nil, errors.New("TLS required for operational PostgreSQL")
		}
		return nil, nil
	}
	if configured := strings.TrimSpace(os.Getenv("DB_TLS_SERVERNAME")); configured != "" {
		serverName = configured
	}
	if serverName == "" {
		return nil, errors.New("PostgreSQL TLS server name required")
	}
	var pemBytes []byte
	if certText := strings.TrimSpace(os.Getenv("DB_CA_CERT")); certText != "" {
		normalized := strings.ReplaceAll(certText, `\n`, "\n")
		pemBytes = []byte(normalized)
	} else {
		caPath := strings.TrimSpace(os.Getenv("DB_CA_PATH"))
		if caPath == "" {
			caPath = ".local/certs/server.crt"
		}
		if data, err := os.ReadFile(caPath); err == nil {
			pemBytes = data
		} else if os.Getenv("DB_CA_PATH") != "" {
			return nil, fmt.Errorf("cannot read DB_CA_PATH %q: %w", caPath, err)
		}
	}

	pool, err := x509.SystemCertPool()
	if err != nil || pool == nil {
		pool = x509.NewCertPool()
	}
	if len(pemBytes) > 0 {
		if !pool.AppendCertsFromPEM(pemBytes) {
			return nil, errors.New("invalid CA PEM certificate for PostgreSQL TLS")
		}
	}

	return &tls.Config{
		MinVersion: tls.VersionTLS12,
		RootCAs:    pool,
		ServerName: serverName,
	}, nil
}

func (s *PostgresStore) Close() {
	if s != nil && s.pool != nil {
		s.pool.Close()
	}
}

func (s *PostgresStore) Ping(ctx context.Context) error {
	if s == nil || s.pool == nil {
		return errors.New("postgres not configured")
	}
	c, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()
	var ready bool
	err := s.pool.QueryRow(c, `SELECT NOT pg_is_in_recovery() AND current_setting('transaction_read_only')='off'
 AND coalesce(has_table_privilege(current_user,to_regclass('analytics.events'),'INSERT'),false)
 AND coalesce(has_table_privilege(current_user,to_regclass('analytics.events'),'SELECT'),false)`).Scan(&ready)
	if err != nil {
		return err
	}
	if !ready {
		return errors.New("postgres dependencies unavailable")
	}
	return nil
}

func (s *PostgresStore) Stats() PostgresStats {
	if s == nil {
		return PostgresStats{Configured: false}
	}
	return PostgresStats{
		Configured:      true,
		WriteDurationMs: float64(s.writeNanos.Load()) / 1e6,
		Connections:     s.pool.Stat().TotalConns(),
		PersistedTotal:  s.persistedTotal.Load(),
		WriteErrors:     s.writeErrors.Load(),
		RecoveredTotal:  s.recoveredTotal.Load(),
		CheckpointSeq:   s.checkpointSeq.Load(),
	}
}

func (s *PostgresStore) PersistBatch(ctx context.Context, batch []events.Event) error {
	_, err := s.PersistBatchConfirmed(ctx, batch)
	return err
}

// Return only rows inserted by the committed transaction. Conflicts are durable duplicates.
func (s *PostgresStore) PersistBatchConfirmed(ctx context.Context, batch []events.Event) ([]events.Event, error) {
	if len(batch) == 0 {
		return nil, nil
	}
	if s == nil || s.pool == nil {
		return nil, errors.New("postgres not configured")
	}
	started := time.Now()
	inserted, err := s.writeBatchOnce(ctx, batch)
	s.writeNanos.Add(time.Since(started).Nanoseconds())
	if err != nil {
		s.writeErrors.Add(1)
	}
	return inserted, err
}

// Retry only failures for which repeating the idempotent transaction can help.
func IsRetryableWrite(err error) bool {
	if errors.Is(err, context.Canceled) {
		return false
	}
	if errors.Is(err, context.DeadlineExceeded) {
		return true
	}
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		code := pgErr.Code
		return strings.HasPrefix(code, "08") || strings.HasPrefix(code, "40") || strings.HasPrefix(code, "53") || code == "55P03" || code == "57P01" || code == "57P02" || code == "57P03"
	}
	var netErr net.Error
	return errors.As(err, &netErr) || pgconn.SafeToRetry(err) || pgconn.Timeout(err)
}

func (s *PostgresStore) writeBatchOnce(ctx context.Context, batch []events.Event) ([]events.Event, error) {
	c, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()

	b := &pgx.Batch{}
	const sqlStmt = `
INSERT INTO analytics.events
  (event_id, event_name, schema_version, occurred_at, system, service, environment,
   session_id, user_id, page_id, trace_id, origin, properties)
VALUES ($1, $2, '1.0', $3, $4, $5, $6, $7, NULLIF($8, ''), $9, $10, 'go_engine', $11::jsonb)
ON CONFLICT (event_id) DO NOTHING`

	for _, ev := range batch {
		sysName := "adtis_principal"
		if ev.Category == "child_system" {
			sysName = "sistema_filho"
		}
		svc := ev.Module
		if svc == "" {
			svc = "adtis-analytics-go"
		}
		sess := ev.SessionID
		if sess == "" {
			sess = "go-pipeline"
		}
		page := ev.Route
		if page == "" {
			page = "/"
		}
		props, _ := json.Marshal(map[string]any{
			"category":    ev.Category,
			"module":      ev.Module,
			"duration_ms": ev.DurationMs,
			"status_code": ev.StatusCode,
			"metadata":    ev.Metadata,
		})
		b.Queue(
			sqlStmt,
			ev.EventID,
			ev.Name,
			ev.Timestamp,
			sysName,
			svc,
			s.environment,
			sess,
			ev.ActorID,
			page,
			ev.EventID,
			string(props),
		)
	}

	tx, err := s.pool.Begin(c)
	if err != nil {
		return nil, err
	}
	defer func() {
		rollbackCtx, stop := context.WithTimeout(context.WithoutCancel(c), time.Second)
		defer stop()
		tx.Rollback(rollbackCtx)
	}()
	br := tx.SendBatch(c, b)

	inserted := make([]events.Event, 0, len(batch))
	for _, ev := range batch {
		tag, err := br.Exec()
		if err != nil {
			br.Close()
			return nil, err
		}
		if tag.RowsAffected() > 0 {
			inserted = append(inserted, ev)
		}
	}
	if err := br.Close(); err != nil {
		return nil, err
	}
	if err := tx.Commit(c); err != nil {
		return nil, err
	}
	if len(inserted) > 0 {
		s.persistedTotal.Add(int64(len(inserted)))
	}
	return inserted, nil
}

func (s *PostgresStore) RecoverRecent(ctx context.Context, ring *RingStore, limit int) (int, int64, error) {
	if s == nil || s.pool == nil || ring == nil {
		return 0, 0, nil
	}
	if limit <= 0 || limit > MaxStoredEvents {
		limit = MaxStoredEvents
	}

	c, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	rows, err := s.pool.Query(c, `
SELECT event_id, seq, event_name, occurred_at, system, service, session_id,
       COALESCE(user_id, '') AS user_id, page_id, properties
  FROM analytics.events
 WHERE occurred_at >= now() - interval '24 hours'
 ORDER BY seq DESC
 LIMIT $1`, limit)
	if err != nil {
		return 0, 0, err
	}
	defer rows.Close()

	var desc []events.Event
	var maxSeq int64
	for rows.Next() {
		var (
			eventID   string
			seq       int64
			name      string
			occurred  time.Time
			sysName   string
			service   string
			sessionID string
			userID    string
			pageID    string
			propsRaw  []byte
		)
		if err := rows.Scan(&eventID, &seq, &name, &occurred, &sysName, &service, &sessionID, &userID, &pageID, &propsRaw); err != nil {
			return 0, 0, err
		}
		if seq > maxSeq {
			maxSeq = seq
		}
		ev := eventFromRow(eventID, name, occurred, sysName, service, sessionID, userID, pageID, propsRaw)
		desc = append(desc, ev)
	}
	if err := rows.Err(); err != nil {
		return 0, 0, err
	}

	// Inverter para ordem cronológica crescente no ring buffer
	asc := make([]events.Event, len(desc))
	for i := range desc {
		asc[i] = desc[len(desc)-1-i]
	}
	ring.AppendBatch(asc)
	s.recoveredTotal.Store(int64(len(asc)))
	s.checkpointSeq.Store(maxSeq)
	return len(asc), maxSeq, nil
}

func (s *PostgresStore) QueryIndicators(ctx context.Context, limit int) (IndicatorSummary, error) {
	if s == nil || s.pool == nil {
		return IndicatorSummary{}, errors.New("postgres not configured")
	}
	if limit <= 0 || limit > 100 {
		limit = 20
	}

	c, cancel := context.WithTimeout(ctx, queryTimeout)
	defer cancel()

	byCat := make(map[string]int)
	byMod := make(map[string]int)
	byHour := make(map[string]int)

	catRows, err := s.pool.Query(c, `
SELECT COALESCE(NULLIF(properties->>'category', ''), CASE WHEN system='sistema_filho' THEN 'child_system' ELSE 'product' END) AS cat,
       count(*)::int AS cnt
  FROM analytics.events
 WHERE occurred_at >= now() - interval '24 hours'
 GROUP BY 1`)
	if err != nil {
		return IndicatorSummary{}, err
	}
	for catRows.Next() {
		var cat string
		var cnt int
		if err := catRows.Scan(&cat, &cnt); err == nil {
			byCat[cat] = cnt
		}
	}
	catRows.Close()

	modRows, err := s.pool.Query(c, `
SELECT COALESCE(NULLIF(properties->>'module', ''), NULLIF(service, ''), 'core') AS mod,
       count(*)::int AS cnt
  FROM analytics.events
 WHERE occurred_at >= now() - interval '24 hours'
 GROUP BY 1
 LIMIT 50`)
	if err == nil {
		for modRows.Next() {
			var mod string
			var cnt int
			if err := modRows.Scan(&mod, &cnt); err == nil {
				byMod[mod] = cnt
			}
		}
		modRows.Close()
	}

	hrRows, err := s.pool.Query(c, `
SELECT to_char(date_trunc('hour', occurred_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD"T"HH24:00"Z"') AS hr,
       count(*)::int AS cnt
  FROM analytics.events
 WHERE occurred_at >= now() - interval '24 hours'
 GROUP BY 1
 ORDER BY 1 DESC
 LIMIT 24`)
	if err == nil {
		for hrRows.Next() {
			var hr string
			var cnt int
			if err := hrRows.Scan(&hr, &cnt); err == nil {
				byHour[hr] = cnt
			}
		}
		hrRows.Close()
	}

	recentRows, err := s.pool.Query(c, `
SELECT event_id, event_name, occurred_at, system, service, session_id,
       COALESCE(user_id, ''), page_id, properties
  FROM analytics.events
 ORDER BY seq DESC
 LIMIT $1`, limit)
	if err != nil {
		return IndicatorSummary{}, err
	}
	defer recentRows.Close()

	var recent []events.Event
	for recentRows.Next() {
		var (
			eventID, name, sysName, service, sessionID, userID, pageID string
			occurred                                                   time.Time
			propsRaw                                                   []byte
		)
		if err := recentRows.Scan(&eventID, &name, &occurred, &sysName, &service, &sessionID, &userID, &pageID, &propsRaw); err == nil {
			recent = append(recent, eventFromRow(eventID, name, occurred, sysName, service, sessionID, userID, pageID, propsRaw))
		}
	}

	var total24h int
	for _, v := range byCat {
		total24h += v
	}

	return IndicatorSummary{
		StoredEvents: total24h,
		ByCategory:   byCat,
		ByModule:     byMod,
		ByHour:       byHour,
		RecentEvents: recent,
	}, nil
}

func eventFromRow(eventID, name string, occurred time.Time, sysName, service, sessionID, userID, pageID string, propsRaw []byte) events.Event {
	var props map[string]any
	if len(propsRaw) > 0 {
		_ = json.Unmarshal(propsRaw, &props)
	}
	cat := "product"
	if sysName == "sistema_filho" {
		cat = "child_system"
	}
	if v, ok := props["category"].(string); ok && v != "" {
		cat = v
	}
	mod := service
	if v, ok := props["module"].(string); ok && v != "" {
		mod = v
	}
	var dur float64
	switch v := props["duration_ms"].(type) {
	case float64:
		dur = v
	case string:
		dur, _ = strconv.ParseFloat(v, 64)
	}
	var statusCode int
	if v, ok := props["status_code"].(float64); ok {
		statusCode = int(v)
	}
	var meta map[string]any
	if m, ok := props["metadata"].(map[string]any); ok {
		meta = m
	}
	return events.Event{
		EventID:    eventID,
		Category:   cat,
		Name:       name,
		Module:     mod,
		Route:      pageID,
		ActorID:    userID,
		SessionID:  sessionID,
		DurationMs: dur,
		StatusCode: statusCode,
		Timestamp:  occurred.UTC(),
		Metadata:   meta,
	}
}
