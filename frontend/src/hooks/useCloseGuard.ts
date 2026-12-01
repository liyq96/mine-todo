import { useEffect, useRef } from 'react';
import { backend } from '../lib/wails';
import { readError } from '../lib/todos';

type CloseGuardOptions = {
  prepare: () => Promise<boolean>;
  finish: () => void;
  onError: (message: string) => void;
  errorText: string;
};

export function useCloseGuard(options: CloseGuardOptions) {
  const latest = useRef(options);
  latest.current = options;
  const pending = useRef(false);

  useEffect(() => {
    const runTransition = (action: () => Promise<void>) => {
      if (pending.current) return;
      pending.current = true;
      void (async () => {
        try {
          if (await latest.current.prepare()) await action();
        } catch (error) {
          latest.current.onError(readError(error, latest.current.errorText));
        } finally {
          pending.current = false;
          latest.current.finish();
        }
      })();
    };

    const unsubClose = backend.onCloseRequested(() => runTransition(() => backend.confirmClose()));
    const unsubHide = backend.onHideRequested(() => runTransition(() => backend.confirmHideToTray()));
    return () => {
      unsubClose();
      unsubHide();
    };
  }, []);
}
