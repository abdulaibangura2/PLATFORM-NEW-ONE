const {test}=require('node:test');
const assert=require('node:assert/strict');
const ts=require('typescript'),fs=require('node:fs'),Module=require('node:module');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('test PIN gates payment, stays local, prevents duplicate requests and opens receipts',async()=>{
 const state=[],refs=[],calls=[];let index=0,refIndex=0,resolvePayment;
 let session={selection:'p1',quote:{quote_id:'q1',total:'12.26'},idempotencyKey:'key'};
 const store={email:'buyer@test.test',checkoutProductId:'p1',navigate:()=>{},setProfileSection:()=>{}};
 const react={createElement:(type,props,...children)=>({type,props:{...props,children}}),useState:initial=>{const i=index++;if(state[i]===undefined)state[i]=initial;return [state[i],value=>state[i]=value]},useRef:initial=>{const i=refIndex++;return refs[i]??(refs[i]={current:initial})}};
 const mocks={react,'react-native':{StyleSheet:{create:x=>x},Platform:{OS:'android'}},'expo-linear-gradient':{},'react-native-safe-area-context':{},'@expo/vector-icons/Ionicons':{},'../assets/orange-money-mark.png':1,'../assets/afrimoney-mark.png':2,'../components/ReceiptViewer':{ReceiptViewer:'ReceiptViewer'},'../api/money':{decimalMoney:x=>x},'../theme':{colors:{pink:'#16824e',navy:'#171827'}},'../store/useAppStore':{useAppStore:Object.assign(()=>store,{getState:()=>store})},'@tanstack/react-query':{useQueryClient:()=>({getQueryData:()=>session,removeQueries:()=>{session=undefined},invalidateQueries:async()=>{}})},'../api/cloud':{cloudRequest:async(path,body)=>{calls.push({path,body});if(path==='/orders')return {id:'o1',total:'12.26',active_total:'12.26'};return new Promise(resolve=>resolvePayment=resolve)}}};
 const mod=new Module('payment');mod.require=id=>{assert.ok(id in mocks,id);return mocks[id]};mod._compile(ts.transpileModule(fs.readFileSync('src/screens/PaymentScreen.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}}).outputText,'payment');
 function render(){index=0;refIndex=0;return mod.exports.PaymentScreen()}
 function find(n,p){if(Array.isArray(n)){for(const c of n){const r=find(c,p);if(r)return r}}else if(n?.props){if(p(n))return n;return find(n.props.children,p)}}
 const button=label=>find(render(),n=>n.props.accessibilityLabel===label);
 button('Pay Now').props.onPress();assert.equal(calls.length,0);
 button('OrangeMoney number').props.onChangeText('+232 76 000 000');button('Pay Now').props.onPress();
 assert.ok(button('Four-digit test PIN'));assert.equal(calls.length,0);
 button('Four-digit test PIN').props.onChangeText('12');button('Confirm payment').props.onPress();await tick();assert.equal(calls.length,0);
 button('Four-digit test PIN').props.onChangeText('0000');const confirm=button('Confirm payment');confirm.props.onPress();confirm.props.onPress();await tick();
 assert.deepEqual(calls,[{path:'/orders',body:{quote_id:'q1',idempotency_key:'key'}},{path:'/orders/o1/simulate-payment',body:{provider:'orange',phone:'+23276000000'}}]);
 assert.equal(button('See receipts'),undefined);
 resolvePayment({id:'o1',payment_status:'unpaid'});await tick();
 assert.equal(button('Four-digit test PIN').props.value,'');assert.equal(button('See receipts'),undefined);
 button('Four-digit test PIN').props.onChangeText('9876');button('Confirm payment').props.onPress();await tick();
 assert.equal(calls.filter(c=>c.path==='/orders').length,1);
 resolvePayment({id:'o1',payment_status:'paid',total:'12.26',active_total:'12.26'});await tick();
 button('See receipts').props.onPress();assert.equal(find(render(),n=>n.type==='ReceiptViewer').props.orderId,'o1');
 assert.equal(JSON.stringify(calls).includes('9876'),false);
});
