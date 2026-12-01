import { useRef, useState } from 'react';
import { IconCheck, IconChevronLeft, IconChevronRight, IconGripVertical, IconX } from '@tabler/icons-react';
import { Modal } from '../_primitives/Modal';
import type { Todo } from '../../types';

type CalendarView = 'month' | 'week';

type CalendarCell = {
  key: string;
  dayNumber?: number;
  isBlank: boolean;
  isOutsideMonth?: boolean;
  isToday?: boolean;
  isSelected?: boolean;
  badgeCount?: number;
  hasPending?: boolean;
  todos?: Todo[];
};

type CalendarCopy = {
  title: string;
  monthView: string;
  weekView: string;
  today: string;
  close: string;
  untitledTodo: string;
  noSummary: string;
  noScheduledTodos: string;
  dragHint?: string;
};

type CalendarModalProps = {
  isOpen: boolean;
  copy: CalendarCopy;
  view: CalendarView;
  periodLabel: string;
  weekdayLabels: string[];
  selectedDateTitle: string;
  selectedDateTodos: Todo[];
  cells: CalendarCell[];
  onClose: () => void;
  onViewChange: (view: CalendarView) => void;
  onPrevious: () => void;
  onToday: () => void;
  onNext: () => void;
  onSelectDate: (key: string) => void;
  onOpenTodo: (todo: Todo) => void;
  onRescheduleTodo: (todoId: string, targetDateKey: string) => void;
};

function splitDateHeading(title: string) {
  const zhMatch = title.match(/^(.+?日)\s*(星期.+)$/);
  if (zhMatch) return { primary: zhMatch[1], weekday: zhMatch[2] };
  const enMatch = title.match(/^([^,]+),\s*(.+)$/);
  if (enMatch) return { primary: enMatch[2], weekday: enMatch[1] };
  return { primary: title, weekday: '' };
}

export function CalendarModal({
  isOpen,
  copy,
  view,
  periodLabel,
  weekdayLabels,
  selectedDateTitle,
  selectedDateTodos,
  cells,
  onClose,
  onViewChange,
  onPrevious,
  onToday,
  onNext,
  onSelectDate,
  onOpenTodo,
  onRescheduleTodo,
}: CalendarModalProps) {
  const draggingTodoIdRef = useRef<string | null>(null);
  const [draggingTodoId, setDraggingTodoId] = useState<string | null>(null);
  const [dropDateKey, setDropDateKey] = useState<string | null>(null);

  function clearDrag() {
    draggingTodoIdRef.current = null;
    setDraggingTodoId(null);
    setDropDateKey(null);
  }

  function startDrag(event: React.DragEvent, todoId: string) {
    draggingTodoIdRef.current = todoId;
    setDraggingTodoId(todoId);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', todoId);
  }

  const maxVisibleEvents = view === 'month' ? 2 : 8;
  const rowCount = view === 'month' ? Math.max(5, Math.ceil(cells.length / 7)) : 1;
  const heading = splitDateHeading(selectedDateTitle);

  return (
    <Modal title={copy.title} open={isOpen} onClose={onClose} contentClassName="calendar-modal">
      <div className="calendar-modal__header">
        <div className="calendar-toolbar__title">
          <h2>{copy.title}</h2>
        </div>

        <div className="calendar-view-switch" role="tablist" aria-label={copy.title}>
          <button
            type="button"
            className={`calendar-view-switch__button ${view === 'month' ? 'is-active' : ''}`}
            onClick={() => onViewChange('month')}
          >
            {copy.monthView}
          </button>
          <button
            type="button"
            className={`calendar-view-switch__button ${view === 'week' ? 'is-active' : ''}`}
            onClick={() => onViewChange('week')}
          >
            {copy.weekView}
          </button>
        </div>

        <div className="calendar-toolbar__actions">
          <span className="calendar-toolbar__period">{periodLabel}</span>
          <div className="calendar-nav-group">
            <button type="button" className="calendar-nav-button" onClick={onPrevious} aria-label="Previous">
              <IconChevronLeft size={15} stroke={2} />
            </button>
            <button type="button" className="calendar-nav-today" onClick={onToday}>
              {copy.today}
            </button>
            <button type="button" className="calendar-nav-button" onClick={onNext} aria-label="Next">
              <IconChevronRight size={15} stroke={2} />
            </button>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label={copy.close}>
            <IconX size={16} stroke={2} />
          </button>
        </div>
      </div>

      <section className="calendar-layout">
        <div className="calendar-panel">
          <div className="calendar-grid calendar-grid--header">
            {weekdayLabels.map((label, index) => (
              <div key={label} className={`calendar-cell calendar-cell--header ${index >= 5 ? 'is-weekend' : ''}`}>
                {label}
              </div>
            ))}
          </div>

          <div
            className={`calendar-grid calendar-grid--body ${view === 'month' ? 'is-month' : 'is-week'}`}
            style={view === 'month' ? { gridTemplateRows: `repeat(${rowCount}, minmax(0, 1fr))` } : undefined}
          >
            {cells.map((cell, index) => {
              if (cell.isBlank) {
                return <div key={cell.key} className="calendar-cell calendar-cell--blank" />;
              }

              const dayTodos = cell.todos ?? [];
              const visibleEvents = dayTodos.slice(0, maxVisibleEvents);
              const overflowCount = Math.max(0, dayTodos.length - visibleEvents.length);
              const isLastRow = view === 'week' || index >= (rowCount - 1) * 7;
              const isWeekend = index % 7 >= 5;

              return (
                <div
                  key={cell.key}
                  role="button"
                  tabIndex={0}
                  data-date-key={cell.key}
                  className={`calendar-cell calendar-cell--day ${cell.isOutsideMonth ? 'is-outside' : ''} ${isWeekend ? 'is-weekend' : ''} ${isLastRow ? 'is-last-row' : ''} ${cell.isToday ? 'is-today' : ''} ${cell.isSelected ? 'is-selected' : ''} ${dropDateKey === cell.key ? 'is-drop-target' : ''}`}
                  onClick={() => onSelectDate(cell.key)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      onSelectDate(cell.key);
                    }
                  }}
                  onDragOver={(event) => {
                    if (!draggingTodoIdRef.current && !event.dataTransfer.types.includes('text/plain')) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = 'move';
                    setDropDateKey(cell.key);
                  }}
                  onDragLeave={() => {
                    if (dropDateKey === cell.key) setDropDateKey(null);
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    const todoId = draggingTodoIdRef.current || event.dataTransfer.getData('text/plain');
                    clearDrag();
                    if (todoId) {
                      onRescheduleTodo(todoId, cell.key);
                    }
                  }}
                >
                  <div className="calendar-cell__top">
                    <span className="calendar-cell__daynum">{cell.dayNumber}</span>
                    {overflowCount > 0 ? (
                      <span className="calendar-cell__more">+{overflowCount}</span>
                    ) : null}
                  </div>

                  {visibleEvents.length > 0 ? (
                    <div className="calendar-cell__events">
                      {visibleEvents.map((todo) => (
                        <span
                          key={todo.id}
                          draggable
                          onDragStart={(event) => {
                            event.stopPropagation();
                            startDrag(event, todo.id);
                          }}
                          onDragEnd={clearDrag}
                          onClick={(event) => {
                            if (view === 'week') {
                              event.stopPropagation();
                              onOpenTodo(todo);
                            }
                          }}
                          className={`calendar-event-pill is-priority-${todo.priority} ${todo.isCompleted ? 'is-completed' : ''}`}
                          title={todo.title || copy.untitledTodo}
                        >
                          <span className="calendar-event-pill__dot" aria-hidden="true" />
                          <span className="calendar-event-pill__label">{todo.title || copy.untitledTodo}</span>
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>

        <div className="calendar-agenda">
          <div className="calendar-agenda__header">
            <div className="calendar-agenda__date-row">
              <h3>{heading.primary}</h3>
              {heading.weekday ? <span className="calendar-agenda__weekday">{heading.weekday}</span> : null}
            </div>
            {copy.dragHint ? (
              <p className="calendar-agenda__drag-hint">{copy.dragHint}</p>
            ) : null}
          </div>

          <div className={`calendar-agenda__list ${selectedDateTodos.length === 0 ? 'is-empty' : ''}`}>
            {selectedDateTodos.length === 0 ? <p className="calendar-empty">{copy.noScheduledTodos}</p> : null}

            {selectedDateTodos.map((todo) => (
              <div
                key={todo.id}
                data-todo-id={todo.id}
                draggable
                onDragStart={(event) => startDrag(event, todo.id)}
                onDragEnd={clearDrag}
                className={`calendar-agenda__item is-priority-${todo.priority} ${todo.isCompleted ? 'is-completed' : ''} ${draggingTodoId === todo.id ? 'is-dragging' : ''}`}
              >
                <span className="calendar-agenda__grip" aria-hidden="true">
                  <IconGripVertical size={13} stroke={1.8} />
                </span>
                <span className={`calendar-agenda__marker is-priority-${todo.priority} ${todo.isCompleted ? 'is-completed' : ''}`} aria-hidden="true">
                  {todo.isCompleted ? <IconCheck size={10} stroke={2.8} /> : null}
                </span>
                <button
                  type="button"
                  className="calendar-agenda__content-button"
                  onClick={() => onOpenTodo(todo)}
                >
                  <span className="calendar-agenda__content">
                    <strong>{todo.title || copy.untitledTodo}</strong>
                    <span>{todo.summary || copy.noSummary}</span>
                  </span>
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>
    </Modal>
  );
}
