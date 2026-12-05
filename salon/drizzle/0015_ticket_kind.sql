ALTER TABLE `tickets` ADD `kind` enum('normal','gift','staff') DEFAULT 'normal' NOT NULL;--> statement-breakpoint
ALTER TABLE `tickets` ADD `kind_note` varchar(200);