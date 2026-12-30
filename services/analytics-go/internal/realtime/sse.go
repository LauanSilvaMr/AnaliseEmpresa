package realtime

import (
	"encoding/json"
	"fmt"
	"net/http"
	"sync"
	"sync/atomic"
	"time"
)

const (
	DefaultMaxClients = 2000
	ClientBufferCap   = 64
)

type sseClient struct {
	id      uint64
	actorID string
	ch      chan []byte
}

// SSEHub distribui atualizações em tempo real com limite de conexões, heartbeat e desconexão imediata por ator.
type SSEHub struct {
	maxClients int
	mu         sync.RWMutex
	clients    map[uint64]*sseClient
	nextID     atomic.Uint64
}

func NewSSEHub(maxClients int) *SSEHub {
	if maxClients <= 0 {
		maxClients = DefaultMaxClients
	}
	return &SSEHub{
		maxClients: maxClients,
		clients:    make(map[uint64]*sseClient),
	}
}

func (h *SSEHub) ClientCount() int {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return len(h.clients)
}

func (h *SSEHub) Broadcast(eventName string, payload any) {
	raw, err := json.Marshal(payload)
	if err != nil {
		return
	}
	msg := []byte(fmt.Sprintf("event: %s\ndata: %s\n\n", eventName, raw))

	h.mu.RLock()
	slowIDs := make([]uint64, 0)
	for id, cl := range h.clients {
		select {
		case cl.ch <- msg:
		default:
			slowIDs = append(slowIDs, id)
		}
	}
	h.mu.RUnlock()

	if len(slowIDs) > 0 {
		h.mu.Lock()
		for _, id := range slowIDs {
			if cl, ok := h.clients[id]; ok {
				delete(h.clients, id)
				close(cl.ch)
			}
		}
		h.mu.Unlock()
	}
}

func (h *SSEHub) DisconnectActor(actorID string) int {
	if actorID == "" {
		return 0
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	removed := 0
	for id, cl := range h.clients {
		if cl.actorID == actorID {
			delete(h.clients, id)
			close(cl.ch)
			removed++
		}
	}
	return removed
}

func (h *SSEHub) ServeSSE(w http.ResponseWriter, r *http.Request, actorID string, initialPayload any) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, `{"error":"SSE_UNSUPPORTED"}`, http.StatusInternalServerError)
		return
	}

	h.mu.Lock()
	if len(h.clients) >= h.maxClients {
		h.mu.Unlock()
		http.Error(w, `{"error":"SSE_CAPACITY_EXCEEDED"}`, http.StatusServiceUnavailable)
		return
	}
	id := h.nextID.Add(1)
	cl := &sseClient{
		id:      id,
		actorID: actorID,
		ch:      make(chan []byte, ClientBufferCap),
	}
	h.clients[id] = cl
	h.mu.Unlock()

	defer func() {
		h.mu.Lock()
		if cur, exists := h.clients[id]; exists && cur == cl {
			delete(h.clients, id)
			close(cl.ch)
		}
		h.mu.Unlock()
	}()

	w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Connection", "keep-alive")
	w.Header().Set("X-Accel-Buffering", "no")

	if raw, err := json.Marshal(initialPayload); err == nil {
		_, _ = fmt.Fprintf(w, "event: connected\ndata: %s\n\n", raw)
		flusher.Flush()
	}

	heartbeat := time.NewTicker(20 * time.Second)
	defer heartbeat.Stop()

	for {
		select {
		case <-r.Context().Done():
			return
		case msg, open := <-cl.ch:
			if !open {
				return
			}
			if _, err := w.Write(msg); err != nil {
				return
			}
			flusher.Flush()
		case <-heartbeat.C:
			if _, err := fmt.Fprintf(w, ": heartbeat %d\n\n", time.Now().Unix()); err != nil {
				return
			}
			flusher.Flush()
		}
	}
}
