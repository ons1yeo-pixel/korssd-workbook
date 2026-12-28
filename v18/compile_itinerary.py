"""Compile normalized, reviewed synthetic itinerary + reusable local activity bank.
No raw RFP, external AI, participant or business-private data enters the public build.
"""
import json, argparse
from pathlib import Path
from project_schema import validate_project, project_id, ROOT

def compile_plan(plan, banks=ROOT/'content-bank'):
    data=dict(plan)
    bank=project_id(data.pop('bank'))
    activities=json.loads((Path(banks)/(bank+'.json')).read_text(encoding='utf-8'))
    before=data.pop('before',[])
    days=data.pop('days')
    lessons=[];schedule=[];overview=[]
    def add(ids,day):
        if not isinstance(ids,list):raise ValueError('활동 목록')
        for key in ids:
            project_id(key)
            if key not in activities:raise ValueError('교육 콘텐츠 미등록: '+key)
            lessons.append({**activities[key],'id':key,'day':day})
    add(before,0)
    for i,d in enumerate(days,1):
        if d['day']!=i:raise ValueError('일차 순서')
        overview.append({k:d[k] for k in ('day','title','focus','safety','route','narration') if k in d})
        for stop in d['stops']:
            if set(stop)!={'time','activity','activities'}:raise ValueError('일정 행')
            schedule.append({'day':i,'time':stop['time'],'activity':stop['activity']})
            add(stop['activities'],i)
    return validate_project({**data,'days':overview,'schedule':schedule,'lessons':lessons})
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('plan');p.add_argument('output');a=p.parse_args()
    out=Path(a.output)
    plan=compile_plan(json.loads(Path(a.plan).read_text(encoding='utf-8')))
    with out.open('x',encoding='utf-8') as f:json.dump(plan,f,ensure_ascii=False,indent=2)
