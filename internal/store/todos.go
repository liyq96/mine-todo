package store

import (
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"
)

func (m *Manager) ListTodos() ([]Todo, error) {
	return m.listTodos(false)
}

func (m *Manager) listTodos(trashed bool) ([]Todo, error) {
	rows, err := m.db.Query(`
		SELECT id, group_id, title, summary, detail_markdown, is_completed, progress, due_date,
			priority, reminder_at, sort_order, tags_json, is_favorite, is_archived,
			is_trashed, trashed_at, created_at, updated_at
		FROM todos
		WHERE is_trashed = ?
		ORDER BY sort_order ASC, created_at DESC
	`, trashed)
	if err != nil {
		return nil, fmt.Errorf("query todos: %w", err)
	}
	defer rows.Close()

	todos := make([]Todo, 0)
	for rows.Next() {
		var todo Todo
		var dueDate, reminderAt, tagsJSON sql.NullString
		var trashedAt sql.NullTime
		if err := rows.Scan(
			&todo.ID,
			&todo.GroupID,
			&todo.Title,
			&todo.Summary,
			&todo.DetailMarkdown,
			&todo.IsCompleted,
			&todo.Progress,
			&dueDate,
			&todo.Priority,
			&reminderAt,
			&todo.SortOrder,
			&tagsJSON,
			&todo.IsFavorite,
			&todo.IsArchived,
			&todo.IsTrashed,
			&trashedAt,
			&todo.CreatedAt,
			&todo.UpdatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan todo: %w", err)
		}
		todo.DueDate = normalizeDueDate(nullableString(dueDate))
		todo.ReminderAt = nullableString(reminderAt)
		todo.Tags = decodeStringList(nullableString(tagsJSON))
		if trashedAt.Valid {
			value := trashedAt.Time
			todo.TrashedAt = &value
		}
		todos = append(todos, todo)
	}

	if err := rows.Err(); err != nil {
		return nil, err
	}
	_ = rows.Close()
	if err := m.loadTodoDetails(todos); err != nil {
		return nil, err
	}
	return todos, nil
}

func (m *Manager) CreateTodo(input CreateTodoInput) (*Todo, error) {
	now := time.Now()
	id := fmt.Sprintf("%d", now.UnixNano())
	markdown := normalizeMarkdown(input.DetailMarkdown)
	dueDate := normalizeDateString(normalizeDueDate(input.DueDate))
	groupID, err := m.resolveGroupID(input.GroupID)
	if err != nil {
		return nil, err
	}

	tx, err := m.db.Begin()
	if err != nil {
		return nil, fmt.Errorf("begin create todo tx: %w", err)
	}
	var minOrder sql.NullInt64
	_ = tx.QueryRow(`SELECT MIN(sort_order) FROM todos WHERE is_trashed = 0`).Scan(&minOrder)
	nextOrder := 1
	if minOrder.Valid {
		nextOrder = int(minOrder.Int64) - 1
	}
	_, err = tx.Exec(`
		INSERT INTO todos (
			id, group_id, title, summary, detail_markdown, is_completed, due_date,
			priority, reminder_at, sort_order, tags_json, created_at, updated_at
		)
		VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)
	`, id, groupID, input.Title, input.Summary, markdown, dueDate,
		normalizePriority(input.Priority), normalizeDateString(input.ReminderAt),
		nextOrder, encodeStringList(input.Tags), now, now)
	if err != nil {
		_ = tx.Rollback()
		return nil, fmt.Errorf("insert todo: %w", err)
	}
	if err := replaceTodoNoteLinks(tx, id, input.NoteIDs); err != nil {
		_ = tx.Rollback()
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("commit create todo: %w", err)
	}

	return m.findByID(id)
}

func (m *Manager) UpdateTodo(input UpdateTodoInput) (*Todo, error) {
	markdown := normalizeMarkdown(input.DetailMarkdown)
	dueDate := normalizeDateString(normalizeDueDate(input.DueDate))
	groupID, err := m.resolveGroupID(input.GroupID)
	if err != nil {
		return nil, err
	}
	tx, err := m.db.Begin()
	if err != nil {
		return nil, fmt.Errorf("begin update todo tx: %w", err)
	}
	result, err := tx.Exec(`
		UPDATE todos
		SET group_id = ?, title = ?, summary = ?, detail_markdown = ?,
			due_date = ?, priority = ?, reminder_at = ?, tags_json = ?,
			is_favorite = ?, is_archived = ?, updated_at = ?
		WHERE id = ? AND is_trashed = 0
	`, groupID, input.Title, input.Summary, markdown, dueDate,
		normalizePriority(input.Priority), normalizeDateString(input.ReminderAt),
		encodeStringList(input.Tags),
		input.IsFavorite, input.IsArchived, time.Now(), input.ID)
	if err != nil {
		_ = tx.Rollback()
		return nil, fmt.Errorf("update todo: %w", err)
	}

	rows, err := result.RowsAffected()
	if err != nil {
		_ = tx.Rollback()
		return nil, err
	}
	if rows == 0 {
		_ = tx.Rollback()
		return nil, errors.New("todo not found")
	}
	if err := replaceTodoNoteLinks(tx, input.ID, input.NoteIDs); err != nil {
		_ = tx.Rollback()
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("commit update todo: %w", err)
	}

	return m.findByID(input.ID)
}

func (m *Manager) ReorderTodos(input ReorderTodosInput) ([]Todo, error) {
	var targetGroupID string
	if strings.TrimSpace(input.GroupID) != "" {
		resolved, err := m.resolveGroupID(input.GroupID)
		if err != nil {
			return nil, err
		}
		targetGroupID = resolved
	}

	tx, err := m.db.Begin()
	if err != nil {
		return nil, fmt.Errorf("begin reorder todos tx: %w", err)
	}
	defer tx.Rollback()

	now := time.Now()
	seen := make(map[string]bool, len(input.IDs))
	order := 1
	for _, rawID := range input.IDs {
		id := strings.TrimSpace(rawID)
		if id == "" || seen[id] {
			continue
		}
		seen[id] = true
		if targetGroupID != "" {
			if _, err := tx.Exec(`UPDATE todos SET group_id = ?, sort_order = ?, updated_at = ? WHERE id = ? AND is_trashed = 0`, targetGroupID, order, now, id); err != nil {
				return nil, fmt.Errorf("reorder todo with group tx: %w", err)
			}
		} else {
			if _, err := tx.Exec(`UPDATE todos SET sort_order = ?, updated_at = ? WHERE id = ? AND is_trashed = 0`, order, now, id); err != nil {
				return nil, fmt.Errorf("reorder todo tx: %w", err)
			}
		}
		order++
	}
	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("commit reorder todos tx: %w", err)
	}
	return m.ListTodos()
}

func (m *Manager) SnoozeTodoReminder(input SnoozeTodoReminderInput) (*Todo, error) {
	result, err := m.db.Exec(`
		UPDATE todos
		SET reminder_at = ?, updated_at = ?
		WHERE id = ? AND is_trashed = 0
	`, normalizeDateString(input.ReminderAt), time.Now(), input.ID)
	if err != nil {
		return nil, fmt.Errorf("snooze todo reminder: %w", err)
	}
	rows, err := result.RowsAffected()
	if err != nil {
		return nil, err
	}
	if rows == 0 {
		return nil, errors.New("todo not found")
	}
	return m.findByID(input.ID)
}

func (m *Manager) DeleteTodo(id string) error {
	result, err := m.db.Exec(`
		UPDATE todos SET is_trashed = 1, trashed_at = ?, trash_batch_id = NULL, updated_at = ?
		WHERE id = ? AND is_trashed = 0
	`, time.Now(), time.Now(), id)
	if err != nil {
		return fmt.Errorf("trash todo: %w", err)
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

func (m *Manager) ToggleTodoCompleted(id string) (*Todo, error) {
	result, err := m.db.Exec(`
		UPDATE todos
		SET is_completed = NOT is_completed,
			progress = CASE WHEN is_completed = 0 THEN 100 ELSE 0 END,
			updated_at = ?
		WHERE id = ? AND is_trashed = 0
	`, time.Now(), id)
	if err != nil {
		return nil, fmt.Errorf("toggle todo: %w", err)
	}
	rows, err := result.RowsAffected()
	if err != nil {
		return nil, fmt.Errorf("read toggle todo result: %w", err)
	}
	if rows == 0 {
		return nil, errors.New("todo not found")
	}

	return m.findByID(id)
}

func (m *Manager) findByID(id string) (*Todo, error) {
	var todo Todo
	var dueDate, reminderAt, tagsJSON sql.NullString
	var trashedAt sql.NullTime
	err := m.db.QueryRow(`
		SELECT id, group_id, title, summary, detail_markdown, is_completed, progress, due_date,
			priority, reminder_at, sort_order, tags_json, is_favorite, is_archived,
			is_trashed, trashed_at, created_at, updated_at
		FROM todos
		WHERE id = ?
	`, id).Scan(
		&todo.ID,
		&todo.GroupID,
		&todo.Title,
		&todo.Summary,
		&todo.DetailMarkdown,
		&todo.IsCompleted,
		&todo.Progress,
		&dueDate,
		&todo.Priority,
		&reminderAt,
		&todo.SortOrder,
		&tagsJSON,
		&todo.IsFavorite,
		&todo.IsArchived,
		&todo.IsTrashed,
		&trashedAt,
		&todo.CreatedAt,
		&todo.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, errors.New("todo not found")
		}
		return nil, fmt.Errorf("query todo: %w", err)
	}
	todo.DueDate = normalizeDueDate(nullableString(dueDate))
	todo.ReminderAt = nullableString(reminderAt)
	todo.Tags = decodeStringList(nullableString(tagsJSON))
	if trashedAt.Valid {
		value := trashedAt.Time
		todo.TrashedAt = &value
	}
	if err := m.loadSubitems(&todo); err != nil {
		return nil, err
	}
	if err := m.loadWorkLogs(&todo); err != nil {
		return nil, err
	}
	if err := m.loadTodoNoteIDs(&todo); err != nil {
		return nil, err
	}
	return &todo, nil
}
