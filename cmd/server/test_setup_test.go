package main

import (
	"os"
	"testing"
)

func TestMain(m *testing.M) {
	os.Unsetenv("ALGOTRACE_SESSION_SECRET")
	os.Unsetenv("ALGOTRACE_SECURE_COOKIE")

	os.Exit(m.Run())
}
