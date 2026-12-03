import { Clock, HelpCircle, MapPin, MessageCircle, ShieldCheck, Store } from 'lucide-react';
import type { Outlet } from '../shared/types';

interface HelpViewProps {
  outlets: Outlet[];
}

export function HelpView({ outlets }: HelpViewProps) {
  return (
    <div className="max-w-2xl mx-auto px-4 py-6 pb-24 space-y-5">
      <div>
        <h1 className="text-xl font-extrabold text-[#166534]">Bantuan &amp; Lokasi Outlet</h1>
        <p className="text-xs text-[#4B5563]">
          Informasi jam operasional, cara pesan pickup, dan kontak penjual
        </p>
      </div>

      {/* Outlets */}
      <section className="bg-white rounded-2xl border border-gray-200 p-4 sm:p-5 space-y-3.5 shadow-xs">
        <div className="flex items-center gap-2">
          <Store className="w-5 h-5 text-[#16A34A]" />
          <h2 className="text-base font-bold text-[#1F2937]">Lokasi Outlet Resmi</h2>
        </div>

        <div className="space-y-3">
          {outlets.map((outlet) => (
            <div
              key={outlet.id}
              className="bg-[#F9FAFB] border border-gray-200 rounded-xl p-3.5 flex items-start justify-between gap-3"
            >
              <div className="space-y-1">
                <p className="text-sm font-bold text-[#1F2937]">{outlet.name}</p>
                <p className="text-xs text-[#4B5563] flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
                  <span>{outlet.address}</span>
                </p>
                <p className="text-xs text-[#4B5563] flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
                  <span>Buka setiap hari: {outlet.openHours}</span>
                </p>
              </div>
              <span
                className={`text-xs font-bold px-2.5 py-1 rounded-full shrink-0 ${
                  outlet.isOpen ? 'bg-[#DCFCE7] text-[#166534]' : 'bg-red-50 text-[#DC2626]'
                }`}
              >
                {outlet.isOpen ? 'Buka' : 'Tutup'}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Pickup & Payment FAQ */}
      <section className="bg-white rounded-2xl border border-gray-200 p-4 sm:p-5 space-y-3.5 shadow-xs">
        <div className="flex items-center gap-2">
          <HelpCircle className="w-5 h-5 text-[#16A34A]" />
          <h2 className="text-base font-bold text-[#1F2937]">Panduan Pemesanan Mandiri</h2>
        </div>

        <ol className="space-y-2.5 text-sm text-[#4B5563] list-decimal list-inside">
          <li>
            Pilih outlet pengambilan dan tipe pesanan (<strong className="text-[#1F2937]">Makan Disini</strong> bebas
            biaya layanan, atau <strong className="text-[#1F2937]">Bungkus</strong> dengan biaya layanan 5%).
          </li>
          <li>
            Pilih menu paketan, lauk satuan, tambahan, dan minuman. Untuk paketan, minuman standar
            (Esteh/Teh Anget/Air Es/Air Hangat) gratis; ganti ke Es Jeruk/Good Day +Rp 3.000.
          </li>
          <li>
            Masuk atau daftar akun dengan <strong className="text-[#1F2937]">email &amp; password</strong>{' '}
            terlebih dahulu sebelum melakukan checkout agar riwayat pesanan tersimpan.
          </li>
          <li>
            Untuk pesanan <strong className="text-[#1F2937]">Bungkus</strong> (ambil di tempat), pilih pembayaran
            non-tunai (<strong className="text-[#1F2937]">QRIS, Virtual Account Bank, atau E-Wallet</strong>).
            Metode <strong className="text-[#1F2937]">COD</strong> (bayar di kasir) hanya tersedia untuk{' '}
            <strong className="text-[#1F2937]">Makan Disini</strong>.
          </li>
          <li>
            Setelah tiket antrean terbit (status <strong className="text-[#166534]">LUNAS</strong> atau{' '}
            <strong className="text-[#166534]">COD</strong>), kirim bukti ke WhatsApp penjual lalu ambil pesanan di kasir.
          </li>
        </ol>
      </section>

      <section className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="w-5 h-5 text-[#16A34A] shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-bold text-[#166534]">Butuh Bantuan Langsung?</p>
            <p className="text-xs text-[#166534]/90">
              Hubungi kasir Penyetan Jukut (0895-4218-50701) untuk pertanyaan pesanan Anda.
            </p>
          </div>
        </div>
        <a
          href="https://wa.me/62895421850701?text=Halo%20Penyetan%20Jukut%2C%20saya%20butuh%20bantuan%20mengenai%20pesanan."
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#16A34A] text-white text-xs font-bold flex items-center gap-1.5 shrink-0"
        >
          <MessageCircle className="w-4 h-4" />
          <span>Chat WA</span>
        </a>
      </section>
    </div>
  );
}
