import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createServer } from 'vite';

const server = await createServer({ configFile: false, server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
try {
  const { DisputeControls } = await server.ssrLoadModule('/src/components/PlatformControls.tsx');
  const render = () => renderToStaticMarkup(React.createElement(QueryClientProvider, { client }, React.createElement(DisputeControls)));
  client.setQueryData(['admin-disputes', 0], [{ id: 'dispute-1', order_id: 'order-1', customer_id: 'buyer-1', seller_id: 'seller-1', status: 'open', reason: 'Wrong item received <script>', response: 'Checking the shipment' }]);
  const open = render();
  for (const value of ['Buyer complaint', 'Wrong item received &lt;script&gt;', 'Checking the shipment', 'buyer-1', 'seller-1', 'Resolve dispute', 'Reject dispute']) assert.ok(open.includes(value), value);
  assert.match(open, /disabled="">Resolve dispute/);
  assert.match(open, /disabled="">Reject dispute/);
  client.setQueryData(['admin-disputes', 0], [{ id: 'dispute-1', order_id: 'order-1', status: 'resolved', reason: 'Wrong item', resolution: 'Replacement arranged' }]);
  const resolved = render();
  assert.ok(resolved.includes('Replacement arranged'));
  assert.ok(!resolved.includes('Resolve dispute'));
  client.setQueryData(['admin-disputes', 0], []);
  assert.ok(render().includes('No disputes.'));
  console.log('Dispute rendering checks passed: details, escaping, decision validation, resolved state, empty state.');
} finally {
  client.clear();
  await server.close();
}
