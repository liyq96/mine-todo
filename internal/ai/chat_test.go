package ai

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"mine-todo/internal/store"
)

func TestBuildSystemPromptRespectsPrivacyFlagsAndDates(t *testing.T) {
	now := time.Date(2026, 12, 23, 16, 30, 0, 0, time.Local)
	before, after := 0, 60
	groups := []store.Group{{ID: "g1", Name: "产品迭代"}}
	todos := []store.Todo{
		{
			ID:        "t1",
			GroupID:   "g1",
			Title:     "联调 AI 对话",
			Priority:  "q1",
			DueDate:   "2026-12-23",
			Progress:  60,
			UpdatedAt: now,
			Subitems: []store.Subitem{
				{ID: "s1", TodoID: "t1", Content: "后端流式接口", IsCompleted: true, Progress: 100},
				{ID: "s2", TodoID: "t1", Content: "前端对话面板", IsCompleted: false, Progress: 20},
			},
			WorkLogs: []store.WorkLog{
				{
					ID:             "l1",
					TodoID:         "t1",
					SubitemID:      "s1",
					SubitemTitle:   "后端流式接口",
					Content:        "已完成 SSE 解析",
					Remark:         "测试通过",
					ProgressBefore: &before,
					ProgressAfter:  &after,
					CreatedAt:      now,
				},
			},
		},
	}

	full := BuildSystemPrompt(groups, todos, ContextOptions{
		Language:        "zh-CN",
		IncludeSubitems: true,
		IncludeWorkLogs: true,
		CustomPrompt:    "用条目回答",
		Now:             now,
	})
	for _, mustContain := range []string{
		"2026-12-23",
		"2026-12-21 ~ 2026-12-27",
		"联调 AI 对话",
		"截止:2026-12-23 [今天]",
		"后端流式接口",
		"已完成 SSE 解析",
		"用条目回答",
	} {
		if !strings.Contains(full, mustContain) {
			t.Fatalf("expected prompt to contain %q, got:\n%s", mustContain, full)
		}
	}

	restricted := BuildSystemPrompt(groups, todos, ContextOptions{
		Language:        "zh-CN",
		IncludeSubitems: false,
		IncludeWorkLogs: false,
		Now:             now,
	})
	if strings.Contains(restricted, "后端流式接口") || strings.Contains(restricted, "已完成 SSE 解析") {
		t.Fatalf("privacy flags were not honored:\n%s", restricted)
	}
}

func TestStreamChatSSEAndFallbackJSON(t *testing.T) {
	sseServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/event-stream")
		flusher, _ := w.(http.Flusher)
		chunks := []string{
			`data: {"model":"deepseek-chat","choices":[{"delta":{"content":"今天需要"}}]}`,
			`data: {"model":"deepseek-chat","choices":[{"delta":{"content":"完成两件事。"}}]}`,
			`data: [DONE]`,
		}
		for _, line := range chunks {
			_, _ = fmt.Fprintln(w, line)
			_, _ = fmt.Fprintln(w)
			if flusher != nil {
				flusher.Flush()
			}
		}
	}))
	defer sseServer.Close()

	client := NewClient()
	var streamed []string
	res, err := client.StreamChat(context.Background(), ChatRequest{
		BaseURL:     sseServer.URL + "/v1",
		Model:       "deepseek-chat",
		Temperature: 0.3,
		MaxTokens:   512,
		Messages:    []ChatMessage{{Role: "user", Content: "今天做什么？"}},
	}, func(delta string) {
		streamed = append(streamed, delta)
	})
	if err != nil {
		t.Fatalf("StreamChat SSE: %v", err)
	}
	if res.Content != "今天需要完成两件事。" || len(streamed) != 2 {
		t.Fatalf("unexpected SSE result: content=%q chunks=%v", res.Content, streamed)
	}

	jsonServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"model":"local-qwen","choices":[{"message":{"role":"assistant","content":"本周总结完成"}}]}`))
	}))
	defer jsonServer.Close()

	var fallbackChunks []string
	res2, err := client.StreamChat(context.Background(), ChatRequest{
		BaseURL:  jsonServer.URL + "/v1",
		Model:    "local-qwen",
		Messages: []ChatMessage{{Role: "user", Content: "本周总结"}},
	}, func(delta string) {
		fallbackChunks = append(fallbackChunks, delta)
	})
	if err != nil {
		t.Fatalf("StreamChat JSON fallback: %v", err)
	}
	if res2.Content != "本周总结完成" || len(fallbackChunks) != 1 {
		t.Fatalf("unexpected fallback result: %+v chunks=%v", res2, fallbackChunks)
	}
}
