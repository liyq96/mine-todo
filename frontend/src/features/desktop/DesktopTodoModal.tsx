import { IconFlag3, IconPencil, IconPlus, IconX } from '@tabler/icons-react';
import { fromLocalDateTimeInput, toDateInputValue, toLocalDateTimeInput } from '../../lib/date';
import { TODO_PRIORITIES } from '../../lib/priorities';
import { Modal } from '../_primitives/Modal';
import type { TodoPriority } from '../../types';

export type DesktopTodoModalDraft = {
  title: string;
  summary: string;
  dueDate: string;
  reminderAt: string;
  priority: TodoPriority;
  detailMarkdown: string;
};

export type DesktopTodoModalCopy = {
  createTitle: string;
  editTitle: string;
  close: string;
  titleLabel: string;
  titlePlaceholder: string;
  summaryLabel: string;
  summaryPlaceholder: string;
  dateLabel: string;
  reminderLabel: string;
  clearReminder: string;
  priorityLabel: string;
  priorities: Record<TodoPriority, string>;
  contentLabel: string;
  contentPlaceholder: string;
  save: string;
  cancel: string;
};

type DesktopTodoModalProps = {
  isOpen: boolean;
  mode: 'create' | 'edit';
  draft: DesktopTodoModalDraft;
  saving: boolean;
  error: string;
  copy: DesktopTodoModalCopy;
  onChange: (next: DesktopTodoModalDraft) => void;
  onSubmit: () => void;
  onClose: () => void;
};

export function DesktopTodoModal({
  isOpen,
  mode,
  draft,
  saving,
  error,
  copy,
  onChange,
  onSubmit,
  onClose,
}: DesktopTodoModalProps) {
  const heading = mode === 'create' ? copy.createTitle : copy.editTitle;

  return (
    <Modal title={heading} open={isOpen} onClose={onClose} contentClassName="desktop-todo-modal">
      <div className="desktop-todo-modal__header">
        <div className="desktop-settings__title">
          <span className="desktop-settings__icon" aria-hidden="true">
            {mode === 'create' ? <IconPlus size={16} stroke={2} /> : <IconPencil size={16} stroke={1.9} />}
          </span>
          <h2>{heading}</h2>
        </div>
        <button
          type="button"
          className="desktop-icon-button desktop-settings__close"
          aria-label={copy.close}
          title={copy.close}
          disabled={saving}
          onClick={onClose}
        >
          <IconX size={16} aria-hidden="true" />
        </button>
      </div>

      <form
        className="desktop-todo-modal__form"
        onSubmit={(event) => {
          event.preventDefault();
          if (draft.title.trim() && !saving) onSubmit();
        }}
      >
        <div className="desktop-todo-modal__body">
          {error ? <div className="desktop-settings__error" role="alert">{error}</div> : null}

          <label className="desktop-todo-modal__field">
            <span>{copy.titleLabel}</span>
            <input
              autoFocus
              value={draft.title}
              placeholder={copy.titlePlaceholder}
              onChange={(event) => onChange({ ...draft, title: event.target.value })}
            />
          </label>

          <label className="desktop-todo-modal__field">
            <span>{copy.summaryLabel}</span>
            <input
              value={draft.summary}
              placeholder={copy.summaryPlaceholder}
              onChange={(event) => onChange({ ...draft, summary: event.target.value })}
            />
          </label>

          <label className="desktop-todo-modal__field">
            <span>{copy.dateLabel}</span>
            <input
              type="date"
              value={toDateInputValue(draft.dueDate)}
              onChange={(event) => onChange({ ...draft, dueDate: event.target.value })}
            />
          </label>

          <label className="desktop-todo-modal__field">
            <span>{copy.reminderLabel}</span>
            <div className="desktop-todo-modal__reminder-row">
              <input
                type="datetime-local"
                value={toLocalDateTimeInput(draft.reminderAt)}
                onChange={(event) => onChange({ ...draft, reminderAt: fromLocalDateTimeInput(event.target.value) })}
              />
              {draft.reminderAt ? (
                <button
                  type="button"
                  className="desktop-icon-button desktop-todo-modal__clear-reminder"
                  aria-label={copy.clearReminder}
                  title={copy.clearReminder}
                  disabled={saving}
                  onClick={() => onChange({ ...draft, reminderAt: '' })}
                >
                  <IconX size={14} aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </label>

          <div className="desktop-todo-modal__field">
            <span>{copy.priorityLabel}</span>
            <div className="desktop-todo-modal__priorities" role="group" aria-label={copy.priorityLabel}>
              {TODO_PRIORITIES.map((priority) => {
                const active = draft.priority === priority;
                return (
                  <button
                    key={priority}
                    type="button"
                    className={`desktop-priority-chip is-priority-${priority}${active ? ' is-active' : ''}`}
                    aria-pressed={active}
                    onClick={() => onChange({ ...draft, priority })}
                  >
                    <IconFlag3 size={13} stroke={1.9} aria-hidden="true" />
                    <span>{copy.priorities[priority]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <label className="desktop-todo-modal__field">
            <span>{copy.contentLabel}</span>
            <textarea
              rows={4}
              value={draft.detailMarkdown}
              placeholder={copy.contentPlaceholder}
              onChange={(event) => onChange({ ...draft, detailMarkdown: event.target.value })}
            />
          </label>
        </div>

        <div className="desktop-todo-modal__footer">
          <div className="desktop-todo-modal__actions desktop-todo-modal__actions--end">
            <button type="button" className="desktop-modal-button" disabled={saving} onClick={onClose}>
              {copy.cancel}
            </button>
            <button
              type="submit"
              className="desktop-modal-button desktop-modal-button--primary"
              disabled={saving || !draft.title.trim()}
            >
              {copy.save}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
