/** 'unsupported' covers iOS and any platform/build where the native module isn't linked (every
 *  build until someone runs a dev client build that includes this module — see README.md): Apple
 *  does not let third-party apps read SMS at all, so there is nothing to request there. */
export type SmsPermissionStatus = 'granted' | 'denied' | 'undetermined' | 'unsupported';

export interface SmsMessage {
  sender: string;
  body: string;
  /** ISO 8601, matching RawMessage.receivedAt (@tijori/core) — the device's own SMS timestamp. */
  receivedAt: string;
}
