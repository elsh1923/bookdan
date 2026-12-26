import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { Button, T } from './components';
import { MIN_TOUCH, colors, fonts, radius, spacing } from './theme';

export interface ChatLine {
  from_hotel: boolean;
  body: string;
  created_at: string;
}

/**
 * The messages of one booking's chat and the box to write in, the same in both apps. The words come from the app (they are translated there).
 * onSend answers null when the message went, or what to tell the person when it did not: the text then stays in the box.
 */
export function ChatThread({ messages, mine, labels, quickReplies, canSend, maxLength, formatTime, onSend }: {
  messages: ChatLine[];
  mine: 'guest' | 'hotel';
  labels: { you: string; them: string; input: string; send: string; empty: string; closed: string; privacy: string };
  quickReplies: string[];
  canSend: boolean;
  maxLength: number;
  formatTime: (iso: string) => string;
  onSend: (text: string) => Promise<string | null>;
}) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const list = useRef<ScrollView>(null);
  const count = messages.length;
  useEffect(() => {
    list.current?.scrollToEnd({ animated: true });
  }, [count]);

  async function send() {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    const failed = await onSend(body);
    setError(failed);
    if (!failed) setText('');
    setBusy(false);
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        ref={list}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm }}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => list.current?.scrollToEnd({ animated: false })}
      >
        <T variant="small" color={colors.muted} style={{ textAlign: 'center' }}>{labels.privacy}</T>
        {count === 0 ? <T color={colors.inkSoft} style={{ textAlign: 'center', marginTop: spacing.xl }}>{labels.empty}</T> : null}
        {messages.map((m, i) => {
          const own = m.from_hotel === (mine === 'hotel');
          return (
            <View
              key={i}
              style={{
                alignSelf: own ? 'flex-end' : 'flex-start',
                maxWidth: '86%',
                padding: spacing.md,
                borderRadius: radius.md,
                backgroundColor: own ? colors.primarySoft : colors.surface,
                borderWidth: 1,
                borderColor: own ? colors.primarySoft : colors.line,
              }}
            >
              <T>{m.body}</T>
              <T variant="label" color={colors.muted} style={{ marginTop: spacing.xs }}>{`${own ? labels.you : labels.them} · ${formatTime(m.created_at)}`}</T>
            </View>
          );
        })}
      </ScrollView>
      <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.lg, gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.background }}>
        {!canSend ? (
          <T color={colors.inkSoft} style={{ textAlign: 'center' }}>{labels.closed}</T>
        ) : (
          <>
            {/* A ready-made sentence only fills the box: the person still reads it and presses Send. */}
            {text === '' ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }} keyboardShouldPersistTaps="handled">
                {quickReplies.map((q) => (
                  <Pressable
                    key={q}
                    accessibilityRole="button"
                    onPress={() => setText(q)}
                    style={{ minHeight: MIN_TOUCH, justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface }}
                  >
                    <T variant="small">{q}</T>
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}
            {error ? <T variant="small" color={colors.danger}>✕ {error}</T> : null}
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm }}>
              <TextInput
                accessibilityLabel={labels.input}
                placeholder={labels.input}
                placeholderTextColor={colors.muted}
                value={text}
                onChangeText={setText}
                maxLength={maxLength}
                multiline
                style={{ flex: 1, minHeight: MIN_TOUCH, maxHeight: 120, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, fontFamily: fonts.regular, fontSize: 16, color: colors.ink }}
              />
              <Button title={labels.send} loading={busy} disabled={text.trim() === ''} onPress={send} />
            </View>
          </>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}
