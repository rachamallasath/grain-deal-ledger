import { describe, expect, it } from "vitest";
import { missingRequired, paramKey, type ParamDef } from "@/lib/parameters";

const defs: ParamDef[] = [
  { id: "m", name: "Moisture", unit: "%", required: true, active: true },
  { id: "s", name: "Grain size", unit: "mm", required: false, active: true },
  { id: "x", name: "Old one", unit: null, required: true, active: false },
];

describe("commodity parameters", () => {
  it("asks for compulsory parameters on both sides", () => {
    expect(missingRequired(defs, { [paramKey("supplier", "m")]: "14" })).toEqual(["Moisture (buyer)"]);
  });
  it("lets optional and removed parameters stay empty", () => {
    expect(missingRequired(defs, { [paramKey("supplier", "m")]: "14", [paramKey("buyer", "m")]: " 13 " })).toEqual([]);
  });
  it("treats blank text as not filled", () => {
    expect(missingRequired(defs, { [paramKey("supplier", "m")]: "  ", [paramKey("buyer", "m")]: "13" })).toEqual(["Moisture (seller)"]);
  });
});
