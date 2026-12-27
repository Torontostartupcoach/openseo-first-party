// Send a completed private OpenSEO weekly report through the owner's existing
// gog Gmail authorization. Run periodically on the host; no LLM is involved.
package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"
)

type config struct {
	base, project, label, account, recipient, gog, stateDir string
	apiKey                                                  string
	dryRun                                                  bool
}

type report struct {
	ID        string `json:"id"`
	ProjectID string `json:"projectId"`
	Title     string `json:"title"`
	Summary   string `json:"summary"`
	Skill     string `json:"skill"`
	CreatedBy string `json:"createdBy"`
	HTML      string `json:"html"`
	HTMLBytes int    `json:"htmlBytes"`
	URL       string `json:"url"`
}

type receipt struct {
	ReportID  string    `json:"reportId"`
	MessageID string    `json:"messageId"`
	SentAt    time.Time `json:"sentAt"`
}

type mailClient interface {
	search(context.Context, string) (string, error)
	send(context.Context, string, string, report, string) (string, error)
}

type gogMail struct{ bin, account, recipient string }

func (m gogMail) command(ctx context.Context, args ...string) ([]byte, error) {
	args = append(args, "--account", m.account, "--no-input", "--json")
	cmd := exec.CommandContext(ctx, m.bin, args...)
	output, err := cmd.Output()
	if err != nil {
		return nil, fmt.Errorf("Gmail command failed: %w", err)
	}
	return output, nil
}

func (m gogMail) search(ctx context.Context, subject string) (string, error) {
	query := fmt.Sprintf("in:sent to:%s subject:%q", m.recipient, subject)
	output, err := m.command(ctx, "gmail", "messages", "search", query, "--max", "50")
	if err != nil {
		return "", err
	}
	var result struct {
		Messages []struct{ ID, Subject string } `json:"messages"`
	}
	if err := json.Unmarshal(output, &result); err != nil {
		return "", fmt.Errorf("decode sent-message search: %w", err)
	}
	for _, message := range result.Messages {
		if message.Subject == subject && message.ID != "" {
			return message.ID, nil
		}
	}
	return "", nil
}

func (m gogMail) send(ctx context.Context, subject, date string, r report, reportLink string) (string, error) {
	// The attachment is the exact saved document, including its CSS. Its
	// temporary copy exists only during delivery.
	dir, err := os.MkdirTemp("", "openseo-weekly-mail-")
	if err != nil {
		return "", err
	}
	defer os.RemoveAll(dir)
	file := filepath.Join(dir, "weekly-seo-report-"+date+".html")
	if err := os.WriteFile(file, []byte(r.HTML), 0600); err != nil {
		return "", err
	}
	body := r.Summary + "\n\nThe complete report is attached as a self-contained HTML file.\nOpen in OpenSEO (local): " + reportLink
	output, err := m.command(ctx, "gmail", "send", "--to", m.recipient, "--subject", subject, "--body", body, "--body-html-file", file, "--attach", file)
	if err != nil {
		return "", err
	}
	// Gmail CLI versions can return id, messageId, or message_id.
	var result map[string]json.RawMessage
	if err := json.Unmarshal(output, &result); err != nil {
		return "", fmt.Errorf("decode successful Gmail send: %w", err)
	}
	for _, key := range []string{"id", "messageId", "message_id"} {
		var id string
		if json.Unmarshal(result[key], &id) == nil && id != "" {
			return id, nil
		}
	}
	return "", errors.New("Gmail send returned no message ID; sent-message search will reconcile on retry")
}

type rpcResult struct {
	Error  json.RawMessage `json:"error"`
	Result struct {
		IsError           bool            `json:"isError"`
		StructuredContent json.RawMessage `json:"structuredContent"`
	} `json:"result"`
}

func callMCP(ctx context.Context, client *http.Client, base, apiKey, name string, args map[string]any, result any) error {
	body, err := json.Marshal(map[string]any{"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": map[string]any{"name": name, "arguments": args}})
	if err != nil {
		return err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, base+"/mcp", bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	if apiKey != "" {
		req.Header.Set("Authorization", "Bearer "+apiKey)
	}
	req.Header.Set("Accept", "application/json, text/event-stream")
	resp, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("OpenSEO request failed: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("OpenSEO returned HTTP %d", resp.StatusCode)
	}
	var decoded rpcResult
	if err := json.NewDecoder(io.LimitReader(resp.Body, 2_000_000)).Decode(&decoded); err != nil {
		return fmt.Errorf("decode OpenSEO response: %w", err)
	}
	if len(decoded.Error) > 0 || decoded.Result.IsError || len(decoded.Result.StructuredContent) == 0 {
		return fmt.Errorf("OpenSEO %s failed", name)
	}
	return json.Unmarshal(decoded.Result.StructuredContent, result)
}

// The app names each report for its UTC Sunday, including a report generated
// manually before the Sunday scheduled hour. Never send the previous week's
// document while waiting for today's report.
func reportDate(now time.Time) string {
	now = now.UTC()
	return now.AddDate(0, 0, -int(now.Weekday())).Format(time.DateOnly)
}

func findReport(ctx context.Context, client *http.Client, c config, date string) (report, error) {
	var list struct {
		Reports []report `json:"reports"`
	}
	if err := callMCP(ctx, client, c.base, c.apiKey, "list_reports", map[string]any{"projectId": c.project, "limit": 50}, &list); err != nil {
		return report{}, err
	}
	title := "Weekly SEO report — " + date
	for _, item := range list.Reports {
		if item.Title != title || item.ProjectID != c.project || item.Skill != "weekly-seo" || item.CreatedBy != "OpenSEO weekly report" || item.ID == "" {
			continue
		}
		var full struct {
			Report report `json:"report"`
		}
		if err := callMCP(ctx, client, c.base, c.apiKey, "get_report", map[string]any{"projectId": c.project, "reportId": item.ID, "includeHtml": true}, &full); err != nil {
			return report{}, err
		}
		r := full.Report
		if r.ID != item.ID || r.ProjectID != c.project || r.Title != title || r.Skill != "weekly-seo" || r.CreatedBy != "OpenSEO weekly report" || len(r.HTML) != r.HTMLBytes || r.HTMLBytes == 0 || !strings.HasSuffix(strings.TrimSpace(r.HTML), "</html>") {
			return report{}, errors.New("weekly report identity or HTML verification failed")
		}
		return r, nil
	}
	return report{}, nil
}

func saveReceipt(path string, r receipt) error {
	output, err := json.MarshalIndent(r, "", "  ")
	if err != nil {
		return err
	}
	temp, err := os.CreateTemp(filepath.Dir(path), ".receipt-")
	if err != nil {
		return err
	}
	defer os.Remove(temp.Name())
	if _, err = temp.Write(output); err != nil {
		temp.Close()
		return err
	}
	if err = temp.Sync(); err != nil {
		temp.Close()
		return err
	}
	if err = temp.Close(); err != nil {
		return err
	}
	return os.Rename(temp.Name(), path)
}

func deliver(ctx context.Context, c config, client *http.Client, mail mailClient, now time.Time) error {
	date := reportDate(now)
	if err := os.MkdirAll(c.stateDir, 0700); err != nil {
		return err
	}
	lock, err := os.OpenFile(filepath.Join(c.stateDir, "delivery.lock"), os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return err
	}
	defer lock.Close()
	if err := syscall.Flock(int(lock.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err != nil {
		if errors.Is(err, syscall.EWOULDBLOCK) {
			fmt.Println("Another delivery check is running")
			return nil
		}
		return err
	}
	defer syscall.Flock(int(lock.Fd()), syscall.LOCK_UN)
	receiptPath := filepath.Join(c.stateDir, date+".json")
	if data, err := os.ReadFile(receiptPath); err == nil {
		var recorded receipt
		if json.Unmarshal(data, &recorded) == nil && recorded.MessageID != "" {
			fmt.Println("Already delivered:", date)
			return nil
		}
		return errors.New("Invalid delivery receipt; check the existing receipt before retrying")
	} else if !os.IsNotExist(err) {
		return err
	}
	r, err := findReport(ctx, client, c, date)
	if err != nil {
		return err
	}
	if r.ID == "" {
		fmt.Println("Waiting for generated report:", date)
		return nil
	}
	subject := fmt.Sprintf("OpenSEO weekly SEO report — %s — %s", c.label, date)
	existingID, err := mail.search(ctx, subject)
	if err != nil {
		return err
	}
	link := c.base + "/p/" + url.PathEscape(c.project) + "/reports/" + url.PathEscape(r.ID)
	if c.dryRun {
		fmt.Printf("Ready: %s (%d HTML bytes), recipient %s, already sent %t\n", subject, r.HTMLBytes, c.recipient, existingID != "")
		return nil
	}
	if existingID != "" {
		if err := saveReceipt(receiptPath, receipt{r.ID, existingID, now.UTC()}); err != nil {
			return err
		}
		fmt.Println("Already sent; Gmail receipt recorded:", date)
		return nil
	}
	messageID, err := mail.send(ctx, subject, date, r, link)
	if err != nil {
		return err
	}
	if err := saveReceipt(receiptPath, receipt{r.ID, messageID, now.UTC()}); err != nil {
		return err
	}
	fmt.Println("Email sent:", date, "Gmail message:", messageID)
	return nil
}

func main() {
	var c config
	var apiKeyFile string
	flag.StringVar(&apiKeyFile, "api-key-file", "", "Owner-only file containing the OpenSEO MCP API key")
	flag.StringVar(&c.base, "base", "http://localhost:3002", "OpenSEO's local base URL")
	flag.StringVar(&c.project, "project", "", "OpenSEO project ID")
	flag.StringVar(&c.label, "label", "", "Project label for the email subject")
	flag.StringVar(&c.account, "account", "", "Authorized gog Gmail account")
	flag.StringVar(&c.recipient, "recipient", "", "Destination email address")
	flag.StringVar(&c.gog, "gog", "gog", "Path to gog")
	flag.StringVar(&c.stateDir, "state-dir", "", "Durable private delivery receipts directory")
	flag.BoolVar(&c.dryRun, "dry-run", false, "Validate the report and sent status without sending")
	flag.Parse()
	c.base = strings.TrimRight(c.base, "/")
	parsed, err := url.Parse(c.base)
	if err != nil || parsed.Scheme != "http" || (parsed.Hostname() != "localhost" && parsed.Hostname() != "127.0.0.1" && parsed.Hostname() != "::1") || parsed.User != nil || parsed.Path != "" || parsed.RawQuery != "" || parsed.Fragment != "" || c.project == "" || c.label == "" || c.account == "" || c.recipient == "" || c.stateDir == "" {
		fmt.Fprintln(os.Stderr, "A loopback HTTP base and project, label, account, recipient and state-dir are required")
		os.Exit(2)
	}
	if apiKeyFile != "" {
		info, err := os.Stat(apiKeyFile)
		if err != nil || !info.Mode().IsRegular() || info.Mode().Perm()&0077 != 0 {
			fmt.Fprintln(os.Stderr, "API key file must be a readable regular file with owner-only permissions")
			os.Exit(2)
		}
		key, err := os.ReadFile(apiKeyFile)
		if err != nil || strings.TrimSpace(string(key)) == "" {
			fmt.Fprintln(os.Stderr, "Could not read API key")
			os.Exit(2)
		}
		c.apiKey = strings.TrimSpace(string(key))
	}
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	client := &http.Client{Timeout: 20 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	if err := deliver(ctx, c, client, gogMail{c.gog, c.account, c.recipient}, time.Now()); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
