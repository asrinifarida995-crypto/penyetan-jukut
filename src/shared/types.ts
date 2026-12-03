export type MenuCategory = 'paket' | 'satuan' | 'tambahan' | 'minuman';

export type OrderType = 'Makan Disini' | 'Bungkus';

export type KitchenStatus = 'Baru' | 'Diproses' | 'Siap Diambil' | 'Selesai';

export type PaymentCategory = 'QRIS' | 'VA' | 'EWALLET' | 'COD';

export type PaymentStatus = 'PENDING' | 'PAID' | 'COD_UNPAID' | 'EXPIRED' | 'FAILED';

export const VA_BANKS = ['BCA', 'BNI', 'BRI', 'Mandiri', 'Permata'] as const;

export const EWALLET_CHANNELS = ['GoPay', 'ShopeePay', 'DANA', 'OVO'] as const;

export const SAMBAL_OPTIONS = ['Sambal Bawang', 'Sambal Trasi'] as const;

export const PACKAGE_FREE_DRINKS = [
  'Esteh Manis',
  'Teh Anget',
  'Air Es',
  'Air Hangat',
] as const;

export const PACKAGE_UPGRADE_DRINKS = [
  'Es Jeruk',
  'Jeruk Hangat',
  'Es Good Day',
  'Good Day Panas',
] as const;

export const PACKAGE_DRINK_UPGRADE_FEE = 3000;

export interface Outlet {
  id: string;
  name: string;
  address: string;
  isOpen: boolean;
  openHours: string;
  estimateMinutes: string;
}

export interface MenuItem {
  id: string;
  name: string;
  category: MenuCategory;
  price: number;
  description: string;
  imageUrl?: string;
  badge?: string | null;
  inStock: boolean;
  isActive: boolean;
  hasPortionOption: boolean;
  portionLabel?: string | null;
  portionOptions?: string[] | null;
  hasSambalOption: boolean;
  hasDrinkOption: boolean;
}

export interface CustomerUser {
  id: string;
  email: string;
  createdAt?: string;
}

export interface ExtraToppingItem {
  menuId: string;
  name: string;
  price: number;
}

export interface CartItem {
  cartKey: string;
  menuId: string;
  name: string;
  category: MenuCategory;
  quantity: number;
  basePrice: number;
  drinkUpgradeFee: number;
  unitPrice: number;
  imageUrl?: string;
  portion?: string;
  sambal?: string;
  drinkName?: string;
  extraToppings?: string[];
  resolvedToppings: ExtraToppingItem[];
  notes?: string;
}

export interface OrderItemRecord {
  menuId: string;
  name: string;
  category: MenuCategory;
  quantity: number;
  portion?: string;
  sambal?: string;
  drinkName?: string;
  drinkUpgradeFee: number;
  extraToppings: ExtraToppingItem[];
  notes?: string;
  unitPrice: number;
  lineTotal: number;
}

export interface PaymentDetails {
  category: PaymentCategory;
  channel: string;
  status: PaymentStatus;
  mode: 'sandbox' | 'midtrans';
  gatewayReference?: string;
  vaNumber?: string;
  qrString?: string;
  deeplinkUrl?: string;
  expiresAt: string;
  paidAt?: string;
}

export interface OrderRecord {
  id: string;
  orderCode: string;
  accessToken: string;
  queueNumber: number;
  outletId: string;
  outletName: string;
  outletAddress: string;
  orderType: OrderType;
  customerUserId?: string | null;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  subtotal: number;
  serviceFee: number;
  totalAmount: number;
  kitchenStatus: KitchenStatus;
  items: OrderItemRecord[];
  payment: PaymentDetails;
  createdAt: string;
  updatedAt: string;
}

export interface PublicOrderView extends OrderRecord {
  waSellerNumber?: string;
}

export interface DailySalesSummary {
  date: string;
  totalRevenue: number;
  paidOrdersCount: number;
  pendingOrdersCount: number;
  byOutlet: Array<{
    outletId: string;
    outletName: string;
    ordersCount: number;
    revenue: number;
  }>;
  topItems: Array<{
    name: string;
    quantity: number;
    revenue: number;
  }>;
}
