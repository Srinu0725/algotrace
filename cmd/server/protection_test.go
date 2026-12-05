package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestOriginProtection(t *testing.T) {
	h := protectAPI(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(202) }))
	for _, tc := range []struct {
		origin string
		want   int
	}{{"", 202}, {"http://example.com", 202}, {"https://other.example", 403}} {
		r := httptest.NewRequest("POST", "http://example.com/execute", nil)
		r.Header.Set("Origin", tc.origin)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != tc.want {
			t.Fatalf("origin %q: got %d", tc.origin, w.Code)
		}
	}
}
