import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { inventoryStorage } from './inventoryStorage';
import { sellerFixtures } from '../api/seller';
export type RegistrationSection = 'personal' | 'business' | 'bank' | 'shop' | 'identity' | 'terms';
export type SellerRegistration = {
  profilePhoto?: string;
  fullName: string;
  email: string;
  businessName: string;
  bankName: string;
  accountHolder: string;
  shopName: string;
  shopAddress: string;
  identityDemo: boolean;
  acceptedTerms: boolean;
};
export type SellerProduct = {
  id: string;
  name: string;
  category: string;
  price: number;
  originalPrice?: number;
  discountPercent?: number;
  stock: number;
  images: string[];
  deliveryFee?: number;
  condition?: string;
  description?: string;
  archived?: boolean;
  location?: string;
  imageKeys?: string[];
  status?: string;
  listing_type?: string;
};
export type ProductDraft = {
  location?: string;
  name: string;
  category: string;
  price: string;
  stock: string;
  deliveryFee: string;
  condition: string;
  description: string;
  images: string[];
};
export type AuctionDraft = {
  productId: string;
  startingPrice: string;
  increment: string;
  startDate: string;
  endDate: string;
};
export type SellerAuction = {
  id: string;
  productId: string;
  startingPrice: number;
  increment: number;
  startsAt: number;
  endsAt: number;
    status?:string;
    name?:string;
    image?:string;
};
export const sampleMacBook: SellerProduct = {
  id: 'seller-macbook',
  name: 'MacBook Air M2',
  category: 'Electronics',
  price: 12500000,
  stock: 5,
  images: ['https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=600&auto=format&fit=crop']
};
export const newProductDraft = (): ProductDraft => ({
  name: '',
  category: '',
  price: '',
  stock: '',
  deliveryFee: '',
  condition: '',
  description: '',
  images: []
});
function localDateTime(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
export function newAuctionDraft(productId = sampleMacBook.id): AuctionDraft {
  const start = new Date(Date.now() + 3600000);
  start.setSeconds(0, 0);
  return {
    productId,
    startingPrice: '6000000',
    increment: '250000',
    startDate: localDateTime(start),
    endDate: localDateTime(new Date(start.getTime() + 86400000))
  };
}
export function normalizeSellerDate(value: string): string {
  // Mobile keyboards can insert a period after the date when entering a space.
  return value.trim().replace(/^(\d{4}-\d{2}-\d{2})(?:\.\s*|[Tt]|\s+)(\d{2}:\d{2})$/, '$1 $2');
}
export function parseSellerDate(value: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(normalizeSellerDate(value));
  if (!match) return NaN;
  const [, y, m, d, h, min] = match.map(Number);
  const date = new Date(y, m - 1, d, h, min);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d && date.getHours() === h && date.getMinutes() === min ? date.getTime() : NaN;
}
export function validateSellerProduct(draft: ProductDraft): string | null {
  if (!draft.name.trim()) return 'Enter a product name.';
  if (!draft.category.trim()) return 'Select a category.';
  if (!draft.condition.trim()) return 'Select a product condition.';
  if (!/^\d+$/.test(draft.price) || !Number.isSafeInteger(Number(draft.price)) || Number(draft.price) <= 0) return 'Enter a positive whole-number price.';
  if (!/^\d+$/.test(draft.stock) || !Number.isSafeInteger(Number(draft.stock)) || Number(draft.stock) <= 0) return 'Enter a positive whole-number stock quantity.';
  if (!/^\d+$/.test(draft.deliveryFee) || !Number.isSafeInteger(Number(draft.deliveryFee)) || Number(draft.deliveryFee) < 0) return 'Enter a whole-number delivery fee of 0 or more.';
  if (!draft.images.length) return 'Add at least one product image.';
  if (draft.images.some(uri => !/^(https:\/\/|file:\/\/|content:\/\/|blob:|data:image\/)/.test(uri))) return 'Select a valid product image.';
  return null;
}
export function validateSellerAuction(draft: AuctionDraft, products: SellerProduct[], now = Date.now(), immediate = false): string | null {
  if (!products.some(p => p.id === draft.productId && p.stock > 0 && !p.archived)) return 'Select a product with available stock.';
  if (!/^\d+$/.test(draft.startingPrice) || !Number.isSafeInteger(Number(draft.startingPrice)) || Number(draft.startingPrice) <= 0) return 'Enter a positive starting price.';
  if (!/^\d+$/.test(draft.increment) || !Number.isSafeInteger(Number(draft.increment)) || Number(draft.increment) <= 0) return 'Enter a positive minimum increment.';
  const start = parseSellerDate(draft.startDate),
    end = parseSellerDate(draft.endDate);
  if (!immediate && !Number.isFinite(start)) return 'Enter a valid start date, for example 2026-11-23 13:30.';
  if (!Number.isFinite(end)) return 'Enter a valid end date, for example 2026-11-30 13:54.';
  if (!immediate && start <= now) return 'Start date must be in the future.';
  if (immediate ? end <= now : end <= start) return immediate ? 'End date must be in the future.' : 'End date must be after the start date.';
  return null;
}
type SellerState = {
  inventoryOwner: string;
  inventoryCachedAt: number;
  registration: SellerRegistration;
  completed: RegistrationSection[];
  registered: boolean;
  products: SellerProduct[];
  productDraft: ProductDraft;
  auctionDraft: AuctionDraft;
  auctions: SellerAuction[];
  readNotices: string[];
  showReadNotices: boolean;
  markNoticeRead: (id: string) => void;
  setShowReadNotices: (value: boolean) => void;
  saveSection: (section: RegistrationSection, values: Partial<SellerRegistration>) => void;
  activateSellerAccount: (values: { fullName: string; email: string; businessName: string; profilePhoto?: string }) => void;
  finishRegistration: () => boolean;
  setProductDraft: (draft: ProductDraft) => void;
  saveProduct: () => string | null;
  updateProduct: (id: string, values: {
    price: number;
    stock: number;
  }) => string | null;
  setAuctionDraft: (draft: AuctionDraft) => void;
  createAuction: (now?: number) => string | null;
  reset: () => void;
};
const initial = () => ({
  inventoryOwner: '',
  inventoryCachedAt: 0,
  registration: {
    fullName: 'John Doe',
    email: 'john@example.com',
    businessName: 'John’s Store',
    bankName: 'Demo Bank',
    accountHolder: 'John Doe',
    shopName: 'John’s Store',
    shopAddress: 'Freetown, Sierra Leone',
    identityDemo: false,
    acceptedTerms: false
  },
  completed: [] as RegistrationSection[],
  registered: false,
  readNotices: [] as string[],
  showReadNotices: true,
  products: sellerFixtures().products,
  productDraft: newProductDraft(),
  auctionDraft: newAuctionDraft(),
  auctions: sellerFixtures().auctions
});
export const useSellerStore = create<SellerState>()(persist((set, get) => ({
  ...initial(),
  markNoticeRead: id => set(state => ({
    readNotices: state.readNotices.includes(id) ? state.readNotices : [...state.readNotices, id]
  })),
  setShowReadNotices: showReadNotices => set({
    showReadNotices
  }),
  saveSection: (section, values) => set(state => ({
    registration: {
      ...state.registration,
      ...values
    },
    completed: state.completed.includes(section) ? state.completed : [...state.completed, section]
  })),
  activateSellerAccount: values => set(state => ({
    registration: { ...state.registration, ...values }, registered: true
  })),
  finishRegistration: () => {
    const state = get();
    if ((['personal', 'business', 'bank', 'shop', 'identity', 'terms'] as RegistrationSection[]).some(section => !state.completed.includes(section)) || !state.registration.identityDemo || !state.registration.acceptedTerms) return false;
    set({ registered: true });
    return true;
  },
  setProductDraft: productDraft => set({
    productDraft
  }),
  updateProduct: (id, values) => {
    const state = get();
    if (!state.products.some(p => p.id === id && !p.archived)) return 'Product unavailable.';
    if (!Number.isSafeInteger(values.price) || values.price <= 0) return 'Enter a positive whole-number price.';
    if (!Number.isSafeInteger(values.stock) || values.stock < 0) return 'Stock must be a non-negative whole number.';
    set({
      products: state.products.map(p => p.id === id ? {
        ...p,
        ...values
      } : p)
    });
    return null;
  },
  saveProduct: () => {
    const state = get(),
      error = validateSellerProduct(state.productDraft);
    if (error) return error;
    const p = state.productDraft,
      id = `seller-product-${Date.now()}-${state.products.length}`;
    set({
      products: [...state.products, {
        id,
        name: p.name.trim(),
        category: p.category,
        price: Number(p.price),
        stock: Number(p.stock),
        deliveryFee: Number(p.deliveryFee),
        condition: p.condition,
        description: p.description.trim(),
        images: [...p.images]
      }],
      productDraft: newProductDraft(),
      auctionDraft: newAuctionDraft(id)
    });
    return null;
  },
  setAuctionDraft: auctionDraft => set({
    auctionDraft
  }),
  createAuction: (now = Date.now()) => {
    const state = get(),
      error = validateSellerAuction(state.auctionDraft, state.products, now);
    if (error) return error;
    const a = state.auctionDraft;
    set({
      auctions: [...state.auctions, {
        id: `seller-auction-${now}-${state.auctions.length}`,
        productId: a.productId,
        startingPrice: Number(a.startingPrice),
        increment: Number(a.increment),
        startsAt: parseSellerDate(a.startDate),
        endsAt: parseSellerDate(a.endDate)
      }]
    });
    return null;
  },
  reset: () => set(state => ({
    ...initial(),
    products: state.products,
    auctions: state.auctions,
    inventoryOwner: state.inventoryOwner,
    inventoryCachedAt: state.inventoryCachedAt,
  }))
}), {
  name: 'marketplace-inventory-v1',
  storage: createJSONStorage(() => inventoryStorage),
  partialize: state => ({ products: state.products, auctions: state.auctions, inventoryOwner: state.inventoryOwner, inventoryCachedAt: state.inventoryCachedAt }),
}));

// Keep seller and customer browser tabs on this origin in sync.
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('storage', event => {
    if (event.key === 'marketplace-inventory-v1') {
      void useSellerStore.persist?.rehydrate();
    }
  });
}
