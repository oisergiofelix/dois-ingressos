"""Integration checks against the local dev server and its disposable D1 database."""
import copy,datetime,http.cookiejar,json,urllib.request,urllib.error,uuid
BASE='http://127.0.0.1:4173'
jar=http.cookiejar.CookieJar();client=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
def call(path,method='GET',payload=None,origin=BASE,auth=True,headers=None):
 h={'Origin':origin,**(headers or {})}
 if payload is not None:h['Content-Type']='application/json'
 req=urllib.request.Request(BASE+path,data=json.dumps(payload).encode() if payload is not None else None,headers=h,method=method)
 try:
  with (client if auth else urllib.request.build_opener()).open(req,timeout=40) as r:return r.status,json.load(r)
 except urllib.error.HTTPError as e:
  raw=e.read().decode()
  try:data=json.loads(raw)
  except json.JSONDecodeError:data={'error':raw}
  return e.code,data
status,movies=call('/api/catalog');assert status==200 and len(movies)==174
assert call('/api/state',auth=False)[0]==401
assert call('/api/state',auth=False,headers={'oai-authenticated-user-id':'local_seedy','oai-authenticated-user-email':'seedy@sites.test'})[0]==401
client.open(BASE+'/signin-with-chatgpt?return_to=%2F').close()
status,account=call('/api/account');assert status==200 and account['canEdit'] and account['isOwner']
status,initial=call('/api/state');assert status==200
now=datetime.datetime.now(datetime.timezone.utc).isoformat()
def session(movie):return {'id':str(uuid.uuid4()),'movieId':movie,'notes':'Teste local de persistência','createdAt':now,'watchedOn':'2026-11-17','undoneAt':None}
a=copy.deepcopy(initial['state']);a['sessions'].append(session(1))
assert call('/api/state','PUT',{'revision':initial['revision'],'state':a},origin='https://other.example')[0]==403
status,first=call('/api/state','PUT',{'revision':initial['revision'],'state':a});assert status==200
b=copy.deepcopy(initial['state']);b['sessions'].append(session(2))
status,conflict=call('/api/state','PUT',{'revision':initial['revision'],'state':b});assert status==409 and conflict['revision']==first['revision']
merged=copy.deepcopy(conflict['state']);merged['sessions'].append(b['sessions'][-1])
status,saved=call('/api/state','PUT',{'revision':conflict['revision'],'state':merged});assert status==200
assert all(s['id'] in [v['id'] for v in saved['state']['sessions']] for s in [a['sessions'][-1],b['sessions'][-1]])
status,persisted=call('/api/state');assert status==200 and persisted['state']==saved['state']
invalid=copy.deepcopy(saved['state']);invalid['sessions'][-1]['movieId']=999999
assert call('/api/state','PUT',{'revision':persisted['revision'],'state':invalid})[0]==400
assert call('/api/state',auth=False)[0]==401
# Undo is a soft change, not a deletion.
for s in saved['state']['sessions']:
 if s['id'] in {a['sessions'][-1]['id'],b['sessions'][-1]['id']}:s['undoneAt']=now
assert call('/api/state','PUT',{'revision':persisted['revision'],'state':saved['state']})[0]==200
print('PASS: 174 catalog records in D1; anonymous denial; forged identity stripped; owner sign-in; CSRF denial; persistent writes; concurrent conflict handling; validation; soft undo.')
