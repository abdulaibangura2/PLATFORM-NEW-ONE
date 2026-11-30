import { GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

// Sign a private image URL locally instead of downloading image bytes during login.
export async function loginPhotoUrl(client, bucket, key) {
  if (!key) return '';
  try {
    return await getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn: 3600 });
  } catch {
    // An optional avatar must never prevent a verified account from signing in.
    return '';
  }
}
