import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { AlertDoc } from '../types/app.js';
import { PhoneDialer } from '../calling/phoneDialerPlugin.js';

export interface PushSetupResult {
  supported: boolean;
  permission: 'granted' | 'denied' | 'prompt';
  token?: string;
  error?: string;
}

/**
 * Registers the Android / Web app for Firebase Cloud Messaging (FCM) push notifications
 * and dispatches foreground/system alert notices when SOS, missed reminders, or score drops arrive.
 */
export async function registerForPushAlerts(
  onToken: (token: string) => Promise<void> | void,
  onAlertReceived?: (title: string, body: string) => void
): Promise<PushSetupResult> {
  const isNative = (() => {
    try {
      return Capacitor.isNativePlatform();
    } catch {
      return false;
    }
  })();

  if (!isNative) {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'default') {
        const perm = await Notification.requestPermission();
        return {
          supported: true,
          permission: perm === 'granted' ? 'granted' : 'denied',
        };
      }
      return {
        supported: true,
        permission: Notification.permission === 'granted' ? 'granted' : 'denied',
      };
    }
    return { supported: false, permission: 'denied' };
  }

  try {
    // Guard against calling FirebaseMessaging.getInstance() when google-services.json is absent.
    try {
      const fbCheck = await PhoneDialer.isNativeFirebaseReady();
      if (!fbCheck?.ready) {
        return {
          supported: false,
          permission: 'denied',
          error: 'Remote FCM push skipped (add google-services.json to enable cloud push alerts). Local reminders still work.',
        };
      }
    } catch {
      return {
        supported: false,
        permission: 'denied',
        error: 'Native push bridge unavailable; local alarm notifications remain active.',
      };
    }

    let permStatus = await PushNotifications.checkPermissions();
    if (permStatus.receive === 'prompt') {
      permStatus = await PushNotifications.requestPermissions();
    }
    if (permStatus.receive !== 'granted') {
      return {
        supported: true,
        permission: 'denied',
        error: 'Push notification permission was denied in Android settings.',
      };
    }

    await PushNotifications.addListener('registration', (token) => {
      void onToken(token.value);
    });

    await PushNotifications.addListener('pushNotificationReceived', (notification) => {
      onAlertReceived?.(
        notification.title || 'NER-MIND Caretaker Alert',
        notification.body || 'Check patient activity or SOS status.'
      );
    });

    await PushNotifications.register();
    return { supported: true, permission: 'granted' };
  } catch (err) {
    return {
      supported: true,
      permission: 'denied',
      error: err instanceof Error ? err.message : 'Push setup failed',
    };
  }
}

export function showLocalBrowserAlertNotice(alert: AlertDoc): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  try {
    if (Notification.permission === 'granted') {
      new Notification(`🚨 ${alert.title}`, {
        body: alert.message,
        tag: alert.id,
      });
    }
  } catch {
    // Silent fallback when Notification constructor is unavailable
  }
}
