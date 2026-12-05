ALTER TABLE `tickets` MODIFY COLUMN `kind` enum('normal','gift','staff','master','free') NOT NULL DEFAULT 'normal';--> statement-breakpoint
ALTER TABLE `ticket_lines` ADD `commission_cents` int;