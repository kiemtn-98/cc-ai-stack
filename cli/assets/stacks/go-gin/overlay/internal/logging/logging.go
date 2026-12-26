// Package logging writes the logs: JSON lines with LOG_FORMAT=json (the containers), readable text otherwise.
package logging

import (
	"context"
	"io"
	"log/slog"
	"strings"
)

type key struct{}

// WithRequestID marks a context with the id of a request. Lines logged with it, such as with
// slog.InfoContext(c.Request.Context(), ...), carry the id.
func WithRequestID(ctx context.Context, id string) context.Context {
	return context.WithValue(ctx, key{}, id)
}

// New returns a logger that writes to w in the given format.
func New(w io.Writer, format string) *slog.Logger {
	options := &slog.HandlerOptions{ReplaceAttr: func(groups []string, a slog.Attr) slog.Attr {
		if len(groups) > 0 {
			return a
		}
		switch a.Key {
		case slog.TimeKey:
			a.Value = slog.TimeValue(a.Value.Time().UTC())
		case slog.LevelKey:
			a.Value = slog.StringValue(strings.ToLower(a.Value.String()))
		}
		return a
	}}
	if format == "json" {
		return slog.New(Wrap(slog.NewJSONHandler(w, options)))
	}
	return slog.New(Wrap(slog.NewTextHandler(w, options)))
}

// Wrap makes a handler add the id of the request. Wrapping twice adds it once.
func Wrap(handler slog.Handler) slog.Handler {
	if _, done := handler.(requestHandler); done {
		return handler
	}
	return requestHandler{handler}
}

type requestHandler struct{ slog.Handler }

func (h requestHandler) Handle(ctx context.Context, record slog.Record) error {
	if id, ok := ctx.Value(key{}).(string); ok {
		record = record.Clone()
		record.AddAttrs(slog.String("requestId", id))
	}
	return h.Handler.Handle(ctx, record)
}

func (h requestHandler) WithAttrs(attrs []slog.Attr) slog.Handler {
	return requestHandler{h.Handler.WithAttrs(attrs)}
}

func (h requestHandler) WithGroup(name string) slog.Handler {
	return requestHandler{h.Handler.WithGroup(name)}
}
