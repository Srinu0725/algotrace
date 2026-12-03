package executor

import "fmt"

func SupportsLanguage(s string) bool {
	switch s {
	case "python", "javascript", "c", "cpp", "java":
		return true
	}
	return false
}
func RunLanguage(language, code string) (Result, error) {
	image := "algotrace-compiled:dev"
	var command []string
	switch language {
	case "javascript":
		image = "node:22-alpine"
		command = []string{"node", "-"}
	case "c":
		command = []string{"sh", "-c", "cat > /tmp/main.c && gcc /tmp/main.c -o /tmp/program && /tmp/program"}
	case "cpp":
		command = []string{"sh", "-c", "cat > /tmp/main.cpp && g++ -std=c++17 /tmp/main.cpp -o /tmp/program && /tmp/program"}
	case "java":
		command = []string{"sh", "-c", "cat > /tmp/Main.java && javac -J-Xmx128m -d /tmp /tmp/Main.java && java -Xmx128m -cp /tmp Main"}
	case "python":
		return RunPython(code)
	default:
		return Result{}, fmt.Errorf("unsupported language: %q", language)
	}
	r, e := runContainer(code, image, maxStdoutBytes, command...)
	return Result{Stdout: r.Stdout, Stderr: r.Stderr, ExitCode: r.ExitCode, Duration: r.Duration, StdoutTruncated: r.StdoutTruncated, StderrTruncated: r.StderrTruncated}, e
}

func SupportsTrace(language string) bool { return SupportsLanguage(language) }
func RunLanguageTrace(language, code string) (TracedResult, error) {
	switch language {
	case "python":
		return RunPythonTrace(code)
	case "javascript":
		return runTraceImage(code, "algotrace-javascript:dev")
	case "c", "cpp", "java":
		return runTraceImage(code, "algotrace-compiled-tracer:dev", language)
	default:
		return TracedResult{}, fmt.Errorf("unsupported trace language: %q", language)
	}
}
