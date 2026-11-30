import { randomUUID, randomBytes } from 'node:crypto';
import { DeleteObjectCommand } from '@aws-sdk/client-s3';
import { pool,s3,bucket } from './config.mjs';
const email=`integration-${randomUUID()}@example.com`,password=randomBytes(20).toString('hex');
let token,key,userId;
async function request(path,body) {
 const response=await fetch('http://127.0.0.1:3001'+path,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(30000)});
 const data=await response.json();
 if(!response.ok) { console.log({step:path,status:response.status,code:data.code,message:data.error}); throw new Error('Registration/photo check failed'); }
 return data;
}
try {
 const result=await request('/auth/register',{name:'Temporary registration check',email,password,role:'customer',phone:'+23276000000'});
 token=result.token;
 const {rows}=await pool.query('SELECT user_id FROM marketplace.profiles WHERE email=$1',[email]);userId=rows[0]?.user_id;
 const upload=await request('/uploads',{contentType:'image/png',base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j8WQAAAAASUVORK5CYII='});key=upload.key;
 await request('/profile/photo',{key});
 const login=await request('/auth/login',{email,password,role:'customer'});
 if(login.profile.name!=='Temporary registration check'||!login.profile.profilePhoto.startsWith('data:image/png;base64,'))throw new Error('Profile did not restore');
 console.log('Live Neon signup, photo upload, profile save and subsequent login passed.');
} finally {
 if(!userId){const {rows}=await pool.query('SELECT id FROM neon_auth."user" WHERE email=$1',[email]);userId=rows[0]?.id;}
 if(userId){await pool.query('DELETE FROM marketplace.sessions WHERE user_id=$1',[userId]);await pool.query('DELETE FROM marketplace.profiles WHERE user_id=$1',[userId]);await pool.query('DELETE FROM neon_auth."user" WHERE id=$1 AND email=$2',[userId,email]);}
 if(key)await s3.send(new DeleteObjectCommand({Bucket:bucket,Key:key}));
 await pool.end();console.log('Temporary test account and photo cleaned up.');
}
