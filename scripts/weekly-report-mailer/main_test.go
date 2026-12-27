package main

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"
)

type fakeMail struct {
	sent  int
	found string
}

func (m *fakeMail) search(context.Context, string) (string, error) { return m.found, nil }
func (m *fakeMail) send(context.Context, string, string, report, string) (string, error) {
	m.sent++
	return "gmail-123", nil
}

type fakeTransport func(*http.Request) (*http.Response, error)

func (f fakeTransport) RoundTrip(req *http.Request) (*http.Response, error) { return f(req) }

func TestDelivery(t *testing.T) {
	now := time.Date(2026, 12, 27, 16, 5, 0, 0, time.UTC)
	html := "<html><body>Actual report</body></html>"
	r := report{ID: "report", ProjectID: "project", Title: "Weekly SEO report — 2026-12-27", Skill: "weekly-seo", CreatedBy: "OpenSEO weekly report", HTML: html, HTMLBytes: len(html)}
	client := &http.Client{Transport: fakeTransport(func(req *http.Request) (*http.Response, error) {
		if req.Header.Get("Authorization") != "Bearer oseo_test" {
			t.Error("missing MCP bearer authentication")
		}
		var request struct{ Params struct{ Name string } }
		if err := json.NewDecoder(req.Body).Decode(&request); err != nil {
			t.Error(err)
		}
		var content any
		if request.Params.Name == "list_reports" {
			content = map[string]any{"reports": []report{r}}
		} else {
			content = map[string]any{"report": r}
		}
		data, err := json.Marshal(map[string]any{"result": map[string]any{"structuredContent": content}})
		if err != nil {
			return nil, err
		}
		return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(string(data))), Header: make(http.Header)}, nil
	})}
	cfg := config{apiKey: "oseo_test", base: "http://localhost:3002", project: "project", label: "Example", recipient: "owner@example.com", stateDir: t.TempDir()}
	mail := &fakeMail{}
	for i := 0; i < 2; i++ {
		if err := deliver(context.Background(), cfg, client, mail, now); err != nil {
			t.Fatal(err)
		}
	}
	if mail.sent != 1 {
		t.Fatalf("sent %d times", mail.sent)
	}
	cfg.stateDir = t.TempDir()
	mail.found = "existing-gmail-id"
	if err := deliver(context.Background(), cfg, client, mail, now); err != nil {
		t.Fatal(err)
	}
	if mail.sent != 1 {
		t.Fatal("resent an already-sent message")
	}
	cfg.stateDir = t.TempDir()
	mail.found = ""
	r.Title = "Weekly SEO report — 2026-12-20"
	if err := deliver(context.Background(), cfg, client, mail, now); err != nil {
		t.Fatal(err)
	}
	if mail.sent != 1 {
		t.Fatal("sent a stale report")
	}
	cfg.stateDir = t.TempDir()
	r.Title = "Weekly SEO report — 2026-12-27"
	r.HTML = strings.TrimSuffix(html, "</html>")
	if err := deliver(context.Background(), cfg, client, mail, now); err == nil {
		t.Fatal("accepted truncated report")
	}
	if mail.sent != 1 {
		t.Fatal("sent truncated report")
	}
}
