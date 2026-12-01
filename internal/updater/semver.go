package updater

import (
	"errors"
	"strconv"
	"strings"
)

type semver struct {
	major, minor, patch int
	prerelease          string
}

func parseSemver(raw string) (semver, error) {
	value := strings.TrimSpace(raw)
	value = strings.TrimPrefix(strings.TrimPrefix(value, "v"), "V")
	if value == "" {
		return semver{}, errors.New("empty version")
	}
	if idx := strings.IndexByte(value, '+'); idx >= 0 {
		value = value[:idx]
	}
	var pre string
	if idx := strings.IndexByte(value, '-'); idx >= 0 {
		pre = strings.TrimSpace(value[idx+1:])
		value = value[:idx]
	}
	parts := strings.Split(value, ".")
	if len(parts) < 2 || len(parts) > 3 {
		return semver{}, errors.New("invalid semantic version")
	}
	major, err := strconv.Atoi(parts[0])
	if err != nil || major < 0 {
		return semver{}, errors.New("invalid major version")
	}
	minor, err := strconv.Atoi(parts[1])
	if err != nil || minor < 0 {
		return semver{}, errors.New("invalid minor version")
	}
	patch := 0
	if len(parts) == 3 {
		patch, err = strconv.Atoi(parts[2])
		if err != nil || patch < 0 {
			return semver{}, errors.New("invalid patch version")
		}
	}
	return semver{major: major, minor: minor, patch: patch, prerelease: pre}, nil
}

// CompareVersions returns -1 if a < b, 0 if a == b, and 1 if a > b.
func CompareVersions(a, b string) (int, error) {
	va, err := parseSemver(a)
	if err != nil {
		return 0, err
	}
	vb, err := parseSemver(b)
	if err != nil {
		return 0, err
	}
	if va.major != vb.major {
		return cmpInt(va.major, vb.major), nil
	}
	if va.minor != vb.minor {
		return cmpInt(va.minor, vb.minor), nil
	}
	if va.patch != vb.patch {
		return cmpInt(va.patch, vb.patch), nil
	}
	if va.prerelease == vb.prerelease {
		return 0, nil
	}
	if va.prerelease == "" {
		return 1, nil
	}
	if vb.prerelease == "" {
		return -1, nil
	}
	return strings.Compare(va.prerelease, vb.prerelease), nil
}

func cmpInt(a, b int) int {
	if a < b {
		return -1
	}
	if a > b {
		return 1
	}
	return 0
}
