# modules/sms-reader

A hand-written [Expo module](https://docs.expo.dev/modules/overview/) (Android only — iOS does not
let third-party apps read SMS at all) that:

- requests the `READ_SMS`/`RECEIVE_SMS` runtime permission,
- on grant, reads the existing SMS inbox once (`scanInbox`) for a backlog, and
- registers a `BroadcastReceiver` for new incoming SMS going forward (`addSmsReceivedListener`).

`index.ts` is the JS/TS surface; `apps/mobile/lib/native-sms-inbox.tsx` wires it into
`useAppState().injectSms`, the same action `apps/mobile/app/__test/inject-sms.tsx` already uses for
the test harness, and `app/(tabs)/settings.tsx` exposes a `settings.sms-permission` row to grant it.

## Why handwritten, not a community package

Expo's managed workflow can't ship arbitrary native code without a custom dev client or a config
plugin. `react-native-android-sms-listener` and similar packages exist, but none are confirmed
compatible with Expo SDK 58 + the new architecture (`newArchEnabled: true`) used by this app, and
there is no device/emulator here to confirm one either way. A minimal module under Expo Modules API
is the Expo-blessed way to add native code without ejecting, and keeps the surface this repo owns
and can review.

## What is verified here, and what is not

Everything in `apps/mobile/lib/native-sms-inbox.tsx`, `app/(tabs)/settings.tsx` and `index.ts` is
plain TypeScript: it typechecks (`npx tsc -p tsconfig.json --noEmit`) and its control flow (permission
check → backlog scan → listener subscription, re-checked on every foreground transition) can be read
and reasoned about directly.

**Nothing under `android/` has been compiled or run.** This sandbox has no Android SDK, no `adb`, no
emulator and no device. Concretely, unverified:

- That the module actually autolinks and registers as `SmsReader` once someone runs
  `npx expo prebuild` (or builds a dev client) with `modules/sms-reader` present.
- That `Telephony.Sms.Intents.getMessagesFromIntent` and the `content://sms/inbox` column names
  (`address`, `body`, `date`) behave as expected across real device SMS providers/OEM SMS apps.
- That `ContextCompat.registerReceiver(..., RECEIVER_EXPORTED)` is the right flag for every target
  SDK this app ships against (it's required on API 33+; older APIs ignore it).
- That `appContext.permissions.askForPermissions(...)` resolves/rejects the promise with the shape
  `index.ts` expects (`'granted' | 'denied'`) — this follows the pattern other Expo permission
  modules use, but hasn't been exercised against this exact Expo Modules API/Kotlin toolchain
  version.
- Gradle/Kotlin syntax correctness end to end (namespace, `expo-module-gradle-plugin` application,
  `minSdkVersion`/`targetSdkVersion` resolution) — written to match the conventions
  `npx create-expo-module --local` scaffolds, but never run through Gradle.

## Manual verification a human needs to do on a real Android device

1. `npx expo prebuild -p android` (or build a dev client) with this module present, and confirm the
   build succeeds and `SmsReader` is listed as an installed native module.
2. Install on a device/emulator with some existing SMS in the inbox. Open Settings → "Read SMS
   automatically" → grant the permission.
3. Confirm the existing SMS backlog is scanned: messages from a bank sender already in the inbox
   should appear as candidates/entries in the app (same as `tijori-test://inject-sms` does today).
4. Send the device a new SMS from an account's configured sender and confirm it is captured live,
   without reopening the app.
5. Toggle "Track new SMS automatically" off, send another SMS, confirm it queues to the offline
   inbox instead of posting immediately, then toggle tracking back on and confirm catch-up review
   picks it up — exercising the same `injectSms`/offline-inbox path the Playwright suite already
   covers on web, now through the real native listener instead of the test harness.
6. Deny the permission instead, and confirm the Settings row reflects "Denied" and the rest of the
   app still works (manual Add log entry, no crash).
