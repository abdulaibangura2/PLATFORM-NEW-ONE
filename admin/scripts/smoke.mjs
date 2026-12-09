import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {createServer} from 'vite';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const server=await createServer({root,server:{middlewareMode:true},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const client=new QueryClient({defaultOptions:{queries:{retry:false,gcTime:Infinity}}});
const originalFetch=globalThis.fetch;
const calls=[];
const overview={stats:[{label:'Total Users',value:'4',change:'Stored accounts'},{label:'Total Products',value:'2',change:'Stored listings'},{label:'Pending Sellers',value:'1',change:'Awaiting review'},{label:'Approved Sellers',value:'0',change:'Approved applications'}],growth:[{month:'Oct',value:1}],activity:[{id:'activity',user:'Test seller',action:'Seller application submitted',time:'2026-10-23T12:00:00Z',section:'Sellers',recordId:'application'}]};
globalThis.fetch=async(url,options)=>{
 const route=new URL(url).pathname;calls.push(route);
 const data=route==='/admin/overview'?overview:route==='/me'?{user_id:'admin',name:'Test admin',email:'admin@example.com',is_admin:true,role:'admin'}:route.startsWith('/admin/records/')?[{id:'stored-record',name:'Stored record',detail:'Server data',status:'Active'}]:[];
 assert.match(options.headers.Authorization,/^Bearer /);
 return new Response(JSON.stringify(data),{status:200,headers:{'Content-Type':'application/json'}});
};
try {
 const session=await server.ssrLoadModule('/src/api.ts');
 const {default:App}=await server.ssrLoadModule('/src/App.tsx');
 const {ProfileAvatar}=await server.ssrLoadModule('/src/components/ProfileAvatar.tsx');
 const avatarMarkup=renderToStaticMarkup(React.createElement(ProfileAvatar,{name:'Photo owner',photo:'https://example.test/profile.jpg'}));
 assert.ok(avatarMarkup.includes('src="https://example.test/profile.jpg"'));
 assert.ok(avatarMarkup.includes('Photo owner profile'));
 const missingAvatar=renderToStaticMarkup(React.createElement(ProfileAvatar,{name:'No photo'}));
 assert.ok(!missingAvatar.includes('<img'));
 assert.ok(missingAvatar.includes('no profile photo available'));

 const render=element=>renderToStaticMarkup(React.createElement(QueryClientProvider,{client},element));
 const loginMarkup=render(React.createElement(App));
 assert.ok(loginMarkup.includes('Sign in with your existing verified account'));
 assert.ok(loginMarkup.includes('Send email code'),'Existing admin accounts default to email verification');
 assert.ok(!loginMarkup.includes('type="password"'),'Email verification does not require a saved password');
 await session.finishAdminLogin('test-token');
 const data=await server.ssrLoadModule('/src/data/mock.ts');
 client.setQueryData(['admin-overview'],await data.getOverview());
 client.setQueryData(['admin-notifications'],[]);
 assert.equal(session.useAdminSession.getState().user.role,'admin');
 const {Reports}=await server.ssrLoadModule('/src/pages/Reports.tsx');
 const reportOrder={id:'report-delivered',status:'delivered',payment_status:'unpaid',created_at:new Date().toISOString(),subtotal:120,delivery_fee:15,address:{name:'Report buyer'},sellers:[{status:'delivered',subtotal:'120.00',delivery_fee:'15.00',delivery_discount:'0.00',commission:6,items:[]}]};
 client.setQueryData(['admin-report-orders'],[reportOrder,{...reportOrder,id:'report-pending',status:'pending',subtotal:999}]);
 client.setQueryData(['admin-report-metadata'],{payments_integrated:false,pending_commission:6});
 const reportMarkup=render(React.createElement(Reports));
 for(const label of ['goods sales','platform commission','delivery fees','delivered orders']) assert.ok(reportMarkup.includes(`aria-label="View ${label} details" aria-haspopup="dialog"`),`Report card is not accessible: ${label}`);
 assert.equal((reportMarkup.match(/<button type="button" class="reports-analytics-card"/g)||[]).length,4);
 for(const total of ['NLE 120.00','NLE 15.00','NLE 6.00']) assert.ok(reportMarkup.includes(total),`Missing delivered report total: ${total}`);
 assert.ok(!reportMarkup.includes('report-pending'),'Report must exclude undelivered orders');
 client.setQueryData(['admin-report-orders'],[]);
 assert.ok(render(React.createElement(Reports)).includes('No delivered orders in this period.'));
 const {Dashboard}=await server.ssrLoadModule('/src/pages/Dashboard.tsx');
 const loadingClient=new QueryClient({defaultOptions:{queries:{retry:false,gcTime:Infinity}}});
 const loadingDashboard=renderToStaticMarkup(React.createElement(QueryClientProvider,{client:loadingClient},React.createElement(Dashboard)));
 for(const text of ['Total Users','Total Products','Pending Sellers','Approved Sellers','Loading platform activity','Loading recent activity']) assert.ok(loadingDashboard.includes(text),`Loading dashboard missing ${text}`);
 assert.ok(!loadingDashboard.includes('class="loading-grid"'),'Dashboard layout must remain visible while data loads');
 assert.ok(!loadingDashboard.includes('No recorded activity yet.'),'Pending activity must not appear as an empty result');
 assert.equal((loadingDashboard.match(/class="metric-value-placeholder"/g)||[]).length,4,'Each pending card reserves space for its real value');
 assert.ok(!loadingDashboard.includes('Loading?'));
 loadingClient.clear();
 const dashboard=render(React.createElement(Dashboard));
 assert.ok(!dashboard.includes('metric-value-placeholder'),'Loaded cards display server values');
 assert.ok(dashboard.includes('class="metric-value">4</strong>'),'Total users must match the server');
 const summaryClient=new QueryClient({defaultOptions:{queries:{retry:false,gcTime:Infinity}}});
 summaryClient.setQueryData(['admin-overview-summary'],{stats:overview.stats});
 const cardsBeforeChart=renderToStaticMarkup(React.createElement(QueryClientProvider,{client:summaryClient},React.createElement(Dashboard)));
 assert.ok(cardsBeforeChart.includes('class="metric-value">4</strong>'),'Cards must display totals before the activity/chart response arrives');
 assert.ok(cardsBeforeChart.includes('Loading recent activity'),'Activity may still be pending while totals are visible');
 assert.ok(!cardsBeforeChart.includes('metric-value-placeholder'));
 summaryClient.clear();
 const {MetricValue}=await server.ssrLoadModule('/src/components/MetricValue.tsx');
 assert.equal(renderToStaticMarkup(React.createElement(MetricValue,{value:0})), '0','A real zero must remain visible');
 for(const text of ['Total Users','Pending Sellers','Platform Activity','Recent Activity','Test seller'])assert.ok(dashboard.includes(text),`Dashboard missing ${text}`);
 assert.ok(!dashboard.includes('2,658'));
 const {Records}=await server.ssrLoadModule('/src/pages/Records.tsx');
 const {Products}=await server.ssrLoadModule('/src/pages/Products.tsx');
 const productClient=new QueryClient({defaultOptions:{queries:{retry:false,gcTime:Infinity}}});
 const renderProducts=()=>renderToStaticMarkup(React.createElement(QueryClientProvider,{client:productClient},React.createElement(Products)));
 const pendingProducts=renderProducts();
 assert.equal((pendingProducts.match(/class="metric-value-placeholder"/g)||[]).length,2,'Both product cards must show loading placeholders');
 assert.ok(!pendingProducts.includes('<b>—</b>'),'Product cards must not flash a dash');
 productClient.setQueryData(['admin-products','summary'],{total:1234,active:0});
 const loadedProducts=renderProducts();
 assert.ok(loadedProducts.includes('<b>1,234</b>'));
 assert.ok(loadedProducts.includes('<b>0</b>'),'Zero active products is a valid server value');
 assert.ok(!loadedProducts.includes('metric-value-placeholder'));
 productClient.getQueryCache().find({queryKey:['admin-products','summary'],exact:true}).setState({status:'error',error:new Error('Refresh failed')});
 const staleProducts=renderProducts();
 assert.ok(staleProducts.includes('<b>1,234</b>')&&staleProducts.includes('<b>0</b>'),'Refresh failure must preserve the last successful totals');
 productClient.clear();
 for(const section of ['Users','Products','Admins']) {
  client.setQueryData(['admin-records',section,0],await data.getRecords(section));
  assert.ok(render(React.createElement(Records,{section})).includes('stored-record'));
 }
 const {AuctionControls,getAuctions}=await server.ssrLoadModule('/src/components/AuctionControls.tsx');
 const auction={id:'auction-test',seller_id:'seller',name:'Test auction',image:'',starting_price:'10',current_bid:'12',bid_count:1,starts_at:'2026-01-01T00:00:00Z',ends_at:'2027-01-01T00:00:00Z',status:'published',server_time:'2026-10-28T00:00:00Z'};
 const auctionFetch=globalThis.fetch;
 const auctionOffsets=[];
 globalThis.fetch=async(url,options)=>{
  assert.match(options.headers.Authorization,/^Bearer /);
  const offset=Number(new URL(url).searchParams.get('offset')); auctionOffsets.push(offset);
  return new Response(JSON.stringify({items:offset===0?Array.from({length:100},(_,i)=>({...auction,id:String(i)})):[auction]}),{status:200});
 };
 try { assert.equal((await getAuctions(new AbortController().signal)).length,101); assert.deepEqual(auctionOffsets,[0,100]); }
 finally { globalThis.fetch=auctionFetch; }
 client.setQueryData(['admin-auctions','all'],[auction]);
 const auctionMarkup=render(React.createElement(AuctionControls));
 for(const label of ['Total Auctions','Live Auctions','Scheduled Auctions','Ended Auctions','Cancelled Auctions','Test auction']) assert.ok(auctionMarkup.includes(label));
 assert.equal((auctionMarkup.match(/class="metric-card metric-card-button report-metric-card"/g)||[]).length,5);
 const {Sellers}=await server.ssrLoadModule('/src/pages/Sellers.tsx');
 client.setQueryData(['seller-applications','all'],[{id:'application',name:'Test seller',email:'seller@example.com',business_name:'Test business',status:'pending',submitted_at:'2026-10-23T12:00:00Z'}]);
 assert.ok(render(React.createElement(Sellers)).includes('Test business'));
 const {Buyers,buyerActivity,getBuyerAccounts,getBuyerOrders}=await server.ssrLoadModule('/src/pages/Buyers.tsx');
 assert.equal(data.navigation[data.navigation.indexOf('Sellers')+1],'Buyers');
 const buyerAccounts=[{id:'buyer-one',name:'Actual Buyer',detail:'actual@example.com',status:'Active',saved_address:'15 Main Street',saved_area:'Bo'},{id:'buyer-two',name:'No Orders Buyer',detail:'other@example.com',status:'Active'}];
 const buyerOrders=[
  {id:'paid',customer_id:'buyer-one',created_at:'2026-10-02T10:00:00Z',status:'delivered',payment_status:'paid',total:'125.25',active_total:'100.25',address:{area:'Bo'}},
  {id:'unpaid',customer_id:'buyer-one',created_at:'2026-10-03T10:00:00Z',status:'pending_payment',payment_status:'unpaid',total:'900',active_total:'900',address:{area:'Kenema'}},
  {id:'cancelled',customer_id:'buyer-one',created_at:'2026-10-01T10:00:00Z',status:'cancelled',payment_status:'paid',total:'500',active_total:'0',address:{area:'Bo'}},
  {id:'previous',customer_id:'buyer-two',created_at:'2026-09-01T10:00:00Z',status:'delivered',payment_status:'paid',total:'1',active_total:'1',address:{area:'Bo'}}
 ];
 const activity=buyerActivity(buyerAccounts,buyerOrders,new Date('2026-10-27T00:00:00Z'));
 assert.equal(activity[0].monthly,2); assert.equal(activity[0].spent,10025); assert.equal(activity[0].location,'Kenema'); assert.equal(activity[0].address,'15 Main Street, Bo'); assert.equal(activity[1].monthly,0); assert.equal(activity[1].address,'Bo');
 client.setQueryData(['admin-buyer-accounts'],buyerAccounts); client.setQueryData(['admin-buyer-orders'],buyerOrders);
 const buyerMarkup=render(React.createElement(Buyers));
 for(const text of ['Registered Buyers','New Buyers','Purchasing Buyers','Repeat Buyers','Buyer Management','Actual Buyer','100.25','Unavailable']) assert.ok(buyerMarkup.includes(text),`Buyers missing ${text}`);
 // Check full pagination through the unchanged authenticated endpoints.
 const buyerFetch=globalThis.fetch;
 globalThis.fetch=async(url,options)=>{
  assert.match(options.headers.Authorization,/^Bearer /);
  const parsed=new URL(url), offset=Number(parsed.searchParams.get('offset'));
  const result=parsed.pathname==='/admin/buyers'?(offset===0?Array.from({length:200},(_,i)=>({...buyerAccounts[0],id:String(i)})):[buyerAccounts[1]]):{items:offset===0?Array.from({length:100},(_,i)=>({...buyerOrders[0],id:String(i)})):[buyerOrders[1]],total:101};
  return new Response(JSON.stringify(result),{status:200});
 };
 assert.equal((await getBuyerAccounts()).length,201); assert.equal((await getBuyerOrders()).length,101);
 globalThis.fetch=buyerFetch;
 assert.ok(calls.includes('/me')&&calls.includes('/admin/overview'));
 // Server denial must keep a non-admin out of the authenticated shell.
 session.useAdminSession.setState({token:'',user:null});
 globalThis.fetch=async url=>new Response(JSON.stringify(new URL(url).pathname==='/me'?{is_admin:false}:{}),{status:200,headers:{'Content-Type':'application/json'}});
 await assert.rejects(session.finishAdminLogin('customer-token'),/administrator access/);
 assert.equal(session.useAdminSession.getState().user,null);
 console.log('Passed: login gate, API-backed dashboard and records, seller application rendering, non-admin denial. HTTP boundary mocked; no live OTP claimed.');
} finally {globalThis.fetch=originalFetch;client.clear();await server.close();}

