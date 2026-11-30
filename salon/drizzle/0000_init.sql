CREATE TABLE `appointments` (
	`id` varchar(36) NOT NULL,
	`day` date NOT NULL,
	`start_min` int NOT NULL,
	`duration_min` int NOT NULL,
	`master_id` varchar(36) NOT NULL,
	`client_id` varchar(36),
	`client_name` varchar(120) NOT NULL,
	`client_phone` varchar(40),
	`items` json NOT NULL,
	`status` enum('booked','arrived','done','noshow','cancelled') NOT NULL DEFAULT 'booked',
	`note` varchar(500),
	`ticket_id` int,
	`created_by` varchar(36) NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `appointments_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `audit_log` (
	`id` varchar(36) NOT NULL,
	`staff_id` varchar(36),
	`action` varchar(60) NOT NULL,
	`entity` varchar(40) NOT NULL,
	`entity_id` varchar(40) NOT NULL,
	`data` json,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `audit_log_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `cash_movements` (
	`id` varchar(36) NOT NULL,
	`session_id` varchar(36) NOT NULL,
	`amount_cents` int NOT NULL,
	`reason` varchar(200) NOT NULL,
	`staff_id` varchar(36) NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `cash_movements_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `cash_sessions` (
	`id` varchar(36) NOT NULL,
	`day` date NOT NULL,
	`opened_by` varchar(36) NOT NULL,
	`opened_at` datetime NOT NULL,
	`float_cents` int NOT NULL,
	`closed_by` varchar(36),
	`closed_at` datetime,
	`expected_cents` int,
	`counted_cents` int,
	`note` varchar(500),
	CONSTRAINT `cash_sessions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `clients` (
	`id` varchar(36) NOT NULL,
	`name` varchar(120) NOT NULL,
	`phone` varchar(40),
	`notes` text,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `clients_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `payments` (
	`id` varchar(36) NOT NULL,
	`ticket_id` int NOT NULL,
	`method` enum('cash','card','transfer') NOT NULL,
	`amount_cents` int NOT NULL,
	CONSTRAINT `payments_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `products` (
	`id` varchar(36) NOT NULL,
	`category` varchar(80) NOT NULL,
	`name` varchar(160) NOT NULL,
	`price_cents` int NOT NULL,
	`qty` int NOT NULL DEFAULT 0,
	`low_at` int NOT NULL DEFAULT 2,
	`for_sale` boolean NOT NULL DEFAULT true,
	`demo` boolean NOT NULL DEFAULT false,
	`active` boolean NOT NULL DEFAULT true,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `products_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `services` (
	`id` varchar(36) NOT NULL,
	`category` varchar(80) NOT NULL,
	`name` varchar(120) NOT NULL,
	`price_cents` int NOT NULL,
	`variable_price` boolean NOT NULL DEFAULT false,
	`duration_min` int NOT NULL DEFAULT 60,
	`sort` int NOT NULL DEFAULT 0,
	`active` boolean NOT NULL DEFAULT true,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `services_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`token_hash` varchar(64) NOT NULL,
	`staff_id` varchar(36) NOT NULL,
	`expires_at` datetime NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `sessions_token_hash` PRIMARY KEY(`token_hash`)
);
--> statement-breakpoint
CREATE TABLE `staff` (
	`id` varchar(36) NOT NULL,
	`name` varchar(80) NOT NULL,
	`role` enum('owner','manager','cashier','master') NOT NULL,
	`pin_hash` varchar(255),
	`locale` enum('fr','en','ru') NOT NULL DEFAULT 'fr',
	`color` varchar(9) NOT NULL DEFAULT '#b0476a',
	`commission_pct` int NOT NULL DEFAULT 0,
	`active` boolean NOT NULL DEFAULT true,
	`failed_pins` int NOT NULL DEFAULT 0,
	`locked_until` datetime,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `staff_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `stock_movements` (
	`id` varchar(36) NOT NULL,
	`product_id` varchar(36) NOT NULL,
	`delta` int NOT NULL,
	`reason` enum('sale','receive','adjust','use','void') NOT NULL,
	`ticket_id` int,
	`staff_id` varchar(36) NOT NULL,
	`note` varchar(200),
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `stock_movements_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `ticket_lines` (
	`id` varchar(36) NOT NULL,
	`ticket_id` int NOT NULL,
	`kind` enum('service','product') NOT NULL,
	`ref_id` varchar(36) NOT NULL,
	`name` varchar(160) NOT NULL,
	`qty` int NOT NULL DEFAULT 1,
	`unit_cents` int NOT NULL,
	`master_id` varchar(36),
	CONSTRAINT `ticket_lines_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `tickets` (
	`id` int AUTO_INCREMENT NOT NULL,
	`day` date NOT NULL,
	`cashier_id` varchar(36) NOT NULL,
	`client_id` varchar(36),
	`client_name` varchar(120),
	`subtotal_cents` int NOT NULL,
	`discount_cents` int NOT NULL DEFAULT 0,
	`total_cents` int NOT NULL,
	`status` enum('paid','void') NOT NULL DEFAULT 'paid',
	`voided_by` varchar(36),
	`void_reason` varchar(200),
	`discount_approved_by` varchar(36),
	`appointment_id` varchar(36),
	`cash_session_id` varchar(36),
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `tickets_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `appointments` ADD CONSTRAINT `appointments_master_id_staff_id_fk` FOREIGN KEY (`master_id`) REFERENCES `staff`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `appointments` ADD CONSTRAINT `appointments_client_id_clients_id_fk` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `appointments` ADD CONSTRAINT `appointments_created_by_staff_id_fk` FOREIGN KEY (`created_by`) REFERENCES `staff`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `cash_movements` ADD CONSTRAINT `cash_movements_session_id_cash_sessions_id_fk` FOREIGN KEY (`session_id`) REFERENCES `cash_sessions`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `cash_movements` ADD CONSTRAINT `cash_movements_staff_id_staff_id_fk` FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `cash_sessions` ADD CONSTRAINT `cash_sessions_opened_by_staff_id_fk` FOREIGN KEY (`opened_by`) REFERENCES `staff`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `cash_sessions` ADD CONSTRAINT `cash_sessions_closed_by_staff_id_fk` FOREIGN KEY (`closed_by`) REFERENCES `staff`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `payments` ADD CONSTRAINT `payments_ticket_id_tickets_id_fk` FOREIGN KEY (`ticket_id`) REFERENCES `tickets`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sessions` ADD CONSTRAINT `sessions_staff_id_staff_id_fk` FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `stock_movements` ADD CONSTRAINT `stock_movements_product_id_products_id_fk` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `stock_movements` ADD CONSTRAINT `stock_movements_staff_id_staff_id_fk` FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `ticket_lines` ADD CONSTRAINT `ticket_lines_ticket_id_tickets_id_fk` FOREIGN KEY (`ticket_id`) REFERENCES `tickets`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `ticket_lines` ADD CONSTRAINT `ticket_lines_master_id_staff_id_fk` FOREIGN KEY (`master_id`) REFERENCES `staff`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `tickets` ADD CONSTRAINT `tickets_cashier_id_staff_id_fk` FOREIGN KEY (`cashier_id`) REFERENCES `staff`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `tickets` ADD CONSTRAINT `tickets_client_id_clients_id_fk` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `tickets` ADD CONSTRAINT `tickets_voided_by_staff_id_fk` FOREIGN KEY (`voided_by`) REFERENCES `staff`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `tickets` ADD CONSTRAINT `tickets_discount_approved_by_staff_id_fk` FOREIGN KEY (`discount_approved_by`) REFERENCES `staff`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `tickets` ADD CONSTRAINT `tickets_cash_session_id_cash_sessions_id_fk` FOREIGN KEY (`cash_session_id`) REFERENCES `cash_sessions`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `appt_day` ON `appointments` (`day`,`master_id`);--> statement-breakpoint
CREATE INDEX `clients_phone` ON `clients` (`phone`);--> statement-breakpoint
CREATE INDEX `pay_ticket` ON `payments` (`ticket_id`);--> statement-breakpoint
CREATE INDEX `moves_product` ON `stock_movements` (`product_id`);--> statement-breakpoint
CREATE INDEX `lines_ticket` ON `ticket_lines` (`ticket_id`);--> statement-breakpoint
CREATE INDEX `tickets_day` ON `tickets` (`day`);