import {
  IconArchive,
  IconCalendarOff,
  IconCheck,
  IconClock,
  IconFileText,
  IconFilter,
  IconFlag3,
  IconListCheck,
  IconStarFilled,
  IconTag,
} from '@tabler/icons-react';
import { AnchoredPopover } from '../_primitives/AnchoredPopover';
import type { NoteFilter, TodoSmartView, WorkspaceMode } from '../../appTypes';
import { TODO_PRIORITIES } from '../../lib/priorities';
import type { TodoPriority } from '../../types';

type SidebarFilterCopy = {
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
};

type SidebarFilterMenuProps = {
  mode: WorkspaceMode;
  open: boolean;
  activeFilterCount: number;
  smartView: TodoSmartView;
  priorityFilter: TodoPriority | 'all';
  noteFilter: NoteFilter;
  selectedTag: string;
  allTags: string[];
  copy: SidebarFilterCopy;
  onOpenChange: (open: boolean) => void;
  onSmartViewChange: (view: TodoSmartView) => void;
  onPriorityFilterChange: (priority: TodoPriority | 'all') => void;
  onNoteFilterChange: (filter: NoteFilter) => void;
  onTagChange: (tag: string) => void;
  onClearFilters: () => void;
};

export function SidebarFilterMenu({
  mode,
  open,
  activeFilterCount,
  smartView,
  priorityFilter,
  noteFilter,
  selectedTag,
  allTags,
  copy,
  onOpenChange,
  onSmartViewChange,
  onPriorityFilterChange,
  onNoteFilterChange,
  onTagChange,
  onClearFilters,
}: SidebarFilterMenuProps) {
  return (
    <AnchoredPopover
      open={open}
      onOpenChange={onOpenChange}
      contentClassName="sidebar-filter-menu"
      ariaLabel={copy.filterTitle}
      trigger={(
        <button
          type="button"
          className={`sidebar-filter-button ${activeFilterCount ? 'is-active' : ''}`}
          aria-label={copy.filterTitle}
          title={copy.filterTitle}
          aria-pressed={activeFilterCount > 0}
        >
          <IconFilter size={15} stroke={2} aria-hidden="true" />
          {activeFilterCount ? <span className="sidebar-filter-button__count" aria-hidden="true">{activeFilterCount}</span> : null}
        </button>
      )}
    >
      <div className="sidebar-filter-menu__header">
        <strong>{copy.filterTitle}</strong>
        {activeFilterCount ? <span>{activeFilterCount}</span> : null}
      </div>

      <section className="sidebar-filter-menu__section">
        <p>{mode === 'todos' ? copy.filterViews : copy.filterScope}</p>
        <div className="sidebar-filter-menu__options" role="group" aria-label={mode === 'todos' ? copy.filterViews : copy.filterScope}>
          {mode === 'todos' ? (
            (['all', 'today', 'upcoming', 'overdue', 'no-date', 'completed', 'archived'] as TodoSmartView[]).map((view) => (
              <button
                key={view}
                type="button"
                role="menuitemradio"
                aria-checked={smartView === view}
                className={`sidebar-filter-option ${smartView === view ? 'is-active' : ''}`}
                onClick={() => onSmartViewChange(view)}
              >
                <span className="sidebar-filter-option__icon" aria-hidden="true">
                  {view === 'today' || view === 'upcoming' ? <IconClock size={15} stroke={2} /> : null}
                  {view === 'no-date' ? <IconCalendarOff size={15} stroke={2} /> : null}
                  {view === 'completed' ? <IconCheck size={15} stroke={2} /> : null}
                  {view === 'archived' ? <IconArchive size={15} stroke={2} /> : null}
                  {view === 'all' || view === 'overdue' ? <IconListCheck size={15} stroke={2} /> : null}
                </span>
                <span>{copy.smartViews[view]}</span>
                {smartView === view ? <IconCheck className="sidebar-filter-option__check" size={14} stroke={2.4} aria-hidden="true" /> : null}
              </button>
            ))
          ) : (
            (['active', 'favorites', 'archived'] as NoteFilter[]).map((filter) => (
              <button
                key={filter}
                type="button"
                role="menuitemradio"
                aria-checked={noteFilter === filter}
                className={`sidebar-filter-option ${noteFilter === filter ? 'is-active' : ''}`}
                onClick={() => onNoteFilterChange(filter)}
              >
                <span className={`sidebar-filter-option__icon ${filter === 'favorites' ? 'is-favorite' : ''}`} aria-hidden="true">
                  {filter === 'active' ? <IconFileText size={15} stroke={2} /> : null}
                  {filter === 'favorites' ? <IconStarFilled size={15} /> : null}
                  {filter === 'archived' ? <IconArchive size={15} stroke={2} /> : null}
                </span>
                <span>{filter === 'active' ? copy.activeNotes : filter === 'favorites' ? copy.favoriteNotes : copy.archivedNotes}</span>
                {noteFilter === filter ? <IconCheck className="sidebar-filter-option__check" size={14} stroke={2.4} aria-hidden="true" /> : null}
              </button>
            ))
          )}
        </div>
      </section>

      {mode === 'todos' ? (
        <section className="sidebar-filter-menu__section">
          <p>{copy.priorityLabel}</p>
          <div className="sidebar-filter-menu__options" role="group" aria-label={copy.priorityLabel}>
            {(['all', ...TODO_PRIORITIES] as const).map((priority) => (
              <button
                key={priority}
                type="button"
                role="menuitemradio"
                aria-checked={priorityFilter === priority}
                className={`sidebar-filter-option ${priorityFilter === priority ? 'is-active' : ''}`}
                onClick={() => onPriorityFilterChange(priority)}
              >
                <span className={`sidebar-filter-option__icon ${priority !== 'all' ? `sidebar-filter-option__icon--priority is-priority-${priority}` : ''}`} aria-hidden="true">
                  <IconFlag3 size={15} stroke={2} />
                </span>
                <span>{priority === 'all' ? copy.allPriorities : copy.priorities[priority]}</span>
                {priorityFilter === priority ? <IconCheck className="sidebar-filter-option__check" size={14} stroke={2.4} aria-hidden="true" /> : null}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {allTags.length ? (
        <section className="sidebar-filter-menu__section">
          <p>{copy.tagsTitle}</p>
          <div className="sidebar-filter-menu__options sidebar-filter-menu__tags" role="group" aria-label={copy.tagsTitle}>
            <button type="button" role="menuitemradio" aria-checked={!selectedTag} className={`sidebar-filter-option ${!selectedTag ? 'is-active' : ''}`} onClick={() => onTagChange('')}>
              <span className="sidebar-filter-option__icon" aria-hidden="true"><IconTag size={15} stroke={2} /></span>
              <span>{copy.allTags}</span>
              {!selectedTag ? <IconCheck className="sidebar-filter-option__check" size={14} stroke={2.4} aria-hidden="true" /> : null}
            </button>
            {allTags.map((tag) => (
              <button key={tag} type="button" role="menuitemradio" aria-checked={selectedTag === tag} className={`sidebar-filter-option ${selectedTag === tag ? 'is-active' : ''}`} onClick={() => onTagChange(tag)}>
                <span className="sidebar-filter-option__icon" aria-hidden="true"><IconTag size={15} stroke={2} /></span>
                <span>#{tag}</span>
                {selectedTag === tag ? <IconCheck className="sidebar-filter-option__check" size={14} stroke={2.4} aria-hidden="true" /> : null}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {activeFilterCount ? (
        <button type="button" role="menuitem" className="sidebar-filter-menu__clear" onClick={onClearFilters}>
          {copy.clearFilters}
        </button>
      ) : null}
    </AnchoredPopover>
  );
}
