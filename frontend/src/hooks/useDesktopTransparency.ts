import { useEffect, useRef, useState } from 'react';
import { readError } from '../lib/todos';
import { backend } from '../lib/wails';

type UseDesktopTransparencyArgs = {
  savedTransparency: number;
  onSaved: (value: number) => void;
  setSaving: (value: boolean) => void;
  unknownErrorText: string;
};

export function useDesktopTransparency(args: UseDesktopTransparencyArgs) {
  const [value, setValue] = useState(args.savedTransparency);
  const [isOpen, setIsOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const valueRef = useRef(value);
  const savedRef = useRef(args.savedTransparency);
  const dirtyRef = useRef(false);
  const previewRef = useRef<Promise<boolean> | null>(null);
  const saveRef = useRef<Promise<boolean> | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(args);
  latest.current = args;

  useEffect(() => {
    if (dirtyRef.current) return;
    savedRef.current = args.savedTransparency;
    valueRef.current = args.savedTransparency;
    setValue(args.savedTransparency);
  }, [args.savedTransparency]);

  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);

  function preview(): Promise<boolean> {
    if (previewRef.current) return previewRef.current;
    // Serialize native writes and skip intermediate drag positions. The last
    // slider value always wins even if an older native response is delayed.
    const task = (async () => {
      try {
        for (;;) {
          const current = valueRef.current;
          await backend.setDesktopTransparency(current);
          if (current === valueRef.current) return true;
        }
      } catch (err) {
        setError(readError(err, latest.current.unknownErrorText));
        return false;
      }
    })().finally(() => { previewRef.current = null; });
    previewRef.current = task;
    return task;
  }

  function flush(): Promise<boolean> {
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
    if (saveRef.current) return saveRef.current;
    if (!dirtyRef.current) return previewRef.current ?? Promise.resolve(true);
    const task = (async () => {
      latest.current.setSaving(true);
      setSaving(true);
      try {
        while (dirtyRef.current) {
          if (!(await preview())) return false;
          const current = valueRef.current;
          await backend.saveDesktopTransparency(current);
          savedRef.current = current;
          dirtyRef.current = valueRef.current !== current;
          latest.current.onSaved(current);
        }
        setError('');
        return true;
      } catch (err) {
        setError(readError(err, latest.current.unknownErrorText));
        return false;
      } finally {
        setSaving(false);
        latest.current.setSaving(false);
      }
    })().finally(() => { saveRef.current = null; });
    saveRef.current = task;
    return task;
  }

  function changeValue(next: number) {
    valueRef.current = next;
    dirtyRef.current = next !== savedRef.current;
    setValue(next);
    setError('');
    void preview();
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => void flush(), 300);
  }

  async function close() {
    if (await flush()) setIsOpen(false);
  }

  return { value, isOpen, saving, error, changeValue, flush, close, open: () => setIsOpen(true) };
}
