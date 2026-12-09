import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createServer } from 'vite';

const server = await createServer({ root: fileURLToPath(new URL('..', import.meta.url)), server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
const originalFetch = globalThis.fetch;
const clients = [];
try {
  const { buildReport, getReportOrders, localDate } = await server.ssrLoadModule('/src/data/reports.ts');
  const { useAdminSession } = await server.ssrLoadModule('/src/api.ts');
  const { Reports } = await server.ssrLoadModule('/src/pages/Reports.tsx');
  useAdminSession.setState({ token: 'report-test-token' });
  const seller = { status: 'delivered', subtotal: '100.10', delivery_fee: '15.50', delivery_discount: '2.25', commission: '5.01', items: [
    { subtotal: '60.05', product: { listing_type: 'sale' } },
    { subtotal: '30.02', product: { listing_type: 'auction' } },
    { subtotal: '10.03', product: {} },
  ] };
  const order = { id: 'delivered-1', status: 'delivered', payment_status: 'paid', created_at: new Date().toISOString(), address: { name: 'Report buyer' }, sellers: [seller, { ...seller, status: 'cancelled' }] };
  const day = localDate(new Date());
  const report = buildReport([order, { ...order, id: 'pending', status: 'pending_confirmation' }, { ...order, id: 'old', created_at: '2000-01-01T12:00:00Z' }], day, day);
  assert.equal(report.goodsSales, 100.10);
  assert.equal(report.deliveryFees, 13.25);
  assert.equal(report.commission, 5.01);
  assert.equal(report.delivered.length, 1);
  assert.deepEqual(report.salesByDay, [{ day, value: 100.10 }]);
  assert.deepEqual(report.purchaseTypes, [{ type: 'sale', value: 60.05 }, { type: 'auction', value: 30.02 }, { type: 'unknown', value: 10.03 }]);
  assert.equal(buildReport([{ ...order, sellers: [{ ...seller, items: [] }] }], day, day).purchaseTypes[0].value, 100.10);
  assert.equal(buildReport([order], '2100-01-01', '').delivered.length, 0);
  assert.throws(() => buildReport([{ ...order, sellers: [{ ...seller, commission: 'invalid' }] }], day, day), /invalid/);

  const offsets = [];
  const signal = new AbortController().signal;
  globalThis.fetch = async (url, options) => {
    assert.equal(options.headers.Authorization, 'Bearer report-test-token');
    assert.equal(options.signal, signal);
    const parsed = new URL(url);
    assert.equal(parsed.pathname, '/admin/orders');
    const offset = Number(parsed.searchParams.get('offset'));
    offsets.push(offset);
    return new Response(JSON.stringify({ items: offset === 0 ? Array.from({ length: 100 }, (_, i) => ({ ...order, id: String(i) })) : [{ ...order, id: '100' }], total: 101 }));
  };
  assert.equal((await getReportOrders(signal)).length, 101);
  assert.deepEqual(offsets, [0, 100]);
  globalThis.fetch = async () => new Response(JSON.stringify({ items: [order], total: 2 }));
  await assert.rejects(getReportOrders(), /overlap/);
  globalThis.fetch = async () => new Response(JSON.stringify({ items: [], total: 1 }));
  await assert.rejects(getReportOrders(), /incomplete/);
  globalThis.fetch = async () => new Response(JSON.stringify({ error: 'Denied' }), { status: 403 });
  await assert.rejects(getReportOrders(), /Denied/);

  function client() {
    const result = new QueryClient({ defaultOptions: { queries: { retry: false, retryOnMount: false, gcTime: Infinity } } });
    clients.push(result);
    result.setQueryData(['admin-notifications'], []);
    result.setQueryData(['admin-report-metadata'], { payments_integrated: false });
    return result;
  }
  const render = cache => renderToStaticMarkup(React.createElement(QueryClientProvider, { client: cache }, React.createElement(Reports)));
  const cache = client();
  let markup = render(cache);
  assert.ok(markup.includes('Loading purchase types...'));
  assert.ok(!markup.includes('No delivered orders in this period.'));
  cache.setQueryData(['admin-report-orders'], [order]);
  markup = render(cache);
  for (const text of ['NLE 100.10', 'NLE 13.25', 'NLE 5.01', 'Fixed price', 'Auction', 'Not recorded', 'View order delivered-1']) assert.ok(markup.includes(text), text);
  assert.equal((markup.match(/aria-haspopup="dialog"/g) || []).length, 4);
  cache.getQueryCache().find({ queryKey: ['admin-report-orders'], exact: true }).setState({ status: 'error', error: new Error('Offline') });
  markup = render(cache);
  assert.ok(markup.includes('Showing the last loaded order records.'));
  assert.ok(markup.includes('NLE 100.10'));
  const failed = client();
  await failed.fetchQuery({ queryKey: ['admin-report-orders'], queryFn: () => Promise.reject(new Error('Offline')) }).catch(() => {});
  markup = render(failed);
  for (const text of ['Sales trend is unavailable.', 'Purchase type data is unavailable.', 'Delivered orders are unavailable.']) assert.ok(markup.includes(text), text);
  assert.ok(!markup.includes('NLE 0.00'));
  cache.setQueryData(['admin-report-orders'], Array.from({ length: 51 }, (_, i) => ({ ...order, id: String(i) })));
  markup = render(cache);
  assert.ok(markup.includes('Page 1 of 2'));
  assert.equal((markup.match(/aria-label="View order /g) || []).length, 50);
  cache.setQueryData(['admin-report-orders'], []);
  assert.ok(render(cache).includes('No delivered orders in this period.'));
  console.log('Passed reports: API pagination/auth, cancelled items, discounts, exact totals, purchase types, date filters, loading/error/stale states and table pagination. HTTP boundary mocked.');
} finally {
  globalThis.fetch = originalFetch;
  clients.forEach(client => client.clear());
  await server.close();
}
