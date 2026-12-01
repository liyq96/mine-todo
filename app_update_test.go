package main

import (
	"bytes"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"testing"

	_ "modernc.org/sqlite"

	"mine-todo/internal/store"
	"mine-todo/internal/updater"
)

type testRoundTripFunc func(*http.Request) (*http.Response, error)

func (f testRoundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestAppUpdateCheckDownloadAndPreUpdateBackup(t *testing.T) {
	app := newTestApp(t)
	if _, err := app.CreateTodo(store.CreateTodoInput{Title: "升级前待办"}); err != nil {
		t.Fatal(err)
	}

	payload := []byte("MZfake-windows-pe-binary-for-update-test")
	sum := sha256.Sum256(payload)
	hash := hex.EncodeToString(sum[:])
	manifestBytes, _ := json.Marshal(updater.Manifest{
		Version:     "2.0.0",
		ReleaseDate: "2026-12-01",
		ReleaseURL:  "https://github.com/liyq96/mine-todo/releases/tag/v2.0.0",
		Notes:       map[string]string{"zh-CN": "版本 2.0 更新日志"},
		Assets: map[string]updater.Asset{
			"windows-amd64": {
				Name:   "Mine-Todo-v2.0.0-windows-amd64.exe",
				URL:    "https://github.com/liyq96/mine-todo/releases/download/v2.0.0/Mine-Todo-v2.0.0-windows-amd64.exe",
				SHA256: hash,
				Size:   int64(len(payload)),
				Kind:   "portable",
			},
		},
	})

	client := updater.NewClient("liyq96/mine-todo", "")
	client.PlatformKey = "windows-amd64"
	client.ExePath = filepath.Join(t.TempDir(), "Mine Todo.exe")
	client.HTTPClient = &http.Client{
		Transport: testRoundTripFunc(func(r *http.Request) (*http.Response, error) {
			switch r.URL.Path {
			case "/liyq96/mine-todo/releases/latest/download/latest.json":
				return &http.Response{StatusCode: http.StatusOK, Header: make(http.Header), Body: io.NopCloser(bytes.NewReader(manifestBytes)), ContentLength: int64(len(manifestBytes))}, nil
			case "/liyq96/mine-todo/releases/download/v2.0.0/Mine-Todo-v2.0.0-windows-amd64.exe":
				return &http.Response{StatusCode: http.StatusOK, Header: make(http.Header), Body: io.NopCloser(bytes.NewReader(payload)), ContentLength: int64(len(payload))}, nil
			default:
				return &http.Response{StatusCode: http.StatusNotFound, Header: make(http.Header), Body: io.NopCloser(bytes.NewReader(nil))}, nil
			}
		}),
	}
	app.updaterClient = client

	info, err := app.CheckForUpdate()
	if err != nil {
		t.Fatal(err)
	}
	if !info.HasUpdate || info.LatestVersion != "2.0.0" {
		t.Fatalf("unexpected update check info: %+v", info)
	}

	downloadedPath, err := app.DownloadUpdate()
	if err != nil {
		t.Fatal(err)
	}
	defer os.RemoveAll(filepath.Dir(downloadedPath))

	var installedFrom string
	app.installUpdateFunc = func(_, downloaded string, _ int) error {
		installedFrom = downloaded
		return nil
	}

	if err := app.PrepareAndInstallUpdate(); err != nil {
		t.Fatal(err)
	}
	if installedFrom != downloadedPath {
		t.Fatalf("expected install helper called with %q, got %q", downloadedPath, installedFrom)
	}

	// Verify consistent SQLite pre-update backup snapshot exists and is valid.
	backupPath := app.configManager.Current().DBPath + ".pre-update.bak"
	db, err := sql.Open("sqlite", backupPath)
	if err != nil {
		t.Fatalf("open pre-update backup: %v", err)
	}
	defer db.Close()
	var integrity string
	if err := db.QueryRow(`PRAGMA quick_check`).Scan(&integrity); err != nil || integrity != "ok" {
		t.Fatalf("backup quick_check failed: %q err=%v", integrity, err)
	}
	var count int
	if err := db.QueryRow(`SELECT COUNT(1) FROM todos WHERE title = ?`, "升级前待办").Scan(&count); err != nil || count != 1 {
		t.Fatalf("backup missing pre-update todo: count=%d err=%v", count, err)
	}
}
