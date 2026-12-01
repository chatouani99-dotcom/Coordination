-- One-off, asked by the owner: after the trial tickets #1 and #2 were removed, the two real tickets of the opening
-- day (#3 Diana, #4 Alana) become #1 and #2. Nothing happens unless these are the only two tickets in the table.
-- The rows are copied under their new number, everything that points at them is moved, then the old rows go.
INSERT INTO tickets (id, day, cashier_id, client_id, client_name, subtotal_cents, discount_cents, total_cents, status, voided_by,
    void_reason, discount_approved_by, appointment_id, cash_session_id, points_earned, client_key, created_at)
  SELECT t.id - 2, t.day, t.cashier_id, t.client_id, t.client_name, t.subtotal_cents, t.discount_cents, t.total_cents, t.status, t.voided_by,
    t.void_reason, t.discount_approved_by, t.appointment_id, t.cash_session_id, t.points_earned, NULL, t.created_at
  FROM tickets t WHERE t.id IN (3, 4) AND t.day = '2026-12-01'
    AND (SELECT COUNT(*) FROM tickets x) = 2 AND (SELECT COUNT(*) FROM tickets x WHERE x.id IN (3, 4)) = 2;
--> statement-breakpoint
UPDATE ticket_lines SET ticket_id = ticket_id - 2 WHERE ticket_id IN (3, 4) AND (SELECT COUNT(*) FROM tickets WHERE id IN (1, 2, 3, 4)) = 4;
--> statement-breakpoint
UPDATE payments SET ticket_id = ticket_id - 2 WHERE ticket_id IN (3, 4) AND (SELECT COUNT(*) FROM tickets WHERE id IN (1, 2, 3, 4)) = 4;
--> statement-breakpoint
UPDATE appointments SET ticket_id = ticket_id - 2 WHERE ticket_id IN (3, 4) AND (SELECT COUNT(*) FROM tickets WHERE id IN (1, 2, 3, 4)) = 4;
--> statement-breakpoint
UPDATE stock_movements SET ticket_id = ticket_id - 2 WHERE ticket_id IN (3, 4) AND (SELECT COUNT(*) FROM tickets WHERE id IN (1, 2, 3, 4)) = 4;
--> statement-breakpoint
UPDATE loyalty_moves SET ticket_id = ticket_id - 2 WHERE ticket_id IN (3, 4) AND (SELECT COUNT(*) FROM tickets WHERE id IN (1, 2, 3, 4)) = 4;
--> statement-breakpoint
UPDATE vouchers SET sold_ticket_id = sold_ticket_id - 2 WHERE sold_ticket_id IN (3, 4) AND (SELECT COUNT(*) FROM tickets WHERE id IN (1, 2, 3, 4)) = 4;
--> statement-breakpoint
UPDATE client_packages SET sold_ticket_id = sold_ticket_id - 2 WHERE sold_ticket_id IN (3, 4) AND (SELECT COUNT(*) FROM tickets WHERE id IN (1, 2, 3, 4)) = 4;
--> statement-breakpoint
UPDATE audit_log SET entity_id = CAST(CAST(entity_id AS UNSIGNED) - 2 AS CHAR) WHERE entity = 'ticket' AND entity_id IN ('3', '4')
  AND (SELECT COUNT(*) FROM tickets WHERE id IN (1, 2, 3, 4)) = 4;
--> statement-breakpoint
-- The old rows are removed only once nothing points at them any more (deleting a ticket takes its lines and payments with it).
DELETE FROM tickets WHERE id IN (3, 4)
  AND (SELECT n FROM (SELECT COUNT(*) AS n FROM tickets WHERE id IN (1, 2, 3, 4)) c) = 4
  AND NOT EXISTS (SELECT 1 FROM ticket_lines WHERE ticket_id IN (3, 4))
  AND NOT EXISTS (SELECT 1 FROM payments WHERE ticket_id IN (3, 4));
--> statement-breakpoint
-- The next ticket follows on: the counter can never go below the highest existing number + 1.
ALTER TABLE tickets AUTO_INCREMENT = 3;
