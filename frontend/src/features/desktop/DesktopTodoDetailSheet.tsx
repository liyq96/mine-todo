import { useEffect, useMemo, useState } from 'react';
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import {
  IconBell,
  IconCheck,
  IconChevronRight,
  IconFlag3,
  IconPencil,
  IconPlus,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import type { Locale } from '../../appTypes';
import { dateKey, formatDueDate, startOfDay } from '../../lib/date';
import { computeSubitemProgress, computeTodoProgress } from '../../lib/todos';
import type { Todo, TodoPriority, TodoSubitem, TodoWorkLog } from '../../types';
import { Modal } from '../_primitives/Modal';
import type { WorkLogSectionCopy } from '../todos/TodoWorkLogSection';

export type DesktopDetailSheetCopy = {
  close: string;
  edit: string;
  cancel: string;
  save: string;
  complete: string;
  uncomplete: string;
  addSubitem: string;
  subitemPlaceholder: string;
  emptySubitems: string;
  dueDateNone: string;
  priorityLabel: string;
  priorities: Record<TodoPriority, string>;
  detailTabLogs: string;
  detailTabInfo: string;
  detailDescriptionTitle: string;
  detailEmptyDescription: string;
  detailSubitemsHint: string;
  subitemParentPrefix: string;
  subitemProgressLabel: string;
  mainProgressLabel: string;
  compositeProgressLabel: (count: number) => string;
  subitemLogCount: (count: number) => string;
  subitemOnlyLogsTitle: string;
  addSubitemWorkLogButton: string;
  subitemQuickAdd: string;
  editSubitemTitle: string;
  workLog: WorkLogSectionCopy;
};

type DesktopTodoDetailSheetProps = {
  isOpen: boolean;
  todo: Todo | null;
  subitemId: string | null;
  saving: boolean;
  locale: Locale;
  copy: DesktopDetailSheetCopy;
  onClose: () => void;
  onSelectSubitem: (subitemId: string | null) => void;
  onEditTodo: (todo: Todo) => void;
  onToggleTodo: (todo: Todo) => void;
  onToggleSubitem: (subitem: TodoSubitem) => void;
  onRenameSubitem: (todo: Todo, subitem: TodoSubitem, nextContent: string) => Promise<boolean>;
  onAddSubitem: (todo: Todo) => void;
  onAddWorkLog: (todo: Todo, subitemId: string) => void;
  onEditWorkLog: (todo: Todo, log: TodoWorkLog) => void;
  onDeleteWorkLog: (todoId: string, logId: string) => Promise<boolean>;
};

type SheetTab = 'logs' | 'detail';
type SourceFilter = 'all' | 'main' | 'subitem';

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

function formatReminderDisplay(iso: string, locale: Locale) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale, {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function DesktopTodoDetailSheet({
  isOpen,
  todo,
  subitemId,
  saving,
  locale,
  copy,
  onClose,
  onSelectSubitem,
  onEditTodo,
  onToggleTodo,
  onToggleSubitem,
  onRenameSubitem,
  onAddSubitem,
  onAddWorkLog,
  onEditWorkLog,
  onDeleteWorkLog,
}: DesktopTodoDetailSheetProps) {
  const [activeTab, setActiveTab] = useState<SheetTab>('logs');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [isRenamingSubitem, setIsRenamingSubitem] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');

  const activeSubitem = useMemo(
    () => (todo && subitemId ? todo.subitems.find((item) => item.id === subitemId) ?? null : null),
    [todo, subitemId],
  );

  useEffect(() => {
    setSourceFilter('all');
    setIsRenamingSubitem(false);
    setRenameDraft('');
  }, [todo?.id, subitemId]);

  useEffect(() => {
    if (isOpen && todo && subitemId && !todo.subitems.some((item) => item.id === subitemId)) {
      onSelectSubitem(null);
    }
  }, [isOpen, onSelectSubitem, subitemId, todo]);

  const detailHTML = useMemo(() => {
    if (!todo?.detailMarkdown?.trim()) return '';
    return DOMPurify.sanitize(marked.parse(todo.detailMarkdown, { async: false }) as string);
  }, [todo?.detailMarkdown]);

  const allLogs = useMemo(() => {
    if (!todo) return [];
    return [...(todo.workLogs ?? [])].sort((left, right) => {
      const delta = new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime();
      return delta !== 0 ? delta : right.id.localeCompare(left.id);
    });
  }, [todo]);

  const scopedLogs = useMemo(() => {
    if (!activeSubitem) return allLogs;
    return allLogs.filter((log) => log.subitemId === activeSubitem.id);
  }, [activeSubitem, allLogs]);

  const mainLogCount = useMemo(() => allLogs.filter((log) => !log.subitemId).length, [allLogs]);
  const subitemLogCount = allLogs.length - mainLogCount;

  const visibleLogs = useMemo(() => {
    if (activeSubitem || sourceFilter === 'all') return scopedLogs;
    if (sourceFilter === 'main') return scopedLogs.filter((log) => !log.subitemId);
    return scopedLogs.filter((log) => Boolean(log.subitemId));
  }, [activeSubitem, scopedLogs, sourceFilter]);

  const groupedLogs = useMemo(() => {
    const groups: Array<{ dayLabel: string; items: TodoWorkLog[] }> = [];
    for (const log of visibleLogs) {
      const dayLabel = formatLogDateGroup(log.createdAt, locale, copy.workLog.todayLabel, copy.workLog.yesterdayLabel);
      const existing = groups.find((group) => group.dayLabel === dayLabel);
      if (existing) existing.items.push(log);
      else groups.push({ dayLabel, items: [log] });
    }
    return groups;
  }, [copy.workLog.todayLabel, copy.workLog.yesterdayLabel, locale, visibleLogs]);

  if (!todo) return null;

  const isSubitemView = activeSubitem !== null;
  const todoProgress = computeTodoProgress(todo);
  const displayPercent = isSubitemView ? computeSubitemProgress(activeSubitem) : todoProgress.percent;
  const progressTone = displayPercent >= 100 ? 'is-complete' : displayPercent > 0 ? 'is-active' : '';
  const dueDateText = todo.dueDate ? formatDueDate(todo.dueDate, locale) : copy.dueDateNone;
  const reminderText = !isSubitemView ? formatReminderDisplay(todo.reminderAt, locale) : '';
  const dialogTitle = isSubitemView ? activeSubitem.content : todo.title;

  async function handleCommitSubitemRename(event: React.FormEvent) {
    event.preventDefault();
    if (!todo || !activeSubitem) return;
    const trimmed = renameDraft.trim();
    if (!trimmed || trimmed === activeSubitem.content) {
      setIsRenamingSubitem(false);
      return;
    }
    const ok = await onRenameSubitem(todo, activeSubitem, trimmed);
    if (ok) setIsRenamingSubitem(false);
  }

  return (
    <Modal
      title={dialogTitle}
      open={isOpen}
      onClose={onClose}
      overlayClassName="modal-backdrop desktop-sheet-backdrop"
      contentClassName="desktop-detail-sheet"
    >
      <header className="desktop-detail-sheet__header">
        <div className="desktop-detail-sheet__meta">
          <span className={`desktop-detail-sheet__priority is-priority-${todo.priority}`}>
            <IconFlag3 size={12} stroke={2} aria-hidden="true" />
            <span>{copy.priorities[todo.priority]}</span>
          </span>
          <span className="desktop-detail-sheet__date">{dueDateText}</span>
          {reminderText ? (
            <span className="desktop-detail-sheet__reminder" title={reminderText}>
              <IconBell size={12} stroke={2} aria-hidden="true" />
              <span>{reminderText}</span>
            </span>
          ) : null}
        </div>

        <div className="desktop-detail-sheet__header-actions">
          {isSubitemView ? (
            <button
              type="button"
              className="desktop-detail-sheet__edit-btn"
              disabled={saving}
              aria-label={copy.editSubitemTitle}
              onClick={() => {
                setRenameDraft(activeSubitem.content);
                setIsRenamingSubitem(true);
              }}
            >
              <IconPencil size={13} stroke={1.9} aria-hidden="true" />
              <span>{copy.edit}</span>
            </button>
          ) : (
            <button
              type="button"
              className="desktop-detail-sheet__edit-btn"
              disabled={saving}
              onClick={() => onEditTodo(todo)}
            >
              <IconPencil size={13} stroke={1.9} aria-hidden="true" />
              <span>{copy.edit}</span>
            </button>
          )}
          <button
            type="button"
            className="desktop-icon-button desktop-settings__close"
            aria-label={copy.close}
            title={copy.close}
            onClick={onClose}
          >
            <IconX size={16} stroke={2} aria-hidden="true" />
          </button>
        </div>
      </header>

      <section className="desktop-detail-sheet__hero">
        {isSubitemView ? (
          <p className="desktop-detail-sheet__parent-crumb" title={todo.title}>
            {`${copy.subitemParentPrefix}${todo.title}`}
          </p>
        ) : null}

        <div className="desktop-detail-sheet__title-row">
          <button
            type="button"
            role="checkbox"
            aria-checked={isSubitemView ? activeSubitem.isCompleted : todo.isCompleted}
            className={`check-circle desktop-check-circle${(isSubitemView ? activeSubitem.isCompleted : todo.isCompleted) ? ' is-completed' : ''}`}
            disabled={saving}
            aria-label={`${(isSubitemView ? activeSubitem.isCompleted : todo.isCompleted) ? copy.uncomplete : copy.complete}: ${dialogTitle}`}
            onClick={() => {
              if (isSubitemView) onToggleSubitem(activeSubitem);
              else onToggleTodo(todo);
            }}
          >
            {(isSubitemView ? activeSubitem.isCompleted : todo.isCompleted) ? (
              <IconCheck size={10} stroke={2.8} aria-hidden="true" />
            ) : null}
          </button>

          {isSubitemView && isRenamingSubitem ? (
            <form className="desktop-detail-sheet__rename-form" onSubmit={(event) => void handleCommitSubitemRename(event)}>
              <input
                autoFocus
                aria-label={copy.subitemPlaceholder}
                value={renameDraft}
                disabled={saving}
                onChange={(event) => setRenameDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.stopPropagation();
                    setIsRenamingSubitem(false);
                  }
                }}
              />
              <button type="submit" className="desktop-modal-button desktop-modal-button--primary" disabled={saving || !renameDraft.trim()}>
                {copy.save}
              </button>
              <button type="button" className="desktop-modal-button" disabled={saving} onClick={() => setIsRenamingSubitem(false)}>
                {copy.cancel}
              </button>
            </form>
          ) : (
            <div className="desktop-detail-sheet__title-copy">
              <h2 className={(isSubitemView ? activeSubitem.isCompleted : todo.isCompleted) ? 'is-completed' : ''}>
                {dialogTitle}
              </h2>
              {!isSubitemView && todo.summary ? (
                <p className="desktop-detail-sheet__summary">{todo.summary}</p>
              ) : null}
            </div>
          )}
        </div>

        <div className={`desktop-detail-progress ${progressTone}`}>
          <div className="desktop-detail-progress__top">
            <span>
              {isSubitemView
                ? copy.subitemProgressLabel
                : todo.subitems.length > 0
                  ? copy.compositeProgressLabel(todo.subitems.length)
                  : copy.mainProgressLabel}
            </span>
            <strong>{displayPercent}%</strong>
          </div>
          <div className="desktop-detail-progress__track" aria-hidden="true">
            <span style={{ width: `${displayPercent}%` }} />
          </div>
        </div>
      </section>

      {isSubitemView ? (
        <div className="desktop-detail-sheet__sub-heading">
          <span>{copy.subitemOnlyLogsTitle}</span>
          <span className="desktop-detail-sheet__count-pill">{copy.subitemLogCount(scopedLogs.length)}</span>
        </div>
      ) : (
        <div className="desktop-detail-sheet__tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'logs'}
            className={`desktop-detail-sheet__tab${activeTab === 'logs' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('logs')}
          >
            <span>{copy.detailTabLogs}</span>
            <span className="desktop-detail-sheet__tab-count">({allLogs.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'detail'}
            className={`desktop-detail-sheet__tab${activeTab === 'detail' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('detail')}
          >
            <span>{copy.detailTabInfo}</span>
            <span className="desktop-detail-sheet__tab-count">({todo.subitems.length})</span>
          </button>
        </div>
      )}

      <div className="desktop-detail-sheet__body">
        {!isSubitemView && activeTab === 'detail' ? (
          <div className="desktop-detail-info">
            <section className="desktop-detail-info__card">
              <h3>{copy.detailDescriptionTitle}</h3>
              {detailHTML ? (
                <div className="preview-content desktop-detail-info__markdown" dangerouslySetInnerHTML={{ __html: detailHTML }} />
              ) : (
                <p className="desktop-detail-info__empty">{copy.detailEmptyDescription}</p>
              )}
            </section>

            <section className="desktop-detail-subitems">
              <div className="desktop-detail-subitems__header">
                <h3>{copy.detailSubitemsHint}</h3>
                <button
                  type="button"
                  className="desktop-detail-subitems__add"
                  disabled={saving}
                  onClick={() => {
                    onClose();
                    onAddSubitem(todo);
                  }}
                >
                  <IconPlus size={12} stroke={2.1} aria-hidden="true" />
                  <span>{copy.addSubitem}</span>
                </button>
              </div>

              {todo.subitems.length === 0 ? (
                <div className="desktop-detail-empty-box">{copy.emptySubitems}</div>
              ) : (
                <div className="desktop-detail-subitems__list">
                  {todo.subitems.map((sub) => {
                    const subPct = computeSubitemProgress(sub);
                    const subTone = subPct >= 100 ? 'is-complete' : subPct > 0 ? 'is-active' : '';
                    const subLogs = allLogs.filter((log) => log.subitemId === sub.id).length;
                    return (
                      <div key={sub.id} className="desktop-detail-subitem-card">
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={sub.isCompleted}
                          className={`check-circle desktop-check-circle desktop-check-circle--child${sub.isCompleted ? ' is-completed' : ''}`}
                          disabled={saving}
                          aria-label={`${sub.isCompleted ? copy.uncomplete : copy.complete}: ${sub.content}`}
                          onClick={() => onToggleSubitem(sub)}
                        >
                          {sub.isCompleted ? <IconCheck size={8} stroke={2.8} aria-hidden="true" /> : null}
                        </button>
                        <button
                          type="button"
                          className="desktop-detail-subitem-card__main"
                          onClick={() => onSelectSubitem(sub.id)}
                        >
                          <div className="desktop-detail-subitem-card__copy">
                            <span className={`desktop-detail-subitem-card__title${sub.isCompleted ? ' is-completed' : ''}`} title={sub.content}>
                              {sub.content}
                            </span>
                            <div className={`desktop-detail-subitem-card__bar ${subTone}`}>
                              <span className="desktop-detail-subitem-card__track">
                                <span style={{ width: `${subPct}%` }} />
                              </span>
                              <span className="desktop-detail-subitem-card__pct">{subPct}%</span>
                            </div>
                          </div>
                          <span className="desktop-detail-subitem-card__logs">
                            <span>{copy.subitemLogCount(subLogs)}</span>
                            <IconChevronRight size={13} stroke={2} aria-hidden="true" />
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        ) : (
          <div className="desktop-detail-logs">
            {!isSubitemView ? (
              <div className="desktop-detail-logs__filters" role="group" aria-label={copy.workLog.title}>
                <button
                  type="button"
                  className={`desktop-log-filter${sourceFilter === 'all' ? ' is-active' : ''}`}
                  aria-pressed={sourceFilter === 'all'}
                  onClick={() => setSourceFilter('all')}
                >
                  {copy.workLog.filterAll(allLogs.length)}
                </button>
                <button
                  type="button"
                  className={`desktop-log-filter${sourceFilter === 'main' ? ' is-active' : ''}`}
                  aria-pressed={sourceFilter === 'main'}
                  onClick={() => setSourceFilter('main')}
                >
                  {copy.workLog.filterMain(mainLogCount)}
                </button>
                <button
                  type="button"
                  className={`desktop-log-filter${sourceFilter === 'subitem' ? ' is-active' : ''}`}
                  aria-pressed={sourceFilter === 'subitem'}
                  onClick={() => setSourceFilter('subitem')}
                >
                  {copy.workLog.filterSubitem(subitemLogCount)}
                </button>
              </div>
            ) : null}

            {groupedLogs.length === 0 ? (
              <div className="desktop-detail-empty-box">
                <strong>{copy.workLog.emptyTitle}</strong>
                <span>{copy.workLog.emptyHint}</span>
              </div>
            ) : (
              <div className="desktop-timeline">
                {groupedLogs.map((group) => (
                  <div key={group.dayLabel} className="desktop-timeline__day">
                    <div className="desktop-timeline__date">{group.dayLabel}</div>
                    <div className="desktop-timeline__rail">
                      {group.items.map((log) => {
                        const isSubLog = Boolean(log.subitemId);
                        const liveSub = isSubLog ? todo.subitems.find((item) => item.id === log.subitemId) ?? null : null;
                        const subName = liveSub ? liveSub.content : log.subitemTitle;
                        const hasProgress = log.progressAfter !== null && log.progressAfter !== undefined;
                        const deltaTone = hasProgress && (log.progressAfter ?? 0) >= 100 ? 'is-complete' : 'is-active';
                        return (
                          <article key={log.id} className="desktop-timeline__item">
                            <span
                              className={`desktop-timeline__dot${isSubLog ? ' is-subitem' : ' is-main'}`}
                              aria-hidden="true"
                            />
                            <div className="desktop-timeline__card">
                              <div className="desktop-timeline__card-top">
                                <div className="desktop-timeline__badges">
                                  <time className="desktop-timeline__time" dateTime={log.createdAt}>
                                    {formatLogTime(log.createdAt, locale)}
                                  </time>
                                  {!isSubitemView ? (
                                    <>
                                      <span className={`work-log-source-tag${isSubLog ? ' is-subitem' : ' is-main'}`}>
                                        {isSubLog ? copy.workLog.sourceSubitem : copy.workLog.sourceMain}
                                      </span>
                                      {isSubLog && subName ? (
                                        liveSub ? (
                                          <button
                                            type="button"
                                            className="desktop-timeline__sub-pill"
                                            title={`${copy.workLog.jumpSubitemTooltip}: ${subName}`}
                                            onClick={() => onSelectSubitem(liveSub.id)}
                                          >
                                            <span>{subName}</span>
                                          </button>
                                        ) : (
                                          <span className="desktop-timeline__sub-pill is-static" title={subName}>
                                            {subName}
                                          </span>
                                        )
                                      ) : null}
                                    </>
                                  ) : null}
                                </div>

                                <div className="desktop-timeline__actions">
                                  {hasProgress ? (
                                    <span className={`desktop-timeline__delta ${deltaTone}`}>
                                      {`${log.progressBefore ?? 0}% → ${log.progressAfter}%`}
                                    </span>
                                  ) : null}
                                  <button
                                    type="button"
                                    className="desktop-timeline__action-btn"
                                    aria-label={copy.workLog.editLog}
                                    title={copy.workLog.editLog}
                                    disabled={saving}
                                    onClick={() => onEditWorkLog(todo, log)}
                                  >
                                    <IconPencil size={12} stroke={1.9} aria-hidden="true" />
                                  </button>
                                  <button
                                    type="button"
                                    className="desktop-timeline__action-btn is-danger"
                                    aria-label={copy.workLog.deleteLog}
                                    title={copy.workLog.deleteLog}
                                    disabled={saving}
                                    onClick={() => void onDeleteWorkLog(todo.id, log.id)}
                                  >
                                    <IconTrash size={12} stroke={1.9} aria-hidden="true" />
                                  </button>
                                </div>
                              </div>

                              {log.content ? <p className="desktop-timeline__content">{log.content}</p> : null}
                              {log.remark ? (
                                <p className="desktop-timeline__remark">
                                  <strong>{copy.workLog.remarkPrefix}</strong>
                                  <span>{log.remark}</span>
                                </p>
                              ) : null}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <footer className="desktop-detail-sheet__footer">
        {isSubitemView ? (
          <button
            key="subitem-add-log"
            type="button"
            className="desktop-detail-sheet__primary-btn"
            disabled={saving}
            onClick={() => onAddWorkLog(todo, activeSubitem.id)}
          >
            <IconPlus size={15} stroke={2.2} aria-hidden="true" />
            <span>{copy.addSubitemWorkLogButton}</span>
          </button>
        ) : (
          <>
            <button
              key="main-add-subitem"
              type="button"
              className="desktop-detail-sheet__secondary-btn"
              disabled={saving}
              onClick={() => {
                onClose();
                onAddSubitem(todo);
              }}
            >
              <IconPlus size={14} stroke={2.1} aria-hidden="true" />
              <span>{copy.subitemQuickAdd}</span>
            </button>
            <button
              key="main-add-log"
              type="button"
              className="desktop-detail-sheet__primary-btn"
              disabled={saving}
              onClick={() => onAddWorkLog(todo, '')}
            >
              <IconPlus size={15} stroke={2.2} aria-hidden="true" />
              <span>{copy.workLog.addButton}</span>
            </button>
          </>
        )}
      </footer>
    </Modal>
  );
}
