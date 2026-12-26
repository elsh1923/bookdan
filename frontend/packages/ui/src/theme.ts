// Design tokens. Navy carries the structure; gold is the action colour (buttons, selected states), always with navy text on it.
// Gold is too pale to read on white, so text and icons on light surfaces use primaryInk. Red is kept for "saved" and errors.
export const colors = {
  primary: '#E3AE3C', // gold: button fills
  primaryInk: '#865B12', // deep gold for text and icons on white (AA contrast)
  onPrimary: '#0B2455', // text on gold fills
  primaryDark: '#6B480C',
  primarySoft: '#FBF0D6', // tinted backgrounds, selected chips
  accent: '#0F6B4F', // deep green, secondary
  accentSoft: '#E3F2EC',
  ink: '#0B2455', // deep navy for headings and text
  charcoal: '#1E293B', // warm slate for secondary headings
  inkSoft: '#475569', // slate-600 for body copy
  muted: '#64748B', // slate-500 for labels
  line: '#E2E8F0', // slate-200 borders
  borderStrong: '#CBD5E1', // slate-300, the outline of secondary buttons
  hairline: '#F1F5F9', // slate-100 faint separators inside cards
  surface: '#FFFFFF',
  background: '#F4F6FB', // off-white page background
  canvas: '#F4F6FB',
  fill: '#F1F5F9', // inputs inside cards
  deal: '#E3AE3C', // offers and deals share the action colour
  dealInk: '#865B12',
  dealSoft: '#FBF0D6',
  gold: '#E3AE3C', // premium / featured accents
  star: '#F5A524', // ratings
  favorite: '#F43F5E', // saved hearts
  danger: '#C0392B',
  dangerSoft: '#FBE9E7',
  warning: '#B26A00',
  warningSoft: '#FFF1D6',
  success: '#1E7F4F',
  successSoft: '#E1F4EA',
};

// 8pt grid
export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 };

export const radius = { sm: 8, md: 16, lg: 24, pill: 999 };

// Touch targets stay large for quick use at a busy front desk.
export const MIN_TOUCH = 48;

export const fonts = {
  // Noto Sans Ethiopic is bundled by the app so Amharic renders the same on every phone (UI text and labels).
  regular: 'NotoSansEthiopic_400Regular',
  medium: 'NotoSansEthiopic_500Medium',
  bold: 'NotoSansEthiopic_700Bold',
  // Cormorant for hero titles and section headings (Latin only). Amharic keeps the Ethiopic font via DisplayFontContext.
  display: 'CormorantGaramond_700Bold',
  displayMedium: 'CormorantGaramond_600SemiBold',
};

export const shadow = {
  // Ultra-soft and diffused: the card lifts a little, without an outline.
  card: {
    shadowColor: '#0B2455',
    shadowOpacity: 0.06,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 2,
  },
  // A soft gold lift under primary buttons: visible, but not a glow.
  button: {
    shadowColor: '#B8862A',
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
};

// Deep navy surfaces used by the home screen and the tab bar.
export const dark = {
  bg: '#0B2455',
  surface: '#16316A',
  surfaceRaised: '#1C3A74',
  line: 'rgba(148,163,184,0.25)',
  text: '#FFFFFF',
  textSoft: 'rgba(255,255,255,0.78)',
  muted: 'rgba(255,255,255,0.56)',
  accent: '#E3AE3C', // gold for icons and highlights on navy
};

// Gold buttons; navy text on every stop meets 4.5:1.
export const gradients = {
  primary: ['#EDC260', '#E3AE3C', '#D69E2B'] as const,
  // Soft navy mesh behind the home search card: deep navy into slate, with a faint lift.
  header: ['#0B2455', '#0F2C66', '#163675'] as const,
  // Offers strip: a gentle gold blend.
  deal: ['#F0C869', '#E3AE3C'] as const,
};
