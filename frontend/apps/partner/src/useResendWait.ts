import { useEffect, useState } from 'react';
import { resendWaitSeconds } from '@bookdan/domain';

/**
 * The seconds left before another code may be asked for, counting down once a second (30 after a code is sent). sentAt is when the last
 * code was sent (ms) or null; start it from the server's own wait with resendSentAt, so the countdown agrees with the server.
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
