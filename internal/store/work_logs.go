package store

import (
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"
)

func clampProgress(value int) int {
	if value < 0 {
		return 0
	}
	if value > 100 {
		return 100
	}
	return value
}

func effectiveProgress(progress int, completed bool) int {
	if completed {
		return 100
	}
	return clampProgress(progress)
}

func (m *Manager) CreateTodoWorkLog(input CreateTodoWorkLogInput) (*Todo, error) {
	now := time.Now()
	logID := fmt.Sprintf("log-%d", now.UnixNano())

	tx, err := m.db.Begin()
	if err != nil {
		return nil, fmt.Errorf("begin create work log tx: %w", err)
	}

	var todoCompleted bool
	var todoProgress int
	if err := tx.QueryRow(`
		SELECT is_completed, progress
		FROM todos
		WHERE id = ? AND is_trashed = 0
	`, input.TodoID).Scan(&todoCompleted, &todoProgress); err != nil {
		_ = tx.Rollback()
		if errors.Is(err, sql.ErrNoRows) {
			return nil, errors.New("todo not found")
		}
		return nil, fmt.Errorf("query todo for work log: %w", err)
	}

	var subitemCount int
	if err := tx.QueryRow(`SELECT COUNT(1) FROM todo_subitems WHERE todo_id = ?`, input.TodoID).Scan(&subitemCount); err != nil {
		_ = tx.Rollback()
		return nil, fmt.Errorf("count todo subitems for work log: %w", err)
	}

	var subitemIDArg interface{}
	var subitemTitle string
	var progressBeforeArg interface{}
	var progressAfterArg interface{}

	if input.SubitemID != "" {
		var subContent string
		var subCompleted bool
		var subProgress int
		if err := tx.QueryRow(`
			SELECT content, is_completed, progress
			FROM todo_subitems
			WHERE id = ? AND todo_id = ?
		`, input.SubitemID, input.TodoID).Scan(&subContent, &subCompleted, &subProgress); err != nil {
			_ = tx.Rollback()
			if errors.Is(err, sql.ErrNoRows) {
				return nil, errors.New("todo subitem not found")
			}
			return nil, fmt.Errorf("query subitem for work log: %w", err)
		}
		subitemIDArg = input.SubitemID
		subitemTitle = subContent

		if input.UpdateProgress {
			before := effectiveProgress(subProgress, subCompleted)
			after := clampProgress(input.Progress)
			progressBeforeArg = before
			progressAfterArg = after
			if _, err := tx.Exec(`
				UPDATE todo_subitems
				SET progress = ?, is_completed = ?, updated_at = ?
				WHERE id = ? AND todo_id = ?
			`, after, after >= 100, now, input.SubitemID, input.TodoID); err != nil {
				_ = tx.Rollback()
				return nil, fmt.Errorf("update subitem progress: %w", err)
			}
		}
	} else if input.UpdateProgress && subitemCount == 0 {
		before := effectiveProgress(todoProgress, todoCompleted)
		after := clampProgress(input.Progress)
		progressBeforeArg = before
		progressAfterArg = after
		if _, err := tx.Exec(`
			UPDATE todos
			SET progress = ?, is_completed = ?, updated_at = ?
			WHERE id = ? AND is_trashed = 0
		`, after, after >= 100, now, input.TodoID); err != nil {
			_ = tx.Rollback()
			return nil, fmt.Errorf("update todo progress: %w", err)
		}
	}

	if _, err := tx.Exec(`
		INSERT INTO todo_work_logs (
			id, todo_id, subitem_id, subitem_title, content, remark,
			progress_before, progress_after, created_at, updated_at
		)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
	`, logID, input.TodoID, subitemIDArg, subitemTitle, input.Content, input.Remark,
		progressBeforeArg, progressAfterArg, now, now); err != nil {
		_ = tx.Rollback()
		return nil, fmt.Errorf("insert work log: %w", err)
	}

	if err := touchTodo(tx, input.TodoID, now); err != nil {
		_ = tx.Rollback()
		return nil, err
	}

	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("commit create work log tx: %w", err)
	}

	return m.findByID(input.TodoID)
}

func (m *Manager) UpdateTodoWorkLog(input UpdateTodoWorkLogInput) (*Todo, error) {
	now := time.Now()
	tx, err := m.db.Begin()
	if err != nil {
		return nil, fmt.Errorf("begin update work log tx: %w", err)
	}

	result, err := tx.Exec(`
		UPDATE todo_work_logs
		SET content = ?, remark = ?, updated_at = ?
		WHERE id = ? AND todo_id = ?
	`, input.Content, input.Remark, now, input.ID, input.TodoID)
	if err != nil {
		_ = tx.Rollback()
		return nil, fmt.Errorf("update work log: %w", err)
	}

	rows, err := result.RowsAffected()
	if err != nil {
		_ = tx.Rollback()
		return nil, err
	}
	if rows == 0 {
		_ = tx.Rollback()
		return nil, errors.New("work log not found")
	}

	if err := touchTodo(tx, input.TodoID, now); err != nil {
		_ = tx.Rollback()
		return nil, err
	}

	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("commit update work log tx: %w", err)
	}

	return m.findByID(input.TodoID)
}

func (m *Manager) DeleteTodoWorkLog(input DeleteTodoWorkLogInput) (*Todo, error) {
	now := time.Now()
	tx, err := m.db.Begin()
	if err != nil {
		return nil, fmt.Errorf("begin delete work log tx: %w", err)
	}

	result, err := tx.Exec(`
		DELETE FROM todo_work_logs
		WHERE id = ? AND todo_id = ?
	`, input.ID, input.TodoID)
	if err != nil {
		_ = tx.Rollback()
		return nil, fmt.Errorf("delete work log: %w", err)
	}

	rows, err := result.RowsAffected()
	if err != nil {
		_ = tx.Rollback()
		return nil, err
	}
	if rows == 0 {
		_ = tx.Rollback()
		return nil, errors.New("work log not found")
	}

	if err := touchTodo(tx, input.TodoID, now); err != nil {
		_ = tx.Rollback()
		return nil, err
	}

	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("commit delete work log tx: %w", err)
	}

	return m.findByID(input.TodoID)
}

func (m *Manager) loadWorkLogs(todo *Todo) error {
	logs, err := m.listWorkLogs(todo.ID)
	if err != nil {
		return err
	}
	todo.WorkLogs = logs
	return nil
}

func (m *Manager) listWorkLogs(todoID string) ([]WorkLog, error) {
	rows, err := m.db.Query(`
		SELECT id, todo_id, subitem_id, subitem_title, content, remark,
			progress_before, progress_after, created_at, updated_at
		FROM todo_work_logs
		WHERE todo_id = ?
		ORDER BY created_at DESC, id DESC
	`, todoID)
	if err != nil {
		return nil, fmt.Errorf("query work logs: %w", err)
	}
	defer rows.Close()

	logs := make([]WorkLog, 0)
	for rows.Next() {
		item, err := scanWorkLog(rows)
		if err != nil {
			return nil, fmt.Errorf("scan work log: %w", err)
		}
		logs = append(logs, item)
	}
	return logs, rows.Err()
}

func scanWorkLog(scanner interface{ Scan(dest ...any) error }) (WorkLog, error) {
	var item WorkLog
	var subitemID sql.NullString
	var before, after sql.NullInt64
	if err := scanner.Scan(
		&item.ID,
		&item.TodoID,
		&subitemID,
		&item.SubitemTitle,
		&item.Content,
		&item.Remark,
		&before,
		&after,
		&item.CreatedAt,
		&item.UpdatedAt,
	); err != nil {
		return WorkLog{}, err
	}
	item.SubitemID = strings.TrimSpace(nullableString(subitemID))
	if before.Valid {
		v := int(before.Int64)
		item.ProgressBefore = &v
	}
	if after.Valid {
		v := int(after.Int64)
		item.ProgressAfter = &v
	}
	return item, nil
}
