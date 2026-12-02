CREATE TABLE `task_completions` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`task_id` text NOT NULL,
	`completed_by_member_id` text NOT NULL,
	`completed_at` text NOT NULL,
	`is_help` integer NOT NULL,
	`cancelled_at` text,
	`cancelled_by_member_id` text,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`completed_by_member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`cancelled_by_member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `task_completions_household_idx` ON `task_completions` (`household_id`);--> statement-breakpoint
CREATE INDEX `task_completions_task_idx` ON `task_completions` (`task_id`);--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`household_id` text NOT NULL,
	`owner_id` text NOT NULL,
	`title` text NOT NULL,
	`emoji` text NOT NULL,
	`kind` text NOT NULL,
	`schedule_kind` text,
	`schedule_weekdays` text,
	`schedule_interval_days` integer,
	`schedule_effective_from` text NOT NULL,
	`start_date` text NOT NULL,
	`max_delay_days` integer,
	`due_date` text,
	`trigger` text NOT NULL,
	`weight_execution` integer NOT NULL,
	`weight_thinking` integer NOT NULL,
	`created_at` text NOT NULL,
	`deleted_at` text,
	FOREIGN KEY (`household_id`) REFERENCES `households`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`owner_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `tasks_household_idx` ON `tasks` (`household_id`);--> statement-breakpoint
CREATE INDEX `tasks_owner_idx` ON `tasks` (`owner_id`);