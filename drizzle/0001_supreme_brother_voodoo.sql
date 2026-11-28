ALTER TABLE `members` ADD `avatar_emoji` text;--> statement-breakpoint
ALTER TABLE `members` ADD `theme` text DEFAULT 'auto' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `members_household_tint_unique` ON `members` (`household_id`,`tint`);