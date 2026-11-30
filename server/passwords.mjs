import { randomBytes, scrypt as derive, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
const scrypt=promisify(derive);
export async function hashPassword(password) {
 const salt=randomBytes(16).toString('hex');
 const hash=await scrypt(password,salt,64);
 return `scrypt:${salt}:${hash.toString('hex')}`;
}
export async function verifyPassword(password,encoded) {
 const [algorithm,salt,hex]=encoded.split(':');
 if(algorithm!=='scrypt'||!salt||!hex)return false;
 const expected=Buffer.from(hex,'hex');
 if(expected.length!==64)return false;
 const actual=await scrypt(password,salt,64);
 return timingSafeEqual(actual,expected);
}
