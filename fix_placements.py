import json,math,csv,heapq
from pathlib import Path
from shapely.geometry import Point,Polygon,LineString
from shapely.ops import unary_union
D=Path('dist')
def load(n):return json.loads((D/n).read_text().split('=',1)[1].strip().rstrip(';'))
def save(n,v,d):(D/n).write_text('const '+v+'='+json.dumps(d,separators=(',',':'))+';\n')
g=load('osm-data.js');c=load('compact-data.js');co=load('coastal-data.js')
S=3.17475;TX=10.98195;TZ=-47.23273
F=lambda p:[p[0]*S+TX,p[1]*S+TZ];I=lambda p:[(p[0]-TX)/S,(p[1]-TZ)/S]
labels=['1-A','1-B','2','3','4'];zones=[Polygon([F(p) for p in z]).buffer(0) for z in g['zones']]
roads=unary_union([LineString(r['coords']) for r in c['roads'] if len(r['coords'])>1]);wet=unary_union([Polygon([F(p) for p in w['coords']]).buffer(0) for w in g['ways'] if w['kind']=='water' and w['polygon']]);shore=LineString(co['shore']);
def bank(x):return c['creekBase']+3.825*(math.sin(x/3.825*.038)*3+math.sin(x/3.825*.083)*1.2)
# Existing paths share actual OSM road nodes. Exclude the off-network shelter endpoint from candidate anchors.
old=[dict(h) for h in g['homes']]; graph={}; anchors=set()
for h in old:
 for route in h['routes']:
  for a,b in zip(route,route[1:]):
   a,b=tuple(a),tuple(b);graph.setdefault(a,{})[b]=math.dist(a,b);graph.setdefault(b,{})[a]=math.dist(a,b)
  anchors.update(map(tuple,route[:-1]))
def tree(s):
 s=tuple(s);d={s:0};prev={};q=[(0,s)]
 while q:
  v,a=heapq.heappop(q)
  if v!=d[a]:continue
  for b,w in graph[a].items():
   if v+w<d.get(b,math.inf):d[b]=v+w;prev[b]=a;heapq.heappush(q,(v+w,b))
 return d,prev
trees=[tree(s) for s in g['shelters']]; anchors=sorted(a for a in anchors if all(a in d for d,_ in trees))
def path(a,k):
 d,prev=trees[k];r=[a];s=tuple(g['shelters'][k]);
 while a!=s:a=prev[a];r.append(a)
 return [list(p) for p in r]
placed=[]; report=[]
# Preserve valid compact houses first; then select nearby dry lots inside the assigned approximate polygon.
def valid(p,z):
 q=Point(p);return zones[z].buffer(-4).covers(q) and roads.distance(q)>4 and (wet.is_empty or wet.distance(q)>5) and shore.distance(q)>18 and p[1]<bank(p[0])-12 and all(math.dist(p,s)>15 for s in c['shelters']) and all(math.dist(p,a)>12 for a in placed)
order=sorted(range(20),key=lambda i:not zones[labels.index(g['homes'][i]['purok'])].buffer(-4).covers(Point(c['homes'][i]['house'])))
for i in order:
 h=g['homes'][i];ch=c['homes'][i];z=labels.index(h['purok']);prior=ch['house'];a0=tuple(old[i]['xy']);
 if valid(prior,z):p=prior
 else:
  x0,y0,x1,y1=zones[z].bounds; candidates=[]
  for x in range(math.ceil(x0),math.floor(x1)+1,3):
   for y in range(math.ceil(y0),math.floor(y1)+1,3):
    p=[x,y]
    if valid(p,z):candidates.append(p)
  if not candidates:raise ValueError(('no lot',i,z))
  p=min(candidates,key=lambda p:math.dist(p,prior)*.35+min(math.dist(p,F(a)) for a in anchors))
 placed.append(p);geo=I(p);a=min(anchors,key=lambda a:math.dist(geo,a));
 # Keep original road anchor for unchanged lots when it remains nearby.
 if math.dist(p,prior)<.001 and a0 in anchors:a=a0
 routes=path(a,0); km=(math.dist(geo,a)+trees[0][0][a])/100
 h.update(xy=geo,lonlat=[122.995+geo[0]*10/(111320*math.cos(math.radians(14.115))),14.115-geo[1]*10/110650],km=round(km,3),error=round(km-h['target'],3) if h['target'] is not None else None,zoneMatch=True,routes=[[geo]+path(a,k) for k in range(3)])
 ch.update(house=p,road=F(a),routes=[[F(q) for q in path(a,k)] for k in range(3)])
 report.append((i,h['id'],h['purok'],round(math.dist(p,prior),2),round(math.dist(geo,a)*10,1)))
# Zone pickup locations use a representative corrected household road anchor.
for z,label in enumerate(labels):
 hs=[h for h in c['homes'] if h['purok']==label];ref=min(hs,key=lambda h:sum(math.dist(h['road'],j['road']) for j in hs));c['zones'][z].update(road=ref['road'],routes=ref['routes'])
# Remove filler conflicts with corrected dwelling locations.
c['fillers']=[f for f in c['fillers'] if all(math.dist(f[1:3],p)>12 for p in placed)]
assert all(zones[labels.index(h['purok'])].covers(Point(ch['house'])) for h,ch in zip(g['homes'],c['homes']))
assert all(Polygon(g['zones'][labels.index(h['purok'])]).covers(Point(h['xy'])) for h in g['homes'])
save('osm-data.js','osmData',g);save('compact-data.js','compactData',c)
with open('household-placement.csv','w',newline='') as f:
 w=csv.writer(f);w.writerow(['household','purok_label','reported_road_km','modeled_route_km_including_connectors','difference_km','modeled_lon','modeled_lat','inside_approximate_purok','assumed_house_to_road_connector_m']);by={r[1]:r for r in report};w.writerows([h['id'],h['purok'],h['target'],h['km'],h['error'],*h['lonlat'],True,by[h['id']][-1]] for h in g['homes'])
print(sorted(report));print('All 20 inside assigned zones in both views')
