package main

import (
	"context"
	"errors"
	"os"
	"strings"
	"sync"

	"mine-todo/internal/ai"
	"mine-todo/internal/config"
	"mine-todo/internal/store"
	"mine-todo/internal/updater"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

type trayController interface {
	Stop()
	ActiveHotkey() string
	ShowBalloon(title, body string) error
}

type App struct {
	mu                      sync.Mutex
	ctx                     context.Context
	configManager           *config.Manager
	storeManager            *store.Manager
	frontendReady           bool
	closeApproved           bool
	quitRequested           bool
	desktopMode             bool
	desktopAlwaysOnTop      bool
	windowHidden            bool
	trayAutoStart           bool
	reminderAutoStart       bool
	singleInstance          *singleInstanceGuard
	tray                    trayController
	reminderStop            chan struct{}
	reminded                map[string]struct{}
	pendingReminders        []ReminderEvent
	deliverReminder         func(ReminderEvent) error
	windowShowFunc          func(context.Context)
	windowHideFunc          func(context.Context)
	windowAlwaysOnTopFunc   func(context.Context, bool)
	windowIsForegroundFunc  func() bool
	windowBringToFrontFunc  func()
	windowBeforeDesktop     windowBounds
	applyWindowTransparency func(int) error
	openMarkdownDialog      func(context.Context, runtime.OpenDialogOptions) (string, error)
	saveMarkdownDialog      func(context.Context, runtime.SaveDialogOptions) (string, error)
	updaterClient           *updater.Client
	aiClient                *ai.Client
	aiChatCancels           map[string]context.CancelFunc
	latestUpdate            *updater.CheckResult
	downloadedUpdatePath    string
	updateCancel            context.CancelFunc
	installUpdateFunc       func(currentExe, downloadedExe string, pid int) error
}

type windowBounds struct {
	width, height         int
	x, y                  int
	maximised, fullscreen bool
}

type BootstrapResponse struct {
	AppVersion                   string           `json:"appVersion"`
	AppReleaseDate               string           `json:"appReleaseDate"`
	DesktopTransparencySupported bool             `json:"desktopTransparencySupported"`
	TraySupported                bool             `json:"traySupported"`
	GlobalHotkey                 string           `json:"globalHotkey"`
	Config                       config.AppConfig `json:"config"`
	AI                           config.AIConfig  `json:"ai"`
	Groups                       []store.Group    `json:"groups"`
	Todos                        []store.Todo     `json:"todos"`
	Notes                        []store.Note     `json:"notes"`
	Trash                        store.TrashData  `json:"trash"`
}

func NewApp() (*App, error) {
	cfgManager, err := config.NewManager()
	if err != nil {
		return nil, err
	}

	storeManager, err := store.NewManager(cfgManager.Current())
	if err != nil {
		return nil, err
	}

	return &App{
		configManager: cfgManager,
		storeManager:  storeManager,
		reminded:      make(map[string]struct{}),
		updaterClient: updater.NewClient(updateRepo, updateFeedURL),
		aiClient:      ai.NewClient(),
		aiChatCancels: make(map[string]context.CancelFunc),
	}, nil
}

func (a *App) startup(ctx context.Context) {
	updater.CleanupOldBackup()

	a.mu.Lock()
	a.ctx = ctx
	startTray := a.trayAutoStart
	startReminders := a.reminderAutoStart
	a.mu.Unlock()

	if startTray {
		if controller, err := startNativeTray(a); err == nil && controller != nil {
			a.mu.Lock()
			a.tray = controller
			a.mu.Unlock()
		}
	}
	if startReminders {
		a.startReminderLoop()
	}
}

func (a *App) beforeClose(_ context.Context) bool {
	a.mu.Lock()
	hideToTray := a.tray != nil && a.configManager.Current().MinimizeToTray && !a.quitRequested && !a.closeApproved
	waitForSave := a.frontendReady && !a.closeApproved && a.ctx != nil
	ctx := a.ctx
	a.mu.Unlock()

	if hideToTray && ctx != nil {
		if waitForSave {
			runtime.EventsEmit(ctx, "app:hide-requested")
		} else {
			_ = a.ConfirmHideToTray()
		}
		return true
	}

	if waitForSave {
		runtime.EventsEmit(ctx, "app:close-requested")
	}
	return waitForSave
}

func (a *App) releaseSingleInstance() {
	a.mu.Lock()
	guard := a.singleInstance
	a.singleInstance = nil
	a.mu.Unlock()
	if guard != nil {
		guard.Release()
	}
}

func (a *App) shutdown(_ context.Context) {
	a.CancelAIChat("")
	a.stopReminderLoop()
	a.releaseSingleInstance()
	a.mu.Lock()
	tray := a.tray
	a.tray = nil
	a.mu.Unlock()
	if tray != nil {
		tray.Stop()
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	_ = a.storeManager.Close()
}

func (a *App) FrontendReady() {
	a.mu.Lock()
	defer a.mu.Unlock()
	a.frontendReady = true
}

func (a *App) ConfirmClose() error {
	a.mu.Lock()
	if a.ctx == nil {
		a.mu.Unlock()
		return errors.New("application context is unavailable")
	}
	a.closeApproved = true
	a.quitRequested = true
	ctx := a.ctx
	a.mu.Unlock()
	runtime.Quit(ctx)
	return nil
}

func (a *App) ConfirmHideToTray() error {
	a.mu.Lock()
	if a.ctx == nil {
		a.mu.Unlock()
		return errors.New("application context is unavailable")
	}
	ctx := a.ctx
	hide := a.windowHideFunc
	a.windowHidden = true
	a.mu.Unlock()
	if hide != nil {
		hide(ctx)
	} else {
		runtime.WindowHide(ctx)
	}
	return nil
}

func (a *App) RequestQuit() {
	a.mu.Lock()
	ctx := a.ctx
	a.quitRequested = true
	ready := a.frontendReady
	a.mu.Unlock()
	if ctx == nil {
		return
	}
	if ready {
		runtime.EventsEmit(ctx, "app:close-requested")
		return
	}
	runtime.Quit(ctx)
}

func (a *App) GetBootstrap() (*BootstrapResponse, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.getBootstrap()
}

func (a *App) getBootstrap() (*BootstrapResponse, error) {
	groups, err := a.storeManager.ListGroups()
	if err != nil {
		return nil, err
	}

	todos, err := a.storeManager.ListTodos()
	if err != nil {
		return nil, err
	}

	notes, err := a.storeManager.ListNotes()
	if err != nil {
		return nil, err
	}

	trash, err := a.storeManager.ListTrash()
	if err != nil {
		return nil, err
	}

	cfg := a.configManager.Current()
	hotkey := defaultGlobalHotkeyLabel()
	if a.tray != nil && a.tray.ActiveHotkey() != "" {
		hotkey = a.tray.ActiveHotkey()
	}
	return &BootstrapResponse{
		AppVersion:                   appVersion,
		AppReleaseDate:               appReleaseDate,
		Config:                       *cfg,
		AI:                           a.configManager.CurrentAI(),
		Groups:                       groups,
		Todos:                        todos,
		Notes:                        notes,
		Trash:                        *trash,
		DesktopTransparencySupported: windowTransparencySupported(),
		TraySupported:                traySupported(),
		GlobalHotkey:                 hotkey,
	}, nil
}

func (a *App) UpdateStorageDirectory(path string, copyData bool) (*BootstrapResponse, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	path = strings.TrimSpace(path)
	if path == "" {
		return nil, errors.New("storage directory is required")
	}

	cfg, err := a.configManager.PrepareStorageDir(path)
	if err != nil {
		return nil, err
	}
	current := a.configManager.Current()
	if source, err := os.Stat(current.DBPath); err == nil {
		if target, err := os.Stat(cfg.DBPath); err == nil && os.SameFile(source, target) {
			return a.getBootstrap()
		}
	}
	candidate, err := a.storeManager.PrepareSwitch(cfg, copyData)
	if err != nil {
		return nil, err
	}
	if err := a.configManager.CommitStorage(cfg); err != nil {
		_ = candidate.Close()
		return nil, err
	}
	previous := a.storeManager
	a.storeManager = candidate
	a.pendingReminders = nil
	_ = previous.Close()
	return a.getBootstrap()
}

func (a *App) UpdateLanguage(language string) (*BootstrapResponse, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if _, err := a.configManager.UpdateLanguage(language); err != nil {
		return nil, err
	}
	return a.getBootstrap()
}

func (a *App) UpdateTheme(theme string) (*BootstrapResponse, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if _, err := a.configManager.UpdateTheme(theme); err != nil {
		return nil, err
	}
	return a.getBootstrap()
}

func (a *App) UpdateMinimizeToTray(enabled bool) (*BootstrapResponse, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if _, err := a.configManager.UpdateMinimizeToTray(enabled); err != nil {
		return nil, err
	}
	return a.getBootstrap()
}

func (a *App) SelectStorageDirectory() (string, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.ctx == nil {
		return "", errors.New("application context is unavailable")
	}

	current := a.configManager.Current()
	selected, err := runtime.OpenDirectoryDialog(a.ctx, runtime.OpenDialogOptions{
		Title:            "Select Data Directory",
		DefaultDirectory: current.StorageDir,
	})
	if err != nil {
		return "", err
	}

	return strings.TrimSpace(selected), nil
}
