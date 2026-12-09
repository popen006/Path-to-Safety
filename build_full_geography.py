"""Build deterministic synthetic whole-barangay home locations and shared OSM network paths.
Coordinates are 10m scene units in the same projection as osm-data.js. No verified addresses.
"""
import csv, json, math, random, heapq, collections, xml.etree.ElementTree as ET
from pathlib import Path
import numpy as np
from scipy.spatial import cKDTree
from shapely.geometry import Point, Polygon, LineString
from shapely.ops import unary_union, linemerge, split
from shapely.prepared import prep
import model, hazard_model as hm
ROOT=Path(__file__).resolve().parent
D=ROOT/'dist'; G=hm.GEO
origin=(122.995,14.115); mx=111320*math.cos(math.radians(origin[1])); my=110650
xy=lambda lon,lat:((lon-origin[0])*mx/10,-(lat-origin[1])*my/10)
lonlat=lambda p:(origin[0]+p[0]*10/mx,origin[1]-p[1]*10/my)
root=ET.parse(ROOT/'merged-map.osm').getroot(); nodes={n.get('id'):xy(float(n.get('lon')),float(n.get('lat'))) for n in root.findall('node')}
# Retain the same OSM network topology; add points every 10m along links for access anchors.
graph=collections.defaultdict(dict); coords={}; segments=[]
for w in root.findall('way'):
 tags={a.get('k'):a.get('v') for a in w.findall('tag')}
 if 'highway' not in tags: continue
 ids=[a.get('ref') for a in w.findall('nd') if a.get('ref') in nodes]
 for a,b in zip(ids,ids[1:]):
  p,q=nodes[a],nodes[b]; length=math.dist(p,q)
  if length<1e-8: continue
  n=max(1,math.ceil(length)); prev=a; coords[a]=p
  for j in range(1,n+1):
   key=b if j==n else f'{min(a,b)}:{max(a,b)}:{j if a<b else n-j}'
   coords[key]=(p[0]+(q[0]-p[0])*j/n,p[1]+(q[1]-p[1])*j/n)
   d=math.dist(coords[prev],coords[key]);graph[prev][key]=d;graph[key][prev]=d;prev=key

def dijkstra(s):
 dist={s:0.}; previous={}; queue=[(0.,s)]
 while queue:
  d,u=heapq.heappop(queue)
  if d!=dist[u]: continue
  for v,w in graph[u].items():
   nd=d+w
   if nd<dist.get(v,math.inf):dist[v]=nd;previous[v]=u;heapq.heappush(queue,(nd,v))
 return dist,previous
main=min(graph,key=lambda n:math.dist(coords[n],G['shelters'][0])); main_dist,_=dijkstra(main)
keys=sorted(main_dist); pts=np.array([coords[k] for k in keys]); tree=cKDTree(pts)
snaps=[keys[int(tree.query(s)[1])] for s in G['shelters']]; shelter_trees=[dijkstra(s) for s in snaps]
poly=Polygon(G['boundary']).buffer(0); zones=[Polygon(p).buffer(0).intersection(poly) for p in G['zones']]
# Actual mapped coastline and named Daet River centerlines in the source OSM.
coast_parts=[];river_parts=[]
for w in root.findall('way'):
 tags={a.get('k'):a.get('v') for a in w.findall('tag')};p=[nodes[a.get('ref')] for a in w.findall('nd') if a.get('ref') in nodes]
 if len(p)<2:continue
 if tags.get('natural')=='coastline':coast_parts.append(LineString(p))
 if tags.get('waterway')=='river' and tags.get('name')=='Daet River':river_parts.append(LineString(p))
coastline=linemerge(coast_parts); riverline=linemerge(river_parts)
assert coastline.geom_type==riverline.geom_type=='LineString'
# OSM coastline is oriented land-left in lon/lat; north becomes negative z, reversing the sign.
# The joined line crosses the KML polygon, separating the small seaward piece.
coast_coords=list(coastline.coords)
assert len(coast_coords)>2
# Ensure direction matches the original OSM coastline's directed segment.
if not any(math.dist(coast_coords[0],q.coords[0])<1e-6 for q in coast_parts):
 coast_coords.reverse();coastline=LineString(coast_coords)
def sea_side(p):
 q=p.representative_point();a,b=min(zip(coast_coords,coast_coords[1:]),key=lambda seg:LineString(seg).distance(q))
 return (b[0]-a[0])*(q.y-a[1])-(b[1]-a[1])*(q.x-a[0])>0
pieces=list(split(poly,coastline).geoms);sea=unary_union([p for p in pieces if sea_side(p)]);land=poly.difference(sea)
assert land.geom_type=='Polygon' and not sea.is_empty
source_config={'coast':list(coastline.coords),'river':list(riverline.coords),'rain':hm.RAIN_POINTS}
def full_arrival(p,m):
 if m=='combined':return min(full_arrival(p,k) for k in hm.MECHANISMS[:3])
 if m=='rain':d=min(math.dist(p,a) for a in hm.RAIN_POINTS)
 else:d=(coastline if m=='coastal' else riverline).distance(Point(p))
 return .04+.80*min(1,d/hm.CONFIG['normalizers'][m])
# No proposed dwelling footprints intersect mapped roads, mapped water, streams, buildings or known shelters.
water=unary_union([Polygon(w['coords'],w.get('holes',[])).buffer(0) if w['polygon'] else LineString(w['coords']).buffer(.30) for w in G['ways'] if w['kind'] in ('water','stream')])
footprints=unary_union([Polygon(w['coords'],w.get('holes',[])).buffer(0) for w in G['ways'] if w['kind']=='building' and w['polygon']])
roads=unary_union([LineString(w['coords']).buffer(.50 if w['type'] in ('secondary','tertiary') else .29) for w in G['ways'] if w['kind']=='road'])
protected=unary_union([Polygon(w['coords'],w.get('holes',[])).buffer(0) for w in G['ways'] if w['kind']=='land' and w['type']=='cemetery']+[Point(s).buffer(1.8) for s in G['shelters']])
water=unary_union([water,sea]);forbidden=unary_union([water,footprints,roads,protected]).buffer(.36)
# Compact 4.8 x 4.5m stylized dwelling; larger houses not justified by data. Center separation >= 6m.
# Place preferentially near roads but spread among zones; dry grid is sampled with fixed seed.
access_barrier=prep(unary_union([water,footprints,protected]).buffer(.02))
rng=random.Random(482026); homes=[]; labels=['1-A','1-B','2','3','4']; zone_info=[]
used=[]
for z,(name,n,pop) in enumerate(model.ZONES):
 usable=zones[z].buffer(-.36).difference(forbidden); pred=prep(usable)
 x0,y0,x1,y1=usable.bounds; grid=.60
 candidates=[]
 for j in range(math.ceil((y1-y0)/grid)+1):
  y=y0+j*grid
  for i in range(math.ceil((x1-x0)/grid)+1):
   x=x0+i*grid
   if pred.covers(Point(x,y)) and (not used or all(math.dist((x,y),p)>=.59 for p in used if abs(x-p[0])<.6 and abs(y-p[1])<.6)):
    candidates.append((x,y))
 if len(candidates)<n:raise RuntimeError(f'Zone {name}: {len(candidates)} candidates for {n}')
 distances, nearest=tree.query(candidates)
 # Random weighted ranking emphasizes access to connected roads, while not assuming surveyed residences.
 ordered=sorted(range(len(candidates)),key=lambda j:-math.log(max(rng.random(),1e-12))*(1+distances[j]/4)**2)
 placed=0
 for j in ordered:
  p=candidates[j]; anchor=int(nearest[j]);
  if access_barrier.intersects(LineString([p,pts[anchor]])):
   _, others=tree.query(p,k=min(100,len(keys)))
   anchor=next((int(k) for k in others if not access_barrier.intersects(LineString([p,pts[int(k)]]))),-1)
  if anchor<0:continue
  homes.append([z,round(p[0],5),round(p[1],5),anchor]);used.append(p);placed+=1
  if placed==n:break
 if placed<n:raise RuntimeError(f'Zone {name}: only {placed} dry-access candidates for {n}')
 zone_info.append({'purok':labels[z],'households':n,'residents':pop,'dry_candidates':len(candidates),'zone_area_m2':round(zones[z].area*100,1)})
# Group pickup locations are connected road nodes nearest the zone's synthetic-house centroid.
zone_anchors=[]; pickup_trees=[]
for z in range(5):
 points=np.array([[h[1],h[2]] for h in homes if h[0]==z]); center=points.mean(axis=0); k=int(tree.query(center)[1]);zone_anchors.append(k);pickup_trees.append(dijkstra(keys[k]))
# Shared anchors are indexed for every household, avoid repeated route arrays.
def route_from(anchor,tree_spec,target):
 start=keys[anchor]; ds,prev=tree_spec;path=[coords[start]]
 while start in prev:
  start=prev[start];path.append(coords[start])
 if target is not None and math.dist(path[-1],target)>1e-7:path.append(target)
 return [[round(a,5),round(b,5)] for a,b in path]
anchor_indices=sorted(set(h[3] for h in homes)|set(zone_anchors)); anchor_map={j:i for i,j in enumerate(anchor_indices)}
anchors=[]
for j in anchor_indices:
 anchors.append({'xy':[round(v,5) for v in pts[j]],'routes':[route_from(j,shelter_trees[k],G['shelters'][k]) for k in range(3)],'pickup':[route_from(j,pickup_trees[z],None) for z in range(5)]})
for h in homes:h[3]=anchor_map[h[3]]
pickups=[anchor_map[j] for j in zone_anchors]
# Sample 16 equal arc-length points per independent trip, including modeled access connector.
# Fleet routes use the selected common pickup, not a fictitious direct path to every home.
home_arrival={m:[] for m in hm.MECHANISMS};route_arrival={m:[] for m in hm.MECHANISMS};pickup_arrival={m:[] for m in hm.MECHANISMS}
for h in homes:
 z,x,y,a=h;p=[x,y]; rr=[hm.route_points([p]+r) for r in anchors[a]['routes']]
 for m in hm.MECHANISMS:
  home_arrival[m].append(round(full_arrival(p,m),6));route_arrival[m].append([[round(full_arrival(q,m),6) for q in r] for r in rr])
for m in hm.MECHANISMS:
 pickup_arrival[m]=[[[round(full_arrival(q,m),6) for q in hm.route_points(r)] for r in anchors[a]['routes']] for a in pickups]
# Support exact route exposure evaluation for assisted households: access path + pooled vehicle route.
access_arrival={m:[] for m in hm.MECHANISMS}
for z,x,y,a in homes:
 p=[x,y];samples=hm.route_points([p]+anchors[a]['pickup'][z]);
 for m in hm.MECHANISMS:access_arrival[m].append([round(full_arrival(q,m),6) for q in samples])
result={'homes':homes,'anchors':anchors,'pickups':pickups,'zoneInfo':zone_info,'homeArrival':home_arrival,'routeArrival':route_arrival,'pickupArrival':pickup_arrival,'accessArrival':access_arrival,'seed':482026,'sourceConfig':source_config,'landBoundary':list(land.exterior.coords),'seaStudy':list(sea.exterior.coords)}
(D/'full-geography.js').write_text('const fullGeoData='+json.dumps(result,separators=(',',':'))+';\n')
with (ROOT/'research'/'full_population_placement.csv').open('w',newline='') as f:
 w=csv.writer(f);w.writerow(['synthetic_household_id','purok','modeled_longitude','modeled_latitude','assumed_access_connector_m','road_km_main_including_connectors','road_km_school_1','road_km_school_2','inside_indicative_purok'])
 for i,(z,x,y,a) in enumerate(homes):
  p=[x,y];routes=anchors[a]['routes'];w.writerow([f'FP-{i+1:04}',labels[z],*[round(v,8) for v in lonlat(p)],round(math.dist(p,anchors[a]['xy'])*10,1),*[round(sum(math.dist(s,t) for s,t in zip([p]+r,r))/100,4) for r in routes],zones[z].covers(Point(p))])
print('Placed',len(homes),'households;',len(anchors),'shared anchors.',zone_info,flush=True)
