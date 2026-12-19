export type PhoneValidationErrorCode =
  | 'MISSING_NUMBER'
  | 'INVALID_FORMAT'
  | 'TOO_SHORT'
  | 'TOO_LONG';

export interface NormalizedPhoneResult {
  isValid: boolean;
  raw: string;
  e164: string;
  telUri: string;
  whatsappDigits: string;
  displayFormatted: string;
  errorCode?: PhoneValidationErrorCode;
}

/**
 * Normalizes a phone number string to E.164 format (default country +91 India).
 * Strips spaces, dashes, parentheses, dots, and optional `tel:` prefix.
 * Rejects empty values, non-phone user IDs/emails, and out-of-range digit lengths.
 */
export function normalizePhoneToE164(
  rawInput: string | undefined | null,
  defaultCountryCode = '+91'
): NormalizedPhoneResult {
  const raw = typeof rawInput === 'string' ? rawInput.trim() : '';

  if (!raw) {
    return {
      isValid: false,
      raw,
      e164: '',
      telUri: '',
      whatsappDigits: '',
      displayFormatted: '',
      errorCode: 'MISSING_NUMBER',
    };
  }

  // Strip optional `tel:` scheme if already saved with it
  let cleaned = raw.replace(/^tel:/i, '').trim();

  // Reject emails or alphanumeric user IDs (letters indicate non-dialable ID)
  if (/[a-zA-Z@]/.test(cleaned)) {
    return {
      isValid: false,
      raw,
      e164: '',
      telUri: '',
      whatsappDigits: '',
      displayFormatted: raw,
      errorCode: 'INVALID_FORMAT',
    };
  }

  // Remove spaces, dashes, parentheses, dots
  cleaned = cleaned.replace(/[\s\-().]/g, '');

  // Convert international 00 prefix to +
  if (cleaned.startsWith('00')) {
    cleaned = '+' + cleaned.slice(2);
  }

  // Ensure '+' only appears at position 0 and remaining chars are digits
  if (cleaned.startsWith('+')) {
    const digitsOnly = cleaned.slice(1);
    if (!/^\d+$/.test(digitsOnly)) {
      return {
        isValid: false,
        raw,
        e164: '',
        telUri: '',
        whatsappDigits: '',
        displayFormatted: raw,
        errorCode: 'INVALID_FORMAT',
      };
    }

    if (digitsOnly.length < 7) {
      return {
        isValid: false,
        raw,
        e164: '',
        telUri: '',
        whatsappDigits: '',
        displayFormatted: raw,
        errorCode: 'TOO_SHORT',
      };
    }

    if (digitsOnly.length > 15) {
      return {
        isValid: false,
        raw,
        e164: '',
        telUri: '',
        whatsappDigits: '',
        displayFormatted: raw,
        errorCode: 'TOO_LONG',
      };
    }

    // Special validation for +91 Indian numbers: must have 12 digits (+91 + 10-digit number)
    if (digitsOnly.startsWith('91') && digitsOnly.length !== 12) {
      return {
        isValid: false,
        raw,
        e164: '',
        telUri: '',
        whatsappDigits: '',
        displayFormatted: raw,
        errorCode: digitsOnly.length < 12 ? 'TOO_SHORT' : 'TOO_LONG',
      };
    }

    const e164 = `+${digitsOnly}`;
    return {
      isValid: true,
      raw,
      e164,
      telUri: `tel:${e164}`,
      whatsappDigits: digitsOnly,
      displayFormatted: formatDisplayNumber(e164),
    };
  }

  // Local number without '+'
  if (!/^\d+$/.test(cleaned)) {
    return {
      isValid: false,
      raw,
      e164: '',
      telUri: '',
      whatsappDigits: '',
      displayFormatted: raw,
      errorCode: 'INVALID_FORMAT',
    };
  }

  // Strip leading trunk '0' (e.g. 09864012345 -> 9864012345)
  let localDigits = cleaned.replace(/^0+/, '');

  if (localDigits.length < 7) {
    return {
      isValid: false,
      raw,
      e164: '',
      telUri: '',
      whatsappDigits: '',
      displayFormatted: raw,
      errorCode: 'TOO_SHORT',
    };
  }

  if (localDigits.length > 15) {
    return {
      isValid: false,
      raw,
      e164: '',
      telUri: '',
      whatsappDigits: '',
      displayFormatted: raw,
      errorCode: 'TOO_LONG',
    };
  }

  const normalizedCc = defaultCountryCode.startsWith('+')
    ? defaultCountryCode
    : `+${defaultCountryCode}`;
  const ccDigits = normalizedCc.slice(1);

  let e164: string;
  if (localDigits.length === 10) {
    // Standard 10-digit Indian mobile / subscriber number
    e164 = `${normalizedCc}${localDigits}`;
  } else if (localDigits.startsWith(ccDigits) && localDigits.length === ccDigits.length + 10) {
    // e.g. 919864012345 without '+'
    e164 = `+${localDigits}`;
  } else {
    // Other valid length international digits without '+'
    e164 = `+${localDigits}`;
  }

  const whatsappDigits = e164.slice(1);
  return {
    isValid: true,
    raw,
    e164,
    telUri: `tel:${e164}`,
    whatsappDigits,
    displayFormatted: formatDisplayNumber(e164),
  };
}

/**
 * Formats E.164 number cleanly for elderly readability (e.g. +91 98640 12345).
 */
export function formatDisplayNumber(e164: string): string {
  if (!e164) return '';
  if (e164.startsWith('+91') && e164.length === 13) {
    return `+91 ${e164.slice(3, 8)} ${e164.slice(8)}`;
  }
  return e164;
}

/**
 * Builds a WhatsApp click-to-chat/call URL (`https://wa.me/<digits>`).
 */
export function buildWhatsAppUrl(e164OrRaw: string, message?: string): string | null {
  const normalized = normalizePhoneToE164(e164OrRaw);
  if (!normalized.isValid || !normalized.whatsappDigits) return null;
  const base = `https://wa.me/${normalized.whatsappDigits}`;
  if (message && message.trim()) {
    return `${base}?text=${encodeURIComponent(message.trim())}`;
  }
  return base;
}

/**
 * Validates and resolves an optional external video-call fallback link (Google Meet / Jitsi / WhatsApp).
 */
export function resolveVideoCallFallbackUrl(
  customVideoUrl: string | undefined,
  phoneOrUserId: string,
  patientName?: string
): string | null {
  const trimmed = typeof customVideoUrl === 'string' ? customVideoUrl.trim() : '';
  if (trimmed && /^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }

  // Fallback to WhatsApp URL with friendly prefilled video-call request if phone is valid
  const greeting = patientName
    ? `Hello, ${patientName} would like to start a video call with you via NER-MIND.`
    : 'Hello, I would like to start a video call with you via NER-MIND.';
  return buildWhatsAppUrl(phoneOrUserId, greeting);
}
