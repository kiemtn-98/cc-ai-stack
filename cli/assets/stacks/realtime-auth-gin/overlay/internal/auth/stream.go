package auth

import (
	"time"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
)

// StreamOf tells whose a long-lived request is and until when its sign-in holds. Only for a route behind Protect,
// which has checked the token: it is read here without checking it again.
func StreamOf(c *gin.Context) (string, time.Time) {
	claims := jwt.RegisteredClaims{}
	if _, _, err := jwt.NewParser().ParseUnverified(accessToken(c.Request), &claims); err != nil || claims.ExpiresAt == nil {
		return "", time.Time{}
	}
	return claims.Subject, claims.ExpiresAt.Time
}
