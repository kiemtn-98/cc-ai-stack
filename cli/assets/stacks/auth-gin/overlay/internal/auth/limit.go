package auth

import (
	"sync"
	"time"
)

const (
	attempts = 10
	window   = 15 * time.Minute
	maxKeys  = 10_000
)

type count struct {
	tries int
	until time.Time
}

// loginLimit is kept in the memory of one process: with more than one instance, each counts on its own.
type loginLimit struct {
	mu      sync.Mutex
	entries map[string]count
}

func newLoginLimit() *loginLimit { return &loginLimit{entries: map[string]count{}} }

// attempt counts before the password is checked, so attempts sent at once are counted too.
func (l *loginLimit) attempt(key string, now time.Time) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	entry, found := l.entries[key]
	if !found || !entry.until.After(now) {
		l.prune(now)
		entry = count{until: now.Add(window)}
	}
	if entry.tries >= attempts {
		return false
	}
	entry.tries++
	l.entries[key] = entry
	return true
}

func (l *loginLimit) reset(key string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	delete(l.entries, key)
}

// prune keeps made-up emails from filling the memory: expired ones go first, then any other.
func (l *loginLimit) prune(now time.Time) {
	if len(l.entries) < maxKeys {
		return
	}
	for key, entry := range l.entries {
		if !entry.until.After(now) {
			delete(l.entries, key)
		}
	}
	for key := range l.entries {
		if len(l.entries) < maxKeys {
			return
		}
		delete(l.entries, key)
	}
}
