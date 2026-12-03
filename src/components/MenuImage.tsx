import { useState } from 'react';
import { Coffee, Drumstick, Egg, Fish, Flame, Leaf, Soup, UtensilsCrossed } from 'lucide-react';
import type { MenuCategory } from '../shared/types';

interface MenuImageProps {
  src?: string;
  alt: string;
  category: MenuCategory;
  itemId: string;
  className?: string;
}

function getFallbackVisual(category: MenuCategory, itemId: string) {
  if (itemId.includes('lele') || itemId.includes('nila')) {
    return {
      bg: 'from-[#ECFDF5] to-[#DCFCE7]',
      icon: Fish,
      tint: 'text-[#166534]',
    };
  }
  if (itemId.includes('telur')) {
    return {
      bg: 'from-[#FEFCE8] to-[#DCFCE7]',
      icon: Egg,
      tint: 'text-[#15803D]',
    };
  }
  if (itemId.includes('sambal')) {
    return {
      bg: 'from-[#FEF2F2] to-[#FEE2E2]',
      icon: Flame,
      tint: 'text-[#DC2626]',
    };
  }
  if (itemId.includes('jukut') || itemId.includes('kol') || itemId.includes('pete') || itemId.includes('terong')) {
    return {
      bg: 'from-[#DCFCE7] to-[#BBF7D0]',
      icon: Leaf,
      tint: 'text-[#166534]',
    };
  }
  if (itemId.includes('nasi')) {
    return {
      bg: 'from-[#F9FAFB] to-[#E5E7EB]',
      icon: Soup,
      tint: 'text-[#166534]',
    };
  }
  if (category === 'minuman') {
    return {
      bg: 'from-[#ECFDF5] to-[#D1FAE5]',
      icon: Coffee,
      tint: 'text-[#166534]',
    };
  }
  if (category === 'paket' || category === 'satuan') {
    return {
      bg: 'from-[#F0FDF4] to-[#DCFCE7]',
      icon: Drumstick,
      tint: 'text-[#166534]',
    };
  }
  return {
    bg: 'from-[#F0FDF4] to-[#DCFCE7]',
    icon: UtensilsCrossed,
    tint: 'text-[#166534]',
  };
}

export function BrandLogo({ className = 'w-9 h-9' }: { className?: string }) {
  return (
    <div
      className={`${className} rounded-xl bg-[#16A34A] text-white flex items-center justify-center shadow-sm shrink-0`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 36 36" className="w-6 h-6" fill="none">
        <path
          d="M18 6C12.5 8.5 8.5 14 8.5 20.5C8.5 25.5 12.6 29.5 18 29.5C23.4 29.5 27.5 25.5 27.5 20.5C27.5 14 23.5 8.5 18 6Z"
          fill="#DCFCE7"
        />
        <path
          d="M18 9.5V26.5M18 16L23 12.5M18 20.5L13 17"
          stroke="#166534"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

export function MenuImage({ src, alt, category, itemId, className = '' }: MenuImageProps) {
  const [hasError, setHasError] = useState(false);
  const fallback = getFallbackVisual(category, itemId);
  const Icon = fallback.icon;

  const resolvedSrc = src && src.startsWith('/src/assets/') ? src.slice(1) : src;

  if (!resolvedSrc || hasError) {
    return (
      <div
        className={`bg-gradient-to-br ${fallback.bg} flex items-center justify-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <Icon className={`w-8 h-8 ${fallback.tint} opacity-80`} strokeWidth={1.75} />
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={`object-cover ${className}`}
      loading="lazy"
    />
  );
}
