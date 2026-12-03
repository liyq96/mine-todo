//go:build windows

package main

import (
	"context"
	"syscall"
	"unsafe"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

const (
	monitorDefaultToNearest = 2
	swpNoSize               = 0x0001
	swpNoZOrder             = 0x0004
	swpNoActivate           = 0x0010
)

type win32Rect struct {
	Left   int32
	Top    int32
	Right  int32
	Bottom int32
}

type win32MonitorInfo struct {
	CbSize    uint32
	RcMonitor win32Rect
	RcWork    win32Rect
	DwFlags   uint32
}

var boundsUser32 = syscall.NewLazyDLL("user32.dll")

// restoreNativeWindowPosition moves the Wails window using absolute virtual-screen
// coordinates and clamps it inside the nearest active monitor work area.
// This avoids Wails v2's SetPos bug on Windows where workRect.Left/Top is added a
// second time to coordinates returned by WindowGetPosition on extended monitors.
func restoreNativeWindowPosition(ctx context.Context, x, y int) {
	hwnd := findAppWindowHWND()
	if hwnd == 0 {
		runtime.WindowSetPosition(ctx, x, y)
		return
	}

	var cur win32Rect
	ok, _, _ := boundsUser32.NewProc("GetWindowRect").Call(hwnd, uintptr(unsafe.Pointer(&cur)))
	if ok == 0 {
		runtime.WindowSetPosition(ctx, x, y)
		return
	}
	winW := int(cur.Right - cur.Left)
	winH := int(cur.Bottom - cur.Top)

	target := win32Rect{
		Left:   int32(x),
		Top:    int32(y),
		Right:  int32(x + winW),
		Bottom: int32(y + winH),
	}
	monitor, _, _ := boundsUser32.NewProc("MonitorFromRect").Call(
		uintptr(unsafe.Pointer(&target)),
		monitorDefaultToNearest,
	)

	clampedX, clampedY := x, y
	if monitor != 0 {
		var mi win32MonitorInfo
		mi.CbSize = uint32(unsafe.Sizeof(mi))
		if ok, _, _ := boundsUser32.NewProc("GetMonitorInfoW").Call(monitor, uintptr(unsafe.Pointer(&mi))); ok != 0 {
			work := screenRect{
				Left:   int(mi.RcWork.Left),
				Top:    int(mi.RcWork.Top),
				Right:  int(mi.RcWork.Right),
				Bottom: int(mi.RcWork.Bottom),
			}
			clampedX, clampedY = clampWindowPosition(x, y, winW, winH, work)
		}
	}

	boundsUser32.NewProc("SetWindowPos").Call(
		hwnd,
		0,
		uintptr(clampedX),
		uintptr(clampedY),
		0,
		0,
		swpNoSize|swpNoZOrder|swpNoActivate,
	)
}

// ensureNativeWindowOnScreen clamps the window's current virtual-screen rectangle
// onto its nearest active monitor work area (useful after resizing across DPIs).
func ensureNativeWindowOnScreen(ctx context.Context) {
	hwnd := findAppWindowHWND()
	if hwnd == 0 {
		return
	}
	var cur win32Rect
	if ok, _, _ := boundsUser32.NewProc("GetWindowRect").Call(hwnd, uintptr(unsafe.Pointer(&cur))); ok == 0 {
		return
	}
	restoreNativeWindowPosition(ctx, int(cur.Left), int(cur.Top))
}
