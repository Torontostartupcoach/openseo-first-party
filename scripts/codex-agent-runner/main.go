// A local, authenticated, model-step runner for OpenSEO. Codex receives only
// the prompt, with native execution tools disabled; OpenSEO retains all SEO
// tool execution and authorization. The host CLI retains its ChatGPT login.
package main

import (
	"bufio"
	"bytes"
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"
)

const responseSchema = `{
  "type":"object","additionalProperties":false,
  "required":["answer","calls","recommended_skill"],
  "properties":{
    "answer":{"type":"string"},
    "recommended_skill":{"type":"string"},
    "calls":{"type":"array","items":{"type":"object","additionalProperties":false,
      "required":["name","input_json"],"properties":{"name":{"type":"string"},"input_json":{"type":"string"}}}}
  }
}`

type stepRequest struct {
	Prompt string `json:"prompt"`
}
type toolCall struct {
	Name      string `json:"name"`
	InputJSON string `json:"input_json"`
}
type stepResponse struct {
	Answer           string     `json:"answer"`
	Calls            []toolCall `json:"calls"`
	RecommendedSkill string     `json:"recommended_skill"`
	ExecutorModel    string     `json:"executor_model,omitempty"`
}

var errRateLimited = errors.New("Codex CLI rate limited")

type cliEvent struct {
	Type    string `json:"type"`
	Message string `json:"message"`
	Error   struct {
		Message string `json:"message"`
	} `json:"error"`
	Usage struct {
		Input  int64 `json:"input_tokens"`
		Cached int64 `json:"cached_input_tokens"`
		Output int64 `json:"output_tokens"`
	} `json:"usage"`
}

func (event cliEvent) rateLimited() bool {
	if event.Type != "error" && event.Type != "turn.failed" {
		return false
	}
	message := strings.ToLower(event.Message + " " + event.Error.Message)
	return strings.Contains(message, "429") || strings.Contains(message, "rate limit") || strings.Contains(message, "usage limit") || strings.Contains(message, "too many requests")
}

type runner struct {
	secret  string
	codex   string
	model   string
	slots   chan struct{}
	execute func(context.Context, string) (stepResponse, error)
}

func restrictedEnv() []string {
	// Only host runtime/auth locations and ordinary locale settings. Never
	// inherit OpenAI API keys or unrelated credentials into the child.
	names := []string{"HOME", "PATH", "TMPDIR", "CODEX_HOME", "USER", "LOGNAME", "LANG", "LC_ALL", "XDG_CONFIG_HOME"}
	var env []string
	for _, name := range names {
		if value, present := os.LookupEnv(name); present {
			env = append(env, name+"="+value)
		}
	}
	return env
}

func (r runner) executeCodex(ctx context.Context, prompt string) (stepResponse, error) {
	env := restrictedEnv()
	login := exec.CommandContext(ctx, r.codex, "login", "status")
	login.Env = env
	status, err := login.CombinedOutput()
	if err != nil || !strings.Contains(string(status), "Logged in using ChatGPT") {
		return stepResponse{}, errors.New("Codex CLI must be signed in using ChatGPT")
	}
	dir, err := os.MkdirTemp("", "openseo-codex-step-")
	if err != nil {
		return stepResponse{}, err
	}
	defer os.RemoveAll(dir)
	schema := filepath.Join(dir, "schema.json")
	final := filepath.Join(dir, "response.json")
	if err := os.WriteFile(schema, []byte(responseSchema), 0600); err != nil {
		return stepResponse{}, err
	}
	args := []string{"exec", "--ignore-user-config", "--ephemeral", "--sandbox", "read-only",
		"--disable", "shell_tool", "--disable", "unified_exec", "--disable", "multi_agent",
		"--disable", "skill_search", "--disable", "plugins", "--disable", "apps", "-c", `approval_policy="never"`, "-c", `web_search="disabled"`,
		"-c", `model_provider="openai"`, "-c", `model_reasoning_effort="low"`,
		"--skip-git-repo-check", "--cd", dir, "--output-schema", schema, "--output-last-message", final, "--json"}
	if r.model != "" {
		args = append(args, "--model", r.model)
	}
	args = append(args, "-")
	cmd := exec.CommandContext(ctx, r.codex, args...)
	cmd.Env, cmd.Dir = env, dir
	cmd.Stdin = strings.NewReader(prompt)
	cmd.Stderr = io.Discard
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return stepResponse{}, err
	}
	if err := cmd.Start(); err != nil {
		return stepResponse{}, err
	}
	scanner := bufio.NewScanner(stdout)
	scanner.Buffer(make([]byte, 4096), 1024*1024)
	limited := false
	var completed cliEvent
	for scanner.Scan() {
		var event cliEvent
		if json.Unmarshal(scanner.Bytes(), &event) != nil {
			continue
		}
		limited = limited || event.rateLimited()
		if event.Type == "turn.completed" {
			completed = event
		}
	}
	// Drain after an oversized event rather than leaving the child blocked.
	if scanner.Err() != nil {
		_, _ = io.Copy(io.Discard, stdout)
	}
	if err := cmd.Wait(); err != nil {
		if limited {
			return stepResponse{}, errRateLimited
		}
		return stepResponse{}, fmt.Errorf("Codex CLI failed: %w", err)
	}
	file, err := os.Open(final)
	if err != nil {
		return stepResponse{}, err
	}
	defer file.Close()
	var result stepResponse
	data, err := io.ReadAll(io.LimitReader(file, 256*1024+1))
	if err != nil || len(data) > 256*1024 {
		return stepResponse{}, errors.New("invalid or oversized Codex response")
	}
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&result); err != nil {
		return stepResponse{}, err
	}
	if decoder.Decode(new(any)) != io.EOF || result.Calls == nil {
		return stepResponse{}, errors.New("malformed Codex response")
	}
	result.ExecutorModel = r.model
	if result.ExecutorModel == "" {
		result.ExecutorModel = "account-default"
	}
	if completed.Type == "turn.completed" {
		log.Printf("Codex step completed model=%s input_tokens=%d cached_input_tokens=%d output_tokens=%d", result.ExecutorModel, completed.Usage.Input, completed.Usage.Cached, completed.Usage.Output)
	}
	return result, nil
}

func (r runner) serve(w http.ResponseWriter, req *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	if req.Method != http.MethodPost || req.URL.Path != "/step" {
		http.Error(w, "not found", http.StatusNotFound)
		return
	}
	if subtle.ConstantTimeCompare([]byte(req.Header.Get("Authorization")), []byte("Bearer "+r.secret)) != 1 {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}
	// Reject simultaneous calls instead of creating a hidden queue.
	select {
	case r.slots <- struct{}{}:
		defer func() { <-r.slots }()
	default:
		http.Error(w, "runner busy", http.StatusTooManyRequests)
		return
	}
	var input stepRequest
	decoder := json.NewDecoder(http.MaxBytesReader(w, req.Body, 1024*1024))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&input); err != nil || strings.TrimSpace(input.Prompt) == "" || decoder.Decode(new(any)) != io.EOF {
		http.Error(w, "invalid prompt", http.StatusBadRequest)
		return
	}
	ctx, cancel := context.WithTimeout(req.Context(), 2*time.Minute)
	defer cancel()
	result, err := r.execute(ctx, input.Prompt)
	if err != nil {
		// Do not log prompts, raw model output, or child stderr.
		log.Printf("Codex step failed: %v", err)
		if errors.Is(err, errRateLimited) {
			http.Error(w, "Codex CLI rate limited", http.StatusTooManyRequests)
			return
		}
		http.Error(w, "Codex step failed; check host runner and ChatGPT allowance", http.StatusBadGateway)
		return
	}
	if err := json.NewEncoder(w).Encode(result); err != nil {
		log.Printf("response interrupted: %v", err)
	}
}

func main() {
	addr := flag.String("listen", "127.0.0.1:18974", "local listen address")
	codex := flag.String("codex", "codex", "Codex CLI binary")
	model := flag.String("model", "", "optional Codex model; defaults to CLI default")
	secretFile := flag.String("secret-file", "", "owner-only file containing the runner bearer secret")
	flag.Parse()
	if *secretFile == "" {
		log.Fatal("--secret-file is required")
	}
	info, err := os.Stat(*secretFile)
	if err != nil || info.Mode().Perm()&0077 != 0 {
		log.Fatal("secret file must exist with owner-only permissions")
	}
	secret, err := os.ReadFile(*secretFile)
	if err != nil || len(strings.TrimSpace(string(secret))) < 32 {
		log.Fatal("invalid runner secret")
	}
	r := runner{secret: strings.TrimSpace(string(secret)), codex: *codex, model: *model, slots: make(chan struct{}, 1)}
	r.execute = r.executeCodex
	server := &http.Server{Addr: *addr, Handler: http.HandlerFunc(r.serve), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 130 * time.Second, IdleTimeout: 15 * time.Second}
	log.Printf("OpenSEO Codex runner listening on %s", *addr)
	log.Fatal(server.ListenAndServe())
}
