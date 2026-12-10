/**
 * Privacy scrubbing for crash reports. Runs on every event and breadcrumb before anything leaves the phone, so a report never carries
 * sign-in headers or tokens, one-time codes, phone numbers, email addresses or national ID numbers (or their last four), wherever they sit:
 * headers, request bodies, query strings, breadcrumb data, log messages, exception text or the user context.
 * It has no dependency on the crash SDK, so it is tested here and shared by both apps.
 */

const FILTERED = '[Filtered]';
const MAX_DEPTH = 10;

/**
 * Field names whose value is always removed, compared without case, "-" or "_".
 * "code" is here because the sign-in code travels as `code`; booking codes are not personal, but dropping them is the safe side.
 */
const SENSITIVE_KEYS = [
  'authorization', 'proxyauthorization', 'cookie', 'setcookie', 'xapikey', 'apikey',
  'token', 'accesstoken', 'refreshtoken', 'idtoken', 'pushtoken', 'devicetoken', 'jwt', 'session', 'sessionid',
  'password', 'passwd', 'secret', 'clientsecret',
  'otp', 'code', 'otpcode', 'pin', 'verificationcode',
  'phone', 'phonenumber', 'mobile', 'msisdn', 'tel',
  'email', 'emailaddress', 'mail',
  'idnumber', 'nationalid', 'nationalidnumber', 'fan', 'fin', 'fayda', 'passport', 'passportnumber', 'last4', 'idlast4', 'idnumberlast4',
];
const SENSITIVE = new Set(SENSITIVE_KEYS);

function normKey(key: string): string {
  return key.toLowerCase().replace(/[-_\s]/g, '');
}

/** Whether a field with this name must never be sent. */
export function isSensitiveKey(key: string): boolean {
  const k = normKey(key);
  if (SENSITIVE.has(k)) return true;
  // Any *token, *secret, *password, *phone, *email or *last4 field (guestPhone, staff_email, refreshTokenHash...).
  return /(token|secret|password|phone|email|last4|otp)/.test(k);
}

const TEXT_RULES: [RegExp, string][] = [
  [/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, `Bearer ${FILTERED}`],
  [/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g, FILTERED], // a JWT anywhere in text
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, FILTERED], // email addresses
  // Query-string values of sensitive names: ?code=123456&phone=...
  [/([?&#;](?:[A-Za-z_-]*(?:token|secret|password|phone|email|otp|code|pin|last4|id_number|national_id)[A-Za-z_-]*)=)[^&#\s"']*/gi, `$1${FILTERED}`],
  // key=value, key: value and "key":"value" for sensitive names inside log lines and error messages (refresh_token=..., "id_number":"...").
  [/(["']?\b[A-Za-z_-]*(?:token|secret|password|phone|email|otp|last4|id_number|idnumber|national_id|authorization)[A-Za-z_-]*["']?\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s&,;}"']+)/gi, `$1${FILTERED}`],
  // "code: 123456", "OTP 1234", "pin=0000", "last4 1234" in log lines and error messages.
  [/\b(otp|code|pin|last ?4|last_?four)(\W{1,3})\d{3,8}\b/gi, `$1$2${FILTERED}`],
  // Phone numbers: +251 9xx xxx xxx, 2519xxxxxxxx, 09xxxxxxxx, 07xxxxxxxx (spaces or dashes allowed), and other long international numbers.
  [/(?:\+|\b)251[\s-]?[79]\d{2}[\s-]?\d{3}[\s-]?\d{3}\b/g, FILTERED],
  [/\b0[79]\d{2}[\s-]?\d{3}[\s-]?\d{3}\b/g, FILTERED],
  [/\+\d[\d\s-]{7,16}\d/g, FILTERED],
  // ID numbers (Fayda FAN/FIN and similar): any run of 9 or more digits.
  [/\b\d{9,}\b/g, FILTERED],
  [/\b\d{4}(?:[\s-]\d{4}){2,3}\b/g, FILTERED], // the same written in groups of four
];

/** Removes personal data and secrets from free text. */
export function scrubText(text: string): string {
  let out = text;
  for (const [re, by] of TEXT_RULES) out = out.replace(re, by);
  return out;
}

/** Returns a copy of any JSON-like value with sensitive fields removed and every string scrubbed. */
export function scrubValue<T>(value: T, depth = 0): T {
  if (typeof value === 'string') return scrubText(value) as unknown as T;
  if (value === null || typeof value !== 'object') return value;
  if (depth >= MAX_DEPTH) return FILTERED as unknown as T;
  if (Array.isArray(value)) {
    // Header lists come as [name, value] pairs.
    if (value.length === 2 && typeof value[0] === 'string' && isSensitiveKey(value[0])) return [value[0], FILTERED] as unknown as T;
    return value.map((v) => scrubValue(v, depth + 1)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = isSensitiveKey(k) ? FILTERED : scrubValue(v, depth + 1);
  }
  return out as T;
}

const PASSTHROUGH = ['event_id', 'timestamp', 'start_timestamp', 'level', 'platform', 'release', 'dist', 'environment', 'sdk', 'debug_meta', 'type'] as const;

interface ScrubbableEvent {
  user?: { id?: string | number; [k: string]: unknown } | null;
  request?: { data?: unknown; cookies?: unknown; [k: string]: unknown } | null;
  [k: string]: unknown;
}

/**
 * Scrubs a whole crash event. The user context keeps only its opaque id (no email, phone, name or IP address), request bodies and cookies
 * are dropped outright, and everything else is scrubbed field by field.
 */
export function scrubCrashEvent<E extends object>(original: E): E {
  const event = original as ScrubbableEvent;
  const out = scrubValue({ ...event, user: undefined, request: undefined }) as ScrubbableEvent;
  // The SDK's own bookkeeping carries no personal data and must reach the server intact (a debug id can end in a long run of digits).
  for (const key of PASSTHROUGH) if (key in event) out[key] = event[key];
  if (event.user && event.user.id != null) out.user = { id: event.user.id };
  else delete out.user;
  if (event.request) {
    const { data: _data, cookies: _cookies, ...rest } = event.request;
    out.request = scrubValue(rest);
  } else {
    delete out.request;
  }
  return out as E;
}

/** Scrubs one breadcrumb (navigation, network, console or touch). */
export function scrubBreadcrumb<B extends { message?: string; data?: Record<string, unknown> }>(crumb: B): B {
  const out = { ...crumb };
  if (typeof out.message === 'string') out.message = scrubText(out.message);
  if (out.data) {
    // Network breadcrumbs never keep bodies.
    const { request_body: _req, response_body: _res, body: _body, ...data } = out.data;
    out.data = scrubValue(data);
  }
  return out;
}
