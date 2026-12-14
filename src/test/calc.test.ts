import { describe, expect, it } from "vitest";
import { adjustmentProfitEffect, amountForWeight, dealProfit, equivalentRates, gstSplit, truckShortage } from "@/lib/calc";

describe("grain trade calculations", () => {
  it("converts ₹/MT and ₹/Quintal through kg", () => {
    expect(equivalentRates(25000, "mt").perQuintal).toBe(2500);
    expect(equivalentRates(2200, "quintal").perMt).toBe(22000);
  });
  it("purchase amount uses supplier kg / 100 × ₹/Qtl", () => {
    expect(amountForWeight(22000, 2200, "quintal")).toBe(484000);
  });
  it("sales amount with a per-MT rate uses buyer kg", () => {
    expect(amountForWeight(21850, 25000, "mt")).toBe(546250);
  });
  it("shortage per truck", () => {
    expect(truckShortage(10000, 9950)).toEqual({ shortageKg: 50, shortageQtl: 0.5, shortagePct: 0.5 });
    expect(truckShortage(12000, null)).toBeNull();
  });
  it("net deal profit", () => {
    expect(dealProfit({ sales: 546250, purchase: 484000, loading: 1500, unloading: 800, transport: 33000, other: 0 })).toBe(26950);
  });
  it("debit adjustments add to profit and credit adjustments reduce it", () => {
    expect(adjustmentProfitEffect("debit", 3500)).toBe(3500);
    expect(adjustmentProfitEffect("credit", 3500)).toBe(-3500);
  });
  it("GST exclusive and inclusive", () => {
    expect(gstSplit(1000, true, 5, false)).toEqual({ taxable: 1000, tax: 50 });
    expect(gstSplit(1050, true, 5, true)).toEqual({ taxable: 1000, tax: 50 });
    expect(gstSplit(1000, false, 5, false)).toEqual({ taxable: 1000, tax: 0 });
  });
});
