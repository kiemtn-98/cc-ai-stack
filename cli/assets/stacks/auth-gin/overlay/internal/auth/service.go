package auth

import (
	"context"
	"crypto/rand"
	"errors"
	"log/slog"
	"net/http"
	"sync"
	"time"
)

// Account is who is signed in.
type Account struct {
	ID    int64  `json:"id"`
	Email string `json:"email"`
}

type pair struct {
	AccessToken  string `json:"accessToken"`
	RefreshToken string `json:"refreshToken"`
}

// refusal is why a request was refused: the status and the message of the error body.
type refusal struct {
	status  int
	message string
}

func (r *refusal) Error() string { return r.message }

var (
	errClosed = &refusal{http.StatusForbidden, "Creating accounts is turned off"}
	errTaken  = &refusal{http.StatusConflict, "This email already has an account"}
	// The same answer for an unknown email and a wrong password, so neither tells which accounts exist.
	errWrong   = &refusal{http.StatusUnauthorized, "Invalid email or password"}
	errExpired = &refusal{http.StatusUnauthorized, "Sign in again"}
	errTooMany = &refusal{http.StatusTooManyRequests, "Too many attempts, try again later"}
)

// Service is sign-in over a Store.
type Service struct {
	store    Store
	settings Settings
	limit    *loginLimit
	logger   *slog.Logger
}

// NewService returns the sign-in of the program.
func NewService(store Store, settings Settings, logger *slog.Logger) *Service {
	return &Service{store: store, settings: settings, limit: newLoginLimit(), logger: logger}
}

// Compared against for an unknown email, so that it takes as long as a wrong password.
var dummyHash = sync.OnceValue(func() string { return hashPassword(rand.Text()) })

func (s *Service) register(ctx context.Context, email, password string) (Account, pair, error) {
	if s.settings.Closed {
		return Account{}, pair{}, errClosed
	}
	user, err := s.store.CreateUser(ctx, email, hashPassword(password))
	if errors.Is(err, ErrEmailTaken) {
		return Account{}, pair{}, errTaken
	}
	if err != nil {
		return Account{}, pair{}, err
	}
	return s.signIn(ctx, user)
}

func (s *Service) login(ctx context.Context, email, password, address string) (Account, pair, error) {
	key := address + " " + email
	if !s.limit.attempt(key, time.Now()) {
		return Account{}, pair{}, errTooMany
	}
	user, err := s.store.UserByEmail(ctx, email)
	if err != nil {
		return Account{}, pair{}, err
	}
	var matches bool
	if user == nil {
		passwordMatches(dummyHash(), password)
	} else {
		matches = passwordMatches(user.PasswordHash, password)
	}
	if !matches {
		// Neither the email nor the password is logged.
		s.logger.WarnContext(ctx, "Sign-in refused")
		return Account{}, pair{}, errWrong
	}
	s.limit.reset(key)
	return s.signIn(ctx, user)
}

func (s *Service) signIn(ctx context.Context, user *User) (Account, pair, error) {
	tokens, row, err := s.issue(user.ID, rand.Text())
	if err == nil {
		err = s.store.AddToken(ctx, row)
	}
	if err != nil {
		return Account{}, pair{}, err
	}
	return Account{ID: user.ID, Email: user.Email}, tokens, nil
}

// issue makes the tokens of a user, and the row that has to be stored for the refresh token.
func (s *Service) issue(userID int64, familyID string) (pair, RefreshToken, error) {
	access, err := SignAccess(s.settings.Secret, userID)
	if err != nil {
		return pair{}, RefreshToken{}, err
	}
	refresh := newRefreshToken()
	row := RefreshToken{UserID: userID, FamilyID: familyID, TokenHash: tokenHash(refresh), ExpiresAt: time.Now().Add(refreshLife)}
	return pair{AccessToken: access, RefreshToken: refresh}, row, nil
}

func (s *Service) find(ctx context.Context, token string) (*RefreshToken, error) {
	if token == "" {
		return nil, nil
	}
	return s.store.TokenByHash(ctx, tokenHash(token))
}

// refresh exchanges a refresh token for new tokens. Each one works once.
func (s *Service) refresh(ctx context.Context, token string) (pair, error) {
	found, err := s.find(ctx, token)
	if err != nil {
		return pair{}, err
	}
	if found == nil {
		return pair{}, errExpired
	}
	tokens, next, err := s.issue(found.UserID, found.FamilyID)
	if err != nil {
		return pair{}, err
	}
	rotated, err := s.store.Rotate(ctx, *found, next, time.Now())
	if err != nil {
		return pair{}, err
	}
	if rotated {
		return tokens, nil
	}
	if found.ExpiresAt.After(time.Now()) {
		// Used before: someone else holds a copy, so the whole session ends.
		s.logger.WarnContext(ctx, "A used refresh token was sent again; the session is revoked", "user", found.UserID)
		if err := s.store.RevokeFamily(ctx, *found, time.Now()); err != nil {
			return pair{}, err
		}
	}
	return pair{}, errExpired
}

func (s *Service) logout(ctx context.Context, token string) error {
	found, err := s.find(ctx, token)
	if err != nil || found == nil {
		return err
	}
	return s.store.RevokeFamily(ctx, *found, time.Now())
}

// accountOf tells who an access token belongs to; nil once the account is gone.
func (s *Service) accountOf(ctx context.Context, token string) (*Account, error) {
	id, valid := userIDOf(s.settings.Secret, token)
	if !valid {
		return nil, nil
	}
	user, err := s.store.UserByID(ctx, id)
	if err != nil || user == nil {
		return nil, err
	}
	return &Account{ID: user.ID, Email: user.Email}, nil
}
