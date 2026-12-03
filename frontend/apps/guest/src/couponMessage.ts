import type { ApiError } from '@bookdan/api-client';

/** Why a coupon was refused, in the app's language. The server names the reason; its own English sentence is used if it does not (an older server). */
export function couponMessage(e: unknown, t: (key: string, options?: Record<string, unknown>) => string): string {
  const { details, message } = e as ApiError;
  const reason = (details as { reason?: unknown } | undefined)?.reason;
  return typeof reason === 'string' ? t(`checkout.coupon_err_${reason}`, { defaultValue: message }) : message;
}
