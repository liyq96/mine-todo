import { useCallback, useEffect, useRef, useState } from 'react';
import { backend } from '../lib/wails';
import type { ReminderEvent, Todo } from '../types';

function formatLocalDateTimeInput(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

export function computeSnoozeTime(minutes: number, base = new Date()) {
  return formatLocalDateTimeInput(new Date(base.getTime() + minutes * 60_000));
}

export function useTodoReminders(databasePath: string, todos: Todo[], title: (value: string) => string) {
  const delivered = useRef({ databasePath, keys: new Set<string>() });
  const [activeReminders, setActiveReminders] = useState<ReminderEvent[]>([]);

  if (delivered.current.databasePath !== databasePath) {
    delivered.current = { databasePath, keys: new Set() };
  }

  useEffect(() => {
    setActiveReminders([]);
  }, [databasePath]);

  // Remove stale banners when the corresponding todo is completed, archived, or deleted.
  useEffect(() => {
    const activeById = new Map(todos.map((todo) => [todo.id, todo]));
    setActiveReminders((current) => current.filter((item) => {
      const todo = activeById.get(item.todoId);
      if (!todo || todo.isCompleted || todo.isArchived || todo.isTrashed) return false;
      return todo.reminderAt === item.reminderAt;
    }));
  }, [todos]);

  const pushReminder = useCallback((event: ReminderEvent) => {
    const key = JSON.stringify([event.todoId, event.reminderAt]);
    delivered.current.keys.add(key);
    setActiveReminders((current) => {
      if (current.some((item) => item.todoId === event.todoId && item.reminderAt === event.reminderAt)) {
        return current;
      }
      return [...current.filter((item) => item.todoId !== event.todoId), event];
    });
  }, []);

  // Listen to native backend reminder notifications & fetch startup overdue backfill.
  useEffect(() => {
    if (!databasePath) return;
    let cancelled = false;
    void backend.getPendingReminders().then((items) => {
      if (cancelled || !Array.isArray(items)) return;
      for (const item of items) {
        if (!item.databasePath || item.databasePath === databasePath) {
          pushReminder(item);
        }
      }
    }).catch(() => {});

    const unsubscribe = backend.onReminderTriggered((event) => {
      if (!event.databasePath || event.databasePath === databasePath) {
        pushReminder(event);
      }
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [databasePath, pushReminder]);

  // WebView fallback + browser test scheduler.
  useEffect(() => {
    function notifyDueReminders() {
      if (!databasePath || !('Notification' in window) || Notification.permission !== 'granted') return;
      const now = Date.now();
      for (const todo of todos) {
        const key = JSON.stringify([todo.id, todo.reminderAt]);
        if (!todo.reminderAt || todo.isCompleted || todo.isArchived || delivered.current.keys.has(key)) continue;
        const time = new Date(todo.reminderAt).getTime();
        if (Number.isNaN(time) || time > now) continue;
        try {
          new Notification(title(todo.title), { body: todo.summary || todo.title });
          delivered.current.keys.add(key);
          pushReminder({
            todoId: todo.id,
            title: todo.title,
            summary: todo.summary,
            reminderAt: todo.reminderAt,
            isOverdue: now - time > 90_000,
            databasePath,
          });
        } catch {
          // Do not consume the reminder when the platform rejects delivery.
        }
      }
    }
    notifyDueReminders();
    const timer = window.setInterval(notifyDueReminders, 30_000);
    return () => window.clearInterval(timer);
  }, [databasePath, todos, title, pushReminder]);

  const dismissReminder = useCallback((todoId: string, reminderAt: string) => {
    setActiveReminders((current) => current.filter((item) => !(item.todoId === todoId && item.reminderAt === reminderAt)));
    void backend.dismissReminder(todoId, reminderAt);
  }, []);

  return { activeReminders, dismissReminder };
}
