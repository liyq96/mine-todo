//go:build windows

package updater

import (
	"net/http"
	"net/url"

	"golang.org/x/sys/windows/registry"
)

const internetSettingsKey = `Software\Microsoft\Windows\CurrentVersion\Internet Settings`

func resolveProxy(req *http.Request) (*url.URL, error) {
	if envProxy, err := http.ProxyFromEnvironment(req); envProxy != nil || err != nil {
		return envProxy, err
	}
	proxyServer, proxyOverride, enabled := readWindowsSystemProxy()
	if !enabled {
		return nil, nil
	}
	return parseWindowsProxy(req.URL, proxyServer, proxyOverride)
}

func readWindowsSystemProxy() (proxyServer, proxyOverride string, enabled bool) {
	key, err := registry.OpenKey(registry.CURRENT_USER, internetSettingsKey, registry.QUERY_VALUE)
	if err != nil {
		return "", "", false
	}
	defer key.Close()

	val, _, err := key.GetIntegerValue("ProxyEnable")
	if err != nil || val == 0 {
		return "", "", false
	}
	server, _, err := key.GetStringValue("ProxyServer")
	if err != nil || server == "" {
		return "", "", false
	}
	override, _, _ := key.GetStringValue("ProxyOverride")
	return server, override, true
}
