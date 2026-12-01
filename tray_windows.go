//go:build windows

package main

import (
	_ "embed"
	"errors"
	"os"
	"runtime"
	"sync"
	"syscall"
	"unsafe"
)

//go:embed build/windows/icon.ico
var trayIconICO []byte

var (
	trayUser32   = syscall.NewLazyDLL("user32.dll")
	trayShell32  = syscall.NewLazyDLL("shell32.dll")
	trayKernel32 = syscall.NewLazyDLL("kernel32.dll")
)

const (
	wmDestroy       = 0x0002
	wmClose         = 0x0010
	wmNull          = 0x0000
	wmCommand       = 0x0111
	wmHotkey        = 0x0312
	wmLButtonUp     = 0x0202
	wmLButtonDblClk = 0x0203
	wmRButtonUp     = 0x0205
	wmContextMenu   = 0x007B
	wmAppTray       = 0x8001

	nimAdd    = 0x00000000
	nimModify = 0x00000001
	nimDelete = 0x00000002

	nifMessage = 0x00000001
	nifIcon    = 0x00000002
	nifTip     = 0x00000004
	nifInfo    = 0x00000010

	niifInfo = 0x00000001

	modAlt      = 0x0001
	modControl  = 0x0002
	modShift    = 0x0004
	modNoRepeat = 0x4000

	menuToggleID = 1001
	menuQuitID   = 1002
	hotkeyID     = 1

	mfString       = 0x00000000
	mfSeparator    = 0x00000800
	tpmBottomAlign = 0x0020
	tpmLeftAlign   = 0x0000
	swRestore      = 9
)

type winPoint struct {
	X, Y int32
}

type winMsg struct {
	Hwnd    uintptr
	Message uint32
	WParam  uintptr
	LParam  uintptr
	Time    uint32
	Pt      winPoint
}

type winWndClassEx struct {
	Size       uint32
	Style      uint32
	WndProc    uintptr
	ClsExtra   int32
	WndExtra   int32
	Instance   uintptr
	Icon       uintptr
	Cursor     uintptr
	Background uintptr
	MenuName   *uint16
	ClassName  *uint16
	IconSm     uintptr
}

type winNotifyIconData struct {
	Size            uint32
	Hwnd            uintptr
	ID              uint32
	Flags           uint32
	CallbackMessage uint32
	Icon            uintptr
	Tip             [128]uint16
	State           uint32
	StateMask       uint32
	Info            [256]uint16
	TimeoutOrVer    uint32
	InfoTitle       [64]uint16
	InfoFlags       uint32
	GuidItem        [16]byte
	BalloonIcon     uintptr
}

type windowsTray struct {
	app          *App
	hwnd         uintptr
	icon         uintptr
	hotkeyLabel  string
	hotkeyActive bool
	mu           sync.Mutex
	stopped      bool
	done         chan struct{}
}

var (
	activeTrayMu sync.Mutex
	activeTray   *windowsTray
)

func traySupported() bool { return true }

func defaultGlobalHotkeyLabel() string { return "Alt+Shift+M" }

func startNativeTray(app *App) (trayController, error) {
	t := &windowsTray{
		app:  app,
		done: make(chan struct{}),
	}
	ready := make(chan error, 1)

	go t.runLoop(ready)

	if err := <-ready; err != nil {
		return nil, err
	}
	return t, nil
}

func (t *windowsTray) ActiveHotkey() string {
	t.mu.Lock()
	defer t.mu.Unlock()
	return t.hotkeyLabel
}

func (t *windowsTray) Stop() {
	t.mu.Lock()
	if t.stopped {
		t.mu.Unlock()
		return
	}
	t.stopped = true
	hwnd := t.hwnd
	t.mu.Unlock()

	if hwnd != 0 {
		trayUser32.NewProc("PostMessageW").Call(hwnd, wmClose, 0, 0)
	}
	<-t.done
}

func (t *windowsTray) ShowBalloon(title, body string) error {
	t.mu.Lock()
	hwnd := t.hwnd
	icon := t.icon
	stopped := t.stopped
	t.mu.Unlock()
	if stopped || hwnd == 0 {
		return errors.New("tray is unavailable")
	}

	var nid winNotifyIconData
	nid.Size = uint32(unsafe.Sizeof(nid))
	nid.Hwnd = hwnd
	nid.ID = 1
	nid.Flags = nifInfo | nifIcon
	nid.Icon = icon
	nid.InfoFlags = niifInfo
	copyUTF16(nid.InfoTitle[:], title)
	copyUTF16(nid.Info[:], body)
	ok, _, _ := trayShell32.NewProc("Shell_NotifyIconW").Call(nimModify, uintptr(unsafe.Pointer(&nid)))
	if ok == 0 {
		return errors.New("show tray notification failed")
	}
	return nil
}

func (t *windowsTray) runLoop(ready chan<- error) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	defer close(t.done)

	hInst, _, _ := trayKernel32.NewProc("GetModuleHandleW").Call(0)
	className, err := syscall.UTF16PtrFromString("MineTodoTrayWindowClass")
	if err != nil {
		ready <- err
		return
	}

	activeTrayMu.Lock()
	activeTray = t
	activeTrayMu.Unlock()
	defer func() {
		activeTrayMu.Lock()
		if activeTray == t {
			activeTray = nil
		}
		activeTrayMu.Unlock()
	}()

	wndClass := winWndClassEx{
		Size:      uint32(unsafe.Sizeof(winWndClassEx{})),
		WndProc:   syscall.NewCallback(trayWndProc),
		Instance:  hInst,
		ClassName: className,
	}
	trayUser32.NewProc("RegisterClassExW").Call(uintptr(unsafe.Pointer(&wndClass)))

	hwnd, _, callErr := trayUser32.NewProc("CreateWindowExW").Call(
		0,
		uintptr(unsafe.Pointer(className)),
		uintptr(unsafe.Pointer(className)),
		0, 0, 0, 0, 0, 0, 0, hInst, 0,
	)
	if hwnd == 0 {
		ready <- callErr
		return
	}

	icon := loadEmbeddedTrayIcon(trayIconICO)
	if icon == 0 {
		icon, _, _ = trayUser32.NewProc("LoadIconW").Call(0, 32512) // IDI_APPLICATION
	}

	var nid winNotifyIconData
	nid.Size = uint32(unsafe.Sizeof(nid))
	nid.Hwnd = hwnd
	nid.ID = 1
	nid.Flags = nifMessage | nifIcon | nifTip
	nid.CallbackMessage = wmAppTray
	nid.Icon = icon
	copyUTF16(nid.Tip[:], "Mine ToDo")
	trayShell32.NewProc("Shell_NotifyIconW").Call(nimAdd, uintptr(unsafe.Pointer(&nid)))

	hotkeyLabel := ""
	hotkeyActive := false
	registerHotKey := trayUser32.NewProc("RegisterHotKey")
	if ok, _, _ := registerHotKey.Call(hwnd, hotkeyID, modAlt|modShift|modNoRepeat, uintptr('M')); ok != 0 {
		hotkeyLabel = "Alt+Shift+M"
		hotkeyActive = true
	} else if ok, _, _ := registerHotKey.Call(hwnd, hotkeyID, modControl|modAlt|modNoRepeat, uintptr('M')); ok != 0 {
		hotkeyLabel = "Ctrl+Alt+M"
		hotkeyActive = true
	}

	t.mu.Lock()
	t.hwnd = hwnd
	t.icon = icon
	t.hotkeyLabel = hotkeyLabel
	t.hotkeyActive = hotkeyActive
	t.mu.Unlock()

	ready <- nil

	getMessage := trayUser32.NewProc("GetMessageW")
	translateMessage := trayUser32.NewProc("TranslateMessage")
	dispatchMessage := trayUser32.NewProc("DispatchMessageW")
	var msg winMsg
	for {
		ret, _, _ := getMessage.Call(uintptr(unsafe.Pointer(&msg)), 0, 0, 0)
		if int32(ret) <= 0 {
			break
		}
		translateMessage.Call(uintptr(unsafe.Pointer(&msg)))
		dispatchMessage.Call(uintptr(unsafe.Pointer(&msg)))
	}

	if hotkeyActive {
		trayUser32.NewProc("UnregisterHotKey").Call(hwnd, hotkeyID)
	}
	trayShell32.NewProc("Shell_NotifyIconW").Call(nimDelete, uintptr(unsafe.Pointer(&nid)))
	if icon != 0 {
		trayUser32.NewProc("DestroyIcon").Call(icon)
	}
}

func trayWndProc(hwnd uintptr, msg uint32, wParam, lParam uintptr) uintptr {
	activeTrayMu.Lock()
	t := activeTray
	activeTrayMu.Unlock()

	switch msg {
	case wmClose:
		trayUser32.NewProc("DestroyWindow").Call(hwnd)
		return 0
	case wmDestroy:
		trayUser32.NewProc("PostQuitMessage").Call(0)
		return 0
	case wmHotkey:
		if t != nil && wParam == hotkeyID {
			go func() { _ = t.app.ToggleSummonWindow() }()
		}
		return 0
	case wmAppTray:
		event := uint32(lParam & 0xffff)
		switch event {
		case wmLButtonUp, wmLButtonDblClk:
			if t != nil {
				go func() { _ = t.app.SummonWindow() }()
			}
		case wmRButtonUp, wmContextMenu:
			if t != nil {
				t.showContextMenu(hwnd)
			}
		}
		return 0
	case wmCommand:
		if t != nil {
			switch uint32(wParam & 0xffff) {
			case menuToggleID:
				go func() { _ = t.app.ToggleSummonWindow() }()
			case menuQuitID:
				go t.app.RequestQuit()
			}
		}
		return 0
	}
	ret, _, _ := trayUser32.NewProc("DefWindowProcW").Call(hwnd, uintptr(msg), wParam, lParam)
	return ret
}

func (t *windowsTray) showContextMenu(hwnd uintptr) {
	menu, _, _ := trayUser32.NewProc("CreatePopupMenu").Call()
	if menu == 0 {
		return
	}
	defer trayUser32.NewProc("DestroyMenu").Call(menu)

	isEnglish := t.app.configManager.Current().Language == "en-US"
	toggleLabel := "显示 / 隐藏窗口"
	quitLabel := "退出 Mine ToDo"
	if isEnglish {
		toggleLabel = "Show / Hide Window"
		quitLabel = "Quit Mine ToDo"
	}

	appendMenu := trayUser32.NewProc("AppendMenuW")
	if ptr, err := syscall.UTF16PtrFromString(toggleLabel); err == nil {
		appendMenu.Call(menu, mfString, menuToggleID, uintptr(unsafe.Pointer(ptr)))
	}
	appendMenu.Call(menu, mfSeparator, 0, 0)
	if ptr, err := syscall.UTF16PtrFromString(quitLabel); err == nil {
		appendMenu.Call(menu, mfString, menuQuitID, uintptr(unsafe.Pointer(ptr)))
	}

	var pt winPoint
	trayUser32.NewProc("GetCursorPos").Call(uintptr(unsafe.Pointer(&pt)))
	trayUser32.NewProc("SetForegroundWindow").Call(hwnd)
	trayUser32.NewProc("TrackPopupMenu").Call(
		menu,
		tpmLeftAlign|tpmBottomAlign,
		uintptr(pt.X),
		uintptr(pt.Y),
		0,
		hwnd,
		0,
	)
	trayUser32.NewProc("PostMessageW").Call(hwnd, wmNull, 0, 0)
}

func loadEmbeddedTrayIcon(icoBytes []byte) uintptr {
	if len(icoBytes) < 22 {
		return 0
	}
	// Parse ICO header and find the best 16x16/32x32 entry.
	count := int(icoBytes[4]) | int(icoBytes[5])<<8
	if count <= 0 || len(icoBytes) < 6+count*16 {
		return 0
	}
	bestOffset := 0
	bestSize := 0
	for i := 0; i < count; i++ {
		entry := icoBytes[6+i*16 : 6+(i+1)*16]
		width := int(entry[0])
		if width == 0 {
			width = 256
		}
		size := int(entry[8]) | int(entry[9])<<8 | int(entry[10])<<16 | int(entry[11])<<24
		offset := int(entry[12]) | int(entry[13])<<8 | int(entry[14])<<16 | int(entry[15])<<24
		if offset <= 0 || size <= 0 || offset+size > len(icoBytes) {
			continue
		}
		if bestSize == 0 || width == 32 || width == 16 {
			bestOffset = offset
			bestSize = size
			if width == 32 {
				break
			}
		}
	}
	if bestSize == 0 {
		return 0
	}
	icon, _, _ := trayUser32.NewProc("CreateIconFromResourceEx").Call(
		uintptr(unsafe.Pointer(&icoBytes[bestOffset])),
		uintptr(bestSize),
		1,          // fIcon = TRUE
		0x00030000, // dwVer
		32,
		32,
		0,
	)
	return icon
}

func copyUTF16(dst []uint16, text string) {
	encoded, err := syscall.UTF16FromString(text)
	if err != nil {
		return
	}
	limit := min(len(dst)-1, len(encoded))
	copy(dst[:limit], encoded[:limit])
	dst[limit] = 0
}

func findAppWindowHWND() uintptr {
	findWindow := trayUser32.NewProc("FindWindowExW")
	getProcess := trayUser32.NewProc("GetWindowThreadProcessId")
	className, err := syscall.UTF16PtrFromString("wailsWindow")
	if err != nil {
		return 0
	}
	pid := uint32(os.Getpid())
	var hwnd uintptr
	for {
		hwnd, _, _ = findWindow.Call(0, hwnd, uintptr(unsafe.Pointer(className)), 0)
		if hwnd == 0 {
			return 0
		}
		var processID uint32
		getProcess.Call(hwnd, uintptr(unsafe.Pointer(&processID)))
		if processID == pid {
			return hwnd
		}
	}
}

func isNativeWindowVisibleAndForeground() bool {
	hwnd := findAppWindowHWND()
	if hwnd == 0 {
		return false
	}
	visible, _, _ := trayUser32.NewProc("IsWindowVisible").Call(hwnd)
	if visible == 0 {
		return false
	}
	iconic, _, _ := trayUser32.NewProc("IsIconic").Call(hwnd)
	if iconic != 0 {
		return false
	}
	fg, _, _ := trayUser32.NewProc("GetForegroundWindow").Call()
	return fg == hwnd
}

func bringNativeWindowToFront() {
	hwnd := findAppWindowHWND()
	if hwnd == 0 {
		return
	}
	iconic, _, _ := trayUser32.NewProc("IsIconic").Call(hwnd)
	if iconic != 0 {
		trayUser32.NewProc("ShowWindow").Call(hwnd, swRestore)
	}
	fg, _, _ := trayUser32.NewProc("GetForegroundWindow").Call()
	getThread := trayUser32.NewProc("GetWindowThreadProcessId")
	fgThread, _, _ := getThread.Call(fg, 0)
	curThread, _, _ := trayKernel32.NewProc("GetCurrentThreadId").Call()
	attached := false
	if fgThread != 0 && fgThread != curThread {
		ok, _, _ := trayUser32.NewProc("AttachThreadInput").Call(fgThread, curThread, 1)
		attached = ok != 0
	}
	trayUser32.NewProc("BringWindowToTop").Call(hwnd)
	trayUser32.NewProc("SetForegroundWindow").Call(hwnd)
	if attached {
		trayUser32.NewProc("AttachThreadInput").Call(fgThread, curThread, 0)
	}
}
