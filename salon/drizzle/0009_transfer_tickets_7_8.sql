-- One-off, asked by the owner: on 2 December 2026 Majda (#7) and her mother (#8) paid 400 MAD each by bank transfer.
-- Transfers were not switched on yet, so the cashier entered them as cash. Every row is named by its id.
UPDATE payments SET method = 'transfer'
  WHERE (id = 'f5c86826-70ae-4715-8488-00e2cca92f6e' AND ticket_id = 7 OR id = '4a16413e-52d0-417d-9551-bf92edcd5ee2' AND ticket_id = 8)
    AND method = 'cash' AND amount_cents = 40000 AND currency IS NULL;
--> statement-breakpoint
-- The drawer of that day was closed expecting those 800 MAD in cash: it expected 1 200 and 400 were counted.
-- With the two transfers out of the cash, it should have held 400, which is what was counted.
UPDATE cash_sessions SET expected_cents = 40000
  WHERE id = 'efdbaa92-0aa7-4a6b-9250-4432cc1bbd49' AND expected_cents = 120000 AND counted_cents = 40000 AND closed_at IS NOT NULL
    AND (SELECT COUNT(*) FROM payments WHERE id IN ('f5c86826-70ae-4715-8488-00e2cca92f6e', '4a16413e-52d0-417d-9551-bf92edcd5ee2') AND method = 'transfer') = 2;
--> statement-breakpoint
INSERT INTO audit_log (id, staff_id, action, entity, entity_id, data)
  SELECT UUID(), NULL, 'ticket.corrected', 'ticket', CAST(ticket_id AS CHAR), JSON_OBJECT('note', 'Payment corrected at the owner''s request: bank transfer, not cash')
  FROM payments p WHERE p.id IN ('f5c86826-70ae-4715-8488-00e2cca92f6e', '4a16413e-52d0-417d-9551-bf92edcd5ee2') AND p.method = 'transfer'
    AND NOT EXISTS (SELECT 1 FROM audit_log a WHERE a.action = 'ticket.corrected' AND a.entity = 'ticket' AND a.entity_id = CAST(p.ticket_id AS CHAR));
