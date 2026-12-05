const EMPTY=()=>({version:1,sessions:[],draws:[],nextMovieId:null});
const copy=v=>JSON.parse(JSON.stringify(v));
const serialize=v=>JSON.stringify(v);
export function historyOnly(state){return {version:1,sessions:state.sessions,draws:state.draws,nextMovieId:state.nextMovieId||null}}
export function rebase(base,local,remote){
 const merge=field=>{const before=new Map(base[field].map(v=>[v.id,serialize(v)])),result=new Map(remote[field].map(v=>[v.id,v]));for(const v of local[field])if(before.get(v.id)!==serialize(v))result.set(v.id,v);return [...result.values()]};
 return {version:1,sessions:merge('sessions'),draws:merge('draws'),nextMovieId:local.nextMovieId!==base.nextMovieId?local.nextMovieId:remote.nextMovieId};
}
export function createCloud({getState,applyState,onAccount,onStatus,onError,getAccessToken}){
 let account={canEdit:false,isOwner:false,signedIn:false},baseline=EMPTY(),desired=EMPTY(),revision=0,running=false,ready=false,retryTimer=null,key=null,migrationKey=null;
 const status=(mode,text)=>onStatus(mode,text);
 function storePending(){try{if(key)localStorage.setItem(key,serialize({base:baseline,state:desired}))}catch{onError('O salvamento online continua ativo, mas este navegador não conseguiu manter uma cópia temporária.')}}
 async function request(path,options={}){const token=await getAccessToken();const headers=new Headers(options.headers||{});if(token)headers.set('Authorization','Bearer '+token);const response=await fetch(path,{credentials:'same-origin',cache:'no-store',...options,headers});const data=await response.json();return {response,data}}
 function hasPending(){return serialize(baseline)!==serialize(desired)}
 async function flush(){
  if(running||!ready||!account.canEdit||!hasPending())return;
  running=true;let conflicts=0;
  try{
   while(hasPending()){
    status('saving','Salvando nossa história…');const sending=copy(desired),baseAtSend=copy(baseline);
    const {response,data}=await request('/api/state',{method:'PUT',headers:{'Content-Type':'application/json'},body:serialize({revision,state:sending})});
    if(response.status===409&&data.state){desired=rebase(baseAtSend,desired,data.state);baseline=data.state;revision=data.revision;storePending();if(++conflicts<6)continue;throw Error('Os dois estão editando agora. Vamos tentar salvar novamente.')}
    if(!response.ok){if(response.status===401||response.status===403){account={...account,canEdit:false,signedIn:false,isOwner:false,canSetup:false};onAccount(account)}throw Error(data.error||'Ainda não conseguimos salvar. Vamos tentar novamente.')}
    desired=rebase(sending,desired,data.state);baseline=data.state;revision=data.revision;applyState(copy(desired));storePending();
   }
   try{if(key)localStorage.removeItem(key);if(migrationKey)localStorage.setItem(migrationKey,'1')}catch{}
   status('saved','Histórico salvo online');
  }catch(error){storePending();status('pending','Alterações aguardando conexão');onError(error.message);clearTimeout(retryTimer);retryTimer=setTimeout(flush,6000)}
  finally{running=false}
 }
 async function connect(legacy){
  status('loading','Conectando nosso cinema…');
  try{
   const auth=await request('/api/account');if(!auth.response.ok)throw Error('Não foi possível verificar sua conta.');account=auth.data;onAccount(account);
   if(!account.canEdit){applyState(EMPTY());ready=true;status('visitor',account.signedIn?(account.needsRoom?'Vamos abrir o cinema de vocês':'Acesso ao histórico indisponível'):'Entre pelo seu e-mail');return account}
   const remote=await request('/api/state');if(!remote.response.ok)throw Error(remote.data.error||'Não foi possível abrir o histórico.');baseline=remote.data.state;desired=copy(baseline);revision=remote.data.revision;
   key='dois-ingressos:pending:'+account.accountKey;migrationKey='dois-ingressos:migrated:'+account.accountKey;
   try{const pending=JSON.parse(localStorage.getItem(key));if(pending?.base&&pending?.state)desired=rebase(pending.base,pending.state,baseline);else if(!localStorage.getItem(migrationKey)&&legacy&&(legacy.sessions.length||legacy.draws.length))desired=rebase(EMPTY(),legacy,baseline)}catch{}
   ready=true;applyState(copy(desired));status('saved','Histórico salvo online');if(hasPending()){storePending();flush()}return account;
  }catch(error){ready=false;applyState(EMPTY());status('error','Conexão indisponível');onError(error.message);return account}
 }
 function save(){if(!ready||!account.canEdit)return false;desired=copy(historyOnly(getState()));storePending();flush();return true}
 async function refresh(){if(!ready||!account.canEdit)return;if(hasPending()){flush();return}if(running)return;try{const {response,data}=await request('/api/state');if(response.status===401||response.status===403){account=data.account||{...account,canEdit:false,signedIn:false,isOwner:false};onAccount(account);status('visitor','Entre novamente pelo seu e-mail');return}if(response.ok&&data.revision!==revision){baseline=data.state;desired=copy(baseline);revision=data.revision;applyState(copy(desired));status('saved','Histórico atualizado')}}catch{status('offline','Sem conexão · mostrando última consulta')}}
 addEventListener('online',()=>{if(ready)flush();else connect(null)});addEventListener('focus',refresh);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});setInterval(()=>{if(!document.hidden)refresh()},15000);
 return {connect,save,flush,refresh,get account(){return account},get ready(){return ready},get pending(){return hasPending()}};
}
