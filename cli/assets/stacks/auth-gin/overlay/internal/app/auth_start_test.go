package app

import (
	"context"
	"strings"
	"testing"
)

// [C-API-15] The program itself stops, not only the function that reads the variables.
func TestDoesNotServeWithoutASecret(t *testing.T) {
	h := newHarness(nil, nil)
	h.options.Getenv = env(map[string]string{"DATABASE_URL": "postgresql://app:app@localhost/app", "PORT": "0"})
	if code := Run(context.Background(), []string{"serve"}, h.options); code != 1 || !strings.Contains(h.out.String()+h.err.String(), "JWT_SECRET") {
		t.Fatalf("got %d %q %q", code, h.out.String(), h.err.String())
	}
}
