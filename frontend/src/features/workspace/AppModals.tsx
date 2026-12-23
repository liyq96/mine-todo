import { IconX } from '@tabler/icons-react';
import type { AppTheme, CalendarView, Locale, SettingsTab } from '../../appTypes';
import { APP_INFO, messages } from '../../appMessages';
import type { UpdateStatus } from '../../hooks/useAppUpdater';
import type { WorkspaceSearchResult } from '../../lib/productivity';
import { parseDateKey, startOfDay, startOfMonth } from '../../lib/date';
import type {
  AppConfig,
  CreateTodoWorkLogInput,
  Note,
  ReminderEvent,
  Todo,
  TodoGroup,
  TodoSubitem,
  TodoWorkLog,
  TrashData,
  UpdateCheckResult,
  UpdateProgress,
  UpdateTodoWorkLogInput,
} from '../../types';
import { CalendarModal } from '../calendar/CalendarModal';
import { DueDatePickerModal } from '../calendar/DueDatePickerModal';
import { DesktopSettingsModal } from '../desktop/DesktopSettingsModal';
import { DesktopTodoDetailSheet } from '../desktop/DesktopTodoDetailSheet';
import { DesktopTodoModal } from '../desktop/DesktopTodoModal';
import type { DesktopTodoModalDraft } from '../desktop/DesktopTodoModal';
import { ReminderBanner } from '../reminders/ReminderBanner';
import { GlobalSearchDialog } from '../search/GlobalSearchDialog';
import { SettingsModal } from '../settings/SettingsModal';
import type { AISettingsControllerProps } from '../settings/AISettingsSection';
import { DeleteGroupConfirm } from '../todos/DeleteGroupConfirm';
import { DeleteTodoConfirm } from '../todos/DeleteTodoConfirm';
import { TodoWorkLogModal } from '../todos/TodoWorkLogModal';
import { TrashModal } from '../trash/TrashModal';

export type TrashKind = 'group' | 'todo' | 'note';

type AppCopy = (typeof messages)[Locale];

type AppModalsProps = {
  copy: AppCopy;
  locale: Locale;
  theme: AppTheme;
  errorMessage: string;
  saving: boolean;
  isDeletingTodo: boolean;
  config: AppConfig | null;
  appVersion: string;
  appReleaseDate: string;
  traySupported: boolean;
  updater: {
    status: UpdateStatus;
    result: UpdateCheckResult | null;
    progress: UpdateProgress;
    error: string;
    onCheck: () => void;
    onDownload: () => void;
    onCancelDownload: () => void;
    onInstall: () => void;
    onOpenReleasePage: () => void;
  };
  aiSettings: AISettingsControllerProps;
  desktopTransparencySupported: boolean;
  isDesktopMode: boolean;
  desktopTodoModal: {
    isOpen: boolean;
    mode: 'create' | 'edit';
    draft: DesktopTodoModalDraft;
    onChange: (next: DesktopTodoModalDraft) => void;
    onSubmit: () => void;
    onClose: () => void;
  };
  desktopDetailSheet: {
    isOpen: boolean;
    todo: Todo | null;
    subitemId: string | null;
    onClose: () => void;
    onSelectSubitem: (subitemId: string | null) => void;
    onEditTodo: (todo: Todo) => void;
    onToggleTodo: (todo: Todo) => void;
    onToggleSubitem: (subitem: TodoSubitem) => void;
    onRenameSubitem: (todo: Todo, subitem: TodoSubitem, nextContent: string) => Promise<boolean>;
    onAddSubitem: (todo: Todo) => void;
    onAddWorkLog: (todo: Todo, subitemId: string) => void;
    onEditWorkLog: (todo: Todo, log: TodoWorkLog) => void;
    onDeleteWorkLog: (todoId: string, logId: string) => Promise<boolean>;
  };
  desktopWorkLogModal: {
    isOpen: boolean;
    todo: Todo | null;
    subitemId: string;
    editingLog: TodoWorkLog | null;
    onClose: () => void;
    onCreate: (input: CreateTodoWorkLogInput) => Promise<boolean>;
    onUpdate: (input: UpdateTodoWorkLogInput) => Promise<boolean>;
  };
  todos: Todo[];
  notes: Note[];
  trash: TrashData;
  transparency: {
    isOpen: boolean;
    value: number;
    saving: boolean;
    error: string;
    changeValue: (value: number) => void;
    close: () => Promise<void>;
    flush: () => Promise<boolean>;
  };
  isGlobalSearchOpen: boolean;
  onCloseGlobalSearch: () => void;
  onOpenGlobalSearchResult: (result: WorkspaceSearchResult) => void;
  settings: {
    isOpen: boolean;
    tab: SettingsTab;
    storageInput: string;
    isDirectoryConfirmOpen: boolean;
    onClose: () => void;
    onTabChange: (tab: SettingsTab) => void;
    onBrowseStorageDir: () => void;
    onRequestStorageDirChange: () => void;
    onChangeLanguage: (language: Locale) => void;
    onChangeTheme: (theme: AppTheme) => void;
    onToggleMinimizeToTray: (enabled: boolean) => void;
    onCloseDirectoryConfirm: () => void;
    onConfirmStorageDir: (mode: 'copy' | 'fresh') => void;
  };
  isDeleteConfirmOpen: boolean;
  onCloseDeleteTodo: () => void;
  onConfirmDeleteTodo: () => void;
  isDeleteNoteConfirmOpen: boolean;
  onCloseDeleteNote: () => void;
  onConfirmDeleteNote: () => void;
  groupPendingDelete: TodoGroup | null;
  deleteGroupTodos: boolean;
  onDeleteGroupTodosChange: (checked: boolean) => void;
  onCloseDeleteGroup: () => void;
  onConfirmDeleteGroup: () => void;
  isTrashOpen: boolean;
  isEmptyingTrash: boolean;
  emptyTrashError: string;
  onCloseTrash: () => void;
  onRestoreTrash: (kind: TrashKind, id: string) => void;
  onPurgeTrash: (kind: TrashKind, id: string) => void;
  onEmptyTrash: () => Promise<boolean>;
  undoTrash: { kind: TrashKind; id: string } | null;
  onDismissUndo: () => void;
  reminders: ReminderEvent[];
  onOpenReminderTodo: (todoId: string) => void;
  onSnoozeReminder: (reminder: ReminderEvent, minutes: number) => void;
  onCompleteReminder: (reminder: ReminderEvent) => void;
  onDismissReminder: (reminder: ReminderEvent) => void;
  dueDatePicker: {
    isOpen: boolean;
    cursor: Date;
    weekdayLabels: string[];
    cells: Array<{ key: string; value?: string; dayNumber?: number; isBlank: boolean; isSelected?: boolean; isToday?: boolean }>;
    onClose: () => void;
    onCursorChange: (next: Date) => void;
    onPickDate: (value: string) => void;
  };
  calendar: {
    isOpen: boolean;
    view: CalendarView;
    periodLabel: string;
    weekdayLabels: string[];
    selectedDateTitle: string;
    selectedDateTodos: Todo[];
    cells: Array<{ key: string; dayNumber?: number; isBlank: boolean; isOutsideMonth?: boolean; isToday?: boolean; isSelected?: boolean; badgeCount?: number; hasPending?: boolean; todos?: Todo[] }>;
    onClose: () => void;
    onViewChange: (view: CalendarView) => void;
    onShift: (offset: number) => void;
    onToday: () => void;
    onSelectDate: (date: Date) => void;
    onOpenTodo: (todo: Todo) => void;
    onRescheduleTodo: (todoId: string, targetDateKey: string) => void;
  };
};

export function AppModals({
  copy,
  locale,
  theme,
  errorMessage,
  saving,
  isDeletingTodo,
  config,
  appVersion,
  appReleaseDate,
  traySupported,
  updater,
  aiSettings,
  desktopTransparencySupported,
  isDesktopMode,
  desktopTodoModal,
  desktopDetailSheet,
  desktopWorkLogModal,
  todos,
  notes,
  trash,
  transparency,
  isGlobalSearchOpen,
  onCloseGlobalSearch,
  onOpenGlobalSearchResult,
  settings,
  isDeleteConfirmOpen,
  onCloseDeleteTodo,
  onConfirmDeleteTodo,
  isDeleteNoteConfirmOpen,
  onCloseDeleteNote,
  onConfirmDeleteNote,
  groupPendingDelete,
  deleteGroupTodos,
  onDeleteGroupTodosChange,
  onCloseDeleteGroup,
  onConfirmDeleteGroup,
  isTrashOpen,
  isEmptyingTrash,
  emptyTrashError,
  onCloseTrash,
  onRestoreTrash,
  onPurgeTrash,
  onEmptyTrash,
  undoTrash,
  onDismissUndo,
  reminders,
  onOpenReminderTodo,
  onSnoozeReminder,
  onCompleteReminder,
  onDismissReminder,
  dueDatePicker,
  calendar,
}: AppModalsProps) {
  return (
    <>
      <DesktopSettingsModal
        isOpen={isDesktopMode && transparency.isOpen}
        value={transparency.value}
        supported={desktopTransparencySupported}
        saving={transparency.saving}
        error={transparency.error}
        copy={{
          title: copy.desktop.settingsTitle, close: copy.close,
          transparency: copy.desktop.transparency, hint: copy.desktop.transparencyHint,
          opaque: copy.desktop.opaque, transparent: copy.desktop.transparent,
          unsupported: copy.desktop.transparencyUnsupported,
          saving: copy.saveStatus.saving, retry: copy.retrySave,
        }}
        onChange={transparency.changeValue}
        onClose={() => void transparency.close()}
        onRetry={() => void transparency.flush()}
      />

      <DesktopTodoDetailSheet
        isOpen={isDesktopMode && desktopDetailSheet.isOpen}
        todo={desktopDetailSheet.todo}
        subitemId={desktopDetailSheet.subitemId}
        saving={saving}
        locale={locale}
        copy={{
          close: copy.close,
          edit: copy.edit,
          cancel: copy.cancel,
          save: copy.saveDirectory,
          complete: copy.desktop.complete,
          uncomplete: copy.desktop.uncomplete,
          addSubitem: copy.addSubitem,
          subitemPlaceholder: copy.subitemPlaceholder,
          emptySubitems: copy.emptySubitems,
          dueDateNone: copy.dueDateNone,
          priorityLabel: copy.productivity.priorityLabel,
          priorities: copy.productivity.priorities,
          detailTabLogs: copy.desktop.detailTabLogs,
          detailTabInfo: copy.desktop.detailTabInfo,
          detailDescriptionTitle: copy.desktop.detailDescriptionTitle,
          detailEmptyDescription: copy.desktop.detailEmptyDescription,
          detailSubitemsHint: copy.desktop.detailSubitemsHint,
          subitemParentPrefix: copy.desktop.subitemParentPrefix,
          subitemProgressLabel: copy.desktop.subitemProgressLabel,
          mainProgressLabel: copy.desktop.mainProgressLabel,
          compositeProgressLabel: copy.desktop.compositeProgressLabel,
          subitemLogCount: copy.desktop.subitemLogCount,
          subitemOnlyLogsTitle: copy.desktop.subitemOnlyLogsTitle,
          addSubitemWorkLogButton: copy.desktop.addSubitemWorkLogButton,
          subitemQuickAdd: copy.desktop.subitemQuickAdd,
          editSubitemTitle: copy.desktop.editSubitemTitle,
          workLog: copy.workLog,
        }}
        onClose={desktopDetailSheet.onClose}
        onSelectSubitem={desktopDetailSheet.onSelectSubitem}
        onEditTodo={desktopDetailSheet.onEditTodo}
        onToggleTodo={desktopDetailSheet.onToggleTodo}
        onToggleSubitem={desktopDetailSheet.onToggleSubitem}
        onRenameSubitem={desktopDetailSheet.onRenameSubitem}
        onAddSubitem={desktopDetailSheet.onAddSubitem}
        onAddWorkLog={desktopDetailSheet.onAddWorkLog}
        onEditWorkLog={desktopDetailSheet.onEditWorkLog}
        onDeleteWorkLog={desktopDetailSheet.onDeleteWorkLog}
      />

      <DesktopTodoModal
        isOpen={desktopTodoModal.isOpen}
        mode={desktopTodoModal.mode}
        draft={desktopTodoModal.draft}
        saving={saving}
        error={errorMessage}
        copy={{
          createTitle: copy.newTodoTitle,
          editTitle: copy.edit,
          close: copy.close,
          titleLabel: copy.titlePlaceholder,
          titlePlaceholder: copy.titlePlaceholder,
          summaryLabel: copy.desktop.summaryLabel,
          summaryPlaceholder: copy.summaryPlaceholder,
          dateLabel: copy.dueDateLabel,
          reminderLabel: copy.productivity.reminderLabel,
          clearReminder: copy.clearDate,
          priorityLabel: copy.productivity.priorityLabel,
          priorities: copy.productivity.priorities,
          contentLabel: copy.desktop.contentLabel,
          contentPlaceholder: copy.todoContentPlaceholder,
          save: copy.saveDirectory,
          cancel: copy.cancel,
        }}
        onChange={desktopTodoModal.onChange}
        onSubmit={desktopTodoModal.onSubmit}
        onClose={desktopTodoModal.onClose}
      />

      {desktopWorkLogModal.todo ? (
        <TodoWorkLogModal
          isOpen={isDesktopMode && desktopWorkLogModal.isOpen}
          todo={desktopWorkLogModal.todo}
          initialSubitemId={desktopWorkLogModal.subitemId}
          editingLog={desktopWorkLogModal.editingLog}
          saving={saving}
          variant="sheet"
          copy={copy.workLog.modal}
          onClose={desktopWorkLogModal.onClose}
          onCreate={desktopWorkLogModal.onCreate}
          onUpdate={desktopWorkLogModal.onUpdate}
        />
      ) : null}

      <GlobalSearchDialog
        isOpen={isGlobalSearchOpen}
        todos={todos}
        notes={notes}
        copy={{
          ...copy.productivity.globalSearch,
          untitledTodo: copy.untitledTodo,
          untitledNote: copy.untitledNote,
          emptyTodoPreview: copy.noSummary,
          emptyNotePreview: copy.emptyNotePreview,
        }}
        onClose={onCloseGlobalSearch}
        onOpenResult={onOpenGlobalSearchResult}
      />

      <SettingsModal
        error={errorMessage}
        isOpen={settings.isOpen}
        copy={{
          settingsTitle: copy.settingsTitle,
          close: copy.close,
          tabs: copy.tabs,
          generalTitle: copy.generalTitle,
          generalDescription: copy.generalDescription,
          generalDataSection: copy.generalDataSection,
          generalBasicSection: copy.generalBasicSection,
          dataTitle: copy.dataTitle,
          dataDescription: copy.dataDescription,
          directoryLabel: copy.directoryLabel,
          chooseDirectory: copy.chooseDirectory,
          minimizeToTrayTitle: copy.minimizeToTrayTitle,
          minimizeToTrayDescription: copy.minimizeToTrayDescription,
          cancel: copy.cancel,
          saveDirectory: copy.saveDirectory,
          languageTitle: copy.languageTitle,
          languageDescription: copy.languageDescription,
          languageLabel: copy.languageLabel,
          themeTitle: copy.themeTitle,
          themeDescription: copy.themeDescription,
          themeOptions: copy.themeOptions,
          shortcutsTitle: copy.shortcutsTitle,
          shortcutsDescription: copy.shortcutsDescription,
          shortcutGroups: copy.shortcutGroups,
          aboutTitle: copy.aboutTitle,
          aboutDescription: copy.aboutDescription,
          projectName: copy.projectName,
          version: copy.version,
          releaseDate: copy.releaseDate,
          update: copy.update,
          ai: copy.aiSettings,
          loading: copy.loading,
          switchDirectoryTitle: copy.switchDirectoryTitle,
          switchDirectoryDescription: copy.switchDirectoryDescription,
          switchDirectoryCopy: copy.switchDirectoryCopy,
          switchDirectoryCopyHint: copy.switchDirectoryCopyHint,
          switchDirectoryFresh: copy.switchDirectoryFresh,
          switchDirectoryFreshHint: copy.switchDirectoryFreshHint,
          languageOptions: copy.languageOptions,
        }}
        locale={locale}
        theme={theme}
        settingsTab={settings.tab}
        config={config}
        traySupported={traySupported}
        storageInput={settings.storageInput}
        saving={saving}
        isDirectoryConfirmOpen={settings.isDirectoryConfirmOpen}
        appInfo={{
          name: APP_INFO.name,
          version: appVersion || APP_INFO.version,
          releaseDate: appReleaseDate || APP_INFO.releaseDate,
        }}
        updater={updater}
        ai={aiSettings}
        onClose={settings.onClose}
        onTabChange={settings.onTabChange}
        onBrowseStorageDir={settings.onBrowseStorageDir}
        onRequestStorageDirChange={settings.onRequestStorageDirChange}
        onChangeLanguage={settings.onChangeLanguage}
        onChangeTheme={settings.onChangeTheme}
        onToggleMinimizeToTray={settings.onToggleMinimizeToTray}
        onCloseDirectoryConfirm={settings.onCloseDirectoryConfirm}
        onConfirmStorageDir={settings.onConfirmStorageDir}
      />

      <DeleteTodoConfirm
        isOpen={isDeleteConfirmOpen}
        title={copy.confirmDeleteTitle}
        description={copy.confirmDeleteDescription}
        cancelLabel={copy.cancel}
        confirmLabel={copy.confirmDeleteAction}
        saving={isDeletingTodo}
        onClose={onCloseDeleteTodo}
        onConfirm={onConfirmDeleteTodo}
      />

      <DeleteTodoConfirm
        isOpen={isDeleteNoteConfirmOpen}
        title={copy.confirmDeleteNoteTitle}
        description={copy.confirmDeleteNoteDescription}
        cancelLabel={copy.cancel}
        confirmLabel={copy.confirmDeleteNoteAction}
        saving={saving}
        onClose={onCloseDeleteNote}
        onConfirm={onConfirmDeleteNote}
      />

      <DeleteGroupConfirm
        isOpen={groupPendingDelete !== null}
        title={copy.groupDetail.deleteTitle}
        description={copy.groupDetail.deleteDescription(groupPendingDelete?.name ?? '')}
        checkboxLabel={copy.groupDetail.deleteCheckbox}
        hint={copy.groupDetail.deleteHint}
        checked={deleteGroupTodos}
        cancelLabel={copy.cancel}
        confirmLabel={copy.groupDetail.deleteConfirm}
        saving={saving}
        onCheckedChange={onDeleteGroupTodosChange}
        onClose={onCloseDeleteGroup}
        onConfirm={onConfirmDeleteGroup}
      />

      <TrashModal
        isOpen={isTrashOpen}
        trash={trash}
        saving={saving}
        emptying={isEmptyingTrash}
        emptyError={emptyTrashError}
        copy={{
          title: copy.productivity.trashTitle,
          description: copy.productivity.trashDescription,
          empty: copy.productivity.trashEmpty,
          close: copy.close,
          restore: copy.productivity.restore,
          purge: copy.productivity.purge,
          confirmPurge: copy.productivity.confirmPurge,
          emptyAll: copy.productivity.emptyTrash,
          emptyConfirmTitle: copy.productivity.emptyTrashTitle,
          emptyConfirmDescription: copy.productivity.emptyTrashDescription,
          emptying: copy.productivity.emptyingTrash,
          itemCount: copy.productivity.trashItemCount,
          cancel: copy.cancel,
          groups: copy.productivity.groups,
          todos: copy.productivity.todos,
          notes: copy.productivity.notes,
        }}
        onClose={onCloseTrash}
        onRestore={onRestoreTrash}
        onPurge={onPurgeTrash}
        onEmpty={onEmptyTrash}
      />

      {undoTrash ? (
        <div className="undo-toast" role="status">
          <span>{copy.productivity.movedToTrash}</span>
          <button type="button" disabled={saving} onClick={() => onRestoreTrash(undoTrash.kind, undoTrash.id)}>{copy.productivity.undo}</button>
          <button type="button" onClick={onDismissUndo} aria-label={copy.close}><IconX size={14} stroke={2} aria-hidden="true" /></button>
        </div>
      ) : null}

      <ReminderBanner
        reminders={reminders}
        saving={saving}
        copy={{
          dueBadge: copy.productivity.reminderDueBadge,
          overdueBadge: copy.productivity.reminderOverdueBadge,
          open: copy.productivity.reminderOpen,
          snooze5m: copy.productivity.reminderSnooze5m,
          snooze1h: copy.productivity.reminderSnooze1h,
          complete: copy.productivity.reminderComplete,
          dismiss: copy.productivity.reminderDismiss,
          untitledTodo: copy.untitledTodo,
        }}
        onOpen={onOpenReminderTodo}
        onSnooze={onSnoozeReminder}
        onComplete={onCompleteReminder}
        onDismiss={onDismissReminder}
      />

      <DueDatePickerModal
        isOpen={dueDatePicker.isOpen}
        title={copy.chooseDate}
        monthLabel={new Intl.DateTimeFormat(locale, {
          year: 'numeric',
          month: 'long',
        }).format(dueDatePicker.cursor)}
        todayLabel={copy.today}
        clearLabel={copy.clearDate}
        cancelLabel={copy.cancel}
        closeLabel={copy.close}
        weekdayLabels={dueDatePicker.weekdayLabels}
        cells={dueDatePicker.cells}
        onClose={dueDatePicker.onClose}
        onPreviousMonth={() => dueDatePicker.onCursorChange(new Date(dueDatePicker.cursor.getFullYear(), dueDatePicker.cursor.getMonth() - 1, 1))}
        onToday={() => dueDatePicker.onCursorChange(startOfMonth(new Date()))}
        onNextMonth={() => dueDatePicker.onCursorChange(new Date(dueDatePicker.cursor.getFullYear(), dueDatePicker.cursor.getMonth() + 1, 1))}
        onPickDate={dueDatePicker.onPickDate}
        onClear={() => dueDatePicker.onPickDate('')}
      />

      <CalendarModal
        isOpen={calendar.isOpen}
        copy={{
          title: copy.calendarTitle,
          monthView: copy.monthView,
          weekView: copy.weekView,
          today: copy.today,
          close: copy.close,
          untitledTodo: copy.untitledTodo,
          noSummary: copy.noSummary,
          noScheduledTodos: copy.noScheduledTodos,
          dragHint: copy.productivity.calendarDragHint,
        }}
        view={calendar.view}
        periodLabel={calendar.periodLabel}
        weekdayLabels={calendar.weekdayLabels}
        selectedDateTitle={calendar.selectedDateTitle}
        selectedDateTodos={calendar.selectedDateTodos}
        cells={calendar.cells}
        onClose={calendar.onClose}
        onViewChange={calendar.onViewChange}
        onPrevious={() => calendar.onShift(-1)}
        onToday={calendar.onToday}
        onNext={() => calendar.onShift(1)}
        onSelectDate={(key) => {
          const nextDate = parseDateKey(key);
          if (nextDate) calendar.onSelectDate(startOfDay(nextDate));
        }}
        onOpenTodo={calendar.onOpenTodo}
        onRescheduleTodo={calendar.onRescheduleTodo}
      />
    </>
  );
}
