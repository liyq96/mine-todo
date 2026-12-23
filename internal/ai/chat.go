package ai

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"mine-todo/internal/config"
)

const maxStreamLineBytes = 1024 * 1024

// ChatMessage represents a single OpenAI-compatible chat message.
type ChatMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

// ChatRequest configures a streaming chat completion request.
type ChatRequest struct {
	BaseURL        string
	Model          string
	APIKey         string
	Temperature    float64
	TimeoutSeconds int
	MaxTokens      int
	Messages       []ChatMessage
}

// ChatResult contains the accumulated assistant reply.
type ChatResult struct {
	Content string `json:"content"`
	Model   string `json:"model"`
}

// StreamChat calls POST {baseUrl}/chat/completions with streaming enabled,
// invoking onDelta for each text chunk as it arrives.
func (c *Client) StreamChat(ctx context.Context, input ChatRequest, onDelta func(delta string)) (*ChatResult, error) {
	baseURL, err := config.NormalizeAIBaseURL(input.BaseURL)
	if err != nil {
		return nil, err
	}
	model := strings.TrimSpace(input.Model)
	if model == "" {
		return nil, errors.New("ai model is required")
	}
	if len(input.Messages) == 0 {
		return nil, errors.New("chat messages are required")
	}

	timeout := 90 * time.Second
	if input.TimeoutSeconds >= 5 && input.TimeoutSeconds <= 300 {
		timeout = time.Duration(input.TimeoutSeconds) * time.Second
	}
	reqCtx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	endpoint := baseURL + "/chat/completions"
	apiKey := strings.TrimSpace(input.APIKey)

	payload := map[string]any{
		"model":       model,
		"messages":    input.Messages,
		"stream":      true,
		"temperature": input.Temperature,
	}
	if input.MaxTokens > 0 {
		payload["max_tokens"] = input.MaxTokens
	}

	resp, err := c.doStreamPost(reqCtx, endpoint, apiKey, payload)
	if err != nil {
		return nil, sanitizeErr(fmt.Errorf("ai chat request: %w", err), apiKey)
	}

	// Retry once without optional temperature/max_tokens for reasoning models that reject them.
	if resp.StatusCode == http.StatusBadRequest {
		errBody, _ := io.ReadAll(io.LimitReader(resp.Body, maxErrorBodyBytes))
		_ = resp.Body.Close()
		if shouldRetryMinimalPayload(errBody) {
			minimal := map[string]any{
				"model":    model,
				"messages": input.Messages,
				"stream":   true,
			}
			resp, err = c.doStreamPost(reqCtx, endpoint, apiKey, minimal)
			if err != nil {
				return nil, sanitizeErr(fmt.Errorf("ai chat request: %w", err), apiKey)
			}
		} else {
			return nil, errors.New(formatAPIError(http.StatusBadRequest, errBody, apiKey))
		}
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		errBody, _ := io.ReadAll(io.LimitReader(resp.Body, maxErrorBodyBytes))
		return nil, errors.New(formatAPIError(resp.StatusCode, errBody, apiKey))
	}

	contentType := strings.ToLower(resp.Header.Get("Content-Type"))
	if strings.Contains(contentType, "application/json") && !strings.Contains(contentType, "event-stream") {
		return readNonStreamingChatResponse(resp.Body, model, onDelta)
	}

	return readSSEChatResponse(reqCtx, resp.Body, model, onDelta)
}

func (c *Client) doStreamPost(ctx context.Context, endpoint, apiKey string, payload any) (*http.Response, error) {
	encoded, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(encoded))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "text/event-stream, application/json")
	if apiKey != "" {
		req.Header.Set("Authorization", "Bearer "+apiKey)
	}
	// Timeout is governed by ctx so active streaming is not abruptly killed by client timeout quirks.
	client := &http.Client{Transport: c.transport}
	return client.Do(req)
}

func readNonStreamingChatResponse(body io.Reader, fallbackModel string, onDelta func(string)) (*ChatResult, error) {
	raw, err := io.ReadAll(io.LimitReader(body, 4*1024*1024))
	if err != nil {
		return nil, fmt.Errorf("read chat response: %w", err)
	}
	var parsed struct {
		Model   string `json:"model"`
		Choices []struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
		} `json:"choices"`
	}
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return nil, fmt.Errorf("parse chat response: %w", err)
	}
	if len(parsed.Choices) == 0 {
		return nil, errors.New("unexpected response: empty choices")
	}
	content := parsed.Choices[0].Message.Content
	if content != "" && onDelta != nil {
		onDelta(content)
	}
	resolvedModel := strings.TrimSpace(parsed.Model)
	if resolvedModel == "" {
		resolvedModel = fallbackModel
	}
	return &ChatResult{Content: content, Model: resolvedModel}, nil
}

func readSSEChatResponse(ctx context.Context, body io.Reader, fallbackModel string, onDelta func(string)) (*ChatResult, error) {
	scanner := bufio.NewScanner(body)
	scanner.Buffer(make([]byte, 0, 64*1024), maxStreamLineBytes)

	var full strings.Builder
	resolvedModel := fallbackModel

	for scanner.Scan() {
		if err := ctx.Err(); err != nil {
			return &ChatResult{Content: full.String(), Model: resolvedModel}, err
		}
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, ":") {
			continue
		}
		if !strings.HasPrefix(line, "data:") {
			continue
		}
		data := strings.TrimSpace(strings.TrimPrefix(line, "data:"))
		if data == "" {
			continue
		}
		if data == "[DONE]" {
			break
		}

		var chunk struct {
			Model   string `json:"model"`
			Choices []struct {
				Delta struct {
					Content string `json:"content"`
				} `json:"delta"`
				Message struct {
					Content string `json:"content"`
				} `json:"message"`
			} `json:"choices"`
		}
		if err := json.Unmarshal([]byte(data), &chunk); err != nil {
			continue
		}
		if m := strings.TrimSpace(chunk.Model); m != "" {
			resolvedModel = m
		}
		if len(chunk.Choices) == 0 {
			continue
		}
		delta := chunk.Choices[0].Delta.Content
		if delta == "" {
			delta = chunk.Choices[0].Message.Content
		}
		if delta != "" {
			full.WriteString(delta)
			if onDelta != nil {
				onDelta(delta)
			}
		}
	}

	if err := scanner.Err(); err != nil {
		if ctxErr := ctx.Err(); ctxErr != nil {
			return &ChatResult{Content: full.String(), Model: resolvedModel}, ctxErr
		}
		return nil, fmt.Errorf("read chat stream: %w", err)
	}

	return &ChatResult{
		Content: full.String(),
		Model:   resolvedModel,
	}, nil
}
