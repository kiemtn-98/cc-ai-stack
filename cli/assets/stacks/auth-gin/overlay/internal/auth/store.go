package auth

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
	"gorm.io/gorm"
)

// User is a row of the users table.
type User struct {
	ID           int64     `gorm:"primaryKey"`
	Email        string    `gorm:"not null"`
	PasswordHash string    `gorm:"not null"`
	CreatedAt    time.Time `gorm:"not null"`
}

// TableName is the table the migrations create.
func (User) TableName() string { return "users" }

// RefreshToken is a row of the refresh_tokens table. Only the hash of a token is kept.
type RefreshToken struct {
	ID        int64  `gorm:"primaryKey"`
	UserID    int64  `gorm:"not null"`
	TokenHash string `gorm:"not null"`
	// FamilyID is shared by every token that came from one sign-in.
	FamilyID  string    `gorm:"not null"`
	ExpiresAt time.Time `gorm:"not null"`
	RevokedAt *time.Time
	CreatedAt time.Time `gorm:"not null"`
}

// TableName is the table the migrations create.
func (RefreshToken) TableName() string { return "refresh_tokens" }

// ErrEmailTaken is returned when the address already has an account.
var ErrEmailTaken = errors.New("this email already has an account")

// Store is where the accounts live. A missing row is nil without an error.
type Store interface {
	CreateUser(ctx context.Context, email, passwordHash string) (*User, error)
	UserByEmail(ctx context.Context, email string) (*User, error)
	UserByID(ctx context.Context, id int64) (*User, error)
	AddToken(ctx context.Context, token RefreshToken) error
	TokenByHash(ctx context.Context, hash string) (*RefreshToken, error)
	// Rotate revokes the old token and stores the next one, only if the old one is still alive at now.
	Rotate(ctx context.Context, old, next RefreshToken, now time.Time) (bool, error)
	// RevokeFamily ends the session the token belongs to.
	RevokeFamily(ctx context.Context, token RefreshToken, now time.Time) error
}

// Repository keeps the accounts in the database.
type Repository struct{ db *gorm.DB }

// NewRepository returns a Store backed by db.
func NewRepository(db *gorm.DB) *Repository { return &Repository{db: db} }

// CreateUser implements Store. The unique index decides, so two requests at once cannot both create the account.
func (r *Repository) CreateUser(ctx context.Context, email, passwordHash string) (*User, error) {
	user := &User{Email: email, PasswordHash: passwordHash}
	err := r.db.WithContext(ctx).Create(user).Error
	var refused *pgconn.PgError
	if errors.As(err, &refused) && refused.Code == "23505" {
		return nil, ErrEmailTaken
	}
	if err != nil {
		return nil, err
	}
	return user, nil
}

func first[T any](query *gorm.DB) (*T, error) {
	var rows []T
	if err := query.Limit(1).Find(&rows).Error; err != nil || len(rows) == 0 {
		return nil, err
	}
	return &rows[0], nil
}

// UserByEmail implements Store.
func (r *Repository) UserByEmail(ctx context.Context, email string) (*User, error) {
	return first[User](r.db.WithContext(ctx).Where("email = ?", email))
}

// UserByID implements Store.
func (r *Repository) UserByID(ctx context.Context, id int64) (*User, error) {
	return first[User](r.db.WithContext(ctx).Where("id = ?", id))
}

// AddToken implements Store.
func (r *Repository) AddToken(ctx context.Context, token RefreshToken) error {
	return r.db.WithContext(ctx).Create(&token).Error
}

// TokenByHash implements Store.
func (r *Repository) TokenByHash(ctx context.Context, hash string) (*RefreshToken, error) {
	return first[RefreshToken](r.db.WithContext(ctx).Where("token_hash = ?", hash))
}

// The lock is held until the transaction ends, so that a session is not ended while a refresh of it is storing its
// new token: that token would not be seen, and would stay usable. NO KEY UPDATE lets a sign-in of the same user go on.
func (r *Repository) locked(ctx context.Context, userID int64, work func(tx *gorm.DB) error) error {
	return r.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := tx.Exec("SELECT 1 FROM users WHERE id = ? FOR NO KEY UPDATE", userID).Error; err != nil {
			return err
		}
		return work(tx)
	})
}

// Rotate implements Store.
func (r *Repository) Rotate(ctx context.Context, old, next RefreshToken, now time.Time) (bool, error) {
	rotated := false
	err := r.locked(ctx, old.UserID, func(tx *gorm.DB) error {
		// Only one of two requests with the same token changes the row.
		used := tx.Model(&RefreshToken{}).Where("id = ? AND revoked_at IS NULL AND expires_at > ?", old.ID, now).Update("revoked_at", now)
		if used.Error != nil || used.RowsAffected != 1 {
			return used.Error
		}
		rotated = true
		return tx.Create(&next).Error
	})
	return rotated && err == nil, err
}

// RevokeFamily implements Store.
func (r *Repository) RevokeFamily(ctx context.Context, token RefreshToken, now time.Time) error {
	return r.locked(ctx, token.UserID, func(tx *gorm.DB) error {
		return tx.Model(&RefreshToken{}).Where("family_id = ? AND revoked_at IS NULL", token.FamilyID).Update("revoked_at", now).Error
	})
}
