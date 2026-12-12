import { cloudLogout,apiUrl,cloudRequest } from '../api/cloud';
import { create } from 'zustand';
import { auction, type Bid, type Delivery, type PaymentMethod, type MobileProvider } from '../api/account';
import { useSellerStore } from './useSellerStore';
export type Screen = 'auth' | 'login' | 'buyer' | 'seller' | 'sellerRegistration' | 'home' | 'search' | 'details' | 'cart' | 'checkout' | 'payment' | 'auction' | 'notifications' | 'profile' | 'sellerPending' | 'sellerDashboard' | 'addProduct' | 'createAuction' | 'sellerProducts' | 'sellerAuctions' | 'sellerOrders' | 'sellerNotifications' | 'sellerProfile';
const customerScreens: Screen[] = ['home', 'search', 'details', 'cart', 'checkout', 'payment', 'auction', 'notifications', 'profile', 'buyer'];
export function guardSellerScreen(screen: Screen, sellerStatus: string, email: string): Screen {
  return email && sellerStatus === 'approved' && customerScreens.includes(screen) ? 'sellerDashboard' : screen;
}
export type CartItem = {
  productId: string;
  quantity: number;
};
type AppState = {
  screen: Screen;
  sellerStatus: 'not_submitted' | 'pending' | 'approved' | 'rejected';
  setSellerStatus: (status: AppState['sellerStatus']) => void;
  category: string;
  tab: string;
  name: string;
  profilePhoto: string;
  email: string;
  selectedProductId: string;
  selectedAuctionId?: string;
  accountError:string;
  productOrigin: 'home' | 'search';
  cart: CartItem[];
  favorites: string[];
  delivery: Delivery;
  setDelivery: (delivery: Delivery) => void;
  paymentMethod: PaymentMethod | 'cash';
  setPaymentMethod: (method: PaymentMethod | 'cash') => void;
  mobileProvider: MobileProvider;
  setMobileProvider: (provider: MobileProvider) => void;
  mobileMoneyNumber: string;
  setMobileMoneyNumber: (number: string) => void;
  auctionEndsAt: number;
  bids: Bid[];
  placeDemoBid: (amount: number, now?: number) => string | null;
  readNotices: string[];
  markNoticeRead: (id: string) => void;
  profileSection: string | null;
  setProfileSection: (section: string | null) => void;
  logout: () => void;
  checkoutProductId: string | null;
  paymentOrderId: string | null;
  setPaymentOrderId: (id: string | null) => void;
  startCheckout: (id?: string) => void;
  navigate: (screen: Screen) => void;
  setCategory: (category: string) => void;
  setTab: (tab: string) => void;
  completeRegistration: (name: string, email?: string, profilePhoto?: string, role?: 'customer' | 'seller' | 'pending') => void;
  openProduct: (id: string, origin?: 'home' | 'search') => void;
  addToCart: (id: string, stock?: number) => boolean;
  setQuantity: (id: string, quantity: number, stock?: number) => void;
  quantityLimitMessage: string;
  clearQuantityLimitMessage: () => void;
  toggleFavorite: (id: string) => void;
};
const favoriteWrites = new Map<string, { confirmed: boolean; version: number; pending: Promise<void> }>();
export const useAppStore = create<AppState>((set, get) => ({
  screen: 'auth',
    accountError:'',
  sellerStatus: 'not_submitted',
  setSellerStatus: sellerStatus => set({sellerStatus}),
  category: 'All',
  tab: 'Home',
  name: '',
  profilePhoto: '',
  email: '',
  delivery: {
    name: 'John Doe',
    address: 'Freetown, Sierra Leone',
    phone: '+232 76 000 000'
  },
  setDelivery: delivery => set({
    delivery
  }),
  paymentMethod: 'mobile',
  setPaymentMethod: paymentMethod => set({
    paymentMethod
  }),
  mobileProvider: 'Orange Money',
  setMobileProvider: mobileProvider => set({
    mobileProvider
  }),
  mobileMoneyNumber: '',
  setMobileMoneyNumber: mobileMoneyNumber => set({
    mobileMoneyNumber
  }),
  auctionEndsAt: Date.now() + 745000,
  bids: [],
  placeDemoBid: (amount, now = Date.now()) => {
    let error: string | null = null;
    set(state => {
      const current = state.bids[0]?.amount ?? auction.startingBid;
      if (now >= state.auctionEndsAt) {
        error = 'This auction has ended.';
        return state;
      }
      if (!Number.isSafeInteger(amount) || amount < current + auction.increment) {
        error = `Your bid must be at least Le ${(current + auction.increment).toLocaleString('en-US')}.`;
        return state;
      }
      return {
        bids: [{
          id: `bid-${now}-${state.bids.length}`,
          name: state.name.trim() || 'Bidder',
          amount,
          avatar: state.profilePhoto
        }, ...state.bids]
      };
    });
    return error;
  },
  readNotices: [],
  markNoticeRead: id => set(state => ({
    readNotices: state.readNotices.includes(id) ? state.readNotices : [...state.readNotices, id]
  })),
  profileSection: null,
  setProfileSection: profileSection => set({
    profileSection
  }),
  logout: () => {
    void cloudLogout().catch(() => {});
    useSellerStore.getState().reset();
    set({
      screen: 'login',
      sellerStatus: 'not_submitted',
      tab: 'Home',
      name: '',
  profilePhoto: '',
      email: '',
      cart: [],
      favorites: [],
      accountError:'',
      selectedAuctionId:undefined,
      checkoutProductId: null,
      bids: [],
      readNotices: [],
      profileSection: null,
      paymentMethod: 'mobile',
      mobileProvider: 'Orange Money',
      delivery: {
        name: 'John Doe',
        address: 'Freetown, Sierra Leone',
        phone: '+232 76 000 000'
      }
    });
  },
  selectedProductId: '1',
  productOrigin: 'home',
  checkoutProductId: null,
  paymentOrderId: null,
  setPaymentOrderId: paymentOrderId => set({ paymentOrderId }),
  startCheckout: id => set({
    checkoutProductId: id ?? null,
    screen: guardSellerScreen('checkout', get().sellerStatus, get().email)
  }),
  cart: [{
    productId: '1',
    quantity: 1
  }, {
    productId: '3',
    quantity: 1
  }, {
    productId: '2',
    quantity: 1
  }],
  quantityLimitMessage: '',
  clearQuantityLimitMessage: () => set({ quantityLimitMessage: '' }),
  favorites: [],
  navigate: screen => {
    const state = get();
    if (state.screen === 'sellerPending' && state.sellerStatus === 'pending' && screen !== 'sellerPending') {
      state.logout();
      return;
    }
    set({
    screen: guardSellerScreen(screen, state.sellerStatus, state.email),
    ...(screen === 'home' ? {
      tab: 'Home',
      category: 'All'
    } : screen === 'search' ? {
      tab: 'Search'
    } : screen === 'profile' || screen === 'notifications' ? {
      tab: 'Profile'
    } : screen === 'auction' ? {
      tab: 'Bids'
    } : {})
    });
  },
  setCategory: category => set({
    category
  }),
  setTab: tab => set({
    tab,
    ...(tab === 'Home' ? { category: 'All' } : {}),
    screen: guardSellerScreen(tab === 'Search' ? 'search' : tab === 'Profile' ? 'profile' : tab === 'Bids' ? 'auction' : tab === 'Cart' ? 'cart' : 'home', get().sellerStatus, get().email)
  }),
  completeRegistration: (name, email = '', profilePhoto = '', role = 'customer') => set({
    profilePhoto,
    name,
    email,
    tab: 'Home',
    category: 'All',
    delivery: {
      name,
      address: 'Freetown, Sierra Leone',
      phone: '+232 76 000 000'
    },
    screen: guardSellerScreen(role === 'seller' ? 'sellerDashboard' : role === 'pending' ? 'sellerPending' : 'home', get().sellerStatus, email)
  }),
  openProduct: (selectedProductId, productOrigin = 'home') => set({
    selectedProductId,
    productOrigin,
    screen: guardSellerScreen('details', get().sellerStatus, get().email)
  }),
  addToCart: (id, stock) => {
    const before = get().cart.find(i => i.productId === id)?.quantity ?? 0;
    get().setQuantity(id, before + 1, stock);
    return (get().cart.find(i => i.productId === id)?.quantity ?? 0) > before;
  },
  setQuantity: (id, quantity, availableStock) => set(state => {
    const requested = Math.max(0, Math.floor(quantity));
    const product = useSellerStore.getState().products.find(p => p.id === id);
    const stock = availableStock ?? (product ? product.archived ? 0 : product.stock : Number.MAX_SAFE_INTEGER);
    const nextQuantity = Math.min(requested, stock);
    const existing = state.cart.some(i => i.productId === id);
    const cart = state.cart.map(i => i.productId === id ? { ...i, quantity: nextQuantity } : i).filter(i => i.quantity > 0);
    if (!existing && nextQuantity > 0) cart.push({ productId: id, quantity: nextQuantity });
    return {
      cart,
      quantityLimitMessage: requested > stock ? `There are only ${stock} of this product in stock.` : ''
    };
  }),
  toggleFavorite: id => {
    const previous = get().favorites.includes(id);
    const saved = !previous;
    const email = get().email;
    set(state => ({ favorites: saved ? [...new Set([...state.favorites, id])] : state.favorites.filter(x => x !== id) }));
    if (!apiUrl) return;
    const key = JSON.stringify([email, id]);
    const write = favoriteWrites.get(key) || { confirmed: previous, version: 0, pending: Promise.resolve() };
    const version = ++write.version;
    favoriteWrites.set(key, write);
    write.pending = write.pending.then(async () => {
      if (get().email !== email) return;
      try {
        await cloudRequest(`/me/saved-products/${id}`, { saved });
        write.confirmed = saved;
      } catch (error) {
        if (get().email === email && write.version === version) {
          set(state => ({
            favorites: write.confirmed ? [...new Set([...state.favorites, id])] : state.favorites.filter(x => x !== id),
            accountError: error instanceof Error ? error.message : 'Could not save this item. Please try again.'
          }));
        }
      }
    }).finally(() => {
      if (write.version === version) favoriteWrites.delete(key);
    });
  }
}));
