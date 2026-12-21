import type { IconName } from './theme';

export type TabKey = 'home' | 'activity' | 'flow' | 'budgets' | 'invest' | 'wealth' | 'byaaz' | 'insights' | 'docs' | 'settings';

/** The app's main pages. The phone shows them in the dock, the wide web app in its side menu. */
export const TABS: { key: TabKey; label: string; href: string; icon: IconName; hint?: string }[] = [
  { key: 'home', label: 'Home', href: '/', icon: 'home' },
  { key: 'activity', label: 'Activity', href: '/activity', icon: 'activity', hint: 'Every entry, newest first' },
  { key: 'flow', label: 'Cash flow', href: '/flow', icon: 'transfer', hint: 'Money in and out, month by month' },
  { key: 'budgets', label: 'Budgets', href: '/budgets', icon: 'budget', hint: 'Limits for each kind of spending' },
  { key: 'invest', label: 'Invest', href: '/invest', icon: 'income', hint: 'SIPs, deposits, gold and shares' },
  { key: 'wealth', label: 'Net worth', href: '/wealth', icon: 'wealth', hint: 'Everything you own and owe' },
  { key: 'byaaz', label: 'Byaaz', href: '/byaaz', icon: 'givetake', hint: 'Money lent at interest' },
  { key: 'insights', label: 'Insights', href: '/insights', icon: 'insights', hint: 'Where the money went' },
  { key: 'docs', label: 'Docs', href: '/docs', icon: 'doc', hint: 'Papers, policies and IDs' },
  { key: 'settings', label: 'Settings', href: '/settings', icon: 'settings', hint: 'Theme, lock, backup and more' },
];

/** Pages that are not tabs but are opened often enough to sit in the menu. They open over the current page. */
export const LINKS: { key: string; label: string; href: string; icon: IconName; hint: string }[] = [
  { key: 'split', label: 'SplitMoney', href: '/split', icon: 'split', hint: 'Split bills with friends' },
  { key: 'give-take', label: 'Give & Take', href: '/give-take', icon: 'givetake', hint: 'Money you lent or owe' },
  { key: 'cash', label: 'Cash wallet', href: '/cash', icon: 'cash', hint: 'Withdrawals and cash spends' },
  { key: 'invoices', label: 'Invoices', href: '/invoices', icon: 'doc', hint: 'Bill your clients, send a PDF' },
  { key: 'bills', label: 'Bills', href: '/bills', icon: 'bills', hint: 'What is due and when' },
];
