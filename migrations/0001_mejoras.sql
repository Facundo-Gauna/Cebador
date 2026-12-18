CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_by` text,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`updated_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
ALTER TABLE `assignments` ADD `stage` text DEFAULT 'new' NOT NULL;--> statement-breakpoint
ALTER TABLE `assignments` ADD `internal_notes` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `assignments` ADD `reminded_at` integer;--> statement-breakpoint
ALTER TABLE `assignments` ADD `reminder_count` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX `assignments_stage_idx` ON `assignments` (`stage`);--> statement-breakpoint
ALTER TABLE `sections` ADD `condition` text;