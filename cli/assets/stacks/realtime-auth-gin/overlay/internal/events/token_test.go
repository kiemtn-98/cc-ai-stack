package events

import (
	"testing"

	"api/internal/auth"
)

// How the stream is asked for in the tests: with the token of an account.
func testToken(t *testing.T) string {
	t.Helper()
	token, err := auth.SignAccess([]byte("a-secret-of-thirty-two-characters!!"), 7)
	if err != nil {
		t.Fatal(err)
	}
	return token
}
