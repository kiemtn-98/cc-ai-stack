package auth

import (
	"mime"
	"net"
	"net/http"
	"strings"

	"api/internal/server"

	"github.com/gin-gonic/gin"
)

const (
	accessCookie  = "access_token"
	refreshCookie = "refresh_token"
)

// The last hop is the one the proxy wrote; anything before it comes from the caller and can be made up.
func lastHop(r *http.Request, header string) string {
	hops := strings.Split(strings.Join(r.Header.Values(header), ","), ",")
	return strings.TrimSpace(hops[len(hops)-1])
}

// Caddy or the load balancer stands in front of the API.
func clientAddress(r *http.Request) string {
	if forwarded := lastHop(r, "X-Forwarded-For"); forwarded != "" {
		return forwarded
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

// A server without a domain serves plain HTTP, where a "Secure" cookie would never come back.
func overHTTPS(r *http.Request) bool {
	return r.TLS != nil || lastHop(r, "X-Forwarded-Proto") == "https"
}

func cookie(r *http.Request, name string) string {
	found, err := r.Cookie(name)
	if err != nil {
		return ""
	}
	return found.Value
}

func accessToken(r *http.Request) string {
	if scheme, token, found := strings.Cut(r.Header.Get("Authorization"), " "); found && strings.EqualFold(scheme, "Bearer") {
		return strings.TrimSpace(token)
	}
	return cookie(r, accessCookie)
}

// wantsTokens is how an app without cookies asks: the tokens go in the body, and no cookie is read or written.
func wantsTokens(r *http.Request) bool { return r.Header.Get("X-Auth-Mode") == "token" }

func isJSON(contentType string) bool {
	kind, _, err := mime.ParseMediaType(contentType)
	return err == nil && strings.HasPrefix(kind, "application/") && (kind == "application/json" || strings.HasSuffix(kind, "+json"))
}

// The routes whose body is a file and not JSON.
var binaryRoutes = map[string]bool{"POST /api/files": true}

// requireJSON stands against forged requests, next to "SameSite": a form on another site cannot send JSON.
func requireJSON(c *gin.Context) {
	switch c.Request.Method {
	case http.MethodGet, http.MethodHead, http.MethodOptions:
		return
	}
	contentType := c.GetHeader("Content-Type")
	// A file route insists on its type: another site can send bytes without any, and no preflight would ask.
	if binaryRoutes[c.Request.Method+" "+c.FullPath()] {
		if kind, _, err := mime.ParseMediaType(contentType); err != nil || kind != "application/octet-stream" {
			server.Fail(c, http.StatusUnsupportedMediaType, "Send application/octet-stream")
		}
		return
	}
	// The handlers read a body whatever it says it is, so one without a type is refused too.
	if (contentType != "" || c.Request.ContentLength != 0) && !isJSON(contentType) {
		server.Fail(c, http.StatusUnsupportedMediaType, "Send application/json")
	}
}
