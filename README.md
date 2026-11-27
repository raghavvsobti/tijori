# Tijori

Personal, local-first money tracker for AED, USD and INR. Bank SMS capture, per-currency ledgers,
wealth tracking and Indian tax. Full engineering spec: see `docs/` and the shared spec doc.

## Layout

    packages/core       pure domain rules (no React, no I/O) – 95%+ branch coverage enforced
    packages/capture    SMS → candidate/entry pipeline over a storage interface
    packages/test-kit   factories and real-format bank messages shared by all test layers
    e2e/maestro         iOS + Android journeys (E2E-xx)
    e2e/playwright      web + desktop journeys
    apps/mobile         Expo app (next milestone: M3)

## Develop test-first

    pnpm install
    pnpm test:watch        # write the failing test, make it pass, refactor
    pnpm test:coverage     # CI gate
    pnpm typecheck

Test names read as the acceptance criteria they prove; E2E flows are named after their catalog ID.
