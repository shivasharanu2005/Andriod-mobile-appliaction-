let fallbackCounter = 0;

/**
 * Generates a unique RFC-4122 v4 UUID safely across both secure contexts (HTTPS/localhost)
 * and non-secure HTTP LAN URLs / older Android WebViews where `crypto.randomUUID` may be undefined.
 */
export function safeRandomUUID(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }
  } catch {
    // Fall through to deterministic-time fallback
  }
  fallbackCounter = (fallbackCounter + 1) % 0xffff;
  const nowHex = Date.now().toString(16).padStart(12, '0');
  const cntHex = fallbackCounter.toString(16).padStart(4, '0');
  return `${nowHex.slice(0, 8)}-${nowHex.slice(8, 12)}-4000-8000-${cntHex}${Math.random().toString(16).slice(2, 10).padEnd(8, '0').slice(0, 8)}`;
}
