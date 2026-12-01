package updater

// Manifest describes the latest release published on GitHub Releases (latest.json).
type Manifest struct {
	Version     string            `json:"version"`
	ReleaseDate string            `json:"releaseDate"`
	ReleaseURL  string            `json:"releaseUrl"`
	Notes       map[string]string `json:"notes"`
	Assets      map[string]Asset  `json:"assets"`
}

// Asset describes a downloadable platform binary or archive.
type Asset struct {
	Name   string `json:"name"`
	URL    string `json:"url"`
	SHA256 string `json:"sha256"`
	Size   int64  `json:"size"`
	Kind   string `json:"kind"`
}

// CheckResult is returned to the frontend when checking for updates.
type CheckResult struct {
	HasUpdate      bool   `json:"hasUpdate"`
	CurrentVersion string `json:"currentVersion"`
	LatestVersion  string `json:"latestVersion"`
	ReleaseDate    string `json:"releaseDate"`
	Notes          string `json:"notes"`
	ReleaseURL     string `json:"releaseUrl"`
	AssetName      string `json:"assetName"`
	AssetSize      int64  `json:"assetSize"`
	DownloadURL    string `json:"downloadUrl"`
	SHA256         string `json:"sha256"`
	CanAutoInstall bool   `json:"canAutoInstall"`
}

// Progress reports streaming download progress to the UI.
type Progress struct {
	Downloaded int64 `json:"downloaded"`
	Total      int64 `json:"total"`
	Percent    int   `json:"percent"`
}
