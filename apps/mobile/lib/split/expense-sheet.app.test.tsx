// @vitest-environment jsdom
import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native-svg', () => {
  const Stub = () => null;
  return { default: Stub, Svg: Stub, Circle: Stub, Defs: Stub, LinearGradient: Stub, Path: Stub, Rect: Stub, Stop: Stub, G: Stub, Line: Stub, Text: Stub, Polyline: Stub };
});
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock('expo-router', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn(), replace: vi.fn(), canGoBack: () => true }), usePathname: () => '/' }));

import { ExpenseEditor } from '../../components/split/expense-form';
import { evaluate, newDraft, type Draft, type DraftPerson } from './draft';

const people: DraftPerson[] = [
  { key: 'a', name: 'You', isMe: true },
  { key: 'b', name: 'Ali', isMe: false },
  { key: 'c', name: 'Sara', isMe: false },
];

let latest: Draft;
function Harness() {
  const [d, setD] = useState<Draft>(() => ({ ...newDraft(people, { currency: 'AED', date: '2026-12-21' }), title: 'Dinner' }));
  latest = d;
  return <ExpenseEditor draft={d} onChange={setD} people={people} />;
}

const type = (id: string, value: string) => fireEvent.change(screen.getByTestId(id), { target: { value } });
const text = (id: string) => screen.getByTestId(id).textContent;

describe('the add-bill sheet', () => {
  it('splits equally with a live result per person and lets you leave someone out', () => {
    render(<Harness />);
    type('expense.amount', '90');
    expect(text('expense.result.You')).toBe('AED 30.00');
    fireEvent.click(screen.getByTestId('expense.include.Sara'));
    expect(text('expense.result.You')).toBe('AED 45.00');
    expect(text('expense.result.Sara')).toBe('–');
  });

  it('shows what is left to assign for exact amounts and clears it when they add up', () => {
    render(<Harness />);
    type('expense.amount', '90');
    fireEvent.click(screen.getByTestId('expense.type.exact'));
    // carried over from the equal split: nothing left
    expect(text('expense.left')).toBe('All assigned');
    type('expense.exact.Ali', '10');
    expect(text('expense.left')).toBe('AED 20.00 left to assign');
    expect(evaluate(latest, people).error).toBe('Amounts add up to 70.00, not 90.00.');
    type('expense.exact.Ali', '30');
    expect(text('expense.left')).toBe('All assigned');
    expect(evaluate(latest, people).ready).toBe(true);
  });

  it('percent shows the percent left and shares weigh people', () => {
    render(<Harness />);
    type('expense.amount', '100');
    fireEvent.click(screen.getByTestId('expense.type.percent'));
    type('expense.percent.Ali', '20');
    expect(text('expense.left')).toContain('left to assign');
    fireEvent.click(screen.getByTestId('expense.percent.even'));
    expect(text('expense.left')).toContain('Adds up to 100%');
    fireEvent.click(screen.getByTestId('expense.type.shares'));
    fireEvent.click(screen.getByTestId('expense.shares.Ali.plus'));
    expect(text('expense.result.Ali')).toBe('AED 50.00');
    expect(text('expense.result.You')).toBe('AED 25.00');
  });

  it('by item: items, tax and who had what add up to each person total', () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId('expense.type.items'));
    type('expense.item.0.name', 'Pizza');
    type('expense.item.0.price', '60');
    fireEvent.click(screen.getByTestId('expense.items.add'));
    type('expense.item.1.name', 'Salad');
    type('expense.item.1.price', '30');
    fireEvent.click(screen.getByTestId('expense.item.1.who.Ali'));
    type('expense.tax', '9');
    expect(text('expense.items.total')).toBe('AED 99.00');
    const ev = evaluate(latest, people);
    expect(ev.ready).toBe(true);
    expect(Object.values(ev.perPerson).reduce((a, v) => a + v, 0)).toBe(9900);
    expect(text('expense.result.Ali')).toBe('AED 22.00');
  });

  it('several payers must add up to the bill', () => {
    render(<Harness />);
    type('expense.amount', '90');
    fireEvent.click(screen.getByTestId('expense.paid.multi'));
    type('expense.payer.You', '50');
    expect(text('expense.paid.left')).toBe('AED 40.00 left to assign');
    type('expense.payer.Ali', '40');
    expect(text('expense.paid.left')).toBe('All paid');
  });
});
