/** Chart shapes and hit testing, shared by the Basic (SVG) and Modern (Skia) renderers. Pure, so a tap
 *  lands on the same part in both, and the maths is tested once. */

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const f = (n: number) => (Math.round(n * 10) / 10).toString();

/** A bar with rounded top corners, as an SVG path (Skia reads the same string). */
export function barPath(b: Box, radius = 4): string {
  if (b.h <= 0) return '';
  const r = Math.min(radius, b.w / 2, b.h);
  const top = b.y;
  const bottom = b.y + b.h;
  return `M${f(b.x)} ${f(bottom)}V${f(top + r)}Q${f(b.x)} ${f(top)} ${f(b.x + r)} ${f(top)}H${f(b.x + b.w - r)}Q${f(b.x + b.w)} ${f(top)} ${f(b.x + b.w)} ${f(top + r)}V${f(bottom)}Z`;
}

export interface BarsLayout {
  slot: number;
  base: number;
  bars: Box[];
}

/** One bar per value across `width`, growing up from `base` (the chart's height). Zero and negative values get no bar. */
export function barsLayout(values: readonly number[], width: number, height: number, maxBar = 28): BarsLayout {
  const n = Math.max(1, values.length);
  const max = Math.max(1, ...values);
  const slot = width / n;
  const w = Math.max(2, Math.min(maxBar, slot * 0.62));
  const bars = values.map((v, i) => {
    const h = v > 0 ? Math.max(3, (v / max) * (height - 4)) : 0;
    return { x: i * slot + (slot - w) / 2, y: height - h, w, h };
  });
  return { slot, base: height, bars };
}

export interface PairLayout {
  slot: number;
  base: number;
  a: Box[];
  b: Box[];
}

/** Two bars per group, side by side. */
export function pairLayout(groups: readonly { a: number; b: number }[], width: number, height: number): PairLayout {
  const n = Math.max(1, groups.length);
  const max = Math.max(1, ...groups.map((g) => Math.max(g.a, g.b)));
  const slot = width / n;
  const w = Math.max(3, Math.min(26, slot * 0.34));
  const box = (x: number, v: number) => {
    const h = v > 0 ? Math.max(2, (v / max) * (height - 4)) : 0;
    return { x, y: height - h, w, h };
  };
  return {
    slot,
    base: height,
    a: groups.map((g, i) => box(i * slot + slot / 2 - w - 1, g.a)),
    b: groups.map((g, i) => box(i * slot + slot / 2 + 1, g.b)),
  };
}

export interface Point {
  x: number;
  y: number;
}

export interface LineLayout {
  points: Point[];
  /** The line itself. */
  line: string;
  /** The line closed down to the bottom edge, for the soft fill under it. */
  area: string;
}

/** Values spread across `width`. One value draws a flat line. */
export function lineLayout(values: readonly number[], width: number, height: number, pad = 6): LineLayout {
  if (!values.length) return { points: [], line: '', area: '' };
  const pts = values.length === 1 ? [values[0]!, values[0]!] : values;
  const min = Math.min(...pts);
  const max = Math.max(...pts);
  const span = max - min || 1;
  const points = pts.map((v, i) => ({ x: (i / (pts.length - 1)) * width, y: pad + (1 - (v - min) / span) * (height - pad * 2) }));
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${f(p.x)} ${f(p.y)}`).join('');
  return { points, line, area: `${line}L${f(width)} ${f(height)}L0 ${f(height)}Z` };
}

export interface Arc {
  /** Radians, clockwise from twelve o'clock. */
  start: number;
  end: number;
}

const TAU = Math.PI * 2;

/** One arc per part, sized by share of the positive total. Parts at zero or below get an empty arc. */
export function donutArcs(values: readonly number[]): Arc[] {
  const total = values.reduce((s, v) => s + Math.max(0, v), 0);
  let at = 0;
  return values.map((v) => {
    const sweep = total > 0 ? (Math.max(0, v) / total) * TAU : 0;
    const arc = { start: at, end: at + sweep };
    at += sweep;
    return arc;
  });
}

const polar = (cx: number, cy: number, r: number, a: number): Point => ({ x: cx + r * Math.sin(a), y: cy - r * Math.cos(a) });

/** An arc as an SVG path, trimmed by `gap` pixels at each end so parts stand apart. A full circle stays whole. */
export function arcPath(cx: number, cy: number, r: number, arc: Arc, gap = 0): string {
  const sweep = arc.end - arc.start;
  if (sweep <= 0) return '';
  if (sweep >= TAU - 1e-6) {
    const a = polar(cx, cy, r, 0);
    const b = polar(cx, cy, r, Math.PI);
    return `M${f(a.x)} ${f(a.y)}A${f(r)} ${f(r)} 0 1 1 ${f(b.x)} ${f(b.y)}A${f(r)} ${f(r)} 0 1 1 ${f(a.x)} ${f(a.y)}`;
  }
  const trim = Math.min(gap / 2 / r, sweep / 3);
  const s = arc.start + trim;
  const e = arc.end - trim;
  const a = polar(cx, cy, r, s);
  const b = polar(cx, cy, r, e);
  return `M${f(a.x)} ${f(a.y)}A${f(r)} ${f(r)} 0 ${e - s > Math.PI ? 1 : 0} 1 ${f(b.x)} ${f(b.y)}`;
}

export interface Slice {
  /** A closed outline to fill. Fill it and stroke it with the same colour at `2 * inset`, with round joins, to get rounded corners. */
  d: string;
  /** Half the stroke width that rounds the corners. Zero for a whole ring. */
  inset: number;
}

/** One ring slice as a filled outline: edges stand a fixed `gap` apart (not a fixed angle) and corners are rounded by `round`.
 *  The outline is drawn shrunk by `round`, so the matching stroke grows it back to the true size. A whole ring has no edges. */
export function slicePath(cx: number, cy: number, ro: number, ri: number, arc: Arc, gap: number, round: number): Slice | null {
  const sweep = arc.end - arc.start;
  if (sweep <= 0) return null;
  const circle = (r: number) => `M${f(cx + r)} ${f(cy)}A${f(r)} ${f(r)} 0 1 1 ${f(cx - r)} ${f(cy)}A${f(r)} ${f(r)} 0 1 1 ${f(cx + r)} ${f(cy)}Z`;
  if (sweep >= TAU - 1e-6) return { d: circle(ro) + circle(ri), inset: 0 };
  const fit = (cr: number) => {
    const h = gap / 2 + cr;
    const rO = ro - cr;
    const rI = ri + cr;
    const turn = (r: number) => Math.asin(Math.min(1, h / r));
    return {
      rO,
      rI,
      aiS: arc.start + turn(rI),
      aoS: arc.start + turn(rO),
      aiE: arc.end - turn(rI),
      aoE: arc.end - turn(rO),
    };
  };
  let cr = Math.max(0, Math.min(round, (ro - ri) / 2 - 0.5, (sweep * ri - gap) / 2 - 0.5));
  let g = fit(cr);
  if (g.aiE <= g.aiS || g.aoE <= g.aoS) {
    cr = 0;
    g = fit(0);
    if (g.aiE <= g.aiS || g.aoE <= g.aoS) return null;
  }
  const p1 = polar(cx, cy, g.rI, g.aiS);
  const p2 = polar(cx, cy, g.rO, g.aoS);
  const p3 = polar(cx, cy, g.rO, g.aoE);
  const p4 = polar(cx, cy, g.rI, g.aiE);
  const d = `M${f(p1.x)} ${f(p1.y)}L${f(p2.x)} ${f(p2.y)}A${f(g.rO)} ${f(g.rO)} 0 ${g.aoE - g.aoS > Math.PI ? 1 : 0} 1 ${f(p3.x)} ${f(p3.y)}L${f(p4.x)} ${f(p4.y)}A${f(g.rI)} ${f(g.rI)} 0 ${g.aiE - g.aiS > Math.PI ? 1 : 0} 0 ${f(p1.x)} ${f(p1.y)}Z`;
  return { d, inset: cr };
}

/** A donut slice drawn the way the app shows it: a gap and corner size that follow the ring's thickness. A picked slice grows 3px each way. */
export function donutSlice(size: number, stroke: number, arc: Arc, popped = false): Slice | null {
  const pop = popped ? 3 : 0;
  return slicePath(size / 2, size / 2, size / 2 + pop, size / 2 - stroke - pop, arc, Math.max(3, stroke * 0.16), stroke * 0.26);
}

/** Which part of a ring a touch at (x, y) lands on, or -1 for the hole and outside. A little slack makes thin rings easy to hit. */
export function hitDonut(x: number, y: number, size: number, stroke: number, arcs: readonly Arc[], slack = 12): number {
  const c = size / 2;
  const r = (size - stroke) / 2;
  const dx = x - c;
  const dy = y - c;
  const dist = Math.hypot(dx, dy);
  if (Math.abs(dist - r) > stroke / 2 + slack) return -1;
  let a = Math.atan2(dx, -dy);
  if (a < 0) a += TAU;
  return arcs.findIndex((arc) => arc.end > arc.start && a >= arc.start && a < arc.end);
}

/** Which slot a touch at x falls in, kept inside the chart. */
export function hitSlot(x: number, slot: number, count: number): number {
  if (count <= 0) return -1;
  return Math.max(0, Math.min(count - 1, Math.floor(x / slot)));
}

/** The nearest point of a line to a touch at x. */
export function hitPoint(x: number, width: number, count: number): number {
  if (count <= 0) return -1;
  if (count === 1) return 0;
  return Math.max(0, Math.min(count - 1, Math.round((x / width) * (count - 1))));
}

/** Left edge for a tooltip of width `tip` centred on `anchor`, kept inside `width`. */
export function tipLeft(anchor: number, tip: number, width: number): number {
  return Math.max(0, Math.min(width - tip, anchor - tip / 2));
}

/** Whole-percent share, never "0%" for a part that exists. */
export function sharePct(part: number, total: number): string {
  if (total <= 0 || part <= 0) return '0%';
  const pct = (part / total) * 100;
  return pct < 1 ? '<1%' : `${Math.round(pct)}%`;
}
