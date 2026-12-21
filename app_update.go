package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"mine-todo/internal/updater"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

func (a *App) CheckForUpdate() (*updater.CheckResult, error) {
	a.mu.Lock()
	client := a.updaterClient
	language := a.configManager.Current().Language
	a.mu.Unlock()

	if client == nil {
		client = updater.NewClient(updateRepo, updateFeedURL)
	}
	result, err := client.Check(context.Background(), appVersion, language)
	if err != nil {
		return nil, err
	}

	a.mu.Lock()
	a.latestUpdate = result
	a.downloadedUpdatePath = ""
	a.mu.Unlock()
	return result, nil
}

func (a *App) DownloadUpdate() (string, error) {
	a.mu.Lock()
	client := a.updaterClient
	info := a.latestUpdate
	ctx := a.ctx
	if info == nil || !info.HasUpdate {
		a.mu.Unlock()
		return "", errors.New("no update available")
	}
	if a.updateCancel != nil {
		a.mu.Unlock()
		return "", errors.New("update download already in progress")
	}
	downloadCtx, cancel := context.WithCancel(context.Background())
	a.updateCancel = cancel
	a.downloadedUpdatePath = ""
	a.mu.Unlock()

	defer func() {
		a.mu.Lock()
		a.updateCancel = nil
		a.mu.Unlock()
		cancel()
	}()

	if client == nil {
		client = updater.NewClient(updateRepo, updateFeedURL)
	}

	destDir := filepath.Join(os.TempDir(), "mine-todo-update", info.LatestVersion)
	filePath, err := client.Download(downloadCtx, info, destDir, func(progress updater.Progress) {
		if ctx != nil {
			runtime.EventsEmit(ctx, "app:update-progress", progress)
		}
	})
	if err != nil {
		return "", err
	}

	a.mu.Lock()
	a.downloadedUpdatePath = filePath
	a.mu.Unlock()
	return filePath, nil
}

func (a *App) CancelUpdateDownload() {
	a.mu.Lock()
	cancel := a.updateCancel
	a.mu.Unlock()
	if cancel != nil {
		cancel()
	}
}

func (a *App) PrepareAndInstallUpdate() error {
	a.mu.Lock()
	downloaded := strings.TrimSpace(a.downloadedUpdatePath)
	info := a.latestUpdate
	cfg := a.configManager.Current()
	ctx := a.ctx
	installFn := a.installUpdateFunc
	a.mu.Unlock()

	if downloaded == "" {
		return errors.New("update has not been downloaded")
	}
	if _, err := os.Stat(downloaded); err != nil {
		return fmt.Errorf("downloaded update unavailable: %w", err)
	}

	// Create a consistent SQLite backup before replacing the executable.
	backupPath := cfg.DBPath + ".pre-update.bak"
	a.mu.Lock()
	if err := a.storeManager.BackupSnapshot(backupPath); err != nil {
		a.mu.Unlock()
		return fmt.Errorf("backup database before update: %w", err)
	}
	a.mu.Unlock()

	currentExe, err := os.Executable()
	if err != nil {
		return fmt.Errorf("resolve current executable: %w", err)
	}

	if installFn == nil {
		installFn = updater.ScheduleSelfReplace
	}

	// Non-Windows platforms open the downloaded file in Finder/File Manager without quitting.
	if info != nil && !info.CanAutoInstall && a.installUpdateFunc == nil {
		return installFn(currentExe, downloaded, os.Getpid())
	}

	// Stop background workers and close SQLite cleanly before launching self-replace.
	a.stopReminderLoop()
	a.mu.Lock()
	tray := a.tray
	a.tray = nil
	a.closeApproved = true
	a.quitRequested = true
	storeErr := a.storeManager.Close()
	a.mu.Unlock()
	if tray != nil {
		tray.Stop()
	}
	if storeErr != nil {
		return fmt.Errorf("close database before update: %w", storeErr)
	}

	a.releaseSingleInstance()
	if err := installFn(currentExe, downloaded, os.Getpid()); err != nil {
		return err
	}
	if ctx != nil {
		runtime.Quit(ctx)
	}
	return nil
}

func (a *App) OpenReleaseURL(rawURL string) error {
	a.mu.Lock()
	client := a.updaterClient
	ctx := a.ctx
	a.mu.Unlock()

	target := strings.TrimSpace(rawURL)
	if target == "" {
		target = fmt.Sprintf("https://github.com/%s/releases/latest", updateRepo)
	}
	if client == nil {
		client = updater.NewClient(updateRepo, updateFeedURL)
	}
	if err := client.ValidateURL(target); err != nil {
		return err
	}
	if ctx == nil {
		return errors.New("application context is unavailable")
	}
	runtime.BrowserOpenURL(ctx, target)
	return nil
}
