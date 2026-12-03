-- =========================================================================
-- Database Penyetan Jukut (Kompatibel XAMPP Lokal & InfinityFree MySQL)
-- =========================================================================
-- Cara Import di XAMPP (Lokal):
--   1. Buka http://localhost/phpmyadmin
--   2. Klik "New" -> buat database bernama `penyetan_jukut`
--   3. Klik database `penyetan_jukut` -> tab "Import" -> pilih file ini -> Go
--
-- Cara Import di InfinityFree:
--   1. Buka Control Panel / Dashboard InfinityFree -> MySQL Databases -> Create Database
--   2. Klik "phpMyAdmin" di sebelah database yang baru dibuat
--   3. Tab "Import" -> pilih file ini -> Go
--   (Catatan: File ini sengaja tidak memakai CREATE DATABASE / USE agar tidak error #1044 di InfinityFree)
-- =========================================================================

SET NAMES utf8mb4;
SET time_zone = '+07:00';

-- 1. Tabel Outlet
CREATE TABLE IF NOT EXISTS `outlets` (
  `id` VARCHAR(50) NOT NULL PRIMARY KEY,
  `name` VARCHAR(120) NOT NULL,
  `address` VARCHAR(255) NOT NULL,
  `is_open` TINYINT(1) NOT NULL DEFAULT 1,
  `open_hours` VARCHAR(60) NOT NULL DEFAULT '10.00 - 22.00 WIB',
  `estimate_minutes` VARCHAR(60) NOT NULL DEFAULT '10 - 15 menit'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Tabel Menu
CREATE TABLE IF NOT EXISTS `menu_items` (
  `id` VARCHAR(80) NOT NULL PRIMARY KEY,
  `name` VARCHAR(120) NOT NULL,
  `category` ENUM('paket', 'satuan', 'tambahan', 'minuman') NOT NULL,
  `price` INT NOT NULL,
  `description` TEXT NOT NULL,
  `image_url` TEXT NOT NULL,
  `badge` VARCHAR(50) NULL,
  `in_stock` TINYINT(1) NOT NULL DEFAULT 1,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `has_portion_option` TINYINT(1) NOT NULL DEFAULT 0,
  `portion_label` VARCHAR(100) NULL,
  `portion_options_json` LONGTEXT NULL,
  `has_sambal_option` TINYINT(1) NOT NULL DEFAULT 0,
  `has_drink_option` TINYINT(1) NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Tabel Akun Pembeli (Email + Password Hash)
CREATE TABLE IF NOT EXISTS `customer_users` (
  `id` VARCHAR(64) NOT NULL PRIMARY KEY,
  `email` VARCHAR(160) NOT NULL UNIQUE,
  `password_hash` VARCHAR(255) NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Tabel Pesanan
CREATE TABLE IF NOT EXISTS `orders` (
  `id` VARCHAR(64) NOT NULL PRIMARY KEY,
  `order_code` VARCHAR(32) NOT NULL UNIQUE,
  `access_token` VARCHAR(64) NOT NULL UNIQUE,
  `queue_number` INT NOT NULL,
  `outlet_id` VARCHAR(50) NOT NULL,
  `outlet_name` VARCHAR(120) NOT NULL,
  `outlet_address` VARCHAR(255) NOT NULL DEFAULT '',
  `order_type` ENUM('Makan Disini', 'Bungkus') NOT NULL,
  `customer_user_id` VARCHAR(64) NULL,
  `customer_name` VARCHAR(120) NOT NULL,
  `customer_email` VARCHAR(160) NOT NULL,
  `customer_phone` VARCHAR(32) NOT NULL,
  `subtotal` INT NOT NULL,
  `service_fee` INT NOT NULL DEFAULT 0,
  `total_amount` INT NOT NULL,
  `kitchen_status` ENUM('Baru', 'Diproses', 'Siap Diambil', 'Selesai') NOT NULL DEFAULT 'Baru',
  `payment_category` ENUM('QRIS', 'VA', 'EWALLET', 'COD') NOT NULL,
  `payment_channel` VARCHAR(40) NOT NULL,
  `payment_status` ENUM('PENDING', 'PAID', 'COD_UNPAID', 'EXPIRED', 'FAILED') NOT NULL,
  `gateway_reference` VARCHAR(100) NULL,
  `va_number` VARCHAR(64) NULL,
  `qr_string` TEXT NULL,
  `deeplink_url` TEXT NULL,
  `payment_expires_at` DATETIME NULL,
  `paid_at` DATETIME NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX `idx_orders_outlet_created` (`outlet_id`, `created_at`),
  INDEX `idx_orders_customer_user` (`customer_user_id`),
  CONSTRAINT `fk_orders_outlet` FOREIGN KEY (`outlet_id`) REFERENCES `outlets`(`id`),
  CONSTRAINT `fk_orders_customer` FOREIGN KEY (`customer_user_id`) REFERENCES `customer_users`(`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Tabel Detail Item Pesanan
CREATE TABLE IF NOT EXISTS `order_items` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  `order_id` VARCHAR(64) NOT NULL,
  `menu_id` VARCHAR(80) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `category` ENUM('paket', 'satuan', 'tambahan', 'minuman') NOT NULL,
  `quantity` INT NOT NULL,
  `portion` VARCHAR(80) NULL,
  `sambal` VARCHAR(80) NULL,
  `drink_name` VARCHAR(80) NULL,
  `drink_upgrade_fee` INT NOT NULL DEFAULT 0,
  `extra_toppings_json` LONGTEXT NULL,
  `notes` VARCHAR(255) NULL,
  `unit_price` INT NOT NULL,
  `line_total` INT NOT NULL,
  CONSTRAINT `fk_order_items_order` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Tabel Idempotency Webhook Gateway
CREATE TABLE IF NOT EXISTS `webhook_events` (
  `idempotency_key` VARCHAR(160) NOT NULL PRIMARY KEY,
  `order_code` VARCHAR(32) NOT NULL,
  `status` VARCHAR(32) NOT NULL,
  `received_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Tabel Pengaturan Sistem (Passcode Admin Hash & Session Secret)
CREATE TABLE IF NOT EXISTS `app_settings` (
  `setting_key` VARCHAR(80) NOT NULL PRIMARY KEY,
  `setting_value` TEXT NOT NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Seed Outlet Awal
INSERT INTO `outlets` (`id`, `name`, `address`, `is_open`, `open_hours`, `estimate_minutes`) VALUES
('outlet-1', 'Outlet 1: Jl. Beringin Raya', 'Jl. Beringin Raya (samping Alfamidi)', 1, '10.00 - 22.00 WIB', '10 - 15 menit'),
('outlet-2', 'Outlet 2: Jl. Bukit Gondoriyo', 'Jl. Bukit Gondoriyo No. 2', 1, '10.00 - 22.00 WIB', '10 - 15 menit')
ON DUPLICATE KEY UPDATE
  `name` = VALUES(`name`),
  `address` = VALUES(`address`),
  `open_hours` = VALUES(`open_hours`),
  `estimate_minutes` = VALUES(`estimate_minutes`);

-- Seed 32 Menu Penyetan Jukut
INSERT INTO `menu_items` (
  `id`, `name`, `category`, `price`, `description`, `image_url`, `badge`,
  `in_stock`, `is_active`, `has_portion_option`, `portion_label`, `portion_options_json`,
  `has_sambal_option`, `has_drink_option`
) VALUES
('paket-ayam-regular', 'Paket Ayam Regular', 'paket', 19000, 'Nasi pulen, ayam pilihan, jukut goreng renyah, sambal ulek dadak & minum.', '/src/assets/images/ayam-goreng.jpg', 'Terlaris', 1, 1, 1, 'Pilihan Potongan Ayam', '["Paha","Dada","Sayap"]', 1, 1),
('paket-ayam-seperempat', 'Paket Ayam 1/4', 'paket', 26000, 'Potongan jumbo 1/4 ekor, nasi pulen, jukut goreng, sambal & minum.', '/src/assets/images/ayam-goreng.jpg', 'Porsi Puas', 1, 1, 1, 'Pilihan Potongan 1/4', '["Paha Atas","Dada Jumbo"]', 1, 1),
('paket-lele', 'Paket Lele', 'paket', 15000, 'Lele goreng garing renyah, nasi pulen, jukut goreng, sambal & minum.', '/src/assets/images/lalapan-goreng-sambal.jpg', NULL, 1, 1, 0, NULL, NULL, 1, 1),
('paket-nila', 'Paket Nila', 'paket', 20000, 'Ikan nila segar bumbu kuning, nasi pulen, jukut goreng, sambal & minum.', '/src/assets/images/lalapan-goreng-sambal.jpg', NULL, 1, 1, 1, 'Pilihan Masak Ikan', '["Goreng Garing","Bakar Madu"]', 1, 1),
('paket-bebek', 'Paket Bebek', 'paket', 35000, 'Bebek ungkep rempah empuk gurih, nasi, jukut goreng, sambal & minum.', '/src/assets/images/bebek-kepala-goreng.jpg', 'Favorit', 1, 1, 0, NULL, NULL, 1, 1),
('paket-telur', 'Paket Telur', 'paket', 14000, 'Telur dadar/ceplok krispi gurih, nasi pulen, jukut goreng, sambal & minum.', '/src/assets/images/nasi-tempe-telur.jpg', 'Hemat', 1, 1, 1, 'Pilihan Olahan Telur', '["Dadar Krispi","Ceplok"]', 1, 1),
('paket-kepala-ayam', 'Paket Kepala Ayam', 'paket', 14000, 'Kepala ayam ungkep goreng kriuk, nasi, jukut goreng, sambal & minum.', '/src/assets/images/bebek-kepala-goreng.jpg', NULL, 1, 1, 0, NULL, NULL, 1, 1),
('paket-kepala-bebek', 'Paket Kepala Bebek', 'paket', 16000, 'Kepala bebek berbumbu meresap, nasi, jukut goreng, sambal & minum.', '/src/assets/images/bebek-kepala-goreng.jpg', NULL, 1, 1, 0, NULL, NULL, 1, 1),
('satuan-ayam-regular', 'Ayam Regular', 'satuan', 12000, 'Lauk ayam goreng bumbu kuning tanpa nasi + sambal.', '/src/assets/images/ayam-goreng.jpg', NULL, 1, 1, 1, 'Pilihan Potongan', '["Paha","Dada","Sayap"]', 1, 0),
('satuan-ayam-seperempat', 'Ayam 1/4', 'satuan', 20000, 'Potongan besar ayam 1/4 ekor goreng gurih + sambal.', '/src/assets/images/ayam-goreng.jpg', NULL, 1, 1, 1, 'Pilihan Potongan', '["Paha Atas","Dada Jumbo"]', 1, 0),
('satuan-lele', 'Lele', 'satuan', 8000, '1 ekor lele goreng garing bumbu rempah + sambal.', '/src/assets/images/lalapan-goreng-sambal.jpg', NULL, 1, 1, 0, NULL, NULL, 1, 0),
('satuan-nila', 'Nila', 'satuan', 13000, '1 ekor ikan nila segar goreng/bakar + sambal.', '/src/assets/images/lalapan-goreng-sambal.jpg', NULL, 1, 1, 1, 'Pilihan Masak', '["Goreng Garing","Bakar Madu"]', 1, 0),
('satuan-bebek', 'Bebek', 'satuan', 27000, 'Bebek goreng empuk bumbu meresap + sambal.', '/src/assets/images/bebek-kepala-goreng.jpg', NULL, 1, 1, 0, NULL, NULL, 1, 0),
('satuan-telur', 'Telur', 'satuan', 5000, 'Telur dadar atau ceplok goreng hangat + sambal.', '/src/assets/images/nasi-tempe-telur.jpg', NULL, 1, 1, 1, 'Pilihan Olahan', '["Dadar Krispi","Ceplok"]', 1, 0),
('satuan-kepala-ayam', 'Kepala Ayam', 'satuan', 6000, 'Kepala ayam goreng gurih renyah + sambal.', '/src/assets/images/bebek-kepala-goreng.jpg', NULL, 1, 1, 0, NULL, NULL, 1, 0),
('satuan-kepala-bebek', 'Kepala Bebek', 'satuan', 8000, 'Kepala bebek ungkep gurih empuk + sambal.', '/src/assets/images/bebek-kepala-goreng.jpg', NULL, 1, 1, 0, NULL, NULL, 1, 0),
('satuan-tahu', 'Tahu', 'satuan', 2000, 'Tahu kuning goreng hangat gurih.', '/src/assets/images/nasi-tempe-telur.jpg', NULL, 1, 1, 0, NULL, NULL, 0, 0),
('satuan-tempe', 'Tempe', 'satuan', 2000, 'Tempe goreng tepung/bacem renyah.', '/src/assets/images/nasi-tempe-telur.jpg', NULL, 1, 1, 0, NULL, NULL, 0, 0),
('tambahan-jukut', 'Jukut Goreng', 'tambahan', 3000, 'Kangkung goreng krispi khas Penyetan Jukut yang bikin nagih!', '/src/assets/images/lalapan-goreng-sambal.jpg', 'Ciri Khas', 1, 1, 0, NULL, NULL, 0, 0),
('tambahan-sate-kulit', 'Sate Kulit', 'tambahan', 3000, 'Sate kulit ayam goreng garing berbumbu gurih.', '/src/assets/images/sate-ati-kulit-usus.jpg', NULL, 1, 1, 0, NULL, NULL, 0, 0),
('tambahan-sate-ati', 'Sate Ati', 'tambahan', 3000, 'Sate ati ampela ungkep rempah gurih nikmat.', '/src/assets/images/sate-ati-kulit-usus.jpg', NULL, 1, 1, 0, NULL, NULL, 0, 0),
('tambahan-sate-usus', 'Sate Usus', 'tambahan', 3000, 'Sate usus ayam bumbu kuning goreng renyah.', '/src/assets/images/sate-ati-kulit-usus.jpg', NULL, 1, 1, 0, NULL, NULL, 0, 0),
('tambahan-nasi', 'Nasi Putih', 'tambahan', 5000, 'Nasi putih pulen hangat porsi pas.', '/src/assets/images/nasi-tempe-telur.jpg', NULL, 1, 1, 0, NULL, NULL, 0, 0),
('tambahan-kol', 'Kol Goreng', 'tambahan', 2000, 'Kol goreng karamelisasi manis garing.', '/src/assets/images/lalapan-goreng-sambal.jpg', NULL, 1, 1, 0, NULL, NULL, 0, 0),
('tambahan-pete', 'Pete Goreng', 'tambahan', 5000, '1 papan pete goreng segar empuk semerbak.', '/src/assets/images/lalapan-goreng-sambal.jpg', NULL, 1, 1, 0, NULL, NULL, 0, 0),
('tambahan-terong', 'Terong Goreng', 'tambahan', 5000, 'Terong ungu goreng lembut gurih cocok dengan sambal.', '/src/assets/images/lalapan-goreng-sambal.jpg', NULL, 1, 1, 0, NULL, NULL, 0, 0),
('tambahan-sambal', 'Extra Sambal', 'tambahan', 2000, 'Sambal ulek dadak (Bawang / Trasi) porsi tambahan.', '/src/assets/images/lalapan-goreng-sambal.jpg', NULL, 1, 1, 0, NULL, NULL, 1, 0),
('minuman-esteh', 'Esteh / Panas', 'minuman', 3000, 'Teh melati racik manis segar (Dingin atau Hangat).', '/src/assets/images/minuman-segar.jpg', NULL, 1, 1, 1, 'Pilihan Suhu', '["Esteh Manis","Teh Anget"]', 0, 0),
('minuman-jeruk', 'Es Jeruk / Panas', 'minuman', 5000, 'Perasan jeruk asli manis segar (Dingin atau Hangat).', '/src/assets/images/minuman-segar.jpg', NULL, 1, 1, 1, 'Pilihan Suhu', '["Es Jeruk","Jeruk Hangat"]', 0, 0),
('minuman-good-day', 'Es Good Day / Panas', 'minuman', 5000, 'Kopi susu Good Day creamy nikmat (Dingin atau Hangat).', '/src/assets/images/minuman-segar.jpg', NULL, 1, 1, 1, 'Pilihan Suhu', '["Es Good Day","Good Day Panas"]', 0, 0),
('minuman-air', 'Air Es / Panas', 'minuman', 2000, 'Air mineral segar dingin atau hangat.', '/src/assets/images/minuman-segar.jpg', NULL, 1, 1, 1, 'Pilihan Suhu', '["Air Es","Air Hangat"]', 0, 0),
('minuman-es-batu', 'Es Batu', 'minuman', 1000, 'Cup tambahan es batu kristal higienis.', '/src/assets/images/minuman-segar.jpg', NULL, 1, 1, 0, NULL, NULL, 0, 0)
ON DUPLICATE KEY UPDATE
  `name` = VALUES(`name`),
  `price` = VALUES(`price`),
  `description` = VALUES(`description`),
  `image_url` = VALUES(`image_url`);
