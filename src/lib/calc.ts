export type RateUnit = "quintal" | "mt" | "kg";

/** 1 Quintal = 100 kg, 1 Metric Ton = 1000 kg. All weights are kg internally. */
export function ratePerKg(rate: number, unit: RateUnit): number {
  return rate / (unit === "quintal" ? 100 : unit === "mt" ? 1000 : 1);
}
export function equivalentRates(rate: number, unit: RateUnit) {
  const perKg = ratePerKg(rate, unit);
  return { perKg, perQuintal: perKg * 100, perMt: perKg * 1000 };
}
export function round2(v: number): number {
  return Math.round((v + Number.EPSILON) * 100) / 100;
}
export function amountForWeight(weightKg: number, rate: number, unit: RateUnit): number {
  return round2(weightKg * ratePerKg(rate, unit));
}
export function truckShortage(supplierKg: number, buyerKg: number | null) {
  if (buyerKg == null) return null;
  const shortageKg = supplierKg - buyerKg;
  return {
    shortageKg,
    shortageQtl: shortageKg / 100,
    shortagePct: supplierKg > 0 ? Math.round((shortageKg / supplierKg) * 100 * 1000) / 1000 : 0,
  };
}
/** Mirrors public.gst_split in the database. */
export function gstSplit(amount: number, applicable: boolean, pct: number, inclusive: boolean) {
  if (!applicable || pct === 0) return { taxable: round2(amount), tax: 0 };
  if (inclusive) {
    const taxable = round2(amount / (1 + pct / 100));
    return { taxable, tax: round2(round2(amount) - taxable) };
  }
  return { taxable: round2(amount), tax: round2((amount * pct) / 100) };
}
export function dealProfit(i: {
  sales: number; purchase: number; loading: number; unloading: number; transport: number; other: number;
}) {
  return round2(i.sales - i.purchase - i.loading - i.unloading - i.transport - i.other);
}

/** Other adjustment: debiting the party adds to deal profit (they owe more / we owe less); crediting the party reduces it. */
export function adjustmentProfitEffect(treatment: "debit" | "credit", amount: number): number {
  return treatment === "debit" ? amount : -amount;
}
