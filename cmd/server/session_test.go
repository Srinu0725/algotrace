package main

import (
	"github.com/Srinu0725/algotrace/internal/jobs"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestSessionIsolation(t *testing.T) {
	m := jobs.NewManager(10)
	h := sessionAPI(m, "test-secret-32-characters-long-enough", false, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/execute" {
			if err := m.Submit(jobs.Job{ID: "private", Owner: owner(r), Code: "print(1)"}); err != nil {
				t.Fatal(err)
			}
		}
		w.WriteHeader(200)
	}))
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("POST", "/execute", nil))
	c := w.Result().Cookies()[0]
	for _, path := range []string{"/jobs/private", "/jobs/private/trace", "/jobs/private/cancel", "/ws/jobs/private"} {
		r := httptest.NewRequest("GET", path, nil)
		w = httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != 404 {
			t.Fatalf("unauthorized %s: %d", path, w.Code)
		}
		r = httptest.NewRequest("GET", path, nil)
		r.AddCookie(c)
		w = httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != 200 {
			t.Fatalf("owner %s: %d", path, w.Code)
		}
	}
}
