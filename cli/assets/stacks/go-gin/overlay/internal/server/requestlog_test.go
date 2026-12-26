package server

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"sync"
	"testing"

	"api/internal/logging"

	"github.com/gin-gonic/gin"
)

type buffer struct {
	mu  sync.Mutex
	out bytes.Buffer
}

func (b *buffer) Write(p []byte) (int, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	return b.out.Write(p)
}

func (b *buffer) lines(t *testing.T) []map[string]any {
	t.Helper()
	var lines []map[string]any
	for _, text := range strings.Split(strings.TrimSpace(b.out.String()), "\n") {
		if text == "" {
			continue
		}
		var line map[string]any
		if err := json.Unmarshal([]byte(text), &line); err != nil {
			t.Fatalf("not JSON: %q", text)
		}
		lines = append(lines, line)
	}
	return lines
}

func probe() (http.Handler, *buffer) {
	logs := &buffer{}
	logger := logging.New(logs, "json")
	return New(Options{
		Pinger: up(),
		Logger: logger,
		Routes: []func(*gin.RouterGroup){func(api *gin.RouterGroup) {
			api.GET("/probe", func(c *gin.Context) {
				logger.InfoContext(c.Request.Context(), "working")
				c.Status(http.StatusNoContent)
			})
			api.GET("/fail", func(c *gin.Context) {
				_ = c.Error(errors.New(`relation "items" does not exist`))
				Fail(c, http.StatusInternalServerError, "Internal server error")
			})
		}},
	}), logs
}

func serveRequest(handler http.Handler, method, path string, header http.Header, body string) *httptest.ResponseRecorder {
	request := httptest.NewRequest(method, path, strings.NewReader(body))
	for name, values := range header {
		request.Header[name] = values
	}
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	return recorder
}

func withID(id string) http.Header { return http.Header{"X-Request-Id": {id}} }

var wellFormed = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)

// [LG-01] An id is made, returned and put on every line of the request.
func TestARequestGetsAnID(t *testing.T) {
	handler, logs := probe()
	id := serveRequest(handler, http.MethodGet, "/api/probe", nil, "").Header().Get("X-Request-Id")
	lines := logs.lines(t)
	if !wellFormed.MatchString(id) || len(lines) != 2 || lines[0]["requestId"] != id || lines[1]["requestId"] != id {
		t.Fatalf("id %q, lines %v", id, lines)
	}
	line := lines[1]
	if line["level"] != "info" || line["msg"] != "request" || line["method"] != "GET" || line["path"] != "/api/probe" || line["status"] != float64(204) {
		t.Fatalf("got %v", line)
	}
	if _, ok := line["ms"].(float64); !ok {
		t.Fatalf("no duration: %v", line)
	}
}

// [LG-02] A well-formed id of the caller is kept, any other is replaced.
func TestTheIDOfTheCallerIsCheckedFirst(t *testing.T) {
	handler, _ := probe()
	if got := serveRequest(handler, http.MethodGet, "/api/probe", withID("Abc_123-z"), "").Header().Get("X-Request-Id"); got != "Abc_123-z" {
		t.Fatalf("got %q", got)
	}
	for _, sent := range []string{"", strings.Repeat("x", 65), "a b", `{"level":"error"}`, "a\nb", "abc\n"} {
		got := serveRequest(handler, http.MethodGet, "/api/probe", withID(sent), "").Header().Get("X-Request-Id")
		if got == sent || !wellFormed.MatchString(got) {
			t.Errorf("%q gave %q", sent, got)
		}
	}
}

// [LG-03] Requests that run together keep their own ids.
func TestRequestsThatRunTogetherKeepTheirIDs(t *testing.T) {
	handler, logs := probe()
	var group sync.WaitGroup
	for _, id := range []string{"one", "two", "three"} {
		group.Add(1)
		go func() {
			defer group.Done()
			serveRequest(handler, http.MethodGet, "/api/probe?from="+id, withID(id), "")
		}()
	}
	group.Wait()
	seen := map[string]int{}
	for _, line := range logs.lines(t) {
		seen[line["requestId"].(string)]++
	}
	if len(seen) != 3 || seen["one"] != 2 || seen["two"] != 2 || seen["three"] != 2 {
		t.Fatalf("got %v", seen)
	}
}

// [LG-04] Nothing of the query, the body, the cookies or the authorization is logged.
func TestSecretsOfARequestAreNotLogged(t *testing.T) {
	handler, logs := probe()
	header := http.Header{"Cookie": {"session=private-cookie"}, "Authorization": {"Bearer private-token"}}
	serveRequest(handler, http.MethodPost, "/api/probe?token=private-query", header, "private-body")
	if output := logs.out.String(); !strings.Contains(output, `"path":"/api/probe"`) || strings.Contains(output, "private-") {
		t.Fatalf("got %q", output)
	}
}

// [LG-06] A 500 is logged once, with its cause and the id of the request.
func TestAServerErrorIsLoggedOnceWithTheID(t *testing.T) {
	handler, logs := probe()
	serveRequest(handler, http.MethodGet, "/api/fail", withID("trace-500"), "")
	var failed []map[string]any
	for _, line := range logs.lines(t) {
		if line["level"] == "error" {
			failed = append(failed, line)
		}
	}
	if len(failed) != 1 || failed[0]["requestId"] != "trace-500" || !strings.Contains(failed[0]["msg"].(string), "does not exist") {
		t.Fatalf("got %v", failed)
	}
}

// The health check is called all the time: only its failures are worth a line.
func TestAHealthyCheckIsNotLogged(t *testing.T) {
	logs := &buffer{}
	call(t, New(Options{Pinger: up(), Logger: slog.New(slog.NewJSONHandler(logs, nil))}), http.MethodGet, "/api/health")
	if logs.out.Len() != 0 {
		t.Fatalf("got %q", logs.out.String())
	}
}

func TestAFailedHealthCheckIsLogged(t *testing.T) {
	logs := &buffer{}
	down := pinger(func(context.Context) error { return errors.New("connection refused") })
	call(t, New(Options{Pinger: down, Logger: logging.New(logs, "json")}), http.MethodGet, "/api/health")
	if lines := logs.lines(t); len(lines) != 1 || lines[0]["status"] != float64(503) {
		t.Fatalf("got %v", lines)
	}
}
