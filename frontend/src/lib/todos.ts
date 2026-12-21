import type { PendingSubitem } from '../appTypes';
import type { Todo, TodoDraft, TodoWorkLog } from '../types';
import { toDateInputValue } from './date';

export const emptyDraft = (): TodoDraft => ({
  groupId: '',
  title: '',
  summary: '',
  detailMarkdown: '',
  isCompleted: false,
  dueDate: '',
  priority: 'q4',
  reminderAt: '',
  tags: [],
  noteIds: [],
  isFavorite: false,
  isArchived: false,
  subitems: [],
});

export function persistableDraft(draft: TodoDraft) {
  return {
    groupId: draft.groupId,
    title: draft.title,
    summary: draft.summary,
    detailMarkdown: draft.detailMarkdown,
    dueDate: draft.dueDate,
    priority: draft.priority,
    reminderAt: draft.reminderAt,
    tags: draft.tags,
    noteIds: draft.noteIds,
    isFavorite: draft.isFavorite,
    isArchived: draft.isArchived,
  };
}

export function createPendingSubitem(): PendingSubitem {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    content: '',
  };
}

export function fromTodo(todo: Todo): TodoDraft {
  return {
    groupId: todo.groupId,
    title: todo.title,
    summary: todo.summary,
    detailMarkdown: todo.detailMarkdown,
    isCompleted: todo.isCompleted,
    dueDate: toDateInputValue(todo.dueDate),
    priority: todo.priority,
    reminderAt: todo.reminderAt,
    tags: todo.tags,
    noteIds: todo.noteIds,
    isFavorite: todo.isFavorite,
    isArchived: todo.isArchived,
    subitems: todo.subitems,
  };
}

export type TodoProgress = {
  completed: number;
  total: number;
  percent: number;
  isComplete: boolean;
  hasSubitems: boolean;
};

function clampProgress(value: number | undefined) {
  if (typeof value !== 'number' || Number.isNaN(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function computeSubitemProgress(subitem: Pick<Todo['subitems'][number], 'isCompleted' | 'progress'>) {
  if (subitem.isCompleted) return 100;
  return clampProgress(subitem.progress);
}

export function computeTodoProgress(todo: Pick<Todo, 'isCompleted' | 'progress' | 'subitems'>): TodoProgress {
  const totalSubitems = todo.subitems.length;
  if (totalSubitems > 0) {
    let percentSum = 0;
    let completedSubitems = 0;
    for (const item of todo.subitems) {
      const pct = computeSubitemProgress(item);
      percentSum += pct;
      if (pct >= 100) completedSubitems += 1;
    }
    const percent = Math.round(percentSum / totalSubitems);
    return {
      completed: completedSubitems,
      total: totalSubitems,
      percent,
      isComplete: completedSubitems === totalSubitems,
      hasSubitems: true,
    };
  }
  const percent = todo.isCompleted ? 100 : clampProgress(todo.progress);
  return {
    completed: percent >= 100 ? 1 : 0,
    total: 1,
    percent,
    isComplete: percent >= 100,
    hasSubitems: false,
  };
}

export function computeGroupProgress(items: Array<Pick<Todo, 'isCompleted' | 'progress' | 'subitems'>>) {
  if (items.length === 0) {
    return { completedCount: 0, totalCount: 0, percent: 0, isComplete: false };
  }
  let percentSum = 0;
  let completedCount = 0;
  for (const item of items) {
    const progress = computeTodoProgress(item);
    percentSum += progress.percent;
    if (progress.isComplete) completedCount += 1;
  }
  const percent = Math.round(percentSum / items.length);
  return {
    completedCount,
    totalCount: items.length,
    percent,
    isComplete: completedCount === items.length,
  };
}

export function latestWorkLogRemark(
  workLogs: TodoWorkLog[] | undefined,
  subitemId = '',
): string {
  if (!workLogs || workLogs.length === 0) return '';
  let latest: TodoWorkLog | null = null;
  let latestTime = -Infinity;
  for (const log of workLogs) {
    if ((log.subitemId || '') !== subitemId) continue;
    const ts = new Date(log.createdAt).getTime();
    const score = Number.isNaN(ts) ? 0 : ts;
    if (!latest || score > latestTime || (score === latestTime && log.id.localeCompare(latest.id) > 0)) {
      latest = log;
      latestTime = score;
    }
  }
  return latest?.remark?.trim() ?? '';
}

export function sortTodos(items: Todo[]) {
  return [...items].sort((left, right) => {
    const leftOrder = left.sortOrder ?? 0;
    const rightOrder = right.sortOrder ?? 0;
    if (leftOrder !== rightOrder) return leftOrder - rightOrder;
    return new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime();
  });
}

export function readError(err: unknown, fallback: string) {
  if (typeof err === 'string' && err.trim()) return err;
  if (err instanceof Error) {
    return err.message;
  }
  return fallback;
}
