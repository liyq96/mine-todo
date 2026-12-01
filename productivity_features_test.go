package main

import (
	"context"
	"errors"
	"testing"
	"time"

	"mine-todo/internal/store"
)

type stubTray struct {
	hotkey string
}

func (s *stubTray) Stop()                         {}
func (s *stubTray) ActiveHotkey() string          { return s.hotkey }
func (s *stubTray) ShowBalloon(_, _ string) error { return nil }

func TestReorderGroupsAndTodosAndCrossGroupMove(t *testing.T) {
	app := newTestApp(t)

	groupA, err := app.CreateGroup(store.CreateGroupInput{Name: "工作"})
	if err != nil {
		t.Fatal(err)
	}
	groupB, err := app.CreateGroup(store.CreateGroupInput{Name: "生活"})
	if err != nil {
		t.Fatal(err)
	}

	reorderedGroups, err := app.ReorderGroups(store.ReorderGroupsInput{IDs: []string{groupB.ID, groupA.ID}})
	if err != nil {
		t.Fatal(err)
	}
	if len(reorderedGroups) != 3 || reorderedGroups[0].ID != "default" || reorderedGroups[1].ID != groupB.ID || reorderedGroups[2].ID != groupA.ID {
		t.Fatalf("unexpected group order: %+v", reorderedGroups)
	}

	todo1, err := app.CreateTodo(store.CreateTodoInput{GroupID: groupA.ID, Title: "第一项"})
	if err != nil {
		t.Fatal(err)
	}
	todo2, err := app.CreateTodo(store.CreateTodoInput{GroupID: groupA.ID, Title: "第二项"})
	if err != nil {
		t.Fatal(err)
	}

	// Reorder within groupA (todo1 before todo2)
	reorderedTodos, err := app.ReorderTodos(store.ReorderTodosInput{GroupID: groupA.ID, IDs: []string{todo1.ID, todo2.ID}})
	if err != nil {
		t.Fatal(err)
	}
	if len(reorderedTodos) != 2 || reorderedTodos[0].ID != todo1.ID || reorderedTodos[1].ID != todo2.ID {
		t.Fatalf("unexpected todo order: %+v", reorderedTodos)
	}

	// Move todo2 into groupB via ReorderTodos
	movedTodos, err := app.ReorderTodos(store.ReorderTodosInput{GroupID: groupB.ID, IDs: []string{todo2.ID}})
	if err != nil {
		t.Fatal(err)
	}
	var moved *store.Todo
	for i := range movedTodos {
		if movedTodos[i].ID == todo2.ID {
			moved = &movedTodos[i]
			break
		}
	}
	if moved == nil || moved.GroupID != groupB.ID {
		t.Fatalf("expected todo2 moved to groupB, got %+v", moved)
	}
}

func TestSummonWindowPreservesCurrentMode(t *testing.T) {
	app := newTestApp(t)
	app.ctx = context.Background()
	app.tray = &stubTray{hotkey: "Alt+Shift+M"}

	var shows, hides, brings int
	var lastOnTop bool
	var lastAlpha int
	isForeground := false

	app.windowShowFunc = func(context.Context) { shows++ }
	app.windowHideFunc = func(context.Context) { hides++ }
	app.windowAlwaysOnTopFunc = func(_ context.Context, onTop bool) { lastOnTop = onTop }
	app.applyWindowTransparency = func(v int) error { lastAlpha = v; return nil }
	app.windowBringToFrontFunc = func() { brings++ }
	app.windowIsForegroundFunc = func() bool { return isForeground }

	// 1. Hide while in normal workspace mode, then summon -> remains normal workspace mode
	if err := app.ConfirmHideToTray(); err != nil {
		t.Fatal(err)
	}
	if !app.windowHidden || hides != 1 {
		t.Fatalf("expected window hidden, hidden=%v hides=%d", app.windowHidden, hides)
	}
	if err := app.ToggleSummonWindow(); err != nil {
		t.Fatal(err)
	}
	if app.desktopMode || lastOnTop || lastAlpha != 0 || shows != 1 || brings != 1 {
		t.Fatalf("normal mode summon mismatch: desktop=%v onTop=%v alpha=%d shows=%d brings=%d", app.desktopMode, lastOnTop, lastAlpha, shows, brings)
	}

	// 2. Switch to desktop mode with always-on-top + transparency, hide, then summon -> preserves desktop mode state
	app.desktopMode = true
	if err := app.SaveDesktopTransparency(45); err != nil {
		t.Fatal(err)
	}
	if err := app.SetWindowAlwaysOnTop(true); err != nil {
		t.Fatal(err)
	}
	isForeground = true
	if err := app.ToggleSummonWindow(); err != nil {
		t.Fatal(err)
	}
	if !app.windowHidden || hides != 2 {
		t.Fatalf("expected foreground toggle to hide, hidden=%v hides=%d", app.windowHidden, hides)
	}

	// Reset trackers to verify summon re-applies desktop mode attributes without flipping desktopMode
	lastOnTop = false
	lastAlpha = 0
	isForeground = false
	if err := app.ToggleSummonWindow(); err != nil {
		t.Fatal(err)
	}
	if !app.desktopMode || !lastOnTop || lastAlpha != 45 || shows != 2 || brings != 2 {
		t.Fatalf("desktop mode summon mismatch: desktop=%v onTop=%v alpha=%d shows=%d brings=%d", app.desktopMode, lastOnTop, lastAlpha, shows, brings)
	}

	// 3. Updating minimizeToTray persists to config
	bootstrap, err := app.UpdateMinimizeToTray(false)
	if err != nil {
		t.Fatal(err)
	}
	if bootstrap.Config.MinimizeToTray {
		t.Fatal("expected minimizeToTray to be false")
	}
}

func TestReminderEngineBackfillSnoozeAndDedup(t *testing.T) {
	app := newTestApp(t)
	dbPath := app.configManager.Current().DBPath

	pastTime := time.Now().Add(-10 * time.Minute).Format("2006-01-02T15:04")
	todo, err := app.CreateTodo(store.CreateTodoInput{
		Title:      "提交周报",
		Summary:    "整理本周进度",
		ReminderAt: pastTime,
	})
	if err != nil {
		t.Fatal(err)
	}

	// Delivery failure must NOT consume the reminder.
	failDelivery := true
	delivered := make([]ReminderEvent, 0)
	app.deliverReminder = func(event ReminderEvent) error {
		if failDelivery {
			return errors.New("toast unavailable")
		}
		delivered = append(delivered, event)
		return nil
	}

	if got := app.checkDueReminders(time.Now(), true); len(got) != 0 {
		t.Fatalf("failed delivery should not emit reminder: %+v", got)
	}

	// Once delivery succeeds, startup backfill triggers with IsOverdue = true.
	failDelivery = false
	got := app.checkDueReminders(time.Now(), true)
	if len(got) != 1 || got[0].TodoID != todo.ID || !got[0].IsOverdue {
		t.Fatalf("expected 1 overdue backfill reminder, got %+v", got)
	}
	if len(app.GetPendingReminders()) != 1 {
		t.Fatalf("expected 1 pending reminder, got %+v", app.GetPendingReminders())
	}

	// Second check for same timestamp must deduplicate.
	if again := app.checkDueReminders(time.Now(), false); len(again) != 0 {
		t.Fatalf("expected dedup, got %+v", again)
	}

	// Snooze reminder into the future -> updates DB and clears pending banner.
	snoozedTime := time.Now().Add(30 * time.Minute).Format("2006-01-02T15:04")
	updated, err := app.SnoozeTodoReminder(store.SnoozeTodoReminderInput{
		DatabasePath: dbPath,
		ID:           todo.ID,
		ReminderAt:   snoozedTime,
	})
	if err != nil {
		t.Fatal(err)
	}
	if updated.ReminderAt != snoozedTime {
		t.Fatalf("expected snoozed reminderAt %s, got %s", snoozedTime, updated.ReminderAt)
	}
	if len(app.GetPendingReminders()) != 0 {
		t.Fatalf("expected pending reminders cleared after snooze, got %+v", app.GetPendingReminders())
	}

	// Checking at snoozedTime + 1m should deliver again for the new timestamp.
	if triggered := app.checkDueReminders(time.Now().Add(31*time.Minute), false); len(triggered) != 1 {
		t.Fatalf("expected snoozed reminder to fire once due, got %+v", triggered)
	}
	if len(delivered) != 2 {
		t.Fatalf("expected 2 total deliveries, got %d", len(delivered))
	}
}
