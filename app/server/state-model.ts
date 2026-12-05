export const blankState=()=>({version:1,sessions:[],draws:[],nextMovieId:null});
export function validateState(input:any, validIds:Set<number>) {
 if(!input||input.version!==1||!Array.isArray(input.sessions)||!Array.isArray(input.draws))throw Error('Histórico inválido.');
 if(input.sessions.length>10000||input.draws.length>10000)throw Error('O histórico excedeu o limite desta operação.');
 const validDate=(x:any)=>typeof x==='string'&&x.length<=40&&!Number.isNaN(new Date(x).valueOf());
 const validId=(x:any)=>typeof x==='string'&&/^[\w-]{1,100}$/.test(x);
 const sessions=input.sessions.map((s:any)=>{
  if(!validId(s.id)||!validIds.has(s.movieId)||!validDate(s.createdAt)||!/^\d{4}-\d{2}-\d{2}$/.test(s.watchedOn)||!validDate(s.watchedOn)||typeof s.notes!=='string'||s.notes.length>1200||(s.undoneAt!==null&&!validDate(s.undoneAt)))throw Error('Uma sessão tem dados inválidos.');
  return {id:s.id,movieId:s.movieId,createdAt:s.createdAt,watchedOn:s.watchedOn,notes:s.notes,undoneAt:s.undoneAt};
 });
 const draws=input.draws.map((d:any)=>{
  if(!validId(d.id)||!validIds.has(d.movieId)||!validDate(d.createdAt)||!['pending','accepted','rejected'].includes(d.decision)||!Array.isArray(d.eligibleMovieIds)||!d.eligibleMovieIds.length||d.eligibleMovieIds.length>validIds.size||!d.eligibleMovieIds.every((x:any)=>validIds.has(x))||!d.eligibleMovieIds.includes(d.movieId))throw Error('Um sorteio tem dados inválidos.');
  return {id:d.id,movieId:d.movieId,createdAt:d.createdAt,decision:d.decision,eligibleMovieIds:[...new Set(d.eligibleMovieIds)],filters:{genre:String(d.filters?.genre||'').slice(0,100),duration:String(d.filters?.duration||'').slice(0,10),provider:String(d.filters?.provider||'').slice(0,150),rewatch:!!d.filters?.rewatch}};
 });
 if(new Set(sessions.map((s:any)=>s.id)).size!==sessions.length||new Set(draws.map((d:any)=>d.id)).size!==draws.length)throw Error('Há identificadores duplicados.');
 if(input.nextMovieId!==null&&!validIds.has(input.nextMovieId))throw Error('Próxima sessão inválida.');
 return {version:1,sessions,draws,nextMovieId:input.nextMovieId};
}
// Only locally changed records replace the server version; unrelated changes survive.
export function rebaseState(base:any,local:any,remote:any) {
 const merge=(field:string)=>{
  const previous=new Map(base[field].map((v:any)=>[v.id,JSON.stringify(v)]));
  const result=new Map(remote[field].map((v:any)=>[v.id,v]));
  for(const v of local[field])if(previous.get(v.id)!==JSON.stringify(v))result.set(v.id,v);
  return [...result.values()];
 };
 return {version:1,sessions:merge('sessions'),draws:merge('draws'),nextMovieId:local.nextMovieId!==base.nextMovieId?local.nextMovieId:remote.nextMovieId};
}
