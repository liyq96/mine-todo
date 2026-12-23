import { useMemo, useState } from 'react';
import { IconPencil, IconPlus, IconTrash, IconX } from '@tabler/icons-react';
import type { Locale } from '../../appTypes';
import { dateKey, startOfDay } from '../../lib/date';
import { computeSubitemProgress } from '../../lib/todos';
import type { CreateTodoWorkLogInput, Todo, TodoSubitem, TodoWorkLog, UpdateTodoWorkLogInput } from '../../types';
import { Modal } from '../_primitives/Modal';
import { TodoProgressRing } from './TodoProgressRing';
import { TodoWorkLogModal } from './TodoWorkLogModal';
import type { WorkLogSectionCopy } from './TodoWorkLogSection';

type SubitemWorkLogModalProps = {
  isOpen: boolean;
  todo: Todo;
  subitem: TodoSubitem | null;
  saving: boolean;
  locale: Locale;
  copy: WorkLogSectionCopy;
  onClose: () => void;
  onCreateWorkLog: (input: CreateTodoWorkLogInput) => Promise<boolean>;
  onUpdateWorkLog: (input: UpdateTodoWorkLogInput) => Promise<boolean>;
  onDeleteWorkLog: (todoId: string, logId: string) => Promise<boolean>;
};

function formatLogDateGroup(iso: string, locale: Locale, todayLabel: string, yesterdayLabel: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const key = dateKey(date);
  const today = startOfDay(new Date());
  const todayKey = dateKey(today);
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = dateKey(yesterday);
  if (key === todayKey) return `${todayLabel} · ${key}`;
  if (key === yesterdayKey) return `${yesterdayLabel} · ${key}`;
  return new Intl.DateTimeFormat(locale, { year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

function formatLogTime(iso: string, locale: Locale) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
}

export function SubitemWorkLogModal({
  isOpen,
  todo,
  subitem,
  saving,
  locale,
  copy,
  onClose,
  onCreateWorkLog,
  onUpdateWorkLog,
  onDeleteWorkLog,
}: SubitemWorkLogModalProps) {
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingLog, setEditingLog] = useState<TodoWorkLog | null>(null);

  const subitemLogs = useMemo(() => {
    if (!subitem) return [];
    return [...(todo.workLogs ?? [])]
      .filter((log) => log.subitemId === subitem.id)
      .sort((left, right) => {
        const delta = new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime();
        return delta !== 0 ? delta : right.id.localeCompare(left.id);
      });
  }, [subitem, todo.workLogs]);

  const groupedLogs = useMemo(() => {
    const groups: Array<{ dateLabel: string; items: TodoWorkLog[] }> = [];
    for (const log of subitemLogs) {
      const dateLabel = formatLogDateGroup(log.createdAt, locale, copy.todayLabel, copy.yesterdayLabel);
      let group = groups.find((entry) => entry.dateLabel === dateLabel);
      if (!group) {
        group = { dateLabel, items: [] };
        groups.push(group);
      }
      group.items.push(log);
    }
    return groups;
  }, [copy.todayLabel, copy.yesterdayLabel, locale, subitemLogs]);

  if (!subitem) return null;

  const progress = computeSubitemProgress(subitem);
  const progressTone = progress >= 100 ? 'is-complete' : progress > 0 ? 'is-active' : '';

  return (
    <>
      <Modal
        title={`${subitem.content} · ${copy.title}`}
        open={isOpen}
        onClose={onClose}
        contentClassName="subitem-work-log-modal"
      >
        <div className="subitem-work-log-modal__header">
          <div className="subitem-work-log-modal__identity">
            <div className="subitem-work-log-modal__title-row">
              <span className="work-log-source-tag is-subitem">{copy.sourceSubitem}</span>
              <h2 title={subitem.content}>{subitem.content}</h2>
            </div>
            <p className="subitem-work-log-modal__hint">{copy.subitemScopeHint}</p>
          </div>
          <div className="subitem-work-log-modal__header-right">
            <div className="subitem-work-log-modal__progress">
              <TodoProgressRing percent={progress} label={`${progress}%`} size={22} />
              <span className={`subitem-work-log-modal__percent ${progressTone}`}>{progress}%</span>
            </div>
            <button
              type="button"
              className="icon-button work-log-modal__close"
              aria-label={copy.modal.close}
              title={copy.modal.close}
              onClick={onClose}
            >
              <IconX size={16} stroke={2} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="subitem-work-log-modal__toolbar">
          <div className="work-log-section__heading">
            <h3>{copy.title}</h3>
            <span className="work-log-count-pill">{copy.count(subitemLogs.length)}</span>
          </div>
          <button
            type="button"
            className="work-log-add-button"
            disabled={saving}
            onClick={() => {
              setEditingLog(null);
              setIsEditorOpen(true);
            }}
          >
            <IconPlus size={14} stroke={2.2} aria-hidden="true" />
            <span>{copy.addButton}</span>
          </button>
        </div>

        <div className="subitem-work-log-modal__body">
          {subitemLogs.length === 0 ? (
            <div className="work-log-empty">
              <p>{copy.emptyTitle}</p>
              <span>{copy.emptyHint}</span>
            </div>
          ) : (
            <div className="work-log-groups">
              {groupedLogs.map((group) => (
                <div key={group.dateLabel} className="work-log-day">
                  <div className="work-log-day__header">
                    <span>{group.dateLabel}</span>
                    <i aria-hidden="true" />
                  </div>

                  <ol className="work-log-timeline">
                    {group.items.map((log) => {
                      const hasProgress = log.progressAfter !== null && log.progressAfter !== undefined;
                      const afterPct = hasProgress ? (log.progressAfter as number) : 0;
                      const deltaTone = afterPct >= 100 ? 'is-complete' : afterPct > 0 ? 'is-active' : '';
                      return (
                        <li key={log.id} className="work-log-item is-subitem" data-work-log-id={log.id}>
                          <span className="work-log-item__dot" aria-hidden="true" />
                          <div className="work-log-item__card">
                            <div className="work-log-item__meta">
                              <div className="work-log-item__meta-left">
                                <time className="work-log-item__time" dateTime={log.createdAt}>
                                  {formatLogTime(log.createdAt, locale)}
                                </time>
                              </div>
                              <div className="work-log-item__meta-right">
                                {hasProgress ? (
                                  <span className={`work-log-progress-pill ${deltaTone}`}>
                                    <span>{copy.progressBadgeLabel}</span>
                                    <span>
                                      {log.progressBefore !== null && log.progressBefore !== log.progressAfter
                                        ? `${log.progressBefore}% → ${afterPct}%`
                                        : `${afterPct}%`}
                                    </span>
                                  </span>
                                ) : null}
                                <div className="work-log-item__actions">
                                  <button
                                    type="button"
                                    className="work-log-icon-btn"
                                    disabled={saving}
                                    aria-label={copy.editLog}
                                    title={copy.editLog}
                                    onClick={() => {
                                      setEditingLog(log);
                                      setIsEditorOpen(true);
                                    }}
                                  >
                                    <IconPencil size={13} stroke={2} aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    className="work-log-icon-btn is-danger"
                                    disabled={saving}
                                    aria-label={copy.deleteLog}
                                    title={copy.deleteLog}
                                    onClick={() => void onDeleteWorkLog(todo.id, log.id)}
                                  >
                                    <IconTrash size={13} stroke={2} aria-hidden="true" />
                                  </button>
                                </div>
                              </div>
                            </div>

                            {log.content ? <p className="work-log-item__content">{log.content}</p> : null}

                            {log.remark ? (
                              <div className="work-log-item__remark">
                                <strong>{copy.remarkPrefix}</strong>
                                <span>{log.remark}</span>
                              </div>
                            ) : null}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>

      <TodoWorkLogModal
        isOpen={isEditorOpen}
        todo={todo}
        initialSubitemId={subitem.id}
        editingLog={editingLog}
        saving={saving}
        copy={copy.modal}
        onClose={() => {
          setIsEditorOpen(false);
          setEditingLog(null);
        }}
        onCreate={onCreateWorkLog}
        onUpdate={onUpdateWorkLog}
      />
    </>
  );
}
