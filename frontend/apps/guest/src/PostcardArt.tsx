// The Postcard drawings: our own flat art of Lalibela, Lake Tana and Addis Ababa, the perforated stamp they sit on, and the
// banner and postmark of the booking ticket. Pure vector shapes, so they stay sharp on every phone and work offline.
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { T, colors, fonts } from '@bookdan/ui';

const NAVY = '#0B2455';
const MID = '#2C4C8C';
const SKY = '#7FA3D9';
const GOLD = '#E3AE3C';
const GOLD_DARK = '#B87F24';
const GOLD_DEEP = '#7C5416';
const GOLD_PALE = '#F8D98F';
const WHITE = '#FFFFFF';

export type City = 'lalibela' | 'bahir' | 'addis';

/** Width and height of each drawing, so a stamp can size itself from its width alone. */
const VIEW: Record<City, [number, number]> = { lalibela: [302, 232], bahir: [130, 76], addis: [130, 76] };

function Lalibela() {
  return (
    <>
      <Rect width={302} height={232} fill={NAVY} />
      <Circle cx={238} cy={42} r={24} fill={GOLD} />
      {[[34, 28], [76, 52], [140, 24], [182, 66], [272, 92], [24, 84]].map(([x, y]) => <Circle key={`${x}-${y}`} cx={x} cy={y} r={1.3} fill={WHITE} />)}
      {/* the drawing was composed a little taller than this frame: lift it */}
      <G transform="translate(0 -44)">
        <Path d="M0 150C40 118 66 142 96 126C132 108 160 140 196 130C236 118 262 134 302 116V276H0Z" fill={MID} />
        <Path d="M0 162L44 156L70 172H232L262 154L302 160V276H0Z" fill={GOLD_DARK} />
        <Path d="M70 172L92 262H212L232 172Z" fill={GOLD_DEEP} />
        <Path d="M44 156L70 172L92 262L0 276V162Z" fill="#D99E30" />
        <Path d="M262 154L232 172L212 262L302 276V160Z" fill="#A87422" />
        <Path d="M92 262H212L302 276H0Z" fill="#8F6219" />
        <Path d="M6 190c20-2 34 4 62 0M4 214c28 3 46-3 72 2M6 240c22-3 50 2 78-1M240 196c18 3 36-2 58 1M230 224c24-3 44 4 66 0" stroke={GOLD_DEEP} strokeWidth={1.4} fill="none" />
        <Path d="M128 108H176V150H218V196H176V258H128V196H86V150H128Z" fill={GOLD} />
        <Path d="M128 108H176V150H218V160H166V118H128Z" fill="#F6CF78" />
        <Path d="M176 196H218V150L228 158V202H186V258H176Z" fill={GOLD_DARK} />
        <Path d="M136 126H168V142H200V188H168V244H136V188H104V142H136ZM144 136H160V150H190V180H160V232H144V180H114V150H144Z" stroke={GOLD_DEEP} strokeWidth={2} fill="none" />
        <Path d="M143 258v-24a9 9 0 0 1 18 0v24zM95 184v-10a5 5 0 0 1 10 0v10zM199 184v-10a5 5 0 0 1 10 0v10z" fill={NAVY} />
        <Path d="M110 262c0-8 3-13 6-13s6 5 6 13z" fill={WHITE} />
        <Circle cx={116} cy={246} r={3.4} fill={WHITE} />
      </G>
    </>
  );
}

/** A papyrus boat (tankwa) on Lake Tana. */
function BahirDar() {
  return (
    <>
      <Rect width={130} height={76} fill={SKY} />
      <Circle cx={106} cy={18} r={9} fill={WHITE} />
      <Path d="M0 38c18-9 34-3 52-8s36 2 48 1 20-4 30 1v10H0z" fill={MID} />
      <Rect y={42} width={130} height={34} fill={NAVY} />
      <Path d="M14 52C24 56 28 60 38 61H88C102 61 110 54 116 42C114 58 102 69 86 69H42C28 69 18 63 14 52Z" fill={GOLD} />
      <Path d="M42 61l-3 8M56 61l-2 8M70 61l-2 8M84 61l-2 8" stroke={GOLD_DARK} strokeWidth={1.2} />
      <Circle cx={58} cy={33} r={4} fill={WHITE} />
      <Path d="M53 61l3-22h5l4 22h-4l-3-13-2 13z" fill={WHITE} />
      <Path d="M74 26L46 70" stroke={WHITE} strokeWidth={1.6} strokeLinecap="round" />
      <Path d="M8 72h18M98 74h24" stroke={SKY} strokeWidth={1.3} strokeLinecap="round" />
    </>
  );
}

function Addis() {
  return (
    <>
      <Rect width={130} height={76} fill={GOLD} />
      <Path d="M0 52c24-24 42-16 62-30s44 8 68-2v56H0z" fill={GOLD_DARK} />
      <Path d="M12 76V48h16v28zM32 76V30h14v46zM50 76V54h20v22zM74 76V40l9-8 9 8v36zM98 76V24h13v52zM114 76V52h16v24z" fill={NAVY} />
      <Path d="M36 36h3v5h-3zM41 36h3v5h-3zM36 46h3v5h-3zM102 32h3v5h-3zM102 42h3v5h-3z" fill={GOLD} />
    </>
  );
}

const ART: Record<City, () => React.JSX.Element> = { lalibela: Lalibela, bahir: BahirDar, addis: Addis };

/** The stamp's outline: a rectangle with round bites all along its edges. */
function perforated(w: number, h: number, r = 4) {
  const side = (length: number, bite: (from: number, to: number) => string) => {
    const n = Math.floor(length / 14);
    const gap = (length - n * r * 2) / (n + 1);
    return Array.from({ length: n }, (_, i) => bite(gap + i * (2 * r + gap), gap + i * (2 * r + gap) + 2 * r)).join('');
  };
  return `M0 0${side(w, (a, b) => `L${a} 0A${r} ${r} 0 0 0 ${b} 0`)}L${w} 0${side(h, (a, b) => `L${w} ${a}A${r} ${r} 0 0 0 ${w} ${b}`)}L${w} ${h}`
    + `${side(w, (a, b) => `L${w - a} ${h}A${r} ${r} 0 0 0 ${w - b} ${h}`)}L0 ${h}${side(h, (a, b) => `L0 ${h - a}A${r} ${r} 0 0 0 0 ${h - b}`)}Z`;
}

/** A perforated stamp of one city, with its name (and a line about it, on the large one). */
export function Stamp({ city, name, line, width, tilt = 0, style }: { city: City; name: string; line?: string; width: number; tilt?: number; style?: StyleProp<ViewStyle> }) {
  const [vw, vh] = VIEW[city];
  const pad = Math.round(width * 0.045) + 4;
  const artW = width - pad * 2;
  const artH = Math.round((artW * vh) / vw);
  const caption = line ? 48 : 34;
  const height = pad + artH + caption;
  const Art = ART[city];
  return (
    <View style={[{ width, height, transform: [{ rotate: `${tilt}deg` }] }, style]}>
      <Svg width={width} height={height + 5} style={{ position: 'absolute' }}>
        {/* a soft shadow in the stamp's own shape, so the bites stay visible on a pale page */}
        <Path d={perforated(width, height)} fill={NAVY} opacity={0.14} transform="translate(0 4)" />
        <Path d={perforated(width, height)} fill={colors.surface} />
      </Svg>
      <View style={{ position: 'absolute', left: pad, top: pad }}>
        <Svg width={artW} height={artH} viewBox={`0 0 ${vw} ${vh}`}>
          <Art />
        </Svg>
      </View>
      <View style={{ position: 'absolute', left: pad, right: pad, top: pad + artH, height: caption, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <T variant="displaySm" numberOfLines={1} style={{ fontSize: line ? 24 : 16, flexShrink: 1 }}>{name}</T>
        {line ? <T variant="label" color={colors.muted} numberOfLines={1} style={{ flexShrink: 1 }}>{line}</T> : null}
      </View>
    </View>
  );
}

/** The wide picture on top of a booking ticket: a house among hills at sunset. */
export function TicketBanner() {
  return (
    <Svg width="100%" height="100%" viewBox="0 0 298 140" preserveAspectRatio="xMidYMid slice">
      <Rect width={298} height={140} fill={GOLD} />
      <Circle cx={226} cy={50} r={32} fill={GOLD_PALE} />
      <Path d="M0 98C40 58 80 92 126 66S220 92 298 56V140H0Z" fill={GOLD_DARK} />
      <Path d="M0 118C60 90 130 126 200 100S270 102 298 94V140H0Z" fill={NAVY} />
      <Path d="M58 110V84L86 64l28 20v26z" fill={NAVY} />
      <Path d="M78 110V96a8 8 0 0 1 16 0v14z" fill={GOLD} />
    </Svg>
  );
}

/** A round postmark with a word in it, like a stamp that has been through the post. */
export function Postmark({ label }: { label: string }) {
  return (
    <View pointerEvents="none" style={{ width: 112, height: 84, transform: [{ rotate: '-12deg' }] }}>
      <Svg width={112} height={84} viewBox="0 0 112 84">
        <Path d="M2 33q9-7 18 0t18 0M2 45q9-7 18 0t18 0M2 57q9-7 18 0t18 0" stroke={GOLD_DARK} strokeWidth={1.8} fill="none" />
        <Circle cx={72} cy={42} r={38} stroke={GOLD_DARK} strokeWidth={1.8} fill="none" />
        <Circle cx={72} cy={42} r={31} stroke={GOLD_DARK} strokeWidth={1.8} fill="none" />
      </Svg>
      <View style={{ position: 'absolute', left: 43, width: 58, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
        <T variant="label" color={colors.primaryInk} numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: fonts.bold, fontSize: 10, textAlign: 'center' }}>{label}</T>
      </View>
    </View>
  );
}
