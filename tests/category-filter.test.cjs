const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('fs'),ts=require('typescript');
const chair={id:'chair',name:'Chair',description:'Wood',category:'Furniture'};
const phone={id:'phone',name:'Phone',description:'Mobile',category:'Electronics'};
function load(query,cached=[chair,phone],inspect=()=>{}) {
 const mocks={
 '../api/money':{},'../api/cloud':{apiUrl:'https://example.invalid'},'../api/products':{},react:{},
 'react-native':{StyleSheet:{create:x=>x}},'@expo/vector-icons/Ionicons':{},
 '@tanstack/react-query':{useInfiniteQuery:options=>{inspect(options);return query},useQueryClient:()=>({getQueriesData:()=>[['key',{pages:[{items:cached}]}]]})},
 '../store/useAppStore':{},'../store/useSellerStore':{useSellerStore:fn=>fn({products:[]})},
 '../store/useCatalogStore':{useCatalogStore:fn=>fn({products:cached,cachedAt:Date.now()}),getFreshCatalog:p=>p},'../theme':{colors:{}}
 };
 const exports={};
 const code=ts.transpileModule(fs.readFileSync('src/components/Commerce.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}}).outputText;
 new Function('require','exports',code)(id=>{assert.ok(id in mocks,id);return mocks[id]},exports);
 return exports.useProducts;
}
test('category tap immediately shows only matching cached products, never previous-category results',()=>{
 const hook=load({data:{pages:[{items:[phone]}]},isPlaceholderData:true,isFetching:true,hasNextPage:true});
 const result=hook('','Furniture');
 assert.deepEqual(result.data,[chair]);assert.equal(result.hasNextPage,false);
 assert.deepEqual(hook('','All').data,[chair,phone]);
});
test('fresh server results replace cached previews, including empty categories',()=>{
 const hook=load({data:{pages:[{items:[]}]},isPlaceholderData:false,isFetching:false});
 assert.deepEqual(hook('','Furniture').data,[]);
});
test('uncached category shows loading instead of unrelated products',()=>{
 const hook=load({isFetching:true},[phone]);
 const result=hook('','Furniture');assert.deepEqual(result.data,[]);assert.equal(result.isPending,true);
});
test('cached previews respect search text and do not duplicate products',()=>{
 const hook=load({isFetching:true},[chair,phone,chair]);
 assert.deepEqual(hook('wood','Furniture').data,[chair]);
 assert.deepEqual(hook('phone','Furniture').data,[]);
});

test('catalog avoids focus/reconnect refreshes and keeps existing products during a background fetch',()=>{
 const hook=load({data:{pages:[{items:[phone]}]},isPlaceholderData:false,isFetching:true},[],options=>{
  assert.equal(options.refetchOnWindowFocus,false);
  assert.equal(options.refetchOnReconnect,false);
  assert.notEqual(options.refetchOnMount,false);
  assert.equal(options.enabled,true);
 });
 const result=hook('','All');
 assert.deepEqual(result.data,[phone]);
 assert.equal(result.isPending,false);
});
