import { useState } from 'react';
import { View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@bookdan/api-client';
import type { Booking } from '@bookdan/domain';
import { useTranslation } from '@bookdan/i18n';
import { Button, T, colors, spacing } from '@bookdan/ui';
import { api } from './api';
import { confirmAction } from './confirm';

/** Gives up an unpaid hold, after asking, so the rooms are free at once instead of when its 15 minutes run out. */
export function ReleaseHold({ booking, onChanged, onRefused }: { booking: Booking; onChanged: (b: Booking) => void; /** The server says it is not a hold any more: show what it is now. */ onRefused: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function release() {
    setBusy(true);
    setError(null);
    try {
      onChanged(await api.releaseHold(booking.id));
      qc.invalidateQueries({ queryKey: ['search'] }); // the freed rooms show in search again
      onRefused();
    } catch (e) {
      const code = e instanceof ApiError ? e.code : '';
      setError(t(code === 'NETWORK' ? 'results.offline_body' : code === 'INVALID_STATE' ? 'booking.release_not_held' : 'booking.release_failed'));
      if (code === 'INVALID_STATE') onRefused();
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ marginTop: spacing.md }}>
      <Button
        variant="ghost"
        icon="close-circle-outline"
        title={t('booking.release_button')}
        loading={busy}
        onPress={() => confirmAction({ title: t('booking.release_title'), body: t('booking.release_body'), confirm: t('booking.release_confirm'), cancel: t('booking.release_keep'), destructive: true, onConfirm: release })}
      />
      {error ? <T variant="small" color={colors.danger} style={{ textAlign: 'center' }} accessibilityLiveRegion="polite">✕ {error}</T> : null}
    </View>
  );
}
