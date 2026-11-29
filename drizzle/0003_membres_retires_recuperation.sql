CREATE TABLE `recovery_links` (
	`member_id` text PRIMARY KEY NOT NULL,
	`token_hash` text NOT NULL,
	`created_by` text,
	`created_at` text NOT NULL,
	`used_at` text,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `recovery_links_token_hash_unique` ON `recovery_links` (`token_hash`);--> statement-breakpoint
DROP INDEX `members_household_tint_unique`;--> statement-breakpoint
ALTER TABLE `members` ADD `removed_at` text;--> statement-breakpoint
CREATE UNIQUE INDEX `members_household_tint_unique` ON `members` (`household_id`,`tint`) WHERE "members"."removed_at" is null;