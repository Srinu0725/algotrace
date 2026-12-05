package jobs

import (
	"context"
	"log"
	"time"
)

// Stats exposes aggregate counts only, never source code or job identifiers.
func (m *Manager) Stats() map[string]int {
	m.mu.RLock()
	defer m.mu.RUnlock()
	s := map[string]int{"queue_depth": len(m.queue), "queue_capacity": cap(m.queue), "retained_jobs": len(m.store), "trace_cache_bytes": m.traceBytes, "subscribers": m.subscriberCount}
	for _, j := range m.store {
		s["jobs_"+j.Status]++
	}
	return s
}

// Maintain removes expired durable terminal jobs even during idle periods.
func (m *Manager) Maintain(ctx context.Context) {
	ticker := time.NewTicker(time.Hour)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			if m.persistence != nil {
				if _, err := m.persistence.query(`DELETE FROM algotrace_jobs WHERE updated_at < now()-interval '7 days' AND job->>'status' NOT IN ('queued','running');`); err != nil {
					log.Printf("database retention failed: %v", err)
				}
			}
		}
	}
}
