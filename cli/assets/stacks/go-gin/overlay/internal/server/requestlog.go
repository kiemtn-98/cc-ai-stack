package server

import (
	"crypto/rand"
	"log/slog"
	"net/http"
	"regexp"
	"time"

	"api/internal/logging"

	"github.com/gin-gonic/gin"
)

// An id of the caller is kept only in this form, so that it cannot forge log lines.
var requestIDForm = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)

// requestLog gives every request an id, returned in X-Request-Id, and writes one line when it ends.
// The line has no query string, body or header: they carry personal data and secrets.
func requestLog(logger *slog.Logger) gin.HandlerFunc {
	return func(c *gin.Context) {
		id := c.GetHeader("X-Request-Id")
		if !requestIDForm.MatchString(id) {
			id = rand.Text()
		}
		c.Header("X-Request-Id", id)
		ctx := logging.WithRequestID(c.Request.Context(), id)
		c.Request = c.Request.WithContext(ctx)
		start := time.Now()
		c.Next()
		status := c.Writer.Status()
		// A handler that failed on its own left the cause in c.Errors. A panic is logged by the recovery.
		if status >= http.StatusInternalServerError && len(c.Errors) > 0 {
			logger.ErrorContext(ctx, c.Errors.Last().Error())
		}
		// The health check is called all the time: only its failures are worth a line.
		if c.Request.URL.Path == "/api/health" && status < http.StatusBadRequest {
			return
		}
		logger.InfoContext(ctx, "request", "method", c.Request.Method, "path", c.Request.URL.Path, "status", status, "ms", time.Since(start).Milliseconds())
	}
}
