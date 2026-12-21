import { useEffect, useMemo, useState } from 'react';
import { IconChevronRight, IconPencil, IconPlus, IconTrash } from '@tabler/icons-react';
import type { Locale } from '../../appTypes';
import { dateKey, startOfDay } from '../../lib/date';
import type { CreateTodoWorkLogInput, Todo, TodoWorkLog, UpdateTodoWorkLogInput } from '../../types';
import { TodoWorkLogModal } from './TodoWorkLogModal';
import type { WorkLogModalCopy } from './TodoWorkLogModal';

export type WorkLogSectionCopy = {
  title: string;
  count: (count: number) => string;
  addButton: string;
  backToMain: string;
  subitemScopeHint: string;
  filterAll: (count: number) => string;
  filterMain: (count: number) => string;
  filterSubitem: (count: number) => string;
  sourceMain: string;
  sourceSubitem: string;
  jumpSubitemTooltip: string;
  progressBadgeLabel: string;
  remarkPrefix: string;
  emptyTitle: string;
  emptyHint: string;
  todayLabel: string;
  yesterdayLabel: string;
  editLog: string;
  deleteLog: string;
  modal: WorkLogModalCopy;
};

type TodoWorkLogSectionProps = {
  todo: Todo;
  saving: boolean;
  locale: Locale;
  copy: WorkLogSectionCopy;
  onInspectSubitem: (subitemId: string) => void;
  onCreateWorkLog: (input: CreateTodoWorkLogInput) => Promise<boolean>;
  onUpdateWorkLog: (input: UpdateTodoWorkLogInput) => Promise<boolean>;
  onDeleteWorkLog: (todoId: string, logId: string) => Promise<boolean>;
};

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

export function TodoWorkLogSection({
  todo,
  saving,
  locale,
  copy,
  onInspectSubitem,
  onCreateWorkLog,
  onUpdateWorkLog,
  onDeleteWorkLog,
}: TodoWorkLogSectionProps) {
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingLog, setEditingLog] = useState<TodoWorkLog | null>(null);

  useEffect(() => {
    setSourceFilter('all');
  }, [todo.id]);

  const allLogs = useMemo(
    () => [...(todo.workLogs ?? [])].sort((left, right) => {
      const delta = new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime();
      return delta !== 0 ? delta : right.id.localeCompare(left.id);
    }),
    [todo.workLogs],
  );

  const mainCount = useMemo(() => allLogs.filter((log) => !log.subitemId).length, [allLogs]);
  const subitemCount = allLogs.length - mainCount;

  const visibleLogs = useMemo(() => {
    if (sourceFilter === 'all') return allLogs;
    if (sourceFilter === 'main') return allLogs.filter((log) => !log.subitemId);
    return allLogs.filter((log) => Boolean(log.subitemId));
  }, [allLogs, sourceFilter]);

  const groupedLogs = useMemo(() => {
    const groups: Array<{ dateLabel: string; items: TodoWorkLog[] }> = [];
    for (const log of visibleLogs) {
      const dateLabel = formatLogDateGroup(log.createdAt, locale, copy.todayLabel, copy.yesterdayLabel);
      let group = groups.find((entry) => entry.dateLabel === dateLabel);
      if (!group) {
        group = { dateLabel, items: [] };
        groups.push(group);
      }
      group.items.push(log);
    }
    return groups;
  }, [copy.todayLabel, copy.yesterdayLabel, locale, visibleLogs]);

  const subitemNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of todo.subitems) {
      map.set(item.id, item.content);
    }
    return map;
  }, [todo.subitems]);

  function openCreateModal() {
    setEditingLog(null);
    setIsModalOpen(true);
  }

  function openEditModal(log: TodoWorkLog) {
    setEditingLog(log);
    setIsModalOpen(true);
  }

  return (
    <section className="detail-section work-log-section" aria-label={copy.title}>
      <div className="work-log-section__header">
        <div className="work-log-section__heading">
          <h3>{copy.title}</h3>
          <span className="work-log-count-pill">{copy.count(visibleLogs.length)}</span>
        </div>

        <div className="work-log-section__controls">
          {allLogs.length > 0 ? (
            <div className="work-log-filter" role="tablist" aria-label={copy.title}>
              <button
                type="button"
                role="tab"
                aria-selected={sourceFilter === 'all'}
                className={`work-log-filter__tab${sourceFilter === 'all' ? ' is-active' : ''}`}
                onClick={() => setSourceFilter('all')}
              >
                {copy.filterAll(allLogs.length)}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={sourceFilter === 'main'}
                className={`work-log-filter__tab${sourceFilter === 'main' ? ' is-active' : ''}`}
                onClick={() => setSourceFilter('main')}
              >
                {copy.filterMain(mainCount)}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={sourceFilter === 'subitem'}
                className={`work-log-filter__tab${sourceFilter === 'subitem' ? ' is-active' : ''}`}
                onClick={() => setSourceFilter('subitem')}
              >
                {copy.filterSubitem(subitemCount)}
              </button>
            </div>
          ) : null}

          <button
            type="button"
            className="work-log-add-button"
            disabled={saving}
            onClick={openCreateModal}
          >
            <IconPlus size={14} stroke={2.2} aria-hidden="true" />
            <span>{copy.addButton}</span>
          </button>
        </div>
      </div>

      {visibleLogs.length === 0 ? (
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
                  const isSub = Boolean(log.subitemId);
                  const liveSubName = isSub ? (subitemNameMap.get(log.subitemId) ?? log.subitemTitle) : '';
                  const canJumpSub = isSub && subitemNameMap.has(log.subitemId);
                  const hasProgress = log.progressAfter !== null && log.progressAfter !== undefined;
                  const afterPct = hasProgress ? (log.progressAfter as number) : 0;
                  const progressTone = afterPct >= 100 ? 'is-complete' : afterPct > 0 ? 'is-active' : '';
                  return (
                    <li key={log.id} className={`work-log-item${isSub ? ' is-subitem' : ' is-main'}`} data-work-log-id={log.id}>
                      <span className="work-log-item__dot" aria-hidden="true" />
                      <div className="work-log-item__card">
                        <div className="work-log-item__meta">
                          <div className="work-log-item__meta-left">
                            <time className="work-log-item__time" dateTime={log.createdAt}>
                              {formatLogTime(log.createdAt, locale)}
                            </time>
                            {isSub ? (
                              <>
                                <span className="work-log-source-tag is-subitem">{copy.sourceSubitem}</span>
                                {liveSubName ? (
                                  canJumpSub ? (
                                    <button
                                      type="button"
                                      className="work-log-subitem-link"
                                      title={copy.jumpSubitemTooltip}
                                      onClick={() => onInspectSubitem(log.subitemId)}
                                    >
                                      <IconChevronRight size={11} stroke={2.2} aria-hidden="true" />
                                      <span>{liveSubName}</span>
                                    </button>
                                  ) : (
                                    <span className="work-log-subitem-link is-static">
                                      <IconChevronRight size={11} stroke={2.2} aria-hidden="true" />
                                      <span>{liveSubName}</span>
                                    </span>
                                  )
                                ) : null}
                              </>
                            ) : (
                              <span className="work-log-source-tag is-main">{copy.sourceMain}</span>
                            )}
                          </div>

                          <div className="work-log-item__meta-right">
                            {hasProgress ? (
                              <span className={`work-log-progress-pill ${progressTone}`}>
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
                                onClick={() => openEditModal(log)}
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

      <TodoWorkLogModal
        isOpen={isModalOpen}
        todo={todo}
        initialSubitemId=""
        editingLog={editingLog}
        saving={saving}
        copy={copy.modal}
        onClose={() => {
          setIsModalOpen(false);
          setEditingLog(null);
        }}
        onCreate={onCreateWorkLog}
        onUpdate={onUpdateWorkLog}
      />
    </section>
  );
}
