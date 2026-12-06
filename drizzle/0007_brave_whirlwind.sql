ALTER TABLE `households` ADD `quiet_start_hour` integer DEFAULT 21 NOT NULL;--> statement-breakpoint
ALTER TABLE `households` ADD `quiet_end_hour` integer DEFAULT 8 NOT NULL;--> statement-breakpoint
ALTER TABLE `households` ADD `validation_rule` text DEFAULT 'any_other_member' NOT NULL;