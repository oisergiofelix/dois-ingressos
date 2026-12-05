import { env } from 'cloudflare:workers';
import { json, sameOrigin } from '../../../server/catalog-store';
export const dynamic='force-dynamic';
export async function POST(request:Request){
 if(!sameOrigin(request))return json({error:'Origem não permitida.'},403);
 const data=await request.json().catch(()=>null) as any;const email=String(data?.email||'').trim().toLowerCase();const redirectTo=String(data?.redirectTo||'');
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return json({error:'Digite um e-mail válido.'},400);
 const origin=new URL(request.url).origin;if(redirectTo!==origin&&!redirectTo.startsWith(origin+'?convite='))return json({error:'Retorno de acesso inválido.'},400);
 const url=String((env as any).SUPABASE_URL||'').replace(/\/$/,'');const key=String((env as any).SUPABASE_ANON_KEY||'');if(!url||!key)return json({error:'O acesso por e-mail ainda está sendo preparado.'},503);
 try{const response=await fetch(url+'/auth/v1/otp',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({email,create_user:true,options:{emailRedirectTo:redirectTo}})});if(!response.ok){const result=await response.json().catch(()=>null) as any;return json({error:result?.msg||result?.message||'Não foi possível enviar o ingresso agora.'},response.status)}return json({ok:true})}catch{return json({error:'Não foi possível alcançar o serviço de e-mail agora.'},503)}
}
