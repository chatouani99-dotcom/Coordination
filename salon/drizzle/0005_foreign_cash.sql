ALTER TABLE `cash_sessions` ADD `foreign` json;--> statement-breakpoint
ALTER TABLE `payments` ADD `currency` varchar(3);--> statement-breakpoint
ALTER TABLE `payments` ADD `foreign_cents` int;--> statement-breakpoint
ALTER TABLE `payments` ADD `rate_cents` int;--> statement-breakpoint
ALTER TABLE `payments` ADD `change_cents` int;