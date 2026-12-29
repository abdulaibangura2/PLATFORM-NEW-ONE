import { apiUrl, cloudRequest } from './cloud';
import { useSellerStore, type SellerProduct } from '../store/useSellerStore';
import { useCatalogStore } from '../store/useCatalogStore';
export type Product = {
  id: string;
  name: string;
  price: string;
  category: string;
  image: string;
  amount: number;
  stock?: number;
  location?: string;
  listing_type?: 'sale' | 'auction';
  status?: string;
  originalPrice?: number;
  discountPercent?: number;
  sellerName?: string;
  brand: string;
  description: string;
  images?: string[];
  condition?: string;
  deliveryFee?: number;
};
export const PRODUCT_DISCOUNT_PERCENT = 10;

export function productDiscountPercent() {
  return PRODUCT_DISCOUNT_PERCENT;
}

// Local preview inventory follows the same flat rate as the API.
export function applyProductDiscount(product: Product): Product {
  const discountPercent = PRODUCT_DISCOUNT_PERCENT;
  const originalPrice = product.originalPrice ?? product.amount;
  const amount = Math.round(Math.round(originalPrice * 100) * (100 - discountPercent) / 100) / 100;
  return {
    ...product,
    originalPrice: discountPercent ? originalPrice : undefined,
    discountPercent,
    amount,
    price: `NLE ${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  };
}
// Local preview inventory is limited to available listings. The connected app
// always uses the shared server catalog, which is the source of truth.
export function customerProducts(inventory: SellerProduct[]): Product[] {
  return [
    ...inventory.slice().reverse().filter(product => !product.archived && product.stock > 0).map(product => ({
      id: product.id,
      name: product.name,
      price: `Nle ${product.price.toLocaleString('en-US')}`,
      amount: product.price,
      originalPrice: product.originalPrice,
      category: product.category,
      image: product.images[0],
      images: product.images,
      brand: '',
      description: product.description ?? '',
      condition: product.condition ?? 'New',
      deliveryFee: product.deliveryFee ?? 0
    }))
  ].map(applyProductDiscount);
}
export type ProductPage = {items: Product[]; total: number; limit: number; offset: number};
export function normalizeProduct(p: any): Product {
 const amount=Number(p.amount ?? p.price);
 const images=Array.isArray(p.images) ? p.images.filter(Boolean) : [];
 return {...p, images, image: images[0] || p.image || '', amount, originalPrice:p.originalPrice == null ? undefined : Number(p.originalPrice), discountPercent:Number(p.discountPercent ?? 0), price:`NLE ${amount.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})}`, deliveryFee:Number(p.deliveryFee)};
}
export function isBuyerAvailable(product: Product, requireListingType = false): boolean {
 return product.status !== 'archived' &&
  (requireListingType ? product.listing_type === 'sale' : product.listing_type !== 'auction');
}
export async function getProductPage(offset=0, q='', category='All'): Promise<ProductPage> {
 if(!apiUrl) throw new Error('Configure EXPO_PUBLIC_API_URL to connect to the marketplace.');
 const page=await cloudRequest(`/products?limit=24&offset=${offset}&q=${encodeURIComponent(q)}&category=${encodeURIComponent(category==='All'?'':category)}`);
 // The customer endpoint already applies the catalog visibility rules
 // (non-archived sale listings). Do not apply a second client-side listing
 // type filter here: older/API-normalized rows may not carry that field and
 // would otherwise disappear from the customer dashboard while still being
 // counted by the admin dashboard.
 const result={...page,items:page.items.map(normalizeProduct)};
 if(offset===0&&q.trim()===''&&category==='All') useCatalogStore.getState().saveCatalog(result.items);
 return result;
}
// Retained only for local preview utilities; connected screens use getProductPage.
export async function getProducts(): Promise<Product[]> { return apiUrl ? (await getProductPage()).items : customerProducts(useSellerStore.getState().products); }
