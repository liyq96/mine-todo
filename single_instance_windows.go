//go:build windows

package main

import (
	"errors"
	"fmt"
	"sync"

	"golang.org/x/sys/windows"
)

const (
	singleInstanceUniqueID = "com.liyq96.mine-todo.single-instance.v1"
	asfwAny                = ^uintptr(0)
)

type singleInstanceGuard struct {
	mutex         windows.Handle
	activateEvent windows.Handle
	stopEvent     windows.Handle

	watchOnce   sync.Once
	releaseOnce sync.Once
	done        chan struct{}
}

func nativeSingleInstance() bool { return true }

// acquireSingleInstance enforces one running instance per Windows user session.
// When another instance is already running, it signals that instance to bring its
// window to the foreground and returns acquired=false so the caller can exit cleanly.
func acquireSingleInstance(id string) (*singleInstanceGuard, bool, error) {
	mutexName, err := windows.UTF16PtrFromString("Local\\" + id + ".Mutex")
	if err != nil {
		return nil, false, fmt.Errorf("encode mutex name: %w", err)
	}
	eventName, err := windows.UTF16PtrFromString("Local\\" + id + ".Activate")
	if err != nil {
		return nil, false, fmt.Errorf("encode event name: %w", err)
	}

	mutex, err := windows.CreateMutex(nil, false, mutexName)
	if errors.Is(err, windows.ERROR_ALREADY_EXISTS) {
		if mutex != 0 {
			_ = windows.CloseHandle(mutex)
		}
		signalRunningInstance(eventName)
		return nil, false, nil
	}
	if err != nil {
		return nil, false, fmt.Errorf("create single-instance mutex: %w", err)
	}

	activateEvent, err := windows.CreateEvent(nil, 0, 0, eventName)
	if err != nil {
		_ = windows.CloseHandle(mutex)
		return nil, false, fmt.Errorf("create activate event: %w", err)
	}
	stopEvent, err := windows.CreateEvent(nil, 1, 0, nil)
	if err != nil {
		_ = windows.CloseHandle(activateEvent)
		_ = windows.CloseHandle(mutex)
		return nil, false, fmt.Errorf("create stop event: %w", err)
	}

	return &singleInstanceGuard{
		mutex:         mutex,
		activateEvent: activateEvent,
		stopEvent:     stopEvent,
	}, true, nil
}

func signalRunningInstance(eventName *uint16) {
	_, _, _ = trayUser32.NewProc("AllowSetForegroundWindow").Call(asfwAny)
	ev, err := windows.OpenEvent(windows.EVENT_MODIFY_STATE, false, eventName)
	if err != nil || ev == 0 {
		return
	}
	_ = windows.SetEvent(ev)
	_ = windows.CloseHandle(ev)
}

func (g *singleInstanceGuard) Watch(onActivate func()) {
	if g == nil || onActivate == nil {
		return
	}
	g.watchOnce.Do(func() {
		g.done = make(chan struct{})
		handles := []windows.Handle{g.activateEvent, g.stopEvent}
		go func() {
			defer close(g.done)
			for {
				wait, err := windows.WaitForMultipleObjects(handles, false, windows.INFINITE)
				if err != nil {
					return
				}
				switch wait {
				case windows.WAIT_OBJECT_0:
					onActivate()
				default:
					return
				}
			}
		}()
	})
}

func (g *singleInstanceGuard) Release() {
	if g == nil {
		return
	}
	g.releaseOnce.Do(func() {
		if g.stopEvent != 0 {
			_ = windows.SetEvent(g.stopEvent)
		}
		if g.done != nil {
			<-g.done
		}
		if g.stopEvent != 0 {
			_ = windows.CloseHandle(g.stopEvent)
			g.stopEvent = 0
		}
		if g.activateEvent != 0 {
			_ = windows.CloseHandle(g.activateEvent)
			g.activateEvent = 0
		}
		if g.mutex != 0 {
			_ = windows.CloseHandle(g.mutex)
			g.mutex = 0
		}
	})
}
