<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules
- Pages gate on sign-in through `AppShell` and read data with `useQuery` inside a body component rendered as its child, not in route loaders: row-level security needs the browser session, which SSR loaders do not have.
- Query definitions live in `src/lib/db.ts` (`q.*`); after any write call `queryClient.invalidateQueries()` because one change moves deal, party, ledger and cash figures together.
- Money and weight rules live in the database (views + posting triggers); the UI only displays view columns and never recomputes profit or balances, so numbers cannot drift from the ledger.
- Async handlers must not `return toast.x()`: `noImplicitReturns` is on; call the toast, then `return;`.
- A remixed backend lacks the signup trigger on `auth.users` and the starting rows (commodities, system accounts, expense categories); `drizzle/migrations/0000_*` restores them.
- A payment made by one party to another on our behalf is a `party_settlements` row posted through `create_settlement` (no cash account); when it links two different deals it posts one entry per deal through the `SETTLE` clearing account so each deal ledger shows only its own side.
- `psql` in the sandbox cannot execute the posting functions; rollback-only checks in `db/tests` that call them must run through a signed-in session or the SQL data tool.
- Commodity parameters (`commodity_parameters`) and expense categories are removed by deleting when unused and by setting `active = false` when records reference them, so past deals and expenses keep their values.
- Multi-deal other-party payments use `create_settlement_batch` with allocations for both sides; it pairs them atomically through `create_settlement` to prevent partial posting. Truck settlements identify the transporter and truck, and database views include net posted settlements in freight/deal dues; cancellation excludes them and reverses their ledger entries.
- `src/lib/settlement-allocations.ts` validates client allocation amounts and provides party-specific deal/truck choices; database posting remains authoritative for membership and truck unpaid-freight limits.
- Split-payment segments appear individually in Direct settlements; "Cancel allocation" reverses only that segment, explicitly preserving the others so existing per-settlement cancellation semantics stay clear.
- Payment allocation lists share `DealSummaryToggle` for compact inline deal context; purchase/sale totals are read from `deal_summary` and opening details never changes allocation amounts.
- Commodity `quantity_unit` is a default snapshotted on each deal; existing deals keep their unit so Settings changes cannot reinterpret posted amounts. Only kg/quintal/mt use canonical kilogram fields and conversion; all other units use `supplier_quantity`/`buyer_quantity` and per-unit prices, with database views and posting sharing `deal_trade_amount`.
- Standard and custom measuring-unit metadata lives in `src/lib/measurement-units.ts`; parameter unit suggestions are not an allow-list. Reports group quantities by unit and never sum unlike units into one total.
