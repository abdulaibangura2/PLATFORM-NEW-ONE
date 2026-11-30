import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { S3Client } from '@aws-sdk/client-s3';
config({ path: fileURLToPath(new URL('.env', import.meta.url)), quiet: true });
export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 15000, max: 5 });
export const s3 = new S3Client({ endpoint: process.env.AWS_ENDPOINT_URL_S3, region: process.env.AWS_REGION, forcePathStyle: true });
export const bucket = process.env.AWS_S3_BUCKET;
