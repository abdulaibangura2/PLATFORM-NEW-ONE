import { readFile } from 'node:fs/promises';
import { pool } from './config.mjs';
try { await pool.query(await readFile(new URL('schema.sql',import.meta.url),'utf8')); console.log('Marketplace schema ready.'); } catch(e) {console.error('Migration failed:',e.code||e.name);process.exitCode=1;} finally {await pool.end();}
