import { today } from "./format";

export type Period = "today" | "week" | "month" | "fy" | "all" | "custom";
function iso(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function periodRange(p: Period, from?: string, to?: string): { from: string | null; to: string | null } {
  const now = new Date();
  if (p === "today") return { from: today(), to: today() };
  if (p === "week") { const d = new Date(now); const day = (d.getDay() + 6) % 7; d.setDate(d.getDate() - day); return { from: iso(d), to: today() }; }
  if (p === "month") return { from: iso(new Date(now.getFullYear(), now.getMonth(), 1)), to: today() };
  if (p === "fy") { const y = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1; return { from: `${y}-04-01`, to: `${y + 1}-03-31` }; }
  if (p === "custom") return { from: from || null, to: to || null };
  return { from: null, to: null };
}
export function inRange(date: string | null | undefined, r: { from: string | null; to: string | null }) {
  if (!date) return !r.from && !r.to;
  const d = date.slice(0, 10);
  return (!r.from || d >= r.from) && (!r.to || d <= r.to);
}
