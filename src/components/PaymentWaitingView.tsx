import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  Banknote,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  ExternalLink,
  Printer,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Wallet,
  XCircle,
} from 'lucide-react';
import {
  EWALLET_CHANNELS,
  VA_BANKS,
  type PaymentCategory,
  type PublicOrderView,
} from '../shared/types';
import { apiFetch, isStaticMode } from '../utils/api';
import { formatRupiah } from '../utils/format';

interface PaymentWaitingViewProps {
  order: PublicOrderView;
  onOrderUpdated: (order: PublicOrderView) => void;
  onBackToMenu: () => void;
}

function ScannableQrCode({ value }: { value: string }) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(value, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#1F2937', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [value]);

  if (!dataUrl) {
    return (
      <div className="w-52 h-52 mx-auto rounded-lg bg-gray-100 flex items-center justify-center text-xs text-[#4B5563]">
        Menyiapkan QR...
      </div>
    );
  }

  return (
    <img
      src={dataUrl}
      alt="QR Code Pembayaran QRIS Penyetan Jukut"
      className="w-52 h-52 mx-auto rounded-lg"
    />
  );
}

export function PaymentWaitingView({
  order,
  onOrderUpdated,
  onBackToMenu,
}: PaymentWaitingViewProps) {
  const [secondsLeft, setSecondsLeft] = useState<number>(() => {
    const diff = Math.floor((new Date(order.payment.expiresAt).getTime() - Date.now()) / 1000);
    return Math.max(0, diff);
  });
  const [copiedLabel, setCopiedLabel] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [retryMode, setRetryMode] = useState(false);
  const [retryCategory, setRetryCategory] = useState<PaymentCategory>('QRIS');
  const [retryBank, setRetryBank] = useState<string>(VA_BANKS[0]);
  const [retryWallet, setRetryWallet] = useState<string>(EWALLET_CHANNELS[0]);
  const [actionError, setActionError] = useState<string | null>(null);

  // Countdown timer synced to server expiresAt
  useEffect(() => {
    const updateTimer = () => {
      const diff = Math.floor((new Date(order.payment.expiresAt).getTime() - Date.now()) / 1000);
      setSecondsLeft(Math.max(0, diff));
    };
    updateTimer();
    const interval = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(interval);
  }, [order.payment.expiresAt]);

  // Real automatic polling every 2.5s while PENDING
  useEffect(() => {
    if (order.payment.status !== 'PENDING') return;
    const poll = window.setInterval(async () => {
      try {
        const res = await apiFetch(`/api/orders/status/${order.accessToken}`);
        if (res.ok) {
          const data = (await res.json()) as { order?: PublicOrderView };
          if (data.order) {
            onOrderUpdated(data.order);
          }
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 2500);
    return () => window.clearInterval(poll);
  }, [order.accessToken, order.payment.status, onOrderUpdated]);

  const handleManualCheck = async () => {
    setIsChecking(true);
    setActionError(null);
    try {
      const res = await apiFetch(`/api/orders/status/${order.accessToken}`);
      if (res.ok) {
        const data = (await res.json()) as { order?: PublicOrderView };
        if (data.order) onOrderUpdated(data.order);
      }
    } catch {
      setActionError('Gagal memeriksa status pembayaran.');
    } finally {
      setIsChecking(false);
    }
  };

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLabel(label);
      window.setTimeout(() => setCopiedLabel(null), 2000);
    } catch {
      setCopiedLabel(null);
    }
  };

  const handleSimulateWebhook = async (outcome: 'paid' | 'expired' | 'failed') => {
    setSimulating(true);
    setActionError(null);
    try {
      const res = await apiFetch('/api/sandbox/simulate-webhook', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessToken: order.accessToken, outcome }),
      });
      const data = (await res.json()) as { order?: PublicOrderView; error?: string };
      if (!res.ok || !data.order) {
        setActionError(data.error || 'Simulasi webhook gagal.');
        return;
      }
      onOrderUpdated(data.order);
    } catch {
      setActionError('Gagal menghubungi server sandbox.');
    } finally {
      setSimulating(false);
    }
  };

  const handleRetryPayment = async () => {
    setIsChecking(true);
    setActionError(null);
    const channel =
      retryCategory === 'QRIS'
        ? 'QRIS'
        : retryCategory === 'COD'
          ? 'COD'
          : retryCategory === 'VA'
            ? retryBank
            : retryWallet;
    try {
      const res = await apiFetch(`/api/orders/${order.accessToken}/retry-payment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paymentCategory: retryCategory,
          paymentChannel: channel,
        }),
      });
      const data = (await res.json()) as { order?: PublicOrderView; error?: string };
      if (!res.ok || !data.order) {
        setActionError(data.error || 'Gagal mengganti metode pembayaran.');
        return;
      }
      setRetryMode(false);
      onOrderUpdated(data.order);
    } catch {
      setActionError('Koneksi bermasalah saat membuat pembayaran baru.');
    } finally {
      setIsChecking(false);
    }
  };

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const formattedCountdown = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  const isTerminalFailure =
    order.payment.status === 'EXPIRED' || order.payment.status === 'FAILED';

  return (
    <div className="max-w-xl mx-auto px-4 py-6 pb-24 space-y-5">
      {/* Status Header */}
      <section className="bg-white rounded-2xl border border-gray-200 p-5 shadow-xs space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-extrabold text-[#166534]">
              {isTerminalFailure
                ? order.payment.status === 'EXPIRED'
                  ? 'Waktu Pembayaran Habis'
                  : 'Pembayaran Gagal'
                : 'Menunggu Pembayaran'}
            </h1>
            <p className="text-xs text-[#4B5563] mt-0.5">
              {order.outletName} · {order.orderType} · Antrean #{String(order.queueNumber).padStart(2, '0')}
            </p>
          </div>

          {!isTerminalFailure && (
            <div className="flex items-center gap-1.5 bg-amber-50 border border-amber-200 text-amber-800 px-3 py-1.5 rounded-full text-xs font-extrabold tabular-nums shrink-0 print:hidden">
              <Clock className="w-3.5 h-3.5" />
              <span>{formattedCountdown}</span>
            </div>
          )}
        </div>

        {/* Issued Order Number Banner */}
        <div className="bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl p-3.5 flex items-center justify-between gap-2">
          <div>
            <span className="block text-xs font-semibold text-[#166534]">Nomor Pesanan Anda</span>
            <span className="text-lg font-mono font-extrabold text-[#1F2937] tracking-wide">
              {order.orderCode}
            </span>
          </div>
          <div className="flex items-center gap-1.5 print:hidden">
            <button
              type="button"
              onClick={() => handleCopy(order.orderCode, 'orderCode')}
              className="min-h-[38px] px-2.5 rounded-lg bg-white border border-gray-200 text-xs font-bold text-[#166534] flex items-center gap-1 cursor-pointer"
            >
              {copiedLabel === 'orderCode' ? (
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
              className="min-h-[38px] px-2.5 rounded-lg bg-[#166534] text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> Cetak
            </button>
          </div>
        </div>

        {/* Payment Failure / Expired State */}
        {isTerminalFailure ? (
          <div className="bg-red-50 border border-red-200 rounded-xl p-4 space-y-3">
            <div className="flex items-start gap-2.5 text-red-800">
              <XCircle className="w-5 h-5 text-[#EF4444] shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="font-bold">
                  {order.payment.status === 'EXPIRED'
                    ? 'Batas waktu pembayaran telah berakhir.'
                    : 'Transaksi ditolak atau dibatalkan oleh gateway.'}
                </p>
                <p className="text-xs mt-0.5">
                  Anda dapat mencoba bayar ulang atau mengganti metode pembayaran (
                  {order.orderType === 'Makan Disini'
                    ? 'QRIS, Virtual Account, E-Wallet, atau COD'
                    : 'QRIS, Virtual Account, atau E-Wallet'}
                  ).
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setRetryMode(true)}
              className="w-full min-h-[44px] rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white font-bold text-sm cursor-pointer"
            >
              Coba Bayar Lagi / Ganti Metode
            </button>
          </div>
        ) : (
          /* Active Payment Method Box */
          <div className="bg-[#F9FAFB] border border-gray-200 rounded-2xl p-4 space-y-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-extrabold text-[#166534] bg-[#DCFCE7] px-2.5 py-1 rounded-full">
                {order.payment.channel}
              </span>
              <span className="text-[#4B5563] font-medium">
                Ref: <span className="font-mono">{order.payment.gatewayReference}</span>
              </span>
            </div>

            {order.payment.category === 'QRIS' && (() => {
              const buildSandboxScanUrl = () => {
                const u = new URL(window.location.pathname || '/', window.location.origin);
                u.searchParams.set('order', order.accessToken);
                u.searchParams.set('qris_scan', '1');
                if (isStaticMode()) {
                  u.searchParams.set('code', order.orderCode);
                  u.searchParams.set('total', String(order.totalAmount));
                  u.searchParams.set('outlet', order.outletName);
                  u.searchParams.set('q', String(order.queueNumber));
                  u.searchParams.set('type', order.orderType);
                  u.searchParams.set('name', order.customerName);
                }
                return u.toString();
              };
              const qrisScanUrl =
                order.payment.mode === 'sandbox'
                  ? buildSandboxScanUrl()
                  : order.payment.qrString || order.orderCode;
              return (
                <div className="text-center space-y-3">
                  <div className="bg-white p-4 rounded-2xl border border-gray-200 inline-block shadow-xs">
                    <ScannableQrCode value={qrisScanUrl} />
                    <p className="text-[11px] font-bold text-[#4B5563] mt-2">
                      NMID: ID1020304958102 · PENYETAN JUKUT
                    </p>
                  </div>
                  <p className="text-xs text-[#4B5563] max-w-sm mx-auto">
                    Scan QR Code di atas dengan kamera HP atau aplikasi QR Scanner untuk langsung
                    lanjut ke website dan mengonfirmasi pembayaran.
                  </p>
                  {order.payment.mode === 'sandbox' && (
                    <div className="flex flex-wrap items-center justify-center gap-2 print:hidden">
                      <button
                        type="button"
                        disabled={simulating}
                        onClick={() => handleSimulateWebhook('paid')}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Lanjut ke Website (Simulasi Scan QRIS)</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}

            {order.payment.category === 'VA' && (
              <div className="space-y-3">
                <div className="bg-white rounded-xl border border-gray-200 p-4 flex items-center justify-between gap-2">
                  <div>
                    <span className="block text-xs text-[#4B5563]">
                      Nomor Virtual Account ({order.payment.channel})
                    </span>
                    <span className="text-lg font-mono font-extrabold text-[#1F2937] tracking-wider">
                      {order.payment.vaNumber}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(order.payment.vaNumber || '', 'va')}
                    className="min-h-[40px] px-3 rounded-lg bg-[#DCFCE7] text-[#166534] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedLabel === 'va' ? (
                      <>
                        <Check className="w-3.5 h-3.5" /> Tersalin
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" /> Salin VA
                      </>
                    )}
                  </button>
                </div>
                <p className="text-xs text-[#4B5563]">
                  Transfer tepat sesuai nominal melalui m-Banking, ATM, atau Internet Banking ke nomor
                  Virtual Account di atas.
                </p>
              </div>
            )}

            {order.payment.category === 'EWALLET' && (
              <div className="space-y-3 text-center">
                <div className="bg-white rounded-xl border border-gray-200 p-4 space-y-2">
                  <Wallet className="w-8 h-8 text-[#16A34A] mx-auto" />
                  <p className="text-sm font-bold text-[#1F2937]">
                    Pembayaran via {order.payment.channel}
                  </p>
                  <p className="text-xs text-[#4B5563]">
                    Klik tombol di bawah untuk membuka aplikasi {order.payment.channel} atau
                    selesaikan konfirmasi pada notifikasi aplikasi Anda.
                  </p>
                  {order.payment.deeplinkUrl && (
                    <a
                      href={order.payment.deeplinkUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 py-2 rounded-xl bg-[#16A34A] text-white text-xs font-bold mt-2"
                    >
                      <span>Buka Aplikasi {order.payment.channel}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>
            )}

            {/* Exact Amount Box */}
            <div className="bg-white rounded-xl border border-gray-200 px-4 py-3 flex items-center justify-between">
              <div>
                <span className="block text-xs text-[#4B5563]">Nominal Bayar</span>
                <span className="text-lg font-extrabold text-[#166534] tabular-nums">
                  {formatRupiah(order.totalAmount)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleCopy(String(order.totalAmount), 'amount')}
                className="min-h-[40px] px-3 rounded-lg bg-[#F3F4F6] hover:bg-gray-200 text-[#1F2937] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                {copiedLabel === 'amount' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#16A34A]" /> Tersalin
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" /> Salin Nominal
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* Retry / Switch Method Panel */}
        {(retryMode || (!isTerminalFailure && order.payment.status === 'PENDING')) && retryMode && (
          <div className="bg-[#F9FAFB] border border-gray-200 rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-[#1F2937]">Pilih Metode Pembayaran Baru</h3>
            <div
              className={`grid gap-2 ${
                order.orderType === 'Makan Disini' ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-3'
              }`}
            >
              {(
                [
                  { id: 'QRIS', label: 'QRIS', icon: QrCode },
                  { id: 'VA', label: 'Virtual Acc', icon: CreditCard },
                  { id: 'EWALLET', label: 'E-Wallet', icon: Wallet },
                  ...(order.orderType === 'Makan Disini'
                    ? ([{ id: 'COD', label: 'COD (Outlet)', icon: Banknote }] as const)
                    : []),
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = retryCategory === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setRetryCategory(tab.id)}
                    className={`min-h-[42px] px-2 py-2 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                      active
                        ? 'bg-[#16A34A] border-[#16A34A] text-white'
                        : 'bg-white border-gray-200 text-[#1F2937]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {retryCategory === 'VA' && (
              <div className="flex flex-wrap gap-1.5">
                {VA_BANKS.map((bank) => (
                  <button
                    key={bank}
                    type="button"
                    onClick={() => setRetryBank(bank)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer ${
                      retryBank === bank
                        ? 'bg-[#DCFCE7] border-[#16A34A] text-[#166534]'
                        : 'bg-white border-gray-200'
                    }`}
                  >
                    {bank} VA
                  </button>
                ))}
              </div>
            )}

            {retryCategory === 'EWALLET' && (
              <div className="flex flex-wrap gap-1.5">
                {EWALLET_CHANNELS.map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setRetryWallet(w)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer ${
                      retryWallet === w
                        ? 'bg-[#DCFCE7] border-[#16A34A] text-[#166534]'
                        : 'bg-white border-gray-200'
                    }`}
                  >
                    {w}
                  </button>
                ))}
              </div>
            )}

            {retryCategory === 'COD' && (
              <p className="text-xs text-[#166534] bg-[#F0FDF4] border border-[#BBF7D0] rounded-lg px-3 py-2">
                Pesanan akan langsung masuk antrean dapur dan dibayar di kasir outlet saat
                pengambilan.
              </p>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleRetryPayment}
                disabled={isChecking}
                className="flex-1 min-h-[44px] rounded-xl bg-[#16A34A] text-white text-xs font-bold cursor-pointer"
              >
                {retryCategory === 'COD' ? 'Ganti ke COD' : 'Buat Tagihan Baru'}
              </button>
              <button
                type="button"
                onClick={() => setRetryMode(false)}
                className="min-h-[44px] px-4 rounded-xl bg-white border border-gray-200 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
            </div>
          </div>
        )}

        {actionError && (
          <p className="text-xs font-semibold text-[#DC2626]" role="alert">
            {actionError}
          </p>
        )}

        {!isTerminalFailure && (
          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={handleManualCheck}
              disabled={isChecking}
              className="flex-1 min-h-[48px] px-4 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isChecking ? 'animate-spin' : ''}`} />
              <span>Periksa Status Pembayaran</span>
            </button>
            {!retryMode && (
              <button
                type="button"
                onClick={() => setRetryMode(true)}
                className="min-h-[48px] px-4 rounded-xl bg-[#F3F4F6] hover:bg-gray-200 text-[#1F2937] font-bold text-sm cursor-pointer"
              >
                Ganti Metode
              </button>
            )}
          </div>
        )}

        <p className="text-xs text-[#4B5563] text-center">
          Status pembayaran diperbarui otomatis oleh webhook gateway. Halaman sukses akan tampil
          segera setelah transaksi terkonfirmasi lunas.
        </p>
      </section>

      {/* Sandbox Gateway Webhook Simulator (Active only in sandbox mode) */}
      {order.payment.mode === 'sandbox' && order.payment.status === 'PENDING' && (
        <section className="bg-amber-50 border border-amber-200 rounded-2xl p-4 space-y-3">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-sm font-bold text-amber-900">
                Simulator Webhook Gateway (Mode Sandbox)
              </h2>
              <p className="text-xs text-amber-800 mt-0.5">
                Untuk pengujian tanpa transaksi uang asli, kirim sinyal webhook bertanda tangan
                HMAC ke server agar status berubah secara sah.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              disabled={simulating}
              onClick={() => handleSimulateWebhook('paid')}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Simulasi Lunas (PAID)</span>
            </button>
            <button
              type="button"
              disabled={simulating}
              onClick={() => handleSimulateWebhook('expired')}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <AlertTriangle className="w-4 h-4" />
              <span>Simulasi Expired</span>
            </button>
            <button
              type="button"
              disabled={simulating}
              onClick={() => handleSimulateWebhook('failed')}
              className="min-h-[44px] px-3 py-2 rounded-xl bg-[#EF4444] hover:bg-red-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <XCircle className="w-4 h-4" />
              <span>Simulasi Gagal</span>
            </button>
          </div>
        </section>
      )}

      <div className="text-center">
        <button
          type="button"
          onClick={onBackToMenu}
          className="text-sm font-semibold text-[#4B5563] hover:text-[#166534] cursor-pointer"
        >
          Kembali ke Katalog Menu
        </button>
      </div>
    </div>
  );
}
