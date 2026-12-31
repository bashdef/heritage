"""Read the family chart locally. Never send source files to a service."""
import base64, collections, hashlib, json, re, sys
from pathlib import Path
import pymupdf as pdf

source = Path(sys.argv[1])
doc = pdf.open(source)
page = doc[0]
images = page.get_image_info(xrefs=True)
counts = collections.Counter(i['xref'] for i in images)
out = Path('.private')
out.mkdir(exist_ok=True)
chart = {}
entries = []
issues = []
def center(img):
    x,y,r,b = img['bbox']
    return ((x+r)/2, (y+b)/2)
for i in images:
    if (i['width'],i['height']) == (276,388):
        x,y = center(i)
        key = (x-.375, y-.375)
        assert key not in chart
        chart[key] = dict(id=f'p{len(chart)+1}',kind='person',x=str(key[0]),y=str(key[1]),
                          status='Требует проверки',source=f'PDF · {x:.1f}, {y:.1f}')
if not chart:
    raise ValueError('Не найдены рамки исходной схемы')
def nearest(x,y):
    return min(chart,key=lambda k:(k[0]-x)**2+(k[1]-y)**2)
def split(s):
    return re.sub(r'(?<=[а-яё])(?=[А-ЯЁ])|(?<=\d)(?=[а-яА-ЯёЁ])|(?<=[а-яё])(?=\d)',' ',s).strip()
data = collections.defaultdict(list)
for block in page.get_text('dict',flags=0)['blocks']:
    for line in block['lines']:
        for span in line['spans']:
            x,y,r,b = span['bbox']
            if 'Trebuchet' not in span['font']:
                continue
            key = nearest((x+r)/2,y-70)
            if abs(key[0]-(x+r)/2)>82 or not 34<y-key[1]<180:
                issues.append(['text',x,y])
                continue
            data[key].append((y,x,'Bold' in span['font'],split(span['text'])))
def clean_location(text):
    text = re.sub(r'\s+Скончал(?:ся|ась)$', '', text.strip())
    text = re.sub(r',\s*', ', ', text)
    text = re.sub(r'(^|,\s*)([гдс])\.\s*', r'\1\2. ', text)
    text = re.sub(r'(?<=[а-яё])(?=область|области|обл\b|р-н|уезд|губерния|района)', ' ', text)
    return re.sub(r'^г\.\s*', '', text).strip()

months='янв фев мар апр май июн июл авг сен окт ноя дек'.split()
for key,person in chart.items():
    labels=sorted(data[key])
    person['name']=' '.join(t for _,_,bold,t in labels if bold).strip() or 'Неизвестно'
    raw=' '.join(t for _,_,bold,t in labels if not bold)
    person['notes']=raw
    for label,field,place in [('Рождение','birth','birthPlace'),('Смерть','death','deathPlace')]:
        m=re.search(label+r':\s*(.*?)(?=Рождение:|Смерть:|$)',raw)
        if not m: continue
        value,_,loc=m[1].partition(',')
        d=re.fullmatch(r'\s*(?:(\d{1,2})\s+([а-яё]{3})\.?\s+)?(\d{4})\s*',value,re.I)
        if d:
            person[field]=d[3]
            if d[1] and d[2].lower() in months:
                person[field]+=f'-{months.index(d[2].lower())+1:02d}-{int(d[1]):02d}'
        if not re.search(r'\d',value) and not re.search(r'приблизительно',value,re.I):
            loc=m[1]
        if loc and clean_location(loc): person[place]=clean_location(loc)
    if person['name']=='Неизвестно': issues.append(['name',person['id']])
    entries.append(person)
for i in images:
    if not 39<=i['bbox'][2]-i['bbox'][0]<=46 or counts[i['xref']]>5: continue
    x,y=center(i)
    p=chart[nearest(x,y)]
    pix=pdf.Pixmap(doc,i['xref'])
    p['portrait']='data:image/png;base64,'+base64.b64encode(pix.tobytes('png')).decode()
lines=[d['rect'] for d in page.get_drawings() if d['items'][0][0]=='l']
def link(a,b,t):
    left,right=chart[a]['id'],chart[b]['id']
    entries.append(dict(id=f'{t}-{left}-{right}',kind='edge',a=left,b=right,rel=t,status='Требует проверки',source='PDF'))
pairs={}
for r in lines:
    if r.width not in (97.5,3): continue
    x=r.x0+48.75
    if r.width==3 and (x-85.5,r.y0) not in chart: continue
    a,b=(x-85.5,r.y0),(x+85.5,r.y0)
    if a in chart and b in chart:
        pairs[x,r.y0]=[a,b]
        link(a,b,'partner')
    else: issues.append(['couple',x,r.y0])
children=set()
for v in lines:
    if not v.height: continue
    parents=pairs.get((v.x0,v.y0-1.5))
    if not parents: continue
    bars=[r for r in lines if r.width>0 and r.y0==v.y1 and r.x0<=v.x0<=r.x1]
    for leg in lines:
        if not leg.height or leg.y0!=v.y1: continue
        if not any(r.x0<=leg.x0<=r.x1 for r in bars): continue
        child=leg.x0,leg.y1+48.75
        if child not in chart:
            issues.append(['child',*child])
            continue
        children.add(child)
        for parent in parents: link(parent,child,'parent')
degree=collections.Counter(e[k] for e in entries if e['kind']=='edge' for k in ('a','b'))
for p in chart.values():
    if not degree[p['id']]: issues.append(['isolated',p['id']])
assert len({e['id'] for e in entries})==len(entries)
graph={p['id']:set() for p in chart.values()}
for edge in entries:
    if edge['kind']=='edge':
        graph[edge['a']].add(edge['b'])
        graph[edge['b']].add(edge['a'])
groups=[]
while graph:
    pending=[next(iter(graph))]
    group=[]
    while pending:
        key=pending.pop()
        if key in graph:
            group.append(key)
            pending.extend(sorted(graph.pop(key)))
    groups.append(sorted(group))
for i,group in enumerate(groups):
    for pid in group:
        person=next(e for e in chart.values() if e['id']==pid)
        if person['name']=='Неизвестно': continue
        same=[e['id'] for e in chart.values() if e['name']==person['name'] and e['id'] not in group]
        if same: issues.append(['possible_cross_branch_match',pid,same])
report=dict(people=len(chart),partners=len(pairs),children=len(children),components=list(map(len,groups)),photos=sum('portrait' in e for e in entries),
            births=sum('birth' in e for e in entries),issues=len(issues))
print(report,collections.Counter(i[0] for i in issues))
(out/'review.json').write_text(json.dumps(dict(report=report,issues=issues,sha256=hashlib.sha256(source.read_bytes()).hexdigest()),indent=2))
(out/'tree.json').write_text(json.dumps(entries,ensure_ascii=False,indent=2),encoding='utf-8')
