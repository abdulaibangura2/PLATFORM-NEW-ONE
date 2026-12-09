const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),Module=require('node:module'),ts=require('typescript');
test('seller orders filter loaded records and open details without changing orders',()=>{
 const state=[];let cursor=0;
 const rows=[{id:'paid-order',payment_status:'paid',address:{name:'Aminata'},sellers:[{status:'processing',subtotal:'1200.00',items:[{product:{name:'Camera'},quantity:1}]}]},{id:'unpaid-order',payment_status:'unpaid',address:{name:'Mohamed'},sellers:[{status:'pending_payment',subtotal:'20.00',items:[{product:{name:'Bag'},quantity:2}]}]}];
 const react={createElement:(type,props,...children)=>({type,props:{...props,children}}),useState:initial=>{const i=cursor++;if(state[i]===undefined)state[i]=initial;return[state[i],v=>state[i]=v]}};
 const mocks={'./SellerOrderSummary':{SellerOrderSummary:'SellerOrderSummary'},react,'react-native':{...Object.fromEntries(['View','Text','Pressable','TextInput','ScrollView'].map(x=>[x,x])),StyleSheet:{create:x=>x}},'@expo/vector-icons/Ionicons':'Icon','./SellerUI':{SellerSheet:'SellerSheet'},'../api/money':{decimalMoney:x=>x},'./ReceiptViewer':{ReceiptViewer:'ReceiptViewer'},'./PlatformPanels':{Inbox:'Inbox',DisputePanel:'DisputePanel'},'@tanstack/react-query':{useQuery:()=>({isPending:true}),useQueryClient:()=>({})},'../api/cloud':{cloudRequest:()=>{throw Error('Unexpected mutation')}},'../api/commerce':{useOrders:()=>({data:{pages:[{items:rows}]}})},'./Commerce':{ui:{}},'./GradientButton':{GradientButton:'GradientButton'},'./BuyerOrders':{BuyerOrders:'BuyerOrders'}};
 const mod=new Module('seller-orders');mod.require=id=>{assert.ok(id in mocks,id);return mocks[id]};
 mod._compile(ts.transpileModule(fs.readFileSync('src/components/OrderHistory.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}}).outputText,'seller-orders');
 function render(){cursor=0;const wrapper=mod.exports.OrderHistory({role:'seller'});return wrapper.type(wrapper.props)}
 function find(node,p){if(Array.isArray(node)){for(const n of node){const hit=find(n,p);if(hit)return hit}}else if(node?.props){if(p(node))return node;return find(node.props.children,p)}}
 assert.ok(find(render(),n=>n.props.accessibilityLabel==='View order paid-order'));
 find(render(),n=>n.type==='TextInput').props.onChangeText('Camera');
 assert.equal(find(render(),n=>n.props.accessibilityLabel==='View order unpaid-order'),undefined);
 find(render(),n=>n.props.accessibilityLabel==='View order paid-order').props.onPress();
 assert.equal(find(render(),n=>n.type==='SellerSheet').props.visible,true);
 find(render(),n=>n.type==='SellerSheet').props.onClose();
 assert.equal(find(render(),n=>n.type==='SellerSheet'),undefined);
 find(render(),n=>n.type==='TextInput').props.onChangeText('');
 find(render(),n=>n.type==='Pressable'&&n.props.children.some(c=>c?.props?.children?.includes('Unpaid'))).props.onPress();
 assert.equal(find(render(),n=>n.props.accessibilityLabel==='View order paid-order'),undefined);
 assert.ok(find(render(),n=>n.props.accessibilityLabel==='View order unpaid-order'));
});
