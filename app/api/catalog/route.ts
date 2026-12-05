import {catalogData,json} from '../../server/catalog-store';
export const dynamic='force-dynamic';
export async function GET(){try{return json(await catalogData())}catch{ return json({error:'Não foi possível carregar o catálogo. Tente novamente.'},503)}}
