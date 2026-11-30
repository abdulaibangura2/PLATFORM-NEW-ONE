import { test } from 'node:test';
import assert from 'node:assert/strict';
import { neonOtp } from './neon-otp.mjs';
process.env.NEON_AUTH_URL='https://auth.example.invalid';
test('email OTP delegates delivery and verification to Neon with required Origin',async()=>{
 let called;
 await neonOtp('/email-otp/send-verification-otp',{email:'test@example.invalid',type:'sign-in'},async(url,opts)=>{called={url,opts};return{ok:true,json:async()=>({success:true})};});
 assert.equal(called.url,'https://auth.example.invalid/email-otp/send-verification-otp');
 assert.ok(called.opts.headers.Origin);
 assert.deepEqual(JSON.parse(called.opts.body),{email:'test@example.invalid',type:'sign-in'});
});
test('invalid or expired OTP never produces success and hides upstream internals',async()=>{
 await assert.rejects(neonOtp('/sign-in/email-otp',{email:'test@example.invalid',otp:'000000'},async()=>({ok:false,status:400,json:async()=>({code:'INVALID_OTP',message:'internal message'})})),/incorrect or expired/);
});
