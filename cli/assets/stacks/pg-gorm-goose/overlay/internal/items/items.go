// Package items is a sample resource that shows the layers: handler, validation and repository.
// Replace it with the first real feature.
package items

import (
	"context"
	"time"

	"gorm.io/gorm"
)

// Item is a row of the items table. The table comes from the migrations, never from GORM: do not use AutoMigrate.
type Item struct {
	ID        int64     `gorm:"primaryKey"`
	Title     string    `gorm:"not null"`
	CreatedAt time.Time `gorm:"not null"`
}

// TableName is the table the migrations create.
func (Item) TableName() string { return "items" }

// Store is where the items live.
type Store interface {
	// List returns at most limit items, newest first, older than the id before; 0 starts from the newest.
	List(ctx context.Context, before int64, limit int) ([]Item, error)
	Create(ctx context.Context, title string) (Item, error)
}

// Repository keeps the items in the database.
type Repository struct{ db *gorm.DB }

// NewRepository returns a Store backed by db.
func NewRepository(db *gorm.DB) *Repository { return &Repository{db: db} }

// List implements Store.
func (r *Repository) List(ctx context.Context, before int64, limit int) ([]Item, error) {
	items := []Item{}
	// By id and not by offset: items added meanwhile neither repeat nor hide others.
	query := r.db.WithContext(ctx).Order("id DESC").Limit(limit)
	if before > 0 {
		query = query.Where("id < ?", before)
	}
	if err := query.Find(&items).Error; err != nil {
		return nil, err
	}
	return items, nil
}

// Create implements Store.
func (r *Repository) Create(ctx context.Context, title string) (Item, error) {
	item := Item{Title: title}
	if err := r.db.WithContext(ctx).Create(&item).Error; err != nil {
		return Item{}, err
	}
	return item, nil
}
