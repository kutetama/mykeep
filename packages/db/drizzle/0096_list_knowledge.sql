CREATE TABLE `knowledgeNotes` (
	`listId` text PRIMARY KEY NOT NULL,
	`userId` text NOT NULL,
	`question` text DEFAULT '' NOT NULL,
	`insights` text DEFAULT '' NOT NULL,
	`conclusion` text DEFAULT '' NOT NULL,
	`openQuestions` text DEFAULT '' NOT NULL,
	`sourceIds` text DEFAULT '[]' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`modifiedAt` integer,
	FOREIGN KEY (`listId`) REFERENCES `bookmarkLists`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
