package store

import (
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"
)

func (m *Manager) ListGroups() ([]Group, error) {
	return m.listGroups(false)
}

func (m *Manager) listGroups(trashed bool) ([]Group, error) {
	rows, err := m.db.Query(`
		SELECT id, name, sort_order, is_trashed, trashed_at, created_at, updated_at
		FROM todo_groups
		WHERE is_trashed = ?
		ORDER BY sort_order ASC, created_at ASC
	`, trashed)
	if err != nil {
		return nil, fmt.Errorf("query groups: %w", err)
	}
	defer rows.Close()

	groups := make([]Group, 0)
	for rows.Next() {
		var group Group
		var trashedAt sql.NullTime
		if err := rows.Scan(
			&group.ID,
			&group.Name,
			&group.SortOrder,
			&group.IsTrashed,
			&trashedAt,
			&group.CreatedAt,
			&group.UpdatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan group: %w", err)
		}
		if trashedAt.Valid {
			value := trashedAt.Time
			group.TrashedAt = &value
		}
		groups = append(groups, group)
	}

	return groups, rows.Err()
}

func (m *Manager) CreateGroup(input CreateGroupInput) (*Group, error) {
	now := time.Now()
	id := fmt.Sprintf("group-%d", now.UnixNano())
	var maxOrder int
	_ = m.db.QueryRow(`SELECT COALESCE(MAX(sort_order), 0) FROM todo_groups`).Scan(&maxOrder)
	result, err := m.db.Exec(`
		INSERT INTO todo_groups (id, name, sort_order, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?)
	`, id, input.Name, maxOrder+1, now, now)
	if err != nil {
		return nil, fmt.Errorf("insert group: %w", err)
	}

	rows, err := result.RowsAffected()
	if err != nil {
		return nil, err
	}
	if rows == 0 {
		return nil, errors.New("group not created")
	}

	return m.findGroupByID(id)
}

func (m *Manager) UpdateGroup(input UpdateGroupInput) (*Group, error) {
	if input.ID == defaultGroupID {
		return nil, errors.New("default group cannot be renamed")
	}

	result, err := m.db.Exec(`
		UPDATE todo_groups
		SET name = ?, updated_at = ?
		WHERE id = ?
	`, input.Name, time.Now(), input.ID)
	if err != nil {
		return nil, fmt.Errorf("update group: %w", err)
	}

	rows, err := result.RowsAffected()
	if err != nil {
		return nil, err
	}
	if rows == 0 {
		return nil, errors.New("group not found")
	}

	return m.findGroupByID(input.ID)
}

func (m *Manager) ReorderGroups(input ReorderGroupsInput) ([]Group, error) {
	tx, err := m.db.Begin()
	if err != nil {
		return nil, fmt.Errorf("begin reorder groups tx: %w", err)
	}
	defer tx.Rollback()

	now := time.Now()
	order := 1
	seen := make(map[string]bool, len(input.IDs))
	if _, err := tx.Exec(`UPDATE todo_groups SET sort_order = 0 WHERE id = ?`, defaultGroupID); err != nil {
		return nil, fmt.Errorf("pin default group sort order tx: %w", err)
	}
	seen[defaultGroupID] = true

	for _, rawID := range input.IDs {
		id := strings.TrimSpace(rawID)
		if id == "" || seen[id] {
			continue
		}
		seen[id] = true
		if _, err := tx.Exec(`UPDATE todo_groups SET sort_order = ?, updated_at = ? WHERE id = ? AND is_trashed = 0`, order, now, id); err != nil {
			return nil, fmt.Errorf("reorder group tx: %w", err)
		}
		order++
	}
	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("commit reorder groups tx: %w", err)
	}
	return m.ListGroups()
}

func (m *Manager) DeleteGroup(input DeleteGroupInput) error {
	if input.ID == defaultGroupID {
		return errors.New("default group cannot be deleted")
	}

	tx, err := m.db.Begin()
	if err != nil {
		return fmt.Errorf("begin delete group tx: %w", err)
	}

	if input.DeleteTodos {
		batchID := fmt.Sprintf("group-trash-%d", time.Now().UnixNano())
		if _, err := tx.Exec(`
			UPDATE todos SET is_trashed = 1, trashed_at = ?, updated_at = ?, trash_batch_id = ?
			WHERE group_id = ? AND is_trashed = 0
		`, time.Now(), time.Now(), batchID, input.ID); err != nil {
			_ = tx.Rollback()
			return fmt.Errorf("trash group todos: %w", err)
		}
		if _, err := tx.Exec(`UPDATE todo_groups SET trash_batch_id = ? WHERE id = ? AND is_trashed = 0`, batchID, input.ID); err != nil {
			_ = tx.Rollback()
			return fmt.Errorf("record group trash batch tx: %w", err)
		}
	} else {
		if _, err := tx.Exec(`UPDATE todos SET group_id = ?, updated_at = ? WHERE group_id = ? AND is_trashed = 0`, defaultGroupID, time.Now(), input.ID); err != nil {
			_ = tx.Rollback()
			return fmt.Errorf("reassign group todos: %w", err)
		}
	}

	result, err := tx.Exec(`
		UPDATE todo_groups SET is_trashed = 1, trashed_at = ?, updated_at = ?
		WHERE id = ? AND is_trashed = 0
	`, time.Now(), time.Now(), input.ID)
	if err != nil {
		_ = tx.Rollback()
		return fmt.Errorf("delete group: %w", err)
	}

	rows, err := result.RowsAffected()
	if err != nil {
		_ = tx.Rollback()
		return err
	}
	if rows == 0 {
		_ = tx.Rollback()
		return errors.New("group not found")
	}

	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit delete group: %w", err)
	}

	return nil
}

func (m *Manager) findGroupByID(id string) (*Group, error) {
	var group Group
	var trashedAt sql.NullTime
	err := m.db.QueryRow(`
		SELECT id, name, sort_order, is_trashed, trashed_at, created_at, updated_at
		FROM todo_groups
		WHERE id = ?
	`, id).Scan(
		&group.ID,
		&group.Name,
		&group.SortOrder,
		&group.IsTrashed,
		&trashedAt,
		&group.CreatedAt,
		&group.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, errors.New("group not found")
		}
		return nil, fmt.Errorf("query group: %w", err)
	}
	if trashedAt.Valid {
		value := trashedAt.Time
		group.TrashedAt = &value
	}
	return &group, nil
}

func (m *Manager) resolveGroupID(groupID string) (string, error) {
	groupID = strings.TrimSpace(groupID)
	if groupID == "" {
		return defaultGroupID, nil
	}

	var count int
	if err := m.db.QueryRow(`SELECT COUNT(1) FROM todo_groups WHERE id = ? AND is_trashed = 0`, groupID).Scan(&count); err != nil {
		return "", fmt.Errorf("check group: %w", err)
	}
	if count == 0 {
		return "", errors.New("group not found")
	}
	return groupID, nil
}
