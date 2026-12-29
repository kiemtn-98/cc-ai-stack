//go:build e2e

package app

import (
	"crypto/rand"
	"net/http"
	"strings"
	"testing"
	"time"
)

// Who the streams of the e2e test are opened as: a new account.

func signedIn(t *testing.T, url string) string {
	t.Helper()
	body := `{"email":"events-` + strings.ToLower(rand.Text()) + `@example.test","password":"e2e-password-1234"}`
	status, cookies := call(t, http.MethodPost, url+"/api/auth/register", body, "")
	if status != http.StatusCreated {
		t.Fatalf("register answered %d", status)
	}
	return cookies
}

// [RT-13] [RT-18] A stream needs a sign-in, and the sixth of an account is refused.
func checkLimits(t *testing.T, url string) {
	t.Helper()
	anonymous, err := http.Get(url + "/api/events")
	if err != nil {
		t.Fatal(err)
	}
	anonymous.Body.Close()
	if anonymous.StatusCode != http.StatusUnauthorized {
		t.Fatalf("without sign-in got %d", anonymous.StatusCode)
	}
	cookies := signedIn(t, url)
	for range 5 {
		_, until := listen(t, url, cookies)
		until(": connected")
	}
	started := time.Now()
	sixth, _ := listen(t, url, cookies)
	if sixth.StatusCode != http.StatusTooManyRequests {
		t.Fatalf("the sixth stream got %d after %v", sixth.StatusCode, time.Since(started))
	}
}
