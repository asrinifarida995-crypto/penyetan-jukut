import { useEffect, useState } from 'react';
import { Check, Flame, Leaf, Minus, Plus, ShoppingBag, Utensils, X } from 'lucide-react';
import {
  PACKAGE_DRINK_UPGRADE_FEE,
  PACKAGE_FREE_DRINKS,
  PACKAGE_UPGRADE_DRINKS,
  SAMBAL_OPTIONS,
  type CartItem,
  type MenuItem,
} from '../shared/types';
import { formatRupiah } from '../utils/format';
import { MenuImage } from './MenuImage';

interface CustomizationModalProps {
  item: MenuItem | null;
  tambahanItems: MenuItem[];
  onClose: () => void;
  onAddToCart: (cartItem: CartItem) => void;
}

export function CustomizationModal({
  item,
  tambahanItems,
  onClose,
  onAddToCart,
}: CustomizationModalProps) {
  const [portion, setPortion] = useState<string>('');
  const [sambal, setSambal] = useState<string>(SAMBAL_OPTIONS[0]);
  const [drinkName, setDrinkName] = useState<string>(PACKAGE_FREE_DRINKS[0]);
  const [selectedToppings, setSelectedToppings] = useState<string[]>([]);
  const [notes, setNotes] = useState<string>('');
  const [quantity, setQuantity] = useState<number>(1);

  useEffect(() => {
    if (!item) return;
    setPortion(item.portionOptions && item.portionOptions.length > 0 ? item.portionOptions[0] : '');
    setSambal(SAMBAL_OPTIONS[0]);
    setDrinkName(PACKAGE_FREE_DRINKS[0]);
    setSelectedToppings([]);
    setNotes('');
    setQuantity(1);
  }, [item]);

  useEffect(() => {
    if (!item) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [item, onClose]);

  if (!item) return null;

  const isUpgradeDrink =
    item.hasDrinkOption && (PACKAGE_UPGRADE_DRINKS as readonly string[]).includes(drinkName);
  const drinkUpgradeFee = isUpgradeDrink ? PACKAGE_DRINK_UPGRADE_FEE : 0;

  const availableToppings =
    item.category === 'paket'
      ? tambahanItems.filter((t) => t.isActive && t.inStock && t.id !== 'tambahan-nasi')
      : [];

  const resolvedToppings = selectedToppings
    .map((id) => availableToppings.find((t) => t.id === id))
    .filter((t): t is MenuItem => Boolean(t))
    .map((t) => ({ menuId: t.id, name: t.name, price: t.price }));

  const toppingsTotal = resolvedToppings.reduce((sum, t) => sum + t.price, 0);
  const unitPrice = item.price + drinkUpgradeFee + toppingsTotal;
  const subtotal = unitPrice * quantity;

  const toggleTopping = (id: string) => {
    setSelectedToppings((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleConfirm = () => {
    const cleanNotes = notes.trim();
    const sortedToppings = [...selectedToppings].sort();
    const cartKey = [
      item.id,
      portion || '-',
      item.hasSambalOption ? sambal : '-',
      item.hasDrinkOption ? drinkName : '-',
      sortedToppings.join(',') || '-',
      cleanNotes,
    ].join('|');

    onAddToCart({
      cartKey,
      menuId: item.id,
      name: item.name,
      category: item.category,
      quantity,
      basePrice: item.price,
      drinkUpgradeFee,
      unitPrice,
      imageUrl: item.imageUrl,
      portion: item.hasPortionOption ? portion : undefined,
      sambal: item.hasSambalOption ? sambal : undefined,
      drinkName: item.hasDrinkOption ? drinkName : undefined,
      extraToppings: sortedToppings,
      resolvedToppings,
      notes: cleanNotes || undefined,
    });
    onClose();
  };

  let stepNumber = 1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="custom-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white w-full sm:max-w-lg max-h-[92vh] rounded-t-3xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Top Hero Image */}
        <div className="relative h-48 sm:h-52 w-full shrink-0 bg-[#F0FDF4]">
          <MenuImage
            src={item.imageUrl}
            alt={item.name}
            category={item.category}
            itemId={item.id}
            className="w-full h-full"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-black/25 pointer-events-none" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup kustomisasi"
            className="absolute top-3.5 right-3.5 w-11 h-11 rounded-full bg-white/95 text-[#1F2937] flex items-center justify-center shadow-md hover:bg-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="absolute bottom-3.5 left-4 right-4 flex items-end justify-between gap-2 text-white">
            <div className="min-w-0">
              {item.badge && (
                <span className="inline-block text-xs font-bold text-[#DCFCE7] mb-0.5">
                  {item.badge}
                </span>
              )}
              <h2 id="custom-modal-title" className="text-xl font-extrabold leading-tight truncate">
                {item.name}
              </h2>
            </div>
            <span className="text-lg font-extrabold tabular-nums shrink-0 bg-[#16A34A] px-3 py-1 rounded-lg shadow-sm">
              {formatRupiah(item.price)}
            </span>
          </div>
        </div>

        {/* Scrollable Modifier Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-6">
          <p className="text-sm text-[#4B5563] leading-relaxed">{item.description}</p>

          {item.category === 'paket' && (
            <div className="flex items-center gap-4 text-xs font-semibold text-[#166534] bg-[#F0FDF4] px-3.5 py-2.5 rounded-xl">
              <span className="inline-flex items-center gap-1.5">
                <Utensils className="w-3.5 h-3.5 text-[#16A34A]" /> Nasi Pulen
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5">
                <Leaf className="w-3.5 h-3.5 text-[#16A34A]" /> Jukut Renyah
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5 text-[#DC2626]" /> Sambal Dadak
              </span>
            </div>
          )}

          {/* Section: Pilihan Potongan / Olahan */}
          {item.hasPortionOption && item.portionOptions && item.portionOptions.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#1F2937]">
                  {stepNumber++}. {item.portionLabel || 'Pilihan Porsi'}
                </h3>
                <span className="text-xs font-bold text-[#166534]">Wajib · Pilih 1</span>
              </div>
              <div className="space-y-2">
                {item.portionOptions.map((opt) => {
                  const selected = portion === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setPortion(opt)}
                      className={`w-full min-h-[48px] px-4 py-3 rounded-xl border text-left flex items-center justify-between transition-all cursor-pointer ${
                        selected
                          ? 'bg-[#DCFCE7] border-[#16A34A] text-[#166534]'
                          : 'bg-[#F9FAFB] border-gray-200 text-[#1F2937] hover:bg-gray-100'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${
                            selected ? 'border-[#16A34A] bg-[#16A34A]' : 'border-gray-300 bg-white'
                          }`}
                        >
                          {selected && <span className="w-2 h-2 rounded-full bg-white" />}
                        </span>
                        <span className="text-sm font-bold">{opt}</span>
                      </div>
                      <span className="text-xs font-semibold text-[#166534]">
                        {selected ? 'Terpilih' : '+Rp 0'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Section: Pilihan Sambal */}
          {item.hasSambalOption && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#1F2937]">
                  {stepNumber++}. Pilihan Sambal Ulek Dadak
                </h3>
                <span className="text-xs font-bold text-[#166534]">Wajib · Pilih 1</span>
              </div>
              <div className="space-y-2">
                {SAMBAL_OPTIONS.map((opt) => {
                  const selected = sambal === opt;
                  const sub =
                    opt === 'Sambal Bawang'
                      ? 'Pedas nendang, aroma bawang putih & minyak panas'
                      : 'Aromatik sedang, terasi bakar khas nusantara';
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setSambal(opt)}
                      className={`w-full min-h-[52px] px-4 py-3 rounded-xl border text-left flex items-center justify-between transition-all cursor-pointer ${
                        selected
                          ? 'bg-[#DCFCE7] border-[#16A34A] text-[#166534]'
                          : 'bg-[#F9FAFB] border-gray-200 text-[#1F2937] hover:bg-gray-100'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                            selected ? 'border-[#16A34A] bg-[#16A34A]' : 'border-gray-300 bg-white'
                          }`}
                        >
                          {selected && <span className="w-2 h-2 rounded-full bg-white" />}
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-bold">{opt}</div>
                          <div className="text-xs text-[#4B5563]">{sub}</div>
                        </div>
                      </div>
                      <span className="text-xs font-semibold shrink-0 ml-2">
                        {selected ? 'Terpilih' : '+Rp 0'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Section: Pilihan Minuman Paket (Free vs Upgrade +Rp 3.000) */}
          {item.hasDrinkOption && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#1F2937]">
                  {stepNumber++}. Pilihan Minuman Paket
                </h3>
                <span className="text-xs font-bold text-[#166534]">Wajib · Pilih 1</span>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#4B5563]">Termasuk dalam Paket (Gratis)</p>
                <div className="grid grid-cols-2 gap-2">
                  {PACKAGE_FREE_DRINKS.map((drink) => {
                    const selected = drinkName === drink;
                    return (
                      <button
                        key={drink}
                        type="button"
                        onClick={() => setDrinkName(drink)}
                        className={`min-h-[44px] px-3 py-2.5 rounded-xl border text-left flex items-center justify-between transition-all cursor-pointer ${
                          selected
                            ? 'bg-[#DCFCE7] border-[#16A34A] text-[#166534]'
                            : 'bg-[#F9FAFB] border-gray-200 text-[#1F2937] hover:bg-gray-100'
                        }`}
                      >
                        <span className="text-xs font-bold truncate">{drink}</span>
                        <span className="text-[11px] font-semibold shrink-0 ml-1">Gratis</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <p className="text-xs font-semibold text-[#166534]">
                  Ganti Minuman Spesial (+Rp 3.000)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {PACKAGE_UPGRADE_DRINKS.map((drink) => {
                    const selected = drinkName === drink;
                    return (
                      <button
                        key={drink}
                        type="button"
                        onClick={() => setDrinkName(drink)}
                        className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between transition-all cursor-pointer ${
                          selected
                            ? 'bg-[#DCFCE7] border-[#16A34A] text-[#166534]'
                            : 'bg-[#F9FAFB] border-gray-200 text-[#1F2937] hover:bg-gray-100'
                        }`}
                      >
                        <span className="text-xs font-bold">{drink}</span>
                        <span className="text-xs font-extrabold text-[#16A34A] tabular-nums">
                          +Rp 3.000
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {/* Section: Ekstra Topping (Menu Tambahan) */}
          {availableToppings.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#1F2937]">
                  {stepNumber++}. Tambah Ekstra Lauk / Sayur
                </h3>
                <span className="text-xs text-[#6B7280]">Opsional</span>
              </div>
              <div className="space-y-2">
                {availableToppings.map((top) => {
                  const checked = selectedToppings.includes(top.id);
                  return (
                    <button
                      key={top.id}
                      type="button"
                      onClick={() => toggleTopping(top.id)}
                      className={`w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between transition-all cursor-pointer ${
                        checked
                          ? 'bg-[#DCFCE7] border-[#16A34A] text-[#166534]'
                          : 'bg-[#F9FAFB] border-gray-200 text-[#1F2937] hover:bg-gray-100'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                            checked
                              ? 'bg-[#16A34A] border-[#16A34A] text-white'
                              : 'bg-white border-gray-300'
                          }`}
                        >
                          {checked && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                        </span>
                        <span className="text-sm font-semibold truncate">{top.name}</span>
                      </div>
                      <span className="text-xs font-bold text-[#166534] tabular-nums shrink-0 ml-2">
                        +{formatRupiah(top.price)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Section: Catatan Khusus */}
          <section className="space-y-2">
            <label htmlFor="custom-notes-input" className="block text-sm font-bold text-[#1F2937]">
              {stepNumber}. Catatan untuk Dapur
            </label>
            <input
              id="custom-notes-input"
              type="text"
              maxLength={120}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: Sambal dipisah, ayam goreng garing"
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#F9FAFB] border border-gray-200 text-sm text-[#1F2937] placeholder:text-gray-400 focus:outline-none focus:border-[#16A34A] focus:bg-white"
            />
          </section>
        </div>

        {/* Sticky Bottom Action Bar */}
        <div className="border-t border-gray-200 bg-white px-5 py-3.5 pb-safe flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center bg-[#F3F4F6] rounded-xl p-1 gap-1.5">
              <button
                type="button"
                aria-label="Kurangi jumlah"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                className="w-10 h-10 rounded-lg bg-white text-[#1F2937] flex items-center justify-center shadow-xs hover:bg-gray-50 cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="w-8 text-center text-base font-extrabold tabular-nums text-[#1F2937]">
                {quantity}
              </span>
              <button
                type="button"
                aria-label="Tambah jumlah"
                onClick={() => setQuantity((q) => Math.min(50, q + 1))}
                className="w-10 h-10 rounded-lg bg-[#16A34A] text-white flex items-center justify-center shadow-xs hover:bg-[#15803D] cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
            <div className="text-right">
              <span className="block text-xs text-[#4B5563]">Subtotal Item</span>
              <span className="text-lg font-extrabold text-[#166534] tabular-nums">
                {formatRupiah(subtotal)}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleConfirm}
            className="w-full h-12 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] transition-all cursor-pointer"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Tambah ke Pesanan</span>
          </button>
        </div>
      </div>
    </div>
  );
}
