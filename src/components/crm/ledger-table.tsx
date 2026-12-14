import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fmtDate, inr, labelize } from "@/lib/format";
import { Empty } from "./ui-bits";

export type LedgerRow = {
  id: string | null; entry_date: string | null; entry_no: string | null; description: string | null;
  reference?: string | null; debit: number | null; credit: number | null; party_name?: string | null;
  deal_no?: string | null; payment_mode?: string | null; is_reversal?: boolean | null;
};

/** Running balance = opening + debits − credits. Positive means the party owes us. */
export function runningBalances(rows: { debit: number | null; credit: number | null }[], opening = 0): number[] {
  let bal = opening;
  return rows.map((r) => (bal = Math.round((bal + Number(r.debit ?? 0) - Number(r.credit ?? 0)) * 100) / 100));
}
export function balanceText(b: number): string {
  if (Math.abs(b) < 0.005) return inr(0);
  return `${inr(Math.abs(b))} ${b > 0 ? "Dr" : "Cr"}`;
}

export function LedgerTable({ rows, opening, showParty, showDeal, running }: {
  rows: LedgerRow[]; opening?: number; showParty?: boolean; showDeal?: boolean; running?: boolean;
}) {
  if (rows.length === 0 && !opening) return <Empty>No ledger entries yet.</Empty>;
  const bals = runningBalances(rows, opening ?? 0);
  const dr = rows.reduce((s, r) => s + Number(r.debit ?? 0), 0);
  const cr = rows.reduce((s, r) => s + Number(r.credit ?? 0), 0);
  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader><TableRow>
          <TableHead>Date</TableHead><TableHead>Entry</TableHead>{showParty && <TableHead>Party</TableHead>}{showDeal && <TableHead>Deal</TableHead>}
          <TableHead>Particulars</TableHead><TableHead className="text-right">Debit</TableHead><TableHead className="text-right">Credit</TableHead>
          {running && <TableHead className="text-right">Balance</TableHead>}
        </TableRow></TableHeader>
        <TableBody>
          {running && opening !== undefined && (
            <TableRow><TableCell colSpan={3 + (showParty ? 1 : 0) + (showDeal ? 1 : 0)} className="text-muted-foreground">Opening balance</TableCell>
              <TableCell /><TableCell /><TableCell className="text-right tabular-nums">{balanceText(opening)}</TableCell></TableRow>
          )}
          {rows.map((r, i) => (
            <TableRow key={r.id ?? i} className={r.is_reversal ? "text-muted-foreground" : undefined}>
              <TableCell className="whitespace-nowrap">{fmtDate(r.entry_date)}</TableCell>
              <TableCell className="whitespace-nowrap text-xs">{r.entry_no}</TableCell>
              {showParty && <TableCell>{r.party_name ?? "—"}</TableCell>}
              {showDeal && <TableCell className="whitespace-nowrap text-xs">{r.deal_no ?? "—"}</TableCell>}
              <TableCell>{r.description}{r.reference ? <span className="text-xs text-muted-foreground"> · {r.reference}</span> : null}
                {r.payment_mode ? <span className="text-xs text-muted-foreground"> · {labelize(r.payment_mode)}</span> : null}</TableCell>
              <TableCell className="text-right tabular-nums">{Number(r.debit ?? 0) ? inr(r.debit) : ""}</TableCell>
              <TableCell className="text-right tabular-nums">{Number(r.credit ?? 0) ? inr(r.credit) : ""}</TableCell>
              {running && <TableCell className="text-right tabular-nums">{balanceText(bals[i] ?? 0)}</TableCell>}
            </TableRow>
          ))}
          <TableRow className="font-semibold">
            <TableCell colSpan={3 + (showParty ? 1 : 0) + (showDeal ? 1 : 0)}>Total</TableCell>
            <TableCell className="text-right tabular-nums">{inr(dr)}</TableCell><TableCell className="text-right tabular-nums">{inr(cr)}</TableCell>
            {running && <TableCell className="text-right tabular-nums">{balanceText(bals[bals.length - 1] ?? opening ?? 0)}</TableCell>}
          </TableRow>
        </TableBody>
      </Table>
    </div>
  );
}
