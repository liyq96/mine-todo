package config

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
)

const (
	configDirName  = "mine-todo"
	configFileName = "config.json"
)

type AppConfig struct {
	StorageDir          string `json:"storageDir"`
	DBPath              string `json:"dbPath"`
	Language            string `json:"language"`
	Theme               string `json:"theme"`
	DesktopTransparency int    `json:"desktopTransparency"`
	MinimizeToTray      bool   `json:"minimizeToTray"`
}

type Manager struct {
	configFile string
	current    *AppConfig
	ai         persistedAIConfig
}

type persistedConfig struct {
	StorageDir          string             `json:"storageDir"`
	DBPath              string             `json:"dbPath"`
	Language            string             `json:"language"`
	Theme               string             `json:"theme"`
	DesktopTransparency int                `json:"desktopTransparency"`
	MinimizeToTray      bool               `json:"minimizeToTray"`
	AI                  *persistedAIConfig `json:"ai,omitempty"`
}

func NewManager() (*Manager, error) {
	baseDir, err := os.UserConfigDir()
	if err != nil {
		return nil, fmt.Errorf("resolve user config dir: %w", err)
	}

	configDir := filepath.Join(baseDir, configDirName)
	if err := os.MkdirAll(configDir, 0o755); err != nil {
		return nil, fmt.Errorf("create config dir: %w", err)
	}

	manager := &Manager{
		configFile: filepath.Join(configDir, configFileName),
	}

	cfg, aiCfg, err := manager.loadOrCreate()
	if err != nil {
		return nil, err
	}
	manager.current = cfg
	manager.ai = aiCfg

	return manager, nil
}

func (m *Manager) Current() *AppConfig {
	copyValue := *m.current
	return &copyValue
}

func (m *Manager) PrepareStorageDir(storageDir string) (*AppConfig, error) {
	if strings.TrimSpace(storageDir) == "" {
		return nil, fmt.Errorf("storage directory is empty")
	}
	storageDir, err := filepath.Abs(storageDir)
	if err != nil {
		return nil, fmt.Errorf("resolve storage directory: %w", err)
	}
	cfg := &AppConfig{
		StorageDir:          storageDir,
		DBPath:              filepath.Join(storageDir, "todo.db"),
		Language:            normalizeLanguage(m.current.Language),
		Theme:               normalizeTheme(m.current.Theme),
		DesktopTransparency: m.current.DesktopTransparency,
		MinimizeToTray:      m.current.MinimizeToTray,
	}

	if err := ensureStorageDir(cfg.StorageDir); err != nil {
		return nil, err
	}
	return cfg, nil
}

// CommitStorage is called only after the target database is ready to use.
func (m *Manager) CommitStorage(cfg *AppConfig) error {
	if err := m.persist(cfg); err != nil {
		return err
	}
	copyValue := *cfg
	m.current = &copyValue
	return nil
}

func (m *Manager) UpdateLanguage(language string) (*AppConfig, error) {
	cfg := m.Current()
	cfg.Language = normalizeLanguage(language)

	if err := m.persist(cfg); err != nil {
		return nil, err
	}

	m.current = cfg
	return m.Current(), nil
}

func (m *Manager) UpdateTheme(theme string) (*AppConfig, error) {
	cfg := m.Current()
	cfg.Theme = normalizeTheme(theme)

	if err := m.persist(cfg); err != nil {
		return nil, err
	}

	m.current = cfg
	return m.Current(), nil
}

func (m *Manager) UpdateDesktopTransparency(value int) error {
	if value < 0 || value > 80 {
		return fmt.Errorf("desktop transparency must be between 0 and 80")
	}
	cfg := m.Current()
	cfg.DesktopTransparency = value
	if err := m.persist(cfg); err != nil {
		return err
	}
	m.current = cfg
	return nil
}

func (m *Manager) UpdateMinimizeToTray(enabled bool) (*AppConfig, error) {
	cfg := m.Current()
	cfg.MinimizeToTray = enabled
	if err := m.persist(cfg); err != nil {
		return nil, err
	}
	m.current = cfg
	return m.Current(), nil
}

func (m *Manager) loadOrCreate() (*AppConfig, persistedAIConfig, error) {
	content, err := os.ReadFile(m.configFile)
	if err == nil {
		var raw struct {
			StorageDir          string             `json:"storageDir"`
			DBPath              string             `json:"dbPath"`
			Language            string             `json:"language"`
			Theme               string             `json:"theme"`
			DesktopTransparency int                `json:"desktopTransparency"`
			MinimizeToTray      *bool              `json:"minimizeToTray"`
			AI                  *persistedAIConfig `json:"ai"`
		}
		if err := json.Unmarshal(content, &raw); err != nil {
			return nil, persistedAIConfig{}, fmt.Errorf("parse config: %w", err)
		}
		minimizeToTray := defaultMinimizeToTray()
		if raw.MinimizeToTray != nil {
			minimizeToTray = *raw.MinimizeToTray
		}
		cfg := AppConfig{
			StorageDir:          raw.StorageDir,
			DBPath:              raw.DBPath,
			Language:            normalizeLanguage(raw.Language),
			Theme:               normalizeTheme(raw.Theme),
			DesktopTransparency: max(0, min(80, raw.DesktopTransparency)),
			MinimizeToTray:      minimizeToTray,
		}
		if err := ensureStorageDir(cfg.StorageDir); err != nil {
			return nil, persistedAIConfig{}, err
		}
		return &cfg, normalizePersistedAIConfig(raw.AI), nil
	}

	if !os.IsNotExist(err) {
		return nil, persistedAIConfig{}, fmt.Errorf("read config: %w", err)
	}

	baseDir, err := os.UserConfigDir()
	if err != nil {
		return nil, persistedAIConfig{}, fmt.Errorf("resolve user config dir: %w", err)
	}

	defaultStorageDir := filepath.Join(baseDir, configDirName, "data")
	cfg := &AppConfig{
		StorageDir:     defaultStorageDir,
		DBPath:         filepath.Join(defaultStorageDir, "todo.db"),
		Language:       defaultLanguage(),
		Theme:          defaultTheme(),
		MinimizeToTray: defaultMinimizeToTray(),
	}
	aiCfg := defaultPersistedAIConfig()
	if err := ensureStorageDir(cfg.StorageDir); err != nil {
		return nil, persistedAIConfig{}, err
	}
	if err := m.persistAll(cfg, aiCfg); err != nil {
		return nil, persistedAIConfig{}, err
	}

	return cfg, aiCfg, nil
}

func defaultMinimizeToTray() bool {
	return runtime.GOOS == "windows"
}

func (m *Manager) persist(cfg *AppConfig) error {
	return m.persistAll(cfg, m.ai)
}

func (m *Manager) persistAll(cfg *AppConfig, aiCfg persistedAIConfig) error {
	aiCopy := clonePersistedAIConfig(aiCfg)
	disk := persistedConfig{
		StorageDir:          cfg.StorageDir,
		DBPath:              cfg.DBPath,
		Language:            cfg.Language,
		Theme:               normalizeTheme(cfg.Theme),
		DesktopTransparency: cfg.DesktopTransparency,
		MinimizeToTray:      cfg.MinimizeToTray,
		AI:                  &aiCopy,
	}
	content, err := json.MarshalIndent(disk, "", "  ")
	if err != nil {
		return fmt.Errorf("marshal config: %w", err)
	}
	temporary, err := os.CreateTemp(filepath.Dir(m.configFile), "config-*.tmp")
	if err != nil {
		return fmt.Errorf("create temporary config: %w", err)
	}
	defer os.Remove(temporary.Name())
	if err := temporary.Chmod(0o600); err != nil {
		_ = temporary.Close()
		return fmt.Errorf("set config permissions: %w", err)
	}
	if _, err := temporary.Write(content); err != nil {
		_ = temporary.Close()
		return fmt.Errorf("write config: %w", err)
	}
	if err := temporary.Sync(); err != nil {
		_ = temporary.Close()
		return fmt.Errorf("sync config: %w", err)
	}
	if err := temporary.Close(); err != nil {
		return fmt.Errorf("close config: %w", err)
	}
	if err := os.Rename(temporary.Name(), m.configFile); err != nil {
		return fmt.Errorf("replace config: %w", err)
	}
	return nil
}

func ensureStorageDir(storageDir string) error {
	if storageDir == "" {
		return fmt.Errorf("storage directory is empty")
	}
	if err := os.MkdirAll(storageDir, 0o755); err != nil {
		return fmt.Errorf("create storage dir: %w", err)
	}
	return nil
}

func defaultLanguage() string {
	return "zh-CN"
}

func normalizeLanguage(language string) string {
	switch language {
	case "en", "en-US":
		return "en-US"
	case "zh", "zh-CN", "":
		return "zh-CN"
	default:
		return defaultLanguage()
	}
}

func defaultTheme() string {
	return "porcelain"
}

func normalizeTheme(theme string) string {
	switch strings.ToLower(strings.TrimSpace(theme)) {
	case "paper":
		return "paper"
	default:
		return defaultTheme()
	}
}
