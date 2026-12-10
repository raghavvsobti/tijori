import type { ReactElement } from 'react';
import type { Arc, Box, LineLayout } from '../lib/chart-geom';

/** What a renderer gets: shapes already laid out, colours, and which part is picked (-1 for none).
 *  The Basic design draws these with SVG, the Modern design with Skia. */

/** Room every chart canvas gets past its box on each side, so a picked part's pop and glow never hit the canvas edge. */
export const BLEED = 18;

export interface DonutDraw {
  size: number;
  stroke: number;
  arcs: Arc[];
  colors: string[];
  track: string;
  selected: number;
  /** Changes when the data changes, so the Modern chart can animate in again. */
  dataKey: string;
}

export interface BarsDraw {
  width: number;
  height: number;
  bars: Box[];
  colors: string[];
  sep: string;
  selected: number;
  dataKey: string;
}

export interface PairDraw {
  width: number;
  height: number;
  a: Box[];
  b: Box[];
  colorA: string;
  colorB: string;
  sep: string;
  selected: number;
  dataKey: string;
}

export interface LineDraw {
  width: number;
  height: number;
  layout: LineLayout;
  color: string;
  guide: string;
  card: string;
  selected: number;
  dataKey: string;
}

export interface ChartRenderers {
  Donut: (d: DonutDraw) => ReactElement | null;
  Bars: (d: BarsDraw) => ReactElement | null;
  Pair: (d: PairDraw) => ReactElement | null;
  Line: (d: LineDraw) => ReactElement | null;
}

/** "#RRGGBB" with an alpha, for soft gradient ends. Other colour forms come back as they are. */
export function withAlpha(color: string, alpha: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return color;
  return `${color}${Math.round(Math.max(0, Math.min(1, alpha)) * 255)
    .toString(16)
    .padStart(2, '0')}`;
}
