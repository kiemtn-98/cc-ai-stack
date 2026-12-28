package app

import (
	"context"
	"errors"
	"fmt"
	"slices"

	"api/internal/config"
	"api/internal/files"

	"github.com/gin-gonic/gin"
)

// command is a task of the program next to "serve" and "migrate".
type command func(ctx context.Context, cfg config.Config, database Database, o Options, args []string) error

var commands = map[string]command{"clean-files": cleanFiles}

// checkUploads reads the settings of the uploaded files, before anything else is done: the container migrates first,
// and a wrong variable must stop it there.
func checkUploads(getenv func(string) string) error {
	_, err := files.LoadSettings(getenv)
	return err
}

func filesService(database Database, getenv func(string) string) (*files.Service, error) {
	settings, err := files.LoadSettings(getenv)
	if err != nil {
		return nil, err
	}
	stored, ok := database.(interface{ Files() files.Store })
	if !ok {
		return nil, errors.New("the database keeps no files")
	}
	return files.NewService(stored.Files(), settings), nil
}

// uploads returns the routes of the resources, with those of the uploaded files.
func uploads(database Database, getenv func(string) string, routes ...func(*gin.RouterGroup)) ([]func(*gin.RouterGroup), error) {
	service, err := filesService(database, getenv)
	if err != nil {
		return nil, err
	}
	return append(routes, files.Routes(service)), nil
}

// cleanFiles is "api clean-files [--dry-run] [--force]": it removes the files nothing points to.
func cleanFiles(ctx context.Context, _ config.Config, database Database, o Options, args []string) error {
	service, err := filesService(database, o.Getenv)
	if err != nil {
		return err
	}
	dryRun := slices.Contains(args, "--dry-run")
	removed, err := service.Clean(ctx, slices.Contains(args, "--force"), dryRun)
	if err != nil {
		return err
	}
	verb := "Removed"
	if dryRun {
		verb = "Would remove"
	}
	fmt.Fprintf(o.Stdout, "%s %d files.\n", verb, removed)
	return nil
}
