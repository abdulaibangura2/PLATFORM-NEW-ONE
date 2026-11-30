const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');

function setup(status, { fallback = false, authError = false } = {}) {
  const never = new Promise(() => {});
  let resolveMe;
  const me = new Promise(resolve => { resolveMe = resolve; });
  const calls = [];
  const current = { seller_status: status, account_restricted: false, phone: '123' };
  const state = {
    screen: 'login', email: '',
    setSellerStatus(value) { this.sellerStatus = value; },
    completeRegistration(name, email, photo, role) {
      Object.assign(this, { name, email, role, screen: role === 'seller' ? 'sellerDashboard' : role === 'pending' ? 'sellerPending' : 'home' });
    }
  };
  const seller = { products: [], activateSellerAccount() { calls.push('activateSeller'); } };
  const store = value => ({ getState: () => value, setState: update => Object.assign(value, update), subscribe() {} });
  const auth = async () => {
    if (authError) throw new Error('Invalid credentials');
    return { name: 'Test', email: 'test@example.invalid', profilePhoto: 'https://example.invalid/slow.png', ...(fallback ? {} : { loginState: current }) };
  };
  const mocks = {
    './profilePhotoCache': { cacheProfilePhoto: () => never },
    zustand: { create: initialize => store(initialize()) },
    './cloud': { cloudAuth: auth, cloudOtpAuth: auth, cloudRequest: path => { calls.push(path); return path === '/me' ? me : never; } },
    '../store/useAppStore': { useAppStore: store(state) },
    '../store/useSellerStore': { useSellerStore: store(seller) },
    './queryClient': { queryClient: { prefetchInfiniteQuery: () => { calls.push('catalog'); return never; }, getQueryData: () => undefined } },
    './products': { getProductPage: () => never },
    'react-native': { Image: { prefetch: () => never } }
  };
  const compiled = ts.transpileModule(fs.readFileSync('src/api/loginAccount.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const exports = {};
  new Function('require', 'exports', compiled)(id => { assert.ok(mocks[id], id); return mocks[id]; }, exports);
  return { state, seller, calls, exports, resolveMe: () => resolveMe(current) };
}

for (const method of ['loginAccount', 'loginAccountWithEmailCode']) {
  for (const [status, role, screen] of [
    ['not_submitted', 'customer', 'home'],
    ['approved', 'customer', 'sellerDashboard'],
    ['approved', 'seller', 'sellerDashboard'],
    ['pending', 'customer', 'sellerPending'],
    ['rejected', 'seller', 'sellerPending']
  ]) {
    test(`${method}: ${status}/${role} opens without waiting for images or catalog`, async () => {
      const { state, calls, exports } = setup(status);
      let completed = false;
      const args = method === 'loginAccount' ? ['test@example.invalid', 'password', role] : ['test@example.invalid', role];
      exports[method](...args).then(() => { completed = true; });
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(completed, true);
      assert.equal(state.screen, screen);
      assert.equal(calls.includes('catalog'), screen === 'home');
      assert.equal(calls.includes('/seller/products'), screen === 'sellerDashboard');
    });
  }
}

test('fallback account verification still blocks navigation until the server responds', async () => {
  const { state, exports, resolveMe } = setup('approved', { fallback: true });
  const login = exports.loginAccount('test@example.invalid', 'password', 'customer');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(state.screen, 'login');
  resolveMe();
  await login;
  assert.equal(state.screen, 'sellerDashboard');
});

test('failed authentication does not navigate or load catalog data', async () => {
  const { state, calls, exports } = setup('not_submitted', { authError: true });
  await assert.rejects(exports.loginAccount('test@example.invalid', 'wrong', 'customer'), /Invalid credentials/);
  assert.equal(state.screen, 'login');
  assert.deepEqual(calls, []);
});

for (const [label, owner, age, status, reuse] of [
  ['same approved seller', 'test@example.invalid', 1000, 'approved', true],
  ['different seller', 'other@example.invalid', 1000, 'approved', false],
  ['expired snapshot', 'test@example.invalid', 31 * 60_000, 'approved', false],
  ['unowned legacy snapshot', '', 1000, 'approved', false],
  ['approval no longer granted', 'test@example.invalid', 1000, 'pending', false]
]) {
  test(`seller cache: ${label}`, async () => {
    const { seller, calls, exports } = setup(status);
    const products = [{ id: 'cached-product', images: ['https://example.invalid/product.png'] }];
    Object.assign(seller, { products, inventoryOwner: owner, inventoryCachedAt: Date.now() - age });
    await exports.loginAccount('test@example.invalid', 'password', 'seller');
    assert.deepEqual(seller.products, reuse ? products : []);
    assert.equal(calls.includes('/seller/products'), status === 'approved');
  });
}
