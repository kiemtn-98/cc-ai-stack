//go:build e2e

package app

import "testing"

// Who the streams of the e2e test are opened as; sign-in plugs in here (auth).

func signedIn(*testing.T, string) string { return "" }

func checkLimits(*testing.T, string) {}
