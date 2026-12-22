const assert=require('node:assert/strict');
const fs=require('node:fs'),ts=require('typescript');
let state=[],cursor=0;
const react={createElement:(type,props,...children)=>({type,props:{...props,children}}),useState:initial=>{const i=cursor++;if(!(i in state))state[i]=initial;return [state[i],value=>{state[i]=typeof value==='function'?value(state[i]):value;}];},useRef:value=>({current:value}),useEffect:()=>{}};
const store={screen:'login',navigate:()=>{}};
const useAppStore=selector=>selector(store);useAppStore.getState=()=>store;
const native=new Proxy({StyleSheet:{create:x=>x},Platform:{OS:'android'},Keyboard:{dismiss(){}}},{get:(target,key)=>target[key]??key});
const mocks={'../api/cloud':{apiUrl:'http://example.test'},'../api/loginAccount':{loginAccount:async()=>{}},react,'react-native':native,'react-native-safe-area-context':{SafeAreaView:'SafeAreaView',useSafeAreaInsets:()=>({top:0,bottom:0})},'@expo/vector-icons/Ionicons':'Icon','../store/useAppStore':{useAppStore},'../theme':{colors:{}},'expo-linear-gradient':{LinearGradient:'LinearGradient'}};
const exportsObject={};
const code=ts.transpileModule(fs.readFileSync('src/screens/AuthWelcomeScreen.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}}).outputText;
new Function('require','exports',code)(id=>{assert.ok(id in mocks,id);return mocks[id];},exportsObject);
const nodes=[];
function walk(node){if(!node||typeof node!=='object')return;if(Array.isArray(node)){node.forEach(walk);return;}nodes.push(node);walk(node.props?.children);}
function render(){cursor=0;nodes.length=0;walk(exportsObject.AuthWelcomeScreen());return nodes.find(node=>node.type==='TextInput'&&node.props.accessibilityLabel==='Email address');}
let input=render();assert.equal(input.props.secureTextEntry,true);assert.equal(input.props.key,'email-hidden');assert.equal(input.props.autoComplete,'off');assert.equal(input.props.importantForAutofill,'no');assert.equal(input.props.keyboardType,'default');
input.props.onChangeText('buyer@example.test');input=render();assert.equal(input.props.value,'buyer@example.test');assert.equal(input.props.secureTextEntry,true);
nodes.find(node=>node.props?.accessibilityLabel==='Show email address').props.onPress();input=render();assert.equal(input.props.secureTextEntry,false);assert.equal(input.props.key,'email-visible');assert.equal(input.props.value,'buyer@example.test');
nodes.find(node=>node.props?.accessibilityLabel==='Hide email address').props.onPress();input=render();assert.equal(input.props.secureTextEntry,true);assert.equal(input.props.key,'email-hidden');assert.equal(input.props.value,'buyer@example.test');
console.log('Passed: email remains masked while typing, reveal/hide remounts the native input, and the original login value is preserved.');