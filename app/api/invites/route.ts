import {identity,json,sameOrigin,database,ensureCoupleSchema,hashToken,timestamp} from '../../server/catalog-store';
export const dynamic='force-dynamic';
const b64=(bytes:Uint8Array)=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
export async function POST(request:Request){
 if(!sameOrigin(request))return json({error:'Origem não permitida.'},403);
 try{const auth=await identity(request);if(!auth.member||auth.member.role!=='owner')return json({error:'Só quem criou o espaço pode gerar o convite.'},403);await ensureCoupleSchema();const token=b64(crypto.getRandomValues(new Uint8Array(24)));const expiresAt=new Date(Date.now()+1000*60*60*24*7).toISOString();await database().prepare('INSERT INTO couple_invites(token_hash,room_id,created_by,expires_at) VALUES (?,?,?,?)').bind(await hashToken(token),auth.member.roomId,auth.user!.id,expiresAt).run();return json({token,expiresAt});}catch{return json({error:'Não foi possível criar o convite.'},503)}
}
