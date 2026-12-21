package store

import (
	"database/sql"
	"fmt"
	"strings"
	"time"
)

const (
	defaultGroupID   = "default"
	defaultGroupName = "默认分组"
)

func openDB(path string) (*sql.DB, error) {
	db, err := sql.Open("sqlite", path)
	if err != nil {
		return nil, fmt.Errorf("open sqlite: %w", err)
	}
	db.SetMaxOpenConns(1)
	if _, err := db.Exec(`PRAGMA busy_timeout = 5000`); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("set sqlite busy timeout: %w", err)
	}

	if _, err := db.Exec(`
		CREATE TABLE IF NOT EXISTS todo_groups (
			id TEXT PRIMARY KEY,
			name TEXT NOT NULL,
			sort_order INTEGER NOT NULL DEFAULT 0,
			is_trashed INTEGER NOT NULL DEFAULT 0,
			trashed_at TIMESTAMP NULL,
			created_at TIMESTAMP NOT NULL,
			updated_at TIMESTAMP NOT NULL
		)
	`); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("create todo_groups table: %w", err)
	}

	if _, err := db.Exec(`
		CREATE TABLE IF NOT EXISTS todos (
			id TEXT PRIMARY KEY,
			group_id TEXT NOT NULL DEFAULT '',
			title TEXT NOT NULL,
			summary TEXT NOT NULL DEFAULT '',
			detail_markdown TEXT NOT NULL DEFAULT '',
			is_completed INTEGER NOT NULL DEFAULT 0,
			progress INTEGER NOT NULL DEFAULT 0,
			due_date TEXT NULL,
			priority TEXT NOT NULL DEFAULT 'q4',
			reminder_at TEXT NULL,
			sort_order INTEGER NOT NULL DEFAULT 0,
			tags_json TEXT NOT NULL DEFAULT '[]',
			is_favorite INTEGER NOT NULL DEFAULT 0,
			is_archived INTEGER NOT NULL DEFAULT 0,
			is_trashed INTEGER NOT NULL DEFAULT 0,
			trashed_at TIMESTAMP NULL,
			created_at TIMESTAMP NOT NULL,
			updated_at TIMESTAMP NOT NULL
		)
	`); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("create todos table: %w", err)
	}

	if err := ensureTodoSchema(db); err != nil {
		_ = db.Close()
		return nil, err
	}
	if err := ensureDefaultGroup(db); err != nil {
		_ = db.Close()
		return nil, err
	}
	if err := ensureTodoGroupAssignments(db); err != nil {
		_ = db.Close()
		return nil, err
	}

	if _, err := db.Exec(`
		CREATE TABLE IF NOT EXISTS todo_subitems (
			id TEXT PRIMARY KEY,
			todo_id TEXT NOT NULL,
			content TEXT NOT NULL,
			is_completed INTEGER NOT NULL DEFAULT 0,
			progress INTEGER NOT NULL DEFAULT 0,
			created_at TIMESTAMP NOT NULL,
			updated_at TIMESTAMP NOT NULL
		)
	`); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("create todo_subitems table: %w", err)
	}

	if _, err := db.Exec(`
		CREATE TABLE IF NOT EXISTS todo_work_logs (
			id TEXT PRIMARY KEY,
			todo_id TEXT NOT NULL,
			subitem_id TEXT NULL,
			subitem_title TEXT NOT NULL DEFAULT '',
			content TEXT NOT NULL,
			remark TEXT NOT NULL DEFAULT '',
			progress_before INTEGER NULL,
			progress_after INTEGER NULL,
			created_at TIMESTAMP NOT NULL,
			updated_at TIMESTAMP NOT NULL
		)
	`); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("create todo_work_logs table: %w", err)
	}

	if _, err := db.Exec(`
		CREATE TABLE IF NOT EXISTS notes (
			id TEXT PRIMARY KEY,
			title TEXT NOT NULL,
			content_markdown TEXT NOT NULL DEFAULT '',
			tags_json TEXT NOT NULL DEFAULT '[]',
			is_pinned INTEGER NOT NULL DEFAULT 0,
			is_favorite INTEGER NOT NULL DEFAULT 0,
			is_archived INTEGER NOT NULL DEFAULT 0,
			is_trashed INTEGER NOT NULL DEFAULT 0,
			trashed_at TIMESTAMP NULL,
			created_at TIMESTAMP NOT NULL,
			updated_at TIMESTAMP NOT NULL
		)
	`); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("create notes table: %w", err)
	}

	if err := ensureProductivitySchema(db); err != nil {
		_ = db.Close()
		return nil, err
	}

	if _, err := db.Exec(`
		CREATE TABLE IF NOT EXISTS todo_note_links (
			todo_id TEXT NOT NULL,
			note_id TEXT NOT NULL,
			created_at TIMESTAMP NOT NULL,
			PRIMARY KEY (todo_id, note_id)
		)
	`); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("create todo_note_links table: %w", err)
	}

	if _, err := db.Exec(`
		CREATE INDEX IF NOT EXISTS idx_todo_subitems_todo_created_at
		ON todo_subitems (todo_id, created_at)
	`); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("create todo_subitems index: %w", err)
	}

	if _, err := db.Exec(`
		CREATE INDEX IF NOT EXISTS idx_todo_work_logs_todo_created_at
		ON todo_work_logs (todo_id, created_at DESC)
	`); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("create todo_work_logs index: %w", err)
	}

	if _, err := db.Exec(`
		CREATE INDEX IF NOT EXISTS idx_notes_updated_at
		ON notes (updated_at DESC)
	`); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("create notes index: %w", err)
	}

	if err := initializeSortOrders(db); err != nil {
		_ = db.Close()
		return nil, err
	}
	if err := initializeNoteBindings(db); err != nil {
		_ = db.Close()
		return nil, err
	}
	if err := purgeExpiredTrash(db, time.Now().AddDate(0, 0, -trashRetentionDays)); err != nil {
		_ = db.Close()
		return nil, err
	}

	return db, nil
}

func ensureTodoSchema(db *sql.DB) error {
	if _, err := db.Exec(`ALTER TABLE todos ADD COLUMN due_date TEXT NULL`); err != nil {
		errText := strings.ToLower(err.Error())
		if !strings.Contains(errText, "duplicate column name") {
			return fmt.Errorf("ensure due_date column: %w", err)
		}
	}
	if _, err := db.Exec(`ALTER TABLE todos ADD COLUMN group_id TEXT NOT NULL DEFAULT ''`); err != nil {
		errText := strings.ToLower(err.Error())
		if !strings.Contains(errText, "duplicate column name") {
			return fmt.Errorf("ensure group_id column: %w", err)
		}
	}
	return nil
}

func ensureProductivitySchema(db *sql.DB) error {
	columns := []struct {
		table      string
		definition string
		label      string
	}{
		{"todo_groups", "sort_order INTEGER NOT NULL DEFAULT 0", "group sort_order"},
		{"todo_groups", "is_trashed INTEGER NOT NULL DEFAULT 0", "group is_trashed"},
		{"todo_groups", "trashed_at TIMESTAMP NULL", "group trashed_at"},
		{"todo_groups", "trash_batch_id TEXT NULL", "group trash_batch_id"},
		{"todos", "priority TEXT NOT NULL DEFAULT 'q4'", "todo priority"},
		{"todos", "progress INTEGER NOT NULL DEFAULT 0", "todo progress"},
		{"todos", "reminder_at TEXT NULL", "todo reminder_at"},
		{"todos", "sort_order INTEGER NOT NULL DEFAULT 0", "todo sort_order"},
		{"todos", "tags_json TEXT NOT NULL DEFAULT '[]'", "todo tags_json"},
		{"todos", "is_favorite INTEGER NOT NULL DEFAULT 0", "todo is_favorite"},
		{"todos", "is_archived INTEGER NOT NULL DEFAULT 0", "todo is_archived"},
		{"todos", "is_trashed INTEGER NOT NULL DEFAULT 0", "todo is_trashed"},
		{"todos", "trashed_at TIMESTAMP NULL", "todo trashed_at"},
		{"todos", "trash_batch_id TEXT NULL", "todo trash_batch_id"},
		{"todo_subitems", "progress INTEGER NOT NULL DEFAULT 0", "subitem progress"},
		{"notes", "tags_json TEXT NOT NULL DEFAULT '[]'", "note tags_json"},
		{"notes", "internal_links_json TEXT NOT NULL DEFAULT '[]'", "note internal_links_json"},
		{"notes", "is_pinned INTEGER NOT NULL DEFAULT 0", "note is_pinned"},
		{"notes", "is_favorite INTEGER NOT NULL DEFAULT 0", "note is_favorite"},
		{"notes", "is_archived INTEGER NOT NULL DEFAULT 0", "note is_archived"},
		{"notes", "is_trashed INTEGER NOT NULL DEFAULT 0", "note is_trashed"},
		{"notes", "trashed_at TIMESTAMP NULL", "note trashed_at"},
	}
	for _, column := range columns {
		if _, err := db.Exec(fmt.Sprintf("ALTER TABLE %s ADD COLUMN %s", column.table, column.definition)); err != nil {
			errText := strings.ToLower(err.Error())
			if !strings.Contains(errText, "duplicate column name") {
				return fmt.Errorf("ensure %s column: %w", column.label, err)
			}
		}
	}
	if _, err := db.Exec(`
		UPDATE todos
		SET priority = CASE LOWER(TRIM(priority))
			WHEN 'q1' THEN 'q1'
			WHEN 'high' THEN 'q1'
			WHEN 'q2' THEN 'q2'
			WHEN 'medium' THEN 'q2'
			WHEN 'q3' THEN 'q3'
			WHEN 'q4' THEN 'q4'
			WHEN 'normal' THEN 'q4'
			ELSE 'q4'
		END
	`); err != nil {
		return fmt.Errorf("migrate todo priorities: %w", err)
	}
	if _, err := db.Exec(`UPDATE todo_groups SET is_trashed = 0, trashed_at = NULL WHERE id = ?`, defaultGroupID); err != nil {
		return fmt.Errorf("restore default group: %w", err)
	}
	if _, err := db.Exec(`UPDATE todos SET progress = 100 WHERE is_completed = 1 AND progress = 0`); err != nil {
		return fmt.Errorf("backfill todo progress: %w", err)
	}
	if _, err := db.Exec(`UPDATE todo_subitems SET progress = 100 WHERE is_completed = 1 AND progress = 0`); err != nil {
		return fmt.Errorf("backfill subitem progress: %w", err)
	}
	return removeLegacyTodoRepeatColumn(db)
}

func initializeSortOrders(db *sql.DB) error {
	var nonZeroGroups int
	if err := db.QueryRow(`SELECT COUNT(1) FROM todo_groups WHERE sort_order <> 0`).Scan(&nonZeroGroups); err != nil {
		return fmt.Errorf("check group sort orders: %w", err)
	}
	if nonZeroGroups == 0 {
		rows, err := db.Query(`SELECT id FROM todo_groups ORDER BY CASE WHEN id = ? THEN 0 ELSE 1 END, created_at ASC`, defaultGroupID)
		if err != nil {
			return fmt.Errorf("query initial group sort orders: %w", err)
		}
		var ids []string
		for rows.Next() {
			var id string
			if err := rows.Scan(&id); err != nil {
				_ = rows.Close()
				return fmt.Errorf("scan initial group sort order: %w", err)
			}
			ids = append(ids, id)
		}
		_ = rows.Close()
		if len(ids) > 1 {
			tx, err := db.Begin()
			if err != nil {
				return fmt.Errorf("begin init group sort tx: %w", err)
			}
			for index, id := range ids {
				if _, err := tx.Exec(`UPDATE todo_groups SET sort_order = ? WHERE id = ?`, index, id); err != nil {
					_ = tx.Rollback()
					return fmt.Errorf("init group sort order: %w", err)
				}
			}
			if err := tx.Commit(); err != nil {
				return fmt.Errorf("commit init group sort tx: %w", err)
			}
		}
	}

	var nonZeroTodos int
	if err := db.QueryRow(`SELECT COUNT(1) FROM todos WHERE sort_order <> 0`).Scan(&nonZeroTodos); err != nil {
		return fmt.Errorf("check todo sort orders: %w", err)
	}
	if nonZeroTodos == 0 {
		rows, err := db.Query(`SELECT id FROM todos ORDER BY created_at DESC`)
		if err != nil {
			return fmt.Errorf("query initial todo sort orders: %w", err)
		}
		var ids []string
		for rows.Next() {
			var id string
			if err := rows.Scan(&id); err != nil {
				_ = rows.Close()
				return fmt.Errorf("scan initial todo sort order: %w", err)
			}
			ids = append(ids, id)
		}
		_ = rows.Close()
		if len(ids) > 0 {
			tx, err := db.Begin()
			if err != nil {
				return fmt.Errorf("begin init todo sort tx: %w", err)
			}
			for index, id := range ids {
				if _, err := tx.Exec(`UPDATE todos SET sort_order = ? WHERE id = ?`, index+1, id); err != nil {
					_ = tx.Rollback()
					return fmt.Errorf("init todo sort order: %w", err)
				}
			}
			if err := tx.Commit(); err != nil {
				return fmt.Errorf("commit init todo sort tx: %w", err)
			}
		}
	}
	return nil
}

func removeLegacyTodoRepeatColumn(db *sql.DB) error {
	rows, err := db.Query(`PRAGMA table_info(todos)`)
	if err != nil {
		return fmt.Errorf("inspect legacy todo columns: %w", err)
	}
	var found bool
	for rows.Next() {
		var cid, notNull, primaryKey int
		var name, columnType string
		var defaultValue sql.NullString
		if err := rows.Scan(&cid, &name, &columnType, &notNull, &defaultValue, &primaryKey); err != nil {
			_ = rows.Close()
			return fmt.Errorf("scan legacy todo column: %w", err)
		}
		found = found || name == "recurrence"
	}
	if err := rows.Err(); err != nil {
		_ = rows.Close()
		return fmt.Errorf("read legacy todo columns: %w", err)
	}
	if err := rows.Close(); err != nil {
		return fmt.Errorf("close legacy todo columns: %w", err)
	}
	if found {
		if _, err := db.Exec(`ALTER TABLE todos DROP COLUMN recurrence`); err != nil {
			return fmt.Errorf("remove legacy todo repeat column: %w", err)
		}
	}
	return nil
}

func ensureDefaultGroup(db *sql.DB) error {
	now := time.Now()
	if _, err := db.Exec(`
		INSERT INTO todo_groups (id, name, created_at, updated_at)
		VALUES (?, ?, ?, ?)
		ON CONFLICT(id) DO NOTHING
	`, defaultGroupID, defaultGroupName, now, now); err != nil {
		return fmt.Errorf("ensure default group: %w", err)
	}
	if _, err := db.Exec(`
		UPDATE todo_groups
		SET name = ?, updated_at = ?
		WHERE id = ? AND name <> ?
	`, defaultGroupName, now, defaultGroupID, defaultGroupName); err != nil {
		return fmt.Errorf("normalize default group name: %w", err)
	}
	return nil
}

func ensureTodoGroupAssignments(db *sql.DB) error {
	if _, err := db.Exec(`
		UPDATE todos
		SET group_id = ?
		WHERE group_id IS NULL OR TRIM(group_id) = ''
	`, defaultGroupID); err != nil {
		return fmt.Errorf("assign default group: %w", err)
	}
	return nil
}
