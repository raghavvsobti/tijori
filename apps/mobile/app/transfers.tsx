import { useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import { findTransferFixes, formatMoney, money, type Entry } from '@tijori/core';
import { Text } from '../components/text';
import { Card, Empty, GroupLabel, NavLink, PrimaryButton, Row, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { accountLabel } from '../lib/present';
import { useTheme } from '../lib/theme';

const when = (at: string) => `${at.slice(0, 10)} ${at.slice(11, 16)}`;

/**
 * Money moved between the user's own accounts that still counts as a spend on one side and an income on the
 * other. One tap turns each pair into a linked transfer, so spending and earning stop being inflated.
 */
export default function Transfers() {
  const router = useRouter();
  const { p } = useTheme();
  const { store, version, accounts, categories, fixTransfers } = useAppState();
  const [done, setDone] = useState<number | null>(null);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/settings'));
  const fixes = useMemo(() => findTransferFixes(store.entries(), categories), [store, categories, version]);
  const name = (e: Entry) => accountLabel(accounts.find((a) => a.id === e.accountId));
  const count = fixes.pairs.length + fixes.singles.length;

  return (
    <SheetScreen testID="transfers.screen" title="Own account transfers" left={<NavLink testID="transfers.back" label="Settings" onPress={close} />}>
      <Text style={{ marginHorizontal: 4, fontSize: 15, color: p.sub }}>
        Money you move from one of your accounts to another is not spending or earning. Tijori pairs new ones on its own when both messages arrive within 30 minutes. These older ones still count twice.
      </Text>

      {count === 0 ? (
        <Card>
          <Empty testID="transfers.empty" title={done ? `Fixed ${done} entr${done === 1 ? 'y' : 'ies'}` : 'Nothing counted twice'} body="Mark a single entry as a transfer by picking the Internal transfer category on it." />
        </Card>
      ) : (
        <>
          {fixes.pairs.length ? (
            <>
              <GroupLabel>{`Pairs found · ${fixes.pairs.length}`}</GroupLabel>
              <Card>
                {fixes.pairs.map(([out, inn], i) => (
                  <Row
                    key={out.id}
                    testID={`transfers.pair.${i}`}
                    icon="transfer"
                    iconTone="blue"
                    title={`${name(out)} → ${name(inn)}`}
                    meta={when(out.occurredAt)}
                    value={formatMoney(money(Math.abs(out.money.minor), out.money.currency))}
                    last={i === fixes.pairs.length - 1}
                  />
                ))}
              </Card>
            </>
          ) : null}
          {fixes.singles.length ? (
            <>
              <GroupLabel>{`Filed as transfer, still counted · ${fixes.singles.length}`}</GroupLabel>
              <Card>
                {fixes.singles.map((e, i) => (
                  <Row
                    key={e.id}
                    testID={`transfers.single.${i}`}
                    icon="transfer"
                    iconTone="gray"
                    title={e.merchant ?? name(e)}
                    meta={`${name(e)} · ${when(e.occurredAt)}`}
                    value={formatMoney(money(Math.abs(e.money.minor), e.money.currency))}
                    last={i === fixes.singles.length - 1}
                  />
                ))}
              </Card>
            </>
          ) : null}
          <PrimaryButton testID="transfers.fix" label={`Mark ${count === 1 ? 'it' : `all ${count}`} as transfers`} onPress={() => setDone(fixTransfers(fixes.pairs, fixes.singles))} />
          <Text style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>A pair is two entries with the same amount, one out and one in, on two of your accounts within 3 days. Open any entry later to change its category back.</Text>
        </>
      )}
    </SheetScreen>
  );
}
