package app

import (
	"log/slog"

	"api/internal/config"
	"api/internal/events"

	"github.com/gin-gonic/gin"
)

// live adds the stream of changes to the routes of the resources, and returns what ends the open streams.
func live(cfg config.Config, logger *slog.Logger, routes ...func(*gin.RouterGroup)) ([]func(*gin.RouterGroup), func()) {
	hub := events.New(cfg.DatabaseURL, logger)
	return append(routes, hub.Routes), hub.Stop
}
