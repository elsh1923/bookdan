import { useEffect, useState } from 'react';
import { OTP_COOLDOWN_MS, resendWaitSeconds } from '@bookdan/domain';

/**
 * The seconds left before another code may be asked for, counting down once a second. sentAt is when the last code was sent (ms) or null.
 * fromServer turns the server's "wait N seconds" into a sentAt, so the countdown agrees with it.
 */
export function useResendWait(sentAt: number | null) {
  const [now, setNow] = useState(() => Date.now());
  const left = resendWaitSeconds(sentAt, now);
  useEffect(() => {
    if (sentAt === null) return;
    setNow(Date.now());
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (resendWaitSeconds(sentAt, t) === 0) clearInterval(id);
    }, 1000);
    return () => clearInterval(id);
  }, [sentAt]);
  return left;
}

export const sentAtFromServer = (retryAfterSeconds: number, now = Date.now()) => now - OTP_COOLDOWN_MS + retryAfterSeconds * 1000;
