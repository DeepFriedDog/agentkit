import { z } from "zod";
import { navigatorActionProvider } from "./navigatorActionProvider";
import { NAVIGATOR_BASE_URL } from "./constants";
import { CheckSwapSchema, GetFairValueSchema } from "./schemas";

describe("NavigatorActionProvider", () => {
  const fetchMock = jest.fn();
  global.fetch = fetchMock;

  const provider = navigatorActionProvider();

  const mockOkResponse = (body: unknown) => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: jest.fn().mockResolvedValue(body),
    });
  };

  const mockHttpResponse = (status: number, body?: unknown) => {
    fetchMock.mockResolvedValue({
      ok: false,
      status,
      json: jest.fn().mockResolvedValue(body ?? {}),
    });
  };

  beforeEach(() => {
    jest.resetAllMocks();
  });

  describe("checkSwap", () => {
    const baseArgs = {
      token: "NVDAc",
      side: "buy" as const,
      sizeUsd: 1000,
      expectedPrice: null,
      maxSlippageBps: null,
      okBps: null,
      warnBps: null,
    };

    it("should return an ok verdict when the API call is successful", async () => {
      const mockResponse = {
        verdict: "ok",
        reasons: [
          {
            code: "PRICE_VS_FAIR",
            level: "info",
            text: "Executable buy price at this size is 12.0 bps better than fair value",
          },
        ],
        symbol: "NVDAc",
        side: "buy",
        sizeUsd: 1000,
        fairValue: { price: 157.4, source: "HL_ORACLE" },
        executable: {
          avgPx: 157.21,
          costVsFairBps: -12,
          priceImpactBps: 3.2,
          canFill: true,
        },
        suggestedLimitPrice: 158.19,
      };
      mockOkResponse(mockResponse);

      const result = await provider.checkSwap(baseArgs);
      expect(JSON.parse(result)).toEqual(mockResponse);
      expect(fetchMock).toHaveBeenCalledWith(
        `${NAVIGATOR_BASE_URL}/api/guard?token=NVDAc&side=buy&sizeUsd=1000`,
      );
    });

    it("should return a warn verdict when the executable price is worse than the ok band", async () => {
      const mockResponse = {
        verdict: "warn",
        reasons: [
          {
            code: "PRICE_VS_FAIR",
            level: "warn",
            text: "Executable buy price at this size is 80.0 bps worse than fair value",
          },
        ],
        symbol: "AAPLc",
        fairValue: { price: 220.1, source: "HL_MID" },
        executable: { avgPx: 221.86, costVsFairBps: 80, canFill: true },
      };
      mockOkResponse(mockResponse);

      const result = await provider.checkSwap({ ...baseArgs, token: "AAPLc" });
      expect(JSON.parse(result).verdict).toBe("warn");
    });

    it("should return a block verdict when the swap should not proceed", async () => {
      const mockResponse = {
        verdict: "block",
        reasons: [
          {
            code: "PRICE_VS_FAIR",
            level: "block",
            text: "Executable buy price at this size is 200.0 bps worse than fair value",
          },
        ],
        symbol: "TSLAc",
        fairValue: { price: 250, source: "HL_MID" },
        executable: { avgPx: 255, costVsFairBps: 200, canFill: true },
      };
      mockOkResponse(mockResponse);

      const result = await provider.checkSwap({ ...baseArgs, token: "TSLAc", side: "sell" });
      expect(JSON.parse(result).verdict).toBe("block");
      expect(fetchMock).toHaveBeenCalledWith(
        `${NAVIGATOR_BASE_URL}/api/guard?token=TSLAc&side=sell&sizeUsd=1000`,
      );
    });

    it("should default side to buy and sizeUsd to 1000 when they are null", async () => {
      mockOkResponse({ verdict: "ok" });

      await provider.checkSwap({
        token: "NVDAc",
        side: null,
        sizeUsd: null,
        expectedPrice: null,
        maxSlippageBps: null,
        okBps: null,
        warnBps: null,
      });

      expect(fetchMock).toHaveBeenCalledWith(
        `${NAVIGATOR_BASE_URL}/api/guard?token=NVDAc&side=buy&sizeUsd=1000`,
      );
    });

    it("should include optional query params when provided", async () => {
      mockOkResponse({ verdict: "ok" });

      await provider.checkSwap({
        token: "NVDAc",
        side: "buy",
        sizeUsd: 2500,
        expectedPrice: 157.5,
        maxSlippageBps: 25,
        okBps: 40,
        warnBps: 120,
      });

      const calledUrl = fetchMock.mock.calls[0][0] as string;
      expect(calledUrl).toContain("token=NVDAc");
      expect(calledUrl).toContain("side=buy");
      expect(calledUrl).toContain("sizeUsd=2500");
      expect(calledUrl).toContain("expectedPrice=157.5");
      expect(calledUrl).toContain("maxSlippageBps=25");
      expect(calledUrl).toContain("okBps=40");
      expect(calledUrl).toContain("warnBps=120");
    });

    it("should handle HTTP 451 geo-block", async () => {
      mockHttpResponse(451, { error: "Not available to US persons" });

      const result = await provider.checkSwap(baseArgs);
      expect(result).toContain("Error checking swap for NVDAc");
      expect(result).toContain("Not available to US persons");
    });

    it("should handle HTTP 402 free-tier rate limit", async () => {
      mockHttpResponse(402);

      const result = await provider.checkSwap(baseArgs);
      expect(result).toContain("Error checking swap for NVDAc");
      expect(result).toContain("HTTP 402");
    });

    it("should handle API errors gracefully", async () => {
      mockHttpResponse(404, { error: "unknown token NVDAc" });

      const result = await provider.checkSwap(baseArgs);
      expect(result).toContain("Error checking swap for NVDAc");
      expect(result).toContain("404");
      expect(result).toContain("unknown token NVDAc");
    });

    it("should handle network errors", async () => {
      fetchMock.mockRejectedValue(new Error("Network error"));

      const result = await provider.checkSwap(baseArgs);
      expect(result).toContain("Error checking swap for NVDAc");
      expect(result).toContain("Network error");
    });
  });

  describe("getFairValue", () => {
    it("should return fair value when the API call is successful", async () => {
      const mockResponse = {
        symbol: "NVDAc",
        fair: 157.4046,
        fairSource: "HL_ORACLE",
        poolPrice: 157.3592,
        gapBps: -2.88,
        verdict: "pool below fair (cheap to buy)",
        nav: { price: 156.94, source: "chainlink", fresh: true },
      };
      mockOkResponse(mockResponse);

      const result = await provider.getFairValue({ symbol: "NVDAc" });
      expect(JSON.parse(result)).toEqual(mockResponse);
      expect(fetchMock).toHaveBeenCalledWith(`${NAVIGATOR_BASE_URL}/api/fair/NVDAc`);
    });

    it("should encode symbols in the request path", async () => {
      mockOkResponse({ symbol: "NVDAc" });

      await provider.getFairValue({ symbol: "$NVDA" });
      expect(fetchMock).toHaveBeenCalledWith(
        `${NAVIGATOR_BASE_URL}/api/fair/${encodeURIComponent("$NVDA")}`,
      );
    });

    it("should handle HTTP 451 geo-block", async () => {
      mockHttpResponse(451);

      const result = await provider.getFairValue({ symbol: "NVDAc" });
      expect(result).toContain("Error fetching fair value for NVDAc");
      expect(result).toContain("HTTP 451");
    });

    it("should handle API errors gracefully", async () => {
      mockHttpResponse(500);

      const result = await provider.getFairValue({ symbol: "NVDAc" });
      expect(result).toContain("Error fetching fair value for NVDAc");
      expect(result).toContain("500");
    });

    it("should handle network errors", async () => {
      fetchMock.mockRejectedValue(new Error("timeout"));

      const result = await provider.getFairValue({ symbol: "NVDAc" });
      expect(result).toContain("Error fetching fair value for NVDAc");
      expect(result).toContain("timeout");
    });
  });

  describe("supportsNetwork", () => {
    it("should always return true as the API is network-agnostic", () => {
      expect(provider.supportsNetwork()).toBe(true);
    });
  });

  describe("JSON schema", () => {
    it("should convert CheckSwapSchema and GetFairValueSchema to JSON Schema without throwing", () => {
      expect(() => z.toJSONSchema(CheckSwapSchema)).not.toThrow();
      expect(() => z.toJSONSchema(GetFairValueSchema)).not.toThrow();

      const checkSwapSchema = z.toJSONSchema(CheckSwapSchema);
      const fairValueSchema = z.toJSONSchema(GetFairValueSchema);

      expect(checkSwapSchema).toEqual(
        expect.objectContaining({
          type: "object",
          properties: expect.objectContaining({
            token: expect.any(Object),
            side: expect.any(Object),
            sizeUsd: expect.any(Object),
          }),
        }),
      );
      expect(fairValueSchema).toEqual(
        expect.objectContaining({
          type: "object",
          properties: expect.objectContaining({
            symbol: expect.any(Object),
          }),
        }),
      );
    });
  });
});
