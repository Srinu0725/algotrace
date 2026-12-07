# AlgoTrace release candidate

Includes Batch E and the Python main-guard patch. Recursion now auto-fits the visible calls, centers the tree, prioritizes recursion in Auto mode, and expands the canvas in Focus mode. Manual zoom remains available. Large trees may require zooming and scrolling.

## Local verification (PowerShell)
Stop any standalone Go server before starting Compose. From the repository root, retain the existing database password and session secret.

```powershell
$env:ALGOTRACE_COMPOSE_DSN="postgresql://algotrace:local-dev-only@postgres:5432/algotrace?sslmode=disable"
if (-not $env:ALGOTRACE_SESSION_SECRET) { $env:ALGOTRACE_SESSION_SECRET = [guid]::NewGuid().ToString('N') + [guid]::NewGuid().ToString('N') }
go mod tidy
go test -count=1 ./cmd/... ./internal/...
go vet ./cmd/... ./internal/...
docker build -t algotrace-python:dev ./internal/tracer
docker compose -f compose.yaml -f compose.integration.yaml up -d --build
$env:ALGOTRACE_TEST_BASE='http://127.0.0.1:8090/api'
python scripts/session_smoke.py
python scripts/runtime_smoke.py
python scripts/algorithm_regression.py
```
Expect 34 algorithm cases. Other runtime images must already exist; see BATCH-E-UPDATE.md for build commands. Open http://127.0.0.1:8090/workspace and verify recursive sum with main guard, Fibonacci, playback, Fit, manual zoom, Focus, and both workspace maximize controls.

## Private deployment
Use a dedicated Linux host, firewall inbound access, and an authenticated HTTPS reverse proxy forwarding to loopback port 8090 with original Host and WebSocket upgrade. Set a strong persistent session secret and a unique database password/DSN. Build all runtime images on that host. Use the three compose files (compose.yaml, compose.integration.yaml, compose.private.yaml) in that order. The private override enables secure cookies; plain HTTP is not supported with that override. Back up the database volume. Do not run multiple backend instances against the same Docker daemon/database. Never expose the Docker socket or PostgreSQL port to the internet.

## Public release gate
This is not a public arbitrary-code sandbox. Docker socket access and shared host kernel remain risks. Require an independently reviewed isolation boundary (dedicated disposable execution hosts or compatible microVM sandbox), abuse controls and load/security testing before enabling unrestricted public execution. Anonymous sessions are not account authentication. Live per-step streaming remains deferred; WebSockets report job status and completed traces are retrieved by API. No claim of public deployment or browser integration validation is made.
