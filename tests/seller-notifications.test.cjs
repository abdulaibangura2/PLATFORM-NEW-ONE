const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
function setup(request) {
  class ApiRequestError extends Error { constructor(status) { super('Request failed'); this.status = status; } }
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync('src/api/sellerNotificationCount.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  new Function('require', 'exports', code)(id => id === './cloud' ? { cloudRequest: request } : { ApiRequestError }, exports);
  return { load: exports.getSellerUnreadCount, ApiRequestError };
}
test('uses authoritative count on updated servers', async () => {
  const { load } = setup(async path => { assert.equal(path, '/me/notifications/unread-count'); return { count: 123 }; });
  assert.deepEqual(await load(), { count: 123 });
});
test('existing server fallback counts every page and reflects read messages', async () => {
  const calls = []; let read = false; let api;
  api = setup(async path => {
    calls.push(path);
    if (path.endsWith('unread-count')) throw new api.ApiRequestError(404);
    if (path.endsWith('offset=0')) return Array.from({ length: 100 }, (_, i) => ({ read_at: read || i < 20 ? 'read' : null }));
    assert.equal(path, '/me/notifications?limit=100&offset=100');
    return [{ read_at: null }];
  });
  assert.deepEqual(await api.load(), { count: 81 });
  read = true;
  assert.deepEqual(await api.load(), { count: 1 });
  assert.equal(calls.filter(path => path.endsWith('unread-count')).length, 1);
});
test('authentication and connection errors are not treated as zero unread', async () => {
  let api;
  api = setup(async () => { throw new api.ApiRequestError(401); });
  await assert.rejects(api.load(), error => error.status === 401);
});
