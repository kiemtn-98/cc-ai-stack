//go:build e2e

package app

import (
	"context"
	"crypto/rand"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"api/internal/config"
	"api/internal/db"
	"api/internal/files"
	"api/internal/items"
	"api/internal/server"
)

// The model of the files is checked against the migrated schema with the others.
func init() { models = append(models, &files.File{}) }

// [ST-01] [ST-06] Against the real database: the lock of the limit is one of PostgreSQL.
func TestFilesOnTheRealDatabase(t *testing.T) {
	database, err := db.Open(testDatabaseURL(t))
	if err != nil {
		t.Fatal(err)
	}
	defer database.Close()
	if err := database.Migrate(context.Background()); err != nil {
		t.Fatal(err)
	}
	env := map[string]string{"JWT_SECRET": testSecret, "FILES_DIR": t.TempDir(), "FILES_QUOTA_BYTES": "1500"}
	getenv := func(key string) string { return env[key] }
	resources, err := uploads(database, getenv, items.Routes(database.Items()))
	if err != nil {
		t.Fatal(err)
	}
	routes, err := protect(config.Config{}, database, getenv, resources...)
	if err != nil {
		t.Fatal(err)
	}
	api := httptest.NewServer(server.New(server.Options{Pinger: database, Routes: routes}))
	defer api.Close()

	_, cookies := call(t, "POST", api.URL+"/api/auth/register", `{"email":"files-`+strings.ToLower(rand.Text())+`@example.test","password":"e2e-password-1234"}`, "")
	send := func(method, path, contentType, body string) (int, string) {
		request, err := http.NewRequest(method, api.URL+path, strings.NewReader(body))
		if err != nil {
			t.Error(err)
			return 0, ""
		}
		request.Header.Set("Cookie", cookies)
		if contentType != "" {
			request.Header.Set("Content-Type", contentType)
		}
		response, err := http.DefaultClient.Do(request)
		if err != nil {
			t.Error(err)
			return 0, ""
		}
		defer response.Body.Close()
		answered, _ := io.ReadAll(response.Body)
		return response.StatusCode, string(answered)
	}
	pdf := "%PDF-1.7" + strings.Repeat(".", 892)

	var statuses [2]int
	var group sync.WaitGroup
	for i := range statuses {
		group.Add(1)
		go func() {
			defer group.Done()
			statuses[i], _ = send("POST", "/api/files?name=a.pdf", "application/octet-stream", pdf)
		}()
	}
	group.Wait()
	if statuses[0]+statuses[1] != http.StatusCreated+http.StatusConflict {
		t.Fatal("two uploads at once:", statuses)
	}
	// [ST-07] Raw bytes on the upload route only.
	for path, contentType := range map[string]string{"/api/files?name=a.pdf": "", "/api/files?name=b.pdf": "text/plain", "/api/items": "application/octet-stream"} {
		if status, _ := send("POST", path, contentType, pdf); status != http.StatusUnsupportedMediaType {
			t.Error(path, contentType, status)
		}
	}
	_, list := send("GET", "/api/files", "", "")
	owned := cookies
	_, cookies = call(t, "POST", api.URL+"/api/auth/register", `{"email":"other-`+strings.ToLower(rand.Text())+`@example.test","password":"e2e-password-1234"}`, "")
	// [ST-02] Another account sees nothing of it, and nobody without a sign-in.
	id := strings.Split(strings.Split(list, `"id":`)[1], ",")[0]
	for _, request := range [][2]string{{"GET", "/api/files/" + id + "/content"}, {"DELETE", "/api/files/" + id}} {
		if status, _ := send(request[0], request[1], "", ""); status != http.StatusNotFound {
			t.Error("another account", request, status)
		}
	}
	if _, theirs := send("GET", "/api/files?limit=1", "", ""); theirs != `{"items":[],"nextCursor":null}` {
		t.Error("another account lists", theirs)
	}
	cookies = ""
	if status, _ := send("GET", "/api/files", "", ""); status != http.StatusUnauthorized {
		t.Error("nobody", status)
	}
	cookies = owned
	if status, content := send("GET", "/api/files/"+id+"/content", "", ""); status != http.StatusOK || content != pdf {
		t.Error(status, len(content))
	}
	if status, _ := send("DELETE", "/api/files/"+id, "", ""); status != http.StatusNoContent {
		t.Error(status)
	}
}
