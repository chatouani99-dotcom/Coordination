ALTER TABLE `dossiers` MODIFY COLUMN `type` enum('autorisation','electricite','eau','essais','reception','autre') NOT NULL;--> statement-breakpoint
ALTER TABLE `dossier_steps` ADD `deliverable` varchar(200);--> statement-breakpoint
ALTER TABLE `dossiers` ADD `shared` boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `tasks` ADD `status_note` text;--> statement-breakpoint
ALTER TABLE `tasks` ADD `responsible` varchar(160);--> statement-breakpoint
ALTER TABLE `tasks` ADD `priority` enum('normale','haute','critique') DEFAULT 'normale' NOT NULL;