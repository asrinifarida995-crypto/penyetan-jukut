# Penyetan Jukut — Website Pemesanan Siap Ambil (Pickup)

*Sekali coba dijamin bikin nagih!*

Aplikasi pemesanan makanan siap ambil (**Makan Disini** bebas biaya layanan / **Bungkus** + biaya layanan 5%) dengan pendaftaran & login **Email + Password** (disertai pemilih email tersimpan di perangkat/HP), katalog penuh bergambar, metode pembayaran **QRIS, Virtual Account, E-Wallet, dan COD**, verifikasi webhook gateway, notifikasi bukti pesanan ke WhatsApp penjual, serta panel admin penjual real-time.

---

## Fitur Utama

1. **Login & Daftar Email + Password (dengan Pemilih Email Perangkat)**
   - Pendaftaran akun hanya membutuhkan **email dan password**.
   - Saat login, tersedia daftar pilihan email yang pernah terdaftar/tersimpan di HP/perangkat beserta dukungan browser autofill / Credential Management API.
   - Pembeli juga tetap dapat melakukan checkout cepat atau menghubungkan riwayat pesanan ke akunnya.
2. **Dashboard Lengkap Semua Menu & Foto Hidangan**
   - Pilih outlet (`Outlet 1: Jl. Beringin Raya` / `Outlet 2: Jl. Bukit Gondoriyo`) dan tipe pesanan (`Makan Disini` / `Bungkus`).
   - Seluruh kategori (**Menu Paketan**, **Makanan Satuan**, **Menu Tambahan**, **Minuman**) tampil langsung di dashboard lengkap dengan foto masing-masing menu.
   - Aturan paket otomatis: minuman gratis (`Esteh Manis`, `Teh Anget`, `Air Es`, `Air Hangat`) atau ganti minuman spesial (`Es Jeruk / Panas`, `Es Good Day / Panas`) dengan tambahan **+Rp 3.000**.
3. **Biaya Layanan 5% Khusus Bungkus & Pembayaran COD / Cashless**
   - Pesanan **Bungkus** dikenakan biaya layanan **5%** (dihitung otomatis di server); pesanan **Makan Disini** gratis biaya layanan (**Rp 0**).
   - Validasi nama, email, dan nomor WhatsApp Indonesia (`08xx` / `62xx`).
   - Nomor antrean otomatis & kode pesanan unik (`PJ-YYMMDD-XXXX`).
   - Mendukung pembayaran **QRIS**, **Virtual Account** (BCA, BNI, BRI, Mandiri, Permata), **E-Wallet** (GoPay, ShopeePay, DANA, OVO), serta **COD (Bayar di Tempat saat ambil pesanan di outlet)**.
4. **Verifikasi Server & Webhook Gateway**
   - Total harga dan biaya layanan 5% dihitung di server dari katalog database.
   - Rate limiting pada endpoint checkout & login.
   - Endpoint webhook `/api/webhooks/payment` memverifikasi signature SHA-512 dan bersifat idempotent.
5. **Konfirmasi WhatsApp & Panel Admin Penjual**
   - Tiket pickup tampil setelah pembayaran `PAID` atau untuk pesanan `COD` (`COD_UNPAID`), dilengkapi tombol **"Kirim Bukti ke WhatsApp"** dan **"Salin Pesan"**.
   - Panel Admin real-time mendukung suara notifikasi untuk pesanan lunas & COD baru, tombol **"Tandai COD Lunas"**, pembaruan status dapur, kelola harga/foto/stok menu, buka/tutup outlet, dan rekap harian.

---

## Cara Setup & Menjalankan

### 1. Instalasi Dependensi
```bash
npm install
```

### 2. Konfigurasi Environment Variable
Salin `.env.example` menjadi `.env` dan isi sesuai kebutuhan:

| Variabel | Keterangan | Contoh |
|---|---|---|
| `WA_SELLER_NUMBER` | Nomor WhatsApp penjual tujuan konfirmasi pesanan (format `628...`) | `62895421850701` |
| `ADMIN_PASSCODE` | Passcode login admin penjual (jika kosong, form setup passcode pertama kali akan muncul di tab Admin) | `rahasia-penyetan-2026` |
| `PAYMENT_MODE` | `sandbox` untuk pengujian lokal/demo, atau `midtrans` untuk Core API Midtrans | `sandbox` |
| `MIDTRANS_SERVER_KEY` | Server Key dari dashboard Midtrans (wajib jika `PAYMENT_MODE=midtrans`) | `SB-Mid-server-xxxx` |
| `MIDTRANS_IS_PRODUCTION` | `true` untuk produksi Midtrans, `false` untuk sandbox Midtrans | `false` |
| `WEBHOOK_SECRET` | Secret untuk verifikasi signature webhook (default fallback ke `MIDTRANS_SERVER_KEY`) | `your-webhook-secret` |
| `SESSION_SECRET` | Secret penandatanganan token sesi admin & pembeli (opsional) | `random-hex-32-bytes` |

### 3. Menjalankan Mode Development
```bash
npm run dev
```
Server Express + Vite berjalan di `http://localhost:3000`.

### 4. Build & Jalankan Mode Produksi
```bash
npm run build
NODE_ENV=production npm start
```

---

## Cara Mengatur Webhook Payment Gateway

1. Pastikan aplikasi sudah di-deploy dengan HTTPS publik (misalnya `https://domain-anda.com`).
2. Di dashboard **Midtrans** (Settings → Configuration → Payment Notification URL) atau **Xendit**, arahkan Webhook / Notification URL ke:
   ```
   https://domain-anda.com/api/webhooks/payment
   ```
3. Server akan memverifikasi:
   - `signature_key` = `SHA512(order_id + status_code + gross_amount + WEBHOOK_SECRET_OR_MIDTRANS_SERVER_KEY)`
   - Kesesuaian `gross_amount` dengan total pesanan di database server
   - Idempotency key agar notifikasi berulang tidak memicu efek ganda.
4. Selama `PAYMENT_MODE=sandbox`, Anda dapat menggunakan panel **Simulator Webhook Gateway** di halaman menunggu pembayaran untuk menguji transisi status `PAID`, `EXPIRED`, dan `FAILED` secara end-to-end.
