"""Generate decorative full-map trees and utility posts without relocating modeled homes."""
import json,random,math
from pathlib import Path
from shapely.geometry import Polygon,LineString,Point
from shapely.ops import unary_union
from shapely.prepared import prep
from scipy.spatial import cKDTree
import numpy as np
R=Path(__file__).resolve().parent;D=R/'dist';load=lambda f:json.loads((D/f).read_text().split('=',1)[1].strip().rstrip(';'))
g=load('full-geography.js');o=load('osm-data.js');land=Polygon(g['landBoundary']);rng=random.Random(552026)
houses=np.array([[x,z] for _,x,z,a in g['homes']]);tree=cKDTree(houses)
blocks=[]
for w in o['ways']:
 if w['kind'] in ('water','building','stream','road') or w['kind']=='land' and w['type']=='cemetery':
  if w['polygon']:blocks.append(Polygon(w['coords'],w.get('holes',[])).buffer(0))
  else:blocks.append(LineString(w['coords']).buffer(.5 if w['kind']=='road' else .35))
blocks.extend(Point(p).buffer(2.2) for p in o['shelters']);block=unary_union(blocks)
allowed=prep(land.buffer(-.6).difference(block.buffer(.55)))
access_paths=unary_union([LineString([[x,z],g['anchors'][a]['xy']]).buffer(.18) for _,x,z,a in g['homes']]);allowed=prep(land.buffer(-.6).difference(unary_union([block.buffer(.55),access_paths])))
veg=[];x0,z0,x1,z1=land.bounds
for k in range(15000):
 x=rng.uniform(x0,x1);z=rng.uniform(z0,z1)
 if not allowed.covers(Point(x,z)) or tree.query([x,z])[0]<1.0 or any(math.dist([x,z],p[:2])<1.8 for p in veg):continue
 veg.append([round(x,4),round(z,4),rng.choice(['tree','tree','palm','flower','shrub']),rng.randrange(10),round(rng.uniform(.7,1.4),3)])
 if len(veg)>=210:break
# Sample mapped road segments at regular spacing and place posts beside, not on, the carriageway.
poles=[];wires=[];safe=prep(land.buffer(-.4).difference(unary_union([block,access_paths]).buffer(.1)))
for w in o['ways']:
 if w['kind']!='road' or w['type'] in ('footway','path'):continue
 line=LineString(w['coords']);L=line.length;prev=None
 for d in np.arange(2.,L,5.5):
  pt=line.interpolate(float(d));a=line.interpolate(max(0,d-.1));b=line.interpolate(min(L,d+.1));dx=b.x-a.x;dz=b.y-a.y;n=math.hypot(dx,dz)
  if n<1e-8:continue
  off=.85 if w['type'] in ('secondary','tertiary') else .65
  opts=[(pt.x+sgn*(-dz/n)*off,pt.y+sgn*dx/n*off) for sgn in (1,-1)]
  p=next((p for p in opts if safe.covers(Point(p)) and tree.query(p)[0]>.48 and all(math.dist(p,q[:2])>3 for q in poles)),None)
  if p is None:prev=None;continue
  q=[round(p[0],4),round(p[1],4),round(math.atan2(dx,dz),5)];poles.append(q)
  if prev is not None and math.dist(prev[:2],q[:2])<8:wires.append([prev,q])
  prev=q
  if len(poles)>=130:break
 if len(poles)>=130:break
(D/'full-landscape.js').write_text('const fullLandscape='+json.dumps(dict(vegetation=veg,poles=poles,wires=wires),separators=(',',':'))+';\n')
print(len(veg),len(poles),len(wires))
