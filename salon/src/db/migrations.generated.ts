// Fichier généré par scripts/bundle-migrations.mjs — ne pas modifier à la main.
export const MIGRATIONS: { tag: string; statements: string[] }[] = [
  {
    "tag": "0000_init",
    "statements": [
      "CREATE TABLE `appointments` (\n\t`id` varchar(36) NOT NULL,\n\t`day` date NOT NULL,\n\t`start_min` int NOT NULL,\n\t`duration_min` int NOT NULL,\n\t`master_id` varchar(36) NOT NULL,\n\t`client_id` varchar(36),\n\t`client_name` varchar(120) NOT NULL,\n\t`client_phone` varchar(40),\n\t`items` json NOT NULL,\n\t`status` enum('booked','arrived','done','noshow','cancelled') NOT NULL DEFAULT 'booked',\n\t`note` varchar(500),\n\t`ticket_id` int,\n\t`created_by` varchar(36) NOT NULL,\n\t`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,\n\tCONSTRAINT `appointments_id` PRIMARY KEY(`id`)\n);",
      "CREATE TABLE `audit_log` (\n\t`id` varchar(36) NOT NULL,\n\t`staff_id` varchar(36),\n\t`action` varchar(60) NOT NULL,\n\t`entity` varchar(40) NOT NULL,\n\t`entity_id` varchar(40) NOT NULL,\n\t`data` json,\n\t`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,\n\tCONSTRAINT `audit_log_id` PRIMARY KEY(`id`)\n);",
      "CREATE TABLE `cash_movements` (\n\t`id` varchar(36) NOT NULL,\n\t`session_id` varchar(36) NOT NULL,\n\t`amount_cents` int NOT NULL,\n\t`reason` varchar(200) NOT NULL,\n\t`staff_id` varchar(36) NOT NULL,\n\t`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,\n\tCONSTRAINT `cash_movements_id` PRIMARY KEY(`id`)\n);",
      "CREATE TABLE `cash_sessions` (\n\t`id` varchar(36) NOT NULL,\n\t`day` date NOT NULL,\n\t`opened_by` varchar(36) NOT NULL,\n\t`opened_at` datetime NOT NULL,\n\t`float_cents` int NOT NULL,\n\t`closed_by` varchar(36),\n\t`closed_at` datetime,\n\t`expected_cents` int,\n\t`counted_cents` int,\n\t`note` varchar(500),\n\tCONSTRAINT `cash_sessions_id` PRIMARY KEY(`id`)\n);",
      "CREATE TABLE `clients` (\n\t`id` varchar(36) NOT NULL,\n\t`name` varchar(120) NOT NULL,\n\t`phone` varchar(40),\n\t`notes` text,\n\t`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,\n\tCONSTRAINT `clients_id` PRIMARY KEY(`id`)\n);",
      "CREATE TABLE `payments` (\n\t`id` varchar(36) NOT NULL,\n\t`ticket_id` int NOT NULL,\n\t`method` enum('cash','card','transfer') NOT NULL,\n\t`amount_cents` int NOT NULL,\n\tCONSTRAINT `payments_id` PRIMARY KEY(`id`)\n);",
      "CREATE TABLE `products` (\n\t`id` varchar(36) NOT NULL,\n\t`category` varchar(80) NOT NULL,\n\t`name` varchar(160) NOT NULL,\n\t`price_cents` int NOT NULL,\n\t`qty` int NOT NULL DEFAULT 0,\n\t`low_at` int NOT NULL DEFAULT 2,\n\t`for_sale` boolean NOT NULL DEFAULT true,\n\t`demo` boolean NOT NULL DEFAULT false,\n\t`active` boolean NOT NULL DEFAULT true,\n\t`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,\n\tCONSTRAINT `products_id` PRIMARY KEY(`id`)\n);",
      "CREATE TABLE `services` (\n\t`id` varchar(36) NOT NULL,\n\t`category` varchar(80) NOT NULL,\n\t`name` varchar(120) NOT NULL,\n\t`price_cents` int NOT NULL,\n\t`variable_price` boolean NOT NULL DEFAULT false,\n\t`duration_min` int NOT NULL DEFAULT 60,\n\t`sort` int NOT NULL DEFAULT 0,\n\t`active` boolean NOT NULL DEFAULT true,\n\t`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,\n\tCONSTRAINT `services_id` PRIMARY KEY(`id`)\n);",
      "CREATE TABLE `sessions` (\n\t`token_hash` varchar(64) NOT NULL,\n\t`staff_id` varchar(36) NOT NULL,\n\t`expires_at` datetime NOT NULL,\n\t`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,\n\tCONSTRAINT `sessions_token_hash` PRIMARY KEY(`token_hash`)\n);",
      "CREATE TABLE `staff` (\n\t`id` varchar(36) NOT NULL,\n\t`name` varchar(80) NOT NULL,\n\t`role` enum('owner','manager','cashier','master') NOT NULL,\n\t`pin_hash` varchar(255),\n\t`locale` enum('fr','en','ru') NOT NULL DEFAULT 'fr',\n\t`color` varchar(9) NOT NULL DEFAULT '#b0476a',\n\t`commission_pct` int NOT NULL DEFAULT 0,\n\t`active` boolean NOT NULL DEFAULT true,\n\t`failed_pins` int NOT NULL DEFAULT 0,\n\t`locked_until` datetime,\n\t`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,\n\tCONSTRAINT `staff_id` PRIMARY KEY(`id`)\n);",
      "CREATE TABLE `stock_movements` (\n\t`id` varchar(36) NOT NULL,\n\t`product_id` varchar(36) NOT NULL,\n\t`delta` int NOT NULL,\n\t`reason` enum('sale','receive','adjust','use','void') NOT NULL,\n\t`ticket_id` int,\n\t`staff_id` varchar(36) NOT NULL,\n\t`note` varchar(200),\n\t`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,\n\tCONSTRAINT `stock_movements_id` PRIMARY KEY(`id`)\n);",
      "CREATE TABLE `ticket_lines` (\n\t`id` varchar(36) NOT NULL,\n\t`ticket_id` int NOT NULL,\n\t`kind` enum('service','product') NOT NULL,\n\t`ref_id` varchar(36) NOT NULL,\n\t`name` varchar(160) NOT NULL,\n\t`qty` int NOT NULL DEFAULT 1,\n\t`unit_cents` int NOT NULL,\n\t`master_id` varchar(36),\n\tCONSTRAINT `ticket_lines_id` PRIMARY KEY(`id`)\n);",
      "CREATE TABLE `tickets` (\n\t`id` int AUTO_INCREMENT NOT NULL,\n\t`day` date NOT NULL,\n\t`cashier_id` varchar(36) NOT NULL,\n\t`client_id` varchar(36),\n\t`client_name` varchar(120),\n\t`subtotal_cents` int NOT NULL,\n\t`discount_cents` int NOT NULL DEFAULT 0,\n\t`total_cents` int NOT NULL,\n\t`status` enum('paid','void') NOT NULL DEFAULT 'paid',\n\t`voided_by` varchar(36),\n\t`void_reason` varchar(200),\n\t`discount_approved_by` varchar(36),\n\t`appointment_id` varchar(36),\n\t`cash_session_id` varchar(36),\n\t`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,\n\tCONSTRAINT `tickets_id` PRIMARY KEY(`id`)\n);",
      "ALTER TABLE `appointments` ADD CONSTRAINT `appointments_master_id_staff_id_fk` FOREIGN KEY (`master_id`) REFERENCES `staff`(`id`) ON DELETE no action ON UPDATE no action;",
      "ALTER TABLE `appointments` ADD CONSTRAINT `appointments_client_id_clients_id_fk` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE set null ON UPDATE no action;",
      "ALTER TABLE `appointments` ADD CONSTRAINT `appointments_created_by_staff_id_fk` FOREIGN KEY (`created_by`) REFERENCES `staff`(`id`) ON DELETE no action ON UPDATE no action;",
      "ALTER TABLE `cash_movements` ADD CONSTRAINT `cash_movements_session_id_cash_sessions_id_fk` FOREIGN KEY (`session_id`) REFERENCES `cash_sessions`(`id`) ON DELETE no action ON UPDATE no action;",
      "ALTER TABLE `cash_movements` ADD CONSTRAINT `cash_movements_staff_id_staff_id_fk` FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON DELETE no action ON UPDATE no action;",
      "ALTER TABLE `cash_sessions` ADD CONSTRAINT `cash_sessions_opened_by_staff_id_fk` FOREIGN KEY (`opened_by`) REFERENCES `staff`(`id`) ON DELETE no action ON UPDATE no action;",
      "ALTER TABLE `cash_sessions` ADD CONSTRAINT `cash_sessions_closed_by_staff_id_fk` FOREIGN KEY (`closed_by`) REFERENCES `staff`(`id`) ON DELETE no action ON UPDATE no action;",
      "ALTER TABLE `payments` ADD CONSTRAINT `payments_ticket_id_tickets_id_fk` FOREIGN KEY (`ticket_id`) REFERENCES `tickets`(`id`) ON DELETE cascade ON UPDATE no action;",
      "ALTER TABLE `sessions` ADD CONSTRAINT `sessions_staff_id_staff_id_fk` FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON DELETE cascade ON UPDATE no action;",
      "ALTER TABLE `stock_movements` ADD CONSTRAINT `stock_movements_product_id_products_id_fk` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE cascade ON UPDATE no action;",
      "ALTER TABLE `stock_movements` ADD CONSTRAINT `stock_movements_staff_id_staff_id_fk` FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON DELETE no action ON UPDATE no action;",
      "ALTER TABLE `ticket_lines` ADD CONSTRAINT `ticket_lines_ticket_id_tickets_id_fk` FOREIGN KEY (`ticket_id`) REFERENCES `tickets`(`id`) ON DELETE cascade ON UPDATE no action;",
      "ALTER TABLE `ticket_lines` ADD CONSTRAINT `ticket_lines_master_id_staff_id_fk` FOREIGN KEY (`master_id`) REFERENCES `staff`(`id`) ON DELETE no action ON UPDATE no action;",
      "ALTER TABLE `tickets` ADD CONSTRAINT `tickets_cashier_id_staff_id_fk` FOREIGN KEY (`cashier_id`) REFERENCES `staff`(`id`) ON DELETE no action ON UPDATE no action;",
      "ALTER TABLE `tickets` ADD CONSTRAINT `tickets_client_id_clients_id_fk` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE set null ON UPDATE no action;",
      "ALTER TABLE `tickets` ADD CONSTRAINT `tickets_voided_by_staff_id_fk` FOREIGN KEY (`voided_by`) REFERENCES `staff`(`id`) ON DELETE no action ON UPDATE no action;",
      "ALTER TABLE `tickets` ADD CONSTRAINT `tickets_discount_approved_by_staff_id_fk` FOREIGN KEY (`discount_approved_by`) REFERENCES `staff`(`id`) ON DELETE no action ON UPDATE no action;",
      "ALTER TABLE `tickets` ADD CONSTRAINT `tickets_cash_session_id_cash_sessions_id_fk` FOREIGN KEY (`cash_session_id`) REFERENCES `cash_sessions`(`id`) ON DELETE no action ON UPDATE no action;",
      "CREATE INDEX `appt_day` ON `appointments` (`day`,`master_id`);",
      "CREATE INDEX `clients_phone` ON `clients` (`phone`);",
      "CREATE INDEX `pay_ticket` ON `payments` (`ticket_id`);",
      "CREATE INDEX `moves_product` ON `stock_movements` (`product_id`);",
      "CREATE INDEX `lines_ticket` ON `ticket_lines` (`ticket_id`);",
      "CREATE INDEX `tickets_day` ON `tickets` (`day`);"
    ]
  },
  {
    "tag": "0001_clear_opening_tests",
    "statements": [
      "-- One-off, at the owner's request before opening day: removes the tickets, drawer sessions and bookings made while\n-- trying the app, puts sold test products back in stock and restarts ticket numbering. Runs once per database.\nDELETE FROM payments;",
      "DELETE FROM ticket_lines;",
      "DELETE FROM appointments;",
      "DELETE FROM tickets;",
      "DELETE FROM cash_movements;",
      "DELETE FROM cash_sessions;",
      "UPDATE products p SET p.qty = p.qty - (SELECT COALESCE(SUM(m.delta), 0) FROM stock_movements m WHERE m.product_id = p.id AND m.reason IN ('sale', 'void'));",
      "DELETE FROM stock_movements WHERE reason IN ('sale', 'void');",
      "DELETE FROM audit_log;",
      "ALTER TABLE tickets AUTO_INCREMENT = 1;"
    ]
  },
  {
    "tag": "0002_growth",
    "statements": [
      "CREATE TABLE `client_packages` (\n\t`id` varchar(36) NOT NULL,\n\t`client_id` varchar(36) NOT NULL,\n\t`package_id` varchar(36),\n\t`name` varchar(120) NOT NULL,\n\t`service_id` varchar(36) NOT NULL,\n\t`sessions_total` int NOT NULL,\n\t`sessions_left` int NOT NULL,\n\t`unit_value_cents` int NOT NULL,\n\t`sold_ticket_id` int,\n\t`expires_on` date,\n\t`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,\n\tCONSTRAINT `client_packages_id` PRIMARY KEY(`id`)\n);",
      "CREATE TABLE `loyalty_moves` (\n\t`id` varchar(36) NOT NULL,\n\t`client_id` varchar(36) NOT NULL,\n\t`delta` int NOT NULL,\n\t`ticket_id` int,\n\t`reason` varchar(40) NOT NULL,\n\t`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,\n\tCONSTRAINT `loyalty_moves_id` PRIMARY KEY(`id`)\n);",
      "CREATE TABLE `packages` (\n\t`id` varchar(36) NOT NULL,\n\t`name` varchar(120) NOT NULL,\n\t`service_id` varchar(36) NOT NULL,\n\t`sessions` int NOT NULL,\n\t`price_cents` int NOT NULL,\n\t`valid_days` int NOT NULL DEFAULT 180,\n\t`active` boolean NOT NULL DEFAULT true,\n\t`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,\n\tCONSTRAINT `packages_id` PRIMARY KEY(`id`)\n);",
      "CREATE TABLE `settings` (\n\t`key` varchar(60) NOT NULL,\n\t`value` json NOT NULL,\n\t`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,\n\tCONSTRAINT `settings_key` PRIMARY KEY(`key`)\n);",
      "CREATE TABLE `staff_breaks` (\n\t`id` varchar(36) NOT NULL,\n\t`staff_id` varchar(36) NOT NULL,\n\t`weekday` int,\n\t`day` date,\n\t`start_min` int NOT NULL,\n\t`end_min` int NOT NULL,\n\t`label` varchar(80),\n\tCONSTRAINT `staff_breaks_id` PRIMARY KEY(`id`)\n);",
      "CREATE TABLE `staff_hours` (\n\t`id` varchar(36) NOT NULL,\n\t`staff_id` varchar(36) NOT NULL,\n\t`weekday` int NOT NULL,\n\t`start_min` int NOT NULL,\n\t`end_min` int NOT NULL,\n\tCONSTRAINT `staff_hours_id` PRIMARY KEY(`id`)\n);",
      "CREATE TABLE `throttle` (\n\t`key` varchar(120) NOT NULL,\n\t`count` int NOT NULL DEFAULT 0,\n\t`window_start` datetime NOT NULL,\n\t`locked_until` datetime,\n\tCONSTRAINT `throttle_key` PRIMARY KEY(`key`)\n);",
      "CREATE TABLE `vouchers` (\n\t`id` varchar(36) NOT NULL,\n\t`code` varchar(16) NOT NULL,\n\t`initial_cents` int NOT NULL,\n\t`balance_cents` int NOT NULL,\n\t`sold_ticket_id` int,\n\t`note` varchar(120),\n\t`expires_on` date,\n\t`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,\n\tCONSTRAINT `vouchers_id` PRIMARY KEY(`id`),\n\tCONSTRAINT `vouchers_code_unique` UNIQUE(`code`)\n);",
      "ALTER TABLE `appointments` MODIFY COLUMN `status` enum('booked','arrived','done','noshow','cancelled','pending') NOT NULL DEFAULT 'booked';",
      "ALTER TABLE `appointments` MODIFY COLUMN `created_by` varchar(36);",
      "ALTER TABLE `payments` MODIFY COLUMN `method` enum('cash','card','transfer','voucher','package','points') NOT NULL;",
      "ALTER TABLE `ticket_lines` MODIFY COLUMN `kind` enum('service','product','voucher','package') NOT NULL;",
      "ALTER TABLE `appointments` ADD `source` enum('desk','online') DEFAULT 'desk' NOT NULL;",
      "ALTER TABLE `appointments` ADD `reminded_at` datetime;",
      "ALTER TABLE `clients` ADD `points` int DEFAULT 0 NOT NULL;",
      "ALTER TABLE `payments` ADD `voucher_id` varchar(36);",
      "ALTER TABLE `ticket_lines` ADD `client_package_id` varchar(36);",
      "ALTER TABLE `tickets` ADD `points_earned` int DEFAULT 0 NOT NULL;",
      "ALTER TABLE `client_packages` ADD CONSTRAINT `client_packages_client_id_clients_id_fk` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE cascade ON UPDATE no action;",
      "ALTER TABLE `loyalty_moves` ADD CONSTRAINT `loyalty_moves_client_id_clients_id_fk` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE cascade ON UPDATE no action;",
      "ALTER TABLE `packages` ADD CONSTRAINT `packages_service_id_services_id_fk` FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON DELETE no action ON UPDATE no action;",
      "ALTER TABLE `staff_breaks` ADD CONSTRAINT `staff_breaks_staff_id_staff_id_fk` FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON DELETE cascade ON UPDATE no action;",
      "ALTER TABLE `staff_hours` ADD CONSTRAINT `staff_hours_staff_id_staff_id_fk` FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON DELETE cascade ON UPDATE no action;",
      "CREATE INDEX `cp_client` ON `client_packages` (`client_id`);",
      "CREATE INDEX `loyalty_client` ON `loyalty_moves` (`client_id`);",
      "CREATE INDEX `breaks_staff` ON `staff_breaks` (`staff_id`);",
      "CREATE INDEX `hours_staff` ON `staff_hours` (`staff_id`);"
    ]
  },
  {
    "tag": "0003_reliability",
    "statements": [
      "CREATE TABLE `error_log` (\n\t`id` varchar(36) NOT NULL,\n\t`place` varchar(80) NOT NULL,\n\t`message` varchar(600) NOT NULL,\n\t`detail` text,\n\t`staff_id` varchar(36),\n\t`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,\n\tCONSTRAINT `error_log_id` PRIMARY KEY(`id`)\n);",
      "ALTER TABLE `tickets` ADD `client_key` varchar(40);",
      "ALTER TABLE `tickets` ADD CONSTRAINT `tickets_client_key_unique` UNIQUE(`client_key`);"
    ]
  },
  {
    "tag": "0004_remove_test_drawer_sessions",
    "statements": [
      "-- One-off, at the owner's request on 1 December 2026: removes the two cash-drawer sessions opened and closed\n-- as a trial that night, and the single \"Cafe\" withdrawal recorded in one of them. Named by their ids, so nothing\n-- else can match. The one (already cancelled) ticket made during the trial is kept and simply no longer points at a drawer.\nUPDATE tickets SET cash_session_id = NULL WHERE cash_session_id IN ('1831e805-4fb5-4e02-8aa6-24f7294747e5', '7d6cbb49-2140-43bd-8c76-4ce691579540');",
      "DELETE FROM cash_movements WHERE session_id IN ('1831e805-4fb5-4e02-8aa6-24f7294747e5', '7d6cbb49-2140-43bd-8c76-4ce691579540');",
      "DELETE FROM cash_sessions WHERE id IN ('1831e805-4fb5-4e02-8aa6-24f7294747e5', '7d6cbb49-2140-43bd-8c76-4ce691579540') AND closed_at IS NOT NULL;",
      "DELETE FROM audit_log WHERE action = 'cash.close' AND entity_id IN ('1831e805-4fb5-4e02-8aa6-24f7294747e5', '7d6cbb49-2140-43bd-8c76-4ce691579540');"
    ]
  },
  {
    "tag": "0005_foreign_cash",
    "statements": [
      "ALTER TABLE `cash_sessions` ADD `foreign` json;",
      "ALTER TABLE `payments` ADD `currency` varchar(3);",
      "ALTER TABLE `payments` ADD `foreign_cents` int;",
      "ALTER TABLE `payments` ADD `rate_cents` int;",
      "ALTER TABLE `payments` ADD `change_cents` int;"
    ]
  },
  {
    "tag": "0006_correct_first_day",
    "statements": [
      "-- One-off corrections asked by the owner for the opening day, 1 December 2026. Every row is named by its id.\n-- 1. Alana's ticket (#4, 800 MAD) was paid with a 100 EUR note and 300 MAD were given back: the notes were\n--    counted at 11,00 MAD. It had been entered as plain cash before foreign currencies existed in the app.\nUPDATE payments SET currency = 'EUR', foreign_cents = 10000, rate_cents = 1100, change_cents = 30000\n  WHERE id = '195867b2-fa17-44c0-8285-a99d3969b390' AND ticket_id = 4 AND method = 'cash' AND amount_cents = 80000 AND currency IS NULL;",
      "INSERT INTO audit_log (id, staff_id, action, entity, entity_id, data)\n  SELECT UUID(), NULL, 'ticket.corrected', 'ticket', '4', JSON_OBJECT('note', 'Payment corrected at the owner''s request: 100 EUR received, 300 MAD given back')\n  FROM payments WHERE id = '195867b2-fa17-44c0-8285-a99d3969b390' AND currency = 'EUR'\n  AND NOT EXISTS (SELECT 1 FROM audit_log WHERE action = 'ticket.corrected' AND entity_id = '4');",
      "-- 2. The two trial tickets cancelled by Meryem (\"test only\") are removed, with their lines, payments and log entries.\nDELETE FROM payments WHERE ticket_id IN (SELECT id FROM tickets WHERE id IN (1, 2) AND status = 'void' AND day = '2026-12-01');",
      "DELETE FROM ticket_lines WHERE ticket_id IN (SELECT id FROM tickets WHERE id IN (1, 2) AND status = 'void' AND day = '2026-12-01');",
      "DELETE FROM audit_log WHERE entity = 'ticket' AND entity_id IN ('1', '2') AND action IN ('ticket.void', 'ticket.discount')\n  AND NOT EXISTS (SELECT 1 FROM tickets WHERE id IN (1, 2) AND status = 'paid');",
      "DELETE FROM tickets WHERE id IN (1, 2) AND status = 'void' AND day = '2026-12-01';",
      "-- 3. The \"Youssef\" withdrawal and deposit of 300 MAD (they cancel each other) are removed from the drawer.\nDELETE FROM cash_movements WHERE id IN ('4acbd045-c25c-48e6-bc9a-ca7b538552e0', '533986ca-3e13-4cbe-a036-43cdbeb30288') AND reason = 'Youssef';"
    ]
  },
  {
    "tag": "0007_renumber_first_tickets",
    "statements": [
      "-- One-off, asked by the owner: after the trial tickets #1 and #2 were removed, the two real tickets of the opening\n-- day (#3 Diana, #4 Alana) become #1 and #2. Nothing happens unless these are the only two tickets in the table.\n-- The rows are copied under their new number, everything that points at them is moved, then the old rows go.\nINSERT INTO tickets (id, day, cashier_id, client_id, client_name, subtotal_cents, discount_cents, total_cents, status, voided_by,\n    void_reason, discount_approved_by, appointment_id, cash_session_id, points_earned, client_key, created_at)\n  SELECT t.id - 2, t.day, t.cashier_id, t.client_id, t.client_name, t.subtotal_cents, t.discount_cents, t.total_cents, t.status, t.voided_by,\n    t.void_reason, t.discount_approved_by, t.appointment_id, t.cash_session_id, t.points_earned, NULL, t.created_at\n  FROM tickets t WHERE t.id IN (3, 4) AND t.day = '2026-12-01'\n    AND (SELECT COUNT(*) FROM tickets x) = 2 AND (SELECT COUNT(*) FROM tickets x WHERE x.id IN (3, 4)) = 2;",
      "UPDATE ticket_lines SET ticket_id = ticket_id - 2 WHERE ticket_id IN (3, 4) AND (SELECT COUNT(*) FROM tickets WHERE id IN (1, 2, 3, 4)) = 4;",
      "UPDATE payments SET ticket_id = ticket_id - 2 WHERE ticket_id IN (3, 4) AND (SELECT COUNT(*) FROM tickets WHERE id IN (1, 2, 3, 4)) = 4;",
      "UPDATE appointments SET ticket_id = ticket_id - 2 WHERE ticket_id IN (3, 4) AND (SELECT COUNT(*) FROM tickets WHERE id IN (1, 2, 3, 4)) = 4;",
      "UPDATE stock_movements SET ticket_id = ticket_id - 2 WHERE ticket_id IN (3, 4) AND (SELECT COUNT(*) FROM tickets WHERE id IN (1, 2, 3, 4)) = 4;",
      "UPDATE loyalty_moves SET ticket_id = ticket_id - 2 WHERE ticket_id IN (3, 4) AND (SELECT COUNT(*) FROM tickets WHERE id IN (1, 2, 3, 4)) = 4;",
      "UPDATE vouchers SET sold_ticket_id = sold_ticket_id - 2 WHERE sold_ticket_id IN (3, 4) AND (SELECT COUNT(*) FROM tickets WHERE id IN (1, 2, 3, 4)) = 4;",
      "UPDATE client_packages SET sold_ticket_id = sold_ticket_id - 2 WHERE sold_ticket_id IN (3, 4) AND (SELECT COUNT(*) FROM tickets WHERE id IN (1, 2, 3, 4)) = 4;",
      "UPDATE audit_log SET entity_id = CAST(CAST(entity_id AS UNSIGNED) - 2 AS CHAR) WHERE entity = 'ticket' AND entity_id IN ('3', '4')\n  AND (SELECT COUNT(*) FROM tickets WHERE id IN (1, 2, 3, 4)) = 4;",
      "-- The old rows are removed only once nothing points at them any more (deleting a ticket takes its lines and payments with it).\nDELETE FROM tickets WHERE id IN (3, 4)\n  AND (SELECT n FROM (SELECT COUNT(*) AS n FROM tickets WHERE id IN (1, 2, 3, 4)) c) = 4\n  AND NOT EXISTS (SELECT 1 FROM ticket_lines WHERE ticket_id IN (3, 4))\n  AND NOT EXISTS (SELECT 1 FROM payments WHERE ticket_id IN (3, 4));",
      "-- The next ticket follows on: the counter can never go below the highest existing number + 1.\nALTER TABLE tickets AUTO_INCREMENT = 3;"
    ]
  },
  {
    "tag": "0008_commission_payouts",
    "statements": [
      "ALTER TABLE `cash_movements` ADD `payee_id` varchar(36);",
      "ALTER TABLE `cash_movements` ADD `pay_from` date;",
      "ALTER TABLE `cash_movements` ADD `pay_to` date;",
      "ALTER TABLE `cash_movements` ADD CONSTRAINT `cash_movements_payee_id_staff_id_fk` FOREIGN KEY (`payee_id`) REFERENCES `staff`(`id`) ON DELETE no action ON UPDATE no action;"
    ]
  },
  {
    "tag": "0009_transfer_tickets_7_8",
    "statements": [
      "-- One-off, asked by the owner: on 2 December 2026 Majda (#7) and her mother (#8) paid 400 MAD each by bank transfer.\n-- Transfers were not switched on yet, so the cashier entered them as cash. Every row is named by its id.\nUPDATE payments SET method = 'transfer'\n  WHERE (id = 'f5c86826-70ae-4715-8488-00e2cca92f6e' AND ticket_id = 7 OR id = '4a16413e-52d0-417d-9551-bf92edcd5ee2' AND ticket_id = 8)\n    AND method = 'cash' AND amount_cents = 40000 AND currency IS NULL;",
      "-- The drawer of that day was closed expecting those 800 MAD in cash: it expected 1 200 and 400 were counted.\n-- With the two transfers out of the cash, it should have held 400, which is what was counted.\nUPDATE cash_sessions SET expected_cents = 40000\n  WHERE id = 'efdbaa92-0aa7-4a6b-9250-4432cc1bbd49' AND expected_cents = 120000 AND counted_cents = 40000 AND closed_at IS NOT NULL\n    AND (SELECT COUNT(*) FROM payments WHERE id IN ('f5c86826-70ae-4715-8488-00e2cca92f6e', '4a16413e-52d0-417d-9551-bf92edcd5ee2') AND method = 'transfer') = 2;",
      "INSERT INTO audit_log (id, staff_id, action, entity, entity_id, data)\n  SELECT UUID(), NULL, 'ticket.corrected', 'ticket', CAST(ticket_id AS CHAR), JSON_OBJECT('note', 'Payment corrected at the owner''s request: bank transfer, not cash')\n  FROM payments p WHERE p.id IN ('f5c86826-70ae-4715-8488-00e2cca92f6e', '4a16413e-52d0-417d-9551-bf92edcd5ee2') AND p.method = 'transfer'\n    AND NOT EXISTS (SELECT 1 FROM audit_log a WHERE a.action = 'ticket.corrected' AND a.entity = 'ticket' AND a.entity_id = CAST(p.ticket_id AS CHAR));"
    ]
  },
  {
    "tag": "0010_tips",
    "statements": [
      "CREATE TABLE `tips` (\n\t`id` varchar(36) NOT NULL,\n\t`ticket_id` int NOT NULL,\n\t`staff_id` varchar(36) NOT NULL,\n\t`amount_cents` int NOT NULL,\n\t`method` enum('cash','card','transfer') NOT NULL,\n\t`drawer_cents` int NOT NULL DEFAULT 0,\n\t`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,\n\tCONSTRAINT `tips_id` PRIMARY KEY(`id`)\n);",
      "ALTER TABLE `tips` ADD CONSTRAINT `tips_ticket_id_tickets_id_fk` FOREIGN KEY (`ticket_id`) REFERENCES `tickets`(`id`) ON DELETE cascade ON UPDATE no action;",
      "ALTER TABLE `tips` ADD CONSTRAINT `tips_staff_id_staff_id_fk` FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON DELETE no action ON UPDATE no action;",
      "CREATE INDEX `tips_ticket` ON `tips` (`ticket_id`);",
      "CREATE INDEX `tips_staff` ON `tips` (`staff_id`);"
    ]
  },
  {
    "tag": "0011_correct_4_december",
    "statements": [
      "-- 4 December 2026, corrected at the owner's request. Every statement names the rows it expects and does nothing a second time.\n-- Client \"Ritz\" is Rita.\nUPDATE clients SET name = 'Rita' WHERE id = '1d17a9aa-8806-4ef3-a49d-25f92e79a145' AND name = 'Ritz';",
      "UPDATE tickets SET client_name = 'Rita' WHERE client_id = '1d17a9aa-8806-4ef3-a49d-25f92e79a145' AND client_name = 'Ritz';",
      "UPDATE appointments SET client_name = 'Rita' WHERE client_id = '1d17a9aa-8806-4ef3-a49d-25f92e79a145' AND client_name = 'Ritz';",
      "-- Rita paid 550 by one transfer: 500 for the service and 50 for Lisa. Sandra paid 600 in cash: 550 and 50 for Lisa.\nINSERT INTO tips (id, ticket_id, staff_id, amount_cents, method, drawer_cents, created_at)\n  SELECT '7f0b6c1e-4a52-4d0e-9a13-0d1204000013', k.id, 'b5e5eadb-395f-4957-b6c4-4978e09e49a2', 5000, 'transfer', 0, k.created_at FROM tickets k\n  WHERE k.id = 13 AND k.day = '2026-12-04' AND k.total_cents = 50000 AND k.status = 'paid' AND NOT EXISTS (SELECT 1 FROM tips x WHERE x.ticket_id = 13);",
      "INSERT INTO tips (id, ticket_id, staff_id, amount_cents, method, drawer_cents, created_at)\n  SELECT '7f0b6c1e-4a52-4d0e-9a13-0d1204000016', k.id, 'b5e5eadb-395f-4957-b6c4-4978e09e49a2', 5000, 'cash', 5000, k.created_at FROM tickets k\n  WHERE k.id = 16 AND k.day = '2026-12-04' AND k.total_cents = 55000 AND k.status = 'paid' AND NOT EXISTS (SELECT 1 FROM tips x WHERE x.ticket_id = 16);",
      "-- A paid appointment shows the services that were really done and paid: those of its ticket.\nUPDATE appointments SET items = '[{\"serviceId\":\"cb1ed555-b41e-4cae-b588-91a1144b17ab\",\"name\":\"Refill S (0-3)\",\"priceCents\":40000,\"durationMin\":90},{\"serviceId\":\"fe0522a4-681a-4a8e-aa68-4ea3568455c2\",\"name\":\"Chrome Finish\",\"priceCents\":10000,\"durationMin\":15},{\"serviceId\":\"0e337269-cd3e-4f23-845a-2a77bb55d652\",\"name\":\"Removal of Our Work\",\"priceCents\":5000,\"durationMin\":20}]' WHERE id = '8dc47212-67fd-4fac-bf31-1aa7e49ecf31' AND ticket_id = 16;",
      "UPDATE appointments SET items = '[{\"serviceId\":\"3f28741a-6005-41a6-b089-12cf25d9faa3\",\"name\":\"Russian Pedicure with Gel Polish\",\"priceCents\":40000,\"durationMin\":90},{\"serviceId\":\"cb1ed555-b41e-4cae-b588-91a1144b17ab\",\"name\":\"Refill S (0-3)\",\"priceCents\":40000,\"durationMin\":90}]' WHERE id = 'a749bb22-791a-4ef7-958a-8e5c49ed2eb7' AND ticket_id = 15;",
      "UPDATE appointments SET items = '[{\"serviceId\":\"3f28741a-6005-41a6-b089-12cf25d9faa3\",\"name\":\"Russian Pedicure with Gel Polish\",\"priceCents\":40000,\"durationMin\":90},{\"serviceId\":\"cb1ed555-b41e-4cae-b588-91a1144b17ab\",\"name\":\"Refill S (0-3)\",\"priceCents\":40000,\"durationMin\":90},{\"serviceId\":\"0e337269-cd3e-4f23-845a-2a77bb55d652\",\"name\":\"Removal of Our Work\",\"priceCents\":5000,\"durationMin\":20},{\"serviceId\":\"0e337269-cd3e-4f23-845a-2a77bb55d652\",\"name\":\"Removal of Our Work\",\"priceCents\":5000,\"durationMin\":20}]' WHERE id = 'c45392e1-4059-4a83-8e80-fe297fc08ac9' AND ticket_id = 3;",
      "UPDATE appointments SET items = '[{\"serviceId\":\"29ba1d53-a5c7-469c-9bad-42a25928e38b\",\"name\":\"Refill M (4-5)\",\"priceCents\":50000,\"durationMin\":105},{\"serviceId\":\"3f28741a-6005-41a6-b089-12cf25d9faa3\",\"name\":\"Russian Pedicure with Gel Polish\",\"priceCents\":40000,\"durationMin\":90},{\"serviceId\":\"fe0522a4-681a-4a8e-aa68-4ea3568455c2\",\"name\":\"Chrome Finish\",\"priceCents\":10000,\"durationMin\":15},{\"serviceId\":\"fe0522a4-681a-4a8e-aa68-4ea3568455c2\",\"name\":\"Chrome Finish\",\"priceCents\":10000,\"durationMin\":15}]' WHERE id = 'd8a53159-dfec-46e6-839a-3855879e1a42' AND ticket_id = 1;",
      "UPDATE appointments SET items = '[{\"serviceId\":\"eedab395-6a82-432c-9a96-1faa7d1982fe\",\"name\":\"Russian Manicure with Gel Polish\",\"priceCents\":40000,\"durationMin\":90},{\"serviceId\":\"249348c9-6e78-4dbc-bf49-57a1214b1a5d\",\"name\":\"Nail Repair\",\"priceCents\":5000,\"durationMin\":10},{\"serviceId\":\"249348c9-6e78-4dbc-bf49-57a1214b1a5d\",\"name\":\"Nail Repair\",\"priceCents\":5000,\"durationMin\":10}]' WHERE id = 'f868dd1e-61e8-45db-bf04-b799e1f24adb' AND ticket_id = 4;",
      "-- One drawer for the day: opened in the morning with 250 MAD, closed once at the last closing.\n-- In it: 250 + 1 750 cash sales + 50 cash tip - 1 175 handed to Lisa (1 125 commission + the 50 cash tip) = 875, the amount counted.\nUPDATE cash_movements SET amount_cents = -117500, reason = 'Commission + pourboires Lisa 04/12' WHERE id = '02cea2e8-97c6-4507-81fe-0cb5c5556912' AND amount_cents = -112500;",
      "DELETE FROM cash_sessions WHERE id = '2e235f58-3a56-4c78-8a46-43d56d56f20f' AND day = '2026-12-04' AND float_cents = 0 AND expected_cents = 0\n  AND NOT EXISTS (SELECT 1 FROM tickets k WHERE k.cash_session_id = '2e235f58-3a56-4c78-8a46-43d56d56f20f') AND NOT EXISTS (SELECT 1 FROM cash_movements m WHERE m.session_id = '2e235f58-3a56-4c78-8a46-43d56d56f20f');",
      "UPDATE cash_sessions SET float_cents = 25000, closed_at = '2026-12-04 21:35:23', expected_cents = 87500, counted_cents = 87500\n  WHERE id = 'aa4d29ae-530b-4ac4-aeb7-dac45de7a2dd' AND float_cents = 0 AND expected_cents = 62500 AND counted_cents = 137500;",
      "INSERT INTO audit_log (id, staff_id, action, entity, entity_id, data)\n  SELECT UUID(), NULL, 'day.corrected', 'cash_session', 'aa4d29ae-530b-4ac4-aeb7-dac45de7a2dd', JSON_OBJECT('note', '4 December corrected at the owner''s request: float 250, one drawer, tips for Lisa on tickets 13 and 16, client Rita, appointments aligned with their tickets')\n  FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM audit_log a WHERE a.action = 'day.corrected' AND a.entity_id = 'aa4d29ae-530b-4ac4-aeb7-dac45de7a2dd');"
    ]
  },
  {
    "tag": "0012_lisa_paid_4_december",
    "statements": [
      "-- 4 December 2026: Lisa received everything she was owed that day, 1 125 of commission and 100 of tips.\nUPDATE cash_movements SET amount_cents = -122500 WHERE id = '02cea2e8-97c6-4507-81fe-0cb5c5556912' AND amount_cents = -117500;",
      "-- The drawer should then have held 250 + 1 750 + 50 - 1 225 = 825; 875 were counted.\nUPDATE cash_sessions SET expected_cents = 82500 WHERE id = 'aa4d29ae-530b-4ac4-aeb7-dac45de7a2dd' AND expected_cents = 87500 AND counted_cents = 87500\n  AND (SELECT COUNT(*) FROM cash_movements m WHERE m.id = '02cea2e8-97c6-4507-81fe-0cb5c5556912' AND m.amount_cents = -122500) = 1;"
    ]
  },
  {
    "tag": "0013_count_4_december",
    "statements": [
      "-- 4 December 2026: the drawer was counted at 825 MAD, as expected (owner's correction).\nUPDATE cash_sessions SET counted_cents = 82500 WHERE id = 'aa4d29ae-530b-4ac4-aeb7-dac45de7a2dd' AND expected_cents = 82500 AND counted_cents = 87500;"
    ]
  },
  {
    "tag": "0014_float_5_december",
    "statements": [
      "-- 5 December 2026: the drawer was opened with 825 MAD, what was counted the evening before (owner's correction).\n-- If it has already been closed, what it was expected to hold drops by the same 50.\nUPDATE cash_sessions SET expected_cents = IF(expected_cents IS NULL, NULL, expected_cents - 5000), float_cents = 82500\n  WHERE id = '9b8ff18e-3f52-4c44-9681-9056a4bb4df8' AND day = '2026-12-05' AND float_cents = 87500;"
    ]
  },
  {
    "tag": "0015_ticket_kind",
    "statements": [
      "ALTER TABLE `tickets` ADD `kind` enum('normal','gift','staff') DEFAULT 'normal' NOT NULL;",
      "ALTER TABLE `tickets` ADD `kind_note` varchar(200);"
    ]
  },
  {
    "tag": "0016_ticket_kinds_commission",
    "statements": [
      "ALTER TABLE `tickets` MODIFY COLUMN `kind` enum('normal','gift','staff','master','free') NOT NULL DEFAULT 'normal';",
      "ALTER TABLE `ticket_lines` ADD `commission_cents` int;"
    ]
  }
];
