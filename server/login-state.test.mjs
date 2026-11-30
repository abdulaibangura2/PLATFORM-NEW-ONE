import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loginState} from './login-state.mjs';
test('login state returns seller approval and restrictions from database',async()=>{
 const state={seller_status:'pending',account_restricted:true,phone:'123'};
 const result=await loginState({query:async(sql,params)=>{assert.deepEqual(params,['test-user']);assert.match(sql,/u\.banned IS NOT TRUE/);return {rows:[state]}}},'test-user');
 assert.deepEqual(result,state);
});
test('missing or banned provider account cannot receive login state',async()=>{
 await assert.rejects(()=>loginState({query:async()=>({rows:[]})},'test-user'),{status:401});
});
