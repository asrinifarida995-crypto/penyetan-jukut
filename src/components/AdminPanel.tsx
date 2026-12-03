import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Banknote,
  BarChart3,
  CheckCircle2,
  ChefHat,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  Store,
  Utensils,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  DailySalesSummary,
  KitchenStatus,
  MenuItem,
  OrderRecord,
  Outlet,
} from '../shared/types';
import { apiFetch } from '../utils/api';
import { formatRupiah, formatWibDateTime } from '../utils/format';

interface AdminPanelProps {
  onCatalogChanged: () => void;
}

type AdminTab = 'orders' | 'menu' | 'sales';

function playNewOrderChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const freqs = [587.33, 880];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.3);
    });
  } catch {
    // Audio playback blocked before user gesture
  }
}

export function AdminPanel({ onCatalogChanged }: AdminPanelProps) {
  const [authMode, setAuthMode] = useState<'loading' | 'env' | 'claimed' | 'needs_setup'>('loading');
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTab>('orders');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [outletFilter, setOutletFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [summary, setSummary] = useState<DailySalesSummary | null>(null);

  const [editingPrice, setEditingPrice] = useState<Record<string, string>>({});
  const [editingImage, setEditingImage] = useState<Record<string, string>>({});
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  const knownPaidIdsRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    apiFetch('/api/admin/auth-status')
      .then((r) => r.json())
      .then((d: { mode?: 'env' | 'claimed' | 'needs_setup' }) => {
        setAuthMode(d.mode || 'claimed');
      })
      .catch(() => setAuthMode('claimed'));
  }, []);

  const authHeaders = useCallback(
    () => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken || ''}`,
    }),
    [adminToken]
  );

  const fetchDashboardData = useCallback(async () => {
    if (!adminToken) return;
    try {
      const [ordersRes, menuRes, outletsRes, salesRes] = await Promise.all([
        apiFetch(`/api/admin/orders?outletId=${encodeURIComponent(outletFilter)}`, {
          headers: authHeaders(),
        }),
        apiFetch('/api/admin/menu', { headers: authHeaders() }),
        apiFetch('/api/admin/outlets', { headers: authHeaders() }),
        apiFetch('/api/admin/sales-summary', { headers: authHeaders() }),
      ]);

      if (ordersRes.status === 401) {
        setAdminToken(null);
        setAuthError('Sesi admin berakhir. Silakan login kembali.');
        return;
      }

      if (ordersRes.ok) {
        const od = (await ordersRes.json()) as { orders?: OrderRecord[] };
        const list = od.orders || [];
        const activeIds = new Set(
          list
            .filter((o) => o.payment.status === 'PAID' || o.payment.status === 'COD_UNPAID')
            .map((o) => o.id)
        );
        if (knownPaidIdsRef.current !== null) {
          let hasNewOrder = false;
          for (const id of activeIds) {
            if (!knownPaidIdsRef.current.has(id)) {
              hasNewOrder = true;
              break;
            }
          }
          if (hasNewOrder && soundEnabled) {
            playNewOrderChime();
          }
        }
        knownPaidIdsRef.current = activeIds;
        setOrders(list);
      }

      if (menuRes.ok) {
        const md = (await menuRes.json()) as { menuItems?: MenuItem[] };
        if (md.menuItems) setMenuItems(md.menuItems);
      }
      if (outletsRes.ok) {
        const outd = (await outletsRes.json()) as { outlets?: Outlet[] };
        if (outd.outlets) setOutlets(outd.outlets);
      }
      if (salesRes.ok) {
        const sd = (await salesRes.json()) as { summary?: DailySalesSummary };
        if (sd.summary) setSummary(sd.summary);
      }
    } catch {
      // Ignore transient polling failures
    }
  }, [adminToken, outletFilter, authHeaders, soundEnabled]);

  useEffect(() => {
    if (!adminToken) return;
    fetchDashboardData();
    const timer = window.setInterval(fetchDashboardData, 3000);
    return () => window.clearInterval(timer);
  }, [adminToken, fetchDashboardData]);

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    const endpoint = authMode === 'needs_setup' ? '/api/admin/bootstrap' : '/api/admin/login';
    try {
      const res = await apiFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcodeInput }),
      });
      const data = (await res.json()) as { token?: string; error?: string };
      if (!res.ok || !data.token) {
        setAuthError(data.error || 'Gagal autentikasi admin.');
        return;
      }
      setPasscodeInput('');
      setAdminToken(data.token);
      setAuthMode('claimed');
    } catch {
      setAuthError('Gagal menghubungi server.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const showNotice = (msg: string) => {
    setFeedbackMsg(msg);
    window.setTimeout(() => setFeedbackMsg(null), 2500);
  };

  const handleUpdateKitchenStatus = async (orderCode: string, kitchenStatus: KitchenStatus) => {
    const res = await apiFetch(`/api/admin/orders/${encodeURIComponent(orderCode)}/status`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({ kitchenStatus }),
    });
    if (res.ok) {
      showNotice(`Status ${orderCode} diubah menjadi ${kitchenStatus}`);
      fetchDashboardData();
    }
  };

  const handleConfirmCod = async (orderCode: string) => {
    const res = await apiFetch(`/api/admin/orders/${encodeURIComponent(orderCode)}/confirm-cod`, {
      method: 'POST',
      headers: authHeaders(),
    });
    if (res.ok) {
      showNotice(`Pembayaran COD ${orderCode} ditandai LUNAS`);
      fetchDashboardData();
    }
  };

  const handleToggleMenuStock = async (item: MenuItem) => {
    const res = await apiFetch(`/api/admin/menu/${encodeURIComponent(item.id)}`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({ inStock: !item.inStock }),
    });
    if (res.ok) {
      showNotice(`Stok ${item.name} diperbarui`);
      onCatalogChanged();
      fetchDashboardData();
    }
  };

  const handleToggleMenuActive = async (item: MenuItem) => {
    const res = await apiFetch(`/api/admin/menu/${encodeURIComponent(item.id)}`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({ isActive: !item.isActive }),
    });
    if (res.ok) {
      showNotice(`${item.name} ${!item.isActive ? 'diaktifkan' : 'dinonaktifkan'}`);
      onCatalogChanged();
      fetchDashboardData();
    }
  };

  const handleSaveMenuPriceAndImage = async (item: MenuItem) => {
    const priceVal = editingPrice[item.id] !== undefined ? Number(editingPrice[item.id]) : item.price;
    const imageVal = editingImage[item.id] !== undefined ? editingImage[item.id] : item.imageUrl || '';
    const res = await apiFetch(`/api/admin/menu/${encodeURIComponent(item.id)}`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({ price: priceVal, imageUrl: imageVal }),
    });
    if (res.ok) {
      showNotice(`Menu ${item.name} tersimpan`);
      onCatalogChanged();
      fetchDashboardData();
    }
  };

  const handleToggleOutlet = async (outlet: Outlet) => {
    const res = await apiFetch(`/api/admin/outlets/${encodeURIComponent(outlet.id)}`, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify({ isOpen: !outlet.isOpen }),
    });
    if (res.ok) {
      showNotice(`${outlet.name} sekarang ${!outlet.isOpen ? 'BUKA' : 'TUTUP'}`);
      onCatalogChanged();
      fetchDashboardData();
    }
  };

  // Unauthenticated Login / First-Run Setup Form
  if (!adminToken) {
    return (
      <div className="max-w-md mx-auto px-4 py-12 pb-24">
        <div className="bg-white rounded-2xl border border-gray-200 p-6 shadow-sm space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#DCFCE7] text-[#166534] flex items-center justify-center shrink-0">
              {authMode === 'needs_setup' ? (
                <KeyRound className="w-5 h-5" />
              ) : (
                <Lock className="w-5 h-5" />
              )}
            </div>
            <div>
              <h1 className="text-lg font-extrabold text-[#166534]">
                {authMode === 'needs_setup' ? 'Setup Passcode Admin' : 'Login Panel Penjual'}
              </h1>
              <p className="text-xs text-[#4B5563]">
                {authMode === 'needs_setup'
                  ? 'Buat passcode admin pertama kali untuk mengelola Penyetan Jukut.'
                  : 'Khusus pengelola outlet Penyetan Jukut.'}
              </p>
            </div>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div>
              <label htmlFor="admin-passcode" className="block text-xs font-bold text-[#4B5563] mb-1">
                {authMode === 'needs_setup' ? 'Buat Passcode Baru (min. 6 karakter)' : 'Passcode Admin'}
              </label>
              <input
                id="admin-passcode"
                type="password"
                required
                minLength={6}
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                placeholder="Masukkan passcode..."
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#F9FAFB] border border-gray-200 text-sm text-[#1F2937] focus:outline-none focus:border-[#16A34A] focus:bg-white"
              />
            </div>

            {authError && (
              <p className="text-xs font-semibold text-[#EF4444]" role="alert">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={authSubmitting || authMode === 'loading'}
              className="w-full min-h-[48px] rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white font-bold text-sm cursor-pointer"
            >
              {authSubmitting
                ? 'Memverifikasi...'
                : authMode === 'needs_setup'
                  ? 'Simpan Passcode & Masuk'
                  : 'Masuk Panel Admin'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const filteredOrders = orders.filter((o) => {
    if (statusFilter === 'all') return true;
    if (statusFilter === 'PENDING') return o.payment.status === 'PENDING';
    if (statusFilter === 'COD_UNPAID') return o.payment.status === 'COD_UNPAID';
    return (
      (o.payment.status === 'PAID' || o.payment.status === 'COD_UNPAID') &&
      o.kitchenStatus === statusFilter
    );
  });

  return (
    <div className="max-w-6xl mx-auto px-4 lg:px-8 py-6 pb-24 space-y-5">
      {/* Top Admin Header */}
      <div className="bg-white rounded-2xl border border-gray-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
        <div>
          <h1 className="text-xl font-extrabold text-[#166534]">Panel Penjual Penyetan Jukut</h1>
          <p className="text-xs text-[#4B5563]">
            Pantau pesanan masuk real-time, kelola stok menu, dan rekap harian
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setSoundEnabled((s) => !s)}
            className={`min-h-[40px] px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              soundEnabled
                ? 'bg-[#DCFCE7] border-[#16A34A] text-[#166534]'
                : 'bg-[#F9FAFB] border-gray-200 text-[#4B5563]'
            }`}
          >
            {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            <span>{soundEnabled ? 'Suara Aktif' : 'Suara Bisu'}</span>
          </button>

          <button
            type="button"
            onClick={fetchDashboardData}
            className="min-h-[40px] px-3 rounded-xl bg-[#F9FAFB] border border-gray-200 text-xs font-bold text-[#1F2937] flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={() => {
              knownPaidIdsRef.current = null;
              setAdminToken(null);
            }}
            className="min-h-[40px] px-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-[#DC2626] flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar</span>
          </button>
        </div>
      </div>

      {feedbackMsg && (
        <div className="bg-[#DCFCE7] border border-[#16A34A] text-[#166534] px-4 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{feedbackMsg}</span>
        </div>
      )}

      {/* Admin Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
        {(
          [
            { id: 'orders', label: 'Antrean Pesanan', icon: ChefHat },
            { id: 'menu', label: 'Kelola Menu & Outlet', icon: Utensils },
            { id: 'sales', label: 'Rekap Penjualan Harian', icon: BarChart3 },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-bold flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-[#16A34A] text-white shadow-xs'
                  : 'bg-white border border-gray-200 text-[#4B5563] hover:text-[#1F2937]'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: ORDERS QUEUE */}
      {activeTab === 'orders' && (
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 justify-between">
            <select
              aria-label="Filter Outlet"
              value={outletFilter}
              onChange={(e) => setOutletFilter(e.target.value)}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white border border-gray-200 text-sm font-bold text-[#1F2937] cursor-pointer"
            >
              <option value="all">Semua Outlet</option>
              {outlets.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {['all', 'Baru', 'Diproses', 'Siap Diambil', 'Selesai', 'COD_UNPAID', 'PENDING'].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer ${
                    statusFilter === st
                      ? 'bg-[#166534] text-white'
                      : 'bg-white border border-gray-200 text-[#4B5563]'
                  }`}
                >
                  {st === 'all'
                    ? 'Semua'
                    : st === 'PENDING'
                      ? 'Menunggu Online'
                      : st === 'COD_UNPAID'
                        ? 'COD Belum Lunas'
                        : st}
                </button>
              ))}
            </div>
          </div>

          {filteredOrders.length === 0 ? (
            <div className="bg-white rounded-2xl border border-gray-200 p-8 text-center text-sm text-[#4B5563]">
              Belum ada pesanan pada filter ini.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredOrders.map((order) => {
                const isPaid = order.payment.status === 'PAID';
                const isCodUnpaid = order.payment.status === 'COD_UNPAID';
                const canProcessKitchen = isPaid || isCodUnpaid;
                const nextStatuses: KitchenStatus[] = ['Baru', 'Diproses', 'Siap Diambil', 'Selesai'];

                return (
                  <article
                    key={order.id}
                    className="bg-white rounded-2xl border border-gray-200 p-4 shadow-xs space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-mono font-extrabold text-[#1F2937]">
                            {order.orderCode}
                          </span>
                          <span className="text-xs font-extrabold px-2 py-0.5 rounded bg-[#DCFCE7] text-[#166534] tabular-nums">
                            #{String(order.queueNumber).padStart(2, '0')} · {order.orderType}
                          </span>
                        </div>
                        <p className="text-xs text-[#4B5563] mt-0.5">
                          {order.outletName} · {formatWibDateTime(order.createdAt)}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-extrabold px-2.5 py-1 rounded-full shrink-0 ${
                          isPaid
                            ? 'bg-[#DCFCE7] text-[#166534]'
                            : isCodUnpaid
                              ? 'bg-amber-50 border border-amber-200 text-amber-800'
                              : order.payment.status === 'PENDING'
                                ? 'bg-amber-50 text-amber-800'
                                : 'bg-red-50 text-[#DC2626]'
                        }`}
                      >
                        {isPaid
                          ? `LUNAS (${order.payment.channel})`
                          : isCodUnpaid
                            ? 'COD (Bayar di Outlet)'
                            : order.payment.status}
                      </span>
                    </div>

                    <div className="text-xs text-[#1F2937] bg-[#F9FAFB] rounded-xl p-3 space-y-1">
                      <p className="font-bold">
                        Pemesan: {order.customerName} ({order.customerPhone})
                      </p>
                      <ul className="space-y-1 pt-1">
                        {order.items.map((it, idx) => (
                          <li key={idx} className="flex justify-between gap-2">
                            <span>
                              <strong>{it.quantity}x</strong> {it.name}
                              {[
                                it.portion,
                                it.sambal,
                                it.drinkName,
                                it.extraToppings.map((t) => `+${t.name}`).join(', '),
                              ]
                                .filter(Boolean)
                                .join(' · ')
                                ? ` (${[
                                    it.portion,
                                    it.sambal,
                                    it.drinkName,
                                    it.extraToppings.map((t) => `+${t.name}`).join(', '),
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')})`
                                : ''}
                              {it.notes ? ` — "${it.notes}"` : ''}
                            </span>
                            <span className="font-bold tabular-nums shrink-0">
                              {formatRupiah(it.lineTotal)}
                            </span>
                          </li>
                        ))}
                      </ul>
                      {order.serviceFee > 0 && (
                        <div className="pt-1 flex justify-between text-[#4B5563]">
                          <span>Biaya Layanan Bungkus (5%)</span>
                          <span className="font-bold tabular-nums">{formatRupiah(order.serviceFee)}</span>
                        </div>
                      )}
                      <div className="pt-1.5 border-t border-gray-200 flex justify-between font-extrabold text-[#166534]">
                        <span>Total</span>
                        <span className="tabular-nums">{formatRupiah(order.totalAmount)}</span>
                      </div>
                    </div>

                    {isCodUnpaid && (
                      <button
                        type="button"
                        onClick={() => handleConfirmCod(order.orderCode)}
                        className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Banknote className="w-4 h-4" />
                        <span>Tandai COD Lunas (Sudah Dibayar di Kasir)</span>
                      </button>
                    )}

                    {canProcessKitchen && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {nextStatuses.map((st) => {
                          const current = order.kitchenStatus === st;
                          return (
                            <button
                              key={st}
                              type="button"
                              onClick={() => handleUpdateKitchenStatus(order.orderCode, st)}
                              className={`flex-1 min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                                current
                                  ? 'bg-[#16A34A] text-white'
                                  : 'bg-[#F3F4F6] text-[#1F2937] hover:bg-gray-200'
                              }`}
                            >
                              {st}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* TAB 2: MENU & OUTLET MANAGEMENT */}
      {activeTab === 'menu' && (
        <div className="space-y-6">
          {/* Outlets Toggle */}
          <section className="bg-white rounded-2xl border border-gray-200 p-4 sm:p-5 space-y-3 shadow-xs">
            <div className="flex items-center gap-2">
              <Store className="w-5 h-5 text-[#16A34A]" />
              <h2 className="text-base font-bold text-[#1F2937]">Status Buka / Tutup Outlet</h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {outlets.map((outlet) => (
                <div
                  key={outlet.id}
                  className="bg-[#F9FAFB] border border-gray-200 rounded-xl p-3.5 flex items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-bold text-[#1F2937]">{outlet.name}</p>
                    <p className="text-xs text-[#4B5563]">{outlet.address}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleOutlet(outlet)}
                    className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-bold shrink-0 cursor-pointer ${
                      outlet.isOpen
                        ? 'bg-[#16A34A] text-white'
                        : 'bg-[#EF4444] text-white'
                    }`}
                  >
                    {outlet.isOpen ? 'Buka' : 'Tutup'}
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* Menu Items Table/Cards */}
          <section className="bg-white rounded-2xl border border-gray-200 p-4 sm:p-5 space-y-4 shadow-xs">
            <h2 className="text-base font-bold text-[#1F2937]">Daftar Menu, Harga &amp; Stok</h2>
            <div className="space-y-3">
              {menuItems.map((item) => {
                const priceInput =
                  editingPrice[item.id] !== undefined ? editingPrice[item.id] : String(item.price);
                const imgInput =
                  editingImage[item.id] !== undefined ? editingImage[item.id] : item.imageUrl || '';

                return (
                  <div
                    key={item.id}
                    className="bg-[#F9FAFB] border border-gray-200 rounded-xl p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-[#166534] uppercase">
                          {item.category}
                        </span>
                        <span className="text-sm font-extrabold text-[#1F2937]">{item.name}</span>
                      </div>
                      <p className="text-xs text-[#4B5563] truncate">{item.description}</p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="number"
                        aria-label={`Harga ${item.name}`}
                        value={priceInput}
                        onChange={(e) =>
                          setEditingPrice((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        className="w-28 min-h-[38px] px-2.5 py-1 rounded-lg bg-white border border-gray-200 text-xs font-bold tabular-nums"
                      />
                      <input
                        type="url"
                        aria-label={`URL gambar ${item.name}`}
                        value={imgInput}
                        placeholder="URL gambar (opsional)"
                        onChange={(e) =>
                          setEditingImage((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        className="w-44 min-h-[38px] px-2.5 py-1 rounded-lg bg-white border border-gray-200 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveMenuPriceAndImage(item)}
                        className="min-h-[38px] px-3 rounded-lg bg-[#166534] text-white text-xs font-bold cursor-pointer"
                      >
                        Simpan
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleMenuStock(item)}
                        className={`min-h-[38px] px-3 rounded-lg text-xs font-bold cursor-pointer ${
                          item.inStock
                            ? 'bg-[#DCFCE7] text-[#166534]'
                            : 'bg-red-50 text-[#DC2626]'
                        }`}
                      >
                        {item.inStock ? 'Tersedia' : 'Stok Habis'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleMenuActive(item)}
                        className={`min-h-[38px] px-3 rounded-lg text-xs font-bold cursor-pointer ${
                          item.isActive
                            ? 'bg-white border border-gray-200 text-[#1F2937]'
                            : 'bg-gray-300 text-gray-700'
                        }`}
                      >
                        {item.isActive ? 'Aktif' : 'Nonaktif'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: DAILY SALES RECAP */}
      {activeTab === 'sales' && summary && (
        <section className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-xs">
              <span className="text-xs font-semibold text-[#4B5563]">
                Omzet Hari Ini ({summary.date})
              </span>
              <p className="text-2xl font-extrabold text-[#166534] tabular-nums mt-1">
                {formatRupiah(summary.totalRevenue)}
              </p>
            </div>
            <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-xs">
              <span className="text-xs font-semibold text-[#4B5563]">Pesanan Lunas</span>
              <p className="text-2xl font-extrabold text-[#1F2937] tabular-nums mt-1">
                {summary.paidOrdersCount}
              </p>
            </div>
            <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-xs">
              <span className="text-xs font-semibold text-[#4B5563]">Menunggu Bayar</span>
              <p className="text-2xl font-extrabold text-amber-700 tabular-nums mt-1">
                {summary.pendingOrdersCount}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white rounded-2xl border border-gray-200 p-4 space-y-3 shadow-xs">
              <h3 className="text-sm font-bold text-[#1F2937]">Rekap per Outlet</h3>
              <div className="space-y-2 text-sm">
                {summary.byOutlet.map((row) => (
                  <div
                    key={row.outletId}
                    className="flex items-center justify-between bg-[#F9FAFB] rounded-xl px-3.5 py-2.5"
                  >
                    <div>
                      <p className="font-bold text-[#1F2937]">{row.outletName}</p>
                      <p className="text-xs text-[#4B5563] tabular-nums">
                        {row.ordersCount} transaksi lunas
                      </p>
                    </div>
                    <span className="font-extrabold text-[#166534] tabular-nums">
                      {formatRupiah(row.revenue)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-gray-200 p-4 space-y-3 shadow-xs">
              <h3 className="text-sm font-bold text-[#1F2937]">Menu Terlaris Hari Ini</h3>
              {summary.topItems.length === 0 ? (
                <p className="text-xs text-[#4B5563]">Belum ada penjualan lunas hari ini.</p>
              ) : (
                <div className="space-y-2 text-sm">
                  {summary.topItems.map((it) => (
                    <div
                      key={it.name}
                      className="flex items-center justify-between bg-[#F9FAFB] rounded-xl px-3.5 py-2.5"
                    >
                      <span className="font-semibold text-[#1F2937]">
                        {it.name} <span className="text-xs text-[#4B5563]">({it.quantity}x)</span>
                      </span>
                      <span className="font-extrabold text-[#166534] tabular-nums">
                        {formatRupiah(it.revenue)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
