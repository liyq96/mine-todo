import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { flushSync } from 'react-dom';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { messages } from './appMessages';
import type { AppTheme, Locale, WorkspaceMode } from './appTypes';
import { AIAssistantPane } from './features/ai/AIAssistantPane';
import { DesktopWorkspace } from './features/desktop/DesktopWorkspace';
import type { DesktopTodoModalDraft } from './features/desktop/DesktopTodoModal';
import { NoteEditorPane } from './features/notes/NoteEditorPane';
import { TodoDetailPane } from './features/todos/TodoDetailPane';
import { TodoSidebar } from './features/todos/TodoSidebar';
import { AppModals } from './features/workspace/AppModals';
import type { TrashKind } from './features/workspace/AppModals';
import { useAIChat } from './hooks/useAIChat';
import type { AIChatTurn } from './hooks/useAIChat';
import { useAISettings } from './hooks/useAISettings';
import { useAppUpdater } from './hooks/useAppUpdater';
import { useBusyState } from './hooks/useBusyState';
import { useCalendarState } from './hooks/useCalendarState';
import { useCloseGuard } from './hooks/useCloseGuard';
import { useDesktopMode } from './hooks/useDesktopMode';
import { useDesktopTransparency } from './hooks/useDesktopTransparency';
import { useNoteWorkspace } from './hooks/useNoteWorkspace';
import { useSettingsController } from './hooks/useSettingsController';
import { useSubitemEditor } from './hooks/useSubitemEditor';
import { computeSnoozeTime, useTodoReminders } from './hooks/useTodoReminders';
import { useTodoScrollSync } from './hooks/useTodoScrollSync';
import { useTodoWorkspace } from './hooks/useTodoWorkspace';
import { useTrashActions } from './hooks/useTrashActions';
import { useWorkspaceShortcuts } from './hooks/useWorkspaceShortcuts';
import { dateKey, formatCreatedAt, formatDueDate, parseDateKey, startOfDay, toDateInputValue } from './lib/date';
import { noteBacklinks, renderInternalNoteLinks } from './lib/productivity';
import type { WorkspaceSearchResult } from './lib/productivity';
import { backend } from './lib/wails';
import type { ReminderEvent, Todo, TodoGroup, TodoSubitem, TodoWorkLog } from './types';

function App() {
  const { saving, setSaving, waitForIdle } = useBusyState();
  const { saving: isTransitioning, setSaving: setIsTransitioning } = useBusyState();
  const shellRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (shellRef.current) shellRef.current.inert = isTransitioning; }, [isTransitioning]);
  const [error, setError] = useState('');
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('todos');
  const [isAIAssistantOpen, setIsAIAssistantOpen] = useState(false);
  const [isDeleteNoteConfirmOpen, setIsDeleteNoteConfirmOpen] = useState(false);
  const [groupPendingDelete, setGroupPendingDelete] = useState<TodoGroup | null>(null);
  const [deleteGroupTodos, setDeleteGroupTodos] = useState(false);
  const [isTrashOpen, setIsTrashOpen] = useState(false);
  const [isGlobalSearchOpen, setIsGlobalSearchOpen] = useState(false);
  const [undoTrash, setUndoTrash] = useState<{ kind: TrashKind; id: string } | null>(null);
  const [desktopTodoModalState, setDesktopTodoModalState] = useState<
    | { mode: 'create'; draft: DesktopTodoModalDraft }
    | { mode: 'edit'; todo: Todo; draft: DesktopTodoModalDraft }
    | null
  >(null);
  const [desktopDetailState, setDesktopDetailState] = useState<{
    todoId: string;
    subitemId: string | null;
  } | null>(null);
  const [desktopWorkLogModalState, setDesktopWorkLogModalState] = useState<{
    todoId: string;
    subitemId: string;
    editingLog: TodoWorkLog | null;
  } | null>(null);

  const {
    config, setConfig, aiConfig, setAiConfig, appVersion, appReleaseDate, desktopTransparencySupported, traySupported, saveStatus, flushCurrentTodo,
    groups, todos, notes, trash, selectedId, activeGroupId, draft, loading,
    isCreatingTodo, isDeletingTodo, togglingTodoIds, quickTitle, isEditing,
    isDeleteConfirmOpen, selectedTodo, setDraft, setNotes, setTrash, setQuickTitle,
    setIsEditing, setIsDeleteConfirmOpen, applyBootstrap, refreshBootstrap, syncUpdatedTodo,
    selectTodo, selectGroup, handleCreateGroup, handleRenameGroup, handleDeleteGroup,
    handleReorderGroups, handleReorderTodos, handleRescheduleTodo, handleSnoozeTodoReminder,
    handleCreateTodo, handleUpdateTodoFields, handleDeleteTodo, handleToggleCompleted,
    handleCreateWorkLog, handleUpdateWorkLog, handleDeleteWorkLog,
  } = useTodoWorkspace({
    unknownErrorText: messages['zh-CN'].unknownError as string,
    suspended: isTransitioning,
    setSaving,
    setError,
  });

  const locale: Locale = config?.language ?? 'zh-CN';
  const theme: AppTheme = config?.theme === 'paper' ? 'paper' : 'porcelain';
  const copy = messages[locale];
  const errorMessage = error === 'database changed' ? copy.databaseChanged : error;

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const transparency = useDesktopTransparency({
    savedTransparency: config?.desktopTransparency ?? 0,
    onSaved: (value) => setConfig((current) => current ? { ...current, desktopTransparency: value } : current),
    setSaving,
    unknownErrorText: copy.unknownError as string,
  });

  const desktop = useDesktopMode({
    todos, locale,
    beforeChange: async () => {
      if (!(await prepareWorkspaceChange())) return false;
      clearSubitemEditingState();
      setIsEditing(false);
      setIsAIAssistantOpen(false);
      setWorkspaceMode('todos');
      setUndoTrash(null);
      return true;
    },
    afterChange: () => setIsTransitioning(false),
    setError,
    unknownErrorText: copy.unknownError as string,
  });

  const { isEmptyingTrash, emptyTrashError, handleEmptyTrash, clearEmptyTrashError } = useTrashActions({
    beforeUpdate: flushAllEdits,
    setSaving,
    unknownErrorText: copy.unknownError as string,
    onUpdated: (data) => applyBootstrap(data, true),
    onEmptied: () => setUndoTrash(null),
  });

  const {
    selectedNote, selectedNoteId, noteDraft, noteSaveStatus, isNotePreview,
    setNoteDraft, setIsNotePreview, selectNote, createNote, deleteNote,
    flushCurrentNote, importMarkdown, exportDocument,
  } = useNoteWorkspace({
    databasePath: config?.dbPath ?? '',
    suspended: isTransitioning || isDeleteNoteConfirmOpen,
    notes, setNotes,
    untitledNote: copy.untitledNote as string,
    markdownErrors: copy.markdownErrors,
    unknownErrorText: copy.unknownError as string,
    setSaving, setError,
    onSaved: refreshBootstrap,
  });

  const { activeReminders, dismissReminder } = useTodoReminders(
    config?.dbPath ?? '', todos, copy.productivity.reminderBody,
  );

  const notePreviewHTML = useMemo(() => {
    const source = renderInternalNoteLinks(noteDraft.contentMarkdown || '', notes, selectedNote?.internalLinks ?? []);
    return DOMPurify.sanitize(marked.parse(source, { breaks: true }) as string);
  }, [noteDraft.contentMarkdown, notes, selectedNote?.internalLinks]);

  const selectedNoteBacklinks = useMemo(
    () => selectedNote ? noteBacklinks(selectedNote, notes) : [],
    [notes, selectedNote],
  );

  const selectedGroupName =
    groups.find((group) => group.id === (isEditing ? draft.groupId : selectedTodo?.groupId))?.name ??
    copy.sidebarGroup.defaultGroupName;

  const detailHTML = useMemo(() => {
    const source = isEditing ? draft.detailMarkdown : selectedTodo?.detailMarkdown;
    return DOMPurify.sanitize(marked.parse(source || '', { breaks: true }) as string);
  }, [draft.detailMarkdown, isEditing, selectedTodo?.detailMarkdown]);

  const calendar = useCalendarState(todos, locale, draft.dueDate);
  const { registerTodoRef, requestScrollToTodo } = useTodoScrollSync(selectedId, todos);

  const sidebarTodos = useMemo(() => todos.map((todo) => todo.id === selectedId
    ? { ...todo, priority: draft.priority }
    : todo), [todos, selectedId, draft.priority]);

  const settings = useSettingsController({
    storageDir: config?.storageDir ?? '',
    locale, theme, setSaving, setError,
    unknownErrorText: copy.unknownError as string,
    existingDatabaseError: copy.targetDatabaseExists,
    beforeChange: () => prepareWorkspaceChange(1),
    afterChange: () => setIsTransitioning(false),
    applyBootstrap: (data) => {
      clearSubitemEditingState();
      applyBootstrap(data);
    },
  });

  const subitemEditor = useSubitemEditor({
    selectedId, draft, selectedTodo, isEditing, setSaving, setError,
    unknownErrorText: copy.unknownError as string,
    syncUpdatedTodo,
  });
  const { flushSubitems, clearSubitemEditingState } = subitemEditor;

  async function flushAllEdits() {
    if (!(await flushSubitems())) return false;
    if (!(await flushCurrentTodo())) return false;
    if (!(await flushCurrentNote())) return false;
    if (!(await transparency.flush())) return false;
    return true;
  }

  async function prepareWorkspaceChange(maximumPending = 0) {
    setIsTransitioning(true);
    if (shellRef.current) shellRef.current.inert = true;
    flushSync(() => { if (document.activeElement instanceof HTMLElement) document.activeElement.blur(); });
    if (!(await flushAllEdits())) return false;
    await waitForIdle(maximumPending);
    flushSync(() => {});
    return flushAllEdits();
  }

  const updater = useAppUpdater({
    beforeInstall: () => prepareWorkspaceChange(),
    afterInstallAttempt: () => setIsTransitioning(false),
    unknownErrorText: copy.unknownError as string,
  });

  const aiSettings = useAISettings({
    aiConfig,
    onUpdated: setAiConfig,
    unknownErrorText: copy.unknownError as string,
  });

  const aiChat = useAIChat({
    aiConfig,
    unknownErrorText: copy.unknownError as string,
  });

  useEffect(() => {
    if (!aiConfig.enabled && isAIAssistantOpen) {
      setIsAIAssistantOpen(false);
    }
  }, [aiConfig.enabled, isAIAssistantOpen]);

  useCloseGuard({
    prepare: () => prepareWorkspaceChange(),
    finish: () => setIsTransitioning(false),
    onError: setError,
    errorText: copy.unknownError as string,
  });

  const isAnyModalOpen = isGlobalSearchOpen || settings.isSettingsOpen || calendar.isCalendarOpen
    || calendar.isDueDatePickerOpen || isTrashOpen || isDeleteConfirmOpen || isDeleteNoteConfirmOpen
    || groupPendingDelete !== null || transparency.isOpen || desktopTodoModalState?.mode === 'create'
    || desktopDetailState !== null || desktopWorkLogModalState !== null;

  useWorkspaceShortcuts({
    isDesktopMode: desktop.isDesktopMode,
    isModalOpen: isAnyModalOpen,
    onToggleGlobalSearch: () => setIsGlobalSearchOpen((current) => !current),
    onToggleDesktopMode: () => { if (!loading && !saving) void desktop.changeMode(!desktop.isDesktopMode); },
    onToggleDesktopPin: () => { if (desktop.isDesktopMode && !desktop.isWindowChanging) void desktop.toggleAlwaysOnTop(); },
    onCreatePrimary: () => {
      if (desktop.isDesktopMode) {
        void openDesktopCreateModal('');
      } else if (workspaceMode === 'notes') {
        void flushAllEdits().then((saved) => { if (saved) void createNote(); });
      } else {
        void handleCreateNewTodo('');
      }
    },
    onToggleEditPreview: () => {
      if (desktop.isDesktopMode) {
        if (desktopTodoModalState) {
          setDesktopTodoModalState(null);
        } else {
          const target = desktop.dateTodos.find((item) => item.id === selectedId) ?? desktop.dateTodos[0];
          if (target) void openDesktopEditModal(target);
        }
        return;
      }
      if (workspaceMode === 'notes') {
        if (!selectedNote) return;
        if (!isNotePreview) {
          void flushCurrentNote().then((saved) => { if (saved) setIsNotePreview(true); });
        } else {
          setIsNotePreview(false);
        }
        return;
      }
      if (!selectedTodo) return;
      if (isEditing) void exitEditMode();
      else setIsEditing(true);
    },
  });

  async function handleWorkspaceModeChange(nextMode: WorkspaceMode) {
    if (!(await flushAllEdits())) return false;
    setIsAIAssistantOpen(false);
    setWorkspaceMode(nextMode);
    if (nextMode === 'notes') setIsNotePreview(true);
    return true;
  }

  async function handleOpenAIAssistant() {
    if (!aiConfig.enabled) return;
    if (!(await flushAllEdits())) return;
    clearSubitemEditingState();
    setIsEditing(false);
    setWorkspaceMode('todos');
    setIsAIAssistantOpen(true);
  }

  async function handleSaveAITurnAsNote(turn: AIChatTurn) {
    if (!turn.content.trim()) return;
    try {
      setSaving(true);
      const todayKey = dateKey(new Date());
      const created = await backend.createNote({
        title: copy.aiAssistant.savedNoteTitle(todayKey),
        contentMarkdown: turn.content,
        tags: ['AI'],
        todoIds: [],
        isPinned: false,
        isFavorite: false,
        isArchived: false,
      });
      setNotes((current) => [created, ...current.filter((item) => item.id !== created.id)]);
      aiChat.markSavedNote(turn.id, created.id);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : copy.unknownError as string);
    } finally {
      setSaving(false);
    }
  }

  async function exitEditMode() {
    if (!(await flushAllEdits())) return;
    clearSubitemEditingState();
    setIsEditing(false);
  }

  async function handleSelectTodo(todo: Todo) {
    if (!(await flushSubitems())) return false;
    if (!(await selectTodo(todo))) return false;
    clearSubitemEditingState();
    setIsAIAssistantOpen(false);
    return true;
  }

  async function handleCreateNewTodo(title = quickTitle, groupID?: string, dueDate = '') {
    if (!(await flushAllEdits())) return;
    clearSubitemEditingState();
    setIsAIAssistantOpen(false);
    await handleCreateTodo(title, copy.newTodoTitle as string, groupID, dueDate);
  }

  async function handleDesktopQuickCreateTodo() {
    const trimmed = quickTitle.trim();
    if (!trimmed) return;
    if (!(await flushAllEdits())) return;
    clearSubitemEditingState();
    await handleCreateTodo(trimmed, copy.newTodoTitle as string, undefined, desktop.selectedDateKey, {
      enterEditMode: false,
    });
  }

  async function openDesktopCreateModal(initialTitle = quickTitle) {
    if (!(await flushAllEdits())) return;
    clearSubitemEditingState();
    setIsEditing(false);
    setDesktopTodoModalState({
      mode: 'create',
      draft: {
        title: initialTitle.trim(),
        summary: '',
        dueDate: toDateInputValue(desktop.selectedDateKey),
        reminderAt: '',
        priority: 'q4',
        detailMarkdown: '',
      },
    });
  }

  async function openDesktopEditModal(todo: Todo) {
    if (!(await handleSelectTodo(todo))) return;
    setIsEditing(false);
    setDesktopTodoModalState({
      mode: 'edit',
      todo,
      draft: {
        title: todo.title,
        summary: todo.summary,
        dueDate: toDateInputValue(todo.dueDate),
        reminderAt: todo.reminderAt,
        priority: todo.priority,
        detailMarkdown: todo.detailMarkdown,
      },
    });
  }

  async function openDesktopDetailSheet(todo: Todo, subitemId: string | null = null) {
    if (!(await handleSelectTodo(todo))) return;
    setIsEditing(false);
    setDesktopDetailState({ todoId: todo.id, subitemId });
  }

  async function openDesktopWorkLogSheet(todo: Todo, subitemId = '', editingLog: TodoWorkLog | null = null) {
    if (!(await handleSelectTodo(todo))) return;
    setIsEditing(false);
    setDesktopWorkLogModalState({ todoId: todo.id, subitemId, editingLog });
  }

  async function handleDesktopModalSubmit() {
    if (!desktopTodoModalState) return;
    const trimmed = desktopTodoModalState.draft.title.trim();
    if (!trimmed) return;
    if (!(await flushAllEdits())) return;
    clearSubitemEditingState();

    if (desktopTodoModalState.draft.reminderAt && 'Notification' in window && Notification.permission === 'default') {
      void Notification.requestPermission();
    }

    if (desktopTodoModalState.mode === 'create') {
      const created = await handleCreateTodo(
        trimmed,
        copy.newTodoTitle as string,
        undefined,
        desktopTodoModalState.draft.dueDate,
        {
          summary: desktopTodoModalState.draft.summary,
          detailMarkdown: desktopTodoModalState.draft.detailMarkdown,
          priority: desktopTodoModalState.draft.priority,
          reminderAt: desktopTodoModalState.draft.reminderAt,
          enterEditMode: false,
        },
      );
      if (created) {
        setQuickTitle((current) => (current.trim() === trimmed ? '' : current));
        setDesktopTodoModalState(null);
      }
      return;
    }

    const latestTodo = todos.find((item) => item.id === desktopTodoModalState.todo.id) ?? desktopTodoModalState.todo;
    const updated = await handleUpdateTodoFields(latestTodo, desktopTodoModalState.draft);
    if (updated) {
      setDesktopTodoModalState(null);
    }
  }

  async function handleConfirmDeleteTodo() {
    if (!(await flushAllEdits())) return;
    const deletedID = selectedId;
    const deleted = await handleDeleteTodo();
    if (deleted && deletedID) {
      setUndoTrash({ kind: 'todo', id: deletedID });
      setDesktopDetailState((current) => (current?.todoId === deletedID ? null : current));
      setDesktopWorkLogModalState((current) => (current?.todoId === deletedID ? null : current));
    }
    if (deleted) clearSubitemEditingState();
  }

  async function confirmDeleteGroup() {
    if (!groupPendingDelete) return;
    if (!(await flushAllEdits())) return;
    clearSubitemEditingState();
    const deletedID = groupPendingDelete.id;
    const deleted = await handleDeleteGroup(deletedID, deleteGroupTodos);
    if (!deleted) return;
    setUndoTrash({ kind: 'group', id: deletedID });
    setGroupPendingDelete(null);
    setDeleteGroupTodos(false);
  }

  async function restoreTrashItem(kind: TrashKind, id: string) {
    if (!(await flushAllEdits())) return;
    try {
      setSaving(true);
      const data = kind === 'todo' ? await backend.restoreTodo(id)
        : kind === 'note' ? await backend.restoreNote(id)
          : await backend.restoreGroup(id);
      applyBootstrap(data);
      setUndoTrash(null);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : copy.unknownError as string);
    } finally {
      setSaving(false);
    }
  }

  async function purgeTrashItem(kind: TrashKind, id: string) {
    if (!(await flushAllEdits())) return;
    try {
      setSaving(true);
      const data = kind === 'todo' ? await backend.purgeTodo(id)
        : kind === 'note' ? await backend.purgeNote(id)
          : await backend.purgeGroup(id);
      applyBootstrap(data);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : copy.unknownError as string);
    } finally {
      setSaving(false);
    }
  }

  async function openGlobalSearchResult(result: WorkspaceSearchResult) {
    if (!(await flushAllEdits())) return;
    setIsGlobalSearchOpen(false);
    calendar.setIsCalendarOpen(false);
    calendar.setIsDueDatePickerOpen(false);
    setIsTrashOpen(false);
    setIsDeleteConfirmOpen(false);
    setIsDeleteNoteConfirmOpen(false);
    setGroupPendingDelete(null);
    settings.closeSettings();
    if (result.kind === 'todo') {
      if (!(await handleWorkspaceModeChange('todos'))) return;
      await handleSelectTodo(result.item);
      requestScrollToTodo(result.item.id);
      return;
    }
    if (!(await handleWorkspaceModeChange('notes'))) return;
    await selectNote(result.item);
  }

  async function openCalendarBoard() {
    if (!(await flushAllEdits())) return;
    setIsEditing(false);
    clearSubitemEditingState();
    calendar.openCalendarBoard();
  }

  async function openReminderTodo(todoId: string) {
    const todo = todos.find((item) => item.id === todoId);
    if (!todo) return;
    if (desktop.isDesktopMode) {
      const due = parseDateKey(todo.dueDate);
      if (due) desktop.selectDate(due);
      await openDesktopDetailSheet(todo, null);
      return;
    }
    if (!(await handleWorkspaceModeChange('todos'))) return;
    await handleSelectTodo(todo);
    requestScrollToTodo(todo.id);
  }

  async function handleSnoozeReminder(reminder: ReminderEvent, minutes: number) {
    const nextTime = computeSnoozeTime(minutes);
    const ok = await handleSnoozeTodoReminder(reminder.todoId, nextTime);
    if (ok) dismissReminder(reminder.todoId, reminder.reminderAt);
  }

  async function handleCompleteReminder(reminder: ReminderEvent) {
    const target = todos.find((item) => item.id === reminder.todoId);
    if (target && !target.isCompleted) await handleToggleCompleted(target);
    dismissReminder(reminder.todoId, reminder.reminderAt);
  }

  const createdAtText = useMemo(
    () => (selectedTodo ? formatCreatedAt(selectedTodo.createdAt, locale, copy) : ''),
    [copy, locale, selectedTodo],
  );

  return (
    <>
      <div className={`shell${desktop.isDesktopMode ? ' shell--desktop' : ''}`} ref={shellRef} aria-busy={isTransitioning}>
        {desktop.isDesktopMode ? (
          <DesktopWorkspace
            copy={{
              ...copy.desktop,
              monthView: copy.monthView,
              weekView: copy.weekView,
              today: copy.today, empty: copy.noScheduledTodos, loading: copy.loading,
              edit: copy.edit, delete: copy.delete, add: copy.newTodoTitle,
              addSubitem: copy.addSubitem, subitemPlaceholder: copy.subitemPlaceholder, removeSubitem: copy.removeSubitem,
              addWorkLog: copy.workLog.addButton,
              titleLabel: copy.titlePlaceholder, summaryLabel: copy.summaryPlaceholder,
              dateLabel: copy.dueDateLabel, contentLabel: copy.todoContentPlaceholder,
              priorityLabel: copy.productivity.priorityLabel, priorities: copy.productivity.priorities,
              todoProgressLabel: copy.todoProgressLabel,
              saveStatus: copy.saveStatus, retrySave: copy.retrySave, cancel: copy.cancel,
            }}
            isAlwaysOnTop={desktop.isAlwaysOnTop}
            isWindowChanging={desktop.isWindowChanging}
            loading={loading}
            saving={saving}
            error={errorMessage}
            calendarView={desktop.calendarView}
            monthLabel={desktop.monthLabel}
            selectedDateTitle={desktop.selectedDateTitle}
            weekdayLabels={desktop.weekdayLabels}
            calendarCells={desktop.calendarCells}
            todos={desktop.dateTodos}
            quickTitle={quickTitle}
            selectedId={selectedId}
            isEditing={isEditing}
            draft={draft}
            saveStatus={saveStatus}
            pendingSubitems={subitemEditor.pendingSubitems}
            editingSubitemId={subitemEditor.editingSubitemId}
            editingSubitemContent={subitemEditor.editingSubitemContent}
            onExit={() => {
              setDesktopTodoModalState(null);
              setDesktopDetailState(null);
              setDesktopWorkLogModalState(null);
              void desktop.changeMode(false);
            }}
            onOpenSettings={transparency.open}
            onToggleAlwaysOnTop={() => void desktop.toggleAlwaysOnTop()}
            onCalendarViewChange={desktop.setCalendarView}
            onShiftMonth={desktop.shiftMonth}
            onSelectDate={(date) => void (async () => {
              if (!(await flushAllEdits())) return;
              clearSubitemEditingState();
              setDesktopTodoModalState(null);
              setDesktopDetailState(null);
              setDesktopWorkLogModalState(null);
              setIsEditing(false);
              desktop.selectDate(date);
            })()}
            onQuickTitleChange={setQuickTitle}
            onQuickCreateTodo={() => void handleDesktopQuickCreateTodo()}
            onOpenCreateModal={() => void openDesktopCreateModal(quickTitle)}
            onOpenTodoDetail={(todo) => void openDesktopDetailSheet(todo, null)}
            onOpenSubitemDetail={(todo, subitem) => void openDesktopDetailSheet(todo, subitem.id)}
            onOpenAddWorkLog={(todo, subitemId = '') => void openDesktopWorkLogSheet(todo, subitemId, null)}
            onDeleteTodo={(todo) => void handleSelectTodo(todo).then((saved) => { if (saved) setIsDeleteConfirmOpen(true); })}
            onToggleTodo={(todo) => void handleToggleCompleted(todo)}
            onAddSubitem={(todo) => void handleSelectTodo(todo).then((saved) => { if (saved) subitemEditor.handleAddSubitemInput(); })}
            onDeleteSubitem={(todo, subitem) => void flushSubitems().then((saved) => { if (saved) void subitemEditor.handleDeleteSubitem(subitem.id, todo.id); })}
            onToggleSubitem={(subitem) => void subitemEditor.handleToggleSubitemCompleted(subitem)}
            onEditingSubitemChange={subitemEditor.setEditingSubitemContent}
            onCommitSubitem={() => void subitemEditor.commitEditingSubitem()}
            onCancelSubitem={subitemEditor.cancelEditingSubitem}
            onPendingSubitemChange={subitemEditor.handlePendingSubitemChange}
            onCommitPendingSubitem={(id) => void subitemEditor.commitPendingSubitem(id)}
            onRemovePendingSubitem={subitemEditor.removePendingSubitem}
          />
        ) : (
          <>
            <TodoSidebar
              mode={workspaceMode}
              remainingCountText={copy.remainingCount(todos.filter((item) => !item.isCompleted).length)}
              totalCountText={copy.totalCount(todos.length)}
              noteCountText={copy.noteCount(notes.length)}
              copy={{
                setting: copy.setting,
                globalSearch: copy.productivity.globalSearch.title,
                desktopTitle: copy.desktop.title,
                desktopDescription: copy.desktop.description,
                todoTab: copy.workspaceTabs.todos,
                noteTab: copy.workspaceTabs.notes,
                quickAddPlaceholder: copy.quickAddPlaceholder,
                calendarEntryTitle: copy.calendarEntryTitle,
                calendarEntryDescription: copy.calendarEntryDescription,
                aiAssistantTitle: copy.aiAssistant.title,
                loading: copy.loading,
                emptyTodos: copy.emptyTodos,
                untitledTodo: copy.untitledTodo,
                groupsTitle: copy.sidebarGroup.groupsTitle,
                addGroup: copy.sidebarGroup.addGroup,
                addGroupPlaceholder: copy.sidebarGroup.addGroupPlaceholder,
                createMenuTitle: copy.sidebarGroup.createMenuTitle,
                createTodo: copy.sidebarGroup.createTodo,
                emptyGroup: copy.sidebarGroup.emptyGroup,
                renameGroup: copy.sidebarGroup.renameGroup,
                deleteGroup: copy.sidebarGroup.deleteGroup,
                defaultGroupName: copy.sidebarGroup.defaultGroupName,
                notesTitle: copy.notesTitle,
                newNote: copy.newNote,
                emptyNotes: copy.emptyNotes,
                untitledNote: copy.untitledNote,
                emptyNotePreview: copy.emptyNotePreview,
                filterTitle: copy.productivity.filterTitle,
                filterViews: copy.productivity.filterViews,
                filterScope: copy.productivity.filterScope,
                clearFilters: copy.productivity.clearFilters,
                tagsTitle: copy.productivity.tagsTitle,
                allTags: copy.productivity.allTags,
                allPriorities: copy.productivity.allPriorities,
                smartViews: copy.productivity.smartViews,
                activeNotes: copy.productivity.activeNotes,
                favoriteNotes: copy.productivity.favoriteNotes,
                archivedNotes: copy.productivity.archivedNotes,
                priorityLabel: copy.productivity.priorityLabel,
                priorities: copy.productivity.priorities,
                todoProgressLabel: copy.todoProgressLabel,
                groupProgressLabel: copy.groupProgressLabel,
                pin: copy.productivity.pin,
                favorite: copy.productivity.favorite,
                trash: copy.productivity.trash,
              }}
              quickTitle={quickTitle}
              isCalendarOpen={calendar.isCalendarOpen}
              aiEnabled={aiConfig.enabled}
              isAIAssistantOpen={isAIAssistantOpen}
              loading={loading}
              isCreatingTodo={isCreatingTodo}
              togglingTodoIds={togglingTodoIds}
              saving={saving}
              groups={groups}
              todos={sidebarTodos}
              notes={notes}
              selectedId={selectedId}
              selectedNoteId={selectedNoteId}
              activeGroupId={activeGroupId}
              onModeChange={handleWorkspaceModeChange}
              onOpenGlobalSearch={() => setIsGlobalSearchOpen(true)}
              onOpenSettings={() => settings.openSettings('data')}
              onOpenDesktopMode={() => void desktop.changeMode(true)}
              onQuickTitleChange={setQuickTitle}
              onQuickCreate={() => void handleCreateNewTodo()}
              onOpenCalendarBoard={openCalendarBoard}
              onOpenAIAssistant={() => void handleOpenAIAssistant()}
              onRegisterTodoRef={registerTodoRef}
              onSelectTodo={handleSelectTodo}
              onSelectNote={(note) => void selectNote(note)}
              onCreateNote={() => void flushAllEdits().then((saved) => { if (saved) void createNote(); })}
              onSelectGroup={selectGroup}
              onToggleCompleted={(todo) => void handleToggleCompleted(todo)}
              onCreateGroup={(name) => void handleCreateGroup(name)}
              onCreateTodo={(groupID) => void handleCreateNewTodo('', groupID)}
              onRenameGroup={(id, name) => void handleRenameGroup(id, name)}
              onReorderGroups={(ids) => void handleReorderGroups(ids)}
              onReorderTodos={(groupID, ids) => void handleReorderTodos(groupID, ids)}
              onRequestDeleteGroup={(group) => { setGroupPendingDelete(group); setDeleteGroupTodos(false); }}
              onOpenTrash={() => { clearEmptyTrashError(); setIsTrashOpen(true); }}
            />

            {workspaceMode === 'todos' && isAIAssistantOpen && aiConfig.enabled ? (
              <AIAssistantPane
                copy={copy.aiAssistant}
                aiConfig={aiConfig}
                todoCount={todos.length}
                messages={aiChat.messages}
                selectedProfileId={aiChat.selectedProfileId}
                isStreaming={aiChat.isStreaming}
                savingNote={saving}
                onSelectProfile={aiChat.setSelectedProfileId}
                onSendMessage={(text) => void aiChat.sendMessage(text)}
                onStopStreaming={aiChat.stopStreaming}
                onClearChat={aiChat.clearChat}
                onOpenSettings={() => settings.openSettings('ai')}
                onSaveAsNote={handleSaveAITurnAsNote}
              />
            ) : workspaceMode === 'todos' ? (
              <TodoDetailPane
                error={errorMessage}
                selectedTodo={selectedTodo}
                locale={locale}
                copy={{
                  blankTitle: copy.blankTitle,
                  blankDescription: copy.blankDescription,
                  preview: copy.previewNote,
                  edit: copy.edit,
                  delete: copy.delete,
                  titlePlaceholder: copy.titlePlaceholder,
                  summaryPlaceholder: copy.summaryPlaceholder,
                  groupLabel: copy.groupDetail.groupLabel,
                  dueDateLabel: copy.dueDateLabel,
                  dueDateNone: copy.dueDateNone,
                  clearDate: copy.clearDate,
                  contentPlaceholder: copy.todoContentPlaceholder,
                  subitemsTitle: copy.subitemsTitle,
                  removeSubitem: copy.removeSubitem,
                  addSubitem: copy.addSubitem,
                  subitemPlaceholder: copy.subitemPlaceholder,
                  emptySubitems: copy.emptySubitems,
                  untitledTodo: copy.untitledTodo,
                  priorityLabel: copy.productivity.priorityLabel,
                  priorities: copy.productivity.priorities,
                  scheduleLabel: copy.productivity.scheduleLabel,
                  scheduleDescription: copy.productivity.scheduleDescription,
                  clearSchedule: copy.productivity.clearSchedule,
                  applySchedule: copy.productivity.applySchedule,
                  cancel: copy.cancel,
                  reminderLabel: copy.productivity.reminderLabel,
                  tagsLabel: copy.productivity.tagsLabel,
                  tagInputPlaceholder: copy.productivity.tagInputPlaceholder,
                  removeTag: copy.productivity.removeTag,
                  linkedNotesLabel: copy.productivity.linkedNotesLabel,
                  relationSearchPlaceholder: copy.productivity.searchLinkedNotes,
                  relationEmpty: copy.productivity.noLinkableNotes,
                  relationSelectedCount: copy.productivity.linkedCount,
                  relationDone: copy.productivity.relationDone,
                  close: copy.close,
                  untitledRelatedItem: copy.untitledNote,
                  favorite: copy.productivity.favorite,
                  archive: copy.productivity.archive,
                  saveStatus: copy.saveStatus,
                  retrySave: copy.retrySave,
                  workLog: copy.workLog,
                }}
                createdAtText={createdAtText}
                saveStatus={saveStatus}
                onRetrySave={() => void flushCurrentTodo()}
                isEditing={isEditing}
                saving={saving}
                draft={draft}
                isDeleting={isDeletingTodo}
                groups={groups}
                notes={notes}
                selectedGroupName={selectedGroupName}
                detailHTML={detailHTML}
                visibleSubitems={subitemEditor.visibleSubitems}
                pendingSubitems={subitemEditor.pendingSubitems}
                editingSubitemId={subitemEditor.editingSubitemId}
                editingSubitemContent={subitemEditor.editingSubitemContent}
                onExitEditMode={exitEditMode}
                onEnterEditMode={() => setIsEditing(true)}
                onRequestDelete={() => { if (selectedId) setIsDeleteConfirmOpen(true); }}
                onDraftChange={(updater) => setDraft(updater)}
                onDeleteSubitem={(id) => void subitemEditor.handleDeleteSubitem(id)}
                onAddSubitemInput={subitemEditor.handleAddSubitemInput}
                onStartEditingSubitem={subitemEditor.startEditingSubitem}
                onEditingSubitemContentChange={subitemEditor.setEditingSubitemContent}
                onCommitEditingSubitem={() => void subitemEditor.commitEditingSubitem()}
                onCancelEditingSubitem={subitemEditor.cancelEditingSubitem}
                onPendingSubitemChange={subitemEditor.handlePendingSubitemChange}
                onCommitPendingSubitem={(id) => void subitemEditor.commitPendingSubitem(id)}
                onRemovePendingSubitem={subitemEditor.removePendingSubitem}
                onToggleSubitemCompleted={(subitem) => void subitemEditor.handleToggleSubitemCompleted(subitem)}
                onCreateWorkLog={handleCreateWorkLog}
                onUpdateWorkLog={handleUpdateWorkLog}
                onDeleteWorkLog={(todoId, logId) => handleDeleteWorkLog({ todoId, id: logId })}
                formattedDraftDueDate={draft.dueDate ? formatDueDate(draft.dueDate, locale) : copy.dueDateNone}
                formattedSelectedDueDate={selectedTodo?.dueDate ? formatDueDate(selectedTodo.dueDate, locale) : copy.dueDateNone}
              />
            ) : (
              <NoteEditorPane
                error={errorMessage}
                selectedNote={selectedNote}
                todos={todos}
                backlinks={selectedNoteBacklinks}
                draft={noteDraft}
                saveStatus={noteSaveStatus}
                onRetrySave={() => void flushCurrentNote()}
                isPreview={isNotePreview}
                saving={saving}
                previewHTML={notePreviewHTML}
                locale={locale}
                copy={{
                  blankTitle: copy.noteBlankTitle,
                  blankDescription: copy.noteBlankDescription,
                  createNote: copy.newNote,
                  titlePlaceholder: copy.noteTitlePlaceholder,
                  contentPlaceholder: copy.noteContentPlaceholder,
                  editMode: copy.editNote,
                  previewMode: copy.previewNote,
                  deleteNote: copy.deleteNote,
                  transfer: { ...copy.noteTransfer, importMarkdown: copy.importMarkdown, exportMarkdown: copy.exportMarkdown },
                  characterCount: copy.noteCharacterCount,
                  updatedAt: copy.noteUpdatedAt,
                  tagsLabel: copy.productivity.tagsLabel,
                  tagInputPlaceholder: copy.productivity.tagInputPlaceholder,
                  removeTag: copy.productivity.removeTag,
                  linkedTodosLabel: copy.productivity.linkedTodosLabel,
                  relationSearchPlaceholder: copy.productivity.searchLinkedTodos,
                  relationEmpty: copy.productivity.noLinkableTodos,
                  relationSelectedCount: copy.productivity.linkedCount,
                  relationDone: copy.productivity.relationDone,
                  close: copy.close,
                  untitledRelatedItem: copy.untitledTodo,
                  backlinksLabel: copy.productivity.backlinksLabel,
                  pin: copy.productivity.pin,
                  favorite: copy.productivity.favorite,
                  archive: copy.productivity.archive,
                  saveStatus: copy.saveStatus,
                  retrySave: copy.retrySave,
                }}
                onDraftChange={setNoteDraft}
                onExportDocument={(format) => void exportDocument(format)}
                onImportMarkdown={() => void importMarkdown()}
                onPreviewChange={setIsNotePreview}
                onCreateNote={() => void flushAllEdits().then((saved) => { if (saved) void createNote(); })}
                onRequestDelete={() => setIsDeleteNoteConfirmOpen(true)}
                onSelectTodo={async (todo) => {
                  if (!(await handleWorkspaceModeChange('todos'))) return;
                  await handleSelectTodo(todo);
                }}
                onSelectNote={(note) => void selectNote(note)}
                onOpenNoteLink={async (noteID) => {
                  const note = notes.find((item) => item.id === noteID);
                  if (!note || !(await handleWorkspaceModeChange('notes'))) return;
                  await selectNote(note);
                }}
              />
            )}
          </>
        )}
      </div>

      <AppModals
        copy={copy}
        locale={locale}
        theme={theme}
        errorMessage={errorMessage}
        saving={saving}
        isDeletingTodo={isDeletingTodo}
        config={config}
        appVersion={appVersion}
        appReleaseDate={appReleaseDate}
        traySupported={traySupported}
        updater={{
          status: updater.status,
          result: updater.result,
          progress: updater.progress,
          error: updater.error,
          onCheck: () => void updater.checkForUpdate(),
          onDownload: () => void updater.downloadUpdate(),
          onCancelDownload: updater.cancelDownload,
          onInstall: () => void updater.installUpdate(),
          onOpenReleasePage: updater.openReleasePage,
        }}
        aiSettings={{
          config: aiSettings.config,
          saving: aiSettings.saving,
          fetchingModels: aiSettings.fetchingModels,
          testingConnection: aiSettings.testingConnection,
          onToggleEnabled: aiSettings.toggleEnabled,
          onSaveProfile: aiSettings.saveProfile,
          onDeleteProfile: aiSettings.deleteProfile,
          onSetActiveProfile: aiSettings.setActiveProfile,
          onSavePreferences: aiSettings.savePreferences,
          onFetchModels: aiSettings.fetchModels,
          onTestConnection: aiSettings.testConnection,
        }}
        desktopTransparencySupported={desktopTransparencySupported}
        isDesktopMode={desktop.isDesktopMode}
        desktopTodoModal={{
          isOpen: desktop.isDesktopMode && desktopTodoModalState !== null,
          mode: desktopTodoModalState?.mode ?? 'create',
          draft: desktopTodoModalState?.draft ?? {
            title: '',
            summary: '',
            dueDate: toDateInputValue(desktop.selectedDateKey),
            reminderAt: '',
            priority: 'q4',
            detailMarkdown: '',
          },
          onChange: (next) => {
            setDesktopTodoModalState((current) => (current ? { ...current, draft: next } : current));
          },
          onSubmit: () => void handleDesktopModalSubmit(),
          onClose: () => setDesktopTodoModalState(null),
        }}
        desktopDetailSheet={{
          isOpen: desktop.isDesktopMode && desktopDetailState !== null,
          todo: desktopDetailState ? todos.find((item) => item.id === desktopDetailState.todoId) ?? null : null,
          subitemId: desktopDetailState?.subitemId ?? null,
          onClose: () => setDesktopDetailState(null),
          onSelectSubitem: (subitemId) => {
            setDesktopDetailState((current) => (current ? { ...current, subitemId } : null));
          },
          onEditTodo: (todo) => void openDesktopEditModal(todo),
          onToggleTodo: (todo) => void handleToggleCompleted(todo),
          onToggleSubitem: (subitem: TodoSubitem) => void subitemEditor.handleToggleSubitemCompleted(subitem),
          onRenameSubitem: (todo, subitem, nextContent) => subitemEditor.renameSubitem(todo.id, subitem.id, nextContent),
          onAddSubitem: (todo) => void handleSelectTodo(todo).then((saved) => {
            if (saved) subitemEditor.handleAddSubitemInput();
          }),
          onAddWorkLog: (todo, subitemId) => void openDesktopWorkLogSheet(todo, subitemId, null),
          onEditWorkLog: (todo, log) => void openDesktopWorkLogSheet(todo, log.subitemId, log),
          onDeleteWorkLog: (todoId, logId) => handleDeleteWorkLog({ todoId, id: logId }),
        }}
        desktopWorkLogModal={{
          isOpen: desktop.isDesktopMode && desktopWorkLogModalState !== null,
          todo: desktopWorkLogModalState ? todos.find((item) => item.id === desktopWorkLogModalState.todoId) ?? null : null,
          subitemId: desktopWorkLogModalState?.subitemId ?? '',
          editingLog: desktopWorkLogModalState?.editingLog ?? null,
          onClose: () => setDesktopWorkLogModalState(null),
          onCreate: handleCreateWorkLog,
          onUpdate: handleUpdateWorkLog,
        }}
        todos={todos}
        notes={notes}
        trash={trash}
        transparency={transparency}
        isGlobalSearchOpen={isGlobalSearchOpen}
        onCloseGlobalSearch={() => setIsGlobalSearchOpen(false)}
        onOpenGlobalSearchResult={(result) => void openGlobalSearchResult(result)}
        settings={{
          isOpen: settings.isSettingsOpen,
          tab: settings.settingsTab,
          storageInput: settings.storageInput,
          isDirectoryConfirmOpen: settings.isDirectoryConfirmOpen,
          onClose: settings.closeSettings,
          onTabChange: settings.setSettingsTab,
          onBrowseStorageDir: () => void settings.handleBrowseStorageDir(),
          onRequestStorageDirChange: settings.handleRequestStorageDirChange,
          onChangeLanguage: (language) => void settings.handleChangeLanguage(language),
          onChangeTheme: (nextTheme) => void settings.handleChangeTheme(nextTheme),
          onToggleMinimizeToTray: (enabled) => void settings.handleToggleMinimizeToTray(enabled),
          onCloseDirectoryConfirm: () => settings.setIsDirectoryConfirmOpen(false),
          onConfirmStorageDir: (mode) => void settings.handleConfirmStorageDir(mode),
        }}
        isDeleteConfirmOpen={isDeleteConfirmOpen}
        onCloseDeleteTodo={() => setIsDeleteConfirmOpen(false)}
        onConfirmDeleteTodo={() => void handleConfirmDeleteTodo()}
        isDeleteNoteConfirmOpen={isDeleteNoteConfirmOpen}
        onCloseDeleteNote={() => setIsDeleteNoteConfirmOpen(false)}
        onConfirmDeleteNote={() => void (async () => {
          if (!(await flushAllEdits())) return;
          const deletedNote = selectedNote;
          if (!(await deleteNote())) return;
          setIsDeleteNoteConfirmOpen(false);
          if (deletedNote) {
            setUndoTrash({ kind: 'note', id: deletedNote.id });
            setTrash((current) => ({ ...current, notes: [...current.notes.filter((note) => note.id !== deletedNote.id), {
              ...deletedNote, isTrashed: true, trashedAt: new Date().toISOString(),
            }] }));
          }
          try { await refreshBootstrap(); } catch { /* Keep the successful local deletion and trash entry. */ }
        })()}
        groupPendingDelete={groupPendingDelete}
        deleteGroupTodos={deleteGroupTodos}
        onDeleteGroupTodosChange={setDeleteGroupTodos}
        onCloseDeleteGroup={() => { setGroupPendingDelete(null); setDeleteGroupTodos(false); }}
        onConfirmDeleteGroup={() => void confirmDeleteGroup()}
        isTrashOpen={isTrashOpen}
        isEmptyingTrash={isEmptyingTrash}
        emptyTrashError={emptyTrashError}
        onCloseTrash={() => setIsTrashOpen(false)}
        onRestoreTrash={(kind, id) => void restoreTrashItem(kind, id)}
        onPurgeTrash={(kind, id) => void purgeTrashItem(kind, id)}
        onEmptyTrash={handleEmptyTrash}
        undoTrash={undoTrash}
        onDismissUndo={() => setUndoTrash(null)}
        reminders={activeReminders}
        onOpenReminderTodo={(todoId) => void openReminderTodo(todoId)}
        onSnoozeReminder={(reminder, minutes) => void handleSnoozeReminder(reminder, minutes)}
        onCompleteReminder={(reminder) => void handleCompleteReminder(reminder)}
        onDismissReminder={(reminder) => dismissReminder(reminder.todoId, reminder.reminderAt)}
        dueDatePicker={{
          isOpen: calendar.isDueDatePickerOpen,
          cursor: calendar.dueDatePickerCursor,
          weekdayLabels: calendar.weekdayLabels,
          cells: calendar.dueDatePickerCells,
          onClose: () => calendar.setIsDueDatePickerOpen(false),
          onCursorChange: calendar.setDueDatePickerCursor,
          onPickDate: (value) => { setDraft((current) => ({ ...current, dueDate: value })); calendar.setIsDueDatePickerOpen(false); },
        }}
        calendar={{
          isOpen: calendar.isCalendarOpen,
          view: calendar.calendarView,
          periodLabel: calendar.calendarPeriodLabel,
          weekdayLabels: calendar.weekdayLabels,
          selectedDateTitle: calendar.selectedDateTitle,
          selectedDateTodos: calendar.selectedDateTodos,
          cells: calendar.calendarCells,
          onClose: () => calendar.setIsCalendarOpen(false),
          onViewChange: calendar.setCalendarView,
          onShift: calendar.shiftCalendar,
          onToday: () => {
            const today = startOfDay(new Date());
            calendar.setCalendarCursor(today);
            calendar.setSelectedCalendarDate(today);
          },
          onSelectDate: calendar.setSelectedCalendarDate,
          onOpenTodo: async (todo) => {
            if (!(await handleSelectTodo(todo))) return;
            requestScrollToTodo(todo.id);
            calendar.setIsCalendarOpen(false);
          },
          onRescheduleTodo: (todoId, targetDateKey) => void (async () => {
            const updated = await handleRescheduleTodo(todoId, targetDateKey);
            if (updated) {
              const nextDate = parseDateKey(targetDateKey);
              if (nextDate) calendar.setSelectedCalendarDate(startOfDay(nextDate));
            }
          })(),
        }}
      />
    </>
  );
}

export default App;
