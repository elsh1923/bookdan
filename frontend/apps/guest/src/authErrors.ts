import type { TFunction } from 'i18next';
import { ApiError } from '@bookdan/api-client';
import { retryAfterSeconds, type PasswordProblem } from '@bookdan/domain';

/** The person's words for a sign-in error. context: what was being done (a lock while signing in with a password reads differently). */
export function authMessage(t: TFunction, e: unknown, context: 'code' | 'password' | 'google' | 'link' = 'code'): string {
  if (!(e instanceof ApiError)) return context === 'google' ? t('auth.google_failed') : t('results.error_body');
  switch (e.code) {
    case 'NETWORK': return t('results.offline_body');
    case 'INVALID_OTP': return t('auth.invalid_code_resend');
    case 'INVALID_PHONE': return t('auth.invalid_phone');
    case 'INVALID_EMAIL': return t('auth.invalid_email');
    case 'PHONE_SIGNIN_OFF': return context === 'link' ? t('link.phone_off') : t('auth.phone_off');
    case 'SEND_FAILED': return t('auth.send_failed');
    case 'TOO_MANY_REQUESTS': {
      if (context === 'password') return t('auth.locked');
      const s = retryAfterSeconds(e.details);
      return s ? t('auth.wait_resend', { seconds: s }) : t('auth.too_many');
    }
    case 'INVALID_CREDENTIALS': return t('auth.bad_credentials');
    case 'WEAK_PASSWORD': return t('auth.new_password_hint');
    case 'WRONG_PASSWORD': return t('link.wrong_password');
    case 'PASSWORD_EXISTS': return t('auth.password_exists');
    case 'NO_ACCOUNT': return t('auth.no_account');
    case 'GOOGLE_SIGNIN_OFF': return t('auth.google_off');
    case 'INVALID_GOOGLE_TOKEN':
    case 'GOOGLE_UNAVAILABLE': return t('auth.google_failed');
    case 'GOOGLE_EMAIL_UNVERIFIED': return t('auth.google_unverified');
    case 'IDENTITY_IN_USE': return context === 'google' ? t('auth.google_in_use') : t('link.google_in_use');
    case 'ALREADY_HAS_IDENTITY': return context === 'google' ? t('link.google_already') : t('link.already');
    case 'IDENTITY_NOT_MERGEABLE': return t('link.not_mergeable');
    default: return t('results.error_body');
  }
}

export function passwordMessage(t: TFunction, problem: PasswordProblem): string {
  return t(problem === 'too_short' ? 'auth.weak_too_short' : problem === 'too_long' ? 'auth.weak_too_long' : 'auth.weak_blank');
}
