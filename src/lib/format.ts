const inrFmt = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 2 });
const numFmt = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 });

export function inr(v: number | string | null | undefined): string {
  return inrFmt.format(Number(v ?? 0));
}
export function num(v: number | string | null | undefined, digits = 3): string {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: digits }).format(Number(v ?? 0));
}
export function kg(v: number | string | null | undefined): string {
  return `${numFmt.format(Number(v ?? 0))} kg`;
}
export function qtl(kgValue: number | string | null | undefined): string {
  return `${num(Number(kgValue ?? 0) / 100)} Qtl`;
}
export function mt(kgValue: number | string | null | undefined): string {
  return `${num(Number(kgValue ?? 0) / 1000)} MT`;
}
/** DD-MM-YYYY */
export function fmtDate(v: string | null | undefined): string {
  if (!v) return "—";
  const [y, m, d] = v.slice(0, 10).split("-");
  return `${d}-${m}-${y}`;
}
export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function labelize(v: string | null | undefined): string {
  if (!v) return "—";
  return v.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
