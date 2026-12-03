import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { DEFAULT_MENU_ITEMS, DEFAULT_OUTLETS } from './src/shared/seedCatalog.ts';
import type {
  DailySalesSummary,
  KitchenStatus,
  MenuItem,
  OrderItemRecord,
  OrderRecord,
  OrderType,
  Outlet,
  PaymentCategory,
  PaymentStatus,
  PublicOrderView,
} from './src/shared/types.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const RAW_WA_SELLER = (process.env.WA_SELLER_NUMBER || '62895421850701').replace(/[^0-9]/g, '') || '62895421850701';
const WA_SELLER_NUMBER = RAW_WA_SELLER.startsWith('0') ? `62${RAW_WA_SELLER.slice(1)}` : RAW_WA_SELLER;
const PAYMENT_MODE: 'sandbox' | 'midtrans' =
  process.env.PAYMENT_MODE === 'midtrans' ? 'midtrans' : 'sandbox';
const MIDTRANS_SERVER_KEY = (process.env.MIDTRANS_SERVER_KEY || '').trim();
const MIDTRANS_IS_PRODUCTION = process.env.MIDTRANS_IS_PRODUCTION === 'true';

// Ephemeral fallback secrets generated at startup so zero hardcoded literal secrets exist
const RUNTIME_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');
const SESSION_SECRET = (process.env.SESSION_SECRET || '').trim() || RUNTIME_FALLBACK_SECRET;
const WEBHOOK_SECRET =
  (process.env.WEBHOOK_SECRET || '').trim() ||
  MIDTRANS_SERVER_KEY ||
  RUNTIME_FALLBACK_SECRET;

const DATA_DIR = path.resolve(__dirname, 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');

const VA_BANKS = new Set(['BCA', 'BNI', 'BRI', 'Mandiri', 'Permata']);
const EWALLET_CHANNELS = new Set(['GoPay', 'ShopeePay', 'DANA', 'OVO']);
const SAMBAL_OPTIONS = new Set(['Sambal Bawang', 'Sambal Trasi']);
const PACKAGE_FREE_DRINKS = new Set(['Esteh Manis', 'Teh Anget', 'Air Es', 'Air Hangat']);
const PACKAGE_UPGRADE_DRINKS = new Set([
  'Es Jeruk',
  'Jeruk Hangat',
  'Es Good Day',
  'Good Day Panas',
]);
const PACKAGE_DRINK_UPGRADE_FEE = 3000;
const KITCHEN_STATUSES = new Set<KitchenStatus>(['Baru', 'Diproses', 'Siap Diambil', 'Selesai']);

interface StoredUser {
  id: string;
  email: string;
  passwordHash: string;
  createdAt: string;
}

interface WebhookEventRecord {
  idempotencyKey: string;
  orderCode: string;
  status: string;
  receivedAt: string;
}

interface DataStore {
  outlets: Outlet[];
  menuItems: MenuItem[];
  users: StoredUser[];
  orders: OrderRecord[];
  webhookEvents: Record<string, WebhookEventRecord>;
  adminPasscodeHash: string | null;
}

function loadStore(): DataStore {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<DataStore>;
      return {
        outlets:
          Array.isArray(parsed.outlets) && parsed.outlets.length > 0
            ? parsed.outlets
            : structuredClone(DEFAULT_OUTLETS),
        menuItems:
          Array.isArray(parsed.menuItems) && parsed.menuItems.length > 0
            ? parsed.menuItems
            : structuredClone(DEFAULT_MENU_ITEMS),
        users: Array.isArray(parsed.users) ? parsed.users : [],
        orders: Array.isArray(parsed.orders) ? parsed.orders : [],
        webhookEvents: parsed.webhookEvents && typeof parsed.webhookEvents === 'object' ? parsed.webhookEvents : {},
        adminPasscodeHash: typeof parsed.adminPasscodeHash === 'string' ? parsed.adminPasscodeHash : null,
      };
    }
  } catch (err) {
    console.error('Failed to read store.json, starting fresh:', err);
  }

  const initial: DataStore = {
    outlets: structuredClone(DEFAULT_OUTLETS),
    menuItems: structuredClone(DEFAULT_MENU_ITEMS),
    users: [],
    orders: [],
    webhookEvents: {},
    adminPasscodeHash: null,
  };
  saveStore(initial);
  return initial;
}

function saveStore(data: DataStore): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpPath = path.resolve(DATA_DIR, `store.${process.pid}.${Date.now()}.tmp`);
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpPath, STORE_PATH);
}

const store: DataStore = loadStore();

// Password hashing via scrypt
function hashSecret(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifySecret(plain: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  const expectedBuf = Buffer.from(hexHash, 'hex');
  const actualBuf = crypto.scryptSync(plain, salt, 64);
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

function timingSafeCompareStrings(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

interface TokenPayload {
  sub: string;
  role: 'customer' | 'admin';
  email?: string;
  exp: number;
}

function signToken(payload: Omit<TokenPayload, 'exp'>, ttlMs: number): string {
  const fullPayload: TokenPayload = {
    ...payload,
    exp: Date.now() + ttlMs,
  };
  const body = Buffer.from(JSON.stringify(fullPayload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token: string | undefined): TokenPayload | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  if (!timingSafeCompareStrings(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf-8')) as TokenPayload;
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function extractBearerToken(req: Request): string | undefined {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) return undefined;
  return auth.slice(7).trim();
}

// Simple in-memory rate limiter
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function rateLimit(keyPrefix: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (bucket.count >= maxRequests) {
      return res.status(429).json({
        error: 'Terlalu banyak permintaan. Mohon tunggu sebentar lalu coba lagi.',
      });
    }
    bucket.count += 1;
    return next();
  };
}

function getJakartaDateKey(date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

function generateOrderCode(): string {
  const dateKey = getJakartaDateKey().replace(/-/g, '').slice(2); // YYMMDD
  for (let i = 0; i < 10; i++) {
    const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
    const candidate = `PJ-${dateKey}-${suffix}`;
    if (!store.orders.some((o) => o.orderCode === candidate)) {
      return candidate;
    }
  }
  return `PJ-${dateKey}-${Date.now().toString(36).toUpperCase().slice(-4)}`;
}

function getNextQueueNumber(outletId: string): number {
  const today = getJakartaDateKey();
  const todayOrders = store.orders.filter(
    (o) => o.outletId === outletId && getJakartaDateKey(new Date(o.createdAt)) === today
  );
  const maxQueue = todayOrders.reduce((max, o) => Math.max(max, o.queueNumber), 0);
  return maxQueue + 1;
}

function isValidImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/src/assets/') || trimmed.startsWith('/assets/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function toPublicOrderView(order: OrderRecord): PublicOrderView {
  return {
    ...order,
    waSellerNumber: WA_SELLER_NUMBER,
  };
}

function refreshOrderExpiry(order: OrderRecord): boolean {
  if (order.payment.status === 'PENDING' && Date.now() > Date.parse(order.payment.expiresAt)) {
    order.payment.status = 'EXPIRED';
    order.updatedAt = new Date().toISOString();
    return true;
  }
  return false;
}

function getPublicBaseUrl(req: Request): string {
  const envUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\//i.test(envUrl) && !envUrl.includes('MY_APP_URL')) {
    return envUrl;
  }
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const proto = forwardedProto || req.protocol || 'http';
  const host = req.get('host') || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function buildSandboxPaymentDetails(
  orderCode: string,
  accessToken: string,
  category: Exclude<PaymentCategory, 'COD'>,
  channel: string,
  _totalAmount: number,
  baseUrl: string
) {
  const now = Date.now();
  const expiresAt = new Date(now + 15 * 60 * 1000).toISOString();
  const gatewayReference = `SBX-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

  if (category === 'QRIS') {
    return {
      category,
      channel: 'QRIS',
      status: 'PENDING' as PaymentStatus,
      mode: 'sandbox' as const,
      gatewayReference,
      qrString: `${baseUrl}/?order=${accessToken}&qris_scan=1`,
      expiresAt,
    };
  }

  if (category === 'VA') {
    const prefixMap: Record<string, string> = {
      BCA: '3901',
      BNI: '8808',
      BRI: '2621',
      Mandiri: '8902',
      Permata: '8560',
    };
    const prefix = prefixMap[channel] || '8800';
    const digits = String(Math.floor(1000000000 + Math.random() * 8999999999));
    return {
      category,
      channel,
      status: 'PENDING' as PaymentStatus,
      mode: 'sandbox' as const,
      gatewayReference,
      vaNumber: `${prefix}${digits}`,
      expiresAt,
    };
  }

  return {
    category,
    channel,
    status: 'PENDING' as PaymentStatus,
    mode: 'sandbox' as const,
    gatewayReference,
    deeplinkUrl: `https://pay.penyetanjukut.local/ewallet/${encodeURIComponent(channel.toLowerCase())}?ref=${encodeURIComponent(orderCode)}`,
    expiresAt,
  };
}

async function createMidtransPayment(
  orderCode: string,
  category: Exclude<PaymentCategory, 'COD'>,
  channel: string,
  totalAmount: number,
  customer: { name: string; email: string; phone: string }
) {
  const baseUrl = MIDTRANS_IS_PRODUCTION
    ? 'https://api.midtrans.com/v2/charge'
    : 'https://api.sandbox.midtrans.com/v2/charge';
  const authHeader = `Basic ${Buffer.from(`${MIDTRANS_SERVER_KEY}:`).toString('base64')}`;

  const payload: Record<string, unknown> = {
    transaction_details: {
      order_id: orderCode,
      gross_amount: totalAmount,
    },
    customer_details: {
      first_name: customer.name,
      email: customer.email,
      phone: customer.phone,
    },
    custom_expiry: {
      expiry_duration: 15,
      unit: 'minute',
    },
  };

  if (category === 'QRIS') {
    payload.payment_type = 'qris';
  } else if (category === 'VA') {
    if (channel === 'Mandiri') {
      payload.payment_type = 'echannel';
      payload.echannel = { bill_info1: 'Penyetan Jukut', bill_info2: orderCode };
    } else if (channel === 'Permata') {
      payload.payment_type = 'permata';
    } else {
      payload.payment_type = 'bank_transfer';
      payload.bank_transfer = { bank: channel.toLowerCase() };
    }
  } else {
    payload.payment_type = channel === 'ShopeePay' ? 'shopeepay' : 'gopay';
  }

  const resp = await fetch(baseUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: authHeader,
    },
    body: JSON.stringify(payload),
  });

  const data = (await resp.json()) as {
    status_code?: string;
    status_message?: string;
    transaction_id?: string;
    qr_string?: string;
    permata_va_number?: string;
    bill_key?: string;
    biller_code?: string;
    va_numbers?: Array<{ bank?: string; va_number?: string }>;
    actions?: Array<{ name?: string; url?: string }>;
    expiry_time?: string;
  };

  if (!resp.ok || (data.status_code && !data.status_code.startsWith('20'))) {
    throw new Error(data.status_message || 'Midtrans charge failed');
  }

  const expiresAt = data.expiry_time
    ? new Date(data.expiry_time.replace(' ', 'T') + '+07:00').toISOString()
    : new Date(Date.now() + 15 * 60 * 1000).toISOString();

  const vaNumber =
    data.va_numbers?.[0]?.va_number ||
    data.permata_va_number ||
    (data.biller_code && data.bill_key ? `${data.biller_code}-${data.bill_key}` : undefined);

  const deeplinkAction = data.actions?.find((a) => a.name === 'deeplink-redirect' || a.name === 'generate-qr-code');

  return {
    category,
    channel,
    status: 'PENDING' as PaymentStatus,
    mode: 'midtrans' as const,
    gatewayReference: data.transaction_id || orderCode,
    qrString: data.qr_string,
    vaNumber,
    deeplinkUrl: deeplinkAction?.url,
    expiresAt,
  };
}

function applyVerifiedWebhook(params: {
  orderId: string;
  statusCode: string;
  grossAmount: string;
  signatureKey: string;
  transactionStatus: string;
  transactionId?: string;
}): { ok: boolean; statusCode: number; error?: string; order?: OrderRecord; duplicate?: boolean } {
  const { orderId, statusCode, grossAmount, signatureKey, transactionStatus, transactionId } = params;

  const expectedSig = crypto
    .createHash('sha512')
    .update(`${orderId}${statusCode}${grossAmount}${WEBHOOK_SECRET}`)
    .digest('hex');

  if (!timingSafeCompareStrings(signatureKey.toLowerCase(), expectedSig.toLowerCase())) {
    return { ok: false, statusCode: 403, error: 'Signature webhook tidak valid.' };
  }

  const order = store.orders.find((o) => o.orderCode === orderId);
  if (!order) {
    return { ok: false, statusCode: 404, error: 'Pesanan tidak ditemukan.' };
  }

  const numericGross = Math.round(Number(grossAmount));
  if (!Number.isFinite(numericGross) || numericGross !== order.totalAmount) {
    return { ok: false, statusCode: 400, error: 'Nominal pembayaran tidak cocok.' };
  }

  const idempotencyKey = `${orderId}:${transactionStatus}:${statusCode}:${transactionId || ''}`;
  if (store.webhookEvents[idempotencyKey]) {
    return { ok: true, statusCode: 200, order, duplicate: true };
  }

  const normalized = transactionStatus.toLowerCase();
  const nowIso = new Date().toISOString();

  if (normalized === 'settlement' || normalized === 'capture' || normalized === 'paid') {
    order.payment.status = 'PAID';
    order.payment.paidAt = order.payment.paidAt || nowIso;
    if (transactionId) order.payment.gatewayReference = transactionId;
    order.updatedAt = nowIso;
  } else if (normalized === 'expire' || normalized === 'expired') {
    if (order.payment.status === 'PENDING') {
      order.payment.status = 'EXPIRED';
      order.updatedAt = nowIso;
    }
  } else if (
    normalized === 'deny' ||
    normalized === 'cancel' ||
    normalized === 'failure' ||
    normalized === 'failed'
  ) {
    if (order.payment.status === 'PENDING') {
      order.payment.status = 'FAILED';
      order.updatedAt = nowIso;
    }
  }

  store.webhookEvents[idempotencyKey] = {
    idempotencyKey,
    orderCode: order.orderCode,
    status: normalized,
    receivedAt: nowIso,
  };
  saveStore(store);

  return { ok: true, statusCode: 200, order };
}

function getAdminAuthMode(): 'env' | 'claimed' | 'needs_setup' {
  const envPass = (process.env.ADMIN_PASSCODE || '').trim();
  if (envPass.length > 0) return 'env';
  if (store.adminPasscodeHash) return 'claimed';
  return 'needs_setup';
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  const payload = verifyToken(token);
  if (!payload || payload.role !== 'admin') {
    return res.status(401).json({ error: 'Sesi admin tidak valid atau sudah berakhir.' });
  }
  return next();
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '256kb' }));

  // Public Catalog
  app.get('/api/catalog', (_req, res) => {
    res.json({
      outlets: store.outlets,
      menuItems: store.menuItems.filter((m) => m.isActive),
    });
  });

  // Customer Registration (Email + Password)
  app.post('/api/auth/register', rateLimit('auth-reg', 15, 60_000), (req, res) => {
    const emailRaw = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw) || emailRaw.length > 160) {
      return res.status(400).json({ error: 'Format email tidak valid.' });
    }
    if (password.length < 6 || password.length > 128) {
      return res.status(400).json({ error: 'Password harus 6 - 128 karakter.' });
    }

    if (store.users.some((u) => u.email === emailRaw)) {
      return res.status(409).json({ error: 'Email sudah terdaftar. Silakan masuk.' });
    }

    const user: StoredUser = {
      id: `usr_${crypto.randomBytes(12).toString('hex')}`,
      email: emailRaw,
      passwordHash: hashSecret(password),
      createdAt: new Date().toISOString(),
    };
    store.users.push(user);
    saveStore(store);

    const token = signToken({ sub: user.id, role: 'customer', email: user.email }, 7 * 24 * 60 * 60 * 1000);
    return res.status(201).json({
      token,
      user: { id: user.id, email: user.email, createdAt: user.createdAt },
    });
  });

  // Customer Login (Email + Password)
  app.post('/api/auth/login', rateLimit('auth-login', 20, 60_000), (req, res) => {
    const emailRaw = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    const user = store.users.find((u) => u.email === emailRaw);
    if (!user || !verifySecret(password, user.passwordHash)) {
      return res.status(401).json({ error: 'Email atau password salah.' });
    }

    const token = signToken({ sub: user.id, role: 'customer', email: user.email }, 7 * 24 * 60 * 60 * 1000);
    return res.json({
      token,
      user: { id: user.id, email: user.email, createdAt: user.createdAt },
    });
  });

  // Authenticated Customer Order History
  app.get('/api/my-orders', (req, res) => {
    const payload = verifyToken(extractBearerToken(req));
    if (!payload || payload.role !== 'customer') {
      return res.status(401).json({ error: 'Silakan masuk terlebih dahulu.' });
    }

    let dirty = false;
    const myOrders = store.orders
      .filter(
        (o) =>
          o.customerUserId === payload.sub ||
          (payload.email && o.customerEmail.toLowerCase() === payload.email.toLowerCase())
      )
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    for (const o of myOrders) {
      if (refreshOrderExpiry(o)) dirty = true;
    }
    if (dirty) saveStore(store);

    return res.json({ orders: myOrders.map(toPublicOrderView) });
  });

  // Checkout (Server-Authoritative Pricing & Service Fee, Customer Auth Required)
  app.post('/api/checkout', rateLimit('checkout', 20, 60_000), async (req, res) => {
    try {
      const authPayload = verifyToken(extractBearerToken(req));
      if (!authPayload || authPayload.role !== 'customer') {
        return res.status(401).json({
          error: 'Anda harus masuk ke akun terlebih dahulu sebelum melakukan checkout.',
        });
      }
      const authCustomer = store.users.find((c) => c.id === authPayload.sub);
      if (!authCustomer) {
        return res.status(401).json({
          error: 'Sesi akun tidak valid atau telah berakhir. Silakan masuk kembali.',
        });
      }

      const body = req.body || {};
      const outletId = typeof body.outletId === 'string' ? body.outletId.trim() : '';
      const orderType: OrderType = body.orderType === 'Makan Disini' ? 'Makan Disini' : 'Bungkus';
      const customerName = typeof body.customerName === 'string' ? body.customerName.trim() : '';
      const customerEmail = typeof body.customerEmail === 'string' ? body.customerEmail.trim() : '';
      const customerPhone = typeof body.customerPhone === 'string' ? body.customerPhone.trim() : '';
      const paymentCategory = body.paymentCategory as PaymentCategory;
      const paymentChannel = typeof body.paymentChannel === 'string' ? body.paymentChannel.trim() : '';
      const rawItems = Array.isArray(body.items) ? body.items : [];

      const outlet = store.outlets.find((o) => o.id === outletId);
      if (!outlet) {
        return res.status(400).json({ error: 'Outlet tidak valid.' });
      }
      if (!outlet.isOpen) {
        return res.status(400).json({ error: `${outlet.name} sedang tutup sementara.` });
      }

      if (customerName.length < 2 || customerName.length > 120) {
        return res.status(400).json({ error: 'Nama pemesan minimal 2 karakter.' });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail) || customerEmail.length > 160) {
        return res.status(400).json({ error: 'Format email tidak valid.' });
      }
      const cleanedPhone = customerPhone.replace(/[\s\-().]/g, '');
      if (!/^(08|628|\+628)[0-9]{7,12}$/.test(cleanedPhone)) {
        return res.status(400).json({ error: 'Nomor WhatsApp harus format Indonesia (08xx / 62xx).' });
      }

      if (!['QRIS', 'VA', 'EWALLET', 'COD'].includes(paymentCategory)) {
        return res.status(400).json({ error: 'Metode pembayaran tidak valid.' });
      }
      if (paymentCategory === 'COD' && orderType !== 'Makan Disini') {
        return res.status(400).json({
          error: 'Pembayaran COD (bayar di tempat) hanya tersedia untuk pesanan Makan Disini.',
        });
      }
      if (paymentCategory === 'VA' && !VA_BANKS.has(paymentChannel)) {
        return res.status(400).json({ error: 'Pilihan bank Virtual Account tidak valid.' });
      }
      if (paymentCategory === 'EWALLET' && !EWALLET_CHANNELS.has(paymentChannel)) {
        return res.status(400).json({ error: 'Pilihan E-Wallet tidak valid.' });
      }
      if (rawItems.length === 0 || rawItems.length > 50) {
        return res.status(400).json({ error: 'Keranjang pesanan kosong atau melebihi batas.' });
      }

      const orderItems: OrderItemRecord[] = [];
      let subtotal = 0;

      for (const rawItem of rawItems) {
        const menuId = typeof rawItem?.menuId === 'string' ? rawItem.menuId : '';
        const qty = Number(rawItem?.quantity);
        if (!Number.isInteger(qty) || qty < 1 || qty > 50) {
          return res.status(400).json({ error: 'Jumlah pesanan tidak valid.' });
        }

        const menu = store.menuItems.find((m) => m.id === menuId && m.isActive);
        if (!menu) {
          return res.status(400).json({ error: 'Terdapat menu yang tidak tersedia.' });
        }
        if (!menu.inStock) {
          return res.status(400).json({ error: `Maaf, stok ${menu.name} sedang habis.` });
        }

        let portion: string | undefined;
        if (menu.hasPortionOption && menu.portionOptions && menu.portionOptions.length > 0) {
          const requestedPortion = typeof rawItem?.portion === 'string' ? rawItem.portion.trim() : '';
          portion = menu.portionOptions.includes(requestedPortion)
            ? requestedPortion
            : menu.portionOptions[0];
        }

        let sambal: string | undefined;
        if (menu.hasSambalOption) {
          const requestedSambal = typeof rawItem?.sambal === 'string' ? rawItem.sambal.trim() : '';
          sambal = SAMBAL_OPTIONS.has(requestedSambal) ? requestedSambal : 'Sambal Bawang';
        }

        let drinkName: string | undefined;
        let drinkUpgradeFee = 0;
        if (menu.hasDrinkOption) {
          const requestedDrink = typeof rawItem?.drinkName === 'string' ? rawItem.drinkName.trim() : '';
          if (PACKAGE_UPGRADE_DRINKS.has(requestedDrink)) {
            drinkName = requestedDrink;
            drinkUpgradeFee = PACKAGE_DRINK_UPGRADE_FEE;
          } else if (PACKAGE_FREE_DRINKS.has(requestedDrink)) {
            drinkName = requestedDrink;
          } else {
            drinkName = 'Esteh Manis';
          }
        }

        const extraToppingsIds = Array.isArray(rawItem?.extraToppings)
          ? rawItem.extraToppings.filter((id: unknown): id is string => typeof id === 'string')
          : [];
        const uniqueToppingIds = Array.from(new Set<string>(extraToppingsIds)).slice(0, 15);
        const resolvedToppings: Array<{ menuId: string; name: string; price: number }> = [];
        for (const tId of uniqueToppingIds) {
          const topMenu = store.menuItems.find(
            (m) => m.id === tId && m.category === 'tambahan' && m.isActive && m.inStock
          );
          if (topMenu) {
            resolvedToppings.push({ menuId: topMenu.id, name: topMenu.name, price: topMenu.price });
          }
        }

        const toppingsSum = resolvedToppings.reduce((sum, t) => sum + t.price, 0);
        const unitPrice = menu.price + drinkUpgradeFee + toppingsSum;
        const lineTotal = unitPrice * qty;
        subtotal += lineTotal;

        const cleanNotes =
          typeof rawItem?.notes === 'string' ? rawItem.notes.trim().slice(0, 120) : '';

        orderItems.push({
          menuId: menu.id,
          name: menu.name,
          category: menu.category,
          quantity: qty,
          portion,
          sambal,
          drinkName,
          drinkUpgradeFee,
          extraToppings: resolvedToppings,
          notes: cleanNotes || undefined,
          unitPrice,
          lineTotal,
        });
      }

      const serviceFee = orderType === 'Bungkus' ? Math.round(subtotal * 0.05) : 0;
      const totalAmount = subtotal + serviceFee;

      const orderCode = generateOrderCode();
      const accessToken = crypto.randomBytes(24).toString('hex');
      const queueNumber = getNextQueueNumber(outlet.id);
      const nowIso = new Date().toISOString();

      const customerUserId = authCustomer.id;

      let payment: OrderRecord['payment'];
      if (paymentCategory === 'COD') {
        payment = {
          category: 'COD',
          channel: 'COD',
          status: 'COD_UNPAID',
          mode: PAYMENT_MODE,
          gatewayReference: `COD-${orderCode}`,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        };
      } else if (PAYMENT_MODE === 'midtrans' && MIDTRANS_SERVER_KEY) {
        payment = await createMidtransPayment(
          orderCode,
          paymentCategory,
          paymentCategory === 'QRIS' ? 'QRIS' : paymentChannel,
          totalAmount,
          { name: customerName, email: customerEmail, phone: cleanedPhone }
        );
      } else {
        payment = buildSandboxPaymentDetails(
          orderCode,
          accessToken,
          paymentCategory,
          paymentCategory === 'QRIS' ? 'QRIS' : paymentChannel,
          totalAmount,
          getPublicBaseUrl(req)
        );
      }

      const order: OrderRecord = {
        id: `ord_${crypto.randomBytes(12).toString('hex')}`,
        orderCode,
        accessToken,
        queueNumber,
        outletId: outlet.id,
        outletName: outlet.name,
        outletAddress: outlet.address,
        orderType,
        customerUserId,
        customerName,
        customerEmail,
        customerPhone: cleanedPhone,
        subtotal,
        serviceFee,
        totalAmount,
        kitchenStatus: 'Baru',
        items: orderItems,
        payment,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      store.orders.push(order);
      saveStore(store);

      return res.status(201).json({ order: toPublicOrderView(order) });
    } catch (err) {
      console.error('Checkout error:', err);
      return res.status(500).json({ error: 'Terjadi kesalahan saat memproses pesanan.' });
    }
  });

  // Public Order Status by Random Access Token
  app.get('/api/orders/status/:accessToken', (req, res) => {
    const token = req.params.accessToken;
    if (!/^[a-f0-9]{48}$/.test(token)) {
      return res.status(400).json({ error: 'Token pesanan tidak valid.' });
    }
    const order = store.orders.find((o) => o.accessToken === token);
    if (!order) {
      return res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
    }
    if (refreshOrderExpiry(order)) {
      saveStore(store);
    }
    return res.json({ order: toPublicOrderView(order) });
  });

  // Retry / Switch Payment Method
  app.post('/api/orders/:accessToken/retry-payment', rateLimit('retry', 20, 60_000), async (req, res) => {
    const token = req.params.accessToken;
    if (!/^[a-f0-9]{48}$/.test(token)) {
      return res.status(400).json({ error: 'Token pesanan tidak valid.' });
    }
    const order = store.orders.find((o) => o.accessToken === token);
    if (!order) {
      return res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
    }
    if (order.payment.status === 'PAID' || order.payment.status === 'COD_UNPAID') {
      return res.status(400).json({ error: 'Pesanan ini sudah terkonfirmasi.' });
    }

    const paymentCategory = req.body?.paymentCategory as PaymentCategory;
    const paymentChannel = typeof req.body?.paymentChannel === 'string' ? req.body.paymentChannel.trim() : '';

    if (!['QRIS', 'VA', 'EWALLET', 'COD'].includes(paymentCategory)) {
      return res.status(400).json({ error: 'Metode pembayaran tidak valid.' });
    }
    if (paymentCategory === 'COD' && order.orderType !== 'Makan Disini') {
      return res.status(400).json({
        error: 'Pembayaran COD (bayar di tempat) hanya tersedia untuk pesanan Makan Disini.',
      });
    }
    if (paymentCategory === 'VA' && !VA_BANKS.has(paymentChannel)) {
      return res.status(400).json({ error: 'Pilihan bank Virtual Account tidak valid.' });
    }
    if (paymentCategory === 'EWALLET' && !EWALLET_CHANNELS.has(paymentChannel)) {
      return res.status(400).json({ error: 'Pilihan E-Wallet tidak valid.' });
    }

    try {
      if (paymentCategory === 'COD') {
        order.payment = {
          category: 'COD',
          channel: 'COD',
          status: 'COD_UNPAID',
          mode: PAYMENT_MODE,
          gatewayReference: `COD-${order.orderCode}`,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        };
      } else if (PAYMENT_MODE === 'midtrans' && MIDTRANS_SERVER_KEY) {
        order.payment = await createMidtransPayment(
          order.orderCode,
          paymentCategory,
          paymentCategory === 'QRIS' ? 'QRIS' : paymentChannel,
          order.totalAmount,
          { name: order.customerName, email: order.customerEmail, phone: order.customerPhone }
        );
      } else {
        order.payment = buildSandboxPaymentDetails(
          order.orderCode,
          order.accessToken,
          paymentCategory,
          paymentCategory === 'QRIS' ? 'QRIS' : paymentChannel,
          order.totalAmount,
          getPublicBaseUrl(req)
        );
      }
      order.updatedAt = new Date().toISOString();
      saveStore(store);
      return res.json({ order: toPublicOrderView(order) });
    } catch {
      return res.status(502).json({ error: 'Gagal membuat ulang tagihan pembayaran.' });
    }
  });

  // Payment Gateway Webhook (SHA-512 Signature Verified & Idempotent)
  app.post('/api/webhooks/payment', (req, res) => {
    const orderId = typeof req.body?.order_id === 'string' ? req.body.order_id.trim() : '';
    const statusCode =
      typeof req.body?.status_code === 'string' || typeof req.body?.status_code === 'number'
        ? String(req.body.status_code)
        : '200';
    const grossAmount =
      typeof req.body?.gross_amount === 'string' || typeof req.body?.gross_amount === 'number'
        ? String(req.body.gross_amount)
        : '';
    const signatureKey =
      typeof req.body?.signature_key === 'string' ? req.body.signature_key.trim() : '';
    const transactionStatus =
      typeof req.body?.transaction_status === 'string' ? req.body.transaction_status.trim() : '';
    const transactionId =
      typeof req.body?.transaction_id === 'string' ? req.body.transaction_id.trim() : undefined;

    if (!orderId || !grossAmount || !signatureKey || !transactionStatus) {
      return res.status(400).json({ error: 'Payload webhook tidak lengkap.' });
    }

    const result = applyVerifiedWebhook({
      orderId,
      statusCode,
      grossAmount,
      signatureKey,
      transactionStatus,
      transactionId,
    });

    if (!result.ok) {
      return res.status(result.statusCode).json({ error: result.error });
    }

    return res.json({
      ok: true,
      duplicate: Boolean(result.duplicate),
      status: result.order?.payment.status,
    });
  });

  // Sandbox Webhook Simulator (Disabled when PAYMENT_MODE === 'midtrans')
  app.post('/api/sandbox/simulate-webhook', (req, res) => {
    if (PAYMENT_MODE === 'midtrans') {
      return res.status(403).json({ error: 'Simulator tidak tersedia pada mode Midtrans.' });
    }

    const accessToken = typeof req.body?.accessToken === 'string' ? req.body.accessToken : '';
    const outcome = typeof req.body?.outcome === 'string' ? req.body.outcome : '';
    if (!/^[a-f0-9]{48}$/.test(accessToken) || !['paid', 'expired', 'failed'].includes(outcome)) {
      return res.status(400).json({ error: 'Permintaan simulasi tidak valid.' });
    }

    const order = store.orders.find((o) => o.accessToken === accessToken);
    if (!order) {
      return res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
    }
    if (order.payment.status !== 'PENDING') {
      return res.json({ order: toPublicOrderView(order) });
    }

    const statusCode = outcome === 'paid' ? '200' : '202';
    const transactionStatus =
      outcome === 'paid' ? 'settlement' : outcome === 'expired' ? 'expire' : 'deny';
    const grossAmount = String(order.totalAmount);
    const transactionId = `SBX-TX-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const signatureKey = crypto
      .createHash('sha512')
      .update(`${order.orderCode}${statusCode}${grossAmount}${WEBHOOK_SECRET}`)
      .digest('hex');

    const result = applyVerifiedWebhook({
      orderId: order.orderCode,
      statusCode,
      grossAmount,
      signatureKey,
      transactionStatus,
      transactionId,
    });

    if (!result.ok || !result.order) {
      return res.status(result.statusCode).json({ error: result.error });
    }

    return res.json({ order: toPublicOrderView(result.order) });
  });

  // Admin Auth Status
  app.get('/api/admin/auth-status', (_req, res) => {
    res.json({ mode: getAdminAuthMode() });
  });

  // One-time Admin Setup (Only when ADMIN_PASSCODE env is unset AND no claimed hash exists)
  app.post('/api/admin/bootstrap', rateLimit('admin-auth', 10, 60_000), (req, res) => {
    if (getAdminAuthMode() !== 'needs_setup') {
      return res.status(409).json({ error: 'Passcode admin sudah dikonfigurasi.' });
    }
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    if (passcode.length < 6 || passcode.length > 128) {
      return res.status(400).json({ error: 'Passcode minimal 6 karakter.' });
    }

    store.adminPasscodeHash = hashSecret(passcode);
    saveStore(store);

    const token = signToken({ sub: 'admin', role: 'admin' }, 12 * 60 * 60 * 1000);
    return res.status(201).json({ token });
  });

  // Admin Login
  app.post('/api/admin/login', rateLimit('admin-auth', 10, 60_000), (req, res) => {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
    const mode = getAdminAuthMode();

    if (mode === 'needs_setup') {
      return res.status(400).json({ error: 'Passcode admin belum diatur. Silakan buat passcode baru.' });
    }

    let valid = false;
    if (mode === 'env') {
      const envPass = (process.env.ADMIN_PASSCODE || '').trim();
      valid = envPass.length > 0 && timingSafeCompareStrings(passcode, envPass);
    } else if (store.adminPasscodeHash) {
      valid = verifySecret(passcode, store.adminPasscodeHash);
    }

    if (!valid) {
      return res.status(401).json({ error: 'Passcode admin salah.' });
    }

    const token = signToken({ sub: 'admin', role: 'admin' }, 12 * 60 * 60 * 1000);
    return res.json({ token });
  });

  // Admin Orders List
  app.get('/api/admin/orders', requireAdmin, (req, res) => {
    const outletId = typeof req.query.outletId === 'string' ? req.query.outletId : 'all';
    let dirty = false;
    const filtered = store.orders
      .filter((o) => outletId === 'all' || o.outletId === outletId)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

    for (const o of filtered) {
      if (refreshOrderExpiry(o)) dirty = true;
    }
    if (dirty) saveStore(store);

    res.json({ orders: filtered });
  });

  // Admin Update Kitchen Status
  app.patch('/api/admin/orders/:orderCode/status', requireAdmin, (req, res) => {
    const order = store.orders.find((o) => o.orderCode === req.params.orderCode);
    if (!order) return res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
    if (order.payment.status !== 'PAID' && order.payment.status !== 'COD_UNPAID') {
      return res.status(400).json({ error: 'Pesanan belum dibayar atau bukan COD.' });
    }
    const nextStatus = req.body?.kitchenStatus as KitchenStatus;
    if (!KITCHEN_STATUSES.has(nextStatus)) {
      return res.status(400).json({ error: 'Status dapur tidak valid.' });
    }
    order.kitchenStatus = nextStatus;
    order.updatedAt = new Date().toISOString();
    saveStore(store);
    return res.json({ order });
  });

  // Admin Confirm COD Payment
  app.post('/api/admin/orders/:orderCode/confirm-cod', requireAdmin, (req, res) => {
    const order = store.orders.find((o) => o.orderCode === req.params.orderCode);
    if (!order) return res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
    if (order.payment.status !== 'COD_UNPAID') {
      return res.status(400).json({ error: 'Pesanan ini tidak berstatus COD belum lunas.' });
    }
    const nowIso = new Date().toISOString();
    order.payment.status = 'PAID';
    order.payment.paidAt = nowIso;
    order.updatedAt = nowIso;
    saveStore(store);
    return res.json({ order });
  });

  // Admin Menu Management
  app.get('/api/admin/menu', requireAdmin, (_req, res) => {
    res.json({ menuItems: store.menuItems });
  });

  app.patch('/api/admin/menu/:id', requireAdmin, (req, res) => {
    const item = store.menuItems.find((m) => m.id === req.params.id);
    if (!item) return res.status(404).json({ error: 'Menu tidak ditemukan.' });

    if (req.body?.price !== undefined) {
      const nextPrice = Number(req.body.price);
      if (!Number.isFinite(nextPrice) || nextPrice < 500 || nextPrice > 1_000_000) {
        return res.status(400).json({ error: 'Harga tidak valid.' });
      }
      item.price = Math.round(nextPrice);
    }
    if (typeof req.body?.inStock === 'boolean') {
      item.inStock = req.body.inStock;
    }
    if (typeof req.body?.isActive === 'boolean') {
      item.isActive = req.body.isActive;
    }
    if (typeof req.body?.imageUrl === 'string') {
      const trimmedUrl = req.body.imageUrl.trim();
      if (!isValidImageUrl(trimmedUrl)) {
        return res.status(400).json({ error: 'URL gambar tidak valid.' });
      }
      item.imageUrl = trimmedUrl || undefined;
    }

    saveStore(store);
    return res.json({ item });
  });

  // Admin Outlets Management
  app.get('/api/admin/outlets', requireAdmin, (_req, res) => {
    res.json({ outlets: store.outlets });
  });

  app.patch('/api/admin/outlets/:id', requireAdmin, (req, res) => {
    const outlet = store.outlets.find((o) => o.id === req.params.id);
    if (!outlet) return res.status(404).json({ error: 'Outlet tidak ditemukan.' });
    if (typeof req.body?.isOpen === 'boolean') {
      outlet.isOpen = req.body.isOpen;
    }
    saveStore(store);
    return res.json({ outlet });
  });

  // Admin Daily Sales Recap
  app.get('/api/admin/sales-summary', requireAdmin, (_req, res) => {
    const todayKey = getJakartaDateKey();
    const todayOrders = store.orders.filter(
      (o) => getJakartaDateKey(new Date(o.createdAt)) === todayKey
    );

    const paidOrders = todayOrders.filter((o) => o.payment.status === 'PAID');
    const pendingOrders = todayOrders.filter(
      (o) => o.payment.status === 'PENDING' || o.payment.status === 'COD_UNPAID'
    );

    const totalRevenue = paidOrders.reduce((sum, o) => sum + o.totalAmount, 0);

    const byOutlet = store.outlets.map((outlet) => {
      const outletPaid = paidOrders.filter((o) => o.outletId === outlet.id);
      return {
        outletId: outlet.id,
        outletName: outlet.name,
        ordersCount: outletPaid.length,
        revenue: outletPaid.reduce((sum, o) => sum + o.totalAmount, 0),
      };
    });

    const itemMap = new Map<string, { name: string; quantity: number; revenue: number }>();
    for (const order of paidOrders) {
      for (const it of order.items) {
        const curr = itemMap.get(it.name) || { name: it.name, quantity: 0, revenue: 0 };
        curr.quantity += it.quantity;
        curr.revenue += it.lineTotal;
        itemMap.set(it.name, curr);
      }
    }
    const topItems = Array.from(itemMap.values())
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 8);

    const summary: DailySalesSummary = {
      date: todayKey,
      totalRevenue,
      paidOrdersCount: paidOrders.length,
      pendingOrdersCount: pendingOrders.length,
      byOutlet,
      topItems,
    };

    res.json({ summary });
  });

  // Vite Dev Middleware or Production Static Serving
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Penyetan Jukut server running on http://0.0.0.0:${PORT} (mode: ${PAYMENT_MODE})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
