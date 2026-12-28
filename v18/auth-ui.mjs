const $=id=>document.getElementById(id);
export let localMode=false,legacyMode=false;
export async function setupAuth(callback=()=>{}){
 try{const r=await fetch('api/mode',{cache:'no-store'});if(r.ok){const m=await r.json();localMode=m.mode==='local-demo';legacyMode=m.auth==='legacy-test'}}catch{}
 $('token-wrap').hidden=!legacyMode;$('session-wrap').hidden=!localMode||legacyMode;
 if(!localMode){$('auth-state').textContent='정적 시연 · 로그인/서버 기능 미연동';callback(null);return}
 if(legacyMode){$('auth-state').textContent='기존 자동 회귀시험용 토큰 모드';callback({role:'owner'});return}
 async function refresh(){
  try{const r=await fetch('api/session',{cache:'no-store'});if(!r.ok)throw Error();const a=await r.json();$('auth-state').textContent=a.username+' · '+a.role+' 권한';callback(a)}
  catch{$('auth-state').textContent='로그인 필요';callback(null)}
 }
 $('login').onclick=async()=>{
  try{const r=await fetch('api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:$('username').value,password:$('password').value})});$('password').value='';if(!r.ok){$('auth-state').textContent=r.status===429?'로그인 시도 제한 · 잠시 후 재시도':'로그인 실패';callback(null);return}await refresh()}catch{$('auth-state').textContent='로그인 연결 실패';callback(null)}
 };
 $('logout').onclick=async()=>{try{await fetch('api/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});await refresh()}catch{$('auth-state').textContent='로그아웃 연결 실패'}};
 await refresh();
}
export function authHeaders(){return legacyMode?{Authorization:'Bearer '+$('token').value}:{}}
