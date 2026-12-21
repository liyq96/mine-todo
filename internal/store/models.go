package store

import "time"

type Todo struct {
	ID             string     `json:"id"`
	GroupID        string     `json:"groupId"`
	Title          string     `json:"title"`
	Summary        string     `json:"summary"`
	DetailMarkdown string     `json:"detailMarkdown"`
	IsCompleted    bool       `json:"isCompleted"`
	Progress       int        `json:"progress"`
	DueDate        string     `json:"dueDate"`
	Priority       string     `json:"priority"`
	ReminderAt     string     `json:"reminderAt"`
	SortOrder      int        `json:"sortOrder"`
	Tags           []string   `json:"tags"`
	NoteIDs        []string   `json:"noteIds"`
	IsFavorite     bool       `json:"isFavorite"`
	IsArchived     bool       `json:"isArchived"`
	IsTrashed      bool       `json:"isTrashed"`
	TrashedAt      *time.Time `json:"trashedAt"`
	Subitems       []Subitem  `json:"subitems"`
	WorkLogs       []WorkLog  `json:"workLogs"`
	CreatedAt      time.Time  `json:"createdAt"`
	UpdatedAt      time.Time  `json:"updatedAt"`
}

type Group struct {
	ID        string     `json:"id"`
	Name      string     `json:"name"`
	SortOrder int        `json:"sortOrder"`
	IsTrashed bool       `json:"isTrashed"`
	TrashedAt *time.Time `json:"trashedAt"`
	CreatedAt time.Time  `json:"createdAt"`
	UpdatedAt time.Time  `json:"updatedAt"`
}

type Note struct {
	InternalLinks   []NoteLink `json:"internalLinks"`
	ID              string     `json:"id"`
	Title           string     `json:"title"`
	ContentMarkdown string     `json:"contentMarkdown"`
	Tags            []string   `json:"tags"`
	TodoIDs         []string   `json:"todoIds"`
	IsPinned        bool       `json:"isPinned"`
	IsFavorite      bool       `json:"isFavorite"`
	IsArchived      bool       `json:"isArchived"`
	IsTrashed       bool       `json:"isTrashed"`
	TrashedAt       *time.Time `json:"trashedAt"`
	CreatedAt       time.Time  `json:"createdAt"`
	UpdatedAt       time.Time  `json:"updatedAt"`
}

type Subitem struct {
	ID          string    `json:"id"`
	TodoID      string    `json:"todoId"`
	Content     string    `json:"content"`
	IsCompleted bool      `json:"isCompleted"`
	Progress    int       `json:"progress"`
	CreatedAt   time.Time `json:"createdAt"`
	UpdatedAt   time.Time `json:"updatedAt"`
}

type WorkLog struct {
	ID             string    `json:"id"`
	TodoID         string    `json:"todoId"`
	SubitemID      string    `json:"subitemId"`
	SubitemTitle   string    `json:"subitemTitle"`
	Content        string    `json:"content"`
	Remark         string    `json:"remark"`
	ProgressBefore *int      `json:"progressBefore"`
	ProgressAfter  *int      `json:"progressAfter"`
	CreatedAt      time.Time `json:"createdAt"`
	UpdatedAt      time.Time `json:"updatedAt"`
}

type CreateTodoWorkLogInput struct {
	TodoID         string `json:"todoId"`
	SubitemID      string `json:"subitemId"`
	Content        string `json:"content"`
	Remark         string `json:"remark"`
	UpdateProgress bool   `json:"updateProgress"`
	Progress       int    `json:"progress"`
}

type UpdateTodoWorkLogInput struct {
	TodoID  string `json:"todoId"`
	ID      string `json:"id"`
	Content string `json:"content"`
	Remark  string `json:"remark"`
}

type DeleteTodoWorkLogInput struct {
	TodoID string `json:"todoId"`
	ID     string `json:"id"`
}

type CreateTodoInput struct {
	GroupID        string   `json:"groupId"`
	Title          string   `json:"title"`
	Summary        string   `json:"summary"`
	DetailMarkdown string   `json:"detailMarkdown"`
	DueDate        string   `json:"dueDate"`
	Priority       string   `json:"priority"`
	ReminderAt     string   `json:"reminderAt"`
	Tags           []string `json:"tags"`
	NoteIDs        []string `json:"noteIds"`
}

type UpdateTodoInput struct {
	DatabasePath   string   `json:"databasePath"`
	ID             string   `json:"id"`
	GroupID        string   `json:"groupId"`
	Title          string   `json:"title"`
	Summary        string   `json:"summary"`
	DetailMarkdown string   `json:"detailMarkdown"`
	DueDate        string   `json:"dueDate"`
	Priority       string   `json:"priority"`
	ReminderAt     string   `json:"reminderAt"`
	Tags           []string `json:"tags"`
	NoteIDs        []string `json:"noteIds"`
	IsFavorite     bool     `json:"isFavorite"`
	IsArchived     bool     `json:"isArchived"`
}

type ReorderGroupsInput struct {
	IDs []string `json:"ids"`
}

type ReorderTodosInput struct {
	GroupID string   `json:"groupId"`
	IDs     []string `json:"ids"`
}

type SnoozeTodoReminderInput struct {
	DatabasePath string `json:"databasePath"`
	ID           string `json:"id"`
	ReminderAt   string `json:"reminderAt"`
}

type CreateTodoSubitemInput struct {
	TodoID  string `json:"todoId"`
	Content string `json:"content"`
}

type DeleteTodoSubitemsInput struct {
	TodoID string   `json:"todoId"`
	IDs    []string `json:"ids"`
}

type ToggleTodoSubitemInput struct {
	TodoID string `json:"todoId"`
	ID     string `json:"id"`
}

type UpdateTodoSubitemInput struct {
	TodoID  string `json:"todoId"`
	ID      string `json:"id"`
	Content string `json:"content"`
}

type CreateGroupInput struct {
	Name string `json:"name"`
}

type UpdateGroupInput struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type DeleteGroupInput struct {
	ID          string `json:"id"`
	DeleteTodos bool   `json:"deleteTodos"`
}

type CreateNoteInput struct {
	Title           string   `json:"title"`
	ContentMarkdown string   `json:"contentMarkdown"`
	Tags            []string `json:"tags"`
}

type ImportNoteMarkdownInput struct {
	DatabasePath string `json:"databasePath"`
}

type ExportNoteMarkdownInput struct {
	DatabasePath string `json:"databasePath"`
	ID           string `json:"id"`
}

type ExportNoteDocumentInput struct {
	DatabasePath string `json:"databasePath"`
	ID           string `json:"id"`
	Format       string `json:"format"`
}

type UpdateNoteInput struct {
	DatabasePath    string   `json:"databasePath"`
	ID              string   `json:"id"`
	Title           string   `json:"title"`
	ContentMarkdown string   `json:"contentMarkdown"`
	Tags            []string `json:"tags"`
	TodoIDs         []string `json:"todoIds"`
	IsPinned        bool     `json:"isPinned"`
	IsFavorite      bool     `json:"isFavorite"`
	IsArchived      bool     `json:"isArchived"`
}

type TrashData struct {
	Groups []Group `json:"groups"`
	Todos  []Todo  `json:"todos"`
	Notes  []Note  `json:"notes"`
}
