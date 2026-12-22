import { Platform } from 'react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text, TextInput } from '../components/text';
import { useRouter } from 'expo-router';
import { Card, GroupLabel, NavLink, SettingRow, SheetScreen, noOutline } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { NOTIFY_SETTINGS_KEY, isTime, withDefaults, type NotifySettings } from '../lib/notify-settings';
import { usePersisted } from '../lib/persisted';
import { useTheme } from '../lib/theme';

/** Which alerts Tijori sends, and quiet hours when only urgent ones get through. */
export default function Notifications() {
  // Sounds per kind and hidden lock-screen details are Android alert channels. iPhone uses its own settings for those.
  const android = Platform.OS === 'android';
  const router = useRouter();
  const { p } = useTheme();
  const { settings } = useAppState();
  const [stored, save] = usePersisted<Partial<NotifySettings> | null>(settings, NOTIFY_SETTINGS_KEY, null);
  const s = withDefaults(stored);
  const set = (patch: Partial<NotifySettings>) => save({ ...s, ...patch });
  const close = () => (router.canGoBack() ? router.back() : router.replace('/settings'));
  const days = s.billsDaysBefore;

  return (
    <SheetScreen testID="notifications.screen" title="Notifications" left={<NavLink testID="notifications.back" label="Settings" onPress={close} />}>
      <GroupLabel>Money moving</GroupLabel>
      <Card>
        <SettingRow testID="notifications.detected" icon="sms" iconTone="green" label="Detected transactions" hint="Instantly" switchValue={s.detected} onSwitch={(v) => set({ detected: v })} last={!s.detected && !android} />
        {android && s.detected ? (
          <SettingRow
            testID="notifications.creditSound"
            icon="music"
            iconTone="green"
            label="Sounds for money coming in"
            hint="Ka-ching for a credit, an ATM counting notes for a cash deposit"
            switchValue={s.creditSound}
            onSwitch={(v) => set({ creditSound: v })}
          />
        ) : null}
        {android && s.detected ? (
          <SettingRow testID="notifications.debitSound" icon="music" iconTone="orange" label="Sound for money going out" hint="A soft two-note chime for every spend" switchValue={s.debitSound} onSwitch={(v) => set({ debitSound: v })} />
        ) : null}
        {android ? (
          <SettingRow
            testID="notifications.private"
            icon="eyeOff"
            iconTone="gray"
            label="Hide details on a locked phone"
            hint="The lock screen shows New alert, with no amount or shop"
            switchValue={s.privateAlerts}
            onSwitch={(v) => set({ privateAlerts: v })}
            last
          />
        ) : null}
      </Card>

      <GroupLabel>Plans</GroupLabel>
      <Card>
        <SettingRow testID="notifications.budget" icon="budget" iconTone="purple" label="Budget alerts" hint="At 80% and 100%" switchValue={s.budget} onSwitch={(v) => set({ budget: v })} />
        <SettingRow testID="notifications.bills" icon="bills" iconTone="orange" label="Bills and premiums" hint={`${days} day${days === 1 ? '' : 's'} before`} switchValue={s.bills} onSwitch={(v) => set({ bills: v })} last={!s.bills} />
        {s.bills ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 58, paddingRight: 16, minHeight: 44, borderBottomWidth: 0.5, borderBottomColor: p.sep }}>
            <Text style={{ flex: 1, fontSize: 15, color: p.text }}>Days before</Text>
            <Stepper testID="notifications.bills.days" value={days} min={1} max={14} onChange={(n) => set({ billsDaysBefore: n })} />
          </View>
        ) : null}
        <SettingRow testID="notifications.fdsip" icon="bank" iconTone="blue" label="FD and SIP reminders" hint="Before they mature, renew or debit" switchValue={s.fdSip} onSwitch={(v) => set({ fdSip: v })} last />
      </Card>

      <GroupLabel>Summary</GroupLabel>
      <Card>
        <SettingRow testID="notifications.daily" icon="insights" iconTone="teal" label="Daily recap" hint="Every day 21:00" switchValue={s.daily} onSwitch={(v) => set({ daily: v })} />
        <SettingRow testID="notifications.weekly" icon="insights" iconTone="teal" label="Weekly recap" hint="Sunday 20:00" switchValue={s.weekly} onSwitch={(v) => set({ weekly: v })} />
        <SettingRow testID="notifications.monthly" icon="insights" iconTone="teal" label="Monthly recap" hint="1st of the month 9:00" switchValue={s.monthly} onSwitch={(v) => set({ monthly: v })} last />
      </Card>

      <GroupLabel>Investments</GroupLabel>
      <Card>
        <SettingRow
          testID="notifications.investSync"
          icon="wealth"
          iconTone="green"
          label="Sync Zerodha and Groww"
          hint={`Every day ${s.investSyncAt}. One tap syncs both.`}
          switchValue={s.investSync}
          onSwitch={(v) => set({ investSync: v })}
          last={!s.investSync}
        />
        {s.investSync ? <TimeRow testID="notifications.investSync.at" label="Time" value={s.investSyncAt} onChange={(t) => set({ investSyncAt: t })} /> : null}
      </Card>
      <Card>
        <SettingRow
          testID="notifications.investReport"
          icon="insights"
          iconTone="purple"
          label="Daily investment report"
          hint={`Monday to Friday ${s.investReportAt}. Syncs first, then shows what moved.`}
          switchValue={s.investReport}
          onSwitch={(v) => set({ investReport: v })}
          last={!s.investReport}
        />
        {s.investReport ? <TimeRow testID="notifications.investReport.at" label="Time" value={s.investReportAt} onChange={(t) => set({ investReportAt: t })} /> : null}
      </Card>

      <GroupLabel>Quiet hours</GroupLabel>
      <Card>
        <SettingRow
          testID="notifications.quiet"
          icon="moon"
          iconTone="gray"
          label="Quiet hours"
          hint={`Only urgent alerts get through · ${s.quiet.from} to ${s.quiet.to}`}
          switchValue={s.quiet.on}
          onSwitch={(v) => set({ quiet: { ...s.quiet, on: v } })}
          last={!s.quiet.on}
        />
        {s.quiet.on ? (
          <>
            <TimeRow testID="notifications.quiet.from" label="From" value={s.quiet.from} onChange={(t) => set({ quiet: { ...s.quiet, from: t } })} />
            <TimeRow testID="notifications.quiet.to" label="To" value={s.quiet.to} onChange={(t) => set({ quiet: { ...s.quiet, to: t } })} last />
          </>
        ) : null}
      </Card>
      <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub, marginHorizontal: 16 }}>Payments that arrive in quiet hours still wait in Review. You see them when you open Tijori.</Text>
    </SheetScreen>
  );
}

function Stepper({ value, min, max, onChange, testID }: { value: number; min: number; max: number; onChange: (n: number) => void; testID: string }) {
  const { p } = useTheme();
  const btn = (label: string, next: number, id: string, off: boolean) => (
    <Pressable
      testID={`${testID}.${id}`}
      accessibilityLabel={id === 'less' ? 'Fewer days' : 'More days'}
      disabled={off}
      onPress={() => onChange(next)}
      hitSlop={6}
      style={{ width: 34, height: 30, borderRadius: 8, backgroundColor: p.fill, alignItems: 'center', justifyContent: 'center', opacity: off ? 0.4 : 1 }}
    >
      <Text style={{ fontSize: 18, fontWeight: '600', color: p.link }}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      {btn('−', value - 1, 'less', value <= min)}
      <Text testID={`${testID}.value`} style={{ minWidth: 20, textAlign: 'center', fontSize: 15, fontWeight: '600', color: p.text }}>
        {value}
      </Text>
      {btn('+', value + 1, 'more', value >= max)}
    </View>
  );
}

/** HH:mm field that saves once the text is a real time, and snaps back when left half typed. */
function TimeRow({ label, value, onChange, last, testID }: { label: string; value: string; onChange: (t: string) => void; last?: boolean; testID: string }) {
  const { p } = useTheme();
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? value;
  const bad = draft !== null && !isTime(draft);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 58, paddingRight: 16, minHeight: 44, borderBottomWidth: last ? 0 : 0.5, borderBottomColor: p.sep }}>
      <Text style={{ flex: 1, fontSize: 15, color: p.text }}>{label}</Text>
      <TextInput
        testID={testID}
        value={shown}
        onChangeText={(t) => {
          const clean = t.replace(/[^\d:]/g, '').slice(0, 5);
          const withColon = /^\d{4}$/.test(clean) ? `${clean.slice(0, 2)}:${clean.slice(2)}` : clean;
          setDraft(withColon);
          if (isTime(withColon)) onChange(withColon);
        }}
        onBlur={() => setDraft(null)}
        placeholder="HH:MM"
        placeholderTextColor={p.chev}
        keyboardType="numbers-and-punctuation"
        maxLength={5}
        style={{ ...noOutline, width: 72, textAlign: 'right', fontSize: 17, color: bad ? p.neg : p.text, paddingVertical: 8 }}
      />
    </View>
  );
}
