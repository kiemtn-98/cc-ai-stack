package events

import (
	"bufio"
	"context"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgconn"
)

// database stands for PostgreSQL. It announces what is sent to "news", and no longer answers the statement "silent".
type database struct {
	silent      string
	news        chan string
	mu          sync.Mutex
	connections int
}

func (d *database) Exec(ctx context.Context, sql string, _ ...any) (pgconn.CommandTag, error) {
	if sql == d.silent {
		<-ctx.Done()
		return pgconn.CommandTag{}, ctx.Err()
	}
	return pgconn.CommandTag{}, nil
}

func (d *database) WaitForNotification(ctx context.Context) (*pgconn.Notification, error) {
	select {
	case topic := <-d.news:
		return &pgconn.Notification{Payload: topic}, nil
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

func (d *database) Close(context.Context) error { return nil }

func (d *database) opened() int {
	d.mu.Lock()
	defer d.mu.Unlock()
	return d.connections
}

func newHub(t *testing.T, d *database) *Hub {
	t.Helper()
	d.news = make(chan string)
	hub := New("postgresql://unused", slog.New(slog.NewTextHandler(io.Discard, nil)))
	hub.heartbeat, hub.retry, hub.answer = 20*time.Millisecond, time.Millisecond, 20*time.Millisecond
	hub.connect = func(context.Context, string) (connection, error) {
		d.mu.Lock()
		defer d.mu.Unlock()
		d.connections++
		return d, nil
	}
	t.Cleanup(hub.Stop)
	return hub
}

func next(t *testing.T, s *stream) (string, bool) {
	t.Helper()
	select {
	case topic, open := <-s.topics:
		return topic, open
	case <-time.After(2 * time.Second):
		t.Fatal("nothing arrived")
		return "", false
	}
}

// [RT-18]
func TestLimitsTheStreamsOfAnAccount(t *testing.T) {
	hub := newHub(t, &database{})
	first, _ := hub.open("1", 2)
	hub.open("1", 2)
	if _, status := hub.open("1", 2); status != http.StatusTooManyRequests {
		t.Fatalf("got %d", status)
	}
	if _, status := hub.open("2", 2); status != http.StatusOK {
		t.Fatalf("another account got %d", status)
	}
	hub.close(first)
	if _, status := hub.open("1", 2); status != http.StatusOK {
		t.Fatalf("after closing one, got %d", status)
	}
}

// [RT-15] Also when the database says nothing at all, as after a failover.
func TestListensAgainWhenTheDatabaseStopsAnswering(t *testing.T) {
	for _, silent := range []string{"SELECT 1", "LISTEN app_events"} {
		d := &database{silent: silent}
		hub := newHub(t, d)
		hub.open("1", 5)
		for end := time.Now().Add(2 * time.Second); d.opened() < 2; time.Sleep(time.Millisecond) {
			if time.Now().After(end) {
				t.Fatalf("%s: no second connection", silent)
			}
		}
	}
}

// [RT-17]
func TestEndsEveryStreamWhenStoppedAndRefusesNewOnes(t *testing.T) {
	hub := newHub(t, &database{})
	s, _ := hub.open("1", 5)
	hub.Stop()
	for open := true; open; {
		_, open = next(t, s)
	}
	if _, status := hub.open("1", 5); status != http.StatusServiceUnavailable {
		t.Fatalf("got %d", status)
	}
}

func TestClosesAClientThatDoesNotRead(t *testing.T) {
	hub := newHub(t, &database{})
	s, _ := hub.open("1", 5)
	for i := 0; i <= maxWaiting; i++ {
		hub.publish("items")
	}
	for open := true; open; {
		_, open = next(t, s)
	}
}

// [RT-20]
func TestStreamsTheChangesAndAHeartbeat(t *testing.T) {
	d := &database{}
	hub := newHub(t, d)
	gin.SetMode(gin.TestMode)
	engine := gin.New()
	// Stands for the sign-in of a project that has it.
	hub.Routes(engine.Group("/api", func(c *gin.Context) {
		c.Request.Header.Set("Authorization", "Bearer "+testToken(t))
	}))
	api := httptest.NewServer(engine)
	defer api.Close()
	response, err := http.Get(api.URL + "/api/events")
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	if kind := response.Header.Get("Content-Type"); kind != "text/event-stream" {
		t.Fatalf("got %q", kind)
	}
	lines := bufio.NewScanner(response.Body)
	until := func(expected string) {
		t.Helper()
		for lines.Scan() {
			if lines.Text() == expected {
				return
			}
		}
		t.Fatalf("the stream ended without %q: %v", expected, lines.Err())
	}
	until(": connected")
	until("data: *")
	d.news <- "items"
	until("data: items")
	until(":")
	hub.Stop()
	for lines.Scan() {
		if strings.HasPrefix(lines.Text(), "data:") {
			t.Fatalf("sent %q after the stop", lines.Text())
		}
	}
	if err := lines.Err(); err != nil && !errors.Is(err, io.EOF) {
		t.Fatal(err)
	}
}
