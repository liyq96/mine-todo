//go:build !windows

package main

func traySupported() bool { return false }

func defaultGlobalHotkeyLabel() string { return "" }

func startNativeTray(_ *App) (trayController, error) { return nil, nil }

func isNativeWindowVisibleAndForeground() bool { return false }

func bringNativeWindowToFront() {}
