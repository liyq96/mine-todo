import { useCallback, useEffect, useState } from 'react';
import { readError } from '../lib/todos';
import { backend } from '../lib/wails';
import type { UpdateCheckResult, UpdateProgress } from '../types';

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'available'
  | 'downloading'
  | 'ready'
  | 'installing'
  | 'error';

type UseAppUpdaterOptions = {
  beforeInstall: () => Promise<boolean>;
  afterInstallAttempt: () => void;
  unknownErrorText: string;
};

export function useAppUpdater({
  beforeInstall,
  afterInstallAttempt,
  unknownErrorText,
}: UseAppUpdaterOptions) {
  const [status, setStatus] = useState<UpdateStatus>('idle');
  const [result, setResult] = useState<UpdateCheckResult | null>(null);
  const [progress, setProgress] = useState<UpdateProgress>({ downloaded: 0, total: 0, percent: 0 });
  const [error, setError] = useState('');

  useEffect(() => backend.onUpdateProgress((next) => {
    setProgress(next);
  }), []);

  const checkForUpdate = useCallback(async () => {
    setStatus('checking');
    setError('');
    try {
      const info = await backend.checkForUpdate();
      setResult(info);
      setProgress({ downloaded: 0, total: info.assetSize || 0, percent: 0 });
      setStatus(info.hasUpdate ? 'available' : 'up-to-date');
    } catch (err) {
      setError(readError(err, unknownErrorText));
      setStatus('error');
    }
  }, [unknownErrorText]);

  const downloadUpdate = useCallback(async () => {
    if (!result?.hasUpdate) return;
    setStatus('downloading');
    setError('');
    setProgress({ downloaded: 0, total: result.assetSize || 0, percent: 0 });
    try {
      await backend.downloadUpdate();
      setProgress((current) => ({ ...current, percent: 100 }));
      setStatus('ready');
    } catch (err) {
      const message = readError(err, unknownErrorText);
      if (message.toLowerCase().includes('canceled') || message.toLowerCase().includes('cancelled')) {
        setStatus('available');
        setError('');
        return;
      }
      setError(message);
      setStatus('error');
    }
  }, [result, unknownErrorText]);

  const cancelDownload = useCallback(() => {
    void backend.cancelUpdateDownload();
  }, []);

  const installUpdate = useCallback(async () => {
    setStatus('installing');
    setError('');
    try {
      if (!(await beforeInstall())) {
        setStatus('ready');
        return;
      }
      await backend.prepareAndInstallUpdate();
      if (!result?.canAutoInstall) {
        setStatus('ready');
      }
    } catch (err) {
      setError(readError(err, unknownErrorText));
      setStatus('error');
    } finally {
      afterInstallAttempt();
    }
  }, [afterInstallAttempt, beforeInstall, result?.canAutoInstall, unknownErrorText]);

  const openReleasePage = useCallback(() => {
    void backend.openReleaseURL(result?.releaseUrl ?? '').catch((err) => {
      setError(readError(err, unknownErrorText));
    });
  }, [result?.releaseUrl, unknownErrorText]);

  return {
    status,
    result,
    progress,
    error,
    checkForUpdate,
    downloadUpdate,
    cancelDownload,
    installUpdate,
    openReleasePage,
  };
}
