export interface TodoSubitem {
  id: string;
  todoId: string;
  content: string;
  isCompleted: boolean;
  progress?: number;
  createdAt: string;
  updatedAt: string;
}

export interface TodoWorkLog {
  id: string;
  todoId: string;
  subitemId: string;
  subitemTitle: string;
  content: string;
  remark: string;
  progressBefore: number | null;
  progressAfter: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateTodoWorkLogInput {
  todoId: string;
  subitemId: string;
  content: string;
  remark: string;
  updateProgress: boolean;
  progress: number;
}

export interface UpdateTodoWorkLogInput {
  todoId: string;
  id: string;
  content: string;
  remark: string;
}

export interface DeleteTodoWorkLogInput {
  todoId: string;
  id: string;
}

export interface TodoGroup {
  id: string;
  name: string;
  sortOrder?: number;
  isTrashed: boolean;
  trashedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Note {
  internalLinks: NoteLink[];
  id: string;
  title: string;
  contentMarkdown: string;
  tags: string[];
  todoIds: string[];
  isPinned: boolean;
  isFavorite: boolean;
  isArchived: boolean;
  isTrashed: boolean;
  trashedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NoteLink {
  label: string;
  noteId: string;
}

export interface ImportNoteMarkdownInput {
  databasePath: string;
}

export interface ExportNoteMarkdownInput {
  databasePath: string;
  id: string;
}

export interface ExportNoteDocumentInput extends ExportNoteMarkdownInput {
  format: 'docx' | 'pdf';
}

export interface ReminderEvent {
  todoId: string;
  title: string;
  summary: string;
  reminderAt: string;
  isOverdue: boolean;
  databasePath: string;
}

export interface UpdateCheckResult {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  releaseDate: string;
  notes: string;
  releaseUrl: string;
  assetName: string;
  assetSize: number;
  downloadUrl: string;
  sha256: string;
  canAutoInstall: boolean;
}

export interface UpdateProgress {
  downloaded: number;
  total: number;
  percent: number;
}

export interface Todo {
  id: string;
  groupId: string;
  title: string;
  summary: string;
  detailMarkdown: string;
  isCompleted: boolean;
  progress?: number;
  dueDate: string;
  priority: TodoPriority;
  reminderAt: string;
  sortOrder?: number;
  tags: string[];
  noteIds: string[];
  isFavorite: boolean;
  isArchived: boolean;
  isTrashed: boolean;
  trashedAt: string | null;
  subitems: TodoSubitem[];
  workLogs?: TodoWorkLog[];
  createdAt: string;
  updatedAt: string;
}

export type AIPresetId = 'deepseek' | 'openai' | 'qwen' | 'zhipu' | 'kimi' | 'ollama' | 'custom';

export interface AIProfile {
  id: string;
  name: string;
  preset: AIPresetId;
  baseUrl: string;
  model: string;
  temperature: number;
  timeoutSeconds: number;
  maxTokens: number;
  hasApiKey: boolean;
  apiKeyPreview: string;
}

export interface AIConfig {
  enabled: boolean;
  activeProfileId: string;
  profiles: AIProfile[];
  includeSubitems: boolean;
  includeWorkLogs: boolean;
  customPrompt: string;
}

export interface SaveAIProfileInput {
  id: string;
  name: string;
  preset: AIPresetId;
  baseUrl: string;
  model: string;
  apiKey: string;
  clearApiKey: boolean;
  temperature: number;
  timeoutSeconds: number;
  maxTokens: number;
  setAsActive: boolean;
}

export interface UpdateAIPreferencesInput {
  includeSubitems: boolean;
  includeWorkLogs: boolean;
  customPrompt: string;
}

export interface AIProbeInput {
  profileId: string;
  baseUrl: string;
  model: string;
  apiKey: string;
  clearApiKey: boolean;
  timeoutSeconds: number;
}

export interface AITestConnectionResult {
  ok: boolean;
  latencyMs: number;
  model: string;
  endpoint: string;
}

export interface AIChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AIChatInput {
  requestId: string;
  profileId: string;
  messages: AIChatMessage[];
}

export interface AIChatDeltaEvent {
  requestId: string;
  delta: string;
}

export interface AIChatResponse {
  content: string;
  model: string;
  canceled: boolean;
}

export interface AppConfig {
  desktopTransparency: number;
  minimizeToTray?: boolean;
  storageDir: string;
  dbPath: string;
  language: 'zh-CN' | 'en-US';
  theme?: 'porcelain' | 'paper';
}

export interface BootstrapResponse {
  appVersion?: string;
  appReleaseDate?: string;
  desktopTransparencySupported: boolean;
  traySupported?: boolean;
  globalHotkey?: string;
  config: AppConfig;
  ai?: AIConfig;
  groups: TodoGroup[];
  todos: Todo[];
  notes: Note[];
  trash: TrashData;
}

export interface TrashData {
  groups: TodoGroup[];
  todos: Todo[];
  notes: Note[];
}

export type TodoPriority = 'q1' | 'q2' | 'q3' | 'q4';

export interface TodoDraft {
  groupId: string;
  title: string;
  summary: string;
  detailMarkdown: string;
  isCompleted: boolean;
  dueDate: string;
  priority: TodoPriority;
  reminderAt: string;
  tags: string[];
  noteIds: string[];
  isFavorite: boolean;
  isArchived: boolean;
  subitems: TodoSubitem[];
}

export interface NoteDraft {
  title: string;
  contentMarkdown: string;
  tags: string[];
  todoIds: string[];
  isPinned: boolean;
  isFavorite: boolean;
  isArchived: boolean;
}

export interface TodoUpdateInput extends Omit<TodoDraft, 'isCompleted' | 'subitems'> {
  id: string;
  databasePath: string;
}

export interface NoteUpdateInput extends NoteDraft {
  id: string;
  databasePath: string;
}
