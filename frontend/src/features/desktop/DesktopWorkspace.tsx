import { useId, useState } from 'react';
import {
  IconCheck,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconClock,
  IconFlag3,
  IconLayoutSidebarLeftExpand,
  IconListCheck,
  IconPin,
  IconPinFilled,
  IconPlus,
  IconSettings,
  IconTrash,
} from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { parseDateKey } from '../../lib/date';
import { computeSubitemProgress, computeTodoProgress, latestWorkLogRemark } from '../../lib/todos';
import type { CalendarView, PendingSubitem, SaveStatus } from '../../appTypes';
import type { Todo, TodoDraft, TodoPriority, TodoSubitem } from '../../types';
import { AnchoredPopover } from '../_primitives/AnchoredPopover';
import { TodoProgressRing } from '../todos/TodoProgressRing';

type DesktopCopy = {
  title: string; exit: string; pin: string; unpin: string;
  previousMonth: string; nextMonth: string; previousWeek: string; nextWeek: string;
  calendarViewLabel: string; monthShort: string; weekShort: string;
  monthView: string; weekView: string;
  expand: string; collapse: string;
  expandCalendar: string; collapseCalendar: string;
  complete: string; uncomplete: string; emptyHint: string; addPlaceholder: string; done: string;
  dayCount: (count: number) => string;
  pendingCount: (count: number) => string;
  progress: (completed: number, total: number) => string;
  today: string; empty: string; loading: string; edit: string; delete: string;
  add: string; addSubitem: string; subitemPlaceholder: string; removeSubitem: string;
  addMenu: string; addMenuHeader: (title: string) => string;
  addSubitemHint: string; addWorkLog: string; addWorkLogHint: string;
  addSubitemWorkLog: string;
  titleLabel: string; summaryLabel: string; dateLabel: string; contentLabel: string;
  saveStatus: Record<SaveStatus, string>; retrySave: string; cancel: string;
  priorityLabel: string; priorities: Record<TodoPriority, string>;
  todoProgressLabel: (percent: number, completed: number, total: number, hasSubitems: boolean) => string;
  settingsTitle: string;
};

type DesktopWorkspaceProps = {
  copy: DesktopCopy;
  isAlwaysOnTop: boolean;
  isWindowChanging: boolean;
  loading: boolean;
  saving: boolean;
  error: string;
  calendarView: CalendarView;
  monthLabel: string;
  selectedDateTitle: string;
  weekdayLabels: string[];
  calendarCells: { key: string; day: number | null; label: string; isSelected: boolean; isToday: boolean; pendingCount: number }[];
  todos: Todo[];
  quickTitle: string;
  selectedId: string | null;
  isEditing: boolean;
  draft: TodoDraft;
  saveStatus: SaveStatus;
  pendingSubitems: PendingSubitem[];
  editingSubitemId: string | null;
  editingSubitemContent: string;
  onExit: () => void;
  onOpenSettings: () => void;
  onToggleAlwaysOnTop: () => void;
  onCalendarViewChange: (view: CalendarView) => void;
  onShiftMonth: (offset: number) => void;
  onSelectDate: (date: Date) => void;
  onQuickTitleChange: (value: string) => void;
  onQuickCreateTodo: () => void;
  onOpenCreateModal: () => void;
  onOpenTodoDetail: (todo: Todo) => void;
  onOpenSubitemDetail: (todo: Todo, subitem: TodoSubitem) => void;
  onOpenAddWorkLog: (todo: Todo, subitemId?: string) => void;
  onDeleteTodo: (todo: Todo) => void;
  onToggleTodo: (todo: Todo) => void;
  onAddSubitem: (todo: Todo) => void;
  onDeleteSubitem: (todo: Todo, subitem: TodoSubitem) => void;
  onToggleSubitem: (subitem: TodoSubitem) => void;
  onEditingSubitemChange: (value: string) => void;
  onCommitSubitem: () => void;
  onCancelSubitem: () => void;
  onPendingSubitemChange: (id: string, value: string) => void;
  onCommitPendingSubitem: (id: string) => void;
  onRemovePendingSubitem: (id: string) => void;
};

export function DesktopWorkspace(props: DesktopWorkspaceProps) {
  const { copy, todos, saving, selectedId, draft, calendarView } = props;
  const [collapsedIds, setCollapsedIds] = useState<string[]>([]);
  const [isCalendarExpanded, setIsCalendarExpanded] = useState(true);
  const [openAddMenuTodoId, setOpenAddMenuTodoId] = useState<string | null>(null);
  const calendarGridId = useId();

  function openBranch(todo: Todo) {
    setCollapsedIds((ids) => ids.filter((id) => id !== todo.id));
  }

  function action(label: string, icon: ReactNode, onClick: () => void, disabled = saving) {
    return <button type="button" className="desktop-icon-button" title={label} aria-label={label} onClick={onClick} disabled={disabled}>{icon}</button>;
  }

  const prevLabel = calendarView === 'week' ? copy.previousWeek : copy.previousMonth;
  const nextLabel = calendarView === 'week' ? copy.nextWeek : copy.nextMonth;

  return (
    <main className="desktop-workspace" aria-label={copy.title}>
      <header className="desktop-toolbar">
        <strong>{copy.title}</strong>
        <div className="desktop-toolbar__actions">
          {action(copy.settingsTitle, <IconSettings size={17} aria-hidden="true" />, props.onOpenSettings, props.isWindowChanging)}
          <button type="button" className="desktop-icon-button" aria-pressed={props.isAlwaysOnTop} aria-label={props.isAlwaysOnTop ? copy.unpin : copy.pin} title={props.isAlwaysOnTop ? copy.unpin : copy.pin} disabled={props.isWindowChanging} onClick={props.onToggleAlwaysOnTop}>
            {props.isAlwaysOnTop ? <IconPinFilled size={17} aria-hidden="true" /> : <IconPin size={17} aria-hidden="true" />}
          </button>
          {action(copy.exit, <IconLayoutSidebarLeftExpand size={18} aria-hidden="true" />, props.onExit, props.isWindowChanging)}
        </div>
      </header>

      <section className={`desktop-calendar${isCalendarExpanded ? '' : ' is-collapsed'}`} aria-label={props.monthLabel}>
        <div className="desktop-calendar__inner">
          <div className="desktop-calendar__header">
            <h1>
              <button type="button" className="desktop-calendar__toggle" aria-label={isCalendarExpanded ? copy.collapseCalendar : copy.expandCalendar} title={isCalendarExpanded ? copy.collapseCalendar : copy.expandCalendar} aria-expanded={isCalendarExpanded} aria-controls={calendarGridId} onClick={() => setIsCalendarExpanded((expanded) => !expanded)}>
                {isCalendarExpanded ? <IconChevronDown size={14} aria-hidden="true" /> : <IconChevronRight size={14} aria-hidden="true" />}
                <span>{props.monthLabel}</span>
              </button>
            </h1>
            <div className="desktop-toolbar__actions">
              <div className="desktop-calendar__view-switch" role="group" aria-label={copy.calendarViewLabel}>
                <button
                  type="button"
                  className={`desktop-calendar__view-btn${calendarView === 'month' ? ' is-active' : ''}`}
                  aria-pressed={calendarView === 'month'}
                  title={copy.monthView}
                  disabled={saving}
                  onClick={() => {
                    setIsCalendarExpanded(true);
                    props.onCalendarViewChange('month');
                  }}
                >
                  {copy.monthShort}
                </button>
                <button
                  type="button"
                  className={`desktop-calendar__view-btn${calendarView === 'week' ? ' is-active' : ''}`}
                  aria-pressed={calendarView === 'week'}
                  title={copy.weekView}
                  disabled={saving}
                  onClick={() => {
                    setIsCalendarExpanded(true);
                    props.onCalendarViewChange('week');
                  }}
                >
                  {copy.weekShort}
                </button>
              </div>
              {action(prevLabel, <IconChevronLeft size={16} aria-hidden="true" />, () => props.onShiftMonth(-1))}
              <button type="button" className="desktop-text-button" disabled={saving} onClick={() => props.onSelectDate(new Date())}>{copy.today}</button>
              {action(nextLabel, <IconChevronRight size={16} aria-hidden="true" />, () => props.onShiftMonth(1))}
            </div>
          </div>
          <div className={`desktop-calendar__grid${calendarView === 'week' ? ' is-week' : ''}`} id={calendarGridId} hidden={!isCalendarExpanded}>
            {props.weekdayLabels.map((label) => <span className="desktop-calendar__weekday" key={label}>{label}</span>)}
            {props.calendarCells.map((cell) => cell.day === null ? <span key={cell.key} /> : (
              <button type="button" key={cell.key} className={`desktop-calendar__day${cell.isToday ? ' is-today' : ''}`} aria-label={`${cell.label} · ${copy.pendingCount(cell.pendingCount)}`} title={`${cell.label} · ${copy.pendingCount(cell.pendingCount)}`} aria-pressed={cell.isSelected} aria-current={cell.isToday ? 'date' : undefined} disabled={saving}
                onClick={() => { const date = parseDateKey(cell.key); if (date) props.onSelectDate(date); }}>
                <span className="desktop-calendar__number">{cell.day}</span>
                {cell.pendingCount > 0 ? <span className="desktop-calendar__badge" aria-hidden="true">{cell.pendingCount}</span> : null}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="desktop-agenda" aria-label={props.selectedDateTitle}>
        <div className="desktop-agenda__heading">
          <h2>{props.selectedDateTitle}</h2>
          <span>{copy.progress(todos.filter((todo) => todo.isCompleted).length, todos.length)}</span>
        </div>
        <form className="desktop-quick-add" onSubmit={(event) => { event.preventDefault(); if (props.quickTitle.trim() && !saving) props.onQuickCreateTodo(); }}>
          <input value={props.quickTitle} onChange={(event) => props.onQuickTitleChange(event.target.value)} placeholder={copy.addPlaceholder} aria-label={copy.addPlaceholder} readOnly={saving} onKeyDown={(event) => { if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229 || event.repeat)) event.preventDefault(); }} />
          {action(copy.add, <IconPlus size={18} aria-hidden="true" />, props.onOpenCreateModal, saving)}
        </form>
        {props.error ? <div className="error-banner" role="alert">{props.error}</div> : null}
        <div className="desktop-agenda__scroll">
          {props.loading ? <p className="desktop-empty" role="status">{copy.loading}</p> : todos.length === 0 ? (
            <div className="desktop-empty"><p>{copy.empty}</p><span>{copy.emptyHint}</span></div>
          ) : (
            <ul className="desktop-tree" aria-label={copy.dayCount(todos.length)}>
              {todos.map((todo) => {
                const priority = selectedId === todo.id && props.isEditing ? draft.priority : todo.priority;
                const displayTitle = selectedId === todo.id && props.isEditing ? draft.title : todo.title;
                const todoProgress = computeTodoProgress(todo);
                const todoProgressText = copy.todoProgressLabel(
                  todoProgress.percent,
                  todoProgress.completed,
                  todoProgress.total,
                  todoProgress.hasSubitems,
                );
                const pending = selectedId === todo.id ? props.pendingSubitems : [];
                const hasChildren = todo.subitems.length > 0 || pending.length > 0;
                const expanded = !collapsedIds.includes(todo.id) || pending.length > 0 || todo.subitems.some((item) => item.id === props.editingSubitemId);
                const mainRemark = todo.subitems.length === 0 ? latestWorkLogRemark(todo.workLogs, '') : '';
                return (
                  <li key={todo.id} className="desktop-tree__branch" data-todo-id={todo.id}>
                    <div className={`desktop-tree__row${mainRemark ? ' has-remark' : ''}`}>
                      {hasChildren ? (
                        <button type="button" className="desktop-icon-button desktop-tree__toggle" aria-label={expanded ? copy.collapse : copy.expand} aria-expanded={expanded} onClick={() => setCollapsedIds((ids) => ids.includes(todo.id) ? ids.filter((id) => id !== todo.id) : [...ids, todo.id])}>
                          {expanded ? <IconChevronDown size={14} aria-hidden="true" /> : <IconChevronRight size={14} aria-hidden="true" />}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={todo.isCompleted}
                        className={`check-circle desktop-check-circle${todo.isCompleted ? ' is-completed' : ''}`}
                        disabled={saving}
                        aria-label={`${todo.isCompleted ? copy.uncomplete : copy.complete}: ${todo.title}`}
                        onClick={() => props.onToggleTodo(todo)}
                      >
                        {todo.isCompleted ? <IconCheck size={9} stroke={2.8} aria-hidden="true" /> : null}
                      </button>
                      <div className="desktop-tree__text">
                        <button
                          type="button"
                          className={`desktop-tree__title${todo.isCompleted ? ' is-completed' : ''}`}
                          disabled={saving}
                          title={displayTitle}
                          onClick={() => props.onOpenTodoDetail(todo)}
                        >
                          {displayTitle}
                        </button>
                        {mainRemark ? (
                          <span
                            className="desktop-tree__remark"
                            title={mainRemark}
                            onClick={() => { if (!saving) props.onOpenTodoDetail(todo); }}
                          >
                            {mainRemark}
                          </span>
                        ) : null}
                      </div>
                      <div className="desktop-tree__meta">
                        <TodoProgressRing
                          percent={todoProgress.percent}
                          label={todoProgressText}
                          size={15}
                          className="desktop-tree__progress"
                        />
                        <span className={`todo-row__priority is-priority-${priority}`} role="img" title={copy.priorities[priority]} aria-label={`${copy.priorityLabel}: ${copy.priorities[priority]}`}>
                          <IconFlag3 size={13} stroke={1.8} aria-hidden="true" />
                        </span>
                        <div className="desktop-tree__actions">
                          <AnchoredPopover
                            open={openAddMenuTodoId === todo.id}
                            onOpenChange={(open) => setOpenAddMenuTodoId(open ? todo.id : null)}
                            ariaLabel={copy.addMenu}
                            contentClassName="desktop-add-popover"
                            trigger={(
                              <button
                                type="button"
                                className={`desktop-icon-button${openAddMenuTodoId === todo.id ? ' is-menu-open' : ''}`}
                                aria-label={copy.addMenu}
                                title={copy.addMenu}
                                disabled={saving}
                              >
                                <IconPlus size={14} aria-hidden="true" />
                              </button>
                            )}
                          >
                            <div className="desktop-add-popover__header" title={displayTitle}>
                              {copy.addMenuHeader(displayTitle)}
                            </div>
                            <button
                              type="button"
                              role="menuitem"
                              className="desktop-add-popover__item"
                              onClick={() => {
                                setOpenAddMenuTodoId(null);
                                openBranch(todo);
                                props.onAddSubitem(todo);
                              }}
                            >
                              <span className="desktop-add-popover__icon is-subitem" aria-hidden="true">
                                <IconListCheck size={15} stroke={1.9} />
                              </span>
                              <span className="desktop-add-popover__copy">
                                <strong>{copy.addSubitem}</strong>
                                <span>{copy.addSubitemHint}</span>
                              </span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              className="desktop-add-popover__item"
                              onClick={() => {
                                setOpenAddMenuTodoId(null);
                                props.onOpenAddWorkLog(todo, '');
                              }}
                            >
                              <span className="desktop-add-popover__icon is-worklog" aria-hidden="true">
                                <IconClock size={15} stroke={1.9} />
                              </span>
                              <span className="desktop-add-popover__copy">
                                <strong>{copy.addWorkLog}</strong>
                                <span>{copy.addWorkLogHint}</span>
                              </span>
                            </button>
                          </AnchoredPopover>
                          {action(copy.delete, <IconTrash size={14} aria-hidden="true" />, () => props.onDeleteTodo(todo))}
                        </div>
                      </div>
                    </div>
                    {hasChildren && expanded ? (
                      <ul className="desktop-tree__children" aria-label={`${todo.title} · ${copy.addSubitem}`}>
                        {todo.subitems.map((subitem) => {
                          const subPercent = computeSubitemProgress(subitem);
                          const subRemark = latestWorkLogRemark(todo.workLogs, subitem.id);
                          const isEditingThisSubitem = selectedId === todo.id && props.editingSubitemId === subitem.id;
                          return (
                            <li
                              key={subitem.id}
                              className={`desktop-tree__row desktop-tree__row--child${!isEditingThisSubitem && subRemark ? ' has-remark' : ''}`}
                              data-subitem-id={subitem.id}
                            >
                              <button
                                type="button"
                                role="checkbox"
                                aria-checked={subitem.isCompleted}
                                className={`check-circle desktop-check-circle desktop-check-circle--child${subitem.isCompleted ? ' is-completed' : ''}`}
                                disabled={saving}
                                aria-label={`${subitem.isCompleted ? copy.uncomplete : copy.complete}: ${subitem.content}`}
                                onClick={() => props.onToggleSubitem(subitem)}
                              >
                                {subitem.isCompleted ? <IconCheck size={8} stroke={2.8} aria-hidden="true" /> : null}
                              </button>
                              {isEditingThisSubitem ? (
                                <form className="desktop-subitem-form" onSubmit={(event) => { event.preventDefault(); props.onCommitSubitem(); }}>
                                  <input autoFocus aria-label={copy.subitemPlaceholder} value={props.editingSubitemContent} onChange={(event) => props.onEditingSubitemChange(event.target.value)} onKeyDown={(event) => { if (event.key === 'Escape') props.onCancelSubitem(); if (event.key === 'Enter' && event.nativeEvent.isComposing) event.preventDefault(); }} />
                                  {action(copy.done, <IconCheck size={15} aria-hidden="true" />, props.onCommitSubitem)}
                                  <button type="button" className="desktop-text-button" onClick={props.onCancelSubitem}>{copy.cancel}</button>
                                </form>
                              ) : (
                                <>
                                  <div className="desktop-tree__text">
                                    <button
                                      type="button"
                                      className={`desktop-tree__title${subitem.isCompleted ? ' is-completed' : ''}`}
                                      disabled={saving}
                                      title={subitem.content}
                                      onClick={() => props.onOpenSubitemDetail(todo, subitem)}
                                    >
                                      {subitem.content}
                                    </button>
                                    {subRemark ? (
                                      <span
                                        className="desktop-tree__remark"
                                        title={subRemark}
                                        onClick={() => { if (!saving) props.onOpenSubitemDetail(todo, subitem); }}
                                      >
                                        {subRemark}
                                      </span>
                                    ) : null}
                                  </div>
                                  <div className="desktop-tree__meta">
                                    <TodoProgressRing
                                      percent={subPercent}
                                      label={`${subitem.content}: ${subPercent}%`}
                                      size={14}
                                      className="desktop-tree__progress desktop-tree__progress--child"
                                    />
                                    <div className="desktop-tree__actions">
                                      {action(copy.addSubitemWorkLog, <IconPlus size={13} aria-hidden="true" />, () => props.onOpenAddWorkLog(todo, subitem.id))}
                                      {action(copy.removeSubitem, <IconTrash size={13} aria-hidden="true" />, () => props.onDeleteSubitem(todo, subitem))}
                                    </div>
                                  </div>
                                </>
                              )}
                            </li>
                          );
                        })}
                        {pending.map((item) => (
                          <li key={item.id} className="desktop-tree__row desktop-tree__row--child">
                            <form className="desktop-subitem-form" onSubmit={(event) => { event.preventDefault(); props.onCommitPendingSubitem(item.id); }}>
                              <input autoFocus aria-label={copy.subitemPlaceholder} placeholder={copy.subitemPlaceholder} value={item.content} onChange={(event) => props.onPendingSubitemChange(item.id, event.target.value)} onKeyDown={(event) => { if (event.key === 'Escape') props.onRemovePendingSubitem(item.id); if (event.key === 'Enter' && event.nativeEvent.isComposing) event.preventDefault(); }} />
                              {action(copy.done, <IconCheck size={15} aria-hidden="true" />, () => props.onCommitPendingSubitem(item.id))}
                            </form>
                            {action(copy.removeSubitem, <IconTrash size={14} aria-hidden="true" />, () => props.onRemovePendingSubitem(item.id))}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </main>
  );
}
