import { useState } from 'react';
import { Pressable, type TextInputProps } from 'react-native';
import { useTranslation } from '@bookdan/i18n';
import { T, colors, spacing } from '@bookdan/ui';
import { Field } from './Field';

/** A password input with Show / Hide. newPassword asks password managers to suggest a strong one instead of filling the saved one. */
export function PasswordField({ newPassword, ...props }: TextInputProps & { label: string; hint?: string; error?: string | null; newPassword?: boolean }) {
  const { t } = useTranslation();
  const [shown, setShown] = useState(false);
  return (
    <Field
      {...props}
      secureTextEntry={!shown}
      autoCapitalize="none"
      autoCorrect={false}
      autoComplete={newPassword ? 'new-password' : 'current-password'}
      textContentType={newPassword ? 'newPassword' : 'password'}
      accessory={
        <Pressable
          onPress={() => setShown((s) => !s)}
          accessibilityRole="button"
          accessibilityLabel={t(shown ? 'auth.hide_password' : 'auth.show_password')}
          hitSlop={8}
          style={{ marginTop: spacing.xs, minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.sm }}
        >
          <T variant="label" color={colors.primaryInk}>{t(shown ? 'auth.hide_password' : 'auth.show_password')}</T>
        </Pressable>
      }
    />
  );
}
