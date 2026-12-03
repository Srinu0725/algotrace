package main

import (
	"net/http"
	"sync"
	"time"
)

// Global admission limit, independent of spoofable client IP headers.
func limitExecutions(next http.Handler) http.Handler {
	var mu sync.Mutex
	start := time.Now()
	count := 0
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost && r.URL.Path == "/execute" {
			mu.Lock()
			now := time.Now()
			if now.Sub(start) >= time.Minute {
				start = now
				count = 0
			}
			allowed := count < 60
			if allowed {
				count++
			}
			mu.Unlock()
			if !allowed {
				w.Header().Set("Retry-After", "60")
				http.Error(w, "Execution rate limit exceeded", http.StatusTooManyRequests)
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}
