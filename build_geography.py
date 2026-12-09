"""Build offline OSM geometry and reproducible road-distance placement. Requires scipy, shapely."""
import xml.etree.ElementTree as ET, json, math, heapq, random, collections
from pathlib import Path
from shapely.geometry import Point, Polygon, LineString, box
from shapely.ops import transform
from scipy.optimize import linear_sum_assignment
from survey_model import DIST, ZONE
ROOT=Path(__file__).parent
r=ET.parse(ROOT/'merged-map.osm').getroot(); k=ET.parse(ROOT/'study-area.kml').getroot(); ns={'k':'http://www.opengis.net/kml/2.2'}
features=[]
for p in k.findall('.//k:Placemark',ns):
 c=p.find('.//k:coordinates',ns)
 if c is not None: features.append(dict(name=p.findtext('k:name',namespaces=ns),coords=[list(map(float,s.split(',')[:2])) for s in c.text.split()]))
origin=(122.995,14.115); mx=111320*math.cos(math.radians(origin[1])); my=110650
# Scene units are 10 metres; north is negative z.
def xy(p):return ((p[0]-origin[0])*mx/10,-(p[1]-origin[1])*my/10)
def lonlat(p):return [origin[0]+p[0]*10/mx,origin[1]-p[1]*10/my]
def dist(a,b):return math.hypot(a[0]-b[0],a[1]-b[1])
boundary=[xy(p) for p in features[0]['coords']]; poly=Polygon(boundary)
shelters=[xy(f['coords'][0]) for f in features[1:]]
b=r.find('bounds').attrib; corners=[xy((float(b[x]),float(b[y]))) for x,y in [('minlon','minlat'),('maxlon','maxlat')]]
# Keep complete export rectangle plus supplied study polygon; no built-up cropping.
xs=[p[0] for p in boundary+corners]; zs=[p[1] for p in boundary+corners]; bounds=[min(xs),min(zs),max(xs),max(zs)]; area=box(*bounds)
nodes={n.get('id'):xy((float(n.get('lon')),float(n.get('lat')))) for n in r.findall('node')}
ways=[]; graph=collections.defaultdict(dict); roadnodes={}; cand=set(); edges=[]
def edge(a,b):
 d=dist(roadnodes[a],roadnodes[b]);graph[a][b]=d;graph[b][a]=d
for w in r.findall('way'):
 t={a.get('k'):a.get('v') for a in w.findall('tag')}; ids=[n.get('ref') for n in w.findall('nd') if n.get('ref') in nodes]; pts=[nodes[i] for i in ids]
 if len(pts)<2:continue
 kind='road' if 'highway' in t else 'building' if 'building' in t else 'water' if t.get('natural')=='water' or 'water' in t else 'stream' if 'waterway' in t else 'land' if 'landuse' in t else None
 if kind is None:continue
 closed=ids[0]==ids[-1] and len(pts)>3
 shape=(Polygon(pts).buffer(0) if closed and kind in ('building','water','land') else LineString(pts)).intersection(area)
 for s in getattr(shape,'geoms',[shape]):
  if s.is_empty:continue
  if s.geom_type=='Polygon': coords=list(s.exterior.coords); holes=[list(h.coords) for h in s.interiors]
  elif s.geom_type=='LineString':coords=list(s.coords);holes=[]
  else:continue
  ways.append(dict(kind=kind,type=t.get('highway',t.get('building',t.get('landuse',''))),coords=coords,holes=holes,polygon=s.geom_type=='Polygon'))
 if kind!='road':continue
 # preserve original shared OSM node topology; interpolate intermediate points on each segment
 for a,b in zip(ids,ids[1:]):
  pa,pb=nodes[a],nodes[b]; roadnodes[a]=pa;roadnodes[b]=pb; steps=max(1,math.ceil(dist(pa,pb)/2)); prev=a
  for j in range(1,steps+1):
   key=b if j==steps else f'{min(a,b)}:{max(a,b)}:{j if a<b else steps-j}'
   roadnodes[key]=(pa[0]+(pb[0]-pa[0])*j/steps,pa[1]+(pb[1]-pa[1])*j/steps);edge(prev,key);prev=key
   if t['highway'] in ('residential','unclassified','service') and poly.covers(Point(roadnodes[key])):cand.add(key)
def dijkstra(start):
 ds={start:0}; prev={}; q=[(0,start)]
 while q:
  d,u=heapq.heappop(q)
  if d!=ds[u]:continue
  for v,dd in graph[u].items():
   nd=d+dd
   if nd<ds.get(v,math.inf):ds[v]=nd;prev[v]=u;heapq.heappush(q,(nd,v))
 return ds,prev
main=min(graph,key=lambda n:dist(roadnodes[n],shelters[0])); base,_=dijkstra(main)
snaps=[min(base,key=lambda n:dist(roadnodes[n],s)) for s in shelters]; trees=[dijkstra(n) for n in snaps]
# exclude school footprints and water; candidates are modeled roadside points, not actual houses.
water=[Polygon(w['coords']) for w in ways if w['kind']=='water' and w['polygon']]
options=sorted(n for n in cand if n in base and not any(p.covers(Point(roadnodes[n])) for p in water))
if len(options)<20:raise ValueError('Insufficient connected roadside candidates')
# Indicative schematic image is not georeferenced; normalized partitions are explicit modeling assumptions.
px0,pz0,px1,pz1=poly.bounds
X=lambda u:px0+u*(px1-px0)
Z=lambda v:pz0+v*(pz1-pz0)
raw=[[(.51,.39),(1,.28),(1,.68),(.50,.65)],[(.50,.65),(1,.68),(1,1),(.39,1)],[(.42,0),(1,0),(1,.28),(.51,.39)],[(0,.39),(.51,.39),(.50,.65),(.39,1),(0,1)],[(0,0),(.42,0),(.51,.39),(0,.39)]]
zones=[Polygon([(X(u),Z(v)) for u,v in rr]).intersection(poly) for rr in raw]
rng=random.Random(2026); main_offset=dist(roadnodes[main],shelters[0]); km=lambda n:(base[n]+main_offset)/100
max_candidate_km=max(map(km,options))
cost=[[(0 if zones[ZONE[i]].covers(Point(roadnodes[n])) else 10000+zones[ZONE[i]].distance(Point(roadnodes[n])))+(abs(km(n)-d) if d is not None else 0)+rng.random()*.01 for n in options] for i,d in enumerate(DIST)]
_, chosen=linear_sum_assignment(cost)
def path(n,i):
 ds,prev=trees[i]; route=[roadnodes[n]]
 while n!=snaps[i]:n=prev[n];route.append(roadnodes[n])
 route.append(shelters[i]);return route
homes=[]
for i,j in enumerate(chosen):
 n=options[j]; actual=km(n); target=DIST[i]; homes.append(dict(id=f'HH-{i+1:02}',purok=['1-A','1-B','2','3','4'][ZONE[i]],xy=roadnodes[n],lonlat=lonlat(roadnodes[n]),target=target,km=round(actual,3),error=round(actual-target,3) if target is not None else None,zoneMatch=zones[ZONE[i]].covers(Point(roadnodes[n])),routes=[path(n,s) for s in range(3)]))
# route lengths may include paths outside display rectangle, retain those in view extent
out=dict(zones=[list(z.exterior.coords) if z.geom_type=='Polygon' else [] for z in zones],bounds=bounds,boundary=boundary,shelters=shelters,names=[f['name'] for f in features[1:]],ways=ways,homes=homes,coverage=b,roadCount=sum(w['kind']=='road' for w in ways),buildingCount=sum(w['kind']=='building' for w in ways),snapMeters=[round(dist(roadnodes[n],s)*10,1) for n,s in zip(snaps,shelters)],candidateCount=len(options),maxKm=round(max(map(km,options)),3),minKm=round(min(map(km,options)),3))
(ROOT/'dist'/'osm-data.js').write_text('const osmData='+json.dumps(out,separators=(',',':'))+';\n')
import csv
with (ROOT/'household-placement.csv').open('w',newline='') as f:
 w=csv.writer(f);w.writerow(['household','purok_label','reported_road_km','mapped_route_km_including_shelter_connector','difference_km','modeled_lon','modeled_lat','inside_approximate_purok']);w.writerows([h['id'],h['purok'],h['target'],h['km'],h['error'],*h['lonlat'],h['zoneMatch']] for h in homes)
print({k:out[k] for k in ['roadCount','buildingCount','snapMeters','candidateCount','maxKm','minKm']}); print([(h['id'],h['target'],h['km']) for h in homes])
