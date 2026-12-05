import {identity,json,sameOrigin,database,ensureCoupleSchema,readState,timestamp} from '../../server/catalog-store';
export const dynamic='force-dynamic';
const clean=(value:any,max:number)=>String(value||'').trim().replace(/\s+/g,' ').slice(0,max);
export async function POST(request:Request){
 if(!sameOrigin(request))return json({error:'Origem não permitida.'},403);
 try{const auth=await identity(request);if(!auth.user)return json({error:'Entre pelo seu e-mail para continuar.'},401);if(auth.member)return json({error:'Você já faz parte de um espaço.'},409);const data=await request.json().catch(()=>null) as any;const roomName=clean(data?.roomName,48)||'Nosso cinema';const ownerName=clean(data?.ownerName,32)||'Uma pessoa cinéfila';await ensureCoupleSchema();const db=database();
  const created=await db.prepare('INSERT INTO couple_rooms(name,created_by,created_at) VALUES (?,?,?) RETURNING id').bind(roomName,auth.user.id,timestamp()).first<{id:number}>();if(!created)throw Error('Não foi possível criar o espaço.');
  await db.prepare('INSERT INTO couple_members(room_id,user_id,email,name,role,joined_at) VALUES (?,?,?,?,?,?)').bind(created.id,auth.user.id,String(auth.user.email||''),ownerName,'owner',timestamp()).run();await readState(created.id);return json({roomId:created.id,roomName});
 }catch(error){const message=error instanceof Error?error.message:'';return json({error:message.includes('UNIQUE')?'Este e-mail já está ligado a outro espaço.':'Não foi possível criar o espaço agora.'},400)}
}
