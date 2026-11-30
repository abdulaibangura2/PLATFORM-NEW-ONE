const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const validProductDraft = () => ({ name: 'Samsung Galaxy S24', category: 'Electronics', price: '8500000', stock: '10', deliveryFee: '0', condition: 'New', description: '', images: [] });
function loadTs(relativePath, cache = new Map(), mocks = new Map()) {
  const filename = path.resolve(relativePath);
  if (cache.has(filename)) return cache.get(filename).exports;
  const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = new Module(filename, module);
  cache.set(filename, mod);
  mod.filename = filename;
  mod.paths = Module._nodeModulePaths(path.dirname(filename));
  const nativeRequire = mod.require.bind(mod);
  mod.require = (id) => {
    if (mocks.has(id)) return mocks.get(id);
    const source = path.resolve(path.dirname(filename), `${id}.ts`);
    return id.startsWith('.') && fs.existsSync(source) ? loadTs(source, cache, mocks) : nativeRequire(id);
  };
  mod._compile(compiled, filename);
  return mod.exports;
}
test('reference cart totals, quantity changes, and removal', async () => {
  const { useAppStore } = loadTs('src/store/useAppStore.ts');
  const { getProducts } = loadTs('src/api/products.ts');
  const products = await getProducts();
  const subtotal = () => useAppStore.getState().cart.reduce((n, item) => n + products.find(p => p.id === item.productId).amount * item.quantity, 0);
  assert.equal(subtotal(), 18270000);
  assert.equal(subtotal() + 50000, 18320000);
  useAppStore.getState().addToCart('1');
  assert.equal(useAppStore.getState().cart.find(i => i.productId === '1').quantity, 2);
  assert.equal(subtotal(), 24210000);
  useAppStore.getState().setQuantity('1', 1);
  assert.equal(subtotal(), 18270000);
  useAppStore.getState().setQuantity('1', -1);
  assert.equal(useAppStore.getState().cart.some(i => i.productId === '1'), false);
  for (const item of [...useAppStore.getState().cart]) useAppStore.getState().setQuantity(item.productId, 0);
  assert.equal(subtotal(), 0);
});
test('auction bids enforce the current minimum and reject expired or invalid bids', () => {
  const { useAppStore } = loadTs('src/store/useAppStore.ts');
  const { auction } = loadTs('src/api/account.ts');
  const now = Date.now();
  useAppStore.setState({ auctionEndsAt: now + 60000 });
  const initialMinimum = auction.startingBid + auction.increment;
  assert.ok(useAppStore.getState().placeDemoBid(initialMinimum - 1, now));
  assert.ok(useAppStore.getState().placeDemoBid(NaN, now));
  assert.equal(useAppStore.getState().bids.length, 0);
  assert.equal(useAppStore.getState().placeDemoBid(initialMinimum, now), null);
  assert.equal(useAppStore.getState().bids[0].amount, initialMinimum);
  assert.ok(useAppStore.getState().placeDemoBid(initialMinimum, now));
  assert.ok(useAppStore.getState().placeDemoBid(initialMinimum + auction.increment, now + 60000));
  assert.equal(useAppStore.getState().bids.length, 1);
});
test('account preferences persist across navigation and logout clears local account data', () => {
  const { useAppStore } = loadTs('src/store/useAppStore.ts');
  useAppStore.getState().completeRegistration('Test Buyer', 'buyer@example.com');
  useAppStore.getState().setPaymentMethod('bank');
  useAppStore.getState().setDelivery({ name: 'Test Buyer', address: 'Demo street', phone: '+23276000000' });
  useAppStore.getState().markNoticeRead('bid');
  useAppStore.getState().markNoticeRead('bid');
  assert.deepEqual(useAppStore.getState().readNotices, ['bid']);
  useAppStore.getState().setTab('Profile');
  assert.equal(useAppStore.getState().screen, 'profile');
  useAppStore.getState().navigate('home');
  assert.equal(useAppStore.getState().tab, 'Home');
  assert.equal(useAppStore.getState().paymentMethod, 'bank');
  assert.equal(useAppStore.getState().delivery.address, 'Demo street');
  useAppStore.getState().logout();
  const state = useAppStore.getState();
  assert.equal(state.screen, 'login');
  assert.equal(state.email, '');
  assert.equal(state.name, '');
  assert.deepEqual(state.cart, []);
  assert.deepEqual(state.bids, []);
  assert.deepEqual(state.readNotices, []);
  assert.notEqual(state.delivery.address, 'Demo street');
});
test('buy now preserves cart and cart checkout clears the single-product override', () => {
  const { useAppStore } = loadTs('src/store/useAppStore.ts');
  const before = structuredClone(useAppStore.getState().cart);
  useAppStore.getState().openProduct('2', 'search');
  assert.equal(useAppStore.getState().screen, 'details');
  assert.equal(useAppStore.getState().productOrigin, 'search');
  useAppStore.getState().startCheckout('2');
  assert.equal(useAppStore.getState().checkoutProductId, '2');
  assert.equal(useAppStore.getState().screen, 'checkout');
  assert.deepEqual(useAppStore.getState().cart, before);
  useAppStore.getState().startCheckout();
  assert.equal(useAppStore.getState().checkoutProductId, null);
});
test('seller registration requires all sections and demo acknowledgments', () => {
  const { useSellerStore } = loadTs('src/store/useSellerStore.ts');
  assert.equal(useSellerStore.getState().finishRegistration(), false);
  for (const section of ['personal', 'business', 'bank', 'shop', 'identity', 'terms']) useSellerStore.getState().saveSection(section, {});
  assert.equal(useSellerStore.getState().finishRegistration(), false);
  useSellerStore.getState().saveSection('identity', { identityDemo: true });
  useSellerStore.getState().saveSection('terms', { acceptedTerms: true });
  assert.equal(useSellerStore.getState().finishRegistration(), true);
  assert.equal(useSellerStore.getState().completed.length, 6);
});
test('seller products validate images, price and stock and select the new auction product', () => {
  const { useSellerStore } = loadTs('src/store/useSellerStore.ts');
  assert.ok(useSellerStore.getState().saveProduct());
  const draft = { ...validProductDraft(), images: ['file:///demo/photo.jpg'] };
  useSellerStore.getState().setProductDraft({ ...draft, stock: '1.5' });
  assert.ok(useSellerStore.getState().saveProduct());
  useSellerStore.getState().setProductDraft({ ...draft, price: '-1' });
  assert.ok(useSellerStore.getState().saveProduct());
  useSellerStore.getState().setProductDraft(draft);
  assert.equal(useSellerStore.getState().saveProduct(), null);
  const state = useSellerStore.getState(), product = state.products.at(-1);
  assert.equal(product.name, 'Samsung Galaxy S24');
  assert.equal(product.price, 8500000);
  assert.equal(product.stock, 10);
  assert.equal(state.auctionDraft.productId, product.id);
});
test('seller delivery fees allow free delivery, reject invalid amounts and save with the product', () => {
  const { useSellerStore } = loadTs('src/store/useSellerStore.ts');
  const draft = { ...validProductDraft(), images: ['file:///demo/photo.jpg'] };
  for (const deliveryFee of ['', '-1', '1.5', 'abc', '9007199254740992']) {
    useSellerStore.getState().setProductDraft({ ...draft, deliveryFee });
    assert.match(useSellerStore.getState().saveProduct(), /delivery fee/);
  }
  for (const deliveryFee of ['0', '50']) {
    useSellerStore.getState().setProductDraft({ ...draft, deliveryFee });
    assert.equal(useSellerStore.getState().saveProduct(), null);
    assert.equal(useSellerStore.getState().products.at(-1).deliveryFee, Number(deliveryFee));
  }
});
test('seller auctions reject past, reversed and nonexistent dates without creating records', () => {
  const { useSellerStore, newAuctionDraft, parseSellerDate } = loadTs('src/store/useSellerStore.ts');
  const available = useSellerStore.getState().products.find(p => p.stock > 0 && !p.archived);
  const draft = newAuctionDraft(available.id), now = Date.now();
  const initialCount = useSellerStore.getState().auctions.length;
  assert.ok(Number.isNaN(parseSellerDate('2027-02-30 10:00')));
  useSellerStore.getState().setAuctionDraft({ ...draft, endDate: draft.startDate });
  assert.ok(useSellerStore.getState().createAuction(now));
  useSellerStore.getState().setAuctionDraft({ ...draft, startDate: '2024-04-01 10:00', endDate: '2024-04-07 10:00' });
  assert.ok(useSellerStore.getState().createAuction(now));
  useSellerStore.getState().setAuctionDraft({ ...draft, increment: '0' });
  assert.ok(useSellerStore.getState().createAuction(now));
  assert.equal(useSellerStore.getState().auctions.length, initialCount);
  useSellerStore.getState().setAuctionDraft(draft);
  assert.equal(useSellerStore.getState().createAuction(now), null);
  const created = useSellerStore.getState().auctions.at(-1);
  assert.equal(created.startingPrice, 6000000);
  assert.equal(created.increment, 250000);
  assert.ok(created.endsAt > created.startsAt);
  useSellerStore.getState().reset();
  assert.equal(useSellerStore.getState().auctions.length, initialCount + 1);
});
test('seller inventory edits reject invalid values and zero stock cannot start a new auction', () => {
  const { useSellerStore, newAuctionDraft } = loadTs('src/store/useSellerStore.ts');
  const product = useSellerStore.getState().products.find(p => !p.archived);
  assert.ok(useSellerStore.getState().updateProduct(product.id, { price: -1, stock: 2 }));
  assert.equal(useSellerStore.getState().products.find(p => p.id === product.id).price, product.price);
  assert.ok(useSellerStore.getState().updateProduct(product.id, { price: 1230000, stock: 1.5 }));
  assert.equal(useSellerStore.getState().updateProduct(product.id, { price: 1230000, stock: 0 }), null);
  const edited = useSellerStore.getState().products.find(p => p.id === product.id);
  assert.equal(edited.stock, 0);
  assert.equal(edited.price, 1230000);
  useSellerStore.getState().setAuctionDraft(newAuctionDraft(product.id));
  assert.ok(useSellerStore.getState().createAuction());
});
test('seller auction status handles start and end boundaries and orders contain all preview statuses', async () => {
  const { sellerAuctionState, getSellerOrders, sellerFixtures } = loadTs('src/api/seller.ts');
  const base = { startsAt: 1000, endsAt: 2000 };
  assert.equal(sellerAuctionState(base, 999).status, 'Scheduled');
  assert.equal(sellerAuctionState(base, 1000).status, 'Active');
  assert.equal(sellerAuctionState(base, 1999).status, 'Active');
  assert.deepEqual(sellerAuctionState(base, 2000), { status: 'Ended', label: 'Ended' });
  const fixtures = sellerFixtures(1000000);
  assert.equal(fixtures.products.filter(p => !p.archived).length, 4);
  assert.equal(fixtures.auctions.length, 4);
  for (const auction of fixtures.auctions) assert.ok(fixtures.products.some(p => p.id === auction.productId));
  const orders = await getSellerOrders();
  assert.equal(new Set(orders.map(o => o.id)).size, orders.length);
  assert.deepEqual(orders.slice(0, 3).map(o => o.status), ['Processing', 'Shipped', 'Pending']);
  assert.ok(orders.some(o => o.status === 'Delivered'));
});
test('seller notification reads are idempotent and preferences reset on logout', async () => {
  const { useSellerStore } = loadTs('src/store/useSellerStore.ts');
  const { getSellerNotifications } = loadTs('src/api/seller.ts');
  const notices = await getSellerNotifications();
  assert.equal(notices.length, 5);
  assert.equal(new Set(notices.map(n => n.id)).size, 5);
  useSellerStore.getState().markNoticeRead(notices[0].id);
  useSellerStore.getState().markNoticeRead(notices[0].id);
  assert.deepEqual(useSellerStore.getState().readNotices, [notices[0].id]);
  useSellerStore.getState().setShowReadNotices(false);
  assert.equal(notices.filter(n => !useSellerStore.getState().readNotices.includes(n.id)).length, 4);
  useSellerStore.getState().reset();
  assert.deepEqual(useSellerStore.getState().readNotices, []);
  assert.equal(useSellerStore.getState().showReadNotices, true);
});
test('seller business information edits preserve bank details and verification requirements', () => {
  const { useSellerStore } = loadTs('src/store/useSellerStore.ts');
  const bankName = useSellerStore.getState().registration.bankName;
  useSellerStore.getState().saveSection('personal', { fullName: 'New Seller', email: 'seller@example.com' });
  useSellerStore.getState().saveSection('business', { businessName: 'New Business' });
  useSellerStore.getState().saveSection('shop', { shopName: 'New Shop', shopAddress: 'Demo address' });
  const state = useSellerStore.getState();
  assert.equal(state.registration.fullName, 'New Seller');
  assert.equal(state.registration.shopName, 'New Shop');
  assert.equal(state.registration.bankName, bankName);
  assert.equal(state.finishRegistration(), false);
  useSellerStore.getState().reset();
  assert.notEqual(useSellerStore.getState().registration.email, 'seller@example.com');
});

test('customer catalog shows saved products and follows inventory changes without duplicates', async () => {
  const cache = new Map();
  const { getProducts } = loadTs('src/api/products.ts', cache);
  const { useSellerStore } = loadTs('src/store/useSellerStore.ts', cache);
  const { useAppStore } = loadTs('src/store/useAppStore.ts', cache);
  const draft = { ...validProductDraft(), name: 'Customer visible phone', description: 'Seller description', condition: 'Used', deliveryFee: '25', images: ['file:///demo/new-phone.jpg', 'file:///demo/back.jpg'] };
  useSellerStore.getState().setProductDraft(draft);
  assert.equal(useSellerStore.getState().saveProduct(), null);
  const id = useSellerStore.getState().products.at(-1).id;
  let products = await getProducts();
  const product = products.find(p => p.id === id);
  assert.equal(product.name, draft.name);
  assert.equal(product.image, draft.images[0]);
  assert.deepEqual(product.images, draft.images);
  assert.equal(product.description, draft.description);
  assert.equal(product.condition, 'Used');
  assert.equal(product.deliveryFee, 25);
  assert.equal(new Set(products.map(p => p.id)).size, products.length);
  useAppStore.getState().logout();
  assert.ok((await getProducts()).some(p => p.id === id));
  useSellerStore.getState().updateProduct(id, { price: 700, stock: 2 });
  assert.equal((await getProducts()).find(p => p.id === id).amount, 630);
  useSellerStore.getState().updateProduct(id, { price: 700, stock: 0 });
  assert.equal((await getProducts()).some(p => p.id === id), false);
  useSellerStore.setState(state => ({ products: state.products.map(p => p.id === '1' ? { ...p, archived: true } : p) }));
  assert.equal((await getProducts()).some(p => p.id === '1'), false);
});


test('new products appear first and survive a browser reload; home clears stale filters', async () => {
  const saved = new Map();
  const previous = global.localStorage;
  global.localStorage = {
    getItem: key => saved.get(key) ?? null,
    setItem: (key, value) => saved.set(key, value),
    removeItem: key => saved.delete(key),
  };
  try {
    const cache = new Map();
    const { useSellerStore } = loadTs('src/store/useSellerStore.ts', cache);
    const { useAppStore } = loadTs('src/store/useAppStore.ts', cache);
    const { getProducts } = loadTs('src/api/products.ts', cache);
    useAppStore.getState().setCategory('Fashion');
    useSellerStore.getState().setProductDraft({ ...validProductDraft(),
      name: 'Freshly added phone', images: ['data:image/jpeg;base64,dGVzdA=='] });
    assert.equal(useSellerStore.getState().saveProduct(), null);
    const product = (await getProducts())[0];
    assert.equal(product.name, 'Freshly added phone');
    useAppStore.getState().navigate('home');
    assert.equal(useAppStore.getState().category, 'All');
    const { getProducts: reloadedProducts } = loadTs('src/api/products.ts', new Map());
    assert.equal((await reloadedProducts())[0].id, product.id);
    assert.equal((await reloadedProducts())[0].image, product.image);
  } finally {
    if (previous === undefined) delete global.localStorage;
    else global.localStorage = previous;
  }
});


test('seller store initializes in native runtime where window has no browser events', () => {
  const previous = global.window;
  global.window = {};
  try {
    const { useSellerStore } = loadTs('src/store/useSellerStore.ts');
    assert.ok(useSellerStore.getState().products.length > 0);
  } finally {
    if (previous === undefined) delete global.window;
    else global.window = previous;
  }
});


test('Android Airmax product and selected photo survive a fresh store and customer login', async () => {
  const files = new Map([['file:///cache/airmax.jpg', 'airmax photo']]);
  class Directory {
    constructor(...parts) { this.uri = parts.map(p => p.uri ?? p).join('/'); }
    create() {}
  }
  class File {
    constructor(...parts) { this.uri = parts.map(p => p.uri ?? p).join('/'); }
    get exists() { return files.has(this.uri); }
    textSync() { return files.get(this.uri); }
    write(value) { files.set(this.uri, value); }
    delete() { files.delete(this.uri); }
    async copy(destination) { files.set(destination.uri, files.get(this.uri)); }
  }
  const mocks = new Map([['expo-file-system', { File, Directory, Paths: { document: 'file:///documents' } }]]);
  const native = loadTs('src/store/inventoryStorage.native.ts', new Map(), mocks);
  mocks.set('./inventoryStorage', native);
  const cache = new Map();
  const { useSellerStore } = loadTs('src/store/useSellerStore.ts', cache, mocks);
  const image = await native.preserveProductImage('file:///cache/airmax.jpg');
  assert.ok(image.startsWith('file:///documents/product-photos/'));
  assert.equal(await native.preserveProductImage(image), image);
  const draft = { ...validProductDraft(), name: 'Airmax', category: 'Fashion', images: [image] };
  useSellerStore.getState().setProductDraft(draft);
  assert.equal(useSellerStore.getState().saveProduct(), null);
  const id = useSellerStore.getState().products.at(-1).id;
  files.delete('file:///cache/airmax.jpg');
  const freshCache = new Map();
  const { useAppStore } = loadTs('src/store/useAppStore.ts', freshCache, mocks);
  const { getProducts } = loadTs('src/api/products.ts', freshCache, mocks);
  useAppStore.getState().completeRegistration('Customer');
  let product = (await getProducts())[0];
  assert.equal(product.id, id);
  assert.equal(product.name, 'Airmax');
  assert.equal(product.image, image);
  assert.equal(files.get(product.image), 'airmax photo');
  useAppStore.getState().logout();
  product = (await getProducts()).find(p => p.id === id);
  assert.ok(product);
});


test('uploaded listings remain stored throughout logout, session reset and restart', async () => {
  const writes = [];
  const stored = new Map();
  const storage = {
    getItem: key => stored.get(key) ?? null,
    setItem: (key, value) => { stored.set(key, value); writes.push(JSON.parse(value)); },
    removeItem: key => stored.delete(key),
  };
  const mocks = new Map([['./inventoryStorage', { inventoryStorage: storage }]]);
  const cache = new Map();
  const { useSellerStore } = loadTs('src/store/useSellerStore.ts', cache, mocks);
  const { useAppStore } = loadTs('src/store/useAppStore.ts', cache, mocks);
  useSellerStore.getState().setProductDraft({ ...validProductDraft(),
    name: 'Permanent marketplace listing', images: ['https://example.com/product.jpg'] });
  assert.equal(useSellerStore.getState().saveProduct(), null);
  const id = useSellerStore.getState().products.at(-1).id;
  const savedAt = writes.length;
  useAppStore.getState().logout();
  useSellerStore.getState().reset();
  for (const write of writes.slice(savedAt)) {
    assert.ok(write.state.products.some(product => product.id === id), 'logout must never overwrite saved listings');
  }
  const freshCache = new Map();
  const { getProducts } = loadTs('src/api/products.ts', freshCache, mocks);
  assert.ok((await getProducts()).some(product => product.id === id));
});


test('adding several products keeps every existing listing and photo after logout and reload', async () => {
  const stored = new Map();
  const storage = {
    getItem: key => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, value),
    removeItem: key => stored.delete(key),
  };
  const mocks = new Map([['./inventoryStorage', { inventoryStorage: storage }]]);
  const cache = new Map();
  const { useSellerStore } = loadTs('src/store/useSellerStore.ts', cache, mocks);
  const { getProducts } = loadTs('src/api/products.ts', cache, mocks);
  const before = await getProducts();
  const added = [];
  for (const name of ['Airmax', 'Second product', 'Third product']) {
    useSellerStore.getState().setProductDraft({ ...validProductDraft(), name, images: [`file:///documents/${name}.jpg`] });
    assert.equal(useSellerStore.getState().saveProduct(), null);
    added.push(useSellerStore.getState().products.at(-1));
    const visible = await getProducts();
    for (const product of [...before, ...added]) {
      const current = visible.find(item => item.id === product.id);
      assert.ok(current, `${product.name} must remain visible`);
      assert.equal(current.image, product.image ?? product.images[0]);
    }
  }
  const { useAppStore } = loadTs('src/store/useAppStore.ts', cache, mocks);
  useAppStore.getState().logout();
  const { getProducts: reloaded } = loadTs('src/api/products.ts', new Map(), mocks);
  const visible = await reloaded();
  assert.equal(visible.length, before.length + added.length);
  for (const product of added) assert.ok(visible.some(item => item.id === product.id));
});


test('Android photo upload uses the bundled file reader without browser globals or dynamic imports', async () => {
  const originalLocation = global.location;
  delete global.location;
  class File {
    constructor(uri) { this.uri = uri; }
    get exists() { return true; }
    get type() { return 'image/jpeg'; }
    async base64() { return 'cGhvdG8='; }
  }
  try {
    const mocks = new Map([['expo-file-system', { File }]]);
    const { readUploadImage } = loadTs('src/api/uploadImageData.native.ts', new Map(), mocks);
    assert.deepEqual(await readUploadImage('file:///documents/profile.jpg'), {base64:'cGhvdG8=',contentType:'image/jpeg'});
    assert.deepEqual(await readUploadImage('data:image/png;base64,cGhvdG8='), {base64:'cGhvdG8=',contentType:'image/png'});
    const source = fs.readFileSync(path.resolve('src/api/uploadImageData.native.ts'), 'utf8');
    assert.doesNotMatch(source, /import\s*\(/);
  } finally { if(originalLocation !== undefined)global.location=originalLocation; }
});

test('photo is read before signup and a resumed signup uploads the photo after verification', async () => {
  const originalFetch=global.fetch, previousUrl=process.env.EXPO_PUBLIC_API_URL;
  process.env.EXPO_PUBLIC_API_URL='http://test.invalid';
  const calls=[];
  const profile={name:'Registered name',email:'buyer@example.com',businessName:'',profilePhoto:''};
  const mocks=new Map([['./uploadImageData',{ readUploadImage:async uri=>{calls.push('photo-read');if(uri==='broken')throw new Error('Unreadable photo');return {base64:'cGhvdG8=',contentType:'image/jpeg'};} }]]);
  global.fetch=async(url,options)=>{
    const route=new URL(url).pathname; calls.push(route);
    const data=route==='/auth/register'?{token:'test-session',profile:{...profile}}:route==='/uploads'?{key:'users/test/photo'}:{url:'data:image/jpeg;base64,cGhvdG8='};
    return {ok:true,json:async()=>data};
  };
  try {
    const { cloudAuth }=loadTs('src/api/cloud.ts',new Map(),mocks);
    const values={email:profile.email,password:'correct-password',role:'customer'};
    await assert.rejects(cloudAuth(true,values,'broken'),/Unreadable/);
    assert.deepEqual(calls,['photo-read']);calls.length=0;
    const restored=await cloudAuth(true,values,'file:///profile.jpg');
    assert.deepEqual(calls,['photo-read','/auth/register','/uploads','/profile/photo']);
    assert.equal(restored.name,profile.name);
    assert.equal(restored.profilePhoto,'data:image/jpeg;base64,cGhvdG8=');
  }finally{global.fetch=originalFetch;if(previousUrl===undefined)delete process.env.EXPO_PUBLIC_API_URL;else process.env.EXPO_PUBLIC_API_URL=previousUrl;}
});


test('cloud registration cannot upload a photo or finish until email OTP succeeds',async()=>{
 const previousFetch=global.fetch,previousUrl=process.env.EXPO_PUBLIC_API_URL;
 process.env.EXPO_PUBLIC_API_URL='http://test.invalid';
 const calls=[];let verify;
 const mocks=new Map([
  ['./uploadImageData',{readUploadImage:async()=>({base64:'cGhvdG8=',contentType:'image/jpeg'})}],
  ['../store/useOtpStore',{requestEmailOtp:async(challenge,email)=>{calls.push('otp-prompt');assert.equal(email,'buyer@example.com');return new Promise(resolve=>{verify=resolve;});}}]
 ]);
 global.fetch=async(url)=>{const route=new URL(url).pathname;calls.push(route);return{ok:true,json:async()=>route==='/auth/register'?{otpRequired:true,challengeId:'challenge',email:'buyer@example.com'}:route==='/uploads'?{key:'photo'}:{url:'photo-url'}};};
 try{
  const {cloudAuth}=loadTs('src/api/cloud.ts',new Map(),mocks);
  let finished=false;
  const result=cloudAuth(true,{email:'buyer@example.com',password:'password123',role:'customer'},'photo').then(value=>{finished=true;return value;});
  while(!verify)await new Promise(resolve=>setImmediate(resolve));
  assert.equal(finished,false);assert.deepEqual(calls,['/auth/register','otp-prompt']);
  verify({token:'verified-token',profile:{name:'Buyer',email:'buyer@example.com',profilePhoto:''}});
  const profile=await result;assert.equal(profile.profilePhoto,'photo-url');
  assert.deepEqual(calls,['/auth/register','otp-prompt','/uploads','/profile/photo']);
 }finally{global.fetch=previousFetch;if(previousUrl===undefined)delete process.env.EXPO_PUBLIC_API_URL;else process.env.EXPO_PUBLIC_API_URL=previousUrl;}
});


test('seller dashboard only counts live auctions backed by available products and no cloud sample orders', async () => {
 const previous = process.env.EXPO_PUBLIC_API_URL;
 process.env.EXPO_PUBLIC_API_URL = 'http://cloud.example.invalid';
 try {
  const { activeSellerAuctions, getSellerOrders } = loadTs('src/api/seller.ts',new Map(),new Map([['./cloud',{apiUrl:'http://cloud.example.invalid',cloudRequest:async route=>{assert.equal(route,'/seller/orders');return {items:[]};}}]]));
  const now = 1000;
  const products = [{id:'airmax',stock:2},{id:'snarker',stock:4},{id:'empty',stock:0},{id:'archived',stock:1,archived:true}];
  const auctions = ['airmax','snarker','empty','archived','missing'].map(productId=>({id:productId,productId,startsAt:500,endsAt:2000}));
  auctions.push({id:'ended',productId:'airmax',startsAt:0,endsAt:900},{id:'future',productId:'airmax',startsAt:1500,endsAt:2500});
  assert.deepEqual(activeSellerAuctions(products,auctions,now).map(a=>a.id),['airmax','snarker']);
  assert.deepEqual(await getSellerOrders(),[]);
 } finally {if(previous===undefined)delete process.env.EXPO_PUBLIC_API_URL;else process.env.EXPO_PUBLIC_API_URL=previous;}
});


test('adding a new cloud product inserts it into an empty cart and only succeeds when quantity increases', () => {
 const { useAppStore } = loadTs('src/store/useAppStore.ts');
 useAppStore.setState({cart:[]});
 assert.equal(useAppStore.getState().addToCart('cloud-airmax',2),true);
 assert.deepEqual(useAppStore.getState().cart,[{productId:'cloud-airmax',quantity:1}]);
 assert.equal(useAppStore.getState().addToCart('cloud-airmax',2),true);
 assert.deepEqual(useAppStore.getState().cart,[{productId:'cloud-airmax',quantity:2}]);
 assert.equal(useAppStore.getState().addToCart('cloud-airmax',2),false);
 assert.equal(useAppStore.getState().cart[0].quantity,2);
 assert.match(useAppStore.getState().quantityLimitMessage,/only 2/);
 assert.equal(useAppStore.getState().addToCart('sold-out',0),false);
 assert.equal(useAppStore.getState().cart.some(item=>item.productId==='sold-out'),false);
 useAppStore.getState().setQuantity('cloud-airmax',0);
 assert.deepEqual(useAppStore.getState().cart,[]);
});

test('bulk pricing thresholds, delivery charges, rounding and removal stay consistent', () => {
  const { calculateCartPricing: price } = loadTs('src/components/cartPricing.ts');
  const item = (quantity, amount = 100, deliveryFee = 20) => ({ quantity, product: { amount, deliveryFee } });
  assert.deepEqual(price([]), {count:0,subtotal:0,discountPercent:0,discount:0,deliveryFee:0,total:0});
  assert.equal(price([item(2)]).discountPercent, 0);
  assert.deepEqual(price([item(3)]), {count:3,subtotal:300,discountPercent:5,discount:15,deliveryFee:20,total:305});
  assert.equal(price([item(4)]).discountPercent, 5);
  assert.deepEqual(price([item(5)]), {count:5,subtotal:500,discountPercent:10,discount:50,deliveryFee:20,total:470});
  assert.equal(price([item(2), item(3,200,0)]).total, 740);
  assert.equal(price([item(3,10.81,0)]).total, 30.81);
  assert.equal(price([item(1,100,0)]).deliveryFee, 0);
  assert.equal(price([{quantity:1,product:{amount:100}}]).deliveryFee,50000);
  assert.equal(price([item(0),item(-1)]).total,0);
});


test('legacy preview discount helper does not mutate its source product', async () => {
 const {customerProducts, applyProductDiscount} = loadTs('src/api/products.ts');
 const listings = customerProducts([{id:'new',name:'New listing',price:123.45,stock:1,images:['photo'],deliveryFee:0}]);
 assert.ok(listings.length > 1);
 for(const product of listings) {
   assert.equal(product.amount,Math.round(Math.round(product.originalPrice*100)*0.9)/100);
   assert.match(product.price,/^NLE /);
 }
 assert.equal(listings[0].amount,111.11);
 assert.equal(listings[0].deliveryFee,0);
 const raw={id:'cloud',amount:100,price:'100'};
 assert.equal(applyProductDiscount(raw).amount,90);
 assert.equal(applyProductDiscount(raw).amount,90);
 assert.equal(raw.amount,100);
});

test('connected product pages send pagination, search and category and retain stored prices', async()=>{
 const calls=[];
 const cloud={apiUrl:'http://test.invalid',cloudRequest:async route=>{calls.push(route);return {items:[{id:'stored',name:'Stored product',price:'123.45',amount:'123.45',deliveryFee:'0.50'}],total:25,limit:24,offset:24};}};
 const {getProductPage}=loadTs('src/api/products.ts',new Map(),new Map([['./cloud',cloud]]));
 const page=await getProductPage(24,'phone & case','Home & Living');
 assert.equal(calls[0],'/products?limit=24&offset=24&q=phone%20%26%20case&category=Home%20%26%20Living');
 assert.equal(page.items[0].amount,123.45);
 assert.equal(page.items[0].deliveryFee,0.5);
 assert.equal(page.items[0].originalPrice,undefined);
 assert.equal(page.total,25);
});

test('seller edits send uploaded keys and decimal strings to the REST patch endpoint',async()=>{
 let call;
 const cloud={cloudRequest:async(...args)=>{call=args;return {id:'stored'};}};
 const {editStoredProduct}=loadTs('src/api/sellerProducts.ts',new Map(),new Map([['./cloud',cloud]]));
 await editStoredProduct({id:'stored',name:'Product',category:'Fashion',description:'Description',price:'12.25',stock:4,deliveryFee:'0.10',condition:'New',location:'Freetown',imageKeys:['users/seller/key'],images:['file://temporary']},{stock:0});
 assert.equal(call[0],'/seller/products/stored');
 assert.equal(call[3],'PATCH');
 assert.equal(call[1].price,'12.25');
 assert.equal(call[1].stock,0);
 assert.deepEqual(call[1].images,['users/seller/key']);
 assert.equal(call[1].status,undefined);
});


test('seller login opens dashboard before inventory arrives and safely handles retries and logout', async () => {
 const cache=new Map(); let resolveProducts,rejectProducts;
 const cloud={cloudAuth:async()=>({name:'Seller',email:'seller@example.com',profilePhoto:'',businessName:'Shop'}),cloudRequest:(route)=>route === '/me' ? Promise.resolve({seller_status:'approved'}) : new Promise((resolve,reject)=>{resolveProducts=resolve;rejectProducts=reject;}),cloudLogout:async()=>{}};
 const mocks=new Map([['./cloud',cloud],['../api/cloud',cloud]]);
 const {useAppStore}=loadTs('src/store/useAppStore.ts',cache,mocks);
 const {useSellerStore}=loadTs('src/store/useSellerStore.ts',cache,mocks);
 const {loginAccount,useInventorySync,syncSellerInventory}=loadTs('src/api/loginAccount.ts',cache,mocks);
 useAppStore.setState({screen:'login',email:''});
 const screens=[];const unsubscribe=useAppStore.subscribe((state,previous)=>{if(state.screen !== previous.screen)screens.push(state.screen);});
 try {
  await loginAccount('seller@example.com','password','seller');
  assert.deepEqual(screens,['sellerDashboard']);
  assert.equal(useInventorySync.getState().loading,true);
  assert.deepEqual(useSellerStore.getState().products,[]);
  resolveProducts([{id:'loaded',stock:2}]);await new Promise(resolve=>setImmediate(resolve));
  assert.equal(useSellerStore.getState().products[0].id,'loaded');
  assert.equal(useInventorySync.getState().loading,false);
  const failed=syncSellerInventory();rejectProducts(new Error('Unavailable'));await failed;
  assert.equal(useAppStore.getState().screen,'sellerDashboard');
  assert.equal(useInventorySync.getState().error,'Unavailable');
  const retry=syncSellerInventory();resolveProducts([{id:'retry',stock:1}]);await retry;
  assert.equal(useInventorySync.getState().error,'');
  assert.equal(useSellerStore.getState().products[0].id,'retry');
  const stale=syncSellerInventory();useAppStore.getState().logout();
  resolveProducts([{id:'stale'}]);await stale;
  assert.equal(useSellerStore.getState().products.some(p=>p.id==='stale'),false);
  assert.equal(useInventorySync.getState().loading,false);
  screens.length=0;await loginAccount('seller@example.com','password','customer');
  assert.deepEqual(screens,['sellerDashboard']);
 } finally {unsubscribe();}
});


test('auction date entry accepts mobile punctuation and rejects invalid calendar dates and times', () => {
 const {parseSellerDate:parse,normalizeSellerDate:normalize,validateSellerAuction:validate}=loadTs('src/store/useSellerStore.ts');
 const standard='2026-11-23 13:30';
 for(const input of ['2026-11-23. 13:30','2026-11-23.13:30',' 2026-11-23  13:30 ','2026-11-23T13:30']) {
  assert.equal(parse(input),parse(standard));
  assert.equal(normalize(input),standard);
 }
 for(const input of ['2026-02-30 13:30','2026-11-23 24:00','2026-11-23 13:60','23/11/2026 13:30','2026-13-01 13:30']) assert.ok(Number.isNaN(parse(input)));
 const draft={productId:'p',startingPrice:'2500',increment:'3000',startDate:'2026-11-23. 13:30',endDate:'2026-11-30. 13:54'};
 const products=[{id:'p',stock:1}];
 assert.equal(validate(draft,products,parse('2026-10-23 12:00')),null);
 assert.match(validate({...draft,endDate:standard},products,0),/after/);
 assert.match(validate(draft,products,parse('2026-12-01 12:00')),/future/);
});

test('login signs avatar URLs without downloading photos and avatar failures do not block login', async () => {
 const {pathToFileURL}=require('node:url');
 const {loginPhotoUrl}=await import(pathToFileURL(path.resolve('server/auth-photo.mjs')).href);
 const {S3Client}=require('../server/node_modules/@aws-sdk/client-s3');
 let requests=0;
 const client=new S3Client({region:'us-east-1',endpoint:'https://storage.example.com',forcePathStyle:true,credentials:{accessKeyId:'test-key',secretAccessKey:'test-secret'},requestHandler:{handle:async()=>{requests++;throw new Error('No network expected');}}});
 try {
  const url=new URL(await loginPhotoUrl(client,'private-bucket','users/test/photo'));
  assert.equal(url.pathname,'/private-bucket/users/test/photo');
  assert.equal(url.searchParams.get('X-Amz-Expires'),'3600');
  assert.ok(url.searchParams.get('X-Amz-Signature'));
  assert.equal(requests,0);
  assert.equal(await loginPhotoUrl(client,'private-bucket',''),'');
  const broken=new S3Client({region:'us-east-1',credentials:async()=>{throw new Error('Unavailable');}});
  try {assert.equal(await loginPhotoUrl(broken,'private-bucket','photo'),'');} finally {broken.destroy();}
 } finally {client.destroy();}
});


test('seller login sends unapproved accounts to pending without loading inventory',async()=>{
 const cache=new Map();const calls=[];
 const cloud={cloudAuth:async()=>({name:'Pending seller',email:'pending@example.com',businessName:'Shop',profilePhoto:''}),cloudRequest:async route=>{calls.push(route);return {seller_status:'pending'};},cloudLogout:async()=>{}};
 const mocks=new Map([['./cloud',cloud],['../api/cloud',cloud]]);
 const {useAppStore}=loadTs('src/store/useAppStore.ts',cache,mocks);
 const {loginAccount}=loadTs('src/api/loginAccount.ts',cache,mocks);
 useAppStore.setState({screen:'login'});
 const screens=[];const unsubscribe=useAppStore.subscribe((state,previous)=>{if(state.screen!==previous.screen)screens.push(state.screen);});
 try {await loginAccount('pending@example.com','password','seller');assert.deepEqual(screens,['sellerPending']);assert.deepEqual(calls,['/me']);assert.equal(useAppStore.getState().sellerStatus,'pending');}finally{unsubscribe();}
});

test('pending seller signs out to login and returns to review until approval, including Customer login', async()=>{
 const cache=new Map();let status='pending',logoutCalls=0;
 const cloud={cloudAuth:async()=>({name:'Pending seller',email:'pending@example.com',businessName:'Shop',profilePhoto:''}),cloudRequest:async route=>route==='/me'?{seller_status:status}:[],cloudLogout:async()=>{logoutCalls++;}};
 const mocks=new Map([['./cloud',cloud],['../api/cloud',cloud]]);
 const {useAppStore}=loadTs('src/store/useAppStore.ts',cache,mocks);
 const {loginAccount}=loadTs('src/api/loginAccount.ts',cache,mocks);
 for(const role of ['seller','customer']) {
  await loginAccount('pending@example.com','password',role);
  assert.equal(useAppStore.getState().screen,'sellerPending');
  useAppStore.getState().logout();
  assert.equal(useAppStore.getState().screen,'login');
  assert.equal(useAppStore.getState().email,'');
 }
 assert.equal(logoutCalls,2);
 status='approved';
 await loginAccount('pending@example.com','password','seller');
 assert.equal(useAppStore.getState().screen,'sellerDashboard');
 assert.equal(useAppStore.getState().sellerStatus,'approved');
});

test('back navigation from pending review cannot open the customer dashboard',()=>{
 const cloud={cloudLogout:async()=>{}};
 const {useAppStore}=loadTs('src/store/useAppStore.ts',new Map(),new Map([['../api/cloud',cloud]]));
 useAppStore.setState({screen:'sellerPending',sellerStatus:'pending',email:'pending@example.com'});
 const screens=[];
 const unsubscribe=useAppStore.subscribe(state=>screens.push(state.screen));
 try {
  useAppStore.getState().navigate('home');
  assert.equal(useAppStore.getState().screen,'login');
  assert.equal(useAppStore.getState().email,'');
  assert.deepEqual(screens,['login']);
 } finally {unsubscribe();}
});

test('a delayed logout cannot clear a newer authenticated session', async()=>{
 const originalFetch=global.fetch,previousUrl=process.env.EXPO_PUBLIC_API_URL;
 process.env.EXPO_PUBLIC_API_URL='http://test.invalid';
 let resolveLogout,logins=0;const authenticatedRequests=[];
 global.fetch=async(url,options)=>{
  const route=new URL(url).pathname;
  if(route==='/auth/logout') {authenticatedRequests.push(options.headers.Authorization);return new Promise(resolve=>{resolveLogout=()=>resolve({ok:true,json:async()=>({ok:true})});});}
  if(route==='/auth/login')return {ok:true,json:async()=>({token:`test-session-${++logins}`,profile:{name:'Test',email:'test@example.com',profilePhoto:''}})};
  authenticatedRequests.push(options.headers.Authorization);return {ok:true,json:async()=>({})};
 };
 try{
  const {cloudAuth,cloudLogout,cloudRequest}=loadTs('src/api/cloud.ts');
  await cloudAuth(false,{email:'test@example.com',password:'test-password',role:'customer'});
  const logout=cloudLogout();
  await cloudAuth(false,{email:'test@example.com',password:'test-password',role:'customer'});
  resolveLogout();await logout;
  await cloudRequest('/me');
  assert.deepEqual(authenticatedRequests,['Bearer test-session-1','Bearer test-session-2']);
 }finally{global.fetch=originalFetch;if(previousUrl===undefined)delete process.env.EXPO_PUBLIC_API_URL;else process.env.EXPO_PUBLIC_API_URL=previousUrl;}
});

test('phone startup replaces an inherited old API URL with the current configured URL',async()=>{
 const vm=require('node:vm');let launched;
 const fakeRequire=id=>id==='node:os'?{networkInterfaces:()=>({'Wi-Fi':[{address:'192.168.0.15'}]})}:id==='node:fs'?{existsSync:()=>true,readFileSync:()=> 'EXPO_PUBLIC_API_URL=http://192.168.0.15:8000\n'}:id==='node:child_process'?{spawn:(executable,args,options)=>{launched={args,options};return {on:()=>{}};}}:require(id);
 fakeRequire.resolve=()=>path.resolve('node_modules/expo/package.json');
 vm.runInNewContext(fs.readFileSync('scripts/start-phone.cjs','utf8'),{require:fakeRequire,__dirname:path.resolve('scripts'),URL,AbortSignal,fetch:async()=>({ok:true,json:async()=>({ok:true})}),console,process:{env:{EXPO_PUBLIC_API_URL:'http://192.168.0.15:3001'},execPath:process.execPath,argv:['node','script','--clear'],on:()=>{},exit:()=>{}}});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(launched.options.env.EXPO_PUBLIC_API_URL,'http://192.168.0.15:8000');
 assert.ok(launched.args.includes('--clear'));
});

test('mobile requests distinguish network failure, timeout and server credential rejection',async()=>{
 const originalFetch=global.fetch;
 const {requestJson}=loadTs('src/api/request.ts');
 try{
  global.fetch=async()=>{throw new TypeError('Network request failed');};
  await assert.rejects(requestJson('http://test.invalid',{}),error=>error.code==='NETWORK_ERROR'&&/Wi-Fi/.test(error.message));
  global.fetch=async()=>({ok:false,status:401,json:async()=>({error:'Incorrect email or password.',code:'HTTP_401'})});
  await assert.rejects(requestJson('http://test.invalid',{}),error=>error.code==='HTTP_401'&&error.message==='Incorrect email or password.');
  global.fetch=async(_url,options)=>new Promise((_,reject)=>options.signal.addEventListener('abort',()=>reject(new Error('Aborted'))));
  await assert.rejects(requestJson('http://test.invalid',{},5),error=>error.code==='REQUEST_TIMEOUT');
  global.fetch=async()=>({ok:true,status:200,json:async()=>{throw new SyntaxError('Invalid JSON');}});
  await assert.rejects(requestJson('http://test.invalid',{}),error=>error.code==='INVALID_RESPONSE');
 }finally{global.fetch=originalFetch;}
});


test('server decimal money strings retain every cent without floating point conversion',()=>{
 const {decimalMoney}=loadTs('src/api/money.ts');
 assert.equal(decimalMoney('999999999999999999.99'),'999,999,999,999,999,999.99');
 assert.equal(decimalMoney('10.01'),'10.01');
 assert.equal(decimalMoney('0'),'0.00');
 assert.equal(decimalMoney('-1.50'),'-1.50');
});

test('login uses verified response status without a second account request', async()=>{
 for(const [role,status,screen] of [['customer','approved','sellerDashboard'],['customer','not_submitted','home'],['seller','approved','sellerDashboard'],['seller','pending','sellerPending']]) {
  const cache=new Map();const requests=[];
  const cloud={cloudAuth:async()=>({name:'Test',email:'fast@example.com',profilePhoto:'',businessName:'Shop',loginState:{seller_status:status,account_restricted:false,phone:'123'}}),cloudRequest:async route=>{requests.push(route);if(route==='/me')throw new Error('Redundant account request');return {items:[],total:0}},cloudLogout:async()=>{}};
  const mocks=new Map([['./cloud',cloud],['../api/cloud',cloud],['./queryClient',{queryClient:{prefetchInfiniteQuery:async()=>{}}}]]);
  const {useAppStore}=loadTs('src/store/useAppStore.ts',cache,mocks);
  const {loginAccount}=loadTs('src/api/loginAccount.ts',cache,mocks);
  useAppStore.setState({email:'',screen:'login'});
  await loginAccount('fast@example.com','password',role);
  assert.equal(useAppStore.getState().screen,screen);assert.equal(requests.includes('/me'),false);
 }
});


test('missing and expired catalog snapshots keep a stable identity across repeated reads', () => {
  const { getFreshCatalog } = loadTs('src/store/useCatalogStore.ts');
  const products = [{ id: 'cached-product' }];
  const now = Date.now();
  const missing = getFreshCatalog([], 0);
  const expiredAt = now - 51 * 60 * 1000;
  for (let read = 0; read < 100; read++) {
    assert.strictEqual(getFreshCatalog([], 0), missing);
    assert.strictEqual(getFreshCatalog(products, expiredAt), missing);
    assert.strictEqual(getFreshCatalog(products, now), products);
  }
  assert.deepEqual(missing, []);
  assert.equal(products.length, 1, 'Expiration must not mutate stored products');
});


test('customer opens home before catalog prefetch without waiting for image downloads', async () => {
 const cache = new Map();
 const events = [];
 const cloud = {cloudAuth: async () => ({name:'Customer', email:'warm@example.com', profilePhoto:'https://example.invalid/avatar.jpg', loginState:{seller_status:'not_submitted'}}), cloudRequest: async () => ({}), cloudLogout: async () => {}};
 const mocks = new Map([
  ['./cloud',cloud], ['../api/cloud',cloud],
  ['./queryClient',{queryClient:{prefetchInfiniteQuery: () => {events.push('products'); return new Promise(() => {});}}}],
  ['react-native',{Image:{prefetch: url => {events.push(url); return new Promise(() => {});}}}]
 ]);
 const {useAppStore} = loadTs('src/store/useAppStore.ts',cache,mocks);
 useAppStore.setState({screen:'login',email:''});
 const stop = useAppStore.subscribe(state => {if(state.screen==='home')events.push('home');});
 const {loginAccount} = loadTs('src/api/loginAccount.ts',cache,mocks);
 await loginAccount('warm@example.com','password','customer');
 await Promise.resolve();
 stop();
 assert.equal(useAppStore.getState().screen,'home');
 assert.ok(events.includes('products'));
 assert.ok(events.indexOf('home') < events.indexOf('products'));
 assert.equal(useAppStore.getState().profilePhoto,'https://example.invalid/avatar.jpg');
});


test('approved seller cannot navigate to customer screens and can still log out', () => {
 const {useAppStore,guardSellerScreen} = loadTs('src/store/useAppStore.ts');
 useAppStore.setState({email:'approved@example.com',sellerStatus:'approved',screen:'sellerDashboard'});
 for(const screen of ['home','search','details','cart','checkout','payment','auction','notifications','profile','buyer']) {
  useAppStore.getState().navigate(screen);
  assert.equal(useAppStore.getState().screen,'sellerDashboard');
  assert.equal(guardSellerScreen(screen,'approved','approved@example.com'),'sellerDashboard');
 }
 for(const tab of ['Home','Search','Profile','Bids','Cart']) {
  useAppStore.getState().setTab(tab);
  assert.equal(useAppStore.getState().screen,'sellerDashboard');
 }
 useAppStore.getState().openProduct('test');
 assert.equal(useAppStore.getState().screen,'sellerDashboard');
 useAppStore.getState().startCheckout('test');
 assert.equal(useAppStore.getState().screen,'sellerDashboard');
 useAppStore.getState().navigate('sellerProducts');
 assert.equal(useAppStore.getState().screen,'sellerProducts');
 useAppStore.getState().logout();
 assert.equal(useAppStore.getState().screen,'login');
 assert.equal(guardSellerScreen('home','not_submitted','customer@example.com'),'home');
});
