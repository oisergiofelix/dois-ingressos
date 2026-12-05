import { env } from 'cloudflare:workers';
import { headers } from 'next/headers';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { username } from 'better-auth/plugins';
import { drizzle } from 'drizzle-orm/d1';
import { authUsers,authSessions,authAccounts,authVerifications,authRateLimits } from '../../db/schema';
import { getChatGPTUser } from '../chatgpt-auth';

export function rawDb():D1Database {if(!env.DB)throw Error('Banco indisponível.');return env.DB as D1Database}
export function passwordAuth(){
 const secret=String((env as any).BETTER_AUTH_SECRET||'');
 if(secret.length<32)throw Error('Autenticação ainda não configurada.');
 const baseURL=String((env as any).AUTH_BASE_URL||'http://localhost:4173');
 return betterAuth({
  appName:'Dois Ingressos',baseURL,basePath:'/api/auth',secret,
  database:drizzleAdapter(drizzle(rawDb()),{provider:'sqlite',transaction:false,schema:{user:authUsers,session:authSessions,account:authAccounts,verification:authVerifications,rateLimit:authRateLimits}}),
  emailAndPassword:{enabled:true,requireEmailVerification:false,minPasswordLength:10,maxPasswordLength:128,autoSignIn:true},
  session:{expiresIn:60*60*24*30,updateAge:60*60*24},
  rateLimit:{enabled:true,storage:'database',window:60,max:30,customRules:{'/sign-in/username':{window:60,max:5}}},
  advanced:{cookiePrefix:'dois-ingressos',ipAddress:{ipAddressHeaders:['cf-connecting-ip']}},
  plugins:[username({minUsernameLength:3,maxUsernameLength:30,usernameValidator:value=>/^[a-zA-Z0-9_.-]+$/.test(value)})],
 });
}
export async function legacyOwner(){
 const user=await getChatGPTUser();if(!user)return null;
 const ownerEmail=String((env as any).OWNER_EMAIL||'').trim().toLowerCase();
 if(!ownerEmail||user.email.toLowerCase()!==ownerEmail)return null;
 // This bridge is only used to let the already authenticated owner set the initial password.
 await rawDb().prepare("INSERT OR IGNORE INTO room_members(user_id,role,joined_at) VALUES (?,'owner',?)").bind(user.userId,new Date().toISOString()).run();
 const member=await rawDb().prepare("SELECT user_id FROM room_members WHERE user_id=? AND role='owner'").bind(user.userId).first();
 return member?user:null;
}
export async function loginConfiguration(){return rawDb().prepare('SELECT auth_user_id,member_user_id FROM shared_login WHERE id=1').first<{auth_user_id:string|null,member_user_id:string}>()}
export async function appIdentity(){
 const configuration=await loginConfiguration();
 if(configuration?.auth_user_id){
  const session=await passwordAuth().api.getSession({headers:await headers()});
  if(!session||session.user.id!==configuration.auth_user_id)return {user:null,role:null,configured:true,canSetup:false,loginName:null};
  return {user:{userId:configuration.member_user_id,displayName:'vocês dois',email:session.user.email,fullName:null},role:'owner',configured:true,canSetup:false,loginName:(session.user as any).displayUsername||(session.user as any).username||null};
 }
 const owner=await legacyOwner();
 return {user:owner,role:owner?'owner':null,configured:false,canSetup:!!owner,loginName:null};
}
