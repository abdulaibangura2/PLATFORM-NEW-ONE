import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { cloudRequest } from './cloud';
import type { Product } from './products';
import { cartSellerTotals } from '../components/cartSellerTotals';
import { useAppStore } from '../store/useAppStore';

type CartData = {items: {productId:string;quantity:number;stock:number;available:boolean;product:Product}[];count:number;subtotal:string};
type CartChange = {productId:string;quantity:number;add?:boolean;product?:Product};

export function useCartActions() {
 const cache=useQueryClient();
 const email=useAppStore(s=>s.email);
 const queryKey=['cart',email];
 return useMutation<any,Error,CartChange,{previous:CartData;optimistic:CartData}|undefined>({
  onMutate:async a=>{
   if(!a.add || !a.product) return;
   await cache.cancelQueries({queryKey,exact:true});
   const previous=cache.getQueryData<CartData>(queryKey) ?? {items:[],count:0,subtotal:'0.00'};
   const existing=previous.items.find(item=>item.productId===a.productId);
   const quantity=(existing?.quantity ?? 0)+a.quantity;
   const stock=a.product.stock ?? existing?.stock ?? quantity;
   const item={productId:a.productId,quantity,stock,available:quantity<=stock,product:a.product};
   const items=existing?previous.items.map(line=>line.productId===a.productId?item:line):[...previous.items,item];
   const totals=cartSellerTotals(items.map(line=>({...line,product:{...line.product,priceExact:String(line.product.amount)}})));
   const optimistic={...previous,items,count:totals.count,subtotal:totals.subtotal};
   cache.setQueryData(queryKey,optimistic);
   return {previous,optimistic:cache.getQueryData<CartData>(queryKey)!};
  },
  mutationFn:async a=>a.add ? cloudRequest('/cart/items',{product_id:a.productId,quantity:a.quantity})
   : cloudRequest(`/cart/items/${a.productId}`,{quantity:a.quantity},undefined,'PATCH'),
  onError:(_error,_a,context)=>{
   if(context && cache.getQueryData(queryKey)===context.optimistic) cache.setQueryData(queryKey,context.previous);
  },
  onSettled:async(_data,_error,_a,context)=>{
   // Optimistic additions already appear in the cart; refresh in the background.
   const refresh=cache.invalidateQueries({queryKey,exact:true});
   if(!context) await refresh;
  }
 });
}

export function useOrders(role: 'customer'|'seller'='customer') {
 const email=useAppStore(s=>s.email);
 const prefix=role==='seller'?'/seller/orders':'/orders';
 return useInfiniteQuery({queryKey:['orders',role,email],initialPageParam:0,
  queryFn:({pageParam})=>cloudRequest(`${prefix}?limit=24&offset=${pageParam}`),
  getNextPageParam:page=>page.offset+page.items.length<page.total?page.offset+page.limit:undefined,
  staleTime: 30_000, refetchInterval: 15_000, refetchIntervalInBackground: false});
}

// A random submission key survives an uncertain response/retry until the user
// chooses a different quote. No clocks or cart contents are used as unique IDs.
export function submissionKey() {
 return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{
  const n=Math.floor(Math.random()*16);return (c==='x'?n:(n&3)|8).toString(16);
 });
}
