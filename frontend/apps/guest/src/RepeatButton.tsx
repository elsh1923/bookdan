import { useEffect, useRef, type ReactNode } from 'react';
import { Pressable, type StyleProp, type ViewStyle } from 'react-native';

/** A − or + button: a tap is one step, holding it down keeps stepping, so a group booking of many rooms does not need many taps. */
export function RepeatButton({ label, disabled, onStep, style, children }: {
  label: string; disabled?: boolean; onStep: () => void; style?: StyleProp<ViewStyle>; children: ReactNode;
}) {
  const step = useRef(onStep);
  step.current = onStep; // the newest counts, for the steps made while it is held
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stop = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);
  // Reaching the limit ends the holding: a disabled button may never report that the finger was lifted.
  useEffect(() => { if (disabled) stop(); }, [disabled]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={() => step.current()}
      delayLongPress={350}
      onLongPress={() => { stop(); timer.current = setInterval(() => step.current(), 120); }}
      onPressOut={stop}
      style={style}
    >
      {children}
    </Pressable>
  );
}
