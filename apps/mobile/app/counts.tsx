import { Text } from '../components/text';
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
  { key: 'deposits', label: 'Fixed deposits', hint: 'FDs and RDs', icon: 'bank', tone: 'teal' },
  { key: 'sips', label: 'Mutual funds', hint: 'Funds and SIPs', icon: 'wealth', tone: 'green' },
  { key: 'stocks', label: 'Stocks', hint: 'Shares and ETFs', icon: 'wealth', tone: 'purple' },
  { key: 'property', label: 'Property', hint: 'Homes, land and plots', icon: 'home2', tone: 'orange' },
  { key: 'metals', label: 'Gold and silver', hint: 'Coins, bars and jewellery', icon: 'metal', tone: 'pink' },
  { key: 'other', label: 'PF, crypto and other', hint: 'PF, PPF, NPS, crypto', icon: 'gift', tone: 'gray' },
];
/** Choose which kinds of investment add into the Invest total. Net worth is not touched. */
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
    <SheetScreen testID="counts.screen" title="Investments total" left={<NavLink testID="counts.back" label="Settings" onPress={close} />}>
      <GroupLabel>Add into the investments total</GroupLabel>
      {rows(OWN)}
      <Text style={{ marginHorizontal: 16, fontSize: 13, color: p.sub }}>A kind you switch off stays in the app. It only leaves the total, the amount put in and the gain on the Invest tab. Net worth and Total balance do not change.</Text>
    </SheetScreen>
  );
}
