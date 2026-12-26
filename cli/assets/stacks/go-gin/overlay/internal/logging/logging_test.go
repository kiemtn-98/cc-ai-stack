package logging

import (
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"strings"
	"testing"
	"time"
)

// [LG-01] A line written with the context of a request carries its id, also from derived loggers.
func TestTheRequestIDIsOnEveryLineOfTheRequest(t *testing.T) {
	var out bytes.Buffer
	logger := New(&out, "json").With("component", "items").WithGroup("data")
	logger.WarnContext(WithRequestID(context.Background(), "trace-1"), "working")
	var line map[string]any
	if err := json.Unmarshal(out.Bytes(), &line); err != nil {
		t.Fatalf("not JSON: %q", out.String())
	}
	group, _ := line["data"].(map[string]any)
	if line["level"] != "warn" || line["msg"] != "working" || group["requestId"] != "trace-1" {
		t.Fatalf("got %q", out.String())
	}
	if at, err := time.Parse(time.RFC3339Nano, line["time"].(string)); err != nil || at.Location() != time.UTC {
		t.Fatalf("time %v", line["time"])
	}
}

func TestADeveloperMachineGetsReadableLines(t *testing.T) {
	var out bytes.Buffer
	New(&out, "").InfoContext(WithRequestID(context.Background(), "trace-2"), "working")
	if !strings.Contains(out.String(), "level=info msg=working requestId=trace-2") {
		t.Fatalf("got %q", out.String())
	}
}

func TestWrappingTwiceAddsTheIDOnce(t *testing.T) {
	var out bytes.Buffer
	handler := Wrap(Wrap(slog.NewJSONHandler(&out, nil)))
	slog.New(handler).InfoContext(WithRequestID(context.Background(), "trace-3"), "working")
	if strings.Count(out.String(), "trace-3") != 1 {
		t.Fatalf("got %q", out.String())
	}
}
