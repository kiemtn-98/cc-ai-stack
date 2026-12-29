package app

import (
	"log/slog"

	"api/internal/config"

	"github.com/gin-gonic/gin"
)

// live returns the routes of the resources and what ends their long-lived requests. Live updates plug in here
// (realtime): until the project has them, the routes are returned as they are.
func live(_ config.Config, _ *slog.Logger, routes ...func(*gin.RouterGroup)) ([]func(*gin.RouterGroup), func()) {
	return routes, func() {}
}
