CREATE TABLE `po_lines` (
	`id` varchar(36) NOT NULL,
	`po_id` varchar(36) NOT NULL,
	`project_id` varchar(36) NOT NULL,
	`sort` int NOT NULL DEFAULT 0,
	`ref` varchar(30),
	`label` varchar(400) NOT NULL,
	`unit` varchar(20),
	`qty` decimal(14,3) NOT NULL DEFAULT 0,
	`unit_price` decimal(14,2) NOT NULL DEFAULT 0,
	CONSTRAINT `po_lines_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `statement_lines` (
	`statement_id` varchar(36) NOT NULL,
	`po_line_id` varchar(36) NOT NULL,
	`cumulative_qty` decimal(14,3) NOT NULL DEFAULT 0,
	CONSTRAINT `statement_lines_statement_id_po_line_id_pk` PRIMARY KEY(`statement_id`,`po_line_id`)
);
--> statement-breakpoint
ALTER TABLE `purchase_orders` ADD `retention_released_ht` decimal(14,2) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `purchase_orders` ADD `retention_released_on` date;--> statement-breakpoint
ALTER TABLE `purchase_orders` ADD `retention_paid_on` date;--> statement-breakpoint
ALTER TABLE `statements` ADD `off_lines_ht` decimal(14,2) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `po_lines` ADD CONSTRAINT `po_lines_po_id_purchase_orders_id_fk` FOREIGN KEY (`po_id`) REFERENCES `purchase_orders`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `po_lines` ADD CONSTRAINT `po_lines_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `statement_lines` ADD CONSTRAINT `statement_lines_statement_id_statements_id_fk` FOREIGN KEY (`statement_id`) REFERENCES `statements`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `statement_lines` ADD CONSTRAINT `statement_lines_po_line_id_po_lines_id_fk` FOREIGN KEY (`po_line_id`) REFERENCES `po_lines`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `pol_po` ON `po_lines` (`po_id`);