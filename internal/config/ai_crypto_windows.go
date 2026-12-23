//go:build windows

package config

import (
	"encoding/base64"
	"errors"
	"fmt"
	"strings"
	"unsafe"

	"golang.org/x/sys/windows"
)

const (
	dpapiPrefix  = "dpapi:"
	dpapiEntropy = "mine-todo-ai-key-v1"
)

func encryptSecret(plaintext string) (string, error) {
	trimmed := strings.TrimSpace(plaintext)
	if trimmed == "" {
		return "", nil
	}
	raw := []byte(trimmed)
	entropy := []byte(dpapiEntropy)
	inBlob := &windows.DataBlob{
		Size: uint32(len(raw)),
		Data: &raw[0],
	}
	entropyBlob := &windows.DataBlob{
		Size: uint32(len(entropy)),
		Data: &entropy[0],
	}
	var outBlob windows.DataBlob
	if err := windows.CryptProtectData(inBlob, nil, entropyBlob, 0, nil, windows.CRYPTPROTECT_UI_FORBIDDEN, &outBlob); err != nil {
		return "", fmt.Errorf("encrypt api key: %w", err)
	}
	defer func() {
		if outBlob.Data != nil {
			_, _ = windows.LocalFree(windows.Handle(unsafe.Pointer(outBlob.Data)))
		}
	}()
	cipherBytes := append([]byte(nil), unsafe.Slice(outBlob.Data, outBlob.Size)...)
	return dpapiPrefix + base64.StdEncoding.EncodeToString(cipherBytes), nil
}

func decryptSecret(encoded string) (string, error) {
	encoded = strings.TrimSpace(encoded)
	if encoded == "" {
		return "", nil
	}
	if !strings.HasPrefix(encoded, dpapiPrefix) {
		return "", errors.New("unsupported encrypted api key format")
	}
	cipherBytes, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(encoded, dpapiPrefix))
	if err != nil {
		return "", fmt.Errorf("decode encrypted api key: %w", err)
	}
	if len(cipherBytes) == 0 {
		return "", nil
	}
	entropy := []byte(dpapiEntropy)
	inBlob := &windows.DataBlob{
		Size: uint32(len(cipherBytes)),
		Data: &cipherBytes[0],
	}
	entropyBlob := &windows.DataBlob{
		Size: uint32(len(entropy)),
		Data: &entropy[0],
	}
	var outBlob windows.DataBlob
	if err := windows.CryptUnprotectData(inBlob, nil, entropyBlob, 0, nil, windows.CRYPTPROTECT_UI_FORBIDDEN, &outBlob); err != nil {
		return "", fmt.Errorf("decrypt api key: %w", err)
	}
	defer func() {
		if outBlob.Data != nil {
			_, _ = windows.LocalFree(windows.Handle(unsafe.Pointer(outBlob.Data)))
		}
	}()
	plainBytes := append([]byte(nil), unsafe.Slice(outBlob.Data, outBlob.Size)...)
	return string(plainBytes), nil
}
