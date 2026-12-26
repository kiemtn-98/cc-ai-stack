package items

import (
	"encoding/base64"
	"strconv"

	"github.com/gin-gonic/gin"
)

const (
	defaultLimit = 20
	maxLimit     = 100
)

// page is one page of items; NextCursor is null on the last one.
type page struct {
	Items      []response `json:"items"`
	NextCursor *string    `json:"nextCursor"`
}

// encodeCursor makes a cursor, opaque to clients so that what is inside can change without breaking them.
func encodeCursor(id int64) string {
	return base64.RawURLEncoding.EncodeToString([]byte(strconv.FormatInt(id, 10)))
}

// pageRequest reads "limit" and "cursor" from the query, or says what is wrong with them.
func pageRequest(c *gin.Context) (before int64, limit int, refused *invalid) {
	limit = defaultLimit
	if value, given := c.GetQuery("limit"); given {
		parsed, err := strconv.Atoi(value)
		if err != nil || parsed < 1 || parsed > maxLimit {
			return 0, 0, badRequest("limit must be between 1 and " + strconv.Itoa(maxLimit))
		}
		limit = parsed
	}
	if cursor, given := c.GetQuery("cursor"); given {
		decoded, _ := base64.RawURLEncoding.DecodeString(cursor)
		id, err := strconv.ParseInt(string(decoded), 10, 64)
		// One id has one cursor: a sign or a leading zero would give it a second.
		if err != nil || id < 1 || encodeCursor(id) != cursor {
			return 0, 0, badRequest("cursor is not valid")
		}
		before = id
	}
	return before, limit, nil
}

// toPage turns the rows into a page. There is one row more than the page when there is a next one.
func toPage(rows []Item, limit int) page {
	result := page{Items: make([]response, min(len(rows), limit))}
	for i := range result.Items {
		result.Items[i] = toResponse(rows[i])
	}
	if len(rows) > limit {
		next := encodeCursor(rows[limit-1].ID)
		result.NextCursor = &next
	}
	return result
}
