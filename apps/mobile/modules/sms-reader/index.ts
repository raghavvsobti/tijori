import { Platform } from 'react-native';
import { requireOptionalNativeModule, type EventSubscription } from 'expo-modules-core';
import type { NativeSmsMessage, SmsMessage, SmsPermissionStatus } from './src/SmsReader.types';
import { localIsoFromMillis } from './src/time';

export type { SmsMessage, SmsPermissionStatus };

// Every native module returned by requireNativeModule/requireOptionalNativeModule is itself an
// event emitter (expo-modules-core's NativeModule extends EventEmitter at runtime) — addListener
// is declared by hand here rather than via the shared NativeModule<TEventsMap> type, whose exact
// shape is awkward to extend from outside expo-modules-core's own sources.
interface SmsReaderNativeModule {
  getPermissionStatus(): Promise<'granted' | 'denied' | 'undetermined'>;
  requestPermission(): Promise<'granted' | 'denied'>;
  scanInbox(sinceMillis: number): Promise<NativeSmsMessage[]>;
  addListener(eventName: 'onSmsReceived', listener: (message: NativeSmsMessage) => void): EventSubscription;
}

// requireOptionalNativeModule (unlike requireNativeModule) returns null instead of throwing when
// nothing is registered under this name, which is the common case for every build until someone
// runs an Android dev client build that actually links this module — see README.md: this repo has
// no Android SDK, emulator or device, so that build and everything below it (permission prompt,
// backlog scan, BroadcastReceiver) is written but UNVERIFIED here.
const native = Platform.OS === 'android' ? requireOptionalNativeModule<SmsReaderNativeModule>('SmsReader') : null;

/** 'unsupported' on iOS (Apple does not allow third-party SMS reading) and on Android whenever the
 *  native module isn't linked into this build yet. */
export async function getPermissionStatus(): Promise<SmsPermissionStatus> {
  if (!native) return 'unsupported';
  return native.getPermissionStatus();
}

/** Shows the Android runtime permission dialog for READ_SMS/RECEIVE_SMS. No-op, resolving
 *  'unsupported', anywhere else. */
export async function requestPermission(): Promise<SmsPermissionStatus> {
  if (!native) return 'unsupported';
  return native.requestPermission();
}

const toSmsMessage = (m: NativeSmsMessage): SmsMessage => ({ ...m, receivedAt: localIsoFromMillis(m.receivedAtMillis) });

/** Backlog scan: SMS in the device inbox newer than `sinceMillis` (epoch ms, 0 for all), oldest
 *  first, read via content://sms/inbox. Returns [] when unsupported or not yet granted. */
export async function scanInbox(sinceMillis = 0): Promise<SmsMessage[]> {
  if (!native) return [];
  return (await native.scanInbox(sinceMillis)).map(toSmsMessage);
}

/** Fires once per incoming SMS, for as long as the subscription is held, backed by the module's
 *  BroadcastReceiver (registered only while at least one listener is attached). Returns null
 *  anywhere the native module isn't available. */
export function addSmsReceivedListener(listener: (message: SmsMessage) => void): EventSubscription | null {
  return native ? native.addListener('onSmsReceived', (m) => listener(toSmsMessage(m))) : null;
}
