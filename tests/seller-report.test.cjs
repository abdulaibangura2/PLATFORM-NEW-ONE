const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),Module=require('node:module'),ts=require('typescript');
function setup(overrides={}) {
 const report={paid_revenue:'12345.67',paid_commission:'617.28',unpaid_product_total:'800.00',pending_commission:'40.00',pending_earnings:'760.00',order_groups:'12',cancelled_groups:'2',products:8,active_auctions:3,open_disputes:'1',payments_integrated:false};
 let options,refreshes=0;
 const query={data:report,isPending:false,isFetching:false,isError:false,dataUpdatedAt:1,refetch:()=>{refreshes++},...overrides};
 const react={createElement:(type,props,...children)=>typeof type==='function'?type({...props,children}):({type,props:{...props,children}})};
 const money=new Module('money');money._compile(ts.transpileModule(fs.readFileSync('src/api/money.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,'money');
 const mocks={react,'react-native':{...Object.fromEntries(['ActivityIndicator','Pressable','Text','View'].map(n=>[n,n])),StyleSheet:{create:x=>x}},'@expo/vector-icons/Ionicons':'Icon','@tanstack/react-query':{useQuery:o=>{options=o;return query}},'../api/cloud':{cloudRequest:()=>{}},'../api/money':money.exports,'../store/useAppStore':{useAppStore:fn=>fn({email:'seller@test.invalid'})}};
 const mod=new Module('report');mod.require=id=>{assert.ok(id in mocks,id);return mocks[id]};mod._compile(ts.transpileModule(fs.readFileSync('src/components/SellerSalesReport.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}}).outputText,'report');
 const tree=mod.exports.SellerSalesReport();
 function find(node,p){if(Array.isArray(node)){for(const child of node){const hit=find(child,p);if(hit)return hit}}else if(node?.props){if(p(node))return node;return find(node.props.children,p)}}
 const text=JSON.stringify(tree);
 return {tree,text,find,options,refreshes:()=>refreshes};
}
test('report formats server amounts and scopes its cache to the seller',()=>{
 const app=setup();assert.deepEqual(app.options.queryKey,['seller-report','seller@test.invalid']);
 for(const amount of ['12,345.67','617.28','800.00','40.00','760.00'])assert.ok(app.text.includes(amount),amount);
 assert.ok(app.text.includes('All-time performance'));assert.ok(app.text.includes('Payments are simulated.'));
 app.find(app.tree,n=>n.props.accessibilityLabel==='Refresh sales report').props.onPress();assert.equal(app.refreshes(),1);
});
test('loading and failed reports never display fabricated zero sales',()=>{
 const loading=setup({data:undefined,isPending:true,isFetching:true});assert.ok(loading.text.includes('Loading your sales report'));assert.ok(!loading.text.includes('RECORDED PRODUCT SALES'));
 assert.equal(loading.find(loading.tree,n=>n.props.accessibilityLabel==='Refresh sales report').props.disabled,true);
 const error=setup({data:undefined,isError:true});assert.ok(error.text.includes('Your report could not load'));assert.ok(!error.text.includes('RECORDED PRODUCT SALES'));
});
test('failed refresh keeps existing figures with an explicit stale-data message',()=>{
 const app=setup({isError:true});assert.ok(app.text.includes('Showing the last loaded figures'));assert.ok(app.text.includes('12,345.67'));
});
test('report contains no raw text outside native Text components',()=>{
 const app=setup();function walk(node,parent){if(Array.isArray(node))return node.forEach(n=>walk(n,parent));if(typeof node==='string'||typeof node==='number'){assert.equal(parent,'Text');return}if(node?.props)walk(node.props.children,node.type)}walk(app.tree);
});
