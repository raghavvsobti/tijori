import { useState } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { Text } from '../components/text';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { formatMoney, money, type CurrencyCode } from '@tijori/core';
import { FormInput, FormRow, isDate, num } from '../components/form';
import { Card, GroupLabel, Icon, NavLink, Segmented, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { PROPERTIES_KEY, type Attachment, type Property, type PropertyKind } from '../lib/assets';
import { openAttachment, pickDocument, pickPhotos, removeAttachment } from '../lib/attachments';
import { newId } from '../lib/ids';
import { usePersisted } from '../lib/persisted';
import { useTheme } from '../lib/theme';
import { DateField } from '../components/date-field';
import { todayIso } from '../lib/plans';

const KINDS: PropertyKind[] = ['Apartment', 'Villa', 'House', 'Land', 'Commercial'];

/** Add or edit a property: value, purchase, loan, photos and documents (sale deed, receipts). */
export default function PropertySheet() {
  const router = useRouter();
  const { p } = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { settings, accounts } = useAppState();
  const [list, setList] = usePersisted<Property[]>(settings, PROPERTIES_KEY, []);
  const ex = list.find((x) => x.id === id);
  const currencies = [...new Set<CurrencyCode>(['INR', 'AED', ...accounts.map((a) => a.currency)])];
  const [name, setName] = useState(ex?.name ?? '');
  const [kind, setKind] = useState<PropertyKind>(ex?.kind ?? 'Apartment');
  const [location, setLocation] = useState(ex?.location ?? '');
  const [currency, setCurrency] = useState<CurrencyCode>(ex?.currency ?? 'INR');
  const [boughtOn, setBoughtOn] = useState(ex?.boughtOn ?? '');
  const [bought, setBought] = useState(ex?.boughtMinor !== undefined ? String(ex.boughtMinor / 100) : '');
  const [value, setValue] = useState(ex ? String(ex.valueMinor / 100) : '');
  const [loan, setLoan] = useState(ex?.loanMinor ? String(ex.loanMinor / 100) : '');
  const [notes, setNotes] = useState(ex?.notes ?? '');
  const [photos, setPhotos] = useState<Attachment[]>(ex?.photos ?? []);
  const [docs, setDocs] = useState<Attachment[]>(ex?.docs ?? []);
  const [error, setError] = useState('');
  const close = () => (router.canGoBack() ? router.back() : router.replace('/properties'));
  const fmt = (minor: number) => formatMoney(money(minor, currency));
  const gain = num(value) > 0 && num(bought) > 0 ? num(value) - num(bought) : null;

  const save = () => {
    if (!name.trim()) return setError('Name it, like Pune flat');
    if (!(num(value) > 0)) return setError('Add what it is worth today');
    if (boughtOn && !isDate(boughtOn)) return setError('Pick when you bought it');
    const item: Property = {
      id: ex?.id ?? newId('prop'),
      name: name.trim(),
      kind,
      currency,
      valueMinor: Math.round(num(value) * 100),
      photos,
      docs,
      ...(location.trim() ? { location: location.trim() } : {}),
      ...(boughtOn ? { boughtOn } : {}),
      ...(num(bought) > 0 ? { boughtMinor: Math.round(num(bought) * 100) } : {}),
      ...(num(loan) > 0 ? { loanMinor: Math.round(num(loan) * 100) } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    };
    setList(ex ? list.map((x) => (x.id === ex.id ? item : x)) : [...list, item]);
    close();
  };

  return (
    <SheetScreen testID="property.screen" title={ex ? ex.name : 'New property'} left={<NavLink label="Cancel" onPress={close} />} right={<NavLink testID="property.save" label="Save" bold onPress={save} />}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {photos.map((ph) => (
          <Pressable key={ph.uri} onPress={() => void openAttachment(ph)} onLongPress={() => (removeAttachment(ph), setPhotos(photos.filter((x) => x.uri !== ph.uri)))}>
            <Image source={{ uri: ph.uri }} style={{ width: 120, height: 90, borderRadius: 12, backgroundColor: p.fill }} />
          </Pressable>
        ))}
        <Pressable
          testID="property.add-photos"
          onPress={() => void pickPhotos().then((more) => setPhotos([...photos, ...more]))}
          style={{ width: 120, height: 90, borderRadius: 12, backgroundColor: p.card, alignItems: 'center', justifyContent: 'center', gap: 4 }}
        >
          <Icon name="plus" size={20} color={p.link} />
          <Text style={{ fontSize: 13, color: p.link }}>Add photos</Text>
        </Pressable>
      </ScrollView>
      {photos.length ? <Text style={{ marginHorizontal: 4, fontSize: 12, color: p.sub }}>Tap a photo to open it, hold to remove it.</Text> : null}

      <Segmented<PropertyKind> options={KINDS.map((k) => ({ key: k, label: k === 'Commercial' ? 'Office' : k }))} value={kind} onChange={setKind} />
      <Segmented<CurrencyCode> options={currencies.map((c) => ({ key: c, label: c }))} value={currency} onChange={setCurrency} />

      <Card>
        <FormRow label="Name">
          <FormInput testID="property.name" value={name} onChange={setName} placeholder="Pune flat" />
        </FormRow>
        <FormRow label="Location" last>
          <FormInput value={location} onChange={setLocation} placeholder="Baner, Pune" />
        </FormRow>
      </Card>

      <GroupLabel>Money</GroupLabel>
      <Card>
        <FormRow label="Worth today">
          <FormInput testID="property.value" value={value} onChange={setValue} placeholder={`${currency} 0`} keyboard="decimal-pad" />
        </FormRow>
        <FormRow label="Bought for">
          <FormInput testID="property.bought" value={bought} onChange={setBought} placeholder="Optional" keyboard="decimal-pad" />
        </FormRow>
        <FormRow label="Bought on">
          <DateField testID="property.bought-on" value={boughtOn} onChange={setBoughtOn} title="Bought on" placeholder="Optional" max={todayIso()} optional />
        </FormRow>
        <FormRow label="Loan left" last>
          <FormInput testID="property.loan" value={loan} onChange={setLoan} placeholder="Optional" keyboard="decimal-pad" />
        </FormRow>
      </Card>
      {gain !== null ? (
        <Text style={{ marginHorizontal: 4, fontSize: 13, fontWeight: '600', color: gain >= 0 ? p.pos : p.neg }}>
          {gain >= 0 ? 'Up' : 'Down'} {fmt(Math.abs(Math.round(gain * 100)))} since you bought it
          {num(loan) > 0 ? ` · your share ${fmt(Math.round((num(value) - num(loan)) * 100))} after the loan` : ''}
        </Text>
      ) : null}

      <GroupLabel>Documents</GroupLabel>
      <Card>
        {docs.map((d) => (
          <View key={d.uri} style={{ minHeight: 44, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10, borderBottomWidth: 0.5, borderBottomColor: p.sep }}>
            <Icon name="log" size={18} color={p.link} />
            <Pressable style={{ flex: 1 }} onPress={() => void openAttachment(d)}>
              <Text numberOfLines={1} style={{ fontSize: 15, color: p.text }}>
                {d.name}
              </Text>
            </Pressable>
            <Pressable hitSlop={8} onPress={() => (removeAttachment(d), setDocs(docs.filter((x) => x.uri !== d.uri)))}>
              <Text style={{ fontSize: 15, color: p.neg }}>Remove</Text>
            </Pressable>
          </View>
        ))}
        <Pressable testID="property.add-doc" onPress={() => void pickDocument().then((d) => d && setDocs([...docs, d]))} style={{ minHeight: 44, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Icon name="plus" size={16} color={p.link} />
          <Text style={{ fontSize: 17, color: p.link }}>Add sale deed, receipt, tax bill…</Text>
        </Pressable>
      </Card>

      <Card>
        <FormRow label="Notes" last>
          <FormInput value={notes} onChange={setNotes} placeholder="Tenant, maintenance…" />
        </FormRow>
      </Card>
      {error ? (
        <Text testID="property.error" style={{ marginHorizontal: 4, fontSize: 13, color: p.neg }}>
          {error}
        </Text>
      ) : null}
      {ex ? (
        <Pressable
          onPress={() => {
            [...ex.photos, ...ex.docs].forEach(removeAttachment);
            setList(list.filter((x) => x.id !== ex.id));
            close();
          }}
          style={{ height: 44, borderRadius: 14, backgroundColor: p.card, alignItems: 'center', justifyContent: 'center', marginTop: 8 }}
        >
          <Text style={{ fontSize: 17, color: p.neg }}>Delete property</Text>
        </Pressable>
      ) : null}
    </SheetScreen>
  );
}
