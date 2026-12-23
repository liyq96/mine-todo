//go:build !windows

package config

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"os"
	"strings"
)

const (
	aesPrefix  = "enc:"
	aesKeySalt = "mine-todo-ai-key-v1"
)

func deriveLocalSecretKey() []byte {
	home, _ := os.UserHomeDir()
	cfgDir, _ := os.UserConfigDir()
	host, _ := os.Hostname()
	sum := sha256.Sum256([]byte(aesKeySalt + "|" + home + "|" + cfgDir + "|" + host))
	return sum[:]
}

func encryptSecret(plaintext string) (string, error) {
	trimmed := strings.TrimSpace(plaintext)
	if trimmed == "" {
		return "", nil
	}
	block, err := aes.NewCipher(deriveLocalSecretKey())
	if err != nil {
		return "", fmt.Errorf("init secret cipher: %w", err)
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", fmt.Errorf("init secret gcm: %w", err)
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return "", fmt.Errorf("generate secret nonce: %w", err)
	}
	sealed := gcm.Seal(nonce, nonce, []byte(trimmed), nil)
	return aesPrefix + base64.StdEncoding.EncodeToString(sealed), nil
}

func decryptSecret(encoded string) (string, error) {
	encoded = strings.TrimSpace(encoded)
	if encoded == "" {
		return "", nil
	}
	if !strings.HasPrefix(encoded, aesPrefix) {
		return "", errors.New("unsupported encrypted api key format")
	}
	raw, err := base64.StdEncoding.DecodeString(strings.TrimPrefix(encoded, aesPrefix))
	if err != nil {
		return "", fmt.Errorf("decode encrypted api key: %w", err)
	}
	block, err := aes.NewCipher(deriveLocalSecretKey())
	if err != nil {
		return "", fmt.Errorf("init secret cipher: %w", err)
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return "", fmt.Errorf("init secret gcm: %w", err)
	}
	if len(raw) < gcm.NonceSize() {
		return "", errors.New("encrypted api key is corrupted")
	}
	nonce := raw[:gcm.NonceSize()]
	ciphertext := raw[gcm.NonceSize():]
	plain, err := gcm.Open(nil, nonce, ciphertext, nil)
	if err != nil {
		return "", fmt.Errorf("decrypt api key: %w", err)
	}
	return string(plain), nil
}
