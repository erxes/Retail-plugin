CREATE TABLE `device` (
	`key` text PRIMARY KEY NOT NULL
);
--> statement-breakpoint
ALTER TABLE `poses` ADD `retail_url` text;--> statement-breakpoint
-- A config kept until now doesn't say which till this is: a place had one hub, so it is the first.
UPDATE `poses` SET `config` = json_set(`config`, '$.device', json('{"id":"","number":1}')) WHERE json_valid(`config`);
