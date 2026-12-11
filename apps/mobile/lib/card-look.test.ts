import { describe, expect, it } from 'vitest';
import { CARD_COLORS, cardLook } from './card-look';

describe('cardLook', () => {
  it('gives each card its own look until one is picked', () => {
    const a = cardLook(undefined, 0);
    const b = cardLook(undefined, 1);
    expect(a.color.id).not.toBe(b.color.id);
    expect(a.pattern).not.toBe(b.pattern);
    expect(cardLook(undefined, CARD_COLORS.length).color.id).toBe(a.color.id);
  });
  it('keeps what was picked, and ignores names it does not know', () => {
    expect(cardLook({ color: 'noon', pattern: 'dots' }, 0)).toMatchObject({ color: { id: 'noon' }, pattern: 'dots' });
    expect(cardLook({ color: 'nope', pattern: 'nope' }, 1)).toEqual(cardLook(undefined, 1));
  });
});
