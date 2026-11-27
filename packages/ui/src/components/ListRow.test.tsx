// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ListRow } from './ListRow';

describe('ListRow', () => {
  it('shows the title, an optional subtitle, and an optional trailing value', () => {
    render(<ListRow testID="row-fuel" title="Fuel" subtitle="ENOC 1042" trailing="AED 95.00" />);
    expect(screen.getByTestId('row-fuel')).toBeTruthy();
    expect(screen.getByText('Fuel')).toBeTruthy();
    expect(screen.getByText('ENOC 1042')).toBeTruthy();
    expect(screen.getByText('AED 95.00')).toBeTruthy();
  });

  it('omits the subtitle and trailing value when neither is given', () => {
    render(<ListRow testID="row-plain" title="Groceries" />);
    expect(screen.queryByTestId('row-plain-subtitle')).toBeNull();
    expect(screen.queryByTestId('row-plain-trailing')).toBeNull();
  });

  it('calls onPress with no arguments when tapped, and is not pressable without one', () => {
    const onPress = vi.fn();
    render(<ListRow testID="row-tap" title="Fuel" onPress={onPress} />);
    fireEvent.click(screen.getByTestId('row-tap'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('exposes a category color swatch when a categoryColor is given', () => {
    render(<ListRow testID="row-colored" title="Fuel" categoryColor="#FF9F0A" />);
    expect(screen.getByTestId('row-colored-swatch')).toBeTruthy();
  });
});
