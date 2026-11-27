// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Toast } from './Toast';

describe('Toast', () => {
  it('renders nothing when not visible', () => {
    render(<Toast testID="saved" visible={false} message="Saved" variant="success" />);
    expect(screen.queryByTestId('saved')).toBeNull();
  });

  it('shows its message when visible', () => {
    render(<Toast testID="saved" visible message="Entry saved" variant="success" />);
    expect(screen.getByTestId('saved')).toBeTruthy();
    expect(screen.getByText('Entry saved')).toBeTruthy();
  });

  it('carries its variant as a data attribute so tests and styling can both key off it', () => {
    render(<Toast testID="err" visible message="Could not reach the server" variant="error" />);
    expect(screen.getByTestId('err').dataset['variant']).toBe('error');
  });

  it('defaults to the info variant when none is given', () => {
    render(<Toast testID="plain" visible message="Synced" />);
    expect(screen.getByTestId('plain').dataset['variant']).toBe('info');
  });
});
