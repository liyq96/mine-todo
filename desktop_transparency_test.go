package main

import (
	"context"
	"errors"
	"testing"

	"mine-todo/internal/config"
)

func TestDesktopTransparencyPreviewAndPersistence(t *testing.T) {
	app := newTestApp(t)
	app.ctx = context.Background()
	actual := 0
	app.applyWindowTransparency = func(value int) error { actual = value; return nil }
	if err := app.SetDesktopTransparency(30); err == nil {
		t.Fatal("preview must require desktop mode")
	}
	app.desktopMode = true
	for _, invalid := range []int{-1, 81} {
		if err := app.SetDesktopTransparency(invalid); err == nil {
			t.Fatal("invalid preview accepted")
		}
		if err := app.SaveDesktopTransparency(invalid); err == nil {
			t.Fatal("invalid save accepted")
		}
	}
	if err := app.SetDesktopTransparency(35); err != nil {
		t.Fatal(err)
	}
	if actual != 35 || app.configManager.Current().DesktopTransparency != 0 {
		t.Fatal("preview should not persist")
	}
	if err := app.SaveDesktopTransparency(65); err != nil {
		t.Fatal(err)
	}
	reloaded, err := config.NewManager()
	if err != nil || reloaded.Current().DesktopTransparency != 65 {
		t.Fatalf("setting not persisted: %v", err)
	}
	app.applyWindowTransparency = func(int) error { return errors.New("native failure") }
	if err := app.SaveDesktopTransparency(20); err == nil {
		t.Fatal("native failure must propagate")
	}
	if app.configManager.Current().DesktopTransparency != 65 {
		t.Fatal("native failure changed saved config")
	}
}
