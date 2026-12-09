import json,math,csv
from pathlib import Path
from shapely.geometry import Point,LineString,Polygon
from shapely.ops import unary_union
D=Path('dist');load=lambda n:json.loads((D/n).read_text().split('=',1)[1].strip().rstrip(';'))
def save(n,v,d):(D/n).write_text('const '+v+'='+json.dumps(d,separators=(',',':'))+';\n')
g=load('osm-data.js');c=load('compact-data.js');f=load('full-geography.js');co=load('coastal-data.js');S=3.17475;TX=10.98195;TZ=-47.23273
F=lambda p:[p[0]*S+TX,p[1]*S+TZ]; labels=['1-A','1-B','2','3','4']; roads=unary_union([LineString(r['coords']) for r in c['roads'] if len(r['coords'])>1]);shore=LineString(co['shore']);bank=lambda x:c['creekBase']+3.825*(math.sin(x/3.825*.038)*3+math.sin(x/3.825*.083)*1.2)
placed=[]; rows=[]
for h,ch in zip(g['homes'],c['homes']):
 z=labels.index(h['purok']); prior=h['xy']; candidates=[]
 for zz,x,y,a in f['homes']:
  if zz!=z:continue
  p=F([x,y]);q=Point(p)
  if roads.distance(q)<4 or shore.distance(q)<18 or p[1]>bank(p[0])-12 or any(math.dist(p,j)<12 for j in placed) or any(math.dist(p,s)<15 for s in c['shelters']):continue
  ar=f['anchors'][a]; route=[[x,y]]+ar['routes'][0]; km=sum(math.dist(u,v) for u,v in zip(route,route[1:]))/100
  candidates.append((math.dist([x,y],prior)+2*abs(km-(h['target'] or km))+math.dist([x,y],ar['xy']),x,y,a,km))
 if not candidates:raise RuntimeError(('no candidates',h['id']))
 _,x,y,a,km=min(candidates);ar=f['anchors'][a];p=[x,y];placed.append(F(p)); ll=[122.995+x*10/(111320*math.cos(math.radians(14.115))),14.115-y*10/110650];h.update(xy=p,lonlat=ll,km=round(km,3),error=round(km-h['target'],3) if h['target'] is not None else None,zoneMatch=True,routes=[[p]+r for r in ar['routes']]);ch.update(house=F(p),road=F(ar['xy']),routes=[[F(v) for v in r] for r in ar['routes']]);rows.append([h['id'],h['purok'],h['target'],h['km'],h['error'],*ll,True,round(math.dist(p,ar['xy'])*10,1)])
for z,label in enumerate(labels):
 hs=[h for h in c['homes'] if h['purok']==label];ref=min(hs,key=lambda h:sum(math.dist(h['road'],j['road']) for j in hs));c['zones'][z].update(house=ref['house'],road=ref['road'],routes=ref['routes'])
c['fillers']=[v for v in c['fillers'] if all(math.dist(v[1:3],p)>12 for p in placed)]
assert all(Polygon(g['zones'][labels.index(h['purok'])]).covers(Point(h['xy'])) for h in g['homes']);save('osm-data.js','osmData',g);save('compact-data.js','compactData',c)
with open('household-placement.csv','w') as fp:
 w=csv.writer(fp);w.writerow(['household','purok_label','reported_road_km','modeled_route_km_including_connectors','difference_km','modeled_lon','modeled_lat','inside_approximate_purok','assumed_house_to_road_connector_m']);w.writerows(rows)
print('PASS 20 survey homes within corrected zones')
