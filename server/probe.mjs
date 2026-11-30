import 'dotenv/config';
import pg from 'pg';
import { S3Client, ListBucketsCommand } from '@aws-sdk/client-s3';
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 15000 });
try { const result = await pool.query("select table_schema, table_name from information_schema.tables where table_schema not in ('pg_catalog','information_schema')"); console.log(JSON.stringify({database:'connected',tables:result.rows})); } catch (e) { console.log(JSON.stringify({database:'failed',code:e.code})); process.exitCode=1; } finally { await pool.end(); }
try { const s3=new S3Client({endpoint:process.env.AWS_ENDPOINT_URL_S3,region:process.env.AWS_REGION,forcePathStyle:true}); const result=await s3.send(new ListBucketsCommand({})); console.log(JSON.stringify({storage:'connected',buckets:result.Buckets?.map(b=>b.Name)})); } catch(e) { console.log(JSON.stringify({storage:'failed',code:e.name})); process.exitCode=1; }
