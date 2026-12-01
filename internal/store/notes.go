package store

import (
	"database/sql"
	"errors"
	"fmt"
	"time"
)

func (m *Manager) ListNotes() ([]Note, error) {
	return m.listNotes(false)
}

func (m *Manager) listNotes(trashed bool) ([]Note, error) {
	rows, err := m.db.Query(`
		SELECT id, title, content_markdown, tags_json, internal_links_json, is_pinned, is_favorite,
			is_archived, is_trashed, trashed_at, created_at, updated_at
		FROM notes
		WHERE is_trashed = ?
		ORDER BY updated_at DESC
	`, trashed)
	if err != nil {
		return nil, fmt.Errorf("query notes: %w", err)
	}
	defer rows.Close()

	notes := make([]Note, 0)
	for rows.Next() {
		var note Note
		var tagsJSON sql.NullString
		var internalLinksJSON string
		var trashedAt sql.NullTime
		if err := rows.Scan(
			&note.ID,
			&note.Title,
			&note.ContentMarkdown,
			&tagsJSON,
			&internalLinksJSON,
			&note.IsPinned,
			&note.IsFavorite,
			&note.IsArchived,
			&note.IsTrashed,
			&trashedAt,
			&note.CreatedAt,
			&note.UpdatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan note: %w", err)
		}
		note.Tags = decodeStringList(nullableString(tagsJSON))
		note.InternalLinks, err = decodeNoteLinks(internalLinksJSON)
		if err != nil {
			return nil, err
		}
		if trashedAt.Valid {
			value := trashedAt.Time
			note.TrashedAt = &value
		}
		notes = append(notes, note)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}
	_ = rows.Close()
	if err := m.loadNoteDetails(notes); err != nil {
		return nil, err
	}
	return notes, nil
}

func (m *Manager) CreateNote(input CreateNoteInput) (*Note, error) {
	now := time.Now()
	id := fmt.Sprintf("note-%d", now.UnixNano())
	tx, err := m.db.Begin()
	if err != nil {
		return nil, fmt.Errorf("begin create note tx: %w", err)
	}
	defer tx.Rollback()
	if _, err := tx.Exec(`
		INSERT INTO notes (id, title, content_markdown, tags_json, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?)
	`, id, input.Title, normalizeMarkdown(input.ContentMarkdown), encodeStringList(input.Tags), now, now); err != nil {
		return nil, fmt.Errorf("insert note: %w", err)
	}
	if err := bindAllNoteReferences(tx); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("commit create note tx: %w", err)
	}

	return m.findNoteByID(id)
}

func (m *Manager) UpdateNote(input UpdateNoteInput) (*Note, error) {
	tx, err := m.db.Begin()
	if err != nil {
		return nil, fmt.Errorf("begin update note tx: %w", err)
	}
	defer tx.Rollback()
	var oldTitle string
	if err := tx.QueryRow(`SELECT title FROM notes WHERE id = ? AND is_trashed = 0`, input.ID).Scan(&oldTitle); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, errors.New("note not found")
		}
		return nil, fmt.Errorf("query note title tx: %w", err)
	}
	if oldTitle != input.Title {
		if err := bindAllNoteReferences(tx); err != nil {
			return nil, err
		}
	}
	result, err := tx.Exec(`
		UPDATE notes
		SET title = ?, content_markdown = ?, tags_json = ?, is_pinned = ?,
			is_favorite = ?, is_archived = ?, updated_at = ?
		WHERE id = ? AND is_trashed = 0
	`, input.Title, normalizeMarkdown(input.ContentMarkdown), encodeStringList(input.Tags),
		input.IsPinned, input.IsFavorite, input.IsArchived, time.Now(), input.ID)
	if err != nil {
		_ = tx.Rollback()
		return nil, fmt.Errorf("update note: %w", err)
	}

	rows, err := result.RowsAffected()
	if err != nil {
		_ = tx.Rollback()
		return nil, err
	}
	if rows == 0 {
		_ = tx.Rollback()
		return nil, errors.New("note not found")
	}
	if err := replaceNoteTodoLinks(tx, input.ID, input.TodoIDs); err != nil {
		_ = tx.Rollback()
		return nil, err
	}
	if err := refreshNoteBindings(tx, input.ID, input.ContentMarkdown); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("commit update note: %w", err)
	}

	return m.findNoteByID(input.ID)
}

func (m *Manager) DeleteNote(id string) error {
	result, err := m.db.Exec(`
		UPDATE notes SET is_trashed = 1, trashed_at = ?, updated_at = ?
		WHERE id = ? AND is_trashed = 0
	`, time.Now(), time.Now(), id)
	if err != nil {
		return fmt.Errorf("trash note: %w", err)
	}

	rows, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if rows == 0 {
		return errors.New("note not found")
	}
	return nil
}

func (m *Manager) findNoteByID(id string) (*Note, error) {
	var note Note
	var tagsJSON sql.NullString
	var internalLinksJSON string
	var trashedAt sql.NullTime
	err := m.db.QueryRow(`
		SELECT id, title, content_markdown, tags_json, internal_links_json, is_pinned, is_favorite,
			is_archived, is_trashed, trashed_at, created_at, updated_at
		FROM notes
		WHERE id = ?
	`, id).Scan(
		&note.ID,
		&note.Title,
		&note.ContentMarkdown,
		&tagsJSON,
		&internalLinksJSON,
		&note.IsPinned,
		&note.IsFavorite,
		&note.IsArchived,
		&note.IsTrashed,
		&trashedAt,
		&note.CreatedAt,
		&note.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, errors.New("note not found")
		}
		return nil, fmt.Errorf("query note: %w", err)
	}
	note.Tags = decodeStringList(nullableString(tagsJSON))
	note.InternalLinks, err = decodeNoteLinks(internalLinksJSON)
	if err != nil {
		return nil, err
	}
	if trashedAt.Valid {
		value := trashedAt.Time
		note.TrashedAt = &value
	}
	if err := m.loadNoteTodoIDs(&note); err != nil {
		return nil, err
	}
	return &note, nil
}
