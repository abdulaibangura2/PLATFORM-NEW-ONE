import type { StateStorage } from 'zustand/middleware';

export const inventoryStorage: StateStorage = {
  getItem: key => typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null,
  setItem: (key, value) => { if (typeof localStorage !== 'undefined') localStorage.setItem(key, value); },
  removeItem: key => { if (typeof localStorage !== 'undefined') localStorage.removeItem(key); },
};

export async function preserveProductImage(uri: string): Promise<string> {
  return uri;
}
