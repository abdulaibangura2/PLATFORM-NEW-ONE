import {test} from 'node:test';
import assert from 'node:assert/strict';
import {hashPassword,verifyPassword} from './passwords.mjs';
test('passwords are salted hashes and only the correct password verifies',async()=>{
 const first=await hashPassword('Example-password-123'),second=await hashPassword('Example-password-123');
 assert.notEqual(first,second);assert.ok(!first.includes('Example-password-123'));
 assert.equal(await verifyPassword('Example-password-123',first),true);
 assert.equal(await verifyPassword('wrong',first),false);
});
