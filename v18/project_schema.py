"""Strict, local-only project data validation and atomic project generation."""
import json,re,shutil,tempfile,os,threading
from pathlib import Path
ROOT=Path(__file__).resolve().parent
ID_RE=re.compile(r'^[a-z0-9][a-z0-9-]{0,63}$')
TYPES={'overseas','domestic','teacher','family','demo'}
UNITS={'person','family'}
LOCK=threading.Lock()
def text(v,field,limit,required=True):
 if not isinstance(v,str) or len(v)>limit or (required and not v.strip()):raise ValueError(field)
 return v.strip()
def project_id(v):
 if not isinstance(v,str) or not ID_RE.fullmatch(v) or v.endswith('-'):raise ValueError('사업코드')
 return v
def validate_project(p,legacy=False):
 if not isinstance(p,dict):raise ValueError('사업정보')
 allowed={'id','title','participants','lessons','type','year','unit','period','objective','meeting','safety','schedule','demo','schema_version'}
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
 if not isinstance(lessons,list) or len(lessons)!=3:raise ValueError('활동은 3개')
 result['lessons']=[]
 for i,l in enumerate(lessons):
  if not isinstance(l,dict) or set(l)-{'title','body','question'}:raise ValueError('활동정보')
  result['lessons'].append({'title':text(l.get('title'),'활동 제목',100),'body':text(l.get('body',''),'활동 내용',4000,not legacy),'question':text(l.get('question'),'탐구 질문',400)})
 schedule=p.get('schedule',[])
 if not isinstance(schedule,list) or len(schedule)>50:raise ValueError('일정')
 result['schedule']=[]
 for x in schedule:
  if not isinstance(x,dict) or set(x)!={'time','activity'}:raise ValueError('일정 행')
  result['schedule'].append({'time':text(x['time'],'시각',40),'activity':text(x['activity'],'일정 내용',250)})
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
