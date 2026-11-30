import {pool} from '../server/config.mjs';
try {
 const {rows}=await pool.query("SELECT table_schema,table_name,column_name,data_type,is_nullable FROM information_schema.columns WHERE table_schema IN ('marketplace','neon_auth') ORDER BY table_schema,table_name,ordinal_position");
 console.log(JSON.stringify(rows));
 const counts=await pool.query('SELECT count(*)::int AS profiles FROM marketplace.profiles');console.log(JSON.stringify(counts.rows));
} catch(e){console.log('Schema inspection failed:',e.code||e.name);process.exitCode=1;}finally{await pool.end();}
