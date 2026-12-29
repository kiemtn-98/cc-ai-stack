package events

import "github.com/gin-gonic/gin"

// subscriber tells who holds a stream, how many they may hold, and whether they may keep it.
// Without sign-in every caller counts as one, so this limits the streams of the whole server.
func subscriber(*gin.Context) Subscriber {
	return Subscriber{Limit: 100, Valid: func() bool { return true }}
}
