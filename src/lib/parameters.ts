export type ParamDef = { id: string; name: string; unit: string | null; required: boolean; active: boolean };
export type ParamSide = "supplier" | "buyer";
export const paramKey = (side: ParamSide, id: string) => `${side}:${id}`;

/** Names of compulsory, in-use parameters that have no agreed value on either side. */
export function missingRequired(defs: ParamDef[], values: Record<string, string>): string[] {
  const out: string[] = [];
  for (const d of defs) {
    if (!d.active || !d.required) continue;
    for (const side of ["supplier", "buyer"] as const) {
      if (!(values[paramKey(side, d.id)] ?? "").trim()) out.push(`${d.name} (${side === "supplier" ? "seller" : "buyer"})`);
    }
  }
  return out;
}
