//go:build e2e

package app

import (
	"context"
	"crypto/rand"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"api/internal/auth"
	"api/internal/config"
	"api/internal/db"
	"api/internal/items"
	"api/internal/server"

	"gorm.io/gorm"
)

// The models of sign-in are checked against the migrated schema with the others.
func init() { models = append(models, &auth.User{}, &auth.RefreshToken{}) }

// signInStack is the protected API on the test database.
func signInStack(t *testing.T) (*db.DB, string) {
	t.Helper()
	database, err := db.Open(testDatabaseURL(t))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { database.Close() })
	if err := database.Migrate(context.Background()); err != nil {
		t.Fatal(err)
	}
	getenv := func(key string) string { return map[string]string{"JWT_SECRET": testSecret}[key] }
	routes, err := protect(config.Config{}, database, getenv, items.Routes(database.Items()))
	if err != nil {
		t.Fatal(err)
	}
	api := httptest.NewServer(server.New(server.Options{Pinger: database, Routes: routes}))
	t.Cleanup(api.Close)
	return database, api.URL
}

// call makes a request and answers its status and its cookies.
func call(t *testing.T, method, url, body, cookies string) (int, string) {
	t.Helper()
	request, err := http.NewRequest(method, url, strings.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	if body != "" {
		request.Header.Set("Content-Type", "application/json")
	}
	request.Header.Set("Cookie", cookies)
	response, err := http.DefaultClient.Do(request)
	if err != nil {
		t.Error(err)
		return 0, ""
	}
	defer response.Body.Close()
	var pairs []string
	for _, cookie := range response.Cookies() {
		pairs = append(pairs, cookie.Name+"="+cookie.Value)
	}
	return response.StatusCode, strings.Join(pairs, "; ")
}

func newAccount() (email, body string) {
	email = "auth-" + strings.ToLower(rand.Text()) + "@example.test"
	return email, `{"email":"` + email + `","password":"e2e-password-1234"}`
}

func alive(t *testing.T, database *db.DB, email string) int {
	t.Helper()
	var count int
	query := "SELECT count(*) FROM refresh_tokens t JOIN users u ON u.id = t.user_id WHERE u.email = $1 AND t.revoked_at IS NULL"
	if err := database.SQL().QueryRow(query, email).Scan(&count); err != nil {
		t.Fatal(err)
	}
	return count
}

func twice(request func() int) []int {
	statuses := make([]int, 2)
	var wg sync.WaitGroup
	for i := range statuses {
		wg.Go(func() { statuses[i] = request() })
	}
	wg.Wait()
	if statuses[0] > statuses[1] {
		statuses[0], statuses[1] = statuses[1], statuses[0]
	}
	return statuses
}

func TestTheItemsNeedASignInAndTheHealthCheckDoesNot(t *testing.T) {
	_, url := signInStack(t)
	if status, _ := call(t, "GET", url+"/api/items", "", ""); status != http.StatusUnauthorized {
		t.Fatal(status)
	}
	if status, _ := call(t, "GET", url+"/api/health", "", ""); status != http.StatusOK {
		t.Fatal(status)
	}
	_, body := newAccount()
	_, cookies := call(t, "POST", url+"/api/auth/register", body, "")
	if status, _ := call(t, "GET", url+"/api/items", "", cookies); status != http.StatusOK {
		t.Fatal(status)
	}
}

func TestOneAccountForTwoRequestsAtOnce(t *testing.T) {
	database, url := signInStack(t)
	email, body := newAccount()
	statuses := twice(func() int { status, _ := call(t, "POST", url+"/api/auth/register", body, ""); return status })
	if statuses[0] != http.StatusCreated || statuses[1] != http.StatusConflict || alive(t, database, email) != 1 {
		t.Fatal(statuses)
	}
}

// [C-API-18]
func TestOneOfTwoRefreshesAtOnceWins(t *testing.T) {
	database, url := signInStack(t)
	email, body := newAccount()
	_, cookies := call(t, "POST", url+"/api/auth/register", body, "")
	statuses := twice(func() int { status, _ := call(t, "POST", url+"/api/auth/refresh", "", cookies); return status })
	if statuses[0] != http.StatusNoContent || statuses[1] != http.StatusUnauthorized || alive(t, database, email) != 0 {
		t.Fatal(statuses)
	}
}

// [C-API-09] [C-API-11] The session ends while a refresh of it has revoked the old token and not yet stored the new one.
func TestEndingASessionDuringARefreshLeavesNoToken(t *testing.T) {
	for _, how := range []string{"a logout", "a used token"} {
		t.Run(how, func(t *testing.T) {
			database, url := signInStack(t)
			email, body := newAccount()
			_, first := call(t, "POST", url+"/api/auth/register", body, "")
			_, second := call(t, "POST", url+"/api/auth/refresh", "", first)
			reached := make(chan struct{})
			var once sync.Once
			err := database.Gorm().Callback().Create().Before("gorm:create").Register("test:slow", func(*gorm.DB) {
				once.Do(func() {
					close(reached)
					time.Sleep(500 * time.Millisecond)
				})
			})
			if err != nil {
				t.Fatal(err)
			}
			var wg sync.WaitGroup
			wg.Go(func() { call(t, "POST", url+"/api/auth/refresh", "", second) })
			<-reached
			if how == "a logout" {
				call(t, "POST", url+"/api/auth/logout", "", second)
			} else {
				call(t, "POST", url+"/api/auth/refresh", "", first)
			}
			wg.Wait()
			if count := alive(t, database, email); count != 0 {
				t.Fatalf("%d tokens are still usable", count)
			}
		})
	}
}
