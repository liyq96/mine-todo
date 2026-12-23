package config

import (
	"encoding/json"
	"os"
	"strings"
	"testing"
)

func TestAIConfigEncryptionZeroPlaintextAndPersistence(t *testing.T) {
	base := t.TempDir()
	t.Setenv("APPDATA", base)
	t.Setenv("XDG_CONFIG_HOME", base)

	manager, err := NewManager()
	if err != nil {
		t.Fatal(err)
	}

	const secretKey = "sk-live-super-secret-9876543210a3f9"
	aiCfg, err := manager.SaveAIProfile(SaveAIProfileInput{
		Name:           "DeepSeek 主力",
		Preset:         "deepseek",
		BaseURL:        "https://api.deepseek.com/v1/chat/completions",
		Model:          "deepseek-chat",
		APIKey:         secretKey,
		Temperature:    0.3,
		TimeoutSeconds: 45,
		MaxTokens:      2048,
	})
	if err != nil {
		t.Fatalf("save ai profile: %v", err)
	}
	if len(aiCfg.Profiles) != 1 {
		t.Fatalf("expected 1 profile, got %d", len(aiCfg.Profiles))
	}
	profile := aiCfg.Profiles[0]
	if profile.BaseURL != "https://api.deepseek.com/v1" {
		t.Fatalf("expected normalized baseUrl, got %q", profile.BaseURL)
	}
	if aiCfg.ActiveProfileID != profile.ID {
		t.Fatalf("expected first profile to become active, got %q", aiCfg.ActiveProfileID)
	}
	if !profile.HasAPIKey {
		t.Fatal("expected hasApiKey=true")
	}
	if profile.APIKeyPreview != "sk-••••a3f9" {
		t.Fatalf("unexpected apiKeyPreview: %q", profile.APIKeyPreview)
	}

	// Frontend JSON must NEVER contain plaintext key or encrypted blob.
	frontendJSON, err := json.Marshal(aiCfg)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(frontendJSON), secretKey) || strings.Contains(string(frontendJSON), "dpapi:") || strings.Contains(string(frontendJSON), "apiKeyEncrypted") {
		t.Fatalf("frontend payload leaked key material: %s", string(frontendJSON))
	}

	// Disk config.json must NOT contain plaintext key, and MUST contain encrypted value.
	diskBytes, err := os.ReadFile(manager.configFile)
	if err != nil {
		t.Fatal(err)
	}
	diskText := string(diskBytes)
	if strings.Contains(diskText, secretKey) {
		t.Fatal("config.json contains plaintext API key!")
	}
	if !strings.Contains(diskText, `"apiKeyEncrypted"`) {
		t.Fatal("config.json missing apiKeyEncrypted field")
	}

	// Reload from disk and verify backend decryption works and survives other config writes.
	if _, err := manager.UpdateLanguage("en-US"); err != nil {
		t.Fatal(err)
	}
	reloaded, err := NewManager()
	if err != nil {
		t.Fatal(err)
	}
	decrypted, err := reloaded.ResolveAIProfileKey(profile.ID)
	if err != nil {
		t.Fatalf("resolve saved key: %v", err)
	}
	if decrypted != secretKey {
		t.Fatalf("decrypted key mismatch: got %q", decrypted)
	}

	// Updating model without supplying apiKey must preserve existing encrypted key.
	updated, err := reloaded.SaveAIProfile(SaveAIProfileInput{
		ID:             profile.ID,
		Name:           "DeepSeek R1",
		Preset:         "deepseek",
		BaseURL:        "https://api.deepseek.com/v1/",
		Model:          "deepseek-reasoner",
		Temperature:    0.6,
		TimeoutSeconds: 90,
		MaxTokens:      4096,
	})
	if err != nil {
		t.Fatal(err)
	}
	if !updated.Profiles[0].HasAPIKey || updated.Profiles[0].APIKeyPreview != "sk-••••a3f9" {
		t.Fatalf("existing key was not preserved: %+v", updated.Profiles[0])
	}
	decryptedAfterUpdate, err := reloaded.ResolveAIProfileKey(profile.ID)
	if err != nil || decryptedAfterUpdate != secretKey {
		t.Fatalf("preserved key mismatch after update: %v", err)
	}

	// Adding a second profile (local Ollama without API key), switching active, and deleting first.
	withSecond, err := reloaded.SaveAIProfile(SaveAIProfileInput{
		Name:    "本地 Ollama",
		Preset:  "ollama",
		BaseURL: "http://127.0.0.1:11434/v1",
		Model:   "qwen2.5:14b",
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(withSecond.Profiles) != 2 {
		t.Fatalf("expected 2 profiles, got %d", len(withSecond.Profiles))
	}
	ollamaID := withSecond.Profiles[1].ID
	if withSecond.Profiles[1].HasAPIKey {
		t.Fatal("expected ollama profile without api key")
	}

	// Clear key on first profile.
	cleared, err := reloaded.SaveAIProfile(SaveAIProfileInput{
		ID:          profile.ID,
		Name:        "DeepSeek R1",
		Preset:      "deepseek",
		BaseURL:     "https://api.deepseek.com/v1",
		Model:       "deepseek-reasoner",
		ClearAPIKey: true,
	})
	if err != nil {
		t.Fatal(err)
	}
	if cleared.Profiles[0].HasAPIKey || cleared.Profiles[0].APIKeyPreview != "" {
		t.Fatalf("expected cleared key, got %+v", cleared.Profiles[0])
	}

	// Toggle enabled & preferences.
	enabledCfg, err := reloaded.SetAIEnabled(true)
	if err != nil || !enabledCfg.Enabled {
		t.Fatalf("set ai enabled: %v", err)
	}
	prefCfg, err := reloaded.UpdateAIPreferences(UpdateAIPreferencesInput{
		IncludeSubitems: true,
		IncludeWorkLogs: false,
		CustomPrompt:    "简洁回答",
	})
	if err != nil || !prefCfg.IncludeSubitems || prefCfg.IncludeWorkLogs || prefCfg.CustomPrompt != "简洁回答" {
		t.Fatalf("update preferences: %+v, err=%v", prefCfg, err)
	}

	// Delete active profile -> active shifts to remaining profile.
	afterDelete, err := reloaded.DeleteAIProfile(profile.ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(afterDelete.Profiles) != 1 || afterDelete.ActiveProfileID != ollamaID {
		t.Fatalf("expected active to shift to %q, got %+v", ollamaID, afterDelete)
	}
}

func TestNormalizeAIBaseURL(t *testing.T) {
	cases := []struct {
		in      string
		want    string
		wantErr bool
	}{
		{in: "https://api.openai.com/v1/", want: "https://api.openai.com/v1"},
		{in: "https://api.deepseek.com/v1/chat/completions", want: "https://api.deepseek.com/v1"},
		{in: "http://localhost:11434/v1/models", want: "http://localhost:11434/v1"},
		{in: "ftp://example.com/v1", wantErr: true},
		{in: "", wantErr: true},
	}
	for _, tc := range cases {
		got, err := NormalizeAIBaseURL(tc.in)
		if tc.wantErr {
			if err == nil {
				t.Fatalf("NormalizeAIBaseURL(%q) expected error, got %q", tc.in, got)
			}
			continue
		}
		if err != nil || got != tc.want {
			t.Fatalf("NormalizeAIBaseURL(%q) = (%q, %v), want %q", tc.in, got, err, tc.want)
		}
	}
}
