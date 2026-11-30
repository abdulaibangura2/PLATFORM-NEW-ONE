import { apiUrl, cloudRequest } from './cloud';
import type { SellerProduct, SellerAuction } from '../store/useSellerStore';
const phone = 'https://images.unsplash.com/photo-1695048133142-1a20484d2569?w=500&auto=format&fit=crop';
const samsung = 'https://images.unsplash.com/photo-1610945265064-0e34e5519bbf?w=500&auto=format&fit=crop';
const shoes = 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=500&auto=format&fit=crop';
const laptop = 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=500&auto=format&fit=crop';
export function sellerFixtures(now = Date.now()): {
  products: SellerProduct[];
  auctions: SellerAuction[];
} {
  const day = 86400000;
  return {
    products: [{
      id: '1',
      name: 'iPhone 15 Pro',
      category: 'Mobiles',
      price: 6600000,
      stock: 8,
      images: [phone]
    }, {
      id: 'seller-samsung',
      name: 'Samsung Galaxy S24',
      category: 'Mobiles',
      price: 1200000,
      stock: 10,
      images: [samsung]
    }, {
      id: '3',
      name: 'Nike Sneakers',
      category: 'Fashion',
      price: 1200000,
      stock: 12,
      images: [shoes]
    }, {
      id: '2',
      name: 'MacBook Air M2',
      category: 'Electronics',
      price: 12500000,
      stock: 5,
      images: [laptop]
    }, {
      id: '4',
      name: 'PS5 Console',
      category: 'Electronics',
      price: 6200000,
      stock: 3,
      archived: true,
      images: ['https://images.unsplash.com/photo-1606813907291-d86efa9b94db?w=500&auto=format&fit=crop']
    }],
    auctions: [{
      id: 'demo-auction-iphone',
      productId: '1',
      startingPrice: 6600000,
      increment: 50000,
      startsAt: now - day,
      endsAt: now + 2 * day
    }, {
      id: 'demo-auction-samsung',
      productId: 'seller-samsung',
      startingPrice: 8500000,
      increment: 50000,
      startsAt: now - day,
      endsAt: now + 5 * day
    }, {
      id: 'demo-auction-nike',
      productId: '3',
      startingPrice: 1200000,
      increment: 25000,
      startsAt: now - 3 * day,
      endsAt: now - day
    }, {
      id: 'demo-auction-console',
      productId: '4',
      startingPrice: 6200000,
      increment: 50000,
      startsAt: now - day,
      endsAt: now + 3 * day
    }]
  };
}
export function sellerAuctionState(auction: SellerAuction, now = Date.now()): {
  status: 'Scheduled' | 'Active' | 'Ended';
  label: string;
} {
  if(auction.status==='cancelled'||auction.status==='hidden')return {status:'Ended',label:auction.status==='cancelled'?'Cancelled':'Hidden by administrator'};
  if (now >= auction.endsAt) return {
    status: 'Ended',
    label: 'Ended'
  };
  const scheduled = now < auction.startsAt,
    remaining = Math.max(0, (scheduled ? auction.startsAt : auction.endsAt) - now),
    days = Math.ceil(remaining / 86400000);
  const duration = remaining >= 86400000 ? `${days} ${days === 1 ? 'day' : 'days'}` : remaining >= 3600000 ? `${Math.ceil(remaining / 3600000)}h` : `${Math.max(1, Math.ceil(remaining / 60000))}m`;
  return {
    status: scheduled ? 'Scheduled' : 'Active',
    label: scheduled ? `Starts in ${duration}` : `${duration} left`
  };
}
export type OrderStatus = 'Pending' | 'Processing' | 'Shipped' | 'Delivered' | 'Cancelled';
export type SellerNotice = {
  id: string;
  title: string;
  detail: string;
  time: string;
  icon: 'cube-outline' | 'warning-outline' | 'chatbubble' | 'bag-handle-outline' | 'mail-outline';
  color: string;
  action: 'orders' | 'auctions' | 'message' | 'products';
  read?:boolean;target?:{conversation_id?:string;auction_id?:string;order_id?:string};
};
export async function getSellerNotifications(offset=0): Promise<SellerNotice[]> {
 if(apiUrl)return (await cloudRequest(`/me/notifications?limit=24&offset=${offset}`)).map((n:any)=>({id:n.id,title:n.title,detail:'',time:new Date(n.created_at).toLocaleString(),icon:'mail-outline',color:'#16824e',read:!!n.read_at,target:n.target,
  action:n.target?.conversation_id?'message':n.target?.auction_id?'auctions':'orders'}));
  return [{
    id: 'seller-new-order',
    title: 'New order received',
    detail: 'iPhone 15 Pro',
    time: '2m ago',
    icon: 'cube-outline',
    color: '#111111',
    action: 'orders'
  }, {
    id: 'seller-auction-ended',
    title: 'Auction ended',
    detail: 'Samsung S24',
    time: '1h ago',
    icon: 'warning-outline',
    color: '#111111',
    action: 'auctions'
  }, {
    id: 'seller-new-message',
    title: 'New message',
    detail: 'From Buyer',
    time: '3h ago',
    icon: 'chatbubble',
    color: '#111111',
    action: 'message'
  }, {
    id: 'seller-low-stock',
    title: 'Low stock alert',
    detail: 'Nike Sneakers',
    time: '5h ago',
    icon: 'bag-handle-outline',
    color: '#111111',
    action: 'products'
  }, {
    id: 'seller-bid-placed',
    title: 'Bid placed',
    detail: 'MacBook Air M2',
    time: '1d ago',
    icon: 'mail-outline',
    color: '#111111',
    action: 'auctions'
  }];
}
export type SellerOrder = {
  id: string;
  productName: string;
  amount: number;
  quantity: number;
  status: OrderStatus;
  customer: string;
  address: string;
};
export async function getSellerOrders(): Promise<SellerOrder[]> {
  if (apiUrl) {
    const page=await cloudRequest('/seller/orders');
    return page.items.map((o:any)=>({id:o.id,productName:o.sellers[0].items.map((i:any)=>i.product.name).join(', '),
      amount:Number(o.sellers[0].subtotal),quantity:o.sellers[0].items.reduce((n:number,i:any)=>n+i.quantity,0),
      status:o.sellers[0].status==='cancelled'?'Cancelled':'Pending',customer:o.address.name,address:o.address.address}));
  }
  return [{
    id: 'ORD-7642',
    productName: 'iPhone 15 Pro',
    amount: 6600000,
    quantity: 1,
    status: 'Processing',
    customer: 'John Doe',
    address: 'Freetown, Sierra Leone'
  }, {
    id: 'ORD-7041',
    productName: 'Samsung S24',
    amount: 5600000,
    quantity: 1,
    status: 'Shipped',
    customer: 'Mary Johnson',
    address: 'Bo, Sierra Leone'
  }, {
    id: 'ORD-7840',
    productName: 'Nike Sneakers',
    amount: 1200000,
    quantity: 1,
    status: 'Pending',
    customer: 'Henry Kamara',
    address: 'Kenema, Sierra Leone'
  }, {
    id: 'ORD-7638',
    productName: 'MacBook Air M2',
    amount: 12500000,
    quantity: 1,
    status: 'Delivered',
    customer: 'Sarah Conteh',
    address: 'Freetown, Sierra Leone'
  }, {
    id: 'ORD-7635',
    productName: 'iPhone 15 Pro',
    amount: 6600000,
    quantity: 1,
    status: 'Delivered',
    customer: 'David Sesay',
    address: 'Makeni, Sierra Leone'
  }];
}

// Historical and orphaned demo auctions must not count as live seller listings.
export function activeSellerAuctions(products: SellerProduct[], auctions: SellerAuction[], now = Date.now()): SellerAuction[] {
 const available = new Set(products.filter(product => !product.archived && product.stock > 0).map(product => product.id));
 return auctions.filter(auction => available.has(auction.productId) && auction.startsAt <= now && auction.endsAt > now);
}
