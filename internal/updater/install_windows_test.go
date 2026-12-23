//go:build windows

package updater

import (
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"
)

func TestScheduleSelfReplaceSwapsAndRelaunches(t *testing.T) {
	workRoot := t.TempDir()
	appDir := filepath.Join(workRoot, "App Folder")
	dlDir := filepath.Join(workRoot, "download-stage")
	if err := os.MkdirAll(appDir, 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(dlDir, 0o755); err != nil {
		t.Fatal(err)
	}

	markerPath := filepath.Join(workRoot, "relaunched.txt")
	helperSrc := filepath.Join(workRoot, "helper_main.go")
	srcCode := `package main

import "os"

func main() {
	_ = os.WriteFile(` + "`" + markerPath + "`" + `, []byte("RELAUNCHED_OK"), 0o644)
}
`
	if err := os.WriteFile(helperSrc, []byte(srcCode), 0o644); err != nil {
		t.Fatal(err)
	}

	newExe := filepath.Join(dlDir, "Mine-Todo-v1.0.1-windows-amd64.exe")
	buildCmd := exec.Command("go", "build", "-o", newExe, helperSrc)
	if out, err := buildCmd.CombinedOutput(); err != nil {
		t.Fatalf("build helper exe failed: %v\n%s", err, string(out))
	}

	targetExe := filepath.Join(appDir, "Mine Todo.exe")
	oldBytes := []byte("MZ-OLD-BINARY-CONTENT")
	if err := os.WriteFile(targetExe, oldBytes, 0o644); err != nil {
		t.Fatal(err)
	}

	// Pass a PID that does not exist so the helper proceeds straight to swap & relaunch.
	if err := ScheduleSelfReplace(targetExe, newExe, 999999); err != nil {
		t.Fatalf("ScheduleSelfReplace failed: %v", err)
	}

	deadline := time.Now().Add(30 * time.Second)
	for time.Now().Before(deadline) {
		if data, err := os.ReadFile(markerPath); err == nil && string(data) == "RELAUNCHED_OK" {
			break
		}
		time.Sleep(150 * time.Millisecond)
	}

	data, err := os.ReadFile(markerPath)
	if err != nil || string(data) != "RELAUNCHED_OK" {
		logBytes, _ := os.ReadFile(filepath.Join(dlDir, "update.log"))
		t.Fatalf("expected replaced exe to relaunch and write marker; err=%v data=%q log=%q", err, string(data), string(logBytes))
	}

	bakBytes, err := os.ReadFile(targetExe + ".bak")
	if err != nil || string(bakBytes) != string(oldBytes) {
		t.Fatalf("expected backup exe to preserve old binary; err=%v got=%q", err, string(bakBytes))
	}

	// Wait for the detached PowerShell helper and relaunched test exe to exit and
	// release all file handles before t.TempDir() runs RemoveAll on Windows.
	cleanupDeadline := time.Now().Add(15 * time.Second)
	for time.Now().Before(cleanupDeadline) {
		_, dlErr := os.Stat(dlDir)
		rmErr := os.Remove(targetExe)
		if os.IsNotExist(dlErr) && (rmErr == nil || os.IsNotExist(rmErr)) {
			break
		}
		time.Sleep(150 * time.Millisecond)
	}
}
