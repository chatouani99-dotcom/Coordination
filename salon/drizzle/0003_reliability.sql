CREATE TABLE `error_log` (
	`id` varchar(36) NOT NULL,
	`place` varchar(80) NOT NULL,
	`message` varchar(600) NOT NULL,
	`detail` text,
	`staff_id` varchar(36),
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `error_log_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `tickets` ADD `client_key` varchar(40);--> statement-breakpoint
ALTER TABLE `tickets` ADD CONSTRAINT `tickets_client_key_unique` UNIQUE(`client_key`);