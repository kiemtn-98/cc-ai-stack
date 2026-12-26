package app

import (
	"errors"
	"log/slog"

	"api/internal/auth"
	"api/internal/config"
	"api/internal/logging"

	"github.com/gin-gonic/gin"
)

// protect returns the routes of the API: those of sign-in, and the given ones behind it.
func protect(_ config.Config, database Database, getenv func(string) string, routes ...func(*gin.RouterGroup)) ([]func(*gin.RouterGroup), error) {
	// Read here, so a missing secret stops the start-up instead of the first sign-in.
	settings, err := auth.LoadSettings(getenv)
	if err != nil {
		return nil, err
	}
	accounts, ok := database.(interface{ Accounts() auth.Store })
	if !ok {
		return nil, errors.New("the database keeps no accounts")
	}
	service := auth.NewService(accounts.Accounts(), settings, slog.New(logging.Wrap(slog.Default().Handler())))
	all := []func(*gin.RouterGroup){service.Routes}
	for _, register := range routes {
		all = append(all, service.Protect(register))
	}
	return all, nil
}
