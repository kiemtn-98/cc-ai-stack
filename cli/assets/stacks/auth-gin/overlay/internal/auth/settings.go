// Package auth is sign-in with a password, kept by this application: its routes, and the check the
// resources put in front of their handlers.
package auth

import "errors"

// Settings are the variables of sign-in.
type Settings struct {
	Secret []byte
	// Closed refuses new accounts.
	Closed bool
}

// LoadSettings reads them with getenv. A message names the variable and never shows its value.
func LoadSettings(getenv func(string) string) (Settings, error) {
	secret := []byte(getenv("JWT_SECRET"))
	if len(secret) < 32 {
		return Settings{}, errors.New("JWT_SECRET must be set to at least 32 bytes (see .env.example)")
	}
	registration := getenv("AUTH_REGISTRATION")
	if registration != "" && registration != "open" && registration != "closed" {
		return Settings{}, errors.New(`AUTH_REGISTRATION must be "open" or "closed"`)
	}
	return Settings{Secret: secret, Closed: registration == "closed"}, nil
}
