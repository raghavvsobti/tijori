# ADR 0001 · Money is an integer in minor units, one ledger per currency

Status: accepted · 2026-11-27

## Context
The app holds AED, USD and INR. Floating-point arithmetic loses paise and fils, and the person asked that
currencies never be mixed or converted.

## Decision
`Money = { minor: safe integer, currency }`. `add`, `subtract` and `sum` throw `CurrencyMismatchError` across
currencies. The only bridge is a `Transfer` with an explicit `fxRate`. Splits use largest-remainder allocation.

## Consequences
- Totals, budgets and net worth are always per currency; the UI shows other currencies side by side, never summed.
- Every amount from SMS or statements passes through `parseAmount`, the single place text becomes money.
