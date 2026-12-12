const {test}=require('node:test');
const assert=require('node:assert/strict');
const ts=require('typescript');
const fs=require('node:fs');
const Module=require('node:module');
function load(file,mocks={}) { const mod=new Module(file);mod.require=id=>{assert.ok(id in mocks,id);return mocks[id]};mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}}).outputText,file);return mod.exports; }
const {createCartQuantityQueue}=load('src/components/cartQuantityQueue.ts');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('rapid quantity changes are displayed immediately and saved serially',async()=>{
 const calls=[];const finish=[];let shown;const errors=[];
 const q=createCartQuantityQueue(value=>{calls.push(value);return new Promise((resolve,reject)=>finish.push({resolve,reject}))},value=>shown=value,error=>errors.push(error));
 q.set('shoe',2);q.set('shoe',3);q.set('shoe',4);q.set('phone',2);
 assert.equal(q.quantity('shoe',1),4);assert.equal(shown.shoe,4);assert.equal(calls.length,1);
 finish[0].resolve();await tick();assert.deepEqual(calls[1],{productId:'shoe',quantity:4});
 q.set('shoe',3);finish[1].resolve();await tick();assert.equal(calls[2].quantity,3);
 finish[2].resolve();await tick();assert.equal(calls[3].productId,'phone');
 finish[3].reject(new Error('Stock changed'));await tick();assert.equal(errors.length,1);assert.deepEqual(shown,{});
 q.set('shoe',0);finish[4].resolve();await tick();assert.equal(calls[4].quantity,0);assert.deepEqual(shown,{});
});
test('cart plus and minus remain active while saving and enforce stock limit',()=>{
 const item={productId:'shoe',quantity:4,stock:5,available:true,product:{name:'Shoes',priceExact:'10'}};
 const calls=[];const state=[];let index=0;const ref={current:null};
 const react={createElement:(type,props,...children)=>({type,props:{...props,children}}),useRef:()=>ref,useState:initial=>{const i=index++;if(state[i]===undefined)state[i]=initial;return [state[i],value=>state[i]=value]}};
 const actions={isPending:true,reset(){},mutateAsync(value){calls.push(value);return new Promise(()=>{})}};
 const mocks={react,'../components/cartSellerTotals':load('src/components/cartSellerTotals.ts'),'../components/CartProductImage':{},'react-native':{StyleSheet:{create:x=>x},Platform:{OS:'web'}},'react-native-safe-area-context':{},'@expo/vector-icons/Ionicons':{},'../components/cartQuantityQueue':{createCartQuantityQueue},'../components/CartSummary':{},'../components/GradientButton':{},'../theme':{colors:{}},'../components/Commerce':{ui:{},money:x=>x,useCart:()=>({items:[item],count:item.quantity})},'../api/commerce':{useCartActions:()=>actions},'../store/useAppStore':{useAppStore:()=>({})}};
 const {CartScreen}=load('src/screens/CartScreen.tsx',mocks);
 function press(label){index=0;function find(node){if(!node)return;if(Array.isArray(node)){for(const child of node){const match=find(child);if(match)return match}}else if(node.props){if(node.props.accessibilityLabel===label)return node;return find(node.props.children)}}const button=find(CartScreen());assert.ok(!button.props.disabled);button.props.onPress();}
 press('Increase Shoes quantity');assert.equal(state[1].shoe,5);assert.equal(calls[0].quantity,5);
 press('Increase Shoes quantity');assert.equal(state[0],'Shoes: 5 available for auctions.');assert.equal(state[1].shoe,5);
 press('Decrease Shoes quantity');press('Decrease Shoes quantity');assert.equal(state[1].shoe,3);assert.equal(state[0],'');assert.equal(calls.length,1);
});
test('loaded cart photos stay stable when signed links renew and change for a new photo',()=>{
 let loaded=null;const react={createElement:(type,props)=>({type,props}),useState:()=>[loaded,value=>loaded=value],useMemo:fn=>fn()};
 const {CartProductImage}=load('src/components/CartProductImage.tsx',{react,'react-native':{Image:'Image'}});
 const original='https://storage.example/storage/v1/object/sign/products/shoe.jpg?token=old';
 const renewed=original.replace('old','new');
 const first=CartProductImage({uri:original});first.props.onLoad();
 assert.equal(CartProductImage({uri:renewed}).props.source.uri,original);
 const changed=renewed.replace('shoe.jpg','phone.jpg');assert.equal(CartProductImage({uri:changed}).props.source.uri,changed);
 CartProductImage({uri:renewed}).props.onError();assert.equal(CartProductImage({uri:renewed}).props.source.uri,renewed);
});
test('AWS photo renewal preserves image identity without hiding real image changes',()=>{
 const {cartImageIdentity}=load('src/components/CartProductImage.tsx',{react:{},'react-native':{}});
 const first='https://bucket.example/shoe.jpg?X-Amz-Date=old&X-Amz-Signature=first&versionId=1';
 const next='https://bucket.example/shoe.jpg?X-Amz-Date=new&X-Amz-Signature=second&versionId=1';
 assert.equal(cartImageIdentity(first),cartImageIdentity(next));
 assert.notEqual(cartImageIdentity(first),cartImageIdentity(next.replace('versionId=1','versionId=2')));
 assert.notEqual(cartImageIdentity(first),cartImageIdentity(next.replace('shoe.jpg','phone.jpg')));
});

test('product photos reuse successful downloads after remount and recover with the renewed URL',()=>{
 let state=null;
 const react={createElement:(type,props)=>({type,props}),useState:()=>[state,value=>state=value],useMemo:fn=>fn()};
 const {CartProductImage}=load('src/components/CartProductImage.tsx',{react,'react-native':{Image:'Image'}});
 const original='https://bucket.example/product.jpg?X-Amz-Signature=first';
 const renewed=original.replace('first','second');
 CartProductImage({uri:original}).props.onLoad();
 state=null; // A fresh component instance after leaving and returning to the dashboard.
 const remounted=CartProductImage({uri:renewed});
 assert.equal(remounted.props.source.uri,original);
 remounted.props.onError();
 assert.equal(CartProductImage({uri:renewed}).props.source.uri,renewed);
 const changed=renewed.replace('product.jpg','replacement.jpg');
 assert.equal(CartProductImage({uri:changed}).props.source.uri,changed);
});
test('product details preview comes from matching cached product and respects customer cart scope',()=>{
 const {findProductPreview}=load('src/api/productPreview.ts');
 const shoe={id:'shoe',name:'Shoes'};const phone={id:'phone',name:'Phone'};
 const cache={getQueryData:key=>key[1]==='buyer-a'?{items:[{product:shoe}]}:undefined,getQueriesData:()=>[['products',{pages:[{items:[phone]}]}]]};
 assert.equal(findProductPreview(cache,'buyer-a','shoe',[]),shoe);
 assert.equal(findProductPreview(cache,'buyer-b','shoe',[]),undefined);
 assert.equal(findProductPreview(cache,'buyer-b','phone',[]),phone);
 assert.equal(findProductPreview(cache,'buyer-b','shoe',[shoe]),shoe);
 assert.equal(findProductPreview(cache,'buyer-b','missing',[shoe]),undefined);
});
test('cart totals multiply seller fees by quantity and track quantity edits',()=>{
 const {cartSellerTotals}=load('src/components/cartSellerTotals.ts');
 const items=[{productId:'shoe',quantity:2,product:{priceExact:'90.00',deliveryFee:10.25}},{productId:'phone',quantity:1,product:{priceExact:'100.10',deliveryFee:5.50}}];
 assert.deepEqual(cartSellerTotals(items),{count:3,subtotal:'280.10',deliveryFee:'26.00',total:'306.10'});
 assert.deepEqual(cartSellerTotals(items,{shoe:3,phone:0}),{count:3,subtotal:'270.00',deliveryFee:'30.75',total:'300.75'});
 assert.deepEqual(cartSellerTotals([]),{count:0,subtotal:'0.00',deliveryFee:'0.00',total:'0.00'});
 assert.equal(cartSellerTotals([{productId:'free',quantity:3,product:{priceExact:'0.10',deliveryFee:0}}]).total,'0.30');
});
test('cart summary shows numeric seller delivery and total without address placeholders',()=>{
 const react={createElement:(type,props,...children)=>({type,props:{...props,children}})};
 const {CartSummary}=load('src/components/CartSummary.tsx',{react,'react-native':{StyleSheet:{create:x=>x}},'../api/money':load('src/api/money.ts'),'../theme':{colors:{}}});
 function text(node){if(node==null||typeof node==='boolean')return '';if(Array.isArray(node))return node.map(text).join(' ');if(node.props)return text(node.props.children);return String(node)}
 const pricing={count:1,subtotal:'90.00',deliveryFee:'10.00',total:'100.00'};
 const shown=text(CartSummary({pricing,sellerFees:true}));
 assert.match(shown,/NLE 90.00/);assert.match(shown,/Delivery fee NLE 10.00/);assert.match(shown,/Total NLE 100.00/);
 assert.doesNotMatch(shown,/Calculated from address|Delivery discount|supported delivery address/);
 assert.match(text(CartSummary({pricing:{...pricing,quoted:true}})),/Final total/);
});

test('delete counts down 5 to 1 immediately before removal, supports rapid taps, and restores failures',async()=>{
 let items=[{productId:'shoe',quantity:2,stock:5,available:true,product:{name:'Shoes',priceExact:'10',deliveryFee:3}},{productId:'phone',quantity:1,stock:5,available:true,product:{name:'Phone',priceExact:'20',deliveryFee:4}}];
 const state=[];let index=0;const ref={current:null};const calls=[];const finish=[];
 const react={createElement:(type,props,...children)=>({type,props:{...props,children}}),useRef:()=>ref,useState:initial=>{const i=index++;if(state[i]===undefined)state[i]=initial;return [state[i],value=>state[i]=value]}};
 const actions={isPending:true,reset(){},mutateAsync(value){calls.push(value);return new Promise((resolve,reject)=>finish.push({resolve,reject}))}};
 const {CartScreen}=load('src/screens/CartScreen.tsx',{react,'../components/cartSellerTotals':load('src/components/cartSellerTotals.ts'),'../components/CartProductImage':{},'react-native':{StyleSheet:{create:x=>x},Platform:{OS:'web'}},'react-native-safe-area-context':{},'@expo/vector-icons/Ionicons':{},'../components/cartQuantityQueue':{createCartQuantityQueue},'../components/CartSummary':{CartSummary:'Summary'},'../components/GradientButton':{},'../theme':{colors:{}},'../components/Commerce':{Header:'Header',ui:{},money:x=>x,useCart:()=>({items,isPending:false,isError:false})},'../api/commerce':{useCartActions:()=>actions},'../store/useAppStore':{useAppStore:()=>({})}});
 function render(){index=0;return CartScreen()}
 function find(node,predicate){if(!node)return;if(Array.isArray(node)){for(const child of node){const match=find(child,predicate);if(match)return match}}else if(node.props){if(predicate(node))return node;return find(node.props.children,predicate)}}
 function press(label){const button=find(render(),n=>n.props.accessibilityLabel===label);assert.ok(button);assert.ok(!button.props.disabled);button.props.onPress()}
 press('Increase Shoes quantity');press('Increase Shoes quantity');press('Increase Shoes quantity');
 assert.equal(state[1].shoe,5);
 for(const quantity of [4,3,2,1]) {
  press('Remove one Shoes');
  assert.equal(state[1].shoe,quantity);
  assert.ok(find(render(),n=>n.props.accessibilityLabel==='Remove one Shoes'));
  assert.ok(find(render(),n=>n.props.children.length===1 && n.props.children[0]===quantity));
  assert.equal(find(render(),n=>n.type==='Header').props.title,`My Cart (${quantity+1})`);
  assert.equal(find(render(),n=>n.type==='Summary').props.pricing.total,`${quantity*13+24}.00`);
 }
 press('Remove one Shoes');
 assert.equal(find(render(),n=>n.props.accessibilityLabel==='Remove one Shoes'),undefined);
 assert.equal(find(render(),n=>n.type==='Header').props.title,'My Cart (1)');
 assert.equal(find(render(),n=>n.type==='Summary').props.pricing.total,'24.00');
 press('Remove one Phone');assert.equal(find(render(),n=>n.type==='Summary'),undefined);
 assert.ok(find(render(),n=>n.props.children.includes('Your cart is empty.')));
 finish[0].reject(new Error('Quantity update failed'));await tick();
 assert.deepEqual(calls[1],{productId:'shoe',quantity:0});
 assert.equal(find(render(),n=>n.props.accessibilityLabel==='Remove one Shoes'),undefined);
 items=items.filter(item=>item.productId!=='shoe');finish[1].resolve();await tick();
 assert.deepEqual(calls[2],{productId:'phone',quantity:0});
 finish[2].reject(new Error('Delete failed'));await tick();
 assert.ok(find(render(),n=>n.props.accessibilityLabel==='Remove one Phone'));
 assert.ok(find(render(),n=>n.props.children.includes('Delete failed')));
 assert.equal(find(render(),n=>n.type==='Header').props.title,'My Cart (1)');
});

test('checkout displays saved delivery fees before a quote and confirmed fees after quoting',()=>{
 const items=[{productId:'shoe',quantity:2,product:{priceExact:'50.00',deliveryFee:10.25}},{productId:'phone',quantity:1,product:{priceExact:'45.80',deliveryFee:5.50}}];
 let quote=null;let stateIndex=0;
 const react={createElement:(type,props,...children)=>({type,props:{...props,children}}),useState:initial=>[stateIndex++===0?quote:initial,()=>{}],useRef:initial=>({current:initial}),useEffect:()=>{}};
 const store={checkoutProductId:null};
 const {CheckoutScreen}=load('src/screens/CheckoutScreen.tsx',{
  react,'../components/cartSellerTotals':load('src/components/cartSellerTotals.ts'),'../components/CartSummary':{CartSummary:'Summary'},
  '@tanstack/react-query':{useQuery:()=>({}),useQueryClient:()=>({getQueryData:()=>undefined})},'../api/cloud':{},'../api/commerce':{submissionKey:()=> 'key'},
  'react-native':{StyleSheet:{create:x=>x},Platform:{OS:'web'}},'react-native-safe-area-context':{},'@expo/vector-icons/Ionicons':{},
  'react-hook-form':{useForm:()=>({handleSubmit:fn=>fn,getValues:()=>({})})},'expo-linear-gradient':{},'../components/Commerce':{ui:{},useCart:checkout=>{assert.equal(checkout,true);return {items,deliveryFee:0,total:'145.80',subtotal:'145.80',count:3}}},
  '../components/GradientButton':{},'../store/useAppStore':{useAppStore:selector=>selector?selector(store):store},'../theme':{colors:{}}
 });
 function find(node){if(!node)return;if(Array.isArray(node)){for(const child of node){const match=find(child);if(match)return match}}else if(node.props){if(node.type==='Summary')return node;return find(node.props.children)}}
 function summary(){stateIndex=0;return find(CheckoutScreen()).props}
 assert.deepEqual(summary().pricing,{count:3,subtotal:'145.80',deliveryFee:'26.00',total:'171.80'});
 assert.equal(summary().sellerFees,true);
 quote={item_count:3,subtotal:'145.80',delivery_fee:'18.00',delivery_discount:'2.00',total:'161.80'};
 assert.deepEqual(summary().pricing,{count:3,subtotal:'145.80',deliveryFee:'18.00',deliveryDiscount:'2.00',total:'161.80',quoted:true});
 assert.equal(summary().sellerFees,false);
 quote=null;items.splice(1,1);items[0].quantity=1;
 assert.deepEqual(summary().pricing,{count:1,subtotal:'50.00',deliveryFee:'10.25',total:'60.25'});
 items[0].product.deliveryFee=0;
 assert.equal(summary().pricing.deliveryFee,'0.00');
});

test('add to cart updates cache before network, rolls back errors, and does not wait for refresh',async()=>{
 let data={items:[],count:0,subtotal:'0.00'};const requests=[];const invalidations=[];
 const cache={cancelQueries:async()=>{},getQueryData:()=>data,setQueryData:(_key,value)=>{data=value},invalidateQueries:options=>{invalidations.push(options);return new Promise(()=>{})}};
 const {useCartActions}=load('src/api/commerce.ts',{
  '@tanstack/react-query':{useQueryClient:()=>cache,useMutation:options=>options},
  './cloud':{cloudRequest:async(...args)=>{requests.push(args);return {ok:true,quantity:1}}},
  '../store/useAppStore':{useAppStore:selector=>selector({email:'buyer@example.com'})},
  '../components/cartSellerTotals':load('src/components/cartSellerTotals.ts')
 });
 const action=useCartActions();const product={id:'shoe',name:'Shoes',amount:12.25,stock:5,deliveryFee:2};
 const change={productId:'shoe',quantity:1,add:true,product};
 const first=await action.onMutate(change);
 assert.equal(requests.length,0);assert.equal(data.items[0].quantity,1);assert.equal(data.count,1);assert.equal(data.subtotal,'12.25');
 await action.mutationFn(change);assert.deepEqual(requests[0],['/cart/items',{product_id:'shoe',quantity:1}]);
 await action.onSettled({ok:true},null,change,first);
 assert.deepEqual(invalidations[0],{queryKey:['cart','buyer@example.com'],exact:true});
 const second=await action.onMutate(change);assert.equal(data.count,2);assert.equal(data.subtotal,'24.50');
 action.onError(new Error('Stock changed'),change,second);assert.equal(data.count,1);assert.equal(data.subtotal,'12.25');
 action.onError(new Error('Failed'),change,first);assert.equal(data.count,0);
 assert.equal(await action.onMutate({productId:'shoe',quantity:0}),undefined);
});

test('checkout passes confirmed Buy Now quote to payment without placing an order',async()=>{
 const state=[];const refs=[];let index=0,refIndex=0;const calls=[];const invalidated=[];const navigation=[];let paymentSession;
 let values={name:'',address:'',area:'',phone:''};
 const saved={id:'address-1',label:'Home',name:'Test Buyer',address:'12 Test Street',area:'Freetown',phone:'+23276000000'};
 const quote={quote_id:'quote-1',item_count:1,subtotal:'50.00',delivery_fee:'10.00',delivery_discount:'0.00',total:'60.00'};
 const order={id:'order-1',subtotal:'50.00',delivery_fee:'10.00',delivery_discount:'0.00',total:'60.00',sellers:[{items:[{quantity:1}]}]};
 const store={checkoutProductId:'shoe',paymentMethod:'mobile',navigate:screen=>navigation.push(screen),setDelivery:value=>{store.delivery=value}};
 const react={createElement:(type,props,...children)=>({type,props:{...props,children}}),useState:initial=>{const i=index++;if(state[i]===undefined)state[i]=initial;return[state[i],value=>state[i]=value]},useRef:initial=>{const i=refIndex++;return refs[i]??(refs[i]={current:initial})},useEffect:()=>{}};
 const {CheckoutScreen}=load('src/screens/CheckoutScreen.tsx',{
  react,'expo-linear-gradient':{LinearGradient:'Gradient'},'../components/cartSellerTotals':load('src/components/cartSellerTotals.ts'),'../components/CartSummary':{CartSummary:'Summary'},
  '@tanstack/react-query':{useQuery:options=>options.queryKey[0]==='addresses'?{data:[saved]}:{data:{configured:true},isPending:false,isError:false},useQueryClient:()=>({getQueryData:()=>paymentSession,setQueryData:(_key,value)=>{paymentSession=value},invalidateQueries:async options=>invalidated.push(options.queryKey)})},
  '../api/cloud':{cloudRequest:async(path,body)=>{calls.push({path,body});return path==='/delivery/quote'?quote:order}},'../api/commerce':{submissionKey:()=> 'submission-1'},
  'react-native':{StyleSheet:{create:x=>x},Pressable:'Pressable'},'react-native-safe-area-context':{},'@expo/vector-icons/Ionicons':{},
  'react-hook-form':{useForm:()=>({getValues:()=>values,reset:value=>{values=value},handleSubmit:fn=>()=>fn(values)})},
  '../components/Commerce':{ui:{},useCart:()=>({items:[{productId:'shoe',quantity:1,product:{priceExact:'50.00',deliveryFee:10}}],isPending:false,isError:false})},
  '../components/GradientButton':{},'../store/useAppStore':{useAppStore:Object.assign(selector=>selector?selector(store):store,{getState:()=>store})},'../theme':{colors:{}}
 });
 function render(){index=0;refIndex=0;return CheckoutScreen()}
 function find(node,predicate){if(!node)return;if(Array.isArray(node)){for(const child of node){const match=find(child,predicate);if(match)return match}}else if(node.props){if(predicate(node))return node;return find(node.props.children,predicate)}}
 const button=label=>find(render(),n=>n.props.accessibilityLabel===label);
 for(const label of ['Home','Auction','Cart','Profile'])assert.equal(button(`Open ${label}`),undefined);
 button('Go back').props.onPress();assert.deepEqual(navigation,['details']);
 assert.deepEqual(find(render(),n=>n.type==='Gradient').props.colors,['#16824E','#0B4F35','#08442E']);
 assert.equal(button('Cash on Delivery, unavailable').props.accessibilityState.disabled,true);
 button('Use Home').props.onPress();assert.equal(values.address,saved.address);assert.equal(values.area,saved.area);assert.equal(store.delivery.name,saved.name);
 const submit=button('Proceed to Payment').props.onPress;
 await Promise.all([submit(),submit()]);assert.equal(calls.length,1);
 assert.deepEqual(calls[0],{path:'/delivery/quote',body:{name:saved.name,address:saved.address,area:saved.area,phone:saved.phone,product_id:'shoe'}});
 assert.equal(find(render(),n=>n.type==='Summary').props.pricing.total,'60.00');
 assert.deepEqual(navigation,['details','payment']);
 assert.equal(paymentSession.quote.total,'60.00');
 assert.equal(paymentSession.quote.quote_id,'quote-1');
 assert.equal(paymentSession.idempotencyKey,'submission-1');
 assert.equal(paymentSession.selection,'shoe');
 assert.equal(calls.length,1); // Navigation must not silently place an order.

});

test('mobile money test validates numbers, saves one unpaid order and opens success and order history',async()=>{
 const state=[];const refs=[];let index=0,refIndex=0;const calls=[];const invalidated=[];
 let failOrder=true;
 let session={quote:{quote_id:'q1',total:'1234.50'},selection:'shoe',idempotencyKey:'key1'};
 const store={email:'buyer@example.com',checkoutProductId:'shoe',paymentMethod:'mobile',mobileProvider:'Orange Money',setPaymentMethod:value=>store.paymentMethod=value,setMobileProvider:value=>store.mobileProvider=value,mobileMoneyNumber:'',setMobileMoneyNumber:value=>store.mobileMoneyNumber=value,navigate:screen=>store.screen=screen,setProfileSection:section=>store.profileSection=section};
 const react={createElement:(type,props,...children)=>({type,props:{...props,children}}),useState:initial=>{const i=index++;if(state[i]===undefined)state[i]=initial;return[state[i],value=>state[i]=value]},useRef:initial=>{const i=refIndex++;return refs[i]??(refs[i]={current:initial})}};
 const {PaymentScreen}=load('src/screens/PaymentScreen.tsx',{
  react,'react-native':{StyleSheet:{create:x=>x},Modal:'Modal'},'react-native-safe-area-context':{},'@expo/vector-icons/Ionicons':{},
  '@tanstack/react-query':{useQueryClient:()=>({getQueryData:key=>{assert.deepEqual(key,['checkout-payment','buyer@example.com']);return session},removeQueries:()=>{session=undefined},invalidateQueries:async({queryKey})=>invalidated.push(queryKey)})},
  '../components/GradientButton':{GradientButton:'Button'},'../components/CartSummary':{CartSummary:'Summary'},'../api/money':load('src/api/money.ts'),
  '../api/cloud':{cloudRequest:async(path,body)=>{calls.push({path,body});if(failOrder)throw new Error('Connection interrupted');return {id:'order1',sellers:[{items:[{quantity:1}]}],subtotal:'1200.00',delivery_fee:'34.50',delivery_discount:'0.00',total:'1234.50'}}},
  '../store/useAppStore':{useAppStore:Object.assign(()=>store,{getState:()=>store})},'../theme':{colors:{pink:'#16824e',navy:'#171827'}}
 });
 function render(){index=0;refIndex=0;return PaymentScreen()}
 function find(node,predicate){if(!node)return;if(Array.isArray(node)){for(const child of node){const match=find(child,predicate);if(match)return match}}else if(node.props){if(predicate(node))return node;return find(node.props.children,predicate)}}
 assert.ok(find(render(),n=>n.props.children.includes('NLE 1,234.50')));
 find(render(),n=>n.props.accessibilityLabel==='Afrimoney').props.onPress();assert.equal(store.mobileProvider,'Afrimoney');
 find(render(),n=>n.props.accessibilityLabel==='Card').props.onPress();assert.equal(store.paymentMethod,'card');
 assert.equal(find(render(),n=>n.type==='Modal').props.visible,true);assert.equal(calls.length,0);
 find(render(),n=>n.props.accessibilityLabel==='Orange Money').props.onPress();
 const pay=()=>find(render(),n=>n.props.title==='Pay Now');
 pay().props.onPress();assert.equal(calls.length,0);assert.match(state[2],/valid 8-digit/);
 const input=()=>find(render(),n=>n.props.accessibilityLabel==='Mobile money number');
 input().props.onChangeText('123');pay().props.onPress();assert.equal(calls.length,0);
 input().props.onChangeText('+232 76 000 000');
 pay().props.onPress();await tick();
 assert.equal(find(render(),n=>n.props.children.includes('Test Payment Successful!')),undefined);
 assert.ok(find(render(),n=>n.props.children.includes('Connection interrupted')));
 assert.ok(session);failOrder=false;
 const confirm=pay();confirm.props.onPress();confirm.props.onPress();await tick();
 assert.equal(calls.length,2);assert.deepEqual(calls[0],calls[1]);assert.deepEqual(calls[1],{path:'/orders',body:{quote_id:'q1',idempotency_key:'key1'}});
 assert.deepEqual(invalidated,[['cart'],['products'],['orders']]);
 assert.ok(find(render(),n=>n.props.children.includes('Test Payment Successful!')));
 assert.ok(find(render(),n=>n.props.children.includes('No money was charged. Your order is saved as unpaid.')));
 find(render(),n=>n.props.title==='View My Orders').props.onPress();assert.equal(store.screen,'profile');assert.equal(store.profileSection,'My Orders');
 find(render(),n=>n.props.title==='Continue').props.onPress();assert.equal(store.screen,'home');
 state.length=0;refs.length=0;
 assert.equal(find(render(),n=>n.props.title==='Pay Now').props.disabled,true);
 assert.ok(find(render(),n=>n.props.children.includes('Not confirmed')));
});
