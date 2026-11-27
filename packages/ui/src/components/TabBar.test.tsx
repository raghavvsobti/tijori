// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TabBar } from './TabBar';

const tabs = [
  { key: 'home', label: 'Home' },
  { key: 'activity', label: 'Activity' },
  { key: 'wealth', label: 'Wealth' },
  { key: 'insights', label: 'Insights' },
  { key: 'settings', label: 'Settings' },
];

describe('TabBar', () => {
  it('renders one tab per entry, each queryable by its own key as a testID', () => {
    render(<TabBar testID="tabbar" tabs={tabs} activeKey="home" onSelect={() => {}} />);
    for (const tab of tabs) expect(screen.getByTestId(`tabbar.${tab.key}`)).toBeTruthy();
  });

  it('marks exactly one tab active at a time', () => {
    render(<TabBar testID="tabbar" tabs={tabs} activeKey="wealth" onSelect={() => {}} />);
    const active = tabs.filter((t) => screen.getByTestId(`tabbar.${t.key}`).getAttribute('aria-selected') === 'true');
    expect(active.map((t) => t.key)).toEqual(['wealth']);
  });

  it('calls onSelect with the tapped tab\'s key', () => {
    const onSelect = vi.fn();
    render(<TabBar testID="tabbar" tabs={tabs} activeKey="home" onSelect={onSelect} />);
    fireEvent.click(screen.getByTestId('tabbar.insights'));
    expect(onSelect).toHaveBeenCalledWith('insights');
  });
});
