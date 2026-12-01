package main

import (
	"fmt"
	"strings"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

type ReminderEvent struct {
	TodoID       string `json:"todoId"`
	Title        string `json:"title"`
	Summary      string `json:"summary"`
	ReminderAt   string `json:"reminderAt"`
	IsOverdue    bool   `json:"isOverdue"`
	DatabasePath string `json:"databasePath"`
}

func (a *App) startReminderLoop() {
	a.mu.Lock()
	if a.reminderStop != nil {
		a.mu.Unlock()
		return
	}
	stop := make(chan struct{})
	a.reminderStop = stop
	a.mu.Unlock()

	go func() {
		a.checkDueReminders(time.Now(), true)
		ticker := time.NewTicker(15 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-stop:
				return
			case now := <-ticker.C:
				a.checkDueReminders(now, false)
			}
		}
	}()
}

func (a *App) stopReminderLoop() {
	a.mu.Lock()
	stop := a.reminderStop
	a.reminderStop = nil
	a.mu.Unlock()
	if stop != nil {
		close(stop)
	}
}

func (a *App) GetPendingReminders() []ReminderEvent {
	a.mu.Lock()
	defer a.mu.Unlock()
	result := make([]ReminderEvent, len(a.pendingReminders))
	copy(result, a.pendingReminders)
	return result
}

func (a *App) DismissReminder(todoID string, reminderAt string) {
	a.mu.Lock()
	defer a.mu.Unlock()
	todoID = strings.TrimSpace(todoID)
	reminderAt = strings.TrimSpace(reminderAt)
	if todoID == "" {
		return
	}
	if reminderAt != "" {
		key := reminderDeliveryKey(a.configManager.Current().DBPath, todoID, reminderAt)
		a.reminded[key] = struct{}{}
	}
	a.removePendingReminderLocked(todoID)
}

func (a *App) removePendingReminderLocked(todoID string) {
	if len(a.pendingReminders) == 0 {
		return
	}
	next := a.pendingReminders[:0]
	for _, item := range a.pendingReminders {
		if item.TodoID != todoID {
			next = append(next, item)
		}
	}
	a.pendingReminders = next
}

func (a *App) checkDueReminders(now time.Time, startupBackfill bool) []ReminderEvent {
	a.mu.Lock()
	if a.storeManager == nil || a.configManager == nil {
		a.mu.Unlock()
		return nil
	}
	cfg := a.configManager.Current()
	todos, err := a.storeManager.ListTodos()
	ctx := a.ctx
	deliver := a.deliverReminder
	tray := a.tray
	a.mu.Unlock()
	if err != nil {
		return nil
	}

	triggered := make([]ReminderEvent, 0)
	for _, todo := range todos {
		if todo.ReminderAt == "" || todo.IsCompleted || todo.IsArchived || todo.IsTrashed {
			continue
		}
		dueAt, ok := parseReminderTime(todo.ReminderAt)
		if !ok || dueAt.After(now) {
			continue
		}
		key := reminderDeliveryKey(cfg.DBPath, todo.ID, todo.ReminderAt)

		a.mu.Lock()
		_, alreadySent := a.reminded[key]
		a.mu.Unlock()
		if alreadySent {
			continue
		}

		event := ReminderEvent{
			TodoID:       todo.ID,
			Title:        todo.Title,
			Summary:      todo.Summary,
			ReminderAt:   todo.ReminderAt,
			IsOverdue:    startupBackfill && now.Sub(dueAt) > 90*time.Second,
			DatabasePath: cfg.DBPath,
		}

		var sendErr error
		if deliver != nil {
			sendErr = deliver(event)
		} else {
			sendErr = deliverNativeReminder(event, cfg.Language, tray)
		}
		if sendErr != nil {
			continue
		}

		a.mu.Lock()
		a.reminded[key] = struct{}{}
		a.removePendingReminderLocked(event.TodoID)
		a.pendingReminders = append(a.pendingReminders, event)
		a.mu.Unlock()

		if ctx != nil {
			runtime.EventsEmit(ctx, "app:reminder-triggered", event)
		}
		triggered = append(triggered, event)
	}
	return triggered
}

func reminderDeliveryKey(dbPath, todoID, reminderAt string) string {
	return fmt.Sprintf("%s|%s|%s", dbPath, todoID, reminderAt)
}

func parseReminderTime(raw string) (time.Time, bool) {
	value := strings.TrimSpace(raw)
	if value == "" {
		return time.Time{}, false
	}
	layouts := []string{
		time.RFC3339Nano,
		time.RFC3339,
		"2006-01-02T15:04:05",
		"2006-01-02T15:04",
		"2006-01-02 15:04:05",
		"2006-01-02 15:04",
	}
	for _, layout := range layouts {
		if strings.Contains(layout, "Z") || layout == time.RFC3339 || layout == time.RFC3339Nano {
			if parsed, err := time.Parse(layout, value); err == nil {
				return parsed, true
			}
			continue
		}
		if parsed, err := time.ParseInLocation(layout, value, time.Local); err == nil {
			return parsed, true
		}
	}
	return time.Time{}, false
}
