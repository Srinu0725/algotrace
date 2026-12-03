package executor

import "testing"

func TestSupportedLanguages(t *testing.T) {
	for _, s := range []string{"python", "javascript", "c", "cpp", "java"} {
		if !SupportsLanguage(s) {
			t.Fatal(s)
		}
	}
	if SupportsLanguage("shell") {
		t.Fatal("unexpected language")
	}
}
