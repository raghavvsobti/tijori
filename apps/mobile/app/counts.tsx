import { Text } from 'react-native';
import { useRouter } from 'expo-router';
import { Card, GroupLabel, NavLink, SettingRow, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { COUNT_OFF_KEY } from '../lib/assets';
import { usePersisted } from '../lib/persisted';
import { useTheme, type IconName, type Tone } from '../lib/theme';

interface Item {
  key: string;
  label: string;
  hint: string;
  icon: IconName;
  tone: Tone;
}

const OWN: Item[] = [
  { key: 'accounts', label: 'Bank and cash', hint: 'Balance of your accounts', icon: 'bank', tone: 'blue' },
  { key: 'deposits', label: 'Fixed deposits', hint: 'FDs and RDs', icon: 'bank', tone: 'teal' },
  { key: 'sips', label: 'Mutual funds', hint: 'Funds and SIPs', icon: 'wealth', tone: 'green' },
  { key: 'stocks', label: 'Stocks', hint: 'Shares and ETFs', icon: 'wealth', tone: 'purple' },
  { key: 'property', label: 'Property', hint: 'Homes, land and plots', icon: 'home2', tone: 'orange' },
  { key: 'metals', label: 'Gold and silver', hint: 'Coins, bars and jewellery', icon: 'metal', tone: 'pink' },
  { key: 'other', label: 'PF, crypto and other', hint: 'PF, PPF, NPS, crypto', icon: 'gift', tone: 'gray' },
  { key: 'lent', label: 'Lent to others', hint: 'Money people owe you', icon: 'givetake', tone: 'gray' },
];
const OWE: Item[] = [
  { key: 'loans', label: 'Property loans', hint: 'Home loan and similar', icon: 'home2', tone: 'red' },
  { key: 'cards', label: 'Credit cards', hint: 'What is owed on your cards', icon: 'card', tone: 'red' },
  { key: 'owed', label: 'You owe', hint: 'Money you owe people', icon: 'givetake', tone: 'red' },
];

/** Choose what adds into net worth and into the investment total. A switch that is off leaves that part out of both. */
export default function Counts() {
  const router = useRouter();
  const { p } = useTheme();
  const { settings } = useAppState();
  const [off, setOff] = usePersisted<string[]>(settings, COUNT_OFF_KEY, []);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/settings'));
  const set = (key: string, on: boolean) => setOff(on ? off.filter((k) => k !== key) : [...new Set([...off, key])]);
  const rows = (list: Item[]) => (
    <Card>
      {list.map((x, i) => (
        <SettingRow key={x.key} testID={`counts.${x.key}`} icon={x.icon} iconTone={x.tone} label={x.label} hint={x.hint} switchValue={!off.includes(x.key)} onSwitch={(v) => set(x.key, v)} last={i === list.length - 1} />
      ))}
    </Card>
  );
  return (
    <SheetScreen testID="counts.screen" title="What counts" left={<NavLink testID="counts.back" label="Settings" onPress={close} />}>
      <GroupLabel>You own</GroupLabel>
      {rows(OWN)}
      <GroupLabel>You owe</GroupLabel>
      {rows(OWE)}
      <Text style={{ marginHorizontal: 16, fontSize: 13, color: p.sub }}>
        A part you switch off stays in the app. It just does not add into Net worth on Home and in the Net worth tab, or into the total on Invest. Your Total balance is always bank and cash.
      </Text>
    </SheetScreen>
  );
}
