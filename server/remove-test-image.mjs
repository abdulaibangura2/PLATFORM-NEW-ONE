// Used only by the explicit live storage test to remove its generated object.
import { DeleteObjectCommand } from '@aws-sdk/client-s3';
import { s3,bucket,pool } from './config.mjs';
const key=process.argv[2];
if(!/^users\/[^/]+\/[a-f0-9-]{36}$/.test(key||''))throw new Error('Invalid test image key');
try {await s3.send(new DeleteObjectCommand({Bucket:bucket,Key:key}));}
finally {await pool.end();}
