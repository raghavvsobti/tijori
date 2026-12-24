import { useState } from 'react';
import { View } from 'react-native';
import { Text, TextInput } from '../components/text';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Card, GroupLabel, NavLink, Segmented, SheetScreen, noOutline } from '../components/ui';
import { PickFirst } from '../components/pick-first';
import { useAppState } from '../lib/app-state';
import { BANK_CONFIG_KEY, configFor, type BankConfigs } from '../lib/bank-config';
import { newId } from '../lib/ids';
import { usePersisted } from '../lib/persisted';
import { KIND_LABEL, findFields, learnTemplate, matchTemplate, type Field, type TemplateKind } from '../lib/sms-template';
import { useTheme } from '../lib/theme';

const FIELD_LABEL: Record<Field['name'], string> = { amount: 'Amount', rate: 'Rate %', maturity: 'Matures on', ref: 'Number (last digits)', merchant: 'Shop or person' };
const KINDS: TemplateKind[] = ['fd-opened', 'fd-renewed', 'fd-matured', 'spend', 'income'];

/** Paste a real message, pick what it is, and Tijori shows what it found before saving the pattern. */
export default function Teach() {
  const router = useRouter();
  const { p } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { accounts, settings } = useAppState();
  const [configs, setConfigs] = usePersisted<BankConfigs>(settings, BANK_CONFIG_KEY, {});
  const account = accounts.find((a) => a.id === id);
  const [kind, setKind] = useState<TemplateKind>('fd-opened');
  const [sample, setSample] = useState('');
  const [merchant, setMerchant] = useState('');
  const [trial, setTrial] = useState('');
  const [error, setError] = useState('');
  const close = () => (router.canGoBack() ? router.back() : router.replace('/bank-messages'));
  if (!account) return <PickFirst title="Teach a message" />;

  const fields = sample.trim() ? findFields(sample, kind, merchant) : [];
  const pattern = fields.length ? learnTemplate(sample, kind, fields) : '';
  const trialResult = trial.trim() && pattern ? matchTemplate({ id: 'x', kind, sample, pattern }, trial) : null;

  const save = () => {
    if (!fields.some((f) => f.name === 'amount') && kind !== 'fd-renewed') return setError('Tijori found no amount in this message. Paste the full SMS.');
    const config = configFor(configs, account);
    setConfigs({ ...configs, [account.id]: { ...config, templates: [...config.templates, { id: newId('tpl'), kind, sample: sample.trim(), pattern }] } });
    close();
  };

  return (
    <SheetScreen testID="teach.screen" title="Teach a message" left={<NavLink label="Cancel" onPress={close} />} right={<NavLink testID="teach.save" label="Save" bold onPress={save} />}>
      <GroupLabel>{`This ${account.institution} message is`}</GroupLabel>
      <Segmented<TemplateKind> options={KINDS.slice(0, 3).map((k) => ({ key: k, label: KIND_LABEL[k].replace(' or closed', '') }))} value={kind} onChange={setKind} />
      <Segmented<TemplateKind> options={KINDS.slice(3).map((k) => ({ key: k, label: KIND_LABEL[k] }))} value={kind} onChange={setKind} />

      <GroupLabel>Paste the SMS</GroupLabel>
      <Card style={{ padding: 12 }}>
        <TextInput
          testID="teach.sample"
          value={sample}
          onChangeText={(t) => {
            setSample(t);
            setError('');
          }}
          multiline
          placeholder="Copy it from your SMS app, whole"
          placeholderTextColor={p.chev}
          style={{ ...noOutline, minHeight: 96, fontSize: 15, color: p.text, textAlignVertical: 'top' }}
        />
      </Card>
      {kind === 'spend' || kind === 'income' ? (
        <Card>
          <TextInput
            testID="teach.merchant"
            value={merchant}
            onChangeText={setMerchant}
            placeholder="Shop or person, as written in the SMS"
            placeholderTextColor={p.chev}
            style={{ ...noOutline, fontSize: 17, color: p.text, paddingHorizontal: 16, paddingVertical: 12 }}
          />
        </Card>
      ) : null}

      {fields.length ? (
        <>
          <GroupLabel>Tijori found</GroupLabel>
          <Card>
            {fields.map((f, i) => (
              <View key={f.name} style={{ minHeight: 44, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: i === fields.length - 1 ? 0 : 0.5, borderBottomColor: p.sep }}>
                <Text style={{ fontSize: 15, color: p.sub }}>{FIELD_LABEL[f.name]}</Text>
                <Text testID={`teach.field.${f.name}`} style={{ fontSize: 15, fontWeight: '600', color: p.text }}>
                  {f.value}
                </Text>
              </View>
            ))}
          </Card>
          <Text style={{ marginHorizontal: 4, fontSize: 13, lineHeight: 18, color: p.sub }}>If something is wrong or missing, paste the whole message again. Words around the numbers must stay the same in future messages.</Text>

          <GroupLabel>Try another message (optional)</GroupLabel>
          <Card style={{ padding: 12 }}>
            <TextInput
              testID="teach.trial"
              value={trial}
              onChangeText={setTrial}
              multiline
              placeholder="Paste a second message of the same kind"
              placeholderTextColor={p.chev}
              style={{ ...noOutline, minHeight: 64, fontSize: 15, color: p.text, textAlignVertical: 'top' }}
            />
          </Card>
          {trial.trim() ? (
            <Text testID="teach.trial-result" style={{ marginHorizontal: 4, fontSize: 13, color: trialResult ? p.pos : p.neg }}>
              {trialResult
                ? `Matches: ${Object.entries(trialResult)
                    .filter(([, v]) => v)
                    .map(([k, v]) => `${FIELD_LABEL[(k === 'last4' ? 'ref' : k) as Field['name']] ?? k} ${v}`)
                    .join(', ')}`
                : 'Does not match. The wording differs from the first message.'}
            </Text>
          ) : null}
        </>
      ) : null}
      {error ? <Text style={{ marginHorizontal: 4, fontSize: 13, color: p.neg }}>{error}</Text> : null}
    </SheetScreen>
  );
}
