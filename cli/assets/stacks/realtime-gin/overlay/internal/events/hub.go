// Package events tells the open pages which list changed: one "LISTEN" connection for this copy of the API, and what
// arrives on it goes to the open streams. They are server-sent events: "data: <list that changed>".
package events

import (
	"context"
	"io"
	"log/slog"
	"net/http"
	"sync"
	"time"

	"api/internal/server"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

const (
	channel = "app_events"
	// A client that does not read is closed instead of being queued for without end.
	maxWaiting = 100
)

// Subscriber is who holds a stream.
type Subscriber struct {
	Account string
	Limit   int
	// Valid tells whether the stream may go on.
	Valid func() bool
}

// connection is what the hub needs from PostgreSQL.
type connection interface {
	Exec(ctx context.Context, sql string, arguments ...any) (pgconn.CommandTag, error)
	WaitForNotification(ctx context.Context) (*pgconn.Notification, error)
	Close(ctx context.Context) error
}

type stream struct {
	account string
	// Closed when the stream has to end.
	topics chan string
}

// Hub holds the open streams of this copy of the API.
type Hub struct {
	url    string
	logger *slog.Logger
	// The heartbeat stays under the 30 and 60 seconds after which proxies and load balancers close a silent
	// connection. "answer" is how long PostgreSQL, or a client that is written to, may take.
	heartbeat, retry, answer time.Duration
	connect                  func(ctx context.Context, url string) (connection, error)
	subscribe                func(c *gin.Context) Subscriber

	ctx    context.Context
	cancel context.CancelFunc
	done   sync.WaitGroup

	mu        sync.Mutex
	streams   map[*stream]struct{}
	listening bool
}

// New returns a hub that connects with the first stream, so that nothing connects while nobody listens.
func New(url string, logger *slog.Logger) *Hub {
	ctx, cancel := context.WithCancel(context.Background())
	return &Hub{
		url: url, logger: logger, heartbeat: 25 * time.Second, retry: 2 * time.Second, answer: 5 * time.Second,
		connect: func(ctx context.Context, url string) (connection, error) {
			conn, err := pgx.Connect(ctx, url)
			if err != nil {
				return nil, err
			}
			return conn, nil
		},
		subscribe: subscriber,
		ctx:       ctx, cancel: cancel, streams: map[*stream]struct{}{},
	}
}

// Routes registers the stream under /api. It is not part of the REST description.
func (h *Hub) Routes(api *gin.RouterGroup) { api.GET("/events", h.serve) }

// Stop ends every stream and the listening connection. A stream never ends by itself, so without this the server
// would wait for them when it is stopped.
func (h *Hub) Stop() {
	h.mu.Lock()
	h.cancel()
	for s := range h.streams {
		h.end(s)
	}
	h.mu.Unlock()
	h.done.Wait()
}

// open adds a stream, or answers the status that refuses it.
func (h *Hub) open(account string, limit int) (*stream, int) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.ctx.Err() != nil {
		return nil, http.StatusServiceUnavailable
	}
	held := 0
	for s := range h.streams {
		if s.account == account {
			held++
		}
	}
	if held >= limit {
		return nil, http.StatusTooManyRequests
	}
	if !h.listening {
		h.listening = true
		h.done.Add(1)
		go h.listen()
	}
	s := &stream{account: account, topics: make(chan string, maxWaiting)}
	h.streams[s] = struct{}{}
	return s, http.StatusOK
}

func (h *Hub) close(s *stream) {
	h.mu.Lock()
	defer h.mu.Unlock()
	delete(h.streams, s)
}

// end must be called with the lock held.
func (h *Hub) end(s *stream) {
	delete(h.streams, s)
	close(s.topics)
}

func (h *Hub) publish(topic string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	for s := range h.streams {
		select {
		case s.topics <- topic:
		default:
			h.end(s)
		}
	}
}

func (h *Hub) listen() {
	defer h.done.Done()
	for h.ctx.Err() == nil {
		err := h.hear()
		if h.ctx.Err() != nil {
			return
		}
		h.logger.Warn("Lost the connection that hears changes, trying again: " + err.Error())
		select {
		case <-h.ctx.Done():
		case <-time.After(h.retry):
		}
	}
}

// hear listens until the connection fails.
func (h *Hub) hear() error {
	opening, cancel := context.WithTimeout(h.ctx, h.answer)
	defer cancel()
	conn, err := h.connect(opening, h.url)
	if err != nil {
		return err
	}
	defer func() {
		closing, cancel := context.WithTimeout(context.Background(), h.answer)
		defer cancel()
		_ = conn.Close(closing)
	}()
	if _, err := conn.Exec(opening, "LISTEN "+channel); err != nil {
		return err
	}
	// What changed while nothing was heard is unknown: every list is read again.
	h.publish("*")
	for {
		waiting, stopWaiting := context.WithTimeout(h.ctx, h.heartbeat)
		notification, err := conn.WaitForNotification(waiting)
		quiet := waiting.Err() != nil
		stopWaiting()
		if err == nil {
			h.publish(notification.Payload)
			continue
		}
		if h.ctx.Err() != nil || !quiet {
			return err
		}
		// A connection that only listens would not notice that the other end is gone.
		asking, stopAsking := context.WithTimeout(h.ctx, h.answer)
		_, err = conn.Exec(asking, "SELECT 1")
		stopAsking()
		if err != nil {
			return err
		}
	}
}

func (h *Hub) serve(c *gin.Context) {
	who := h.subscribe(c)
	s, status := h.open(who.Account, who.Limit)
	switch status {
	case http.StatusTooManyRequests:
		server.Fail(c, status, "Too many open streams")
		return
	case http.StatusServiceUnavailable:
		server.Fail(c, status, "The server is stopping")
		return
	}
	defer h.close(s)

	c.Header("Content-Type", "text/event-stream")
	c.Header("Cache-Control", "no-cache, no-transform")
	// For nginx, which would otherwise hold the events back.
	c.Header("X-Accel-Buffering", "no")
	control := http.NewResponseController(c.Writer)
	// A client that stops reading must not hold the handler. Cleared again: the connection is used further.
	defer func() { _ = control.SetWriteDeadline(time.Time{}) }()
	send := func(text string) bool {
		_ = control.SetWriteDeadline(time.Now().Add(h.answer))
		if _, err := io.WriteString(c.Writer, text); err != nil {
			return false
		}
		// Gin reports no error here: a write that fails cancels the context of the request, which ends the loop.
		_ = control.Flush()
		return true
	}

	beat := time.NewTicker(h.heartbeat)
	defer beat.Stop()
	for open := send(": connected\n\n"); open && who.Valid(); {
		select {
		case <-c.Request.Context().Done():
			return
		case topic, more := <-s.topics:
			open = more && send("data: "+topic+"\n\n")
		case <-beat.C:
			open = send(":\n\n")
		}
	}
}
