package auth

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"api/internal/server"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
)

// The routes over accounts in memory; internal/app/auth_e2e_test.go runs the same promises on PostgreSQL.
type memory struct {
	users  []User
	tokens []RefreshToken
	broken error
}

func (m *memory) CreateUser(_ context.Context, email, hash string) (*User, error) {
	if m.broken != nil {
		return nil, m.broken
	}
	if found, _ := m.UserByEmail(context.Background(), email); found != nil {
		return nil, ErrEmailTaken
	}
	m.users = append(m.users, User{ID: int64(len(m.users) + 1), Email: email, PasswordHash: hash})
	return &m.users[len(m.users)-1], nil
}

func (m *memory) UserByEmail(_ context.Context, email string) (*User, error) {
	for _, user := range m.users {
		if user.Email == email {
			return &user, m.broken
		}
	}
	return nil, m.broken
}

func (m *memory) UserByID(_ context.Context, id int64) (*User, error) {
	for _, user := range m.users {
		if user.ID == id {
			return &user, m.broken
		}
	}
	return nil, m.broken
}

func (m *memory) AddToken(_ context.Context, token RefreshToken) error {
	token.ID = int64(len(m.tokens) + 1)
	m.tokens = append(m.tokens, token)
	return m.broken
}

func (m *memory) TokenByHash(_ context.Context, hash string) (*RefreshToken, error) {
	for _, token := range m.tokens {
		if token.TokenHash == hash {
			return &token, m.broken
		}
	}
	return nil, m.broken
}

func (m *memory) Rotate(ctx context.Context, old, next RefreshToken, now time.Time) (bool, error) {
	row := &m.tokens[old.ID-1]
	if row.RevokedAt != nil || !row.ExpiresAt.After(now) {
		return false, m.broken
	}
	row.RevokedAt = &now
	return true, m.AddToken(ctx, next)
}

func (m *memory) RevokeFamily(_ context.Context, token RefreshToken, now time.Time) error {
	for i := range m.tokens {
		if m.tokens[i].FamilyID == token.FamilyID && m.tokens[i].RevokedAt == nil {
			m.tokens[i].RevokedAt = &now
		}
	}
	return m.broken
}

type up struct{}

func (up) Ping(context.Context) error { return nil }

var secret = []byte("unit-tests-only-secret-0123456789abcdef")

const (
	account = `{"email":"a@example.test","password":"long-enough"}`
	wrong   = `{"email":"a@example.test","password":"not-this-one"}`
)

type api struct {
	store   *memory
	handler http.Handler
	logged  *bytes.Buffer
}

func newAPI(settings Settings) api {
	store := &memory{}
	logged := &bytes.Buffer{}
	logger := slog.New(slog.NewTextHandler(logged, nil))
	service := NewService(store, settings, logger)
	items := func(group *gin.RouterGroup) {
		group.GET("/items", func(c *gin.Context) { c.Status(http.StatusOK) })
		group.POST("/items", func(c *gin.Context) { c.Status(http.StatusCreated) })
	}
	handler := server.New(server.Options{Pinger: up{}, Routes: []func(*gin.RouterGroup){service.Routes, service.Protect(items)}, Logger: logger})
	return api{store: store, handler: handler, logged: logged}
}

func open() api { return newAPI(Settings{Secret: secret}) }

// send makes a request; header pairs follow the body.
func (a api) send(method, path, body string, header ...string) *httptest.ResponseRecorder {
	request := httptest.NewRequest(method, "/api/"+path, strings.NewReader(body))
	if body != "" {
		request.Header.Set("Content-Type", "application/json")
	}
	for i := 0; i+1 < len(header); i += 2 {
		request.Header.Set(header[i], header[i+1])
	}
	response := httptest.NewRecorder()
	a.handler.ServeHTTP(response, request)
	return response
}

func (a api) post(path, body string, header ...string) *httptest.ResponseRecorder {
	return a.send(http.MethodPost, "auth/"+path, body, header...)
}

func jar(response *httptest.ResponseRecorder) string {
	var pairs []string
	for _, cookie := range response.Result().Cookies() {
		pairs = append(pairs, cookie.Name+"="+cookie.Value)
	}
	return strings.Join(pairs, "; ")
}

func (a api) register(t *testing.T) string {
	t.Helper()
	response := a.post("register", account)
	expect(t, response, http.StatusCreated)
	return jar(response)
}

func expect(t *testing.T, response *httptest.ResponseRecorder, status int) {
	t.Helper()
	if response.Code != status {
		t.Fatalf("got %d %s, want %d", response.Code, response.Body, status)
	}
}

// [C-API-01] [C-API-20]
func TestRegisteringSetsTheTwoCookiesSecureOnlyOverHTTPS(t *testing.T) {
	a := open()
	response := a.post("register", account)
	expect(t, response, http.StatusCreated)
	if body := response.Body.String(); body != `{"id":1,"email":"a@example.test"}` {
		t.Fatal(body)
	}
	cookies := response.Header().Values("Set-Cookie")
	for i, parts := range [][]string{
		{"access_token=", "HttpOnly", "Max-Age=900", "Path=/api;", "SameSite=Lax"},
		{"refresh_token=", "HttpOnly", "Path=/api/auth;", "SameSite=Strict"},
	} {
		for _, part := range parts {
			if !strings.Contains(cookies[i], part) {
				t.Errorf("%q lacks %q", cookies[i], part)
			}
		}
		if strings.Contains(cookies[i], "Secure") {
			t.Errorf("secure over HTTP: %q", cookies[i])
		}
	}
	secured := a.post("login", account, "X-Forwarded-Proto", "https")
	for _, cookie := range secured.Header().Values("Set-Cookie") {
		if !strings.Contains(cookie, "Secure") {
			t.Errorf("not secure: %q", cookie)
		}
	}
}

// [C-API-02] [C-API-03]
func TestRefusesAWrongAccount(t *testing.T) {
	a := open()
	a.register(t)
	expect(t, a.post("register", `{"email":"  A@Example.TEST ","password":"long-enough"}`), http.StatusConflict)
	for _, body := range []string{
		`{"email":"nonsense","password":"long-enough"}`,
		`{"email":"b\u0000@example.test","password":"long-enough"}`,
		`{"email":"` + strings.Repeat("b", 250) + `@example.test","password":"long-enough"}`,
		`{"email":"b@example.test","password":"short"}`,
		`{"email":"b@example.test","password":"` + strings.Repeat("x", 129) + `"}`,
		`{"email":"b@example.test","password":12345678}`,
		`{"email":"b@example.test"}`,
		`{"email":"b@example.test","password":"long-enough","admin":true}`,
		account + account,
		`not json`,
		``,
	} {
		expect(t, a.post("register", body), http.StatusBadRequest)
	}
	for _, path := range []string{"auth/register", "items"} {
		expect(t, a.send(http.MethodPost, path, account, "Content-Type", "application/x-www-form-urlencoded"), http.StatusUnsupportedMediaType)
		expect(t, a.send(http.MethodPost, path, account, "Content-Type", ""), http.StatusUnsupportedMediaType)
	}
	if len(a.store.users) != 1 {
		t.Fatalf("%d accounts", len(a.store.users))
	}
}

// [C-API-05]
func TestDoesNotSayWhichAccountsExist(t *testing.T) {
	a := open()
	a.register(t)
	first := a.post("login", wrong)
	second := a.post("login", `{"email":"b@example.test","password":"long-enough"}`)
	expect(t, first, http.StatusUnauthorized)
	expect(t, second, http.StatusUnauthorized)
	want := `{"error":"Unauthorized","message":"Invalid email or password","statusCode":401}`
	if first.Body.String() != want || second.Body.String() != want {
		t.Fatal(first.Body, second.Body)
	}
	expect(t, a.post("login", account), http.StatusOK)
}

func signed(t *testing.T, key []byte, claims jwt.RegisteredClaims) string {
	t.Helper()
	token, err := jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString(key)
	if err != nil {
		t.Fatal(err)
	}
	return token
}

// [C-API-06] [C-API-07] [C-API-13]
func TestLetsOnlyAValidAccessTokenThrough(t *testing.T) {
	a := open()
	cookies := a.register(t)
	expect(t, a.send(http.MethodGet, "items", "", "Cookie", cookies), http.StatusOK)
	me := a.send(http.MethodGet, "auth/me", "", "Cookie", cookies)
	if me.Body.String() != `{"id":1,"email":"a@example.test"}` {
		t.Fatal(me.Body)
	}
	soon := jwt.NewNumericDate(time.Now().Add(time.Minute))
	good := jwt.RegisteredClaims{Subject: "1", Issuer: issuer, ExpiresAt: soon}
	change := func(edit func(*jwt.RegisteredClaims)) string {
		claims := good
		edit(&claims)
		return signed(t, secret, claims)
	}
	unsigned, err := jwt.NewWithClaims(jwt.SigningMethodNone, good).SignedString(jwt.UnsafeAllowNoneSignatureType)
	if err != nil {
		t.Fatal(err)
	}
	for _, token := range []string{
		"", "nonsense", unsigned,
		signed(t, []byte(strings.Repeat("y", 32)), good),
		change(func(c *jwt.RegisteredClaims) { c.ExpiresAt = jwt.NewNumericDate(time.Now().Add(-time.Second)) }),
		change(func(c *jwt.RegisteredClaims) { c.ExpiresAt = nil }),
		change(func(c *jwt.RegisteredClaims) { c.Issuer = "other" }),
		change(func(c *jwt.RegisteredClaims) { c.Subject = "999" }),
		change(func(c *jwt.RegisteredClaims) { c.Subject = "x" }),
	} {
		expect(t, a.send(http.MethodGet, "items", "", "Cookie", "access_token="+token), http.StatusUnauthorized)
	}
	expect(t, a.send(http.MethodGet, "health", ""), http.StatusOK)
	expect(t, a.send(http.MethodGet, "nothing", ""), http.StatusNotFound)
}

// [C-API-08] [C-API-09] [C-API-10]
func TestARefreshTokenWorksOnce(t *testing.T) {
	a := open()
	first := a.register(t)
	renewed := a.post("refresh", "", "Cookie", first)
	expect(t, renewed, http.StatusNoContent)
	expect(t, a.post("refresh", "", "Cookie", first), http.StatusUnauthorized)
	// A second use ends the session: the newest token is gone too.
	expect(t, a.post("refresh", "", "Cookie", jar(renewed)), http.StatusUnauthorized)

	signedIn := jar(a.post("login", account))
	for i := range a.store.tokens {
		a.store.tokens[i].ExpiresAt = time.Unix(0, 0)
	}
	for _, cookie := range []string{signedIn, "refresh_token=unknown", ""} {
		expect(t, a.post("refresh", "", "Cookie", cookie), http.StatusUnauthorized)
	}
}

// [C-API-11]
func TestLogoutEndsTheSessionAlsoWithoutOne(t *testing.T) {
	a := open()
	cookies := a.register(t)
	response := a.post("logout", "", "Cookie", cookies)
	expect(t, response, http.StatusNoContent)
	for _, cookie := range response.Header().Values("Set-Cookie") {
		if !strings.Contains(cookie, "Max-Age=0") {
			t.Errorf("not cleared: %q", cookie)
		}
	}
	expect(t, a.post("refresh", "", "Cookie", cookies), http.StatusUnauthorized)
	expect(t, a.post("logout", ""), http.StatusNoContent)
	expect(t, a.post("logout", "", "Cookie", "refresh_token=unknown"), http.StatusNoContent)
}

// [C-API-12] [C-API-19]
func TestLimitsTheAttemptsOfOneAddressOnOneEmail(t *testing.T) {
	a := open()
	a.register(t)
	// What the caller puts in front of the address of the proxy changes nothing.
	for i := range attempts {
		expect(t, a.post("login", wrong, "X-Forwarded-For", "10.0.0."+strconv.Itoa(i)+", 192.0.2.1"), http.StatusUnauthorized)
	}
	limited := a.post("login", wrong, "X-Forwarded-For", "192.0.2.1")
	expect(t, limited, http.StatusTooManyRequests)
	if !strings.Contains(limited.Body.String(), `"statusCode":429`) || limited.Header().Get("X-Request-Id") == "" {
		t.Fatal(limited.Body)
	}
	expect(t, a.post("login", wrong, "X-Forwarded-For", "192.0.2.2"), http.StatusUnauthorized)
}

// [C-API-14] [C-API-21]
func TestAnAppGetsItsTokensAndNoCookie(t *testing.T) {
	a := open()
	app := []string{"X-Auth-Mode", "token"}
	registered := a.post("register", account, app...)
	expect(t, registered, http.StatusCreated)
	var tokens pair
	if err := json.Unmarshal(registered.Body.Bytes(), &tokens); err != nil || len(registered.Result().Cookies()) != 0 {
		t.Fatal(err, registered.Header())
	}
	expect(t, a.send(http.MethodGet, "items", "", "Authorization", "Bearer "+tokens.AccessToken), http.StatusOK)
	renewed := a.post("refresh", `{"refreshToken":"`+tokens.RefreshToken+`"}`, app...)
	expect(t, renewed, http.StatusOK)
	if err := json.Unmarshal(renewed.Body.Bytes(), &tokens); err != nil || len(renewed.Result().Cookies()) != 0 {
		t.Fatal(err, renewed.Header())
	}
	latest := `{"refreshToken":"` + tokens.RefreshToken + `"}`
	expect(t, a.post("logout", latest, app...), http.StatusNoContent)
	expect(t, a.post("refresh", latest, app...), http.StatusUnauthorized)
	expect(t, a.post("refresh", "nonsense", app...), http.StatusBadRequest)
	// The cookie of a browser is never turned into tokens in the body.
	cookies := jar(a.post("login", account))
	expect(t, a.post("refresh", "", "X-Auth-Mode", "token", "Cookie", cookies), http.StatusUnauthorized)
}

// [C-API-17]
func TestCanRefuseNewAccounts(t *testing.T) {
	a := newAPI(Settings{Secret: secret, Closed: true})
	refused := a.post("register", account)
	expect(t, refused, http.StatusForbidden)
	if want := `{"error":"Forbidden","message":"Creating accounts is turned off","statusCode":403}`; refused.Body.String() != want {
		t.Fatal(refused.Body)
	}
	if len(a.store.users) != 0 {
		t.Fatal("an account was created")
	}
}

// [C-API-16] [C-API-22]
func TestStoresAndLogsNoSecretAndAnswersInOneShape(t *testing.T) {
	a := open()
	cookies := a.register(t)
	if hash := a.store.users[0].PasswordHash; !strings.HasPrefix(hash, "$argon2id$") || strings.Contains(hash, "long-enough") {
		t.Fatal(hash)
	}
	refresh := strings.TrimPrefix(strings.Split(cookies, "; ")[1], "refresh_token=")
	if a.store.tokens[0].TokenHash != tokenHash(refresh) || a.store.tokens[0].TokenHash == refresh {
		t.Fatal(a.store.tokens[0].TokenHash)
	}
	conflict := a.post("register", account)
	a.post("login", wrong)
	a.post("refresh", "", "Cookie", cookies)
	reused := a.post("refresh", "", "Cookie", cookies)
	for _, response := range []*httptest.ResponseRecorder{conflict, reused} {
		var body map[string]any
		if err := json.Unmarshal(response.Body.Bytes(), &body); err != nil || len(body) != 3 || response.Header().Get("X-Request-Id") == "" {
			t.Fatal(err, response.Body)
		}
	}
	logged := a.logged.String()
	if !strings.Contains(logged, "Sign-in refused") {
		t.Fatal(logged)
	}
	for _, secret := range []string{"a@example.test", "long-enough", "not-this-one", refresh} {
		if strings.Contains(logged, secret) {
			t.Errorf("%q was logged", secret)
		}
	}
}

func TestAFailingDatabaseAnswers500WithoutItsCause(t *testing.T) {
	a := open()
	cookies := a.register(t)
	a.store.broken = errors.New("the password of the database is wrong")
	for _, response := range []*httptest.ResponseRecorder{
		a.post("register", `{"email":"b@example.test","password":"long-enough"}`),
		a.post("login", account),
		a.post("refresh", "", "Cookie", cookies),
		a.post("logout", "", "Cookie", cookies),
		a.send(http.MethodGet, "items", "", "Cookie", cookies),
	} {
		expect(t, response, http.StatusInternalServerError)
		if strings.Contains(response.Body.String(), "password of the database") {
			t.Fatal(response.Body)
		}
	}
}

// [C-API-15]
func TestSettingsAreCheckedWithoutShowingTheirValues(t *testing.T) {
	load := func(secret, registration string) (Settings, error) {
		return LoadSettings(func(key string) string {
			return map[string]string{"JWT_SECRET": secret, "AUTH_REGISTRATION": registration}[key]
		})
	}
	long := strings.Repeat("x", 32)
	if settings, err := load(long, "closed"); err != nil || !settings.Closed {
		t.Fatal(settings, err)
	}
	if settings, err := load(long, ""); err != nil || settings.Closed {
		t.Fatal(settings, err)
	}
	for name, values := range map[string][2]string{"JWT_SECRET": {"secret-pass", ""}, "AUTH_REGISTRATION": {long, "secret-pass"}} {
		if _, err := load(values[0], values[1]); err == nil || !strings.Contains(err.Error(), name) || strings.Contains(err.Error(), "secret-pass") {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestAHashThatCannotBeReadMatchesNothing(t *testing.T) {
	good := hashPassword("long-enough")
	if !passwordMatches(good, "long-enough") || passwordMatches(good, "other-one") {
		t.Fatal(good)
	}
	for _, hash := range []string{"", "plain", "$argon2i$v=19$m=1,t=1,p=1$a$b", "$argon2id$v=1$m=1,t=1,p=1$a$b",
		"$argon2id$v=19$m=1,t=0,p=1$YQ$YQ", "$argon2id$v=19$m=8,t=1,p=1$!$YQ"} {
		if passwordMatches(hash, "long-enough") {
			t.Errorf("%q matched", hash)
		}
	}
}

func TestTheCountOfAttemptsStartsAgainAndStaysSmall(t *testing.T) {
	limit := newLoginLimit()
	start := time.Now()
	for range attempts {
		limit.attempt("a", start)
	}
	if limit.attempt("a", start) || !limit.attempt("a", start.Add(window)) {
		t.Fatal("the window")
	}
	for i := range maxKeys + 50 {
		when := start
		if i >= 100 {
			when = start.Add(window + time.Second)
		}
		limit.attempt("key "+strconv.Itoa(i), when)
	}
	if len(limit.entries) > maxKeys {
		t.Fatal(len(limit.entries))
	}
}

// Every request has a goroutine, and each hash takes 19 MiB.
func TestHashesAFewPasswordsAtATime(t *testing.T) {
	for range hashesAtOnce {
		hashing <- struct{}{}
	}
	done := make(chan struct{})
	go func() {
		hashPassword("long-enough")
		close(done)
	}()
	select {
	case <-done:
		t.Error("hashed past the limit")
	case <-time.After(300 * time.Millisecond):
	}
	for range hashesAtOnce {
		<-hashing
	}
	<-done
}
