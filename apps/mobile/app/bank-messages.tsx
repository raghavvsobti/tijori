import { Text } from 'react-native';
import { useRouter } from 'expo-router';
import { Card, Empty, NavLink, Row, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { BANK_CONFIG_KEY, configFor, type BankConfigs } from '../lib/bank-config';
import { usePersisted } from '../lib/persisted';
import { useTheme } from '../lib/theme';

/** One row per bank: what it calls an FD and how many messages Tijori was taught for it. */
export default function BankMessages() {
  const router = useRouter();
  const { p } = useTheme();
  const { accounts, settings } = useAppState();
  const [configs] = usePersisted<BankConfigs>(settings, BANK_CONFIG_KEY, {});
  const banks = accounts.filter((a) => a.kind !== 'cash');
  const close = () => (router.canGoBack() ? router.back() : router.replace('/settings'));

  return (
    <SheetScreen testID="bank-messages.screen" title="Bank messages" left={<NavLink label="Close" onPress={close} />}>
      <Text style={{ marginHorizontal: 4, fontSize: 15, lineHeight: 21, color: p.sub2 }}>
        Each bank words its SMS its own way. Tell Tijori what your bank calls a fixed deposit, and teach it any message it misses.
      </Text>
      {banks.length === 0 ? (
        <Card>
          <Empty title="No banks yet" body="Add one in Settings, Banks & accounts." />
        </Card>
      ) : (
        <Card>
          {banks.map((a, i) => {
            const c = configFor(configs, a);
            return (
              <Row
                key={a.id}
                testID={`bank-messages.row.${a.institution}`}
                icon="sms"
                iconTone="blue"
                title={a.institution}
                meta={`FD is called “${c.fdWords[0] ?? 'FD'}”${c.templates.length ? ` · ${c.templates.length} taught message${c.templates.length === 1 ? '' : 's'}` : ''}`}
                chevron
                onPress={() => router.push({ pathname: '/bank-config', params: { id: a.id } })}
                last={i === banks.length - 1}
              />
            );
          })}
        </Card>
      )}
      <Text style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>FD messages update Fixed deposits: opening, renewal and maturity.</Text>
    </SheetScreen>
  );
}
