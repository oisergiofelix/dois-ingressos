import {identity,accountResult,json} from '../../server/catalog-store';
export const dynamic='force-dynamic';
export async function GET(request:Request){try{return json(accountResult(await identity(request)))}catch{return json({error:'Não foi possível verificar a conta.'},503)}}
