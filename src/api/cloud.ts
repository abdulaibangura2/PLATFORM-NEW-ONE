import { requestEmailOtp } from '../store/useOtpStore';
import { readUploadImage, type UploadImageData } from './uploadImageData';
import { requestJson } from './request';
export const apiUrl = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '') || '';
let token = '';
export async function cloudRequest(path: string, body?: unknown, sessionToken = token, method?: 'PATCH' | 'PUT') {
 const started = Date.now();
 try {
  const data = await requestJson(`${apiUrl}${path}`, { method: method || (body === undefined ? 'GET' : 'POST'), headers: { 'Content-Type': 'application/json', ...(sessionToken ? {Authorization: `Bearer ${sessionToken}`} : {}) }, ...(body === undefined ? {} : {body: JSON.stringify(body)}) });
  if (typeof __DEV__ !== 'undefined' && __DEV__ && (path === '/auth/login' || path === '/me')) console.info(`[API] ${path} completed in ${Date.now() - started}ms`);
  return data;
 } catch (error) {
  if (typeof __DEV__ !== 'undefined' && __DEV__ && (path === '/auth/login' || path === '/me')) console.warn(`[API] ${path} failed after ${Date.now() - started}ms (${error instanceof Error && 'code' in error ? error.code : 'REQUEST_ERROR'})`);
  throw error;
 }
}
export async function cloudAuth(register: boolean, values: {email: string; password?: string; role: string; name?: string; businessName?: string; phone?: string}, photo = '') {
 // Read the selected photo before creating an account, so local photo failures cannot leave a half-finished signup.
 const photoData = photo ? await readUploadImage(photo) : undefined;
 let result = await cloudRequest(register ? '/auth/register' : '/auth/login', values);
 if (result.otpRequired) result = await requestEmailOtp(result.challengeId, result.email);
 token = result.token;
 if (photo) {
  const upload = await uploadImage(photo, photoData);
  const saved = await cloudRequest('/profile/photo', {key:upload.key});
  result.profile.profilePhoto = saved.url;
 }
 return result.profile as { name: string; email: string; businessName: string; profilePhoto: string; loginState?: {seller_status: string; account_restricted: boolean; phone: string} };
}
export async function cloudOtpAuth(email: string, role: 'customer' | 'seller') {
 const challenge = await cloudRequest('/auth/otp/request', {email: email.trim(), role});
 if (!challenge?.otpRequired || !challenge.challengeId || !challenge.email) throw new Error('Could not start email sign-in. Please try again.');
 const result = await requestEmailOtp(challenge.challengeId, challenge.email);
 token = result.token;
 return result.profile as { name: string; email: string; businessName: string; profilePhoto: string; loginState?: {seller_status: string; account_restricted: boolean; phone: string} };
}
export async function uploadImage(uri: string, prepared?: UploadImageData) {
 return cloudRequest('/uploads', prepared || await readUploadImage(uri));
}
export async function cloudLogout() {
 const previousToken = token;
 token = '';
 if (previousToken) await cloudRequest('/auth/logout', {}, previousToken);
}
