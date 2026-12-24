import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text, TextInput } from '../components/text';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Card, GroupLabel, NavLink, PrimaryButton, Row, SheetScreen, noOutline } from '../components/ui';
import { PickFirst } from '../components/pick-first';
import { useAppState } from '../lib/app-state';
import { BANK_CONFIG_KEY, configFor, type BankConfigs } from '../lib/bank-config';
import { usePersisted } from '../lib/persisted';
import { KIND_LABEL } from '../lib/sms-template';
import { useTheme } from '../lib/theme';

/** One bank's message settings: FD words and taught messages. */
export default function BankConfigScreen() {
  const router = useRouter();
  const { p } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { accounts, settings } = useAppState();
  const [configs, setConfigs] = usePersisted<BankConfigs>(settings, BANK_CONFIG_KEY, {});
  const account = accounts.find((a) => a.id === id);
  const config = account ? configFor(configs, account) : { fdWords: [], templates: [] };
  const [words, setWords] = useState(config.fdWords.join(', '));
  const close = () => (router.canGoBack() ? router.back() : router.replace('/bank-messages'));
  if (!account) return <PickFirst title="None yet" />;

  const save = (
    next = {
      ...config,
      fdWords: words
        .split(',')
        .map((w) => w.trim())
        .filter(Boolean),
    },
  ) => setConfigs({ ...configs, [account.id]: next });

  return (
    <SheetScreen
      testID="bank-config.screen"
      title={account.institution}
      left={<NavLink label="Close" onPress={close} />}
      right={
        <NavLink
          testID="bank-config.save"
          label="Save"
          bold
          onPress={() => {
            save();
            close();
          }}
        />
      }
    >
      <GroupLabel>What this bank calls a fixed deposit</GroupLabel>
      <Card>
        <TextInput
          testID="bank-config.fd-words"
          value={words}
          onChangeText={setWords}
          placeholder="Fixed deposit, FD, Goal"
          placeholderTextColor={p.chev}
          style={{ ...noOutline, fontSize: 17, color: p.text, paddingHorizontal: 16, paddingVertical: 12 }}
        />
      </Card>
      <Text style={{ marginHorizontal: 4, fontSize: 13, lineHeight: 18, color: p.sub }}>Separate with commas. Liv calls them Goals. A message with one of these words that says opened, renewed or matured updates Fixed deposits.</Text>

      <GroupLabel>Taught messages</GroupLabel>
      <Card>
        {config.templates.length === 0 ? <Row icon="sms" iconTone="gray" title="None yet" meta="Teach one when Tijori misses a message" last /> : null}
        {config.templates.map((t, i) => (
          <View key={t.id} style={{ flexDirection: 'row', alignItems: 'center', paddingRight: 12, borderBottomWidth: i === config.templates.length - 1 ? 0 : 0.5, borderBottomColor: p.sep }}>
            <View style={{ flex: 1 }}>
              <Row icon={t.kind.startsWith('fd') ? 'bank' : t.kind === 'spend' ? 'tag' : 'income'} iconTone={t.kind.startsWith('fd') ? 'blue' : t.kind === 'spend' ? 'orange' : 'green'} title={KIND_LABEL[t.kind]} meta={t.sample} last />
            </View>
            <Pressable onPress={() => save({ ...config, templates: config.templates.filter((x) => x.id !== t.id) })} hitSlop={8}>
              <Text style={{ fontSize: 15, color: p.neg }}>Remove</Text>
            </Pressable>
          </View>
        ))}
      </Card>
      <PrimaryButton
        testID="bank-config.teach"
        label="Teach a message"
        onPress={() => {
          save();
          router.push({ pathname: '/teach', params: { id: account.id } });
        }}
      />
    </SheetScreen>
  );
}
