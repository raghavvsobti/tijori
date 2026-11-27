// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Text } from 'react-native';
import { Sheet } from './Sheet';

describe('Sheet', () => {
  it('renders nothing when not visible', () => {
    render(
      <Sheet testID="categorize" visible={false} onClose={() => {}}>
        <Text>Choose a category</Text>
      </Sheet>,
    );
    expect(screen.queryByTestId('categorize')).toBeNull();
  });

  it('renders its content when visible', () => {
    render(
      <Sheet testID="categorize" visible onClose={() => {}}>
        <Text>Choose a category</Text>
      </Sheet>,
    );
    expect(screen.getByTestId('categorize')).toBeTruthy();
    expect(screen.getByText('Choose a category')).toBeTruthy();
  });

  it('calls onClose when the backdrop is tapped', () => {
    const onClose = vi.fn();
    render(
      <Sheet testID="categorize" visible onClose={onClose}>
        <Text>Choose a category</Text>
      </Sheet>,
    );
    fireEvent.click(screen.getByTestId('categorize-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does not call onClose when the sheet content itself is tapped', () => {
    const onClose = vi.fn();
    render(
      <Sheet testID="categorize" visible onClose={onClose}>
        <Text>Choose a category</Text>
      </Sheet>,
    );
    fireEvent.click(screen.getByTestId('categorize'));
    expect(onClose).not.toHaveBeenCalled();
  });
});
