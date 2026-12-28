// Package files keeps the uploaded files: their rows in the database, their content on the disk.
package files

import (
	"fmt"
	"path/filepath"
	"strconv"
)

const (
	megabyte = 1 << 20
	// Far above any real limit; twice this still fits the type.
	largestSetting = 1 << 50
)

// Settings are read once, when the program starts.
type Settings struct {
	Dir                  string
	MaxBytes, QuotaBytes int64
}

func bytesOf(getenv func(string) string, name string, fallback int64) (int64, error) {
	value := getenv(name)
	if value == "" {
		return fallback, nil
	}
	size, err := strconv.ParseInt(value, 10, 64)
	if err != nil || size < 1 || size > largestSetting {
		return 0, fmt.Errorf("%s must be a number of bytes greater than 0", name)
	}
	return size, nil
}

// LoadSettings reads FILES_DIR, FILES_MAX_BYTES and FILES_QUOTA_BYTES.
func LoadSettings(getenv func(string) string) (Settings, error) {
	// In a container FILES_DIR points at the volume; on your machine the files stay next to the app.
	dir := getenv("FILES_DIR")
	if dir == "" {
		dir = filepath.Join("data", "files")
	}
	largest, err := bytesOf(getenv, "FILES_MAX_BYTES", 10*megabyte)
	if err != nil {
		return Settings{}, err
	}
	quota, err := bytesOf(getenv, "FILES_QUOTA_BYTES", 500*megabyte)
	if err != nil {
		return Settings{}, err
	}
	return Settings{Dir: dir, MaxBytes: largest, QuotaBytes: quota}, nil
}
