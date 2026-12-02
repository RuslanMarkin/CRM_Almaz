import { describe, expect, it, vi } from "vitest";
import { contractPrintPreviewSchema, parsePositiveIntId } from "./httpValidation";
import { BoundedTtlCache } from "./ttlCache";

describe("parsePositiveIntId", () => {
  it("accepts positive decimal integers", () => {
    expect(parsePositiveIntId("1")).toBe(1);
    expect(parsePositiveIntId("42")).toBe(42);
    expect(parsePositiveIntId("999999")).toBe(999999);
  });

  it("rejects zero, negative numbers, decimals, and trailing garbage", () => {
    expect(parsePositiveIntId(undefined)).toBeNull();
    expect(parsePositiveIntId("")).toBeNull();
    expect(parsePositiveIntId("0")).toBeNull();
    expect(parsePositiveIntId("-5")).toBeNull();
    expect(parsePositiveIntId("1.5")).toBeNull();
    expect(parsePositiveIntId("12abc")).toBeNull();
    expect(parsePositiveIntId(" 12 ")).toBeNull();
    expect(parsePositiveIntId("1e2")).toBeNull();
  });
});

describe("contractPrintPreviewSchema", () => {
  it("accepts valid contract and nullable counterparty draft payloads", () => {
    const parsed = contractPrintPreviewSchema.safeParse({
      contract: {
        number: "Д-10",
        contractKind: "sale",
        amount: "150000.00",
        currency: "RUB",
        startDate: "2026-06-01",
      },
      counterparty: null,
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects non-object root payloads or invalid contract fields", () => {
    expect(contractPrintPreviewSchema.safeParse(["unexpected"]).success).toBe(false);
    expect(contractPrintPreviewSchema.safeParse({ contract: "invalid" }).success).toBe(false);
    expect(contractPrintPreviewSchema.safeParse({ unknownRootKey: true }).success).toBe(false);
  });
});

describe("BoundedTtlCache", () => {
  it("evicts expired and oldest entries when reaching max capacity", () => {
    vi.useFakeTimers();
    try {
      const cache = new BoundedTtlCache<string>(2);
      cache.set("a", "first", 1000);
      cache.set("b", "second", 5000);

      vi.advanceTimersByTime(1500);
      cache.set("c", "third", 5000);

      expect(cache.get("a")).toEqual({ hit: false });
      expect(cache.get("b")).toEqual({ hit: true, value: "second" });
      expect(cache.get("c")).toEqual({ hit: true, value: "third" });

      cache.set("d", "fourth", 5000);
      expect(cache.get("b")).toEqual({ hit: false });
      expect(cache.get("c")).toEqual({ hit: true, value: "third" });
      expect(cache.get("d")).toEqual({ hit: true, value: "fourth" });
    } finally {
      vi.useRealTimers();
    }
  });
});
