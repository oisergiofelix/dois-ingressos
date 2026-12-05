"""Password-auth integration test; only uses the disposable loopback D1 database."""
import datetime,http.cookiejar,json,urllib.request,urllib.error,uuid
BASE='http://127.0.0.1:4173'
def client():return urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
owner=client();other=client();anonymous=client()
def call(browser,path,method='GET',payload=None,origin=BASE):
 headers={'Origin':origin,'CF-Connecting-IP':'127.0.0.1'}
 if payload is not None:headers['Content-Type']='application/json'
 request=urllib.request.Request(BASE+path,method=method,headers=headers,data=json.dumps(payload).encode() if payload is not None else None)
 try:
  with browser.open(request,timeout=45) as response:return response.status,json.load(response),response.headers
 except urllib.error.HTTPError as error:
  text=error.read().decode()
  try:data=json.loads(text)
  except json.JSONDecodeError:data={'error':text}
  return error.code,data,error.headers
assert call(anonymous,'/api/state')[0]==401
assert call(anonymous,'/api/login/setup','POST',{'username':'qa.cinema','password':'DisposableQA-only-2026'})[0]==403
assert call(anonymous,'/api/auth/sign-up/email','POST',{})[0]==404
owner.open(BASE+'/signin-with-chatgpt?return_to=%2F').close()
status,before,_=call(owner,'/api/state');assert status==200
status,account,_=call(owner,'/api/account');assert status==200 and account['canSetup']
status,created,cookies=call(owner,'/api/login/setup','POST',{'username':'qa.cinema','password':'DisposableQA-only-2026'});assert status==200,(status,created)
assert 'httponly' in str(cookies.get('Set-Cookie','')).lower()
status,current,_=call(owner,'/api/account');assert status==200 and current['configured'] and current['canEdit']
assert call(owner,'/api/login/setup','POST',{'username':'second','password':'DisposableQA-only-2026'})[0]==409
assert call(owner,'/api/state')[1]['state']==before['state']
assert call(owner,'/api/auth/sign-out','POST',{})[0]==200
# The old ChatGPT browser cookie must no longer grant history access.
assert call(owner,'/api/state')[0]==401
status,login,_=call(other,'/api/auth/sign-in/username','POST',{'username':'QA.CINEMA','password':'DisposableQA-only-2026'});assert status==200,(status,login)
assert call(other,'/api/account')[1]['canEdit']
assert call(other,'/api/state')[1]['state']==before['state']
assert call(anonymous,'/api/state')[0]==401
statuses=[]
for _ in range(7):statuses.append(call(anonymous,'/api/auth/sign-in/username','POST',{'username':'qa.cinema','password':'incorrect-password'})[0])
assert 429 in statuses,statuses
assert call(other,'/api/state')[0]==200
print('PASS: owner-only initial setup, no public signup, HttpOnly session, shared login on another browser, preserved history, old-login fallback disabled, invalid-password denial and rate limiting.')
