import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { pool } from './config.mjs';
const id='email-only-test-'+randomUUID(),email=`${id}@example.invalid`;
const child=spawn(process.execPath,['--import','./test/neon-stub.mjs','index.mjs'],{cwd:new URL('.',import.meta.url),env:{...process.env,PORT:'3102',OTP_TEST_USER_ID:id,OTP_TEST_EMAIL:email},stdio:['ignore','pipe','pipe'],windowsHide:true});
async function request(path,body,token){const response=await fetch('http://127.0.0.1:3102'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},...(body?{body:JSON.stringify(body)}:{})});return{status:response.status,data:await response.json()};}
try{
 await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('Startup timed out')),15000);child.stdout.on('data',data=>{if(String(data).includes('listening')){clearTimeout(timer);resolve();}});child.on('error',reject);});
 await pool.query('INSERT INTO marketplace.profiles(user_id,name,email,role) VALUES($1,$2,$3,$4)',[id,'Original profile',email,'customer']);
 for(const role of ['seller','customer']){
  const start=await request('/auth/register',{email:email.toUpperCase(),role,password:'Test-password-123',name:'Do not overwrite'});
  if(start.status!==200||!start.data.otpRequired||start.data.token)throw new Error('Email registration did not require OTP');
  const invalid=await request('/auth/otp/verify',{challengeId:start.data.challengeId,otp:'000000'});
  if(invalid.status===200)throw new Error('Invalid OTP was accepted');
  const verified=await request('/auth/otp/verify',{challengeId:start.data.challengeId,otp:'123456'});
  if(verified.status!==200||verified.data.profile.role!==role||verified.data.profile.name!=='Original profile')throw new Error('Role or saved profile not restored');
  const inventory=await request('/seller/products',undefined,verified.data.token);
  if(inventory.status!==(role==='seller'?200:403))throw new Error('Session role isolation failed');
  const login=await request('/auth/login',{email,role,password:'Test-password-123'});
  if(login.status!==200||login.data.otpRequired||!login.data.token)throw new Error('Password login unexpectedly requested OTP');
  const wrong=await request('/auth/login',{email,role,password:'Incorrect-password-123'});
  if(wrong.status!==401)throw new Error('Wrong password accepted');
 }
 console.log('Same email works in buyer and seller mode with restored password fields; registration OTP is required and password login skips OTP; saved identity and role boundaries are preserved.');
}finally{
 child.kill();
 await pool.query('DELETE FROM marketplace.otp_challenges WHERE user_id=$1',[id]);
 await pool.query('DELETE FROM marketplace.sessions WHERE user_id=$1',[id]);
 await pool.query('DELETE FROM marketplace.profiles WHERE user_id=$1',[id]);
 await pool.end();console.log('Temporary test records cleaned up. Neon email delivery was mocked only in the isolated test server.');
}
