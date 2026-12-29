package files

import (
	"bufio"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

// A read deadline belongs to a real connection, so these tests use one.
const wait = 300 * time.Millisecond

func (f fixture) serve(t *testing.T) *httptest.Server {
	f.service.idle = wait
	server := httptest.NewServer(f.engine)
	t.Cleanup(server.Close)
	return server
}

type client struct {
	t      *testing.T
	conn   net.Conn
	reader *bufio.Reader
}

func dial(t *testing.T, server *httptest.Server) client {
	conn, err := net.Dial("tcp", server.Listener.Addr().String())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = conn.Close() })
	return client{t, conn, bufio.NewReader(conn)}
}

// begin sends the headers of an upload of the given length, and the first part of its body.
func (c client) begin(length int, part []byte) {
	if _, err := fmt.Fprintf(c.conn, "POST /api/files?name=a.pdf HTTP/1.1\r\nHost: api\r\nContent-Length: %d\r\n\r\n%s", length, part); err != nil {
		c.t.Fatal(err)
	}
}

func (c client) answer() *http.Response {
	_ = c.conn.SetReadDeadline(time.Now().Add(10 * wait))
	response, err := http.ReadResponse(c.reader, nil)
	if err != nil {
		c.t.Fatal("no answer:", err)
	}
	if _, err := io.Copy(io.Discard, response.Body); err != nil {
		c.t.Fatal(err)
	}
	return response
}

func TestAnUploadThatStopsArrivingIsCutOff(t *testing.T) {
	f := setup(t)
	c := dial(t, f.serve(t))
	c.begin(100, pdf(20))
	if response := c.answer(); response.StatusCode != http.StatusBadRequest || !response.Close {
		t.Fatal(response.StatusCode, response.Close)
	}
	// The handler answers before its deferred clean-up is done; the next test of the folder waits for it.
	for end := time.Now().Add(time.Second); len(f.stored(t, "tmp")) > 0 && time.Now().Before(end); {
		time.Sleep(10 * time.Millisecond)
	}
	if kept, rows := append(f.stored(t, ""), f.stored(t, "tmp")...), f.store.of(1); len(kept) != 0 || len(rows) != 0 {
		t.Fatal("left behind:", kept, rows)
	}
}

func TestHungUploadsGiveTheirPlacesBack(t *testing.T) {
	f := setup(t)
	server := f.serve(t)
	var hung []client
	for range uploadsAtOnce {
		c := dial(t, server)
		c.begin(100, pdf(20))
		hung = append(hung, c)
	}
	for _, c := range hung {
		c.answer()
	}
	c := dial(t, server)
	c.begin(20, pdf(20))
	if code := c.answer().StatusCode; code != http.StatusCreated {
		t.Fatal(code)
	}
}

func TestASlowUploadThatKeepsArrivingIsTaken(t *testing.T) {
	f := setup(t)
	c := dial(t, f.serve(t))
	content := pdf(48)
	c.begin(len(content), content[:8])
	// Eight pauses of a third of the limit: together far longer than it.
	for i := 8; i < len(content); i += 5 {
		time.Sleep(wait / 3)
		if _, err := c.conn.Write(content[i:min(i+5, len(content))]); err != nil {
			t.Fatal(err)
		}
	}
	if code := c.answer().StatusCode; code != http.StatusCreated {
		t.Fatal(code)
	}
}

func TestARefusalArrivesWhileTheBodyIsNotSent(t *testing.T) {
	f := setup(t)
	f.service.running[1] = uploadsAtOnce
	c := dial(t, f.serve(t))
	c.begin(100, pdf(20))
	if code := c.answer().StatusCode; code != http.StatusTooManyRequests {
		t.Fatal(code)
	}
}

func TestTheNextRequestOfAConnectionHasNoLeftoverLimit(t *testing.T) {
	f := setup(t)
	c := dial(t, f.serve(t))
	for range 2 {
		c.begin(20, pdf(20))
		if response := c.answer(); response.StatusCode != http.StatusCreated || response.Close {
			t.Fatal(response.StatusCode, response.Close)
		}
		time.Sleep(2 * wait)
	}
}
