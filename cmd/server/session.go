package main

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"github.com/Srinu0725/algotrace/internal/jobs"
	"github.com/google/uuid"
	"net/http"
	"strings"
	"time"
)

type ownerKey struct{}

func owner(r *http.Request) string { s, _ := r.Context().Value(ownerKey{}).(string); return s }
func signature(secret, id string) string {
	h := hmac.New(sha256.New, []byte(secret))
	h.Write([]byte(id))
	return hex.EncodeToString(h.Sum(nil))
}

// Anonymous browser sessions isolate jobs without requiring account registration.
func sessionAPI(m *jobs.Manager, secret string, secure bool, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/health" || r.URL.Path == "/ready" {
			next.ServeHTTP(w, r)
			return
		}
		id := ""
		if c, e := r.Cookie("algotrace_session"); e == nil {
			p := strings.Split(c.Value, ".")
			if len(p) == 2 && hmac.Equal([]byte(p[1]), []byte(signature(secret, p[0]))) {
				if _, e := uuid.Parse(p[0]); e == nil {
					id = p[0]
				}
			}
		}
		if id == "" {
			id = uuid.NewString()
			http.SetCookie(w, &http.Cookie{Name: "algotrace_session", Value: id + "." + signature(secret, id), Path: "/", HttpOnly: true, Secure: secure, SameSite: http.SameSiteStrictMode, MaxAge: 604800, Expires: time.Now().Add(7 * 24 * time.Hour)})
		}
		path := r.URL.Path
		if path == "/jobs/history" {
			if r.Method != http.MethodGet {
				methodNotAllowed(w, http.MethodGet)
				return
			}
			list, err := m.OwnedHistory(id)
			if err != nil {
				http.Error(w, "History unavailable", 503)
				return
			}
			writeJSON(w, 200, list)
			return
		}
		if strings.HasPrefix(path, "/jobs/") || strings.HasPrefix(path, "/ws/jobs/") {
			key := strings.Split(strings.TrimPrefix(strings.TrimPrefix(path, "/ws"), "/jobs/"), "/")[0]
			j, ok := m.Get(key)
			if !ok || j.Owner != id {
				http.Error(w, "Job not found", 404)
				return
			}
		}
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), ownerKey{}, id)))
	})
}
