import type { ResolvedTheme } from './types.ts';

export interface AppTheme {
  mode: ResolvedTheme;
  isDark: boolean;

  // Ambient backdrop (Expressive iOS 26 ocean-teal & sapphire — zero purple)
  bgBase: [string, string, string];
  orbColors: [string, string, string, string];

  // Glass surface fills
  chromeGradient: [string, string];
  chromeBorder: string;
  chromeTopHighlight: string;
  cardGradient: [string, string, string];
  cardBorder: string;
  cardTopHighlight: string;
  cardCancelledGradient: [string, string, string];
  cardCancelledBorder: string;
  pillGradient: [string, string];
  pillBorder: string;
  wellBg: string;
  wellBorder: string;
  wellOnlineBg: string;
  wellOnlineBorder: string;
  wellCancelledBg: string;
  wellCancelledBorder: string;
  modalBg: [string, string, string];
  modalBorder: string;
  modalTopHighlight: string;
  scrim: string;
  blurTint: 'dark' | 'light';

  // Typography
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textInverse: string;

  // Semantic accents (zero purple/violet)
  accent: string;
  accentStrong: string;
  accentSoftBg: string;
  accentSoftBorder: string;
  accentText: string;

  makeup: string;
  makeupSoftBg: string;
  makeupSoftBorder: string;
  makeupText: string;

  danger: string;
  dangerSoftBg: string;
  dangerSoftBorder: string;
  dangerText: string;

  teal: string;
  tealSoftBg: string;
  tealSoftBorder: string;
  tealText: string;

  success: string;
  successSoftBg: string;
  successSoftBorder: string;
  successText: string;

  // Interactive controls
  activeSegBg: [string, string];
  activeSegBorder: string;
  activeDayBg: [string, string];
  activeDayBorder: string;
  todayChipBg: string;
  todayChipText: string;
  inputBg: string;
  inputBorder: string;
  primaryBtnBg: [string, string];
  primaryBtnBorder: string;
  shadowColor: string;
  shadowOpacity: number;
  iconBgHole: string;
  unreadDotRing: string;
  handleBg: string;
}

export const DARK_THEME: AppTheme = {
  mode: 'dark',
  isDark: true,

  bgBase: ['#030D18', '#051A2B', '#041320'],
  orbColors: ['#0369A1', '#0891B2', '#0F766E', '#0284C7'],

  chromeGradient: ['rgba(255, 255, 255, 0.16)', 'rgba(255, 255, 255, 0.05)'],
  chromeBorder: 'rgba(255, 255, 255, 0.24)',
  chromeTopHighlight: 'rgba(255, 255, 255, 0.40)',
  cardGradient: [
    'rgba(255, 255, 255, 0.17)',
    'rgba(255, 255, 255, 0.07)',
    'rgba(14, 116, 144, 0.11)',
  ],
  cardBorder: 'rgba(255, 255, 255, 0.26)',
  cardTopHighlight: 'rgba(255, 255, 255, 0.42)',
  cardCancelledGradient: [
    'rgba(239, 68, 68, 0.14)',
    'rgba(255, 255, 255, 0.06)',
    'rgba(127, 29, 29, 0.12)',
  ],
  cardCancelledBorder: 'rgba(248, 113, 113, 0.34)',
  pillGradient: ['rgba(255, 255, 255, 0.11)', 'rgba(255, 255, 255, 0.04)'],
  pillBorder: 'rgba(255, 255, 255, 0.17)',
  wellBg: 'rgba(3, 13, 24, 0.46)',
  wellBorder: 'rgba(255, 255, 255, 0.11)',
  wellOnlineBg: 'rgba(8, 72, 108, 0.38)',
  wellOnlineBorder: 'rgba(125, 211, 252, 0.26)',
  wellCancelledBg: 'rgba(127, 29, 29, 0.26)',
  wellCancelledBorder: 'rgba(248, 113, 113, 0.26)',
  modalBg: [
    'rgba(9, 27, 45, 0.90)',
    'rgba(6, 20, 35, 0.92)',
    'rgba(7, 28, 38, 0.94)',
  ],
  modalBorder: 'rgba(186, 230, 253, 0.28)',
  modalTopHighlight: 'rgba(255, 255, 255, 0.38)',
  scrim: 'rgba(2, 8, 16, 0.56)',
  blurTint: 'dark',

  textPrimary: '#FFFFFF',
  textSecondary: 'rgba(224, 242, 254, 0.84)',
  textMuted: 'rgba(186, 230, 253, 0.62)',
  textInverse: '#03101D',

  accent: '#38BDF8',
  accentStrong: '#0EA5E9',
  accentSoftBg: 'rgba(56, 189, 248, 0.20)',
  accentSoftBorder: 'rgba(125, 211, 252, 0.44)',
  accentText: '#E0F2FE',

  makeup: '#F59E0B',
  makeupSoftBg: 'rgba(245, 158, 11, 0.20)',
  makeupSoftBorder: 'rgba(251, 191, 36, 0.46)',
  makeupText: '#FDE68A',

  danger: '#EF4444',
  dangerSoftBg: 'rgba(239, 68, 68, 0.20)',
  dangerSoftBorder: 'rgba(248, 113, 113, 0.44)',
  dangerText: '#FECACA',

  teal: '#2DD4BF',
  tealSoftBg: 'rgba(20, 184, 166, 0.20)',
  tealSoftBorder: 'rgba(45, 212, 191, 0.44)',
  tealText: '#99F6E4',

  success: '#10B981',
  successSoftBg: 'rgba(16, 185, 129, 0.18)',
  successSoftBorder: 'rgba(52, 211, 153, 0.40)',
  successText: '#A7F3D0',

  activeSegBg: ['rgba(255, 255, 255, 0.29)', 'rgba(186, 230, 253, 0.15)'],
  activeSegBorder: 'rgba(255, 255, 255, 0.44)',
  activeDayBg: ['rgba(14, 165, 233, 0.42)', 'rgba(2, 132, 199, 0.26)'],
  activeDayBorder: 'rgba(125, 211, 252, 0.62)',
  todayChipBg: '#38BDF8',
  todayChipText: '#03101D',
  inputBg: 'rgba(3, 13, 24, 0.50)',
  inputBorder: 'rgba(255, 255, 255, 0.20)',
  primaryBtnBg: ['#0EA5E9', '#0284C7'],
  primaryBtnBorder: 'rgba(186, 230, 253, 0.55)',
  shadowColor: '#000000',
  shadowOpacity: 0.34,
  iconBgHole: '#0B3552',
  unreadDotRing: '#041220',
  handleBg: 'rgba(255, 255, 255, 0.32)',
};

export const LIGHT_THEME: AppTheme = {
  mode: 'light',
  isDark: false,

  bgBase: ['#D2ECFF', '#E6F6F6', '#F4F9FE'],
  orbColors: ['#38BDF8', '#2DD4BF', '#0EA5E9', '#7DD3FC'],

  chromeGradient: ['rgba(255, 255, 255, 0.78)', 'rgba(240, 249, 255, 0.56)'],
  chromeBorder: 'rgba(255, 255, 255, 0.94)',
  chromeTopHighlight: 'rgba(255, 255, 255, 1)',
  cardGradient: [
    'rgba(255, 255, 255, 0.86)',
    'rgba(245, 251, 255, 0.72)',
    'rgba(232, 247, 248, 0.70)',
  ],
  cardBorder: 'rgba(255, 255, 255, 0.95)',
  cardTopHighlight: 'rgba(255, 255, 255, 1)',
  cardCancelledGradient: [
    'rgba(255, 248, 248, 0.88)',
    'rgba(254, 242, 242, 0.74)',
    'rgba(254, 226, 226, 0.58)',
  ],
  cardCancelledBorder: 'rgba(252, 165, 165, 0.72)',
  pillGradient: ['rgba(255, 255, 255, 0.64)', 'rgba(240, 249, 255, 0.44)'],
  pillBorder: 'rgba(255, 255, 255, 0.88)',
  wellBg: 'rgba(232, 244, 252, 0.72)',
  wellBorder: 'rgba(0, 90, 156, 0.10)',
  wellOnlineBg: 'rgba(224, 242, 254, 0.78)',
  wellOnlineBorder: 'rgba(2, 132, 199, 0.18)',
  wellCancelledBg: 'rgba(254, 226, 226, 0.55)',
  wellCancelledBorder: 'rgba(220, 38, 38, 0.18)',
  modalBg: [
    'rgba(255, 255, 255, 0.92)',
    'rgba(241, 249, 255, 0.92)',
    'rgba(232, 247, 247, 0.94)',
  ],
  modalBorder: 'rgba(255, 255, 255, 0.98)',
  modalTopHighlight: 'rgba(255, 255, 255, 1)',
  scrim: 'rgba(15, 23, 42, 0.24)',
  blurTint: 'light',

  textPrimary: '#0F172A',
  textSecondary: '#334155',
  textMuted: '#64748B',
  textInverse: '#FFFFFF',

  accent: '#005A9C',
  accentStrong: '#0284C7',
  accentSoftBg: 'rgba(0, 90, 156, 0.11)',
  accentSoftBorder: 'rgba(0, 90, 156, 0.24)',
  accentText: '#005A9C',

  makeup: '#D97706',
  makeupSoftBg: 'rgba(245, 158, 11, 0.14)',
  makeupSoftBorder: 'rgba(217, 119, 6, 0.30)',
  makeupText: '#B45309',

  danger: '#DC2626',
  dangerSoftBg: 'rgba(220, 38, 38, 0.11)',
  dangerSoftBorder: 'rgba(220, 38, 38, 0.28)',
  dangerText: '#B91C1C',

  teal: '#0D9488',
  tealSoftBg: 'rgba(13, 148, 136, 0.12)',
  tealSoftBorder: 'rgba(13, 148, 136, 0.28)',
  tealText: '#0F766E',

  success: '#059669',
  successSoftBg: 'rgba(16, 185, 129, 0.12)',
  successSoftBorder: 'rgba(5, 150, 105, 0.28)',
  successText: '#047857',

  activeSegBg: ['rgba(255, 255, 255, 0.96)', 'rgba(240, 249, 255, 0.86)'],
  activeSegBorder: 'rgba(255, 255, 255, 1)',
  activeDayBg: ['#006CB8', '#00508C'],
  activeDayBorder: 'rgba(255, 255, 255, 0.44)',
  todayChipBg: '#005A9C',
  todayChipText: '#FFFFFF',
  inputBg: 'rgba(255, 255, 255, 0.72)',
  inputBorder: 'rgba(15, 23, 42, 0.12)',
  primaryBtnBg: ['#006CB8', '#00528E'],
  primaryBtnBorder: 'rgba(255, 255, 255, 0.40)',
  shadowColor: '#0C4A6E',
  shadowOpacity: 0.12,
  iconBgHole: '#FFFFFF',
  unreadDotRing: '#FFFFFF',
  handleBg: 'rgba(15, 23, 42, 0.18)',
};

export function getAppTheme(mode: ResolvedTheme): AppTheme {
  return mode === 'dark' ? DARK_THEME : LIGHT_THEME;
}
