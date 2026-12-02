CREATE TABLE `task_step_checks` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`task_id` text NOT NULL,
	`cycle_id` text NOT NULL,
	`step_id` text NOT NULL,
	`checked_by_member_id` text NOT NULL,
	`checked_at` text NOT NULL,
	`is_help` integer NOT NULL,
	`unchecked_at` text,
	`unchecked_by_member_id` text,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`checked_by_member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`unchecked_by_member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `task_step_checks_household_idx` ON `task_step_checks` (`household_id`);--> statement-breakpoint
CREATE INDEX `task_step_checks_task_idx` ON `task_step_checks` (`task_id`);--> statement-breakpoint
CREATE INDEX `task_step_checks_cycle_idx` ON `task_step_checks` (`cycle_id`);--> statement-breakpoint
CREATE TABLE `task_steps` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`task_id` text NOT NULL,
	`position` integer NOT NULL,
	`label` text NOT NULL,
	`owner_id` text NOT NULL,
	`delay_minutes` integer NOT NULL,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `task_steps_household_idx` ON `task_steps` (`household_id`);--> statement-breakpoint
CREATE INDEX `task_steps_task_idx` ON `task_steps` (`task_id`);--> statement-breakpoint
CREATE INDEX `task_steps_owner_idx` ON `task_steps` (`owner_id`);--> statement-breakpoint
ALTER TABLE `task_completions` ADD `cycle_id` text;