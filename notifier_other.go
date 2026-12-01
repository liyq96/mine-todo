//go:build !windows

package main

func deliverNativeReminder(_ ReminderEvent, _ string, _ trayController) error {
	return nil
}
