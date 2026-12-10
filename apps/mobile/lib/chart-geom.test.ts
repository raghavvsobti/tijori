import { describe, expect, it } from 'vitest';
import { arcPath, barPath, donutSlice, slicePath, barsLayout, donutArcs, hitDonut, hitPoint, hitSlot, lineLayout, pairLayout, sharePct, tipLeft } from './chart-geom';

describe('bars', () => {
  it('scales to the tallest value and skips empty ones', () => {
    const l = barsLayout([10, 0, 5], 300, 100);
    expect(l.slot).toBe(100);
    expect(l.bars[0]!.h).toBe(96);
    expect(l.bars[1]!.h).toBe(0);
    expect(l.bars[2]!.h).toBe(48);
    expect(l.bars[0]!.y + l.bars[0]!.h).toBe(100);
    expect(barPath(l.bars[1]!)).toBe('');
    expect(barPath(l.bars[0]!)).toMatch(/^M/);
  });
  it('pairs sit either side of the slot centre', () => {
    const l = pairLayout([{ a: 2, b: 4 }], 100, 50);
    expect(l.a[0]!.x + l.a[0]!.w).toBeLessThan(50);
    expect(l.b[0]!.x).toBeGreaterThan(50);
    expect(l.b[0]!.h).toBeGreaterThan(l.a[0]!.h);
  });
  it('a touch picks its slot, clamped at the edges', () => {
    expect(hitSlot(150, 100, 3)).toBe(1);
    expect(hitSlot(-20, 100, 3)).toBe(0);
    expect(hitSlot(900, 100, 3)).toBe(2);
    expect(hitSlot(10, 100, 0)).toBe(-1);
  });
});

describe('line', () => {
  it('runs edge to edge and picks the nearest point', () => {
    const l = lineLayout([1, 3, 2], 200, 100);
    expect(l.points.map((p) => p.x)).toEqual([0, 100, 200]);
    expect(l.points[1]!.y).toBe(6);
    expect(l.area.endsWith('Z')).toBe(true);
    expect(hitPoint(140, 200, 3)).toBe(1);
    expect(hitPoint(190, 200, 3)).toBe(2);
    expect(lineLayout([], 10, 10).points).toEqual([]);
    expect(lineLayout([5], 10, 10).points).toHaveLength(2);
  });
});

describe('donut', () => {
  const arcs = donutArcs([1, 1, 2]);
  it('splits the circle by share', () => {
    expect(arcs[0]!.start).toBe(0);
    expect(arcs[2]!.end).toBeCloseTo(Math.PI * 2);
    expect(arcs[2]!.end - arcs[2]!.start).toBeCloseTo(Math.PI);
  });
  it('finds the part under a touch on the ring', () => {
    // size 100, stroke 20: ring radius 40 around (50, 50)
    expect(hitDonut(70, 20, 100, 20, arcs)).toBe(0); // top right
    expect(hitDonut(80, 80, 100, 20, arcs)).toBe(1); // bottom right
    expect(hitDonut(15, 50, 100, 20, arcs)).toBe(2); // left
    expect(hitDonut(50, 50, 100, 20, arcs)).toBe(-1); // the hole
  });
  it('draws paths, a lone part as a full ring', () => {
    expect(arcPath(50, 50, 40, arcs[0]!, 2)).toMatch(/^M.*A/);
    expect(arcPath(50, 50, 40, donutArcs([5])[0]!).match(/A/g)).toHaveLength(2);
    expect(arcPath(50, 50, 40, { start: 1, end: 1 })).toBe('');
  });
  it('draws slices as closed outlines with rounded corners and a gap', () => {
    const sl = slicePath(50, 50, 50, 30, arcs[0]!, 4, 5)!;
    expect(sl.d).toMatch(/^M.*L.*A.*L.*A.*Z$/);
    expect(sl.inset).toBe(5);
    // first corner sits off the start edge by half the gap plus the corner, at the shrunk inner radius
    const [x, y] = sl.d.slice(1).split(/[ L]/).map(Number);
    expect(Math.hypot(x! - 50, y! - 50)).toBeCloseTo(35, 0);
    expect(x! - 50).toBeCloseTo(7, 0);
  });
  it('keeps a lone part as a whole ring and drops empty parts', () => {
    const whole = slicePath(50, 50, 50, 30, donutArcs([5])[0]!, 4, 5)!;
    expect(whole.inset).toBe(0);
    expect(whole.d.match(/Z/g)).toHaveLength(2);
    expect(slicePath(50, 50, 50, 30, { start: 1, end: 1 }, 4, 5)).toBeNull();
  });
  it('shrinks the corner on thin slices and drops slices thinner than the gap', () => {
    const thin = slicePath(50, 50, 50, 30, { start: 0, end: 0.3 }, 4, 5)!;
    expect(thin.inset).toBeLessThan(5);
    expect(slicePath(50, 50, 50, 30, { start: 0, end: 0.05 }, 4, 5)).toBeNull();
  });
  it('grows a picked slice', () => {
    const a = donutSlice(100, 20, arcs[2]!)!;
    const b = donutSlice(100, 20, arcs[2]!, true)!;
    expect(a.d).not.toBe(b.d);
  });
});

describe('tooltip and share', () => {
  it('keeps the tip inside the chart', () => {
    expect(tipLeft(5, 100, 300)).toBe(0);
    expect(tipLeft(295, 100, 300)).toBe(200);
    expect(tipLeft(150, 100, 300)).toBe(100);
  });
  it('rounds shares', () => {
    expect(sharePct(1, 3)).toBe('33%');
    expect(sharePct(1, 1000)).toBe('<1%');
    expect(sharePct(0, 10)).toBe('0%');
  });
});
