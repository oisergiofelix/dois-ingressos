"""Simulate trusted dispatch identities against a loopback-only built Worker."""
import datetime,json,urllib.error,urllib.request,uuid
BASE='http://127.0.0.1:4174'
OWNER={'oai-authenticated-user-id':'local_seedy','oai-authenticated-user-email':'seedy@sites.test'}
PARTNER={'oai-authenticated-user-id':'qa_partner','oai-authenticated-user-email':'partner@sites.test'}
STRANGER={'oai-authenticated-user-id':'qa_stranger','oai-authenticated-user-email':'stranger@sites.test'}
def call(path,identity=None,method='GET',payload=None):
 headers={'Origin':BASE,**(identity or {})}
 if payload is not None:headers['Content-Type']='application/json'
 request=urllib.request.Request(BASE+path,method=method,headers=headers,data=json.dumps(payload).encode() if payload is not None else None)
 try:
  with urllib.request.urlopen(request,timeout=30) as response:return response.status,json.load(response)
 except urllib.error.HTTPError as error:return error.code,json.load(error)
assert call('/api/state')[0]==401
assert call('/api/state',STRANGER)[0]==403
status,invite=call('/api/invites',OWNER,'POST',{});assert status==200,(status,invite)
from urllib.parse import urlparse,parse_qs
token=parse_qs(urlparse(invite['url']).query)['convite'][0]
status,joined=call('/api/join',PARTNER,'POST',{'token':token});assert status==200,(status,joined)
assert joined['account']['canEdit'] and not joined['account']['isOwner']
assert call('/api/join',STRANGER,'POST',{'token':token})[0]==410
assert call('/api/invites',PARTNER,'POST',{})[0]==403
assert call('/api/invites',OWNER,'POST',{})[0]==409
status,shared=call('/api/state',PARTNER);assert status==200
now=datetime.datetime.now(datetime.timezone.utc).isoformat();session={'id':str(uuid.uuid4()),'movieId':2,'notes':'Segundo acesso, mesmo banco.','createdAt':now,'watchedOn':'2026-11-17','undoneAt':None}
shared['state']['sessions'].append(session)
status,written=call('/api/state',PARTNER,'PUT',{'revision':shared['revision'],'state':shared['state']});assert status==200,(status,written)
status,owner=call('/api/state',OWNER);assert status==200 and any(s['id']==session['id'] for s in owner['state']['sessions'])
assert call('/api/state',STRANGER,'PUT',{'revision':owner['revision'],'state':owner['state']})[0]==403
for s in owner['state']['sessions']:
 if s['id']==session['id']:s['undoneAt']=now
assert call('/api/state',PARTNER,'PUT',{'revision':owner['revision'],'state':owner['state']})[0]==200
print('PASS: authenticated partner invitation; single use; two-account limit; both accounts see the same D1 history; outsider cannot read or write; partner cannot invite.')
