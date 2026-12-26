package auth

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"regexp"
	"strings"
	"unicode/utf8"

	"api/internal/server"

	"github.com/gin-gonic/gin"
)

const maxBodyBytes = 1 << 16

var emailForm = regexp.MustCompile(`^[^@\s\x00]+@[^@\s\x00]+\.[^@\s\x00]+$`)

// Routes registers the routes of sign-in under /api. Browsers get the tokens as cookies scripts cannot read; apps send
// "X-Auth-Mode: token" and get them in the body.
func (s *Service) Routes(api *gin.RouterGroup) {
	group := api.Group("/auth", requireJSON)
	group.POST("/register", s.handleRegister)
	group.POST("/login", s.handleLogin)
	group.POST("/refresh", s.handleRefresh)
	group.POST("/logout", s.handleLogout)
	group.GET("/me", s.requireUser, func(c *gin.Context) { c.JSON(http.StatusOK, c.MustGet("account")) })
}

// Protect puts the sign-in in front of the routes a resource registers.
func (s *Service) Protect(register func(*gin.RouterGroup)) func(*gin.RouterGroup) {
	return func(api *gin.RouterGroup) { register(api.Group("", requireJSON, s.requireUser)) }
}

func (s *Service) requireUser(c *gin.Context) {
	account, err := s.accountOf(c.Request.Context(), accessToken(c.Request))
	switch {
	case err != nil:
		answer(c, err)
	case account == nil:
		server.Fail(c, http.StatusUnauthorized, "Sign in first")
	default:
		c.Set("account", account)
	}
}

// answer sends a refusal as it is; anything else is a 500 whose cause is logged, never sent.
func answer(c *gin.Context, err error) {
	var refused *refusal
	if errors.As(err, &refused) {
		server.Fail(c, refused.status, refused.message)
		return
	}
	_ = c.Error(err)
	server.Fail(c, http.StatusInternalServerError, "Internal server error")
}

// decode reads one JSON object with no other fields than those of target.
func decode(c *gin.Context, target any, optional bool) bool {
	decoder := json.NewDecoder(http.MaxBytesReader(c.Writer, c.Request.Body, maxBodyBytes))
	decoder.DisallowUnknownFields()
	err := decoder.Decode(target)
	if optional && errors.Is(err, io.EOF) {
		return true
	}
	// Anything after the object is not valid JSON either.
	if err == nil {
		if _, more := decoder.Token(); !errors.Is(more, io.EOF) {
			err = errors.New("more than one object")
		}
	}
	if err != nil {
		server.BadRequest(c, "body must be a JSON object with the expected fields")
		return false
	}
	return true
}

func credentials(c *gin.Context) (email, password string, ok bool) {
	var body struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if !decode(c, &body, false) {
		return "", "", false
	}
	// One account per address, however it is typed.
	email = strings.ToLower(strings.TrimSpace(body.Email))
	var problems []string
	if len(email) > 254 || !emailForm.MatchString(email) {
		problems = append(problems, "email must be an email address")
	}
	if length := utf8.RuneCountInString(body.Password); length < 8 || length > 128 {
		problems = append(problems, "password must be 8 to 128 characters")
	}
	if problems != nil {
		server.BadRequest(c, problems...)
		return "", "", false
	}
	return email, body.Password, true
}

// The token of the body for an app, of the cookie for a browser: never one for the other.
func refreshTokenOf(c *gin.Context) (string, bool) {
	var body struct {
		RefreshToken string `json:"refreshToken"`
	}
	if !decode(c, &body, true) {
		return "", false
	}
	if wantsTokens(c.Request) {
		return body.RefreshToken, true
	}
	return cookie(c.Request, refreshCookie), true
}

func setCookie(c *gin.Context, name, value string, maxAge int, sameSite http.SameSite, path string) {
	http.SetCookie(c.Writer, &http.Cookie{Name: name, Value: value, MaxAge: maxAge, Path: path, HttpOnly: true, Secure: overHTTPS(c.Request), SameSite: sameSite})
}

func setSessionCookies(c *gin.Context, tokens pair) {
	// "Lax" lets a link to the app arrive signed in. The refresh token only ever goes to the auth routes.
	setCookie(c, accessCookie, tokens.AccessToken, int(accessLife.Seconds()), http.SameSiteLaxMode, "/api")
	setCookie(c, refreshCookie, tokens.RefreshToken, int(refreshLife.Seconds()), http.SameSiteStrictMode, "/api/auth")
}

func signedIn(c *gin.Context, status int, account Account, tokens pair, err error) {
	if err != nil {
		answer(c, err)
		return
	}
	if wantsTokens(c.Request) {
		c.JSON(status, gin.H{"id": account.ID, "email": account.Email, "accessToken": tokens.AccessToken, "refreshToken": tokens.RefreshToken})
		return
	}
	setSessionCookies(c, tokens)
	c.JSON(status, account)
}

func (s *Service) handleRegister(c *gin.Context) {
	email, password, ok := credentials(c)
	if !ok {
		return
	}
	account, tokens, err := s.register(c.Request.Context(), email, password)
	signedIn(c, http.StatusCreated, account, tokens, err)
}

func (s *Service) handleLogin(c *gin.Context) {
	email, password, ok := credentials(c)
	if !ok {
		return
	}
	account, tokens, err := s.login(c.Request.Context(), email, password, clientAddress(c.Request))
	signedIn(c, http.StatusOK, account, tokens, err)
}

func (s *Service) handleRefresh(c *gin.Context) {
	token, ok := refreshTokenOf(c)
	if !ok {
		return
	}
	tokens, err := s.refresh(c.Request.Context(), token)
	switch {
	case err != nil:
		answer(c, err)
	case wantsTokens(c.Request):
		c.JSON(http.StatusOK, tokens)
	default:
		setSessionCookies(c, tokens)
		c.Status(http.StatusNoContent)
	}
}

func (s *Service) handleLogout(c *gin.Context) {
	token, ok := refreshTokenOf(c)
	if !ok {
		return
	}
	if err := s.logout(c.Request.Context(), token); err != nil {
		answer(c, err)
		return
	}
	if !wantsTokens(c.Request) {
		setCookie(c, accessCookie, "", -1, http.SameSiteLaxMode, "/api")
		setCookie(c, refreshCookie, "", -1, http.SameSiteStrictMode, "/api/auth")
	}
	c.Status(http.StatusNoContent)
}
