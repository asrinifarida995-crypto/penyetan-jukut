import { useCallback, useEffect, useState } from 'react';
import { HelpCircle, ReceiptText, ShieldCheck, UtensilsCrossed } from 'lucide-react';
import { AdminPanel } from './components/AdminPanel';
import { AuthModal } from './components/AuthModal';
import { CheckoutView } from './components/CheckoutView';
import { CustomizationModal } from './components/CustomizationModal';
import { Header, type AppView } from './components/Header';
import { HelpView } from './components/HelpView';
import { MenuCatalog } from './components/MenuCatalog';
import { MyOrdersView } from './components/MyOrdersView';
import { OrderStatusSuccessView } from './components/OrderStatusSuccessView';
import { PaymentWaitingView } from './components/PaymentWaitingView';
import type {
  CartItem,
  CustomerUser,
  MenuItem,
  OrderType,
  Outlet,
  PublicOrderView,
} from './shared/types';
import { apiFetch } from './utils/api';
import { saveOrderRef } from './utils/format';

function isTicketViewable(order: PublicOrderView): boolean {
  return order.payment.status === 'PAID' || order.payment.status === 'COD_UNPAID';
}

export default function App() {
  const [view, setView] = useState<AppView>('menu');
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [selectedOutletId, setSelectedOutletId] = useState<string>('outlet-1');
  const [orderType, setOrderType] = useState<OrderType>('Bungkus');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customizingItem, setCustomizingItem] = useState<MenuItem | null>(null);
  const [activeOrder, setActiveOrder] = useState<PublicOrderView | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Customer session stored in React memory only (never localStorage/sessionStorage)
  const [customerToken, setCustomerToken] = useState<string | null>(null);
  const [customerUser, setCustomerUser] = useState<CustomerUser | null>(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [pendingCheckoutAfterAuth, setPendingCheckoutAfterAuth] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(null), 2200);
  }, []);

  const fetchCatalog = useCallback(async () => {
    try {
      const res = await apiFetch('/api/catalog');
      if (!res.ok) throw new Error('Failed to load catalog');
      const data = (await res.json()) as { outlets?: Outlet[]; menuItems?: MenuItem[] };
      const nextOutlets = data.outlets || [];
      setOutlets(nextOutlets);
      setMenuItems(data.menuItems || []);
      setCatalogError(null);
      if (nextOutlets.length > 0) {
        setSelectedOutletId((prev) =>
          nextOutlets.some((o) => o.id === prev) ? prev : nextOutlets[0].id
        );
      }
    } catch {
      setCatalogError('Gagal memuat daftar menu. Silakan muat ulang halaman.');
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    fetchCatalog();
  }, [fetchCatalog]);

  // Support deep link to order status via ?order=<accessToken> (with optional &qris_scan=1) or #/admin
  useEffect(() => {
    if (window.location.hash === '#/admin') {
      setView('admin');
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const orderToken = params.get('order');
    const isQrisScan = params.get('qris_scan') === '1';
    if (orderToken && /^[a-f0-9]{48}$/.test(orderToken)) {
      (async () => {
        try {
          const statusRes = await apiFetch(`/api/orders/status/${orderToken}`);
          let targetOrder: PublicOrderView | undefined;
          if (statusRes.ok) {
            const statusData = (await statusRes.json()) as { order?: PublicOrderView };
            targetOrder = statusData.order;
          }

          if (targetOrder && isQrisScan) {
            if (targetOrder.payment.mode === 'sandbox' && targetOrder.payment.status === 'PENDING') {
              const simRes = await apiFetch('/api/sandbox/simulate-webhook', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ accessToken: orderToken, outcome: 'paid' }),
              });
              if (simRes.ok) {
                const simData = (await simRes.json()) as { order?: PublicOrderView };
                if (simData.order) {
                  targetOrder = simData.order;
                }
              }
            }
          } else if (!targetOrder && isQrisScan) {
            // Static hosting cross-device QRIS scan fallback (when scanned from a second device without central DB)
            const qCode = params.get('code');
            const qTotal = Number(params.get('total'));
            const qOutlet = params.get('outlet');
            const qQueue = Number(params.get('q') || '1');
            const qType = params.get('type') === 'Makan Disini' ? 'Makan Disini' : 'Bungkus';
            if (qCode && Number.isFinite(qTotal) && qTotal > 0) {
              const nowIso = new Date().toISOString();
              targetOrder = {
                id: `scan_${orderToken.slice(0, 12)}`,
                orderCode: qCode,
                accessToken: orderToken,
                queueNumber: Number.isFinite(qQueue) && qQueue > 0 ? qQueue : 1,
                outletId: 'outlet-1',
                outletName: qOutlet || 'Penyetan Jukut',
                outletAddress: 'Outlet Penyetan Jukut',
                orderType: qType,
                customerName: params.get('name') || 'Pelanggan QRIS',
                customerEmail: '-',
                customerPhone: '-',
                subtotal: qTotal,
                serviceFee: 0,
                totalAmount: qTotal,
                kitchenStatus: 'Baru',
                items: [],
                payment: {
                  category: 'QRIS',
                  channel: 'QRIS',
                  status: 'PAID',
                  mode: 'sandbox',
                  gatewayReference: `QRIS-${qCode}`,
                  expiresAt: nowIso,
                  paidAt: nowIso,
                },
                createdAt: nowIso,
                updatedAt: nowIso,
                waSellerNumber: '62895421850701',
              };
            }
          }

          if (!targetOrder) return;

          if (isQrisScan) {
            window.history.replaceState({}, '', `?order=${orderToken}`);
            showToast('Pembayaran QRIS berhasil dikonfirmasi!');
          }

          setActiveOrder(targetOrder);
          setView(isTicketViewable(targetOrder) ? 'success' : 'waiting');
        } catch {
          // Ignore deep-link fetch errors
        }
      })();
    }
  }, [showToast]);

  const handleAddToCart = (newItem: CartItem) => {
    setCart((prev) => {
      const existingIdx = prev.findIndex((c) => c.cartKey === newItem.cartKey);
      if (existingIdx >= 0) {
        const updated = [...prev];
        updated[existingIdx] = {
          ...updated[existingIdx],
          quantity: Math.min(50, updated[existingIdx].quantity + newItem.quantity),
        };
        return updated;
      }
      return [...prev, newItem];
    });
    showToast(`${newItem.name} ditambahkan ke keranjang`);
  };

  const handleQuickAdd = (item: MenuItem) => {
    handleAddToCart({
      cartKey: `${item.id}|-|-|-|-|-`,
      menuId: item.id,
      name: item.name,
      category: item.category,
      quantity: 1,
      basePrice: item.price,
      drinkUpgradeFee: 0,
      unitPrice: item.price,
      imageUrl: item.imageUrl,
      resolvedToppings: [],
    });
  };

  const handleUpdateCartQty = (cartKey: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => (c.cartKey === cartKey ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0)
    );
  };

  const handleRemoveCartItem = (cartKey: string) => {
    setCart((prev) => prev.filter((c) => c.cartKey !== cartKey));
  };

  const handleOrderCreated = (order: PublicOrderView) => {
    saveOrderRef(order);
    setCart([]);
    setActiveOrder(order);
    setView(isTicketViewable(order) ? 'success' : 'waiting');
    window.history.replaceState({}, '', `?order=${order.accessToken}`);
  };

  const handleOrderUpdated = useCallback((order: PublicOrderView) => {
    setActiveOrder(order);
    if (isTicketViewable(order)) {
      setView((curr) => (curr === 'waiting' ? 'success' : curr));
    }
  }, []);

  const handleOpenSavedOrder = (order: PublicOrderView) => {
    setActiveOrder(order);
    setView(isTicketViewable(order) ? 'success' : 'waiting');
    window.history.replaceState({}, '', `?order=${order.accessToken}`);
  };

  const handleLogoutCustomer = () => {
    setCustomerToken(null);
    setCustomerUser(null);
    setPendingCheckoutAfterAuth(false);
    if (view === 'checkout') {
      setView('menu');
    }
    showToast('Anda telah keluar dari akun');
  };

  const selectedOutlet = outlets.find((o) => o.id === selectedOutletId) || outlets[0];
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const tambahanItems = menuItems.filter((m) => m.category === 'tambahan');

  const navigateTo = (target: AppView) => {
    if (target === 'menu' && window.location.search.includes('order=')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
    setView(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleProceedToCheckout = () => {
    if (cart.length === 0) {
      navigateTo('menu');
      showToast('Pilih menu terlebih dahulu untuk mulai memesan');
      return;
    }
    if (!customerUser || !customerToken) {
      setPendingCheckoutAfterAuth(true);
      setIsAuthModalOpen(true);
      showToast('Silakan masuk terlebih dahulu sebelum checkout');
      return;
    }
    navigateTo('checkout');
  };

  return (
    <div className="min-h-screen bg-[#F9FAFB] text-[#1F2937] flex flex-col">
      <Header
        currentView={view}
        onNavigate={navigateTo}
        cartCount={cartCount}
        onOpenCart={handleProceedToCheckout}
        user={customerUser}
        onOpenAuth={() => {
          setPendingCheckoutAfterAuth(false);
          setIsAuthModalOpen(true);
        }}
        onLogout={handleLogoutCustomer}
      />

      <main className="flex-1">
        {loadingCatalog ? (
          <div className="max-w-6xl mx-auto px-4 lg:px-8 py-12 text-center text-sm text-[#4B5563]">
            Memuat menu Penyetan Jukut...
          </div>
        ) : catalogError ? (
          <div className="max-w-md mx-auto px-4 py-12 text-center space-y-3">
            <p className="text-sm text-[#DC2626] font-semibold">{catalogError}</p>
            <button
              type="button"
              onClick={fetchCatalog}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#16A34A] text-white text-sm font-bold cursor-pointer"
            >
              Coba Lagi
            </button>
          </div>
        ) : (
          <>
            {view === 'menu' && (
              <MenuCatalog
                outlets={outlets}
                selectedOutletId={selectedOutletId}
                onSelectOutlet={setSelectedOutletId}
                orderType={orderType}
                onChangeOrderType={setOrderType}
                menuItems={menuItems}
                cart={cart}
                onCustomizeItem={setCustomizingItem}
                onQuickAdd={handleQuickAdd}
                onUpdateCartQty={handleUpdateCartQty}
                onRemoveCartItem={handleRemoveCartItem}
                onProceedCheckout={handleProceedToCheckout}
              />
            )}

            {view === 'checkout' && selectedOutlet && (
              <CheckoutView
                outlet={selectedOutlet}
                orderType={orderType}
                cart={cart}
                user={customerUser}
                customerToken={customerToken}
                onOpenAuth={() => setIsAuthModalOpen(true)}
                onUpdateCartQty={handleUpdateCartQty}
                onRemoveCartItem={handleRemoveCartItem}
                onBackToMenu={() => navigateTo('menu')}
                onOrderCreated={handleOrderCreated}
              />
            )}

            {view === 'waiting' && activeOrder && (
              <PaymentWaitingView
                order={activeOrder}
                onOrderUpdated={handleOrderUpdated}
                onBackToMenu={() => navigateTo('menu')}
              />
            )}

            {view === 'success' && activeOrder && isTicketViewable(activeOrder) && (
              <OrderStatusSuccessView
                order={activeOrder}
                onOrderUpdated={handleOrderUpdated}
                onOrderAgain={() => navigateTo('menu')}
              />
            )}

            {view === 'orders' && (
              <MyOrdersView
                user={customerUser}
                customerToken={customerToken}
                onOpenAuth={() => setIsAuthModalOpen(true)}
                onOpenOrder={handleOpenSavedOrder}
                onGoToMenu={() => navigateTo('menu')}
              />
            )}

            {view === 'help' && <HelpView outlets={outlets} />}

            {view === 'admin' && <AdminPanel onCatalogChanged={fetchCatalog} />}
          </>
        )}
      </main>

      {/* Mobile Bottom Tab Bar */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-gray-200 pb-safe print:hidden"
        aria-label="Navigasi Mobile"
      >
        <div className="grid grid-cols-4 h-16 max-w-lg mx-auto">
          {(
            [
              { id: 'menu', label: 'Menu', icon: UtensilsCrossed },
              { id: 'orders', label: 'Pesanan', icon: ReceiptText },
              { id: 'help', label: 'Bantuan', icon: HelpCircle },
              { id: 'admin', label: 'Admin', icon: ShieldCheck },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active =
              tab.id === 'menu'
                ? view === 'menu' || view === 'checkout'
                : tab.id === 'orders'
                  ? view === 'orders' || view === 'waiting' || view === 'success'
                  : view === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => navigateTo(tab.id)}
                className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] cursor-pointer ${
                  active ? 'text-[#16A34A] font-bold' : 'text-[#4B5563]'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[11px]">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Customization Modal */}
      <CustomizationModal
        item={customizingItem}
        tambahanItems={tambahanItems}
        onClose={() => setCustomizingItem(null)}
        onAddToCart={handleAddToCart}
      />

      {/* Customer Email+Password Auth Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        reasonText={
          pendingCheckoutAfterAuth
            ? 'Silakan masuk atau daftar terlebih dahulu sebelum melakukan checkout.'
            : undefined
        }
        onClose={() => {
          setIsAuthModalOpen(false);
          setPendingCheckoutAfterAuth(false);
        }}
        onAuthenticated={(token, user) => {
          setCustomerToken(token);
          setCustomerUser(user);
          showToast(`Masuk sebagai ${user.email}`);
          if (pendingCheckoutAfterAuth) {
            setPendingCheckoutAfterAuth(false);
            navigateTo('checkout');
          }
        }}
      />

      {/* Non-blocking Toast Notification */}
      {toastMsg && (
        <div
          role="status"
          className="fixed top-20 left-1/2 -translate-x-1/2 z-50 bg-[#166534] text-white px-4 py-2.5 rounded-full text-xs font-bold shadow-lg whitespace-nowrap"
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
