ALTER TABLE `deals` MODIFY COLUMN `sellerId` int NULL;
--> statement-breakpoint
ALTER TABLE `deals` ADD `sellerIds` text;
--> statement-breakpoint
ALTER TABLE `deals` ADD `saleSpecificationId` int;
--> statement-breakpoint
ALTER TABLE `waybills` ADD `purchaseContractId` int;
--> statement-breakpoint
ALTER TABLE `waybills` ADD `purchaseSpecificationId` int;
--> statement-breakpoint
ALTER TABLE `waybills` ADD `carrierTariff` decimal(15,2);
--> statement-breakpoint
ALTER TABLE `waybills` ADD `printBasisKind` enum('sale','purchase','carriage') DEFAULT 'sale' NOT NULL;
