package files

import (
	"encoding/base64"
	"errors"
	"io"
	"math"
	"net/http"
	"strconv"
	"time"

	"api/internal/auth"
	"api/internal/server"

	"github.com/gin-gonic/gin"
)

const (
	defaultLimit = 20
	maxLimit     = 100
)

// What the clients see: the key of the file on the disk stays here.
type response struct {
	ID        int64     `json:"id"`
	Name      string    `json:"name"`
	Type      string    `json:"type"`
	Size      int64     `json:"size"`
	CreatedAt time.Time `json:"createdAt"`
}

type page struct {
	Items      []response `json:"items"`
	NextCursor *string    `json:"nextCursor"`
}

func toResponse(f File) response {
	return response{ID: f.ID, Name: f.Name, Type: f.Type, Size: f.Size, CreatedAt: f.CreatedAt.UTC()}
}

func encodeCursor(id int64) string {
	return base64.RawURLEncoding.EncodeToString([]byte(strconv.FormatInt(id, 10)))
}

// Routes registers /api/files. Every route needs a sign-in, and each account sees its own files.
func Routes(service *Service) func(*gin.RouterGroup) {
	return func(api *gin.RouterGroup) {
		h := handler{service}
		group := api.Group("/files")
		group.POST("", h.upload)
		group.GET("", h.list)
		group.GET("/:id/content", h.content)
		group.DELETE("/:id", h.remove)
	}
}

type handler struct{ service *Service }

func owner(c *gin.Context) int64 { return c.MustGet("account").(*auth.Account).ID }

// answer sends a refusal as it is; anything else is a 500 whose cause is logged, never sent.
func answer(c *gin.Context, err error) {
	var refused *refusal
	switch {
	case !errors.As(err, &refused):
		_ = c.Error(err)
		server.Fail(c, http.StatusInternalServerError, "Internal server error")
	case refused.status == http.StatusBadRequest:
		server.BadRequest(c, refused.message)
	default:
		server.Fail(c, refused.status, refused.message)
	}
}

func fileID(c *gin.Context) (int64, bool) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id < 1 || id > math.MaxInt64-1 {
		answer(c, errNotFound)
		return 0, false
	}
	return id, true
}

// idleBody gives every read of the body its own deadline, so a slow upload goes on and a silent one ends.
type idleBody struct {
	body    io.Reader
	control *http.ResponseController
	idle    time.Duration
}

func (b idleBody) extend() {
	// Only a writer without a connection, as in a test, cannot set it.
	_ = b.control.SetReadDeadline(time.Now().Add(b.idle))
}

func (b idleBody) Read(p []byte) (int, error) {
	b.extend()
	return b.body.Read(p)
}

// The body of the request is the file itself.
func (h handler) upload(c *gin.Context) {
	body := idleBody{c.Request.Body, http.NewResponseController(c.Writer), h.service.idle}
	// Also for a refusal: the server reads what is left of the body before it sends the answer. Without a body the
	// server already reads the connection for the next request, and a deadline would cancel this one.
	if c.Request.ContentLength != 0 {
		body.extend()
	}
	name := cleanName(c.Query("name"))
	if name == "" {
		server.BadRequest(c, "name must be the name of the file, at most 255 characters")
		return
	}
	file, err := h.service.Upload(c.Request.Context(), owner(c), name, body)
	if err != nil {
		answer(c, err)
		return
	}
	c.JSON(http.StatusCreated, toResponse(*file))
}

func (h handler) list(c *gin.Context) {
	limit := defaultLimit
	if value, given := c.GetQuery("limit"); given {
		parsed, err := strconv.Atoi(value)
		if err != nil || parsed < 1 || parsed > maxLimit {
			server.BadRequest(c, "limit must be between 1 and "+strconv.Itoa(maxLimit))
			return
		}
		limit = parsed
	}
	var before int64
	if cursor, given := c.GetQuery("cursor"); given {
		decoded, _ := base64.RawURLEncoding.DecodeString(cursor)
		id, err := strconv.ParseInt(string(decoded), 10, 64)
		if err != nil || id < 1 || encodeCursor(id) != cursor {
			server.BadRequest(c, "cursor is not valid")
			return
		}
		before = id
	}
	rows, err := h.service.store.List(c.Request.Context(), owner(c), before, limit+1)
	if err != nil {
		answer(c, err)
		return
	}
	result := page{Items: make([]response, min(len(rows), limit))}
	for i := range result.Items {
		result.Items[i] = toResponse(rows[i])
	}
	if len(rows) > limit {
		next := encodeCursor(rows[limit-1].ID)
		result.NextCursor = &next
	}
	c.JSON(http.StatusOK, result)
}

func (h handler) content(c *gin.Context) {
	id, ok := fileID(c)
	if !ok {
		return
	}
	file, content, err := h.service.Open(c.Request.Context(), owner(c), id)
	if err != nil {
		answer(c, err)
		return
	}
	defer content.Close()
	// Always saved, never shown: a browser must not run what somebody uploaded.
	c.Header("Content-Type", file.Type)
	c.Header("Content-Disposition", attachment(file.Name))
	c.Header("X-Content-Type-Options", "nosniff")
	// Without this a browser may keep it, and show it after sign-out or deletion.
	c.Header("Cache-Control", "private, no-store")
	http.ServeContent(c.Writer, c.Request, "", file.CreatedAt, content)
}

func (h handler) remove(c *gin.Context) {
	id, ok := fileID(c)
	if !ok {
		return
	}
	if err := h.service.Remove(c.Request.Context(), owner(c), id); err != nil {
		answer(c, err)
		return
	}
	c.Status(http.StatusNoContent)
}
