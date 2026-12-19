import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { App as CapApp } from '@capacitor/app';
import { LocalNotificationSchema } from '@capacitor/local-notifications';
import { useLocalization } from '../localization/index.js';
import { SupportedAppLanguage } from '../audio/speechService.js';
import { ReminderItem } from '../types/reminders.js';
import {
  NotificationReadinessStatus,
  ReminderNotificationsService,
} from '../services/reminderNotifications.js';
import { OfflineStorageService } from '../storage/localStorage.js';

export interface UseReminderNotificationsOptions {
  /** Optional active reminder list to auto-reconcile whenever reminders change */
  reminders?: ReminderItem[];
  /** Callback invoked when the user taps an OS notification to jump straight to that reminder */
  onOpenReminder?: (reminderId: string, reminder: ReminderItem | null) => void;
  /** Callback invoked when an OS notification fires while the app is open in foreground */
  onForegroundNotification?: (reminder: ReminderItem | null, notification: LocalNotificationSchema) => void;
}

export interface UseReminderNotificationsResult {
  readiness: NotificationReadinessStatus;
  isReconciling: boolean;
  testStatusMsg: string | null;
  refreshReadiness: () => Promise<void>;
  requestPermission: () => Promise<void>;
  openNotificationSettings: () => Promise<void>;
  openExactAlarmSettings: () => Promise<void>;
  openBatterySettings: () => Promise<void>;
  reconcileReminders: (list?: ReminderItem[]) => Promise<void>;
  scheduleSingleReminder: (reminder: ReminderItem) => Promise<void>;
  cancelSingleReminder: (reminderId: string) => Promise<void>;
  sendTestNotification: () => Promise<void>;
  clearTestStatus: () => void;
}

const DEFAULT_READINESS: NotificationReadinessStatus = {
  isNativeAndroid: ReminderNotificationsService.isNativeAndroid(),
  displayPermission: 'prompt',
  exactAlarm: 'granted',
  notificationsSupported: true,
};

export function useReminderNotifications(
  options: UseReminderNotificationsOptions = {}
): UseReminderNotificationsResult {
  const { reminders, onOpenReminder, onForegroundNotification } = options;
  const { language, t } = useLocalization();

  const [readiness, setReadiness] = useState<NotificationReadinessStatus>(DEFAULT_READINESS);
  const [isReconciling, setIsReconciling] = useState<boolean>(false);
  const [testStatusMsg, setTestStatusMsg] = useState<string | null>(null);

  // Keep latest callbacks/props in refs so inline functions or unstable array identities never re-trigger effects
  const tRef = useRef(t);
  tRef.current = t;
  const remindersRef = useRef(reminders);
  remindersRef.current = reminders;
  const onOpenReminderRef = useRef(onOpenReminder);
  onOpenReminderRef.current = onOpenReminder;
  const onForegroundNotificationRef = useRef(onForegroundNotification);
  onForegroundNotificationRef.current = onForegroundNotification;

  const refreshReadiness = useCallback(async () => {
    const status = await ReminderNotificationsService.getReadiness();
    setReadiness((prev) =>
      prev.isNativeAndroid === status.isNativeAndroid &&
      prev.displayPermission === status.displayPermission &&
      prev.exactAlarm === status.exactAlarm &&
      prev.notificationsSupported === status.notificationsSupported
        ? prev
        : status
    );
  }, []);

  const handleForegroundNotification = useCallback(
    (reminder: ReminderItem | null, notification: LocalNotificationSchema) => {
      if (onForegroundNotificationRef.current) {
        onForegroundNotificationRef.current(reminder, notification);
        return;
      }
      if (typeof window !== 'undefined') {
        const patientName = OfflineStorageService.getPatientProfile()?.displayName || 'Friend';
        window.dispatchEvent(
          new CustomEvent('ner_mind_foreground_reminder', {
            detail: { reminder, notification, patientName },
          })
        );
      }
    },
    []
  );

  // Initialize plugin channel, actions, listeners, and re-reconcile only when language changes
  useEffect(() => {
    let isMounted = true;
    const appLang = (language as SupportedAppLanguage) || 'en';
    const translateDelegate = (key: string, params?: Record<string, string | number>) =>
      tRef.current(key, params);

    const setup = async () => {
      await ReminderNotificationsService.init(appLang, translateDelegate, {
        onOpenReminder: (reminderId, reminder) => onOpenReminderRef.current?.(reminderId, reminder),
        onReminderReceivedForeground: handleForegroundNotification,
      });
      if (!remindersRef.current) {
        await ReminderNotificationsService.reconcileActivePatientReminders(
          undefined,
          translateDelegate
        );
      }
      if (isMounted) {
        await refreshReadiness();
      }
    };

    void setup();

    // Refresh permissions & reconcile pending alarms when returning from background / Android Settings
    let stateListener: { remove: () => void } | null = null;
    const attachResume = async () => {
      try {
        stateListener = await CapApp.addListener('appStateChange', ({ isActive }) => {
          if (isActive) {
            void refreshReadiness();
            void ReminderNotificationsService.reconcileActivePatientReminders(
              undefined,
              translateDelegate
            );
          }
        });
      } catch {
        // Web fallback
      }
    };
    void attachResume();

    return () => {
      isMounted = false;
      stateListener?.remove();
    };
  }, [language, handleForegroundNotification, refreshReadiness]);

  const remindersSignature = useMemo(() => {
    if (!reminders) return null;
    return reminders
      .map(
        (r) =>
          `${r.id}:${r.title || r.defaultTitle}:${r.time}:${r.date || ''}:${r.enabled !== false}:${r.recurrence}:${(r.daysOfWeek || []).join(',')}:${r.customEvery || ''}:${r.isCompleted}:${r.patientAcknowledged}:${r.snoozedUntil || ''}`
      )
      .join('|');
  }, [reminders]);

  // Reconcile automatically whenever the serialized reminders list or language actually changes
  useEffect(() => {
    if (remindersSignature === null) return;
    let active = true;
    const sync = async () => {
      setIsReconciling(true);
      await ReminderNotificationsService.reconcileActivePatientReminders(
        remindersRef.current,
        (key, params) => tRef.current(key, params)
      );
      if (active) setIsReconciling(false);
    };
    void sync();
    return () => {
      active = false;
    };
  }, [remindersSignature, language]);

  const requestPermission = useCallback(async () => {
    await ReminderNotificationsService.requestPermission();
    await refreshReadiness();
  }, [refreshReadiness]);

  const openNotificationSettings = useCallback(async () => {
    await ReminderNotificationsService.openAppNotificationSettings();
  }, []);

  const openExactAlarmSettings = useCallback(async () => {
    await ReminderNotificationsService.requestExactAlarmSetting();
    await refreshReadiness();
  }, [refreshReadiness]);

  const openBatterySettings = useCallback(async () => {
    await ReminderNotificationsService.openBatterySettings();
  }, []);

  const reconcileReminders = useCallback(
    async (list?: ReminderItem[]) => {
      setIsReconciling(true);
      await ReminderNotificationsService.reconcileActivePatientReminders(list, (key, params) =>
        tRef.current(key, params)
      );
      await refreshReadiness();
      setIsReconciling(false);
    },
    [refreshReadiness]
  );

  const scheduleSingleReminder = useCallback(async (reminder: ReminderItem) => {
    await ReminderNotificationsService.scheduleReminder(reminder, (key, params) =>
      tRef.current(key, params)
    );
  }, []);

  const cancelSingleReminder = useCallback(async (reminderId: string) => {
    await ReminderNotificationsService.cancelReminder(reminderId);
  }, []);

  const sendTestNotification = useCallback(async () => {
    setTestStatusMsg(null);
    const res = await ReminderNotificationsService.sendTestNotification((key, params) =>
      tRef.current(key, params)
    );
    await refreshReadiness();
    if (res.ok) {
      setTestStatusMsg(tRef.current('remNotif.testScheduledSuccess'));
    } else if (res.error === 'PERMISSION_DENIED') {
      setTestStatusMsg(tRef.current('remNotif.permissionDeniedBanner'));
    } else {
      setTestStatusMsg(tRef.current('remNotif.testFailed'));
    }
  }, [refreshReadiness]);

  const clearTestStatus = useCallback(() => {
    setTestStatusMsg(null);
  }, []);

  return {
    readiness,
    isReconciling,
    testStatusMsg,
    refreshReadiness,
    requestPermission,
    openNotificationSettings,
    openExactAlarmSettings,
    openBatterySettings,
    reconcileReminders,
    scheduleSingleReminder,
    cancelSingleReminder,
    sendTestNotification,
    clearTestStatus,
  };
}
