package executor

import (
	"context"
	"fmt"
	"os/exec"
	"strings"
)

// RecoverContainers must only run on a dedicated execution daemon with no other AlgoTrace server active.
func RecoverContainers(ctx context.Context) error {
	out, err := exec.CommandContext(ctx, "docker", "ps", "-aq", "--filter", "label=io.algotrace.execution=true").Output()
	if err != nil {
		return fmt.Errorf("list execution containers: %w", err)
	}
	for _, id := range strings.Fields(string(out)) {
		if err := removeContainer(id); err != nil {
			return err
		}
	}
	return nil
}

func CheckRuntime(ctx context.Context) error {
	return exec.CommandContext(ctx, "docker", "image", "inspect", "python:3.12-alpine", "node:22-alpine", "algotrace-python:dev", "algotrace-javascript:dev", "algotrace-compiled:dev", "algotrace-compiled-tracer:dev").Run()
}
