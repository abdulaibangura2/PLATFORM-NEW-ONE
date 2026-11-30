import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { authError } from './auth-errors.mjs';
test('email OTP forwards configured Origin to Neon', async()=>{
 const source=await readFile(new URL('neon-otp.mjs',import.meta.url),'utf8');
 assert.ok(source.includes("Origin:process.env.NEON_AUTH_ORIGIN || 'http://localhost:3001'"));
});
test('Neon errors distinguish existing accounts and email verification',()=>{
 assert.match(authError({code:'USER_ALREADY_EXISTS'},true),/sign in/);
 assert.match(authError({code:'EMAIL_NOT_VERIFIED'},false),/verify your email/);
 assert.match(authError({code:'MISSING_ORIGIN'},true),/configuration/);
 assert.match(authError({code:'INVALID_EMAIL_OR_PASSWORD'},false),/Incorrect/);
});
