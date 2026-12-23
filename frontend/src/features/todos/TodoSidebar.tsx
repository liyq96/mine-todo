import { useEffect, useMemo, useRef, useState } from 'react';
import {
  IconCalendarMonth,
  IconCheck,
  IconChevronRight,
  IconDots,
  IconFlag3,
  IconFolder,
  IconFolderOpen,
  IconLayoutSidebarRightCollapse,
  IconListCheck,
  IconNote,
  IconPencil,
  IconPlus,
  IconSearch,
  IconSettings,
  IconSparkles,
  IconStarFilled,
  IconTrash,
} from '@tabler/icons-react';
import type { NoteFilter, TodoSmartView, WorkspaceMode } from '../../appTypes';
import { matchesTodoView } from '../../lib/productivity';
import { computeGroupProgress, computeTodoProgress } from '../../lib/todos';
import type { Note, Todo, TodoGroup, TodoPriority } from '../../types';
import { SidebarFilterMenu } from './SidebarFilterMenu';
import { SidebarNoteList } from './SidebarNoteList';
import { TodoProgressRing } from './TodoProgressRing';

type DragPayload =
  | { kind: 'group'; id: string }
  | { kind: 'todo'; id: string; groupId: string };

type DropTarget =
  | { kind: 'group'; id: string; position: 'before' | 'after' }
  | { kind: 'group-into'; id: string }
  | { kind: 'todo'; id: string; groupId: string; position: 'before' | 'after' };

type SidebarCopy = {
  setting: string;
  globalSearch: string;
  desktopTitle: string;
  desktopDescription: string;
  todoTab: string;
  noteTab: string;
  quickAddPlaceholder: string;
  calendarEntryTitle: string;
  calendarEntryDescription: string;
  aiAssistantTitle: string;
  loading: string;
  emptyTodos: string;
  untitledTodo: string;
  groupsTitle: string;
  addGroup: string;
  addGroupPlaceholder: string;
  createMenuTitle: string;
  createTodo: string;
  emptyGroup: string;
  renameGroup: string;
  deleteGroup: string;
  defaultGroupName: string;
  notesTitle: string;
  newNote: string;
  emptyNotes: string;
  untitledNote: string;
  emptyNotePreview: string;
  filterTitle: string;
  filterViews: string;
  filterScope: string;
  clearFilters: string;
  tagsTitle: string;
  allTags: string;
  allPriorities: string;
  smartViews: Record<TodoSmartView, string>;
  activeNotes: string;
  favoriteNotes: string;
  archivedNotes: string;
  priorityLabel: string;
  priorities: Record<TodoPriority, string>;
  todoProgressLabel: (percent: number, completed: number, total: number, hasSubitems: boolean) => string;
  groupProgressLabel: (percent: number, completed: number, total: number) => string;
  pin: string;
  favorite: string;
  trash: string;
};

type TodoSidebarProps = {
  mode: WorkspaceMode;
  remainingCountText: string;
  totalCountText: string;
  noteCountText: string;
  copy: SidebarCopy;
  quickTitle: string;
  isCalendarOpen: boolean;
  aiEnabled: boolean;
  isAIAssistantOpen: boolean;
  loading: boolean;
  isCreatingTodo: boolean;
  togglingTodoIds: string[];
  saving: boolean;
  groups: TodoGroup[];
  todos: Todo[];
  notes: Note[];
  selectedId: string | null;
  selectedNoteId: string | null;
  activeGroupId: string | null;
  onModeChange: (mode: WorkspaceMode) => void;
  onOpenGlobalSearch: () => void;
  onOpenSettings: () => void;
  onOpenDesktopMode: () => void;
  onQuickTitleChange: (value: string) => void;
  onQuickCreate: () => void;
  onOpenCalendarBoard: () => void;
  onOpenAIAssistant: () => void;
  onRegisterTodoRef: (id: string, node: HTMLButtonElement | null) => void;
  onSelectTodo: (todo: Todo) => void;
  onSelectNote: (note: Note) => void;
  onCreateNote: () => void;
  onSelectGroup: (groupID: string) => void;
  onToggleCompleted: (todo: Todo) => void;
  onCreateGroup: (name: string) => void;
  onCreateTodo: (groupID?: string) => void;
  onRenameGroup: (id: string, name: string) => void;
  onReorderGroups: (ids: string[]) => void;
  onReorderTodos: (groupID: string, ids: string[]) => void;
  onRequestDeleteGroup: (group: TodoGroup) => void;
  onOpenTrash: () => void;
};

function reorderList(ids: string[], movingId: string, targetId: string, position: 'before' | 'after') {
  const withoutMoving = ids.filter((id) => id !== movingId);
  const targetIndex = withoutMoving.indexOf(targetId);
  if (targetIndex < 0) {
    return [...withoutMoving, movingId];
  }
  const insertAt = position === 'before' ? targetIndex : targetIndex + 1;
  withoutMoving.splice(insertAt, 0, movingId);
  return withoutMoving;
}

export function TodoSidebar({
  mode,
  remainingCountText,
  totalCountText,
  noteCountText,
  copy,
  quickTitle,
  isCalendarOpen,
  aiEnabled,
  isAIAssistantOpen,
  loading,
  isCreatingTodo,
  togglingTodoIds,
  saving,
  groups,
  todos,
  notes,
  selectedId,
  selectedNoteId,
  activeGroupId,
  onModeChange,
  onOpenGlobalSearch,
  onOpenSettings,
  onOpenDesktopMode,
  onQuickTitleChange,
  onQuickCreate,
  onOpenCalendarBoard,
  onOpenAIAssistant,
  onRegisterTodoRef,
  onSelectTodo,
  onSelectNote,
  onCreateNote,
  onSelectGroup,
  onToggleCompleted,
  onCreateGroup,
  onCreateTodo,
  onRenameGroup,
  onReorderGroups,
  onReorderTodos,
  onRequestDeleteGroup,
  onOpenTrash,
}: TodoSidebarProps) {
  const sidebarRef = useRef<HTMLElement | null>(null);
  const createMenuRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragPayload | null>(null);
  const [dragging, setDragging] = useState<DragPayload | null>(null);
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);
  const [isCreateMenuOpen, setIsCreateMenuOpen] = useState(false);
  const [isAddingGroup, setIsAddingGroup] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editingGroupName, setEditingGroupName] = useState('');
  const [collapsedGroupIds, setCollapsedGroupIds] = useState<string[]>([]);
  const [menuGroupId, setMenuGroupId] = useState<string | null>(null);
  const [selectedTag, setSelectedTag] = useState('');
  const [smartView, setSmartView] = useState<TodoSmartView>('all');
  const [priorityFilter, setPriorityFilter] = useState<TodoPriority | 'all'>('all');
  const [noteFilter, setNoteFilter] = useState<NoteFilter>('active');
  const [isFilterMenuOpen, setIsFilterMenuOpen] = useState(false);

  const allTags = useMemo(
    () => Array.from(new Set([...todos.flatMap((todo) => todo.tags), ...notes.flatMap((note) => note.tags)]))
      .sort((left, right) => left.localeCompare(right)),
    [notes, todos],
  );

  const visibleTodos = useMemo(
    () => todos
      .filter((todo) => matchesTodoView(todo, smartView)
        && (priorityFilter === 'all' || todo.priority === priorityFilter)
        && (!selectedTag || todo.tags.includes(selectedTag)))
      .sort((left, right) => {
        const leftOrder = left.sortOrder ?? 0;
        const rightOrder = right.sortOrder ?? 0;
        if (leftOrder !== rightOrder) return leftOrder - rightOrder;
        return new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime();
      }),
    [priorityFilter, selectedTag, smartView, todos],
  );

  const visibleNotes = useMemo(
    () => notes
      .filter((note) => {
        if (noteFilter === 'archived') return note.isArchived;
        if (noteFilter === 'favorites') return note.isFavorite && !note.isArchived;
        return !note.isArchived;
      })
      .filter((note) => !selectedTag || note.tags.includes(selectedTag))
      .sort((left, right) => Number(right.isPinned) - Number(left.isPinned) || Number(right.isFavorite) - Number(left.isFavorite) || new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime()),
    [noteFilter, notes, selectedTag],
  );

  const activeFilterCount = Number(Boolean(selectedTag))
    + (mode === 'todos' ? Number(smartView !== 'all') + Number(priorityFilter !== 'all') : Number(noteFilter !== 'active'));

  const groupedTodos = useMemo(() => {
    const entries = new Map<string, Todo[]>();
    for (const group of groups) entries.set(group.id, []);
    for (const todo of visibleTodos) {
      if (!entries.has(todo.groupId)) entries.set(todo.groupId, []);
      entries.get(todo.groupId)?.push(todo);
    }
    return entries;
  }, [groups, visibleTodos]);

  useEffect(() => {
    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node;
      if (!sidebarRef.current?.contains(target)) setMenuGroupId(null);
      if (!createMenuRef.current?.contains(target)) setIsCreateMenuOpen(false);
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMenuGroupId(null);
        setIsCreateMenuOpen(false);
        setIsFilterMenuOpen(false);
      }
    }
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  function clearDragState() {
    dragRef.current = null;
    setDragging(null);
    setDropTarget(null);
  }

  function submitGroup() {
    const nextName = groupName.trim();
    if (!nextName) return;
    onCreateGroup(nextName);
    setGroupName('');
    setIsAddingGroup(false);
  }

  function submitRenameGroup() {
    const nextName = editingGroupName.trim();
    if (nextName && editingGroupId) onRenameGroup(editingGroupId, nextName);
    setEditingGroupId(null);
    setEditingGroupName('');
  }

  function toggleGroup(groupID: string) {
    onSelectGroup(groupID);
    setCollapsedGroupIds((current) =>
      current.includes(groupID) ? current.filter((item) => item !== groupID) : [...current, groupID],
    );
  }

  function handleGroupDrop(targetGroupId: string, position: 'before' | 'after') {
    const payload = dragRef.current;
    clearDragState();
    if (!payload) return;
    if (payload.kind === 'group') {
      if (payload.id === targetGroupId || payload.id === 'default') return;
      const customIds = groups.filter((group) => group.id !== 'default').map((group) => group.id);
      const nextCustomIds = targetGroupId === 'default'
        ? [payload.id, ...customIds.filter((id) => id !== payload.id)]
        : reorderList(customIds, payload.id, targetGroupId, position);
      onReorderGroups(['default', ...nextCustomIds]);
      return;
    }
    if (payload.kind === 'todo') {
      const targetItems = (groupedTodos.get(targetGroupId) ?? []).map((item) => item.id).filter((id) => id !== payload.id);
      onReorderTodos(targetGroupId, [payload.id, ...targetItems]);
    }
  }

  function handleTodoDrop(targetGroupId: string, targetTodoId: string, position: 'before' | 'after') {
    const payload = dragRef.current;
    clearDragState();
    if (!payload || payload.kind !== 'todo') return;
    if (payload.id === targetTodoId && payload.groupId === targetGroupId) return;
    const currentGroupIds = (groupedTodos.get(targetGroupId) ?? []).map((item) => item.id);
    const nextIds = reorderList(currentGroupIds, payload.id, targetTodoId, position);
    onReorderTodos(targetGroupId, nextIds);
  }

  const filterMenu = (
    <SidebarFilterMenu
      mode={mode}
      open={isFilterMenuOpen}
      activeFilterCount={activeFilterCount}
      smartView={smartView}
      priorityFilter={priorityFilter}
      noteFilter={noteFilter}
      selectedTag={selectedTag}
      allTags={allTags}
      copy={copy}
      onOpenChange={(open) => {
        setIsFilterMenuOpen(open);
        if (open) setIsCreateMenuOpen(false);
      }}
      onSmartViewChange={setSmartView}
      onPriorityFilterChange={setPriorityFilter}
      onNoteFilterChange={setNoteFilter}
      onTagChange={setSelectedTag}
      onClearFilters={() => {
        setSelectedTag('');
        if (mode === 'todos') {
          setSmartView('all');
          setPriorityFilter('all');
        } else {
          setNoteFilter('active');
        }
      }}
    />
  );

  return (
    <aside ref={sidebarRef} className="sidebar">
      <div className="sidebar__topbar">
        <div className="sidebar__brand">
          <span className="sidebar__mark" aria-hidden="true" />
          <span className="sidebar__brand-name">Mine ToDo</span>
          <div className="sidebar__meta">
            {mode === 'todos' ? <><span>{remainingCountText}</span><span>{totalCountText}</span></> : <span>{noteCountText}</span>}
          </div>
        </div>
        <div className="sidebar__topbar-actions">
          <button type="button" className="topbar-icon-link" onClick={onOpenGlobalSearch} title={copy.globalSearch} aria-label={copy.globalSearch}>
            <IconSearch size={16} stroke={2} />
          </button>
          <button type="button" className="topbar-icon-link" onClick={onOpenSettings} title={copy.setting} aria-label={copy.setting}>
            <IconSettings size={16} stroke={2} />
          </button>
        </div>
      </div>

      <nav className="workspace-switch" aria-label={`${copy.todoTab} / ${copy.noteTab}`}>
        <button type="button" className={`workspace-switch__button ${mode === 'todos' ? 'is-active' : ''}`} onClick={() => { setIsFilterMenuOpen(false); onModeChange('todos'); }} aria-current={mode === 'todos' ? 'page' : undefined}>
          <IconListCheck size={16} stroke={2} aria-hidden="true" />{copy.todoTab}
        </button>
        <button type="button" className={`workspace-switch__button ${mode === 'notes' ? 'is-active' : ''}`} onClick={() => { setIsFilterMenuOpen(false); onModeChange('notes'); }} aria-current={mode === 'notes' ? 'page' : undefined}>
          <IconNote size={16} stroke={2} aria-hidden="true" />{copy.noteTab}
        </button>
      </nav>

      {mode === 'todos' ? (
        <>
          <div className="quick-entry">
            <input value={quickTitle} readOnly={isCreatingTodo} aria-busy={isCreatingTodo} onChange={(event) => onQuickTitleChange(event.target.value)} onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.repeat || event.nativeEvent.isComposing || event.keyCode === 229 || isCreatingTodo || !quickTitle.trim()) return;
              event.preventDefault();
              onQuickCreate();
            }} placeholder={copy.quickAddPlaceholder} aria-label={copy.quickAddPlaceholder} />
            <kbd className="quick-entry__key" aria-hidden="true">↵</kbd>
          </div>

          <div className="sidebar-calendar-entries sidebar-quick-list">
            <button type="button" className={`sidebar-quick-item ${isCalendarOpen ? 'is-active' : ''}`} onClick={onOpenCalendarBoard}>
              <span className="sidebar-quick-item__icon" aria-hidden="true"><IconCalendarMonth size={15} stroke={1.9} /></span>
              <span className="sidebar-quick-item__label">{copy.calendarEntryTitle}</span>
              <span className="sr-only"> {copy.calendarEntryDescription}</span>
            </button>

            <button type="button" className="sidebar-quick-item desktop-entry" onClick={onOpenDesktopMode} disabled={loading || saving}>
              <span className="sidebar-quick-item__icon" aria-hidden="true"><IconLayoutSidebarRightCollapse size={15} stroke={1.9} /></span>
              <span className="sidebar-quick-item__label">{copy.desktopTitle}</span>
              <span className="sr-only"> {copy.desktopDescription}</span>
            </button>

            {aiEnabled ? (
              <button
                type="button"
                className={`sidebar-quick-item sidebar-quick-item--ai ${isAIAssistantOpen ? 'is-active' : ''}`}
                aria-current={isAIAssistantOpen ? 'page' : undefined}
                onClick={onOpenAIAssistant}
              >
                <span className="sidebar-quick-item__icon" aria-hidden="true"><IconSparkles size={15} stroke={1.9} /></span>
                <span className="sidebar-quick-item__label">{copy.aiAssistantTitle}</span>
                {isAIAssistantOpen ? <span className="sidebar-quick-item__dot" aria-hidden="true" /> : null}
              </button>
            ) : null}
          </div>

          <div className="group-panel">
            <div className="group-panel__header">
              <span>{copy.groupsTitle}</span>
              <div ref={createMenuRef} className="group-panel__actions">
                {filterMenu}
                <button type="button" className="group-panel__add" onClick={() => { setIsCreateMenuOpen((current) => !current); setIsFilterMenuOpen(false); setIsAddingGroup(false); setGroupName(''); setMenuGroupId(null); }} title={copy.createMenuTitle} aria-label={copy.createMenuTitle} aria-haspopup="menu" aria-expanded={isCreateMenuOpen}>
                  <IconPlus size={16} stroke={2.2} aria-hidden="true" />
                </button>
                {isCreateMenuOpen ? (
                  <div className="group-row__dropdown group-panel__create-menu" role="menu" aria-label={copy.createMenuTitle}>
                    <button type="button" role="menuitem" className="group-row__dropdown-item" disabled={saving} onClick={() => { setIsCreateMenuOpen(false); setGroupName(''); setIsAddingGroup(true); }}><IconFolder size={13} stroke={2} aria-hidden="true" />{copy.addGroup}</button>
                    <button type="button" role="menuitem" className="group-row__dropdown-item" disabled={saving || isCreatingTodo} onClick={() => { setIsCreateMenuOpen(false); onCreateTodo(activeGroupId ?? groups[0]?.id); }}><IconListCheck size={13} stroke={2} aria-hidden="true" />{copy.createTodo}</button>
                  </div>
                ) : null}
              </div>
            </div>
            {isAddingGroup ? (
              <div className="group-creator">
                <input value={groupName} onChange={(event) => setGroupName(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') submitGroup(); if (event.key === 'Escape') { setIsAddingGroup(false); setGroupName(''); } }} onBlur={() => { if (!groupName.trim()) setIsAddingGroup(false); }} placeholder={copy.addGroupPlaceholder} autoFocus />
              </div>
            ) : null}
          </div>

          <div className="todo-list">
            {loading ? <p className="empty-state">{copy.loading}</p> : null}
            {!loading && groups.length === 0 ? <p className="empty-state">{copy.emptyTodos}</p> : null}
            {!loading && (smartView !== 'all' || selectedTag) && visibleTodos.length === 0 ? <p className="empty-state">{copy.emptyTodos}</p> : null}
            {!loading && groups.map((group) => {
              const items = groupedTodos.get(group.id) ?? [];
              const groupProgress = computeGroupProgress(items);
              const groupProgressText = copy.groupProgressLabel(
                groupProgress.percent,
                groupProgress.completedCount,
                groupProgress.totalCount,
              );
              const isDefaultGroup = group.id === 'default';
              const isEditingGroup = editingGroupId === group.id;
              const isCollapsed = collapsedGroupIds.includes(group.id);
              const isActiveGroup = activeGroupId === group.id;
              const isGroupDragging = dragging?.kind === 'group' && dragging.id === group.id;
              const groupDropClass = dropTarget?.kind === 'group' && dropTarget.id === group.id
                ? (dropTarget.position === 'before' ? 'is-drag-over-before' : 'is-drag-over-after')
                : dropTarget?.kind === 'group-into' && dropTarget.id === group.id ? 'is-drop-group' : '';

              if ((smartView !== 'all' || selectedTag) && items.length === 0) return null;
              return (
                <section key={group.id} className="group-section" data-group-id={group.id}>
                  <div
                    className={`group-row ${isActiveGroup ? 'is-focused' : ''} ${isGroupDragging ? 'is-dragging' : ''} ${groupDropClass}`}
                    draggable={!isDefaultGroup && !isEditingGroup && !saving}
                    onDragStart={(event) => {
                      if (isDefaultGroup || isEditingGroup || saving) return;
                      const payload: DragPayload = { kind: 'group', id: group.id };
                      dragRef.current = payload;
                      setDragging(payload);
                      event.dataTransfer.effectAllowed = 'move';
                      event.dataTransfer.setData('text/plain', `group:${group.id}`);
                    }}
                    onDragOver={(event) => {
                      const payload = dragRef.current;
                      if (!payload) return;
                      if (payload.kind === 'group' && payload.id !== group.id) {
                        event.preventDefault();
                        event.dataTransfer.dropEffect = 'move';
                        const rect = event.currentTarget.getBoundingClientRect();
                        const position = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                        setDropTarget({ kind: 'group', id: group.id, position });
                      } else if (payload.kind === 'todo') {
                        event.preventDefault();
                        event.dataTransfer.dropEffect = 'move';
                        setDropTarget({ kind: 'group-into', id: group.id });
                      }
                    }}
                    onDragLeave={() => {
                      if ((dropTarget?.kind === 'group' || dropTarget?.kind === 'group-into') && dropTarget.id === group.id) {
                        setDropTarget(null);
                      }
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      const rect = event.currentTarget.getBoundingClientRect();
                      const position = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                      handleGroupDrop(group.id, position);
                    }}
                    onDragEnd={clearDragState}
                  >
                    {isEditingGroup ? (
                      <input className="group-row__input" value={editingGroupName} onChange={(event) => setEditingGroupName(event.target.value)} onBlur={submitRenameGroup} onKeyDown={(event) => { if (event.key === 'Enter') submitRenameGroup(); if (event.key === 'Escape') { setEditingGroupId(null); setEditingGroupName(''); } }} autoFocus />
                    ) : (
                      <button type="button" className="group-row__main" onClick={() => toggleGroup(group.id)} aria-expanded={!isCollapsed}>
                        <span className={`group-row__icon ${isCollapsed ? 'is-collapsed' : ''}`} aria-hidden="true">{isCollapsed ? <IconFolder size={17} stroke={1.9} /> : <IconFolderOpen size={17} stroke={1.9} />}</span>
                        <span className="group-row__label">
                          <span className="group-row__name">{group.name || copy.defaultGroupName}</span>
                          <span
                            className={`group-row__progress-wrap${groupProgress.isComplete ? ' is-complete' : groupProgress.percent > 0 ? ' is-active' : ''}`}
                            role="progressbar"
                            aria-label={groupProgressText}
                            aria-valuenow={groupProgress.percent}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            title={groupProgressText}
                          >
                            <span className="group-row__progress"><span style={{ width: `${groupProgress.percent}%` }} /></span>
                            <span className="group-row__percent">{groupProgress.percent}%</span>
                          </span>
                        </span>
                        <span className="group-row__count">{items.length}</span>
                      </button>
                    )}

                    {!isDefaultGroup ? (
                      <div className="group-row__actions">
                        <button type="button" className="group-row__menu" onClick={() => { setMenuGroupId((current) => (current === group.id ? null : group.id)); setIsCreateMenuOpen(false); }} disabled={saving} aria-label={`${group.name} ${copy.renameGroup} / ${copy.deleteGroup}`} aria-expanded={menuGroupId === group.id}>
                          <IconDots size={15} stroke={2.1} />
                        </button>
                        {menuGroupId === group.id ? (
                          <div className="group-row__dropdown">
                            <button type="button" className="group-row__dropdown-item" onClick={() => { setEditingGroupId(group.id); setEditingGroupName(group.name); setMenuGroupId(null); }}><IconPencil size={13} stroke={2} aria-hidden="true" />{copy.renameGroup}</button>
                            <button type="button" className="group-row__dropdown-item is-danger" onClick={() => { onRequestDeleteGroup(group); setMenuGroupId(null); }}><IconTrash size={13} stroke={2} aria-hidden="true" />{copy.deleteGroup}</button>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  <div className={`group-section__todos ${isCollapsed ? 'is-collapsed' : ''}`}>
                    {items.length === 0 ? <p className="group-empty">{copy.emptyGroup}</p> : null}
                    {items.map((todo) => {
                      const todoProgress = computeTodoProgress(todo);
                      const todoProgressText = copy.todoProgressLabel(
                        todoProgress.percent,
                        todoProgress.completed,
                        todoProgress.total,
                        todoProgress.hasSubitems,
                      );
                      const isTodoDragging = dragging?.kind === 'todo' && dragging.id === todo.id;
                      const todoDropClass = dropTarget?.kind === 'todo' && dropTarget.id === todo.id
                        ? (dropTarget.position === 'before' ? 'is-drag-over-before' : 'is-drag-over-after')
                        : '';
                      return (
                        <div
                          key={todo.id}
                          data-todo-id={todo.id}
                          draggable={!saving}
                          onDragStart={(event) => {
                            if (saving) return;
                            const payload: DragPayload = { kind: 'todo', id: todo.id, groupId: group.id };
                            dragRef.current = payload;
                            setDragging(payload);
                            event.dataTransfer.effectAllowed = 'move';
                            event.dataTransfer.setData('text/plain', `todo:${todo.id}`);
                          }}
                          onDragOver={(event) => {
                            const payload = dragRef.current;
                            if (!payload || payload.kind !== 'todo' || payload.id === todo.id) return;
                            event.preventDefault();
                            event.dataTransfer.dropEffect = 'move';
                            const rect = event.currentTarget.getBoundingClientRect();
                            const position = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                            setDropTarget({ kind: 'todo', id: todo.id, groupId: group.id, position });
                          }}
                          onDragLeave={() => {
                            if (dropTarget?.kind === 'todo' && dropTarget.id === todo.id) setDropTarget(null);
                          }}
                          onDrop={(event) => {
                            event.preventDefault();
                            const rect = event.currentTarget.getBoundingClientRect();
                            const position = event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                            handleTodoDrop(group.id, todo.id, position);
                          }}
                          onDragEnd={clearDragState}
                          className={`todo-row ${!isAIAssistantOpen && selectedId === todo.id ? 'is-active' : ''} ${todo.isCompleted ? 'is-completed' : ''} ${isTodoDragging ? 'is-dragging' : ''} ${todoDropClass}`}
                        >
                          <button type="button" className={`check-circle ${todo.isCompleted ? 'is-completed' : ''}`} disabled={togglingTodoIds.includes(todo.id)} aria-busy={togglingTodoIds.includes(todo.id)} onClick={() => onToggleCompleted(todo)} aria-label={todo.title} aria-pressed={todo.isCompleted}>
                            {todo.isCompleted ? <IconCheck size={9} stroke={2.8} /> : null}
                          </button>
                          <button ref={(node) => onRegisterTodoRef(todo.id, node)} type="button" className="todo-row__main" onClick={() => onSelectTodo(todo)}>
                            <span className="todo-row__content">
                              <strong title={todo.title || copy.untitledTodo}>{todo.title || copy.untitledTodo}</strong>
                              {todo.summary ? <span title={todo.summary}>{todo.summary}</span> : null}
                            </span>
                            <span className="todo-row__meta">
                              <TodoProgressRing
                                percent={todoProgress.percent}
                                label={todoProgressText}
                                size={15}
                                className="todo-row__progress"
                              />
                              {todo.isFavorite ? <IconStarFilled className="todo-row__favorite" size={13} aria-hidden="true" /> : null}
                              <span
                                className={`todo-row__priority is-priority-${todo.priority}`}
                                title={copy.priorities[todo.priority]}
                                aria-label={`${copy.priorityLabel}: ${copy.priorities[todo.priority]}`}
                              >
                                <IconFlag3 size={13} stroke={1.8} aria-hidden="true" />
                              </span>
                              {todo.subitems.length ? <span className="todo-row__badge"><IconListCheck size={11} stroke={2} aria-hidden="true" />{todoProgress.completed}/{todoProgress.total}</span> : null}
                            </span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        </>
      ) : (
        <SidebarNoteList
          loading={loading}
          saving={saving}
          notes={notes}
          visibleNotes={visibleNotes}
          selectedNoteId={selectedNoteId}
          copy={copy}
          filterMenu={filterMenu}
          onCreateNote={onCreateNote}
          onSelectNote={onSelectNote}
        />
      )}

      <button type="button" className="sidebar-trash-button" onClick={onOpenTrash}>
        <IconTrash size={15} stroke={2} aria-hidden="true" />{copy.trash}
      </button>
    </aside>
  );
}
