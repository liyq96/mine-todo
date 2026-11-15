//go:build windows && nativeui

package main

import (
	"context"
	"fmt"
	"os"
	"sync"
	"syscall"
	"testing"
	"time"
	"unsafe"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// Opt-in native regression: a hidden window and isolated APPDATA, never user data.
// Build the frontend first, then run with -tags 'desktop,production,nativeui'.
func TestNativeDesktopMode(t *testing.T) {
	base := os.Getenv("MINE_TODO_NATIVE_TEST_DIR")
	if base == "" {
		t.Skip("set MINE_TODO_NATIVE_TEST_DIR to an isolated artifact directory")
	}
	root, err := os.MkdirTemp(base, "native-desktop-")
	if err != nil {
		t.Fatal(err)
	}
	t.Setenv("APPDATA", root)
	app, err := NewApp()
	if err != nil {
		t.Fatal(err)
	}
	title := fmt.Sprintf("Mine ToDo desktop regression %d", os.Getpid())
	windowTitle, err := syscall.UTF16PtrFromString(title)
	if err != nil {
		t.Fatal(err)
	}
	user32 := syscall.NewLazyDLL("user32.dll")
	findWindow := user32.NewProc("FindWindowW")
	getWindowLong := user32.NewProc("GetWindowLongW")
	type windowProbe struct {
		width, height int
		topmost       bool
		alpha         byte
	}
	var mu sync.Mutex
	probes := map[string]windowProbe{}
	var probeError error
	done := make(chan struct{})
	err = wails.Run(&options.App{
		Title: title, Width: 1080, Height: 780, MinWidth: 1080, MinHeight: 720, StartHidden: true,
		AssetServer: &assetserver.Options{Assets: assets}, Bind: []interface{}{app},
		OnShutdown: app.shutdown,
		OnStartup: func(ctx context.Context) {
			app.startup(ctx)
			runtime.EventsOn(ctx, "native:desktop-probe", func(args ...interface{}) {
				if len(args) != 1 {
					return
				}
				stage, _ := args[0].(string)
				width, height := runtime.WindowGetSize(ctx)
				hwnd, _, _ := findWindow.Call(0, uintptr(unsafe.Pointer(windowTitle)))
				style, _, _ := getWindowLong.Call(hwnd, ^uintptr(19)) // GWL_EXSTYLE = -20
				alpha := byte(255)
				if style&0x80000 != 0 {
					var flags uint32
					ok, _, err := user32.NewProc("GetLayeredWindowAttributes").Call(hwnd, 0, uintptr(unsafe.Pointer(&alpha)), uintptr(unsafe.Pointer(&flags)))
					if ok == 0 || flags&2 == 0 {
						mu.Lock()
						probeError = fmt.Errorf("read native opacity: %v", err)
						mu.Unlock()
					}
				}
				mu.Lock()
				probes[stage] = windowProbe{width, height, style&0x8 != 0, alpha} // WS_EX_TOPMOST
				mu.Unlock()
				runtime.EventsEmit(ctx, "native:desktop-ack")
			})
			runtime.EventsOn(ctx, "native:desktop-error", func(args ...interface{}) {
				mu.Lock()
				probeError = fmt.Errorf("native desktop probe: %v", args)
				mu.Unlock()
			})
			go func() {
				deadline := time.NewTimer(40 * time.Second)
				defer deadline.Stop()
				for {
					app.mu.Lock()
					ready := app.frontendReady
					app.mu.Unlock()
					if ready {
						break
					}
					select {
					case <-done:
						return
					case <-deadline.C:
						runtime.Quit(ctx)
						return
					case <-time.After(25 * time.Millisecond):
					}
				}
				runtime.WindowExecJS(ctx, `(async () => {
  const wait = async (get) => { for (let i=0;i<150;i++) { const result=get(); if(result) return result; await new Promise(r=>setTimeout(r,20)); } throw Error('element timeout'); };
  const report = stage => new Promise(resolve => { window.runtime.EventsOnce('native:desktop-ack',resolve); window.runtime.EventsEmit('native:desktop-probe',stage); });
  await report('before');
  (await wait(() => document.querySelector('.desktop-entry'))).click();
  await wait(() => document.querySelector('.desktop-workspace'));
  await report('entered');
  await window.go.main.App.SetDesktopTransparency(50);
  await window.go.main.App.SaveDesktopTransparency(50);
  await report('transparent');
  const pin = () => document.querySelector('.desktop-toolbar button[aria-pressed]');
  pin().click();
  await wait(() => pin().getAttribute('aria-pressed') === 'true');
  await report('pinned');
  pin().click();
  await wait(() => pin().getAttribute('aria-pressed') === 'false');
  await report('unpinned');
  pin().click();
  await wait(() => pin().getAttribute('aria-pressed') === 'true');
  document.querySelector('.desktop-toolbar__actions button:last-child').click();
  await wait(() => document.querySelector('.sidebar'));
  await report('restored');
  document.querySelector('.desktop-entry').click();
  await wait(() => document.querySelector('.desktop-workspace'));
  await report('reentered');
})().catch(error => window.runtime.EventsEmit('native:desktop-error',String(error))).finally(() => window.go.main.App.ConfirmClose());`)
				select {
				case <-done:
				case <-time.After(25 * time.Second):
					runtime.Quit(ctx)
				}
			}()
		},
	})
	close(done)
	if err != nil {
		t.Fatal(err)
	}
	mu.Lock()
	defer mu.Unlock()
	if probeError != nil {
		t.Fatal(probeError)
	}
	for _, stage := range []string{"before", "entered", "transparent", "pinned", "unpinned", "restored", "reentered"} {
		if _, ok := probes[stage]; !ok {
			t.Fatalf("missing %s probe: %v", stage, probes)
		}
	}
	if entered := probes["entered"]; entered.width != 360 || entered.height != 760 {
		t.Fatalf("desktop size: %+v", entered)
	}
	if !probes["pinned"].topmost || probes["unpinned"].topmost || probes["restored"].topmost {
		t.Fatalf("incorrect topmost state: %v", probes)
	}
	if probes["restored"] != probes["before"] {
		t.Fatalf("window not restored: %v", probes)
	}
	if probes["transparent"].alpha != 128 || probes["reentered"].alpha != 128 || probes["restored"].alpha != 255 {
		t.Fatalf("incorrect native opacity: %v", probes)
	}
	if app.configManager.Current().DesktopTransparency != 50 {
		t.Fatal("native setting was not persisted")
	}
	t.Logf("native window states: %v", probes)
}
