CREATE TABLE `catalog_movies` (
	`id` integer PRIMARY KEY NOT NULL,
	`payload` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `room_invites` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`expires_at` text NOT NULL,
	`created_by` text NOT NULL,
	`used_by` text,
	`used_at` text
);
--> statement-breakpoint
CREATE TABLE `room_members` (
	`user_id` text PRIMARY KEY NOT NULL,
	`role` text NOT NULL,
	`joined_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `one_member_per_role` ON `room_members` (`role`);--> statement-breakpoint
CREATE TABLE `room_state` (
	`id` integer PRIMARY KEY NOT NULL,
	`revision` integer DEFAULT 0 NOT NULL,
	`payload` text NOT NULL,
	`updated_at` text NOT NULL
);
