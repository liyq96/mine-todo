//go:build windows

package main

import (
	"fmt"
	"sync"

	toast "git.sr.ht/~jackmordaunt/go-toast/v2"
)

var initToastOnce sync.Once

func deliverNativeReminder(event ReminderEvent, language string, tray trayController) error {
	initToastOnce.Do(func() {
		_ = toast.SetAppData(toast.AppData{AppID: "Mine ToDo"})
	})

	title := fmt.Sprintf("待办提醒：%s", event.Title)
	if event.IsOverdue {
		title = fmt.Sprintf("逾期提醒：%s", event.Title)
	}
	if language == "en-US" {
		title = fmt.Sprintf("Todo reminder: %s", event.Title)
		if event.IsOverdue {
			title = fmt.Sprintf("Overdue reminder: %s", event.Title)
		}
	}

	body := event.Summary
	if body == "" {
		body = event.Title
	}

	notification := toast.Notification{
		AppID: "Mine ToDo",
		Title: title,
		Body:  body,
		Audio: toast.Default,
	}
	if err := notification.Push(); err != nil {
		if tray != nil {
			return tray.ShowBalloon(title, body)
		}
		return err
	}
	return nil
}
