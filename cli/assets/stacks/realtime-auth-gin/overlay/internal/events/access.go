package events

import (
	"time"

	"api/internal/auth"

	"github.com/gin-gonic/gin"
)

// subscriber tells who holds a stream, how many they may hold, and whether they may keep it.
// The stream ends when the token it was opened with does; the client renews it and connects again.
func subscriber(c *gin.Context) Subscriber {
	account, expires := auth.StreamOf(c)
	return Subscriber{Account: account, Limit: 5, Valid: func() bool { return time.Now().Before(expires) }}
}
