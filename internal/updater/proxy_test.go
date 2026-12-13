package updater

import (
	"net/url"
	"testing"
)

func TestParseWindowsProxy(t *testing.T) {
	githubURL, _ := url.Parse("https://github.com/liyq96/mine-todo/releases/latest/download/latest.json")
	localURL, _ := url.Parse("http://localhost:8080/test")
	intranetURL, _ := url.Parse("https://git.corp.local/repo")

	cases := []struct {
		name     string
		target   *url.URL
		server   string
		override string
		want     string
	}{
		{
			name:   "single host:port",
			target: githubURL,
			server: "127.0.0.1:7890",
			want:   "http://127.0.0.1:7890",
		},
		{
			name:   "protocol mapped prefers https",
			target: githubURL,
			server: "http=127.0.0.1:7890;https=127.0.0.1:7891",
			want:   "http://127.0.0.1:7891",
		},
		{
			name:   "protocol mapped falls back to socks",
			target: githubURL,
			server: "socks=127.0.0.1:10808",
			want:   "socks5://127.0.0.1:10808",
		},
		{
			name:     "bypass localhost",
			target:   localURL,
			server:   "127.0.0.1:7890",
			override: "localhost;127.*;<local>",
			want:     "",
		},
		{
			name:     "bypass wildcard suffix",
			target:   intranetURL,
			server:   "127.0.0.1:7890",
			override: "*.corp.local;<local>",
			want:     "",
		},
		{
			name:     "github not bypassed by local rules",
			target:   githubURL,
			server:   "127.0.0.1:7890",
			override: "localhost;127.*;*.local;<local>",
			want:     "http://127.0.0.1:7890",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, err := parseWindowsProxy(tc.target, tc.server, tc.override)
			if err != nil {
				t.Fatalf("parseWindowsProxy unexpected error: %v", err)
			}
			gotStr := ""
			if got != nil {
				gotStr = got.String()
			}
			if gotStr != tc.want {
				t.Fatalf("parseWindowsProxy() = %q, want %q", gotStr, tc.want)
			}
		})
	}
}
