package com.nermind.patient;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import com.capacitorjs.plugins.localnotifications.LocalNotificationRestoreReceiver;

/**
 * Restores and recalculates all persisted Capacitor LocalNotifications against
 * the current Android local clock/timezone after app updates, manual time changes,
 * DST transitions, or timezone changes — even when the app is closed.
 *
 * (Device reboot events BOOT_COMPLETED / LOCKED_BOOT_COMPLETED / QUICKBOOT_POWERON
 * are handled directly by Capacitor's LocalNotificationRestoreReceiver.)
 */
public class ReminderSystemEventsReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) {
            return;
        }
        String action = intent.getAction();
        if ("android.intent.action.LOCKED_BOOT_COMPLETED".equals(action)
                || Intent.ACTION_BOOT_COMPLETED.equals(action)
                || "android.intent.action.QUICKBOOT_POWERON".equals(action)
                || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)) {
            try {
                new LocalNotificationRestoreReceiver().onReceive(context, intent);
            } catch (Exception ignored) {
                // Safe guard if device user storage is still locked or unavailable
            }
        }
    }
}
