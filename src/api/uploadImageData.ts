export type UploadImageData = { base64: string; contentType: string };
export async function readUploadImage(uri: string): Promise<UploadImageData> {
 if (uri.startsWith('data:')) {
  const match = /^data:(image\/[^;]+);base64,(.+)$/.exec(uri);
  if (!match) throw new Error('Invalid photo. Please choose another photo.');
  return { contentType: match[1], base64: match[2] };
 }
 const response = await fetch(uri);
 if (!response.ok) throw new Error('Could not read your photo. Please choose it again.');
 const blob = await response.blob();
 const base64 = await new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result).split(',')[1]);
  reader.onerror = () => reject(new Error('Could not read your photo. Please choose it again.'));
  reader.readAsDataURL(blob);
 });
 return { base64, contentType: blob.type || 'image/jpeg' };
}
