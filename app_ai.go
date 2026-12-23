package main

import (
	"context"
	"errors"
	"strings"

	"mine-todo/internal/ai"
	"mine-todo/internal/config"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// AIProbeInput carries parameters for model listing or connectivity checks.
type AIProbeInput struct {
	ProfileID      string `json:"profileId"`
	BaseURL        string `json:"baseUrl"`
	Model          string `json:"model"`
	APIKey         string `json:"apiKey"`
	ClearAPIKey    bool   `json:"clearApiKey"`
	TimeoutSeconds int    `json:"timeoutSeconds"`
}

// AIChatInput carries a multi-turn conversation payload from the AI workspace pane.
type AIChatInput struct {
	RequestID string           `json:"requestId"`
	ProfileID string           `json:"profileId"`
	Messages  []ai.ChatMessage `json:"messages"`
}

// AIChatDeltaEvent is emitted over Wails runtime events as tokens stream in.
type AIChatDeltaEvent struct {
	RequestID string `json:"requestId"`
	Delta     string `json:"delta"`
}

// AIChatResponse returns the final accumulated reply from an AI chat call.
type AIChatResponse struct {
	Content  string `json:"content"`
	Model    string `json:"model"`
	Canceled bool   `json:"canceled"`
}

func (a *App) ensureAIClient() *ai.Client {
	if a.aiClient == nil {
		a.aiClient = ai.NewClient()
	}
	return a.aiClient
}

func (a *App) GetAIConfig() (config.AIConfig, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.configManager.CurrentAI(), nil
}

func (a *App) SetAIEnabled(enabled bool) (config.AIConfig, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.configManager.SetAIEnabled(enabled)
}

func (a *App) UpdateAIPreferences(input config.UpdateAIPreferencesInput) (config.AIConfig, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.configManager.UpdateAIPreferences(input)
}

func (a *App) SaveAIProfile(input config.SaveAIProfileInput) (config.AIConfig, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	input.Name = strings.TrimSpace(input.Name)
	input.BaseURL = strings.TrimSpace(input.BaseURL)
	input.Model = strings.TrimSpace(input.Model)
	if input.Name == "" {
		return config.AIConfig{}, errors.New("ai profile name is required")
	}
	if input.BaseURL == "" {
		return config.AIConfig{}, errors.New("ai base url is required")
	}
	if input.Model == "" {
		return config.AIConfig{}, errors.New("ai model is required")
	}
	return a.configManager.SaveAIProfile(input)
}

func (a *App) DeleteAIProfile(profileID string) (config.AIConfig, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	profileID = strings.TrimSpace(profileID)
	if profileID == "" {
		return config.AIConfig{}, errors.New("ai profile id is required")
	}
	return a.configManager.DeleteAIProfile(profileID)
}

func (a *App) SetActiveAIProfile(profileID string) (config.AIConfig, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	profileID = strings.TrimSpace(profileID)
	if profileID == "" {
		return config.AIConfig{}, errors.New("ai profile id is required")
	}
	return a.configManager.SetActiveAIProfile(profileID)
}

func (a *App) resolveProbeInput(input AIProbeInput) (ai.ProbeInput, *ai.Client, context.Context, error) {
	a.mu.Lock()
	defer a.mu.Unlock()

	baseURL := strings.TrimSpace(input.BaseURL)
	if baseURL == "" {
		return ai.ProbeInput{}, nil, nil, errors.New("ai base url is required")
	}
	apiKey := strings.TrimSpace(input.APIKey)
	if apiKey == "" && !input.ClearAPIKey && strings.TrimSpace(input.ProfileID) != "" {
		resolved, err := a.configManager.ResolveAIProfileKey(input.ProfileID)
		if err != nil {
			return ai.ProbeInput{}, nil, nil, err
		}
		apiKey = resolved
	}
	ctx := a.ctx
	if ctx == nil {
		ctx = context.Background()
	}
	return ai.ProbeInput{
		BaseURL:        baseURL,
		Model:          strings.TrimSpace(input.Model),
		APIKey:         apiKey,
		TimeoutSeconds: input.TimeoutSeconds,
	}, a.ensureAIClient(), ctx, nil
}

func (a *App) FetchAIModels(input AIProbeInput) ([]string, error) {
	probe, client, ctx, err := a.resolveProbeInput(input)
	if err != nil {
		return nil, err
	}
	return client.FetchModels(ctx, probe)
}

func (a *App) TestAIConnection(input AIProbeInput) (*ai.TestConnectionResult, error) {
	probe, client, ctx, err := a.resolveProbeInput(input)
	if err != nil {
		return nil, err
	}
	if probe.Model == "" {
		return nil, errors.New("ai model is required")
	}
	return client.TestConnection(ctx, probe)
}

func (a *App) SendAIChatMessage(input AIChatInput) (*AIChatResponse, error) {
	reqID := strings.TrimSpace(input.RequestID)

	a.mu.Lock()
	aiCfg := a.configManager.CurrentAI()
	if !aiCfg.Enabled {
		a.mu.Unlock()
		return nil, errors.New("ai assistant is disabled")
	}
	targetID := strings.TrimSpace(input.ProfileID)
	if targetID == "" {
		targetID = aiCfg.ActiveProfileID
	}
	var profile *config.AIProfile
	for i := range aiCfg.Profiles {
		if aiCfg.Profiles[i].ID == targetID {
			p := aiCfg.Profiles[i]
			profile = &p
			break
		}
	}
	if profile == nil && len(aiCfg.Profiles) > 0 {
		p := aiCfg.Profiles[0]
		profile = &p
	}
	if profile == nil {
		a.mu.Unlock()
		return nil, errors.New("no ai profile configured")
	}

	apiKey, err := a.configManager.ResolveAIProfileKey(profile.ID)
	if err != nil {
		a.mu.Unlock()
		return nil, err
	}
	groups, err := a.storeManager.ListGroups()
	if err != nil {
		a.mu.Unlock()
		return nil, err
	}
	todos, err := a.storeManager.ListTodos()
	if err != nil {
		a.mu.Unlock()
		return nil, err
	}
	language := a.configManager.Current().Language
	client := a.ensureAIClient()
	wailsCtx := a.ctx
	parentCtx := wailsCtx
	if parentCtx == nil {
		parentCtx = context.Background()
	}
	chatCtx, cancel := context.WithCancel(parentCtx)
	if reqID != "" {
		if a.aiChatCancels == nil {
			a.aiChatCancels = make(map[string]context.CancelFunc)
		}
		if prev, exists := a.aiChatCancels[reqID]; exists {
			prev()
		}
		a.aiChatCancels[reqID] = cancel
	}
	a.mu.Unlock()

	defer func() {
		cancel()
		if reqID != "" {
			a.mu.Lock()
			delete(a.aiChatCancels, reqID)
			a.mu.Unlock()
		}
	}()

	history := sanitizeChatHistory(input.Messages)
	if len(history) == 0 {
		return nil, errors.New("chat message is required")
	}

	systemPrompt := ai.BuildSystemPrompt(groups, todos, ai.ContextOptions{
		Language:        language,
		IncludeSubitems: aiCfg.IncludeSubitems,
		IncludeWorkLogs: aiCfg.IncludeWorkLogs,
		CustomPrompt:    aiCfg.CustomPrompt,
	})
	messages := make([]ai.ChatMessage, 0, len(history)+1)
	messages = append(messages, ai.ChatMessage{Role: "system", Content: systemPrompt})
	messages = append(messages, history...)

	result, err := client.StreamChat(chatCtx, ai.ChatRequest{
		BaseURL:        profile.BaseURL,
		Model:          profile.Model,
		APIKey:         apiKey,
		Temperature:    profile.Temperature,
		TimeoutSeconds: profile.TimeoutSeconds,
		MaxTokens:      profile.MaxTokens,
		Messages:       messages,
	}, func(delta string) {
		if wailsCtx != nil && reqID != "" && delta != "" {
			runtime.EventsEmit(wailsCtx, "app:ai-chat-delta", AIChatDeltaEvent{
				RequestID: reqID,
				Delta:     delta,
			})
		}
	})
	if err != nil {
		if errors.Is(err, context.Canceled) {
			content := ""
			model := profile.Model
			if result != nil {
				content = result.Content
				if result.Model != "" {
					model = result.Model
				}
			}
			return &AIChatResponse{
				Content:  content,
				Model:    model,
				Canceled: true,
			}, nil
		}
		return nil, err
	}

	return &AIChatResponse{
		Content: result.Content,
		Model:   result.Model,
	}, nil
}

func (a *App) CancelAIChat(requestID string) {
	requestID = strings.TrimSpace(requestID)
	a.mu.Lock()
	defer a.mu.Unlock()
	if len(a.aiChatCancels) == 0 {
		return
	}
	if requestID == "" {
		for id, cancel := range a.aiChatCancels {
			cancel()
			delete(a.aiChatCancels, id)
		}
		return
	}
	if cancel, ok := a.aiChatCancels[requestID]; ok {
		cancel()
		delete(a.aiChatCancels, requestID)
	}
}

func sanitizeChatHistory(raw []ai.ChatMessage) []ai.ChatMessage {
	cleaned := make([]ai.ChatMessage, 0, len(raw))
	for _, msg := range raw {
		role := strings.ToLower(strings.TrimSpace(msg.Role))
		if role != "user" && role != "assistant" {
			continue
		}
		content := strings.TrimSpace(msg.Content)
		if content == "" {
			continue
		}
		cleaned = append(cleaned, ai.ChatMessage{
			Role:    role,
			Content: content,
		})
	}
	const maxTurns = 24
	if len(cleaned) > maxTurns {
		cleaned = cleaned[len(cleaned)-maxTurns:]
	}
	return cleaned
}
