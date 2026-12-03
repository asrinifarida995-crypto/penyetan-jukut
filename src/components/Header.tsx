import { LogOut, ShoppingBag, User } from 'lucide-react';
import type { CustomerUser } from '../shared/types';
import { BrandLogo } from './MenuImage';

export type AppView = 'menu' | 'checkout' | 'waiting' | 'success' | 'orders' | 'help' | 'admin';

interface HeaderProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  cartCount: number;
  onOpenCart: () => void;
  user: CustomerUser | null;
  onOpenAuth: () => void;
  onLogout: () => void;
}

export function Header({
  currentView,
  onNavigate,
  cartCount,
  onOpenCart,
  user,
  onOpenAuth,
  onLogout,
}: HeaderProps) {
  const navItems: Array<{ id: AppView; label: string }> = [
    { id: 'menu', label: 'Menu' },
    { id: 'orders', label: 'Pesanan Saya' },
    { id: 'help', label: 'Bantuan' },
    { id: 'admin', label: 'Admin' },
  ];

  const isNavActive = (id: AppView) => {
    if (id === 'menu') {
      return currentView === 'menu' || currentView === 'checkout';
    }
    if (id === 'orders') {
      return currentView === 'orders' || currentView === 'waiting' || currentView === 'success';
    }
    return currentView === id;
  };

  return (
    <header className="sticky top-0 z-40 w-full bg-white/95 backdrop-blur-md border-b border-gray-200/80 print:hidden">
      <div className="max-w-7xl mx-auto px-3 sm:px-5 lg:px-6 h-14 flex items-center justify-between gap-3 lg:gap-6">
        {/* Zone 1: Brand wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('menu')}
          className="flex items-center gap-2 text-left whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#16A34A] rounded-lg cursor-pointer"
        >
          <BrandLogo className="w-8 h-8" />
          <span className="text-base sm:text-lg font-extrabold tracking-tight text-[#166534] whitespace-nowrap">
            Penyetan Jukut
          </span>
        </button>

        {/* Zone 2: Clean single-line navigation links */}
        <nav className="hidden md:flex items-center gap-5" aria-label="Navigasi Utama">
          {navItems.map((item) => {
            const active = isNavActive(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`text-sm font-semibold whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'text-[#16A34A] border-[#16A34A]'
                    : 'text-[#4B5563] border-transparent hover:text-[#166534]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Account + Cart Action */}
        <div className="flex items-center gap-2 shrink-0 min-w-0">
          {user ? (
            <div className="flex items-center gap-1.5 bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl px-2.5 py-1">
              <User className="w-3.5 h-3.5 text-[#166534] shrink-0" />
              <span className="text-xs font-bold text-[#166534] max-w-[96px] sm:max-w-[140px] truncate">
                {user.email}
              </span>
              <button
                type="button"
                onClick={onLogout}
                aria-label="Keluar akun"
                title="Keluar akun"
                className="p-1 text-[#166534] hover:text-[#DC2626] cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="min-h-[40px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#F0FDF4] hover:bg-[#DCFCE7] border border-[#BBF7D0] text-[#166534] text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <User className="w-3.5 h-3.5" />
              <span>Masuk</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenCart}
            className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 shadow-xs cursor-pointer"
          >
            <ShoppingBag className="w-4 h-4" />
            <span className="hidden sm:inline">Keranjang</span>
            {cartCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#166534] text-xs font-extrabold tabular-nums leading-none">
                {cartCount}
              </span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
