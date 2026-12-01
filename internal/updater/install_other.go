//go:build !windows

package updater

import (
	"errors"
	"os/exec"
	"path/filepath"
	"runtime"
)

func CleanupOldBackup() {}

func CheckWritable(_ string) error {
	return errors.New("automatic self-replace is only supported on windows")
}

func ScheduleSelfReplace(_, downloadedPath string, _ int) error {
	if runtime.GOOS == "darwin" {
		return exec.Command("open", "-R", downloadedPath).Start()
	}
	return exec.Command("xdg-open", filepath.Dir(downloadedPath)).Start()
}
