CREATE TABLE `tips` (
	`id` varchar(36) NOT NULL,
	`ticket_id` int NOT NULL,
	`staff_id` varchar(36) NOT NULL,
	`amount_cents` int NOT NULL,
	`method` enum('cash','card','transfer') NOT NULL,
	`drawer_cents` int NOT NULL DEFAULT 0,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `tips_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `tips` ADD CONSTRAINT `tips_ticket_id_tickets_id_fk` FOREIGN KEY (`ticket_id`) REFERENCES `tickets`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `tips` ADD CONSTRAINT `tips_staff_id_staff_id_fk` FOREIGN KEY (`staff_id`) REFERENCES `staff`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `tips_ticket` ON `tips` (`ticket_id`);--> statement-breakpoint
CREATE INDEX `tips_staff` ON `tips` (`staff_id`);