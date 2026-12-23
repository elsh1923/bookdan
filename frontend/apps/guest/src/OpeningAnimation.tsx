import { ReactNode, useEffect, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  ReduceMotion,
  SharedValue,
  interpolate,
  runOnJS,
  useAnimatedProps,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, ClipPath, Defs, G, LinearGradient, Mask, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { WORDMARK_PATHS } from './wordmarkPaths';

const NAVY = '#0B2455';
const GOLD = '#E3AE3C';
const WHITE = '#FFFFFF';

// The logo's own drawing space: the mark, with the name under it.
const BOX = { x: 147.5, y: 150, w: 520, h: 580 };
const VIEW_BOX = `${BOX.x} ${BOX.y} ${BOX.w} ${BOX.h}`;

// The timeline is counted in steps of the original 30 fps design; END of them play in DURATION_MS.
const END = 160;
const DURATION_MS = 3000;
const FADE_MS = 250;

// The three gold strokes, in drawing order. `length` is the length of the path, used to reveal it.
const STROKES = [
  { d: 'M205 570V330L310 225L415 330', length: 537, from: 8, to: 38 },
  { d: 'M205 570H515a95 95 0 0 0 0-190H465', length: 659, from: 26, to: 52 },
  { d: 'M465 380H495a95 95 0 0 0 0-190H380', length: 444, from: 46, to: 64 },
];
const PANES = [[281, 318], [315, 318], [281, 352], [315, 352]];

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedRect = Animated.createAnimatedComponent(Rect);

/** 0 before `from`, 1 after `to`, eased in between. */
function progress(t: number, from: number, to: number) {
  'worklet';
  const p = Math.min(1, Math.max(0, (t - from) / (to - from)));
  return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
}

function Stroke({ t, d, length, from, to }: { t: SharedValue<number> } & (typeof STROKES)[number]) {
  const animatedProps = useAnimatedProps(() => {
    const p = progress(t.value, from, to);
    // Hidden until it starts, so its round cap doesn't show as a dot.
    return { strokeDashoffset: length * (1 - p), opacity: p > 0 ? 1 : 0 };
  });
  return (
    <AnimatedPath
      d={d}
      fill="none"
      stroke={GOLD}
      strokeWidth={44}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeDasharray={[length, length + 50]}
      animatedProps={animatedProps}
    />
  );
}

/** One part of the logo on its own layer, so it can fade and move as a whole. */
function Layer({ children }: { children: ReactNode }) {
  return (
    <Svg width="100%" height="100%" viewBox={VIEW_BOX} style={StyleSheet.absoluteFill}>
      {children}
    </Svg>
  );
}

/** A part that fades in while sliding from (dx, dy), given in logo units. */
function Enter({ t, from, to, dx = 0, dy = 0, unit, children }: {
  t: SharedValue<number>; from: number; to: number; dx?: number; dy?: number; unit: number; children: ReactNode;
}) {
  const style = useAnimatedStyle(() => {
    const p = progress(t.value, from, to);
    return { opacity: p, transform: [{ translateX: dx * (1 - p) * unit }, { translateY: dy * (1 - p) * unit }] };
  });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, style]}>
      <Layer>{children}</Layer>
    </Animated.View>
  );
}

function Pane({ t, x, y, from, unit, width }: { t: SharedValue<number>; x: number; y: number; from: number; unit: number; width: number }) {
  const style = useAnimatedStyle(() => ({
    opacity: t.value >= from ? 1 : 0,
    // Pops past full size, then settles.
    transform: [{ scale: interpolate(t.value, [from, from + 8, from + 14], [0, 1.2, 1], Extrapolation.CLAMP) }],
  }));
  return (
    <Animated.View style={[{ position: 'absolute', left: (x - BOX.x) * unit, top: (y - BOX.y) * unit, width, height: width }, style]}>
      <Svg width="100%" height="100%" viewBox="0 0 28 28">
        <Rect width={28} height={28} rx={6} fill={WHITE} />
      </Svg>
    </Animated.View>
  );
}

/**
 * The opening animation, shown once when the app starts: the gold line draws the house and the B, the bed and windows
 * arrive, then the name. It stays on screen until the app is ready, then fades away. With "reduce motion" on, the
 * finished logo is shown without moving.
 */
export function OpeningAnimation({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const { width, height } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const boxWidth = Math.min(width * 0.84, height * 0.6, 420);
  const unit = boxWidth / BOX.w;

  const t = useSharedValue(reduceMotion ? END : 0);
  const fade = useSharedValue(1);
  const [played, setPlayed] = useState(reduceMotion);

  useEffect(() => {
    if (reduceMotion) return;
    // ReduceMotion.Never: the setting is already handled above, with the finished logo.
    t.value = withTiming(END, { duration: DURATION_MS, easing: Easing.linear, reduceMotion: ReduceMotion.Never }, (finished) => {
      if (finished) runOnJS(setPlayed)(true);
    });
  }, [reduceMotion, t]);

  useEffect(() => {
    if (!played || !ready) return;
    fade.value = withTiming(0, { duration: FADE_MS, reduceMotion: ReduceMotion.Never }, () => {
      runOnJS(onDone)();
    });
  }, [played, ready, fade, onDone]);

  const screenStyle = useAnimatedStyle(() => ({ opacity: fade.value }));
  const logoStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(t.value, [0, END], [0.965, 1.015]) }],
  }));
  const glowStyle = useAnimatedStyle(() => ({ opacity: progress(t.value, 70, 105) }));
  const base = useAnimatedProps(() => {
    const p = progress(t.value, 52, 70);
    return { x: 409 - 151 * p, width: 302 * p, opacity: p > 0 ? 1 : 0 };
  });
  const shine = useAnimatedProps(() => ({
    x: (interpolate(t.value, [112, 136], [-500, 1300], Extrapolation.CLAMP) + 53) / 1.75,
  }));

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, styles.screen, screenStyle]}
      accessible
      accessibilityRole="image"
      accessibilityLabel="BOOKADDIS"
    >
      <Animated.View style={[{ position: 'absolute', width: boxWidth * 1.7, height: boxWidth * 1.7 }, glowStyle]}>
        <Svg width="100%" height="100%" viewBox="0 0 100 100">
          <Defs>
            <RadialGradient id="openingGlow" cx="50" cy="50" r="50" gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor={GOLD} stopOpacity={0.16} />
              <Stop offset="1" stopColor={GOLD} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Circle cx={50} cy={50} r={50} fill="url(#openingGlow)" />
        </Svg>
      </Animated.View>

      <Animated.View style={[{ width: boxWidth, height: BOX.h * unit }, logoStyle]}>
        <Layer>
          {STROKES.map((stroke) => (
            <Stroke key={stroke.d} t={t} {...stroke} />
          ))}
          <AnimatedRect y={510} height={20} rx={10} fill={WHITE} animatedProps={base} />
        </Layer>

        <Enter t={t} from={62} to={74} dy={-46} unit={unit}>
          <Path
            transform="translate(120.2 184.3) scale(0.54 0.56)"
            fill={WHITE}
            d="M272 500C270 484 280 478 296 481C330 487 366 487 398 481C414 478 424 484 420 500C416 516 418 530 426 544C432 558 422 564 406 561C370 555 330 555 294 561C278 564 270 558 274 542C278 528 275 514 272 500Z"
          />
        </Enter>

        <Enter t={t} from={66} to={84} dx={36} unit={unit}>
          {/* The fold in the blanket is cut out, so the background shows through it. */}
          <Defs>
            <Mask id="openingFold" x="0" y="0" width="800" height="800" maskUnits="userSpaceOnUse">
              <Rect width={800} height={800} fill={WHITE} />
              <Path d="M404 496C404 470 420 450 446 440" fill="none" stroke="#000000" strokeWidth={9} />
            </Mask>
          </Defs>
          <G mask="url(#openingFold)">
            <Path d="M370 496C370 462 398 440 436 440H532a28 28 0 0 1 0 56Z" fill={WHITE} />
          </G>
        </Enter>

        {PANES.map(([x, y], i) => (
          <Pane key={`${x}-${y}`} t={t} x={x} y={y} from={78 + i * 4} unit={unit} width={28 * unit} />
        ))}

        {WORDMARK_PATHS.map((d, i) => (
          <Enter key={i} t={t} from={88 + i * 2} to={104 + i * 2} dy={30} unit={unit}>
            <Path d={d} transform="translate(175.5 700)" fill={i < 4 ? WHITE : GOLD} />
          </Enter>
        ))}

        {/* A light passes once across the name. */}
        <Layer>
          <Defs>
            <ClipPath id="openingName">
              {WORDMARK_PATHS.map((d, i) => (
                <Path key={i} d={d} transform="translate(175.5 700)" />
              ))}
            </ClipPath>
            <LinearGradient id="openingShine" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor={WHITE} stopOpacity={0} />
              <Stop offset="0.5" stopColor={WHITE} stopOpacity={0.55} />
              <Stop offset="1" stopColor={WHITE} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <G clipPath="url(#openingName)">
            <AnimatedRect y={643} width={137} height={80} fill="url(#openingShine)" animatedProps={shine} />
          </G>
        </Layer>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: NAVY, alignItems: 'center', justifyContent: 'center', zIndex: 100, elevation: 100 },
});
