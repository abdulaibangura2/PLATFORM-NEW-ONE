const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');

function mountNotifications(data,request=async()=>({ok:true})) {
 const state=[true,null],calls=[];
 let index=0,cache=data;
 const react={
  createElement:(type,props,...children)=>({type,props:{...props,children}}),
  useState:initial=>{const slot=index++;if(state[slot]===undefined)state[slot]=initial;return [state[slot],value=>{state[slot]=typeof value==='function'?value(state[slot]):value}];}
 };
 const query={get data(){return cache},isPending:false,isError:false,refetch:async()=>({data:cache})};
 const mocks={
  react,
  '@tanstack/react-query':{useQuery:options=>{calls.push(options.queryFn);return query},useQueryClient:()=>({setQueryData:(_,update)=>{cache=update(cache)}})},
  'lucide-react':{Bell:'Bell'},
  './Modal':{Modal:'Modal'},
  '../api':{api:(...args)=>request(...args)}
 };
 const exports={};
 const source=fs.readFileSync('admin/src/components/AdminNotifications.tsx','utf8');
 const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}}).outputText;
 new Function('require','exports','React',code)(id=>{assert.ok(id in mocks,id);return mocks[id]},exports,react);
 return {render:()=>{index=0;return exports.AdminNotifications()},query,calls,get cache(){return cache}};
}
function nodes(tree,predicate,result=[]) {
 if(Array.isArray(tree)){for(const child of tree)nodes(child,predicate,result)}
 else if(tree?.props){if(predicate(tree))result.push(tree);nodes(tree.props.children,predicate,result)}
 return result;
}
const noticeButtons=tree=>nodes(tree,node=>node.type==='button'&&node.props.className?.includes('notification-item-button'));
const text=tree=>JSON.stringify(tree);
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('admin notification list hides existing read messages and requests unread results',async()=>{
 const calls=[];
 const ui=mountNotifications([{id:'read',title:'Already read',read_at:'2026-12-01',created_at:'2026-12-01'},
  {id:'new',title:'New message',read_at:null,created_at:'2026-12-02'}],async path=>{calls.push(path);return []});
 const tree=ui.render();
 assert.equal(noticeButtons(tree).length,1);
 assert.ok(!text(tree).includes('Already read'));
 assert.ok(text(tree).includes('Notifications (1 unread)'));
 await ui.calls[0]();
 assert.deepEqual(calls,['/admin/notifications?unread_only=true']);
});

test('opening a message removes it from the list while retaining its details',async()=>{
 const calls=[];
 const ui=mountNotifications([{id:'new',title:'New message',read_at:null,created_at:'2026-12-02'}],async(...args)=>{calls.push(args);return {ok:true}});
 noticeButtons(ui.render())[0].props.onClick();
 await tick();
 const tree=ui.render();
 assert.equal(noticeButtons(tree).length,0);
 assert.ok(text(tree).includes('No unread notifications.'));
 assert.ok(text(tree).includes('Notification details'));
 assert.ok(ui.cache[0].read_at);
 assert.equal(calls[0][0],'/me/notifications/new/read');
});

test('failed marking restores the unread message so it is not lost',async()=>{
 const ui=mountNotifications([{id:'new',title:'New message',read_at:null,created_at:'2026-12-02'}],async()=>{throw new Error('Network failure')});
 noticeButtons(ui.render())[0].props.onClick();
 await tick();
 assert.equal(noticeButtons(ui.render()).length,1);
 assert.equal(ui.cache[0].read_at,null);
});

test('delivery summary removes the refunded card and keeps paid and pending totals',()=>{
 const react={createElement:(type,props,...children)=>({type,props:{...props,children}}),useState:value=>[value,()=>{}],useMemo:calculate=>calculate()};
 const mocks={
  react,
  '@tanstack/react-query':{useQuery:({queryKey})=>({isPending:false,isError:false,data:queryKey[0]==='delivery-policy'?{active:true,zones:[{name:'Existing zone'}]}:[
   {id:'paid',status:'delivered',payment_status:'paid',delivery_fee:'12.50',address:{name:'Buyer',area:'Area'},created_at:'2026-12-01'},
   {id:'pending',status:'pending',payment_status:'unpaid',delivery_fee:'7.25',address:{name:'Buyer',area:'Area'},created_at:'2026-12-01'},
   {id:'cancelled',status:'cancelled',payment_status:'unpaid',delivery_fee:'99.00',address:{name:'Buyer',area:'Area'},created_at:'2026-12-01'}
  ]})},
  'lucide-react':{Banknote:'Banknote',CalendarClock:'CalendarClock',MapPin:'MapPin'},
  '../api':{api:async()=>{}},
  '../components/MetricValue':{MetricValue:'MetricValue'},
  '../components/AdminNotifications':{AdminNotifications:'AdminNotifications'}
 };
 const exports={};
 const code=ts.transpileModule(fs.readFileSync('admin/src/pages/DeliveryFees.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}}).outputText;
 new Function('require','exports','React',code)(id=>{assert.ok(id in mocks,id);return mocks[id]},exports,react);
 const tree=exports.DeliveryFees();
 const cards=nodes(tree,node=>node.type==='button'&&node.props.className?.includes('delivery-fees-card'));
 assert.equal(cards.length,3);
 assert.ok(!text(cards).includes('Refunded delivery fees'));
 const values=nodes(cards,node=>node.type==='MetricValue').map(node=>node.props.value);
 assert.deepEqual(values,['1','NLE 12.50','NLE 7.25']);
});
