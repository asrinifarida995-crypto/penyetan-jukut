import { DEFAULT_MENU_ITEMS, DEFAULT_OUTLETS } from '../shared/seedCatalog';
import {
  EWALLET_CHANNELS,
  PACKAGE_DRINK_UPGRADE_FEE,
  PACKAGE_FREE_DRINKS,
  PACKAGE_UPGRADE_DRINKS,
  SAMBAL_OPTIONS,
  VA_BANKS,
  type DailySalesSummary,
  type KitchenStatus,
  type MenuItem,
  type OrderItemRecord,
  type OrderRecord,
  type OrderType,
  type Outlet,
  type PaymentCategory,
  type PaymentStatus,
  type PublicOrderView,
} from '../shared/types';

const STATIC_STORE_KEY = 'pj_static_store_v1';
const WA_SELLER_NUMBER = '62895421850701';

const VA_BANK_SET = new Set<string>(VA_BANKS);
const EWALLET_SET = new Set<string>(EWALLET_CHANNELS);
const SAMBAL_SET = new Set<string>(SAMBAL_OPTIONS);
const FREE_DRINK_SET = new Set<string>(PACKAGE_FREE_DRINKS);
const UPGRADE_DRINK_SET = new Set<string>(PACKAGE_UPGRADE_DRINKS);
const KITCHEN_STATUS_SET = new Set<KitchenStatus>(['Baru', 'Diproses', 'Siap Diambil', 'Selesai']);

interface LocalUser {
  id: string;
  email: string;
  passwordHash: string;
  createdAt: string;
}

interface LocalTokenRecord {
  token: string;
  sub: string;
  role: 'customer' | 'admin';
  email?: string;
  expiresAt: number;
}

interface LocalDataStore {
  outlets: Outlet[];
  menuItems: MenuItem[];
  users: LocalUser[];
  orders: OrderRecord[];
  tokens: LocalTokenRecord[];
  adminPasscodeHash: string | null;
}

function randomHex(byteLen: number): string {
  const bytes = new Uint8Array(byteLen);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLen; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(text: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    const data = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback deterministic FNV-1a/mix hash when WebCrypto subtle is unavailable (e.g. non-HTTPS IP)
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 16777619);
    h2 = Math.imul(h2 ^ (ch + i), 2654435761);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

async function hashPassword(secret: string): Promise<string> {
  const salt = randomHex(8);
  const hash = await sha256Hex(`${salt}:${secret}`);
  return `${salt}:${hash}`;
}

async function verifyPassword(secret: string, stored: string): Promise<boolean> {
  const [salt, expected] = stored.split(':');
  if (!salt || !expected) return false;
  const actual = await sha256Hex(`${salt}:${secret}`);
  return actual === expected;
}

function cloneSeed<T>(val: T): T {
  return JSON.parse(JSON.stringify(val)) as T;
}

function loadLocalStore(): LocalDataStore {
  try {
    const raw = window.localStorage.getItem(STATIC_STORE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LocalDataStore>;
      return {
        outlets:
          Array.isArray(parsed.outlets) && parsed.outlets.length > 0
            ? parsed.outlets
            : cloneSeed(DEFAULT_OUTLETS),
        menuItems:
          Array.isArray(parsed.menuItems) && parsed.menuItems.length > 0
            ? parsed.menuItems
            : cloneSeed(DEFAULT_MENU_ITEMS),
        users: Array.isArray(parsed.users) ? parsed.users : [],
        orders: Array.isArray(parsed.orders) ? parsed.orders : [],
        tokens: Array.isArray(parsed.tokens)
          ? parsed.tokens.filter((t) => t.expiresAt > Date.now())
          : [],
        adminPasscodeHash:
          typeof parsed.adminPasscodeHash === 'string' ? parsed.adminPasscodeHash : null,
      };
    }
  } catch {
    // Fallback to clean seed
  }
  return {
    outlets: cloneSeed(DEFAULT_OUTLETS),
    menuItems: cloneSeed(DEFAULT_MENU_ITEMS),
    users: [],
    orders: [],
    tokens: [],
    adminPasscodeHash: null,
  };
}

function saveLocalStore(store: LocalDataStore): void {
  try {
    window.localStorage.setItem(STATIC_STORE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota issues
  }
}

function getJakartaDateKey(date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value || '2026';
  const month = parts.find((p) => p.type === 'month')?.value || '01';
  const day = parts.find((p) => p.type === 'day')?.value || '01';
  return `${year}-${month}-${day}`;
}

function generateOrderCode(): string {
  const key = getJakartaDateKey().replace(/-/g, '').slice(2);
  const suffix = randomHex(2).toUpperCase();
  return `PJ-${key}-${suffix}`;
}

function refreshOrderExpiry(order: OrderRecord): boolean {
  if (order.payment.status === 'PENDING' && Date.now() > Date.parse(order.payment.expiresAt)) {
    order.payment.status = 'EXPIRED';
    order.updatedAt = new Date().toISOString();
    return true;
  }
  return false;
}

function toPublicOrderView(order: OrderRecord): PublicOrderView {
  return {
    ...order,
    waSellerNumber: WA_SELLER_NUMBER,
  };
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function extractBearer(init?: RequestInit): string | null {
  const headers = new Headers(init?.headers || {});
  const auth = headers.get('Authorization') || headers.get('authorization');
  if (!auth || !auth.startsWith('Bearer ')) return null;
  return auth.slice(7).trim();
}

function parseJsonBody(init?: RequestInit): Record<string, unknown> {
  if (!init?.body || typeof init.body !== 'string') return {};
  try {
    return (JSON.parse(init.body) as Record<string, unknown>) || {};
  } catch {
    return {};
  }
}

function issueToken(
  store: LocalDataStore,
  payload: { sub: string; role: 'customer' | 'admin'; email?: string },
  ttlMs: number
): string {
  const token = randomHex(24);
  store.tokens = store.tokens.filter((t) => t.expiresAt > Date.now()).slice(-40);
  store.tokens.push({
    token,
    sub: payload.sub,
    role: payload.role,
    email: payload.email,
    expiresAt: Date.now() + ttlMs,
  });
  return token;
}

function verifyToken(store: LocalDataStore, token: string | null): LocalTokenRecord | null {
  if (!token) return null;
  const found = store.tokens.find((t) => t.token === token && t.expiresAt > Date.now());
  return found || null;
}

function buildLocalPaymentDetails(
  orderCode: string,
  accessToken: string,
  category: Exclude<PaymentCategory, 'COD'>,
  channel: string
): OrderRecord['payment'] {
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  const gatewayReference = `SBX-${randomHex(4).toUpperCase()}`;

  if (category === 'QRIS') {
    const origin =
      typeof window !== 'undefined' && window.location.origin ? window.location.origin : '';
    return {
      category,
      channel: 'QRIS',
      status: 'PENDING' as PaymentStatus,
      mode: 'sandbox' as const,
      gatewayReference,
      qrString: `${origin}/?order=${accessToken}&qris_scan=1`,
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
    deeplinkUrl: `${window.location.origin}/?order=${accessToken}&qris_scan=1`,
    expiresAt,
  };
}

export async function handleLocalApiRequest(
  input: string,
  init?: RequestInit
): Promise<Response> {
  const method = (init?.method || 'GET').toUpperCase();
  const parsedUrl = new URL(input, window.location.origin);
  const pathname = parsedUrl.pathname;
  const store = loadLocalStore();

  // 1. Catalog
  if (method === 'GET' && pathname === '/api/catalog') {
    return jsonResponse({
      outlets: store.outlets,
      menuItems: store.menuItems.filter((m) => m.isActive),
    });
  }

  // 2. Customer Auth: Register & Login
  if (method === 'POST' && pathname === '/api/auth/register') {
    const body = parseJsonBody(init);
    const emailRaw = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw) || emailRaw.length > 160) {
      return jsonResponse({ error: 'Format email tidak valid.' }, 400);
    }
    if (password.length < 6 || password.length > 128) {
      return jsonResponse({ error: 'Password minimal 6 karakter.' }, 400);
    }
    if (store.users.some((u) => u.email === emailRaw)) {
      return jsonResponse(
        { error: 'Email sudah terdaftar. Silakan masuk dengan password Anda.' },
        409
      );
    }
    const user: LocalUser = {
      id: `usr_${randomHex(10)}`,
      email: emailRaw,
      passwordHash: await hashPassword(password),
      createdAt: new Date().toISOString(),
    };
    store.users.push(user);
    const token = issueToken(
      store,
      { sub: user.id, role: 'customer', email: user.email },
      7 * 24 * 60 * 60 * 1000
    );
    saveLocalStore(store);
    return jsonResponse(
      {
        token,
        user: { id: user.id, email: user.email, createdAt: user.createdAt },
      },
      201
    );
  }

  if (method === 'POST' && pathname === '/api/auth/login') {
    const body = parseJsonBody(init);
    const emailRaw = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const user = store.users.find((u) => u.email === emailRaw);
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      return jsonResponse({ error: 'Email atau password salah.' }, 401);
    }
    const token = issueToken(
      store,
      { sub: user.id, role: 'customer', email: user.email },
      7 * 24 * 60 * 60 * 1000
    );
    saveLocalStore(store);
    return jsonResponse({
      token,
      user: { id: user.id, email: user.email, createdAt: user.createdAt },
    });
  }

  // 3. My Orders
  if (method === 'GET' && pathname === '/api/my-orders') {
    const payload = verifyToken(store, extractBearer(init));
    if (!payload || payload.role !== 'customer') {
      return jsonResponse({ error: 'Silakan masuk terlebih dahulu.' }, 401);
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
    if (dirty) saveLocalStore(store);
    return jsonResponse({ orders: myOrders.map(toPublicOrderView) });
  }

  // 4. Checkout (Customer Auth Required + COD only for Makan Disini)
  if (method === 'POST' && pathname === '/api/checkout') {
    const authPayload = verifyToken(store, extractBearer(init));
    if (!authPayload || authPayload.role !== 'customer') {
      return jsonResponse(
        { error: 'Anda harus masuk ke akun terlebih dahulu sebelum melakukan checkout.' },
        401
      );
    }
    const authCustomer = store.users.find((u) => u.id === authPayload.sub);
    if (!authCustomer) {
      return jsonResponse(
        { error: 'Sesi akun tidak valid atau telah berakhir. Silakan masuk kembali.' },
        401
      );
    }

    const body = parseJsonBody(init);
    const outletId = typeof body.outletId === 'string' ? body.outletId.trim() : '';
    const orderType: OrderType = body.orderType === 'Makan Disini' ? 'Makan Disini' : 'Bungkus';
    const customerName = typeof body.customerName === 'string' ? body.customerName.trim() : '';
    const customerEmail = typeof body.customerEmail === 'string' ? body.customerEmail.trim() : '';
    const customerPhone = typeof body.customerPhone === 'string' ? body.customerPhone.trim() : '';
    const paymentCategory = body.paymentCategory as PaymentCategory;
    const paymentChannel =
      typeof body.paymentChannel === 'string' ? body.paymentChannel.trim() : '';
    const rawItems = Array.isArray(body.items) ? body.items : [];

    const outlet = store.outlets.find((o) => o.id === outletId);
    if (!outlet) return jsonResponse({ error: 'Outlet tidak valid.' }, 400);
    if (!outlet.isOpen) return jsonResponse({ error: `${outlet.name} sedang tutup sementara.` }, 400);

    if (customerName.length < 2 || customerName.length > 120) {
      return jsonResponse({ error: 'Nama pemesan minimal 2 karakter.' }, 400);
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail) || customerEmail.length > 160) {
      return jsonResponse({ error: 'Format email tidak valid.' }, 400);
    }
    const cleanedPhone = customerPhone.replace(/[\s\-().]/g, '');
    if (!/^(08|628|\+628)[0-9]{7,12}$/.test(cleanedPhone)) {
      return jsonResponse(
        { error: 'Nomor WhatsApp harus format Indonesia (08xx / 62xx).' },
        400
      );
    }
    if (!['QRIS', 'VA', 'EWALLET', 'COD'].includes(paymentCategory)) {
      return jsonResponse({ error: 'Metode pembayaran tidak valid.' }, 400);
    }
    if (paymentCategory === 'COD' && orderType !== 'Makan Disini') {
      return jsonResponse(
        { error: 'Pembayaran COD (bayar di tempat) hanya tersedia untuk pesanan Makan Disini.' },
        400
      );
    }
    if (paymentCategory === 'VA' && !VA_BANK_SET.has(paymentChannel)) {
      return jsonResponse({ error: 'Pilihan bank Virtual Account tidak valid.' }, 400);
    }
    if (paymentCategory === 'EWALLET' && !EWALLET_SET.has(paymentChannel)) {
      return jsonResponse({ error: 'Pilihan E-Wallet tidak valid.' }, 400);
    }
    if (rawItems.length === 0 || rawItems.length > 50) {
      return jsonResponse({ error: 'Keranjang pesanan kosong atau melebihi batas.' }, 400);
    }

    const orderItems: OrderItemRecord[] = [];
    let subtotal = 0;

    for (const rawItem of rawItems as Array<Record<string, unknown>>) {
      const menuId = typeof rawItem?.menuId === 'string' ? rawItem.menuId : '';
      const qty = Number(rawItem?.quantity);
      if (!Number.isInteger(qty) || qty < 1 || qty > 50) {
        return jsonResponse({ error: 'Jumlah pesanan tidak valid.' }, 400);
      }
      const menu = store.menuItems.find((m) => m.id === menuId && m.isActive);
      if (!menu) return jsonResponse({ error: 'Terdapat menu yang tidak tersedia.' }, 400);
      if (!menu.inStock) {
        return jsonResponse({ error: `Maaf, stok ${menu.name} sedang habis.` }, 400);
      }

      let portion: string | undefined;
      if (menu.hasPortionOption && menu.portionOptions && menu.portionOptions.length > 0) {
        const reqPortion = typeof rawItem?.portion === 'string' ? rawItem.portion.trim() : '';
        portion = menu.portionOptions.includes(reqPortion) ? reqPortion : menu.portionOptions[0];
      }

      let sambal: string | undefined;
      if (menu.hasSambalOption) {
        const reqSambal = typeof rawItem?.sambal === 'string' ? rawItem.sambal.trim() : '';
        sambal = SAMBAL_SET.has(reqSambal) ? reqSambal : 'Sambal Bawang';
      }

      let drinkName: string | undefined;
      let drinkUpgradeFee = 0;
      if (menu.hasDrinkOption) {
        const reqDrink = typeof rawItem?.drinkName === 'string' ? rawItem.drinkName.trim() : '';
        if (UPGRADE_DRINK_SET.has(reqDrink)) {
          drinkName = reqDrink;
          drinkUpgradeFee = PACKAGE_DRINK_UPGRADE_FEE;
        } else if (FREE_DRINK_SET.has(reqDrink)) {
          drinkName = reqDrink;
        } else {
          drinkName = 'Esteh Manis';
        }
      }

      const extraIds = Array.isArray(rawItem?.extraToppings)
        ? rawItem.extraToppings.filter((id): id is string => typeof id === 'string')
        : [];
      const uniqueIds = Array.from(new Set(extraIds)).slice(0, 15);
      const resolvedToppings: Array<{ menuId: string; name: string; price: number }> = [];
      for (const tId of uniqueIds) {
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
    const accessToken = randomHex(24);
    const todayKey = getJakartaDateKey();
    const queueNumber =
      store.orders.filter(
        (o) => o.outletId === outlet.id && getJakartaDateKey(new Date(o.createdAt)) === todayKey
      ).length + 1;
    const nowIso = new Date().toISOString();

    const payment: OrderRecord['payment'] =
      paymentCategory === 'COD'
        ? {
            category: 'COD',
            channel: 'COD',
            status: 'COD_UNPAID',
            mode: 'sandbox',
            gatewayReference: `COD-${orderCode}`,
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          }
        : buildLocalPaymentDetails(
            orderCode,
            accessToken,
            paymentCategory,
            paymentCategory === 'QRIS' ? 'QRIS' : paymentChannel
          );

    const order: OrderRecord = {
      id: `ord_${randomHex(12)}`,
      orderCode,
      accessToken,
      queueNumber,
      outletId: outlet.id,
      outletName: outlet.name,
      outletAddress: outlet.address,
      orderType,
      customerUserId: authCustomer.id,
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
    saveLocalStore(store);
    return jsonResponse({ order: toPublicOrderView(order) }, 201);
  }

  // 5. Order Status by accessToken
  const statusMatch = pathname.match(/^\/api\/orders\/status\/([a-f0-9]{48})$/);
  if (method === 'GET' && statusMatch) {
    const order = store.orders.find((o) => o.accessToken === statusMatch[1]);
    if (!order) return jsonResponse({ error: 'Pesanan tidak ditemukan.' }, 404);
    if (refreshOrderExpiry(order)) saveLocalStore(store);
    return jsonResponse({ order: toPublicOrderView(order) });
  }

  // 6. Retry / Switch Payment Method
  const retryMatch = pathname.match(/^\/api\/orders\/([a-f0-9]{48})\/retry-payment$/);
  if (method === 'POST' && retryMatch) {
    const order = store.orders.find((o) => o.accessToken === retryMatch[1]);
    if (!order) return jsonResponse({ error: 'Pesanan tidak ditemukan.' }, 404);
    if (order.payment.status === 'PAID' || order.payment.status === 'COD_UNPAID') {
      return jsonResponse({ error: 'Pesanan ini sudah terkonfirmasi.' }, 400);
    }

    const body = parseJsonBody(init);
    const paymentCategory = body.paymentCategory as PaymentCategory;
    const paymentChannel =
      typeof body.paymentChannel === 'string' ? body.paymentChannel.trim() : '';

    if (!['QRIS', 'VA', 'EWALLET', 'COD'].includes(paymentCategory)) {
      return jsonResponse({ error: 'Metode pembayaran tidak valid.' }, 400);
    }
    if (paymentCategory === 'COD' && order.orderType !== 'Makan Disini') {
      return jsonResponse(
        { error: 'Pembayaran COD (bayar di tempat) hanya tersedia untuk pesanan Makan Disini.' },
        400
      );
    }
    if (paymentCategory === 'VA' && !VA_BANK_SET.has(paymentChannel)) {
      return jsonResponse({ error: 'Pilihan bank Virtual Account tidak valid.' }, 400);
    }
    if (paymentCategory === 'EWALLET' && !EWALLET_SET.has(paymentChannel)) {
      return jsonResponse({ error: 'Pilihan E-Wallet tidak valid.' }, 400);
    }

    order.payment =
      paymentCategory === 'COD'
        ? {
            category: 'COD',
            channel: 'COD',
            status: 'COD_UNPAID',
            mode: 'sandbox',
            gatewayReference: `COD-${order.orderCode}`,
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
          }
        : buildLocalPaymentDetails(
            order.orderCode,
            order.accessToken,
            paymentCategory,
            paymentCategory === 'QRIS' ? 'QRIS' : paymentChannel
          );
    order.updatedAt = new Date().toISOString();
    saveLocalStore(store);
    return jsonResponse({ order: toPublicOrderView(order) });
  }

  // 7. Sandbox Webhook Simulator
  if (method === 'POST' && pathname === '/api/sandbox/simulate-webhook') {
    const body = parseJsonBody(init);
    const accessToken = typeof body.accessToken === 'string' ? body.accessToken : '';
    const outcome = typeof body.outcome === 'string' ? body.outcome : '';
    if (!/^[a-f0-9]{48}$/.test(accessToken) || !['paid', 'expired', 'failed'].includes(outcome)) {
      return jsonResponse({ error: 'Permintaan simulasi tidak valid.' }, 400);
    }
    const order = store.orders.find((o) => o.accessToken === accessToken);
    if (!order) return jsonResponse({ error: 'Pesanan tidak ditemukan.' }, 404);
    if (order.payment.status === 'PENDING') {
      const nowIso = new Date().toISOString();
      order.payment.status =
        outcome === 'paid' ? 'PAID' : outcome === 'expired' ? 'EXPIRED' : 'FAILED';
      if (outcome === 'paid') {
        order.payment.paidAt = nowIso;
      }
      order.updatedAt = nowIso;
      saveLocalStore(store);
    }
    return jsonResponse({ order: toPublicOrderView(order) });
  }

  // 8. Admin Auth
  if (method === 'GET' && pathname === '/api/admin/auth-status') {
    return jsonResponse({ mode: store.adminPasscodeHash ? 'claimed' : 'needs_setup' });
  }

  if (method === 'POST' && pathname === '/api/admin/bootstrap') {
    if (store.adminPasscodeHash) {
      return jsonResponse({ error: 'Passcode admin sudah dikonfigurasi.' }, 409);
    }
    const body = parseJsonBody(init);
    const passcode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
    if (passcode.length < 6 || passcode.length > 128) {
      return jsonResponse({ error: 'Passcode minimal 6 karakter.' }, 400);
    }
    store.adminPasscodeHash = await hashPassword(passcode);
    const token = issueToken(store, { sub: 'admin', role: 'admin' }, 12 * 60 * 60 * 1000);
    saveLocalStore(store);
    return jsonResponse({ token }, 201);
  }

  if (method === 'POST' && pathname === '/api/admin/login') {
    if (!store.adminPasscodeHash) {
      return jsonResponse(
        { error: 'Passcode admin belum diatur. Silakan buat passcode baru.' },
        400
      );
    }
    const body = parseJsonBody(init);
    const passcode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
    const valid = await verifyPassword(passcode, store.adminPasscodeHash);
    if (!valid) {
      return jsonResponse({ error: 'Passcode admin salah.' }, 401);
    }
    const token = issueToken(store, { sub: 'admin', role: 'admin' }, 12 * 60 * 60 * 1000);
    saveLocalStore(store);
    return jsonResponse({ token });
  }

  // Admin Guard
  if (pathname.startsWith('/api/admin/')) {
    const adminPayload = verifyToken(store, extractBearer(init));
    if (!adminPayload || adminPayload.role !== 'admin') {
      return jsonResponse({ error: 'Akses ditolak. Silakan login admin.' }, 401);
    }

    if (method === 'GET' && pathname === '/api/admin/orders') {
      const outletId = parsedUrl.searchParams.get('outletId') || 'all';
      let dirty = false;
      const filtered = store.orders
        .filter((o) => outletId === 'all' || o.outletId === outletId)
        .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      for (const o of filtered) {
        if (refreshOrderExpiry(o)) dirty = true;
      }
      if (dirty) saveLocalStore(store);
      return jsonResponse({ orders: filtered });
    }

    const kitchenMatch = pathname.match(/^\/api\/admin\/orders\/([^/]+)\/status$/);
    if (method === 'PATCH' && kitchenMatch) {
      const code = decodeURIComponent(kitchenMatch[1]);
      const order = store.orders.find((o) => o.orderCode === code);
      if (!order) return jsonResponse({ error: 'Pesanan tidak ditemukan.' }, 404);
      if (order.payment.status !== 'PAID' && order.payment.status !== 'COD_UNPAID') {
        return jsonResponse({ error: 'Pesanan belum dibayar atau bukan COD.' }, 400);
      }
      const body = parseJsonBody(init);
      const nextStatus = body.kitchenStatus as KitchenStatus;
      if (!KITCHEN_STATUS_SET.has(nextStatus)) {
        return jsonResponse({ error: 'Status dapur tidak valid.' }, 400);
      }
      order.kitchenStatus = nextStatus;
      order.updatedAt = new Date().toISOString();
      saveLocalStore(store);
      return jsonResponse({ order });
    }

    const codMatch = pathname.match(/^\/api\/admin\/orders\/([^/]+)\/confirm-cod$/);
    if (method === 'POST' && codMatch) {
      const code = decodeURIComponent(codMatch[1]);
      const order = store.orders.find((o) => o.orderCode === code);
      if (!order) return jsonResponse({ error: 'Pesanan tidak ditemukan.' }, 404);
      if (order.payment.status !== 'COD_UNPAID') {
        return jsonResponse({ error: 'Pesanan ini tidak berstatus COD belum lunas.' }, 400);
      }
      const nowIso = new Date().toISOString();
      order.payment.status = 'PAID';
      order.payment.paidAt = nowIso;
      order.updatedAt = nowIso;
      saveLocalStore(store);
      return jsonResponse({ order });
    }

    if (method === 'GET' && pathname === '/api/admin/menu') {
      return jsonResponse({ menuItems: store.menuItems });
    }

    const menuMatch = pathname.match(/^\/api\/admin\/menu\/([^/]+)$/);
    if (method === 'PATCH' && menuMatch) {
      const id = decodeURIComponent(menuMatch[1]);
      const item = store.menuItems.find((m) => m.id === id);
      if (!item) return jsonResponse({ error: 'Menu tidak ditemukan.' }, 404);
      const body = parseJsonBody(init);
      if (body.price !== undefined) {
        const nextPrice = Number(body.price);
        if (!Number.isFinite(nextPrice) || nextPrice < 500 || nextPrice > 1_000_000) {
          return jsonResponse({ error: 'Harga tidak valid.' }, 400);
        }
        item.price = Math.round(nextPrice);
      }
      if (typeof body.inStock === 'boolean') item.inStock = body.inStock;
      if (typeof body.isActive === 'boolean') item.isActive = body.isActive;
      if (typeof body.imageUrl === 'string') {
        const trimmed = body.imageUrl.trim();
        if (trimmed && !/^https?:\/\//i.test(trimmed) && !trimmed.startsWith('/')) {
          return jsonResponse({ error: 'URL gambar tidak valid.' }, 400);
        }
        item.imageUrl = trimmed || undefined;
      }
      saveLocalStore(store);
      return jsonResponse({ item });
    }

    if (method === 'GET' && pathname === '/api/admin/outlets') {
      return jsonResponse({ outlets: store.outlets });
    }

    const outletMatch = pathname.match(/^\/api\/admin\/outlets\/([^/]+)$/);
    if (method === 'PATCH' && outletMatch) {
      const id = decodeURIComponent(outletMatch[1]);
      const outlet = store.outlets.find((o) => o.id === id);
      if (!outlet) return jsonResponse({ error: 'Outlet tidak ditemukan.' }, 404);
      const body = parseJsonBody(init);
      if (typeof body.isOpen === 'boolean') outlet.isOpen = body.isOpen;
      saveLocalStore(store);
      return jsonResponse({ outlet });
    }

    if (method === 'GET' && pathname === '/api/admin/sales-summary') {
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
      const summary: DailySalesSummary = {
        date: todayKey,
        totalRevenue,
        paidOrdersCount: paidOrders.length,
        pendingOrdersCount: pendingOrders.length,
        byOutlet,
        topItems: Array.from(itemMap.values())
          .sort((a, b) => b.quantity - a.quantity)
          .slice(0, 8),
      };
      return jsonResponse({ summary });
    }
  }

  return jsonResponse({ error: 'Endpoint tidak ditemukan.' }, 404);
}
