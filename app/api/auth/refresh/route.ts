import { env } from 'cloudflare:workers';
import { json, sameOrigin } from '../../../server/catalog-store';
export const dynamic='force-dynamic';
export async function POST(request:Request){
 if(!sameOrigin(request))return json({error:'Origem não permitida.'},403);
 const data=await request.json().catch(()=>null) as any;const refreshToken=String(data?.refreshToken||'');if(refreshToken.length<20)return json({error:'Sessão inválida.'},400);
 const url=String((env as any).SUPABASE_URL||'').replace(/\/$/,'');const key=String((env as any).SUPABASE_ANON_KEY||'');if(!url||!key)return json({error:'Acesso indisponível.'},503);
 try{const response=await fetch(url+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({refresh_token:refreshToken})});const result=await response.json().catch(()=>null) as any;if(!response.ok)return json({error:result?.msg||'Sessão expirada.'},response.status);return json({access_token:result.access_token,refresh_token:result.refresh_token,expires_at:result.expires_at})}catch{return json({error:'Acesso indisponível.'},503)}
}
