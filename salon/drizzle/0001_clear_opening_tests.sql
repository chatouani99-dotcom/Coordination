-- One-off, at the owner's request before opening day: removes the tickets, drawer sessions and bookings made while
-- trying the app, puts sold test products back in stock and restarts ticket numbering. Runs once per database.
DELETE FROM payments;
--> statement-breakpoint
DELETE FROM ticket_lines;
--> statement-breakpoint
DELETE FROM appointments;
--> statement-breakpoint
DELETE FROM tickets;
--> statement-breakpoint
DELETE FROM cash_movements;
--> statement-breakpoint
DELETE FROM cash_sessions;
--> statement-breakpoint
UPDATE products p SET p.qty = p.qty - (SELECT COALESCE(SUM(m.delta), 0) FROM stock_movements m WHERE m.product_id = p.id AND m.reason IN ('sale', 'void'));
--> statement-breakpoint
DELETE FROM stock_movements WHERE reason IN ('sale', 'void');
--> statement-breakpoint
DELETE FROM audit_log;
--> statement-breakpoint
ALTER TABLE tickets AUTO_INCREMENT = 1;
