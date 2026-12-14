Accounting scenario test: run the DO block in scenario.sql via SQL. Every assertion must pass; the final exception begins `RESULT: PASS` and intentionally rolls back all test rows.

Covered values: PARTIAL purchase=484000, sales=248750, profit=-270550; FULL sales=546250, profit=26950, shortage=150 kg, shortage=0.682%, profit/quintal=123.34; EDITED sales=545000, profit=25700. It also checks one live payment entry, changing an allocation from 100000 to 60000, a 100 credit adjustment and its reversal, payment cancellation with reversal, and a zero live trial-balance difference.
