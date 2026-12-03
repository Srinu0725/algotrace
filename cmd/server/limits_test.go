package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestExecutionAdmissionLimit(t *testing.T) {
	h := limitExecutions(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(202) }))
	for i := 0; i < 61; i++ {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest("POST", "/execute", nil))
		want := 202
		if i == 60 {
			want = 429
		}
		if w.Code != want {
			t.Fatalf("request %d: %d", i, w.Code)
		}
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("GET", "/health", nil))
	if w.Code != 202 {
		t.Fatal(w.Code)
	}
}
