ALTER TABLE `purchase_orders` MODIFY COLUMN `prorate_pct` decimal(5,2) NOT NULL DEFAULT 2;--> statement-breakpoint
ALTER TABLE `purchase_orders` MODIFY COLUMN `status` enum('devis','devis_valide','preparation','emis','signe') NOT NULL DEFAULT 'emis';--> statement-breakpoint
ALTER TABLE `projects` ADD `trc_total` decimal(14,2) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `projects` ADD `prorata_holder_org_id` varchar(36);--> statement-breakpoint
ALTER TABLE `purchase_orders` ADD `prorata_paid_on` date;--> statement-breakpoint
ALTER TABLE `statements` ADD `trc_ht` decimal(14,2) DEFAULT 0 NOT NULL;