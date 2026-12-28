package db

import "api/internal/files"

// Files returns the store of the uploaded files.
func (d *DB) Files() files.Store { return files.NewRepository(d.gorm) }
