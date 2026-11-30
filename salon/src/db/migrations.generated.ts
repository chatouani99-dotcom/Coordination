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
  }
];
