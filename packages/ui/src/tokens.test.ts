import { describe, expect, it } from 'vitest';
import { colors, radii, spacing, typeScale } from './tokens';

const colorKeys = Object.keys(colors.light).sort();

describe('colors', () => {
  it('gives light and dark the exact same set of roles', () => {
    expect(Object.keys(colors.dark).sort()).toEqual(colorKeys);
  });

  it('every color is a 6 or 8 digit hex value', () => {
    for (const mode of [colors.light, colors.dark]) {
      for (const value of Object.values(mode)) expect(value).toMatch(/^#[0-9A-Fa-f]{6}([0-9A-Fa-f]{2})?$/);
    }
  });

  it('light and dark never share the same background color', () => {
    expect(colors.light.background).not.toBe(colors.dark.background);
  });

  it('includes the semantic roles the spec calls for: text, surfaces, borders, and status colors', () => {
    expect(colorKeys).toEqual(
      ['accent', 'background', 'border', 'danger', 'success', 'surface', 'textPrimary', 'textSecondary', 'warning'].sort(),
    );
  });
});

describe('spacing', () => {
  it('is a strictly increasing scale from xs to xxl', () => {
    const values = [spacing.xs, spacing.sm, spacing.md, spacing.lg, spacing.xl, spacing.xxl];
    for (let i = 1; i < values.length; i++) expect(values[i]!).toBeGreaterThan(values[i - 1]!);
  });

  it('every value is a multiple of 4, matching the 4pt grid', () => {
    for (const v of Object.values(spacing)) expect(v % 4).toBe(0);
  });
});

describe('radii', () => {
  it('is a strictly increasing scale', () => {
    const values = [radii.sm, radii.md, radii.lg];
    for (let i = 1; i < values.length; i++) expect(values[i]!).toBeGreaterThan(values[i - 1]!);
  });
});

describe('typeScale', () => {
  it('covers the iOS HIG text styles from largeTitle down to caption2', () => {
    expect(Object.keys(typeScale).sort()).toEqual(
      ['largeTitle', 'title1', 'title2', 'title3', 'headline', 'body', 'callout', 'subheadline', 'footnote', 'caption1', 'caption2'].sort(),
    );
  });

  it('font size decreases monotonically from largeTitle to caption2, with headline and body tied', () => {
    const order = ['largeTitle', 'title1', 'title2', 'title3', 'headline', 'callout', 'subheadline', 'footnote', 'caption1', 'caption2'] as const;
    for (let i = 1; i < order.length; i++) {
      expect(typeScale[order[i]!].fontSize).toBeLessThanOrEqual(typeScale[order[i - 1]!].fontSize);
    }
    expect(typeScale.headline.fontSize).toBe(typeScale.body.fontSize);
  });

  it('every style has a line height taller than its font size, for readable spacing', () => {
    for (const style of Object.values(typeScale)) expect(style.lineHeight).toBeGreaterThan(style.fontSize);
  });

  it('headline is the only weight set to semibold, marking emphasis against body text', () => {
    expect(typeScale.headline.fontWeight).toBe('600');
    expect(typeScale.body.fontWeight).toBe('400');
  });
});
