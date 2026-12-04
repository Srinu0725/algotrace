package jobs

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"sort"
	"strings"
	"time"
)

// PostgreSQL adapter uses psql with stdin SQL and hex-encoded JSON values.
// No shell interpolation or additional Go dependencies are required.
type postgresStore struct{ dsn string }

func (p *postgresStore) query(sql string) ([]byte, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, "psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1")
	if p.dsn == "compose" {
		cmd = exec.CommandContext(ctx, "docker", "compose", "exec", "-T", "postgres", "psql", "-U", "algotrace", "-d", "algotrace", "-X", "-qAt", "-v", "ON_ERROR_STOP=1")
	}
	cmd.Env = append(os.Environ(), "PGDATABASE="+p.dsn, "PGCONNECT_TIMEOUT=3")
	cmd.Stdin = strings.NewReader(sql)
	out, err := cmd.Output()
	if err != nil {
		return nil, fmt.Errorf("postgres operation failed: %w", err)
	}
	return out, nil
}
func sqlJSON(b []byte) string {
	return fmt.Sprintf("convert_from(decode('%x','hex'),'UTF8')::jsonb", b)
}
func (p *postgresStore) save(j Job, trace []byte) error {
	b, err := json.Marshal(j)
	if err != nil {
		return err
	}
	t := "NULL"
	if len(trace) > 0 {
		t = sqlJSON(trace)
	}
	_, err = p.query(fmt.Sprintf(`INSERT INTO algotrace_jobs(id,job,trace,updated_at) VALUES ((%s)->>'id',%s,%s,now()) ON CONFLICT(id) DO UPDATE SET job=excluded.job,trace=COALESCE(excluded.trace,algotrace_jobs.trace),updated_at=now();`, sqlJSON(b), sqlJSON(b), t))
	return err
}
func NewPersistentManager(queueSize int, dsn string) (*Manager, error) {
	m := NewManager(queueSize)
	p := &postgresStore{dsn: dsn}
	_, err := p.query(`CREATE TABLE IF NOT EXISTS algotrace_jobs(id text PRIMARY KEY,job jsonb NOT NULL,trace jsonb,updated_at timestamptz NOT NULL); CREATE INDEX IF NOT EXISTS algotrace_jobs_updated ON algotrace_jobs(updated_at); DELETE FROM algotrace_jobs WHERE updated_at < now()-interval '7 days'; UPDATE algotrace_jobs SET job=job || jsonb_build_object('status','failed','error','Server restarted before execution finished','updated_at',now()),updated_at=now() WHERE job->>'status' IN ('queued','running');`)
	if err != nil {
		return nil, err
	}
	m.persistence = p
	return m, nil
}
func (p *postgresStore) get(id string, trace bool) ([]byte, bool) {
	col := "job"
	if trace {
		col = "trace"
	}
	b, _ := json.Marshal(id)
	out, err := p.query(fmt.Sprintf("SELECT %s FROM algotrace_jobs WHERE id=(%s #>> '{}');", col, sqlJSON(b)))
	out = []byte(strings.TrimSpace(string(out)))
	return out, err == nil && len(out) > 0
}
func (m *Manager) Cancel(id string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	j, ok := m.store[id]
	if !ok {
		return ErrJobNotFound
	}
	if IsTerminalStatus(j.Status) {
		return errors.New("job already finished")
	}
	j.Status = StatusCancelled
	j.Error = "Execution cancelled"
	j.UpdatedAt = time.Now()
	if m.persistence != nil {
		if err := m.persistence.save(j, nil); err != nil {
			return err
		}
	}
	m.store[id] = j
	if cancel := m.cancels[id]; cancel != nil {
		cancel()
	}
	m.publishJobLocked(j)
	return nil
}

// History requires explicit job IDs (capability-based access), not a global list.
func (m *Manager) History(ids []string) []Job {
	out := make([]Job, 0)
	seen := map[string]bool{}
	for _, id := range ids {
		if seen[id] {
			continue
		}
		seen[id] = true
		if j, ok := m.Get(id); ok {
			out = append(out, j)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].CreatedAt.After(out[j].CreatedAt) })
	return out
}
