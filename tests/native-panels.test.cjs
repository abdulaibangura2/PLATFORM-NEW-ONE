const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

function loadPanels(fixture = {}) {
  const queries = [];
  const Fragment = Symbol('Fragment');
  const react = {
    Fragment,
    createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
    useState: initial => [typeof initial === 'function' ? initial() : initial, () => {}],
    useEffect: () => {},
  };
  const result = data => ({ data, isPending: false, isError: false, hasNextPage: false,
    refetch: () => {}, fetchNextPage: () => {}, ...fixture.query });
  const appStore = Object.assign(selector => selector({email:fixture.email||'account@example.invalid'}), {
    getState: () => ({ name: 'Test account' }), setState: () => {},
  });
  const mocks = {
    react,
    'react-native': Object.fromEntries(['View', 'Text', 'TextInput', 'Pressable', 'Switch', 'Image'].map(name => [name, name])),
    '@expo/vector-icons/Ionicons': () => null,
    '@tanstack/react-query': {
      useQuery: options => { queries.push(options); return result(fixture[options.queryKey[0]]); },
      useInfiniteQuery: options => { queries.push(options); return result({ pages: [fixture[options.queryKey[0]] || []] }); },
      useMutation: () => ({ mutate: () => {}, isPending: false, error: fixture.error || null }),
      useQueryClient: () => ({ invalidateQueries: () => {}, setQueryData: () => {} }),
    },
    '../api/cloud': { cloudRequest: () => { throw new Error('No network in rendering tests'); } },
    '../api/commerce': { submissionKey: () => 'test-key' },
    '../store/useAppStore': { useAppStore: appStore },
    '../store/useSellerStore': { useSellerStore: appStore },
    './Commerce': { ui: {} },
    './GradientButton': { GradientButton: ({ title }) => react.createElement('Pressable', null, react.createElement('Text', null, title)) },
  };
  const filename = path.resolve('src/components/PlatformPanels.tsx');
  const compiled = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React },
  }).outputText;
  const mod = new Module(filename, module);
  mod.filename = filename;
  mod.require = id => {
    assert.ok(id in mocks, `Unexpected rendering dependency: ${id}`);
    return mocks[id];
  };
  mod._compile(compiled, filename);
  const strings = [];
  function render(node, insideText = false) {
    if (node === null || node === undefined || typeof node === 'boolean') return;
    if (Array.isArray(node)) { node.forEach(child => render(child, insideText)); return; }
    if (typeof node === 'string' || typeof node === 'number') {
      if (node === '') return;
      assert.ok(insideText, `Native text outside <Text>: ${JSON.stringify(node)}`);
      strings.push(String(node));
      return;
    }
    if (typeof node.type === 'function') { render(node.type(node.props), insideText); return; }
    render(node.props.children, node.type === Fragment ? insideText : node.type === 'Text');
  }
  return { panels: mod.exports, render, strings, queries };
}

test('inbox shows the recipient, listing subject and latest message preview', () => {
  const {panels,render,strings}=loadPanels({conversations:[{id:'thread',product_id:'item',counterparty_name:'Listing owner',subject:'Stored listing',last_message:'Buyer question',seller_available:true}]});
  render(panels.Inbox({productId:'item',recipientName:'Listing owner'}));
  for(const label of ['Listing owner','Stored listing','Buyer question','Refresh messages'])assert.ok(strings.includes(label),label);
});

test('buyer and seller accounts use separate inbox/message caches and immediate mount refresh', () => {
  for(const email of ['buyer@example.invalid','seller@example.invalid']) {
    const {panels,render,queries}=loadPanels({email});
    render(panels.Inbox({conversationId:'thread'}));
    assert.deepEqual(queries.find(q=>q.queryKey[0]==='conversations').queryKey,['conversations',email]);
    assert.deepEqual(queries.find(q=>q.queryKey[0]==='messages').queryKey,['messages',email,'thread']);
    assert.equal(queries.find(q=>q.queryKey[0]==='conversations').refetchOnMount,'always');
  }
});

test('unavailable seller keeps existing history visible and disables sending', () => {
  const {panels,render,strings}=loadPanels({conversation:{id:'thread',counterparty_name:'Listing owner',seller_available:false},messages:[{id:'message',body:'Saved history',created_at:'2026-10-24T12:00:00Z'}]});
  render(panels.Inbox({conversationId:'thread'}));
  assert.ok(strings.includes('Saved history'));
  assert.ok(strings.some(s=>s.includes('seller is currently unavailable')));
  assert.ok(!strings.includes('Send Message'));
});

for (const role of ['buyer', 'seller']) {
  test(`${role} messages render the empty inbox without raw native text`, () => {
    const { panels, render, strings } = loadPanels();
    render(panels.Inbox({}));
    assert.ok(strings.includes('No conversations yet.'));
  });

  test(`${role} enquiry and order conversations render lists and message bodies safely`, () => {
    const { panels, render, strings } = loadPanels({
      conversations: [{ id: 'conversation-1', product_id: 'product-1' }],
      messages: [{ id: 'message-1', body: 'Is this available?', own: false, created_at: '2026-10-24T12:00:00Z' }],
      query: { hasNextPage: true },
    });
    render(panels.Inbox({ productId: 'product-1' }));
    render(panels.Inbox({ conversationId: 'conversation-1', orderId: 'order-1', sellerId: 'seller-1' }));
    assert.ok(strings.includes('Start Conversation'));
    assert.ok(strings.includes('Is this available?'));
    assert.ok(strings.includes('Older Messages'));
  });
}

test('shared inbox loading and server-error states do not emit raw native text', () => {
  for (const query of [{ isPending: true }, { isError: true }]) {
    const { panels, render } = loadPanels({ query, error: new Error('Could not send message') });
    render(panels.Inbox({}));
  }
});

test('saved items render empty and populated states without raw native text', () => {
  for (const rows of [[], [{ product_id: 'product-1', name: 'Stored product', price: '10.00', available: true }]]) {
    const { panels, render } = loadPanels({ 'saved-products': rows });
    render(panels.SavedItems());
  }
});

test('saved listings distinguish unavailable items and preserve zero prices', () => {
  const {panels,render,strings}=loadPanels({'saved-products':[
    {product_id:'free',name:'Free listing',price:'0.00',available:true,image:'https://example.invalid/image.jpg'},
    {product_id:'gone',name:'Listing unavailable',price:null,available:false}
  ]});
  render(panels.SavedItems());
  for(const value of ['0.00','Currently unavailable','Available to shop']) assert.ok(strings.includes(value),value);
});

test('bid history distinguishes open auctions, closed auctions and wins', () => {
  const {panels,render,strings}=loadPanels({'my-bids':[
    {id:'a',name:'Chair',amount:'10.00',status:'published',is_winner:false},
    {id:'b',name:'Table',amount:'20.00',status:'closed',is_winner:false},
    {id:'c',name:'Desk',amount:'30.00',status:'closed',is_winner:true}
  ]});
  render(panels.BidActivity());
  for(const value of ['Auction open','Auction closed','You won']) assert.ok(strings.includes(value),value);
});

test('collections do not show empty success states while loading or failing', () => {
  for(const query of [{isPending:true},{isError:true}]) {
    const {panels,render,strings}=loadPanels({query});
    render(panels.SavedItems());render(panels.BidActivity());
    assert.ok(!strings.includes('No saved items.'));
    assert.ok(!strings.includes('No bids yet.'));
  }
});

test('mobile JSX has no literal text children outside Text components', () => {
  const files = ['App.tsx'];
  function collect(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const filename = path.join(directory, entry.name);
      if (entry.isDirectory()) collect(filename);
      else if (filename.endsWith('.tsx')) files.push(filename);
    }
  }
  collect('src');
  const violations = [];
  for (const filename of files) {
    const source = ts.createSourceFile(filename, fs.readFileSync(filename, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    function visit(node) {
      // JSX preserves inline spaces, but discards empty formatting lines.
      if (ts.isJsxText(node) && (node.text.trim() || !/[\r\n]/.test(node.text))) {
        let ancestor = node.parent;
        while (ancestor && !(ts.isJsxElement(ancestor) && /(^|\.)Text$/.test(ancestor.openingElement.tagName.getText(source)))) ancestor = ancestor.parent;
        if (!ancestor) violations.push(`${filename}:${source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1}: ${JSON.stringify(node.text)}`);
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  assert.deepEqual(violations, []);
});
