import { Capacitor, PermissionState, PluginListenerHandle, registerPlugin } from '@capacitor/core';
import {
  ActionPerformed,
  LocalNotificationSchema,
  LocalNotifications,
  Schedule,
  ScheduleEvery,
  Weekday,
} from '@capacitor/local-notifications';
import {
  DEFAULT_REMINDERS,
  ReminderHistoryEntry,
  ReminderItem,
  STORAGE_KEY_REMINDERS,
  STORAGE_KEY_REMINDER_HISTORY,
} from '../types/reminders.js';
import { OfflineStorageService } from '../storage/localStorage.js';
import { SpeechService, SupportedAppLanguage } from '../audio/speechService.js';

export const REMINDER_CHANNEL_ID = 'reminders';
export const REMINDER_ACTION_TYPE_ID = 'NER_MIND_REMINDER_ACTIONS';
export const ACTION_REMINDER_DONE = 'REMINDER_DONE';
export const ACTION_REMINDER_SNOOZE_10 = 'REMINDER_SNOOZE_10';
export const TEST_NOTIFICATION_ID = 999001;

export type TranslateFn = (key: string, params?: Record<string, string | number>) => string;

interface ReminderDeviceSettingsPluginInterface {
  openNotificationSettings(): Promise<{ opened: boolean }>;
  openBatteryOptimizationSettings(): Promise<{ opened: boolean }>;
}

const ReminderDeviceSettings = registerPlugin<ReminderDeviceSettingsPluginInterface>(
  'ReminderDeviceSettings'
);

export interface NotificationReadinessStatus {
  isNativeAndroid: boolean;
  displayPermission: PermissionState;
  exactAlarm: PermissionState;
  notificationsSupported: boolean;
}

export interface NotificationEventCallbacks {
  onReminderReceivedForeground?: (reminder: ReminderItem | null, notification: LocalNotificationSchema) => void;
  onOpenReminder?: (reminderId: string, reminder: ReminderItem | null) => void;
  onRemindersMutated?: () => void;
}

const WEEKDAY_MAP: Record<string, Weekday> = {
  sun: Weekday.Sunday,
  sunday: Weekday.Sunday,
  mon: Weekday.Monday,
  monday: Weekday.Monday,
  tue: Weekday.Tuesday,
  tuesday: Weekday.Tuesday,
  wed: Weekday.Wednesday,
  wednesday: Weekday.Wednesday,
  thu: Weekday.Thursday,
  thursday: Weekday.Thursday,
  fri: Weekday.Friday,
  friday: Weekday.Friday,
  sat: Weekday.Saturday,
  saturday: Weekday.Saturday,
};

const JS_DAY_TO_CAP_WEEKDAY: Weekday[] = [
  Weekday.Sunday,
  Weekday.Monday,
  Weekday.Tuesday,
  Weekday.Wednesday,
  Weekday.Thursday,
  Weekday.Friday,
  Weekday.Saturday,
];

/**
 * Computes a stable, positive 32-bit signed integer notification ID from a string key.
 * Bounded in [1000, 2147483000] to safely satisfy Android's 32-bit int ID range.
 */
export function stableNotificationId(reminderId: string, slotIndex = 0): number {
  const input = `${reminderId}::slot_${slotIndex}`;
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const positive = (hash >>> 0) % 2147480000;
  return positive + 1000;
}

/**
 * Parses `"08:00 AM"` or `"14:30"` into local 24-hour `{ hour, minute }`.
 */
export function parseReminderTime(timeStr: string): { hour: number; minute: number } | null {
  const trimmed = timeStr.trim();
  const amPmMatch = trimmed.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (amPmMatch) {
    let hour = parseInt(amPmMatch[1], 10);
    const minute = parseInt(amPmMatch[2], 10);
    const period = amPmMatch[3].toUpperCase();
    if (hour < 1 || hour > 12 || minute < 0 || minute > 59) return null;
    if (period === 'PM' && hour < 12) hour += 12;
    if (period === 'AM' && hour === 12) hour = 0;
    return { hour, minute };
  }

  const h24Match = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (h24Match) {
    const hour = parseInt(h24Match[1], 10);
    const minute = parseInt(h24Match[2], 10);
    if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
    return { hour, minute };
  }

  return null;
}

/**
 * Builds the next local Date object matching `date` (`YYYY-MM-DD`, optional) and `hour:minute`.
 * Uses local system clock constructor so timezone and DST offsets match device local time.
 */
export function buildNextLocalDate(
  hour: number,
  minute: number,
  explicitDate?: string,
  now: Date = new Date()
): Date {
  if (explicitDate && /^\d{4}-\d{2}-\d{2}$/.test(explicitDate.trim())) {
    const [y, m, d] = explicitDate.trim().split('-').map((n) => parseInt(n, 10));
    return new Date(y, m - 1, d, hour, minute, 0, 0);
  }

  const candidate = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    hour,
    minute,
    0,
    0
  );
  if (candidate.getTime() <= now.getTime()) {
    candidate.setDate(candidate.getDate() + 1);
  }
  return candidate;
}

export function resolveReminderWeekdays(reminder: Pick<ReminderItem, 'daysOfWeek'>, now: Date = new Date()): Weekday[] {
  const days = reminder.daysOfWeek || [];
  const mapped: Weekday[] = [];
  for (const d of days) {
    const w = WEEKDAY_MAP[d.trim().toLowerCase()];
    if (w && !mapped.includes(w)) {
      mapped.push(w);
    }
  }
  if (mapped.length === 0) {
    mapped.push(JS_DAY_TO_CAP_WEEKDAY[now.getDay()]);
  }
  return mapped;
}

export interface PlannedNotificationSpec {
  id: number;
  schedule: Schedule;
}

/**
 * Produces deterministic Capacitor notification IDs + OS `on`/`every`/`at` schedules
 * for one-time, daily, weekly (selected weekdays), and custom repeat reminders.
 */
export function buildNotificationPlansForReminder(
  reminder: ReminderItem,
  now: Date = new Date()
): PlannedNotificationSpec[] {
  if (reminder.enabled === false) return [];

  // Completed one-time reminders no longer need a future OS alarm
  if (reminder.recurrence === 'once' && (reminder.isCompleted || reminder.patientAcknowledged)) {
    return [];
  }

  const parsed = parseReminderTime(reminder.time);
  if (!parsed) return [];

  const { hour, minute } = parsed;

  if (reminder.recurrence === 'once') {
    const atDate = buildNextLocalDate(hour, minute, reminder.date, now);
    // Do not schedule past explicit-date one-time reminders
    if (reminder.date && atDate.getTime() <= now.getTime() - 60_000) {
      return [];
    }
    return [
      {
        id: stableNotificationId(reminder.id, 0),
        schedule: {
          at: atDate,
          repeats: false,
          allowWhileIdle: true,
        },
      },
    ];
  }

  if (reminder.recurrence === 'weekly') {
    const weekdays = resolveReminderWeekdays(reminder, now);
    return weekdays.map((weekday) => ({
      id: stableNotificationId(reminder.id, weekday),
      schedule: {
        on: {
          weekday,
          hour,
          minute,
          second: 0,
        },
        allowWhileIdle: true,
      },
    }));
  }

  if (reminder.recurrence === 'custom') {
    // If specific weekdays are picked for custom repeat, schedule each weekday via OS `on`
    if (reminder.daysOfWeek && reminder.daysOfWeek.length > 0 && !reminder.customEvery) {
      const weekdays = resolveReminderWeekdays(reminder, now);
      return weekdays.map((weekday) => ({
        id: stableNotificationId(reminder.id, weekday),
        schedule: {
          on: {
            weekday,
            hour,
            minute,
            second: 0,
          },
          allowWhileIdle: true,
        },
      }));
    }

    const everyInterval: ScheduleEvery = reminder.customEvery || 'day';
    const anchorDate = buildNextLocalDate(hour, minute, reminder.date, now);
    return [
      {
        id: stableNotificationId(reminder.id, 0),
        schedule: {
          at: anchorDate,
          every: everyInterval,
          allowWhileIdle: true,
        },
      },
    ];
  }

  // Default: 'daily' — use `on: { hour, minute, second: 0 }` so OS repeats at local clock time
  return [
    {
      id: stableNotificationId(reminder.id, 0),
      schedule: {
        on: {
          hour,
          minute,
          second: 0,
        },
        allowWhileIdle: true,
      },
    },
  ];
}

/**
 * Computes all possible notification IDs (including snooze slot) associated with a reminder ID
 * so edits/deletes cleanly cancel every slot.
 */
export function getAllCandidateNotificationIds(reminderId: string): number[] {
  const ids = [
    stableNotificationId(reminderId, 0),
    stableNotificationId(`snooze:${reminderId}`, 0),
  ];
  for (let wd = Weekday.Sunday; wd <= Weekday.Saturday; wd += 1) {
    ids.push(stableNotificationId(reminderId, wd));
  }
  return Array.from(new Set(ids));
}

export function getReminderDisplayTitle(reminder: ReminderItem, t?: TranslateFn): string {
  const baseTitle = reminder.defaultTitle || reminder.title || 'Daily Reminder';
  if (reminder.titleKey && t) {
    const translated = t(reminder.titleKey);
    if (translated && translated !== reminder.titleKey) {
      return translated;
    }
  }
  return baseTitle;
}

export function getReminderInstructionBody(reminder: ReminderItem, t?: TranslateFn): string {
  const parts: string[] = [];
  if (reminder.medicineName) {
    parts.push(reminder.medicineName);
  }
  if (reminder.prescribedInstructions) {
    parts.push(reminder.prescribedInstructions);
  } else if (t) {
    parts.push(t('remNotif.defaultBody', { time: reminder.time }));
  } else {
    parts.push(`Scheduled for ${reminder.time}.`);
  }
  return parts.join(' — ');
}

export class ReminderNotificationsService {
  private static isNativeListenerRegistered = false;
  private static listenerHandles: PluginListenerHandle[] = [];
  private static callbacks: NotificationEventCallbacks = {};
  private static syncQueue: Promise<void> = Promise.resolve();
  private static currentTranslate: TranslateFn = (key) => key;
  private static currentLanguage: SupportedAppLanguage = 'en';

  public static isNativeAndroid(): boolean {
    if (typeof window === 'undefined') return false;
    try {
      return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
    } catch {
      return false;
    }
  }

  public static updateLocalization(language: SupportedAppLanguage, t: TranslateFn): void {
    this.currentLanguage = language;
    this.currentTranslate = t;
  }

  public static setCallbacks(callbacks: NotificationEventCallbacks): void {
    this.callbacks = { ...this.callbacks, ...callbacks };
  }

  /**
   * Initializes notification channel (`reminders`), Done/Snooze action buttons, and native event listeners.
   */
  public static async init(
    language: SupportedAppLanguage,
    t: TranslateFn,
    callbacks?: NotificationEventCallbacks
  ): Promise<void> {
    this.updateLocalization(language, t);
    if (callbacks) {
      this.setCallbacks(callbacks);
    }

    if (this.isNativeAndroid()) {
      await this.ensureChannelAndActionTypes(t);
      await this.ensureListenersRegistered();
    }
  }

  public static async ensureChannelAndActionTypes(t: TranslateFn = this.currentTranslate): Promise<void> {
    if (!this.isNativeAndroid()) return;
    try {
      await LocalNotifications.createChannel({
        id: REMINDER_CHANNEL_ID,
        name: t('remNotif.channelName') !== 'remNotif.channelName' ? t('remNotif.channelName') : 'Daily Care Reminders',
        description:
          t('remNotif.channelDesc') !== 'remNotif.channelDesc'
            ? t('remNotif.channelDesc')
            : 'Medication, water, meals, and daily safety reminders',
        importance: 4, // NotificationManager.IMPORTANCE_HIGH
        visibility: 1, // NotificationCompat.VISIBILITY_PUBLIC (show full text on lock screen)
        vibration: true,
        lights: true,
        lightColor: '#0F766E',
      });
    } catch (err) {
      console.warn('[ReminderNotifications] Failed creating channel:', err);
    }

    try {
      const doneLabel = t('remNotif.actionDone') !== 'remNotif.actionDone' ? t('remNotif.actionDone') : 'Done';
      const snoozeLabel =
        t('remNotif.actionSnooze10') !== 'remNotif.actionSnooze10'
          ? t('remNotif.actionSnooze10')
          : 'Snooze 10 min';

      await LocalNotifications.registerActionTypes({
        types: [
          {
            id: REMINDER_ACTION_TYPE_ID,
            actions: [
              { id: ACTION_REMINDER_DONE, title: doneLabel, foreground: false },
              { id: ACTION_REMINDER_SNOOZE_10, title: snoozeLabel, foreground: false },
            ],
          },
        ],
      });
    } catch (err) {
      console.warn('[ReminderNotifications] Failed registering action types:', err);
    }
  }

  private static async ensureListenersRegistered(): Promise<void> {
    if (!this.isNativeAndroid() || this.isNativeListenerRegistered) return;
    this.isNativeListenerRegistered = true;

    try {
      const receivedHandle = await LocalNotifications.addListener(
        'localNotificationReceived',
        (notification) => {
          const reminderId = notification?.extra?.reminderId as string | undefined;
          const reminder = reminderId ? this.findReminderById(reminderId) : null;
          this.callbacks.onReminderReceivedForeground?.(reminder, notification);
        }
      );
      this.listenerHandles.push(receivedHandle);

      const actionHandle = await LocalNotifications.addListener(
        'localNotificationActionPerformed',
        (performed: ActionPerformed) => {
          void this.handleNotificationAction(performed);
        }
      );
      this.listenerHandles.push(actionHandle);
    } catch (err) {
      this.isNativeListenerRegistered = false;
      console.warn('[ReminderNotifications] Listener registration warning:', err);
    }
  }

  public static async handleNotificationAction(performed: ActionPerformed): Promise<void> {
    const extra = performed.notification?.extra || {};
    const reminderId = typeof extra.reminderId === 'string' ? extra.reminderId : '';
    const actionId = performed.actionId;

    if (actionId === ACTION_REMINDER_DONE && reminderId) {
      this.recordReminderDone(reminderId, 'os_notification');
      this.callbacks.onRemindersMutated?.();
      return;
    }

    if (actionId === ACTION_REMINDER_SNOOZE_10 && reminderId) {
      await this.recordReminderSnooze(reminderId, 10, 'os_notification');
      this.callbacks.onRemindersMutated?.();
      return;
    }

    // Default tap on the notification -> open app on that reminder & optional TTS voice readout
    const reminder = reminderId ? this.findReminderById(reminderId) : null;
    if (reminder) {
      const title = getReminderDisplayTitle(reminder, this.currentTranslate);
      const body = getReminderInstructionBody(reminder, this.currentTranslate);
      SpeechService.speak(`${title}. ${body}`, 0.85, this.currentLanguage);
    } else if (performed.notification?.title) {
      SpeechService.speak(
        `${performed.notification.title}. ${performed.notification.body || ''}`,
        0.85,
        this.currentLanguage
      );
    }

    if (reminderId) {
      this.callbacks.onOpenReminder?.(reminderId, reminder);
    }
  }

  /**
   * Checks notification permission (`POST_NOTIFICATIONS` on Android 13+) and exact alarm capability (`SCHEDULE_EXACT_ALARM`).
   */
  public static async getReadiness(): Promise<NotificationReadinessStatus> {
    if (!this.isNativeAndroid()) {
      const webSupported = typeof window !== 'undefined' && 'Notification' in window;
      const webPerm: PermissionState = !webSupported
        ? 'denied'
        : Notification.permission === 'granted'
        ? 'granted'
        : Notification.permission === 'denied'
        ? 'denied'
        : 'prompt';
      return {
        isNativeAndroid: false,
        displayPermission: webPerm,
        exactAlarm: 'granted',
        notificationsSupported: webSupported,
      };
    }

    let displayPermission: PermissionState = 'prompt';
    let exactAlarm: PermissionState = 'granted';

    try {
      const perm = await LocalNotifications.checkPermissions();
      displayPermission = perm.display;
    } catch {
      displayPermission = 'prompt';
    }

    try {
      const exact = await LocalNotifications.checkExactNotificationSetting();
      exactAlarm = exact.exact_alarm;
    } catch {
      exactAlarm = 'granted';
    }

    return {
      isNativeAndroid: true,
      displayPermission,
      exactAlarm,
      notificationsSupported: true,
    };
  }

  public static async requestPermission(): Promise<PermissionState> {
    if (!this.isNativeAndroid()) {
      if (typeof window !== 'undefined' && 'Notification' in window) {
        const res = await Notification.requestPermission();
        return res === 'granted' ? 'granted' : res === 'denied' ? 'denied' : 'prompt';
      }
      return 'denied';
    }

    try {
      const res = await LocalNotifications.requestPermissions();
      if (res.display === 'granted') {
        await this.ensureChannelAndActionTypes(this.currentTranslate);
        await this.reconcileActivePatientReminders();
      }
      return res.display;
    } catch (err) {
      console.warn('[ReminderNotifications] Permission request failed:', err);
      return 'denied';
    }
  }

  public static async openAppNotificationSettings(): Promise<void> {
    if (!this.isNativeAndroid()) return;
    try {
      await ReminderDeviceSettings.openNotificationSettings();
    } catch (err) {
      console.warn('[ReminderNotifications] Unable to open notification settings:', err);
    }
  }

  public static async requestExactAlarmSetting(): Promise<PermissionState> {
    if (!this.isNativeAndroid()) return 'granted';
    try {
      const res = await LocalNotifications.changeExactNotificationSetting();
      if (res.exact_alarm === 'granted') {
        await this.reconcileActivePatientReminders();
      }
      return res.exact_alarm;
    } catch (err) {
      console.warn('[ReminderNotifications] Unable to open exact alarm settings:', err);
      return 'prompt';
    }
  }

  public static async openBatterySettings(): Promise<void> {
    if (!this.isNativeAndroid()) return;
    try {
      await ReminderDeviceSettings.openBatteryOptimizationSettings();
    } catch (err) {
      console.warn('[ReminderNotifications] Unable to open battery settings:', err);
    }
  }

  private static toLocalNotificationSchemas(
    reminder: ReminderItem,
    isExactGranted: boolean,
    t: TranslateFn = this.currentTranslate
  ): LocalNotificationSchema[] {
    const plans = buildNotificationPlansForReminder(reminder);
    if (plans.length === 0) return [];

    const title = `${reminder.icon ? `${reminder.icon} ` : ''}${getReminderDisplayTitle(reminder, t)}`;
    const body = getReminderInstructionBody(reminder, t);

    return plans.map((plan) => ({
      id: plan.id,
      title,
      body,
      largeBody: body,
      channelId: REMINDER_CHANNEL_ID,
      actionTypeId: REMINDER_ACTION_TYPE_ID,
      smallIcon: 'ic_stat_reminder',
      iconColor: '#0F766E',
      autoCancel: true,
      foreground: true,
      isExactNotification: isExactGranted,
      schedule: plan.schedule,
      extra: {
        reminderId: reminder.id,
        category: reminder.category,
        time: reminder.time,
        title,
        body,
      },
    }));
  }

  /**
   * Schedules or updates all OS notifications for a single reminder, cancelling obsolete weekday slots.
   */
  public static async scheduleReminder(
    reminder: ReminderItem,
    t: TranslateFn = this.currentTranslate
  ): Promise<void> {
    return this.enqueueSync(async () => {
      await this.cancelReminderInternal(reminder.id);
      if (!this.isNativeAndroid()) return;

      const readiness = await this.getReadiness();
      if (readiness.displayPermission !== 'granted') return;

      const schemas = this.toLocalNotificationSchemas(
        reminder,
        readiness.exactAlarm === 'granted',
        t
      );
      if (schemas.length === 0) return;

      await LocalNotifications.schedule({ notifications: schemas });
    });
  }

  public static async cancelReminder(reminderId: string): Promise<void> {
    return this.enqueueSync(async () => {
      await this.cancelReminderInternal(reminderId);
    });
  }

  private static async cancelReminderInternal(reminderId: string): Promise<void> {
    if (!this.isNativeAndroid()) return;
    try {
      const candidateIds = getAllCandidateNotificationIds(reminderId);
      await LocalNotifications.cancel({
        notifications: candidateIds.map((id) => ({ id })),
      });
    } catch (err) {
      console.warn('[ReminderNotifications] Cancel failed:', err);
    }
  }

  /**
   * Reconciles all stored reminders for the active patient with pending OS notifications:
   * prevents duplicates, removes stale/disabled/deleted alarms, and re-arms active ones
   * after reboot, app update, or timezone/DST shift.
   */
  public static async reconcileActivePatientReminders(
    remindersOverride?: ReminderItem[],
    t: TranslateFn = this.currentTranslate
  ): Promise<{ scheduledCount: number; cancelledCount: number }> {
    let result = { scheduledCount: 0, cancelledCount: 0 };

    await this.enqueueSync(async () => {
      if (!this.isNativeAndroid()) return;

      const readiness = await this.getReadiness();
      if (readiness.displayPermission !== 'granted') return;

      await this.ensureChannelAndActionTypes(t);

      const activePid = OfflineStorageService.getActivePatientId();
      const storedReminders =
        remindersOverride ||
        OfflineStorageService.getUserScopedData<ReminderItem[]>(
          STORAGE_KEY_REMINDERS,
          DEFAULT_REMINDERS,
          activePid
        );

      const exactGranted = readiness.exactAlarm === 'granted';
      const desiredSchemas: LocalNotificationSchema[] = [];
      for (const rem of storedReminders) {
        desiredSchemas.push(...this.toLocalNotificationSchemas(rem, exactGranted, t));
      }

      const desiredIds = new Set(desiredSchemas.map((s) => s.id));

      // Cancel stale pending notifications (except active snooze notifications or test notification)
      try {
        const pending = await LocalNotifications.getPending();
        const toCancel = pending.notifications
          .filter((n) => {
            if (n.id === TEST_NOTIFICATION_ID) return false;
            const isSnooze = Boolean(n.extra && n.extra.isSnooze);
            if (isSnooze) return false;
            return !desiredIds.has(n.id);
          })
          .map((n) => ({ id: n.id }));

        if (toCancel.length > 0) {
          await LocalNotifications.cancel({ notifications: toCancel });
          result.cancelledCount = toCancel.length;
        }
      } catch (err) {
        console.warn('[ReminderNotifications] Pending query warning:', err);
      }

      if (desiredSchemas.length > 0) {
        try {
          await LocalNotifications.schedule({ notifications: desiredSchemas });
          result.scheduledCount = desiredSchemas.length;
        } catch (err) {
          console.warn('[ReminderNotifications] Batch schedule error:', err);
        }
      }
    });

    return result;
  }

  /**
   * Schedules a one-shot OS notification in 3 seconds so caregivers can verify alerts on device.
   */
  public static async sendTestNotification(t: TranslateFn = this.currentTranslate): Promise<{ ok: boolean; error?: string }> {
    const title =
      t('remNotif.testTitle') !== 'remNotif.testTitle'
        ? t('remNotif.testTitle')
        : '⏰ Test Care Reminder';
    const body =
      t('remNotif.testBody') !== 'remNotif.testBody'
        ? t('remNotif.testBody')
        : 'Your NER-MIND reminder alerts are active and working offline.';

    if (!this.isNativeAndroid()) {
      if (typeof window !== 'undefined' && 'Notification' in window) {
        if (Notification.permission === 'default') {
          await Notification.requestPermission();
        }
        if (Notification.permission === 'granted') {
          new Notification(title, { body, tag: `test_${Date.now()}` });
          return { ok: true };
        }
        return { ok: false, error: 'PERMISSION_DENIED' };
      }
      return { ok: false, error: 'UNSUPPORTED' };
    }

    try {
      const readiness = await this.getReadiness();
      if (readiness.displayPermission !== 'granted') {
        const requested = await this.requestPermission();
        if (requested !== 'granted') {
          return { ok: false, error: 'PERMISSION_DENIED' };
        }
      }

      await this.ensureChannelAndActionTypes(t);

      await LocalNotifications.schedule({
        notifications: [
          {
            id: TEST_NOTIFICATION_ID,
            title,
            body,
            largeBody: body,
            channelId: REMINDER_CHANNEL_ID,
            actionTypeId: REMINDER_ACTION_TYPE_ID,
            smallIcon: 'ic_stat_reminder',
            iconColor: '#0F766E',
            autoCancel: true,
            foreground: true,
            isExactNotification: readiness.exactAlarm === 'granted',
            schedule: {
              at: new Date(Date.now() + 3000),
              allowWhileIdle: true,
            },
            extra: {
              reminderId: 'test_reminder',
              isTest: true,
              title,
              body,
            },
          },
        ],
      });

      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || 'SCHEDULE_FAILED' };
    }
  }

  /**
   * Marks a reminder Done in user-scoped storage and appends an entry to Caregiver Adherence History.
   */
  public static recordReminderDone(
    reminderId: string,
    source: ReminderHistoryEntry['source'] = 'os_notification'
  ): ReminderItem | null {
    const activePid = OfflineStorageService.getActivePatientId();
    const list = OfflineStorageService.getUserScopedData<ReminderItem[]>(
      STORAGE_KEY_REMINDERS,
      DEFAULT_REMINDERS,
      activePid
    );

    const now = new Date();
    const timeNow = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const target = list.find((r) => r.id === reminderId);
    if (!target) return null;

    const nextCompleted = target.category === 'medicine' ? Boolean(target.caretakerVerified) : true;
    const matched: ReminderItem = {
      ...target,
      patientAcknowledged: true,
      patientAcknowledgedAt: timeNow,
      isCompleted: nextCompleted,
    };

    const updated = list.map((r) => (r.id === reminderId ? matched : r));

    OfflineStorageService.setUserScopedData(STORAGE_KEY_REMINDERS, updated, activePid);
    this.appendHistoryEntry(
      {
        id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        reminderId: matched.id,
        reminderTitle: matched.defaultTitle || matched.title || 'Reminder',
        category: matched.category,
        action: 'completed',
        timestamp: now.toISOString(),
        source,
      },
      activePid
    );
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('ner_mind_reminders_updated'));
    }
    if (matched.recurrence === 'once') {
      void this.cancelReminder(reminderId);
    }

    return matched;
  }

  /**
   * Snoozes a reminder by N minutes, logs history, and schedules a one-shot OS snooze notification.
   */
  public static async recordReminderSnooze(
    reminderId: string,
    minutes = 10,
    source: ReminderHistoryEntry['source'] = 'os_notification'
  ): Promise<ReminderItem | null> {
    const activePid = OfflineStorageService.getActivePatientId();
    const list = OfflineStorageService.getUserScopedData<ReminderItem[]>(
      STORAGE_KEY_REMINDERS,
      DEFAULT_REMINDERS,
      activePid
    );

    const targetDate = new Date(Date.now() + minutes * 60 * 1000);
    const snoozedTimeStr = targetDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const target = list.find((r) => r.id === reminderId);
    if (!target) return null;

    const matched: ReminderItem = {
      ...target,
      snoozedUntil: snoozedTimeStr,
      snoozeCount: (target.snoozeCount || 0) + 1,
    };

    const updated = list.map((r) => (r.id === reminderId ? matched : r));

    OfflineStorageService.setUserScopedData(STORAGE_KEY_REMINDERS, updated, activePid);
    this.appendHistoryEntry(
      {
        id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        reminderId: matched.id,
        reminderTitle: matched.defaultTitle || matched.title || 'Reminder',
        category: matched.category,
        action: 'snoozed',
        timestamp: new Date().toISOString(),
        source,
        note: `Snoozed ${minutes}m until ${snoozedTimeStr}`,
      },
      activePid
    );

    if (this.isNativeAndroid()) {
      const readiness = await this.getReadiness();
      if (readiness.displayPermission === 'granted') {
        const title = `${matched.icon || '⏰'} ${getReminderDisplayTitle(
          matched,
          this.currentTranslate
        )}`;
        const body = getReminderInstructionBody(matched, this.currentTranslate);
        try {
          await LocalNotifications.schedule({
            notifications: [
              {
                id: stableNotificationId(`snooze:${reminderId}`, 0),
                title,
                body,
                largeBody: body,
                channelId: REMINDER_CHANNEL_ID,
                actionTypeId: REMINDER_ACTION_TYPE_ID,
                smallIcon: 'ic_stat_reminder',
                iconColor: '#0F766E',
                autoCancel: true,
                foreground: true,
                isExactNotification: readiness.exactAlarm === 'granted',
                schedule: {
                  at: targetDate,
                  repeats: false,
                  allowWhileIdle: true,
                },
                extra: {
                  reminderId,
                  isSnooze: true,
                  title,
                  body,
                },
              },
            ],
          });
        } catch (err) {
          console.warn('[ReminderNotifications] Failed scheduling snooze:', err);
        }
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('storage'));
      window.dispatchEvent(new CustomEvent('ner_mind_reminders_updated'));
    }

    return matched;
  }

  public static getHistory(patientId?: string): ReminderHistoryEntry[] {
    const activePid = patientId || OfflineStorageService.getActivePatientId();
    return OfflineStorageService.getUserScopedData<ReminderHistoryEntry[]>(
      STORAGE_KEY_REMINDER_HISTORY,
      [],
      activePid
    );
  }

  public static appendHistoryEntry(entry: ReminderHistoryEntry, patientId?: string): void {
    const activePid = patientId || OfflineStorageService.getActivePatientId();
    const current = this.getHistory(activePid);
    const updated = [entry, ...current].slice(0, 100);
    OfflineStorageService.setUserScopedData(STORAGE_KEY_REMINDER_HISTORY, updated, activePid);
  }

  public static findReminderById(reminderId: string): ReminderItem | null {
    const activePid = OfflineStorageService.getActivePatientId();
    const list = OfflineStorageService.getUserScopedData<ReminderItem[]>(
      STORAGE_KEY_REMINDERS,
      DEFAULT_REMINDERS,
      activePid
    );
    return list.find((r) => r.id === reminderId) || null;
  }

  private static enqueueSync(fn: () => Promise<void>): Promise<void> {
    this.syncQueue = this.syncQueue
      .then(fn)
      .catch((err) => {
        console.warn('[ReminderNotifications] Sync task error:', err);
      });
    return this.syncQueue;
  }
}
