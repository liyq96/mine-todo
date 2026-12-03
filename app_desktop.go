package main

import (
	"context"
	"errors"
	"fmt"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

const desktopMinWidth = 360

// SetDesktopMode switches the existing window so both layouts share one workspace.
func (a *App) SetDesktopMode(enabled bool) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.ctx == nil {
		return errors.New("application context is unavailable")
	}
	if a.desktopMode == enabled {
		return nil
	}
	ctx := a.ctx
	if enabled {
		width, height := runtime.WindowGetSize(ctx)
		x, y := runtime.WindowGetPosition(ctx)
		a.windowBeforeDesktop = windowBounds{width, height, x, y, runtime.WindowIsMaximised(ctx), runtime.WindowIsFullscreen(ctx)}
		if a.windowBeforeDesktop.fullscreen {
			runtime.WindowUnfullscreen(ctx)
		}
		if a.windowBeforeDesktop.maximised {
			runtime.WindowUnmaximise(ctx)
		}
		runtime.WindowSetMinSize(ctx, desktopMinWidth, 560)
		runtime.WindowSetSize(ctx, desktopMinWidth, 760)
		ensureNativeWindowOnScreen(ctx)
		if err := a.setWindowTransparency(a.configManager.Current().DesktopTransparency); err != nil {
			a.restoreWorkspaceWindow(ctx)
			return err
		}
	} else {
		if err := a.setWindowTransparency(0); err != nil {
			return err
		}
		a.desktopAlwaysOnTop = false
		a.restoreWorkspaceWindow(ctx)
	}
	a.desktopMode = enabled
	return nil
}

func (a *App) restoreWorkspaceWindow(ctx context.Context) {
	bounds := a.windowBeforeDesktop
	if runtime.WindowIsFullscreen(ctx) {
		runtime.WindowUnfullscreen(ctx)
	}
	if runtime.WindowIsMaximised(ctx) {
		runtime.WindowUnmaximise(ctx)
	}
	runtime.WindowSetAlwaysOnTop(ctx, false)
	runtime.WindowSetMinSize(ctx, 1080, 720)
	runtime.WindowSetSize(ctx, max(1080, bounds.width), max(720, bounds.height))
	restoreNativeWindowPosition(ctx, bounds.x, bounds.y)
	if bounds.maximised {
		runtime.WindowMaximise(ctx)
	}
	if bounds.fullscreen {
		runtime.WindowFullscreen(ctx)
	}
}

func (a *App) setWindowTransparency(value int) error {
	if a.applyWindowTransparency != nil {
		return a.applyWindowTransparency(value)
	}
	return setNativeWindowTransparency(value)
}

func (a *App) SetDesktopTransparency(value int) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	if value < 0 || value > 80 {
		return errors.New("desktop transparency must be between 0 and 80")
	}
	if a.ctx == nil {
		return errors.New("application context is unavailable")
	}
	if !a.desktopMode {
		return errors.New("desktop mode is required")
	}
	return a.setWindowTransparency(value)
}

func (a *App) SaveDesktopTransparency(value int) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	if value < 0 || value > 80 {
		return errors.New("desktop transparency must be between 0 and 80")
	}
	if a.ctx == nil {
		return errors.New("application context is unavailable")
	}
	if !a.desktopMode {
		return errors.New("desktop mode is required")
	}
	if err := a.setWindowTransparency(value); err != nil {
		return err
	}
	if err := a.configManager.UpdateDesktopTransparency(value); err != nil {
		return fmt.Errorf("save desktop transparency: %w", err)
	}
	return nil
}

func (a *App) SetWindowAlwaysOnTop(enabled bool) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.ctx == nil {
		return errors.New("application context is unavailable")
	}
	if !a.desktopMode {
		return errors.New("desktop mode is required")
	}
	a.desktopAlwaysOnTop = enabled
	if a.windowAlwaysOnTopFunc != nil {
		a.windowAlwaysOnTopFunc(a.ctx, enabled)
	} else {
		runtime.WindowSetAlwaysOnTop(a.ctx, enabled)
	}
	return nil
}

// SummonWindow restores and focuses the window while strictly preserving its current mode
// (full workspace or desktop mini-window).
func (a *App) SummonWindow() error {
	a.mu.Lock()
	ctx := a.ctx
	isDesktop := a.desktopMode
	alwaysOnTop := a.desktopAlwaysOnTop
	transparency := a.configManager.Current().DesktopTransparency
	showFn := a.windowShowFunc
	onTopFn := a.windowAlwaysOnTopFunc
	bringFn := a.windowBringToFrontFunc
	a.windowHidden = false
	a.mu.Unlock()

	if ctx == nil {
		return errors.New("application context is unavailable")
	}

	if showFn != nil {
		showFn(ctx)
	} else {
		runtime.WindowShow(ctx)
		runtime.WindowUnminimise(ctx)
	}

	if isDesktop {
		if onTopFn != nil {
			onTopFn(ctx, alwaysOnTop)
		} else {
			runtime.WindowSetAlwaysOnTop(ctx, alwaysOnTop)
		}
		_ = a.setWindowTransparency(transparency)
	} else {
		if onTopFn != nil {
			onTopFn(ctx, false)
		} else {
			runtime.WindowSetAlwaysOnTop(ctx, false)
		}
		_ = a.setWindowTransparency(0)
	}

	if bringFn != nil {
		bringFn()
	} else {
		bringNativeWindowToFront()
	}
	return nil
}

// ToggleSummonWindow hides the window when it is already visible and focused,
// otherwise summons it in its current mode.
func (a *App) ToggleSummonWindow() error {
	a.mu.Lock()
	hidden := a.windowHidden
	isForegroundFn := a.windowIsForegroundFunc
	a.mu.Unlock()

	isForeground := false
	if !hidden {
		if isForegroundFn != nil {
			isForeground = isForegroundFn()
		} else {
			isForeground = isNativeWindowVisibleAndForeground()
		}
	}
	if !hidden && isForeground {
		return a.ConfirmHideToTray()
	}
	return a.SummonWindow()
}
