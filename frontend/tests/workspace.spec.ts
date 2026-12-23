import { test, expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { AIChatDeltaEvent, AIChatInput, AIConfig, AIProbeInput, AppConfig, Note, NoteDraft, SaveAIProfileInput, Todo, TodoDraft, UpdateAIPreferencesInput } from '../src/types';

type TodoUpdate = Omit<TodoDraft, 'isCompleted' | 'subitems'> & { id: string; databasePath: string };
type NoteUpdate = NoteDraft & { id: string; databasePath: string };
type TestState = {
  config: AppConfig; ai: AIConfig; aiSecretKeys: Record<string, string>; groups: Array<{ id: string; name: string; sortOrder: number; isTrashed: boolean; trashedAt: string | null; createdAt: string; updatedAt: string }>; todos: Todo[]; notes: Note[];
  todoWrites: TodoUpdate[]; noteWrites: NoteUpdate[];
  delayNote: boolean; failSaves: boolean; releaseNote: (() => void) | null;
  closeHandler: (() => void) | null; hideHandler: (() => void) | null; reminderHandler: ((event: unknown) => void) | null;
  updateProgressHandler: ((progress: { downloaded: number; total: number; percent: number }) => void) | null;
  aiChatDeltaHandler: ((event: AIChatDeltaEvent) => void) | null;
  aiChatRequests: AIChatInput[];
  updateChecks: number; updateDownloads: number; updateInstalls: number; failUpdateDownload: boolean;
  ready: boolean; closed: number; hiddenToTray: number;
  notificationPermission: NotificationPermission; notificationFails: boolean;
  notifications: string[]; reminderTick: (() => void) | null;
  snoozedReminders: Array<{ id: string; reminderAt: string }>;
  delayStorage: boolean; releaseStorage: (() => void) | null;
  markdownResult: 'ok' | 'cancel' | 'fail'; markdownImportCalls: number;
  markdownExports: Array<{ title: string; contentMarkdown: string }>;
  documentExports: Array<{ format: 'docx' | 'pdf'; title: string; contentMarkdown: string }>;
  delayMarkdownImport: boolean; releaseMarkdownImport: (() => void) | null;
  desktopChanges: boolean[]; onTopChanges: boolean[]; failWindow: boolean;
  transparencyPreviews: number[]; transparencySaves: number[]; windowTransparency: number;
  delayTransparency: boolean; releaseTransparency: (() => void) | null; failTransparency: boolean;
};
declare global { interface Window { testState: TestState } }

async function fixture(page: Page, mode = '') {
  await page.addInitScript((mode) => {
    const stamp = '2026-11-09T00:00:00Z';
    const base: Omit<Todo, 'id' | 'title'> = { groupId: 'default', summary: '', detailMarkdown: 'original todo body', isCompleted: false, dueDate: '', priority: 'q4', reminderAt: '', sortOrder: 0, tags: [], noteIds: [], isFavorite: false, isArchived: false, isTrashed: false, trashedAt: null, subitems: [], createdAt: stamp, updatedAt: stamp };
    const noteBase: Omit<Note, 'id' | 'title'> = { contentMarkdown: 'original note body', tags: [], todoIds: [], internalLinks: [], isPinned: false, isFavorite: false, isArchived: false, isTrashed: false, trashedAt: null, createdAt: stamp, updatedAt: stamp };
    const state: TestState = window.testState = {
      config: { language: 'zh-CN', theme: 'porcelain', storageDir: 'C:/source', dbPath: 'C:/source/todo.db', desktopTransparency: 0, minimizeToTray: true },
      ai: { enabled: false, activeProfileId: '', profiles: [], includeSubitems: true, includeWorkLogs: true, customPrompt: '' },
      aiSecretKeys: {},
      groups: mode === 'reorder'
        ? [
          { id: 'default', name: '默认分组', sortOrder: 0, isTrashed: false, trashedAt: null, createdAt: stamp, updatedAt: stamp },
          { id: 'group-work', name: '工作', sortOrder: 1, isTrashed: false, trashedAt: null, createdAt: stamp, updatedAt: stamp },
          { id: 'group-life', name: '生活', sortOrder: 2, isTrashed: false, trashedAt: null, createdAt: stamp, updatedAt: stamp },
        ]
        : [{ id: 'default', name: '默认分组', sortOrder: 0, isTrashed: false, trashedAt: null, createdAt: stamp, updatedAt: stamp }],
      todos: [{ ...base, id: 'todo-a', title: '待办 A', sortOrder: 1, reminderAt: ['reminder', 'permission'].includes(mode) ? '2000-01-01T00:00:00Z' : '' }, { ...base, id: 'todo-b', title: '待办 B', sortOrder: 2 }],
      notes: [{ ...noteBase, id: 'note-a', title: '笔记 A' }, { ...noteBase, id: 'note-b', title: '笔记 B' }],
      todoWrites: [], noteWrites: [], delayNote: mode === 'note-delay', failSaves: mode === 'save-fail', releaseNote: null,
      closeHandler: null, hideHandler: null, reminderHandler: null, updateProgressHandler: null, aiChatDeltaHandler: null, aiChatRequests: [], updateChecks: 0, updateDownloads: 0, updateInstalls: 0, failUpdateDownload: false, ready: false, closed: 0, hiddenToTray: 0,
      notificationPermission: mode === 'permission' ? 'denied' : 'granted', notificationFails: false, notifications: [], reminderTick: null, snoozedReminders: [],
      delayStorage: mode === 'storage-delay', releaseStorage: null,
      markdownResult: 'ok', markdownImportCalls: 0, markdownExports: [], documentExports: [],
      delayMarkdownImport: mode === 'markdown-delay', releaseMarkdownImport: null,
      desktopChanges: [], onTopChanges: [], failWindow: false,
      transparencyPreviews: [], transparencySaves: [], windowTransparency: 0,
      delayTransparency: false, releaseTransparency: null, failTransparency: false,
    };
    if (mode === 'links') {
      state.notes[0].contentMarkdown = '[[Old [A]]]';
      state.notes[0].internalLinks = [{ label: 'Old [A]', noteId: 'note-b' }];
      state.notes[1].title = 'Renamed';
      state.notes.push({ ...noteBase, id: 'note-c', title: 'Old [A]' });
    }
    if (mode === 'hidden-links') {
      state.notes[0].todoIds = ['hidden-todo'];
      state.todos[0].noteIds = ['hidden-note'];
    }
    if (mode === 'subitems' || mode === 'desktop') {
      state.todos[0].subitems = ['子项一', '子项二'].map((content, index) => ({
        id: `sub-${index}`, todoId: 'todo-a', content, isCompleted: false, createdAt: stamp, updatedAt: stamp,
      }));
    }
    if (mode === 'desktop' || mode === 'desktop-counts') {
      state.todos[0].dueDate = '2026-11-15';
      state.todos[1].dueDate = mode === 'desktop' ? '2026-11-16T00:00:00Z' : '2026-11-16';
    }
    if (mode === 'desktop-counts') {
      state.todos[0].priority = 'q1';
      state.todos[1].priority = 'q2';
      state.todos[0].subitems = Array.from({ length: 5 }, (_, index) => ({
        id: `sub-${index}`, todoId: 'todo-a', content: `子项 ${index + 1}`,
        isCompleted: index === 4, createdAt: stamp, updatedAt: stamp,
      }));
      state.todos[1].isCompleted = true;
      state.todos[1].subitems = Array.from({ length: 12 }, (_, index) => ({
        id: `other-sub-${index}`, todoId: 'todo-b', content: `另一天子项 ${index + 1}`,
        isCompleted: false, createdAt: stamp, updatedAt: stamp,
      }));
    }
    if (mode === 'priorities') {
      state.todos = ['q1', 'q2', 'q3', 'q4'].map((priority, index) => ({
        ...base, id: `priority-${index}`, title: `优先级待办 ${index + 1}`, priority: priority as Todo['priority'],
        tags: [index === 2 ? '生活' : '工作'], isCompleted: index === 0 || index === 3,
      }));
    }
    if (mode === 'empty-notes') state.notes = [];
    const interval = window.setInterval.bind(window);
    Object.defineProperty(window, 'setInterval', { value: (callback: TimerHandler, delay?: number, ...args: unknown[]) => {
      if ((delay === 30_000 || delay === 60_000) && typeof callback === 'function') state.reminderTick = () => callback(...args);
      return interval(callback, delay, ...args);
    } });
    class TestNotification {
      static get permission() { return state.notificationPermission; }
      static async requestPermission() { return state.notificationPermission; }
      constructor(title: string) { if (state.notificationFails) throw new Error('delivery failed'); state.notifications.push(title); }
    }
    Object.defineProperty(window, 'Notification', { value: TestNotification, configurable: true });
    const snapshot = () => structuredClone({ desktopTransparencySupported: true, traySupported: true, globalHotkey: 'Alt+Shift+M', config: state.config, ai: state.ai, groups: state.groups.filter(g => !g.isTrashed), todos: state.todos.filter(t => !t.isTrashed), notes: state.notes.filter(n => !n.isTrashed), trash: { groups: state.groups.filter(g => g.isTrashed), todos: state.todos.filter(t => t.isTrashed), notes: state.notes.filter(n => n.isTrashed) } });
    Object.assign(window, {
      runtime: {
        EventsOnMultiple: (event: string, callback: (...args: unknown[]) => void) => {
          if (event === 'app:close-requested') { state.closeHandler = () => callback(); return () => { state.closeHandler = null; }; }
          if (event === 'app:hide-requested') { state.hideHandler = () => callback(); return () => { state.hideHandler = null; }; }
          if (event === 'app:reminder-triggered') { state.reminderHandler = (payload) => callback(payload); return () => { state.reminderHandler = null; }; }
          if (event === 'app:update-progress') { state.updateProgressHandler = (payload) => callback(payload); return () => { state.updateProgressHandler = null; }; }
          if (event === 'app:ai-chat-delta') { state.aiChatDeltaHandler = (payload) => callback(payload as AIChatDeltaEvent); return () => { state.aiChatDeltaHandler = null; }; }
          return () => {};
        },
      },
      go: { main: { App: {
        FrontendReady: async () => { state.ready = true; },
        ConfirmClose: async () => { state.closed += 1; },
        ConfirmHideToTray: async () => { state.hiddenToTray += 1; },
        SetDesktopMode: async (enabled: boolean) => { if (state.failWindow) throw new Error('window failed'); state.desktopChanges.push(enabled); state.windowTransparency = enabled ? state.config.desktopTransparency : 0; },
        SetWindowAlwaysOnTop: async (enabled: boolean) => { if (state.failWindow) throw new Error('window failed'); state.onTopChanges.push(enabled); },
        SetDesktopTransparency: async (value: number) => {
          if (state.failTransparency) throw new Error('transparency failed');
          if (state.delayTransparency) { state.delayTransparency = false; await new Promise<void>(resolve => { state.releaseTransparency = resolve; }); }
          state.transparencyPreviews.push(value); state.windowTransparency = value;
        },
        SaveDesktopTransparency: async (value: number) => {
          if (state.failTransparency) throw new Error('transparency failed');
          state.config.desktopTransparency = value; state.windowTransparency = value; state.transparencySaves.push(value);
        },
        GetBootstrap: async () => snapshot(),
        UpdateLanguage: async (language: AppConfig['language']) => { state.config.language = language; return snapshot(); },
        UpdateTheme: async (theme: AppConfig['theme']) => { state.config.theme = theme; return snapshot(); },
        UpdateMinimizeToTray: async (enabled: boolean) => { state.config.minimizeToTray = enabled; return snapshot(); },
        ReorderGroups: async (input: { ids: string[] }) => {
          const order = new Map<string, number>();
          order.set('default', 0);
          let idx = 1;
          for (const id of input.ids) { if (id !== 'default' && !order.has(id)) order.set(id, idx++); }
          state.groups = state.groups.map((g) => ({ ...g, sortOrder: order.get(g.id) ?? g.sortOrder })).sort((a, b) => a.sortOrder - b.sortOrder);
          return structuredClone(state.groups);
        },
        ReorderTodos: async (input: { groupId: string; ids: string[] }) => {
          const order = new Map<string, number>();
          input.ids.forEach((id, i) => order.set(id, i + 1));
          state.todos = state.todos.map((t) => order.has(t.id)
            ? { ...t, groupId: input.groupId || t.groupId, sortOrder: order.get(t.id)! }
            : t).sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
          return structuredClone(state.todos.filter((t) => !t.isTrashed));
        },
        SnoozeTodoReminder: async (input: { databasePath: string; id: string; reminderAt: string }) => {
          if (input.databasePath && input.databasePath !== state.config.dbPath) throw new Error('database changed');
          state.snoozedReminders.push({ id: input.id, reminderAt: input.reminderAt });
          const todo = state.todos.find((t) => t.id === input.id)!;
          todo.reminderAt = input.reminderAt;
          return structuredClone(todo);
        },
        GetPendingReminders: async () => [],
        DismissReminder: async () => {},
        CheckForUpdate: async () => {
          state.updateChecks += 1;
          return {
            hasUpdate: true,
            currentVersion: '1.0.0',
            latestVersion: '1.1.0',
            releaseDate: '2026-12-01',
            notes: '- 新增手动检查更新\n- 支持下载校验与重启安装',
            releaseUrl: 'https://github.com/liyq96/mine-todo/releases/tag/v1.1.0',
            assetName: 'Mine-Todo-v1.1.0-windows-amd64.exe',
            assetSize: 38_000_000,
            downloadUrl: 'https://github.com/liyq96/mine-todo/releases/download/v1.1.0/Mine-Todo-v1.1.0-windows-amd64.exe',
            sha256: 'abc123',
            canAutoInstall: true,
          };
        },
        DownloadUpdate: async () => {
          state.updateDownloads += 1;
          if (state.failUpdateDownload) {
            state.failUpdateDownload = false;
            throw new Error('download update stalled: no data received');
          }
          state.updateProgressHandler?.({ downloaded: 19_000_000, total: 38_000_000, percent: 50 });
          state.updateProgressHandler?.({ downloaded: 38_000_000, total: 38_000_000, percent: 100 });
          return 'C:/Temp/Mine-Todo-v1.1.0-windows-amd64.exe';
        },
        CancelUpdateDownload: async () => {},
        PrepareAndInstallUpdate: async () => { state.updateInstalls += 1; },
        OpenReleaseURL: async () => {},
        UpdateTodo: async (input: TodoUpdate) => {
          if (state.failSaves) throw new Error('save failed');
          if (input.databasePath !== state.config.dbPath) throw new Error('database changed');
          state.todoWrites.push(structuredClone(input));
          const todo = state.todos.find(t => t.id === input.id)!;
          Object.assign(todo, input);
          return structuredClone(todo);
        },
        UpdateNote: async (input: NoteUpdate) => {
          if (state.failSaves) throw new Error('save failed');
          state.noteWrites.push(structuredClone(input));
          if (state.delayNote) { state.delayNote = false; await new Promise<void>(resolve => { state.releaseNote = resolve; }); }
          if (input.databasePath !== state.config.dbPath) throw new Error('database changed');
          const note = state.notes.find(n => n.id === input.id)!;
          Object.assign(note, input);
          return structuredClone(note);
        },
        CreateTodo: async (input: Partial<TodoDraft>) => { const todo = { ...base, ...input, id: `todo-${state.todos.length}`, title: input.title || '新建待办' }; state.todos.push(todo); return structuredClone(todo); },
        CreateNote: async (input: NoteDraft) => { const note = { ...noteBase, ...input, id: `note-${state.notes.length}` }; state.notes.push(note); return structuredClone(note); },
        ImportNoteMarkdown: async (input: { databasePath: string }) => {
          state.markdownImportCalls += 1;
          if (state.delayMarkdownImport) await new Promise<void>(resolve => { state.releaseMarkdownImport = resolve; });
          if (state.markdownResult === 'cancel') return null;
          if (state.markdownResult === 'fail') throw new Error('markdown file must be utf-8');
          if (input.databasePath !== state.config.dbPath) throw new Error('database changed');
          const note = { ...noteBase, id: `import-${state.notes.length}`, title: '笔记 A', contentMarkdown: '# 导入内容\n\n- [ ] 保留 Markdown\n' };
          state.notes.push(note);
          return structuredClone(note);
        },
        ExportNoteMarkdown: async (input: { databasePath: string; id: string }) => {
          if (state.markdownResult === 'cancel') return false;
          if (state.markdownResult === 'fail') throw new Error('export failed');
          if (input.databasePath !== state.config.dbPath) throw new Error('database changed');
          const note = state.notes.find(note => note.id === input.id)!;
          state.markdownExports.push({ title: note.title, contentMarkdown: note.contentMarkdown });
          return true;
        },
        ExportNoteDocument: async (input: { databasePath: string; id: string; format: 'docx' | 'pdf' }) => {
          if (state.markdownResult === 'cancel') return false;
          if (state.markdownResult === 'fail') throw new Error('export failed');
          if (input.databasePath !== state.config.dbPath) throw new Error('database changed');
          const note = state.notes.find(note => note.id === input.id)!;
          state.documentExports.push({ format: input.format, title: note.title, contentMarkdown: note.contentMarkdown });
          return true;
        },
        DeleteTodo: async (id: string) => { state.todos.find(t => t.id === id)!.isTrashed = true; },
        DeleteNote: async (id: string) => { state.notes.find(n => n.id === id)!.isTrashed = true; },
        ToggleTodoCompleted: async (id: string) => { const todo = state.todos.find(t => t.id === id)!; todo.isCompleted = !todo.isCompleted; todo.progress = todo.isCompleted ? 100 : 0; return structuredClone(todo); },
        CreateTodoSubitem: async (input: { todoId: string; content: string }) => { const todo = state.todos.find(t => t.id === input.todoId)!; todo.subitems.push({ ...input, id: `sub-${todo.subitems.length}`, isCompleted: false, progress: 0, createdAt: stamp, updatedAt: stamp }); return structuredClone(todo); },
        UpdateTodoSubitem: async (input: { todoId: string; id: string; content: string }) => {
          if (state.failSaves) throw new Error('save failed');
          const todo = state.todos.find(t => t.id === input.todoId)!;
          todo.subitems.find(s => s.id === input.id)!.content = input.content;
          for (const log of todo.workLogs ?? []) {
            if (log.subitemId === input.id) log.subitemTitle = input.content;
          }
          return structuredClone(todo);
        },
        ToggleTodoSubitemCompleted: async (input: { todoId: string; id: string }) => {
          const todo = state.todos.find(t => t.id === input.todoId)!;
          const subitem = todo.subitems.find(s => s.id === input.id)!;
          subitem.isCompleted = !subitem.isCompleted;
          subitem.progress = subitem.isCompleted ? 100 : 0;
          return structuredClone(todo);
        },
        CreateTodoWorkLog: async (input: { todoId: string; subitemId: string; content: string; remark: string; updateProgress: boolean; progress: number }) => {
          const todo = state.todos.find(t => t.id === input.todoId)!;
          todo.workLogs = todo.workLogs ?? [];
          let subitemTitle = '';
          let progressBefore: number | null = null;
          let progressAfter: number | null = null;
          if (input.subitemId) {
            const sub = todo.subitems.find(s => s.id === input.subitemId)!;
            subitemTitle = sub.content;
            if (input.updateProgress) {
              progressBefore = sub.isCompleted ? 100 : (sub.progress ?? 0);
              progressAfter = Math.max(0, Math.min(100, Math.round(input.progress)));
              sub.progress = progressAfter;
              sub.isCompleted = progressAfter >= 100;
            }
          } else if (input.updateProgress && todo.subitems.length === 0) {
            progressBefore = todo.isCompleted ? 100 : (todo.progress ?? 0);
            progressAfter = Math.max(0, Math.min(100, Math.round(input.progress)));
            todo.progress = progressAfter;
            todo.isCompleted = progressAfter >= 100;
          }
          const createdAt = new Date(Date.now() + todo.workLogs.length * 1000).toISOString();
          todo.workLogs.unshift({
            id: `log-${todo.workLogs.length + 1}`,
            todoId: todo.id,
            subitemId: input.subitemId || '',
            subitemTitle,
            content: input.content,
            remark: input.remark,
            progressBefore,
            progressAfter,
            createdAt,
            updatedAt: createdAt,
          });
          return structuredClone(todo);
        },
        UpdateTodoWorkLog: async (input: { todoId: string; id: string; content: string; remark: string }) => {
          const todo = state.todos.find(t => t.id === input.todoId)!;
          const log = (todo.workLogs ?? []).find(item => item.id === input.id)!;
          log.content = input.content;
          log.remark = input.remark;
          return structuredClone(todo);
        },
        DeleteTodoWorkLog: async (input: { todoId: string; id: string }) => {
          const todo = state.todos.find(t => t.id === input.todoId)!;
          todo.workLogs = (todo.workLogs ?? []).filter(item => item.id !== input.id);
          return structuredClone(todo);
        },
        DeleteTodoSubitems: async (input: { todoId: string; ids: string[] }) => {
          if (state.failSaves) throw new Error('delete failed');
          const todo = state.todos.find(t => t.id === input.todoId)!;
          todo.subitems = todo.subitems.filter(s => !input.ids.includes(s.id));
          return structuredClone(todo);
        },
        SelectStorageDirectory: async () => 'C:/target',
        UpdateStorageDirectory: async (_: string, copy: boolean) => {
          if (copy) throw new Error('target database already exists');
          if (state.delayStorage) await new Promise<void>(resolve => { state.releaseStorage = resolve; });
          state.config = { ...state.config, storageDir: 'C:/target', dbPath: 'C:/target/todo.db' };
          state.notes = state.notes.map(n => ({ ...n, contentMarkdown: 'target database unique content' }));
          return snapshot();
        },
        GetAIConfig: async () => structuredClone(state.ai),
        SetAIEnabled: async (enabled: boolean) => {
          state.ai = { ...state.ai, enabled };
          return structuredClone(state.ai);
        },
        UpdateAIPreferences: async (input: UpdateAIPreferencesInput) => {
          state.ai = {
            ...state.ai,
            includeSubitems: input.includeSubitems,
            includeWorkLogs: input.includeWorkLogs,
            customPrompt: input.customPrompt.trim(),
          };
          return structuredClone(state.ai);
        },
        SaveAIProfile: async (input: SaveAIProfileInput) => {
          const id = input.id || `ai-${state.ai.profiles.length + 1}`;
          const existing = state.ai.profiles.find(p => p.id === id);
          let rawKey = state.aiSecretKeys[id] ?? '';
          if (input.clearApiKey) rawKey = '';
          else if (input.apiKey.trim()) rawKey = input.apiKey.trim();
          if (rawKey) state.aiSecretKeys[id] = rawKey;
          else delete state.aiSecretKeys[id];
          const preview = rawKey ? (rawKey.length >= 10 ? `${rawKey.slice(0, 3)}••••${rawKey.slice(-4)}` : '••••') : '';
          const normalizedBase = input.baseUrl.trim().replace(/\/+$/, '').replace(/\/chat\/completions$/i, '');
          const profile = {
            id,
            name: input.name.trim(),
            preset: input.preset,
            baseUrl: normalizedBase,
            model: input.model.trim(),
            temperature: input.temperature,
            timeoutSeconds: input.timeoutSeconds,
            maxTokens: input.maxTokens,
            hasApiKey: Boolean(rawKey),
            apiKeyPreview: preview,
          };
          const nextProfiles = existing
            ? state.ai.profiles.map(p => (p.id === id ? profile : p))
            : [...state.ai.profiles, profile];
          const activeProfileId = input.setAsActive || !state.ai.activeProfileId ? id : state.ai.activeProfileId;
          state.ai = { ...state.ai, profiles: nextProfiles, activeProfileId };
          return structuredClone(state.ai);
        },
        DeleteAIProfile: async (profileId: string) => {
          delete state.aiSecretKeys[profileId];
          const nextProfiles = state.ai.profiles.filter(p => p.id !== profileId);
          const activeProfileId = state.ai.activeProfileId === profileId ? (nextProfiles[0]?.id ?? '') : state.ai.activeProfileId;
          state.ai = { ...state.ai, profiles: nextProfiles, activeProfileId };
          return structuredClone(state.ai);
        },
        SetActiveAIProfile: async (profileId: string) => {
          state.ai = { ...state.ai, activeProfileId: profileId };
          return structuredClone(state.ai);
        },
        FetchAIModels: async (_input: AIProbeInput) => ['deepseek-chat', 'deepseek-reasoner'],
        TestAIConnection: async (input: AIProbeInput) => ({
          ok: true,
          latencyMs: 320,
          model: input.model,
          endpoint: `${input.baseUrl.replace(/\/+$/, '')}/chat/completions`,
        }),
        SendAIChatMessage: async (input: AIChatInput) => {
          state.aiChatRequests.push(structuredClone(input));
          const chunks = ['## 本周工作总结\n\n', '- 已完成：**待办 A** 联调'];
          for (const chunk of chunks) {
            state.aiChatDeltaHandler?.({ requestId: input.requestId, delta: chunk });
          }
          return {
            content: chunks.join(''),
            model: 'deepseek-chat',
            canceled: false,
          };
        },
        CancelAIChat: async (_requestId: string) => {},
      } } },
    });
  }, mode);
  await page.goto('/');
  await expect(page.locator('.todo-row')).toHaveCount(mode === 'priorities' ? 4 : 2);
}

async function editNote(page: Page) {
  await page.getByRole('button', { name: '笔记', exact: true }).click();
  await page.getByRole('button', { name: '编辑', exact: true }).click();
  return page.locator('.note-content-input');
}

test('desktop mode shows daily trees, edits both levels, pins and restores the workspace', async ({ page }, testInfo) => {
  await page.clock.setFixedTime(new Date('2026-11-15T02:00:00Z'));
  await fixture(page, 'desktop');
  await page.getByRole('button', { name: '小窗模式 日历与当天待办' }).click();
  await expect(page.locator('.desktop-workspace')).toBeVisible();
  await page.setViewportSize({ width: 420, height: 760 });
  await expect(page.locator('.desktop-tree__branch')).toHaveCount(1);
  const first = page.locator('[data-todo-id="todo-a"]');
  await expect(first.getByText('子项一', { exact: true })).toBeVisible();
  await first.getByRole('button', { name: '收起子待办' }).click();
  await expect(first.getByText('子项一', { exact: true })).toHaveCount(0);
  await first.getByRole('button', { name: '展开子待办' }).click();
  await first.getByRole('checkbox', { name: '标记完成: 子项一', exact: true }).check();
  await expect(first.getByRole('checkbox', { name: '标记未完成: 子项一', exact: true })).toBeChecked();
  await first.getByRole('button', { name: '子项二', exact: true }).click();
  const detailSheet = page.locator('.desktop-detail-sheet');
  await expect(detailSheet).toBeVisible();
  await detailSheet.getByRole('button', { name: '编辑', exact: true }).click();
  await detailSheet.getByRole('textbox', { name: '输入子待办内容后按回车' }).fill('编辑后的子项');
  await detailSheet.getByRole('button', { name: '保存', exact: true }).click();
  await detailSheet.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(detailSheet).toHaveCount(0);
  await expect(first.getByRole('button', { name: '编辑后的子项', exact: true })).toBeVisible();
  await first.getByRole('button', { name: '添加', exact: true }).click();
  await page.getByRole('menuitem', { name: /添加子待办/ }).click();
  await first.getByRole('textbox', { name: '输入子待办内容后按回车' }).fill('新增的子项');
  // Mode changes flush a subitem that has not been submitted with Enter.
  await page.getByRole('button', { name: '置顶窗口', exact: true }).click();
  await expect(page.getByRole('button', { name: '取消窗口置顶', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: testInfo.outputPath('desktop-tree.png') });
  await page.getByRole('button', { name: '退出小窗模式', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.testState.todos[0].subitems.at(-1)?.content)).toBe('新增的子项');
  await expect(page.locator('body')).not.toHaveClass('desktop-mode');
  await page.setViewportSize({ width: 1080, height: 780 });
  await page.getByRole('button', { name: '小窗模式 日历与当天待办' }).click();
  await page.setViewportSize({ width: 360, height: 560 });
  await first.locator('[data-subitem-id="sub-0"]').getByRole('button', { name: '移除子待办' }).click();
  await expect(first.getByText('子项一', { exact: true })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('desktop-minimum.png') });
  expect(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button', { name: /^2026年11月16日/ }).click();
  await expect(page.locator('.desktop-tree__branch')).toHaveCount(1);
  await expect(page.locator('[data-todo-id="todo-b"]')).toBeVisible();
  // Enter in quick-add saves directly for the selected calendar date without opening a detail editor.
  const quickInput = page.getByRole('textbox', { name: '添加当天待办', exact: true });
  await quickInput.fill('桌面回车直存');
  await quickInput.press('Enter');
  await expect(page.locator('.desktop-todo-modal')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.testState.todos.at(-1)?.title)).toBe('桌面回车直存');
  expect(await page.evaluate(() => window.testState.todos.at(-1)?.dueDate)).toBe('2026-11-16');
  const quickCreated = page.locator('[data-todo-id="todo-2"]');
  await expect(quickCreated).toBeVisible();
  await quickCreated.getByRole('button', { name: '桌面回车直存', exact: true }).click();
  await expect(detailSheet).toBeVisible();
  await detailSheet.getByRole('button', { name: '编辑', exact: true }).click();
  const todoModal = page.locator('.desktop-todo-modal');
  await expect(todoModal).toBeVisible();
  await expect(todoModal.getByLabel('待办日期', { exact: true })).toHaveValue('2026-11-16');
  await page.screenshot({ path: testInfo.outputPath('desktop-todo-modal-edit.png') });
  await todoModal.getByRole('button', { name: '取消', exact: true }).click();
  await expect(todoModal).toHaveCount(0);
  await detailSheet.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(detailSheet).toHaveCount(0);

  // Even if a stored record carries a timestamp suffix (todo-b), the edit modal still populates YYYY-MM-DD.
  const timestamped = page.locator('[data-todo-id="todo-b"]');
  await timestamped.getByRole('button', { name: '待办 B', exact: true }).click();
  await expect(detailSheet).toBeVisible();
  await detailSheet.getByRole('button', { name: '编辑', exact: true }).click();
  await expect(todoModal).toBeVisible();
  await expect(todoModal.getByLabel('待办日期', { exact: true })).toHaveValue('2026-11-16');
  await todoModal.getByRole('button', { name: '取消', exact: true }).click();
  await expect(todoModal).toHaveCount(0);
  await detailSheet.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(detailSheet).toHaveCount(0);

  // Clicking '+' opens the unified create modal pre-filled with the selected calendar date.
  await page.getByRole('button', { name: '新建待办', exact: true }).click();
  await expect(todoModal).toBeVisible();
  await expect(todoModal.getByLabel('待办日期', { exact: true })).toHaveValue('2026-11-16');
  await todoModal.getByLabel('标题', { exact: true }).fill('桌面新增');
  await page.screenshot({ path: testInfo.outputPath('desktop-todo-modal-create.png') });
  await todoModal.getByRole('button', { name: '保存', exact: true }).click();
  await expect(todoModal).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.testState.todos.at(-1)?.title)).toBe('桌面新增');

  // Clicking the created todo opens the App detail sheet; clicking Edit inside opens the unified modal with Cancel / Save.
  const created = page.locator('[data-todo-id="todo-3"]');
  await created.getByRole('button', { name: '桌面新增', exact: true }).click();
  await expect(detailSheet).toBeVisible();
  await detailSheet.getByRole('button', { name: '编辑', exact: true }).click();
  await expect(todoModal).toBeVisible();
  await expect(todoModal.getByText('已保存')).toHaveCount(0);
  await todoModal.getByLabel('标题', { exact: true }).fill('取消不会保存的标题');
  await todoModal.getByRole('button', { name: '取消', exact: true }).click();
  await expect(todoModal).toHaveCount(0);
  expect(await page.evaluate(() => window.testState.todos.at(-1)?.title)).toBe('桌面新增');

  await detailSheet.getByRole('button', { name: '编辑', exact: true }).click();
  await expect(todoModal).toBeVisible();
  await todoModal.getByLabel('标题', { exact: true }).fill('桌面编辑后的标题');
  await todoModal.getByLabel('提醒时间', { exact: true }).fill('2026-11-16T09:30');
  await todoModal.getByRole('button', { name: '保存', exact: true }).click();
  await expect(todoModal).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.testState.todos.at(-1)?.title)).toBe('桌面编辑后的标题');
  expect(await page.evaluate(() => window.testState.todos.at(-1)?.dueDate)).toBe('2026-11-16');
  expect(await page.evaluate(() => Boolean(window.testState.todos.at(-1)?.reminderAt))).toBe(true);
  await expect(detailSheet.locator('.desktop-detail-sheet__reminder')).toContainText('09:30');
  await detailSheet.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(detailSheet).toHaveCount(0);
  const nextDayBadge = page.getByRole('button', { name: /^2026年11月16日/ }).locator('.desktop-calendar__badge');
  await expect(nextDayBadge).toHaveText('3');
  await expect(created.getByRole('img', { name: '优先级: 不紧急不重要', exact: true })).toBeVisible();
  await created.getByRole('checkbox').check();
  await expect(created.getByRole('checkbox')).toBeChecked();
  await expect(nextDayBadge).toHaveText('2');
  // Delete another row to verify the newly selected ID is used by confirmation.
  await page.locator('[data-todo-id="todo-b"]').getByRole('button', { name: '删除', exact: true }).click();
  await page.getByRole('button', { name: '移入回收站', exact: true }).click();
  await expect(page.locator('[data-todo-id="todo-b"]')).toHaveCount(0);
  await expect(created).toBeVisible();
  await expect(nextDayBadge).toHaveText('1');
  await page.getByRole('button', { name: '退出小窗模式', exact: true }).click();
  expect(await page.evaluate(() => window.testState.desktopChanges)).toEqual([true, false, true, false]);
  expect(await page.evaluate(() => window.testState.onTopChanges)).toEqual([true]);
});

test('desktop calendar counts only incomplete todos and shows todo priorities', async ({ page }, testInfo) => {
  await page.clock.setFixedTime(new Date('2026-11-15T02:00:00Z'));
  await fixture(page, 'desktop-counts');
  await page.getByRole('button', { name: '日历看板 查看月视图和周视图' }).click();
  const calendar = page.locator('.calendar-modal');
  await calendar.screenshot({ path: testInfo.outputPath('normal-calendar-month-colors.png') });
  await calendar.locator('.calendar-cell--day').filter({ has: page.locator('.calendar-cell__daynum').filter({ hasText: /^16$/ }) }).click();
  await calendar.screenshot({ path: testInfo.outputPath('normal-calendar-other-selected-colors.png') });
  await calendar.getByRole('button', { name: '周视图', exact: true }).click();
  await calendar.screenshot({ path: testInfo.outputPath('normal-calendar-week-colors.png') });
  await calendar.locator('.icon-button').click();
  await page.getByRole('button', { name: '小窗模式 日历与当天待办' }).click();
  await page.setViewportSize({ width: 360, height: 560 });
  const expandedAgenda = await page.locator('.desktop-agenda').boundingBox();
  await page.getByRole('button', { name: '收起日历', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: '展开日历', exact: true })).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('.desktop-calendar__grid')).toBeHidden();
  await expect(page.locator('[data-todo-id="todo-a"]')).toBeVisible();
  const collapsedAgenda = await page.locator('.desktop-agenda').boundingBox();
  expect(collapsedAgenda!.height).toBeGreaterThan(expandedAgenda!.height + 150);
  await page.screenshot({ path: testInfo.outputPath('desktop-collapsed-calendar.png') });
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: '收起日历', exact: true })).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('.desktop-calendar__grid')).toBeVisible();
  const day = (date: number) => page.getByRole('button', { name: new RegExp(`^2026年11月${date}日`) });
  const badge = (date: number) => day(date).locator('.desktop-calendar__badge');
  const first = page.locator('[data-todo-id="todo-a"]');
  await expect(badge(15)).toHaveText('1');
  await expect(day(15)).toHaveAccessibleName(/1 项未完成待办/);
  await expect(first.getByRole('img', { name: '优先级: 紧急且重要', exact: true })).toBeVisible();
  // Incomplete children do not contribute, even when their parent is completed.
  await expect(badge(16)).toHaveCount(0);
  await expect(badge(17)).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('desktop-pending-badges.png') });
  await first.getByRole('checkbox', { name: '标记完成: 待办 A', exact: true }).check();
  await expect(badge(15)).toHaveCount(0);
  await expect(page.locator('.desktop-agenda__heading')).toContainText('1 / 1 已完成');
  await first.getByRole('checkbox', { name: '标记完成: 子项 1', exact: true }).check();
  await expect(badge(15)).toHaveCount(0);
  await first.getByRole('checkbox', { name: '标记未完成: 待办 A', exact: true }).uncheck();
  await expect(badge(15)).toHaveText('1');
  await first.getByRole('button', { name: '添加', exact: true }).click();
  await page.getByRole('menuitem', { name: /添加子待办/ }).click();
  await first.getByRole('textbox', { name: '输入子待办内容后按回车' }).fill('计数新增子项');
  await first.getByRole('textbox', { name: '输入子待办内容后按回车' }).press('Enter');
  await expect(badge(15)).toHaveText('1');
  await first.locator('[data-subitem-id="sub-1"]').getByRole('button', { name: '移除子待办' }).click();
  await expect(badge(15)).toHaveText('1');
  await first.locator('> .desktop-tree__row .desktop-tree__title').click();
  await page.locator('.desktop-detail-sheet').getByRole('button', { name: '编辑', exact: true }).click();
  await page.locator('.desktop-todo-modal').getByLabel('待办日期', { exact: true }).fill('2026-11-17');
  await page.locator('.desktop-todo-modal').getByRole('button', { name: '保存', exact: true }).click();
  await page.locator('.desktop-detail-sheet').getByRole('button', { name: '关闭', exact: true }).click();
  await expect(badge(15)).toHaveCount(0);
  await expect(badge(17)).toHaveText('1');
  await day(17).click();
  await page.screenshot({ path: testInfo.outputPath('desktop-selected-date.png') });
  for (let index = 0; index < 4; index += 1) {
    await first.getByRole('checkbox', { checked: false }).first().check();
  }
  await expect(badge(17)).toHaveCount(0);
  await expect(day(17)).toHaveAccessibleName(/0 项未完成待办/);
  await expect(badge(16)).toHaveCount(0);
  await day(16).click();
  await expect(page.locator('[data-todo-id="todo-b"]').getByRole('img', { name: '优先级: 重要不紧急', exact: true })).toBeVisible();
});

test('desktop transparency supports dragging, latest-value preview, persistence and reset on exit', async ({ page }, testInfo) => {
  await fixture(page, 'desktop');
  await page.getByRole('button', { name: '小窗模式 日历与当天待办' }).click();
  await page.setViewportSize({ width: 360, height: 760 });
  const settings = page.getByRole('button', { name: '小窗设置', exact: true });
  await settings.click();
  const dialog = page.getByRole('dialog', { name: '小窗设置', exact: true });
  const slider = dialog.getByRole('slider', { name: '透明度', exact: true });
  await expect(slider).toHaveValue('0');
  const box = (await slider.boundingBox())!;
  await page.mouse.move(box.x + 8, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  await expect(slider).toHaveValue('40');
  await expect.poll(() => page.evaluate(() => window.testState.windowTransparency)).toBe(40);
  await page.screenshot({ path: testInfo.outputPath('desktop-transparency-settings.png') });
  await expect.poll(() => page.evaluate(() => window.testState.config.desktopTransparency)).toBe(40);
  await page.evaluate(() => { window.testState.delayTransparency = true; });
  await slider.press('End');
  await expect.poll(() => page.evaluate(() => Boolean(window.testState.releaseTransparency))).toBe(true);
  await slider.press('Home');
  await slider.press('ArrowRight');
  await expect(slider).toHaveValue('1');
  await page.evaluate(() => window.testState.releaseTransparency?.());
  await expect.poll(() => page.evaluate(() => window.testState.windowTransparency)).toBe(1);
  await dialog.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => window.testState.config.desktopTransparency)).toBe(1);
  await expect(settings).toBeFocused();
  await page.getByRole('button', { name: '退出小窗模式', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.testState.windowTransparency)).toBe(0);
  await page.setViewportSize({ width: 1080, height: 780 });
  await page.getByRole('button', { name: '小窗模式 日历与当天待办' }).click();
  await expect.poll(() => page.evaluate(() => window.testState.windowTransparency)).toBe(1);
  await settings.click();
  await expect(slider).toHaveValue('1');
  await slider.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('desktop transparency failures can retry and native close drains pending adjustments', async ({ page }) => {
  await fixture(page, 'desktop');
  await page.getByRole('button', { name: '小窗模式 日历与当天待办' }).click();
  await page.getByRole('button', { name: '小窗设置', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '小窗设置', exact: true });
  const slider = dialog.getByRole('slider', { name: '透明度', exact: true });
  await page.evaluate(() => { window.testState.failTransparency = true; });
  await slider.press('End');
  await expect(dialog.getByRole('alert')).toContainText('transparency failed');
  await dialog.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => window.testState.config.desktopTransparency)).toBe(0);
  await page.evaluate(() => { window.testState.failTransparency = false; });
  await dialog.getByRole('button', { name: '重试', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.testState.config.desktopTransparency)).toBe(80);
  await page.evaluate(() => { window.testState.delayTransparency = true; });
  await slider.press('Home');
  await expect.poll(() => page.evaluate(() => Boolean(window.testState.releaseTransparency))).toBe(true);
  await page.evaluate(() => window.testState.closeHandler?.());
  expect(await page.evaluate(() => window.testState.closed)).toBe(0);
  await page.evaluate(() => window.testState.releaseTransparency?.());
  await expect.poll(() => page.evaluate(() => window.testState.closed)).toBe(1);
  expect(await page.evaluate(() => window.testState.config.desktopTransparency)).toBe(0);
});

test('desktop transitions preserve unsaved edits and recover from window and save errors', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-15T02:00:00Z'));
  await fixture(page, 'desktop');
  await page.getByRole('button', { name: '编辑', exact: true }).click();
  await page.locator('.title-input').fill('切换前未保存的标题');
  await page.evaluate(() => { window.testState.failSaves = true; });
  await page.getByRole('button', { name: '小窗模式 日历与当天待办' }).click();
  await expect(page.locator('.desktop-workspace')).toHaveCount(0);
  await expect(page.locator('.error-banner')).toContainText('save failed');
  expect(await page.evaluate(() => window.testState.desktopChanges)).toEqual([]);
  await page.evaluate(() => { window.testState.failSaves = false; window.testState.failWindow = true; });
  await page.getByRole('button', { name: '小窗模式 日历与当天待办' }).click();
  await expect(page.locator('.error-banner')).toContainText('window failed');
  await page.evaluate(() => { window.testState.failWindow = false; });
  await page.getByRole('button', { name: '小窗模式 日历与当天待办' }).click();
  await expect(page.locator('.desktop-workspace')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.testState.todos[0].title)).toBe('切换前未保存的标题');
  await page.evaluate(() => { window.testState.failWindow = true; });
  await page.getByRole('button', { name: '置顶窗口', exact: true }).click();
  await expect(page.getByRole('button', { name: '置顶窗口', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: '退出小窗模式', exact: true }).click();
  await expect(page.locator('.desktop-workspace')).toBeVisible();
  await expect(page.locator('.error-banner')).toContainText('window failed');
  await page.evaluate(() => { window.testState.failWindow = false; });
  await page.getByRole('button', { name: '退出小窗模式', exact: true }).click();
  await expect(page.locator('.sidebar')).toBeVisible();
});

async function transferMarkdown(page: Page, action: 'import' | 'export') {
  await page.getByRole('button', { name: '导入/导出', exact: true }).click();
  await page.getByRole('menuitem', { name: action === 'import' ? '导入 Markdown' : '导出 Markdown', exact: true }).click();
}

test('note transfer menu has separate import and export sections', async ({ page }, testInfo) => {
  await fixture(page);
  await page.getByRole('button', { name: '笔记', exact: true }).click();
  await expect(page.locator('.sidebar .note-transfer-button')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '导入 Markdown', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '导出 Markdown', exact: true })).toHaveCount(0);
  const trigger = page.getByRole('button', { name: '导入/导出', exact: true });
  await trigger.click();
  const menu = page.getByRole('menu', { name: '导入/导出', exact: true });
  await expect(menu.getByRole('group', { name: '导入', exact: true }).getByRole('menuitem')).toHaveText(['Markdown']);
  await expect(menu.getByRole('group', { name: '导出', exact: true }).getByRole('menuitem')).toHaveText(['Markdown', 'Word (.docx)', 'PDF']);
  await page.keyboard.press('End');
  await expect(menu.getByRole('menuitem', { name: '导出 PDF', exact: true })).toBeFocused();
  await page.screenshot({ path: testInfo.outputPath('note-transfer-menu.png') });
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test('Markdown import creates a new note and export flushes the latest edits', async ({ page }, testInfo) => {
  await fixture(page);
  await page.getByRole('button', { name: '笔记', exact: true }).click();
  await transferMarkdown(page, 'import');
  await expect(page.locator('.note-list__item')).toHaveCount(3);
  await expect(page.locator('.note-preview')).toContainText('导入内容');
  expect(await page.evaluate(() => window.testState.notes.filter(note => note.title === '笔记 A').length)).toBe(2);
  await page.getByRole('button', { name: '编辑', exact: true }).click();
  await page.locator('.note-title-input').fill('最新导出标题');
  await page.locator('.note-content-input').fill('# 最新正文\n\n**保留格式**');
  await transferMarkdown(page, 'export');
  await expect.poll(() => page.evaluate(() => window.testState.markdownExports)).toEqual([
    { title: '最新导出标题', contentMarkdown: '# 最新正文\n\n**保留格式**' },
  ]);
  await page.screenshot({ path: testInfo.outputPath('markdown-actions.png') });
});

for (const [label, format] of [['Word', 'docx'], ['PDF', 'pdf']] as const) {
  test(`${label} export saves the latest title and body and handles cancellation and failure`, async ({ page }) => {
    await fixture(page);
    const content = await editNote(page);
    await page.locator('.note-title-input').fill('最新文档标题');
    await content.fill('## 最新正文\n\n**中文内容**');
    const exportFile = async () => {
      await page.getByRole('button', { name: '导入/导出', exact: true }).click();
      await page.getByRole('menuitem', { name: `导出 ${label}`, exact: true }).click();
    };
    await exportFile();
    await expect.poll(() => page.evaluate(() => window.testState.documentExports)).toEqual([
      { format, title: '最新文档标题', contentMarkdown: '## 最新正文\n\n**中文内容**' },
    ]);
    await page.evaluate(() => { window.testState.markdownResult = 'cancel'; });
    await exportFile();
    await expect(page.getByRole('button', { name: '导入/导出', exact: true })).toBeEnabled();
    await expect(content).toHaveValue('## 最新正文\n\n**中文内容**');
    await page.evaluate(() => { window.testState.markdownResult = 'fail'; });
    await exportFile();
    await expect(page.locator('.error-banner')).toHaveText('export failed');
    expect(await page.evaluate(() => window.testState.documentExports.length)).toBe(1);
    await expect(content).toHaveValue('## 最新正文\n\n**中文内容**');
  });
}

test('Markdown cancellation and failures retain the selected note and draft', async ({ page }) => {
  await fixture(page);
  const input = await editNote(page);
  await input.fill('keep this content');
  await page.evaluate(() => { window.testState.markdownResult = 'cancel'; });
  await transferMarkdown(page, 'import');
  await expect(page.locator('.note-list__item')).toHaveCount(2);
  await expect(input).toHaveValue('keep this content');
  await transferMarkdown(page, 'export');
  await expect(page.locator('.error-banner')).toHaveCount(0);
  await page.evaluate(() => { window.testState.markdownResult = 'fail'; });
  await transferMarkdown(page, 'import');
  await expect(page.locator('.error-banner')).toContainText('UTF-8');
  await expect(input).toHaveValue('keep this content');
  await expect(page.locator('.note-list__item')).toHaveCount(2);
  await transferMarkdown(page, 'export');
  await expect(page.locator('.error-banner')).toContainText('export failed');
  await expect(input).toHaveValue('keep this content');
});

test('Markdown import is available with no notes', async ({ page }) => {
  await fixture(page, 'empty-notes');
  await page.getByRole('button', { name: '笔记', exact: true }).click();
  await page.getByRole('button', { name: '导入/导出', exact: true }).click();
  await expect(page.getByRole('menuitem', { name: '导出 Markdown', exact: true })).toBeDisabled();
  await expect(page.getByRole('menuitem', { name: '导出 Word', exact: true })).toBeDisabled();
  await expect(page.getByRole('menuitem', { name: '导出 PDF', exact: true })).toBeDisabled();
  await page.getByRole('menuitem', { name: '导入 Markdown', exact: true }).click();
  await expect(page.locator('.note-list__item')).toHaveCount(1);
  await expect(page.getByRole('button', { name: '导入/导出', exact: true })).toBeVisible();
});

test('close waits for the Markdown import', async ({ page }) => {
  await fixture(page, 'markdown-delay');
  await page.getByRole('button', { name: '笔记', exact: true }).click();
  await transferMarkdown(page, 'import');
  await expect.poll(() => page.evaluate(() => Boolean(window.testState.releaseMarkdownImport))).toBe(true);
  await page.evaluate(() => window.testState.closeHandler?.());
  expect(await page.evaluate(() => window.testState.closed)).toBe(0);
  await page.evaluate(() => window.testState.releaseMarkdownImport?.());
  await expect.poll(() => page.evaluate(() => window.testState.closed)).toBe(1);
  expect(await page.evaluate(() => window.testState.notes.length)).toBe(3);
});

test('priority filters compose with views and tags and apply only to todos', async ({ page }, testInfo) => {
  await fixture(page, 'priorities');
  const trigger = page.getByRole('button', { name: '筛选', exact: true });
  await trigger.click();
  const menu = page.locator('.sidebar-filter-menu');
  const priorities = menu.getByRole('group', { name: '优先级', exact: true });
  const options = ['紧急且重要', '重要不紧急', '紧急不重要', '不紧急不重要'];
  for (const [index, name] of options.entries()) {
    const option = priorities.getByRole('menuitemradio', { name, exact: true });
    await option.click();
    await expect(option).toBeChecked();
    await expect(page.locator('.todo-row')).toHaveCount(1);
    await expect(page.locator('.todo-row')).toContainText(`优先级待办 ${index + 1}`);
    await expect(trigger.locator('.sidebar-filter-button__count')).toHaveText('1');
  }
  await priorities.getByRole('menuitemradio', { name: options[1], exact: true }).click();
  await menu.getByRole('menuitemradio', { name: '#工作', exact: true }).click();
  await expect(trigger.locator('.sidebar-filter-button__count')).toHaveText('2');
  const views = menu.getByRole('group', { name: '视图', exact: true });
  await views.getByRole('menuitemradio', { name: '已完成', exact: true }).click();
  await expect(page.locator('.todo-row')).toHaveCount(0);
  await expect(trigger.locator('.sidebar-filter-button__count')).toHaveText('3');
  await views.getByRole('menuitemradio', { name: '全部', exact: true }).click();
  await priorities.getByRole('menuitemradio', { name: '全部优先级', exact: true }).click();
  await expect(page.locator('.todo-row')).toHaveCount(3);
  await menu.getByRole('menuitem', { name: '清除筛选', exact: true }).click();
  await expect(page.locator('.todo-row')).toHaveCount(4);
  await expect(trigger).toHaveAttribute('aria-pressed', 'false');
  await priorities.getByRole('menuitemradio', { name: options[0], exact: true }).click();
  await page.screenshot({ path: testInfo.outputPath('priority-filter.png') });
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '笔记', exact: true }).click();
  await trigger.click();
  await expect(menu.getByRole('group', { name: '优先级', exact: true })).toHaveCount(0);
  await expect(trigger).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.note-list__item')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '待办', exact: true }).click();
  await expect(page.locator('.todo-row')).toHaveCount(1);
  await expect(trigger.locator('.sidebar-filter-button__count')).toHaveText('1');
});

test('editing subitems uses completion controls and removes each row directly', async ({ page }, testInfo) => {
  await fixture(page, 'subitems');
  await page.getByRole('button', { name: '编辑', exact: true }).click();
  for (let index = 0; index < 2; index += 1) {
    await page.locator('.subitem-toggle-button').nth(index).click();
    await expect(page.locator('.subitem-toggle-button').nth(index)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.sidebar__topbar')).toBeInViewport();
    expect(await page.locator('.shell').evaluate(node => node.scrollTop)).toBe(0);
    expect((await page.locator('.sidebar').boundingBox())?.y).toBe(0);
  }
  await page.locator('.subitem-toggle-button').last().press('Space');
  await expect(page.locator('.subitem-toggle-button').last()).toHaveAttribute('aria-pressed', 'false');
  expect(await page.locator('.shell').evaluate(node => node.scrollTop)).toBe(0);
  await expect(page.getByRole('button', { name: '删除选中', exact: true })).toHaveCount(0);
  await expect(page.locator('.subitems-list input[type="checkbox"]')).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('subitem-actions.png') });
  await page.locator('.subitem-row').first().getByRole('button', { name: '移除子待办' }).click();
  await expect(page.locator('.subitem-row')).toHaveCount(1);
  await expect(page.locator('.subitem-row')).toContainText('子项二');
  expect(await page.evaluate(() => window.testState.todos[0].subitems.map(s => s.id))).toEqual(['sub-1']);
});

test('completing subitems keeps the sidebar anchored', async ({ page }) => {
  await fixture(page, 'subitems');
  for (let index = 0; index < 2; index += 1) {
    await page.locator('.subitem-complete-button').nth(index).click();
    await expect(page.locator('.subitem-row.is-completed')).toHaveCount(index + 1);
    await expect(page.locator('.sidebar__topbar')).toBeInViewport();
    await expect(page.locator('.sidebar-trash-button')).toBeInViewport();
    expect(await page.locator('.shell').evaluate(node => node.scrollTop)).toBe(0);
    expect((await page.locator('.sidebar').boundingBox())?.y).toBe(0);
  }
});

test('remove is available only while editing and retains the row on failure', async ({ page }) => {
  await fixture(page, 'subitems');
  await expect(page.locator('.subitem-remove-button')).toHaveCount(0);
  await page.getByRole('button', { name: '编辑', exact: true }).click();
  await expect(page.locator('.subitem-remove-button')).toHaveCount(2);
  await page.evaluate(() => { window.testState.failSaves = true; });
  await page.locator('.subitem-remove-button').first().click();
  await expect(page.locator('.error-banner')).toBeVisible();
  await expect(page.locator('.subitem-row')).toHaveCount(2);
  await page.evaluate(() => { window.testState.failSaves = false; });
  await page.locator('.subitem-remove-button').first().click();
  await expect(page.locator('.subitem-row')).toHaveCount(1);
  await expect(page.locator('.subitem-row')).toContainText('子项二');
  expect(await page.evaluate(() => window.testState.todos[0].subitems[0].isCompleted)).toBe(false);
  await page.getByRole('button', { name: '预览', exact: true }).click();
  await expect(page.locator('.subitem-remove-button')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '预览', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.detail-toolbar .note-delete-button')).toHaveText('');
  await expect(page.locator('.detail-toolbar .note-delete-button')).toHaveAccessibleName('删除');
});

test('minus discards a pending subitem without saving it', async ({ page }) => {
  await fixture(page);
  await page.getByRole('button', { name: '编辑', exact: true }).click();
  for (const keyboard of [false, true]) {
    await page.getByRole('button', { name: '添加子待办', exact: true }).click();
    await page.locator('.subitem-input').fill('discard this child');
    if (keyboard) {
      await page.locator('.subitem-input').press('Tab');
      await expect(page.locator('.subitem-remove-button')).toBeFocused();
      await page.locator('.subitem-remove-button').press('Enter');
    } else {
      await page.locator('.subitem-remove-button').click();
    }
    await expect(page.locator('.subitem-row')).toHaveCount(0);
    expect(await page.evaluate(() => window.testState.todos[0].subitems)).toEqual([]);
  }
});

test('subitem focus and window resizing keep the workspace anchored', async ({ page }) => {
  await page.setViewportSize({ width: 1042, height: 678 });
  await fixture(page);
  await page.getByRole('button', { name: '编辑', exact: true }).click();
  await page.getByRole('button', { name: '添加子待办', exact: true }).click();
  await expect(page.locator('.subitem-input')).toBeFocused();
  await expect(page.locator('.subitem-input')).toHaveCSS('outline-style', 'none');
  const accent = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim());
  const focusColor = await page.evaluate((color) => {
    const probe = document.createElement('span');
    probe.style.color = color;
    document.body.append(probe);
    const result = getComputedStyle(probe).color;
    probe.remove();
    return result;
  }, accent);
  await expect(page.locator('.subitem-row.is-pending')).toHaveCSS('border-top-color', focusColor);
  for (const size of [{ width: 1042, height: 678 }, { width: 1080, height: 720 }, { width: 1360, height: 860 }]) {
    await page.setViewportSize(size);
    const sidebar = await page.locator('.sidebar').boundingBox();
    expect(sidebar?.y).toBe(0);
    expect(sidebar!.y + sidebar!.height).toBe(size.height);
    const panel = await page.locator('.detail-panel').boundingBox();
    expect(panel!.y).toBe(10);
    expect(panel!.y + panel!.height).toBe(size.height - 10);
  }
  await expect(page.locator('.sidebar__topbar')).toBeInViewport();
  await expect(page.locator('.sidebar-trash-button')).toBeInViewport();
});

test('rapid todo selection flushes the latest draft', async ({ page }) => {
  await fixture(page);
  await page.getByRole('button', { name: '编辑', exact: true }).click();
  await page.locator('.detail-textarea').fill('latest todo content');
  await page.locator('.todo-row').nth(1).click();
  await expect.poll(() => page.evaluate(() => window.testState.todos[0].detailMarkdown)).toBe('latest todo content');
  await page.locator('.todo-row').first().click();
  await expect(page.locator('.preview-content')).toContainText('latest todo content');
});

test('failed save keeps the draft and selection, retry can navigate', async ({ page }) => {
  await fixture(page, 'save-fail');
  await page.getByRole('button', { name: '编辑', exact: true }).click();
  await page.locator('.detail-textarea').fill('keep this draft');
  await page.locator('.todo-row').nth(1).click();
  await expect(page.locator('.detail-textarea')).toHaveValue('keep this draft');
  await expect(page.locator('.todo-row.is-active')).toContainText('待办 A');
  await page.evaluate(() => { window.testState.failSaves = false; });
  await page.locator('.todo-row').nth(1).click();
  await expect(page.locator('.todo-row.is-active')).toContainText('待办 B');
});

test('in-flight note save cannot override a revert or newer content', async ({ page }) => {
  await fixture(page, 'note-delay');
  const input = await editNote(page);
  await input.fill('older in-flight content');
  await page.waitForFunction(() => window.testState.releaseNote !== null);
  await input.fill('original note body');
  await page.evaluate(() => { window.testState.delayNote = true; });
  await page.evaluate(() => window.testState.releaseNote?.());
  await expect.poll(() => page.evaluate(() => window.testState.noteWrites.length)).toBe(2);
  await expect(input).toHaveValue('original note body');
  await page.evaluate(() => window.testState.releaseNote?.());
  await expect.poll(() => page.evaluate(() => window.testState.notes[0].contentMarkdown)).toBe('original note body');
  await input.fill('newest content');
  await expect.poll(() => page.evaluate(() => window.testState.notes[0].contentMarkdown)).toBe('newest content');
});

test('database conflict is explicit and same-id notes never auto-overwrite target', async ({ page }) => {
  await fixture(page);
  await editNote(page);
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.getByRole('button', { name: '选择目录', exact: true }).click();
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await page.locator('.settings-confirm-card').getByRole('button').filter({ hasText: '迁移现有数据' }).click();
  await expect(page.locator('.settings-modal [role="alert"]')).toContainText('目标目录已有数据库');
  await expect.poll(() => page.evaluate(() => window.testState.config.dbPath)).toBe('C:/source/todo.db');
  await page.locator('.settings-confirm-card').getByRole('button').filter({ hasText: '打开目标目录' }).click();
  await expect(page.locator('.note-preview')).toContainText('target database unique content');
  await page.waitForTimeout(850);
  expect(await page.evaluate(() => window.testState.noteWrites.length)).toBe(0);
});

test('an input event and an old response in the same turn retain the new text', async ({ page }) => {
  await fixture(page, 'note-delay');
  const input = await editNote(page);
  await input.fill('older content');
  await page.waitForFunction(() => window.testState.releaseNote !== null);
  await input.evaluate((element) => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(element, 'new content in same turn');
    element.dispatchEvent(new Event('input', { bubbles: true }));
    window.testState.releaseNote?.();
  });
  await expect(input).toHaveValue('new content in same turn');
  await expect.poll(() => page.evaluate(() => window.testState.notes[0].contentMarkdown)).toBe('new content in same turn');
});

test('closing during a database switch waits and never writes an old note to the new database', async ({ page }) => {
  await fixture(page, 'storage-delay');
  await editNote(page);
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.getByRole('button', { name: '选择目录', exact: true }).click();
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await page.locator('.settings-confirm-card').getByRole('button').filter({ hasText: '打开目标目录' }).click();
  await page.waitForFunction(() => window.testState.releaseStorage !== null);
  await page.evaluate(() => window.testState.closeHandler?.());
  expect(await page.evaluate(() => window.testState.closed)).toBe(0);
  await page.evaluate(() => window.testState.releaseStorage?.());
  await expect.poll(() => page.evaluate(() => window.testState.closed)).toBe(1);
  expect(await page.evaluate(() => window.testState.noteWrites.length)).toBe(0);
  expect(await page.evaluate(() => window.testState.notes[0].contentMarkdown)).toBe('target database unique content');
});

test('Chinese composition does not open a search result', async ({ page }) => {
  await fixture(page);
  await page.keyboard.press('Control+k');
  const search = page.locator('.global-search-field input');
  await search.fill('笔记');
  await expect(page.locator('.global-search-result')).toHaveCount(2);
  await search.dispatchEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true });
  await expect(page.locator('.global-search-dialog')).toBeVisible();
  await search.press('Enter');
  await expect(page.locator('.note-preview')).toBeVisible();
});

test('rescheduling delivers again without repeating a delivered timestamp', async ({ page }) => {
  await fixture(page, 'reminder');
  await expect.poll(() => page.evaluate(() => window.testState.notifications.length)).toBe(1);
  await page.getByRole('button', { name: '编辑', exact: true }).click();
  await page.getByRole('button', { name: '时间', exact: true }).click();
  await page.locator('input[type="datetime-local"]').fill('2001-01-01T12:00');
  await page.locator('.todo-schedule-dialog__apply').click();
  await expect.poll(() => page.evaluate(() => window.testState.notifications.length)).toBe(2);
  await page.evaluate(() => window.testState.reminderTick?.());
  expect(await page.evaluate(() => window.testState.notifications.length)).toBe(2);
});

test('permission and delivery failures do not consume reminders', async ({ page }) => {
  await fixture(page, 'permission');
  expect(await page.evaluate(() => window.testState.notifications.length)).toBe(0);
  await page.evaluate(() => { window.testState.notificationPermission = 'granted'; window.testState.notificationFails = true; window.testState.reminderTick?.(); });
  expect(await page.evaluate(() => window.testState.notifications.length)).toBe(0);
  await page.evaluate(() => { window.testState.notificationFails = false; window.testState.reminderTick?.(); });
  expect(await page.evaluate(() => window.testState.notifications.length)).toBe(1);
});

test('renamed note links keep identity even when an old-title duplicate exists', async ({ page }) => {
  await fixture(page, 'links');
  await page.getByRole('button', { name: '笔记', exact: true }).click();
  await page.getByRole('link', { name: 'Old [A]', exact: true }).click();
  await expect(page.locator('.note-title-input')).toHaveValue('Renamed');
  await expect(page.locator('.note-relations')).toContainText('笔记 A');
});

test('close waits for unsaved content; failed save keeps the application open', async ({ page }) => {
  await fixture(page, 'save-fail');
  const input = await editNote(page);
  await input.fill('save before closing');
  await page.evaluate(() => window.testState.closeHandler?.());
  await expect(page.locator('.save-hint')).toContainText('保存失败');
  expect(await page.evaluate(() => window.testState.closed)).toBe(0);
  await page.evaluate(() => { window.testState.failSaves = false; window.testState.closeHandler?.(); });
  await expect.poll(() => page.evaluate(() => window.testState.closed)).toBe(1);
  expect(await page.evaluate(() => window.testState.notes[0].contentMarkdown)).toBe('save before closing');
});

test('close flushes a pending subitem without requiring Enter', async ({ page }) => {
  await fixture(page);
  await page.getByRole('button', { name: '编辑', exact: true }).click();
  await page.getByRole('button', { name: '添加子待办', exact: true }).click();
  await page.locator('.subitem-input').fill('pending child');
  await page.evaluate(() => window.testState.closeHandler?.());
  await expect.poll(() => page.evaluate(() => window.testState.closed)).toBe(1);
  expect(await page.evaluate(() => window.testState.todos[0].subitems.map(s => s.content))).toEqual(['pending child']);
});

test('close drains an older write and the latest draft in order', async ({ page }) => {
  await fixture(page, 'note-delay');
  const input = await editNote(page);
  await input.fill('older queued content');
  await page.waitForFunction(() => window.testState.releaseNote !== null);
  await input.fill('final content before close');
  await page.evaluate(() => window.testState.closeHandler?.());
  expect(await page.evaluate(() => window.testState.closed)).toBe(0);
  await page.evaluate(() => window.testState.releaseNote?.());
  await expect.poll(() => page.evaluate(() => window.testState.closed)).toBe(1);
  expect(await page.evaluate(() => window.testState.notes[0].contentMarkdown)).toBe('final content before close');
});

test('save failure exposes a working retry action', async ({ page }) => {
  await fixture(page, 'save-fail');
  const input = await editNote(page);
  await input.fill('retry this content');
  const retry = page.getByRole('button', { name: '保存失败 · 重试', exact: true });
  await expect(retry).toBeVisible();
  await page.evaluate(() => { window.testState.failSaves = false; });
  await retry.click();
  await expect(page.locator('.save-hint')).toHaveText('已保存');
  expect(await page.evaluate(() => window.testState.notes[0].contentMarkdown)).toBe('retry this content');
});

test('deleting a note immediately refreshes the recycle bin', async ({ page }) => {
  await fixture(page);
  await page.getByRole('button', { name: '笔记', exact: true }).click();
  await page.getByRole('button', { name: '删除笔记', exact: true }).click();
  await page.getByRole('button', { name: '移入回收站', exact: true }).click();
  await page.locator('.sidebar-trash-button').click();
  await expect(page.locator('.trash-row')).toHaveCount(1);
  await expect(page.locator('.trash-row')).toContainText('笔记 A');
});

test('hidden related items are not counted or selected in relation dialogs', async ({ page }) => {
  await fixture(page, 'hidden-links');
  await page.getByRole('button', { name: '编辑', exact: true }).click();
  const noteLink = page.getByRole('button', { name: '关联笔记', exact: true });
  await expect(noteLink.locator('.todo-property-button__count')).toHaveCount(0);
  await noteLink.click();
  await expect(page.locator('.relation-picker__footer')).toContainText('已关联 0 项');
  await page.locator('.relation-picker__footer button').click();
  await page.getByRole('button', { name: '笔记', exact: true }).click();
  await page.getByRole('button', { name: '编辑', exact: true }).click();
  const todoLink = page.getByRole('button', { name: '关联待办', exact: true });
  await expect(todoLink.locator('.todo-property-button__count')).toHaveCount(0);
});

test('compact tags, centered caret and bottom-right count survive long note editing', async ({ page }) => {
  await fixture(page);
  const input = await editNote(page);
  const content = Array.from({ length: 60 }, (_, index) => `第 ${index + 1} 行：工作记录与计划。`).join('\n');
  await input.fill(content);
  await input.press('Control+End');
  await expect.poll(() => input.evaluate(el => {
    const editor = document.querySelector('.note-editor')!;
    const toolbar = document.querySelector<HTMLElement>('.note-toolbar')!;
    const lineHeight = parseFloat(getComputedStyle(el).lineHeight);
    const target = editor.getBoundingClientRect().top + toolbar.offsetHeight + (editor.clientHeight - toolbar.offsetHeight) / 2;
    return Math.abs(el.getBoundingClientRect().bottom - lineHeight / 2 - target);
  })).toBeLessThan(20);
  const count = page.locator('.note-character-count');
  await expect(count).toHaveText(`${content.length} 字符`);
  const box = await count.boundingBox();
  expect(Math.round(box!.x + box!.width)).toBe(1054);
  expect(Math.round(box!.y + box!.height)).toBe(764);
  await expect(page.locator('.note-paper__footer')).toHaveCount(0);
  await page.locator('.note-metadata-editor').getByRole('button', { name: '标签', exact: true }).click();
  const tag = page.getByRole('textbox', { name: '标签', exact: true });
  expect((await tag.boundingBox())!.width).toBeLessThan(210);
  await tag.fill('工作, 计划');
  await tag.press('Enter');
  await expect(page.locator('.note-metadata-editor .todo-tag')).toHaveCount(2);
});

test('dialogs have accessible names and return keyboard focus to their opener', async ({ page }) => {
  await fixture(page);
  const settings = page.getByRole('button', { name: '设置', exact: true });
  await settings.click();
  await expect(page.getByRole('dialog', { name: '设置', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(settings).toBeFocused();
  await editNote(page);
  const relation = page.getByRole('button', { name: '关联待办', exact: true });
  await relation.click();
  await expect(page.getByRole('dialog', { name: '关联待办', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(relation).toBeFocused();
});

test('language cards support whole-row selection and keyboard navigation', async ({ page }, testInfo) => {
  await fixture(page);
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.getByRole('button', { name: '语言', exact: true }).click();
  const chinese = page.getByRole('radio', { name: '简体中文', exact: true });
  const english = page.getByRole('radio', { name: 'English', exact: true });
  await expect(chinese).toBeChecked();
  await expect(english).not.toBeChecked();
  await english.getByText('English', { exact: true }).click();
  await expect(english).toBeChecked();
  await expect(page.getByRole('dialog', { name: 'Settings', exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.testState.config.language)).toBe('en-US');
  await expect(english).toBeEnabled();
  await english.focus();
  await page.keyboard.down('ArrowUp');
  await expect(chinese).toBeChecked();
  await page.keyboard.up('ArrowUp');
  await expect(chinese).toBeEnabled();
  await page.screenshot({ path: testInfo.outputPath('language-cards.png') });
});

test('drag and drop reorders groups and todos and moves todos across groups', async ({ page }) => {
  await fixture(page, 'reorder');
  const lifeGroup = page.locator('[data-group-id="group-life"] .group-row');
  const workGroup = page.locator('[data-group-id="group-work"] .group-row');
  await lifeGroup.dragTo(workGroup, { targetPosition: { x: 40, y: 4 } });
  await expect.poll(() => page.evaluate(() => window.testState.groups.map((g) => g.id))).toEqual(['default', 'group-life', 'group-work']);

  const todoB = page.locator('.todo-row[data-todo-id="todo-b"]');
  const todoA = page.locator('.todo-row[data-todo-id="todo-a"]');
  await todoB.dragTo(todoA, { targetPosition: { x: 40, y: 4 } });
  await expect.poll(() => page.evaluate(() => window.testState.todos.map((t) => t.id))).toEqual(['todo-b', 'todo-a']);

  await todoB.dragTo(workGroup);
  await expect.poll(() => page.evaluate(() => window.testState.todos.find((t) => t.id === 'todo-b')?.groupId)).toBe('group-work');
});

test('calendar board supports dragging a todo onto another date to reschedule', async ({ page }, testInfo) => {
  await page.clock.setFixedTime(new Date('2026-11-15T02:00:00Z'));
  await page.setViewportSize({ width: 1360, height: 860 });
  await fixture(page, 'desktop');
  await page.getByRole('button', { name: /日历看板/ }).click();
  const modal = page.locator('.calendar-modal');
  await expect(modal).toBeVisible();
  const largeBox = await modal.boundingBox();
  await page.setViewportSize({ width: 1080, height: 720 });
  const compactBox = await modal.boundingBox();
  expect(compactBox!.width).toBeLessThan(largeBox!.width);
  expect(compactBox!.height).toBeLessThan(largeBox!.height);
  expect(compactBox!.width).toBeLessThanOrEqual(1080 * 0.82);
  expect(compactBox!.height).toBeLessThanOrEqual(720 * 0.82);
  await page.screenshot({ path: testInfo.outputPath('calendar-compact-1080x720.png') });
  const agendaItem = page.locator('.calendar-agenda__item[data-todo-id="todo-a"]');
  const targetCell = page.locator('.calendar-cell--day[data-date-key="2026-11-18"]');
  await expect(agendaItem).toBeVisible();
  await agendaItem.dragTo(targetCell);
  await expect.poll(() => page.evaluate(() => window.testState.todos.find((t) => t.id === 'todo-a')?.dueDate)).toBe('2026-11-18');
  await expect(page.locator('.calendar-cell--day[data-date-key="2026-11-18"].is-selected')).toBeVisible();
});

test('workspace and mini-window shortcuts support Ctrl+Shift+M, Ctrl+Shift+P, Ctrl+N, and Ctrl+E', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-15T02:00:00Z'));
  await fixture(page, 'desktop');
  // Ctrl+E enters and exits todo editing
  await page.keyboard.press('Control+e');
  await expect(page.locator('.detail-textarea')).toBeVisible();
  await page.keyboard.press('Control+e');
  await expect(page.locator('.preview-content')).toBeVisible();

  // Ctrl+N creates a new todo in todo workspace
  await page.keyboard.press('Control+n');
  await expect(page.locator('.todo-row')).toHaveCount(3);
  await page.keyboard.press('Control+e');

  // Ctrl+Shift+M toggles mini-window mode; Ctrl+Shift+P pins; Ctrl+Shift+M exits
  await page.keyboard.press('Control+Shift+M');
  await expect(page.locator('.desktop-workspace')).toBeVisible();
  await page.keyboard.press('Control+Shift+P');
  await expect(page.getByRole('button', { name: '取消窗口置顶', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Control+e');
  await expect(page.locator('.desktop-todo-modal')).toBeVisible();
  await page.keyboard.press('Control+e');
  await expect(page.locator('.desktop-todo-modal')).toHaveCount(0);
  await page.keyboard.press('Control+Shift+M');
  await expect(page.locator('.sidebar')).toBeVisible();
});

test('reminder banner supports snooze and settings exposes tray minimize toggle with hide-to-tray flush', async ({ page }) => {
  await fixture(page, 'reminder');
  const card = page.locator('.reminder-card');
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: '5 分钟后', exact: true }).click();
  await expect(card).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.testState.snoozedReminders.length)).toBe(1);

  await page.getByRole('button', { name: '设置', exact: true }).click();
  await expect(page.locator('.settings-tab')).toHaveText(['常规', 'AI 助手', '快捷键', '关于']);
  await expect(page.locator('.settings-subnav__item')).toHaveText(['数据', '基础', '主题', '语言']);
  await page.locator('.settings-subnav').getByRole('button', { name: '基础', exact: true }).click();
  const traySwitch = page.getByRole('switch', { name: '关闭窗口时最小化到系统托盘', exact: true });
  await expect(traySwitch.locator('.settings-switch__thumb')).toBeVisible();
  await expect(traySwitch).toBeChecked();
  await traySwitch.click();
  await expect(traySwitch).not.toBeChecked();
  await expect.poll(() => page.evaluate(() => window.testState.config.minimizeToTray)).toBe(false);
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: '编辑', exact: true }).click();
  await page.locator('.detail-textarea').fill('flushed before hide to tray');
  await page.evaluate(() => window.testState.hideHandler?.());
  await expect.poll(() => page.evaluate(() => window.testState.hiddenToTray)).toBe(1);
  expect(await page.evaluate(() => window.testState.todos[0].detailMarkdown)).toBe('flushed before hide to tray');
});

test('manual update check in About tab downloads and flushes pending edits before installing', async ({ page }, testInfo) => {
  await fixture(page);
  // Startup must never automatically check for updates.
  expect(await page.evaluate(() => window.testState.updateChecks)).toBe(0);

  await page.getByRole('button', { name: '编辑', exact: true }).click();
  await page.locator('.detail-textarea').fill('save before update restart');

  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.getByRole('button', { name: '关于', exact: true }).click();
  await expect(page.locator('.settings-subnav')).toHaveCount(0);
  await expect(page.locator('.about-grid')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('settings-about.png') });
  await page.getByRole('button', { name: '检查新版本', exact: true }).click();

  await expect(page.getByText('发现新版本 v1.1.0')).toBeVisible();
  await expect(page.locator('.update-notes')).toContainText('新增手动检查更新');

  // First download fails -> shows error alert AND direct '重试下载' button without needing re-check.
  await page.evaluate(() => { window.testState.failUpdateDownload = true; });
  await page.getByRole('button', { name: '下载更新', exact: true }).click();
  await expect(page.locator('.update-panel__error')).toContainText('download update stalled');
  await expect(page.getByText('发现新版本 v1.1.0')).toBeVisible();
  await page.getByRole('button', { name: '重试下载', exact: true }).click();
  await expect(page.getByRole('button', { name: '重启并安装', exact: true })).toBeVisible();

  await page.getByRole('button', { name: '重启并安装', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.testState.updateInstalls)).toBe(1);
  expect(await page.evaluate(() => window.testState.todos[0].detailMarkdown)).toBe('save before update restart');
});

test('sidebar and mini-window show circular checkboxes, clear group progress, and per-todo progress rings', async ({ page }, testInfo) => {
  await page.clock.setFixedTime(new Date('2026-11-15T02:00:00Z'));
  await fixture(page, 'desktop');

  const groupProgress = page.locator('[data-group-id="default"] .group-row__progress-wrap');
  const todoARow = page.locator('.sidebar [data-todo-id="todo-a"]');
  const todoBRow = page.locator('.sidebar [data-todo-id="todo-b"]');

  // Priority vertical bar (::before) is removed on desktop todo rows.
  const beforeContent = await todoARow.evaluate((el) => window.getComputedStyle(el, '::before').content);
  expect(beforeContent).toBe('none');

  // Circular checkbox is placed at the very front, aligned on the same horizontal center as the group folder icon.
  const folderBox = await page.locator('[data-group-id="default"] .group-row__icon').boundingBox();
  const checkBox = await todoARow.locator('.check-circle').boundingBox();
  expect(folderBox && checkBox).toBeTruthy();
  const folderCenter = folderBox!.x + folderBox!.width / 2;
  const checkCenter = checkBox!.x + checkBox!.width / 2;
  expect(Math.abs(folderCenter - checkCenter)).toBeLessThanOrEqual(1);

  // Progress ring sits in the right meta cluster alongside the colored priority flag (unified blue).
  await expect(todoARow.locator('.todo-row__meta .todo-progress-ring')).toBeVisible();
  const flagColor = await todoARow.locator('.todo-row__priority').evaluate((el) => window.getComputedStyle(el).color);
  expect(flagColor).toBe('rgb(59, 130, 246)');

  // Initial state: todo-a has 2 incomplete subitems (0%), todo-b has no subitems and is incomplete (0%).
  await expect(groupProgress).toHaveAttribute('aria-valuenow', '0');
  await expect(groupProgress).not.toHaveClass(/is-complete/);
  await expect(todoARow.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
  await expect(todoBRow.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');

  // Complete 1 of 2 subitems on todo-a -> todo-a progress becomes 50%, group average becomes 25%.
  await page.getByRole('button', { name: '子项一', exact: true }).click();
  await expect(todoARow.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '50');
  await expect(todoARow.locator('.todo-row__badge')).toContainText('1/2');
  await expect(groupProgress).toHaveAttribute('aria-valuenow', '25');
  await expect(groupProgress).toHaveClass(/is-active/);

  // Complete todo-b (no subitems) -> todo-b becomes 100% hollow green ring, group becomes 75%.
  await todoBRow.locator('.check-circle').click();
  await expect(todoBRow.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
  await expect(todoBRow.getByRole('progressbar')).toHaveClass(/is-complete/);
  await expect(todoBRow.locator('.todo-progress-ring__fill')).toHaveCount(0);
  const completeRingStroke = await todoBRow.locator('.todo-progress-ring__arc').evaluate((el) => window.getComputedStyle(el).stroke);
  expect(completeRingStroke).toBe('rgb(34, 176, 107)');
  // Completed row divider stays at the bottom (never cuts across right-side icons at top: 50%).
  const completedAfterTop = await todoBRow.evaluate((el) => window.getComputedStyle(el, '::after').bottom);
  expect(completedAfterTop).toBe('0px');
  await expect(groupProgress).toHaveAttribute('aria-valuenow', '75');
  await page.screenshot({ path: testInfo.outputPath('sidebar-progress-partial.png') });

  // Complete the remaining subitem on todo-a -> todo-a becomes 100% green, group hits 100% green.
  await page.getByRole('button', { name: '子项二', exact: true }).click();
  await expect(todoARow.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
  await expect(todoARow.getByRole('progressbar')).toHaveClass(/is-complete/);
  await expect(groupProgress).toHaveAttribute('aria-valuenow', '100');
  await expect(groupProgress).toHaveClass(/is-complete/);
  await page.screenshot({ path: testInfo.outputPath('sidebar-progress-complete.png') });

  // Long unspaced title truncates with ellipsis and never pushes right-side meta icons out of the row.
  const longTitle = 'SuperLongUnspacedTodoTitle_超长待办名称测试用于验证单行省略且绝不挤压右侧进度与优先级图标';
  const quickEntry = page.getByRole('textbox', { name: '一键添加待办', exact: true });
  await quickEntry.fill(longTitle);
  await quickEntry.press('Enter');
  const longRow = page.locator('.sidebar .todo-row', { hasText: longTitle });
  await expect(longRow).toBeVisible();
  await expect(longRow.locator('.todo-row__content strong')).toHaveAttribute('title', longTitle);
  const longRowBox = await longRow.boundingBox();
  const longMetaBox = await longRow.locator('.todo-row__meta').boundingBox();
  expect(longRowBox && longMetaBox).toBeTruthy();
  expect(longMetaBox!.x + longMetaBox!.width).toBeLessThanOrEqual(longRowBox!.x + longRowBox!.width + 0.5);
  await page.screenshot({ path: testInfo.outputPath('sidebar-progress-long-title.png') });

  // Switch to mini-window mode: verify circular checkboxes and per-todo progress ring.
  await page.getByRole('button', { name: '小窗模式 日历与当天待办' }).click();
  await page.setViewportSize({ width: 420, height: 760 });
  await expect(page.locator('.desktop-workspace input[type="checkbox"]')).toHaveCount(0);
  const miniTodoA = page.locator('.desktop-workspace [data-todo-id="todo-a"]');
  const miniTodoARing = miniTodoA.locator('> .desktop-tree__row').getByRole('progressbar');
  const miniCheckbox = miniTodoA.getByRole('checkbox', { name: /待办 A/ });
  await expect(miniCheckbox).toHaveClass(/check-circle/);
  expect(await miniCheckbox.evaluate((el) => window.getComputedStyle(el).borderRadius)).toBe('50%');
  await expect(miniTodoARing).toHaveAttribute('aria-valuenow', '100');
  await expect(miniTodoARing).toHaveClass(/is-complete/);

  // Uncheck one subitem in mini-window -> todo-a progress ring drops to 50% active.
  await miniTodoA.getByRole('checkbox', { name: '标记未完成: 子项一', exact: true }).uncheck();
  await expect(miniTodoARing).toHaveAttribute('aria-valuenow', '50');
  await expect(miniTodoARing).toHaveClass(/is-active/);

  // Quick-add a long unspaced todo without subitems:
  // 1) no blank spacer before checkbox until subitems exist;
  // 2) title truncates with ellipsis + hover title, keeping right-side indicators/actions inside row.
  const miniLongTitle = 'MiniWindowSuperLongTitle_小窗超长待办标题验证单行省略不挤按钮';
  const miniQuick = page.getByRole('textbox', { name: '添加当天待办', exact: true });
  await miniQuick.fill(miniLongTitle);
  await miniQuick.press('Enter');
  const miniLongBranch = page.locator('.desktop-tree__branch', { hasText: miniLongTitle });
  await expect(miniLongBranch).toBeVisible();
  await expect(miniLongBranch.locator('.desktop-tree__spacer')).toHaveCount(0);
  await expect(miniLongBranch.locator('.desktop-tree__toggle')).toHaveCount(0);
  const miniLongTitleBtn = miniLongBranch.locator('.desktop-tree__title');
  await expect(miniLongTitleBtn).toHaveAttribute('title', miniLongTitle);
  const miniRowBox = await miniLongBranch.locator('.desktop-tree__row').boundingBox();
  const miniActionsBox = await miniLongBranch.locator('.desktop-tree__actions').boundingBox();
  expect(miniRowBox && miniActionsBox).toBeTruthy();
  expect(miniActionsBox!.x + miniActionsBox!.width).toBeLessThanOrEqual(miniRowBox!.x + miniRowBox!.width + 0.5);
  await page.screenshot({ path: testInfo.outputPath('mini-window-progress.png') });

  // Once a subitem is added to that todo via the '+' popover menu, the collapse/expand toggle appears.
  await miniLongBranch.getByRole('button', { name: '添加', exact: true }).click();
  await page.getByRole('menuitem', { name: /添加子待办/ }).click();
  await expect(miniLongBranch.locator('.desktop-tree__toggle')).toHaveCount(1);
});

test('work logs render reverse-chronological timeline with main/subitem scoping and live progress sync', async ({ page }, testInfo) => {
  await page.clock.setFixedTime(new Date('2026-11-15T06:30:00Z'));
  await fixture(page, 'desktop');

  // 1. Add a main-level work log on todo-a (which has 2 subitems).
  const addWorkLogBtn = page.getByRole('button', { name: '添加工作记录', exact: true });
  expect(await addWorkLogBtn.evaluate((el) => window.getComputedStyle(el).backgroundColor)).toBe('rgb(59, 130, 246)');
  await addWorkLogBtn.click();
  const modal = page.locator('.work-log-modal');
  await expect(modal).toBeVisible();
  const saveLogBtn = modal.getByRole('button', { name: '保存记录', exact: true });
  expect(await saveLogBtn.evaluate((el) => window.getComputedStyle(el).backgroundColor)).toBe('rgb(59, 130, 246)');
  await modal.getByLabel('本次工作内容', { exact: true }).fill('对齐需求范围与里程碑');
  await modal.getByLabel('备注（可选）', { exact: true }).fill('优先交付核心模块');
  await saveLogBtn.click();
  await expect(modal).toHaveCount(0);

  // 2. Add a subitem work log targeting 子项一 and adjust progress to 75%.
  await page.getByRole('button', { name: '添加工作记录', exact: true }).click();
  await expect(modal).toBeVisible();
  await modal.getByLabel('记录归属', { exact: true }).selectOption('sub-0');
  await modal.getByLabel('本次工作内容', { exact: true }).fill('完成接口鉴权改造与本地联调');
  await modal.getByLabel('备注（可选）', { exact: true }).fill('待补并发单测');
  await modal.getByRole('button', { name: '75%', exact: true }).click();
  await page.screenshot({ path: testInfo.outputPath('work-log-modal.png') });
  await modal.getByRole('button', { name: '保存记录', exact: true }).click();
  await expect(modal).toHaveCount(0);

  // Main todo timeline shows both logs in reverse-chronological order with source badges & linked subitem name.
  const mainSection = page.locator('.work-log-section');
  const timelineItems = mainSection.locator('.work-log-item');
  await expect(timelineItems).toHaveCount(2);
  await expect(timelineItems.nth(0)).toContainText('子待办');
  await expect(timelineItems.nth(0)).toContainText('子项一');
  await expect(timelineItems.nth(0)).toContainText('0% → 75%');
  await expect(timelineItems.nth(0)).toContainText('完成接口鉴权改造与本地联调');
  await expect(timelineItems.nth(1)).toContainText('主待办');
  await expect(timelineItems.nth(1)).toContainText('对齐需求范围与里程碑');

  // Composite main progress = round((75 + 0) / 2) = 38%.
  await expect(page.locator('.sidebar [data-todo-id="todo-a"]').getByRole('progressbar')).toHaveAttribute('aria-valuenow', '38');
  await page.screenshot({ path: testInfo.outputPath('work-log-main.png') });

  // Clicking a subitem's log button opens a dedicated modal showing ONLY that subitem's logs,
  // while the main todo detail pane continues showing all logs.
  await page.locator('.subitem-row', { hasText: '子项一' }).locator('.subitem-log-button').click();
  const subitemModal = page.locator('.subitem-work-log-modal');
  await expect(subitemModal).toBeVisible();
  await expect(subitemModal).toContainText('子项一');
  await expect(subitemModal.locator('.work-log-item')).toHaveCount(1);
  await expect(subitemModal.locator('.work-log-item').first()).toContainText('完成接口鉴权改造与本地联调');
  await expect(timelineItems).toHaveCount(2);
  await page.screenshot({ path: testInfo.outputPath('work-log-subitem.png') });

  // Close modal -> main todo timeline still shows both logs.
  await subitemModal.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(subitemModal).toHaveCount(0);
  await expect(timelineItems).toHaveCount(2);

  // Clicking the linked subitem pill in the main timeline also opens the same subitem modal.
  await timelineItems.nth(0).locator('.work-log-subitem-link').click();
  await expect(subitemModal).toBeVisible();
  await expect(subitemModal.locator('.work-log-item')).toHaveCount(1);
  await subitemModal.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(subitemModal).toHaveCount(0);

  // Edit & delete the top log (progress stays 75%).
  await timelineItems.first().getByRole('button', { name: '编辑', exact: true }).click();
  await modal.getByLabel('本次工作内容', { exact: true }).fill('完成接口鉴权改造（已修订）');
  await modal.getByRole('button', { name: '保存记录', exact: true }).click();
  await expect(timelineItems.first()).toContainText('完成接口鉴权改造（已修订）');

  await timelineItems.first().getByRole('button', { name: '删除', exact: true }).click();
  await expect(timelineItems).toHaveCount(1);
  await expect(page.locator('.sidebar [data-todo-id="todo-a"]').getByRole('progressbar')).toHaveAttribute('aria-valuenow', '38');
});

test('mini-window supports week/month calendar toggle, aligned subitem circles, add popover, and App detail sheet with work logs', async ({ page }, testInfo) => {
  await page.clock.setFixedTime(new Date('2026-11-15T06:30:00Z'));
  await fixture(page, 'desktop');

  await page.getByRole('button', { name: '小窗模式 日历与当天待办' }).click();
  await page.setViewportSize({ width: 380, height: 680 });
  await expect(page.locator('.desktop-workspace')).toBeVisible();

  // 1. Month view shows full month days (> 28); switching to Week view shows exactly 7 days.
  expect(await page.locator('.desktop-calendar__day').count()).toBeGreaterThanOrEqual(28);
  await page.locator('.desktop-calendar__view-switch').getByRole('button', { name: '周', exact: true }).click();
  await expect(page.locator('.desktop-calendar__day')).toHaveCount(7);
  await page.screenshot({ path: testInfo.outputPath('mini-week-view.png') });

  // Shift next week & back via week arrows, then switch back to Month view.
  await page.getByRole('button', { name: '下一周', exact: true }).click();
  await expect(page.locator('.desktop-calendar__day')).toHaveCount(7);
  await page.getByRole('button', { name: '上一周', exact: true }).click();
  await page.locator('.desktop-calendar__view-switch').getByRole('button', { name: '月', exact: true }).click();
  expect(await page.locator('.desktop-calendar__day').count()).toBeGreaterThanOrEqual(28);

  // 2. Subitem circular checkbox aligns horizontally with parent todo circular checkbox (never to its left).
  const todoABranch = page.locator('.desktop-workspace [data-todo-id="todo-a"]');
  const parentCheckBox = await todoABranch.locator('> .desktop-tree__row .desktop-check-circle').boundingBox();
  const childCheckBox = await todoABranch.locator('.desktop-tree__row--child .desktop-check-circle--child').first().boundingBox();
  expect(parentCheckBox && childCheckBox).toBeTruthy();
  const parentCenter = parentCheckBox!.x + parentCheckBox!.width / 2;
  const childCenter = childCheckBox!.x + childCheckBox!.width / 2;
  expect(Math.abs(parentCenter - childCenter)).toBeLessThanOrEqual(1);
  expect(childCheckBox!.x).toBeGreaterThanOrEqual(parentCheckBox!.x);

  // 3. Clicking '+' opens the popover menu with Add Subitem & Add Work Log.
  await todoABranch.getByRole('button', { name: '添加', exact: true }).click();
  const addMenu = page.locator('.desktop-add-popover');
  await expect(addMenu).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('mini-add-popover.png') });

  // Add a main todo work log via the '+' popover.
  await addMenu.getByRole('menuitem', { name: /添加工作记录/ }).click();
  const workLogSheet = page.locator('.work-log-modal--sheet');
  await expect(workLogSheet).toBeVisible();
  await expect(workLogSheet.locator('.desktop-sheet__handle')).toHaveCount(0);
  await workLogSheet.getByLabel('本次工作内容', { exact: true }).fill('小窗主待办阶段同步');
  await workLogSheet.getByLabel('备注（可选）', { exact: true }).fill('通过加号菜单快速录入');
  await workLogSheet.getByRole('button', { name: '保存记录', exact: true }).click();
  await expect(workLogSheet).toHaveCount(0);

  // Add a subitem work log directly from the subitem '+' trigger with EMPTY content, remark + 75% progress.
  await todoABranch.locator('[data-subitem-id="sub-0"]').getByRole('button', { name: '添加工作记录', exact: true }).click();
  await expect(workLogSheet).toBeVisible();
  await workLogSheet.getByLabel('备注（可选）', { exact: true }).fill('子待办最新备注：联调通过');
  await workLogSheet.getByRole('button', { name: '75%', exact: true }).click();
  await page.screenshot({ path: testInfo.outputPath('mini-worklog-sheet.png') });
  await workLogSheet.getByRole('button', { name: '保存记录', exact: true }).click();
  await expect(workLogSheet).toHaveCount(0);

  // Live progress sync & Style A remark display rules:
  // - todo-a HAS subitems -> main todo row does NOT display a remark even though it has a main log remark.
  // - sub-0 has a non-empty latest remark -> displayed beneath 子项一; sub-1 has none -> no remark rendered.
  await expect(todoABranch.locator('[data-subitem-id="sub-0"]').getByRole('progressbar')).toHaveAttribute('aria-valuenow', '75');
  await expect(todoABranch.locator('> .desktop-tree__row').getByRole('progressbar')).toHaveAttribute('aria-valuenow', '38');
  await expect(todoABranch.locator('> .desktop-tree__row .desktop-tree__remark')).toHaveCount(0);
  await expect(todoABranch.locator('[data-subitem-id="sub-0"] .desktop-tree__remark')).toHaveText('子待办最新备注：联调通过');
  await expect(todoABranch.locator('[data-subitem-id="sub-1"] .desktop-tree__remark')).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('mini-remarks-style-a.png') });

  // Adding a newer subitem log with EMPTY remark clears the remark line under sub-0;
  // then re-add with content + remark for downstream timeline assertions.
  await todoABranch.locator('[data-subitem-id="sub-0"]').getByRole('button', { name: '添加工作记录', exact: true }).click();
  await workLogSheet.getByRole('button', { name: '保存记录', exact: true }).click();
  await expect(workLogSheet).toHaveCount(0);
  await expect(todoABranch.locator('[data-subitem-id="sub-0"] .desktop-tree__remark')).toHaveCount(0);

  // Clean up the extra empty-remark log by switching to 2026-11-16 to verify solo todo (no subitems) shows its own latest remark.
  await page.getByRole('button', { name: /^2026年11月16日/ }).click();
  const todoBBranch = page.locator('.desktop-workspace [data-todo-id="todo-b"]');
  await expect(todoBBranch.locator('.desktop-tree__remark')).toHaveCount(0);
  await todoBBranch.getByRole('button', { name: '添加', exact: true }).click();
  await page.getByRole('menuitem', { name: /添加工作记录/ }).click();
  await workLogSheet.getByLabel('备注（可选）', { exact: true }).fill('独立待办最新备注展示');
  await workLogSheet.getByRole('button', { name: '50%', exact: true }).click();
  await workLogSheet.getByRole('button', { name: '保存记录', exact: true }).click();
  await expect(workLogSheet).toHaveCount(0);
  await expect(todoBBranch.locator('> .desktop-tree__row .desktop-tree__remark')).toHaveText('独立待办最新备注展示');
  await page.screenshot({ path: testInfo.outputPath('mini-solo-remark-style-a.png') });

  // Return to 2026-11-15 for detail sheet assertions.
  await page.getByRole('button', { name: /^2026年11月15日/ }).click();

  // 4. Clicking todo title opens the roomy detail modal (no mobile pull handle, not direct edit modal).
  await todoABranch.locator('> .desktop-tree__row .desktop-tree__title').click();
  const detailSheet = page.locator('.desktop-detail-sheet');
  await expect(detailSheet).toBeVisible();
  await expect(detailSheet.locator('.desktop-sheet__handle')).toHaveCount(0);
  await expect(page.locator('.desktop-todo-modal')).toHaveCount(0);
  await expect(detailSheet.locator('.desktop-timeline__item')).toHaveCount(3);
  await expect(detailSheet.locator('.desktop-timeline__item').nth(0)).toContainText('子待办');
  await expect(detailSheet.locator('.desktop-timeline__item').nth(0)).toContainText('子项一');
  await expect(detailSheet.locator('.desktop-timeline__item').nth(1)).toContainText('0% → 75%');
  await expect(detailSheet.locator('.desktop-timeline__item').nth(2)).toContainText('主待办');
  await page.screenshot({ path: testInfo.outputPath('mini-detail-main.png') });

  // Switch to '详情与子待办' tab.
  await detailSheet.getByRole('tab', { name: /详情与子待办/ }).click();
  await expect(detailSheet.locator('.desktop-detail-subitem-card')).toHaveCount(2);
  await page.screenshot({ path: testInfo.outputPath('mini-detail-info.png') });

  // Drill down into 子项一 -> shows ONLY sub-0's work logs and displays priority badge in top-left (no '返回主待办' button).
  await detailSheet.locator('.desktop-detail-subitem-card__main', { hasText: '子项一' }).click();
  await expect(detailSheet.getByRole('button', { name: '返回主待办', exact: true })).toHaveCount(0);
  await expect(detailSheet.locator('.desktop-detail-sheet__priority')).toBeVisible();
  await expect(detailSheet.getByRole('button', { name: '添加工作记录', exact: true })).toBeVisible();
  await expect(detailSheet.locator('.desktop-timeline__item')).toHaveCount(2);
  await expect(detailSheet.locator('.desktop-timeline__item').nth(1)).toContainText('子待办最新备注：联调通过');
  await page.screenshot({ path: testInfo.outputPath('mini-detail-subitem.png') });

  // Close subitem detail modal and inspect an empty subitem (子项二) -> empty hint has no directional "右上角" wording.
  await detailSheet.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(detailSheet).toHaveCount(0);

  await todoABranch.locator('[data-subitem-id="sub-1"] .desktop-tree__title').click();
  await expect(detailSheet).toBeVisible();
  await expect(detailSheet.locator('.desktop-detail-sheet__priority')).toBeVisible();
  await expect(detailSheet.locator('.desktop-detail-empty-box')).not.toContainText('右上角');
  await detailSheet.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(detailSheet).toHaveCount(0);

  // 5. Resizing mini-window wider fluidly expands the calendar grid and detail modal without clipping.
  const narrowCalBox = await page.locator('.desktop-calendar__inner').boundingBox();
  await page.setViewportSize({ width: 600, height: 740 });
  const wideCalBox = await page.locator('.desktop-calendar__inner').boundingBox();
  expect(narrowCalBox && wideCalBox).toBeTruthy();
  expect(wideCalBox!.width).toBeGreaterThan(narrowCalBox!.width + 150);
  expect(await page.evaluate(() => document.body.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('mini-resized-wide.png') });

  await todoABranch.locator('> .desktop-tree__row .desktop-tree__title').click();
  await expect(detailSheet).toBeVisible();
  const wideModalBox = await detailSheet.boundingBox();
  expect(wideModalBox!.width).toBeGreaterThan(500);
  await page.screenshot({ path: testInfo.outputPath('mini-detail-wide.png') });
  await detailSheet.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(detailSheet).toHaveCount(0);
});

test('AI settings supports multi-profile OpenAI config, zero-plaintext saved keys, probes, and preferences', async ({ page }) => {
  await fixture(page);
  await page.getByRole('button', { name: '设置', exact: true }).click();
  const modal = page.locator('.settings-modal');
  await expect(modal).toBeVisible();

  await modal.getByRole('button', { name: 'AI 助手', exact: true }).click();

  // Select DeepSeek preset and verify baseUrl, model, and live endpoint preview.
  await modal.getByRole('button', { name: 'DeepSeek', exact: true }).click();
  await expect(modal.locator('.ai-endpoint-preview code')).toHaveText('https://api.deepseek.com/v1/chat/completions');

  // Enter API key and save -> immediately transitions to encrypted locked view with zero plaintext.
  const secretKey = 'sk-live-secret-abcd1234';
  await modal.getByPlaceholder('sk-...').fill(secretKey);
  await modal.getByRole('button', { name: '保存配置', exact: true }).click();

  await expect(modal.locator('.ai-key-locked__badge')).toHaveText('已加密保存');
  await expect(modal.locator('.ai-key-locked__preview')).toHaveText('sk-••••1234');
  await expect(modal).not.toContainText(secretKey);
  expect(await modal.locator('input[type="password"], input[type="text"]').evaluateAll((els) => els.some((el) => (el as HTMLInputElement).value.includes('sk-live-secret')))).toBe(false);

  // Fetch models and pick deepseek-reasoner, then test connection.
  await modal.getByRole('button', { name: '拉取', exact: true }).click();
  await modal.locator('.ai-models-picker__item', { hasText: 'deepseek-reasoner' }).click();
  await modal.getByRole('button', { name: '测试连接', exact: true }).click();
  await expect(modal.locator('.ai-feedback--success')).toContainText('连接成功 · 延迟 320 ms · 模型 deepseek-reasoner');

  // Add a second profile (Local Ollama without API key) and set it as default.
  await modal.getByRole('button', { name: '新增模型配置', exact: true }).click();
  await modal.getByRole('button', { name: 'Ollama 本地', exact: true }).click();
  await modal.getByRole('button', { name: '保存配置', exact: true }).click();
  await expect(modal.locator('.ai-profile-nav')).toHaveCount(2);

  await modal.getByRole('button', { name: '设为默认', exact: true }).click();
  await expect(modal.locator('.ai-default-pill')).toHaveText('当前默认');

  // Toggle global AI assistant switch.
  const masterSwitch = modal.getByRole('switch', { name: '启用 AI 助手' });
  await masterSwitch.click();
  await expect(masterSwitch).toHaveAttribute('aria-checked', 'true');

  // Configure preferences & privacy.
  await modal.getByRole('button', { name: '助手偏好与隐私', exact: true }).click();
  const workLogSwitch = modal.getByRole('switch', { name: '发送工作记录上下文' });
  await workLogSwitch.click();
  await expect(workLogSwitch).toHaveAttribute('aria-checked', 'false');
  await modal.locator('.ai-textarea').fill('用简短条目回答');
  await modal.getByRole('button', { name: '保存偏好', exact: true }).click();
  await expect(modal.locator('.ai-inline-saved')).toHaveText('偏好已保存');
  expect(await page.evaluate(() => window.testState.ai.customPrompt)).toBe('用简短条目回答');
  expect(await page.evaluate(() => window.testState.ai.includeWorkLogs)).toBe(false);

  // Close settings -> sidebar now shows the single-line AI Assistant entry alongside Calendar & Mini Window.
  await modal.getByRole('button', { name: '关闭', exact: true }).click();
  await expect(modal).toHaveCount(0);

  const quickItems = page.locator('.sidebar-quick-item');
  await expect(quickItems).toHaveCount(3);
  await page.locator('.sidebar-quick-item--ai').click();

  // Right workspace switches directly to full AI Assistant pane (not a modal).
  const aiPane = page.locator('.ai-workspace');
  await expect(aiPane).toBeVisible();
  await expect(page.locator('.detail-panel')).toHaveCount(0);

  // Ask a question via quick prompt chip -> streams response and saves to Notes.
  await aiPane.locator('.ai-welcome__card', { hasText: '帮我总结本周的工作总结' }).click();
  await expect(aiPane.locator('.ai-msg__markdown')).toContainText('本周工作总结');
  await expect(aiPane.locator('.ai-msg__markdown')).toContainText('待办 A');
  await aiPane.getByRole('button', { name: '存为笔记', exact: true }).click();
  await expect(aiPane.getByRole('button', { name: '已存为笔记', exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.testState.notes.some((n) => n.contentMarkdown.includes('本周工作总结')))).toBe(true);

  // Clicking a todo in the sidebar returns the right workspace to TodoDetailPane; clicking AI Assistant restores chat history.
  await page.locator('[data-todo-id="todo-a"] .todo-row__main').click();
  await expect(aiPane).toHaveCount(0);
  await expect(page.locator('.detail-panel')).toBeVisible();
  await page.locator('.sidebar-quick-item--ai').click();
  await expect(aiPane.locator('.ai-msg__markdown')).toContainText('本周工作总结');
});

test('sidebar search button opens global search and settings switches Porcelain and Warm Paper themes', async ({ page }) => {
  await fixture(page);
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('porcelain');

  // Top-left magnifying glass button opens Global Search dialog.
  await page.locator('.sidebar__topbar').getByRole('button', { name: '全局搜索', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '全局搜索' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: '全局搜索' })).toHaveCount(0);

  // Switch theme in Settings -> General -> Theme.
  await page.getByRole('button', { name: '设置', exact: true }).click();
  const modal = page.locator('.settings-modal');
  await modal.locator('.settings-subnav').getByRole('button', { name: '主题', exact: true }).click();
  const paperRadio = modal.getByRole('radio', { name: /温润纸感/ });
  await paperRadio.click();
  await expect(paperRadio).toHaveAttribute('aria-checked', 'true');
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('paper');

  const porcelainRadio = modal.getByRole('radio', { name: /瓷釉极简/ });
  await porcelainRadio.click();
  await expect(porcelainRadio).toHaveAttribute('aria-checked', 'true');
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('porcelain');
});
