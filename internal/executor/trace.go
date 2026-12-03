package executor

import "encoding/json"

// TraceError represents a structured Python execution error.
type TraceError struct {
	Type     string `json:"type"`
	Message  string `json:"message"`
	Line     *int   `json:"line"`
	Column   *int   `json:"column,omitempty"`
	Function string `json:"function"`
}

// VariableChange represents a change in program state.
type VariableChange struct {
	Type     string          `json:"type"`
	Name     string          `json:"name"`
	Value    json.RawMessage `json:"value,omitempty"`
	OldValue json.RawMessage `json:"old_value,omitempty"`
	NewValue json.RawMessage `json:"new_value,omitempty"`
}

// TraceException represents an exception observed during execution.
type TraceException struct {
	Type    string `json:"type"`
	Message string `json:"message"`
}

// ObjectSnapshot represents a Python object observed
// during a recorded execution step.
type ObjectSnapshot struct {
	SemanticKind   string                     `json:"semantic_kind,omitempty"`
	CollectionSize *int                       `json:"collection_size,omitempty"`
	Type           string                     `json:"type"`
	Attributes     map[string]json.RawMessage `json:"attributes"`
}

// TraceEvent represents a single recorded execution step.
type CollectionOperation struct {
	ObjectID string `json:"object_id"`
	Method   string `json:"method"`
	Line     int    `json:"line"`
}

type SemanticOperation struct {
	Kind     string          `json:"kind"`
	Line     int             `json:"line"`
	ObjectID string          `json:"object_id,omitempty"`
	Index    *int            `json:"index,omitempty"`
	Operator string          `json:"operator,omitempty"`
	Left     json.RawMessage `json:"left,omitempty"`
	Right    json.RawMessage `json:"right,omitempty"`
	Result   *bool           `json:"result,omitempty"`
	OldValue json.RawMessage `json:"old_value,omitempty"`
	NewValue json.RawMessage `json:"new_value,omitempty"`
}

type TraceEvent struct {
	SemanticOperations []SemanticOperation   `json:"semantic_operations,omitempty"`
	SemanticDropped    int                   `json:"semantic_dropped,omitempty"`
	Operations         []CollectionOperation `json:"operations,omitempty"`
	Step               int                   `json:"step"`
	Line               int                   `json:"line"`
	Event              string                `json:"event"`
	Function           string                `json:"function"`
	Depth              int                   `json:"depth"`

	CallStack []string `json:"call_stack"`

	Variables map[string]json.RawMessage `json:"variables,omitempty"`
	Arguments map[string]json.RawMessage `json:"arguments,omitempty"`

	Changes []VariableChange `json:"changes,omitempty"`

	ReturnValue json.RawMessage `json:"return_value,omitempty"`

	Exception *TraceException `json:"exception,omitempty"`

	// Variable-to-object references.
	References map[string]string `json:"references,omitempty"`

	// Object identity and attribute snapshots.
	Objects map[string]ObjectSnapshot `json:"objects,omitempty"`

	// Indicates that object capture was limited.
	ObjectsTruncated bool `json:"objects_truncated,omitempty"`
}

// TraceResult represents the complete Python runner response.
type TraceResult struct {
	Status string  `json:"status"`
	Limit  *string `json:"limit"`

	Error *TraceError `json:"error"`

	Stdout string `json:"stdout"`
	Stderr string `json:"stderr"`

	StdoutTruncated bool `json:"stdout_truncated"`
	StderrTruncated bool `json:"stderr_truncated"`

	TotalSteps     int `json:"total_steps"`
	TraceSizeBytes int `json:"trace_size_bytes"`

	Events []TraceEvent `json:"events"`
}
