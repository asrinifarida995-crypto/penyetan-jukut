import { useEffect, useState } from 'react';
import {
  Banknote,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  Copy,
  MessageCircle,
  PackageCheck,
  Printer,
  Receipt,
  Send,
  Store,
  Utensils,
} from 'lucide-react';
import type { KitchenStatus, PublicOrderView } from '../shared/types';
import { apiFetch } from '../utils/api';
import {
  buildWhatsappMessage,
  buildWhatsappUrl,
  formatRupiah,
  formatWibDateTime,
} from '../utils/format';

interface OrderStatusSuccessViewProps {
  order: PublicOrderView;
  onOrderUpdated: (order: PublicOrderView) => void;
  onOrderAgain: () => void;
}

const KITCHEN_STEPS: Array<{ status: KitchenStatus; label: string }> = [
  { status: 'Baru', label: 'Diterima' },
  { status: 'Diproses', label: 'Dimasak' },
  { status: 'Siap Diambil', label: 'Siap Ambil' },
  { status: 'Selesai', label: 'Selesai' },
];

export function OrderStatusSuccessView({
  order,
  onOrderUpdated,
  onOrderAgain,
}: OrderStatusSuccessViewProps) {
  const [copiedKey, setCopiedKey] = useState<'code' | 'wa' | null>(null);

  useEffect(() => {
    if (order.kitchenStatus === 'Selesai' && order.payment.status === 'PAID') return;
    const interval = window.setInterval(async () => {
      try {
        const res = await apiFetch(`/api/orders/status/${order.accessToken}`);
        if (res.ok) {
          const data = (await res.json()) as { order?: PublicOrderView };
          if (data.order) onOrderUpdated(data.order);
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 4000);
    return () => window.clearInterval(interval);
  }, [order.accessToken, order.kitchenStatus, order.payment.status, onOrderUpdated]);

  const activeStepIndex = Math.max(
    0,
    KITCHEN_STEPS.findIndex((s) => s.status === order.kitchenStatus)
  );

  const isCodUnpaid = order.payment.status === 'COD_UNPAID';
  const waMessage = buildWhatsappMessage(order);
  const waUrl = buildWhatsappUrl(order);

  const handleCopy = async (text: string, key: 'code' | 'wa') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2200);
    } catch {
      setCopiedKey(null);
    }
  };

  return (
    <div className="max-w-xl mx-auto px-4 py-6 pb-24 space-y-5 print:p-0 print:max-w-md">
      {/* Celebration Banner */}
      <section className="text-center space-y-2 pt-2 print:hidden">
        <div className="w-16 h-16 rounded-full bg-[#16A34A] text-white flex items-center justify-center mx-auto shadow-md">
          {isCodUnpaid ? <Banknote className="w-8 h-8" /> : <CheckCircle2 className="w-9 h-9" />}
        </div>
        <p className="text-xs font-extrabold text-[#166534] tracking-wide">
          {isCodUnpaid ? 'PESANAN COD DITERIMA' : 'PEMBAYARAN TERVERIFIKASI LUNAS'}
        </p>
        <h1 className="text-2xl font-extrabold text-[#1F2937]">
          {isCodUnpaid ? 'Pesanan Berhasil Dibuat!' : 'Pembayaran Berhasil!'}
        </h1>
        <p className="text-sm text-[#4B5563] max-w-sm mx-auto">
          {isCodUnpaid
            ? `Pesanan masuk antrean dapur ${order.outletName}. Siapkan pembayaran tunai ${formatRupiah(order.totalAmount)} saat ambil di kasir.`
            : `Pesanan Anda langsung masuk antrean dapur ${order.outletName}.`}
        </p>
      </section>

      {/* Live Kitchen Status Stepper */}
      <section className="bg-white rounded-2xl border border-gray-200 p-4 sm:p-5 shadow-xs space-y-4 print:hidden">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ChefHat className="w-5 h-5 text-[#16A34A]" />
            <h2 className="text-sm font-bold text-[#1F2937]">Status Dapur Real-time</h2>
          </div>
          <span className="text-xs font-bold text-[#166534]">
            {order.kitchenStatus === 'Siap Diambil'
              ? 'Pesanan Siap Diambil!'
              : order.kitchenStatus === 'Selesai'
                ? 'Sudah Diambil'
                : 'Otomatis Diperbarui'}
          </span>
        </div>

        <div className="grid grid-cols-4 gap-2 pt-1">
          {KITCHEN_STEPS.map((step, idx) => {
            const done = idx < activeStepIndex;
            const current = idx === activeStepIndex;
            return (
              <div key={step.status} className="flex flex-col items-center text-center gap-1.5">
                <div
                  className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs transition-colors ${
                    done
                      ? 'bg-[#16A34A] text-white'
                      : current
                        ? 'bg-[#16A34A] text-white ring-4 ring-[#DCFCE7]'
                        : 'bg-[#F3F4F6] text-gray-400'
                  }`}
                >
                  {done ? (
                    <Check className="w-4 h-4" strokeWidth={3} />
                  ) : current ? (
                    <PackageCheck className="w-4 h-4" />
                  ) : (
                    idx + 1
                  )}
                </div>
                <span
                  className={`text-[11px] font-bold leading-tight ${
                    current ? 'text-[#166534]' : done ? 'text-[#1F2937]' : 'text-gray-400'
                  }`}
                >
                  {step.label}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Pickup Ticket Card */}
      <section className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-xs print:shadow-none print:border-gray-400">
        <div className="bg-[#F0FDF4] px-4 py-3 border-b border-[#DCFCE7] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Receipt className="w-4 h-4 text-[#166534]" />
            <span className="text-xs font-extrabold text-[#166534] tracking-wide">
              PENYETAN JUKUT · TIKET PESANAN
            </span>
          </div>
          <span
            className={`text-xs font-extrabold px-2.5 py-0.5 rounded-full ${
              isCodUnpaid
                ? 'bg-amber-100 text-amber-900'
                : 'bg-[#DCFCE7] text-[#166534]'
            }`}
          >
            {isCodUnpaid ? 'COD · Bayar di Outlet' : `LUNAS · ${order.payment.channel}`}
          </span>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          <div className="bg-[#F9FAFB] border border-gray-200 rounded-xl p-3.5 flex items-center justify-between gap-2">
            <div>
              <span className="block text-xs text-[#4B5563]">Nomor Pesanan</span>
              <span className="text-lg font-mono font-extrabold text-[#1F2937] tracking-wide">
                {order.orderCode}
              </span>
            </div>
            <div className="flex items-center gap-1.5 print:hidden">
              <button
                type="button"
                onClick={() => handleCopy(order.orderCode, 'code')}
                className="min-h-[40px] px-3 rounded-lg bg-white border border-gray-200 text-xs font-bold text-[#166534] flex items-center gap-1.5 hover:bg-[#F0FDF4] cursor-pointer"
              >
                {copiedKey === 'code' ? (
                  <>
                    <Check className="w-3.5 h-3.5" /> Tersalin
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" /> Salin
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[40px] px-3 rounded-lg bg-[#166534] text-white text-xs font-bold flex items-center gap-1.5 hover:bg-[#14532D] cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> Cetak
              </button>
            </div>
          </div>

          <div className="bg-[#DCFCE7] rounded-xl p-3.5 flex items-center justify-between">
            <div>
              <span className="block text-xs font-semibold text-[#166534]">Nomor Antrean</span>
              <span className="text-2xl font-black text-[#166534] tabular-nums">
                #{String(order.queueNumber).padStart(2, '0')}
              </span>
            </div>
            <span className="text-xs font-extrabold text-[#166534] bg-white px-3 py-1 rounded-lg">
              {order.orderType}
            </span>
          </div>

          <div className="space-y-2.5 text-sm">
            <div className="flex items-start gap-2.5">
              <Store className="w-4 h-4 text-[#16A34A] mt-0.5 shrink-0" />
              <div>
                <p className="font-bold text-[#1F2937]">{order.outletName}</p>
                <p className="text-xs text-[#4B5563]">{order.outletAddress}</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <Clock className="w-4 h-4 text-[#16A34A] mt-0.5 shrink-0" />
              <div>
                <p className="text-xs text-[#4B5563]">
                  {isCodUnpaid ? 'Waktu Pemesanan' : 'Waktu Pembayaran'}
                </p>
                <p className="font-semibold text-[#1F2937]">
                  {formatWibDateTime(order.payment.paidAt || order.createdAt)}
                </p>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-gray-100 space-y-2">
            <div className="flex justify-between text-xs font-bold text-[#4B5563]">
              <span>Rincian Pesanan ({order.customerName})</span>
              <span className="text-[#166534] text-sm tabular-nums">
                {formatRupiah(order.totalAmount)}
              </span>
            </div>
            <ul className="space-y-1.5 bg-[#F9FAFB] rounded-xl p-3 text-xs text-[#1F2937]">
              {order.items.map((item, idx) => (
                <li key={idx} className="flex justify-between gap-2">
                  <span>
                    <strong className="tabular-nums">{item.quantity}x</strong> {item.name}
                    {[
                      item.portion,
                      item.sambal,
                      item.drinkName,
                      item.extraToppings.map((t) => `+${t.name}`).join(', '),
                    ]
                      .filter(Boolean)
                      .join(' · ')
                      ? ` (${[
                          item.portion,
                          item.sambal,
                          item.drinkName,
                          item.extraToppings.map((t) => `+${t.name}`).join(', '),
                        ]
                          .filter(Boolean)
                          .join(' · ')})`
                      : ''}
                  </span>
                  <span className="font-bold tabular-nums shrink-0">
                    {formatRupiah(item.lineTotal)}
                  </span>
                </li>
              ))}
            </ul>

            <div className="bg-[#F9FAFB] rounded-xl px-3 py-2.5 text-xs space-y-1">
              <div className="flex justify-between text-[#4B5563]">
                <span>Subtotal Menu</span>
                <span className="font-semibold text-[#1F2937] tabular-nums">
                  {formatRupiah(order.subtotal)}
                </span>
              </div>
              <div className="flex justify-between text-[#4B5563]">
                <span>
                  {order.orderType === 'Bungkus'
                    ? 'Biaya Layanan Bungkus (5%)'
                    : 'Biaya Layanan (Makan Disini)'}
                </span>
                <span className="font-bold text-[#166534] tabular-nums">
                  {order.serviceFee > 0 ? formatRupiah(order.serviceFee) : 'GRATIS'}
                </span>
              </div>
              <div className="flex justify-between font-extrabold text-[#166534] pt-1 border-t border-gray-200">
                <span>Total</span>
                <span className="tabular-nums">{formatRupiah(order.totalAmount)}</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* WhatsApp Confirmation CTA */}
      <section className="bg-white rounded-2xl border border-gray-200 p-4 sm:p-5 space-y-3.5 shadow-xs print:hidden">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-full bg-[#DCFCE7] text-[#16A34A] flex items-center justify-center shrink-0">
            <MessageCircle className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-[#1F2937]">Konfirmasi ke WhatsApp Penjual</h2>
            <p className="text-xs text-[#4B5563]">
              Kirim rincian pesanan agar dapur langsung memproses pesanan Anda
            </p>
          </div>
        </div>

        <a
          href={waUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors"
        >
          <Send className="w-4 h-4" />
          <span>Kirim Bukti ke WhatsApp</span>
        </a>

        <button
          type="button"
          onClick={() => handleCopy(waMessage, 'wa')}
          className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#DCFCE7] hover:bg-[#BBF7D0] text-[#166534] font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          {copiedKey === 'wa' ? (
            <>
              <Check className="w-4 h-4" />
              <span>Format Pesan WhatsApp Tersalin!</span>
            </>
          ) : (
            <>
              <Copy className="w-4 h-4" />
              <span>Salin Pesan (Cadangan jika WA tidak terbuka)</span>
            </>
          )}
        </button>

        <div className="space-y-1">
          <span className="text-[11px] font-semibold text-[#4B5563]">
            Pratinjau pesan WhatsApp:
          </span>
          <pre className="p-3 rounded-xl bg-[#F9FAFB] border border-gray-200 text-xs font-mono text-[#1F2937] whitespace-pre-wrap leading-relaxed overflow-x-auto">
            {waMessage}
          </pre>
        </div>
      </section>

      <div className="flex flex-col sm:flex-row gap-2.5 print:hidden">
        <button
          type="button"
          onClick={() => window.print()}
          className="flex-1 min-h-[48px] rounded-xl bg-[#DCFCE7] hover:bg-[#BBF7D0] text-[#166534] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          <span>Cetak Nomor Pesanan / Struk</span>
        </button>

        <button
          type="button"
          onClick={onOrderAgain}
          className="flex-1 min-h-[48px] rounded-xl bg-white border border-gray-200 hover:bg-gray-50 text-[#1F2937] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
        >
          <Utensils className="w-4 h-4 text-[#16A34A]" />
          <span>Pesan Menu Lainnya</span>
        </button>
      </div>
    </div>
  );
}
