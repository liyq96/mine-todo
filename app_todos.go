package main

import (
	"errors"
	"strings"

	"mine-todo/internal/store"
)

func (a *App) ListGroups() ([]store.Group, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.storeManager.ListGroups()
}

func (a *App) ListTodos() ([]store.Todo, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.storeManager.ListTodos()
}

func (a *App) CreateTodo(input store.CreateTodoInput) (*store.Todo, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	input.GroupID = strings.TrimSpace(input.GroupID)
	input.Title = strings.TrimSpace(input.Title)
	input.DueDate = strings.TrimSpace(input.DueDate)
	if input.Title == "" {
		return nil, errors.New("title is required")
	}
	return a.storeManager.CreateTodo(input)
}

func (a *App) UpdateTodo(input store.UpdateTodoInput) (*store.Todo, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if input.DatabasePath != "" && input.DatabasePath != a.configManager.Current().DBPath {
		return nil, errors.New("database changed")
	}
	if strings.TrimSpace(input.ID) == "" {
		return nil, errors.New("todo id is required")
	}
	input.GroupID = strings.TrimSpace(input.GroupID)
	input.DueDate = strings.TrimSpace(input.DueDate)
	if strings.TrimSpace(input.Title) == "" {
		return nil, errors.New("title is required")
	}
	return a.storeManager.UpdateTodo(input)
}

func (a *App) CreateGroup(input store.CreateGroupInput) (*store.Group, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	input.Name = strings.TrimSpace(input.Name)
	if input.Name == "" {
		return nil, errors.New("group name is required")
	}
	return a.storeManager.CreateGroup(input)
}

func (a *App) UpdateGroup(input store.UpdateGroupInput) (*store.Group, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	input.ID = strings.TrimSpace(input.ID)
	input.Name = strings.TrimSpace(input.Name)
	if input.ID == "" {
		return nil, errors.New("group id is required")
	}
	if input.Name == "" {
		return nil, errors.New("group name is required")
	}
	return a.storeManager.UpdateGroup(input)
}

func (a *App) ReorderGroups(input store.ReorderGroupsInput) ([]store.Group, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if len(input.IDs) == 0 {
		return nil, errors.New("at least one group id is required")
	}
	return a.storeManager.ReorderGroups(input)
}

func (a *App) ReorderTodos(input store.ReorderTodosInput) ([]store.Todo, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	input.GroupID = strings.TrimSpace(input.GroupID)
	if len(input.IDs) == 0 {
		return nil, errors.New("at least one todo id is required")
	}
	return a.storeManager.ReorderTodos(input)
}

func (a *App) SnoozeTodoReminder(input store.SnoozeTodoReminderInput) (*store.Todo, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if input.DatabasePath != "" && input.DatabasePath != a.configManager.Current().DBPath {
		return nil, errors.New("database changed")
	}
	input.ID = strings.TrimSpace(input.ID)
	input.ReminderAt = strings.TrimSpace(input.ReminderAt)
	if input.ID == "" {
		return nil, errors.New("todo id is required")
	}
	if input.ReminderAt == "" {
		return nil, errors.New("reminder time is required")
	}
	updated, err := a.storeManager.SnoozeTodoReminder(input)
	if err != nil {
		return nil, err
	}
	a.removePendingReminderLocked(input.ID)
	return updated, nil
}

func (a *App) DeleteGroup(input store.DeleteGroupInput) (*BootstrapResponse, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	input.ID = strings.TrimSpace(input.ID)
	if input.ID == "" {
		return nil, errors.New("group id is required")
	}
	if err := a.storeManager.DeleteGroup(input); err != nil {
		return nil, err
	}
	return a.getBootstrap()
}

func (a *App) RestoreGroup(id string) (*BootstrapResponse, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	id = strings.TrimSpace(id)
	if id == "" {
		return nil, errors.New("group id is required")
	}
	if err := a.storeManager.RestoreGroup(id); err != nil {
		return nil, err
	}
	return a.getBootstrap()
}

func (a *App) PurgeGroup(id string) (*BootstrapResponse, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	id = strings.TrimSpace(id)
	if id == "" {
		return nil, errors.New("group id is required")
	}
	if err := a.storeManager.PurgeGroup(id); err != nil {
		return nil, err
	}
	return a.getBootstrap()
}

func (a *App) DeleteTodo(id string) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	if strings.TrimSpace(id) == "" {
		return errors.New("todo id is required")
	}
	if err := a.storeManager.DeleteTodo(id); err != nil {
		return err
	}
	a.removePendingReminderLocked(id)
	return nil
}

func (a *App) RestoreTodo(id string) (*BootstrapResponse, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	id = strings.TrimSpace(id)
	if id == "" {
		return nil, errors.New("todo id is required")
	}
	if err := a.storeManager.RestoreTodo(id); err != nil {
		return nil, err
	}
	return a.getBootstrap()
}

func (a *App) PurgeTodo(id string) (*BootstrapResponse, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	id = strings.TrimSpace(id)
	if id == "" {
		return nil, errors.New("todo id is required")
	}
	if err := a.storeManager.PurgeTodo(id); err != nil {
		return nil, err
	}
	return a.getBootstrap()
}

func (a *App) PurgeTrash() (*BootstrapResponse, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if err := a.storeManager.PurgeTrash(); err != nil {
		return nil, err
	}
	return a.getBootstrap()
}

func (a *App) ToggleTodoCompleted(id string) (*store.Todo, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if strings.TrimSpace(id) == "" {
		return nil, errors.New("todo id is required")
	}
	updated, err := a.storeManager.ToggleTodoCompleted(id)
	if err != nil {
		return nil, err
	}
	if updated.IsCompleted {
		a.removePendingReminderLocked(id)
	}
	return updated, nil
}

func (a *App) CreateTodoSubitem(input store.CreateTodoSubitemInput) (*store.Todo, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	input.TodoID = strings.TrimSpace(input.TodoID)
	input.Content = strings.TrimSpace(input.Content)
	if input.TodoID == "" {
		return nil, errors.New("todo id is required")
	}
	if input.Content == "" {
		return nil, errors.New("subitem content is required")
	}
	return a.storeManager.CreateTodoSubitem(input)
}

func (a *App) DeleteTodoSubitems(input store.DeleteTodoSubitemsInput) (*store.Todo, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	input.TodoID = strings.TrimSpace(input.TodoID)
	if input.TodoID == "" {
		return nil, errors.New("todo id is required")
	}
	if len(input.IDs) == 0 {
		return nil, errors.New("at least one subitem id is required")
	}
	return a.storeManager.DeleteTodoSubitems(input)
}

func (a *App) ToggleTodoSubitemCompleted(input store.ToggleTodoSubitemInput) (*store.Todo, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	input.TodoID = strings.TrimSpace(input.TodoID)
	input.ID = strings.TrimSpace(input.ID)
	if input.TodoID == "" {
		return nil, errors.New("todo id is required")
	}
	if input.ID == "" {
		return nil, errors.New("subitem id is required")
	}
	return a.storeManager.ToggleTodoSubitemCompleted(input)
}

func (a *App) UpdateTodoSubitem(input store.UpdateTodoSubitemInput) (*store.Todo, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	input.TodoID = strings.TrimSpace(input.TodoID)
	input.ID = strings.TrimSpace(input.ID)
	input.Content = strings.TrimSpace(input.Content)
	if input.TodoID == "" {
		return nil, errors.New("todo id is required")
	}
	if input.ID == "" {
		return nil, errors.New("subitem id is required")
	}
	if input.Content == "" {
		return nil, errors.New("subitem content is required")
	}
	return a.storeManager.UpdateTodoSubitem(input)
}

func (a *App) CreateTodoWorkLog(input store.CreateTodoWorkLogInput) (*store.Todo, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	input.TodoID = strings.TrimSpace(input.TodoID)
	input.SubitemID = strings.TrimSpace(input.SubitemID)
	input.Content = strings.TrimSpace(input.Content)
	input.Remark = strings.TrimSpace(input.Remark)
	if input.TodoID == "" {
		return nil, errors.New("todo id is required")
	}
	return a.storeManager.CreateTodoWorkLog(input)
}

func (a *App) UpdateTodoWorkLog(input store.UpdateTodoWorkLogInput) (*store.Todo, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	input.TodoID = strings.TrimSpace(input.TodoID)
	input.ID = strings.TrimSpace(input.ID)
	input.Content = strings.TrimSpace(input.Content)
	input.Remark = strings.TrimSpace(input.Remark)
	if input.TodoID == "" {
		return nil, errors.New("todo id is required")
	}
	if input.ID == "" {
		return nil, errors.New("work log id is required")
	}
	return a.storeManager.UpdateTodoWorkLog(input)
}

func (a *App) DeleteTodoWorkLog(input store.DeleteTodoWorkLogInput) (*store.Todo, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	input.TodoID = strings.TrimSpace(input.TodoID)
	input.ID = strings.TrimSpace(input.ID)
	if input.TodoID == "" {
		return nil, errors.New("todo id is required")
	}
	if input.ID == "" {
		return nil, errors.New("work log id is required")
	}
	return a.storeManager.DeleteTodoWorkLog(input)
}
