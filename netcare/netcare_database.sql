-- Database NetCare
-- Import file ini melalui phpMyAdmin.
-- Dibuat berdasarkan struktur dan data awal yang digunakan oleh api.php.

CREATE DATABASE IF NOT EXISTS `netcare`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `netcare`;

CREATE TABLE IF NOT EXISTS `pelanggan` (
  `id` VARCHAR(20) NOT NULL,
  `name` VARCHAR(100) DEFAULT NULL,
  `email` VARCHAR(100) DEFAULT NULL,
  `phone` VARCHAR(30) DEFAULT NULL,
  `address` VARCHAR(255) DEFAULT NULL,
  `package` VARCHAR(100) DEFAULT NULL,
  `status` VARCHAR(10) DEFAULT NULL,
  `bill` INT DEFAULT NULL,
  `dueLabel` VARCHAR(30) DEFAULT NULL,
  `period` VARCHAR(30) DEFAULT NULL,
  `paid` TINYINT(1) DEFAULT 0,
  `paidMethod` VARCHAR(20) DEFAULT NULL,
  `whatsapp` VARCHAR(30) DEFAULT NULL,
  `whatsappActive` TINYINT(1) DEFAULT 0,
  `password` VARCHAR(100) DEFAULT NULL,
  `paymentCode` VARCHAR(30) DEFAULT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pengaduan` (
  `id` VARCHAR(20) NOT NULL,
  `customer_id` VARCHAR(20) DEFAULT NULL,
  `type` VARCHAR(50) DEFAULT NULL,
  `description` TEXT,
  `status` VARCHAR(20) DEFAULT NULL,
  `created` DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `wa_log` (
  `no` INT NOT NULL AUTO_INCREMENT,
  `time` VARCHAR(10) DEFAULT NULL,
  `phone` VARCHAR(30) DEFAULT NULL,
  `message` TEXT,
  `tag` VARCHAR(40) DEFAULT NULL,
  PRIMARY KEY (`no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `paket` (
  `name` VARCHAR(100) NOT NULL,
  `price` INT DEFAULT NULL,
  PRIMARY KEY (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Data contoh bawaan aplikasi (boleh diubah setelah login sebagai admin).
INSERT INTO `pelanggan`
(`id`,`name`,`email`,`phone`,`address`,`package`,`status`,`bill`,`dueLabel`,`period`,`paid`,`paidMethod`,`whatsapp`,`whatsappActive`,`password`,`paymentCode`)
VALUES
('CUST-001','Muhammad Rizky','rizky@mail.com','628123456789','Jl. Merdeka 10, Jepara','Paket Home 20 Mbps','aktif',250000,'20 Nov 2026','November 2026',0,'','628123456789',1,'RZK-4821','NETCARE-001'),
('CUST-002','Sinta Wati','sinta.wati@mail.com','628987654321','Jl. Ahmad Yani 5, Jepara','Paket Home 30 Mbps','aktif',350000,'20 Des 2026','Desember 2026',1,'','628987654321',1,'SNT-7356','NETCARE-002'),
('CUST-003','Andi Prasetyo','andi.p@mail.com','628176543210','Jl. Kartini 22, Jepara','Paket Home 50 Mbps','aktif',475000,'18 Jan 2027','Januari 2027',0,'','628176543210',1,'AND-9104','NETCARE-003')
ON DUPLICATE KEY UPDATE `id`=`id`;

INSERT INTO `paket` (`name`,`price`) VALUES
('Paket Home 20 Mbps',250000),
('Paket Home 30 Mbps',350000),
('Paket Home 50 Mbps',475000)
ON DUPLICATE KEY UPDATE `price`=VALUES(`price`);
