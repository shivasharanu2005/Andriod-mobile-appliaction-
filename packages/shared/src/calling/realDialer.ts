import { Capacitor } from '@capacitor/core';
import { PhoneDialer } from './phoneDialerPlugin.js';
import { normalizePhoneToE164, buildWhatsAppUrl, NormalizedPhoneResult } from './phoneUtils.js';

export type DialErrorCode =
  | 'MISSING_NUMBER'
  | 'INVALID_NUMBER'
  | 'PERMISSION_DENIED'
  | 'NO_DIALER_APP'
  | 'DESKTOP_UNSUPPORTED'
  | 'DIAL_FAILED';

export interface DialOutcome {
  ok: boolean;
  normalized: NormalizedPhoneResult;
  channel: 'capacitor_dialer' | 'tel' | 'whatsapp';
  errorCode?: DialErrorCode;
  message: string;
}

export async function dialPhoneNumber(rawPhone: string): Promise<DialOutcome> {
  const normalized = normalizePhoneToE164(rawPhone);
  if (!normalized.isValid) {
    return {
      ok: false,
      normalized,
      channel: 'tel',
      errorCode: normalized.errorCode === 'MISSING_NUMBER' ? 'MISSING_NUMBER' : 'INVALID_NUMBER',
      message:
        normalized.errorCode === 'MISSING_NUMBER'
          ? 'Phone number is missing for this contact.'
          : `Invalid phone number (${rawPhone}). Please ask your caretaker to save a 10-digit or +91 number.`,
    };
  }

  let isNativeAndroid = false;
  try {
    isNativeAndroid = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    isNativeAndroid = false;
  }

  if (isNativeAndroid) {
    try {
      const res = await PhoneDialer.dial({ uri: normalized.telUri });
      if (res?.launched) {
        return {
          ok: true,
          normalized,
          channel: 'capacitor_dialer',
          message: `Opening phone dialer for ${normalized.displayFormatted}...`,
        };
      }
    } catch (err: unknown) {
      const msg = String((err as { message?: string })?.message || '').toUpperCase();
      if (msg.includes('PERMISSION')) {
        return {
          ok: false,
          normalized,
          channel: 'capacitor_dialer',
          errorCode: 'PERMISSION_DENIED',
          message: 'Phone dialer permission was denied by Android.',
        };
      }
      if (msg.includes('NO_DIALER')) {
        return {
          ok: false,
          normalized,
          channel: 'capacitor_dialer',
          errorCode: 'NO_DIALER_APP',
          message: `No Phone app is available on this device. Number: ${normalized.displayFormatted}`,
        };
      }
    }
  }

  // Trigger tel: intent cleanly on mobile browsers
  if (typeof document !== 'undefined') {
    try {
      const a = document.createElement('a');
      a.href = normalized.telUri;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch {
      try {
        window.location.href = normalized.telUri;
      } catch {}
    }
  }

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent || '' : '';
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  if (!isNativeAndroid && !isMobile) {
    return {
      ok: false,
      normalized,
      channel: 'tel',
      errorCode: 'DESKTOP_UNSUPPORTED',
      message: `Desktop browsers cannot place phone calls directly. Dial ${normalized.displayFormatted} on a phone.`,
    };
  }

  return {
    ok: true,
    normalized,
    channel: 'tel',
    message: `Dialing ${normalized.displayFormatted}...`,
  };
}

export async function openWhatsAppChatOrCall(rawPhone: string): Promise<DialOutcome> {
  const normalized = normalizePhoneToE164(rawPhone);
  if (!normalized.isValid) {
    return {
      ok: false,
      normalized,
      channel: 'whatsapp',
      errorCode: 'INVALID_NUMBER',
      message: 'Valid phone number required for WhatsApp.',
    };
  }
  const url = buildWhatsAppUrl(normalized.e164);
  if (url && typeof window !== 'undefined' && typeof window.open === 'function') {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
  return {
    ok: true,
    normalized,
    channel: 'whatsapp',
    message: `Opening WhatsApp for ${normalized.displayFormatted}...`,
  };
}
