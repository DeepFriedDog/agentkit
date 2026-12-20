import { z } from "zod";

/**
 * Input schema for the NAVigator check_swap action.
 */
export const CheckSwapSchema = z
  .object({
    token: z
      .string()
      .describe(
        "Token symbol (e.g. NVDAc), plain ticker (NVDA, $NVDA), or token contract address on Base",
      ),
    side: z
      .enum(["buy", "sell"])
      .nullable()
      .transform(val => val ?? "buy")
      .describe(
        "buy = spend USDC to receive the token; sell = sell the token for USDC (default: buy)",
      ),
    sizeUsd: z
      .number()
      .nullable()
      .transform(val => val ?? 1000)
      .describe("Swap size in USD (default 1000, max 100000)"),
    expectedPrice: z.number().nullable().describe("Optional expected price per token in USDC"),
    maxSlippageBps: z
      .number()
      .nullable()
      .describe(
        "Optional slippage tolerance in bps versus expectedPrice, or the ok band versus fair",
      ),
    okBps: z.number().nullable().describe("ok threshold in bps worse than fair value (default 50)"),
    warnBps: z
      .number()
      .nullable()
      .describe("warn threshold in bps worse than fair value; above it is block (default 150)"),
  })
  .strict();

/**
 * Input schema for the NAVigator get_fair_value action.
 */
export const GetFairValueSchema = z
  .object({
    symbol: z
      .string()
      .describe(
        "Token symbol (e.g. NVDAc), plain ticker (NVDA, $NVDA), or token contract address on Base",
      ),
  })
  .strict();
