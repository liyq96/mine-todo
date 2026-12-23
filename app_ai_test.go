package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"mine-todo/internal/ai"
	"mine-todo/internal/config"
	"mine-todo/internal/store"
)

func TestAppAIConfigAndSavedKeyProbe(t *testing.T) {
	base := t.TempDir()
	t.Setenv("APPDATA", base)
	t.Setenv("XDG_CONFIG_HOME", base)

	const secretKey = "sk-app-probe-secret-778899"
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer "+secretKey {
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte(`{"error":{"message":"unauthorized"}}`))
			return
		}
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/v1/models":
			_, _ = w.Write([]byte(`{"data":[{"id":"gpt-4o-mini"}]}`))
		case "/v1/chat/completions":
			_, _ = w.Write([]byte(`{"model":"gpt-4o-mini","choices":[{"index":0,"message":{"role":"assistant","content":"OK"}}]}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer server.Close()

	app, err := NewApp()
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = app.storeManager.Close() }()

	saved, err := app.SaveAIProfile(config.SaveAIProfileInput{
		Name:    "OpenAI Test",
		Preset:  "openai",
		BaseURL: server.URL + "/v1",
		Model:   "gpt-4o-mini",
		APIKey:  secretKey,
	})
	if err != nil {
		t.Fatalf("SaveAIProfile: %v", err)
	}
	profileID := saved.Profiles[0].ID

	// Probe using saved encrypted key WITHOUT sending plaintext APIKey from frontend.
	models, err := app.FetchAIModels(AIProbeInput{
		ProfileID: profileID,
		BaseURL:   server.URL + "/v1",
	})
	if err != nil {
		t.Fatalf("FetchAIModels with saved key: %v", err)
	}
	if len(models) != 1 || models[0] != "gpt-4o-mini" {
		t.Fatalf("unexpected models: %v", models)
	}

	res, err := app.TestAIConnection(AIProbeInput{
		ProfileID: profileID,
		BaseURL:   server.URL + "/v1",
		Model:     "gpt-4o-mini",
	})
	if err != nil {
		t.Fatalf("TestAIConnection with saved key: %v", err)
	}
	if !res.OK || res.Model != "gpt-4o-mini" {
		t.Fatalf("unexpected test result: %+v", res)
	}

	boot, err := app.GetBootstrap()
	if err != nil {
		t.Fatal(err)
	}
	if len(boot.AI.Profiles) != 1 || !boot.AI.Profiles[0].HasAPIKey {
		t.Fatalf("bootstrap missing sanitized AI config: %+v", boot.AI)
	}
}

func TestAppSendAIChatMessageInjectsTodoContext(t *testing.T) {
	base := t.TempDir()
	t.Setenv("APPDATA", base)
	t.Setenv("XDG_CONFIG_HOME", base)

	const secretKey = "sk-chat-secret-445566"
	var capturedSystemPrompt string

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer "+secretKey {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		var req struct {
			Messages []ai.ChatMessage `json:"messages"`
		}
		_ = json.NewDecoder(r.Body).Decode(&req)
		if len(req.Messages) > 0 && req.Messages[0].Role == "system" {
			capturedSystemPrompt = req.Messages[0].Content
		}
		w.Header().Set("Content-Type", "text/event-stream")
		_, _ = fmt.Fprintln(w, `data: {"model":"deepseek-chat","choices":[{"delta":{"content":"今天重点：完成接口联调"}}]}`)
		_, _ = fmt.Fprintln(w)
		_, _ = fmt.Fprintln(w, `data: [DONE]`)
	}))
	defer server.Close()

	app, err := NewApp()
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = app.storeManager.Close() }()

	if _, err := app.CreateTodo(store.CreateTodoInput{
		Title:    "完成接口联调",
		Priority: "q1",
		DueDate:  "2026-12-23",
	}); err != nil {
		t.Fatal(err)
	}

	if _, err := app.SetAIEnabled(true); err != nil {
		t.Fatal(err)
	}
	saved, err := app.SaveAIProfile(config.SaveAIProfileInput{
		Name:    "DeepSeek",
		Preset:  "deepseek",
		BaseURL: server.URL + "/v1",
		Model:   "deepseek-chat",
		APIKey:  secretKey,
	})
	if err != nil {
		t.Fatal(err)
	}

	resp, err := app.SendAIChatMessage(AIChatInput{
		RequestID: "req-1",
		ProfileID: saved.Profiles[0].ID,
		Messages:  []ai.ChatMessage{{Role: "user", Content: "今天需要干什么？"}},
	})
	if err != nil {
		t.Fatalf("SendAIChatMessage: %v", err)
	}
	if resp.Content != "今天重点：完成接口联调" || resp.Model != "deepseek-chat" {
		t.Fatalf("unexpected chat response: %+v", resp)
	}
	if !strings.Contains(capturedSystemPrompt, "完成接口联调") {
		t.Fatalf("expected system prompt to include local todo, got:\n%s", capturedSystemPrompt)
	}
}
