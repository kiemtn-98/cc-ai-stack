package auth

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"strconv"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

const (
	accessLife  = 15 * time.Minute
	refreshLife = 14 * 24 * time.Hour
	issuer      = "__PROJECT_NAME__"
)

// SignAccess returns an access token of the user.
func SignAccess(secret []byte, userID int64) (string, error) {
	return jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.RegisteredClaims{
		Subject:   strconv.FormatInt(userID, 10),
		Issuer:    issuer,
		ExpiresAt: jwt.NewNumericDate(time.Now().Add(accessLife)),
	}).SignedString(secret)
}

// userIDOf reads a valid access token. The algorithm is fixed, so a token cannot choose it.
func userIDOf(secret []byte, token string) (int64, bool) {
	claims := jwt.RegisteredClaims{}
	_, err := jwt.ParseWithClaims(token, &claims, func(*jwt.Token) (any, error) { return secret, nil },
		jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}), jwt.WithIssuer(issuer), jwt.WithExpirationRequired())
	if err != nil {
		return 0, false
	}
	id, err := strconv.ParseInt(claims.Subject, 10, 64)
	return id, err == nil && id > 0
}

func newRefreshToken() string {
	bytes := make([]byte, 32)
	_, _ = rand.Read(bytes)
	return base64.RawURLEncoding.EncodeToString(bytes)
}

// tokenHash is what the database holds: a random token of this length needs no slow hash.
func tokenHash(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}
