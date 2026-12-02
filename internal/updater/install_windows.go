//go:build windows

package updater

import (
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
)

// CleanupOldBackup removes the previous executable backup left after a successful self-update.
func CleanupOldBackup() {
	exePath, err := os.Executable()
	if err != nil {
		return
	}
	_ = os.Remove(exePath + ".bak")
}

// CheckWritable checks whether the directory holding exePath can be written to without elevation.
func CheckWritable(exePath string) error {
	dir := filepath.Dir(exePath)
	probe, err := os.CreateTemp(dir, ".mine-todo-write-check-*.tmp")
	if err != nil {
		return fmt.Errorf("application directory is not writable: %w", err)
	}
	name := probe.Name()
	_ = probe.Close()
	_ = os.Remove(name)
	return nil
}

// ScheduleSelfReplace starts a detached PowerShell helper that waits for pid to exit,
// atomically swaps currentExe with downloadedExe (with .bak rollback), and relaunches.
func ScheduleSelfReplace(currentExe, downloadedExe string, pid int) error {
	if strings.TrimSpace(currentExe) == "" || strings.TrimSpace(downloadedExe) == "" {
		return errors.New("executable paths are required")
	}
	if err := verifyPEHeader(downloadedExe); err != nil {
		return err
	}
	if err := CheckWritable(currentExe); err != nil {
		return err
	}

	scriptDir := filepath.Dir(downloadedExe)
	scriptPath := filepath.Join(scriptDir, "apply-update.ps1")
	logPath := filepath.Join(scriptDir, "update.log")
	targetDir := filepath.Dir(currentExe)
	stageExe := currentExe + ".new"
	script := `param(
  [int]$OldPid,
  [string]$TargetExe,
  [string]$NewExe,
  [string]$StageExe,
  [string]$BackupExe,
  [string]$TargetDir,
  [string]$WorkDir,
  [string]$LogFile
)
$ErrorActionPreference = 'Stop'
function Write-Log([string]$msg) {
  try { "$(Get-Date -Format 's') $msg" | Add-Content -LiteralPath $LogFile -Encoding UTF8 } catch {}
}
Write-Log "start oldPid=$OldPid target=$TargetExe new=$NewExe"
for ($i = 0; $i -lt 150; $i++) {
  if (-not (Get-Process -Id $OldPid -ErrorAction SilentlyContinue)) { break }
  Start-Sleep -Milliseconds 200
}
Start-Sleep -Milliseconds 300
try {
  if (Test-Path -LiteralPath $StageExe) { Remove-Item -LiteralPath $StageExe -Force }
  Copy-Item -LiteralPath $NewExe -Destination $StageExe -Force
  Write-Log "staged new executable"
} catch {
  Write-Log "stage failed: $($_.Exception.Message)"
  exit 1
}
$movedBackup = $false
for ($attempt = 0; $attempt -lt 30; $attempt++) {
  try {
    if (Test-Path -LiteralPath $BackupExe) { Remove-Item -LiteralPath $BackupExe -Force }
    Move-Item -LiteralPath $TargetExe -Destination $BackupExe -Force
    $movedBackup = $true
    break
  } catch {
    Start-Sleep -Milliseconds 250
  }
}
if (-not $movedBackup) {
  Write-Log "backup move failed after retries"
  Remove-Item -LiteralPath $StageExe -Force -ErrorAction SilentlyContinue
  exit 1
}
try {
  Move-Item -LiteralPath $StageExe -Destination $TargetExe -Force
  Write-Log "replaced target executable"
} catch {
  Write-Log "replace failed: $($_.Exception.Message)"
  if (Test-Path -LiteralPath $BackupExe) {
    Move-Item -LiteralPath $BackupExe -Destination $TargetExe -Force -ErrorAction SilentlyContinue
  }
  Remove-Item -LiteralPath $StageExe -Force -ErrorAction SilentlyContinue
  exit 1
}
try {
  Start-Process -FilePath $TargetExe -WorkingDirectory $TargetDir -WindowStyle Normal
  Write-Log "relaunched target executable"
} catch {
  Write-Log "relaunch failed: $($_.Exception.Message)"
  exit 1
}
Start-Sleep -Milliseconds 600
try { Remove-Item -LiteralPath $WorkDir -Recurse -Force -ErrorAction SilentlyContinue } catch {}
`
	if err := os.WriteFile(scriptPath, []byte("\xef\xbb\xbf"+script), 0o644); err != nil {
		return fmt.Errorf("write updater script: %w", err)
	}

	psExe := resolvePowerShellPath()
	cmd := exec.Command(
		psExe,
		"-NoProfile",
		"-NonInteractive",
		"-ExecutionPolicy", "Bypass",
		"-WindowStyle", "Hidden",
		"-File", scriptPath,
		"-OldPid", fmt.Sprintf("%d", pid),
		"-TargetExe", currentExe,
		"-NewExe", downloadedExe,
		"-StageExe", stageExe,
		"-BackupExe", currentExe+".bak",
		"-TargetDir", targetDir,
		"-WorkDir", scriptDir,
		"-LogFile", logPath,
	)
	cmd.SysProcAttr = &syscall.SysProcAttr{
		HideWindow:    true,
		CreationFlags: 0x00000200 | 0x08000000, // CREATE_NEW_PROCESS_GROUP | CREATE_NO_WINDOW
	}
	if err := cmd.Start(); err != nil {
		return fmt.Errorf("launch updater helper: %w", err)
	}
	return nil
}

func resolvePowerShellPath() string {
	if root := strings.TrimSpace(os.Getenv("SystemRoot")); root != "" {
		candidate := filepath.Join(root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
		if _, err := os.Stat(candidate); err == nil {
			return candidate
		}
	}
	return "powershell.exe"
}

func verifyPEHeader(path string) error {
	file, err := os.Open(path)
	if err != nil {
		return fmt.Errorf("open downloaded executable: %w", err)
	}
	defer file.Close()
	var header [2]byte
	if _, err := file.Read(header[:]); err != nil {
		return fmt.Errorf("read downloaded executable header: %w", err)
	}
	if header[0] != 'M' || header[1] != 'Z' {
		return errors.New("downloaded file is not a valid windows executable")
	}
	return nil
}
