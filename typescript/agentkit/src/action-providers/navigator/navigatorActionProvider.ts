import { z } from "zod";
import { ActionProvider } from "../actionProvider";
import { CreateAction } from "../actionDecorator";
import { NAVIGATOR_BASE_URL } from "./constants";
import { CheckSwapSchema, GetFairValueSchema } from "./schemas";

/**
 * Reads a JSON error detail from a failed NAVigator response, if present.
 *
 * @param response - The failed fetch response
 * @returns The error string from the body, or null
 */
async function readErrorDetail(response: Response): Promise<string | null> {
  try {
    const body = (await response.json()) as { error?: unknown };
    return typeof body?.error === "string" ? body.error : null;
  } catch {
    return null;
  }
}

/**
 * Fetches JSON from the NAVigator API and returns it as a pretty-printed string.
 * Maps geo-block (451) and free-tier payment-required (402) responses to clear errors.
 *
 * @param url - The NAVigator URL to request
 * @returns Pretty-printed JSON from a successful response
 */
async function fetchNavigatorJson(url: string): Promise<string> {
  const response = await fetch(url);

  if (response.status === 451) {
    const detail = await readErrorDetail(response);
    throw new Error(
      detail ??
        "NAVigator is not available to US persons (HTTP 451). Tokenized stocks on Base are geo-restricted.",
    );
  }

  if (response.status === 402) {
    const detail = await readErrorDetail(response);
    throw new Error(
      detail ??
        "NAVigator free-tier rate limit reached (HTTP 402). Retry later; this provider does not send x402 payments.",
    );
  }

  if (!response.ok) {
    const detail = await readErrorDetail(response);
    throw new Error(
      detail
        ? `HTTP error! status: ${response.status}: ${detail}`
        : `HTTP error! status: ${response.status}`,
    );
  }

  const data = await response.json();
  return JSON.stringify(data, null, 2);
}

/**
 * Builds the NAVigator /api/guard URL for a check_swap request.
 *
 * @param args - Validated check_swap arguments
 * @returns The request URL
 */
function buildCheckSwapUrl(args: z.infer<typeof CheckSwapSchema>): string {
  const params = new URLSearchParams();
  params.set("token", args.token);
  params.set("side", args.side ?? "buy");
  params.set("sizeUsd", String(args.sizeUsd ?? 1000));

  if (args.expectedPrice != null) {
    params.set("expectedPrice", String(args.expectedPrice));
  }
  if (args.maxSlippageBps != null) {
    params.set("maxSlippageBps", String(args.maxSlippageBps));
  }
  if (args.okBps != null) {
    params.set("okBps", String(args.okBps));
  }
  if (args.warnBps != null) {
    params.set("warnBps", String(args.warnBps));
  }

  return `${NAVIGATOR_BASE_URL}/api/guard?${params.toString()}`;
}

/**
 * NavigatorActionProvider is a keyless, read-only action provider for NAVigator.
 * It queries NAVigator's free API for Coinbase tokenized stocks on Base and returns
 * pre-trade ok/warn/block verdicts, 24/7 fair value, executable quotes, and spread details.
 * It does not require an API key or wallet and does not execute swaps.
 */
export class NavigatorActionProvider extends ActionProvider {
  /**
   * Constructs a new NavigatorActionProvider.
   */
  constructor() {
    super("navigator", []);
  }

  /**
   * Checks a proposed tokenized-stock swap against 24/7 fair value.
   *
   * @param args - The check_swap parameters
   * @returns A JSON string with the ok/warn/block verdict, fair value, executable quote, and spread details
   */
  @CreateAction({
    name: "check_swap",
    description: `This tool checks a proposed Coinbase tokenized-stock swap on Base against NAVigator's 24/7 fair value.

Use before swapping a Coinbase tokenized stock (e.g. NVDAc, AAPLc, TSLAc) on Aerodrome (Base). It compares the executable price at the given USD size with fair value (Hyperliquid HIP-3 perp × share multiplier) after pool fee and price impact, and returns a price-quality verdict of ok, warn, or block plus reasons, fair value, the executable quote, spread/cost in bps, a suggested limit price, and an official NAV cross-check.

It takes:
- token: Token symbol (NVDAc), plain ticker (NVDA, $NVDA), or token address (required)
- side: buy (spend USDC) or sell (default: buy)
- sizeUsd: Swap size in USD (default 1000, max 100000)
- expectedPrice: Optional expected price per token in USDC
- maxSlippageBps: Optional slippage tolerance in bps
- okBps: Optional ok threshold in bps worse than fair (default 50)
- warnBps: Optional warn threshold; above it is block (default 150)

Important notes:
- Read-only price-quality check. It does not execute a swap, hold funds, or require a wallet or API key.
- Not investment advice. Tokenized stocks track the underlying price; they are not shares.
- Not available to US persons (HTTP 451).
- If the free tier is exhausted the API returns HTTP 402; retry later. This tool does not pay.
- For the full fair-value record without a size, use get_fair_value.`,
    schema: CheckSwapSchema,
  })
  async checkSwap(args: z.infer<typeof CheckSwapSchema>): Promise<string> {
    try {
      return await fetchNavigatorJson(buildCheckSwapUrl(args));
    } catch (error) {
      return `Error checking swap for ${args.token}: ${error instanceof Error ? error.message : String(error)}`;
    }
  }

  /**
   * Fetches the 24/7 fair-value record for a Coinbase tokenized stock on Base.
   *
   * @param args - The get_fair_value parameters
   * @returns A JSON string with fair value, pool price, gap in bps, NAV, and related metadata
   */
  @CreateAction({
    name: "get_fair_value",
    description: `This tool fetches the 24/7 fair-value record for a Coinbase tokenized stock on Base from NAVigator.

It returns fair price and source (Hyperliquid HIP-3 perp × share multiplier), Aerodrome pool price, gap in bps, issuer NAV, upcoming corporate action, and partner checks. Pool fields are null for names with fair value only (no Aerodrome pool).

It takes:
- symbol: Token symbol (NVDAc), plain ticker (NVDA, $NVDA), or token address (required)

Important notes:
- Read-only. It does not execute a swap, hold funds, or require a wallet or API key.
- This is the pool mid / fair-value record, not an executable quote at a size. Before a swap, use check_swap.
- Not investment advice. Not available to US persons (HTTP 451).
- If the free tier is exhausted the API returns HTTP 402; retry later. This tool does not pay.`,
    schema: GetFairValueSchema,
  })
  async getFairValue(args: z.infer<typeof GetFairValueSchema>): Promise<string> {
    try {
      const url = `${NAVIGATOR_BASE_URL}/api/fair/${encodeURIComponent(args.symbol)}`;
      return await fetchNavigatorJson(url);
    } catch (error) {
      return `Error fetching fair value for ${args.symbol}: ${error instanceof Error ? error.message : String(error)}`;
    }
  }

  /**
   * Checks if the NAVigator action provider supports the given network.
   * NAVigator is a keyless HTTP API, so this always returns true. Underlying
   * tokenized-stock pools are on Base.
   *
   * @returns True, as NAVigator actions are available regardless of wallet network
   */
  supportsNetwork(): boolean {
    return true;
  }
}

/**
 * Creates a new instance of the NAVigator action provider.
 *
 * @returns A new NavigatorActionProvider instance
 */
export const navigatorActionProvider = () => new NavigatorActionProvider();
