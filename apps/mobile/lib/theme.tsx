import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import type { Settings } from '@tijori/capture';
import { setMoneyDisplay } from '@tijori/core';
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
  /** Hero card fill. Three equal stops keep the old gradient shape, but every theme is one solid colour. */
  hero: [string, string, string];
  /** Text and lines on the hero card. */
  onHero: string;
  /** The spending bar on the hero card. */
  heroBar: string;
  /** Colour for links and small text actions. The accent can be too light for that on a cream page. */
  link: string;
  /** Chart colours, strongest first. */
  series: [string, string, string, string, string];
  /** Text on an accent-coloured fill. */
  onAccent: string;
  /** Kept for old settings. Every theme now draws none. */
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
  onHero: '#000000',
  heroBar: '#0A66D6',
  link: '#0A66D6',
  series: ['#0A66D6', '#B35900', '#B3261E', '#7A3FC2', '#0B7474'],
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
  onHero: '#FFFFFF',
  heroBar: '#4C9BFF',
  link: '#4C9BFF',
  series: ['#6AB0FF', '#FFB340', '#FF7B72', '#D29BF7', '#6FD6E8'],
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

/** Mixes two #RRGGBB colours. `t` is how much of `b` to take. */
export function mix(a: string, b: string, t: number): string {
  const n = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  const c = (i: number) =>
    Math.round(n(a, i) * (1 - t) + n(b, i) * t)
      .toString(16)
      .padStart(2, '0');
  return `#${c(0)}${c(1)}${c(2)}`;
}

/** What one theme sets. Everything else follows from these. One solid hero, one accent, hairlines. */
interface Look {
  dark: boolean;
  bg: string;
  card: string;
  line: string;
  ink: string;
  sub: string;
  tile: string;
  hero: string;
  onHero: string;
  accent: string;
  onAccent: string;
  pos: string;
  neg: string;
  series: [string, string, string, string, string];
  /** Link colour when the accent is too light to read on the page. */
  link?: string;
  heroBar?: string;
}

function build(l: Look): Palette {
  return {
    dark: l.dark,
    modern: true,
    radius: 18,
    hero: [l.hero, l.hero, l.hero],
    onHero: l.onHero,
    heroBar: l.heroBar ?? l.accent,
    link: l.link ?? (l.dark ? l.accent : l.ink),
    series: l.series,
    onAccent: l.onAccent,
    decor: 'none',
    bg: l.bg,
    card: l.card,
    text: l.ink,
    sub: l.sub,
    sub2: mix(l.ink, l.sub, 0.45),
    fill: l.tile,
    bar: l.card,
    line: l.line,
    sep: l.line,
    accent: l.accent,
    chev: mix(l.sub, l.bg, 0.4),
    on: l.pos,
    off: mix(l.tile, l.line, 0.5),
    pos: l.pos,
    neg: l.neg,
    track: l.tile,
    scrim: l.dark ? 'rgba(0,0,0,0.6)' : 'rgba(20,18,12,0.45)',
    toastBg: l.ink,
    toastFg: l.bg,
    toastLink: l.accent,
    segOn: l.ink,
  };
}

const DARK_BASE = { dark: true, ink: '#F1EFEA', sub: '#9A9D9F', pos: '#6FCF97', neg: '#F2836B' };

const SAFE_GREEN = build({
  dark: false,
  bg: '#F4F2EC',
  card: '#FBFAF6',
  line: '#E2DED2',
  ink: '#1B1F1C',
  sub: '#6C6F66',
  tile: '#EAE7DD',
  hero: '#2C4337',
  onHero: '#F3EBDD',
  accent: '#D9A93A',
  onAccent: '#1B1B1B',
  pos: '#2E7D4F',
  neg: '#B3402E',
  series: ['#2C4337', '#D9A93A', '#B3402E', '#8FA398', '#D8CFB8'],
});
const SAFE_GREEN_DARK = build({
  ...DARK_BASE,
  bg: '#0F1411',
  card: '#171D19',
  line: '#27302A',
  tile: '#202823',
  hero: '#2F4A3B',
  onHero: '#F3EBDD',
  accent: '#E0B24A',
  onAccent: '#1B1B1B',
  series: ['#8FB59F', '#E0B24A', '#D9755F', '#7C8C82', '#4F6B5C'],
});
const GRAPHITE = build({
  ...DARK_BASE,
  bg: '#131517',
  card: '#1C1F22',
  line: '#2B2F33',
  tile: '#26292D',
  hero: '#F2B632',
  onHero: '#1B1B1B',
  accent: '#F2B632',
  onAccent: '#1B1B1B',
  series: ['#F2B632', '#E8E6E1', '#C9603D', '#7C8389', '#4F6B5C'],
  heroBar: '#1B1B1B',
});
const GRAPHITE_LIGHT = build({
  dark: false,
  bg: '#F1F0EC',
  card: '#FAF9F6',
  line: '#DEDCD5',
  ink: '#1B1D1F',
  sub: '#6B6E70',
  tile: '#E8E6E0',
  hero: '#F2B632',
  onHero: '#1B1B1B',
  accent: '#F2B632',
  onAccent: '#1B1B1B',
  pos: '#2E7D4F',
  neg: '#B3402E',
  series: ['#1B1D1F', '#F2B632', '#C9603D', '#7C8389', '#D8D5CC'],
  heroBar: '#1B1B1B',
  link: '#1B1D1F',
});
const OXBLOOD = build({
  dark: false,
  bg: '#F6F1EA',
  card: '#FFFCF7',
  line: '#E8DED0',
  ink: '#241312',
  sub: '#7A6A64',
  tile: '#EFE5D8',
  hero: '#6B1F1D',
  onHero: '#F6E9D8',
  accent: '#E0A23C',
  onAccent: '#1B1B1B',
  pos: '#2E7D4F',
  neg: '#B3402E',
  series: ['#6B1F1D', '#E0A23C', '#2F5D50', '#B58E7A', '#E3D3BE'],
});
const OXBLOOD_DARK = build({
  ...DARK_BASE,
  bg: '#141010',
  card: '#1D1716',
  line: '#2E2422',
  tile: '#271F1D',
  hero: '#7A2623',
  onHero: '#F6E9D8',
  accent: '#E8AE4A',
  onAccent: '#1B1B1B',
  series: ['#C9605A', '#E8AE4A', '#5E9C8A', '#B58E7A', '#6B4A44'],
});
const CHRISTMAS = build({
  dark: false,
  bg: '#F7F3EA',
  card: '#FFFDF8',
  line: '#E6DFCF',
  ink: '#16241B',
  sub: '#667064',
  tile: '#ECE6D8',
  hero: '#14532D',
  onHero: '#F7F0E0',
  accent: '#C8102E',
  onAccent: '#FFFFFF',
  pos: '#2E7D4F',
  neg: '#B3402E',
  series: ['#14532D', '#C8102E', '#D4A017', '#8FA89A', '#E3D9C2'],
  heroBar: '#E5484D',
});
const CHRISTMAS_DARK = build({
  ...DARK_BASE,
  bg: '#0E1511',
  card: '#161F19',
  line: '#25322A',
  tile: '#1E2922',
  hero: '#1B6B3B',
  onHero: '#F7F0E0',
  accent: '#FF5A68',
  onAccent: '#1B1B1B',
  series: ['#5FB985', '#FF5A68', '#E3B73A', '#8FA89A', '#3F6B53'],
  heroBar: '#FF5A68',
});
const DIWALI = build({
  dark: false,
  bg: '#FFF5E4',
  card: '#FFFCF5',
  line: '#F0E0C4',
  ink: '#2B1406',
  sub: '#7A5A44',
  tile: '#F8E8CC',
  hero: '#7A1F3D',
  onHero: '#FFE9C2',
  accent: '#F59F00',
  onAccent: '#1B1B1B',
  pos: '#2E7D4F',
  neg: '#B3402E',
  series: ['#7A1F3D', '#F59F00', '#D9480F', '#B88A6A', '#F0DDB8'],
});
const DIWALI_DARK = build({
  ...DARK_BASE,
  bg: '#150E0C',
  card: '#1F1512',
  line: '#33231D',
  tile: '#2A1D18',
  hero: '#8A2447',
  onHero: '#FFE9C2',
  accent: '#FFB02E',
  onAccent: '#1B1B1B',
  series: ['#D9628A', '#FFB02E', '#F26B38', '#B88A6A', '#7A5A44'],
});
const NEW_YEAR = build({
  ...DARK_BASE,
  bg: '#0C0C0E',
  card: '#17171A',
  line: '#29292E',
  ink: '#F6F1E4',
  sub: '#9A968C',
  tile: '#222226',
  hero: '#E9C46A',
  onHero: '#1A1406',
  accent: '#E9C46A',
  onAccent: '#1A1406',
  pos: '#7BE0AD',
  series: ['#E9C46A', '#F6F1E4', '#C9603D', '#77777F', '#4F6B5C'],
  heroBar: '#1A1406',
});
const EID = build({
  dark: false,
  bg: '#F3F6F1',
  card: '#FDFEFB',
  line: '#DDE6DC',
  ink: '#0F241B',
  sub: '#5D7066',
  tile: '#E6EDE4',
  hero: '#0F5A4A',
  onHero: '#F4EFD9',
  accent: '#D4AF37',
  onAccent: '#1B1B1B',
  pos: '#2E7D4F',
  neg: '#B3402E',
  series: ['#0F5A4A', '#D4AF37', '#B45309', '#8DB3A5', '#E2DFCB'],
});
const EID_DARK = build({
  ...DARK_BASE,
  bg: '#0D1512',
  card: '#151F1B',
  line: '#243129',
  tile: '#1D2924',
  hero: '#136B58',
  onHero: '#F4EFD9',
  accent: '#E0BC48',
  onAccent: '#1B1B1B',
  series: ['#4FB59E', '#E0BC48', '#D98A3D', '#8DB3A5', '#3F6B5C'],
});

// The loud ones. Dune is the desert at noon and after dark, Arcade is a neon sign, Lagoon is warm sea water.
const DUNE = build({
  dark: false,
  bg: '#F0E2C4',
  card: '#FAF1DC',
  line: '#DFCBA2',
  ink: '#2A1B10',
  sub: '#7B6548',
  tile: '#E6D4AE',
  hero: '#B4532A',
  onHero: '#FFF1D8',
  accent: '#1F4E79',
  onAccent: '#FFFFFF',
  pos: '#2F7A52',
  neg: '#B3261E',
  heroBar: '#F2C14E',
  series: ['#B4532A', '#1F4E79', '#D9A441', '#6E8B74', '#C9B28A'],
});
const DUNE_DARK = build({
  ...DARK_BASE,
  ink: '#F4E6C8',
  sub: '#A89779',
  bg: '#16100C',
  card: '#211812',
  line: '#35281D',
  tile: '#2B2018',
  hero: '#C2622F',
  onHero: '#FFF1D8',
  accent: '#F2C14E',
  onAccent: '#1B1206',
  series: ['#E08A4F', '#F2C14E', '#5FA8D3', '#9C8A6B', '#5A4634'],
});
const ARCADE = build({
  ...DARK_BASE,
  ink: '#F5F0FF',
  sub: '#9C92BF',
  bg: '#0D0720',
  card: '#170E33',
  line: '#2C1D59',
  tile: '#211548',
  hero: '#FF2E88',
  onHero: '#FFFFFF',
  accent: '#27F5E0',
  onAccent: '#06131A',
  pos: '#3DF58A',
  neg: '#FF5C7A',
  heroBar: '#FFE45C',
  series: ['#FF2E88', '#27F5E0', '#FFE45C', '#8E6BFF', '#3A2A70'],
});
const LAGOON = build({
  dark: false,
  bg: '#E3F3F1',
  card: '#F6FCFB',
  line: '#BFE0DC',
  ink: '#07302F',
  sub: '#4E7674',
  tile: '#D2EAE7',
  hero: '#006D77',
  onHero: '#EFFFFA',
  accent: '#FF6B4A',
  onAccent: '#FFFFFF',
  pos: '#157F5B',
  neg: '#C4321F',
  link: '#00565E',
  heroBar: '#FFD166',
  series: ['#006D77', '#FF6B4A', '#FFD166', '#83C5BE', '#B7D8D4'],
});
const LAGOON_DARK = build({
  ...DARK_BASE,
  ink: '#E6FBF7',
  sub: '#86ABA7',
  bg: '#041B1D',
  card: '#0A2A2C',
  line: '#15413F',
  tile: '#0F3536',
  hero: '#00838F',
  onHero: '#EFFFFA',
  accent: '#FF8A6B',
  onAccent: '#1D0B05',
  series: ['#3FC1C9', '#FF8A6B', '#FFD166', '#6B9C98', '#1F5754'],
});

export type ThemeId = 'basic' | 'safegreen' | 'graphite' | 'oxblood' | 'dune' | 'arcade' | 'lagoon' | 'christmas' | 'diwali' | 'newyear' | 'eid';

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
  { id: 'safegreen', name: 'Safe Green', hint: 'Cream, vault green, brass', festive: false, light: SAFE_GREEN, dark: SAFE_GREEN_DARK },
  { id: 'graphite', name: 'Graphite', hint: 'Charcoal and saffron', festive: false, light: GRAPHITE_LIGHT, dark: GRAPHITE },
  { id: 'oxblood', name: 'Oxblood', hint: 'Warm paper, deep red, brass', festive: false, light: OXBLOOD, dark: OXBLOOD_DARK },
  { id: 'dune', name: 'Dune', hint: 'Desert sand, burnt orange, deep blue', festive: false, light: DUNE, dark: DUNE_DARK },
  { id: 'arcade', name: 'Arcade', hint: 'Neon pink and cyan, always dark', festive: false, light: ARCADE },
  { id: 'lagoon', name: 'Lagoon', hint: 'Sea green and coral', festive: false, light: LAGOON, dark: LAGOON_DARK },
  { id: 'christmas', name: 'Christmas', hint: 'Pine and berry red', festive: true, light: CHRISTMAS, dark: CHRISTMAS_DARK },
  { id: 'diwali', name: 'Diwali', hint: 'Maroon and marigold', festive: true, light: DIWALI, dark: DIWALI_DARK },
  { id: 'newyear', name: 'New Year', hint: 'Black and gold', festive: true, light: NEW_YEAR },
  { id: 'eid', name: 'Eid', hint: 'Emerald and gold', festive: true, light: EID, dark: EID_DARK },
];

/** Resting colour for chart bars: the hero colour, or a quiet grey when the hero is the accent itself. */
export const barColor = (p: Palette): string => (!p.modern ? p.accent : p.hero[0] === p.accent ? mix(p.sub, p.card, 0.35) : p.hero[0]);

export const themeInfo = (id: string): ThemeInfo => THEMES.find((t) => t.id === id) ?? THEMES[0]!;

export type Tone = 'green' | 'blue' | 'orange' | 'purple' | 'red' | 'gray' | 'pink' | 'teal';

const TONES: Record<'light' | 'dark', Record<Tone, [string, string]>> = {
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

/** Which chart colour a tone takes in the themed designs. Green and gray keep their meaning. */
const SERIES_SLOT: Record<Exclude<Tone, 'green' | 'gray'>, 0 | 1 | 2 | 3> = { blue: 0, orange: 1, red: 2, pink: 2, purple: 3, teal: 3 };

export const tone = (p: Palette, t: Tone): { tint: string; fg: string } => {
  if (!p.modern) {
    const [tint, fg] = TONES[p.dark ? 'dark' : 'light'][t];
    return { tint, fg };
  }
  const raw = t === 'green' ? p.pos : t === 'gray' ? p.sub2 : p.series[SERIES_SLOT[t]];
  // Brass on cream is too faint for warning text, so light themes take a deeper shade of it.
  const fg = t === 'orange' && !p.dark ? mix(raw, p.text, 0.35) : raw;
  return { tint: mix(p.card, fg, p.dark ? 0.22 : 0.14), fg };
};

/** 24x24 stroke icon paths from the design. */
export const ICONS = {
  cloud: 'M7 19h10a4.5 4.5 0 0 0 .7-8.95A6 6 0 0 0 6.2 9.2 5 5 0 0 0 7 19z',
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
  split: 'M9 8a4 4 0 0 0 0 8 4 4 0 0 0 0-8zM15 8a4 4 0 0 1 0 8 4 4 0 0 1 0-8z',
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
  logout: 'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10',
  family: 'M3 11l9-7 9 7M5 10v10h14V10M12 17s-3-1.8-3-3.6a1.6 1.6 0 0 1 3-.8 1.6 1.6 0 0 1 3 .8c0 1.8-3 3.6-3 3.6z',
  subs: 'M17 2l3 3-3 3M3 11V9a4 4 0 0 1 4-4h13M7 22l-3-3 3-3M21 13v2a4 4 0 0 1-4 4H4',
  income: 'M12 3v12M7 10l5 5 5-5M4 21h16',
  transfer: 'M7 7h13l-4-4M17 17H4l4 4',
  refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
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
  more: 'M4.5 4.5h5v5h-5zM14.5 4.5h5v5h-5zM4.5 14.5h5v5h-5zM14.5 14.5h5v5h-5z',
  pin: 'M9 4h6l-1 6 3 3H7l3-3zM12 13v7',
  doc: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h6',
  camera: 'M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  link: 'M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1',
  metal: 'M3 19h8l-1.5-5h-5zM13 19h8l-1.5-5h-5zM8 13h8l-1.5-5h-5z',
  call: 'M6 3h3l1.5 4-2 1.5a11 11 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2 2A15 15 0 0 1 4 5a2 2 0 0 1 2-2z',
  laundry: 'M5 3h14v18H5zM5 7h14M8 5h.01M11 5h.01M12 18a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM10 14c1-1 1.5 1 4 0',
  stream: 'M3 5h18v12H3zM8 21h8M10 8.5l5 2.5-5 2.5z',
  wifi: 'M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 19.5h.01',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z',
  drop: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z',
  key: 'M9 16a4 4 0 1 1 3.9-5H21v3h-2.5v2.5H16V14h-3.1A4 4 0 0 1 9 16z',
  cap: 'M2 9l10-5 10 5-10 5zM6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5M22 9v6',
  scissors: 'M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.1 7.9L20 19M8.1 16.1L20 5',
  pill: 'M10.5 20.5l-7-7a4.9 4.9 0 0 1 7-7l7 7a4.9 4.9 0 0 1-7 7zM8.5 8.5l7 7',
  coffee: 'M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 10h2a2 2 0 0 1 0 4h-2M8 2v3M12 2v3',
  shirt: 'M8 3L3 6l2 4 3-1v12h8V9l3 1 2-4-5-3a4 4 0 0 1-8 0z',
  wrench: 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z',
  heart: 'M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2.5A4.5 4.5 0 0 1 20 9c0 6-8 11-8 11z',
  parking: 'M4 4h16v16H4zM9 17V8h4a2.5 2.5 0 0 1 0 5H9',
  music: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-3-3 3 3 0 0 1 3 3zM20 16a3 3 0 1 1-3-3 3 3 0 0 1 3 3z',
  unknown: 'M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 18h.01',
} as const;

export type IconName = keyof typeof ICONS;

const CATEGORY_LOOK: Record<string, { icon: IconName; tone: Tone }> = {
  'own-transfer': { icon: 'transfer', tone: 'blue' },
  'give-take': { icon: 'givetake', tone: 'orange' },
  deposit: { icon: 'bank', tone: 'teal' },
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
  'transfer',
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
  'call',
  'laundry',
  'stream',
  'music',
  'wifi',
  'bolt',
  'drop',
  'key',
  'cap',
  'scissors',
  'pill',
  'coffee',
  'shirt',
  'wrench',
  'heart',
  'parking',
  'piggy',
  'shield',
  'tax',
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

export const DEMO_KEY = 'demoScale';
export const HIDE_KEY = 'hideAmounts';

/** A fresh made-up factor each time demo mode turns on: between 0.21 and 0.79, never a round number, so nobody can work the real amounts back out. */
export const demoFactor = (r: number = Math.random()): number => Math.round((0.21 + r * 0.58) * 10_000) / 10_000 + 0.00007;

export type Appearance = 'system' | 'light' | 'dark';
const APPEARANCE_KEY = 'appearance';
/** Old name, kept for callers: the chosen theme. */
export type Design = ThemeId;
const DESIGN_KEY = 'design';
/** Themes that were renamed or retired map to the nearest new one. */
const LEGACY_THEME: Record<string, string> = { modern: 'safegreen', aurora: 'safegreen', mint: 'safegreen', midnight: 'graphite' };
/** Reads the saved theme. */
export const savedTheme = (raw: unknown): ThemeId => themeInfo(LEGACY_THEME[String(raw)] ?? String(raw ?? 'basic')).id;

interface ThemeValue {
  p: Palette;
  appearance: Appearance;
  setAppearance: (a: Appearance) => void;
  design: Design;
  setDesign: (d: Design) => void;
  /** Sets the icon and colour for one category; every screen redraws with it. */
  setLook: (categoryId: string, look: { icon: IconName; tone: Tone }) => void;
  /** Demo mode: every amount shows scaled by one made-up factor. Data never changes. */
  demo: boolean;
  setDemo: (on: boolean) => void;
  /** Amounts show as dots. */
  hidden: boolean;
  setHidden: (on: boolean) => void;
}

const ThemeContext = createContext<ThemeValue>({
  p: LIGHT,
  appearance: 'system',
  setAppearance: () => undefined,
  design: 'basic',
  setDesign: () => undefined,
  setLook: () => undefined,
  demo: false,
  setDemo: () => undefined,
  hidden: false,
  setHidden: () => undefined,
});

/** Follows the phone's light/dark setting unless the user picked one; the choice persists. */
export function ThemeProvider({ settings, children }: { settings: Settings; children: ReactNode }) {
  const scheme = useColorScheme();
  const [appearance, setState] = useState<Appearance>(() => (settings.get(APPEARANCE_KEY) as Appearance | null) ?? 'system');
  const [looks, setLooks] = usePersisted<LookMap>(settings, LOOKS_KEY, {});
  const [design, setDesignState] = useState<Design>(() => savedTheme(settings.get(DESIGN_KEY)));
  userLooks = looks;
  // Lives here so a change redraws every screen: they all read the theme.
  const [demoScale, setDemoScale] = usePersisted<number>(settings, DEMO_KEY, 0);
  const [hidden, setHidden] = usePersisted<boolean>(settings, HIDE_KEY, false);
  setMoneyDisplay({ scale: demoScale > 0 ? demoScale : 1, mask: hidden });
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
      demo: demoScale > 0,
      setDemo: (on) => setDemoScale(on ? demoFactor() : 0),
      hidden,
      setHidden,
    };
  }, [appearance, design, scheme, settings, looks, setLooks, demoScale, setDemoScale, hidden, setHidden]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useTheme = (): ThemeValue => useContext(ThemeContext);
export const palettes = { light: LIGHT, dark: DARK, modernLight: SAFE_GREEN, modernDark: SAFE_GREEN_DARK };
