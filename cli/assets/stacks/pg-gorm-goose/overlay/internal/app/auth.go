package app

import (
	"api/internal/config"

	"github.com/gin-gonic/gin"
)

// protect returns the routes of the API. Sign-in plugs in here: it adds its own routes and asks who is calling
// before the given ones answer. Until the project has it (auth), they are returned as they are.
func protect(_ config.Config, _ Database, routes ...func(*gin.RouterGroup)) []func(*gin.RouterGroup) {
	return routes
}
