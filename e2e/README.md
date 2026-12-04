# End-to-end tests

Every flow is named after its ID in the spec's test catalog (E2E-01 … E2E-24).

## Contract between tests and app

- Every tappable element and every value a test reads has a `testID` (kebab-case, `screen.element`), e.g.
  `home.add`, `prompt.save`, `activity.row.<merchant>`, `wealth.balance-gap`.
- Debug and test builds register the deep link scheme `tijori-test://`. It exists only in builds made with `EXPO_PUBLIC_TIJORI_TEST=1` (the Playwright config sets it for you). A release build has no `tijori-test` scheme, no `/__test` routes and no harness.
  - `tijori-test://reset?seed=<name>` wipes the local database and loads a named seed from `packages/test-kit/seeds`.
  - `tijori-test://inject-sms?sender=ENBD&body=<urlencoded>&at=<iso>` sends a message through the real capture pipeline.
  - `tijori-test://clock?today=2026-12-15` freezes the app clock.
- On Android CI a second job also sends real SMS with `adb emu sms send ENBD "<body>"` to cover the native receiver.

## Run

    maestro test e2e/maestro/flows          # iOS simulator or Android emulator, app installed
    npx playwright test -c e2e/playwright   # web build on http://localhost:8081

## Catalog coverage

| ID | Where it runs |
| --- | --- |
| E2E-01 … 13, 17, 18, 19, 21, 22 | `maestro/flows` (iOS + Android) |
| E2E-14, 15, 16, 23, 24 | `playwright/specs` (web + desktop) |
| E2E-20 sync | `packages/sync` integration test with two in-memory devices and a fake server (no UI needed) |
| E2E-02 … 06 logic | also `packages/capture/src/pipeline.test.ts`, so a capture bug fails in milliseconds before any device starts |
