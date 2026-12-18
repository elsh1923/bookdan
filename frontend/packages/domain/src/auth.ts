// Sign-in rules the apps share with the server: passwords, the wait between two codes, and where to go after signing in.

/** A password has at least this many characters (letters, as a person counts them). */
export const PASSWORD_MIN_CHARS = 8;
/** bcrypt reads at most 72 bytes: an Amharic letter is three of them, so an all-Amharic password has at most 24 letters. */
export const PASSWORD_MAX_BYTES = 72;
/** The server sends another code to the same address only this long after the last one. */
export const OTP_COOLDOWN_MS = 30_000;

export type PasswordProblem = 'too_short' | 'too_long' | 'blank';

function utf8Bytes(s: string): number {
  let n = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    n += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
  }
  return n;
}

/** What is wrong with a new password, or null when the server will take it (the same rules as the server's WEAK_PASSWORD). */
export function passwordProblem(pw: string): PasswordProblem | null {
  if (pw.trim() === '') return 'blank';
  if ([...pw].length < PASSWORD_MIN_CHARS) return 'too_short';
  if (utf8Bytes(pw) > PASSWORD_MAX_BYTES) return 'too_long';
  return null;
}

/** Whole seconds until another code may be asked for (0 when it may now). sentAt is when the last code was asked for (ms), or null. */
export function resendWaitSeconds(sentAt: number | null, now: number, cooldownMs = OTP_COOLDOWN_MS): number {
  if (sentAt == null) return 0;
  const left = sentAt + cooldownMs - now;
  return left > 0 ? Math.ceil(left / 1000) : 0;
}

/**
 * When a code counts as sent, given that the server says another may be asked for in retryAfter seconds: so a countdown that starts from
 * the server's own wait (a code was sent moments ago, from another tap or device) ends exactly when the server will allow it.
 */
export function resendSentAt(retryAfter: number, now: number, cooldownMs = OTP_COOLDOWN_MS): number {
  return now - cooldownMs + retryAfter * 1000;
}

/** The wait the server asked for in a TOO_MANY_REQUESTS answer (details.retry_after_seconds), or null when it gave none. */
export function retryAfterSeconds(details: unknown): number | null {
  if (!details || typeof details !== 'object') return null;
  const v = (details as Record<string, unknown>).retry_after_seconds;
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.ceil(v) : null;
}

/**
 * Where to go after signing in. Only a path inside the app ("/booking/123") is followed: a full address, "//evil.example" (which a browser
 * reads as another site) or anything else is ignored, so a link cannot send someone elsewhere after they sign in.
 */
export function safeNext(next: unknown): string | null {
  if (typeof next !== 'string') return null;
  if (!next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\') || /[\s\\]/.test(next)) return null;
  return next;
}
