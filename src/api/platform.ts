import {cloudRequest} from './cloud';
import {useAppStore} from '../store/useAppStore';
import {useSellerStore} from '../store/useSellerStore';

export async function loadAccountState() {
 const email=useAppStore.getState().email;
 const [saved,notices,prefs,addresses,bids]=await Promise.all([cloudRequest('/me/saved-products'),cloudRequest('/me/notifications'),cloudRequest('/me/preferences'),cloudRequest('/me/addresses'),cloudRequest('/me/bids')]);
 if(useAppStore.getState().email!==email)return;
 const address=addresses.find((a:any)=>a.is_default);
 useAppStore.setState({favorites:saved.map((s:any)=>s.product_id),readNotices:notices.filter((n:any)=>n.read_at).map((n:any)=>n.id),paymentMethod:prefs.payment_preference,
  bids:bids.map((b:any)=>({id:b.id,name:b.name,amount:Number(b.amount),avatar:''})),...(address?{delivery:{name:address.name,address:address.address,phone:address.phone}}:{})});
 const application=await cloudRequest('/seller/application');
 if(useAppStore.getState().email!==email)return;
 if(application.application){const a=application.application;useSellerStore.setState(s=>({registration:{...s.registration,businessName:a.business_name,shopName:a.shop_name||'',shopAddress:a.shop_address||a.address||'',bankName:a.bank_name||'',accountHolder:a.account_holder||'',identityDemo:!!a.identity_declared,acceptedTerms:!!a.terms_accepted_at}}));}
 useSellerStore.setState({readNotices:notices.filter((n:any)=>n.read_at).map((n:any)=>n.id),showReadNotices:prefs.show_read_notifications});
}

export async function loadSellerAuctions() {
 const email=useAppStore.getState().email,page=await cloudRequest('/seller/auctions?limit=100');
 if(useAppStore.getState().email!==email)return;
 useSellerStore.setState({auctions:page.items.map((a:any)=>({id:a.id,productId:a.product_id,startingPrice:Number(a.starting_price),increment:Number(a.increment),startsAt:Date.parse(a.starts_at),endsAt:Date.parse(a.ends_at),status:a.status,name:a.name,image:a.image}))});
 return page.items;
}
