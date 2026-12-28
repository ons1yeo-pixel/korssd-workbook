"""Strict, local-only project data validation and atomic project generation."""
import json,re,shutil,tempfile,os,threading,hashlib
from pathlib import Path
ROOT=Path(__file__).resolve().parent
ID_RE=re.compile(r'^[a-z0-9][a-z0-9-]{0,63}$')
TYPES={'overseas','domestic','teacher','family','demo'}
UNITS={'person','family'}
LOCK=threading.Lock()
MAX_LESSONS=60
PHASES={'prepare','experience','reflect','insight','growth'}
def media_catalog():return json.loads((ROOT/'media'/'catalog.json').read_text(encoding='utf-8'))
def audio_catalog():return json.loads((ROOT/'media'/'audio-catalog.json').read_text(encoding='utf-8'))
def narration_card(d):
 if not isinstance(d,dict) or set(d)!={'id','title','transcript','seconds'}:raise ValueError('음성해설 구성')
 aid=project_id(d['id']);transcript=text(d['transcript'],'음성 원고',2200)
 seconds=number(d['seconds'],'해설 재생시간',15,600)
 meta=audio_catalog().get(aid)
 if not meta or meta.get('seconds')!=seconds or meta.get('transcript_sha256')!=hashlib.sha256(transcript.encode()).hexdigest():raise ValueError('음성과 원고 불일치')
 return {'id':aid,'title':text(d['title'],'해설 제목',100),'transcript':transcript,'seconds':seconds}
ASSESSMENT_DOMAINS={'culture','science','safety','citizenship'}
def assessment_card(d,valid_ids):
 if not isinstance(d,dict) or set(d)!={'id','questions'}:raise ValueError('사전사후 진단')
 qs=d['questions']
 if not isinstance(qs,list) or not 4<=len(qs)<=12:raise ValueError('진단 문항 수')
 out=[]
 for q in qs:
  if not isinstance(q,dict) or set(q)!={'id','domain','unit','prompt','options','correct','explanation'} or q['domain'] not in ASSESSMENT_DOMAINS or q['unit'] not in valid_ids:raise ValueError('진단 문항')
  opts=q['options']
  if not isinstance(opts,list) or not 2<=len(opts)<=5:raise ValueError('진단 선택지')
  opts=[text(x,'진단 선택지',220) for x in opts]
  if len(set(opts))!=len(opts):raise ValueError('진단 선택지 중복')
  out.append({'id':project_id(q['id']),'domain':q['domain'],'unit':project_id(q['unit']),'prompt':text(q['prompt'],'진단 질문',350),'options':opts,'correct':number(q['correct'],'정답',0,len(opts)-1),'explanation':text(q['explanation'],'진단 해설',500)})
 if len({q['id'] for q in out})!=len(out):raise ValueError('진단 ID 중복')
 return {'id':project_id(d['id']),'questions':out}
def number(v,field,lo,hi):
 if type(v) is not int or not lo<=v<=hi:raise ValueError(field)
 return v
def text(v,field,limit,required=True):
 if not isinstance(v,str) or len(v)>limit or (required and not v.strip()):raise ValueError(field)
 return v.strip()
def project_id(v):
 if not isinstance(v,str) or not ID_RE.fullmatch(v) or v.endswith('-'):raise ValueError('사업코드')
 return v
def source_url(v):
 u=text(v,'학습 출처',350)
 if not u.startswith('https://') or any(c.isspace() for c in u):raise ValueError('학습 출처 주소')
 return u
def source_list(sources):
 if not isinstance(sources,list) or not 1<=len(sources)<=5:raise ValueError('출처 목록')
 r=[]
 for x in sources:
  if not isinstance(x,dict) or set(x)!={'name','url'}:raise ValueError('출처')
  r.append({'name':text(x['name'],'출처명',120),'url':source_url(x['url'])})
 return r
def route_card(d):
 if not isinstance(d,dict) or set(d)!={'title','note','points','sources'}:raise ValueError('동선 지도 구성')
 points=d['points']
 if not isinstance(points,list) or not 1<=len(points)<=6:raise ValueError('지도 지점')
 r={'title':text(d['title'],'지도 제목',100),'note':text(d['note'],'지도 안내',350),'points':[],'sources':source_list(d['sources'])}
 for x in points:
  if not isinstance(x,dict) or set(x)-{'label','name','detail','x','y','unit'} or not {'label','name','detail','x','y'}<=set(x):raise ValueError('지도 지점')
  p={'label':text(x['label'],'지도 짧은 명칭',10),'name':text(x['name'],'지도 명칭',100),'detail':text(x['detail'],'지도 설명',250),'x':number(x['x'],'지도 x',40,320),'y':number(x['y'],'지도 y',32,212)}
  if 'unit' in x:p['unit']=project_id(x['unit'])
  r['points'].append(p)
 if len({(p['x'],p['y']) for p in r['points']})!=len(r['points']):raise ValueError('지도 위치 중복')
 return r
def visual_card(d):
 if not isinstance(d,dict) or set(d)!={'kind','title','items','question','subjects'} or d['kind'] not in {'sequence','compare','timeline','structure'}:raise ValueError('교육 도식 구성')
 items=d['items'];subjects=d['subjects']
 if not isinstance(items,list) or not 2<=len(items)<=4 or (d['kind']=='structure' and len(items)!=3):raise ValueError('교육 도식 요소')
 if not isinstance(subjects,list) or not 1<=len(subjects)<=4:raise ValueError('교과 연결')
 r={'kind':d['kind'],'title':text(d['title'],'도식 제목',100),'items':[],'question':text(d['question'],'도식 탐구 질문',350),'subjects':[text(t,'교과 연결',60) for t in subjects]}
 for x in items:
  if not isinstance(x,dict) or set(x)!={'label','text'}:raise ValueError('교육 도식 요소')
  r['items'].append({'label':text(x['label'],'도식 명칭',60),'text':text(x['text'],'도식 설명',250)})
 return r
def learning_card(d):
 if not isinstance(d,dict) or set(d)-{'lead','minutes','caption','facts','misconception','observations','quiz','sources','visual'} or not {'lead','minutes','caption','facts','misconception','observations','quiz','sources'}<=set(d):raise ValueError('교육 모듈 구성')
 r={'lead':text(d['lead'],'핵심 질문',200),'minutes':number(d['minutes'],'권장 학습시간',1,30),'caption':text(d['caption'],'사진 관찰 해설',350,False)}
 facts=d['facts']
 if not isinstance(facts,list) or not 1<=len(facts)<=5:raise ValueError('핵심 지식 카드')
 r['facts']=[]
 for f in facts:
  if not isinstance(f,dict) or set(f)!={'title','text'}:raise ValueError('핵심 지식 카드')
  r['facts'].append({'title':text(f['title'],'핵심어',80),'text':text(f['text'],'핵심 설명',500)})
 m=d['misconception']
 if not isinstance(m,dict) or set(m)!={'myth','fact'}:raise ValueError('오해 대 사실')
 r['misconception']={k:text(m[k],'오해 대 사실',450) for k in ('myth','fact')}
 o=d['observations']
 if not isinstance(o,list) or not 1<=len(o)<=5:raise ValueError('현장 관찰')
 r['observations']=[text(x,'현장 관찰',350) for x in o]
 q=d['quiz']
 if not isinstance(q,list) or not 1<=len(q)<=5:raise ValueError('퀴즈 구성')
 r['quiz']=[]
 for x in q:
  if not isinstance(x,dict) or set(x)!={'id','prompt','options','correct','explanation'}:raise ValueError('퀴즈 항목')
  opts=x['options']
  if not isinstance(opts,list) or not 2<=len(opts)<=5:raise ValueError('선택지')
  opts=[text(t,'선택지',200) for t in opts]
  if len(set(opts))!=len(opts):raise ValueError('선택지 중복')
  r['quiz'].append({'id':project_id(x['id']),'prompt':text(x['prompt'],'퀴즈 질문',350),'options':opts,'correct':number(x['correct'],'정답 인덱스',0,len(opts)-1),'explanation':text(x['explanation'],'정답 해설',500)})
 if len({x['id'] for x in r['quiz']})!=len(r['quiz']):raise ValueError('퀴즈 ID 중복')
 sources=d['sources']
 if not isinstance(sources,list) or not 1<=len(sources)<=5:raise ValueError('출처 목록')
 r['sources']=[]
 for x in sources:
  if not isinstance(x,dict) or set(x)!={'name','url'}:raise ValueError('출처')
  r['sources'].append({'name':text(x['name'],'출처명',120),'url':source_url(x['url'])})
 if 'visual' in d:r['visual']=visual_card(d['visual'])
 return r
def validate_project(p,legacy=False):
 if not isinstance(p,dict):raise ValueError('사업정보')
 allowed={'id','title','participants','lessons','type','year','unit','period','objective','meeting','safety','schedule','demo','schema_version','days','assessment'}
 if set(p)-allowed:raise ValueError('지원하지 않는 필드')
 if not legacy and (p.get('demo') is not True or p.get('schema_version')!=18):raise ValueError('가상 시연 확인')
 result={'schema_version':18,'demo':True,'id':project_id(p.get('id')),'title':text(p.get('title'),'사업명',120)}
 n=p.get('participants')
 if type(n) is not int or not 1<=n<=10000:raise ValueError('참가인원')
 result['participants']=n
 typ=p.get('type','demo' if legacy else None);unit=p.get('unit','person' if legacy else None);year=p.get('year',2027 if legacy else None)
 if typ not in TYPES or unit not in UNITS or type(year) is not int or not 2000<=year<=2100:raise ValueError('사업 유형·연도·집계 단위')
 result.update(type=typ,unit=unit,year=year)
 for field,limit in [('period',80),('objective',600),('meeting',300),('safety',1600)]:
  result[field]=text(p.get(field,''),field,limit,False)
 lessons=p.get('lessons')
 if not isinstance(lessons,list) or not 3<=len(lessons)<=MAX_LESSONS:raise ValueError('활동은 3~60개')
 result['lessons']=[]
 for i,l in enumerate(lessons):
  if not isinstance(l,dict) or set(l)-{'title','body','question','day','phase','mission','source','photo','id','extra_questions','learning'}:raise ValueError('활동정보')
  item={'title':text(l.get('title'),'활동 제목',100),'body':text(l.get('body',''),'활동 내용',4000,not legacy),'question':text(l.get('question'),'탐구 질문',400)}
  if 'id' in l:item['id']=project_id(l['id'])
  if 'day' in l:item['day']=number(l['day'],'활동 일차',0,30)
  if 'phase' in l:
   if l['phase'] not in PHASES:raise ValueError('활동 단계')
   item['phase']=l['phase']
  if 'mission' in l:item['mission']=text(l['mission'],'현장 과제',500)
  if 'source' in l:
   source=text(l['source'],'학습 출처',350)
   if not source.startswith('https://') or any(c.isspace() for c in source):raise ValueError('학습 출처 주소')
   item['source']=source
  if 'photo' in l:
   if not isinstance(l['photo'],str) or l['photo'] not in media_catalog():raise ValueError('허용된 공개 사진만 사용')
   item['photo']=l['photo']
  if 'extra_questions' in l:
   q=l['extra_questions']
   if not isinstance(q,list) or not 1<=len(q)<=5 or 'id' not in item:raise ValueError('심화 질문 구성')
   questions=[]
   for x in q:
    if not isinstance(x,dict) or set(x)!={'id','prompt'}:raise ValueError('심화 질문')
    questions.append({'id':project_id(x['id']),'prompt':text(x['prompt'],'심화 질문',400)})
   if len({x['id'] for x in questions})!=len(questions):raise ValueError('심화 질문 ID 중복')
   item['extra_questions']=questions
  if 'learning' in l:
   if 'id' not in item:raise ValueError('교육 모듈 활동 ID 필요')
   item['learning']=learning_card(l['learning'])
  result['lessons'].append(item)
 keys=[l['id'] for l in result['lessons'] if 'id' in l]
 if keys and (len(keys)!=len(lessons) or len(set(keys))!=len(keys)):raise ValueError('활동 식별자 중복 또는 누락')
 if 'days' in p:
  days=p['days']
  if not isinstance(days,list) or not 1<=len(days)<=30:raise ValueError('일차 구성')
  result['days']=[]
  for i,d in enumerate(days,1):
   if not isinstance(d,dict) or set(d)-{'day','title','focus','safety','route','narration'} or not {'day','title','focus','safety'}<=set(d) or type(d['day']) is not int or d['day']!=i:raise ValueError('일차 순서')
   result['days'].append({'day':i,'title':text(d['title'],'일차 제목',100),'focus':text(d['focus'],'일차 목표',300),'safety':text(d['safety'],'일차 안전',600)})
   if 'route' in d:
    route=route_card(d['route'])
    valid_ids={l.get('id') for l in result['lessons'] if l.get('day')==i}
    if any('unit' in x and x['unit'] not in valid_ids for x in route['points']):raise ValueError('지도 활동 일차 불일치')
    result['days'][-1]['route']=route
   if 'narration' in d:result['days'][-1]['narration']=narration_card(d['narration'])
  for l in result['lessons']:
   if 'day' not in l or l['day']>len(days):raise ValueError('활동 일차 불일치')
  if set(l['day'] for l in result['lessons'] if l['day'])!=set(range(1,len(days)+1)):raise ValueError('일차별 활동 누락')
 if 'assessment' in p:result['assessment']=assessment_card(p['assessment'],set(keys))
 schedule=p.get('schedule',[])
 if not isinstance(schedule,list) or len(schedule)>50:raise ValueError('일정')
 result['schedule']=[]
 for x in schedule:
  if not isinstance(x,dict) or set(x)-{'time','activity','day'} or not {'time','activity'}<=set(x):raise ValueError('일정 행')
  item={'time':text(x['time'],'시각',40),'activity':text(x['activity'],'일정 내용',250)}
  if 'day' in x:item['day']=number(x['day'],'일정 일차',1,len(result.get('days',[])) or 30)
  result['schedule'].append(item)
 if 'days' in result:
  if any('day' not in x for x in result['schedule']) or set(x['day'] for x in result['schedule'])!=set(range(1,len(result['days'])+1)):raise ValueError('일차별 일정 누락')
 return result
def generate(p,target,replace=False):
 """Do not modify legacy V1.7; target is an explicit project collection directory."""
 target=Path(target);target.mkdir(parents=True,exist_ok=True);final=target/p['id']
 with LOCK:
  if final.exists() and not replace:raise FileExistsError(p['id'])
  if final.exists() and replace:
   # CLI regeneration only from reviewed synthetic source definitions. Do not use runtime here.
   old=json.loads((final/'project.json').read_text(encoding='utf-8'))
   if old.get('id')!=p['id']:raise ValueError('기존 사업 식별자 충돌')
   for filename,raw in [('project.json',json.dumps(p,ensure_ascii=False,indent=2).encode()),('index.html',(ROOT/'templates/workbook.html').read_bytes())]:
    with tempfile.NamedTemporaryFile(dir=final,delete=False) as f:f.write(raw);tmp=f.name
    os.replace(tmp,final/filename)
   return final
  staging=Path(tempfile.mkdtemp(prefix='.stage-',dir=target))
  try:
   (staging/'project.json').write_text(json.dumps(p,ensure_ascii=False,indent=2),encoding='utf-8')
   shutil.copyfile(ROOT/'templates/workbook.html',staging/'index.html')
   os.rename(staging,final);return final
  finally:
   if staging.exists():shutil.rmtree(staging)
