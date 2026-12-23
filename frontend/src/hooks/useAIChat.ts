import { useEffect, useRef, useState } from 'react';
import { readError } from '../lib/todos';
import { backend } from '../lib/wails';
import type { AIChatMessage, AIConfig } from '../types';

export interface AIChatTurn {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  model?: string;
  streaming?: boolean;
  canceled?: boolean;
  error?: string;
  savedNoteId?: string;
}

type UseAIChatArgs = {
  aiConfig: AIConfig;
  unknownErrorText: string;
};

export function useAIChat({ aiConfig, unknownErrorText }: UseAIChatArgs) {
  const [messages, setMessages] = useState<AIChatTurn[]>([]);
  const [selectedProfileId, setSelectedProfileId] = useState<string>(
    () => aiConfig.activeProfileId || aiConfig.profiles[0]?.id || '',
  );
  const [isStreaming, setIsStreaming] = useState(false);

  const activeRequestRef = useRef<{ requestId: string; assistantId: string } | null>(null);
  const messagesRef = useRef<AIChatTurn[]>(messages);
  messagesRef.current = messages;

  useEffect(() => {
    setSelectedProfileId((current) => {
      if (current && aiConfig.profiles.some((p) => p.id === current)) {
        return current;
      }
      return aiConfig.activeProfileId || aiConfig.profiles[0]?.id || '';
    });
  }, [aiConfig.activeProfileId, aiConfig.profiles]);

  useEffect(() => {
    const unsubscribe = backend.onAIChatDelta((event) => {
      const active = activeRequestRef.current;
      if (!active || event.requestId !== active.requestId || !event.delta) return;
      setMessages((current) =>
        current.map((item) =>
          item.id === active.assistantId
            ? { ...item, content: item.content + event.delta }
            : item,
        ),
      );
    });
    return unsubscribe;
  }, []);

  async function sendMessage(rawText: string) {
    const trimmed = rawText.trim();
    if (!trimmed || isStreaming) return;
    const profile = aiConfig.profiles.find((p) => p.id === selectedProfileId)
      ?? aiConfig.profiles.find((p) => p.id === aiConfig.activeProfileId)
      ?? aiConfig.profiles[0];
    if (!profile) return;

    const now = Date.now();
    const userId = `u-${now}`;
    const assistantId = `a-${now + 1}`;
    const requestId = `chat-${now}-${Math.random().toString(36).slice(2, 8)}`;

    const history: AIChatMessage[] = messagesRef.current
      .filter((item) => !item.error && item.content.trim().length > 0)
      .map((item) => ({ role: item.role, content: item.content }));
    history.push({ role: 'user', content: trimmed });

    setMessages((current) => [
      ...current,
      { id: userId, role: 'user', content: trimmed },
      { id: assistantId, role: 'assistant', content: '', model: `${profile.name} · ${profile.model}`, streaming: true },
    ]);
    activeRequestRef.current = { requestId, assistantId };
    setIsStreaming(true);

    try {
      const response = await backend.sendAIChatMessage({
        requestId,
        profileId: profile.id,
        messages: history,
      });
      setMessages((current) =>
        current.map((item) =>
          item.id === assistantId
            ? {
              ...item,
              content: response.content || item.content,
              model: response.model ? `${profile.name} · ${response.model}` : item.model,
              streaming: false,
              canceled: response.canceled,
            }
            : item,
        ),
      );
    } catch (err) {
      const errorMessage = readError(err, unknownErrorText);
      setMessages((current) =>
        current.map((item) =>
          item.id === assistantId
            ? {
              ...item,
              streaming: false,
              error: errorMessage,
            }
            : item,
        ),
      );
    } finally {
      if (activeRequestRef.current?.requestId === requestId) {
        activeRequestRef.current = null;
      }
      setIsStreaming(false);
    }
  }

  function stopStreaming() {
    const active = activeRequestRef.current;
    if (!active) return;
    void backend.cancelAIChat(active.requestId);
  }

  function clearChat() {
    if (activeRequestRef.current) {
      void backend.cancelAIChat(activeRequestRef.current.requestId);
      activeRequestRef.current = null;
      setIsStreaming(false);
    }
    setMessages([]);
  }

  function markSavedNote(messageId: string, noteId: string) {
    setMessages((current) =>
      current.map((item) => (item.id === messageId ? { ...item, savedNoteId: noteId } : item)),
    );
  }

  return {
    messages,
    selectedProfileId,
    setSelectedProfileId,
    isStreaming,
    sendMessage,
    stopStreaming,
    clearChat,
    markSavedNote,
  };
}
