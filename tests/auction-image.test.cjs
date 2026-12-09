const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),Module=require('node:module'),ts=require('typescript');
test('auction images prefer fresh URLs, recover with a fallback and retry renewed URLs',()=>{
 let failed=[];
 const react={createElement:(type,props,...children)=>({type,props:{...props,children}}),useState:()=>[failed,value=>{failed=typeof value==='function'?value(failed):value}]};
 const mocks={react,'react-native':{Image:'Image',View:'View',StyleSheet:{create:x=>x}},'@expo/vector-icons/Ionicons':'Icon'};
 const mod=new Module('auction-image');mod.require=id=>mocks[id];
 mod._compile(ts.transpileModule(fs.readFileSync('src/components/AuctionImage.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}}).outputText,'auction-image');
 const render=uri=>mod.exports.AuctionImage({uri,fallbackUri:'cached-product',style:{width:80,height:80}});
 assert.equal(render('fresh-auction').props.source.uri,'fresh-auction');
 render('fresh-auction').props.onError();
 assert.equal(render('fresh-auction').props.source.uri,'cached-product');
 render('fresh-auction').props.onError();
 assert.equal(render('fresh-auction').props.accessibilityLabel,'Auction image unavailable');
 assert.equal(render('renewed-auction').props.source.uri,'renewed-auction');
});
