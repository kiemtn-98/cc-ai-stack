package auth

import (
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
)

// [RT-14] A stream belongs to the account of its token and ends with it.
func TestAStreamBelongsToTheAccountAndTheTimeOfItsToken(t *testing.T) {
	token, err := SignAccess([]byte("a-secret-of-thirty-two-characters!!"), 7)
	if err != nil {
		t.Fatal(err)
	}
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest("GET", "/api/events", nil)
	c.Request.Header.Set("Authorization", "Bearer "+token)
	account, expires := StreamOf(c)
	if left := time.Until(expires); account != "7" || left <= 0 || left > accessLife {
		t.Fatalf("got %q for %v", account, left)
	}
	c.Request.Header.Set("Authorization", "Bearer nothing")
	if _, expires := StreamOf(c); !expires.IsZero() {
		t.Fatalf("a token that cannot be read holds until %v", expires)
	}
}
