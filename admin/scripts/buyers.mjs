import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {createServer} from 'vite';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const server=await createServer({root,server:{middlewareMode:true},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const clients=[];
const originalFetch=globalThis.fetch;
try {
  const {Buyers,getBuyerAccounts,getBuyerOrders,getSellerAccountIds,getProtectedAdminIds,saveBuyerRestriction}=await server.ssrLoadModule('/src/pages/Buyers.tsx');
  const {useAdminSession}=await server.ssrLoadModule('/src/api.ts');
  useAdminSession.setState({token:'test-only-token',user:{is_admin:true}});
  const buyerAccounts=[
    {id:'buyer-a',name:'Connected Buyer A',detail:'private-a@example.test',status:'Active',created_at:'2026-12-01'},
    {id:'buyer-b',name:'Connected Buyer B',detail:'private-b@example.test',status:'Restricted'},
    {id:'seller',name:'Excluded Seller',detail:'seller@example.test',status:'Active'},
    {id:'admin',name:'Protected Administrator',detail:'admin@example.test',status:'Active'}
  ];
  const orders=[{id:'order-a',customer_id:'buyer-a',created_at:'2026-12-18',status:'processing',payment_status:'paid',total:'135.25',active_total:'125.25',address:{address:'Connected Street',area:'Bo'}}];
  function render(accounts=buyerAccounts,orderData=orders) {
    const client=new QueryClient({defaultOptions:{queries:{retry:false,gcTime:Infinity}}});clients.push(client);
    client.setQueryData(['admin-buyer-accounts'],accounts);
    client.setQueryData(['seller-account-ids-for-buyers'],new Set(['seller']));
    client.setQueryData(['admin-account-ids-for-buyers'],new Set(['admin']));
    if(orderData)client.setQueryData(['admin-buyer-orders'],orderData);
    client.setQueryData(['admin-notifications'],[]);
    return renderToStaticMarkup(React.createElement(QueryClientProvider,{client},React.createElement(Buyers)));
  }
  const markup=render();
  assert.match(markup,/Buyer Management/);
  assert.match(markup,/<th scope="col">Photo<\/th><th scope="col">Name<\/th>/);
  assert.match(markup,/<td class="buyer-photo-cell">/);
  const tableBody=markup.match(/<tbody>([\s\S]*?)<\/tbody>/)[1];
  for(const row of tableBody.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) assert.equal((row[1].match(/<td[ >]/g)||[]).length,8);
  assert.match(markup,/Total Buyers/);assert.match(markup,/Active Buyers/);assert.match(markup,/Suspended Buyers/);
  assert.match(markup,/Connected Buyer A/);assert.match(markup,/Connected Buyer B/);assert.doesNotMatch(markup,/Excluded Seller/);
  assert.doesNotMatch(markup,/Protected Administrator/);
  assert.match(markup,/Connected Street, Bo/);assert.match(markup,/125\.25/);assert.doesNotMatch(markup,/135\.25/);
  assert.doesNotMatch(markup,/private-a@example/);assert.match(markup,/Showing 1–2 of 2 buyers/);
  assert.match(markup,/is-suspended/);assert.match(markup,/is-active/);
  assert.match(render([]),/No matching buyers/);assert.match(render([]),/Showing 0–0 of 0 buyers/);
  assert.match(render(buyerAccounts,null),/Unavailable/);
  const calls=[];
  globalThis.fetch=async(url,options)=>{
    const parsed=new URL(url);calls.push(parsed.pathname);
    assert.equal(options.headers.Authorization,'Bearer test-only-token');
    const offset=Number(parsed.searchParams.get('offset'));
    let body;
    if(parsed.pathname==='/admin/buyers')body=offset===0?Array.from({length:200},(_,i)=>({...buyerAccounts[0],id:String(i)})):[buyerAccounts[1]];
    else if(parsed.pathname==='/admin/seller-applications')body=[{user_id:'seller'}];
    else if(parsed.pathname==='/admin/records/Admins')body=offset===0?Array.from({length:200},(_,i)=>({id:String(i)})):[{id:'admin'}];
    else if(parsed.pathname==='/admin/orders')body={items:offset===0?Array.from({length:100},(_,i)=>({...orders[0],id:String(i)})):[{...orders[0],id:'last'}],total:101};
    else throw new Error('Unexpected request '+parsed.pathname);
    return new Response(JSON.stringify(body),{status:200});
  };
  assert.equal((await getBuyerAccounts()).length,201);
  assert.equal((await getBuyerOrders()).length,101);
  assert.deepEqual([...await getSellerAccountIds()],['seller']);
  assert.equal((await getProtectedAdminIds()).size,201);
  const writes=[];
  globalThis.fetch=async(url,options)=>{
    assert.equal(new URL(url).pathname,'/admin/users/buyer-a/restriction');
    assert.equal(options.method,'POST');
    assert.equal(options.headers.Authorization,'Bearer test-only-token');
    const body=JSON.parse(options.body);writes.push(body);
    return new Response(JSON.stringify({user_id:'buyer-a',blocked:body.blocked}),{status:200});
  };
  assert.equal((await saveBuyerRestriction('buyer-a',true,'  Reviewed account  ')).blocked,true);
  assert.deepEqual(writes[0],{blocked:true,reason:'Reviewed account'});
  assert.equal((await saveBuyerRestriction('buyer-a',false,'Access restored')).blocked,false);
  await assert.rejects(saveBuyerRestriction('buyer-a',true,'  '),/Enter a reason/);
  assert.equal(writes.length,2);
  globalThis.fetch=async()=>new Response(JSON.stringify({user_id:'buyer-a',blocked:false}),{status:200});
  await assert.rejects(saveBuyerRestriction('buyer-a',true,'Reason'),/could not be confirmed/);
  globalThis.fetch=async()=>new Response(JSON.stringify({error:'Administrator accounts cannot be restricted here.'}),{status:403});
  await assert.rejects(saveBuyerRestriction('buyer-a',true,'Reason'),/Administrator accounts/);
  globalThis.fetch=async()=>new Response(JSON.stringify({error:'Service unavailable'}),{status:503});
  await assert.rejects(getBuyerAccounts(),/Service unavailable/);
  console.log('Passed: buyer counts, seller/admin exclusion, table columns, order totals, addresses, pagination, suspend/reactivate contracts, required reasons, response verification and server error propagation. No real accounts changed.');
} finally {
  globalThis.fetch=originalFetch;clients.forEach(client=>client.clear());await server.close();
}
