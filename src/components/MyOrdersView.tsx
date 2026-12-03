import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Clock, Receipt, RefreshCw, ShoppingBag, User } from 'lucide-react';
import type { CustomerUser, PublicOrderView } from '../shared/types';
import { apiFetch } from '../utils/api';
import {
  formatRupiah,
  formatWibDateTime,
  getSavedOrderRefs,
} from '../utils/format';

interface MyOrdersViewProps {
  user: CustomerUser | null;
  customerToken: string | null;
  onOpenAuth: () => void;
  onOpenOrder: (order: PublicOrderView) => void;
  onGoToMenu: () => void;
}

export function MyOrdersView({
  user,
  customerToken,
  onOpenAuth,
  onOpenOrder,
  onGoToMenu,
}: MyOrdersViewProps) {
  const [orders, setOrders] = useState<PublicOrderView[]>([]);
  const [loading, setLoading] = useState(true);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    const mergedMap = new Map<string, PublicOrderView>();

    if (customerToken) {
      try {
        const res = await apiFetch('/api/my-orders', {
          headers: { Authorization: `Bearer ${customerToken}` },
        });
        if (res.ok) {
          const data = (await res.json()) as { orders?: PublicOrderView[] };
          for (const o of data.orders || []) {
            mergedMap.set(o.accessToken, o);
          }
        }
      } catch {
        // Ignore network error
      }
    }

    const refs = getSavedOrderRefs();
    await Promise.all(
      refs.map(async (r) => {
        if (mergedMap.has(r.accessToken)) return;
        try {
          const res = await apiFetch(`/api/orders/status/${r.accessToken}`);
          if (res.ok) {
            const data = (await res.json()) as { order?: PublicOrderView };
            if (data.order) mergedMap.set(data.order.accessToken, data.order);
          }
        } catch {
          // Ignore individual failures
        }
      })
    );

    const sorted = Array.from(mergedMap.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    setOrders(sorted);
    setLoading(false);
  }, [customerToken]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  return (
    <div className="max-w-2xl mx-auto px-4 py-6 pb-24 space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-[#166534]">Pesanan Saya</h1>
          <p className="text-xs text-[#4B5563]">
            {user
              ? `Menampilkan pesanan akun ${user.email} & perangkat ini`
              : 'Riwayat pesanan pada perangkat ini'}
          </p>
        </div>
        <button
          type="button"
          onClick={loadOrders}
          className="min-h-[40px] px-3 rounded-xl bg-white border border-gray-200 text-xs font-bold text-[#1F2937] flex items-center gap-1.5 hover:bg-gray-50 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Segarkan</span>
        </button>
      </div>

      {!user && (
        <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-2xl p-4 flex items-center justify-between gap-3">
          <div className="text-xs text-[#166534]">
            <p className="font-bold">Masuk dengan Email Anda</p>
            <p>Sinkronkan pesanan Anda agar dapat diakses kapan saja.</p>
          </div>
          <button
            type="button"
            onClick={onOpenAuth}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#16A34A] text-white text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <User className="w-3.5 h-3.5" />
            <span>Masuk</span>
          </button>
        </div>
      )}

      {!loading && orders.length === 0 ? (
        <div className="bg-white rounded-2xl border border-gray-200 p-8 text-center space-y-3">
          <ShoppingBag className="w-10 h-10 text-gray-300 mx-auto" />
          <h2 className="text-base font-bold text-[#1F2937]">Belum Ada Riwayat Pesanan</h2>
          <p className="text-xs text-[#4B5563] max-w-xs mx-auto">
            Pesanan yang Anda buat akan muncul di sini untuk pantau status pembayaran dan dapur.
          </p>
          <button
            type="button"
            onClick={onGoToMenu}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#16A34A] text-white text-sm font-bold cursor-pointer"
          >
            Lihat Katalog Menu
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((order) => {
            const paymentStatus = order.payment.status;
            const statusText =
              paymentStatus === 'PAID'
                ? `LUNAS · ${order.kitchenStatus}`
                : paymentStatus === 'COD_UNPAID'
                  ? `COD · ${order.kitchenStatus}`
                  : paymentStatus === 'PENDING'
                    ? 'Menunggu Pembayaran'
                    : paymentStatus === 'EXPIRED'
                      ? 'Kedaluwarsa'
                      : 'Gagal';

            const statusColor =
              paymentStatus === 'PAID'
                ? 'bg-[#DCFCE7] text-[#166534]'
                : paymentStatus === 'COD_UNPAID' || paymentStatus === 'PENDING'
                  ? 'bg-amber-50 text-amber-800'
                  : 'bg-red-50 text-[#DC2626]';

            const isTicketReady = paymentStatus === 'PAID' || paymentStatus === 'COD_UNPAID';

            return (
              <div
                key={order.accessToken}
                className="bg-white rounded-2xl border border-gray-200 p-4 shadow-xs flex items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-mono font-extrabold text-[#1F2937]">
                      {order.orderCode}
                    </span>
                    <span
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${statusColor}`}
                    >
                      {statusText}
                    </span>
                  </div>
                  <p className="text-xs text-[#4B5563] truncate">
                    {order.outletName} · {order.orderType} ·{' '}
                    <strong className="text-[#166534]">{formatRupiah(order.totalAmount)}</strong>
                  </p>
                  <p className="text-[11px] text-gray-400 flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {formatWibDateTime(order.createdAt)}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenOrder(order)}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Receipt className="w-3.5 h-3.5" />
                  <span>{isTicketReady ? 'Tiket' : 'Bayar'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
