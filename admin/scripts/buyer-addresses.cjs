const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const source = fs.readFileSync(path.join(__dirname, '../src/pages/Buyers.tsx'), 'utf8');
const section = source.slice(source.indexOf('export function buyerActivity('), source.indexOf('export function Buyers('));
const compiled = ts.transpileModule(section, {compilerOptions: {module: ts.ModuleKind.CommonJS}}).outputText;
const exportsObject = {};
new Function('exports', compiled)(exportsObject);
const address = (account, orders = []) => exportsObject.buyerActivity([{id:'buyer', ...account}], orders)[0].address;
assert.equal(address({saved_address:' Main Street ', saved_area:' Bo ', order_address:'Order Street', checkout_address:'Checkout Street'}), 'Order Street');
assert.equal(address({saved_address:' Main Street ', saved_area:' Bo '}), 'Main Street, Bo');
assert.equal(address({saved_address:' ', saved_area:'Bo', order_address:'Order Street', order_area:'Kenema'}), 'Order Street, Kenema');
assert.equal(address({checkout_address:'Checkout Street', checkout_area:'Freetown'}), 'Checkout Street, Freetown');
assert.equal(address({}, [
  {customer_id:'buyer', created_at:'2026-12-18', address:{address:' '}, total:'0'},
  {customer_id:'buyer', created_at:'2026-12-17', address:{address:'Earlier Street', area:'Bo'}, total:'0'}
]), 'Earlier Street, Bo');
assert.equal(address({}), 'Not provided');
assert.equal(address({checkout_address:' '}, [{customer_id:'another-buyer', address:{address:'Private Street'}, total:'0'}]), 'Not provided');
console.log('Buyer address fallback checks passed.');

const accounts = [{id:'buyer', saved_address:'Saved Street', saved_area:'Bo'}, {id:'other'}];
const orders = [
  {id:'older', customer_id:'buyer', created_at:'2026-12-17', status:'delivered', payment_status:'paid', active_total:'100.25', total:'125.25', address:{address:'Old Street', area:'Bo'}},
  {id:'new', customer_id:'buyer', created_at:'2026-12-18', status:'pending_payment', payment_status:'unpaid', total:'50.50', address:{address:'New Street', area:'Kenema'}},
  {id:'cancelled', customer_id:'buyer', created_at:'2026-12-16', status:'cancelled', payment_status:'paid', total:'200', address:{}},
  {id:'other', customer_id:'other', created_at:'2026-12-18', status:'processing', payment_status:'paid', total:'999', address:{address:'Other Street'}}
];
const initial = exportsObject.buyerActivity(accounts, orders);
assert.equal(initial[0].address, 'New Street, Kenema');
assert.equal(initial[0].history.length, 3);
assert.equal(initial[0].spent, 10025);
assert.equal(initial[1].spent, 99900);
const paid = exportsObject.buyerActivity(accounts, orders.map(order => order.id === 'new' ? {...order, payment_status:'paid'} : order));
assert.equal(paid[0].spent, 15075);
assert.equal(paid[0].history.length, 3);
console.log('Buyer order count, latest address, payment updates and account isolation checks passed.');
