CREATE TABLE `audit_events` (
	`id` bigint AUTO_INCREMENT NOT NULL,
	`project_id` varchar(36),
	`actor_id` varchar(36),
	`entity` varchar(40) NOT NULL,
	`entity_id` varchar(36),
	`action` varchar(40) NOT NULL,
	`data` json,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `audit_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `auth_tokens` (
	`token_hash` varchar(64) NOT NULL,
	`user_id` varchar(36) NOT NULL,
	`purpose` enum('invite','reset') NOT NULL,
	`expires_at` datetime NOT NULL,
	`used_at` datetime,
	CONSTRAINT `auth_tokens_token_hash` PRIMARY KEY(`token_hash`)
);
--> statement-breakpoint
CREATE TABLE `daily_log_companies` (
	`log_id` varchar(36) NOT NULL,
	`org_id` varchar(36) NOT NULL,
	`headcount` int NOT NULL DEFAULT 0,
	`work` text,
	CONSTRAINT `daily_log_companies_log_id_org_id_pk` PRIMARY KEY(`log_id`,`org_id`)
);
--> statement-breakpoint
CREATE TABLE `daily_logs` (
	`id` varchar(36) NOT NULL,
	`project_id` varchar(36) NOT NULL,
	`log_date` date NOT NULL,
	`summary` text,
	`priorities` text,
	`author_id` varchar(36) NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `daily_logs_id` PRIMARY KEY(`id`),
	CONSTRAINT `logs_project_date` UNIQUE(`project_id`,`log_date`)
);
--> statement-breakpoint
CREATE TABLE `document_versions` (
	`id` varchar(36) NOT NULL,
	`document_id` varchar(36) NOT NULL,
	`indice` varchar(10),
	`storage_path` varchar(255) NOT NULL,
	`file_name` varchar(255) NOT NULL,
	`mime_type` varchar(120) NOT NULL,
	`size_bytes` bigint NOT NULL,
	`note` text,
	`uploaded_by` varchar(36) NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `document_versions_id` PRIMARY KEY(`id`),
	CONSTRAINT `dv_path` UNIQUE(`storage_path`)
);
--> statement-breakpoint
CREATE TABLE `documents` (
	`id` varchar(36) NOT NULL,
	`project_id` varchar(36) NOT NULL,
	`category` enum('plans','plans_autorises','planning','rapport','cr_reunion','pv_bet','photo','dossier','marche','devis','courrier','situation','pv_reception','doe','autre') NOT NULL,
	`title` varchar(255) NOT NULL,
	`dossier_id` varchar(36),
	`lot_id` varchar(36),
	`entity_type` varchar(30),
	`entity_id` varchar(36),
	`created_by` varchar(36) NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `documents_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `dossier_steps` (
	`id` varchar(36) NOT NULL,
	`dossier_id` varchar(36) NOT NULL,
	`project_id` varchar(36) NOT NULL,
	`title` varchar(200) NOT NULL,
	`sort` int NOT NULL DEFAULT 0,
	`status` enum('a_faire','en_cours','fait','bloque') NOT NULL DEFAULT 'a_faire',
	`done_date` date,
	`due_date` date,
	`note` text,
	`updated_by` varchar(36),
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `dossier_steps_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `dossiers` (
	`id` varchar(36) NOT NULL,
	`project_id` varchar(36) NOT NULL,
	`type` enum('autorisation','electricite','eau','autre') NOT NULL,
	`title` varchar(160) NOT NULL,
	`concerned_org_id` varchar(36),
	`notes` text,
	`sort` int NOT NULL DEFAULT 0,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `dossiers_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `email_outbox` (
	`id` varchar(36) NOT NULL,
	`to_email` varchar(190) NOT NULL,
	`subject` varchar(255) NOT NULL,
	`body_text` text NOT NULL,
	`ics_content` text,
	`status` enum('en_attente','envoye','echec') NOT NULL DEFAULT 'en_attente',
	`error` text,
	`sent_at` datetime,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `email_outbox_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `lots` (
	`id` varchar(36) NOT NULL,
	`project_id` varchar(36) NOT NULL,
	`code` varchar(20),
	`name` varchar(160) NOT NULL,
	`contractor_org_id` varchar(36),
	`bet_org_id` varchar(36),
	`weight` decimal(8,2) NOT NULL DEFAULT 1,
	`sort` int NOT NULL DEFAULT 0,
	CONSTRAINT `lots_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `meeting_actions` (
	`id` varchar(36) NOT NULL,
	`meeting_id` varchar(36) NOT NULL,
	`project_id` varchar(36) NOT NULL,
	`lot_id` varchar(36),
	`text` text NOT NULL,
	`owner_org_id` varchar(36),
	`owner_name` varchar(160),
	`due_date` date,
	`done` boolean NOT NULL DEFAULT false,
	`done_at` datetime,
	CONSTRAINT `meeting_actions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `meeting_participants` (
	`id` varchar(36) NOT NULL,
	`meeting_id` varchar(36) NOT NULL,
	`user_id` varchar(36),
	`name` varchar(160) NOT NULL,
	`email` varchar(190),
	`org_id` varchar(36),
	`attendance` enum('invite','present','absent','excuse') NOT NULL DEFAULT 'invite',
	CONSTRAINT `meeting_participants_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `meetings` (
	`id` varchar(36) NOT NULL,
	`project_id` varchar(36) NOT NULL,
	`type` enum('kickoff','chantier','coordination','visite_client','visite_bet','commission','reception','autre') NOT NULL DEFAULT 'chantier',
	`title` varchar(200) NOT NULL,
	`starts_at` datetime NOT NULL,
	`duration_min` int NOT NULL DEFAULT 60,
	`location` varchar(200),
	`agenda` text,
	`status` enum('planifiee','tenue','annulee') NOT NULL DEFAULT 'planifiee',
	`minutes` json,
	`reminder_3d_sent_at` datetime,
	`reminder_24h_sent_at` datetime,
	`created_by` varchar(36) NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `meetings_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `organizations` (
	`id` varchar(36) NOT NULL,
	`name` varchar(160) NOT NULL,
	`type` enum('chattal','client','entreprise','bet','architecte') NOT NULL,
	`trade` varchar(120),
	`phone` varchar(40),
	`email` varchar(190),
	`active` boolean NOT NULL DEFAULT true,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `organizations_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `progress_updates` (
	`id` varchar(36) NOT NULL,
	`project_id` varchar(36) NOT NULL,
	`task_id` varchar(36) NOT NULL,
	`source` enum('declaration','constat') NOT NULL,
	`pct` decimal(5,2) NOT NULL,
	`kept_pct` decimal(5,2),
	`note` text,
	`status` enum('soumis','valide','rejete') NOT NULL DEFAULT 'soumis',
	`submitted_by` varchar(36) NOT NULL,
	`submitted_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`reviewed_by` varchar(36),
	`reviewed_at` datetime,
	`review_note` text,
	CONSTRAINT `progress_updates_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `project_members` (
	`project_id` varchar(36) NOT NULL,
	`user_id` varchar(36) NOT NULL,
	`role` enum('chattal','client','architecte','bet','entreprise') NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `project_members_project_id_user_id_pk` PRIMARY KEY(`project_id`,`user_id`)
);
--> statement-breakpoint
CREATE TABLE `projects` (
	`id` varchar(36) NOT NULL,
	`code` varchar(40) NOT NULL,
	`name` varchar(160) NOT NULL,
	`format` varchar(60) NOT NULL DEFAULT 'Carrefour Market',
	`city` varchar(80),
	`address` varchar(255),
	`client_org_id` varchar(36) NOT NULL,
	`phase` enum('lancement','etudes','travaux','pre_reception','apres_ouverture','cloture') NOT NULL DEFAULT 'lancement',
	`kickoff_date` date,
	`start_date` date,
	`target_opening_date` date,
	`opening_date` date,
	`closed_at` date,
	`notes` text,
	`created_by` varchar(36),
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `projects_id` PRIMARY KEY(`id`),
	CONSTRAINT `projects_code` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `reserve_events` (
	`id` varchar(36) NOT NULL,
	`reserve_id` varchar(36) NOT NULL,
	`actor_id` varchar(36) NOT NULL,
	`from_status` enum('ouverte','en_cours','a_verifier','levee'),
	`to_status` enum('ouverte','en_cours','a_verifier','levee') NOT NULL,
	`comment` text,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `reserve_events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `reserves` (
	`id` varchar(36) NOT NULL,
	`project_id` varchar(36) NOT NULL,
	`lot_id` varchar(36) NOT NULL,
	`title` varchar(255) NOT NULL,
	`description` text,
	`zone` varchar(120),
	`severity` enum('mineure','moyenne','majeure') NOT NULL DEFAULT 'moyenne',
	`due_date` date,
	`status` enum('ouverte','en_cours','a_verifier','levee') NOT NULL DEFAULT 'ouverte',
	`created_by` varchar(36) NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	`closed_by` varchar(36),
	`closed_at` datetime,
	CONSTRAINT `reserves_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`token_hash` varchar(64) NOT NULL,
	`user_id` varchar(36) NOT NULL,
	`expires_at` datetime NOT NULL,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `sessions_token_hash` PRIMARY KEY(`token_hash`)
);
--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` varchar(36) NOT NULL,
	`project_id` varchar(36) NOT NULL,
	`lot_id` varchar(36) NOT NULL,
	`title` varchar(255) NOT NULL,
	`zone` varchar(120),
	`start_date` date,
	`end_date` date,
	`weight` decimal(8,2) NOT NULL DEFAULT 1,
	`verified` decimal(5,2) NOT NULL DEFAULT 0,
	`remarks` text,
	`is_extra` boolean NOT NULL DEFAULT false,
	`sort` int NOT NULL DEFAULT 0,
	`updated_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `tasks_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` varchar(36) NOT NULL,
	`email` varchar(190) NOT NULL,
	`full_name` varchar(160) NOT NULL,
	`phone` varchar(40),
	`org_id` varchar(36) NOT NULL,
	`access` enum('manager','standard') NOT NULL DEFAULT 'standard',
	`password_hash` varchar(255),
	`locale` enum('fr','ar','en') NOT NULL DEFAULT 'fr',
	`active` boolean NOT NULL DEFAULT true,
	`last_login_at` datetime,
	`created_at` datetime NOT NULL DEFAULT CURRENT_TIMESTAMP,
	CONSTRAINT `users_id` PRIMARY KEY(`id`),
	CONSTRAINT `users_email` UNIQUE(`email`)
);
--> statement-breakpoint
ALTER TABLE `auth_tokens` ADD CONSTRAINT `auth_tokens_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `daily_log_companies` ADD CONSTRAINT `daily_log_companies_log_id_daily_logs_id_fk` FOREIGN KEY (`log_id`) REFERENCES `daily_logs`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `daily_log_companies` ADD CONSTRAINT `daily_log_companies_org_id_organizations_id_fk` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `daily_logs` ADD CONSTRAINT `daily_logs_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `daily_logs` ADD CONSTRAINT `daily_logs_author_id_users_id_fk` FOREIGN KEY (`author_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `document_versions` ADD CONSTRAINT `document_versions_document_id_documents_id_fk` FOREIGN KEY (`document_id`) REFERENCES `documents`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `document_versions` ADD CONSTRAINT `document_versions_uploaded_by_users_id_fk` FOREIGN KEY (`uploaded_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `documents` ADD CONSTRAINT `documents_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `documents` ADD CONSTRAINT `documents_dossier_id_dossiers_id_fk` FOREIGN KEY (`dossier_id`) REFERENCES `dossiers`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `documents` ADD CONSTRAINT `documents_lot_id_lots_id_fk` FOREIGN KEY (`lot_id`) REFERENCES `lots`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `documents` ADD CONSTRAINT `documents_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `dossier_steps` ADD CONSTRAINT `dossier_steps_dossier_id_dossiers_id_fk` FOREIGN KEY (`dossier_id`) REFERENCES `dossiers`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `dossier_steps` ADD CONSTRAINT `dossier_steps_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `dossier_steps` ADD CONSTRAINT `dossier_steps_updated_by_users_id_fk` FOREIGN KEY (`updated_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `dossiers` ADD CONSTRAINT `dossiers_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `dossiers` ADD CONSTRAINT `dossiers_concerned_org_id_organizations_id_fk` FOREIGN KEY (`concerned_org_id`) REFERENCES `organizations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `lots` ADD CONSTRAINT `lots_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `lots` ADD CONSTRAINT `lots_contractor_org_id_organizations_id_fk` FOREIGN KEY (`contractor_org_id`) REFERENCES `organizations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `lots` ADD CONSTRAINT `lots_bet_org_id_organizations_id_fk` FOREIGN KEY (`bet_org_id`) REFERENCES `organizations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `meeting_actions` ADD CONSTRAINT `meeting_actions_meeting_id_meetings_id_fk` FOREIGN KEY (`meeting_id`) REFERENCES `meetings`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `meeting_actions` ADD CONSTRAINT `meeting_actions_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `meeting_actions` ADD CONSTRAINT `meeting_actions_lot_id_lots_id_fk` FOREIGN KEY (`lot_id`) REFERENCES `lots`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `meeting_actions` ADD CONSTRAINT `meeting_actions_owner_org_id_organizations_id_fk` FOREIGN KEY (`owner_org_id`) REFERENCES `organizations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `meeting_participants` ADD CONSTRAINT `meeting_participants_meeting_id_meetings_id_fk` FOREIGN KEY (`meeting_id`) REFERENCES `meetings`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `meeting_participants` ADD CONSTRAINT `meeting_participants_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `meeting_participants` ADD CONSTRAINT `meeting_participants_org_id_organizations_id_fk` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `meetings` ADD CONSTRAINT `meetings_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `meetings` ADD CONSTRAINT `meetings_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `progress_updates` ADD CONSTRAINT `progress_updates_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `progress_updates` ADD CONSTRAINT `progress_updates_task_id_tasks_id_fk` FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `progress_updates` ADD CONSTRAINT `progress_updates_submitted_by_users_id_fk` FOREIGN KEY (`submitted_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `progress_updates` ADD CONSTRAINT `progress_updates_reviewed_by_users_id_fk` FOREIGN KEY (`reviewed_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `project_members` ADD CONSTRAINT `project_members_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `project_members` ADD CONSTRAINT `project_members_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `projects` ADD CONSTRAINT `projects_client_org_id_organizations_id_fk` FOREIGN KEY (`client_org_id`) REFERENCES `organizations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reserve_events` ADD CONSTRAINT `reserve_events_reserve_id_reserves_id_fk` FOREIGN KEY (`reserve_id`) REFERENCES `reserves`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reserve_events` ADD CONSTRAINT `reserve_events_actor_id_users_id_fk` FOREIGN KEY (`actor_id`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reserves` ADD CONSTRAINT `reserves_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reserves` ADD CONSTRAINT `reserves_lot_id_lots_id_fk` FOREIGN KEY (`lot_id`) REFERENCES `lots`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reserves` ADD CONSTRAINT `reserves_created_by_users_id_fk` FOREIGN KEY (`created_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reserves` ADD CONSTRAINT `reserves_closed_by_users_id_fk` FOREIGN KEY (`closed_by`) REFERENCES `users`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sessions` ADD CONSTRAINT `sessions_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `tasks` ADD CONSTRAINT `tasks_project_id_projects_id_fk` FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `tasks` ADD CONSTRAINT `tasks_lot_id_lots_id_fk` FOREIGN KEY (`lot_id`) REFERENCES `lots`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `users` ADD CONSTRAINT `users_org_id_organizations_id_fk` FOREIGN KEY (`org_id`) REFERENCES `organizations`(`id`) ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `audit_project` ON `audit_events` (`project_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `dv_document` ON `document_versions` (`document_id`);--> statement-breakpoint
CREATE INDEX `docs_project_cat` ON `documents` (`project_id`,`category`);--> statement-breakpoint
CREATE INDEX `docs_entity` ON `documents` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE INDEX `steps_dossier` ON `dossier_steps` (`dossier_id`);--> statement-breakpoint
CREATE INDEX `steps_project` ON `dossier_steps` (`project_id`);--> statement-breakpoint
CREATE INDEX `dossiers_project` ON `dossiers` (`project_id`);--> statement-breakpoint
CREATE INDEX `outbox_status` ON `email_outbox` (`status`);--> statement-breakpoint
CREATE INDEX `lots_project` ON `lots` (`project_id`);--> statement-breakpoint
CREATE INDEX `ma_project_done` ON `meeting_actions` (`project_id`,`done`);--> statement-breakpoint
CREATE INDEX `mp_meeting` ON `meeting_participants` (`meeting_id`);--> statement-breakpoint
CREATE INDEX `meet_project` ON `meetings` (`project_id`);--> statement-breakpoint
CREATE INDEX `meet_starts` ON `meetings` (`starts_at`);--> statement-breakpoint
CREATE INDEX `pu_project_status` ON `progress_updates` (`project_id`,`status`);--> statement-breakpoint
CREATE INDEX `pu_task` ON `progress_updates` (`task_id`);--> statement-breakpoint
CREATE INDEX `pm_user` ON `project_members` (`user_id`);--> statement-breakpoint
CREATE INDEX `rev_reserve` ON `reserve_events` (`reserve_id`);--> statement-breakpoint
CREATE INDEX `res_project_status` ON `reserves` (`project_id`,`status`);--> statement-breakpoint
CREATE INDEX `tasks_project` ON `tasks` (`project_id`);--> statement-breakpoint
CREATE INDEX `tasks_lot` ON `tasks` (`lot_id`);