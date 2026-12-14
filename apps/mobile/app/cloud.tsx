import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Share, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Text } from '../components/text';
import { FormInput, FormRow } from '../components/form';
import { Card, GroupLabel, Icon, NavLink, PrimaryButton, Segmented, SettingRow, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { usePersisted, writeJson } from '../lib/persisted';
import { useTheme } from '../lib/theme';
import { createInvite, members as listMembers, removeMember, setRole, type Member, type Role, type VaultInfo } from '../lib/cloud/api';
import { APP_REDIRECT, checkProject, cleanConfig, cleanKey, cleanUrl, isSecretKey, makePhoneCode, readCallback, readPhoneCode, type CloudConfig, type CloudSession } from '../lib/cloud/auth';
import {
  CONFIG_KEY,
  PENDING_KEY,
  SESSION_KEY,
  STATE_KEY,
  STATUS_KEY,
  VAULT_KEY,
  beginSignIn,
  changePassphrase,
  connect,
  createAndLink,
  finishSignIn,
  listVaults,
  openAndLink,
  signOut,
  syncNow,
  unlink,
  type CloudStatus,
  type LinkedVault,
  type Pending,
} from '../lib/cloud/cloud';
import { freshState } from '../lib/cloud/sync';
import { MIN_PASSPHRASE, WrongPassphrase } from '../lib/cloud/vault-key';
import { openInBrowser, useCloudEnv } from '../lib/cloud/use-cloud';
import { appRedirect, builtInConfig, isLiveWeb } from '../lib/cloud/where';
import { clearBrowser } from '../lib/web-storage';
import { WATCH_KEY, WATCH_STATE_KEY, addWatch, removeWatch, syncWatched, type Watched } from '../lib/cloud/watch';

/** Signs out. A browser may be shared, so the web app also forgets everything it kept and starts over. */
async function signOutHere(env: Parameters<typeof signOut>[0]): Promise<void> {
  await signOut(env);
  if (isLiveWeb() && typeof window !== 'undefined') {
    clearBrowser(window.localStorage);
    window.location.replace('/');
  }
}

const ROLE_LABEL: Record<Role, string> = { owner: 'Owner', member: 'Can edit', viewer: 'Can view' };

function ask(title: string, body: string, action: string): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(typeof window !== 'undefined' && window.confirm(`${title}\n\n${body}`));
  return new Promise((resolve) =>
    Alert.alert(title, body, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: action, style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
}

const when = (at: string) => `${at.slice(8, 10)}/${at.slice(5, 7)} at ${at.slice(11, 16)}`;

/** Family sync: Google sign-in, one shared Tijori for the family, sealed on each phone before it leaves. */
export default function CloudScreen() {
  const router = useRouter();
  const { p } = useTheme();
  const params = useLocalSearchParams<{ code?: string; error?: string; error_description?: string; from?: string }>();
  const env = useCloudEnv();
  const { settings, onboarded, completeSignIn } = useAppState();
  const [config] = usePersisted<CloudConfig | null>(settings, CONFIG_KEY, null);
  const [session] = usePersisted<CloudSession | null>(settings, SESSION_KEY, null);
  const [vault] = usePersisted<LinkedVault | null>(settings, VAULT_KEY, null);
  const [status] = usePersisted<CloudStatus | null>(settings, STATUS_KEY, null);
  const [pending] = usePersisted<Pending | null>(settings, PENDING_KEY, null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const fromSignIn = params.from === 'signin' || !onboarded;
  const close = () => (router.canGoBack() ? router.back() : router.replace(onboarded ? '/settings' : '/sign-in'));

  const run = async (label: string, fn: () => Promise<void>) => {
    setError('');
    setMsg('');
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy('');
    }
  };

  // Back from Google with a code (or an error) on the app link.
  const callback = readCallback(params);
  const code = callback && 'code' in callback ? callback.code : '';
  useEffect(() => {
    if (callback && 'error' in callback) setError(`Google sign-in: ${callback.error}`);
    if (!code) return;
    void run('signin', async () => {
      await finishSignIn(env, code);
      router.setParams({ code: undefined });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  // A web build carries its project: visitors go straight to Google.
  useEffect(() => {
    const built = builtInConfig();
    if (!config && built) writeJson(settings, CONFIG_KEY, built);
  }, [config, settings]);
  const step = !config ? 'project' : !session ? 'google' : !vault ? 'pick' : 'linked';

  return (
    // The web app has nothing to show before its family Tijori is open: no way out of this page but Sign out.
    <SheetScreen testID="cloud.screen" title="Family sync" footer={<ResultToast msg={msg} error={error} />} left={isLiveWeb() && !vault ? undefined : <NavLink label="Done" bold onPress={close} testID="cloud.close" />}>
      {busy ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4 }}>
          <ActivityIndicator color={p.accent} />
          <Text style={{ color: p.sub, fontSize: 14 }}>{BUSY[busy] ?? 'Working…'}</Text>
        </View>
      ) : null}
      {error ? (
        <Text testID="cloud.error" style={{ color: p.neg, fontSize: 14, lineHeight: 20, paddingHorizontal: 4 }}>
          {error}
        </Text>
      ) : null}
      {msg ? <Text style={{ color: p.pos, fontSize: 14, lineHeight: 20, paddingHorizontal: 4 }}>{msg}</Text> : null}

      {step === 'project' ? <ProjectStep onSaved={(invite) => invite && writeJson<Pending>(settings, PENDING_KEY, { verifier: '', invite })} /> : null}

      {step === 'google' && config ? (
        <>
          <Intro />
          {pending?.invite ? <Text style={{ fontSize: 14, color: p.pos, paddingHorizontal: 4 }}>You have an invite. Sign in to join the family Tijori.</Text> : null}
          <PrimaryButton
            testID="cloud.google"
            label="Continue with Google"
            disabled={!!busy}
            onPress={() =>
              void run('google', async () => {
                const url = beginSignIn(env, config, appRedirect(), pending?.invite);
                await openInBrowser(url);
              })
            }
          />
          <Text style={{ fontSize: 12, color: p.sub, paddingHorizontal: 4, lineHeight: 17 }}>Google opens in your browser. Tijori never sees your Google password.</Text>
          <NavLink label="Use a different project" onPress={() => writeJson(settings, CONFIG_KEY, null)} testID="cloud.reset-project" />
        </>
      ) : null}

      {step === 'pick' && session ? (
        <PickStep
          session={session}
          fromSignIn={fromSignIn}
          busy={busy}
          run={run}
          onJoined={() => {
            // An empty family Tijori brings no ledger: set this one up first.
            if (settings.get('onboarded') !== '1') {
              completeSignIn();
              router.replace('/setup');
            } else router.replace('/');
          }}
        />
      ) : null}

      {step === 'linked' && vault && config && session ? <LinkedStep vault={vault} config={config} session={session} status={status} busy={busy} run={run} setMsg={setMsg} /> : null}
    </SheetScreen>
  );

  function Intro() {
    return (
      <Card>
        <View style={{ padding: 16, gap: 8 }}>
          <Text style={{ fontSize: 17, fontWeight: '600', color: p.text }}>One Tijori for the family</Text>
          <Text style={{ fontSize: 14, lineHeight: 20, color: p.sub }}>
            Sign in with Google on each phone. Everyone sees the same accounts, entries, budgets and bills. Each phone locks the data with your family passphrase before it leaves, so the server stores only sealed rows.
          </Text>
        </View>
      </Card>
    );
  }
}

const BUSY: Record<string, string> = {
  google: 'Waiting for Google…',
  signin: 'Signing in…',
  vaults: 'Looking for your family Tijori…',
  create: 'Locking and uploading your data. This takes a few seconds.',
  open: 'Opening with the passphrase. This takes a few seconds.',
  sync: 'Syncing…',
  invite: 'Making an invite…',
  members: 'Loading the family…',
  follow: 'Opening their Tijori. This takes a few seconds.',
  repass: 'Locking the family key with the new passphrase…',
};

/** First step: where the family's cloud lives. One pasted code, or the project address and key. */
function ProjectStep({ onSaved }: { onSaved: (invite?: string) => void }) {
  const env = useCloudEnv();
  const [checking, setChecking] = useState(false);
  const { p } = useTheme();
  const { settings } = useAppState();
  const [mode, setMode] = useState<'code' | 'keys'>('code');
  const [code, setCode] = useState('');
  const [url, setUrl] = useState('');
  const [key, setKey] = useState('');
  const [error, setError] = useState('');

  const saveChecked = async (config: CloudConfig, invite?: string) => {
    setChecking(true);
    const problem = await checkProject(config, env.http);
    setChecking(false);
    if (problem) return setError(problem);
    writeJson(settings, CONFIG_KEY, config);
    onSaved(invite);
  };

  const save = () => {
    setError('');
    if (mode === 'code') {
      const got = readPhoneCode(code);
      if (!got) return setError('This code is not right. Copy the whole code, it starts with TJ1.');
      void saveChecked(got.config, got.invite);
      return;
    }
    if (!cleanUrl(url)) return setError('The project URL is not right. It looks like https://abcd.supabase.co');
    if (isSecretKey(key)) return setError('That is the secret key. Never use it on a phone. Paste the publishable (anon) key.');
    if (!cleanKey(key)) return setError('The key is too short. Copy the whole publishable key, it starts with sb_publishable_ or eyJ.');
    const c = cleanConfig(url, key);
    if (!c) return setError('Check the project URL and the key.');
    void saveChecked(c);
  };

  return (
    <>
      <Segmented
        testID="cloud.mode"
        value={mode}
        onChange={setMode}
        options={[
          { key: 'code', label: 'I have a code' },
          { key: 'keys', label: 'Set up new' },
        ]}
      />
      {mode === 'code' ? (
        <>
          <Card>
            <FormRow label="Code" last>
              <FormInput testID="cloud.code" value={code} onChange={setCode} placeholder="TJ1.…" raw />
            </FormRow>
          </Card>
          <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub, paddingHorizontal: 4 }}>Ask the person who set up family sync. In Tijori they open Settings, Family sync, and tap Invite. One code holds the project and the invite.</Text>
        </>
      ) : (
        <>
          <Card>
            <FormRow label="Project URL">
              <FormInput testID="cloud.url" value={url} onChange={setUrl} placeholder="https://xyz.supabase.co" raw keyboard="url" />
            </FormRow>
            <FormRow label="Publishable key" last>
              <FormInput testID="cloud.key" value={key} onChange={setKey} placeholder="sb_publishable_… or eyJ…" raw />
            </FormRow>
          </Card>
          <Card>
            <View style={{ padding: 16, gap: 6 }}>
              <Text style={{ fontSize: 15, fontWeight: '600', color: p.text }}>Set up once, free</Text>
              {[
                '1. Make a free project at supabase.com.',
                '2. In SQL Editor, run supabase/schema.sql from the Tijori code.',
                '3. In Authentication, Sign In / Providers, turn on Google with a client ID and secret from Google Cloud.',
                `4. In Authentication, URL Configuration, add ${APP_REDIRECT} to the redirect URLs.`,
                '5. Tap Connect at the top of the Supabase project. Copy the Project URL and the Publishable key here. Never the secret key.',
              ].map((t) => (
                <Text key={t} style={{ fontSize: 13, lineHeight: 19, color: p.sub }}>
                  {t}
                </Text>
              ))}
            </View>
          </Card>
        </>
      )}
      {error ? <Text style={{ color: p.neg, fontSize: 14, paddingHorizontal: 4 }}>{error}</Text> : null}
      <PrimaryButton testID="cloud.save-project" label={checking ? 'Checking the project…' : 'Next'} disabled={checking || (mode === 'code' ? !code.trim() : !url.trim() || !key.trim())} onPress={save} />
    </>
  );
}

type Run = (label: string, fn: () => Promise<void>) => Promise<void>;

/** Signed in, not linked: open a family Tijori this person belongs to, or start one from this phone. */
function PickStep({ session, fromSignIn, busy, run, onJoined }: { session: CloudSession; fromSignIn: boolean; busy: string; run: Run; onJoined: () => void }) {
  const { p } = useTheme();
  const router = useRouter();
  const env = useCloudEnv();
  const { onboarded, completeSignIn } = useAppState();
  const [vaults, setVaults] = useState<VaultInfo[] | null>(null);
  const [chosen, setChosen] = useState<VaultInfo | null>(null);
  const [name, setName] = useState('');
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const [making, setMaking] = useState(false);

  const load = () => run('vaults', async () => setVaults(await listVaults(env)));
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const open = (v: VaultInfo) =>
    run('open', async () => {
      if (onboarded && !(await ask('Use the family data on this phone?', `Accounts, entries, budgets and bills on this phone are replaced by what "${v.name}" has. Make a backup first if you need this phone's data.`, 'Use family data')))
        return;
      try {
        await openAndLink(env, v, pass);
      } catch (e) {
        if (e instanceof WrongPassphrase)
          throw new Error('That passphrase does not open this Tijori. Tap the eye to see what you typed: capital letters and spaces inside count. The owner can set a new one on a linked phone: Family sync, Change passphrase.');
        throw e;
      }
      setPass('');
      onJoined();
    });

  const create = () =>
    run('create', async () => {
      await createAndLink(env, name, pass);
      setPass('');
      setPass2('');
    });

  const passOk = pass.trim().length >= MIN_PASSPHRASE;

  return (
    <>
      <Card>
        <SettingRow icon="cloud" iconTone="blue" label={session.name || session.email} hint={session.email} last />
      </Card>

      {vaults && vaults.length > 0 ? (
        <>
          <GroupLabel>Your family Tijori</GroupLabel>
          <Card>
            {vaults.map((v, i) => (
              <SettingRow
                key={v.id}
                testID={`cloud.vault.${i}`}
                icon="family"
                iconTone="green"
                label={v.name}
                hint={ROLE_LABEL[v.role]}
                value={chosen?.id === v.id ? 'Chosen' : ''}
                onPress={() => setChosen(v)}
                last={i === vaults.length - 1}
              />
            ))}
          </Card>
          {chosen ? (
            <>
              <Card>
                <FormRow label="Passphrase" last>
                  <FormInput testID="cloud.open-pass" value={pass} onChange={setPass} placeholder="Family passphrase" secure />
                </FormRow>
              </Card>
              <PrimaryButton testID="cloud.open" label={`Open ${chosen.name}`} disabled={!pass.trim() || !!busy} onPress={() => void open(chosen)} />
            </>
          ) : null}
        </>
      ) : null}

      {vaults && vaults.length === 0 && fromSignIn && !onboarded ? (
        <>
          <Text style={{ fontSize: 14, lineHeight: 20, color: p.sub, paddingHorizontal: 4 }}>No family Tijori for {session.email} yet. Ask the owner for an invite code, or set up Tijori here and start one from Family sync.</Text>
          <PrimaryButton
            testID="cloud.setup-here"
            label="Set up Tijori here"
            tone="plain"
            onPress={() => {
              completeSignIn();
              router.replace('/setup');
            }}
          />
        </>
      ) : null}

      {vaults && onboarded ? (
        making ? (
          <>
            <GroupLabel>New family Tijori</GroupLabel>
            <Card>
              <FormRow label="Name">
                <FormInput testID="cloud.name" value={name} onChange={setName} placeholder="Sharma family" />
              </FormRow>
              <FormRow label="Passphrase">
                <FormInput testID="cloud.pass" value={pass} onChange={setPass} placeholder={`At least ${MIN_PASSPHRASE} letters`} secure />
              </FormRow>
              <FormRow label="Again" last>
                <FormInput testID="cloud.pass2" value={pass2} onChange={setPass2} placeholder="Same passphrase" secure />
              </FormRow>
            </Card>
            <Text style={{ fontSize: 13, lineHeight: 18, color: p.neg, paddingHorizontal: 4 }}>
              Write the passphrase down. Every phone needs it once. Nobody, not even the server, can open the family data without it. Lost passphrase means the cloud copy is lost. The data on your phones stays.
            </Text>
            {pass2 && pass !== pass2 ? <Text style={{ color: p.neg, fontSize: 14, paddingHorizontal: 4 }}>The two passphrases do not match.</Text> : null}
            <PrimaryButton testID="cloud.create" label="Upload this phone's data" disabled={!name.trim() || !passOk || pass !== pass2 || !!busy} onPress={() => void create()} />
          </>
        ) : (
          <Card>
            <SettingRow testID="cloud.new" icon="plus" iconTone="blue" label="Start a family Tijori" hint="Uploads this phone's data, locked with a passphrase" onPress={() => setMaking(true)} last />
          </Card>
        )
      ) : null}

      {isLiveWeb() ? null : <FollowSection busy={busy} run={run} />}
      <NavLink label="Sign out" onPress={() => void run('signin', () => signOutHere(env))} testID="cloud.signout" />
    </>
  );
}

/** Linked: how sync is going, the family and their roles, invites, and the way out. */
/** A short note over the bottom of the page after every action, so the result shows wherever the page is scrolled. */
function ResultToast({ msg, error }: { msg: string; error: string }) {
  const { p } = useTheme();
  const text = error || msg;
  const [shown, setShown] = useState('');
  useEffect(() => {
    setShown(text);
    if (!text) return;
    const t = setTimeout(() => setShown(''), error ? 7000 : 3500);
    return () => clearTimeout(t);
  }, [text, error]);
  if (!shown) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 16, right: 16, bottom: 28, alignItems: 'center' }}>
      <View
        testID={error ? 'cloud.toast.error' : 'cloud.toast'}
        style={{
          maxWidth: 440,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          paddingVertical: 12,
          paddingHorizontal: 16,
          borderRadius: 14,
          backgroundColor: p.toastBg,
          shadowColor: '#000',
          shadowOpacity: 0.18,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 8 },
          elevation: 6,
        }}
      >
        <Icon name={error ? 'close' : 'check'} size={18} color={error ? '#FF8A80' : '#7BE495'} width={2.4} />
        <Text numberOfLines={3} style={{ flexShrink: 1, fontSize: 14, lineHeight: 19, fontWeight: '500', color: p.toastFg }}>
          {shown}
        </Text>
      </View>
    </View>
  );
}

/** Owner only: a new passphrase for the family Tijori. For when the old one is forgotten or does not open on a new phone. */
function NewPassphrase({ busy, run, setMsg }: { busy: string; run: Run; setMsg: (m: string) => void }) {
  const { p } = useTheme();
  const env = useCloudEnv();
  const [open, setOpen] = useState(false);
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  // The page's own message sits at its top, out of sight down here: this section says how it went itself.
  const [done, setDone] = useState('');
  const [fail, setFail] = useState('');
  const ready = pass.trim().length >= MIN_PASSPHRASE && pass === pass2;
  const save = () =>
    run('repass', async () => {
      setDone('');
      setFail('');
      try {
        await changePassphrase(env, pass);
      } catch (e) {
        setFail(e instanceof Error ? e.message : String(e));
        throw e;
      }
      setPass('');
      setPass2('');
      setOpen(false);
      const at = new Date();
      setDone(`Passphrase changed at ${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}. Use the new one on the web and on any new phone.`);
      setMsg('Passphrase changed.');
    });
  return (
    <>
      <GroupLabel>Passphrase</GroupLabel>
      {open ? (
        <>
          <Card>
            <FormRow label="New passphrase">
              <FormInput testID="cloud.repass" value={pass} onChange={setPass} placeholder={`At least ${MIN_PASSPHRASE} characters`} secure />
            </FormRow>
            <FormRow label="Again" last>
              <FormInput testID="cloud.repass2" value={pass2} onChange={setPass2} placeholder="Same passphrase" secure />
            </FormRow>
          </Card>
          {pass2 && pass !== pass2 ? <Text style={{ color: p.neg, fontSize: 14, paddingHorizontal: 4 }}>The two passphrases do not match.</Text> : null}
          {fail ? (
            <Text testID="cloud.repass-error" style={{ color: p.neg, fontSize: 14, lineHeight: 20, paddingHorizontal: 4 }}>
              {`Not changed. ${fail}`}
            </Text>
          ) : null}
          <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub, paddingHorizontal: 4 }}>
            Phones already linked keep working. A new phone or the web app needs this new passphrase. The old one stops opening the Tijori. Write it down.
          </Text>
          <PrimaryButton testID="cloud.repass-save" label={busy === 'repass' ? 'Locking again…' : 'Set new passphrase'} disabled={!ready || !!busy} onPress={() => void save()} />
        </>
      ) : (
        <>
          {done ? (
            <Card testID="cloud.repass-done" style={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: p.pos }}>
              <Icon name="check" size={20} color={p.pos} width={2.4} />
              <Text style={{ flex: 1, fontSize: 14, lineHeight: 20, color: p.text }}>{done}</Text>
            </Card>
          ) : null}
          <Card>
            <SettingRow testID="cloud.repass-open" icon="lock" iconTone="orange" label="Change passphrase" hint="Forgot it, or it does not open on another phone" onPress={() => setOpen(true)} last />
          </Card>
        </>
      )}
    </>
  );
}

function LinkedStep({ vault, config, session, status, busy, run, setMsg }: { vault: LinkedVault; config: CloudConfig; session: CloudSession; status: CloudStatus | null; busy: string; run: Run; setMsg: (m: string) => void }) {
  const { p } = useTheme();
  const env = useCloudEnv();
  const { settings } = useAppState();
  const owner = vault.role === 'owner';
  const [people, setPeople] = useState<Member[] | null>(null);
  const [inviteRole, setInviteRole] = useState<'member' | 'viewer'>('member');
  const [code, setCode] = useState('');

  const load = () =>
    run('members', async () => {
      const { conn } = await connect(env);
      setPeople(await listMembers(conn, vault.id));
    });
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vault.id]);

  const sync = (opts: { allowMassDelete?: boolean } = {}) =>
    run('sync', async () => {
      const out = await syncNow(env, { checkRole: true, ...opts });
      if (out?.ok) setMsg(out.sent || out.received ? `Sent ${out.sent}, got ${out.received}.` : 'Everything is in step.');
    });

  const invite = () =>
    run('invite', async () => {
      const { conn } = await connect(env);
      setCode(makePhoneCode(config, await createInvite(conn, vault.id, inviteRole)));
    });

  const share = async (text: string) => {
    if (Platform.OS === 'web') return Clipboard.setStringAsync(text);
    await Share.share({ message: text });
  };

  const statusLine = !status
    ? 'Not synced yet'
    : status.ok
      ? `Synced ${when(status.at)}${status.heldBack ? `. ${status.heldBack} change${status.heldBack === 1 ? '' : 's'} kept on this phone: you can only view.` : ''}`
      : `${when(status.at)} · ${status.error ?? 'Did not sync'}`;

  return (
    <>
      <Card>
        <SettingRow icon="cloud" iconTone={status && !status.ok ? 'red' : 'green'} label={vault.name} hint={statusLine} value={ROLE_LABEL[vault.role]} last />
      </Card>
      {status?.massDelete ? (
        <Card>
          <View style={{ padding: 16, gap: 10 }}>
            <Text style={{ fontSize: 15, color: p.neg, lineHeight: 21 }}>Sync stopped. This phone no longer has {status.massDelete} items the family has. Sending this would delete them from every phone.</Text>
            <PrimaryButton
              testID="cloud.restore"
              label="Get them back from the cloud"
              onPress={() =>
                void run('sync', async () => {
                  settings.set(STATE_KEY, JSON.stringify({ ...freshState() }));
                  await syncNow(env);
                })
              }
            />
            <NavLink
              label={`Delete ${status.massDelete} for everyone`}
              color={p.neg}
              onPress={() => void ask('Delete for every phone?', `${status.massDelete} items go from every phone in ${vault.name}.`, 'Delete').then((yes) => void (yes && sync({ allowMassDelete: true })))}
            />
          </View>
        </Card>
      ) : status?.needsLogin ? (
        <PrimaryButton testID="cloud.relogin" label="Sign in with Google again" onPress={() => void run('google', () => openInBrowser(beginSignIn(env, config, appRedirect())))} />
      ) : (
        <PrimaryButton testID="cloud.sync" label="Sync now" disabled={!!busy} onPress={() => void sync()} />
      )}
      <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub, paddingHorizontal: 4 }}>
        Syncs on its own when you open Tijori and a few seconds after each change. Shared: accounts, entries, categories, budgets, bills, goals, loans, deposits and investments. Each phone keeps its own lock, look, alerts, broker keys and
        files.
      </Text>

      <GroupLabel>Family</GroupLabel>
      <Card>
        {(people ?? []).map((m, i, all) => {
          const me = m.userId === session.userId;
          const label = `${m.name || m.email}${me ? ' (you)' : ''}`;
          const manage = owner && !me && m.role !== 'owner';
          return (
            <SettingRow
              key={m.userId}
              testID={`cloud.member.${i}`}
              icon="family"
              iconTone={m.role === 'owner' ? 'orange' : 'blue'}
              label={label}
              hint={m.email}
              value={ROLE_LABEL[m.role]}
              last={i === all.length - 1}
              {...(manage
                ? {
                    onPress: () =>
                      Alert.alert(label, ROLE_LABEL[m.role], [
                        {
                          text: m.role === 'viewer' ? 'Let them edit' : 'View only',
                          onPress: () =>
                            void run('members', async () => {
                              const { conn } = await connect(env);
                              await setRole(conn, vault.id, m.userId, m.role === 'viewer' ? 'member' : 'viewer');
                              setPeople(await listMembers(conn, vault.id));
                            }),
                        },
                        {
                          text: 'Remove from family',
                          style: 'destructive',
                          onPress: () =>
                            void run('members', async () => {
                              const { conn } = await connect(env);
                              await removeMember(conn, vault.id, m.userId);
                              setPeople(await listMembers(conn, vault.id));
                            }),
                        },
                        { text: 'Cancel', style: 'cancel' },
                      ]),
                  }
                : {})}
            />
          );
        })}
        {people === null ? <SettingRow label="Loading…" last /> : null}
      </Card>

      {owner ? (
        <>
          <GroupLabel>Invite</GroupLabel>
          <Segmented
            testID="cloud.invite-role"
            value={inviteRole}
            onChange={(r) => {
              setInviteRole(r);
              setCode('');
            }}
            options={[
              { key: 'member', label: 'Can edit' },
              { key: 'viewer', label: 'Can view' },
            ]}
          />
          {code ? (
            <Card>
              <View style={{ padding: 16, gap: 10 }}>
                <Text selectable testID="cloud.invite-code" style={{ fontSize: 12, color: p.text, fontFamily: Platform.OS === 'android' ? 'monospace' : undefined }}>
                  {code}
                </Text>
                <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub }}>Works once, for seven days. On their phone: Settings, Family sync, I have a code. Tell them the passphrase yourself, never in the same message.</Text>
                <View style={{ flexDirection: 'row', gap: 16 }}>
                  <NavLink label="Share" bold onPress={() => void share(code)} testID="cloud.invite-share" />
                  <NavLink label="Copy" onPress={() => void Clipboard.setStringAsync(code).then(() => setMsg('Copied.'))} />
                </View>
              </View>
            </Card>
          ) : (
            <PrimaryButton testID="cloud.invite" label="Make an invite code" tone="plain" disabled={!!busy} onPress={() => void invite()} />
          )}
        </>
      ) : null}

      {owner ? <NewPassphrase busy={busy} run={run} setMsg={setMsg} /> : null}

      <FollowSection busy={busy} run={run} />

      <GroupLabel>This phone</GroupLabel>
      <Card>
        <SettingRow testID="cloud.another-phone" icon="phone" iconTone="blue" label="Add another phone of yours" hint="A code with the project. Sign in with the same Google account there" onPress={() => void share(makePhoneCode(config))} />
        <SettingRow
          testID="cloud.unlink"
          icon="close"
          iconTone="gray"
          label="Stop syncing on this phone"
          hint="Data stays here and in the cloud"
          onPress={() => void ask('Stop syncing?', 'This phone keeps its data. The family copy stays as it is.', 'Stop').then((yes) => yes && unlink(settings))}
        />
        <SettingRow
          testID="cloud.signout"
          icon="lock"
          iconTone="gray"
          label="Sign out"
          hint={session.email}
          onPress={() => void ask('Sign out?', 'Sync stops on this phone. Data stays here.', 'Sign out').then((yes) => void (yes && run('signin', () => signOutHere(env))))}
          last
        />
      </Card>
    </>
  );
}

/** People whose Tijori this phone follows, like Mummy: their money shows here under their name, yours never goes to them. */
function FollowSection({ busy, run }: { busy: string; run: Run }) {
  const { p } = useTheme();
  const env = useCloudEnv();
  const { settings } = useAppState();
  const [list] = usePersisted<Watched[]>(settings, WATCH_KEY, []);
  const [states] = usePersisted<Record<string, { status?: CloudStatus }>>(settings, WATCH_STATE_KEY, {});
  const [adding, setAdding] = useState(false);
  const [code, setCode] = useState('');
  const [pass, setPass] = useState('');
  const [label, setLabel] = useState('');

  const add = () =>
    run('follow', async () => {
      try {
        await addWatch(env, code, pass, label);
      } catch (e) {
        if (e instanceof WrongPassphrase) throw new Error('That passphrase does not open their Tijori. Ask them for it again.');
        throw e;
      }
      setAdding(false);
      setCode('');
      setPass('');
      setLabel('');
    });

  return (
    <>
      <GroupLabel>People you follow</GroupLabel>
      <Card>
        {list.map((w, i) => {
          const st = states[w.id]?.status;
          const hint = !st ? 'Not synced yet' : st.ok ? `Synced ${when(st.at)} · ${ROLE_LABEL[w.role]}` : (st.error ?? 'Did not sync');
          return (
            <SettingRow
              key={w.id}
              testID={`cloud.follow.${i}`}
              icon="family"
              iconTone={st && !st.ok ? 'red' : 'green'}
              label={w.label}
              hint={hint}
              onPress={() =>
                void ask(`Stop following ${w.label}?`, `${w.label}'s accounts and entries leave this phone. Their own Tijori stays as it is.`, 'Stop').then((yes) => {
                  if (yes) removeWatch(env, w.id);
                })
              }
            />
          );
        })}
        {list.length ? <SettingRow testID="cloud.follow-sync" icon="refresh" iconTone="blue" label="Sync people now" onPress={() => void run('sync', () => syncWatched(env))} /> : null}
        <SettingRow testID="cloud.follow-add" icon="plus" iconTone="blue" label="Follow someone" hint="See and keep their money here, under their name" onPress={() => setAdding((v) => !v)} last />
      </Card>
      {adding ? (
        <>
          <Card>
            <FormRow label="Their name">
              <FormInput testID="cloud.follow-label" value={label} onChange={setLabel} placeholder="Mummy" />
            </FormRow>
            <FormRow label="Invite code">
              <FormInput testID="cloud.follow-code" value={code} onChange={setCode} placeholder="TJ1.…" raw />
            </FormRow>
            <FormRow label="Their passphrase" last>
              <FormInput testID="cloud.follow-pass" value={pass} onChange={setPass} placeholder="The passphrase of their Tijori" secure />
            </FormRow>
          </Card>
          <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub, paddingHorizontal: 4 }}>
            On their phone: Family sync, Start a family Tijori with their own passphrase, then Make an invite code (Can edit lets you log and fix entries for them). They never see your money. Switch between Me, {label.trim() || 'them'} and
            All at the top of each page.
          </Text>
          <PrimaryButton testID="cloud.follow-go" label={`Follow ${label.trim() || 'them'}`} disabled={!code.trim() || !pass.trim() || !label.trim() || !!busy} onPress={() => void add()} />
        </>
      ) : null}
    </>
  );
}
