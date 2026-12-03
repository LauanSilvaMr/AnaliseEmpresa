package storage

import (
	"sync"

	"adtis-v4/services/analytics-go/internal/events"
)

const MaxStoredEvents = 10000

// IndicatorSummary agrega visualizações de alto desempenho para dashboards em tempo real.
type IndicatorSummary struct {
	StoredEvents int            `json:"stored_events"`
	ByCategory   map[string]int `json:"by_category"`
	ByModule     map[string]int `json:"by_module"`
	ByHour       map[string]int `json:"by_hour"`
	RecentEvents []events.Event `json:"recent_events"`
}

// RingStore mantém ring-buffer limitado em memória + agregadores incrementais protegidos por RWMutex.
type RingStore struct {
	mu         sync.RWMutex
	ring       []events.Event
	pos        int
	full       bool
	byCategory map[string]int
	byModule   map[string]int
	byHour     map[string]int
}

func NewRingStore() *RingStore {
	return &RingStore{
		ring:       make([]events.Event, MaxStoredEvents),
		byCategory: make(map[string]int),
		byModule:   make(map[string]int),
		byHour:     make(map[string]int),
	}
}

func (s *RingStore) AppendBatch(batch []events.Event) {
	if len(batch) == 0 {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()

	for _, ev := range batch {
		s.ring[s.pos] = ev
		s.pos = (s.pos + 1) % MaxStoredEvents
		if s.pos == 0 {
			s.full = true
		}

		s.byCategory[ev.Category]++
		mod := ev.Module
		if mod == "" {
			mod = "core"
		}
		if len(s.byModule) < 200 || s.byModule[mod] > 0 {
			s.byModule[mod]++
		}

		hourBucket := ev.Timestamp.UTC().Format("2006-01-02T15:00Z")
		if len(s.byHour) > 48 {
			s.pruneOldHours()
		}
		s.byHour[hourBucket]++
	}
}

func (s *RingStore) pruneOldHours() {
	var oldest string
	for k := range s.byHour {
		if oldest == "" || k < oldest {
			oldest = k
		}
	}
	if oldest != "" {
		delete(s.byHour, oldest)
	}
}

func (s *RingStore) Indicators(limit int) IndicatorSummary {
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	s.mu.RLock()
	defer s.mu.RUnlock()

	total := s.pos
	if s.full {
		total = MaxStoredEvents
	}

	cats := make(map[string]int, len(s.byCategory))
	for k, v := range s.byCategory {
		cats[k] = v
	}
	mods := make(map[string]int, len(s.byModule))
	for k, v := range s.byModule {
		mods[k] = v
	}
	hours := make(map[string]int, len(s.byHour))
	for k, v := range s.byHour {
		hours[k] = v
	}

	count := min(limit, total)
	recent := make([]events.Event, 0, count)
	for i := 0; i < count; i++ {
		idx := (s.pos - 1 - i + MaxStoredEvents) % MaxStoredEvents
		recent = append(recent, s.ring[idx])
	}

	return IndicatorSummary{
		StoredEvents: total,
		ByCategory:   cats,
		ByModule:     mods,
		ByHour:       hours,
		RecentEvents: recent,
	}
}
