import {passwordAuth,rawDb,legacyOwner,loginConfiguration} from '../../../server/password-auth';
import {sameOrigin,json} from '../../../server/catalog-store';
export const dynamic='force-dynamic';
export async function POST(request:Request){
 if(!sameOrigin(request))return json({error:'Origem não permitida.'},403);
 const owner=await legacyOwner();if(!owner)return json({error:'Apenas o proprietário já conectado pode definir o primeiro login.'},403);
 if((await loginConfiguration())?.auth_user_id)return json({error:'O login do casal já foi definido.'},409);
 const raw=await request.text();if(raw.length>2000)return json({error:'Dados inválidos.'},400);
 let data:any;try{data=JSON.parse(raw)}catch{return json({error:'Dados inválidos.'},400)}
 const login=String(data.username||'').trim().toLowerCase();
 if(!/^[a-z0-9_.-]{3,30}$/.test(login)||typeof data.password!=='string'||data.password.length<10||data.password.length>128)return json({error:'Use um login de 3 a 30 caracteres e uma senha com pelo menos 10 caracteres.'},400);
 const nonce=crypto.randomUUID(),db=rawDb();
 await db.prepare('DELETE FROM shared_login WHERE auth_user_id IS NULL AND created_at<?').bind(new Date(Date.now()-10*60*1000).toISOString()).run();
 const lock=await db.prepare('INSERT OR IGNORE INTO shared_login(id,auth_user_id,member_user_id,reservation_token,created_at) VALUES (1,NULL,?,?,?) RETURNING id').bind(owner.userId,nonce,new Date().toISOString()).first();
 if(!lock)return json({error:'A configuração já está em andamento. Aguarde e tente novamente.'},409);
 let createdId:string|null=null;
 try{
  const response=await passwordAuth().api.signUpEmail({body:{name:'Nosso cinema',email:`${crypto.randomUUID()}@dois-ingressos.invalid`,password:data.password,username:login,displayUsername:login},headers:request.headers,asResponse:true});
  if(!response.ok){await db.prepare('DELETE FROM shared_login WHERE id=1 AND reservation_token=? AND auth_user_id IS NULL').bind(nonce).run();return json({error:'Não foi possível criar esse login. Confira os dados e tente novamente.'},400)}
  const created=await response.clone().json() as any;createdId=created.user?.id;if(!createdId)throw Error('Usuário não criado.');
  await db.prepare('UPDATE shared_login SET auth_user_id=? WHERE id=1 AND reservation_token=?').bind(createdId,nonce).run();
  const headers=new Headers(response.headers);headers.set('Cache-Control','no-store');headers.set('Content-Type','application/json');
  return new Response(JSON.stringify({ok:true}),{headers,status:200});
 }catch{
  if(createdId){await db.batch([
   db.prepare('DELETE FROM auth_sessions WHERE user_id=? AND NOT EXISTS(SELECT 1 FROM shared_login WHERE auth_user_id=?)').bind(createdId,createdId),
   db.prepare('DELETE FROM auth_accounts WHERE user_id=? AND NOT EXISTS(SELECT 1 FROM shared_login WHERE auth_user_id=?)').bind(createdId,createdId),
   db.prepare('DELETE FROM auth_users WHERE id=? AND NOT EXISTS(SELECT 1 FROM shared_login WHERE auth_user_id=?)').bind(createdId,createdId),
  ])}
  await db.prepare('DELETE FROM shared_login WHERE id=1 AND reservation_token=? AND auth_user_id IS NULL').bind(nonce).run();
  return json({error:'Não foi possível definir o login. O histórico continua preservado.'},503);
 }
}
