package app

import (
	"context"

	"api/internal/config"

	"github.com/gin-gonic/gin"
)

// command is a task of the program next to "serve" and "migrate".
type command func(ctx context.Context, cfg config.Config, database Database, o Options, args []string) error

// File uploads plug in here (data.storage): their routes, and the command that cleans up after them.
var commands = map[string]command{}

// checkUploads reads the settings of the uploaded files, before anything else is done.
func checkUploads(_ func(string) string) error { return nil }

// uploads returns the routes of the resources, with those of the uploaded files once the project has them.
func uploads(_ Database, _ func(string) string, routes ...func(*gin.RouterGroup)) ([]func(*gin.RouterGroup), error) {
	return routes, nil
}
