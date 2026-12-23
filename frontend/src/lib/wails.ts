import type {
  AIChatDeltaEvent,
  AIChatInput,
  AIChatResponse,
  AIConfig,
  AIProbeInput,
  AITestConnectionResult,
  BootstrapResponse,
  CreateTodoWorkLogInput,
  DeleteTodoWorkLogInput,
  ExportNoteDocumentInput,
  ExportNoteMarkdownInput,
  ImportNoteMarkdownInput,
  Note,
  NoteDraft,
  NoteUpdateInput,
  ReminderEvent,
  SaveAIProfileInput,
  Todo,
  TodoDraft,
  TodoGroup,
  TodoUpdateInput,
  UpdateAIPreferencesInput,
  UpdateCheckResult,
  UpdateProgress,
  UpdateTodoWorkLogInput,
} from '../types';

declare global {
  interface Window {
    runtime?: {
      EventsOnMultiple: (event: string, callback: (...args: unknown[]) => void, count: number) => () => void;
    };
    go?: {
      main?: {
        App?: {
          FrontendReady: () => Promise<void>;
          ConfirmClose: () => Promise<void>;
          ConfirmHideToTray?: () => Promise<void>;
          SetDesktopMode: (enabled: boolean) => Promise<void>;
          SetWindowAlwaysOnTop: (enabled: boolean) => Promise<void>;
          SetDesktopTransparency: (value: number) => Promise<void>;
          SaveDesktopTransparency: (value: number) => Promise<void>;
          GetBootstrap: () => Promise<BootstrapResponse>;
          ListGroups: () => Promise<TodoGroup[]>;
          UpdateGroup: (payload: { id: string; name: string }) => Promise<TodoGroup>;
          ReorderGroups?: (payload: { ids: string[] }) => Promise<TodoGroup[]>;
          DeleteGroup: (payload: { id: string; deleteTodos: boolean }) => Promise<BootstrapResponse>;
          ListTodos: () => Promise<Todo[]>;
          ListNotes: () => Promise<Note[]>;
          CreateNote: (payload: NoteDraft) => Promise<Note>;
          ImportNoteMarkdown: (payload: ImportNoteMarkdownInput) => Promise<Note | null>;
          ExportNoteMarkdown: (payload: ExportNoteMarkdownInput) => Promise<boolean>;
          ExportNoteDocument: (payload: ExportNoteDocumentInput) => Promise<boolean>;
          UpdateNote: (payload: NoteUpdateInput) => Promise<Note>;
          DeleteNote: (id: string) => Promise<void>;
          RestoreNote: (id: string) => Promise<BootstrapResponse>;
          PurgeNote: (id: string) => Promise<BootstrapResponse>;
          CreateGroup: (payload: { name: string }) => Promise<TodoGroup>;
          CreateTodo: (payload: Partial<TodoDraft>) => Promise<Todo>;
          UpdateTodo: (payload: TodoUpdateInput) => Promise<Todo>;
          ReorderTodos?: (payload: { groupId: string; ids: string[] }) => Promise<Todo[]>;
          SnoozeTodoReminder?: (payload: { databasePath: string; id: string; reminderAt: string }) => Promise<Todo>;
          GetPendingReminders?: () => Promise<ReminderEvent[]>;
          DismissReminder?: (todoId: string, reminderAt: string) => Promise<void>;
          DeleteTodo: (id: string) => Promise<void>;
          RestoreTodo: (id: string) => Promise<BootstrapResponse>;
          PurgeTodo: (id: string) => Promise<BootstrapResponse>;
          PurgeTrash: () => Promise<BootstrapResponse>;
          RestoreGroup: (id: string) => Promise<BootstrapResponse>;
          PurgeGroup: (id: string) => Promise<BootstrapResponse>;
          ToggleTodoCompleted: (id: string) => Promise<Todo>;
          CreateTodoSubitem: (payload: { todoId: string; content: string }) => Promise<Todo>;
          DeleteTodoSubitems: (payload: { todoId: string; ids: string[] }) => Promise<Todo>;
          ToggleTodoSubitemCompleted: (payload: { todoId: string; id: string }) => Promise<Todo>;
          UpdateTodoSubitem: (payload: { todoId: string; id: string; content: string }) => Promise<Todo>;
          CreateTodoWorkLog?: (payload: CreateTodoWorkLogInput) => Promise<Todo>;
          UpdateTodoWorkLog?: (payload: UpdateTodoWorkLogInput) => Promise<Todo>;
          DeleteTodoWorkLog?: (payload: DeleteTodoWorkLogInput) => Promise<Todo>;
          UpdateStorageDirectory: (path: string, copyData: boolean) => Promise<BootstrapResponse>;
          UpdateLanguage: (language: string) => Promise<BootstrapResponse>;
          UpdateTheme?: (theme: string) => Promise<BootstrapResponse>;
          UpdateMinimizeToTray?: (enabled: boolean) => Promise<BootstrapResponse>;
          SelectStorageDirectory: () => Promise<string>;
          CheckForUpdate?: () => Promise<UpdateCheckResult>;
          DownloadUpdate?: () => Promise<string>;
          CancelUpdateDownload?: () => Promise<void>;
          PrepareAndInstallUpdate?: () => Promise<void>;
          OpenReleaseURL?: (url: string) => Promise<void>;
          GetAIConfig?: () => Promise<AIConfig>;
          SetAIEnabled?: (enabled: boolean) => Promise<AIConfig>;
          UpdateAIPreferences?: (payload: UpdateAIPreferencesInput) => Promise<AIConfig>;
          SaveAIProfile?: (payload: SaveAIProfileInput) => Promise<AIConfig>;
          DeleteAIProfile?: (profileId: string) => Promise<AIConfig>;
          SetActiveAIProfile?: (profileId: string) => Promise<AIConfig>;
          FetchAIModels?: (payload: AIProbeInput) => Promise<string[]>;
          TestAIConnection?: (payload: AIProbeInput) => Promise<AITestConnectionResult>;
          SendAIChatMessage?: (payload: AIChatInput) => Promise<AIChatResponse>;
          CancelAIChat?: (requestId: string) => Promise<void>;
        };
      };
    };
  }
}

function appBinding() {
  const binding = window.go?.main?.App;
  if (!binding) {
    throw new Error('Wails runtime binding is unavailable. Please start with `wails dev` or `wails build`.');
  }
  return binding;
}

export const backend = {
  onCloseRequested: (callback: () => void) => {
    const binding = window.go?.main?.App;
    if (!window.runtime?.EventsOnMultiple || !binding?.FrontendReady) return () => {};
    const unsubscribe = window.runtime.EventsOnMultiple('app:close-requested', callback, -1);
    void binding.FrontendReady();
    return unsubscribe;
  },
  onHideRequested: (callback: () => void) => {
    if (!window.runtime?.EventsOnMultiple) return () => {};
    return window.runtime.EventsOnMultiple('app:hide-requested', callback, -1);
  },
  onReminderTriggered: (callback: (event: ReminderEvent) => void) => {
    if (!window.runtime?.EventsOnMultiple) return () => {};
    return window.runtime.EventsOnMultiple('app:reminder-triggered', (payload) => {
      if (payload && typeof payload === 'object') {
        callback(payload as ReminderEvent);
      }
    }, -1);
  },
  onUpdateProgress: (callback: (progress: UpdateProgress) => void) => {
    if (!window.runtime?.EventsOnMultiple) return () => {};
    return window.runtime.EventsOnMultiple('app:update-progress', (payload) => {
      if (payload && typeof payload === 'object') {
        callback(payload as UpdateProgress);
      }
    }, -1);
  },
  onAIChatDelta: (callback: (event: AIChatDeltaEvent) => void) => {
    if (!window.runtime?.EventsOnMultiple) return () => {};
    return window.runtime.EventsOnMultiple('app:ai-chat-delta', (payload) => {
      if (payload && typeof payload === 'object') {
        callback(payload as AIChatDeltaEvent);
      }
    }, -1);
  },
  confirmClose: () => appBinding().ConfirmClose(),
  confirmHideToTray: () => appBinding().ConfirmHideToTray?.() ?? Promise.resolve(),
  setDesktopMode: (enabled: boolean) => appBinding().SetDesktopMode(enabled),
  setWindowAlwaysOnTop: (enabled: boolean) => appBinding().SetWindowAlwaysOnTop(enabled),
  setDesktopTransparency: (value: number) => appBinding().SetDesktopTransparency(value),
  saveDesktopTransparency: (value: number) => appBinding().SaveDesktopTransparency(value),
  getBootstrap: () => appBinding().GetBootstrap(),
  listNotes: () => appBinding().ListNotes(),
  createNote: (payload: NoteDraft) => appBinding().CreateNote(payload),
  importNoteMarkdown: (payload: ImportNoteMarkdownInput) => appBinding().ImportNoteMarkdown(payload),
  exportNoteMarkdown: (payload: ExportNoteMarkdownInput) => appBinding().ExportNoteMarkdown(payload),
  exportNoteDocument: (payload: ExportNoteDocumentInput) => appBinding().ExportNoteDocument(payload),
  updateNote: (payload: NoteUpdateInput) => appBinding().UpdateNote(payload),
  deleteNote: (id: string) => appBinding().DeleteNote(id),
  restoreNote: (id: string) => appBinding().RestoreNote(id),
  purgeNote: (id: string) => appBinding().PurgeNote(id),
  updateGroup: (payload: { id: string; name: string }) => appBinding().UpdateGroup(payload),
  reorderGroups: (payload: { ids: string[] }) => appBinding().ReorderGroups?.(payload) ?? Promise.resolve([]),
  deleteGroup: (payload: { id: string; deleteTodos: boolean }) => appBinding().DeleteGroup(payload),
  createGroup: (payload: { name: string }) => appBinding().CreateGroup(payload),
  createTodo: (payload: Partial<TodoDraft>) => appBinding().CreateTodo(payload),
  updateTodo: (payload: TodoUpdateInput) => appBinding().UpdateTodo(payload),
  reorderTodos: (payload: { groupId: string; ids: string[] }) => appBinding().ReorderTodos?.(payload) ?? Promise.resolve([]),
  snoozeTodoReminder: (payload: { databasePath: string; id: string; reminderAt: string }) => {
    const binding = appBinding();
    if (binding.SnoozeTodoReminder) return binding.SnoozeTodoReminder(payload);
    return Promise.reject(new Error('snooze reminder unavailable'));
  },
  getPendingReminders: () => window.go?.main?.App?.GetPendingReminders?.() ?? Promise.resolve([]),
  dismissReminder: (todoId: string, reminderAt: string) => window.go?.main?.App?.DismissReminder?.(todoId, reminderAt) ?? Promise.resolve(),
  deleteTodo: (id: string) => appBinding().DeleteTodo(id),
  restoreTodo: (id: string) => appBinding().RestoreTodo(id),
  purgeTodo: (id: string) => appBinding().PurgeTodo(id),
  purgeTrash: () => appBinding().PurgeTrash(),
  restoreGroup: (id: string) => appBinding().RestoreGroup(id),
  purgeGroup: (id: string) => appBinding().PurgeGroup(id),
  toggleCompleted: (id: string) => appBinding().ToggleTodoCompleted(id),
  createSubitem: (payload: { todoId: string; content: string }) => appBinding().CreateTodoSubitem(payload),
  deleteSubitems: (payload: { todoId: string; ids: string[] }) => appBinding().DeleteTodoSubitems(payload),
  toggleSubitemCompleted: (payload: { todoId: string; id: string }) => appBinding().ToggleTodoSubitemCompleted(payload),
  updateSubitem: (payload: { todoId: string; id: string; content: string }) => appBinding().UpdateTodoSubitem(payload),
  createTodoWorkLog: (payload: CreateTodoWorkLogInput) => {
    const binding = appBinding();
    if (binding.CreateTodoWorkLog) return binding.CreateTodoWorkLog(payload);
    return Promise.reject(new Error('work log unavailable'));
  },
  updateTodoWorkLog: (payload: UpdateTodoWorkLogInput) => {
    const binding = appBinding();
    if (binding.UpdateTodoWorkLog) return binding.UpdateTodoWorkLog(payload);
    return Promise.reject(new Error('work log unavailable'));
  },
  deleteTodoWorkLog: (payload: DeleteTodoWorkLogInput) => {
    const binding = appBinding();
    if (binding.DeleteTodoWorkLog) return binding.DeleteTodoWorkLog(payload);
    return Promise.reject(new Error('work log unavailable'));
  },
  updateStorageDirectory: (path: string, copyData: boolean) => appBinding().UpdateStorageDirectory(path, copyData),
  updateLanguage: (language: string) => appBinding().UpdateLanguage(language),
  updateTheme: (theme: string) => appBinding().UpdateTheme?.(theme) ?? appBinding().GetBootstrap(),
  updateMinimizeToTray: (enabled: boolean) => appBinding().UpdateMinimizeToTray?.(enabled) ?? appBinding().GetBootstrap(),
  selectStorageDirectory: () => appBinding().SelectStorageDirectory(),
  checkForUpdate: () => {
    const binding = appBinding();
    if (binding.CheckForUpdate) return binding.CheckForUpdate();
    return Promise.reject(new Error('update check unavailable'));
  },
  downloadUpdate: () => {
    const binding = appBinding();
    if (binding.DownloadUpdate) return binding.DownloadUpdate();
    return Promise.reject(new Error('update download unavailable'));
  },
  cancelUpdateDownload: () => window.go?.main?.App?.CancelUpdateDownload?.() ?? Promise.resolve(),
  prepareAndInstallUpdate: () => {
    const binding = appBinding();
    if (binding.PrepareAndInstallUpdate) return binding.PrepareAndInstallUpdate();
    return Promise.reject(new Error('update install unavailable'));
  },
  openReleaseURL: (url: string) => appBinding().OpenReleaseURL?.(url) ?? Promise.resolve(),
  getAIConfig: () => {
    const binding = appBinding();
    if (binding.GetAIConfig) return binding.GetAIConfig();
    return Promise.reject(new Error('ai settings unavailable'));
  },
  setAIEnabled: (enabled: boolean) => {
    const binding = appBinding();
    if (binding.SetAIEnabled) return binding.SetAIEnabled(enabled);
    return Promise.reject(new Error('ai settings unavailable'));
  },
  updateAIPreferences: (payload: UpdateAIPreferencesInput) => {
    const binding = appBinding();
    if (binding.UpdateAIPreferences) return binding.UpdateAIPreferences(payload);
    return Promise.reject(new Error('ai settings unavailable'));
  },
  saveAIProfile: (payload: SaveAIProfileInput) => {
    const binding = appBinding();
    if (binding.SaveAIProfile) return binding.SaveAIProfile(payload);
    return Promise.reject(new Error('ai settings unavailable'));
  },
  deleteAIProfile: (profileId: string) => {
    const binding = appBinding();
    if (binding.DeleteAIProfile) return binding.DeleteAIProfile(profileId);
    return Promise.reject(new Error('ai settings unavailable'));
  },
  setActiveAIProfile: (profileId: string) => {
    const binding = appBinding();
    if (binding.SetActiveAIProfile) return binding.SetActiveAIProfile(profileId);
    return Promise.reject(new Error('ai settings unavailable'));
  },
  fetchAIModels: (payload: AIProbeInput) => {
    const binding = appBinding();
    if (binding.FetchAIModels) return binding.FetchAIModels(payload);
    return Promise.reject(new Error('ai model fetch unavailable'));
  },
  testAIConnection: (payload: AIProbeInput) => {
    const binding = appBinding();
    if (binding.TestAIConnection) return binding.TestAIConnection(payload);
    return Promise.reject(new Error('ai connection test unavailable'));
  },
  sendAIChatMessage: (payload: AIChatInput) => {
    const binding = appBinding();
    if (binding.SendAIChatMessage) return binding.SendAIChatMessage(payload);
    return Promise.reject(new Error('ai chat unavailable'));
  },
  cancelAIChat: (requestId: string) => window.go?.main?.App?.CancelAIChat?.(requestId) ?? Promise.resolve(),
};
