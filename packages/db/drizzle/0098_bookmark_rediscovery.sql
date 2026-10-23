CREATE TABLE `bookmarkReviews` (
	`bookmarkId` text PRIMARY KEY NOT NULL,
	`readAt` integer,
	`revisitAt` integer,
	`modifiedAt` integer,
	FOREIGN KEY (`bookmarkId`) REFERENCES `bookmarks`(`id`) ON UPDATE no action ON DELETE cascade
);
