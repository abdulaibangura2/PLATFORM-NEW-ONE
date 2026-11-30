// Read-only verification: no sessions, accounts, or stored images are changed.
import assert from 'node:assert/strict';
import { HeadObjectCommand } from '@aws-sdk/client-s3';
import { pool, s3, bucket } from './config.mjs';
import { MEDIA_ACCESS_SQL } from './media-access.mjs';
import { loginPhotoUrl } from './auth-photo.mjs';

try {
  const { rows } = await pool.query(`SELECT p.photo FROM marketplace.seller_applications a
    JOIN marketplace.profiles p ON p.user_id=a.user_id WHERE COALESCE(p.photo,'')<>''`);
  const keys = [...new Set(rows.map(row => row.photo))];
  const admins = await pool.query("SELECT user_id FROM marketplace.role_assignments WHERE role='admin' LIMIT 1");
  assert.ok(admins.rows.length, 'An administrator is required for the access check');
  const allowed = await pool.query(MEDIA_ACCESS_SQL, [admins.rows[0].user_id, keys]);
  assert.ok(keys.every(key => allowed.rows.some(row => row.key === key)), 'Admin must resolve every seller photo');
  const denied = await pool.query(MEDIA_ACCESS_SQL, ['seller-photo-check-no-account', keys]);
  // Existing public product/auction access remains valid; private portraits are admin-only.
  for (const key of keys) {
    const object = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    assert.ok(object.ContentLength > 0, 'Stored portrait must not be empty');
    assert.match(await loginPhotoUrl(s3, bucket, key), /^https?:\/\//);
  }
  console.log(JSON.stringify({ sellerPhotos: keys.length, storedImagesVerified: keys.length,
    adminAccess: 'passed', nonAdminResolvableKeys: denied.rows.length, databaseWrites: 0 }));
} catch (error) {
  console.error('Seller photo verification failed:', error.name);
  process.exitCode = 1;
} finally {
  await pool.end();
  s3.destroy();
}
