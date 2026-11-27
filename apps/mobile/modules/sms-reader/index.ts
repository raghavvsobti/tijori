import { Platform } from 'react-native';
import { requireOptionalNativeModule, type EventSubscription } from 'expo-modules-core';
import type { SmsMessage, SmsPermissionStatus } from './src/SmsReader.types';

export type { SmsMessage, SmsPermissionStatus };

// Every native module returned by requireNativeModule/requireOptionalNativeModule is itself an
// event emitter (expo-modules-core's NativeModule extends EventEmitter at runtime) — addListener
// is declared by hand here rather than via the shared NativeModule<TEventsMap> type, whose exact
// shape is awkward to extend from outside expo-modules-core's own sources.
interface SmsReaderNativeModule {
  getPermissionStatus(): Promise<'granted' | 'denied' | 'undetermined'>;
  requestPermission(): Promise<'granted' | 'denied'>;
  scanInbox(): Promise<SmsMessage[]>;
  addListener(eventName: 'onSmsReceived', listener: (message: SmsMessage) => void): EventSubscription;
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

/** Backlog scan: every SMS already in the device inbox, oldest first, read via
 *  content://sms/inbox. Call once, right after permission is granted, and feed each result through
 *  injectSms the same way the new-message listener below does. Returns [] when unsupported or not
 *  yet granted. */
export async function scanInbox(): Promise<SmsMessage[]> {
  if (!native) return [];
  return native.scanInbox();
}

/** Fires once per incoming SMS, for as long as the subscription is held, backed by the module's
 *  BroadcastReceiver (registered only while at least one listener is attached). Returns null
 *  anywhere the native module isn't available. */
export function addSmsReceivedListener(listener: (message: SmsMessage) => void): EventSubscription | null {
  return native ? native.addListener('onSmsReceived', listener) : null;
}
