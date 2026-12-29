import { useCallback, useRef } from 'react';
import { useAppState } from '../app-state';
import { nowLocal } from '../clock';
import { GOALS_KEY, type Goal } from '../goals';
import { holdingLines } from '../invest-export';
import { BUDGETS_KEY, usePersisted, type Budget } from '../persisted';
import { useNetWorth } from '../use-networth';
import { useUpcoming } from '../use-upcoming';
import { openFiles } from './files';
import type { Book } from './tools';

/**
 * Hands out the person's money as Khazanchi's tools read it. The returned function always gives the newest data,
 * so an entry saved in the middle of a chat is there for the next question.
 */
export function useBook(): () => Book {
  const { store, accounts, categories, settings, version } = useAppState();
  const { holdings, byCurrency } = useNetWorth();
  const upcoming = useUpcoming(30);
  const [budgets] = usePersisted<Budget[]>(settings, BUDGETS_KEY, []);
  const [goals] = usePersisted<Goal[]>(settings, GOALS_KEY, []);
  const latest = useRef({ store, accounts, categories, holdings, byCurrency, upcoming, budgets, goals, version });
  latest.current = { store, accounts, categories, holdings, byCurrency, upcoming, budgets, goals, version };
  return useCallback((): Book => {
    const c = latest.current;
    return {
      now: nowLocal(),
      accounts: c.accounts,
      categories: c.categories,
      entries: c.store.entries(),
      budgets: c.budgets,
      people: c.holdings.people,
      goals: c.goals,
      holdings: holdingLines(c.holdings.stocks, c.holdings.sips),
      deposits: c.holdings.deposits,
      netWorth: c.byCurrency,
      upcoming: c.upcoming,
      files: openFiles(),
    };
  }, []);
}
