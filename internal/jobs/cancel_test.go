package jobs

import (
	"testing"
	"time"
)

func TestCancelQueuedJob(t *testing.T) {
	m := NewManager(2)
	if err := m.Submit(Job{ID: "cancel-queued", Code: "x"}); err != nil {
		t.Fatal(err)
	}
	if err := m.Cancel("cancel-queued"); err != nil {
		t.Fatal(err)
	}
	j, _ := m.Get("cancel-queued")
	if j.Status != StatusCancelled {
		t.Fatal(j.Status)
	}
}
func TestCancelRunningJob(t *testing.T) {
	m := NewManager(2)
	started := make(chan struct{})
	done := make(chan struct{})
	if err := m.StartLanguageWorkers(1, func(j Job) (ExecutionResult, error) {
		close(started)
		<-j.Context.Done()
		close(done)
		return ExecutionResult{}, j.Context.Err()
	}); err != nil {
		t.Fatal(err)
	}
	if err := m.Submit(Job{ID: "cancel-running", Code: "x"}); err != nil {
		t.Fatal(err)
	}
	select {
	case <-started:
	case <-time.After(time.Second):
		t.Fatal("worker not started")
	}
	if err := m.Cancel("cancel-running"); err != nil {
		t.Fatal(err)
	}
	select {
	case <-done:
	case <-time.After(time.Second):
		t.Fatal("worker not cancelled")
	}
	j, _ := m.Get("cancel-running")
	if j.Status != StatusCancelled {
		t.Fatal(j.Status)
	}
}
