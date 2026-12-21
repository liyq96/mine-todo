package store

import (
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"
)

func (m *Manager) CreateTodoSubitem(input CreateTodoSubitemInput) (*Todo, error) {
	now := time.Now()
	id := fmt.Sprintf("%d", now.UnixNano())

	tx, err := m.db.Begin()
	if err != nil {
		return nil, fmt.Errorf("begin create subitem tx: %w", err)
	}

	if _, err := tx.Exec(`
		INSERT INTO todo_subitems (id, todo_id, content, is_completed, created_at, updated_at)
		VALUES (?, ?, ?, 0, ?, ?)
	`, id, input.TodoID, input.Content, now, now); err != nil {
		_ = tx.Rollback()
		return nil, fmt.Errorf("insert subitem: %w", err)
	}

	if err := touchTodo(tx, input.TodoID, now); err != nil {
		_ = tx.Rollback()
		return nil, err
	}

	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("commit create subitem: %w", err)
	}

	return m.findByID(input.TodoID)
}

func (m *Manager) DeleteTodoSubitems(input DeleteTodoSubitemsInput) (*Todo, error) {
	tx, err := m.db.Begin()
	if err != nil {
		return nil, fmt.Errorf("begin delete subitems tx: %w", err)
	}

	placeholders := make([]string, 0, len(input.IDs))
	args := make([]interface{}, 0, len(input.IDs)+1)
	args = append(args, input.TodoID)
	for _, id := range input.IDs {
		placeholders = append(placeholders, "?")
		args = append(args, id)
	}

	query := fmt.Sprintf(
		`DELETE FROM todo_subitems WHERE todo_id = ? AND id IN (%s)`,
		strings.Join(placeholders, ", "),
	)
	if _, err := tx.Exec(query, args...); err != nil {
		_ = tx.Rollback()
		return nil, fmt.Errorf("delete subitems: %w", err)
	}

	if err := touchTodo(tx, input.TodoID, time.Now()); err != nil {
		_ = tx.Rollback()
		return nil, err
	}

	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("commit delete subitems: %w", err)
	}

	return m.findByID(input.TodoID)
}

func (m *Manager) ToggleTodoSubitemCompleted(input ToggleTodoSubitemInput) (*Todo, error) {
	var current bool
	err := m.db.QueryRow(`
		SELECT is_completed
		FROM todo_subitems
		WHERE id = ? AND todo_id = ?
	`, input.ID, input.TodoID).Scan(&current)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, errors.New("todo subitem not found")
		}
		return nil, fmt.Errorf("query subitem: %w", err)
	}

	now := time.Now()
	tx, err := m.db.Begin()
	if err != nil {
		return nil, fmt.Errorf("begin toggle subitem tx: %w", err)
	}

	nextCompleted := !current
	nextProgress := 0
	if nextCompleted {
		nextProgress = 100
	}
	result, err := tx.Exec(`
		UPDATE todo_subitems
		SET is_completed = ?, progress = ?, updated_at = ?
		WHERE id = ? AND todo_id = ?
	`, nextCompleted, nextProgress, now, input.ID, input.TodoID)
	if err != nil {
		_ = tx.Rollback()
		return nil, fmt.Errorf("toggle subitem: %w", err)
	}

	rows, err := result.RowsAffected()
	if err != nil {
		_ = tx.Rollback()
		return nil, err
	}
	if rows == 0 {
		_ = tx.Rollback()
		return nil, errors.New("todo subitem not found")
	}

	if err := touchTodo(tx, input.TodoID, now); err != nil {
		_ = tx.Rollback()
		return nil, err
	}

	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("commit toggle subitem: %w", err)
	}

	return m.findByID(input.TodoID)
}

func (m *Manager) UpdateTodoSubitem(input UpdateTodoSubitemInput) (*Todo, error) {
	now := time.Now()
	tx, err := m.db.Begin()
	if err != nil {
		return nil, fmt.Errorf("begin update subitem tx: %w", err)
	}

	result, err := tx.Exec(`
		UPDATE todo_subitems
		SET content = ?, updated_at = ?
		WHERE id = ? AND todo_id = ?
	`, input.Content, now, input.ID, input.TodoID)
	if err != nil {
		_ = tx.Rollback()
		return nil, fmt.Errorf("update subitem: %w", err)
	}

	rows, err := result.RowsAffected()
	if err != nil {
		_ = tx.Rollback()
		return nil, err
	}
	if rows == 0 {
		_ = tx.Rollback()
		return nil, errors.New("todo subitem not found")
	}

	if _, err := tx.Exec(`
		UPDATE todo_work_logs
		SET subitem_title = ?
		WHERE todo_id = ? AND subitem_id = ?
	`, input.Content, input.TodoID, input.ID); err != nil {
		_ = tx.Rollback()
		return nil, fmt.Errorf("sync work log subitem title: %w", err)
	}

	if err := touchTodo(tx, input.TodoID, now); err != nil {
		_ = tx.Rollback()
		return nil, err
	}

	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("commit update subitem: %w", err)
	}

	return m.findByID(input.TodoID)
}

func (m *Manager) loadSubitems(todo *Todo) error {
	subitems, err := m.listSubitems(todo.ID)
	if err != nil {
		return err
	}
	todo.Subitems = subitems
	return nil
}

func (m *Manager) listSubitems(todoID string) ([]Subitem, error) {
	rows, err := m.db.Query(`
		SELECT id, todo_id, content, is_completed, progress, created_at, updated_at
		FROM todo_subitems
		WHERE todo_id = ?
		ORDER BY created_at ASC
	`, todoID)
	if err != nil {
		return nil, fmt.Errorf("query subitems: %w", err)
	}
	defer rows.Close()

	subitems := make([]Subitem, 0)
	for rows.Next() {
		var item Subitem
		if err := rows.Scan(
			&item.ID,
			&item.TodoID,
			&item.Content,
			&item.IsCompleted,
			&item.Progress,
			&item.CreatedAt,
			&item.UpdatedAt,
		); err != nil {
			return nil, fmt.Errorf("scan subitem: %w", err)
		}
		subitems = append(subitems, item)
	}

	return subitems, rows.Err()
}
