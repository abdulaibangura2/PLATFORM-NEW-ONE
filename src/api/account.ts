import {apiUrl,cloudRequest} from './cloud';
import {useAppStore} from '../store/useAppStore';
export type PaymentMethod = 'mobile' | 'card' | 'bank';
export type MobileProvider = 'Orange Money' | 'Afrimoney' | 'MTN Mobile Money' | 'Airtel Money' | 'Other (e.g. Africell)';
export type Delivery = {
  name: string;
  address: string;
  phone: string;
};
export type Bid = {
  id: string;
  name: string;
  amount: number;
  avatar: string;
  amountExact?:string;
};
export type Auction = {
  id: string;
  name: string;
  image: string;
  startingBid: number;
  increment: number;
  bidCount: number;
  history: Bid[];
  startsAt?:number; endsAt?:number; serverTime?:number; minimum?:number; canBid?:boolean; isSeller?:boolean; isWinner?:boolean; winnerOrderId?:string;
  status?:string; currentExact?:string; minimumExact?:string;
};
export const auction: Auction = {
  id: 'macbook-m2',
  name: 'MacBook Air M2',
  image: 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?w=900&auto=format&fit=crop',
  startingBid: 10250000,
  increment: 50000,
  bidCount: 28,
  history: [{
    id: 'henry',
    name: 'Henry',
    amount: 10250000,
    avatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=100&auto=format&fit=crop'
  }, {
    id: 'john',
    name: 'John',
    amount: 10000000,
    avatar: 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=100&auto=format&fit=crop'
  }]
};
export async function getAuction(selectedId?: string | null, includeHistory = true): Promise<Auction | null> {
  if(apiUrl) {
    const selected=selectedId ?? useAppStore.getState().selectedAuctionId;
    const row=selected?await cloudRequest(`/auctions/${selected}`):(await cloudRequest('/auctions')).items[0];
    if(!row)return null;
    const history=includeHistory?await cloudRequest(`/auctions/${row.id}/bids`):[];
    return {id:row.id,status:row.status,name:row.name,image:row.image,startingBid:Number(row.current_bid),increment:Number(row.increment),bidCount:row.bid_count,
      history:history.map((b:any)=>({...b,amount:Number(b.amount),amountExact:String(b.amount)})),currentExact:String(row.current_bid),minimumExact:String(row.minimum_bid),startsAt:Date.parse(row.starts_at),endsAt:Date.parse(row.ends_at),serverTime:Date.parse(row.server_time),minimum:Number(row.minimum_bid),canBid:row.can_bid,isSeller:row.is_seller,isWinner:row.is_winner,winnerOrderId:row.winner_order_id};
  }
  throw new Error('Connect to the marketplace to view live auctions.');
}
export type Notice = {
  id: string;
  title: string;
  detail: string;
  time: string;
  icon: 'megaphone' | 'cube' | 'chatbubble' | 'pricetag' | 'videocam';
  color: string;
  action: 'auction' | 'orders' | 'message' | 'product';
  read?:boolean; target?:{auction_id?:string;conversation_id?:string;order_id?:string};
};
export async function getNotifications(offset=0): Promise<Notice[]> {
  if(apiUrl) return (await cloudRequest(`/me/notifications?limit=24&offset=${offset}`)).map((n:any)=>({id:n.id,title:n.title,detail:n.target?.product_name || '',time:new Date(n.created_at).toLocaleString(),icon:'megaphone',color:'#16824e',read:!!n.read_at,target:n.target,
    action:n.target?.conversation_id?'message':n.target?.auction_id?'auction':'orders'}));
  return [{
    id: 'bid',
    title: 'You have a new bid',
    detail: 'MacBook Air M2',
    time: '2m ago',
    icon: 'megaphone',
    color: '#111111',
    action: 'auction'
  }, {
    id: 'shipped',
    title: 'Order shipped',
    detail: 'iPhone 15 Pro',
    time: '1h ago',
    icon: 'cube',
    color: '#111111',
    action: 'orders'
  }, {
    id: 'message',
    title: 'New message',
    detail: 'From Seller',
    time: '3h ago',
    icon: 'chatbubble',
    color: '#111111',
    action: 'message'
  }, {
    id: 'price',
    title: 'Price drop',
    detail: 'Nike Sneakers',
    time: '5h ago',
    icon: 'pricetag',
    color: '#111111',
    action: 'product'
  }, {
    id: 'ending',
    title: 'Auction ending soon',
    detail: 'MacBook Air M2',
    time: '1d ago',
    icon: 'videocam',
    color: '#111111',
    action: 'auction'
  }];
}
