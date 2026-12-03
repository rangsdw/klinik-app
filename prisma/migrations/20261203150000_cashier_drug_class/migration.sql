ALTER TABLE `medicines` ADD COLUMN `drug_class` ENUM('OTC','LIMITED_OTC','PRESCRIPTION') NULL;
CREATE TABLE `payments` (
 `id` VARCHAR(191) NOT NULL, `medical_record_id` VARCHAR(191) NOT NULL,
 `patient_name` VARCHAR(120) NOT NULL, `cashier_id` VARCHAR(191) NOT NULL, `cashier_name` VARCHAR(120) NOT NULL,
 `service_fee` DECIMAL(12,2) NOT NULL, `procedure_fee` DECIMAL(12,2) NOT NULL DEFAULT 0, `total` DECIMAL(12,2) NOT NULL, `method` VARCHAR(20) NOT NULL,
 `paid_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), PRIMARY KEY (`id`), UNIQUE INDEX `payments_medical_record_id_key` (`medical_record_id`),
 CONSTRAINT `payments_medical_record_id_fkey` FOREIGN KEY (`medical_record_id`) REFERENCES `medical_records`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE TABLE `payment_items` (
 `id` VARCHAR(191) NOT NULL, `payment_id` VARCHAR(191) NOT NULL, `name` VARCHAR(150) NOT NULL, `quantity` INTEGER NOT NULL,
 `unit_price` DECIMAL(12,2) NOT NULL, PRIMARY KEY (`id`), INDEX `payment_items_payment_id_idx` (`payment_id`),
 CONSTRAINT `payment_items_payment_id_fkey` FOREIGN KEY (`payment_id`) REFERENCES `payments`(`id`) ON DELETE CASCADE ON UPDATE CASCADE
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
