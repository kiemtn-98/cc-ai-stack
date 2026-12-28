//go:build e2e

package app

import (
	"bufio"
	"context"
	"io"
	"net"
	"net/http"
	"strings"
	"testing"
	"time"

	"api/internal/db"
)

// Two copies of the API, started as the program starts them, on one database.

type copyOfAPI struct {
	url  string
	stop context.CancelFunc
	code chan int
}

func startCopy(t *testing.T) copyOfAPI {
	t.Helper()
	database := testDatabaseURL(t)
	ctx, stop := context.WithCancel(context.Background())
	listening := make(chan net.Addr, 1)
	options := Options{
		Getenv: testEnv(func(key string) string {
			return map[string]string{"DATABASE_URL": database, "PORT": "0"}[key]
		}),
		Stdout: io.Discard, Stderr: io.Discard,
		Listening: func(addr net.Addr) { listening <- addr },
	}
	if code := Run(ctx, []string{"migrate"}, options); code != 0 {
		t.Fatalf("migrate exited %d", code)
	}
	code := make(chan int, 1)
	go func() { code <- Run(ctx, []string{"serve"}, options) }()
	t.Cleanup(stop)
	select {
	case addr := <-listening:
		_, port, err := net.SplitHostPort(addr.String())
		if err != nil {
			t.Fatal(err)
		}
		return copyOfAPI{url: "http://localhost:" + port, stop: stop, code: code}
	case <-time.After(10 * time.Second):
		t.Fatal("the API did not start")
		return copyOfAPI{}
	}
}

// listen opens a stream and returns what waits for a line on it.
func listen(t *testing.T, url, cookies string) (*http.Response, func(expected string) []string) {
	t.Helper()
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	t.Cleanup(cancel)
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, url+"/api/events", nil)
	if err != nil {
		t.Fatal(err)
	}
	request.Header.Set("Cookie", cookies)
	response, err := http.DefaultClient.Do(request)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { response.Body.Close() })
	lines := bufio.NewScanner(response.Body)
	return response, func(expected string) []string {
		t.Helper()
		var seen []string
		for lines.Scan() {
			seen = append(seen, lines.Text())
			if lines.Text() == expected {
				return seen
			}
		}
		t.Fatalf("the stream ended without %q: %v (%v)", expected, seen, lines.Err())
		return nil
	}
}

func addItem(t *testing.T, url, cookies string) {
	t.Helper()
	request, err := http.NewRequest(http.MethodPost, url+"/api/items", strings.NewReader(`{"title":"live"}`))
	if err != nil {
		t.Fatal(err)
	}
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Cookie", cookies)
	response, err := http.DefaultClient.Do(request)
	if err != nil || response.StatusCode != http.StatusCreated {
		t.Fatalf("could not add an item: %v %v", response, err)
	}
	response.Body.Close()
}

// [RT-11] [RT-12] [RT-15] [RT-17]
func TestAnnouncesChangesToTheClientsOfEveryCopy(t *testing.T) {
	one, two := startCopy(t), startCopy(t)
	cookies := signedIn(t, one.url)

	// A copy starts to listen with its first stream: both do, before anything is written.
	_, onOne := listen(t, one.url, cookies)
	onOne("data: *")
	_, onTwo := listen(t, two.url, cookies)
	onTwo("data: *")
	addItem(t, one.url, cookies)
	onTwo("data: items")
	onOne("data: items")

	opened, err := db.Open(testDatabaseURL(t))
	if err != nil {
		t.Fatal(err)
	}
	defer opened.Close()
	database := opened.SQL()
	// What a transaction that is undone wrote is not announced: the marker sent after it arrives first.
	undone, err := database.Begin()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := undone.Exec("INSERT INTO items (title) VALUES ('undone')"); err != nil {
		t.Fatal(err)
	}
	if err := undone.Rollback(); err != nil {
		t.Fatal(err)
	}
	if _, err := database.Exec("SELECT pg_notify('app_events', 'marker')"); err != nil {
		t.Fatal(err)
	}
	if seen := strings.Join(onOne("data: marker"), "\n"); strings.Contains(seen, "data: items") {
		t.Fatalf("an undone change was announced: %q", seen)
	}

	// The database drops the listening connections, and they come back.
	if _, err := database.Exec("SELECT pg_terminate_backend(pid) FROM pg_stat_activity " +
		"WHERE datname = current_database() AND query LIKE 'LISTEN %'"); err != nil {
		t.Fatal(err)
	}
	onTwo("data: *")
	addItem(t, one.url, cookies)
	onTwo("data: items")

	checkLimits(t, one.url)

	asked := time.Now()
	one.stop()
	select {
	case code := <-one.code:
		// Well before the 10 seconds after which the server gives up on open requests.
		if code != 0 || time.Since(asked) > 4*time.Second {
			t.Fatalf("exited %d after %v", code, time.Since(asked))
		}
	case <-time.After(15 * time.Second):
		t.Fatal("the API did not stop while a stream was open")
	}
}
