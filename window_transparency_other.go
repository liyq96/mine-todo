//go:build !windows

package main

import "errors"

func windowTransparencySupported() bool { return false }

func setNativeWindowTransparency(value int) error {
	if value == 0 {
		return nil
	}
	return errors.New("window transparency is unavailable on this platform")
}
