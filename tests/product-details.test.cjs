const {test}=require('node:test');
const assert=require('node:assert/strict');
const ts=require('typescript');
const fs=require('node:fs');
const Module=require('node:module');
function setup(){
 const state=[],refs=[];let si=0,ri=0;const calls=[],checkouts=[];
 const product={id:'chair',name:'Parlour Chair Set',amount:52.2,price:'NLE 52.20',image:'chair.jpg',stock:5};
 const actions={isPending:false,mutate(input,callbacks){actions.isPending=true;calls.push({input,callbacks});}};
 const react={createElement:(type,props,...children)=>({type,props:{...props,children}}),useEffect(){},useRef(value){const i=ri++;return refs[i]??(refs[i]={current:value})},useState(value){const i=si++;if(!(i in state))state[i]=value;return [state[i],v=>state[i]=v]}};
 const store={selectedProductId:'chair',favorites:[],quantityLimitMessage:'',startCheckout:id=>checkouts.push(id)};
 const mocks={react,'react-native':{StyleSheet:{create:s=>s}},'react-native-safe-area-context':{},'@expo/vector-icons/Ionicons':{},'@tanstack/react-query':{useQuery:()=>({data:product}),useQueryClient:()=>({})},'../api/productPreview':{findProductPreview(){}},'../store/useCatalogStore':{useCatalogStore:()=>[],getFreshCatalog:()=>[]},'../components/CartProductImage':{},'../components/PlatformPanels':{},'../components/SellerUI':{},'../api/commerce':{useCartActions:()=>actions},'../components/Commerce':{useCart:()=>({items:[],count:0})},'../api/cloud':{},'../api/products':{},'../store/useAppStore':{useAppStore:selector=>selector?selector(store):store}};
 const mod=new Module('details');mod.require=id=>{assert.ok(id in mocks,id);return mocks[id]};mod._compile(ts.transpileModule(fs.readFileSync('src/screens/ProductDetailsScreen.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}}).outputText,'details');
 function button(label){si=0;ri=0;const tree=mod.exports.ProductDetailsScreen();function find(n){if(!n)return;if(Array.isArray(n)){for(const c of n){const r=find(c);if(r)return r}}else if(n.props){if(n.props.accessibilityLabel===label)return n;return find(n.props.children)}}return find(tree).props}
 return {button,calls,checkouts,actions};
}
test('Buy Now accepts a tap during addition and waits for success without adding twice',()=>{
 const h=setup();h.button('Add to Cart').onPress();
 assert.equal(h.button('Buy Now').disabled,false);
 h.button('Buy Now').onPress();assert.equal(h.calls.length,1);assert.deepEqual(h.checkouts,[]);
 assert.equal(h.button('Buy Now').disabled,true);
 h.calls[0].callbacks.onSuccess();h.calls[0].callbacks.onSettled();
 assert.deepEqual(h.checkouts,['chair']);
});
test('failed pending addition does not checkout and both buttons become available again',()=>{
 const h=setup();h.button('Add to Cart').onPress();h.button('Buy Now').onPress();
 h.calls[0].callbacks.onSettled();h.actions.isPending=false;
 assert.deepEqual(h.checkouts,[]);assert.equal(h.button('Buy Now').disabled,false);assert.equal(h.button('Add to Cart').disabled,false);
});
test('rapid Add to Cart taps submit only one request',()=>{
 const h=setup();const button=h.button('Add to Cart');button.onPress();button.onPress();assert.equal(h.calls.length,1);
});
