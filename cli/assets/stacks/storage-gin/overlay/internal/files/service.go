package files

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sync"
	"time"
)

const (
	// What one account may send at once: each upload takes disk space before its limit is checked.
	uploadsAtOnce = 3
	day           = 24 * time.Hour
	// An upload that sends nothing for this long is given up: it holds one of the places above until then.
	idleTimeout = 30 * time.Second
)

// The names this service gives its files. Nothing else is ever removed.
var keyForm = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

// refusal is an answer the client may see.
type refusal struct {
	status  int
	message string
}

func (r *refusal) Error() string { return r.message }

var (
	errFull     = &refusal{http.StatusConflict, "Not enough space left for this file"}
	errNotFound = &refusal{http.StatusNotFound, "No such file"}
)

// Service is what the routes and the clean-up do with the files.
type Service struct {
	store    Store
	settings Settings
	mutex    sync.Mutex
	running  map[int64]int
	idle     time.Duration
}

// NewService builds the service.
func NewService(store Store, settings Settings) *Service {
	return &Service{store: store, settings: settings, running: map[int64]int{}, idle: idleTimeout}
}

func newKey() (string, error) {
	var b [16]byte
	if _, err := rand.Read(b[:]); err != nil {
		return "", err
	}
	b[6] = b[6]&0x0f | 0x40
	b[8] = b[8]&0x3f | 0x80
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:]), nil
}

func (s *Service) start(owner int64) bool {
	s.mutex.Lock()
	defer s.mutex.Unlock()
	if s.running[owner] >= uploadsAtOnce {
		return false
	}
	s.running[owner]++
	return true
}

func (s *Service) done(owner int64) {
	s.mutex.Lock()
	defer s.mutex.Unlock()
	if s.running[owner]--; s.running[owner] <= 0 {
		delete(s.running, owner)
	}
}

// receive writes the body to the disk as it arrives. The size is counted here: Content-Length is only a claim.
func (s *Service) receive(body io.Reader, path string) (size int64, head []byte, err error) {
	file, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		return 0, nil, err
	}
	defer func() { err = errors.Join(err, file.Close()) }()
	buffer := make([]byte, 32<<10)
	// Past the limit the rest is read so that the client sees the answer, but not without end.
	for size <= 2*s.settings.MaxBytes {
		n, readErr := body.Read(buffer)
		size += int64(n)
		if n > 0 && size <= s.settings.MaxBytes {
			if len(head) < headBytes {
				head = append(head, buffer[:min(n, headBytes-len(head))]...)
			}
			if _, err := file.Write(buffer[:n]); err != nil {
				return size, head, err
			}
		}
		if errors.Is(readErr, io.EOF) {
			break
		}
		if readErr != nil {
			return size, head, &refusal{http.StatusBadRequest, "the upload was cut off"}
		}
	}
	if size > s.settings.MaxBytes {
		return size, head, &refusal{http.StatusRequestEntityTooLarge, fmt.Sprintf("A file may have at most %d bytes", s.settings.MaxBytes)}
	}
	return size, head, nil
}

// Upload stores one file of the account. The content is in place before the row is: a failure in between leaves a
// file nobody sees, never a row without a file.
func (s *Service) Upload(ctx context.Context, owner int64, name string, body io.Reader) (*File, error) {
	if !s.start(owner) {
		return nil, &refusal{http.StatusTooManyRequests, "Too many uploads at once"}
	}
	defer s.done(owner)
	// An account that is full sends nothing to the disk.
	used, err := s.store.Used(ctx, owner)
	if err != nil {
		return nil, err
	}
	if used >= s.settings.QuotaBytes {
		return nil, errFull
	}
	key, err := newKey()
	if err != nil {
		return nil, err
	}
	temporary := filepath.Join(s.settings.Dir, "tmp", key)
	if err := os.MkdirAll(filepath.Dir(temporary), 0o700); err != nil {
		return nil, err
	}
	defer os.Remove(temporary)
	size, head, err := s.receive(body, temporary)
	if err != nil {
		return nil, err
	}
	if size == 0 {
		return nil, &refusal{http.StatusBadRequest, "the file is empty"}
	}
	kind := typeOf(head)
	if kind == "" {
		return nil, &refusal{http.StatusUnsupportedMediaType, "Only PNG, JPEG, WebP and PDF files are accepted"}
	}
	file := &File{OwnerID: owner, Key: key, Name: name, Type: kind, Size: size}
	path := filepath.Join(s.settings.Dir, key)
	if err := s.store.Add(ctx, file, s.settings.QuotaBytes, func() error { return os.Rename(temporary, path) }); err != nil {
		// After a failed COMMIT the row may exist: the content stays, and "clean-files" takes it if there is no row.
		if errors.Is(err, errNotSaved) {
			err = errors.Join(err, removeIfThere(path))
		}
		return nil, err
	}
	return file, nil
}

func removeIfThere(path string) error {
	if err := os.Remove(path); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return err
	}
	return nil
}

// Open gives the row and the content of a file. A file of someone else answers like one that does not exist.
func (s *Service) Open(ctx context.Context, owner, id int64) (*File, *os.File, error) {
	file, err := s.store.Find(ctx, owner, id)
	if err != nil {
		return nil, nil, err
	}
	if file == nil {
		return nil, nil, errNotFound
	}
	content, err := os.Open(filepath.Join(s.settings.Dir, file.Key))
	if err != nil {
		return nil, nil, err
	}
	return file, content, nil
}

// Remove deletes the row first: if removing the content fails, Clean takes it later.
func (s *Service) Remove(ctx context.Context, owner, id int64) error {
	file, err := s.store.Find(ctx, owner, id)
	if err != nil {
		return err
	}
	if file == nil {
		return errNotFound
	}
	deleted, err := s.store.Delete(ctx, owner, id)
	if err != nil {
		return err
	}
	if !deleted {
		return errNotFound
	}
	return removeIfThere(filepath.Join(s.settings.Dir, file.Key))
}

// names are the files of this service in a folder. A folder that is not there yet has none.
func names(dir string) ([]string, error) {
	entries, err := os.ReadDir(dir)
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var found []string
	for _, entry := range entries {
		if entry.Type().IsRegular() && keyForm.MatchString(entry.Name()) {
			found = append(found, entry.Name())
		}
	}
	return found, nil
}

// Clean removes what no row points to and is too old to be an upload on its way, and says how many.
// When there are files but the database knows none of them, it is most likely the wrong database: force removes them.
func (s *Service) Clean(ctx context.Context, force, dryRun bool) (int, error) {
	keys, err := s.store.Keys(ctx)
	if err != nil {
		return 0, err
	}
	known := map[string]bool{}
	for _, key := range keys {
		known[key] = true
	}
	stored, err := names(s.settings.Dir)
	if err != nil {
		return 0, err
	}
	var orphans []string
	for _, name := range stored {
		if !known[name] {
			orphans = append(orphans, name)
		}
	}
	if !force && len(orphans) > 0 && len(orphans) == len(stored) {
		return 0, fmt.Errorf("the database knows none of the %d files in %s: check DATABASE_URL and FILES_DIR, or run again with --force", len(stored), s.settings.Dir)
	}
	temporary := filepath.Join(s.settings.Dir, "tmp")
	running, err := names(temporary)
	if err != nil {
		return 0, err
	}
	removed := 0
	for _, group := range []struct {
		dir   string
		age   time.Duration
		names []string
	}{{s.settings.Dir, 7 * day, orphans}, {temporary, day, running}} {
		for _, name := range group.names {
			path := filepath.Join(group.dir, name)
			info, err := os.Stat(path)
			// An upload that just finished has moved its temporary file.
			if errors.Is(err, fs.ErrNotExist) {
				continue
			}
			if err != nil {
				return removed, err
			}
			if time.Since(info.ModTime()) < group.age {
				continue
			}
			if !dryRun {
				if err := removeIfThere(path); err != nil {
					return removed, err
				}
			}
			removed++
		}
	}
	return removed, nil
}
