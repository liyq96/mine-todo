package updater

import (
	"net/http"
	"net/url"
	"path"
	"strings"
)

// ResolveProxy resolves the effective proxy URL for an outbound HTTP request,
// honoring environment variables and Windows system proxy settings.
func ResolveProxy(req *http.Request) (*url.URL, error) {
	return resolveProxy(req)
}

// parseWindowsProxy resolves a Windows Internet Settings ProxyServer/ProxyOverride pair
// into a proxy URL for reqURL. Returns nil when direct connection should be used.
func parseWindowsProxy(reqURL *url.URL, proxyServer, proxyOverride string) (*url.URL, error) {
	if reqURL == nil {
		return nil, nil
	}
	proxyServer = strings.TrimSpace(proxyServer)
	if proxyServer == "" {
		return nil, nil
	}
	if shouldBypassProxy(reqURL.Hostname(), proxyOverride) {
		return nil, nil
	}

	raw := selectProxyForScheme(strings.ToLower(reqURL.Scheme), proxyServer)
	if raw == "" {
		return nil, nil
	}
	if !strings.Contains(raw, "://") {
		raw = "http://" + raw
	}
	parsed, err := url.Parse(raw)
	if err != nil || parsed.Host == "" {
		return nil, nil
	}
	return parsed, nil
}

func selectProxyForScheme(scheme, proxyServer string) string {
	if !strings.Contains(proxyServer, "=") {
		return strings.TrimSpace(proxyServer)
	}
	entries := make(map[string]string)
	for _, part := range strings.Split(proxyServer, ";") {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		key, val, ok := strings.Cut(part, "=")
		if !ok {
			continue
		}
		key = strings.ToLower(strings.TrimSpace(key))
		val = strings.TrimSpace(val)
		if key != "" && val != "" {
			entries[key] = val
		}
	}
	if val := entries[scheme]; val != "" {
		return val
	}
	if val := entries["http"]; val != "" {
		return val
	}
	if val := entries["https"]; val != "" {
		return val
	}
	if val := entries["socks"]; val != "" {
		if !strings.Contains(val, "://") {
			return "socks5://" + val
		}
		return val
	}
	return ""
}

func shouldBypassProxy(host, proxyOverride string) bool {
	host = strings.ToLower(strings.TrimSpace(host))
	if host == "" || strings.TrimSpace(proxyOverride) == "" {
		return false
	}
	for _, raw := range strings.Split(proxyOverride, ";") {
		rule := strings.ToLower(strings.TrimSpace(raw))
		if rule == "" {
			continue
		}
		if rule == "<local>" {
			if !strings.Contains(host, ".") {
				return true
			}
			continue
		}
		// Strip optional scheme or port from Windows override patterns.
		if idx := strings.Index(rule, "://"); idx >= 0 {
			rule = rule[idx+3:]
		}
		if colon := strings.LastIndex(rule, ":"); colon >= 0 && !strings.Contains(rule, "]") {
			rule = rule[:colon]
		}
		if rule == host {
			return true
		}
		if matched, err := path.Match(rule, host); err == nil && matched {
			return true
		}
		if strings.HasPrefix(rule, "*.") {
			suffix := rule[1:] // ".example.com"
			if strings.HasSuffix(host, suffix) {
				return true
			}
		}
	}
	return false
}
