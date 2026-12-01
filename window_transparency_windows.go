//go:build windows

package main

import (
	"errors"
	"fmt"
	"os"
	"syscall"
	"unsafe"
)

var transparencyUser32 = syscall.NewLazyDLL("user32.dll")

func windowTransparencySupported() bool { return true }

// Locate this process's Wails window, including hidden windows, without relying
// on its title or the foreground window (which can belong to another app).
func setNativeWindowTransparency(value int) error {
	findWindow := transparencyUser32.NewProc("FindWindowExW")
	getProcess := transparencyUser32.NewProc("GetWindowThreadProcessId")
	className, err := syscall.UTF16PtrFromString("wailsWindow")
	if err != nil {
		return fmt.Errorf("encode window class: %w", err)
	}
	var hwnd uintptr
	for {
		hwnd, _, _ = findWindow.Call(0, hwnd, uintptr(unsafe.Pointer(className)), 0)
		if hwnd == 0 {
			return errors.New("application window is unavailable")
		}
		var processID uint32
		getProcess.Call(hwnd, uintptr(unsafe.Pointer(&processID)))
		if processID == uint32(os.Getpid()) {
			break
		}
	}
	const layered = 0x80000 // WS_EX_LAYERED
	const alphaFlag = 2     // LWA_ALPHA
	index := ^uintptr(19)   // GWL_EXSTYLE = -20
	getStyle := transparencyUser32.NewProc("GetWindowLongW")
	setStyle := transparencyUser32.NewProc("SetWindowLongW")
	style, _, _ := getStyle.Call(hwnd, index)
	if value == 0 {
		if style&layered != 0 {
			setStyle.Call(hwnd, index, style&^layered)
			updated, _, _ := getStyle.Call(hwnd, index)
			if updated&layered != 0 {
				return errors.New("restore opaque window failed")
			}
		}
		return nil
	}
	if style&layered == 0 {
		setStyle.Call(hwnd, index, style|layered)
		updated, _, _ := getStyle.Call(hwnd, index)
		if updated&layered == 0 {
			return errors.New("enable window transparency failed")
		}
	}
	alpha := uintptr(((100-value)*255 + 50) / 100)
	ok, _, callErr := transparencyUser32.NewProc("SetLayeredWindowAttributes").Call(hwnd, 0, alpha, alphaFlag)
	if ok == 0 {
		if style&layered == 0 {
			setStyle.Call(hwnd, index, style)
		}
		return fmt.Errorf("set window transparency: %w", callErr)
	}
	return nil
}
