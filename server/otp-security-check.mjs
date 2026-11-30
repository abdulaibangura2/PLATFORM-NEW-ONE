import { randomBytes,randomUUID,createHash } from 'node:crypto';
import { pool } from './config.mjs';
const user='otp-test-'+randomUUID(),token=randomBytes(32).toString('hex'),challenge=randomBytes(32).toString('hex');
const digest=v=>createHash('sha256').update(v).digest('hex');
async function post(body){return fetch('http://127.0.0.1:3001/auth/otp/verify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});}
try{
 await pool.query('INSERT INTO marketplace.profiles(user_id,name,email,role) VALUES($1,$2,$3,$4)',[user,'Temporary OTP check','otp-test@example.invalid','customer']);
 await pool.query("INSERT INTO marketplace.sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '5 minutes')",[digest(token),user]);
 const response=await fetch('http://127.0.0.1:3001/products',{headers:{Authorization:`Bearer ${token}`}});
 if(response.status!==401)throw new Error('Unverified session was accepted');
 await pool.query("INSERT INTO marketplace.otp_challenges(token_hash,user_id,email,expires_at) VALUES($1,$2,$3,now()-interval '1 minute')",[digest(challenge),user,'otp-test@example.invalid']);
 if((await post({challengeId:challenge,otp:'123456'})).status!==400)throw new Error('Expired OTP accepted');
 await pool.query("UPDATE marketplace.otp_challenges SET expires_at=now()+interval '5 minutes',attempts=5 WHERE token_hash=$1",[digest(challenge)]);
 if((await post({challengeId:challenge,otp:'123456'})).status!==400)throw new Error('Exhausted challenge accepted');
 await pool.query('DELETE FROM marketplace.otp_challenges WHERE token_hash=$1',[digest(challenge)]);
 if((await post({challengeId:challenge,otp:'123456'})).status!==400)throw new Error('Consumed challenge accepted');
 console.log('Unverified sessions, expired codes, attempt exhaustion and consumed challenges are rejected.');
}finally{
 await pool.query('DELETE FROM marketplace.otp_challenges WHERE user_id=$1',[user]);
 await pool.query('DELETE FROM marketplace.sessions WHERE user_id=$1',[user]);
 await pool.query('DELETE FROM marketplace.profiles WHERE user_id=$1',[user]);
 await pool.end();console.log('Temporary OTP test records removed.');
}
