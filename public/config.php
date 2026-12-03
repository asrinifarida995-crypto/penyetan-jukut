<?php
declare(strict_types=1);

/**
 * Konfigurasi Database MySQL Penyetan Jukut
 * ------------------------------------------------------------
 * 1. Untuk XAMPP Lokal:
 *    - $DB_HOST = '127.0.0.1';
 *    - $DB_NAME = 'penyetan_jukut';
 *    - $DB_USER = 'root';
 *    - $DB_PASS = '';
 *
 * 2. Untuk InfinityFree:
 *    Ganti 4 nilai di bawah sesuai halaman "MySQL Databases" di panel InfinityFree Anda:
 *    - $DB_HOST = 'sqlXXX.infinityfree.com';
 *    - $DB_NAME = 'if0_XXXXXXXX_penyetan';
 *    - $DB_USER = 'if0_XXXXXXXX';
 *    - $DB_PASS = 'password_akun_infinityfree_anda';
 */

$DB_HOST = '127.0.0.1';
$DB_NAME = 'penyetan_jukut';
$DB_USER = 'root';
$DB_PASS = '';

// Nomor WhatsApp Penjual (format 628...)
$WA_SELLER_NUMBER = '62895421850701';
