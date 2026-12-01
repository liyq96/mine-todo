package main

import (
	"errors"
	"fmt"
	"io"
	"path/filepath"
	"strings"

	"mine-todo/internal/notedoc"
	"mine-todo/internal/store"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

func (a *App) ListNotes() ([]store.Note, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.storeManager.ListNotes()
}

func (a *App) CreateNote(input store.CreateNoteInput) (*store.Note, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	input.Title = strings.TrimSpace(input.Title)
	if input.Title == "" {
		return nil, errors.New("note title is required")
	}
	return a.storeManager.CreateNote(input)
}

func (a *App) ImportNoteMarkdown(input store.ImportNoteMarkdownInput) (*store.Note, error) {
	input.DatabasePath = strings.TrimSpace(input.DatabasePath)
	a.mu.Lock()
	if input.DatabasePath == "" || input.DatabasePath != a.configManager.Current().DBPath {
		a.mu.Unlock()
		return nil, errors.New("database changed")
	}
	ctx, open := a.ctx, a.openMarkdownDialog
	a.mu.Unlock()
	if ctx == nil {
		return nil, errors.New("application context is unavailable")
	}
	if open == nil {
		open = runtime.OpenFileDialog
	}
	path, err := open(ctx, runtime.OpenDialogOptions{Filters: []runtime.FileFilter{{DisplayName: "Markdown (*.md, *.markdown)", Pattern: "*.md;*.markdown"}}})
	if err != nil {
		return nil, fmt.Errorf("select markdown file: %w", err)
	}
	if path == "" {
		return nil, nil
	}
	noteTitle, content, err := readMarkdownFile(path)
	if err != nil {
		return nil, err
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	if input.DatabasePath != a.configManager.Current().DBPath {
		return nil, errors.New("database changed")
	}
	return a.storeManager.CreateNote(store.CreateNoteInput{Title: noteTitle, ContentMarkdown: content})
}

func (a *App) ExportNoteMarkdown(input store.ExportNoteMarkdownInput) (bool, error) {
	input.ID = strings.TrimSpace(input.ID)
	input.DatabasePath = strings.TrimSpace(input.DatabasePath)
	if input.ID == "" {
		return false, errors.New("note id is required")
	}
	a.mu.Lock()
	if input.DatabasePath == "" || input.DatabasePath != a.configManager.Current().DBPath {
		a.mu.Unlock()
		return false, errors.New("database changed")
	}
	ctx, save := a.ctx, a.saveMarkdownDialog
	notes, err := a.storeManager.ListNotes()
	a.mu.Unlock()
	if err != nil {
		return false, err
	}
	var target *store.Note
	for i := range notes {
		if notes[i].ID == input.ID {
			target = &notes[i]
			break
		}
	}
	if target == nil {
		return false, errors.New("note not found")
	}
	if ctx == nil {
		return false, errors.New("application context is unavailable")
	}
	if save == nil {
		save = runtime.SaveFileDialog
	}
	path, err := save(ctx, runtime.SaveDialogOptions{DefaultFilename: markdownFilename(target.Title), CanCreateDirectories: true, Filters: []runtime.FileFilter{{DisplayName: "Markdown (*.md, *.markdown)", Pattern: "*.md;*.markdown"}}})
	if err != nil {
		return false, fmt.Errorf("select markdown destination: %w", err)
	}
	if path == "" {
		return false, nil
	}
	if !isMarkdownPath(path) {
		path += ".md"
	}
	if err := writeMarkdownFile(path, markdownExportContent(target.Title, target.ContentMarkdown)); err != nil {
		return false, err
	}
	return true, nil
}

func (a *App) ExportNoteDocument(input store.ExportNoteDocumentInput) (bool, error) {
	input.ID = strings.TrimSpace(input.ID)
	input.DatabasePath = strings.TrimSpace(input.DatabasePath)
	input.Format = strings.ToLower(strings.TrimSpace(input.Format))
	if input.ID == "" {
		return false, errors.New("note id is required")
	}
	var generate func(io.Writer, string, string) error
	var displayName string
	switch input.Format {
	case "docx":
		generate, displayName = notedoc.Word, "Word (*.docx)"
	case "pdf":
		generate, displayName = notedoc.PDF, "PDF (*.pdf)"
	default:
		return false, errors.New("unsupported document format")
	}
	a.mu.Lock()
	if input.DatabasePath == "" || input.DatabasePath != a.configManager.Current().DBPath {
		a.mu.Unlock()
		return false, errors.New("database changed")
	}
	ctx, save := a.ctx, a.saveMarkdownDialog
	notes, err := a.storeManager.ListNotes()
	a.mu.Unlock()
	if err != nil {
		return false, err
	}
	var target *store.Note
	for i := range notes {
		if notes[i].ID == input.ID {
			target = &notes[i]
			break
		}
	}
	if target == nil {
		return false, errors.New("note not found")
	}
	if ctx == nil {
		return false, errors.New("application context is unavailable")
	}
	if save == nil {
		save = runtime.SaveFileDialog
	}
	extension := "." + input.Format
	filename := strings.TrimSuffix(markdownFilename(target.Title), ".md") + extension
	path, err := save(ctx, runtime.SaveDialogOptions{DefaultFilename: filename, CanCreateDirectories: true, Filters: []runtime.FileFilter{{DisplayName: displayName, Pattern: "*" + extension}}})
	if err != nil {
		return false, fmt.Errorf("select document destination: %w", err)
	}
	if path == "" {
		return false, nil
	}
	if !strings.EqualFold(filepath.Ext(path), extension) {
		path += extension
	}
	if err := writeNoteDocument(path, func(w io.Writer) error { return generate(w, target.Title, target.ContentMarkdown) }); err != nil {
		return false, err
	}
	return true, nil
}

func (a *App) UpdateNote(input store.UpdateNoteInput) (*store.Note, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if input.DatabasePath != "" && input.DatabasePath != a.configManager.Current().DBPath {
		return nil, errors.New("database changed")
	}
	input.ID = strings.TrimSpace(input.ID)
	input.Title = strings.TrimSpace(input.Title)
	if input.ID == "" {
		return nil, errors.New("note id is required")
	}
	if input.Title == "" {
		return nil, errors.New("note title is required")
	}
	return a.storeManager.UpdateNote(input)
}

func (a *App) DeleteNote(id string) error {
	a.mu.Lock()
	defer a.mu.Unlock()
	id = strings.TrimSpace(id)
	if id == "" {
		return errors.New("note id is required")
	}
	return a.storeManager.DeleteNote(id)
}

func (a *App) RestoreNote(id string) (*BootstrapResponse, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	id = strings.TrimSpace(id)
	if id == "" {
		return nil, errors.New("note id is required")
	}
	if err := a.storeManager.RestoreNote(id); err != nil {
		return nil, err
	}
	return a.getBootstrap()
}

func (a *App) PurgeNote(id string) (*BootstrapResponse, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	id = strings.TrimSpace(id)
	if id == "" {
		return nil, errors.New("note id is required")
	}
	if err := a.storeManager.PurgeNote(id); err != nil {
		return nil, err
	}
	return a.getBootstrap()
}
