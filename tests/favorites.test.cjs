const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
function setup() {
  let state;
  const requests = [];
  const mocks = {
    zustand: { create: initialize => {
      state = initialize(update => Object.assign(state, typeof update === 'function' ? update(state) : update), () => state);
      return state;
    } },
    '../api/cloud': { apiUrl: 'https://example.invalid', cloudRequest: (path, body) => new Promise((resolve, reject) => requests.push({ path, body, resolve, reject })) },
    '../api/account': { auction: {} }, './useSellerStore': {}
  };
  const compiled = ts.transpileModule(fs.readFileSync('src/store/useAppStore.ts', 'utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
  const exports = {};
  new Function('require', 'exports', compiled)(id => mocks[id], exports);
  state.email = 'buyer@example.invalid';
  return { state, requests };
}
const flush = () => new Promise(resolve => setImmediate(resolve));
test('save responds immediately and rapid toggles reach the server in order', async () => {
  const {state, requests} = setup();
  state.toggleFavorite('p1');
  assert.deepEqual(state.favorites, ['p1']);
  state.toggleFavorite('p1');
  assert.deepEqual(state.favorites, []);
  await flush();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].body.saved, true);
  requests[0].resolve({}); await flush();
  assert.equal(requests.length, 2);
  assert.equal(requests[1].body.saved, false);
  requests[1].resolve({}); await flush();
  assert.deepEqual(state.favorites, []);
});
test('failed save rolls back and reports the failure', async () => {
  const {state, requests} = setup();
  state.toggleFavorite('p1'); await flush();
  requests[0].reject(new Error('Save failed')); await flush();
  assert.deepEqual(state.favorites, []);
  assert.equal(state.accountError, 'Save failed');
});
test('failed removal restores the last confirmed save', async () => {
  const {state, requests} = setup();
  state.toggleFavorite('p1'); state.toggleFavorite('p1'); await flush();
  requests[0].resolve({}); await flush();
  requests[1].reject(new Error('Removal failed')); await flush();
  assert.deepEqual(state.favorites, ['p1']);
});
test('requests from the previous buyer do not change the next buyer', async () => {
  const {state, requests} = setup();
  state.toggleFavorite('p1'); await flush();
  state.email = 'another@example.invalid'; state.favorites = ['p2'];
  requests[0].reject(new Error('Old failure')); await flush();
  assert.deepEqual(state.favorites, ['p2']);
  assert.equal(state.accountError, '');
});
