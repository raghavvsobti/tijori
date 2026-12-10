import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { Text } from '../components/text';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type { CurrencyCode } from '@tijori/core';
import { FormInput, FormRow, FormSwitch, isDate, num } from '../components/form';
import { Card, GroupLabel, Icon, NavLink, Row, Segmented, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import type { Attachment } from '../lib/assets';
import { openAttachment, pickDocument, pickPhotos, removeAttachment } from '../lib/attachments';
import { newId } from '../lib/ids';
import { FREQUENCIES, INSURANCE_KEY, POLICY_TYPES, REMIND_DAYS, coverLabel, guessCount, parsePolicyText, type Policy, type PolicyGuess, type PolicyType, type PremiumFrequency } from '../lib/insurance';
import { usePersisted } from '../lib/persisted';
import { useTheme } from '../lib/theme';
import { canReadDocs, readImageText, readPdfText } from '../modules/sms-reader';

const minorText = (m: number | undefined) => (m ? String(m / 100) : '');

/** Add or edit an insurance policy. A scanned policy document fills what it can. */
export default function PolicySheet() {
  const router = useRouter();
  const { p } = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { settings, accounts } = useAppState();
  const [policies, setPolicies] = usePersisted<Policy[]>(settings, INSURANCE_KEY, []);
  const ex = policies.find((x) => x.id === id);
  const currencies = [...new Set<CurrencyCode>([...accounts.map((a) => a.currency), 'INR', ...(ex ? [ex.currency] : [])])];
  const [type, setType] = useState<PolicyType>(ex?.type ?? 'Health');
  const [name, setName] = useState(ex?.name ?? '');
  const [insurer, setInsurer] = useState(ex?.insurer ?? '');
  const [policyNo, setPolicyNo] = useState(ex?.policyNo ?? '');
  const [cover, setCover] = useState(minorText(ex?.coverMinor));
  const [premium, setPremium] = useState(minorText(ex?.premiumMinor));
  const [frequency, setFrequency] = useState<PremiumFrequency>(ex?.frequency ?? 'yearly');
  const [start, setStart] = useState(ex?.startOn ?? '');
  const [due, setDue] = useState(ex?.nextDueOn ?? '');
  const [end, setEnd] = useState(ex?.endOn ?? '');
  const [nominee, setNominee] = useState(ex?.nominee ?? '');
  const [currency, setCurrency] = useState<CurrencyCode>(ex?.currency ?? currencies[0] ?? 'INR');
  const [notes, setNotes] = useState(ex?.notes ?? '');
  const [docs, setDocs] = useState<Attachment[]>(ex?.docs ?? []);
  const [remind, setRemind] = useState(ex?.remind ?? true);
  const [scanning, setScanning] = useState(false);
  const [scanNote, setScanNote] = useState('');
  const [error, setError] = useState('');
  const close = () => (router.canGoBack() ? router.back() : router.replace('/insurance'));

  const fill = (g: PolicyGuess) => {
    if (g.type) setType(g.type);
    if (g.insurer && !insurer.trim()) setInsurer(g.insurer);
    if (g.policyNo && !policyNo.trim()) setPolicyNo(g.policyNo);
    if (g.coverMinor && !cover.trim()) setCover(minorText(g.coverMinor));
    if (g.premiumMinor && !premium.trim()) setPremium(minorText(g.premiumMinor));
    if (g.frequency) setFrequency(g.frequency);
    if (g.startOn && !start.trim()) setStart(g.startOn);
    if (g.nextDueOn && !due.trim()) setDue(g.nextDueOn);
    if (g.endOn && !end.trim()) setEnd(g.endOn);
    if (g.nominee && !nominee.trim()) setNominee(g.nominee);
    if (g.currency && currencies.includes(g.currency)) setCurrency(g.currency);
    if (!name.trim() && (g.insurer || g.type)) setName([g.insurer, g.type ?? type].filter(Boolean).join(' '));
  };

  const scan = async (from: 'document' | 'photo') => {
    setScanNote('');
    setError('');
    let doc: Attachment | null = null;
    try {
      doc = from === 'document' ? await pickDocument() : ((await pickPhotos())[0] ?? null);
    } catch (e) {
      setScanNote(e instanceof Error ? e.message : 'Could not open the file');
      return;
    }
    if (!doc) return;
    setDocs((d) => [...d, doc]);
    if (!canReadDocs()) return setScanNote('Attached. Reading documents needs the Android app.');
    setScanning(true);
    try {
      const text = /\.pdf$/i.test(doc.name) ? await readPdfText(doc.uri, '') : await readImageText(doc.uri);
      const g = parsePolicyText(text);
      const n = guessCount(g);
      fill(g);
      setScanNote(n ? `Filled ${n} field${n === 1 ? '' : 's'}. Check them before you save.` : 'Attached. Tijori could not find policy details in it.');
    } catch (e) {
      const locked = (e as { code?: string }).code === 'BAD_PASSWORD';
      setScanNote(locked ? 'Attached. The PDF has a password, so fill the fields yourself.' : 'Attached. Tijori could not read it, so fill the fields yourself.');
    } finally {
      setScanning(false);
    }
  };

  const removeDoc = (d: Attachment) => {
    setDocs(docs.filter((x) => x.uri !== d.uri));
    // A document saved before stays on disk until the policy is saved without it.
    if (!ex?.docs.some((x) => x.uri === d.uri)) removeAttachment(d);
  };

  const save = () => {
    if (!name.trim()) return setError('Add a name for the policy');
    const coverN = cover.trim() ? num(cover) : 0;
    const premiumN = premium.trim() ? num(premium) : 0;
    if (!(coverN >= 0) || !(premiumN >= 0)) return setError('Cover and premium must be amounts');
    for (const [label, v] of [
      ['Start date', start],
      ['Next due date', due],
      ['End date', end],
    ] as const)
      if (v.trim() && !isDate(v.trim())) return setError(`${label} must be YYYY-MM-DD`);
    const opt = (k: string, v: string) => (v.trim() ? { [k]: v.trim() } : {});
    const next: Policy = {
      id: ex?.id ?? newId('pol'),
      name: name.trim(),
      type,
      currency,
      coverMinor: Math.round(coverN * 100),
      premiumMinor: Math.round(premiumN * 100),
      frequency,
      docs,
      remind,
      ...opt('insurer', insurer),
      ...opt('policyNo', policyNo),
      ...opt('startOn', start),
      ...opt('nextDueOn', due),
      ...opt('endOn', end),
      ...opt('nominee', nominee),
      ...opt('notes', notes),
    };
    ex?.docs.filter((d) => !docs.some((x) => x.uri === d.uri)).forEach(removeAttachment);
    setPolicies(ex ? policies.map((x) => (x.id === ex.id ? next : x)) : [...policies, next]);
    close();
  };

  const del = () => {
    if (!ex) return;
    ex.docs.forEach(removeAttachment);
    setPolicies(policies.filter((x) => x.id !== ex.id));
    close();
  };

  const chip = (t: PolicyType) => {
    const on = t === type;
    return (
      <Pressable key={t} testID={`policy.type.${t}`} onPress={() => setType(t)} style={{ paddingVertical: 7, paddingHorizontal: 14, borderRadius: 16, backgroundColor: on ? p.accent : p.card }}>
        <Text style={{ fontSize: 14, fontWeight: '600', color: on ? p.onAccent : p.text }}>{t}</Text>
      </Pressable>
    );
  };

  return (
    <SheetScreen testID="policy.screen" title={ex ? 'Edit policy' : 'New policy'} left={<NavLink testID="policy.cancel" label="Cancel" onPress={close} />} right={<NavLink testID="policy.save" label="Save" bold onPress={save} />}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 2 }}>
        {POLICY_TYPES.map(chip)}
      </ScrollView>

      <Card>
        <Row
          testID="policy.scan"
          icon="doc"
          iconTone="blue"
          title="Scan policy document"
          meta="Optional · fills the fields below"
          trailing={scanning ? <ActivityIndicator color={p.sub} /> : null}
          onPress={() => void (scanning || scan('document'))}
        />
        <Row testID="policy.scan.photo" icon="camera" iconTone="gray" title="Use a photo instead" onPress={() => void (scanning || scan('photo'))} last />
      </Card>
      {scanNote ? (
        <Text testID="policy.scan.note" style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>
          {scanNote}
        </Text>
      ) : null}

      <Card>
        <FormRow label="Name">
          <FormInput testID="policy.name" value={name} onChange={setName} placeholder="Family health" />
        </FormRow>
        <FormRow label="Insurer">
          <FormInput testID="policy.insurer" value={insurer} onChange={setInsurer} placeholder="Star Health, AXA…" />
        </FormRow>
        <FormRow label="Policy number" last>
          <FormInput testID="policy.number" value={policyNo} onChange={setPolicyNo} placeholder="Optional" raw />
        </FormRow>
      </Card>

      {currencies.length > 1 ? <Segmented<CurrencyCode> testID="policy.currency" options={currencies.map((c) => ({ key: c, label: c }))} value={currency} onChange={setCurrency} /> : null}

      <Card>
        <FormRow label={coverLabel(type)}>
          <FormInput testID="policy.cover" value={cover} onChange={setCover} placeholder={`${currency} 0`} keyboard="decimal-pad" />
        </FormRow>
        <FormRow label="Premium" last>
          <FormInput testID="policy.premium" value={premium} onChange={setPremium} placeholder={`${currency} 0`} keyboard="decimal-pad" />
        </FormRow>
      </Card>
      <Segmented<PremiumFrequency> testID="policy.frequency" options={FREQUENCIES} value={frequency} onChange={setFrequency} />

      <Card>
        <FormRow label="Start date">
          <FormInput testID="policy.start" value={start} onChange={setStart} placeholder="YYYY-MM-DD" keyboard="numbers-and-punctuation" />
        </FormRow>
        <FormRow label="Next due">
          <FormInput testID="policy.due" value={due} onChange={setDue} placeholder="YYYY-MM-DD" keyboard="numbers-and-punctuation" />
        </FormRow>
        <FormRow label="Ends on">
          <FormInput testID="policy.end" value={end} onChange={setEnd} placeholder="Optional" keyboard="numbers-and-punctuation" />
        </FormRow>
        <FormRow label="Nominee">
          <FormInput testID="policy.nominee" value={nominee} onChange={setNominee} placeholder="Optional" />
        </FormRow>
        <FormRow label="Notes" last>
          <FormInput testID="policy.notes" value={notes} onChange={setNotes} placeholder="Optional" />
        </FormRow>
      </Card>

      <Card>
        <FormSwitch label={`Remind me ${REMIND_DAYS} days before`} hint="Each premium and the end date" value={remind} onChange={setRemind} last />
      </Card>

      <GroupLabel>Documents</GroupLabel>
      <Card>
        {docs.map((d, i) => (
          <Row
            key={d.uri}
            testID={`policy.doc.${i}`}
            icon="doc"
            iconTone="gray"
            title={d.name}
            onPress={() => void openAttachment(d)}
            trailing={
              <Pressable testID={`policy.doc.${i}.remove`} accessibilityLabel="Remove document" hitSlop={10} onPress={() => removeDoc(d)}>
                <Icon name="trash" size={18} color={p.neg} />
              </Pressable>
            }
          />
        ))}
        <Row testID="policy.doc.add" icon="plus" iconTone="blue" title="Attach a document" onPress={() => void pickDocument().then((d) => d && setDocs((x) => [...x, d]))} last />
      </Card>

      {error ? (
        <Text testID="policy.error" style={{ marginHorizontal: 4, fontSize: 13, color: p.neg }}>
          {error}
        </Text>
      ) : null}
      {ex ? (
        <Pressable testID="policy.delete" onPress={del} style={{ height: 44, borderRadius: 14, backgroundColor: p.card, alignItems: 'center', justifyContent: 'center', marginTop: 8 }}>
          <Text style={{ fontSize: 17, color: p.neg }}>Delete policy</Text>
        </Pressable>
      ) : null}
      <View style={{ height: 8 }} />
    </SheetScreen>
  );
}
