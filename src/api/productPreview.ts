import type { QueryClient } from '@tanstack/react-query';
import type { Product, ProductPage } from './products';

export function findProductPreview(cache: QueryClient, email: string, id: string, catalog: Product[]): Product | undefined {
  const cart = cache.getQueryData<{ items: { product: Product }[] }>(['cart', email]);
  const cartProduct = cart?.items.find(item => item.product.id === id)?.product;
  if (cartProduct) return cartProduct;
  for (const [, data] of cache.getQueriesData<{ pages: ProductPage[] }>({ queryKey: ['products'] })) {
    const product = data?.pages?.flatMap(page => page.items).find(item => item.id === id);
    if (product) return product;
  }
  return catalog.find(product => product.id === id);
}
