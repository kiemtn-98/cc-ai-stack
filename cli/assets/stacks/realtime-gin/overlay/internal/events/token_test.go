package events

import "testing"

// How the stream is asked for in the tests; sign-in plugs in here (auth).
func testToken(*testing.T) string { return "" }
