// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SegmentedControl } from './SegmentedControl';

const periods = [
  { value: 'month', label: 'Month' },
  { value: 'year', label: 'Year' },
  { value: 'all', label: 'All time' },
];

describe('SegmentedControl', () => {
  it('renders one segment per option, each with its own testID', () => {
    render(<SegmentedControl testID="period" options={periods} value="month" onChange={() => {}} />);
    expect(screen.getByTestId('period-month')).toBeTruthy();
    expect(screen.getByTestId('period-year')).toBeTruthy();
    expect(screen.getByTestId('period-all')).toBeTruthy();
  });

  it('marks the selected segment via aria-pressed so screen readers and tests can tell which is active', () => {
    render(<SegmentedControl testID="period" options={periods} value="year" onChange={() => {}} />);
    expect(screen.getByTestId('period-year').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('period-month').getAttribute('aria-pressed')).toBe('false');
  });

  it('calls onChange with the tapped segment\'s value, not the currently selected one', () => {
    const onChange = vi.fn();
    render(<SegmentedControl testID="period" options={periods} value="month" onChange={onChange} />);
    fireEvent.click(screen.getByTestId('period-all'));
    expect(onChange).toHaveBeenCalledWith('all');
  });

  it('does not call onChange when the already-selected segment is tapped again', () => {
    const onChange = vi.fn();
    render(<SegmentedControl testID="period" options={periods} value="month" onChange={onChange} />);
    fireEvent.click(screen.getByTestId('period-month'));
    expect(onChange).not.toHaveBeenCalled();
  });
});
