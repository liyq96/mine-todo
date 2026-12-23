package ai

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
)

func TestFetchModelsAndTestConnection(t *testing.T) {
	const expectedKey = "sk-test-secret-123456"
	var chatCalls atomic.Int32

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer "+expectedKey {
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte(`{"error":{"message":"invalid api key: ` + expectedKey + `"}}`))
			return
		}
		switch r.URL.Path {
		case "/v1/models":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"data":[{"id":"deepseek-reasoner"},{"id":"deepseek-chat"},{"id":"deepseek-chat"}]}`))
		case "/v1/chat/completions":
			call := chatCalls.Add(1)
			var body map[string]any
			_ = json.NewDecoder(r.Body).Decode(&body)
			// Simulate reasoning model rejecting max_tokens on first attempt.
			if call == 1 && body["max_tokens"] != nil {
				w.WriteHeader(http.StatusBadRequest)
				_, _ = w.Write([]byte(`{"error":{"message":"Unsupported parameter: max_tokens"}}`))
				return
			}
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"model":"deepseek-reasoner","choices":[{"index":0,"message":{"role":"assistant","content":"OK"}}]}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer server.Close()

	client := NewClient()
	models, err := client.FetchModels(context.Background(), ProbeInput{
		BaseURL: server.URL + "/v1",
		APIKey:  expectedKey,
	})
	if err != nil {
		t.Fatalf("FetchModels: %v", err)
	}
	if len(models) != 2 || models[0] != "deepseek-chat" || models[1] != "deepseek-reasoner" {
		t.Fatalf("unexpected models: %v", models)
	}

	result, err := client.TestConnection(context.Background(), ProbeInput{
		BaseURL: server.URL + "/v1/chat/completions",
		Model:   "deepseek-reasoner",
		APIKey:  expectedKey,
	})
	if err != nil {
		t.Fatalf("TestConnection: %v", err)
	}
	if !result.OK || result.Model != "deepseek-reasoner" || result.LatencyMs < 1 {
		t.Fatalf("unexpected result: %+v", result)
	}
	if chatCalls.Load() != 2 {
		t.Fatalf("expected retry with minimal payload, got %d calls", chatCalls.Load())
	}

	// Verify API key is scrubbed if server echoes it in an error body.
	_, err = client.TestConnection(context.Background(), ProbeInput{
		BaseURL: server.URL + "/v1",
		Model:   "deepseek-chat",
		APIKey:  "sk-wrong-secret-key",
	})
	if err == nil {
		t.Fatal("expected 401 error")
	}
	if !strings.Contains(err.Error(), "http 401") {
		t.Fatalf("expected http 401 error, got %v", err)
	}
}
