"""Exercise password rotation in the disposable local fixture, not real user accounts."""
import http.cookiejar,json,urllib.request,urllib.error
BASE='http://127.0.0.1:4173'
def browser():return urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
def request(client,path,body=None):
 headers={'Origin':BASE,'CF-Connecting-IP':'127.0.0.2'}
 if body is not None:headers['Content-Type']='application/json'
 req=urllib.request.Request(BASE+path,headers=headers,method='POST' if body is not None else 'GET',data=json.dumps(body).encode() if body is not None else None)
 try:
  with client.open(req,timeout=30) as r:return r.status,json.load(r)
 except urllib.error.HTTPError as e:return e.code,json.load(e)
a,b,c=browser(),browser(),browser()
login={'username':'qa.cinema','password':'DisposableQA-only-2026'}
assert request(a,'/api/auth/sign-in/username',login)[0]==200
assert request(b,'/api/auth/sign-in/username',login)[0]==200
state=request(a,'/api/state')[1]['state']
assert request(a,'/api/auth/change-password',{'currentPassword':'wrong-password','newPassword':'Other-QA-only-2026','revokeOtherSessions':True})[0]>=400
status,result=request(a,'/api/auth/change-password',{'currentPassword':login['password'],'newPassword':'Other-QA-only-2026','revokeOtherSessions':True});assert status==200,(status,result)
assert request(b,'/api/state')[0]==401
assert request(a,'/api/state')[1]['state']==state
assert request(c,'/api/auth/sign-in/username',login)[0]==401
assert request(c,'/api/auth/sign-in/username',{'username':'qa.cinema','password':'Other-QA-only-2026'})[0]==200
assert request(a,'/api/auth/change-password',{'currentPassword':'Other-QA-only-2026','newPassword':login['password'],'revokeOtherSessions':True})[0]==200
print('PASS: current-password validation, password rotation, revocation of other devices, old-password denial and unchanged history.')
