package jobs

import "context"

func (m *Manager) CheckPersistence(ctx context.Context) error {
	if m.persistence != nil && m.persistence.pool != nil {
		return m.persistence.pool.Ping(ctx)
	}
	return nil
}

// CancelOutstanding stops accepting work and requests cancellation of retained active jobs.
func (m *Manager) CancelOutstanding() {
	m.mu.RLock()
	ids := make([]string, 0)
	for id, j := range m.store {
		if !IsTerminalStatus(j.Status) {
			ids = append(ids, id)
		}
	}
	m.mu.RUnlock()
	for _, id := range ids {
		_ = m.Cancel(id)
	}
}
