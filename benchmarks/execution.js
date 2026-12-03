import http from 'k6/http';
import { sleep } from 'k6';
import { Trend, Rate, Counter } from 'k6/metrics';

const executionLatency = new Trend('execution_e2e_ms', true);
const submissionLatency = new Trend('submission_latency_ms', true);
const traceLatency = new Trend('trace_fetch_ms', true);
const backendDuration = new Trend('backend_execution_ms', true);
const failureRate = new Rate('execution_failure_rate');
const completedJobs = new Counter('completed_jobs');
const submittedJobs = new Counter('submitted_jobs');
const recordedSteps = new Counter('recorded_trace_steps');

const BASE = __ENV.BASE_URL || 'http://localhost:8080';
const MODE = __ENV.MODE || 'trace';

export const options = {
    scenarios: {
        execution: {
            executor: 'constant-vus',
            vus: Number(__ENV.VUS || 1),
            duration: __ENV.DURATION || '60s',
            gracefulStop: '120s',
        },
    },
    summaryTrendStats: [
        'avg', 'min', 'med', 'max',
        'p(90)', 'p(95)', 'p(99)',
    ],
};

const code = `
arr = [9, 4, 7, 2, 8, 1, 5, 3, 6, 0]

for i in range(len(arr)):
    for j in range(len(arr) - i - 1):
        if arr[j] > arr[j + 1]:
            arr[j], arr[j + 1] = arr[j + 1], arr[j]

print(arr)
`;

export default function () {
    const start = Date.now();

    const response = http.post(
        `${BASE}/execute`,
        JSON.stringify({ code, mode: MODE }),
        {
            headers: {
                'Content-Type': 'application/json',
            },
            tags: { endpoint: 'submit' },
        }
    );

    submissionLatency.add(response.timings.duration);

    if (response.status !== 202) {
        failureRate.add(true);
        return;
    }

    const id = response.json('job_id');

    if (!id) {
        failureRate.add(true);
        return;
    }

    submittedJobs.add(1);

    const deadline = Date.now() + 120000;

    while (Date.now() < deadline) {
        const result = http.get(
            `${BASE}/jobs/${id}`,
            { tags: { endpoint: 'status' } }
        );

        if (result.status !== 200) {
            failureRate.add(true);
            return;
        }

        const job = result.json();

        if (job.status === 'completed') {
            if (MODE === 'trace') {
                const trace = http.get(
                    `${BASE}/jobs/${id}/trace`,
                    { tags: { endpoint: 'trace' } }
                );

                traceLatency.add(trace.timings.duration);

                if (trace.status !== 200) {
                    failureRate.add(true);
                    return;
                }

                const data = trace.json();

                if (
                    data.status !== 'completed' ||
                    !Array.isArray(data.events) ||
                    data.events.length === 0
                ) {
                    failureRate.add(true);
                    return;
                }

                recordedSteps.add(data.events.length);
            }

            executionLatency.add(Date.now() - start);
            backendDuration.add(job.duration_ms);

            completedJobs.add(1);
            failureRate.add(false);

            return;
        }

        if ([
            'failed',
            'timed_out',
            'limit_reached',
        ].includes(job.status)) {
            failureRate.add(true);
            return;
        }

        sleep(0.25);
    }

    failureRate.add(true);
}