package main

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestRunnerAuthorizationAndStructuredStep(t *testing.T) {
	calls := 0
	r := runner{
		secret: "test-secret",
		slots:  make(chan struct{}, 1),
		execute: func(_ context.Context, prompt string) (stepResponse, error) {
			calls++
			if prompt != "SEO evidence" {
				t.Fatalf("unexpected prompt %q", prompt)
			}
			return stepResponse{Answer: "Ready", Calls: []toolCall{}}, nil
		},
	}
	for _, tc := range []struct {
		auth, body string
		want       int
	}{
		{"", `{"prompt":"SEO evidence"}`, http.StatusUnauthorized},
		{"Bearer test-secret", `{"prompt":""}`, http.StatusBadRequest},
		{"Bearer test-secret", `{"prompt":"SEO evidence","other":"unexpected"}`, http.StatusBadRequest},
		{"Bearer test-secret", `{"prompt":"SEO evidence"}`, http.StatusOK},
	} {
		req := httptest.NewRequest(http.MethodPost, "/step", strings.NewReader(tc.body))
		req.Header.Set("Authorization", tc.auth)
		w := httptest.NewRecorder()
		r.serve(w, req)
		if w.Code != tc.want {
			t.Fatalf("status %d != %d", w.Code, tc.want)
		}
	}
	if calls != 1 {
		t.Fatalf("executed %d times", calls)
	}
}

func TestRateLimitIsReportedWithoutExposingChildOutput(t *testing.T) {
	if !(cliEvent{Type: "error", Message: "exceeded retry limit, last status: 429 Too Many Requests"}).rateLimited() {
		t.Fatal("expected rate limited")
	}
	if (cliEvent{Type: "item.completed", Message: "429 is an HTTP status"}).rateLimited() {
		t.Fatal("model answer is not an error event")
	}
	r := runner{secret: "test-secret", slots: make(chan struct{}, 1), execute: func(context.Context, string) (stepResponse, error) { return stepResponse{}, errRateLimited }}
	req := httptest.NewRequest(http.MethodPost, "/step", strings.NewReader(`{"prompt":"test"}`))
	req.Header.Set("Authorization", "Bearer test-secret")
	w := httptest.NewRecorder()
	r.serve(w, req)
	if w.Code != http.StatusTooManyRequests {
		t.Fatalf("status %d", w.Code)
	}
}
