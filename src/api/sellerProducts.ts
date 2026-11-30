import { create } from 'zustand';
import { cloudRequest } from './cloud';
export const useProductEditor = create<{product: any | null; notice: string}>(()=>({product:null,notice:''}));
export const productValues = (p: any) => ({name:p.name,category:p.category,description:p.description,
 price:String(p.originalPrice ?? p.original_price ?? p.price),stock:Number(p.stock),deliveryFee:String(p.deliveryFee ?? p.delivery_fee ?? 0),
 condition:p.condition,location:p.location,images:p.imageKeys,listing_type:'sale'});
export const editStoredProduct = (p: any, changes: object) => cloudRequest(`/seller/products/${p.id}`, {...productValues(p),...changes,expected_updated_at:p.updated_at}, undefined, 'PATCH');
