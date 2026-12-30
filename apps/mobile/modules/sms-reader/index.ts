import { PLAY_BUILD } from '../../lib/distribution';
import { Platform } from 'react-native';
import { readPdfInBrowser } from '../../lib/pdf-web';
import { requireOptionalNativeModule, type EventSubscription } from 'expo-modules-core';
import type { NativeSmsMessage, NativeUpiNotification, PostedNotification, SmsMessage, SmsPermissionStatus } from './src/SmsReader.types';
import { localIsoFromMillis } from './src/time';

export type { PostedNotification, SmsMessage, SmsPermissionStatus };

// Every native module returned by requireNativeModule/requireOptionalNativeModule is itself an
// event emitter (expo-modules-core's NativeModule extends EventEmitter at runtime) — addListener
// is declared by hand here rather than via the shared NativeModule<TEventsMap> type, whose exact
// shape is awkward to extend from outside expo-modules-core's own sources.
interface SmsReaderNativeModule {
  getPermissionStatus(): Promise<'granted' | 'denied' | 'undetermined'>;
  requestPermission(): Promise<'granted' | 'denied'>;
  scanInbox(sinceMillis: number): Promise<NativeSmsMessage[]>;
  addListener(eventName: 'onSmsReceived', listener: (message: NativeSmsMessage) => void): EventSubscription;
  addListener(eventName: 'onUpiNotification', listener: (n: NativeUpiNotification) => void): EventSubscription;
  isNotificationAccessGranted(): boolean;
  openNotificationAccessSettings(): void;
  drainUpiNotifications(): NativeUpiNotification[];
  lastUpiNotification(): NativeUpiNotification | null;
  canNotify(): boolean;
  recentNotifications(): string;
  clearNotifications(): void;
  requestNotifyPermission(): Promise<{ status: string; granted: boolean }>;
  notify(title: string, text: string, sound?: string | null, link?: string | null): void;
  setCreditSound(on: boolean): void;
  setDebitSound?(on: boolean): void;
  setPrivateAlerts?(on: boolean): void;
  setWidgets?(json: string): void;
  setSecure?(on: boolean): void;
  setAppIcon?(id: string): void;
  scheduleReminder(id: string, atMillis: number, title: string, text: string, link: string | null): void;
  cancelReminder(id: string): void;
  setWatch(senders: string[], tracking: boolean): void;
  readPdfText(uri: string, password: string): Promise<string>;
  readImageText(uri: string): Promise<string>;
  takeSharedFile?(): Promise<SharedFile | null>;
  appBuild?(): number;
  canInstallApps?(): boolean;
  openInstallSettings?(): void;
  installApk?(contentUri: string): void;
  copySharedFile?(uri: string): Promise<SharedFile>;
  addListener(eventName: 'onSharedFile', listener: () => void): EventSubscription;
  speechAvailable?(): boolean;
  requestMicPermission?(): Promise<{ status: string; granted: boolean }>;
  startListening?(language: string | null): void;
  stopListening?(): void;
  cancelListening?(): void;
  addListener(eventName: 'onSpeechPartial' | 'onSpeechFinal', listener: (e: { text: string }) => void): EventSubscription;
  addListener(eventName: 'onSpeechError', listener: (e: { code: number; message: string }) => void): EventSubscription;
}

/** A file shared to Tijori from another app, copied into the app's cache. */
export interface SharedFile {
  uri: string;
  name: string;
  mime: string;
  size: number;
}

// requireOptionalNativeModule (unlike requireNativeModule) returns null instead of throwing when
// nothing is registered under this name, which is the common case for every build until someone
// runs an Android dev client build that actually links this module — see README.md: this repo has
// no Android SDK, emulator or device, so that build and everything below it (permission prompt,
// backlog scan, BroadcastReceiver) is written but UNVERIFIED here.
const native = Platform.OS === 'android' || Platform.OS === 'ios' ? requireOptionalNativeModule<SmsReaderNativeModule>('SmsReader') : null;
/** SMS, UPI notifications, sounds per kind, widgets and the screenshot block exist only on Android. */
const droid = Platform.OS === 'android' ? native : null;
const autoCapture = PLAY_BUILD ? null : droid;

/** 'unsupported' on iOS (Apple does not allow third-party SMS reading) and on Android whenever the
 *  native module isn't linked into this build yet. */
export async function getPermissionStatus(): Promise<SmsPermissionStatus> {
  if (!autoCapture) return 'unsupported';
  return autoCapture.getPermissionStatus();
}

/** Shows the Android runtime permission dialog for READ_SMS/RECEIVE_SMS. No-op, resolving
 *  'unsupported', anywhere else. */
export async function requestPermission(): Promise<SmsPermissionStatus> {
  if (!autoCapture) return 'unsupported';
  return autoCapture.requestPermission();
}

const toSmsMessage = (m: NativeSmsMessage): SmsMessage => ({ ...m, receivedAt: localIsoFromMillis(m.receivedAtMillis) });

/** Backlog scan: SMS in the device inbox newer than `sinceMillis` (epoch ms, 0 for all), oldest
 *  first, read via content://sms/inbox. Returns [] when unsupported or not yet granted. */
export async function scanInbox(sinceMillis = 0): Promise<SmsMessage[]> {
  if (!autoCapture) return [];
  return (await autoCapture.scanInbox(sinceMillis)).map(toSmsMessage);
}

/** Fires once per incoming SMS, for as long as the subscription is held, backed by the module's
 *  BroadcastReceiver (registered only while at least one listener is attached). Returns null
 *  anywhere the native module isn't available. */
export function addSmsReceivedListener(listener: (message: SmsMessage) => void): EventSubscription | null {
  return autoCapture ? autoCapture.addListener('onSmsReceived', (m) => listener(toSmsMessage(m))) : null;
}

/** A UPI app's payment notification, shaped like an SMS so the same pipeline reads it: the sender
 *  is the app's fixed ID (GPAY, PHONEPE, GWALLET, ...) from @tijori/core's UPI_APPS and WALLET_APPS. */
export interface UpiNotification extends SmsMessage {
  packageName: string;
}

const toUpi = (n: NativeUpiNotification, senderFor: (pkg: string) => string | undefined): UpiNotification | null => {
  const sender = senderFor(n.packageName);
  return sender ? { packageName: n.packageName, sender, body: n.body, receivedAtMillis: n.receivedAtMillis, receivedAt: localIsoFromMillis(n.receivedAtMillis) } : null;
};

/** Notification access is a system setting, not a runtime permission: false until the user turns
 *  Tijori on in that list. Always false where the native module is missing. */
export function isNotificationAccessGranted(): boolean {
  return autoCapture ? autoCapture.isNotificationAccessGranted() : false;
}

/** Opens Android's Notification access page so the user can turn Tijori on. */
export function openNotificationAccessSettings(): void {
  autoCapture?.openNotificationAccessSettings();
}

/** UPI notifications that arrived while the app was closed, oldest first. */
export function drainUpiNotifications(senderFor: (pkg: string) => string | undefined): UpiNotification[] {
  if (!autoCapture) return [];
  return autoCapture
    .drainUpiNotifications()
    .map((n) => toUpi(n, senderFor))
    .filter((n): n is UpiNotification => n !== null);
}

/** Fires on each new UPI notification while the app runs. The notification itself waits in the
 *  native queue: call drainUpiNotifications() to read it, so none is ever lost. */
export function addUpiNudgeListener(listener: () => void): EventSubscription | null {
  return autoCapture ? autoCapture.addListener('onUpiNotification', () => listener()) : null;
}

/** The latest UPI notification the phone handed to Tijori, read or not. */
export function lastUpiNotification(): { body: string; receivedAt: string } | null {
  const n = autoCapture?.lastUpiNotification();
  return n ? { body: n.body, receivedAt: localIsoFromMillis(n.receivedAtMillis) } : null;
}

/** The alerts Tijori posted, newest first (up to 100). Empty where there is no native module. */
export function recentNotifications(): PostedNotification[] {
  try {
    const raw = JSON.parse(native?.recentNotifications() ?? '[]') as { id: string; title: string; text: string; link: string; at: number }[];
    return raw.map((n) => ({ id: n.id, title: n.title, text: n.text, link: n.link, at: localIsoFromMillis(n.at).slice(0, 16) }));
  } catch {
    return [];
  }
}

export function clearNotifications(): void {
  native?.clearNotifications();
}

/** Can Tijori post transaction alerts? (Android 13+ asks; older Android always allows.) */
export function canNotify(): boolean {
  return native ? native.canNotify() : false;
}

export async function requestNotifyPermission(): Promise<boolean> {
  if (!native) return false;
  return (await native.requestNotifyPermission()).granted;
}

/** Posts a transaction alert; tapping it opens the categorize sheet. */
/** With a sound, the alert goes out on its own channel: 'credit' rings like a cash register, 'cash' sounds like an ATM counting notes. */
/** `link` is an app path such as "/cards"; a tap opens it. Without one a tap opens the categorize sheet. */
export function notify(title: string, text: string, sound: 'credit' | 'cash' | 'debit' | null = null, link: string | null = null): void {
  native?.notify(title, text, sound, link ? `tijori://${link.replace(/^\//, '')}` : null);
}

/** Turns the sounds for money received and cash deposits on or off. Alerts still come either way. */
export function setCreditSound(on: boolean): void {
  droid?.setCreditSound(on);
}

/** Turns the sound for money going out on or off. */
/** On: a locked phone shows "New alert" in place of the amount and the shop. */
export function setPrivateAlerts(on: boolean): void {
  droid?.setPrivateAlerts?.(on);
}

export function setDebitSound(on: boolean): void {
  droid?.setDebitSound?.(on);
}

/** Tells the background receivers which senders are the user's and whether tracking is on. */
export function setWatch(senders: string[], tracking: boolean): void {
  autoCapture?.setWatch(senders, tracking);
}

/** Schedules a reminder notification at a local time (YYYY-MM-DDTHH:mm). Same id replaces it. */
/** `link` is the screen a tap opens, such as tijori://recap. Without it a tap opens Review. */
export function scheduleReminder(id: string, at: string, title: string, text: string, link?: string): void {
  const [d, t] = at.split('T');
  const [y, m, day] = d!.split('-').map(Number);
  const [hh, mm] = t!.split(':').map(Number);
  native?.scheduleReminder(id, new Date(y!, m! - 1, day!, hh!, mm!).getTime(), title, text, link ?? null);
}

export function cancelReminder(id: string): void {
  native?.cancelReminder(id);
}

/** True when this build can read PDFs and photos on the phone. */
export const canReadDocs = (): boolean => native !== null;

/** All text in a PDF, opened with its password. Rejects with an error whose code is BAD_PASSWORD
 *  when the password is wrong. */
export async function readPdfText(uri: string, password: string): Promise<string> {
  if (Platform.OS === 'web') return readPdfInBrowser(uri, password);
  if (!native) throw new Error('Reading PDFs needs the phone app');
  return native.readPdfText(uri, password);
}

/** The text in a photo, one row per line, read on the phone. */
export async function readImageText(uri: string): Promise<string> {
  if (!native) throw new Error('Scanning bills needs the phone app');
  return native.readImageText(uri);
}

/** Keeps the app out of screenshots, screen recordings and the recent-apps preview. */
export function setSecure(on: boolean): void {
  droid?.setSecure?.(on);
}

/** Hands the home-screen widgets their numbers (see lib/home-widgets.ts). */
export function setWidgets(json: string): void {
  droid?.setWidgets?.(json);
}

/** Switches the launcher icon to a theme from lib/app-icon.ts. Android only. */
export function setAppIcon(id: string): void {
  droid?.setAppIcon?.(id);
}

/** The file from "Share > Tijori", once. Null when there is none or the build cannot take shares. */
export async function takeSharedFile(): Promise<SharedFile | null> {
  return droid?.takeSharedFile ? droid.takeSharedFile() : null;
}

/** Copies a file opened with Tijori into the cache. */
export async function copySharedFile(uri: string): Promise<SharedFile> {
  if (!droid?.copySharedFile) throw new Error('Opening shared files needs the newest app. Install the latest APK.');
  return droid.copySharedFile(uri);
}

/** Calls back when a file is shared to Tijori while it is open. */
export function onSharedFile(listener: () => void): EventSubscription | null {
  return droid?.takeSharedFile ? droid.addListener('onSharedFile', listener) : null;
}

/** The installed APK's number (apk-N), or null on builds that cannot tell. */
export const appBuild = (): number | null => (droid?.appBuild ? droid.appBuild() : null);
/** True when this build can install a downloaded APK itself. */
export const canInstallApk = (): boolean => !PLAY_BUILD && !!droid?.installApk;
/** False until the user lets Tijori install apps. */
export const canInstallApps = (): boolean => !PLAY_BUILD && (droid?.canInstallApps?.() ?? false);
export const openInstallSettings = (): void => { if (!PLAY_BUILD) droid?.openInstallSettings?.(); };
export const installApk = (contentUri: string): void => { if (!PLAY_BUILD) droid?.installApk?.(contentUri); };

/** True when this build and this phone can turn speech into text. */
export const canHearSpeech = (): boolean => {
  try {
    return !!droid?.startListening && (droid.speechAvailable?.() ?? false);
  } catch {
    return false;
  }
};

export interface SpeechHandlers {
  /** Words heard so far, while the person is still talking. */
  onPartial: (text: string) => void;
  /** The finished sentence. Empty when nothing was heard. */
  onFinal: (text: string) => void;
  onError: (message: string) => void;
}

/**
 * Asks for the microphone if needed, then listens for one sentence with the phone's own speech to text.
 * Returns a function that stops listening: pass true to throw away what was heard.
 */
export async function hearSpeech(language: string, h: SpeechHandlers): Promise<(discard?: boolean) => void> {
  const mod = droid;
  if (!mod?.startListening || !mod.requestMicPermission) {
    h.onError('Voice needs the newest app. Install the latest APK.');
    return () => undefined;
  }
  const asked = await mod.requestMicPermission();
  if (!asked.granted) {
    h.onError("Tijori needs the microphone. Allow it in the phone's settings.");
    return () => undefined;
  }
  let subs: EventSubscription[] = [];
  const done = () => {
    subs.forEach((s) => s.remove());
    subs = [];
  };
  subs = [
    mod.addListener('onSpeechPartial', (e) => h.onPartial(e.text)),
    mod.addListener('onSpeechFinal', (e) => {
      done();
      h.onFinal(e.text);
    }),
    mod.addListener('onSpeechError', (e) => {
      done();
      h.onError(e.message);
    }),
  ];
  mod.startListening(language || null);
  return (discard = false) => {
    if (discard) {
      done();
      mod.cancelListening?.();
    } else mod.stopListening?.();
  };
}
