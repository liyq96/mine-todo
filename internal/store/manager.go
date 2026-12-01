package store

import (
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	_ "modernc.org/sqlite"

	"mine-todo/internal/config"
)

type Manager struct {
	db  *sql.DB
	cfg *config.AppConfig
}

func NewManager(cfg *config.AppConfig) (*Manager, error) {
	db, err := openDB(cfg.DBPath)
	if err != nil {
		return nil, err
	}
	return &Manager{db: db, cfg: cfg}, nil
}

func (m *Manager) Close() error {
	if m.db == nil {
		return nil
	}
	return m.db.Close()
}

func (m *Manager) Switch(cfg *config.AppConfig) error {
	db, err := openDB(cfg.DBPath)
	if err != nil {
		return err
	}

	oldDB := m.db
	m.db = db
	m.cfg = cfg

	if oldDB != nil {
		_ = oldDB.Close()
	}
	return nil
}

func (m *Manager) ListTrash() (*TrashData, error) {
	groups, err := m.listGroups(true)
	if err != nil {
		return nil, err
	}
	todos, err := m.listTodos(true)
	if err != nil {
		return nil, err
	}
	notes, err := m.listNotes(true)
	if err != nil {
		return nil, err
	}
	return &TrashData{Groups: groups, Todos: todos, Notes: notes}, nil
}

func touchTodo(tx *sql.Tx, todoID string, updatedAt time.Time) error {
	result, err := tx.Exec(`UPDATE todos SET updated_at = ? WHERE id = ?`, updatedAt, todoID)
	if err != nil {
		return fmt.Errorf("touch todo: %w", err)
	}

	rows, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if rows == 0 {
		return errors.New("todo not found")
	}

	return nil
}

func normalizeDateString(value string) interface{} {
	value = strings.TrimSpace(value)
	if value == "" {
		return nil
	}
	return value
}

func nullableString(value sql.NullString) string {
	if !value.Valid {
		return ""
	}
	return value.String
}

func normalizeMarkdown(markdown string) string {
	markdown = strings.ReplaceAll(markdown, "\r\n", "\n")
	markdown = strings.ReplaceAll(markdown, "\r", "\n")
	return markdown
}
