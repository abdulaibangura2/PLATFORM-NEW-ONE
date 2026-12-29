import { hashPassword, verifyPassword } from './passwords.mjs';
import { loginState } from './login-state.mjs';
import { neonOtp } from './neon-otp.mjs';
import { authError } from './auth-errors.mjs';
import http from 'node:http';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { PutObjectCommand, GetObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { validateImage } from './product-images.mjs';
import { loginPhotoUrl } from './auth-photo.mjs';
import { MEDIA_ACCESS_SQL } from './media-access.mjs';
import { pool, s3, bucket } from './config.mjs';
const digest = s => createHash('sha256').update(s).digest('hex');
const fail = (status,message) => Object.assign(new Error(message),{status});
async function json(req) {
 let size=0, chunks=[];
 for await (const chunk of req) { size+=chunk.length; if(size>12*1024*1024) throw fail(413,'Upload is too large.'); chunks.push(chunk); }
 try { return JSON.parse(Buffer.concat(chunks).toString() || '{}'); } catch { throw fail(400,'Invalid request.'); }
}
const profile = r => ({ name:r.name,email:r.email,role:r.role,businessName:r.business_name,phone:r.phone,profilePhoto:r.photo });
async function auth(req) {
 const token=req.headers.authorization?.replace(/^Bearer /,'');
 if(!token) throw fail(401,'Please log in.');
 const {rows}=await pool.query('SELECT p.*,COALESCE(s.account_role,p.role) AS active_role FROM marketplace.sessions s JOIN marketplace.profiles p ON p.user_id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>now() AND s.otp_verified=true',[digest(token)]);
 if(!rows[0]) throw fail(401,'Session expired. Please log in again.');
  const access=await pool.query(`SELECT
   EXISTS(SELECT 1 FROM marketplace.account_restrictions WHERE user_id=$1 AND blocked) AS blocked,
   EXISTS(SELECT 1 FROM marketplace.platform_settings WHERE maintenance_mode) AS maintenance,
   EXISTS(SELECT 1 FROM marketplace.role_assignments WHERE user_id=$1 AND role='admin') AS admin,
   EXISTS(SELECT 1 FROM neon_auth."user" WHERE id::text=$1 AND (banned IS NOT TRUE OR "banExpires"<now())) AS provider_active`,[rows[0].user_id]);
  if(!access.rows[0].provider_active) throw fail(401,'Session expired. Please log in again.');
  if(access.rows[0].blocked) throw fail(403,'This account is restricted. Contact support.');
  if(access.rows[0].maintenance&&!access.rows[0].admin&&!['GET','HEAD'].includes(req.method)&&new URL(req.url,'http://localhost').pathname!=='/media/resolve') throw fail(503,'The marketplace is temporarily in maintenance mode.');
 return {...rows[0],role:rows[0].active_role};
}
async function requireApprovedSeller(user) {
 const {rows}=await pool.query("SELECT 1 FROM marketplace.seller_applications WHERE user_id=$1 AND status='approved'",[user.user_id]);
 if(!rows.length) throw fail(403,'An approved seller application is required.');
}
async function neonPasswordSignIn(email,password) {
 let response,data;
 try {
  response=await fetch(process.env.NEON_AUTH_URL.replace(/\/$/, '')+'/sign-in/email',{
   method:'POST',headers:{'Content-Type':'application/json',Origin:process.env.NEON_AUTH_ORIGIN||'http://localhost:3001'},
   body:JSON.stringify({email,password,rememberMe:true}),signal:AbortSignal.timeout(20000)
  });
  data=await response.json();
 } catch {
  throw fail(503,'Authentication service temporarily unavailable. Please try again.');
 }
 if(response.status===429)throw fail(429,'Too many login attempts. Please wait and try again.');
 const user=data?.user;
 if(!response.ok||!user?.id||typeof user.email!=='string'||user.email.toLowerCase()!==email||user.emailVerified===false)throw fail(401,'Incorrect email or password.');
 return user;
}
async function imageUrl(key) {
 const object=await s3.send(new GetObjectCommand({Bucket:bucket,Key:key}));
 const bytes=await object.Body.transformToByteArray();
 return `data:${object.ContentType || 'image/jpeg'};base64,${Buffer.from(bytes).toString('base64')}`;
}
const attempts=new Map();
const server=http.createServer(async(req,res)=>{
 const origin=req.headers.origin;
 const allowed=(process.env.CORS_ORIGINS||'').split(',');
 if(origin && allowed.includes(origin)) { res.setHeader('Access-Control-Allow-Origin',origin); res.setHeader('Vary','Origin'); }
 res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization');
 res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
 if(req.method==='OPTIONS') {res.writeHead(204);return res.end();}
 const send=(status,body)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(body));};
 try {
 const path=new URL(req.url,'http://localhost').pathname;
 if(path==='/health' && req.method==='GET') {await pool.query('SELECT 1');return send(200,{ok:true});}
 if((path==='/auth/register'||path==='/auth/login'||path==='/auth/otp/request') && req.method==='POST') {
  const ip=req.socket.remoteAddress,now=Date.now(),entry=attempts.get(ip);
  const limit=!entry||entry.until<now?{count:0,until:now+60000}:entry;
  limit.count++;attempts.set(ip,limit);
  if(attempts.size>10000) for(const [key,value] of attempts) if(value.until<now) attempts.delete(key);
  if(limit.count>15) throw fail(429,'Too many login attempts. Please wait a minute.');
  const body=await json(req), registering=path.endsWith('register'), requestingOtp=path==='/auth/otp/request';
  if(!['customer','seller'].includes(body.role)||typeof body.email!=='string'||!/^\S+@\S+\.\S+$/.test(body.email.trim())) throw fail(400,'Enter a valid email address.');
  if(!requestingOtp&&(typeof body.password!=='string'||body.password.length<8||body.password.length>256))throw fail(400,'Use a password between 8 and 256 characters.');
  const email=body.email.trim().toLowerCase();
  const profiles=await pool.query('SELECT * FROM marketplace.profiles WHERE lower(email)=$1',[email]);
  const existing=profiles.rows[0];
  if(requestingOtp) {
   if(!existing) throw fail(400,'Use the email of an existing account.');
   await neonOtp('/email-otp/send-verification-otp',{email,type:'sign-in'});
   const challenge=randomBytes(32).toString('hex');
   await pool.query("INSERT INTO marketplace.otp_challenges(token_hash,user_id,email,expires_at,account_role,display_name,business_name,phone) VALUES($1,$2,$3,now()+interval '10 minutes',$4,$5,$6,$7)",[digest(challenge),existing.user_id,email,body.role,existing.name,existing.business_name,existing.phone]);
   return send(200,{otpRequired:true,challengeId:challenge,email});
  }
  if(!registering) {
   let account=existing;
   if(existing?.password_hash && !await verifyPassword(body.password,existing.password_hash)) throw fail(401,'Incorrect email or password.');
   if(!existing?.password_hash) {
    const neonUser=await neonPasswordSignIn(email,body.password);
    if(existing&&existing.user_id!==neonUser.id)throw fail(401,'This account needs support to finish sign-in.');
    await pool.query('INSERT INTO marketplace.profiles(user_id,name,email,role,business_name,phone,photo) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(user_id) DO NOTHING',[neonUser.id,existing?.name||neonUser.name||email.split('@')[0],email,existing?.role||body.role,existing?.business_name||'',existing?.phone||'',existing?.photo||neonUser.image||'']);
    const linked=await pool.query('SELECT * FROM marketplace.profiles WHERE user_id=$1',[neonUser.id]);
    account=linked.rows[0];
    if(!account)throw fail(503,'Account profile could not be loaded. Please try again.');
   }
   const state=await loginState(pool,account.user_id);
   const restored={...profile(account),role:body.role,loginState:state};
   const token=randomBytes(32).toString('hex');
   const [photoUrl] = await Promise.all([
    loginPhotoUrl(s3,bucket,restored.profilePhoto),
    pool.query("INSERT INTO marketplace.sessions(token_hash,user_id,expires_at,otp_verified,account_role) VALUES($1,$2,now()+interval '7 days',true,$3)",[digest(token),account.user_id,body.role])
   ]);
   restored.profilePhoto=photoUrl;
   return send(200,{token,profile:restored});
  }
  const passwordHash=!existing?.password_hash?await hashPassword(body.password):'';
  if(registering&&!existing&&(typeof body.name!=='string'||!body.name.trim()))throw fail(400,'Enter your full name.');
  await neonOtp('/email-otp/send-verification-otp',{email,type:'sign-in'});
  const challenge=randomBytes(32).toString('hex');
  await pool.query("INSERT INTO marketplace.otp_challenges(token_hash,user_id,email,expires_at,account_role,display_name,business_name,phone,password_hash) VALUES($1,$2,$3,now()+interval '10 minutes',$4,$5,$6,$7,$8)",[digest(challenge),existing?.user_id||null,email,body.role,existing?.name||body.name.trim(),body.businessName||existing?.business_name||'',body.phone||existing?.phone||'',passwordHash]);
  return send(200,{otpRequired:true,challengeId:challenge,email});
 }
 if((path==='/auth/otp/verify'||path==='/auth/otp/resend') && req.method==='POST') {
  const body=await json(req);
  if(typeof body.challengeId!=='string'||!/^[a-f0-9]{64}$/.test(body.challengeId)) throw fail(400,'Please start sign-in again.');
  const hash=digest(body.challengeId);
  if(path.endsWith('/resend')) {
   const {rows}=await pool.query("UPDATE marketplace.otp_challenges SET last_sent_at=now() WHERE token_hash=$1 AND expires_at>now() AND attempts<5 AND last_sent_at<now()-interval '60 seconds' RETURNING *",[hash]);
   if(!rows[0])throw fail(429,'Wait 60 seconds before requesting another code, or restart sign-in if expired.');
   await neonOtp('/email-otp/send-verification-otp',{email:rows[0].email,type:'sign-in'});
   return send(200,{ok:true});
  }
  if(typeof body.otp!=='string'||!/^\d{6}$/.test(body.otp))throw fail(400,'Enter the six-digit code from your email.');
  const {rows}=await pool.query('UPDATE marketplace.otp_challenges SET attempts=attempts+1 WHERE token_hash=$1 AND expires_at>now() AND attempts<5 RETURNING *',[hash]);
  const challenge=rows[0];if(!challenge)throw fail(400,'Code expired or too many attempts. Please sign in again.');
  const verified=await neonOtp('/sign-in/email-otp',{email:challenge.email,otp:body.otp,name:challenge.display_name});
  if(!verified.token||!verified.user?.id||(challenge.user_id&&verified.user.id!==challenge.user_id))throw fail(401,'Verification failed. Please sign in again.');
  const consumed=await pool.query('DELETE FROM marketplace.otp_challenges WHERE token_hash=$1 RETURNING user_id',[hash]);
  if(!consumed.rows.length)throw fail(400,'This verification has already been used.');
  const userId=verified.user.id;
  await pool.query('INSERT INTO marketplace.profiles(user_id,name,email,role,business_name,phone) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(user_id) DO NOTHING',[userId,challenge.display_name||verified.user.name,challenge.email,challenge.account_role,challenge.business_name,challenge.phone]);
  if(challenge.account_role==='seller'&&challenge.business_name)await pool.query("UPDATE marketplace.profiles SET business_name=$1 WHERE user_id=$2 AND business_name=''",[challenge.business_name,userId]);
  if(challenge.password_hash)await pool.query("UPDATE marketplace.profiles SET password_hash=$1 WHERE user_id=$2 AND password_hash=''",[challenge.password_hash,userId]);
  const profiles=await pool.query('SELECT * FROM marketplace.profiles WHERE user_id=$1',[userId]);
  const restored={...profile(profiles.rows[0]),role:challenge.account_role};
  const token=randomBytes(32).toString('hex');
  const [photoUrl] = await Promise.all([
   loginPhotoUrl(s3,bucket,restored.profilePhoto),
   pool.query("INSERT INTO marketplace.sessions(token_hash,user_id,expires_at,otp_verified,account_role) VALUES($1,$2,now()+interval '7 days',true,$3)",[digest(token),userId,challenge.account_role])
  ]);
  restored.profilePhoto=photoUrl;
  return send(200,{token,profile:restored});
 }
 if(path==='/auth/logout' && req.method==='POST') {const token=req.headers.authorization?.replace(/^Bearer /,'');if(token) await pool.query('DELETE FROM marketplace.sessions WHERE token_hash=$1',[digest(token)]);return send(200,{ok:true});}
 if(path==='/uploads' && req.method==='POST') {
  const user=await auth(req),body=await json(req);
  if(!body||typeof body!=='object'||Array.isArray(body))throw fail(422,'Provide an image upload object.');
  if(!['image/jpeg','image/png','image/webp'].includes(body.contentType)||typeof body.base64!=='string'||/[^A-Za-z0-9+/=]/.test(body.base64)) throw fail(400,'Choose a JPEG, PNG or WebP photo.');
  const bytes=Buffer.from(body.base64,'base64');if(!bytes.length||bytes.length>8*1024*1024) throw fail(400,'Photo must be under 8 MB.');
  if(bytes.toString('base64')!==body.base64)throw fail(422,'Invalid image encoding.');
  await validateImage(bytes,body.contentType);
  const key=`users/${user.user_id}/${randomUUID()}`;
  await s3.send(new PutObjectCommand({Bucket:bucket,Key:key,Body:bytes,ContentType:body.contentType}));
  return send(201,{key});
 }
 if(path==='/profile/photo' && req.method==='POST') {
  const user=await auth(req),body=await json(req);
  if(typeof body.key!=='string'||!body.key.startsWith(`users/${user.user_id}/`)) throw fail(400,'Invalid photo.');
  await pool.query('UPDATE marketplace.profiles SET photo=$1 WHERE user_id=$2',[body.key,user.user_id]);return send(200,{url:await imageUrl(body.key)});
 }
 if((path==='/media/verify'||path==='/media/resolve') && req.method==='POST') {
  // Product images are public catalog assets; verification remains protected,
  // while resolving URLs must also work for a freshly opened customer app.
  const user=path==='/media/verify' ? await auth(req) : null,body=await json(req);
  if(!Array.isArray(body.keys)||body.keys.length>500||body.keys.some(k=>typeof k!=='string'||k.length>500||!/^users\/[^/]+\/[a-f0-9-]+$/.test(k))) throw fail(422,'Invalid image keys.');
  if(path==='/media/verify') {
   await requireApprovedSeller(user);
   if(body.keys.length<1||body.keys.length>5)throw fail(422,'Choose one to five product images.');
   for(const key of body.keys) {
    if(!key.startsWith(`users/${user.user_id}/`))throw fail(422,'Use your own uploaded product images.');
    let object;
    try {object=await s3.send(new HeadObjectCommand({Bucket:bucket,Key:key}));} catch {throw fail(422,'Uploaded image is missing or unavailable.');}
    if(!object.ContentLength||object.ContentLength>8*1024*1024||!['image/jpeg','image/png','image/webp'].includes(object.ContentType))throw fail(422,'Invalid uploaded image.');
    const stored=await s3.send(new GetObjectCommand({Bucket:bucket,Key:key}));
    await validateImage(Buffer.from(await stored.Body.transformToByteArray()),object.ContentType);
   }
   return send(200,{ok:true});
  }
  const {rows}=await pool.query(MEDIA_ACCESS_SQL,[user?.user_id ?? null,body.keys]);
  const allowed=new Set(rows.map(r=>r.key));
  if(body.keys.some(k=>!allowed.has(k)))throw fail(403,'Image access denied.');
  return send(200,Object.fromEntries(await Promise.all(body.keys.map(async key=>[key,await loginPhotoUrl(s3,bucket,key)]))));
 }
 if(['/products','/seller/products'].includes(path))throw fail(410,'Use the shared API on port 8000 for products.');
 throw fail(404,'Not found.');
 } catch(e) {send(e.status||500,{error:e.status?e.message:'Server request failed. Please try again.',...(e.status && typeof e.code==='string'?{code:e.code}:{})});}
});
server.listen(Number(process.env.PORT||3001),process.env.HOST||'127.0.0.1',()=>console.log('Marketplace API listening on port '+(process.env.PORT||3001)));
