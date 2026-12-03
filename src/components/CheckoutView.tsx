import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Banknote,
  CheckCircle2,
  CreditCard,
  Mail,
  MapPin,
  Minus,
  Phone,
  Plus,
  QrCode,
  ShieldCheck,
  Store,
  Trash2,
  User,
  Wallet,
} from 'lucide-react';
import {
  EWALLET_CHANNELS,
  VA_BANKS,
  type CartItem,
  type CustomerUser,
  type OrderType,
  type Outlet,
  type PaymentCategory,
  type PublicOrderView,
} from '../shared/types';
import { apiFetch } from '../utils/api';
import {
  calculateServiceFee,
  formatRupiah,
  isValidEmail,
  isValidIndonesiaPhone,
} from '../utils/format';

interface CheckoutViewProps {
  outlet: Outlet;
  orderType: OrderType;
  cart: CartItem[];
  user: CustomerUser | null;
  customerToken: string | null;
  onOpenAuth: () => void;
  onUpdateCartQty: (cartKey: string, delta: number) => void;
  onRemoveCartItem: (cartKey: string) => void;
  onBackToMenu: () => void;
  onOrderCreated: (order: PublicOrderView) => void;
}

export function CheckoutView({
  outlet,
  orderType,
  cart,
  user,
  customerToken,
  onOpenAuth,
  onUpdateCartQty,
  onRemoveCartItem,
  onBackToMenu,
  onOrderCreated,
}: CheckoutViewProps) {
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState(user?.email || '');

  useEffect(() => {
    if (user?.email) {
      setCustomerEmail(user.email);
    }
  }, [user]);

  const [paymentCategory, setPaymentCategory] = useState<PaymentCategory>('QRIS');
  const [selectedBank, setSelectedBank] = useState<string>(VA_BANKS[0]);
  const [selectedWallet, setSelectedWallet] = useState<string>(EWALLET_CHANNELS[0]);

  useEffect(() => {
    if (orderType !== 'Makan Disini' && paymentCategory === 'COD') {
      setPaymentCategory('QRIS');
    }
  }, [orderType, paymentCategory]);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  const subtotal = cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const serviceFee = calculateServiceFee(subtotal, orderType);
  const totalAmount = subtotal + serviceFee;

  const isAuthenticated = Boolean(user && customerToken);
  const nameValid = customerName.trim().length >= 2;
  const phoneValid = isValidIndonesiaPhone(customerPhone);
  const emailValid = isValidEmail(customerEmail);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    setErrorMsg(null);

    if (!isAuthenticated) {
      setErrorMsg('Anda harus masuk terlebih dahulu sebelum melakukan checkout.');
      onOpenAuth();
      return;
    }
    if (cart.length === 0) {
      setErrorMsg('Keranjang Anda masih kosong.');
      return;
    }
    if (!nameValid || !phoneValid || !emailValid) {
      setErrorMsg('Mohon lengkapi nama, nomor WhatsApp (08xx/62xx), dan email yang valid.');
      return;
    }

    const paymentChannel =
      paymentCategory === 'QRIS'
        ? 'QRIS'
        : paymentCategory === 'VA'
          ? selectedBank
          : paymentCategory === 'EWALLET'
            ? selectedWallet
            : 'COD';

    setIsSubmitting(true);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (customerToken) {
        headers.Authorization = `Bearer ${customerToken}`;
      }

      const response = await apiFetch('/api/checkout', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          outletId: outlet.id,
          orderType,
          customerName: customerName.trim(),
          customerEmail: customerEmail.trim(),
          customerPhone: customerPhone.trim(),
          items: cart.map((c) => ({
            menuId: c.menuId,
            quantity: c.quantity,
            portion: c.portion,
            sambal: c.sambal,
            drinkName: c.drinkName,
            extraToppings: c.extraToppings,
            notes: c.notes,
          })),
          paymentCategory,
          paymentChannel,
        }),
      });

      const data = (await response.json()) as { order?: PublicOrderView; error?: string };
      if (!response.ok || !data.order) {
        if (response.status === 401) {
          onOpenAuth();
        }
        setErrorMsg(data.error || 'Gagal membuat pesanan. Silakan coba lagi.');
        return;
      }

      onOrderCreated(data.order);
    } catch {
      setErrorMsg('Koneksi bermasalah. Mohon periksa jaringan Anda dan coba lagi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 pb-24 space-y-5">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onBackToMenu}
          className="w-11 h-11 rounded-xl bg-white border border-gray-200 flex items-center justify-center text-[#1F2937] hover:bg-gray-50 cursor-pointer"
          aria-label="Kembali ke menu"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h1 className="text-xl font-extrabold text-[#166534]">Keranjang &amp; Checkout</h1>
          <p className="text-xs text-[#4B5563]">
            {orderType === 'Bungkus'
              ? 'Pesanan Bungkus dikenakan biaya layanan 5%'
              : 'Makan Disini gratis biaya layanan'}
          </p>
        </div>
      </div>

      {/* Account Gate Banner */}
      {!isAuthenticated ? (
        <section className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-amber-900">Masuk Diperlukan Sebelum Checkout</p>
            <p className="text-xs text-amber-800">
              Anda harus masuk atau daftar akun terlebih dahulu sebelum dapat membuat pesanan.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenAuth}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold shrink-0 cursor-pointer"
          >
            Masuk / Daftar
          </button>
        </section>
      ) : (
        <section className="bg-[#DCFCE7]/60 border border-[#BBF7D0] rounded-2xl px-4 py-3 flex items-center justify-between text-xs text-[#166534]">
          <span className="font-bold">Masuk sebagai: {user?.email}</span>
          <span className="font-semibold">Terhubung ke Pesanan Saya</span>
        </section>
      )}

      {/* Pickup Info */}
      <section className="bg-white rounded-2xl border border-gray-200 p-4 sm:p-5 space-y-3 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Store className="w-5 h-5 text-[#16A34A]" />
            <h2 className="text-base font-bold text-[#1F2937]">Informasi Pengambilan</h2>
          </div>
          <span className="text-xs font-bold text-[#166534] bg-[#DCFCE7] px-3 py-1 rounded-full">
            {orderType}
          </span>
        </div>
        <div className="bg-[#F9FAFB] rounded-xl p-3.5 flex items-start gap-2.5 text-sm">
          <MapPin className="w-4 h-4 text-[#16A34A] mt-0.5 shrink-0" />
          <div>
            <p className="font-bold text-[#1F2937]">{outlet.name}</p>
            <p className="text-xs text-[#4B5563]">{outlet.address}</p>
            <p className="text-xs text-[#166534] font-semibold mt-1">
              Estimasi siap saji: {outlet.estimateMinutes}
            </p>
          </div>
        </div>
      </section>

      {/* Order Items Summary */}
      <section className="bg-white rounded-2xl border border-gray-200 p-4 sm:p-5 space-y-4 shadow-xs">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-[#1F2937]">Rincian Menu</h2>
          <button
            type="button"
            onClick={onBackToMenu}
            className="text-xs font-bold text-[#16A34A] hover:underline cursor-pointer"
          >
            + Tambah Menu
          </button>
        </div>

        {cart.length === 0 ? (
          <div className="py-6 text-center text-sm text-[#4B5563]">
            Keranjang kosong. Silakan kembali ke katalog untuk memilih menu.
          </div>
        ) : (
          <div className="space-y-3">
            {cart.map((item) => (
              <div
                key={item.cartKey}
                className="flex items-start justify-between gap-3 pb-3 border-b border-gray-100 last:border-b-0 last:pb-0"
              >
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm font-bold text-[#1F2937]">{item.name}</h3>
                  <p className="text-xs text-[#4B5563] mt-0.5">
                    {[
                      item.portion,
                      item.sambal,
                      item.drinkName,
                      item.resolvedToppings.map((t) => `+${t.name}`).join(', '),
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Porsi standar'}
                  </p>
                  {item.notes && (
                    <p className="text-xs text-[#166534] italic mt-0.5">Catatan: {item.notes}</p>
                  )}

                  <div className="flex items-center gap-3 mt-2">
                    <div className="inline-flex items-center bg-[#F3F4F6] rounded-lg p-0.5">
                      <button
                        type="button"
                        aria-label="Kurangi"
                        onClick={() => onUpdateCartQty(item.cartKey, -1)}
                        className="w-7 h-7 rounded-md bg-white text-[#1F2937] flex items-center justify-center cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="px-2.5 text-xs font-extrabold tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        aria-label="Tambah"
                        onClick={() => onUpdateCartQty(item.cartKey, 1)}
                        className="w-7 h-7 rounded-md bg-[#16A34A] text-white flex items-center justify-center cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveCartItem(item.cartKey)}
                      className="text-xs text-gray-400 hover:text-[#DC2626] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Hapus
                    </button>
                  </div>
                </div>

                <span className="text-sm font-extrabold text-[#166534] tabular-nums shrink-0">
                  {formatRupiah(item.unitPrice * item.quantity)}
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="bg-[#F9FAFB] rounded-xl p-3.5 space-y-1.5 text-sm">
          <div className="flex justify-between text-[#4B5563]">
            <span>Subtotal Menu</span>
            <span className="font-semibold text-[#1F2937] tabular-nums">
              {formatRupiah(subtotal)}
            </span>
          </div>
          <div className="flex justify-between text-[#4B5563]">
            <span>
              {orderType === 'Bungkus'
                ? 'Biaya Layanan Bungkus (5%)'
                : 'Biaya Layanan (Makan Disini)'}
            </span>
            <span
              className={`font-bold tabular-nums ${
                serviceFee > 0 ? 'text-[#1F2937]' : 'text-[#16A34A]'
              }`}
            >
              {serviceFee > 0 ? formatRupiah(serviceFee) : 'GRATIS (Rp 0)'}
            </span>
          </div>
          <div className="flex justify-between pt-2 border-t border-gray-200 text-base font-extrabold text-[#1F2937]">
            <span>Total Pembayaran</span>
            <span className="text-[#166534] tabular-nums">{formatRupiah(totalAmount)}</span>
          </div>
        </div>
      </section>

      {/* Customer Info & Payment Methods (QRIS, VA, E-Wallet, COD) */}
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <section className="bg-white rounded-2xl border border-gray-200 p-4 sm:p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#1F2937]">Data Pemesan</h2>
            <span className="text-xs font-semibold text-[#166534]">No. Antrean Otomatis</span>
          </div>

          <div className="space-y-3.5">
            <div>
              <label htmlFor="cust-name" className="block text-xs font-bold text-[#4B5563] mb-1">
                Nama Lengkap *
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="cust-name"
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Contoh: Budi Santoso"
                  className={`w-full min-h-[46px] pl-10 pr-10 py-2.5 rounded-xl bg-[#F9FAFB] border text-sm text-[#1F2937] focus:outline-none focus:bg-white ${
                    touched && !nameValid
                      ? 'border-[#EF4444]'
                      : 'border-gray-200 focus:border-[#16A34A]'
                  }`}
                />
                {nameValid && (
                  <CheckCircle2 className="w-4 h-4 text-[#16A34A] absolute right-3.5 top-1/2 -translate-y-1/2" />
                )}
              </div>
              {touched && !nameValid && (
                <p className="text-xs text-[#EF4444] mt-1">Nama minimal 2 karakter.</p>
              )}
            </div>

            <div>
              <label htmlFor="cust-phone" className="block text-xs font-bold text-[#4B5563] mb-1">
                Nomor WhatsApp / HP *
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="cust-phone"
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="081234567890"
                  className={`w-full min-h-[46px] pl-10 pr-10 py-2.5 rounded-xl bg-[#F9FAFB] border text-sm text-[#1F2937] focus:outline-none focus:bg-white ${
                    touched && !phoneValid
                      ? 'border-[#EF4444]'
                      : 'border-gray-200 focus:border-[#16A34A]'
                  }`}
                />
                {phoneValid && (
                  <CheckCircle2 className="w-4 h-4 text-[#16A34A] absolute right-3.5 top-1/2 -translate-y-1/2" />
                )}
              </div>
              {touched && !phoneValid && (
                <p className="text-xs text-[#EF4444] mt-1">
                  Gunakan format nomor HP Indonesia yang valid (08xx atau 628xx).
                </p>
              )}
            </div>

            <div>
              <label htmlFor="cust-email" className="block text-xs font-bold text-[#4B5563] mb-1">
                Alamat Email (Bukti Pesanan) *
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="cust-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="budi@email.com"
                  className={`w-full min-h-[46px] pl-10 pr-10 py-2.5 rounded-xl bg-[#F9FAFB] border text-sm text-[#1F2937] focus:outline-none focus:bg-white ${
                    touched && !emailValid
                      ? 'border-[#EF4444]'
                      : 'border-gray-200 focus:border-[#16A34A]'
                  }`}
                />
                {emailValid && (
                  <CheckCircle2 className="w-4 h-4 text-[#16A34A] absolute right-3.5 top-1/2 -translate-y-1/2" />
                )}
              </div>
              {touched && !emailValid && (
                <p className="text-xs text-[#EF4444] mt-1">Masukkan format email yang valid.</p>
              )}
            </div>
          </div>
        </section>

        {/* Payment Method Selection (Online + COD) */}
        <section className="bg-white rounded-2xl border border-gray-200 p-4 sm:p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#1F2937]">Metode Pembayaran</h2>
              <p className="text-xs text-[#4B5563]">
                {orderType === 'Makan Disini'
                  ? 'Pilih pembayaran online instan atau bayar langsung (COD) di outlet'
                  : 'Pesanan Bungkus (ambil di tempat) hanya mendukung pembayaran non-tunai (QRIS, VA, atau E-Wallet)'}
              </p>
            </div>
          </div>

          <div
            className={`grid gap-2 bg-[#F3F4F6] p-1 rounded-xl ${
              orderType === 'Makan Disini' ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'
            }`}
          >
            {(
              [
                { id: 'QRIS', label: 'QRIS', icon: QrCode },
                { id: 'VA', label: 'Virtual Acc', icon: CreditCard },
                { id: 'EWALLET', label: 'E-Wallet', icon: Wallet },
                ...(orderType === 'Makan Disini'
                  ? ([{ id: 'COD', label: 'COD (Outlet)', icon: Banknote }] as const)
                  : []),
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = paymentCategory === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPaymentCategory(tab.id)}
                  className={`min-h-[48px] px-2 py-2 rounded-lg text-xs font-bold flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                    active
                      ? 'bg-[#16A34A] text-white shadow-xs'
                      : 'text-[#4B5563] hover:text-[#1F2937]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {paymentCategory === 'QRIS' && (
            <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl p-3.5 text-xs text-[#166534] space-y-1">
              <p className="font-bold">QRIS Instant</p>
              <p>
                Scan dari m-Banking (BCA, Mandiri, BRI, BNI) atau e-Wallet (GoPay, OVO, DANA,
                ShopeePay). Kode QR akan muncul setelah Anda menekan tombol buat pesanan.
              </p>
            </div>
          )}

          {paymentCategory === 'VA' && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#4B5563]">Pilih Bank Virtual Account:</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {VA_BANKS.map((bank) => {
                  const active = selectedBank === bank;
                  return (
                    <button
                      key={bank}
                      type="button"
                      onClick={() => setSelectedBank(bank)}
                      className={`min-h-[44px] px-3 py-2 rounded-xl border text-sm font-bold transition-all cursor-pointer ${
                        active
                          ? 'bg-[#DCFCE7] border-[#16A34A] text-[#166534]'
                          : 'bg-[#F9FAFB] border-gray-200 text-[#1F2937] hover:bg-gray-100'
                      }`}
                    >
                      {bank} VA
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {paymentCategory === 'EWALLET' && (
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#4B5563]">Pilih Aplikasi E-Wallet:</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {EWALLET_CHANNELS.map((wallet) => {
                  const active = selectedWallet === wallet;
                  return (
                    <button
                      key={wallet}
                      type="button"
                      onClick={() => setSelectedWallet(wallet)}
                      className={`min-h-[44px] px-3 py-2 rounded-xl border text-sm font-bold transition-all cursor-pointer ${
                        active
                          ? 'bg-[#DCFCE7] border-[#16A34A] text-[#166534]'
                          : 'bg-[#F9FAFB] border-gray-200 text-[#1F2937] hover:bg-gray-100'
                      }`}
                    >
                      {wallet}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {paymentCategory === 'COD' && (
            <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl p-3.5 text-xs text-[#166534] space-y-1">
              <p className="font-bold">COD (Bayar Tunai di Outlet)</p>
              <p>
                Pesanan Anda akan langsung masuk ke antrean dapur. Silakan tunjukkan kode pesanan
                dan bayar tunai sebesar <strong>{formatRupiah(totalAmount)}</strong> saat mengambil
                pesanan di kasir {outlet.name}.
              </p>
            </div>
          )}
        </section>

        {errorMsg && (
          <div
            role="alert"
            className="bg-red-50 border border-red-200 rounded-xl p-3.5 flex items-start gap-2.5 text-sm text-red-800"
          >
            <AlertCircle className="w-5 h-5 text-[#EF4444] shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {!isAuthenticated ? (
          <button
            type="button"
            onClick={onOpenAuth}
            className="w-full h-13 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white font-bold text-base flex items-center justify-center gap-2 shadow-md transition-colors cursor-pointer"
          >
            <ShieldCheck className="w-5 h-5" />
            <span>Masuk / Daftar Dulu untuk Checkout</span>
          </button>
        ) : (
          <button
            type="submit"
            disabled={isSubmitting || cart.length === 0 || !outlet.isOpen}
            className="w-full h-13 rounded-xl bg-[#16A34A] hover:bg-[#15803D] disabled:bg-gray-300 text-white font-bold text-base flex items-center justify-center gap-2 shadow-md transition-colors cursor-pointer"
          >
            <ShieldCheck className="w-5 h-5" />
            <span>
              {isSubmitting
                ? 'Memproses Pesanan...'
                : paymentCategory === 'COD'
                  ? `Buat Pesanan COD · ${formatRupiah(totalAmount)}`
                  : `Buat Pesanan & Bayar · ${formatRupiah(totalAmount)}`}
            </span>
          </button>
        )}
      </form>
    </div>
  );
}
