import { spawn } from 'node:child_process';
const child=spawn(process.execPath,['index.mjs'],{cwd:new URL('.',import.meta.url),env:{...process.env,PORT:'3099'},stdio:['ignore','pipe','pipe'],windowsHide:true});
try {
 await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(new Error('Server startup timeout')),15000);child.stdout.on('data',d=>{if(String(d).includes('listening')){clearTimeout(timeout);resolve();}});child.on('error',reject);child.on('exit',code=>{if(code)reject(new Error('Server startup failed'));});});
 const base='http://127.0.0.1:3099';
 for(const [path,options,expected] of [['/health',{},200],['/products',{},401],['/products',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'},401],['/uploads',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'},401]]) {
  const response=await fetch(base+path,{...options,signal:AbortSignal.timeout(20000)});
  if(response.status!==expected)throw new Error(`${path} returned ${response.status}`);
  console.log(`${path}: ${expected} OK`);
 }
} finally {child.kill();}
