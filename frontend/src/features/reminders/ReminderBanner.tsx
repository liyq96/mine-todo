import { IconBellRinging, IconX } from '@tabler/icons-react';
import type { ReminderEvent } from '../../types';

type ReminderBannerCopy = {
  dueBadge: string;
  overdueBadge: string;
  open: string;
  snooze5m: string;
  snooze1h: string;
  complete: string;
  dismiss: string;
  untitledTodo: string;
};

type ReminderBannerProps = {
  reminders: ReminderEvent[];
  saving: boolean;
  copy: ReminderBannerCopy;
  onOpen: (todoId: string) => void;
  onSnooze: (reminder: ReminderEvent, minutes: number) => void;
  onComplete: (reminder: ReminderEvent) => void;
  onDismiss: (reminder: ReminderEvent) => void;
};

export function ReminderBanner({
  reminders,
  saving,
  copy,
  onOpen,
  onSnooze,
  onComplete,
  onDismiss,
}: ReminderBannerProps) {
  if (reminders.length === 0) return null;

  return (
    <div className="reminder-stack" role="region" aria-live="polite" aria-label={copy.dueBadge}>
      {reminders.map((reminder) => (
        <article
          key={`${reminder.todoId}-${reminder.reminderAt}`}
          className={`reminder-card${reminder.isOverdue ? ' is-overdue' : ''}`}
        >
          <div className="reminder-card__head">
            <div className="reminder-card__title">
              <span className="reminder-card__badge">
                <IconBellRinging size={12} stroke={2.2} aria-hidden="true" />{' '}
                {reminder.isOverdue ? copy.overdueBadge : copy.dueBadge}
              </span>
              <strong>{reminder.title || copy.untitledTodo}</strong>
            </div>
            <button
              type="button"
              className="icon-button"
              onClick={() => onDismiss(reminder)}
              aria-label={copy.dismiss}
              title={copy.dismiss}
            >
              <IconX size={14} stroke={2} />
            </button>
          </div>
          {reminder.summary ? <p className="reminder-card__summary">{reminder.summary}</p> : null}
          <div className="reminder-card__actions">
            <button
              type="button"
              className="reminder-card__action is-primary"
              disabled={saving}
              onClick={() => onOpen(reminder.todoId)}
            >
              {copy.open}
            </button>
            <button
              type="button"
              className="reminder-card__action"
              disabled={saving}
              onClick={() => onSnooze(reminder, 5)}
            >
              {copy.snooze5m}
            </button>
            <button
              type="button"
              className="reminder-card__action"
              disabled={saving}
              onClick={() => onSnooze(reminder, 60)}
            >
              {copy.snooze1h}
            </button>
            <button
              type="button"
              className="reminder-card__action"
              disabled={saving}
              onClick={() => onComplete(reminder)}
            >
              {copy.complete}
            </button>
          </div>
        </article>
      ))}
    </div>
  );
}
