import { useState } from 'react';
import { readError } from '../lib/todos';
import { backend } from '../lib/wails';
import type {
  AIConfig,
  AIProbeInput,
  AITestConnectionResult,
  SaveAIProfileInput,
  UpdateAIPreferencesInput,
} from '../types';

type UseAISettingsArgs = {
  aiConfig: AIConfig;
  onUpdated: (next: AIConfig) => void;
  unknownErrorText: string;
};

export function useAISettings({
  aiConfig,
  onUpdated,
  unknownErrorText,
}: UseAISettingsArgs) {
  const [saving, setSaving] = useState(false);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);

  async function toggleEnabled(enabled: boolean): Promise<{ ok: boolean; error?: string }> {
    try {
      setSaving(true);
      const next = await backend.setAIEnabled(enabled);
      onUpdated(next);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: readError(err, unknownErrorText) };
    } finally {
      setSaving(false);
    }
  }

  async function saveProfile(input: SaveAIProfileInput): Promise<{ config?: AIConfig; error?: string }> {
    try {
      setSaving(true);
      const next = await backend.saveAIProfile(input);
      onUpdated(next);
      return { config: next };
    } catch (err) {
      return { error: readError(err, unknownErrorText) };
    } finally {
      setSaving(false);
    }
  }

  async function deleteProfile(profileId: string): Promise<{ config?: AIConfig; error?: string }> {
    try {
      setSaving(true);
      const next = await backend.deleteAIProfile(profileId);
      onUpdated(next);
      return { config: next };
    } catch (err) {
      return { error: readError(err, unknownErrorText) };
    } finally {
      setSaving(false);
    }
  }

  async function setActiveProfile(profileId: string): Promise<{ config?: AIConfig; error?: string }> {
    try {
      setSaving(true);
      const next = await backend.setActiveAIProfile(profileId);
      onUpdated(next);
      return { config: next };
    } catch (err) {
      return { error: readError(err, unknownErrorText) };
    } finally {
      setSaving(false);
    }
  }

  async function savePreferences(input: UpdateAIPreferencesInput): Promise<{ ok: boolean; error?: string }> {
    try {
      setSaving(true);
      const next = await backend.updateAIPreferences(input);
      onUpdated(next);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: readError(err, unknownErrorText) };
    } finally {
      setSaving(false);
    }
  }

  async function fetchModels(input: AIProbeInput): Promise<{ models?: string[]; error?: string }> {
    try {
      setFetchingModels(true);
      const models = await backend.fetchAIModels(input);
      return { models };
    } catch (err) {
      return { error: readError(err, unknownErrorText) };
    } finally {
      setFetchingModels(false);
    }
  }

  async function testConnection(input: AIProbeInput): Promise<{ result?: AITestConnectionResult; error?: string }> {
    try {
      setTestingConnection(true);
      const result = await backend.testAIConnection(input);
      return { result };
    } catch (err) {
      return { error: readError(err, unknownErrorText) };
    } finally {
      setTestingConnection(false);
    }
  }

  return {
    config: aiConfig,
    saving,
    fetchingModels,
    testingConnection,
    toggleEnabled,
    saveProfile,
    deleteProfile,
    setActiveProfile,
    savePreferences,
    fetchModels,
    testConnection,
  };
}
