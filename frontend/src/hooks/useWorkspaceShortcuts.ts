import { useEffect, useRef } from 'react';

type WorkspaceShortcutsOptions = {
  isDesktopMode: boolean;
  isModalOpen: boolean;
  onToggleGlobalSearch: () => void;
  onToggleDesktopMode: () => void;
  onToggleDesktopPin: () => void;
  onCreatePrimary: () => void;
  onToggleEditPreview: () => void;
};

function isEditableElement(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export function useWorkspaceShortcuts(options: WorkspaceShortcutsOptions) {
  const latest = useRef(options);
  latest.current = options;

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.repeat || event.isComposing || event.keyCode === 229) return;
      const mod = event.ctrlKey || event.metaKey;
      if (!mod || event.altKey) return;

      const key = event.key.toLocaleLowerCase();
      const current = latest.current;

      // Ctrl/Cmd + K: Global search (normal workspace only)
      if (!event.shiftKey && key === 'k') {
        if (current.isDesktopMode) return;
        event.preventDefault();
        current.onToggleGlobalSearch();
        return;
      }

      // Ctrl/Cmd + Shift + M: Toggle mini-window mode in both directions
      if (event.shiftKey && key === 'm') {
        if (current.isModalOpen) return;
        event.preventDefault();
        current.onToggleDesktopMode();
        return;
      }

      // Ctrl/Cmd + Shift + P: Toggle always-on-top while in mini-window mode
      if (event.shiftKey && key === 'p') {
        if (!current.isDesktopMode || current.isModalOpen) return;
        event.preventDefault();
        current.onToggleDesktopPin();
        return;
      }

      if (event.shiftKey || current.isModalOpen) return;

      // Ctrl/Cmd + E: Toggle edit / preview (works even while editing inside textarea/input)
      if (key === 'e') {
        event.preventDefault();
        current.onToggleEditPreview();
        return;
      }

      // Ctrl/Cmd + N: Create new todo or note (avoid hijacking while actively typing in an input)
      if (key === 'n') {
        if (isEditableElement(event.target)) return;
        event.preventDefault();
        current.onCreatePrimary();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);
}
