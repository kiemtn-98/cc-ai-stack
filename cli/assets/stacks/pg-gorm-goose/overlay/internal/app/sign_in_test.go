package app

import "net/http"

// How the tests of the program make their requests; sign-in plugs in here (auth).

func testEnv(getenv func(string) string) func(string) string { return getenv }

func testGet(url string) (*http.Response, error) { return http.Get(url) }
