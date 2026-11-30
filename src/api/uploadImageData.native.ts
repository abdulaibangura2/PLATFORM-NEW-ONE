import { File } from 'expo-file-system';
import type { UploadImageData } from './uploadImageData';

// Static native import keeps photo reads inside the Android bundle.
export async function readUploadImage(uri: string): Promise<UploadImageData> {
 if (uri.startsWith('data:')) {
  const match = /^data:(image\/[^;]+);base64,(.+)$/.exec(uri);
  if (!match) throw new Error('Invalid photo. Please choose another photo.');
  return { contentType: match[1], base64: match[2] };
 }
 const file = new File(uri);
 if (!file.exists) throw new Error('Could not read your photo. Please choose it again.');
 return { base64: await file.base64(), contentType: file.type || 'image/jpeg' };
}
