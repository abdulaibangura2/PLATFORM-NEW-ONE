import { pool } from './config.mjs';
try {
 for(const suffix of ['/sign-up/email','/auth/sign-up/email']) {
 const response=await fetch(process.env.NEON_AUTH_URL.replace(/\/$/,'')+suffix,{method:'POST',headers:{'Content-Type':'application/json',Origin:'http://localhost:3001'},body:JSON.stringify({email:'invalid',password:'invalid',name:'Diagnostic'}),signal:AbortSignal.timeout(20000)});
 const data=await response.json().catch(()=>({}));
 console.log(JSON.stringify({route:suffix,status:response.status,code:data.code,message:data.message,keys:Object.keys(data)}));
 }
 const {rows}=await pool.query(`SELECT trusted_origins, allow_localhost FROM neon_auth.project_config`);
 console.log({originConfig:rows});
}finally{await pool.end();}
