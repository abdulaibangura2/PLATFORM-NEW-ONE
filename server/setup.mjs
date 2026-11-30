import { readFile } from 'node:fs/promises';
import { CreateBucketCommand, HeadBucketCommand } from '@aws-sdk/client-s3';
import { pool, s3, bucket } from './config.mjs';
try {
 await pool.query(await readFile(new URL('schema.sql', import.meta.url), 'utf8'));
 console.log('Marketplace tables ready. Existing schemas unchanged.');
 if (!bucket) throw new Error('AWS_S3_BUCKET is required');
 try { await s3.send(new HeadBucketCommand({Bucket:bucket})); }
 catch(e) { if (e.$metadata?.httpStatusCode !== 404) throw e; await s3.send(new CreateBucketCommand({Bucket:bucket})); }
 console.log('Product image bucket ready.');
} catch(e) { console.error('Setup failed:', e.code || e.name); process.exitCode=1; } finally { await pool.end(); }
