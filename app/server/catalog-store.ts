import { env } from 'cloudflare:workers';
import catalog from '../../catalog/movies.json';
import { blankState } from './state-model';

export const validIds=new Set(catalog.map(m=>m.id));
export function database():D1Database {if(!env.DB)throw Error('Banco temporariamente indisponível.');return env.DB as D1Database}
export function json(data:any,status=200){return Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})}
export function sameOrigin(request:Request){const origin=request.headers.get('Origin');return !origin||origin===new URL(request.url).origin}
const now=()=>new Date().toISOString();

let schemaReady:Promise<void>|null=null;
export function ensureCoupleSchema(){
 if(schemaReady)return schemaReady;
 const db=database();schemaReady=db.batch([
  db.prepare('CREATE TABLE IF NOT EXISTS couple_rooms (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, created_by TEXT NOT NULL, created_at TEXT NOT NULL)'),
  db.prepare('CREATE TABLE IF NOT EXISTS couple_members (room_id INTEGER NOT NULL, user_id TEXT NOT NULL, email TEXT NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL, joined_at TEXT NOT NULL, PRIMARY KEY(room_id,user_id), UNIQUE(user_id))'),
  db.prepare('CREATE TABLE IF NOT EXISTS couple_invites (token_hash TEXT PRIMARY KEY NOT NULL, room_id INTEGER NOT NULL, created_by TEXT NOT NULL, expires_at TEXT NOT NULL, used_by TEXT, used_at TEXT)'),
 ]).then(()=>undefined).catch(error=>{schemaReady=null;throw error});return schemaReady;
}

type SupabaseUser={id:string,email?:string,user_metadata?:{full_name?:string,name?:string}};
export type Identity={user:SupabaseUser|null,member:{roomId:number,name:string,role:string}|null};
export async function identity(request:Request):Promise<Identity>{
 const authorization=request.headers.get('Authorization')||'';const token=authorization.startsWith('Bearer ')?authorization.slice(7):'';
 const url=String((env as any).SUPABASE_URL||'').replace(/\/$/,'');const key=String((env as any).SUPABASE_ANON_KEY||'');
 if(!token||!url||!key)return {user:null,member:null};
 const response=await fetch(url+'/auth/v1/user',{headers:{apikey:key,Authorization:'Bearer '+token}});
 if(!response.ok)return {user:null,member:null};
 const user=await response.json() as SupabaseUser;await ensureCoupleSchema();
 const member=await database().prepare('SELECT room_id as roomId,name,role FROM couple_members WHERE user_id=?').bind(user.id).first<{roomId:number,name:string,role:string}>();
 return {user,member:member||null};
}
export function accountResult(auth:Identity){return {accountKey:auth.user?.id||null,signedIn:!!auth.user,canEdit:!!auth.member,isOwner:auth.member?.role==='owner',displayName:auth.member?.name||auth.user?.user_metadata?.full_name||auth.user?.user_metadata?.name||null,needsRoom:!!auth.user&&!auth.member}}
export async function roomFor(auth:Identity){if(!auth.member)throw Error('Entre por um convite ou crie o espaço de vocês.');return auth.member.roomId}
export async function readState(roomId:number){const db=database();await db.prepare('INSERT OR IGNORE INTO room_state(id,revision,payload,updated_at) VALUES (?,?,?,?)').bind(roomId,0,JSON.stringify(blankState()),now()).run();const row=await db.prepare('SELECT revision,payload,updated_at FROM room_state WHERE id=?').bind(roomId).first<{revision:number,payload:string,updated_at:string}>();if(!row)throw Error('Histórico indisponível.');return {revision:row.revision,state:JSON.parse(row.payload),updatedAt:row.updated_at}}
export async function catalogData(){const db=database();const count=await db.prepare('SELECT COUNT(*) AS total FROM catalog_movies').first<{total:number}>();if(count?.total!==catalog.length){for(let i=0;i<catalog.length;i+=40)await db.batch(catalog.slice(i,i+40).map(m=>db.prepare('INSERT INTO catalog_movies(id,payload) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(m.id,JSON.stringify(m))))}const rows=await db.prepare('SELECT payload FROM catalog_movies ORDER BY id').all<{payload:string}>();return rows.results.map(r=>JSON.parse(r.payload))}
export async function body(request:Request){const raw=await request.text();if(new TextEncoder().encode(raw).byteLength>1500000)throw Error('Histórico muito grande para esta operação.');return JSON.parse(raw)}
export async function hashToken(token:string){const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));return [...new Uint8Array(hash)].map(v=>v.toString(16).padStart(2,'0')).join('')}
export const timestamp=now;
