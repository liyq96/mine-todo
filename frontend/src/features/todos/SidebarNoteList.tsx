import type { ReactNode } from 'react';
import { IconFileText, IconPinFilled, IconPlus, IconStarFilled } from '@tabler/icons-react';
import type { Note } from '../../types';

type SidebarNoteListCopy = {
  notesTitle: string;
  newNote: string;
  loading: string;
  emptyNotes: string;
  untitledNote: string;
  emptyNotePreview: string;
  pin: string;
  favorite: string;
};

type SidebarNoteListProps = {
  loading: boolean;
  saving: boolean;
  notes: Note[];
  visibleNotes: Note[];
  selectedNoteId: string | null;
  copy: SidebarNoteListCopy;
  filterMenu: ReactNode;
  onCreateNote: () => void;
  onSelectNote: (note: Note) => void;
};

function noteExcerpt(note: Note, fallback: string) {
  const plainText = note.contentMarkdown.replace(/[#>*_`~-]/g, ' ').replace(/\s+/g, ' ').trim();
  return plainText || fallback;
}

export function SidebarNoteList({
  loading,
  saving,
  notes,
  visibleNotes,
  selectedNoteId,
  copy,
  filterMenu,
  onCreateNote,
  onSelectNote,
}: SidebarNoteListProps) {
  return (
    <>
      <button type="button" className="note-create-button" onClick={onCreateNote} disabled={saving}>
        <IconPlus size={17} stroke={2.2} aria-hidden="true" />{copy.newNote}
      </button>
      <div className="notes-panel__header">
        <span>{copy.notesTitle}</span>
        <div className="notes-panel__actions">
          <span className="notes-panel__count">{visibleNotes.length}</span>
          {filterMenu}
        </div>
      </div>
      <div className="note-list">
        {loading ? <p className="empty-state">{copy.loading}</p> : null}
        {!loading && notes.length === 0 ? <div className="note-list__empty"><IconFileText size={22} stroke={1.7} aria-hidden="true" /><p>{copy.emptyNotes}</p></div> : null}
        {!loading && notes.length > 0 && visibleNotes.length === 0 ? <div className="note-list__empty"><IconFileText size={22} stroke={1.7} aria-hidden="true" /><p>{copy.emptyNotes}</p></div> : null}
        {visibleNotes.map((note) => (
          <button key={note.id} type="button" className={`note-list__item ${selectedNoteId === note.id ? 'is-active' : ''}`} onClick={() => onSelectNote(note)}>
            <span className="note-list__glyph" aria-hidden="true"><IconFileText size={16} stroke={1.8} /></span>
            <span className="note-list__copy"><strong>{note.title || copy.untitledNote}</strong><span>{noteExcerpt(note, copy.emptyNotePreview)}</span></span>
            {note.isPinned || note.isFavorite ? (
              <span className="note-list__states" aria-label={[note.isPinned ? copy.pin : '', note.isFavorite ? copy.favorite : ''].filter(Boolean).join(', ')}>
                {note.isPinned ? <IconPinFilled className="note-list__state note-list__state--pinned" size={14} aria-hidden="true" /> : null}
                {note.isFavorite ? <IconStarFilled className="note-list__state note-list__state--favorite" size={14} aria-hidden="true" /> : null}
              </span>
            ) : null}
          </button>
        ))}
      </div>
    </>
  );
}
