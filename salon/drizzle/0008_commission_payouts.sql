ALTER TABLE `cash_movements` ADD `payee_id` varchar(36);--> statement-breakpoint
ALTER TABLE `cash_movements` ADD `pay_from` date;--> statement-breakpoint
ALTER TABLE `cash_movements` ADD `pay_to` date;--> statement-breakpoint
ALTER TABLE `cash_movements` ADD CONSTRAINT `cash_movements_payee_id_staff_id_fk` FOREIGN KEY (`payee_id`) REFERENCES `staff`(`id`) ON DELETE no action ON UPDATE no action;