package app

import (
	"context"
	"net/http"

	"api/internal/auth"
)

// How the tests of the program make their requests: signed in, since every resource asks for it.

const testSecret = "unit-tests-only-secret-0123456789abcdef"

func testEnv(getenv func(string) string) func(string) string {
	return func(key string) string {
		if value := getenv(key); value != "" || key != "JWT_SECRET" {
			return value
		}
		return testSecret
	}
}

func testGet(url string) (*http.Response, error) {
	token, err := auth.SignAccess([]byte(testSecret), 1)
	if err != nil {
		return nil, err
	}
	request, err := http.NewRequest(http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	request.Header.Set("Authorization", "Bearer "+token)
	return http.DefaultClient.Do(request)
}

// The one account the token above belongs to; the other methods are not called.
type oneAccount struct{ auth.Store }

func (oneAccount) UserByID(context.Context, int64) (*auth.User, error) {
	return &auth.User{ID: 1, Email: "tests@example.test"}, nil
}

func (f *fakeDatabase) Accounts() auth.Store { return oneAccount{} }
