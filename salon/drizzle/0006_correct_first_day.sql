-- One-off corrections asked by the owner for the opening day, 1 December 2026. Every row is named by its id.
-- 1. Alana's ticket (#4, 800 MAD) was paid with a 100 EUR note and 300 MAD were given back: the notes were
--    counted at 11,00 MAD. It had been entered as plain cash before foreign currencies existed in the app.
UPDATE payments SET currency = 'EUR', foreign_cents = 10000, rate_cents = 1100, change_cents = 30000
  WHERE id = '195867b2-fa17-44c0-8285-a99d3969b390' AND ticket_id = 4 AND method = 'cash' AND amount_cents = 80000 AND currency IS NULL;
--> statement-breakpoint
INSERT INTO audit_log (id, staff_id, action, entity, entity_id, data)
  SELECT UUID(), NULL, 'ticket.corrected', 'ticket', '4', JSON_OBJECT('note', 'Payment corrected at the owner''s request: 100 EUR received, 300 MAD given back')
  FROM payments WHERE id = '195867b2-fa17-44c0-8285-a99d3969b390' AND currency = 'EUR'
  AND NOT EXISTS (SELECT 1 FROM audit_log WHERE action = 'ticket.corrected' AND entity_id = '4');
--> statement-breakpoint
-- 2. The two trial tickets cancelled by Meryem ("test only") are removed, with their lines, payments and log entries.
DELETE FROM payments WHERE ticket_id IN (SELECT id FROM tickets WHERE id IN (1, 2) AND status = 'void' AND day = '2026-12-01');
--> statement-breakpoint
DELETE FROM ticket_lines WHERE ticket_id IN (SELECT id FROM tickets WHERE id IN (1, 2) AND status = 'void' AND day = '2026-12-01');
--> statement-breakpoint
DELETE FROM audit_log WHERE entity = 'ticket' AND entity_id IN ('1', '2') AND action IN ('ticket.void', 'ticket.discount')
  AND NOT EXISTS (SELECT 1 FROM tickets WHERE id IN (1, 2) AND status = 'paid');
--> statement-breakpoint
DELETE FROM tickets WHERE id IN (1, 2) AND status = 'void' AND day = '2026-12-01';
--> statement-breakpoint
-- 3. The "Youssef" withdrawal and deposit of 300 MAD (they cancel each other) are removed from the drawer.
DELETE FROM cash_movements WHERE id IN ('4acbd045-c25c-48e6-bc9a-ca7b538552e0', '533986ca-3e13-4cbe-a036-43cdbeb30288') AND reason = 'Youssef';
