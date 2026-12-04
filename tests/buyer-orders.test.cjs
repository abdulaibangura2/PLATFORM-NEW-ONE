const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),Module=require('node:module'),ts=require('typescript');
function setup(status='paid') {
 const state=[],requests=[];let cursor=0;
 const order={id:'order-12345',status:status==='paid'?'processing':'pending_payment',payment_status:status,created_at:'2026-12-04',subtotal:'20.00',delivery_fee:'2.00',delivery_discount:'0.00',total:'22.00',active_total:'12.00',address:{name:'Buyer',phone:'123',address:'Street',area:'Bo'},sellers:[]};
 const react={createElement:(type,props,...children)=>({type,props:{...props,children}}),useState:initial=>{const i=cursor++;if(state[i]===undefined)state[i]=initial;return[state[i],v=>state[i]=v]}};
 const mocks={react,'react-native':Object.assign(Object.fromEntries(['View','Text','Modal','ScrollView','Pressable','ActivityIndicator'].map(x=>[x,x])),{StyleSheet:{create:x=>x}}),'react-native-safe-area-context':{SafeAreaView:'SafeAreaView'},'@expo/vector-icons/Ionicons':'Icon','@tanstack/react-query':{useQuery:options=>({data:options.enabled?order:undefined}),useQueryClient:()=>({invalidateQueries:async()=>{}})},'../api/commerce':{useOrders:()=>({data:{pages:[{items:[order]}]}})},'../api/cloud':{cloudRequest:async(path)=>{requests.push(path)}},'../api/money':{decimalMoney:x=>x},'../store/useAppStore':{useAppStore:fn=>fn({email:'buyer@test.invalid'})},'./GradientButton':{GradientButton:'GradientButton'},'./ReceiptViewer':{ReceiptViewer:'ReceiptViewer'},'./PlatformPanels':{Inbox:'Inbox',DisputePanel:'DisputePanel'}};
 const mod=new Module('buyer-orders');mod.require=id=>{assert.ok(id in mocks,id);return mocks[id]};
 mod._compile(ts.transpileModule(fs.readFileSync('src/components/BuyerOrders.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}}).outputText,'buyer-orders');
 function render(){cursor=0;return mod.exports.BuyerOrders()}
 function find(node,predicate){if(Array.isArray(node)){for(const child of node){const found=find(child,predicate);if(found)return found}}else if(node?.props){if(predicate(node))return node;return find(node.props.children,predicate)}}
 const button=title=>find(render(),node=>node.props.title===title||node.props.accessibilityLabel?.startsWith(title));
 function pressText(text){const node=find(render(),n=>n.type==='Pressable'&&JSON.stringify(n.props.children).includes(text));assert.ok(node,text);return node.props.onPress()}
 return {render,find,button,pressText,requests,order};
}
test('buyer opens dedicated details and receipt, then returns to the same order',()=>{
 const app=setup();app.button('View order').props.onPress();
 assert.equal(app.find(app.render(),n=>n.type==='Modal').props.visible,true);
 assert.ok(JSON.stringify(app.render()).includes('Recorded payment total'));
 assert.ok(JSON.stringify(app.render()).includes('SLE 12.00'));
 app.button('View payment receipt').props.onPress();
 assert.equal(app.find(app.render(),n=>n.type==='Modal').props.visible,false);
 const receipt=app.find(app.render(),n=>n.type==='ReceiptViewer');assert.equal(receipt.props.orderId,app.order.id);
 receipt.props.onClose();assert.equal(app.find(app.render(),n=>n.type==='Modal').props.visible,true);
});
test('unpaid cancellation requires explicit confirmation and supports keeping the order',async()=>{
 const app=setup('unpaid');app.button('View order').props.onPress();
 assert.equal(app.button('View payment receipt'),undefined);
 app.pressText('Cancel unpaid order');assert.deepEqual(app.requests,[]);
 app.button('Keep my order').props.onPress();assert.deepEqual(app.requests,[]);
 app.pressText('Cancel unpaid order');await app.pressText('Confirm cancellation');
 assert.deepEqual(app.requests,['/orders/order-12345/cancel']);
});
