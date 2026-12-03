import { useState } from 'react';
import {
  ArrowRight,
  Clock,
  Coffee,
  Flame,
  Leaf,
  MapPin,
  Minus,
  Plus,
  ShoppingBag,
  Store,
  Trash2,
  Utensils,
} from 'lucide-react';
import type { CartItem, MenuCategory, MenuItem, OrderType, Outlet } from '../shared/types';
import { calculateServiceFee, formatRupiah } from '../utils/format';
import { MenuImage } from './MenuImage';

interface MenuCatalogProps {
  outlets: Outlet[];
  selectedOutletId: string;
  onSelectOutlet: (id: string) => void;
  orderType: OrderType;
  onChangeOrderType: (type: OrderType) => void;
  menuItems: MenuItem[];
  cart: CartItem[];
  onCustomizeItem: (item: MenuItem) => void;
  onQuickAdd: (item: MenuItem) => void;
  onUpdateCartQty: (cartKey: string, delta: number) => void;
  onRemoveCartItem: (cartKey: string) => void;
  onProceedCheckout: () => void;
}

type CategoryFilter = 'all' | MenuCategory;

export function MenuCatalog({
  outlets,
  selectedOutletId,
  onSelectOutlet,
  orderType,
  onChangeOrderType,
  menuItems,
  cart,
  onCustomizeItem,
  onQuickAdd,
  onUpdateCartQty,
  onRemoveCartItem,
  onProceedCheckout,
}: MenuCatalogProps) {
  const [activeCategory, setActiveCategory] = useState<CategoryFilter>('all');

  const selectedOutlet = outlets.find((o) => o.id === selectedOutletId) || outlets[0];

  const paketItems = menuItems.filter((m) => m.category === 'paket');
  const satuanItems = menuItems.filter((m) => m.category === 'satuan');
  const tambahanItems = menuItems.filter((m) => m.category === 'tambahan');
  const minumanItems = menuItems.filter((m) => m.category === 'minuman');

  const totalItemsCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const subtotalPrice = cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const serviceFee = calculateServiceFee(subtotalPrice, orderType);
  const totalCartPrice = subtotalPrice + serviceFee;

  const getSimpleItemQty = (menuId: string): CartItem | undefined => {
    return cart.find(
      (c) =>
        c.menuId === menuId &&
        !c.portion &&
        !c.sambal &&
        !c.drinkName &&
        (!c.extraToppings || c.extraToppings.length === 0) &&
        !c.notes
    );
  };

  const getMenuTotalQty = (menuId: string): number => {
    return cart.filter((c) => c.menuId === menuId).reduce((acc, c) => acc + c.quantity, 0);
  };

  const categoryTabs: Array<{ id: CategoryFilter; label: string; icon: typeof Utensils }> = [
    { id: 'all', label: `Semua Menu (${menuItems.length})`, icon: Utensils },
    { id: 'paket', label: `Paketan (${paketItems.length})`, icon: Flame },
    { id: 'satuan', label: `Satuan (${satuanItems.length})`, icon: Utensils },
    { id: 'tambahan', label: `Tambahan (${tambahanItems.length})`, icon: Leaf },
    { id: 'minuman', label: `Minuman (${minumanItems.length})`, icon: Coffee },
  ];

  const handleItemAction = (item: MenuItem) => {
    if (!item.inStock) return;
    if (
      item.category === 'paket' ||
      item.hasPortionOption ||
      item.hasSambalOption ||
      item.hasDrinkOption
    ) {
      onCustomizeItem(item);
    } else {
      onQuickAdd(item);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-5 lg:px-6 pt-3 pb-24 lg:pb-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 9 Columns: Outlet + Order Mode + Hero + Full Menu Dashboard */}
        <div className="lg:col-span-9 space-y-4">
          {/* Outlet & Order Type Controls */}
          <section className="bg-white rounded-2xl border border-gray-200/90 p-3 sm:p-3.5 shadow-xs space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              {/* Outlet Selector */}
              <div className="flex-1 min-w-0">
                <label
                  htmlFor="outlet-select"
                  className="block text-[11px] font-semibold text-[#4B5563] mb-1"
                >
                  Outlet Pengambilan
                </label>
                <div className="relative">
                  <Store className="w-4 h-4 text-[#16A34A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    id="outlet-select"
                    value={selectedOutletId}
                    onChange={(e) => onSelectOutlet(e.target.value)}
                    className="w-full min-h-[40px] pl-9 pr-4 py-1.5 rounded-xl bg-[#F9FAFB] border border-gray-200 text-xs sm:text-sm font-bold text-[#1F2937] focus:outline-none focus:border-[#16A34A] cursor-pointer"
                  >
                    {outlets.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.name} {o.isOpen ? '' : '(Tutup)'}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Order Type Segmented Toggle */}
              <div className="shrink-0">
                <span className="block text-[11px] font-semibold text-[#4B5563] mb-1">
                  Tipe Pesanan
                </span>
                <div
                  className="inline-flex w-full sm:w-auto bg-[#F3F4F6] p-1 rounded-xl"
                  role="group"
                  aria-label="Pilih tipe pesanan"
                >
                  {(['Makan Disini', 'Bungkus'] as OrderType[]).map((type) => {
                    const active = orderType === type;
                    return (
                      <button
                        key={type}
                        type="button"
                        onClick={() => onChangeOrderType(type)}
                        className={`flex-1 sm:flex-initial min-h-[36px] px-3.5 py-1 rounded-lg text-xs sm:text-sm font-bold transition-all whitespace-nowrap cursor-pointer ${
                          active
                            ? 'bg-[#16A34A] text-white shadow-xs'
                            : 'text-[#4B5563] hover:text-[#1F2937]'
                        }`}
                      >
                        {type}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {selectedOutlet && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100 text-xs text-[#4B5563]">
                <div className="flex items-center gap-1.5 min-w-0">
                  <MapPin className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
                  <span className="truncate font-medium text-[#1F2937]">
                    {selectedOutlet.address}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 shrink-0">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-[#16A34A]" />
                    Siap {selectedOutlet.estimateMinutes}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-[#166534]">
                    {orderType === 'Bungkus'
                      ? 'Biaya layanan bungkus 5%'
                      : 'Makan Disini gratis biaya layanan'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={`font-bold ${
                      selectedOutlet.isOpen ? 'text-[#166534]' : 'text-[#DC2626]'
                    }`}
                  >
                    {selectedOutlet.isOpen ? 'Buka' : 'Tutup'}
                  </span>
                </div>
              </div>
            )}
          </section>

          {/* Closed Outlet Warning */}
          {selectedOutlet && !selectedOutlet.isOpen && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-xs sm:text-sm text-red-800 font-medium">
              {selectedOutlet.name} sedang tutup sementara. Silakan pilih outlet lain yang masih
              buka untuk melanjutkan pemesanan.
            </div>
          )}

          {/* Compact Appetizing Hero Banner */}
          <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#166534] to-[#16A34A] text-white p-4 sm:px-5 sm:py-4 shadow-sm">
            <div className="relative z-10 max-w-2xl space-y-1">
              <p className="text-[11px] font-bold tracking-wide text-[#DCFCE7]">
                PENYETAN JUKUT · PESAN TANPA ANTRE
              </p>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-balance">
                Sekali coba dijamin bikin nagih!
              </h1>
              <p className="text-xs sm:text-sm text-[#ECFDF5] leading-snug">
                Sambal bawang &amp; trasi ulek dadak dipadu jukut kangkung goreng renyah. Tersedia
                pembayaran QRIS, Virtual Account, E-Wallet, atau COD khusus Makan Disini.
              </p>
            </div>
            <Leaf
              className="w-24 h-24 text-white/10 absolute -right-3 -bottom-3 pointer-events-none"
              strokeWidth={1.5}
            />
          </section>

          {/* Horizontal Category Filter Tabs */}
          <nav
            className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar py-0.5"
            aria-label="Filter Kategori Menu"
          >
            {categoryTabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeCategory === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveCategory(tab.id)}
                  className={`min-h-[40px] px-3 sm:px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 border transition-all cursor-pointer ${
                    active
                      ? 'bg-[#16A34A] border-[#16A34A] text-white shadow-xs'
                      : 'bg-white border-gray-200 text-[#1F2937] hover:bg-gray-50'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          {/* SECTION A: Menu Paketan */}
          {(activeCategory === 'all' || activeCategory === 'paket') && (
            <section className="space-y-2.5" aria-labelledby="heading-paket">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="heading-paket" className="text-base sm:text-lg font-extrabold text-[#166534]">
                  Menu Paketan Lengkap
                </h2>
                <p className="text-xs text-[#4B5563]">
                  Sudah termasuk Nasi, Lauk, Jukut Goreng, Sambal &amp; Minum
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5 sm:gap-3">
                {paketItems.map((item) => {
                  const qtyInCart = getMenuTotalQty(item.id);
                  return (
                    <article
                      key={item.id}
                      className={`bg-white rounded-2xl border border-gray-200/90 p-2.5 sm:p-3 shadow-xs flex gap-3 items-center transition-all ${
                        item.inStock ? 'hover:border-[#16A34A]/50' : 'opacity-65'
                      }`}
                    >
                      <div className="w-18 h-18 sm:w-20 sm:h-20 rounded-xl overflow-hidden shrink-0 bg-[#F0FDF4]">
                        <MenuImage
                          src={item.imageUrl}
                          alt={item.name}
                          category={item.category}
                          itemId={item.id}
                          className="w-full h-full"
                        />
                      </div>

                      <div className="flex-1 min-w-0 flex flex-col justify-between min-h-[76px]">
                        <div>
                          {item.badge && (
                            <span className="block text-[10px] font-bold text-[#16A34A]">
                              {item.badge}
                            </span>
                          )}
                          <h3 className="text-sm font-bold text-[#1F2937] truncate">
                            {item.name}
                          </h3>
                          <p className="text-[11px] text-[#4B5563] line-clamp-2 mt-0.5 leading-snug">
                            {item.description}
                          </p>
                        </div>

                        <div className="flex items-center justify-between gap-2 mt-2">
                          <span className="text-xs sm:text-sm font-extrabold text-[#166534] tabular-nums">
                            {formatRupiah(item.price)}
                          </span>

                          {!item.inStock ? (
                            <span className="text-xs font-bold text-[#DC2626] px-2 py-1 rounded-lg bg-red-50">
                              Habis
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleItemAction(item)}
                              className={`min-h-[36px] px-3 py-1 rounded-xl text-xs font-bold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                                qtyInCart > 0
                                  ? 'bg-[#DCFCE7] text-[#166534] hover:bg-[#BBF7D0]'
                                  : 'bg-[#16A34A] text-white hover:bg-[#15803D]'
                              }`}
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>{qtyInCart > 0 ? `Tambah (${qtyInCart})` : 'Pilih'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* SECTION B: Makanan Satuan */}
          {(activeCategory === 'all' || activeCategory === 'satuan') && (
            <section className="space-y-2.5" aria-labelledby="heading-satuan">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="heading-satuan" className="text-base sm:text-lg font-extrabold text-[#166534]">
                  Makanan Satuan (Lauk Saja)
                </h2>
                <p className="text-xs text-[#4B5563]">
                  Pilihan lauk satuan tanpa nasi, cocok untuk nambah lauk favorit
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-2.5">
                {satuanItems.map((item) => {
                  const needsModal = item.hasPortionOption || item.hasSambalOption;
                  const simpleCartItem = !needsModal ? getSimpleItemQty(item.id) : undefined;
                  const qtyTotal = getMenuTotalQty(item.id);

                  return (
                    <article
                      key={item.id}
                      className={`bg-white rounded-2xl border border-gray-200/90 p-2.5 shadow-xs flex flex-col justify-between ${
                        !item.inStock ? 'opacity-65' : ''
                      }`}
                    >
                      <div>
                        <div className="w-full h-20 rounded-xl overflow-hidden bg-[#F0FDF4] mb-2">
                          <MenuImage
                            src={item.imageUrl}
                            alt={item.name}
                            category={item.category}
                            itemId={item.id}
                            className="w-full h-full"
                          />
                        </div>
                        <h3 className="text-xs sm:text-sm font-bold text-[#1F2937] truncate">{item.name}</h3>
                        <p className="text-[11px] text-[#4B5563] line-clamp-2 mt-0.5 leading-snug">
                          {item.description}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-1.5 mt-2 pt-1">
                        <span className="text-xs sm:text-sm font-extrabold text-[#166534] tabular-nums">
                          {formatRupiah(item.price)}
                        </span>

                        {!item.inStock ? (
                          <span className="text-xs font-bold text-[#DC2626]">Habis</span>
                        ) : simpleCartItem ? (
                          <div className="flex items-center bg-[#F3F4F6] rounded-lg p-0.5">
                            <button
                              type="button"
                              aria-label={`Kurangi ${item.name}`}
                              onClick={() => onUpdateCartQty(simpleCartItem.cartKey, -1)}
                              className="w-7 h-7 rounded-md bg-white text-[#1F2937] flex items-center justify-center cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="px-1.5 text-xs font-extrabold tabular-nums">
                              {simpleCartItem.quantity}
                            </span>
                            <button
                              type="button"
                              aria-label={`Tambah ${item.name}`}
                              onClick={() => onUpdateCartQty(simpleCartItem.cartKey, 1)}
                              className="w-7 h-7 rounded-md bg-[#16A34A] text-white flex items-center justify-center cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            aria-label={`Tambah ${item.name}`}
                            onClick={() => handleItemAction(item)}
                            className={`min-h-[34px] min-w-[34px] px-2 rounded-xl flex items-center justify-center gap-1 text-xs font-bold transition-colors cursor-pointer ${
                              qtyTotal > 0
                                ? 'bg-[#DCFCE7] text-[#166534]'
                                : 'bg-[#16A34A] text-white hover:bg-[#15803D]'
                            }`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                            {qtyTotal > 0 && <span className="tabular-nums">{qtyTotal}</span>}
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* SECTION C: Menu Tambahan */}
          {(activeCategory === 'all' || activeCategory === 'tambahan') && (
            <section className="space-y-2.5" aria-labelledby="heading-tambahan">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="heading-tambahan" className="text-base sm:text-lg font-extrabold text-[#166534]">
                  Menu Tambahan &amp; Jukut Spesial
                </h2>
                <p className="text-xs text-[#4B5563]">
                  Sate gurih, jukut kangkung goreng renyah, nasi putih, dan extra sambal
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
                {tambahanItems.map((item) => {
                  const needsModal = item.hasSambalOption;
                  const simpleCartItem = !needsModal ? getSimpleItemQty(item.id) : undefined;
                  const qtyTotal = getMenuTotalQty(item.id);

                  return (
                    <div
                      key={item.id}
                      className={`bg-white rounded-2xl border border-gray-200/90 p-2.5 flex items-center justify-between gap-2.5 shadow-xs ${
                        !item.inStock ? 'opacity-65' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-14 h-14 rounded-xl overflow-hidden shrink-0 bg-[#F0FDF4]">
                          <MenuImage
                            src={item.imageUrl}
                            alt={item.name}
                            category={item.category}
                            itemId={item.id}
                            className="w-full h-full"
                          />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-xs sm:text-sm font-bold text-[#1F2937] truncate">{item.name}</h3>
                          <p className="text-[11px] text-[#4B5563] line-clamp-1">{item.description}</p>
                          <span className="text-xs font-extrabold text-[#166534] tabular-nums">
                            {formatRupiah(item.price)}
                          </span>
                        </div>
                      </div>

                      <div className="shrink-0">
                        {!item.inStock ? (
                          <span className="text-xs font-bold text-[#DC2626]">Habis</span>
                        ) : simpleCartItem ? (
                          <div className="flex items-center bg-[#F3F4F6] rounded-lg p-0.5">
                            <button
                              type="button"
                              aria-label={`Kurangi ${item.name}`}
                              onClick={() => onUpdateCartQty(simpleCartItem.cartKey, -1)}
                              className="w-7 h-7 rounded-md bg-white text-[#1F2937] flex items-center justify-center cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="px-1.5 text-xs font-extrabold tabular-nums">
                              {simpleCartItem.quantity}
                            </span>
                            <button
                              type="button"
                              aria-label={`Tambah ${item.name}`}
                              onClick={() => onUpdateCartQty(simpleCartItem.cartKey, 1)}
                              className="w-7 h-7 rounded-md bg-[#16A34A] text-white flex items-center justify-center cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            aria-label={`Tambah ${item.name}`}
                            onClick={() => handleItemAction(item)}
                            className={`min-h-[36px] min-w-[36px] px-2.5 rounded-xl flex items-center justify-center gap-1 text-xs font-bold cursor-pointer ${
                              qtyTotal > 0
                                ? 'bg-[#DCFCE7] text-[#166534]'
                                : 'bg-[#F0FDF4] text-[#166534] hover:bg-[#DCFCE7]'
                            }`}
                          >
                            <Plus className="w-4 h-4" />
                            {qtyTotal > 0 && <span className="tabular-nums">{qtyTotal}</span>}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* SECTION D: Minuman */}
          {(activeCategory === 'all' || activeCategory === 'minuman') && (
            <section className="space-y-2.5" aria-labelledby="heading-minuman">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="heading-minuman" className="text-base sm:text-lg font-extrabold text-[#166534]">
                  Minuman Segar
                </h2>
                <p className="text-xs text-[#4B5563]">
                  Tersedia pilihan dingin atau hangat untuk menemani santapan Anda
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
                {minumanItems.map((item) => {
                  const needsModal = item.hasPortionOption;
                  const simpleCartItem = !needsModal ? getSimpleItemQty(item.id) : undefined;
                  const qtyTotal = getMenuTotalQty(item.id);

                  return (
                    <div
                      key={item.id}
                      className={`bg-white rounded-2xl border border-gray-200/90 p-2.5 flex items-center justify-between gap-2.5 shadow-xs ${
                        !item.inStock ? 'opacity-65' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-14 h-14 rounded-xl overflow-hidden shrink-0 bg-[#ECFDF5]">
                          <MenuImage
                            src={item.imageUrl}
                            alt={item.name}
                            category={item.category}
                            itemId={item.id}
                            className="w-full h-full"
                          />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-xs sm:text-sm font-bold text-[#1F2937] truncate">{item.name}</h3>
                          <p className="text-[11px] text-[#4B5563] line-clamp-1">{item.description}</p>
                          <span className="text-xs font-extrabold text-[#166534] tabular-nums">
                            {formatRupiah(item.price)}
                          </span>
                        </div>
                      </div>

                      <div className="shrink-0">
                        {!item.inStock ? (
                          <span className="text-xs font-bold text-[#DC2626]">Habis</span>
                        ) : simpleCartItem ? (
                          <div className="flex items-center bg-[#F3F4F6] rounded-lg p-0.5">
                            <button
                              type="button"
                              aria-label={`Kurangi ${item.name}`}
                              onClick={() => onUpdateCartQty(simpleCartItem.cartKey, -1)}
                              className="w-7 h-7 rounded-md bg-white text-[#1F2937] flex items-center justify-center cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="px-1.5 text-xs font-extrabold tabular-nums">
                              {simpleCartItem.quantity}
                            </span>
                            <button
                              type="button"
                              aria-label={`Tambah ${item.name}`}
                              onClick={() => onUpdateCartQty(simpleCartItem.cartKey, 1)}
                              className="w-7 h-7 rounded-md bg-[#16A34A] text-white flex items-center justify-center cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            aria-label={`Tambah ${item.name}`}
                            onClick={() => handleItemAction(item)}
                            className={`min-h-[36px] min-w-[36px] px-2.5 rounded-xl flex items-center justify-center gap-1 text-xs font-bold cursor-pointer ${
                              qtyTotal > 0
                                ? 'bg-[#DCFCE7] text-[#166534]'
                                : 'bg-[#F0FDF4] text-[#166534] hover:bg-[#DCFCE7]'
                            }`}
                          >
                            <Plus className="w-4 h-4" />
                            {qtyTotal > 0 && <span className="tabular-nums">{qtyTotal}</span>}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>

        {/* Right 3 Columns (Desktop Persistent Cart Sidebar) */}
        <aside className="hidden lg:block lg:col-span-3 sticky top-18">
          <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between border-b border-gray-100 pb-2.5 gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-extrabold text-[#166534]">Keranjang Pesanan</h2>
                <p className="text-[11px] text-[#4B5563] truncate">
                  {orderType} · {selectedOutlet?.name}
                </p>
              </div>
              <span className="text-xs font-bold text-[#166534] bg-[#DCFCE7] px-2 py-0.5 rounded-full tabular-nums shrink-0">
                {totalItemsCount} Item
              </span>
            </div>

            {cart.length === 0 ? (
              <div className="py-8 text-center space-y-1.5">
                <ShoppingBag className="w-9 h-9 text-gray-300 mx-auto" />
                <p className="text-xs font-semibold text-[#4B5563]">Keranjang masih kosong</p>
                <p className="text-[11px] text-gray-400">
                  Pilih menu di sebelah kiri untuk mulai memesan.
                </p>
              </div>
            ) : (
              <>
                <div className="max-h-[42vh] overflow-y-auto space-y-2.5 pr-1">
                  {cart.map((item) => (
                    <div
                      key={item.cartKey}
                      className="pb-2.5 border-b border-gray-100 last:border-b-0 last:pb-0 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-xs font-bold text-[#1F2937] leading-snug">
                            {item.name}
                          </h3>
                          <p className="text-[11px] text-[#4B5563]">
                            {[
                              item.portion,
                              item.sambal,
                              item.drinkName,
                              item.resolvedToppings.map((t) => `+${t.name}`).join(', '),
                            ]
                              .filter(Boolean)
                              .join(' · ') || 'Menu standar'}
                          </p>
                          {item.notes && (
                            <p className="text-[11px] text-[#166534] italic mt-0.5">
                              Catatan: {item.notes}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          aria-label={`Hapus ${item.name}`}
                          onClick={() => onRemoveCartItem(item.cartKey)}
                          className="text-gray-400 hover:text-[#DC2626] p-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center justify-between">
                        <div className="flex items-center bg-[#F3F4F6] rounded-lg p-0.5">
                          <button
                            type="button"
                            aria-label="Kurangi"
                            onClick={() => onUpdateCartQty(item.cartKey, -1)}
                            className="w-6 h-6 rounded-md bg-white text-[#1F2937] flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="px-2 text-xs font-extrabold tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            aria-label="Tambah"
                            onClick={() => onUpdateCartQty(item.cartKey, 1)}
                            className="w-6 h-6 rounded-md bg-[#16A34A] text-white flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                        <span className="text-xs font-extrabold text-[#166534] tabular-nums">
                          {formatRupiah(item.unitPrice * item.quantity)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="pt-2.5 border-t border-gray-100 space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-[#4B5563]">
                    <span>Subtotal Menu</span>
                    <span className="font-semibold text-[#1F2937] tabular-nums">
                      {formatRupiah(subtotalPrice)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs text-[#4B5563]">
                    <span>
                      {orderType === 'Bungkus'
                        ? 'Biaya Layanan (5%)'
                        : 'Biaya Layanan'}
                    </span>
                    <span
                      className={`font-bold tabular-nums ${
                        serviceFee > 0 ? 'text-[#1F2937]' : 'text-[#16A34A]'
                      }`}
                    >
                      {serviceFee > 0 ? formatRupiah(serviceFee) : 'GRATIS'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-sm pt-1.5 border-t border-gray-100">
                    <span className="font-bold text-[#1F2937]">Total</span>
                    <span className="text-base font-extrabold text-[#166534] tabular-nums">
                      {formatRupiah(totalCartPrice)}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={selectedOutlet ? !selectedOutlet.isOpen : false}
                    onClick={onProceedCheckout}
                    className="w-full h-11 rounded-xl bg-[#16A34A] hover:bg-[#15803D] disabled:bg-gray-300 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-sm transition-colors cursor-pointer mt-2"
                  >
                    <span>Lanjut Checkout</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </>
            )}
          </div>
        </aside>
      </div>

      {/* Mobile Floating Bottom Cart Bar */}
      {cart.length > 0 && (
        <div className="lg:hidden fixed bottom-16 left-0 right-0 z-30 px-4 pb-2 pointer-events-none">
          <div className="max-w-lg mx-auto pointer-events-auto">
            <button
              type="button"
              disabled={selectedOutlet ? !selectedOutlet.isOpen : false}
              onClick={onProceedCheckout}
              className="w-full h-14 px-4 rounded-2xl bg-[#166534] hover:bg-[#14532D] disabled:bg-gray-400 text-white shadow-lg flex items-center justify-between gap-3 cursor-pointer transition-transform active:scale-[0.99]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#16A34A] flex items-center justify-center shrink-0">
                  <ShoppingBag className="w-4 h-4 text-white" />
                </div>
                <div className="text-left min-w-0">
                  <div className="text-xs text-[#DCFCE7] font-medium truncate">
                    {totalItemsCount} Item · {orderType}
                    {serviceFee > 0 ? ' (+5%)' : ''}
                  </div>
                  <div className="text-base font-extrabold tabular-nums leading-tight">
                    {formatRupiah(totalCartPrice)}
                  </div>
                </div>
              </div>

              <div className="px-3.5 py-2 rounded-xl bg-[#DCFCE7] text-[#166534] text-xs font-extrabold flex items-center gap-1 shrink-0">
                <span>Checkout</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </div>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
