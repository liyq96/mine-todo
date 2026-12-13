//go:build !windows

package updater

import (
	"net/http"
	"net/url"
)

func resolveProxy(req *http.Request) (*url.URL, error) {
	return http.ProxyFromEnvironment(req)
}
