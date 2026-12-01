package updater

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

const (
	defaultRequestTimeout  = 15 * time.Second
	defaultDownloadTimeout = 10 * time.Minute
	maxManifestBytes       = 1024 * 1024
	maxDownloadBytes       = 256 * 1024 * 1024
)

var (
	errNoReleasePublished = errors.New("no release published yet")

	defaultAllowedHosts = []string{
		"github.com",
		"api.github.com",
		"objects.githubusercontent.com",
		"release-assets.githubusercontent.com",
		"github-releases.githubusercontent.com",
		"raw.githubusercontent.com",
	}
)

type Client struct {
	Repo          string
	FeedURL       string
	PlatformKey   string
	AllowedHosts  []string
	AllowInsecure bool
	HTTPClient    *http.Client
	ExePath       string
}

func NewClient(repo, feedURL string) *Client {
	return &Client{
		Repo:        strings.TrimSpace(repo),
		FeedURL:     strings.TrimSpace(feedURL),
		PlatformKey: currentPlatformKey(),
	}
}

func currentPlatformKey() string {
	if runtime.GOOS == "darwin" {
		return "darwin-universal"
	}
	return runtime.GOOS + "-" + runtime.GOARCH
}

func (c *Client) resolvedFeedURL() string {
	if c.FeedURL != "" {
		return c.FeedURL
	}
	return fmt.Sprintf("https://github.com/%s/releases/latest/download/latest.json", c.Repo)
}

func (c *Client) resolvedReleasePageURL() string {
	if c.Repo == "" {
		return ""
	}
	return fmt.Sprintf("https://github.com/%s/releases/latest", c.Repo)
}

func (c *Client) allowedHosts() []string {
	if len(c.AllowedHosts) > 0 {
		return c.AllowedHosts
	}
	return defaultAllowedHosts
}

func (c *Client) ValidateURL(raw string) error {
	parsed, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || parsed.Host == "" {
		return errors.New("invalid update url")
	}
	scheme := strings.ToLower(parsed.Scheme)
	if scheme != "https" && !(c.AllowInsecure && scheme == "http") {
		return errors.New("update url must use https")
	}
	host := strings.ToLower(parsed.Hostname())
	for _, allowed := range c.allowedHosts() {
		allowed = strings.ToLower(strings.TrimSpace(allowed))
		if host == allowed || strings.HasSuffix(host, "."+allowed) {
			return nil
		}
	}
	return fmt.Errorf("disallowed update host: %s", host)
}

func (c *Client) httpClient(timeout time.Duration) *http.Client {
	if c.HTTPClient != nil {
		copied := *c.HTTPClient
		copied.CheckRedirect = func(req *http.Request, via []*http.Request) error {
			if len(via) >= 10 {
				return errors.New("too many redirects")
			}
			return c.ValidateURL(req.URL.String())
		}
		return &copied
	}
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.Proxy = http.ProxyFromEnvironment
	return &http.Client{
		Timeout:   timeout,
		Transport: transport,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= 10 {
				return errors.New("too many redirects")
			}
			return c.ValidateURL(req.URL.String())
		},
	}
}

func (c *Client) Check(ctx context.Context, currentVersion, language string) (*CheckResult, error) {
	cleanCurrent := strings.TrimPrefix(strings.TrimSpace(currentVersion), "v")
	manifest, err := c.fetchManifest(ctx)
	if err != nil {
		if errors.Is(err, errNoReleasePublished) {
			return &CheckResult{
				HasUpdate:      false,
				CurrentVersion: cleanCurrent,
				LatestVersion:  cleanCurrent,
				ReleaseURL:     c.resolvedReleasePageURL(),
			}, nil
		}
		return nil, err
	}
	cmp, err := CompareVersions(manifest.Version, currentVersion)
	if err != nil {
		return nil, fmt.Errorf("compare versions: %w", err)
	}

	releaseURL := strings.TrimSpace(manifest.ReleaseURL)
	if releaseURL == "" {
		releaseURL = c.resolvedReleasePageURL()
	}

	result := &CheckResult{
		HasUpdate:      cmp > 0,
		CurrentVersion: strings.TrimPrefix(strings.TrimSpace(currentVersion), "v"),
		LatestVersion:  strings.TrimPrefix(strings.TrimSpace(manifest.Version), "v"),
		ReleaseDate:    strings.TrimSpace(manifest.ReleaseDate),
		Notes:          pickLocalizedNotes(manifest.Notes, language),
		ReleaseURL:     releaseURL,
	}

	platform := c.PlatformKey
	if platform == "" {
		platform = currentPlatformKey()
	}
	if asset, ok := manifest.Assets[platform]; ok && strings.TrimSpace(asset.URL) != "" {
		result.AssetName = strings.TrimSpace(asset.Name)
		result.AssetSize = asset.Size
		result.DownloadURL = strings.TrimSpace(asset.URL)
		result.SHA256 = strings.ToLower(strings.TrimSpace(asset.SHA256))
		result.CanAutoInstall = c.canAutoInstall(asset)
	}
	return result, nil
}

func (c *Client) canAutoInstall(asset Asset) bool {
	if runtime.GOOS != "windows" {
		return false
	}
	name := strings.ToLower(strings.TrimSpace(asset.Name))
	if name == "" {
		name = strings.ToLower(filepath.Base(asset.URL))
	}
	if !strings.HasSuffix(name, ".exe") {
		return false
	}
	exePath := c.ExePath
	if exePath == "" {
		var err error
		exePath, err = os.Executable()
		if err != nil {
			return false
		}
	}
	return CheckWritable(exePath) == nil
}

func (c *Client) fetchManifest(ctx context.Context) (*Manifest, error) {
	feedURL := c.resolvedFeedURL()
	if err := c.ValidateURL(feedURL); err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, feedURL, nil)
	if err != nil {
		return nil, fmt.Errorf("create manifest request: %w", err)
	}
	req.Header.Set("User-Agent", "Mine-ToDo-Updater")
	req.Header.Set("Accept", "application/json")

	resp, err := c.httpClient(defaultRequestTimeout).Do(req)
	if err != nil {
		return nil, fmt.Errorf("fetch update manifest: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusNotFound && c.FeedURL == "" && c.Repo != "" {
		return c.fetchFromGitHubAPI(ctx)
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("update manifest status %d", resp.StatusCode)
	}

	body, err := io.ReadAll(io.LimitReader(resp.Body, maxManifestBytes+1))
	if err != nil {
		return nil, fmt.Errorf("read update manifest: %w", err)
	}
	if len(body) > maxManifestBytes {
		return nil, errors.New("update manifest too large")
	}

	var manifest Manifest
	if err := json.Unmarshal(body, &manifest); err != nil {
		return nil, fmt.Errorf("parse update manifest: %w", err)
	}
	if strings.TrimSpace(manifest.Version) == "" {
		return nil, errors.New("update manifest missing version")
	}
	return &manifest, nil
}

func (c *Client) fetchFromGitHubAPI(ctx context.Context) (*Manifest, error) {
	apiURL := fmt.Sprintf("https://api.github.com/repos/%s/releases/latest", c.Repo)
	if err := c.ValidateURL(apiURL); err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, apiURL, nil)
	if err != nil {
		return nil, fmt.Errorf("create github api request: %w", err)
	}
	req.Header.Set("User-Agent", "Mine-ToDo-Updater")
	req.Header.Set("Accept", "application/vnd.github+json")

	resp, err := c.httpClient(defaultRequestTimeout).Do(req)
	if err != nil {
		return nil, fmt.Errorf("fetch github release: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return nil, errNoReleasePublished
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("github release status %d", resp.StatusCode)
	}

	var release struct {
		TagName     string `json:"tag_name"`
		Body        string `json:"body"`
		HTMLURL     string `json:"html_url"`
		PublishedAt string `json:"published_at"`
		Assets      []struct {
			Name               string `json:"name"`
			BrowserDownloadURL string `json:"browser_download_url"`
			Size               int64  `json:"size"`
		} `json:"assets"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, maxManifestBytes)).Decode(&release); err != nil {
		return nil, fmt.Errorf("parse github release: %w", err)
	}
	if strings.TrimSpace(release.TagName) == "" {
		return nil, errors.New("github release missing tag")
	}

	manifest := &Manifest{
		Version:     release.TagName,
		ReleaseDate: strings.SplitN(release.PublishedAt, "T", 2)[0],
		ReleaseURL:  release.HTMLURL,
		Notes:       map[string]string{"zh-CN": release.Body, "en-US": release.Body},
		Assets:      make(map[string]Asset),
	}
	for _, asset := range release.Assets {
		lower := strings.ToLower(asset.Name)
		if strings.HasSuffix(lower, ".exe") {
			manifest.Assets["windows-amd64"] = Asset{
				Name: asset.Name,
				URL:  asset.BrowserDownloadURL,
				Size: asset.Size,
				Kind: "portable",
			}
		} else if strings.HasSuffix(lower, ".zip") && (strings.Contains(lower, "mac") || strings.Contains(lower, "darwin")) {
			manifest.Assets["darwin-universal"] = Asset{
				Name: asset.Name,
				URL:  asset.BrowserDownloadURL,
				Size: asset.Size,
				Kind: "zip",
			}
		}
	}
	return manifest, nil
}

func (c *Client) Download(ctx context.Context, info *CheckResult, destDir string, onProgress func(Progress)) (string, error) {
	if info == nil || strings.TrimSpace(info.DownloadURL) == "" {
		return "", errors.New("download url is unavailable")
	}
	if err := c.ValidateURL(info.DownloadURL); err != nil {
		return "", err
	}
	if err := os.MkdirAll(destDir, 0o755); err != nil {
		return "", fmt.Errorf("create update dir: %w", err)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, info.DownloadURL, nil)
	if err != nil {
		return "", fmt.Errorf("create download request: %w", err)
	}
	req.Header.Set("User-Agent", "Mine-ToDo-Updater")

	resp, err := c.httpClient(defaultDownloadTimeout).Do(req)
	if err != nil {
		return "", fmt.Errorf("download update: %w", err)
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("download update status %d", resp.StatusCode)
	}

	total := resp.ContentLength
	if total <= 0 && info.AssetSize > 0 {
		total = info.AssetSize
	}

	fileName := sanitizeAssetName(info.AssetName, info.DownloadURL)
	targetPath := filepath.Join(destDir, fileName)
	tempFile, err := os.CreateTemp(destDir, ".download-*.tmp")
	if err != nil {
		return "", fmt.Errorf("create temp update file: %w", err)
	}
	tempPath := tempFile.Name()
	keepTemp := false
	defer func() {
		_ = tempFile.Close()
		if !keepTemp {
			_ = os.Remove(tempPath)
		}
	}()

	hasher := sha256.New()
	var downloaded int64
	lastEmit := time.Time{}
	buf := make([]byte, 32*1024)

	for {
		n, readErr := resp.Body.Read(buf)
		if n > 0 {
			downloaded += int64(n)
			if downloaded > maxDownloadBytes {
				return "", errors.New("update file exceeds size limit")
			}
			if _, err := tempFile.Write(buf[:n]); err != nil {
				return "", fmt.Errorf("write update file: %w", err)
			}
			_, _ = hasher.Write(buf[:n])
			now := time.Now()
			if onProgress != nil && (lastEmit.IsZero() || now.Sub(lastEmit) >= 100*time.Millisecond) {
				lastEmit = now
				onProgress(makeProgress(downloaded, total))
			}
		}
		if readErr == io.EOF {
			break
		}
		if readErr != nil {
			return "", fmt.Errorf("read update stream: %w", readErr)
		}
	}

	if info.AssetSize > 0 && downloaded != info.AssetSize {
		return "", fmt.Errorf("update file size mismatch: got %d, want %d", downloaded, info.AssetSize)
	}
	if expectedHash := strings.ToLower(strings.TrimSpace(info.SHA256)); expectedHash != "" {
		actualHash := hex.EncodeToString(hasher.Sum(nil))
		if actualHash != expectedHash {
			return "", errors.New("update checksum verification failed")
		}
	}

	if err := tempFile.Sync(); err != nil {
		return "", fmt.Errorf("sync update file: %w", err)
	}
	if err := tempFile.Close(); err != nil {
		return "", fmt.Errorf("close update file: %w", err)
	}

	_ = os.Remove(targetPath)
	if err := os.Rename(tempPath, targetPath); err != nil {
		return "", fmt.Errorf("finalize update file: %w", err)
	}
	keepTemp = true
	if onProgress != nil {
		onProgress(Progress{Downloaded: downloaded, Total: max(downloaded, total), Percent: 100})
	}
	return targetPath, nil
}

func makeProgress(downloaded, total int64) Progress {
	percent := 0
	if total > 0 {
		percent = int((downloaded * 100) / total)
		if percent > 99 {
			percent = 99
		}
	}
	return Progress{Downloaded: downloaded, Total: total, Percent: percent}
}

func pickLocalizedNotes(notes map[string]string, language string) string {
	if len(notes) == 0 {
		return ""
	}
	if text := strings.TrimSpace(notes[language]); text != "" {
		return text
	}
	if text := strings.TrimSpace(notes["zh-CN"]); text != "" {
		return text
	}
	if text := strings.TrimSpace(notes["en-US"]); text != "" {
		return text
	}
	for _, text := range notes {
		if trimmed := strings.TrimSpace(text); trimmed != "" {
			return trimmed
		}
	}
	return ""
}

func sanitizeAssetName(name, rawURL string) string {
	candidate := strings.TrimSpace(name)
	if candidate == "" {
		if parsed, err := url.Parse(rawURL); err == nil {
			candidate = filepath.Base(parsed.Path)
		}
	}
	candidate = filepath.Base(candidate)
	if candidate == "" || candidate == "." || candidate == "/" || candidate == `\` {
		if runtime.GOOS == "windows" {
			return "Mine-Todo-update.exe"
		}
		return "Mine-Todo-update.zip"
	}
	return candidate
}
