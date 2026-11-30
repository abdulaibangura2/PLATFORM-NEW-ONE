import { cacheProfilePhoto } from './profilePhotoCache';
import { create } from 'zustand';
import { cloudAuth, cloudOtpAuth, cloudRequest } from './cloud';
import { useAppStore } from '../store/useAppStore';
import { useSellerStore } from '../store/useSellerStore';
import { queryClient } from './queryClient';
import { getProductPage } from './products';

export const useInventorySync = create<{ loading: boolean; error: string; total: number }>(() => ({ loading: false, error: '', total: 0 }));
let generation = 0;
let inventoryRequest: { email: string; generation: number; promise: Promise<void> } | null = null;
// Invalidate outstanding responses when leaving the authenticated session.
useAppStore.subscribe((state, previous) => {
  if (previous.email && state.email !== previous.email) {
    generation++;
    inventoryRequest = null;
    useInventorySync.setState({ loading: false, error: '', total: 0 });
  }
});
export async function syncSellerInventory(force = false) {
  const email = useAppStore.getState().email;
  if (!force && inventoryRequest?.email === email && inventoryRequest.generation === generation) return inventoryRequest.promise;
  const request = ++generation;
  const hasCachedProducts = useSellerStore.getState().products.length > 0;
  useInventorySync.setState({ loading: !hasCachedProducts, error: '' });
  const promise = (async () => {
    try {
      const page = await cloudRequest('/seller/products');
      const products = (Array.isArray(page) ? page : page.items).map((p: any) => ({...p,price:Number(p.originalPrice ?? p.original_price ?? p.price),originalPrice:Number(p.originalPrice ?? p.original_price ?? p.price),discountPercent:Number(p.discountPercent ?? p.discount_percent ?? 0),deliveryFee:Number(p.deliveryFee)}));
      if (request !== generation || useAppStore.getState().email !== email) return;
      useSellerStore.setState({ products, inventoryOwner: email, inventoryCachedAt: Date.now() });
      useInventorySync.setState({ loading: false, error: '', total: Array.isArray(page) ? products.length : page.total });
    } catch (error) {
      if (request !== generation || useAppStore.getState().email !== email) return;
      useInventorySync.setState({ loading: false, error: error instanceof Error ? error.message : 'Could not load products.' });
    } finally {
      if (inventoryRequest?.generation === request) inventoryRequest = null;
    }
  })();
  inventoryRequest = { email, generation: request, promise };
  return promise;
}
async function finishLogin(account: Awaited<ReturnType<typeof cloudAuth>>, role: 'customer' | 'seller') {
  // Begin one shared photo download as soon as authentication succeeds.
  // Do not hold navigation on image storage or network availability.
  if (account.profilePhoto) void cacheProfilePhoto(account.email, account.profilePhoto).catch(() => {});
  // Only authoritative account state must resolve before navigation. Catalog
  // requests and remote images must never hold the authenticated screen closed.
  const current = account.loginState ?? await cloudRequest('/me');
  // Server approval overrides the role selected on the login form.
  const effectiveRole = current.seller_status === 'approved' ? 'seller' : role;
  useAppStore.getState().setSellerStatus(current.seller_status);
  generation++;
  inventoryRequest = null;
  useInventorySync.setState({ loading: false, error: '', total: 0 });
  if (effectiveRole === 'seller') {
    // Only reuse a recent snapshot belonging to this verified, approved seller.
    const cached = useSellerStore.getState();
    const cacheAge = Date.now() - cached.inventoryCachedAt;
    const products = current.seller_status === 'approved' && cached.inventoryOwner === account.email
      && cacheAge >= 0 && cacheAge < 30 * 60_000 ? cached.products : [];
    useSellerStore.setState({ products, inventoryOwner: account.email, inventoryCachedAt: products.length ? cached.inventoryCachedAt : 0, auctions: [], readNotices: [] });
    useInventorySync.setState({ total: products.length });
    useSellerStore.getState().activateSellerAccount({
      fullName: account.name, email: account.email,
      businessName: account.businessName, profilePhoto: account.profilePhoto
    });
  }
  // Pending applications stay in review even if the login form defaults to Customer.
  const awaitingApproval = current.seller_status === 'pending' || (role === 'seller' && current.seller_status !== 'approved');
  useAppStore.getState().completeRegistration(account.name, account.email, account.profilePhoto, awaitingApproval ? 'pending' : effectiveRole);
  useAppStore.setState({favorites:[],bids:[],readNotices:[],selectedAuctionId:undefined,accountError:current.account_restricted?'This account is restricted. Contact support.':'',delivery:{name:account.name,address:'',phone:current.phone||''}});
  if (effectiveRole === 'seller' && current.seller_status === 'approved') void syncSellerInventory();
  if (effectiveRole === 'customer' && !awaitingApproval) {
    // Share the home screen's query cache; let its loading/error UI handle slow networks.
    void queryClient.prefetchInfiniteQuery({
      queryKey: ['products', '', 'All'],
      initialPageParam: 0,
      queryFn: ({ pageParam }) => getProductPage(pageParam, '', 'All'),
      getNextPageParam: (page: any) => page.offset + page.items.length < page.total ? page.offset + page.limit : undefined,
      staleTime: 30_000
    }).catch(() => {});
  }
}

export async function loginAccount(email: string, password: string, role: 'customer' | 'seller') {
  return finishLogin(await cloudAuth(false, { email, password, role }), role);
}

export async function loginAccountWithEmailCode(email: string, role: 'customer' | 'seller') {
  return finishLogin(await cloudOtpAuth(email, role), role);
}

