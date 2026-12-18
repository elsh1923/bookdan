import { OTP_COOLDOWN_MS, normalizeEmail, passwordProblem, resendWaitSeconds, type Identity } from '@bookdan/domain';
import { ApiError, type AuthApi, type SignIn, type Tokens } from './types';

/** Any phone or email accepts this code in the mocks. */
export const MOCK_OTP = '123456';

/** The mocks accept Google "ID tokens" of this form (the app uses one when no Google client id is configured). */
export const MOCK_GOOGLE_PREFIX = 'mock-google:';
export const mockGoogleToken = (email: string) => MOCK_GOOGLE_PREFIX + email;
/** The Google account the hotel app's demo knows as hotel staff; any other Google account is refused with NOT_STAFF there. */
export const MOCK_HOTEL_GOOGLE_EMAIL = 'hotel.demo@example.com';

const ACCESS_TTL_MS = 15 * 60_000;
const MAX_PASSWORD_FAILS = 5;
const PASSWORD_LOCK_MS = 15 * 60_000;

/** What the mock server knows about one address: its password, whether Google opens it, guesses and sessions. */
interface MockAccount {
  password: string | null;
  google: boolean;
  fails: number;
  lockedUntil: number;
  /** Phones and browsers signed in (the mock cannot see them: each sign-in counts as one). */
  sessions: number;
}

/**
 * Sign-in, token expiry and refresh for the mock servers (guest and partner share it).
 * Access tokens expire; a refresh token trades for a new pair until it is revoked.
 * Passwords, Google, the wait between two codes and "sign out other devices" follow the server's rules, kept in memory.
 */
export function createMockAuth(opts: {
  accessTtlMs?: number;
  gate: () => Promise<void>;
  otpCooldownMs?: number;
  now?: () => number;
  /**
   * The hotel app's rules: it never makes an account, so Continue with Google and a first password are for accounts that already exist
   * (the demo's staff) and everyone else gets NOT_STAFF, as on the real server. googleEmails are the Google accounts the demo knows as staff.
   */
  hotelApp?: { googleEmails: string[] };
}) {
  const accessTtl = opts.accessTtlMs ?? ACCESS_TTL_MS;
  const cooldown = opts.otpCooldownMs ?? OTP_COOLDOWN_MS;
  const now = opts.now ?? Date.now;
  let token: string | null = null;
  let accessInvalidBefore = 0;
  let refreshInvalidBefore = 0;
  const accounts = new Map<string, MockAccount>();
  const lastCode = new Map<string, number>();
  /** Which account each Google account opens (its own email's, unless it was linked to another one). */
  const googleOwner = new Map<string, string>();
  const notStaff = () => new ApiError('NOT_STAFF', 'This account is not registered with a hotel');

  const account = (value: string): MockAccount => {
    let a = accounts.get(value);
    if (!a) accounts.set(value, (a = { password: null, google: false, fails: 0, lockedUntil: 0, sessions: 0 }));
    return a;
  };

  const issue = (value: string): Tokens => {
    const t = now();
    return { token: `tok_${t}_${value}`, refresh_token: `ref_${t}_${value}` };
  };

  const signIn = (identity: Identity): SignIn => {
    const a = account(identity.value);
    a.sessions += 1;
    return { ...issue(identity.value), identity, has_password: a.password !== null, google_linked: a.google };
  };

  const checkCode = (code: string) => {
    if (code !== MOCK_OTP) throw new ApiError('INVALID_OTP', 'Wrong code');
  };

  const checkNew = (pw: string) => {
    if (passwordProblem(pw)) throw new ApiError('WEAK_PASSWORD', 'Use a password of 8 to 72 characters');
  };

  const googleEmail = (idToken: string): string => {
    const email = idToken.startsWith(MOCK_GOOGLE_PREFIX) ? normalizeEmail(idToken.slice(MOCK_GOOGLE_PREFIX.length)) : null;
    if (!email) throw new ApiError('INVALID_GOOGLE_TOKEN', 'Google sign-in could not be confirmed');
    return email;
  };

  function identityOf(): string {
    const m = token?.match(/^tok_(\d+)_(.+)$/);
    if (!m) throw new ApiError('UNAUTHENTICATED', 'Sign in required');
    const iat = Number(m[1]);
    if (now() - iat >= accessTtl || iat < accessInvalidBefore) throw new ApiError('UNAUTHENTICATED', 'Session expired');
    return m[2];
  }

  const api: AuthApi = {
    setToken(t) {
      token = t;
    },
    async requestOtp(identity: Identity) {
      await opts.gate();
      if (identity.type === 'phone' && !/^\+251[79]\d{8}$/.test(identity.value)) throw new ApiError('INVALID_PHONE', 'Invalid phone number');
      if (identity.type === 'email' && !normalizeEmail(identity.value)) throw new ApiError('INVALID_EMAIL', 'Invalid email address');
      const wait = resendWaitSeconds(lastCode.get(identity.value) ?? null, now(), cooldown);
      if (wait > 0) throw new ApiError('TOO_MANY_REQUESTS', `Wait ${wait} seconds before asking for another code`, undefined, { retry_after_seconds: wait });
      lastCode.set(identity.value, now());
    },
    async verifyOtp(identity, code) {
      await opts.gate();
      checkCode(code);
      // A phone and an email can never collide, so each identity owns its own data in the mock.
      return signIn(identity);
    },
    async signInWithGoogle(idToken) {
      await opts.gate();
      const email = googleEmail(idToken);
      const owner = googleOwner.get(email) ?? email;
      if (opts.hotelApp && !accounts.has(owner) && !opts.hotelApp.googleEmails.includes(email)) throw notStaff();
      googleOwner.set(email, owner);
      account(owner).google = true;
      return signIn(owner.includes('@') ? { type: 'email', value: owner } : { type: 'phone', value: owner });
    },
    async loginWithPassword(identity, password) {
      await opts.gate();
      const a = account(identity.value);
      if (a.lockedUntil > now()) throw new ApiError('TOO_MANY_REQUESTS', 'Too many wrong passwords. Try again in 15 minutes, or sign in with a code.');
      if (a.password === null || a.password !== password) {
        a.fails += 1;
        if (a.fails >= MAX_PASSWORD_FAILS) {
          a.fails = 0;
          a.lockedUntil = now() + PASSWORD_LOCK_MS;
        }
        throw new ApiError('INVALID_CREDENTIALS', 'The email, phone number or password is wrong');
      }
      a.fails = 0;
      return signIn(identity);
    },
    async registerWithPassword(identity, code, password) {
      await opts.gate();
      checkNew(password);
      checkCode(code);
      if (opts.hotelApp && !accounts.has(identity.value)) throw notStaff();
      const a = account(identity.value);
      if (a.password !== null) throw new ApiError('PASSWORD_EXISTS', 'This account already has a password');
      a.password = password;
      return signIn(identity);
    },
    async resetPassword(identity, code, newPassword) {
      await opts.gate();
      checkNew(newPassword);
      checkCode(code);
      const a = accounts.get(identity.value);
      if (!a) throw new ApiError('NO_ACCOUNT', 'No account uses this email or phone number');
      a.password = newPassword;
      a.fails = 0;
      a.lockedUntil = 0;
      a.sessions = 0;
      // Every session ends, as on the server.
      accessInvalidBefore = now() + 1;
      refreshInvalidBefore = now() + 1;
    },
    async logoutOtherDevices() {
      await opts.gate();
      const a = account(identityOf());
      const revoked = Math.max(0, a.sessions - 1);
      a.sessions = Math.min(a.sessions, 1);
      return { revoked };
    },
    async logout() {
      // nothing to end on the mock server
    },
    async getAppConfig() {
      return { app: 'guest', min_version: '', download_url: '' }; // the mock never asks anyone to update
    },
    async refresh(refreshToken) {
      await opts.gate();
      const m = refreshToken.match(/^ref_(\d+)_(.+)$/);
      if (!m || Number(m[1]) < refreshInvalidBefore) throw new ApiError('UNAUTHENTICATED', 'Please sign in again');
      return issue(m[2]);
    },
  };

  return {
    api,
    /** The signed-in identity's value, or an UNAUTHENTICATED error when missing or expired. */
    identityOf,
    /** Which other ways an address can sign in. */
    methodsOf(value: string) {
      const a = accounts.get(value);
      return { has_password: !!a?.password, google_linked: !!a?.google, google_available: true };
    },
    /** PUT /me/password for the signed-in address. */
    setPassword(value: string, change: { new_password: string; current_password?: string }) {
      checkNew(change.new_password);
      const a = account(value);
      if (a.password !== null) {
        if (a.lockedUntil > now()) throw new ApiError('TOO_MANY_REQUESTS', 'Too many wrong passwords. Try again in 15 minutes.');
        if (change.current_password !== a.password) {
          a.fails += 1;
          if (a.fails >= MAX_PASSWORD_FAILS) {
            a.fails = 0;
            a.lockedUntil = now() + PASSWORD_LOCK_MS;
          }
          throw new ApiError('WRONG_PASSWORD', 'Your current password is wrong');
        }
      }
      a.password = change.new_password;
      a.fails = 0;
    },
    /** POST /me/identities/google for the signed-in address. */
    linkGoogle(value: string, idToken: string) {
      const email = googleEmail(idToken);
      const owner = googleOwner.get(email);
      if (owner === value) return;
      if (owner) throw new ApiError('IDENTITY_IN_USE', 'That Google account already signs in to another account');
      const a = account(value);
      if (a.google) throw new ApiError('ALREADY_HAS_IDENTITY', 'Your account already has a Google account linked');
      googleOwner.set(email, value);
      a.google = true;
    },
    expireAccessToken() {
      accessInvalidBefore = now() + 1;
    },
    revokeRefreshToken() {
      accessInvalidBefore = now() + 1;
      refreshInvalidBefore = now() + 1;
    },
  };
}
