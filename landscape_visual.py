from pathlib import Path
import json,re,random,math
from shapely.geometry import Point,LineString,Polygon,box
from shapely.ops import unary_union
D=Path(__file__).parent/'dist'; load=lambda n:json.loads((D/n).read_text().split('=',1)[1].strip().rstrip(';'))
c=load('compact-data.js'); co=load('coastal-data.js'); s=.85
p=lambda a:tuple(v*s for v in a)
roads=[LineString([p(a) for a in r['coords']]) for r in c['roads'] if len(r['coords'])>1]; road=unary_union(roads)
paths=unary_union([LineString([p(h['house']),p(h['road'])]) for h in c['homes']]); homes=unary_union([Point(p(h['house'])).buffer(10) for h in c['homes']]+[Point(p(a)).buffer(17) for a in c['shelters']]); area=Polygon([p(a) for a in c['boundary']]).buffer(-7)
shore=LineString([p(a) for a in co['shore']]); rng=random.Random(7319)
old=re.search(r'compactData.fillers=(\[.*?\])\.map', (D/'compact-display.js').read_text()).group(1); fillers=json.loads(old); occupied=[(x*s,z*s,10 if k=='field' else 5) for k,x,z in fillers]; poles=[]; wires=[]
def dry(x,z):
 return area.covers(Point(x,z)) and z< c['creekBase']*s-12 and z>shore.interpolate(shore.project(Point(x,z))).y+20
for r,line in zip([r for r in c['roads'] if len(r['coords'])>1],roads):
 if r['type'] in ('path','footway','steps') or line.length<26:continue
 prev=None
 for d in range(7,int(line.length)-3,19):
  a=line.interpolate(d);b=line.interpolate(min(d+1,line.length));dx,dz=b.x-a.x,b.y-a.y;l=math.hypot(dx,dz)
  if l<.01:continue
  x,z=a.x-3.5*dz/l,a.y+3.5*dx/l; pt=Point(x,z)
  if not dry(x,z) or road.distance(pt)<2.7 or paths.distance(pt)<2 or homes.intersects(pt) or any(math.hypot(x-u,z-v)<9 for u,v,*_ in poles) or any(math.hypot(x-u,z-v)<rad for u,v,rad in occupied):prev=None;continue
  yaw=math.atan2(dx,dz); poles.append([x,z,yaw]);
  if prev and math.hypot(x-prev[0],z-prev[1])<25 and not LineString([prev[:2],[x,z]]).intersects(homes):wires.append([prev,[x,z,yaw]])
  prev=[x,z,yaw]
new=[]; minx,minz,maxx,maxz=area.bounds
for i in range(16000):
 if len(new)>=155:break
 x,z=rng.uniform(minx,maxx),rng.uniform(minz,maxz);pt=Point(x,z); kind=rng.choices(['tree','palm','flower','ornamental'],[45,15,23,17])[0];radius=5 if kind in ('tree','palm') else 3
 if not dry(x,z) or road.distance(pt)<radius+3 or paths.distance(pt)<radius+2 or homes.distance(pt)<radius or any(math.hypot(x-u,z-v)<radius+rad for u,v,rad in occupied) or any(math.hypot(x-u,z-v)<radius+3 for u,v,*_ in poles):continue
 occupied.append((x,z,radius));new.append([kind,round(x,3),round(z,3)])
(D/'landscape-data.js').write_text('const landscapeData='+json.dumps({'plants':new,'poles':poles,'wires':wires},separators=(',',':'))+';\n')
print('Added',len(new),'plant groups,',len(poles),'poles,',len(wires),'wire spans')
