Accounting scenario test: run the DO block in scenario.sql via SQL. Every assertion must pass; the final exception begins `RESULT: PASS` and intentionally rolls back all test rows.

Covered values: PARTIAL purchase=484000, sales=248750, profit=-270550; FULL sales=546250, profit=26950, shortage=150 kg, shortage=0.682%, profit/quintal=123.34; EDITED sales=545000, profit=25700. It also checks one live payment entry, changing an allocation from 100000 to 60000, a 100 credit adjustment and its reversal, payment cancellation with reversal, and a zero live trial-balance difference.

Freight responsibility test: run the DO block in expense_responsibility.sql via SQL. Its final `RESULT: PASS` exception also rolls back every test row. It checks a 100/quintal charge on 900 kg unloaded = 900, an 800 kg override = 800, seller recovery=1500 and supplier balance=58500, buyer recovery=1300 and buyer balance=88300, our-only profit=25900 before the override and 26000 after it, transporter due=2800 after the override, and balanced live journal entries.

- `party_settlements.sql` — direct settlements (cross-deal and same-deal), master balances, deal ledgers, cancel by reversal, between-party dues, sample removal. Ends with an exception on purpose so nothing is kept; `RESULT: PASS` in the error text means success.
