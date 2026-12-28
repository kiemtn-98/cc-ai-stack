package files

import (
	"context"
	"errors"
	"time"

	"gorm.io/gorm"
)

// File is a row of the files table; its content is on the disk under Key.
type File struct {
	ID        int64     `gorm:"primaryKey"`
	OwnerID   int64     `gorm:"not null"`
	Key       string    `gorm:"not null"`
	Name      string    `gorm:"not null"`
	Type      string    `gorm:"not null"`
	Size      int64     `gorm:"not null"`
	CreatedAt time.Time `gorm:"not null"`
}

// TableName is the table the migrations create.
func (File) TableName() string { return "files" }

// Store is where the rows live. A missing row is nil without an error.
type Store interface {
	Used(ctx context.Context, owner int64) (int64, error)
	// Add creates the row if the account stays within quota, after place has put the content in its place.
	// One Add of an account at a time gets that far.
	Add(ctx context.Context, file *File, quota int64, place func() error) error
	List(ctx context.Context, owner, before int64, limit int) ([]File, error)
	Find(ctx context.Context, owner, id int64) (*File, error)
	Delete(ctx context.Context, owner, id int64) (bool, error)
	Keys(ctx context.Context) ([]string, error)
}

// Repository keeps the rows in the database.
type Repository struct{ db *gorm.DB }

// NewRepository returns a Store backed by db.
func NewRepository(db *gorm.DB) *Repository { return &Repository{db: db} }

// errNotSaved marks a failure before the COMMIT: the row certainly does not exist, so its content can go.
var errNotSaved = errors.New("the file was not saved")

// quotaLock is a number no other advisory lock of this database uses.
const quotaLock = 4711

func used(db *gorm.DB, owner int64) (total int64, err error) {
	err = db.Model(&File{}).Where("owner_id = ?", owner).Select("COALESCE(SUM(size), 0)::bigint").Scan(&total).Error
	return total, err
}

// Used implements Store.
func (r *Repository) Used(ctx context.Context, owner int64) (int64, error) {
	return used(r.db.WithContext(ctx), owner)
}

// Add implements Store.
func (r *Repository) Add(ctx context.Context, file *File, quota int64, place func() error) error {
	// Not cancelled when the client leaves: a COMMIT cut off halfway may still happen, and the row would lose its file.
	return r.db.WithContext(context.WithoutCancel(ctx)).Transaction(func(tx *gorm.DB) error {
		if err := tx.Exec("SELECT pg_advisory_xact_lock(?::int, ?::int)", quotaLock, int32(file.OwnerID)).Error; err != nil {
			return err
		}
		total, err := used(tx, file.OwnerID)
		if err != nil {
			return err
		}
		if total+file.Size > quota {
			return errFull
		}
		if err := place(); err != nil {
			return err
		}
		if err := tx.Create(file).Error; err != nil {
			return errors.Join(errNotSaved, err)
		}
		return nil
	})
}

// List implements Store: newest first, those before the given id when it is not 0.
func (r *Repository) List(ctx context.Context, owner, before int64, limit int) (rows []File, err error) {
	query := r.db.WithContext(ctx).Where("owner_id = ?", owner)
	if before > 0 {
		query = query.Where("id < ?", before)
	}
	err = query.Order("id DESC").Limit(limit).Find(&rows).Error
	return rows, err
}

// Find implements Store.
func (r *Repository) Find(ctx context.Context, owner, id int64) (*File, error) {
	var rows []File
	err := r.db.WithContext(ctx).Where("id = ? AND owner_id = ?", id, owner).Limit(1).Find(&rows).Error
	if err != nil || len(rows) == 0 {
		return nil, err
	}
	return &rows[0], nil
}

// Delete implements Store.
func (r *Repository) Delete(ctx context.Context, owner, id int64) (bool, error) {
	result := r.db.WithContext(ctx).Where("id = ? AND owner_id = ?", id, owner).Delete(&File{})
	return result.RowsAffected > 0, result.Error
}

// Keys implements Store.
func (r *Repository) Keys(ctx context.Context) (keys []string, err error) {
	err = r.db.WithContext(ctx).Model(&File{}).Pluck("key", &keys).Error
	return keys, err
}
