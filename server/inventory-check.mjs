import {pool} from './config.mjs';
try{const {rows}=await pool.query('SELECT id,name,stock FROM marketplace.products ORDER BY created_at DESC');console.log(JSON.stringify(rows));}finally{await pool.end();}
