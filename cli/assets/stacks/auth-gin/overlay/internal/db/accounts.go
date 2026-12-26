package db

import "api/internal/auth"

// Accounts returns the store of sign-in.
func (d *DB) Accounts() auth.Store { return auth.NewRepository(d.gorm) }
