package config

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

func TestFailedConfigCommitPreservesPreviousConfig(t *testing.T) {
	base := t.TempDir()
	t.Setenv("APPDATA", base)
	t.Setenv("XDG_CONFIG_HOME", base)
	manager, err := NewManager()
	if err != nil {
		t.Fatal(err)
	}
	before := *manager.Current()
	originalPath := manager.configFile
	manager.configFile = t.TempDir() // replacing a directory must fail on every OS
	if _, err := manager.UpdateLanguage("en-US"); err == nil {
		t.Fatal("expected write failure")
	}
	if *manager.Current() != before {
		t.Fatal("failed commit changed in-memory config")
	}
	content, err := os.ReadFile(originalPath)
	if err != nil {
		t.Fatal(err)
	}
	var persisted AppConfig
	if err := json.Unmarshal(content, &persisted); err != nil {
		t.Fatal(err)
	}
	if persisted != before {
		t.Fatal("previous config was changed")
	}
	manager.configFile = originalPath
	if _, err := manager.UpdateLanguage("en-US"); err != nil {
		t.Fatal(err)
	}
	leftovers, err := filepath.Glob(filepath.Join(filepath.Dir(originalPath), "config-*.tmp"))
	if err != nil || len(leftovers) != 0 {
		t.Fatalf("temporary config files left over: %v", leftovers)
	}
}

func TestDesktopTransparencySurvivesOtherSettingsAndFailedWrites(t *testing.T) {
	base := t.TempDir()
	t.Setenv("APPDATA", base)
	t.Setenv("XDG_CONFIG_HOME", base)
	manager, err := NewManager()
	if err != nil {
		t.Fatal(err)
	}
	// An existing config without the new field must remain opaque.
	content, err := os.ReadFile(manager.configFile)
	if err != nil {
		t.Fatal(err)
	}
	var legacy map[string]interface{}
	if err := json.Unmarshal(content, &legacy); err != nil {
		t.Fatal(err)
	}
	delete(legacy, "desktopTransparency")
	content, err = json.Marshal(legacy)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(manager.configFile, content, 0o644); err != nil {
		t.Fatal(err)
	}
	manager, err = NewManager()
	if err != nil || manager.Current().DesktopTransparency != 0 {
		t.Fatalf("legacy config: %v", err)
	}
	if err := manager.UpdateDesktopTransparency(45); err != nil {
		t.Fatal(err)
	}
	if _, err := manager.UpdateLanguage("en-US"); err != nil {
		t.Fatal(err)
	}
	if _, err := manager.UpdateTheme("paper"); err != nil {
		t.Fatal(err)
	}
	candidate, err := manager.PrepareStorageDir(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if err := manager.CommitStorage(candidate); err != nil {
		t.Fatal(err)
	}
	reloaded, err := NewManager()
	if err != nil || reloaded.Current().DesktopTransparency != 45 || reloaded.Current().Theme != "paper" {
		t.Fatalf("setting lost after language/storage update: %+v, err=%v", reloaded.Current(), err)
	}
	before := *manager.Current()
	manager.configFile = t.TempDir()
	if err := manager.UpdateDesktopTransparency(70); err == nil {
		t.Fatal("expected write failure")
	}
	if *manager.Current() != before {
		t.Fatal("failed write changed in-memory config")
	}
}
