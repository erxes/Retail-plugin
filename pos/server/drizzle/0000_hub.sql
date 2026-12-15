CREATE TABLE `covers` (
	`id` text PRIMARY KEY NOT NULL,
	`pos_id` text NOT NULL,
	`user_id` text NOT NULL,
	`updated_by` text,
	`status` text DEFAULT 'new' NOT NULL,
	`begin_at` integer NOT NULL,
	`end_at` integer NOT NULL,
	`description` text,
	`details` text DEFAULT '[]' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`sync_state` text DEFAULT 'local' NOT NULL,
	`sync_error` text,
	`orders_deleted_at` integer,
	FOREIGN KEY (`pos_id`) REFERENCES `poses`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `covers_pos_end_idx` ON `covers` (`pos_id`,`end_at`);--> statement-breakpoint
CREATE TABLE `invoices` (
	`id` text PRIMARY KEY NOT NULL,
	`pos_id` text NOT NULL,
	`order_id` text NOT NULL,
	`gateway_id` text NOT NULL,
	`amount` integer NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`payment` text NOT NULL,
	`created_by` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`pos_id`) REFERENCES `poses`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `invoices_order_idx` ON `invoices` (`order_id`);--> statement-breakpoint
CREATE TABLE `order_items` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`product_id` text NOT NULL,
	`name` text NOT NULL,
	`quantity` real NOT NULL,
	`unit_price` integer NOT NULL,
	`discount_percent` real DEFAULT 0 NOT NULL,
	`discount` integer DEFAULT 0 NOT NULL,
	`description` text,
	`position` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `order_items_order_idx` ON `order_items` (`order_id`,`position`);--> statement-breakpoint
CREATE TABLE `order_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`pos_id` text NOT NULL,
	`source` text NOT NULL,
	`action` text NOT NULL,
	`order_id` text,
	`order_number` text,
	`cover_id` text,
	`cart_id` text,
	`user_id` text NOT NULL,
	`changes` text DEFAULT '[]' NOT NULL,
	`occurred_at` integer NOT NULL,
	FOREIGN KEY (`pos_id`) REFERENCES `poses`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `order_logs_pos_time_idx` ON `order_logs` (`pos_id`,`occurred_at`);--> statement-breakpoint
CREATE INDEX `order_logs_order_idx` ON `order_logs` (`order_id`);--> statement-breakpoint
CREATE TABLE `orders` (
	`id` text PRIMARY KEY NOT NULL,
	`pos_id` text NOT NULL,
	`number` text NOT NULL,
	`status` text DEFAULT 'new' NOT NULL,
	`type` text DEFAULT 'take' NOT NULL,
	`user_id` text,
	`description` text,
	`due_at` integer,
	`buyer_type` text,
	`buyer_id` text,
	`buyer_name` text,
	`bill_type` text,
	`register_number` text,
	`company_name` text,
	`total_amount` integer DEFAULT 0 NOT NULL,
	`direct_discount` real DEFAULT 0 NOT NULL,
	`direct_is_amount` integer DEFAULT false NOT NULL,
	`cash_amount` integer DEFAULT 0 NOT NULL,
	`mobile_amount` integer DEFAULT 0 NOT NULL,
	`paid_amounts` text DEFAULT '[]' NOT NULL,
	`delivery_info` text,
	`return_info` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`paid_at` integer,
	`sync_state` text DEFAULT 'local' NOT NULL,
	`sync_error` text,
	`synced_at` integer,
	`retail_id` text,
	FOREIGN KEY (`pos_id`) REFERENCES `poses`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `orders_pos_number_key` ON `orders` (`pos_id`,`number`);--> statement-breakpoint
CREATE INDEX `orders_pos_created_idx` ON `orders` (`pos_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `orders_sync_idx` ON `orders` (`sync_state`);--> statement-breakpoint
CREATE TABLE `poses` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`token` text NOT NULL,
	`config` text NOT NULL,
	`revision` integer,
	`pulled_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `receipts` (
	`id` text PRIMARY KEY NOT NULL,
	`pos_id` text NOT NULL,
	`order_id` text NOT NULL,
	`kind` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`ebarimt_id` text,
	`return_of_id` text,
	`type` text,
	`register_number` text,
	`customer_tin` text,
	`customer_name` text,
	`consumer_no` text,
	`total_amount` integer DEFAULT 0 NOT NULL,
	`total_vat` integer DEFAULT 0 NOT NULL,
	`total_city_tax` integer DEFAULT 0 NOT NULL,
	`bill_id` text,
	`bill_date` text,
	`lottery` text,
	`qr_data` text,
	`error` text,
	`request` text,
	`response` text,
	`sent_at` integer,
	`inactive_at` integer,
	`created_by` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`pos_id`) REFERENCES `poses`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `receipts_order_idx` ON `receipts` (`order_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `remainders` (
	`pos_id` text NOT NULL,
	`product_id` text NOT NULL,
	`remainder` real NOT NULL,
	`fetched_at` integer NOT NULL,
	PRIMARY KEY(`pos_id`, `product_id`),
	FOREIGN KEY (`pos_id`) REFERENCES `poses`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`pos_id` text NOT NULL,
	`user_id` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`pos_id`) REFERENCES `poses`(`id`) ON UPDATE no action ON DELETE cascade
);
