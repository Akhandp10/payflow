-- Checks the data after a load test. Every "problems" number must be 0.
WITH ledger AS (
    SELECT t.id, t.type, t.reference_id,
           sum(CASE e.direction WHEN 'DEBIT' THEN e.amount ELSE -e.amount END) AS difference
    FROM ledger_transactions t LEFT JOIN ledger_entries e ON e.transaction_id = t.id
    GROUP BY t.id
), paid AS (
    SELECT * FROM payments WHERE status = 'SUCCEEDED'
)
SELECT 'ledger transactions that do not balance' AS check, count(*) AS problems
FROM ledger WHERE difference IS DISTINCT FROM 0
UNION ALL
SELECT 'orders paid more than once', count(*)
FROM (SELECT order_id FROM paid GROUP BY order_id HAVING count(*) > 1) d
UNION ALL
SELECT 'payments without exactly one ledger transaction', count(*)
FROM paid p WHERE (SELECT count(*) FROM ledger l WHERE l.type = 'PAYMENT' AND l.reference_id = p.id) <> 1
UNION ALL
SELECT 'number of events differs from number of payments',
       abs((SELECT count(*) FROM outbox_events WHERE type = 'payment.succeeded') - (SELECT count(*) FROM paid))
UNION ALL
SELECT 'orders whose status does not match their payment', count(*)
FROM orders o WHERE (o.status = 'PAID') <> EXISTS (SELECT 1 FROM paid p WHERE p.order_id = o.id)
UNION ALL
SELECT 'payments the bank does not agree with', count(*)
FROM paid p LEFT JOIN fake_bank.operations b ON b.reference = p.id AND b.result = 'APPROVED' AND b.amount = p.amount
WHERE b.reference IS NULL
UNION ALL
SELECT 'charges at the bank without a payment here', count(*)
FROM fake_bank.operations b
WHERE b.type = 'CHARGE' AND b.result = 'APPROVED' AND NOT EXISTS (SELECT 1 FROM paid p WHERE p.id = b.reference)
UNION ALL
SELECT 'merchant balances that differ from their payments', count(*)
FROM merchants m
WHERE (SELECT coalesce(sum(amount - fee), 0) FROM paid p WHERE p.merchant_id = m.id) <>
      (SELECT coalesce(sum(CASE e.direction WHEN 'CREDIT' THEN e.amount ELSE -e.amount END), 0)
       FROM ledger_entries e JOIN accounts a ON a.id = e.account_id WHERE a.merchant_id = m.id);
