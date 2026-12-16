package events

import (
	"crypto/rand"
	"encoding/hex"
	"errors"
	"strings"
	"time"
)

const MaxMetadataKeys = 24

var validCategories = map[string]bool{
	"traffic":      true,
	"product":      true,
	"business":     true,
	"child_system": true,
	"technical":    true,
}

var blockedKeySubstrings = []string{
	"password", "senha", "secret", "token", "cookie",
	"authorization", "cpf", "cnpj", "pin", "private_key",
}

// Event representa um evento analítico ou técnico normalizado no núcleo Go.
type Event struct {
	Durability string         `json:"durability,omitempty"`
	EventID    string         `json:"event_id"`
	Category   string         `json:"category"`
	Name       string         `json:"name"`
	Module     string         `json:"module,omitempty"`
	Route      string         `json:"route,omitempty"`
	ActorID    string         `json:"actor_id,omitempty"`
	SessionID  string         `json:"session_id,omitempty"`
	DurationMs float64        `json:"duration_ms,omitempty"`
	StatusCode int            `json:"status_code,omitempty"`
	Timestamp  time.Time      `json:"timestamp"`
	Metadata   map[string]any `json:"metadata,omitempty"`
}

func ValidateAndSanitize(e Event) (Event, error) {
	if e.Durability != "" && e.Durability != "critical" && e.Durability != "discardable" {
		return Event{}, errors.New("invalid event durability")
	}
	cat := strings.ToLower(strings.TrimSpace(e.Category))
	if !validCategories[cat] {
		return Event{}, errors.New("invalid event category")
	}
	name := strings.TrimSpace(e.Name)
	if len(name) < 2 || len(name) > 120 {
		return Event{}, errors.New("invalid event name")
	}

	e.Category = cat
	e.Name = name
	e.Module = truncate(strings.TrimSpace(e.Module), 80)
	e.Route = truncate(strings.TrimSpace(e.Route), 200)
	e.ActorID = truncate(strings.TrimSpace(e.ActorID), 120)
	e.SessionID = truncate(strings.TrimSpace(e.SessionID), 120)
	if e.EventID == "" {
		e.EventID = generateID()
	} else {
		e.EventID = truncate(strings.TrimSpace(e.EventID), 128)
	}
	if e.Timestamp.IsZero() {
		e.Timestamp = time.Now().UTC()
	} else {
		e.Timestamp = e.Timestamp.UTC()
	}
	if e.DurationMs < 0 {
		e.DurationMs = 0
	}

	if len(e.Metadata) > 0 {
		clean := make(map[string]any, min(len(e.Metadata), MaxMetadataKeys))
		count := 0
		for k, v := range e.Metadata {
			if count >= MaxMetadataKeys {
				break
			}
			lk := strings.ToLower(strings.TrimSpace(k))
			if lk == "" || isSensitiveKey(lk) {
				continue
			}
			clean[truncate(k, 64)] = sanitizeValue(v)
			count++
		}
		e.Metadata = clean
	}

	return e, nil
}

func isSensitiveKey(lowerKey string) bool {
	for _, sub := range blockedKeySubstrings {
		if strings.Contains(lowerKey, sub) {
			return true
		}
	}
	return false
}

func sanitizeValue(v any) any {
	switch val := v.(type) {
	case string:
		return truncate(val, 256)
	case float64, int, int64, bool:
		return val
	default:
		return nil
	}
}

func truncate(s string, max int) string {
	if len(s) <= max {
		return s
	}
	return s[:max]
}

func generateID() string {
	b := make([]byte, 12)
	if _, err := rand.Read(b); err != nil {
		return "evt_fallback"
	}
	return "evt_" + hex.EncodeToString(b)
}
