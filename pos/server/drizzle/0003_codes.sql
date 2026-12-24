ALTER TABLE `order_items` ADD `coupon_discount` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `orders` ADD `coupon` text;--> statement-breakpoint
ALTER TABLE `orders` ADD `codes_held` integer DEFAULT false NOT NULL;