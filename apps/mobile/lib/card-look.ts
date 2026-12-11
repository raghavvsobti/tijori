/** How a credit card looks on the Cards screen: a colour and a pattern, chosen per card. Kept in its CardSetting. */
export interface CardColor {
  id: string;
  name: string;
  /** Gradient across the card, top left to bottom right. */
  from: string;
  to: string;
  /** Words on the card. */
  ink: string;
}

export const CARD_COLORS: CardColor[] = [
  { id: 'midnight', name: 'Midnight', from: '#1E2A4A', to: '#0B1020', ink: '#FFFFFF' },
  { id: 'emerald', name: 'Emerald', from: '#0F6B4F', to: '#06362A', ink: '#FFFFFF' },
  { id: 'ruby', name: 'Ruby', from: '#B3243B', to: '#5A0E1C', ink: '#FFFFFF' },
  { id: 'gold', name: 'Gold', from: '#E9C46A', to: '#A8772A', ink: '#2B1D05' },
  { id: 'ocean', name: 'Ocean', from: '#1C8FD6', to: '#0A3F78', ink: '#FFFFFF' },
  { id: 'violet', name: 'Violet', from: '#7B4DDB', to: '#331A6E', ink: '#FFFFFF' },
  { id: 'sunset', name: 'Sunset', from: '#FF8A4C', to: '#C2255C', ink: '#FFFFFF' },
  { id: 'graphite', name: 'Graphite', from: '#4A4F57', to: '#16181C', ink: '#FFFFFF' },
  { id: 'rose', name: 'Rose gold', from: '#F2C4B8', to: '#B9786A', ink: '#3A1D17' },
  { id: 'mint', name: 'Mint', from: '#9FE3C8', to: '#3FA684', ink: '#0B2E22' },
  { id: 'noon', name: 'Noon yellow', from: '#FEEE00', to: '#E8C800', ink: '#1A1A1A' },
  { id: 'onyx', name: 'Onyx', from: '#2A2A2A', to: '#000000', ink: '#E9C46A' },
];

export type CardPattern = 'plain' | 'waves' | 'rings' | 'lines' | 'dots' | 'mesh';

export const CARD_PATTERNS: { id: CardPattern; name: string }[] = [
  { id: 'plain', name: 'Plain' },
  { id: 'waves', name: 'Waves' },
  { id: 'rings', name: 'Rings' },
  { id: 'lines', name: 'Lines' },
  { id: 'dots', name: 'Dots' },
  { id: 'mesh', name: 'Glow' },
];

const PATTERN_ORDER: CardPattern[] = ['waves', 'rings', 'lines', 'mesh', 'dots'];

/**
 * The look of the card at `index` in the list: the one the user picked, else a colour and pattern of its own,
 * so no two cards start the same.
 */
export function cardLook(picked: { color?: string; pattern?: string } | undefined, index: number): { color: CardColor; pattern: CardPattern } {
  const color = CARD_COLORS.find((c) => c.id === picked?.color) ?? CARD_COLORS[index % CARD_COLORS.length]!;
  const pattern = CARD_PATTERNS.find((x) => x.id === picked?.pattern)?.id ?? PATTERN_ORDER[index % PATTERN_ORDER.length]!;
  return { color, pattern };
}
