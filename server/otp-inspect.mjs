import { pool } from './config.mjs';
try {
 const response=await fetch(process.env.NEON_AUTH_URL+'/open-api/generate-schema',{headers:{Origin:process.env.NEON_AUTH_ORIGIN},signal:AbortSignal.timeout(20000)});
 const schema=await response.json();
 for(const [path,definition] of Object.entries(schema.paths||{}))if(/otp/.test(path))console.log(JSON.stringify({path,post:definition.post?.requestBody?.content?.['application/json']?.schema}));
 const {rows}=await pool.query('SELECT email_and_password, plugin_configs FROM neon_auth.project_config');
 console.log(JSON.stringify({config:rows}));
}finally{await pool.end();}
