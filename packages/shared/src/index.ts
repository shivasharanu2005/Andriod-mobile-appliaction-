export * from './core/index.js';
export * from './types/app.js';
export {
  DEFAULT_REMINDERS,
  STORAGE_KEY_REMINDERS,
  STORAGE_KEY_REMINDER_HISTORY,
} from './types/reminders.js';
export type {
  ReminderCategory,
  ReminderRecurrence,
  ReminderCustomInterval,
  ReminderHistoryEntry,
  ReminderItem as LegacyReminderItem,
} from './types/reminders.js';
export * from './types/analytics.js';
export * from './firebase/firebaseConfig.js';
export * from './firebase/nerMindStore.js';
export * from './analytics/computeAnalytics.js';
export * from './alerts/pushNotifications.js';
export * from './styles/theme.js';
export * from './components/ui/DesignSystem.js';
export * from './ui/RealAnalyticsCharts.js';
export * from './localization/index.js';
export * from './audio/speechService.js';
export * from './calling/phoneUtils.js';
export * from './calling/phoneDialerPlugin.js';
export * from './calling/realDialer.js';
export * from './services/reminderNotifications.js';
export * from './hooks/useReminderNotifications.js';
export * from './storage/localStorage.js';
export * from './storage/indexedDbStorage.js';
export * from './games/GameRunner.js';
export * from './caretaker/CaretakerDashboard.js';
