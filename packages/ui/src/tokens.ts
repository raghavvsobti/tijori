/** Design tokens shared by every screen on every platform. Apple-minimal: a small neutral palette,
 *  the iOS HIG type scale, and a 4pt spacing grid, each with a light and a dark variant where colors
 *  are involved. Component code should never write a raw hex, font size, or pixel value; it reaches
 *  for a token instead, so a palette or scale change is one edit here. */

export interface ColorRoles {
  background: string;
  surface: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  accent: string;
  success: string;
  warning: string;
  danger: string;
}

export const colors: { light: ColorRoles; dark: ColorRoles } = {
  light: {
    background: '#F2F2F7',
    surface: '#FFFFFF',
    border: '#D1D1D6',
    textPrimary: '#1C1C1E',
    textSecondary: '#6C6C70',
    accent: '#0A84FF',
    success: '#34C759',
    warning: '#FF9F0A',
    danger: '#FF3B30',
  },
  dark: {
    background: '#000000',
    surface: '#1C1C1E',
    border: '#38383A',
    textPrimary: '#FFFFFF',
    textSecondary: '#98989D',
    accent: '#409CFF',
    success: '#32D74B',
    warning: '#FFB340',
    danger: '#FF453A',
  },
};

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 } as const;

export const radii = { sm: 8, md: 12, lg: 20 } as const;

export interface TextStyle {
  fontSize: number;
  lineHeight: number;
  fontWeight: '400' | '500' | '600' | '700';
}

/** iOS HIG text styles, Dynamic Type's "Large" size class. */
export const typeScale: Record<
  'largeTitle' | 'title1' | 'title2' | 'title3' | 'headline' | 'body' | 'callout' | 'subheadline' | 'footnote' | 'caption1' | 'caption2',
  TextStyle
> = {
  largeTitle: { fontSize: 34, lineHeight: 41, fontWeight: '700' },
  title1: { fontSize: 28, lineHeight: 34, fontWeight: '700' },
  title2: { fontSize: 22, lineHeight: 28, fontWeight: '700' },
  title3: { fontSize: 20, lineHeight: 25, fontWeight: '600' },
  headline: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
  body: { fontSize: 17, lineHeight: 22, fontWeight: '400' },
  callout: { fontSize: 16, lineHeight: 21, fontWeight: '400' },
  subheadline: { fontSize: 15, lineHeight: 20, fontWeight: '400' },
  footnote: { fontSize: 13, lineHeight: 18, fontWeight: '400' },
  caption1: { fontSize: 12, lineHeight: 16, fontWeight: '400' },
  caption2: { fontSize: 11, lineHeight: 13, fontWeight: '400' },
};
