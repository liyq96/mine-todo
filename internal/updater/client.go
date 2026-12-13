package updater

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync/atomic"
	"time"
)

const (
	defaultRequestTimeout = 20 * time.Second
	defaultIdleTimeout    = 45 * time.Second
	defaultMaxRetries     = 3
	defaultRetryBackoff   = 1500 * time.Millisecond
	maxManifestBytes      = 1024 * 1024
	maxDownloadBytes      = 256 * 1024 * 1024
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
	Repo               string
	FeedURL            string
	PlatformKey        string
	AllowedHosts       []string
	AllowInsecure      bool
	HTTPClient         *http.Client
	ExePath            string
	IdleTimeout        time.Duration
	MaxDownloadRetries int
	RetryBackoff       time.Duration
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
		if timeout == 0 {
			copied.Timeout = 0
		}
		copied.CheckRedirect = func(req *http.Request, via []*http.Request) error {
			if len(via) >= 10 {
				return errors.New("too many redirects")
			}
			return c.ValidateURL(req.URL.String())
		}
		return &copied
	}
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.Proxy = resolveProxy
	transport.DialContext = (&net.Dialer{
		Timeout:   20 * time.Second,
		KeepAlive: 30 * time.Second,
	}).DialContext
	transport.TLSHandshakeTimeout = 15 * time.Second
	transport.ResponseHeaderTimeout = 30 * time.Second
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

func (c *Client) idleTimeout() time.Duration {
	if c.IdleTimeout > 0 {
		return c.IdleTimeout
	}
	return defaultIdleTimeout
}

func (c *Client) maxRetries() int {
	if c.MaxDownloadRetries > 0 {
		return c.MaxDownloadRetries
	}
	return defaultMaxRetries
}

func (c *Client) retryBackoff() time.Duration {
	if c.RetryBackoff > 0 {
		return c.RetryBackoff
	}
	return defaultRetryBackoff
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

	fileName := sanitizeAssetName(info.AssetName, info.DownloadURL)
	targetPath := filepath.Join(destDir, fileName)
	partPath := filepath.Join(destDir, "."+fileName+".part")

	var downloaded int64
	if stat, err := os.Stat(partPath); err == nil && !stat.IsDir() {
		if info.AssetSize > 0 && stat.Size() > info.AssetSize {
			_ = os.Remove(partPath)
		} else {
			downloaded = stat.Size()
		}
	}

	partFile, err := os.OpenFile(partPath, os.O_CREATE|os.O_RDWR, 0o644)
	if err != nil {
		return "", fmt.Errorf("open temp update file: %w", err)
	}
	keepPart := true
	defer func() {
		_ = partFile.Close()
		if !keepPart {
			_ = os.Remove(partPath)
		}
	}()

	total := info.AssetSize
	expectedHash := strings.ToLower(strings.TrimSpace(info.SHA256))

	// If a complete partial file already exists from an earlier interrupted attempt,
	// verify it directly; if corrupt, discard and download cleanly.
	needDownload := true
	if info.AssetSize > 0 && downloaded == info.AssetSize {
		if hash, hashErr := hashFile(partFile); hashErr == nil && (expectedHash == "" || hash == expectedHash) {
			needDownload = false
		} else {
			if err := resetPartFile(partFile); err != nil {
				keepPart = false
				return "", err
			}
			downloaded = 0
		}
	}

	if downloaded > 0 && onProgress != nil {
		onProgress(makeProgress(downloaded, total))
	}

	if needDownload {
		httpClient := c.httpClient(0)
		idleTimeout := c.idleTimeout()
		maxRetries := c.maxRetries()
		backoff := c.retryBackoff()
		buf := make([]byte, 32*1024)
		lastEmit := time.Time{}

		for attempt := 0; ; attempt++ {
			attemptCtx, attemptCancel := context.WithCancel(ctx)
			req, reqErr := http.NewRequestWithContext(attemptCtx, http.MethodGet, info.DownloadURL, nil)
			if reqErr != nil {
				attemptCancel()
				keepPart = false
				return "", fmt.Errorf("create download request: %w", reqErr)
			}
			req.Header.Set("User-Agent", "Mine-ToDo-Updater")
			if downloaded > 0 {
				req.Header.Set("Range", fmt.Sprintf("bytes=%d-", downloaded))
			}

			resp, doErr := httpClient.Do(req)
			if doErr != nil {
				attemptCancel()
				if ctx.Err() != nil {
					keepPart = false
					return "", ctx.Err()
				}
				if attempt < maxRetries {
					if err := sleepContext(ctx, backoff*time.Duration(attempt+1)); err != nil {
						keepPart = false
						return "", err
					}
					continue
				}
				if downloaded == 0 {
					keepPart = false
				}
				return "", fmt.Errorf("download update: %w", doErr)
			}

			if resp.StatusCode == http.StatusRequestedRangeNotSatisfiable && downloaded > 0 {
				_ = resp.Body.Close()
				attemptCancel()
				if err := resetPartFile(partFile); err != nil {
					keepPart = false
					return "", err
				}
				downloaded = 0
				if attempt < maxRetries {
					continue
				}
				keepPart = false
				return "", fmt.Errorf("download update status %d", resp.StatusCode)
			}

			if resp.StatusCode == http.StatusTooManyRequests || resp.StatusCode >= 500 {
				status := resp.StatusCode
				_ = resp.Body.Close()
				attemptCancel()
				if attempt < maxRetries {
					if err := sleepContext(ctx, backoff*time.Duration(attempt+1)); err != nil {
						keepPart = false
						return "", err
					}
					continue
				}
				if downloaded == 0 {
					keepPart = false
				}
				return "", fmt.Errorf("download update status %d", status)
			}

			switch resp.StatusCode {
			case http.StatusPartialContent:
				rangeStart, rangeTotal, ok := parseContentRange(resp.Header.Get("Content-Range"))
				if !ok || rangeStart != downloaded {
					_ = resp.Body.Close()
					attemptCancel()
					if err := resetPartFile(partFile); err != nil {
						keepPart = false
						return "", err
					}
					downloaded = 0
					if attempt < maxRetries {
						continue
					}
					keepPart = false
					return "", errors.New("invalid partial content range")
				}
				if rangeTotal > 0 {
					total = rangeTotal
				} else if total <= 0 && resp.ContentLength > 0 {
					total = downloaded + resp.ContentLength
				}
				if _, err := partFile.Seek(downloaded, io.SeekStart); err != nil {
					_ = resp.Body.Close()
					attemptCancel()
					keepPart = false
					return "", fmt.Errorf("seek temp update file: %w", err)
				}
			case http.StatusOK:
				if downloaded > 0 {
					if err := resetPartFile(partFile); err != nil {
						_ = resp.Body.Close()
						attemptCancel()
						keepPart = false
						return "", err
					}
					downloaded = 0
				}
				if resp.ContentLength > 0 {
					total = resp.ContentLength
				}
			default:
				status := resp.StatusCode
				_ = resp.Body.Close()
				attemptCancel()
				keepPart = false
				return "", fmt.Errorf("download update status %d", status)
			}

			var stalled atomic.Bool
			idleTimer := time.AfterFunc(idleTimeout, func() {
				stalled.Store(true)
				attemptCancel()
			})

			var streamErr error
			for {
				n, readErr := resp.Body.Read(buf)
				if n > 0 {
					idleTimer.Reset(idleTimeout)
					downloaded += int64(n)
					if downloaded > maxDownloadBytes {
						streamErr = errors.New("update file exceeds size limit")
						keepPart = false
						break
					}
					if _, err := partFile.Write(buf[:n]); err != nil {
						streamErr = fmt.Errorf("write update file: %w", err)
						keepPart = false
						break
					}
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
					streamErr = readErr
					break
				}
			}

			idleTimer.Stop()
			_ = resp.Body.Close()
			attemptCancel()

			if streamErr == nil {
				if total > 0 && downloaded < total {
					streamErr = io.ErrUnexpectedEOF
				} else {
					break
				}
			}

			if ctx.Err() != nil {
				keepPart = false
				return "", ctx.Err()
			}
			if !keepPart {
				return "", streamErr
			}
			if attempt < maxRetries {
				if err := sleepContext(ctx, backoff*time.Duration(attempt+1)); err != nil {
					keepPart = false
					return "", err
				}
				continue
			}
			if downloaded == 0 {
				keepPart = false
			}
			if stalled.Load() {
				return "", errors.New("download update stalled: no data received")
			}
			return "", fmt.Errorf("read update stream: %w", streamErr)
		}
	}

	if info.AssetSize > 0 && downloaded != info.AssetSize {
		keepPart = false
		return "", fmt.Errorf("update file size mismatch: got %d, want %d", downloaded, info.AssetSize)
	}
	if expectedHash != "" {
		actualHash, err := hashFile(partFile)
		if err != nil {
			keepPart = false
			return "", fmt.Errorf("verify update checksum: %w", err)
		}
		if actualHash != expectedHash {
			keepPart = false
			return "", errors.New("update checksum verification failed")
		}
	}

	if err := partFile.Sync(); err != nil {
		keepPart = false
		return "", fmt.Errorf("sync update file: %w", err)
	}
	if err := partFile.Close(); err != nil {
		keepPart = false
		return "", fmt.Errorf("close update file: %w", err)
	}

	_ = os.Remove(targetPath)
	if err := os.Rename(partPath, targetPath); err != nil {
		keepPart = false
		return "", fmt.Errorf("finalize update file: %w", err)
	}
	if onProgress != nil {
		onProgress(Progress{Downloaded: downloaded, Total: max(downloaded, total), Percent: 100})
	}
	return targetPath, nil
}

func resetPartFile(file *os.File) error {
	if err := file.Truncate(0); err != nil {
		return fmt.Errorf("truncate temp update file: %w", err)
	}
	if _, err := file.Seek(0, io.SeekStart); err != nil {
		return fmt.Errorf("seek temp update file: %w", err)
	}
	return nil
}

func hashFile(file *os.File) (string, error) {
	if _, err := file.Seek(0, io.SeekStart); err != nil {
		return "", err
	}
	hasher := sha256.New()
	if _, err := io.Copy(hasher, file); err != nil {
		return "", err
	}
	return hex.EncodeToString(hasher.Sum(nil)), nil
}

func parseContentRange(header string) (start, total int64, ok bool) {
	header = strings.TrimSpace(header)
	if !strings.HasPrefix(strings.ToLower(header), "bytes ") {
		return 0, 0, false
	}
	spec := strings.TrimSpace(header[len("bytes "):])
	rangePart, totalPart, hasSlash := strings.Cut(spec, "/")
	if !hasSlash {
		return 0, 0, false
	}
	startStr, _, hasDash := strings.Cut(rangePart, "-")
	if !hasDash {
		return 0, 0, false
	}
	s, err := strconv.ParseInt(strings.TrimSpace(startStr), 10, 64)
	if err != nil || s < 0 {
		return 0, 0, false
	}
	totalPart = strings.TrimSpace(totalPart)
	if totalPart == "*" {
		return s, 0, true
	}
	t, err := strconv.ParseInt(totalPart, 10, 64)
	if err != nil || t <= 0 {
		return 0, 0, false
	}
	return s, t, true
}

func sleepContext(ctx context.Context, d time.Duration) error {
	timer := time.NewTimer(d)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-timer.C:
		return nil
	}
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
