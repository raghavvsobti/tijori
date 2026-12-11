import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../components/text';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { formatMoney, money, type CurrencyCode } from '@tijori/core';
import { FormInput, FormRow, isDate, num } from '../components/form';
import { Card, NavLink, Segmented, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { ASSETS_KEY, isMetal, type AssetKind, type OtherAsset } from '../lib/assets';
import { newId } from '../lib/ids';
import { METAL_RATES_KEY, PURITY, metalValueMinor, perGramMinor, type MetalRates } from '../lib/metals';
import { usePersisted } from '../lib/persisted';
import { syncMetals } from '../lib/price-sync';
import { useTheme } from '../lib/theme';
import { DateField } from '../components/date-field';
import { todayIso } from '../lib/plans';

const KINDS: { key: AssetKind; label: string }[] = [
  { key: 'Gold', label: 'Gold' },
  { key: 'Silver', label: 'Silver' },
  { key: 'PF / PPF', label: 'PF' },
  { key: 'Crypto', label: 'Crypto' },
  { key: 'Insurance', label: 'Policy' },
  { key: 'Other', label: 'Other' },
];

/** Add or edit gold, silver, PF/PPF, crypto, insurance or anything else of value. Gold and silver
 *  take grams and purity; their value follows the daily rate. */
export default function AssetSheet() {
  const router = useRouter();
  const { p } = useTheme();
  const { id, kind: kindParam } = useLocalSearchParams<{ id?: string; kind?: AssetKind }>();
  const { settings, accounts } = useAppState();
  const [list, setList] = usePersisted<OtherAsset[]>(settings, ASSETS_KEY, []);
  const [rates] = usePersisted<MetalRates | null>(settings, METAL_RATES_KEY, null);
  const ex = list.find((x) => x.id === id);
  const currencies = [...new Set<CurrencyCode>([...accounts.map((a) => a.currency), 'INR', 'AED', 'USD'])];
  const [kind, setKind] = useState<AssetKind>(ex?.kind ?? (KINDS.some((k) => k.key === kindParam) ? kindParam! : 'Gold'));
  const [currency, setCurrency] = useState<CurrencyCode>(ex?.currency ?? currencies[0] ?? 'INR');
  const [name, setName] = useState(ex?.name ?? '');
  const [value, setValue] = useState(ex ? String(ex.valueMinor / 100) : '');
  const [grams, setGrams] = useState(ex?.grams ? String(ex.grams) : '');
  const [purity, setPurity] = useState(ex?.purity ?? '');
  const [invested, setInvested] = useState(ex?.investedMinor !== undefined ? String(ex.investedMinor / 100) : '');
  const [boughtOn, setBoughtOn] = useState(ex?.boughtOn ?? '');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/assets'));

  const metal = isMetal(kind) ? kind : null;
  const pur = metal ? (PURITY[metal].some((x) => x.key === purity) ? purity : PURITY[metal][metal === 'Gold' ? 1 : 0]!.key) : '';
  const perGram = metal ? perGramMinor(rates, metal, currency) : null;
  const live = metal && num(grams) > 0 ? metalValueMinor(rates, metal, num(grams), pur, currency) : null;
  const fmt = (m: number) => formatMoney(money(m, currency));

  const refresh = async () => {
    setLoading(true);
    await syncMetals(settings, [currency], true);
    setLoading(false);
  };

  const save = () => {
    if (metal && !(num(grams) > 0)) return setError('Add the weight in grams');
    const worth = live ?? Math.round(num(value) * 100);
    if (!(worth > 0)) return setError(metal ? 'No rate yet. Tap Update rate, or type what it is worth' : 'Add what it is worth today');
    if (boughtOn && !isDate(boughtOn)) return setError('Pick when you bought it');
    const a: OtherAsset = {
      id: ex?.id ?? newId('ast'),
      name: name.trim() || (metal ? `${metal} ${pur}, ${num(grams)} g` : kind),
      kind,
      currency,
      valueMinor: worth,
      ...(metal ? { grams: num(grams), purity: pur } : {}),
      ...(num(invested) > 0 ? { investedMinor: Math.round(num(invested) * 100) } : {}),
      ...(boughtOn ? { boughtOn } : {}),
    };
    setList(ex ? list.map((x) => (x.id === ex.id ? a : x)) : [...list, a]);
    close();
  };

  return (
    <SheetScreen testID="asset.screen" title={ex ? ex.name : 'New asset'} left={<NavLink label="Cancel" onPress={close} />} right={<NavLink testID="asset.save" label="Save" bold onPress={save} />}>
      <Segmented<AssetKind> options={KINDS} value={kind} onChange={setKind} />
      <Segmented<CurrencyCode> options={currencies.map((c) => ({ key: c, label: c }))} value={currency} onChange={setCurrency} />
      {metal ? <Segmented<string> options={PURITY[metal]} value={pur} onChange={setPurity} /> : null}
      <Card>
        <FormRow label="Name">
          <FormInput testID="asset.name" value={name} onChange={setName} placeholder={metal ? `${metal} coins` : kind === 'PF / PPF' ? 'EPF' : 'Name'} />
        </FormRow>
        {metal ? (
          <FormRow label="Grams">
            <FormInput testID="asset.grams" value={grams} onChange={setGrams} placeholder="0" keyboard="decimal-pad" />
          </FormRow>
        ) : null}
        <FormRow label="Worth today">
          {live !== null ? (
            <Text testID="asset.live" style={{ flex: 1, textAlign: 'right', fontSize: 17, fontWeight: '600', color: p.text }}>
              {fmt(live)}
            </Text>
          ) : (
            <FormInput testID="asset.value" value={value} onChange={setValue} placeholder={`${currency} 0`} keyboard="decimal-pad" />
          )}
        </FormRow>
        <FormRow label="Paid">
          <FormInput value={invested} onChange={setInvested} placeholder="Optional" keyboard="decimal-pad" />
        </FormRow>
        <FormRow label="Bought on" last>
          <DateField testID="asset.bought-on" value={boughtOn} onChange={setBoughtOn} title="Bought on" placeholder="Optional" max={todayIso()} optional />
        </FormRow>
      </Card>
      {metal ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', marginHorizontal: 4, gap: 8 }}>
          <Text testID="asset.rate" style={{ flex: 1, fontSize: 13, color: p.sub }}>
            {perGram !== null
              ? `${metal} ${fmt(perGram)} a gram (pure), ${pur} ${fmt(Math.round(perGram * PURITY[metal].find((x) => x.key === pur)!.share))}. Spot rate of ${rates!.at.slice(0, 10)}. Jewellers charge more.`
              : 'No rate yet. Needs internet once.'}
          </Text>
          <NavLink testID="asset.refresh" label={loading ? 'Updating…' : 'Update rate'} onPress={() => void refresh()} />
        </View>
      ) : null}
      {error ? <Text style={{ marginHorizontal: 4, fontSize: 13, color: p.neg }}>{error}</Text> : null}
      {ex ? (
        <Pressable
          onPress={() => {
            setList(list.filter((x) => x.id !== ex.id));
            close();
          }}
          style={{ height: 44, borderRadius: 14, backgroundColor: p.card, alignItems: 'center', justifyContent: 'center', marginTop: 8 }}
        >
          <Text style={{ fontSize: 17, color: p.neg }}>Delete</Text>
        </Pressable>
      ) : null}
    </SheetScreen>
  );
}
