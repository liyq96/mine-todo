package updater

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func makeResponse(status int, body []byte) *http.Response {
	return &http.Response{
		StatusCode:    status,
		Header:        make(http.Header),
		Body:          io.NopCloser(bytes.NewReader(body)),
		ContentLength: int64(len(body)),
	}
}

func TestCompareVersions(t *testing.T) {
	cases := []struct {
		a, b string
		want int
	}{
		{"1.0.0", "1.0.0", 0},
		{"v1.1.0", "1.0.0", 1},
		{"1.0.0", "1.0.1", -1},
		{"1.1.0-beta.1", "1.1.0", -1},
		{"1.1.0", "1.1.0-rc.1", 1},
		{"2.0", "1.9.9", 1},
	}
	for _, tc := range cases {
		got, err := CompareVersions(tc.a, tc.b)
		if err != nil {
			t.Fatalf("CompareVersions(%q, %q) unexpected error: %v", tc.a, tc.b, err)
		}
		if got != tc.want {
			t.Fatalf("CompareVersions(%q, %q) = %d, want %d", tc.a, tc.b, got, tc.want)
		}
	}
	if _, err := CompareVersions("invalid", "1.0.0"); err == nil {
		t.Fatal("expected error for invalid semver")
	}
}

func TestClientCheckAndDownloadWithChecksumVerification(t *testing.T) {
	payload := append([]byte("MZ"), []byte(strings.Repeat("mine-todo-binary-data", 256))...)
	sum := sha256.Sum256(payload)
	expectedHash := hex.EncodeToString(sum[:])

	manifestBytes, _ := json.Marshal(Manifest{
		Version:     "1.2.0",
		ReleaseDate: "2026-12-01",
		ReleaseURL:  "https://github.com/liyq96/mine-todo/releases/tag/v1.2.0",
		Notes:       map[string]string{"zh-CN": "新增手动检查更新", "en-US": "Manual update check"},
		Assets: map[string]Asset{
			"windows-amd64": {
				Name:   "Mine-Todo-v1.2.0-windows-amd64.exe",
				URL:    "https://github.com/liyq96/mine-todo/releases/download/v1.2.0/Mine-Todo-v1.2.0-windows-amd64.exe",
				SHA256: expectedHash,
				Size:   int64(len(payload)),
				Kind:   "portable",
			},
		},
	})

	client := NewClient("liyq96/mine-todo", "")
	client.PlatformKey = "windows-amd64"
	client.ExePath = filepath.Join(t.TempDir(), "Mine Todo.exe")
	client.HTTPClient = &http.Client{
		Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
			switch r.URL.Path {
			case "/liyq96/mine-todo/releases/latest/download/latest.json":
				return makeResponse(http.StatusOK, manifestBytes), nil
			case "/liyq96/mine-todo/releases/download/v1.2.0/Mine-Todo-v1.2.0-windows-amd64.exe":
				return makeResponse(http.StatusOK, payload), nil
			case "/liyq96/mine-todo/releases/download/v1.2.0/bad.exe":
				return makeResponse(http.StatusOK, []byte("MZcorrupted")), nil
			default:
				return makeResponse(http.StatusNotFound, nil), nil
			}
		}),
	}

	// Newer version detected
	res, err := client.Check(context.Background(), "1.0.0", "zh-CN")
	if err != nil {
		t.Fatal(err)
	}
	if !res.HasUpdate || res.LatestVersion != "1.2.0" || res.Notes != "新增手动检查更新" {
		t.Fatalf("unexpected check result: %+v", res)
	}

	// Already on latest version
	upToDate, err := client.Check(context.Background(), "1.2.0", "en-US")
	if err != nil {
		t.Fatal(err)
	}
	if upToDate.HasUpdate {
		t.Fatalf("expected no update when on same version: %+v", upToDate)
	}

	// Valid download + progress + SHA256 verification
	destDir := t.TempDir()
	lastPercent := 0
	filePath, err := client.Download(context.Background(), res, destDir, func(p Progress) {
		lastPercent = p.Percent
	})
	if err != nil {
		t.Fatal(err)
	}
	if lastPercent != 100 {
		t.Fatalf("expected final progress 100%%, got %d%%", lastPercent)
	}
	data, err := os.ReadFile(filePath)
	if err != nil || len(data) != len(payload) {
		t.Fatalf("downloaded payload mismatch: err=%v len=%d", err, len(data))
	}

	// Tampered download must fail checksum and leave no file behind
	badInfo := *res
	badInfo.DownloadURL = "https://github.com/liyq96/mine-todo/releases/download/v1.2.0/bad.exe"
	badInfo.AssetSize = int64(len("MZcorrupted"))
	badDir := t.TempDir()
	if _, err := client.Download(context.Background(), &badInfo, badDir, nil); err == nil {
		t.Fatal("expected checksum failure")
	}
	entries, _ := os.ReadDir(badDir)
	if len(entries) != 0 {
		t.Fatalf("expected failed download to clean temp files, found %d", len(entries))
	}

	// Disallowed host rejected
	evil := *res
	evil.DownloadURL = "https://evil.example.com/app.exe"
	if _, err := client.Download(context.Background(), &evil, t.TempDir(), nil); err == nil {
		t.Fatal("expected disallowed host to be rejected")
	}

	// Insecure HTTP rejected
	insecure := *res
	insecure.DownloadURL = "http://github.com/liyq96/mine-todo/releases/download/v1.2.0/Mine-Todo-v1.2.0-windows-amd64.exe"
	if _, err := client.Download(context.Background(), &insecure, t.TempDir(), nil); err == nil {
		t.Fatal("expected http url to be rejected")
	}
}

func TestClientCheckNoPublishedReleaseTreatedAsUpToDate(t *testing.T) {
	client := NewClient("liyq96/mine-todo", "")
	client.HTTPClient = &http.Client{
		Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
			return makeResponse(http.StatusNotFound, []byte(`{"message":"Not Found"}`)), nil
		}),
	}

	res, err := client.Check(context.Background(), "v1.0.0", "zh-CN")
	if err != nil {
		t.Fatalf("expected 404 no-release to be treated as up-to-date, got error: %v", err)
	}
	if res.HasUpdate {
		t.Fatalf("expected HasUpdate=false, got %+v", res)
	}
	if res.CurrentVersion != "1.0.0" || res.LatestVersion != "1.0.0" {
		t.Fatalf("unexpected versions: %+v", res)
	}
}

type failingReader struct {
	data    []byte
	offset  int
	failAt  int
	failErr error
}

func (r *failingReader) Read(p []byte) (int, error) {
	if r.offset >= r.failAt {
		return 0, r.failErr
	}
	limit := r.failAt - r.offset
	if len(p) > limit {
		p = p[:limit]
	}
	n := copy(p, r.data[r.offset:r.failAt])
	r.offset += n
	return n, nil
}

func (r *failingReader) Close() error { return nil }

type stallingReader struct {
	ctx    context.Context
	data   []byte
	offset int
}

func (r *stallingReader) Read(p []byte) (int, error) {
	if r.offset < len(r.data) {
		n := copy(p, r.data[r.offset:])
		r.offset += n
		return n, nil
	}
	<-r.ctx.Done()
	return 0, r.ctx.Err()
}

func (r *stallingReader) Close() error { return nil }

func TestClientDownloadAutoRetriesWithRangeResume(t *testing.T) {
	payload := append([]byte("MZ"), []byte(strings.Repeat("resumable-update-chunk-", 512))...)
	sum := sha256.Sum256(payload)
	expectedHash := hex.EncodeToString(sum[:])

	attempts := 0
	var seenRanges []string
	client := NewClient("liyq96/mine-todo", "")
	client.RetryBackoff = 5 * time.Millisecond
	client.HTTPClient = &http.Client{
		Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
			attempts++
			rangeHeader := r.Header.Get("Range")
			seenRanges = append(seenRanges, rangeHeader)
			if attempts == 1 {
				// First attempt drops halfway through.
				return &http.Response{
					StatusCode:    http.StatusOK,
					Header:        make(http.Header),
					Body:          &failingReader{data: payload, failAt: len(payload) / 2, failErr: errors.New("connection reset by peer")},
					ContentLength: int64(len(payload)),
				}, nil
			}
			// Second attempt resumes using Range header.
			startStr := strings.TrimSuffix(strings.TrimPrefix(rangeHeader, "bytes="), "-")
			start, err := strconv.Atoi(startStr)
			if err != nil || start != len(payload)/2 {
				t.Fatalf("unexpected Range header on retry: %q", rangeHeader)
			}
			rest := payload[start:]
			headers := make(http.Header)
			headers.Set("Content-Range", fmt.Sprintf("bytes %d-%d/%d", start, len(payload)-1, len(payload)))
			return &http.Response{
				StatusCode:    http.StatusPartialContent,
				Header:        headers,
				Body:          io.NopCloser(bytes.NewReader(rest)),
				ContentLength: int64(len(rest)),
			}, nil
		}),
	}

	info := &CheckResult{
		HasUpdate:     true,
		LatestVersion: "1.0.2",
		AssetName:     "Mine-Todo-v1.0.2-windows-amd64.exe",
		AssetSize:     int64(len(payload)),
		DownloadURL:   "https://github.com/liyq96/mine-todo/releases/download/v1.0.2/Mine-Todo-v1.0.2-windows-amd64.exe",
		SHA256:        expectedHash,
	}

	filePath, err := client.Download(context.Background(), info, t.TempDir(), nil)
	if err != nil {
		t.Fatalf("expected Range resume to succeed, got error: %v", err)
	}
	if attempts != 2 {
		t.Fatalf("expected 2 attempts, got %d (ranges=%v)", attempts, seenRanges)
	}
	got, err := os.ReadFile(filePath)
	if err != nil || !bytes.Equal(got, payload) {
		t.Fatalf("resumed file content mismatch: err=%v len=%d", err, len(got))
	}
}

func TestClientDownloadStallTimeoutTriggersAutoResume(t *testing.T) {
	payload := append([]byte("MZ"), []byte(strings.Repeat("stall-recovery-data-", 256))...)
	sum := sha256.Sum256(payload)
	expectedHash := hex.EncodeToString(sum[:])

	attempts := 0
	client := NewClient("liyq96/mine-todo", "")
	client.IdleTimeout = 60 * time.Millisecond
	client.RetryBackoff = 5 * time.Millisecond
	client.HTTPClient = &http.Client{
		Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
			attempts++
			if attempts == 1 {
				// Deliver first 100 bytes, then stall forever until context cancels.
				return &http.Response{
					StatusCode:    http.StatusOK,
					Header:        make(http.Header),
					Body:          &stallingReader{ctx: r.Context(), data: payload[:100]},
					ContentLength: int64(len(payload)),
				}, nil
			}
			rangeHeader := r.Header.Get("Range")
			if rangeHeader != "bytes=100-" {
				t.Fatalf("expected Range bytes=100- after stall, got %q", rangeHeader)
			}
			rest := payload[100:]
			headers := make(http.Header)
			headers.Set("Content-Range", fmt.Sprintf("bytes 100-%d/%d", len(payload)-1, len(payload)))
			return &http.Response{
				StatusCode:    http.StatusPartialContent,
				Header:        headers,
				Body:          io.NopCloser(bytes.NewReader(rest)),
				ContentLength: int64(len(rest)),
			}, nil
		}),
	}

	info := &CheckResult{
		HasUpdate:     true,
		LatestVersion: "1.0.2",
		AssetName:     "Mine-Todo-v1.0.2-windows-amd64.exe",
		AssetSize:     int64(len(payload)),
		DownloadURL:   "https://github.com/liyq96/mine-todo/releases/download/v1.0.2/Mine-Todo-v1.0.2-windows-amd64.exe",
		SHA256:        expectedHash,
	}

	filePath, err := client.Download(context.Background(), info, t.TempDir(), nil)
	if err != nil {
		t.Fatalf("expected stall recovery to succeed, got error: %v", err)
	}
	if attempts != 2 {
		t.Fatalf("expected 2 attempts after stall, got %d", attempts)
	}
	got, err := os.ReadFile(filePath)
	if err != nil || !bytes.Equal(got, payload) {
		t.Fatalf("recovered file content mismatch: err=%v len=%d", err, len(got))
	}
}
