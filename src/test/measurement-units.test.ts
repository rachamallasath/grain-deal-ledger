import { describe, expect, it } from "vitest";
import { fromStoredQuantity, toStoredQuantity, isWeightUnit, unitInfo } from "@/lib/measurement-units";
import { amountForWeight } from "@/lib/calc";

describe("commodity measuring units", () => {
  it("converts quintals and metric tons to kilograms without changing weight", () => {
    expect(toStoredQuantity(12.5, "quintal")).toBe(1250);
    expect(toStoredQuantity(1.25, "mt")).toBe(1250);
    expect(fromStoredQuantity(1250, "mt")).toBe(1.25);
    expect(fromStoredQuantity(1250, "kg")).toBe(1250);
  });
  it("does not convert length, area, volume, pieces or custom quantities into kilograms", () => {
    for (const unit of ["metre", "square_metre", "cubic_metre", "litre", "piece", "bag", "board foot"]) {
      expect(isWeightUnit(unit)).toBe(false);
      expect(toStoredQuantity(12.5, unit)).toBe(12.5);
    }
    expect(unitInfo("board foot").singular).toBe("board foot");
  });
  it("uses the correct rate divisor for kilogram, quintal and metric ton", () => {
    expect(amountForWeight(1250, 20, "kg")).toBe(25000);
    expect(amountForWeight(1250, 2000, "quintal")).toBe(25000);
    expect(amountForWeight(1250, 20000, "mt")).toBe(25000);
  });
});