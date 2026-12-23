package config

import (
	"errors"
	"fmt"
	"math"
	"net/url"
	"strconv"
	"strings"
	"time"
)

const (
	defaultAITemperature    = 0.3
	defaultAITimeoutSeconds = 60
	defaultAIMaxTokens      = 2048
)

// AIConfig is the frontend-safe AI configuration view.
// Plaintext and encrypted API keys are never exposed in this struct.
type AIConfig struct {
	Enabled         bool        `json:"enabled"`
	ActiveProfileID string      `json:"activeProfileId"`
	Profiles        []AIProfile `json:"profiles"`
	IncludeSubitems bool        `json:"includeSubitems"`
	IncludeWorkLogs bool        `json:"includeWorkLogs"`
	CustomPrompt    string      `json:"customPrompt"`
}

// AIProfile is the frontend-safe view of a saved OpenAI-compatible provider profile.
type AIProfile struct {
	ID             string  `json:"id"`
	Name           string  `json:"name"`
	Preset         string  `json:"preset"`
	BaseURL        string  `json:"baseUrl"`
	Model          string  `json:"model"`
	Temperature    float64 `json:"temperature"`
	TimeoutSeconds int     `json:"timeoutSeconds"`
	MaxTokens      int     `json:"maxTokens"`
	HasAPIKey      bool    `json:"hasApiKey"`
	APIKeyPreview  string  `json:"apiKeyPreview"`
}

// SaveAIProfileInput is the request payload for creating or updating an AI profile.
type SaveAIProfileInput struct {
	ID             string  `json:"id"`
	Name           string  `json:"name"`
	Preset         string  `json:"preset"`
	BaseURL        string  `json:"baseUrl"`
	Model          string  `json:"model"`
	APIKey         string  `json:"apiKey"`
	ClearAPIKey    bool    `json:"clearApiKey"`
	Temperature    float64 `json:"temperature"`
	TimeoutSeconds int     `json:"timeoutSeconds"`
	MaxTokens      int     `json:"maxTokens"`
	SetAsActive    bool    `json:"setAsActive"`
}

// UpdateAIPreferencesInput updates AI context and prompt preferences.
type UpdateAIPreferencesInput struct {
	IncludeSubitems bool   `json:"includeSubitems"`
	IncludeWorkLogs bool   `json:"includeWorkLogs"`
	CustomPrompt    string `json:"customPrompt"`
}

type persistedAIConfig struct {
	Enabled         bool                 `json:"enabled"`
	ActiveProfileID string               `json:"activeProfileId"`
	Profiles        []persistedAIProfile `json:"profiles"`
	IncludeSubitems *bool                `json:"includeSubitems,omitempty"`
	IncludeWorkLogs *bool                `json:"includeWorkLogs,omitempty"`
	CustomPrompt    string               `json:"customPrompt"`
}

type persistedAIProfile struct {
	ID              string  `json:"id"`
	Name            string  `json:"name"`
	Preset          string  `json:"preset"`
	BaseURL         string  `json:"baseUrl"`
	Model           string  `json:"model"`
	Temperature     float64 `json:"temperature"`
	TimeoutSeconds  int     `json:"timeoutSeconds"`
	MaxTokens       int     `json:"maxTokens"`
	APIKeyEncrypted string  `json:"apiKeyEncrypted,omitempty"`
}

func defaultPersistedAIConfig() persistedAIConfig {
	includeSubitems := true
	includeWorkLogs := true
	return persistedAIConfig{
		Enabled:         false,
		ActiveProfileID: "",
		Profiles:        []persistedAIProfile{},
		IncludeSubitems: &includeSubitems,
		IncludeWorkLogs: &includeWorkLogs,
		CustomPrompt:    "",
	}
}

func normalizePersistedAIConfig(raw *persistedAIConfig) persistedAIConfig {
	cfg := defaultPersistedAIConfig()
	if raw == nil {
		return cfg
	}
	cfg.Enabled = raw.Enabled
	cfg.ActiveProfileID = strings.TrimSpace(raw.ActiveProfileID)
	cfg.CustomPrompt = strings.TrimSpace(raw.CustomPrompt)
	if raw.IncludeSubitems != nil {
		v := *raw.IncludeSubitems
		cfg.IncludeSubitems = &v
	}
	if raw.IncludeWorkLogs != nil {
		v := *raw.IncludeWorkLogs
		cfg.IncludeWorkLogs = &v
	}
	profiles := make([]persistedAIProfile, 0, len(raw.Profiles))
	seen := make(map[string]struct{}, len(raw.Profiles))
	for _, item := range raw.Profiles {
		id := strings.TrimSpace(item.ID)
		if id == "" {
			continue
		}
		if _, dup := seen[id]; dup {
			continue
		}
		seen[id] = struct{}{}
		profiles = append(profiles, persistedAIProfile{
			ID:              id,
			Name:            strings.TrimSpace(item.Name),
			Preset:          normalizeAIPreset(item.Preset),
			BaseURL:         strings.TrimSpace(item.BaseURL),
			Model:           strings.TrimSpace(item.Model),
			Temperature:     clampTemperature(item.Temperature),
			TimeoutSeconds:  clampTimeout(item.TimeoutSeconds),
			MaxTokens:       clampMaxTokens(item.MaxTokens),
			APIKeyEncrypted: strings.TrimSpace(item.APIKeyEncrypted),
		})
	}
	cfg.Profiles = profiles
	if cfg.ActiveProfileID != "" {
		if _, ok := seen[cfg.ActiveProfileID]; !ok {
			cfg.ActiveProfileID = ""
		}
	}
	if cfg.ActiveProfileID == "" && len(cfg.Profiles) > 0 {
		cfg.ActiveProfileID = cfg.Profiles[0].ID
	}
	return cfg
}

func clonePersistedAIConfig(src persistedAIConfig) persistedAIConfig {
	out := src
	if src.IncludeSubitems != nil {
		v := *src.IncludeSubitems
		out.IncludeSubitems = &v
	}
	if src.IncludeWorkLogs != nil {
		v := *src.IncludeWorkLogs
		out.IncludeWorkLogs = &v
	}
	out.Profiles = make([]persistedAIProfile, len(src.Profiles))
	copy(out.Profiles, src.Profiles)
	return out
}

// CurrentAI returns a sanitized copy of the AI configuration safe to send to the frontend.
func (m *Manager) CurrentAI() AIConfig {
	includeSubitems := true
	if m.ai.IncludeSubitems != nil {
		includeSubitems = *m.ai.IncludeSubitems
	}
	includeWorkLogs := true
	if m.ai.IncludeWorkLogs != nil {
		includeWorkLogs = *m.ai.IncludeWorkLogs
	}
	profiles := make([]AIProfile, 0, len(m.ai.Profiles))
	for _, p := range m.ai.Profiles {
		hasKey := strings.TrimSpace(p.APIKeyEncrypted) != ""
		preview := ""
		if hasKey {
			if plain, err := decryptSecret(p.APIKeyEncrypted); err == nil && plain != "" {
				preview = MaskAPIKey(plain)
			} else {
				preview = "••••"
			}
		}
		profiles = append(profiles, AIProfile{
			ID:             p.ID,
			Name:           p.Name,
			Preset:         p.Preset,
			BaseURL:        p.BaseURL,
			Model:          p.Model,
			Temperature:    p.Temperature,
			TimeoutSeconds: p.TimeoutSeconds,
			MaxTokens:      p.MaxTokens,
			HasAPIKey:      hasKey,
			APIKeyPreview:  preview,
		})
	}
	return AIConfig{
		Enabled:         m.ai.Enabled,
		ActiveProfileID: m.ai.ActiveProfileID,
		Profiles:        profiles,
		IncludeSubitems: includeSubitems,
		IncludeWorkLogs: includeWorkLogs,
		CustomPrompt:    m.ai.CustomPrompt,
	}
}

// SetAIEnabled toggles the global AI assistant switch.
func (m *Manager) SetAIEnabled(enabled bool) (AIConfig, error) {
	nextAI := clonePersistedAIConfig(m.ai)
	nextAI.Enabled = enabled
	if err := m.persistAll(m.current, nextAI); err != nil {
		return AIConfig{}, err
	}
	m.ai = nextAI
	return m.CurrentAI(), nil
}

// UpdateAIPreferences saves AI context toggles and custom system prompt.
func (m *Manager) UpdateAIPreferences(input UpdateAIPreferencesInput) (AIConfig, error) {
	nextAI := clonePersistedAIConfig(m.ai)
	subitems := input.IncludeSubitems
	workLogs := input.IncludeWorkLogs
	nextAI.IncludeSubitems = &subitems
	nextAI.IncludeWorkLogs = &workLogs
	nextAI.CustomPrompt = strings.TrimSpace(input.CustomPrompt)
	if err := m.persistAll(m.current, nextAI); err != nil {
		return AIConfig{}, err
	}
	m.ai = nextAI
	return m.CurrentAI(), nil
}

// SaveAIProfile creates or updates a provider profile, encrypting any new API key.
func (m *Manager) SaveAIProfile(input SaveAIProfileInput) (AIConfig, error) {
	name := strings.TrimSpace(input.Name)
	if name == "" {
		return AIConfig{}, errors.New("ai profile name is required")
	}
	baseURL, err := NormalizeAIBaseURL(input.BaseURL)
	if err != nil {
		return AIConfig{}, err
	}
	model := strings.TrimSpace(input.Model)
	if model == "" {
		return AIConfig{}, errors.New("ai model is required")
	}

	nextAI := clonePersistedAIConfig(m.ai)
	profileID := strings.TrimSpace(input.ID)
	existingIndex := -1
	if profileID != "" {
		for i, item := range nextAI.Profiles {
			if item.ID == profileID {
				existingIndex = i
				break
			}
		}
	}

	var encryptedKey string
	if existingIndex >= 0 {
		encryptedKey = nextAI.Profiles[existingIndex].APIKeyEncrypted
	}

	newPlainKey := strings.TrimSpace(input.APIKey)
	switch {
	case input.ClearAPIKey:
		encryptedKey = ""
	case newPlainKey != "":
		encrypted, encErr := encryptSecret(newPlainKey)
		if encErr != nil {
			return AIConfig{}, encErr
		}
		encryptedKey = encrypted
	}

	if profileID == "" {
		profileID = generateAIProfileID(nextAI.Profiles)
	}

	record := persistedAIProfile{
		ID:              profileID,
		Name:            name,
		Preset:          normalizeAIPreset(input.Preset),
		BaseURL:         baseURL,
		Model:           model,
		Temperature:     clampTemperature(input.Temperature),
		TimeoutSeconds:  clampTimeout(input.TimeoutSeconds),
		MaxTokens:       clampMaxTokens(input.MaxTokens),
		APIKeyEncrypted: encryptedKey,
	}

	if existingIndex >= 0 {
		nextAI.Profiles[existingIndex] = record
	} else {
		nextAI.Profiles = append(nextAI.Profiles, record)
	}

	if input.SetAsActive || nextAI.ActiveProfileID == "" {
		nextAI.ActiveProfileID = record.ID
	}

	if err := m.persistAll(m.current, nextAI); err != nil {
		return AIConfig{}, err
	}
	m.ai = nextAI
	return m.CurrentAI(), nil
}

// DeleteAIProfile deletes a profile by ID and updates the active profile if needed.
func (m *Manager) DeleteAIProfile(profileID string) (AIConfig, error) {
	profileID = strings.TrimSpace(profileID)
	if profileID == "" {
		return AIConfig{}, errors.New("ai profile id is required")
	}
	nextAI := clonePersistedAIConfig(m.ai)
	found := false
	remaining := make([]persistedAIProfile, 0, len(nextAI.Profiles))
	for _, item := range nextAI.Profiles {
		if item.ID == profileID {
			found = true
			continue
		}
		remaining = append(remaining, item)
	}
	if !found {
		return AIConfig{}, errors.New("ai profile not found")
	}
	nextAI.Profiles = remaining
	if nextAI.ActiveProfileID == profileID {
		if len(remaining) > 0 {
			nextAI.ActiveProfileID = remaining[0].ID
		} else {
			nextAI.ActiveProfileID = ""
		}
	}
	if err := m.persistAll(m.current, nextAI); err != nil {
		return AIConfig{}, err
	}
	m.ai = nextAI
	return m.CurrentAI(), nil
}

// SetActiveAIProfile sets the default AI profile.
func (m *Manager) SetActiveAIProfile(profileID string) (AIConfig, error) {
	profileID = strings.TrimSpace(profileID)
	if profileID == "" {
		return AIConfig{}, errors.New("ai profile id is required")
	}
	found := false
	for _, item := range m.ai.Profiles {
		if item.ID == profileID {
			found = true
			break
		}
	}
	if !found {
		return AIConfig{}, errors.New("ai profile not found")
	}
	nextAI := clonePersistedAIConfig(m.ai)
	nextAI.ActiveProfileID = profileID
	if err := m.persistAll(m.current, nextAI); err != nil {
		return AIConfig{}, err
	}
	m.ai = nextAI
	return m.CurrentAI(), nil
}

// ResolveAIProfileKey decrypts and returns the API key for backend-only outbound requests.
// Never pass the returned value to the frontend.
func (m *Manager) ResolveAIProfileKey(profileID string) (string, error) {
	profileID = strings.TrimSpace(profileID)
	if profileID == "" {
		return "", nil
	}
	for _, item := range m.ai.Profiles {
		if item.ID == profileID {
			if strings.TrimSpace(item.APIKeyEncrypted) == "" {
				return "", nil
			}
			plain, err := decryptSecret(item.APIKeyEncrypted)
			if err != nil {
				return "", fmt.Errorf("decrypt saved api key: %w", err)
			}
			return plain, nil
		}
	}
	return "", errors.New("ai profile not found")
}

// NormalizeAIBaseURL validates and normalizes an OpenAI-compatible base URL.
func NormalizeAIBaseURL(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", errors.New("ai base url is required")
	}
	parsed, err := url.Parse(trimmed)
	if err != nil || parsed.Host == "" {
		return "", errors.New("ai base url is invalid")
	}
	scheme := strings.ToLower(parsed.Scheme)
	if scheme != "http" && scheme != "https" {
		return "", errors.New("ai base url must use http or https")
	}
	parsed.RawQuery = ""
	parsed.Fragment = ""
	cleanedPath := strings.TrimRight(parsed.Path, "/")
	for _, suffix := range []string{"/chat/completions", "/models"} {
		if strings.HasSuffix(strings.ToLower(cleanedPath), suffix) {
			cleanedPath = strings.TrimRight(cleanedPath[:len(cleanedPath)-len(suffix)], "/")
		}
	}
	parsed.Path = cleanedPath
	return strings.TrimRight(parsed.String(), "/"), nil
}

// MaskAPIKey produces a non-reversible masked preview of an API key.
func MaskAPIKey(plaintext string) string {
	trimmed := strings.TrimSpace(plaintext)
	if trimmed == "" {
		return ""
	}
	runes := []rune(trimmed)
	n := len(runes)
	if n <= 4 {
		return "••••"
	}
	if n < 10 {
		return "••••" + string(runes[n-2:])
	}
	return string(runes[:3]) + "••••" + string(runes[n-4:])
}

func generateAIProfileID(existing []persistedAIProfile) string {
	base := time.Now().UnixNano()
	for i := int64(0); i < 1000; i++ {
		candidate := "ai-" + strconv.FormatInt(base+i, 10)
		conflict := false
		for _, item := range existing {
			if item.ID == candidate {
				conflict = true
				break
			}
		}
		if !conflict {
			return candidate
		}
	}
	return "ai-" + strconv.FormatInt(time.Now().UnixNano(), 10)
}

func normalizeAIPreset(preset string) string {
	switch strings.ToLower(strings.TrimSpace(preset)) {
	case "deepseek", "openai", "qwen", "zhipu", "kimi", "ollama", "custom":
		return strings.ToLower(strings.TrimSpace(preset))
	default:
		return "custom"
	}
}

func clampTemperature(value float64) float64 {
	if math.IsNaN(value) || math.IsInf(value, 0) {
		return defaultAITemperature
	}
	if value < 0 {
		return defaultAITemperature
	}
	if value > 2 {
		return 2
	}
	return math.Round(value*10) / 10
}

func clampTimeout(seconds int) int {
	if seconds <= 0 {
		return defaultAITimeoutSeconds
	}
	if seconds < 5 {
		return 5
	}
	if seconds > 300 {
		return 300
	}
	return seconds
}

func clampMaxTokens(tokens int) int {
	if tokens <= 0 {
		return defaultAIMaxTokens
	}
	if tokens < 64 {
		return 64
	}
	if tokens > 128000 {
		return 128000
	}
	return tokens
}
