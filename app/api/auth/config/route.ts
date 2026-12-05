import { env } from 'cloudflare:workers';
import { json } from '../../../server/catalog-store';
export const dynamic='force-dynamic';
export async function GET(){const supabaseUrl=String((env as any).SUPABASE_URL||'').replace(/\/$/,'');const supabaseAnonKey=String((env as any).SUPABASE_ANON_KEY||'');if(!supabaseUrl||!supabaseAnonKey)return json({error:'O acesso por e-mail ainda está sendo preparado.'},503);return json({supabaseUrl,supabaseAnonKey})}
