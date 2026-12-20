# NAVigator Action Provider

This directory contains the **NavigatorActionProvider** implementation, which provides keyless, read-only actions against the [NAVigator](https://github.com/DeepFriedDog/NAVigator) API for Coinbase tokenized stocks on Base.

NAVigator compares Aerodrome pool prices with a 24/7 fair value (Hyperliquid HIP-3 equity perp × Coinbase share multiplier) and returns a pre-trade `ok` / `warn` / `block` verdict. No API key or wallet is required. The provider never executes swaps or sends x402 payments.

## Directory Structure

```
navigator/
├── navigatorActionProvider.ts         # Main provider with NAVigator functionality
├── navigatorActionProvider.test.ts    # Test file for NAVigator provider
├── constants.ts                       # API base URL
├── schemas.ts                         # Action schemas
├── index.ts                           # Main exports
└── README.md                          # This file
```

## Actions

- `check_swap`: Pre-trade price-quality check for a tokenized-stock swap on Base
  - Compares the executable Aerodrome quote at a USD size with 24/7 fair value
  - Returns `ok`, `warn`, or `block` with reasons, fair value, executable quote, spread/cost in bps, and a suggested limit
- `get_fair_value`: Full fair-value record for one Coinbase tokenized stock on Base
  - Returns fair price and source, pool price, gap in bps, issuer NAV, and related metadata
  - Use `check_swap` when you need an executable verdict at a size

## Usage

```typescript
import { navigatorActionProvider } from "@coinbase/agentkit";

const provider = navigatorActionProvider();

const check = await provider.checkSwap({
  token: "NVDAc",
  side: "buy",
  sizeUsd: 1000,
  expectedPrice: null,
  maxSlippageBps: null,
  okBps: null,
  warnBps: null,
});

const fair = await provider.getFairValue({ symbol: "NVDAc" });
```

## Adding New Actions

To add new NAVigator actions:

1. Define your action schema in `schemas.ts`
2. Implement the action in `navigatorActionProvider.ts`
3. Add tests in `navigatorActionProvider.test.ts`

## Network Support

The NAVigator provider is a keyless HTTP API and can be used from any AgentKit network. Underlying Coinbase tokenized-stock pools are on Base.

## Notes

- Live API: https://navigator-stocks.up.railway.app
- Not investment advice. Tokenized stocks track the price of the underlying; they are not shares.
- Not available to US persons (the API returns HTTP 451).
- Free-tier rate limits apply; exhausted calls return HTTP 402. This provider does not pay.
- For more information, see the [NAVigator repository](https://github.com/DeepFriedDog/NAVigator).
