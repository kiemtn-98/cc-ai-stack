// Package app is the program: "serve" runs the HTTP server, "migrate" applies the database migrations.
package app

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"os/signal"
	"syscall"
	"time"

	"api/internal/config"
	"api/internal/db"
	"api/internal/items"
	"api/internal/logging"
	"api/internal/observability"
	"api/internal/server"

	"github.com/gin-gonic/gin"
)

// shutdownTimeout is how long a running request may take to finish after SIGTERM, which the
// platforms send when they replace a version.
const shutdownTimeout = 10 * time.Second

// Database is what the program needs from the database.
type Database interface {
	server.Pinger
	Items() items.Store
	Migrate(ctx context.Context) error
	Close() error
}

// Options are the parts of the environment a test replaces.
type Options struct {
	Getenv         func(string) string
	Stdout, Stderr io.Writer
	// Spec is the OpenAPI document.
	Spec []byte
	// Open prepares the database. The default opens PostgreSQL.
	Open func(url string) (Database, error)
	// Listening is called with the address of the server once it accepts connections.
	Listening func(addr net.Addr)
}

func openPostgres(url string) (Database, error) { return db.Open(url) }

// Run executes one command and returns the exit status of the process.
func Run(ctx context.Context, args []string, o Options) int {
	format := o.Getenv("LOG_FORMAT")
	logger := logging.New(o.Stdout, format)
	slog.SetDefault(logger)
	failures := logging.New(o.Stderr, format)
	command := "serve"
	if len(args) > 0 {
		command = args[0]
	}
	tool := commands[command]
	if command != "serve" && command != "migrate" && tool == nil {
		fmt.Fprintf(o.Stderr, "unknown command %q: use \"serve\" or \"migrate\"\n", command)
		return 2
	}
	cfg, err := config.Load(o.Getenv)
	if err == nil {
		err = checkUploads(o.Getenv)
	}
	if err != nil {
		failures.Error("configuration error: " + err.Error())
		return 1
	}
	open := o.Open
	if open == nil {
		open = openPostgres
	}
	database, err := open(cfg.DatabaseURL)
	if err != nil {
		failures.Error("database error: " + err.Error())
		return 1
	}
	defer database.Close()

	if tool != nil {
		if err := tool(ctx, cfg, database, o, args[1:]); err != nil {
			failures.Error(err.Error())
			return 1
		}
		return 0
	}
	if command == "migrate" {
		// The server never migrates: this is the step the deploy pipeline runs on its own, after a backup.
		if err := database.Migrate(ctx); err != nil {
			failures.Error("migration failed: " + err.Error())
			return 1
		}
		return 0
	}
	if err := serve(ctx, cfg, database, o, logger); err != nil {
		failures.Error("server error: " + err.Error())
		return 1
	}
	return 0
}

// serve answers requests until SIGTERM or SIGINT, then lets the running ones finish.
func serve(ctx context.Context, cfg config.Config, database Database, o Options, logger *slog.Logger) error {
	ctx, stop := signal.NotifyContext(ctx, syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	reporting, flush, err := observability.Setup(cfg.SentryDSN)
	if err != nil {
		return err
	}
	defer flush()

	resources, err := uploads(database, o.Getenv, items.Routes(database.Items()))
	if err != nil {
		return err
	}
	resources, endLive := live(cfg, logger, resources...)
	defer endLive()
	routes, err := protect(cfg, database, o.Getenv, resources...)
	if err != nil {
		return err
	}

	handler := server.New(server.Options{
		Pinger:      database,
		Routes:      routes,
		Middleware:  []gin.HandlerFunc{reporting},
		CORSOrigins: cfg.CORSOrigins,
		Spec:        o.Spec,
		Logger:      logger,
	})
	listener, err := net.Listen("tcp", ":"+cfg.Port)
	if err != nil {
		return err
	}
	httpServer := &http.Server{Handler: handler, ReadHeaderTimeout: 10 * time.Second}
	// Requests that never end by themselves are ended when the shutdown starts.
	httpServer.RegisterOnShutdown(endLive)
	failed := make(chan error, 1)
	go func() { failed <- httpServer.Serve(listener) }()
	logger.Info("listening", "addr", listener.Addr().String())
	if o.Listening != nil {
		o.Listening(listener.Addr())
	}

	select {
	case err := <-failed:
		return err
	case <-ctx.Done():
	}
	logger.Info("shutting down")
	shutdown, cancel := context.WithTimeout(context.Background(), shutdownTimeout)
	defer cancel()
	if err := httpServer.Shutdown(shutdown); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}
