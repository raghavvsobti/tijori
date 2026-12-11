import { useEffect, useState } from 'react';
import { circle } from './festive-art';

/** The Christmas theme's weather behind every page. 'snow' is a starry night with snow falling, 'sun' a bright day with frost and melting ice. */
export type Weather = 'snow' | 'sun';

/** How long one spell of weather lasts. */
export const SPELL_MINUTES = 6;

/** Which weather it is: sunny spells come and go between 7 in the morning and 5 in the evening, the rest is snow. `now` is local `YYYY-MM-DDTHH:mm`. */
export function weatherAt(now: string): Weather {
  const hour = Number(now.slice(11, 13));
  const minute = Number(now.slice(14, 16));
  if (!(hour >= 7 && hour < 17)) return 'snow';
  const day = Number(now.slice(8, 10)) || 0;
  const spell = Math.floor((hour * 60 + minute) / SPELL_MINUTES) + day;
  return spell % 2 === 0 ? 'sun' : 'snow';
}

const localNow = (): string => {
  const d = new Date();
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
};

/** The weather right now, looked at again every half minute while `on`. */
export function useWeather(on: boolean): Weather {
  const [w, setW] = useState<Weather>(() => weatherAt(localNow()));
  useEffect(() => {
    if (!on) return;
    setW(weatherAt(localNow()));
    const id = setInterval(() => setW(weatherAt(localNow())), 30000);
    return () => clearInterval(id);
  }, [on]);
  return w;
}

export interface Part {
  d: string;
  fill?: string;
  stroke?: string;
  width?: number;
  opacity?: number;
}

export const SLEIGH_W = 190;
export const SLEIGH_H = 70;
/** Where the runners touch the snow, on the sleigh's own board. */
export const SLEIGH_FOOT = { x: 95, y: 66 };

const oval = (cx: number, cy: number, rx: number, ry: number) => `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0Z`;

/** The sleigh, its rider and two reindeer, without the legs: an original drawing on a 190 × 70 board, back to front. */
export const SLEIGH: Part[] = [
  { d: 'M8 60c2 5 10 6 18 6h44c8 0 12-4 12-9', stroke: '#E7BE55', width: 3 },
  { d: 'M28 66v-8M60 66v-8', stroke: '#E7BE55', width: 2.4 },
  { d: 'M12 34c-4 10 0 24 12 24h50V46c0-8-5-14-12-14H30c-2 0-10-6-12-12-4 4-5 9-6 14z', fill: '#C2332C' },
  { d: 'M14 40h60', stroke: '#F6E3A1', width: 2.4 },
  { d: 'M20 50h52', stroke: '#8E1F1B', width: 2, opacity: 0.6 },
  { d: 'M20 30c-4-12 6-20 16-16 8 3 9 12 4 18z', fill: '#7A5230' },
  { d: 'M27 15l5-6 4 7', stroke: '#E7BE55', width: 2 },
  { d: 'M24 22h9v8h-9z', fill: '#2F8050' },
  { d: 'M28.5 22v8M24 26h9', stroke: '#F6E3A1', width: 1.4 },
  { d: 'M46 34c-3-12 4-18 12-18s13 8 11 18z', fill: '#D23B33' },
  { d: 'M47 33h22', stroke: '#FFFFFF', width: 3.4 },
  { d: circle(60, 11, 6.5), fill: '#F1C7A5' },
  { d: 'M53.5 9c2-9 12-9 14-1z', fill: '#D23B33' },
  { d: 'M53 9.5h15', stroke: '#FFFFFF', width: 2.6 },
  { d: 'M54 6c-5-3-9-1-10 3', stroke: '#D23B33', width: 3 },
  { d: circle(43.5, 10, 2.4), fill: '#FFFFFF' },
  { d: 'M55 13c1 8 9 9 11 1 0 0-5 3-11-1z', fill: '#FFFFFF' },
  { d: 'M82 44C100 40 118 38 150 36', stroke: '#E7BE55', width: 1.5 },
  { d: oval(118, 36, 14, 7.5), fill: '#7E5230' },
  { d: 'M129 32l7-11', stroke: '#7E5230', width: 5.5 },
  { d: circle(138, 19, 4.6), fill: '#7E5230' },
  { d: oval(150, 38, 16, 8.5), fill: '#9B6238' },
  { d: 'M134 36c-3-1-5 1-6 3', stroke: '#9B6238', width: 2.4 },
  { d: 'M162 33l9-14', stroke: '#9B6238', width: 6.5 },
  { d: oval(174, 16, 6.5, 5), fill: '#9B6238' },
  { d: circle(180.5, 17, 5), fill: '#FF4B3E', opacity: 0.3 },
  { d: circle(180.5, 17, 2.3), fill: '#FF4B3E' },
  { d: circle(174, 14, 0.9), fill: '#1B120A' },
  { d: 'M171 11l-4-9m4 9l4-10m-7 4l-5-2m11 1l5-3m-9-1l-1-4', stroke: '#E8D5B0', width: 1.5 },
  { d: 'M163 30l8 3', stroke: '#C2332C', width: 3 },
  { d: circle(167, 33.5, 1.8), fill: '#E7BE55' },
];

/** Legs: where each hangs from, how long, its colour, and whether it swings with the first pair or against it. */
export const LEGS: { x: number; y: number; len: number; color: string; width: number; lead: boolean }[] = [
  { x: 110, y: 40, len: 16, color: '#7E5230', width: 3, lead: true },
  { x: 126, y: 40, len: 16, color: '#7E5230', width: 3, lead: false },
  { x: 140, y: 42, len: 18, color: '#9B6238', width: 3.4, lead: true },
  { x: 146, y: 43, len: 17, color: '#9B6238', width: 3.4, lead: false },
  { x: 156, y: 43, len: 17, color: '#9B6238', width: 3.4, lead: false },
  { x: 161, y: 42, len: 18, color: '#9B6238', width: 3.4, lead: true },
];

/** A pine with snow on its boughs, drawn round (0, 0) at its foot, about 44 tall. */
export const PINE: Part[] = [
  { d: 'M0 -44l12 18h-6l11 16h-7l12 16h-44l12-16h-7l11-16h-6z', fill: '#173D2C' },
  { d: 'M0 -44l8 12c-5-3-11-3-16 0zM-11-10c7-4 15-4 22 0l-5-8h-12zM-17 6c11-5 23-5 34 0l-6-8h-22z', fill: '#EEF6F2' },
  { d: 'M-2.5 6h5v7h-5z', fill: '#4A321C' },
];

/** A frost fern for a corner, growing from (0, 0) down and right, about 120 across. */
export const FROST = 'M0 0l96 70M30 22l-2 30m2-30l32-2M58 42l-4 26m4-26l28-4M0 0l60 104M20 34l-16 20m16-20l26 2M40 70l-18 16m18-16l22 6M0 0l120 30M50 12l10-12m-10 12l14 14M88 22l8-12m-8 12l12 12';

/** The same "random" number for the same seed, 0 to 1. */
export const rnd = (i: number, n: number): number => (((Math.sin((i + 1) * 12.9898 * n) * 43758.5453) % 1) + 1) % 1;

/** The snowy ridge the sleigh rides: its height at x on a page `w` wide. Smooth, a little higher at the sides. */
export function ridgeY(x: number, w: number): number {
  'worklet';
  const u = x / Math.max(1, w);
  return 14 * Math.sin(u * 6.6 + 0.4) + 7 * Math.sin(u * 13.5 + 1.7);
}
