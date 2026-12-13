import { useAppState } from '../lib/app-state';
import { Segmented } from './ui';

/** Whose money the page shows: yours, a followed person's, or everyone's. Only there when this phone follows someone. */
export function PersonSwitch() {
  const { people, scope, setScope } = useAppState();
  if (!people.length) return null;
  const options = [{ key: 'me', label: 'Me' }, ...people.map((x) => ({ key: x.tag, label: x.label })), { key: 'all', label: 'All' }];
  return <Segmented testID="person.switch" options={options} value={scope} onChange={setScope} />;
}
