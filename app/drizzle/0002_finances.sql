CREATE TABLE `amendments` (
	`id` varchar(36) NOT NULL,
	`po_id` varchar(36) NOT NULL,
	`project_id` varchar(36) NOT NULL,
	`number` varchar(60),
	`amendment_date` date,
	`object` varchar(255) NOT NULL,
	`amount_ht` decimal(14,2) NOT NULL,
	`status` enum('propose','valide','signe') NOT NULL DEFAULT 'propose',
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `amendments_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `prorata_expenses` (
	`id` varchar(36) NOT NULL,
	`project_id` varchar(36) NOT NULL,
	`label` varchar(200) NOT NULL,
	`expense_date` date,
	`amount_ht` decimal(14,2) NOT NULL,
	`created_by` varchar(36) NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `prorata_expenses_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `purchase_orders` (
	`id` varchar(36) NOT NULL,
	`project_id` varchar(36) NOT NULL,
	`org_id` varchar(36) NOT NULL,
	`lot_id` varchar(36),
	`number` varchar(60),
	`order_date` date,
	`object` varchar(255),
	`amount_ht` decimal(14,2) NOT NULL DEFAULT 0,
	`vat_rate` decimal(5,2) NOT NULL DEFAULT 20,
	`retention_pct` decimal(5,2) NOT NULL DEFAULT 10,
	`prorate_pct` decimal(5,2) NOT NULL DEFAULT 0,
	`status` enum('preparation','emis','signe') NOT NULL DEFAULT 'emis',
	`notes` text,
	`created_by` varchar(36) NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `purchase_orders_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `statements` (
	`id` varchar(36) NOT NULL,
	`po_id` varchar(36) NOT NULL,
	`project_id` varchar(36) NOT NULL,
	`number` int NOT NULL,
	`statement_date` date NOT NULL,
	`cumulative_ht` decimal(14,2) NOT NULL,
	`retention_ht` decimal(14,2) NOT NULL DEFAULT 0,
	`prorata_ht` decimal(14,2) NOT NULL DEFAULT 0,
	`advance_ht` decimal(14,2) NOT NULL DEFAULT 0,
	`penalties_ht` decimal(14,2) NOT NULL DEFAULT 0,
	`is_final` boolean NOT NULL DEFAULT false,
	`status` enum('recu','verifie','valide','facture','paye') NOT NULL DEFAULT 'recu',
	`verified_on` date,
	`validated_on` date,
	`invoiced_on` date,
	`paid_on` date,
	`status_by` varchar(36),
	`note` text,
	`created_by` varchar(36) NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `statements_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `amendments` ADD CONSTRAINT `amendments_po_id_purchase_orders_id_fk` FOREIGN KEY (`po_id`) REFERENCES `purchase_orders`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `amendments` ADD CONSTRAINT `amendments_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `prorata_expenses` ADD CONSTRAINT `prorata_expenses_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `prorata_expenses` ADD CONSTRAINT `prorata_expenses_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `purchase_orders` ADD CONSTRAINT `purchase_orders_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `purchase_orders` ADD CONSTRAINT `purchase_orders_org_id_organizations_id_fk` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `purchase_orders` ADD CONSTRAINT `purchase_orders_lot_id_lots_id_fk` FOREIGN KEY (`lot_id`) REFERENCES `lots`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `purchase_orders` ADD CONSTRAINT `purchase_orders_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `statements` ADD CONSTRAINT `statements_po_id_purchase_orders_id_fk` FOREIGN KEY (`po_id`) REFERENCES `purchase_orders`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `statements` ADD CONSTRAINT `statements_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `statements` ADD CONSTRAINT `statements_status_by_users_id_fk` FOREIGN KEY (`status_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `statements` ADD CONSTRAINT `statements_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `am_po` ON `amendments` (`po_id`);--> statement-breakpoint
CREATE INDEX `pe_project` ON `prorata_expenses` (`project_id`);--> statement-breakpoint
CREATE INDEX `po_project` ON `purchase_orders` (`project_id`);--> statement-breakpoint
CREATE INDEX `st_po` ON `statements` (`po_id`);--> statement-breakpoint
CREATE INDEX `st_project` ON `statements` (`project_id`);