import {passwordAuth,loginConfiguration} from '../../../server/password-auth';
export const dynamic='force-dynamic';
export async function POST(request:Request){
 const path=new URL(request.url).pathname.replace(/^\/api\/auth\//,'');
 if(!['sign-in/username','sign-out','change-password'].includes(path))return Response.json({message:'Operação indisponível.'},{status:404});
 if(!await loginConfiguration())return Response.json({message:'O proprietário ainda precisa definir o login do casal.'},{status:409});
 return passwordAuth().handler(request);
}
export function GET(){return Response.json({message:'Operação indisponível.'},{status:404})}
