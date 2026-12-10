import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import type { Settings } from '@tijori/capture';
import { usePersisted } from './persisted';

/** The approved Tijori design's palette, copied from the design canvas (pam/theme.js). Light and
 *  dark variants share role names, so a screen never branches on the mode itself. */
export type Decor = 'none' | 'snow' | 'sparkle' | 'stars';

export interface Palette {
  dark: boolean;
  /** The Modern design: brighter colours, rounder cards, motion. Basic is the original look. */
  modern: boolean;
  /** Card corner radius. */
  radius: number;
  /** Hero card gradient, left to right. */
  hero: [string, string, string];
  /** Text on an accent-coloured fill. */
  onAccent: string;
  /** What drifts over the hero card: nothing, falling snow, sparkles or twinkling stars. */
  decor: Decor;
  bg: string;
  card: string;
  text: string;
  sub: string;
  sub2: string;
  fill: string;
  bar: string;
  line: string;
  sep: string;
  accent: string;
  chev: string;
  on: string;
  off: string;
  pos: string;
  neg: string;
  track: string;
  scrim: string;
  toastBg: string;
  toastFg: string;
  toastLink: string;
  segOn: string;
}

const LIGHT: Palette = {
  dark: false,
  modern: false,
  onAccent: '#FFFFFF',
  decor: 'none',
  radius: 16,
  hero: ['#0A66D6', '#0A66D6', '#0A66D6'],
  bg: '#F2F2F7',
  card: '#FFFFFF',
  text: '#000000',
  sub: '#6C6C70',
  sub2: '#3C3C43',
  fill: '#E3E3E8',
  bar: 'rgba(249,249,249,0.94)',
  line: '#C6C6C8',
  sep: '#E5E5EA',
  accent: '#0A66D6',
  chev: '#AEAEB2',
  on: '#1E9E4A',
  off: '#E3E3E8',
  pos: '#1E7F3A',
  neg: '#B3261E',
  track: '#E5E5EA',
  scrim: 'rgba(0,0,0,0.4)',
  toastBg: '#1C1C1E',
  toastFg: '#FFFFFF',
  toastLink: '#4C9BFF',
  segOn: '#FFFFFF',
};

const DARK: Palette = {
  dark: true,
  modern: false,
  onAccent: '#FFFFFF',
  decor: 'none',
  radius: 16,
  hero: ['#4C9BFF', '#4C9BFF', '#4C9BFF'],
  bg: '#000000',
  card: '#1C1C1E',
  text: '#FFFFFF',
  sub: '#98989F',
  sub2: '#D1D1D6',
  fill: '#2C2C2E',
  bar: 'rgba(22,22,24,0.94)',
  line: '#38383A',
  sep: '#38383A',
  accent: '#4C9BFF',
  chev: '#5A5A5F',
  on: '#30D158',
  off: '#39393D',
  pos: '#5EDB7F',
  neg: '#FF6961',
  track: '#2C2C2E',
  scrim: 'rgba(0,0,0,0.6)',
  toastBg: '#E5E5EA',
  toastFg: '#000000',
  toastLink: '#0A66D6',
  segOn: '#636366',
};

const MODERN_LIGHT: Palette = {
  dark: false,
  modern: true,
  onAccent: '#FFFFFF',
  decor: 'none',
  radius: 22,
  hero: ['#5B3DF5', '#A43BF0', '#F0478F'],
  bg: '#F5F4FC',
  card: '#FFFFFF',
  text: '#15122B',
  sub: '#6B6886',
  sub2: '#3A3654',
  fill: '#ECE9FC',
  bar: 'rgba(255,255,255,0.95)',
  line: '#E4E1F5',
  sep: '#EFEDF8',
  accent: '#6447F5',
  chev: '#B5B2CC',
  on: '#16B364',
  off: '#E3E1F2',
  pos: '#0F9F5A',
  neg: '#E5484D',
  track: '#ECE9FC',
  scrim: 'rgba(15,10,40,0.45)',
  toastBg: '#15122B',
  toastFg: '#FFFFFF',
  toastLink: '#A996FF',
  segOn: '#6447F5',
};

const MODERN_DARK: Palette = {
  dark: true,
  modern: true,
  onAccent: '#FFFFFF',
  decor: 'none',
  radius: 22,
  hero: ['#4A30E0', '#8C2FE0', '#D93A80'],
  bg: '#0B0A16',
  card: '#17152A',
  text: '#F5F3FF',
  sub: '#9C98B8',
  sub2: '#D6D3EC',
  fill: '#24213D',
  bar: 'rgba(23,21,42,0.95)',
  line: '#2E2A4A',
  sep: '#2A2744',
  accent: '#8B74FF',
  chev: '#5D5A78',
  on: '#3DDC84',
  off: '#34304F',
  pos: '#4ADE80',
  neg: '#FF6B6B',
  track: '#24213D',
  scrim: 'rgba(0,0,0,0.6)',
  toastBg: '#ECE9FC',
  toastFg: '#15122B',
  toastLink: '#6447F5',
  segOn: '#8B74FF',
};

/** A Modern theme's own colours; the rest comes from the shared Modern base. */
interface Look {
  bg: string;
  card?: string;
  text: string;
  sub: string;
  sub2: string;
  fill: string;
  line: string;
  sep: string;
  accent: string;
  chev: string;
  toastBg: string;
  toastLink: string;
  hero: [string, string, string];
  onAccent?: string;
  decor?: Decor;
}

function modernLight(l: Look): Palette {
  return {
    ...MODERN_LIGHT,
    ...l,
    card: l.card ?? '#FFFFFF',
    track: l.fill,
    off: l.fill,
    segOn: l.accent,
    onAccent: l.onAccent ?? '#FFFFFF',
    decor: l.decor ?? 'none',
    toastFg: '#FFFFFF',
  };
}

/** The dark side of a light Modern theme: a shared night base, the theme's own hero and a brighter accent. */
function modernDarkOf(light: Palette, accent: string): Palette {
  return {
    ...MODERN_DARK,
    hero: light.hero,
    decor: light.decor,
    accent,
    segOn: accent,
    toastLink: accent,
    bg: '#0B0B12',
    card: '#17161F',
    text: '#F5F4F8',
    sub: '#9C9AA8',
    sub2: '#D3D1DC',
    fill: '#24222E',
    track: '#24222E',
    off: '#34323F',
    line: '#2E2C3A',
    sep: '#2A2836',
    chev: '#5C5A6A',
    toastBg: '#ECEAF2',
    toastFg: '#15141C',
  };
}

/** A theme that is always dark, whatever the phone's setting. */
function modernNight(l: Look): Palette {
  return { ...MODERN_DARK, ...l, card: l.card ?? '#141726', track: l.fill, off: l.fill, segOn: l.accent, onAccent: l.onAccent ?? '#FFFFFF', decor: l.decor ?? 'none', toastFg: '#FFFFFF' };
}

const MINT = modernLight({
  bg: '#F1F7F4',
  text: '#0E2A22',
  sub: '#5B7069',
  sub2: '#2E4A41',
  fill: '#E2F3EA',
  line: '#DCEAE3',
  sep: '#E8F1EC',
  accent: '#0E9F6E',
  chev: '#A9BDB5',
  toastBg: '#0E2A22',
  toastLink: '#FF8A65',
  hero: ['#0E9F6E', '#14B8A6', '#38BDF8'],
});
const CHRISTMAS = modernLight({
  bg: '#F8F4EE',
  text: '#1D2A1F',
  sub: '#66705F',
  sub2: '#3A4636',
  fill: '#F1E7DD',
  line: '#E6DCCF',
  sep: '#EFE7DE',
  accent: '#C8102E',
  chev: '#C9BFB3',
  toastBg: '#1D2A1F',
  toastLink: '#F2C14E',
  hero: ['#0B5D3B', '#14804F', '#C8102E'],
  decor: 'snow',
});
const DIWALI = modernLight({
  bg: '#FFF6EA',
  text: '#2B1406',
  sub: '#7A5A44',
  sub2: '#4D2E1A',
  fill: '#FDE8CF',
  line: '#EFDCC4',
  sep: '#F6E6D2',
  accent: '#D9480F',
  chev: '#D6C2AD',
  toastBg: '#2B1406',
  toastLink: '#FFD43B',
  hero: ['#7A1F5C', '#D9480F', '#F59F00'],
  decor: 'sparkle',
});
const EID = modernLight({
  bg: '#F2F7F3',
  text: '#0F241B',
  sub: '#5D7066',
  sub2: '#2C463B',
  fill: '#E0EFE8',
  line: '#D9E7DF',
  sep: '#E6F0EA',
  accent: '#0F766E',
  chev: '#B3C4BB',
  toastBg: '#0F241B',
  toastLink: '#E9C46A',
  hero: ['#064E3B', '#0F766E', '#C9A227'],
  decor: 'stars',
});
const MIDNIGHT = modernNight({
  bg: '#07080F',
  text: '#F2F4FF',
  sub: '#8B90A8',
  sub2: '#C9CDE0',
  fill: '#1C2033',
  line: '#262B45',
  sep: '#1E2235',
  accent: '#7C6CFF',
  chev: '#3A3F5C',
  toastBg: '#262B52',
  toastLink: '#C6FF4D',
  hero: ['#1E1B4B', '#4338CA', '#06B6D4'],
});
const NEW_YEAR = modernNight({
  bg: '#0A0910',
  card: '#16141F',
  text: '#F8F4EA',
  sub: '#9C97A8',
  sub2: '#D6D0C2',
  fill: '#221F2E',
  line: '#2E2A3C',
  sep: '#221F2E',
  accent: '#E9C46A',
  onAccent: '#1A1406',
  chev: '#45405A',
  toastBg: '#2A2340',
  toastLink: '#FFD166',
  hero: ['#1B1530', '#4A3880', '#C9A227'],
  decor: 'stars',
});

export type ThemeId = 'basic' | 'aurora' | 'mint' | 'midnight' | 'christmas' | 'diwali' | 'newyear' | 'eid';

export interface ThemeInfo {
  id: ThemeId;
  name: string;
  hint: string;
  festive: boolean;
  light: Palette;
  /** Absent for a theme that is always dark. */
  dark?: Palette;
}

/** Every theme, in the order Settings shows them. */
export const THEMES: ThemeInfo[] = [
  { id: 'basic', name: 'Basic', hint: 'The original, calm and plain', festive: false, light: LIGHT, dark: DARK },
  { id: 'aurora', name: 'Aurora', hint: 'Violet to pink', festive: false, light: MODERN_LIGHT, dark: MODERN_DARK },
  { id: 'mint', name: 'Fresh Mint', hint: 'Green to sky', festive: false, light: MINT, dark: modernDarkOf(MINT, '#34D399') },
  { id: 'midnight', name: 'Midnight Neon', hint: 'Always dark, cyan glow', festive: false, light: MIDNIGHT },
  { id: 'christmas', name: 'Christmas', hint: 'Pine, berry red, snow', festive: true, light: CHRISTMAS, dark: modernDarkOf(CHRISTMAS, '#FF4D5E') },
  { id: 'diwali', name: 'Diwali', hint: 'Marigold, magenta, sparkle', festive: true, light: DIWALI, dark: modernDarkOf(DIWALI, '#FF8C42') },
  { id: 'newyear', name: 'New Year', hint: 'Night sky and gold', festive: true, light: NEW_YEAR },
  { id: 'eid', name: 'Eid', hint: 'Emerald and gold', festive: true, light: EID, dark: modernDarkOf(EID, '#2DD4BF') },
];

export const themeInfo = (id: string): ThemeInfo => THEMES.find((t) => t.id === id) ?? THEMES[0]!;

export type Tone = 'green' | 'blue' | 'orange' | 'purple' | 'red' | 'gray' | 'pink' | 'teal';

const TONES: Record<'light' | 'dark' | 'modernLight' | 'modernDark', Record<Tone, [string, string]>> = {
  modernLight: {
    green: ['#DCFCE7', '#16A34A'],
    blue: ['#DBEAFE', '#2563EB'],
    orange: ['#FFEDD5', '#EA580C'],
    purple: ['#EDE9FE', '#7C3AED'],
    red: ['#FFE4E6', '#E11D48'],
    gray: ['#F1F0F7', '#4B4868'],
    pink: ['#FCE7F3', '#DB2777'],
    teal: ['#CCFBF1', '#0D9488'],
  },
  modernDark: {
    green: ['rgba(52,211,153,0.2)', '#4ADE80'],
    blue: ['rgba(96,165,250,0.22)', '#7DB4FF'],
    orange: ['rgba(251,146,60,0.22)', '#FDA65D'],
    purple: ['rgba(167,139,250,0.24)', '#B9A6FF'],
    red: ['rgba(251,113,133,0.22)', '#FF8A9B'],
    gray: ['#24213D', '#D6D3EC'],
    pink: ['rgba(244,114,182,0.22)', '#FF8AC6'],
    teal: ['rgba(45,212,191,0.2)', '#5EEAD4'],
  },
  light: {
    green: ['#E6F4EA', '#1E7F3A'],
    blue: ['#E5EEFB', '#0A66D6'],
    orange: ['#FFF1E0', '#B35900'],
    purple: ['#F3E8FD', '#7A3FC2'],
    red: ['#FDECEA', '#B3261E'],
    gray: ['#EEF0F3', '#3C3C43'],
    pink: ['#FCE8F3', '#A3236B'],
    teal: ['#E3F5F5', '#0B7474'],
  },
  dark: {
    green: ['rgba(48,209,88,0.18)', '#5EDB7F'],
    blue: ['rgba(10,132,255,0.22)', '#6AB0FF'],
    orange: ['rgba(255,159,10,0.2)', '#FFB340'],
    purple: ['rgba(191,90,242,0.22)', '#D29BF7'],
    red: ['rgba(255,69,58,0.2)', '#FF7B72'],
    gray: ['#2C2C2E', '#D1D1D6'],
    pink: ['rgba(255,55,95,0.2)', '#FF7FA0'],
    teal: ['rgba(64,200,224,0.2)', '#6FD6E8'],
  },
};

export const tone = (p: Palette, t: Tone): { tint: string; fg: string } => {
  const [tint, fg] = TONES[p.modern ? (p.dark ? 'modernDark' : 'modernLight') : p.dark ? 'dark' : 'light'][t];
  return { tint, fg };
};

/** 24x24 stroke icon paths from the design. */
export const ICONS = {
  home: 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  activity: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  wealth: 'M4 10l8-5 8 5M6 10v8M10 10v8M14 10v8M18 10v8M3 20h18',
  insights: 'M5 20v-8M12 20V5M19 20v-5M3 20h18',
  settings: 'M4 6h9m4 0h3M4 12h3m4 0h9M4 18h11m4 0h1',
  plus: 'M12 5v14M5 12h14',
  moon: 'M20 14A8 8 0 1 1 10 4a6 6 0 0 0 10 10z',
  sun: 'M12 4V2M12 22v-2M4 12H2M22 12h-2M5.6 5.6L4.2 4.2M19.8 19.8l-1.4-1.4M5.6 18.4l-1.4 1.4M19.8 4.2l-1.4 1.4M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  message: 'M4 5h16v11H8l-4 4z',
  chevron: 'M9 6l6 6-6 6',
  back: 'M15 6l-6 6 6 6',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  tag: 'M4 4h7l9 9-7 7-9-9zM8 8h.01',
  check: 'M5 12l5 5L20 7',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  piggy: 'M5 11a7 5.5 0 0 1 13.5-2H20v4h-1.6a7 7 0 0 1-2.4 3v3h-3v-2h-3v2H7v-3.3A5.6 5.6 0 0 1 5 11zM9 6.6L8.4 4l2.8 1.6M10.5 8.5h3M15.5 10.5h.01M5 11c-1.4 0-2-.9-2-2',
  cash: 'M3 7h18v10H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 10v.01M18 14v.01',
  bank: 'M4 10l8-5 8 5M6 10v8M10 10v8M14 10v8M18 10v8M3 20h18',
  card: 'M3 6h18v12H3zM3 10h18M7 15h3',
  givetake: 'M4 8h14l-4-4M20 16H6l4 4',
  lock: 'M6 11h12v9H6zM8 11V7a4 4 0 0 1 8 0v4',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',
  log: 'M7 3h10v18H7zM10 8h4M10 12h4M10 16h2',
  sms: 'M4 5h16v11H8l-4 4zM8 10h.01M12 10h.01M16 10h.01',
  pause: 'M8 5v14M16 5v14',
  groceries: 'M3 4h2l2.4 11h11l2-8H6.2M9 20h.01M18 20h.01',
  dining: 'M7 3v8a2 2 0 0 0 2 2v8M11 3v8M7 7h4M17 3c-2 2-2 6 0 8v10',
  transport: 'M5 16l1.5-5h11l1.5 5M4 16h16v3H4zM7 19v2M17 19v2',
  fuel: 'M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M4 10h10M14 8l3 3v6a1.5 1.5 0 0 0 3 0V9l-3-3',
  bills: 'M7 3h10v18l-2.5-1.5L12 21l-2.5-1.5L7 21zM10 8h4M10 12h4',
  shopping: 'M5 8h14l-1 13H6zM9 8V6a3 3 0 0 1 6 0v2',
  health: 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.5-7 10-7 10z',
  entertainment: 'M4 5h16v14H4zM10 9l5 3-5 3z',
  family: 'M3 11l9-7 9 7M5 10v10h14V10M12 17s-3-1.8-3-3.6a1.6 1.6 0 0 1 3-.8 1.6 1.6 0 0 1 3 .8c0 1.8-3 3.6-3 3.6z',
  subs: 'M17 2l3 3-3 3M3 11V9a4 4 0 0 1 4-4h13M7 22l-3-3 3-3M21 13v2a4 4 0 0 1-4 4H4',
  income: 'M12 3v12M7 10l5 5 5-5M4 21h16',
  transfer: 'M7 7h13l-4-4M17 17H4l4 4',
  refund: 'M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  other: 'M6 12h.01M12 12h.01M18 12h.01',
  budget: 'M12 3a9 9 0 1 0 9 9h-9zM15 3.5A9 9 0 0 1 20.5 9H15z',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-3.5-3.5',
  plane: 'M10 14l-7-3 1-2 8 1 4-6a1.5 1.5 0 0 1 2.5 1.6L15 11l3 7-2 1-4-5-3 3v3l-1.5 1-1-4-4-1L4 15z',
  gift: 'M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7s-1.5-4-4-4a2 2 0 0 0 0 4zM12 7s1.5-4 4-4a2 2 0 0 1 0 4z',
  book: 'M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h10',
  gym: 'M6 8v8M18 8v8M3 10v4M21 10v4M6 12h12',
  phone: 'M8 3h8v18H8zM11 18h2',
  home2: 'M4 11l8-6 8 6v9H4zM10 20v-5h4v5',
  pet: 'M8 13c-2 2-3 4-1 5s3-1 5-1 3 2 5 1 1-3-1-5-2-3-4-3-2 1-4 3zM6 9a1.5 2 0 1 0 0-.1M10 6a1.5 2 0 1 0 0-.1M14 6a1.5 2 0 1 0 0-.1M18 9a1.5 2 0 1 0 0-.1',
  car: 'M5 16l1.5-5h11l1.5 5M4 16h16v3H4zM7 19v2M17 19v2',
  tax: 'M19 5L5 19M7.5 9a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM16.5 18a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5',
  backup: 'M4 15v4h16v-4M12 3v12M7 8l5-5 5 5',
  shield: 'M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z',
  target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  eyeOff: 'M3 3l18 18M10.6 5.1A10.8 10.8 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6A16.6 16.6 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2',
  filter: 'M4 6h16M7 12h10M10 18h4',
  fingerprint: 'M12 11v3a8 8 0 0 1-1.5 4.7M8 9.5a4 4 0 0 1 8 0V12a12 12 0 0 1-.8 4.3M5 10a7 7 0 0 1 14 0v2a15 15 0 0 1-.5 3.7M4.5 15.5A15 15 0 0 0 5 12M8 13a10 10 0 0 1-1.2 4.8M12 3a7 7 0 0 0-4.5 1.6',
  close: 'M6 6l12 12M18 6L6 18',
  doc: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h6',
  camera: 'M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  link: 'M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1',
  metal: 'M3 19h8l-1.5-5h-5zM13 19h8l-1.5-5h-5zM8 13h8l-1.5-5h-5z',
  unknown: 'M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 18h.01',
} as const;

export type IconName = keyof typeof ICONS;

const CATEGORY_LOOK: Record<string, { icon: IconName; tone: Tone }> = {
  fuel: { icon: 'fuel', tone: 'orange' },
  groceries: { icon: 'groceries', tone: 'green' },
  dining: { icon: 'dining', tone: 'red' },
  shopping: { icon: 'shopping', tone: 'pink' },
  transport: { icon: 'transport', tone: 'blue' },
  bills: { icon: 'bills', tone: 'gray' },
  entertainment: { icon: 'entertainment', tone: 'purple' },
  'family-support': { icon: 'family', tone: 'orange' },
  salary: { icon: 'income', tone: 'green' },
  'other-income': { icon: 'income', tone: 'teal' },
};

/** Icons and tones a user can pick for a category or budget. */
export const PICKABLE_ICONS: IconName[] = [
  'fuel',
  'groceries',
  'dining',
  'shopping',
  'transport',
  'car',
  'bills',
  'home2',
  'health',
  'gym',
  'entertainment',
  'plane',
  'gift',
  'book',
  'phone',
  'family',
  'pet',
  'subs',
  'cash',
  'card',
  'other',
];
export const PICKABLE_TONES: Tone[] = ['blue', 'green', 'orange', 'red', 'purple', 'pink', 'teal', 'gray'];

export type LookMap = Record<string, { icon: IconName; tone: Tone }>;
export const LOOKS_KEY = 'categoryLooks';
/** The user's own icon picks, kept in sync by ThemeProvider so plain function calls see them. */
let userLooks: LookMap = {};

/** Icon and tone for a category id, or for an entry with no category yet. */
export function categoryLook(categoryId: string | undefined, kind?: string): { icon: IconName; tone: Tone } {
  if (categoryId && userLooks[categoryId]) return userLooks[categoryId];
  if (categoryId && CATEGORY_LOOK[categoryId]) return CATEGORY_LOOK[categoryId];
  if (kind === 'adjustment') return { icon: 'tag', tone: 'gray' };
  if (kind === 'transfer') return { icon: 'transfer', tone: 'gray' };
  if (kind === 'refund') return { icon: 'refund', tone: 'pink' };
  if (kind === 'income') return { icon: 'income', tone: 'green' };
  if (!categoryId) return { icon: 'unknown', tone: 'orange' };
  return { icon: 'other', tone: 'purple' };
}

export type Appearance = 'system' | 'light' | 'dark';
const APPEARANCE_KEY = 'appearance';
/** Old name, kept for callers: the chosen theme. */
export type Design = ThemeId;
const DESIGN_KEY = 'design';
/** Reads the saved theme. "modern" was the first Modern theme's name. */
export const savedTheme = (raw: unknown): ThemeId => (raw === 'modern' ? 'aurora' : themeInfo(String(raw ?? 'basic')).id);

interface ThemeValue {
  p: Palette;
  appearance: Appearance;
  setAppearance: (a: Appearance) => void;
  design: Design;
  setDesign: (d: Design) => void;
  /** Sets the icon and colour for one category; every screen redraws with it. */
  setLook: (categoryId: string, look: { icon: IconName; tone: Tone }) => void;
}

const ThemeContext = createContext<ThemeValue>({ p: LIGHT, appearance: 'system', setAppearance: () => undefined, design: 'basic', setDesign: () => undefined, setLook: () => undefined });

/** Follows the phone's light/dark setting unless the user picked one; the choice persists. */
export function ThemeProvider({ settings, children }: { settings: Settings; children: ReactNode }) {
  const scheme = useColorScheme();
  const [appearance, setState] = useState<Appearance>(() => (settings.get(APPEARANCE_KEY) as Appearance | null) ?? 'system');
  const [looks, setLooks] = usePersisted<LookMap>(settings, LOOKS_KEY, {});
  const [design, setDesignState] = useState<Design>(() => savedTheme(settings.get(DESIGN_KEY)));
  userLooks = looks;
  const value = useMemo<ThemeValue>(() => {
    const dark = appearance === 'dark' || (appearance === 'system' && scheme === 'dark');
    return {
      p: (() => {
        const t = themeInfo(design);
        return dark && t.dark ? t.dark : t.light;
      })(),
      appearance,
      design,
      setDesign: (d) => {
        settings.set(DESIGN_KEY, d);
        setDesignState(d);
      },
      setAppearance: (a) => {
        settings.set(APPEARANCE_KEY, a);
        setState(a);
      },
      setLook: (categoryId, look) => setLooks({ ...looks, [categoryId]: look }),
    };
  }, [appearance, design, scheme, settings, looks, setLooks]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useTheme = (): ThemeValue => useContext(ThemeContext);
export const palettes = { light: LIGHT, dark: DARK, modernLight: MODERN_LIGHT, modernDark: MODERN_DARK };
