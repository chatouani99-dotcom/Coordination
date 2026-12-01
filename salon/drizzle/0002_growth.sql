CREATE TABLE `client_packages` (
	`id` varchar(36) NOT NULL,
	`client_id` varchar(36) NOT NULL,
	`package_id` varchar(36),
	`name` varchar(120) NOT NULL,
	`service_id` varchar(36) NOT NULL,
	`sessions_total` int NOT NULL,
	`sessions_left` int NOT NULL,
	`unit_value_cents` int NOT NULL,
	`sold_ticket_id` int,
	`expires_on` date,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `client_packages_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `loyalty_moves` (
	`id` varchar(36) NOT NULL,
	`client_id` varchar(36) NOT NULL,
	`delta` int NOT NULL,
	`ticket_id` int,
	`reason` varchar(40) NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `loyalty_moves_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `packages` (
	`id` varchar(36) NOT NULL,
	`name` varchar(120) NOT NULL,
	`service_id` varchar(36) NOT NULL,
	`sessions` int NOT NULL,
	`price_cents` int NOT NULL,
	`valid_days` int NOT NULL DEFAULT 180,
	`active` boolean NOT NULL DEFAULT true,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `packages_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` varchar(60) NOT NULL,
	`value` json NOT NULL,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `settings_key` PRIMARY KEY(`key`)
);
--> statement-breakpoint
CREATE TABLE `staff_breaks` (
	`id` varchar(36) NOT NULL,
	`staff_id` varchar(36) NOT NULL,
	`weekday` int,
	`day` date,
	`start_min` int NOT NULL,
	`end_min` int NOT NULL,
	`label` varchar(80),
	CONSTRAINT `staff_breaks_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `staff_hours` (
	`id` varchar(36) NOT NULL,
	`staff_id` varchar(36) NOT NULL,
	`weekday` int NOT NULL,
	`start_min` int NOT NULL,
	`end_min` int NOT NULL,
	CONSTRAINT `staff_hours_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `throttle` (
	`key` varchar(120) NOT NULL,
	`count` int NOT NULL DEFAULT 0,
	`window_start` datetime NOT NULL,
	`locked_until` datetime,
	CONSTRAINT `throttle_key` PRIMARY KEY(`key`)
);
--> statement-breakpoint
CREATE TABLE `vouchers` (
	`id` varchar(36) NOT NULL,
	`code` varchar(16) NOT NULL,
	`initial_cents` int NOT NULL,
	`balance_cents` int NOT NULL,
	`sold_ticket_id` int,
	`note` varchar(120),
	`expires_on` date,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `vouchers_id` PRIMARY KEY(`id`),
	CONSTRAINT `vouchers_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
ALTER TABLE `appointments` MODIFY COLUMN `status` enum('booked','arrived','done','noshow','cancelled','pending') NOT NULL DEFAULT 'booked';--> statement-breakpoint
ALTER TABLE `appointments` MODIFY COLUMN `created_by` varchar(36);--> statement-breakpoint
ALTER TABLE `payments` MODIFY COLUMN `method` enum('cash','card','transfer','voucher','package','points') NOT NULL;--> statement-breakpoint
ALTER TABLE `ticket_lines` MODIFY COLUMN `kind` enum('service','product','voucher','package') NOT NULL;--> statement-breakpoint
ALTER TABLE `appointments` ADD `source` enum('desk','online') DEFAULT 'desk' NOT NULL;--> statement-breakpoint
ALTER TABLE `appointments` ADD `reminded_at` datetime;--> statement-breakpoint
ALTER TABLE `clients` ADD `points` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `payments` ADD `voucher_id` varchar(36);--> statement-breakpoint
ALTER TABLE `ticket_lines` ADD `client_package_id` varchar(36);--> statement-breakpoint
ALTER TABLE `tickets` ADD `points_earned` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `client_packages` ADD CONSTRAINT `client_packages_client_id_clients_id_fk` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `loyalty_moves` ADD CONSTRAINT `loyalty_moves_client_id_clients_id_fk` FOREIGN KEY (`client_id`) REFERENCES `clients`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `packages` ADD CONSTRAINT `packages_service_id_services_id_fk` FOREIGN KEY (`service_id`) REFERENCES `services`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `staff_breaks` ADD CONSTRAINT `staff_breaks_staff_id_staff_id_fk` FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `staff_hours` ADD CONSTRAINT `staff_hours_staff_id_staff_id_fk` FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `cp_client` ON `client_packages` (`client_id`);--> statement-breakpoint
CREATE INDEX `loyalty_client` ON `loyalty_moves` (`client_id`);--> statement-breakpoint
CREATE INDEX `breaks_staff` ON `staff_breaks` (`staff_id`);--> statement-breakpoint
CREATE INDEX `hours_staff` ON `staff_hours` (`staff_id`);