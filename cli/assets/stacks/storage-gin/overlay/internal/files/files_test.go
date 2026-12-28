package files

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"testing"
	"testing/iotest"
	"time"

	"api/internal/auth"

	"github.com/gin-gonic/gin"
)

// The few queries of the service, on a slice. The real database is exercised by the e2e tests.
type memory struct {
	rows        []File
	fail        error
	commitFails bool
}

func (m *memory) of(owner int64) (rows []File) {
	for i := len(m.rows) - 1; i >= 0; i-- {
		if m.rows[i].OwnerID == owner {
			rows = append(rows, m.rows[i])
		}
	}
	return rows
}

func (m *memory) Used(_ context.Context, owner int64) (total int64, err error) {
	for _, row := range m.of(owner) {
		total += row.Size
	}
	return total, nil
}

func (m *memory) Add(ctx context.Context, file *File, quota int64, place func() error) error {
	if used, _ := m.Used(ctx, file.OwnerID); used+file.Size > quota {
		return errFull
	}
	if err := place(); err != nil {
		return err
	}
	if m.fail != nil {
		return errors.Join(errNotSaved, m.fail)
	}
	if m.commitFails {
		return errors.New("connection lost during commit")
	}
	file.ID, file.CreatedAt = int64(len(m.rows)+1), time.Now()
	m.rows = append(m.rows, *file)
	return nil
}

func (m *memory) List(_ context.Context, owner, before int64, limit int) ([]File, error) {
	rows := slices.DeleteFunc(m.of(owner), func(f File) bool { return before > 0 && f.ID >= before })
	return rows[:min(len(rows), limit)], m.fail
}

func (m *memory) Find(_ context.Context, owner, id int64) (*File, error) {
	for _, row := range m.of(owner) {
		if row.ID == id {
			return &row, nil
		}
	}
	return nil, nil
}

func (m *memory) Delete(_ context.Context, owner, id int64) (bool, error) {
	before := len(m.rows)
	m.rows = slices.DeleteFunc(m.rows, func(f File) bool { return f.ID == id && f.OwnerID == owner })
	return len(m.rows) < before, nil
}

func (m *memory) Keys(context.Context) (keys []string, err error) {
	for _, row := range m.rows {
		keys = append(keys, row.Key)
	}
	return keys, m.fail
}

func pdf(length int) []byte { return []byte("%PDF-1.7" + strings.Repeat(".", length-8)) }

type fixture struct {
	store   *memory
	service *Service
	engine  *gin.Engine
	dir     string
}

func setup(t *testing.T) fixture {
	gin.SetMode(gin.TestMode)
	store, dir := &memory{}, t.TempDir()
	service := NewService(store, Settings{Dir: dir, MaxBytes: 100, QuotaBytes: 150})
	engine := gin.New()
	// Stands for the sign-in: the header says who is calling.
	group := engine.Group("/api", func(c *gin.Context) {
		id, _ := strconv.ParseInt(c.GetHeader("X-Account"), 10, 64)
		c.Set("account", &auth.Account{ID: max(id, 1)})
	})
	Routes(service)(group)
	return fixture{store, service, engine, dir}
}

func (f fixture) call(method, path string, body io.Reader, account string) *httptest.ResponseRecorder {
	request := httptest.NewRequest(method, path, body)
	request.Header.Set("X-Account", account)
	recorder := httptest.NewRecorder()
	f.engine.ServeHTTP(recorder, request)
	return recorder
}

func (f fixture) send(content []byte, name string) *httptest.ResponseRecorder {
	return f.call("POST", "/api/files?name="+url.QueryEscape(name), bytes.NewReader(content), "1")
}

func (f fixture) stored(t *testing.T, sub string) []string {
	entries, err := os.ReadDir(filepath.Join(f.dir, sub))
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		t.Fatal(err)
	}
	var found []string
	for _, entry := range entries {
		if !entry.IsDir() {
			found = append(found, entry.Name())
		}
	}
	return found
}

// [ST-01]
func TestUploadListDownloadDelete(t *testing.T) {
	f := setup(t)
	created := f.send(pdf(60), "hóa đơn.pdf")
	var file response
	if err := json.Unmarshal(created.Body.Bytes(), &file); err != nil || created.Code != http.StatusCreated {
		t.Fatal(created.Code, created.Body)
	}
	if file.Name != "hóa đơn.pdf" || file.Type != "application/pdf" || file.Size != 60 || strings.Contains(created.Body.String(), "key") {
		t.Error(created.Body)
	}
	f.send(pdf(20), "b.pdf")
	var first page
	list := f.call("GET", "/api/files?limit=1", nil, "1")
	if err := json.Unmarshal(list.Body.Bytes(), &first); err != nil || first.NextCursor == nil || first.Items[0].Name != "b.pdf" {
		t.Fatal(list.Body)
	}
	second := f.call("GET", "/api/files?cursor="+*first.NextCursor, nil, "1")
	if !strings.Contains(second.Body.String(), "hóa đơn.pdf") {
		t.Error(second.Body)
	}
	download := f.call("GET", "/api/files/1/content", nil, "1")
	if !bytes.Equal(download.Body.Bytes(), pdf(60)) || download.Header().Get("Content-Type") != "application/pdf" ||
		download.Header().Get("X-Content-Type-Options") != "nosniff" || !strings.HasPrefix(download.Header().Get("Content-Disposition"), "attachment; ") {
		t.Error(download.Header(), download.Body)
	}
	if code := f.call("DELETE", "/api/files/1", nil, "1").Code; code != http.StatusNoContent {
		t.Error(code)
	}
	if got := f.stored(t, ""); len(got) != 1 {
		t.Error(got)
	}
}

// [ST-02]
func TestTheFilesOfOthersAreHidden(t *testing.T) {
	f := setup(t)
	f.send(pdf(20), "a.pdf")
	for _, request := range [][2]string{{"GET", "/api/files/1/content"}, {"DELETE", "/api/files/1"}, {"DELETE", "/api/files/abc"}, {"GET", "/api/files/0/content"}} {
		if code := f.call(request[0], request[1], nil, "2").Code; code != http.StatusNotFound {
			t.Error(request, code)
		}
	}
	if body := f.call("GET", "/api/files", nil, "2").Body.String(); body != `{"items":[],"nextCursor":null}` {
		t.Error(body)
	}
}

// [ST-03] [ST-04] [ST-06] [ST-08]
func TestRefusedUploadsLeaveNothing(t *testing.T) {
	f := setup(t)
	cases := map[string]struct {
		body   io.Reader
		status int
	}{
		"one byte too many": {bytes.NewReader(pdf(101)), http.StatusRequestEntityTooLarge},
		"far too large":     {bytes.NewReader(pdf(100_000)), http.StatusRequestEntityTooLarge},
		"a page":            {strings.NewReader("<html></html>"), http.StatusUnsupportedMediaType},
		"empty":             {strings.NewReader(""), http.StatusBadRequest},
		"cut off":           {iotest.ErrReader(errors.New("gone")), http.StatusBadRequest},
	}
	for name, c := range cases {
		if code := f.call("POST", "/api/files?name=a.png", c.body, "1").Code; code != c.status {
			t.Error(name, code)
		}
	}
	if code := f.call("POST", "/api/files", bytes.NewReader(pdf(20)), "1").Code; code != http.StatusBadRequest {
		t.Error("no name", code)
	}
	f.store.fail = errors.New("database gone")
	if code := f.send(pdf(20), "a.pdf").Code; code != http.StatusInternalServerError {
		t.Error(code)
	}
	if len(f.stored(t, "")) != 0 || len(f.stored(t, "tmp")) != 0 || len(f.store.rows) != 0 {
		t.Error(f.stored(t, ""), f.stored(t, "tmp"))
	}
	// Whether a failed commit saved the row is unknown: its content is kept.
	f.store.fail, f.store.commitFails = nil, true
	if code := f.send(pdf(20), "a.pdf").Code; code != http.StatusInternalServerError || len(f.stored(t, "")) != 1 {
		t.Error(code, f.stored(t, ""))
	}
}

func TestLimitsOfAnAccount(t *testing.T) {
	f := setup(t)
	for _, c := range []struct{ size, status int }{{100, 201}, {51, 409}, {50, 201}, {10, 409}} {
		if code := f.send(pdf(c.size), "a.pdf").Code; code != c.status {
			t.Error(c.size, code)
		}
	}
	f.service.running[1] = uploadsAtOnce
	if code := f.send(pdf(20), "a.pdf").Code; code != http.StatusTooManyRequests {
		t.Error(code)
	}
}

func TestWrongQueriesOfTheList(t *testing.T) {
	f := setup(t)
	for _, query := range []string{"limit=0", "limit=101", "cursor=%25", "cursor=MDE"} {
		if code := f.call("GET", "/api/files?"+query, nil, "1").Code; code != http.StatusBadRequest {
			t.Error(query, code)
		}
	}
	f.store.fail = errors.New("database gone")
	if code := f.call("GET", "/api/files", nil, "1").Code; code != http.StatusInternalServerError {
		t.Error(code)
	}
}

// [ST-04] [ST-05]
func TestContentAndNames(t *testing.T) {
	for head, want := range map[string]string{"\x89PNG\r\n\x1a\n": "image/png", "\xff\xd8\xff\xe0": "image/jpeg", "RIFF0000WEBP": "image/webp", "%PDF-1": "application/pdf", "RIFF0000WAVE": "", "<svg": ""} {
		if got := typeOf([]byte(head)); got != want {
			t.Errorf("%q: %q", head, got)
		}
	}
	for name, want := range map[string]string{
		"../../etc/passwd": ".._.._etc_passwd", "a\\b.png": "a_b.png", "line\r\nbreak.png": "linebreak.png",
		"txt.\u202egnp.exe": "txt.gnp.exe", "  hóa đơn.pdf  ": "hóa đơn.pdf", "..": "", "": "", "\xff": "", strings.Repeat("x", 256): "",
	} {
		if got := cleanName(name); got != want {
			t.Errorf("%q: %q", name, got)
		}
	}
	want := `attachment; filename="h_a _1_.pdf"; filename*=UTF-8''h%C3%B3a%20%221%22.pdf`
	if got := attachment(`hóa "1".pdf`); got != want {
		t.Error(got)
	}
}

func TestSettings(t *testing.T) {
	env := map[string]string{}
	get := func(key string) string { return env[key] }
	settings, err := LoadSettings(get)
	if err != nil || settings.MaxBytes != 10<<20 || settings.QuotaBytes != 500<<20 || settings.Dir != filepath.Join("data", "files") {
		t.Error(settings, err)
	}
	for _, name := range []string{"FILES_MAX_BYTES", "FILES_QUOTA_BYTES"} {
		for _, value := range []string{"10MB", "0", "9223372036854775807"} {
			env = map[string]string{name: value}
			if _, err := LoadSettings(get); err == nil || !strings.Contains(err.Error(), name) {
				t.Error(name, value, err)
			}
		}
	}
}

// [ST-13]
func TestClean(t *testing.T) {
	f := setup(t)
	ctx := context.Background()
	key := func(last int) string { return "00000000-0000-0000-0000-00000000000" + strconv.Itoa(last) }
	put := func(name string, age time.Duration) {
		path := filepath.Join(f.dir, name)
		_ = os.MkdirAll(filepath.Dir(path), 0o700)
		if err := os.WriteFile(path, []byte("x"), 0o600); err != nil {
			t.Fatal(err)
		}
		then := time.Now().Add(-age)
		_ = os.Chtimes(path, then, then)
	}
	if removed, err := f.service.Clean(ctx, false, false); removed != 0 || err != nil {
		t.Fatal(removed, err)
	}
	put(key(1), 8*day)
	if _, err := f.service.Clean(ctx, false, false); err == nil || !strings.Contains(err.Error(), "DATABASE_URL") {
		t.Fatal(err)
	}
	f.store.rows = []File{{Key: key(0)}}
	put(key(0), 8*day)
	put(key(2), 0)
	put("tmp/"+key(3), 2*day)
	put("tmp/"+key(4), 0)
	put("photo.jpg", 30*day)
	for _, dryRun := range []bool{true, false} {
		if removed, err := f.service.Clean(ctx, false, dryRun); removed != 2 || err != nil {
			t.Fatal(removed, err)
		}
	}
	if got := f.stored(t, ""); !slices.Equal(got, []string{key(0), key(2), "photo.jpg"}) {
		t.Error(got)
	}
	f.store.fail = errors.New("database gone")
	if _, err := f.service.Clean(ctx, false, false); err == nil {
		t.Error("no error")
	}
}
