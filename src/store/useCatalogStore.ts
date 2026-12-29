import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Product } from '../api/products';
import { inventoryStorage } from './inventoryStorage';

const emptyCatalog: Product[] = [];
const catalogCacheMaxAge = 50 * 60 * 1000;

type CatalogState = {
  products: Product[];
  cachedAt: number;
  saveCatalog: (products: Product[]) => void;
  clearCatalog: () => void;
};

export const useCatalogStore = create<CatalogState>()(persist(set => ({
  products: [],
  cachedAt: 0,
  saveCatalog: products => set({ products, cachedAt: Date.now() }),
  clearCatalog: () => set({ products: [], cachedAt: 0 })
}), {
  name: 'marketplace-catalog-v1',
  storage: createJSONStorage(() => inventoryStorage),
  partialize: state => ({ products: state.products, cachedAt: state.cachedAt })
}));

export function getFreshCatalog(products: Product[], cachedAt: number) {
  return Date.now() - cachedAt < catalogCacheMaxAge ? products : emptyCatalog;
}
