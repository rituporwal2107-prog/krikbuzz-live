import { randomBytes, scrypt, timingSafeEqual, createHmac } from 'node:crypto';
import { promisify } from 'node:util';
const derive=promisify(scrypt);
export async function hashPassword(password){
  const salt=randomBytes(16).toString('hex');
  return salt+':'+(await derive(password,salt,64)).toString('hex');
}
export async function verifyPassword(password,stored){
  const [salt,hash]=stored.split(':');
  const expected=Buffer.from(hash,'hex');
  const actual=await derive(password,salt,64);
  return expected.length===actual.length && timingSafeEqual(expected,actual);
}
const base64=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const signature=(value,secret)=>createHmac('sha256',secret).update(value).digest('base64url');
export function signToken(user,secret){
  const value=base64({alg:'HS256',typ:'JWT'})+'.'+base64({sub:user.id,exp:Math.floor(Date.now()/1000)+86400});
  return value+'.'+signature(value,secret);
}
export function verifyToken(token,secret){
  try{
    const parts=token.split('.');
    if(parts.length!==3) return null;
    const actual=Buffer.from(parts[2]), expected=Buffer.from(signature(parts.slice(0,2).join('.'),secret));
    if(actual.length!==expected.length||!timingSafeEqual(actual,expected))return null;
    const payload=JSON.parse(Buffer.from(parts[1],'base64url'));
    return Number.isSafeInteger(payload.sub)&&payload.exp>Date.now()/1000?payload.sub:null;
  }catch{return null;}
}
export const publicUser=({id,email,name,role})=>({id,email,name,role});
