import type { OrderType, PublicOrderView } from '../shared/types';

const DEVICE_EMAILS_KEY = 'pj_device_emails_v1';
const SAVED_ORDERS_KEY = 'pj_saved_orders_v1';

export interface SavedOrderRef {
  accessToken: string;
  orderCode: string;
  createdAt: string;
}

export function formatRupiah(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `Rp ${safe.toLocaleString('id-ID')}`;
}

export function calculateServiceFee(subtotal: number, orderType: OrderType): number {
  if (orderType === 'Bungkus') {
    return Math.round(subtotal * 0.05);
  }
  return 0;
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

export function isValidIndonesiaPhone(phone: string): boolean {
  const cleaned = phone.replace(/[\s\-().]/g, '');
  return /^(08|628|\+628)[0-9]{7,12}$/.test(cleaned);
}

export function formatWibDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const formatted = new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
  return `${formatted.replace('.', ':')} WIB`;
}

export function getDeviceSavedEmails(): string[] {
  try {
    const raw = window.localStorage.getItem(DEVICE_EMAILS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((e): e is string => typeof e === 'string' && isValidEmail(e));
  } catch {
    return [];
  }
}

export function rememberDeviceEmail(email: string): string[] {
  const clean = email.trim().toLowerCase();
  if (!isValidEmail(clean)) return getDeviceSavedEmails();
  const existing = getDeviceSavedEmails().filter((e) => e !== clean);
  const next = [clean, ...existing].slice(0, 6);
  try {
    window.localStorage.setItem(DEVICE_EMAILS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function forgetDeviceEmail(email: string): string[] {
  const clean = email.trim().toLowerCase();
  const next = getDeviceSavedEmails().filter((e) => e !== clean);
  try {
    window.localStorage.setItem(DEVICE_EMAILS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function getSavedOrderRefs(): SavedOrderRef[] {
  try {
    const raw = window.localStorage.getItem(SAVED_ORDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (r): r is SavedOrderRef =>
        Boolean(r) &&
        typeof r.accessToken === 'string' &&
        /^[a-f0-9]{48}$/.test(r.accessToken) &&
        typeof r.orderCode === 'string'
    );
  } catch {
    return [];
  }
}

export function saveOrderRef(order: PublicOrderView): void {
  const existing = getSavedOrderRefs().filter((r) => r.accessToken !== order.accessToken);
  const next: SavedOrderRef[] = [
    {
      accessToken: order.accessToken,
      orderCode: order.orderCode,
      createdAt: order.createdAt,
    },
    ...existing,
  ].slice(0, 25);
  try {
    window.localStorage.setItem(SAVED_ORDERS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

export function buildWhatsappMessage(order: PublicOrderView): string {
  const itemLines = order.items.map((item, idx) => {
    const details = [
      item.portion,
      item.sambal,
      item.drinkName,
      item.extraToppings.map((t) => `+${t.name}`).join(', '),
    ]
      .filter(Boolean)
      .join(' - ');
    const detailText = details ? ` (${details})` : '';
    const noteText = item.notes ? ` [Catatan: ${item.notes}]` : '';
    return `${idx + 1}. ${item.name}${detailText} x${item.quantity} - ${formatRupiah(item.lineTotal)}${noteText}`;
  });

  const isCodUnpaid = order.payment.status === 'COD_UNPAID';
  const paymentStatusLabel = isCodUnpaid
    ? 'COD (Bayar di Outlet saat ambil)'
    : 'LUNAS';
  const timeLabel = isCodUnpaid ? 'Waktu Pesan' : 'Waktu Bayar';
  const timeValue = formatWibDateTime(order.payment.paidAt || order.createdAt);

  const lines = [
    '*PESANAN PENYETAN JUKUT*',
    `Kode Pesanan: ${order.orderCode}`,
    `No. Antrean: #${String(order.queueNumber).padStart(2, '0')}`,
    `Tipe: ${order.orderType}`,
    `Outlet: ${order.outletName} (${order.outletAddress})`,
    '',
    '*Data Pemesan*',
    `Nama: ${order.customerName}`,
    `No. HP: ${order.customerPhone}`,
    `Email: ${order.customerEmail}`,
    '',
    '*Pesanan*',
    ...itemLines,
    '',
    `Subtotal: ${formatRupiah(order.subtotal)}`,
  ];

  if (order.serviceFee > 0) {
    lines.push(`Biaya Layanan Bungkus (5%): ${formatRupiah(order.serviceFee)}`);
  }

  lines.push(
    `Total: ${formatRupiah(order.totalAmount)}`,
    '',
    '*Pembayaran*',
    `Metode: ${order.payment.channel}`,
    `Status: ${paymentStatusLabel}`,
    `${timeLabel}: ${timeValue}`,
    '',
    'Mohon pesanan diproses. Terima kasih!'
  );

  return lines.join('\n');
}

export function buildWhatsappUrl(order: PublicOrderView): string {
  const rawSeller = (order.waSellerNumber || '62895421850701').replace(/[^0-9]/g, '');
  const sellerNumber = rawSeller.startsWith('0') ? `62${rawSeller.slice(1)}` : rawSeller;
  const text = encodeURIComponent(buildWhatsappMessage(order));
  return `https://wa.me/${sellerNumber}?text=${text}`;
}
