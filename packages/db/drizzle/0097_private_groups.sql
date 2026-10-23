CREATE TABLE `groupActivities` (
	`id` text PRIMARY KEY NOT NULL,
	`groupId` text NOT NULL,
	`actorId` text,
	`kind` text NOT NULL,
	`articleId` text,
	`mentions` text DEFAULT '[]' NOT NULL,
	`createdAt` integer NOT NULL,
	FOREIGN KEY (`groupId`) REFERENCES `sharingGroups`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`actorId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`articleId`) REFERENCES `groupArticles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `groupActivities_group_date_idx` ON `groupActivities` (`groupId`,`createdAt`);--> statement-breakpoint
CREATE TABLE `groupArticles` (
	`id` text PRIMARY KEY NOT NULL,
	`groupId` text NOT NULL,
	`sourceBookmarkId` text,
	`sharedBy` text,
	`title` text NOT NULL,
	`url` text,
	`bodyMarkdown` text NOT NULL,
	`summary` text DEFAULT '' NOT NULL,
	`sharedNote` text DEFAULT '' NOT NULL,
	`sharedHighlights` text DEFAULT '[]' NOT NULL,
	`topic` text DEFAULT '' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`createdAt` integer NOT NULL,
	`modifiedAt` integer,
	FOREIGN KEY (`groupId`) REFERENCES `sharingGroups`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`sourceBookmarkId`) REFERENCES `bookmarks`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`sharedBy`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `groupArticles_group_idx` ON `groupArticles` (`groupId`);--> statement-breakpoint
CREATE UNIQUE INDEX `groupArticles_source_unique` ON `groupArticles` (`groupId`,`sourceBookmarkId`);--> statement-breakpoint
CREATE TABLE `groupComments` (
	`id` text PRIMARY KEY NOT NULL,
	`groupId` text NOT NULL,
	`articleId` text NOT NULL,
	`parentId` text,
	`userId` text,
	`body` text NOT NULL,
	`mentions` text DEFAULT '[]' NOT NULL,
	`createdAt` integer NOT NULL,
	FOREIGN KEY (`groupId`) REFERENCES `sharingGroups`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`articleId`) REFERENCES `groupArticles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`parentId`) REFERENCES `groupComments`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `groupComments_article_idx` ON `groupComments` (`articleId`);--> statement-breakpoint
CREATE TABLE `groupInvites` (
	`id` text PRIMARY KEY NOT NULL,
	`groupId` text NOT NULL,
	`tokenHash` text NOT NULL,
	`role` text NOT NULL,
	`expiresAt` integer NOT NULL,
	`remainingUses` integer NOT NULL,
	`revokedAt` integer,
	`createdAt` integer NOT NULL,
	FOREIGN KEY (`groupId`) REFERENCES `sharingGroups`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `groupInvites_tokenHash_unique` ON `groupInvites` (`tokenHash`);--> statement-breakpoint
CREATE TABLE `groupMembers` (
	`groupId` text NOT NULL,
	`userId` text NOT NULL,
	`role` text NOT NULL,
	`notifications` text DEFAULT 'all' NOT NULL,
	`lastReadAt` integer,
	`createdAt` integer NOT NULL,
	PRIMARY KEY(`groupId`, `userId`),
	FOREIGN KEY (`groupId`) REFERENCES `sharingGroups`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `groupMembers_user_idx` ON `groupMembers` (`userId`);--> statement-breakpoint
CREATE TABLE `groupNotes` (
	`id` text PRIMARY KEY NOT NULL,
	`groupId` text NOT NULL,
	`topic` text NOT NULL,
	`content` text NOT NULL,
	`sourceIds` text DEFAULT '[]' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`modifiedAt` integer,
	FOREIGN KEY (`groupId`) REFERENCES `sharingGroups`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `groupNotes_topic_unique` ON `groupNotes` (`groupId`,`topic`);--> statement-breakpoint
CREATE TABLE `sharingGroups` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`createdAt` integer NOT NULL
);
