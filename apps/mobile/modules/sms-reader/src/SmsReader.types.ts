/** 'unsupported' covers iOS and any platform/build where the native module isn't linked (every
 *  build until someone runs a dev client build that includes this module — see README.md): Apple
 *  does not let third-party apps read SMS at all, so there is nothing to request there. */
export type SmsPermissionStatus = 'granted' | 'denied' | 'undetermined' | 'unsupported';

export interface SmsMessage {
  sender: string;
  body: string;
  /** Local wall-clock `YYYY-MM-DDTHH:mm`, matching RawMessage.receivedAt (@tijori/core). */
  receivedAt: string;
  /** The device's own SMS timestamp, epoch milliseconds. Used to remember how far the inbox was read. */
  receivedAtMillis: number;
}

/** What the native module returns, before the TS wrapper adds the local-time string. */
export interface NativeSmsMessage {
  sender: string;
  body: string;
  receivedAtMillis: number;
}

/** A payment notification from a UPI app, as the native listener reports it. */
export interface NativeUpiNotification {
  packageName: string;
  body: string;
  receivedAtMillis: number;
}

/** One alert Tijori posted, as the phone logged it. */
export interface PostedNotification {
  id: string;
  title: string;
  text: string;
  /** Where a tap goes, such as tijori://recap?period=day. */
  link: string;
  /** Local time, YYYY-MM-DDTHH:mm. */
  at: string;
}
