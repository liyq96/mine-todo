package ai

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"time"

	"mine-todo/internal/config"
	"mine-todo/internal/updater"
)

const (
	defaultProbeTimeout = 30 * time.Second
	maxErrorBodyBytes   = 4096
	maxModelsBodyBytes  = 4 * 1024 * 1024
)

// ProbeInput holds connection parameters for fetching models or testing connectivity.
type ProbeInput struct {
	BaseURL        string
	Model          string
	APIKey         string
	TimeoutSeconds int
}

// TestConnectionResult describes a successful OpenAI-compatible connection probe.
type TestConnectionResult struct {
	OK        bool   `json:"ok"`
	LatencyMs int64  `json:"latencyMs"`
	Model     string `json:"model"`
	Endpoint  string `json:"endpoint"`
}

// Client talks to OpenAI-compatible HTTP endpoints.
type Client struct {
	transport http.RoundTripper
}

// NewClient constructs a Client using system proxy detection with loopback bypass.
func NewClient() *Client {
	return &Client{
		transport: &http.Transport{
			Proxy:                 resolveAIProxy,
			DialContext:           (&net.Dialer{Timeout: 15 * time.Second, KeepAlive: 30 * time.Second}).DialContext,
			ForceAttemptHTTP2:     true,
			MaxIdleConns:          16,
			IdleConnTimeout:       60 * time.Second,
			TLSHandshakeTimeout:   15 * time.Second,
			ExpectContinueTimeout: 1 * time.Second,
		},
	}
}

func resolveAIProxy(req *http.Request) (*url.URL, error) {
	if req != nil && req.URL != nil && isLoopbackHost(req.URL.Hostname()) {
		return nil, nil
	}
	return updater.ResolveProxy(req)
}

func isLoopbackHost(host string) bool {
	h := strings.ToLower(strings.TrimSpace(host))
	if h == "localhost" || h == "127.0.0.1" || h == "::1" || h == "0.0.0.0" {
		return true
	}
	if ip := net.ParseIP(h); ip != nil && ip.IsLoopback() {
		return true
	}
	return false
}

func (c *Client) httpClient(timeoutSeconds int) *http.Client {
	timeout := defaultProbeTimeout
	if timeoutSeconds >= 5 && timeoutSeconds <= 300 {
		timeout = time.Duration(timeoutSeconds) * time.Second
	}
	return &http.Client{
		Transport: c.transport,
		Timeout:   timeout,
	}
}

// FetchModels queries GET {baseUrl}/models and returns sorted unique model IDs.
func (c *Client) FetchModels(ctx context.Context, input ProbeInput) ([]string, error) {
	baseURL, err := config.NormalizeAIBaseURL(input.BaseURL)
	if err != nil {
		return nil, err
	}
	endpoint := baseURL + "/models"
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, fmt.Errorf("create models request: %w", err)
	}
	req.Header.Set("Accept", "application/json")
	apiKey := strings.TrimSpace(input.APIKey)
	if apiKey != "" {
		req.Header.Set("Authorization", "Bearer "+apiKey)
	}

	timeoutSec := input.TimeoutSeconds
	if timeoutSec <= 0 || timeoutSec > 30 {
		timeoutSec = 20
	}
	resp, err := c.httpClient(timeoutSec).Do(req)
	if err != nil {
		return nil, sanitizeErr(fmt.Errorf("fetch models: %w", err), apiKey)
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, maxModelsBodyBytes))
	if err != nil {
		return nil, sanitizeErr(fmt.Errorf("read models response: %w", err), apiKey)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, errors.New(formatAPIError(resp.StatusCode, body, apiKey))
	}

	var payload struct {
		Data []struct {
			ID string `json:"id"`
		} `json:"data"`
		Models []struct {
			ID   string `json:"id"`
			Name string `json:"name"`
		} `json:"models"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return nil, fmt.Errorf("parse models response: %w", err)
	}

	seen := make(map[string]struct{})
	models := make([]string, 0, len(payload.Data)+len(payload.Models))
	addModel := func(id string) {
		id = strings.TrimSpace(id)
		if id == "" {
			return
		}
		if _, exists := seen[id]; exists {
			return
		}
		seen[id] = struct{}{}
		models = append(models, id)
	}
	for _, item := range payload.Data {
		addModel(item.ID)
	}
	for _, item := range payload.Models {
		if item.ID != "" {
			addModel(item.ID)
		} else {
			addModel(item.Name)
		}
	}
	sort.Strings(models)
	return models, nil
}

// TestConnection verifies an OpenAI-compatible chat completions endpoint.
func (c *Client) TestConnection(ctx context.Context, input ProbeInput) (*TestConnectionResult, error) {
	baseURL, err := config.NormalizeAIBaseURL(input.BaseURL)
	if err != nil {
		return nil, err
	}
	model := strings.TrimSpace(input.Model)
	if model == "" {
		return nil, errors.New("ai model is required")
	}

	endpoint := baseURL + "/chat/completions"
	apiKey := strings.TrimSpace(input.APIKey)

	firstPayload := map[string]any{
		"model": model,
		"messages": []map[string]string{
			{"role": "user", "content": "Reply with OK"},
		},
		"max_tokens":  8,
		"temperature": 0,
	}

	start := time.Now()
	statusCode, body, reqErr := c.postJSON(ctx, endpoint, apiKey, input.TimeoutSeconds, firstPayload)
	if reqErr != nil {
		return nil, sanitizeErr(fmt.Errorf("test connection: %w", reqErr), apiKey)
	}

	// Some reasoning models reject max_tokens or temperature=0 with HTTP 400.
	if statusCode == http.StatusBadRequest && shouldRetryMinimalPayload(body) {
		minimalPayload := map[string]any{
			"model": model,
			"messages": []map[string]string{
				{"role": "user", "content": "Reply with OK"},
			},
		}
		start = time.Now()
		statusCode, body, reqErr = c.postJSON(ctx, endpoint, apiKey, input.TimeoutSeconds, minimalPayload)
		if reqErr != nil {
			return nil, sanitizeErr(fmt.Errorf("test connection: %w", reqErr), apiKey)
		}
	}

	if statusCode < 200 || statusCode >= 300 {
		return nil, errors.New(formatAPIError(statusCode, body, apiKey))
	}

	var parsed struct {
		Model   string            `json:"model"`
		Choices []json.RawMessage `json:"choices"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return nil, fmt.Errorf("parse chat completion response: %w", err)
	}
	if len(parsed.Choices) == 0 {
		return nil, errors.New("unexpected response: empty choices")
	}

	resolvedModel := strings.TrimSpace(parsed.Model)
	if resolvedModel == "" {
		resolvedModel = model
	}
	return &TestConnectionResult{
		OK:        true,
		LatencyMs: max(int64(1), time.Since(start).Milliseconds()),
		Model:     resolvedModel,
		Endpoint:  endpoint,
	}, nil
}

func (c *Client) postJSON(ctx context.Context, endpoint, apiKey string, timeoutSeconds int, payload any) (int, []byte, error) {
	encoded, err := json.Marshal(payload)
	if err != nil {
		return 0, nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(encoded))
	if err != nil {
		return 0, nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	if apiKey != "" {
		req.Header.Set("Authorization", "Bearer "+apiKey)
	}

	resp, err := c.httpClient(timeoutSeconds).Do(req)
	if err != nil {
		return 0, nil, err
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, 256*1024))
	if err != nil {
		return resp.StatusCode, nil, err
	}
	return resp.StatusCode, body, nil
}

func shouldRetryMinimalPayload(body []byte) bool {
	lower := strings.ToLower(string(body))
	return strings.Contains(lower, "max_tokens") ||
		strings.Contains(lower, "max_completion_tokens") ||
		strings.Contains(lower, "temperature")
}

func formatAPIError(statusCode int, body []byte, apiKey string) string {
	detail := extractAPIErrorMessage(body)
	if detail == "" {
		detail = http.StatusText(statusCode)
	}
	detail = scrubSecret(detail, apiKey)
	return fmt.Sprintf("http %d: %s", statusCode, detail)
}

func extractAPIErrorMessage(body []byte) string {
	trimmed := bytes.TrimSpace(body)
	if len(trimmed) == 0 {
		return ""
	}
	if len(trimmed) > maxErrorBodyBytes {
		trimmed = trimmed[:maxErrorBodyBytes]
	}
	var envelope struct {
		Error struct {
			Message string `json:"message"`
		} `json:"error"`
		Message string `json:"message"`
		Detail  string `json:"detail"`
	}
	if err := json.Unmarshal(trimmed, &envelope); err == nil {
		switch {
		case strings.TrimSpace(envelope.Error.Message) != "":
			return strings.TrimSpace(envelope.Error.Message)
		case strings.TrimSpace(envelope.Message) != "":
			return strings.TrimSpace(envelope.Message)
		case strings.TrimSpace(envelope.Detail) != "":
			return strings.TrimSpace(envelope.Detail)
		}
	}
	text := strings.TrimSpace(string(trimmed))
	if len(text) > 220 {
		return text[:220] + "..."
	}
	return text
}

func sanitizeErr(err error, secret string) error {
	if err == nil {
		return nil
	}
	return errors.New(scrubSecret(err.Error(), secret))
}

func scrubSecret(text, secret string) string {
	secret = strings.TrimSpace(secret)
	if secret == "" {
		return text
	}
	return strings.ReplaceAll(text, secret, "[REDACTED]")
}
