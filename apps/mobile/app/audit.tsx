import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useRouter } from 'expo-router';
import { formatMoney } from '@tijori/core';
import { Text } from '../components/text';
import { Card, Chip, Icon, NavLink, PrimaryButton, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { members, type Member } from '../lib/cloud/api';
import { AUDIT_PAGE, auditPage, auditText, auditWhen, type AuditRow } from '../lib/cloud/audit';
import { connect, linkedVault } from '../lib/cloud/cloud';
import { useCloudEnv } from '../lib/cloud/use-cloud';
import { accountLabel, entryTitle } from '../lib/present';
import { useTheme, type IconName } from '../lib/theme';

const ICON: Record<string, IconName> = { entry: 'activity', account: 'wealth', category: 'budget', rule: 'settings', setting: 'settings', member: 'family', invite: 'family', vault: 'lock', event: 'cloud' };

type Page = { rows: AuditRow[]; more: boolean };

/**
 * The family's audit log: who did what, and when. One page of 25 at a time.
 * Pages already seen are kept, so going back and forth is instant, and the next page is fetched before it is asked for.
 */
export default function Audit() {
  const { p } = useTheme();
  const router = useRouter();
  const env = useCloudEnv();
  const { rawStore, categories, settings } = useAppState();
  const vault = linkedVault(settings);
  const [who, setWho] = useState('');
  const [people, setPeople] = useState<Member[]>([]);
  const [index, setIndex] = useState(0);
  const [pages, setPages] = useState<Page[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // answers that arrive for an older question (another person picked meanwhile) are dropped
  const ask = useRef(0);

  const load = useCallback(
    async (have: Page[], forWho: string, token: number): Promise<Page[] | null> => {
      if (!vault) return null;
      const last = have[have.length - 1];
      const before = last?.rows[last.rows.length - 1]?.id;
      const { conn } = await connect(env);
      const next = await auditPage(conn, vault.id, { ...(before !== undefined ? { before } : {}), ...(forWho ? { userId: forWho } : {}) });
      return token === ask.current ? [...have, next] : null;
    },
    [env, vault?.id], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // a new person, or the first look: start from the newest line
  useEffect(() => {
    if (!vault) return;
    const token = ++ask.current;
    setIndex(0);
    setPages([]);
    setError('');
    setBusy(true);
    load([], who, token)
      .then((got) => got && setPages(got))
      .catch((e: unknown) => token === ask.current && setError(e instanceof Error ? e.message : String(e)))
      .finally(() => token === ask.current && setBusy(false));
  }, [who, vault?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // fetch the page after this one quietly, so Older shows it at once
  useEffect(() => {
    const here = pages[index];
    if (!here?.more || pages[index + 1] || busy) return;
    const token = ask.current;
    load(pages.slice(0, index + 1), who, token)
      .then((got) => got && setPages((now) => (now.length === index + 1 ? got : now)))
      .catch(() => undefined);
  }, [index, pages, busy, who, load]);

  useEffect(() => {
    if (!vault) return;
    connect(env)
      .then(({ conn }) => members(conn, vault.id))
      .then(setPeople)
      .catch(() => undefined);
  }, [vault?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // names for rows this device still has. Built once per ledger, not once per line.
  const names = useMemo(() => {
    const entries = new Map(rawStore.entries().map((e) => [e.id, e] as const));
    const accounts = new Map(rawStore.accounts().map((a) => [a.id, accountLabel(a)] as const));
    const cats = new Map(categories.map((c) => [c.id, c.name] as const));
    return (kind: string, id: string): string | null => {
      if (kind === 'entry') {
        const e = entries.get(id);
        return e ? `${entryTitle(e, categories)}, ${formatMoney({ ...e.money, minor: Math.abs(e.money.minor) })}` : null;
      }
      if (kind === 'account') return accounts.get(id) ?? null;
      if (kind === 'category') return cats.get(id) ?? null;
      return null;
    };
  }, [rawStore, categories]);

  const here = pages[index];
  const older = () => setIndex((i) => (pages[i + 1] ? i + 1 : i));
  const waiting = !!here?.more && !pages[index + 1];
  return (
    <SheetScreen testID="audit.screen" title="Audit log" left={<NavLink label="Done" onPress={() => router.back()} testID="audit.close" />}>
      {!vault ? (
        <Text style={{ fontSize: 16, lineHeight: 23, color: p.sub }}>The audit log belongs to a family Tijori. Link this device in Family sync and every change is logged from then on.</Text>
      ) : (
        <>
          <Text style={{ fontSize: 14, lineHeight: 20, color: p.sub, paddingHorizontal: 4 }}>Every change in {vault.name}, written by the server itself. Nobody can edit or remove a line.</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip testID="audit.who.all" label="Everyone" on={who === ''} onPress={() => setWho('')} />
            {people.map((m) => (
              <Chip key={m.userId} testID={`audit.who.${m.email}`} label={m.name || m.email} on={who === m.userId} onPress={() => setWho(m.userId)} />
            ))}
          </View>
          {error ? (
            <Text testID="audit.error" style={{ fontSize: 14, lineHeight: 20, color: p.neg, paddingHorizontal: 4 }}>
              {error}
            </Text>
          ) : null}
          {busy && !here ? <ActivityIndicator color={p.accent} style={{ marginVertical: 30 }} /> : null}
          {here && here.rows.length === 0 ? <Text style={{ fontSize: 15, color: p.sub, paddingHorizontal: 4 }}>Nothing logged yet.</Text> : null}
          {here && here.rows.length > 0 ? (
            <Card testID="audit.list">
              {here.rows.map((r, i) => {
                const t = auditText(r, names);
                return (
                  <View key={r.id} testID={`audit.row.${r.id}`} style={{ flexDirection: 'row', gap: 12, paddingVertical: 10, paddingHorizontal: 14, borderBottomWidth: i === here.rows.length - 1 ? 0 : 0.5, borderBottomColor: p.sep }}>
                    <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: p.fill, alignItems: 'center', justifyContent: 'center' }}>
                      <Icon name={ICON[r.targetKind] ?? 'doc'} size={16} color={r.action.endsWith('.delete') || r.action === 'member.remove' ? p.neg : p.sub} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                      <Text style={{ fontSize: 15, lineHeight: 20, color: p.text }}>
                        <Text style={{ fontWeight: '700' }}>{r.actor || 'Someone'}</Text> {t.what}
                      </Text>
                      {t.detail ? (
                        <Text numberOfLines={1} style={{ fontSize: 13, color: p.sub }}>
                          {t.detail}
                        </Text>
                      ) : null}
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 }}>
                        <Text style={{ fontSize: 12, color: p.sub }}>{auditWhen(r.at)}</Text>
                        <View style={{ paddingHorizontal: 6, height: 17, borderRadius: 5, justifyContent: 'center', backgroundColor: r.via === 'claude' ? p.accent : p.fill }}>
                          <Text style={{ fontSize: 10, fontWeight: '700', color: r.via === 'claude' ? p.onAccent : p.sub }}>{r.via === 'claude' ? 'Claude' : r.via === 'web' ? 'Web' : 'Phone'}</Text>
                        </View>
                      </View>
                    </View>
                  </View>
                );
              })}
            </Card>
          ) : null}
          {here ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <PrimaryButton testID="audit.newer" tone="plain" label="Newer" disabled={index === 0} onPress={() => setIndex((i) => Math.max(0, i - 1))} />
              </View>
              <Text testID="audit.page" style={{ fontSize: 13, fontWeight: '600', color: p.sub, minWidth: 64, textAlign: 'center' }}>
                Page {index + 1}
              </Text>
              <View style={{ flex: 1 }}>
                <PrimaryButton testID="audit.older" tone="plain" label={waiting ? 'Loading…' : 'Older'} disabled={!here.more || waiting} onPress={older} />
              </View>
            </View>
          ) : null}
          <Text style={{ fontSize: 12, color: p.sub, textAlign: 'center' }}>{AUDIT_PAGE} lines a page, newest first</Text>
        </>
      )}
    </SheetScreen>
  );
}
