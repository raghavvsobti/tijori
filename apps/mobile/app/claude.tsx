import { useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { Text } from '../components/text';
import { Card, GroupLabel, Icon, NavLink, PrimaryButton, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { cloudConfig, linkedVault } from '../lib/cloud/cloud';
import { builtInConfig } from '../lib/cloud/where';
import { useTheme } from '../lib/theme';

/** Where the plugin can be downloaded: the web app serves it, and so does the repository. */
const SITE = 'https://tijori-zeta.vercel.app';
const PLUGIN_URL = `${SITE}/tijori.plugin`;
const GUIDE_URL = 'https://github.com/raghavvsobti/tijori/tree/main/plugins/tijori';
const REDIRECT = 'http://127.0.0.1:8787/callback';

const ASKS = ['How much did I spend on fuel this month?', 'Which budgets am I close to?', 'Add 45 dirhams at the car wash under Fuel', 'Make an invoice for Acme: design 12,000, VAT as usual', 'Mark INV-2026-003 paid'];

/** How to let Claude read and update this Tijori: a plugin for the Claude desktop app. */
export default function UseWithClaude() {
  const { p } = useTheme();
  const router = useRouter();
  const { settings } = useAppState();
  const config = cloudConfig(settings) ?? builtInConfig();
  const vault = linkedVault(settings);
  const [copied, setCopied] = useState('');
  const copy = (what: string, text: string) => {
    void Clipboard.setStringAsync(text).then(() => {
      setCopied(what);
      setTimeout(() => setCopied((c) => (c === what ? '' : c)), 1800);
    });
  };
  const open = (url: string) => (Platform.OS === 'web' ? void window.open(url, '_blank', 'noopener') : void Linking.openURL(url));
  const field = (what: string, label: string, value: string) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 0.5, borderTopColor: p.sep }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontSize: 12, color: p.sub }}>{label}</Text>
        <Text testID={`claude.${what}`} numberOfLines={1} selectable style={{ fontSize: 14, color: p.text, fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace' }}>
          {value}
        </Text>
      </View>
      <NavLink testID={`claude.copy.${what}`} label={copied === what ? 'Copied' : 'Copy'} onPress={() => copy(what, value)} />
    </View>
  );
  const step = (n: number, title: string, body: string) => (
    <View style={{ flexDirection: 'row', gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderTopWidth: n > 1 ? 0.5 : 0, borderTopColor: p.sep }}>
      <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: p.accent, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: 13, fontWeight: '800', color: p.onAccent }}>{n}</Text>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontSize: 15, fontWeight: '700', color: p.text }}>{title}</Text>
        <Text style={{ fontSize: 14, lineHeight: 20, color: p.sub }}>{body}</Text>
      </View>
    </View>
  );
  return (
    <SheetScreen testID="claude.screen" title="Use with Claude" left={<NavLink label="Done" onPress={() => router.back()} testID="claude.close" />}>
      <Text style={{ fontSize: 15, lineHeight: 22, color: p.text, paddingHorizontal: 4 }}>
        Ask Claude about your money, or have it add an entry, set a budget or make an invoice. It works through the Tijori plugin in the Claude desktop app on your computer.
      </Text>

      <GroupLabel>Try asking</GroupLabel>
      <Card style={{ paddingVertical: 4 }}>
        {ASKS.map((a) => (
          <View key={a} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingHorizontal: 14, paddingVertical: 8 }}>
            <Icon name="search" size={15} color={p.sub} />
            <Text style={{ flex: 1, fontSize: 14, lineHeight: 20, color: p.text }}>{a}</Text>
          </View>
        ))}
      </Card>

      <GroupLabel>Set it up, once</GroupLabel>
      <Card>
        {step(1, 'Get the plugin', 'Download it on the computer where you use the Claude desktop app, open the file and press Install. Needs Node.js 20 or newer.')}
        {step(2, 'Let Google send you back', 'In Supabase, Authentication, URL Configuration, add the address below to Redirect URLs. Only the owner of the Supabase project does this, once for the whole family.')}
        {step(3, 'Ask Claude', 'Quit Claude and open it again. Ask about your money. A page opens in your browser: paste the project address and key below, sign in with Google and type your family passphrase.')}
      </Card>
      <PrimaryButton testID="claude.download" label="Download the Tijori plugin" onPress={() => open(PLUGIN_URL)} />
      <PrimaryButton testID="claude.guide" tone="plain" label="Read the guide" onPress={() => open(GUIDE_URL)} />

      <GroupLabel>What to paste</GroupLabel>
      <Card>
        {field('redirect', 'Redirect URL, for Supabase', REDIRECT)}
        {config ? field('url', 'Project address', config.url) : null}
        {config ? field('key', 'Publishable key', config.anonKey) : null}
      </Card>
      {!config ? <Text style={{ fontSize: 14, color: p.sub, paddingHorizontal: 4 }}>Set up Family sync first. The project address and key show here once it is.</Text> : null}
      {config ? <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub, paddingHorizontal: 4 }}>The address and publishable key are public: the app carries them too. Never paste the secret or service_role key anywhere.</Text> : null}

      <GroupLabel>Kept safe</GroupLabel>
      <Card style={{ padding: 14, gap: 8 }}>
        {[
          'The passphrase is typed on a page on your own computer. It never goes into the chat, and Claude never sees it.',
          'Nothing is saved: when the Claude session ends, the key and the data are gone. Each new session signs in again.',
          'Claude cannot delete anything. Every change it makes, and every read, is in the audit log, marked Claude.',
          vault?.role === 'viewer' ? 'You can only look at this Tijori, so Claude can read but not change it.' : 'Viewers of a family Tijori can read through Claude, not change.',
        ].map((t) => (
          <View key={t} style={{ flexDirection: 'row', gap: 10 }}>
            <Icon name="check" size={16} color={p.pos} width={2.4} />
            <Text style={{ flex: 1, fontSize: 14, lineHeight: 20, color: p.text }}>{t}</Text>
          </View>
        ))}
      </Card>
      <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub, paddingHorizontal: 4 }}>It runs on your computer, so it works in the Claude desktop app and Claude Code. Not in Claude on a phone or in a web browser.</Text>
      {vault ? <PrimaryButton testID="claude.audit" tone="plain" label="See what Claude did, in the audit log" onPress={() => router.push('/audit')} /> : null}
    </SheetScreen>
  );
}
