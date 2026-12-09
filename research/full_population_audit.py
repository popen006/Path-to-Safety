"""Verify whole-population geography, replays, fleet loads, thresholds and summary CSV.
Run with Python 3 + numpy/scipy/shapely; use --regenerate-ranges to check all paired seeds.
"""
import csv,json,math,collections,sys,argparse,itertools,time
from pathlib import Path
from concurrent.futures import ProcessPoolExecutor
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
import model,build_full_replays as build
from shapely.geometry import Point,Polygon,LineString
from shapely.ops import unary_union
from shapely.prepared import prep
from scipy.spatial import cKDTree
import numpy as np
D=ROOT/'dist';load=lambda n:json.loads((D/n).read_text().split('=',1)[1].strip().rstrip(';'))
G=load('full-geography.js');O=load('osm-data.js');R=load('replay.js');N=2416
zones=[Polygon(p).buffer(0) for p in O['zones']];land=Polygon(G['landBoundary']);sea=Polygon(G['seaStudy'])
homes=G['homes'];anchors=G['anchors'];counts=collections.Counter(h[0] for h in homes)
assert [counts[i] for i in range(5)]==[570,225,550,497,574];assert len(homes)==N
assert R['households']==[[h['z'],h['size'],h['slot']] for h in build.SAMPLES[2026]]
residents=[sum(h[1] for h in R['households'] if h[0]==z) for z in range(5)];assert residents==[2256,805,2114,1856,2599] and sum(residents)==9630
# Validate against original imported masks, not just a zone label stored in each record.
water=unary_union([Polygon(w['coords'],w.get('holes',[])).buffer(0) if w['polygon'] else LineString(w['coords']).buffer(.30) for w in O['ways'] if w['kind'] in ('water','stream')]+[sea]);buildings=unary_union([Polygon(w['coords'],w.get('holes',[])).buffer(0) for w in O['ways'] if w['kind']=='building' and w['polygon']]);roads=unary_union([LineString(w['coords']).buffer(.50 if w['type'] in ('secondary','tertiary') else .29) for w in O['ways'] if w['kind']=='road']);protected=unary_union([Polygon(w['coords'],w.get('holes',[])).buffer(0) for w in O['ways'] if w['kind']=='land' and w['type']=='cemetery']+[Point(s).buffer(1.8) for s in O['shelters']]);forbidden=unary_union([water,buildings,roads,protected]);barrier=prep(unary_union([water,buildings,protected]).buffer(.019));access=[]
for i,(z,x,y,a) in enumerate(homes):
 p=Point(x,y);assert zones[z].covers(p) and land.covers(p);assert forbidden.distance(p)>=.35998,(i,forbidden.distance(p));assert zones[z].boundary.distance(p)>=.35998
 q=anchors[a]['xy'];assert not barrier.intersects(LineString([[x,y],q])),i;access.append(math.dist([x,y],q)*10)
assert len({tuple(h[1:3]) for h in homes})==N
pts=np.array([h[1:3] for h in homes]);nearest=cKDTree(pts).query(pts,k=2)[0][:,1];assert nearest.min()>=.58998
# Road parts of all shared routes follow actual OSM polylines, except explicit shelter connectors.
road_network=prep(unary_union([LineString(w['coords']) for w in O['ways'] if w['kind']=='road']).buffer(.0002))
for a in anchors:
 for d,route in enumerate(a['routes']):
  assert route[0]==a['xy'];assert math.dist(route[-1],O['shelters'][d])<.00002
  roadpart=route[:-1];assert len(roadpart)<2 or road_network.covers(LineString(roadpart)),('road route',d)
 for z,route in enumerate(a['pickup']):
  assert route[0]==a['xy'];assert route[-1]==anchors[G['pickups'][z]]['xy'];assert len(route)<2 or road_network.covers(LineString(route)),('pickup route',z)
# Independently evaluate source-arrival ranks for all homes and a deterministic subset of route samples.
from hazard_model import route_points,CONFIG
sources={m:LineString(G['sourceConfig'][m]) for m in ('river','coast')}
def rank(p,m):
 if m=='combined':return min(rank(p,k) for k in ('rain','river','coastal'))
 dist=min(math.dist(p,a) for a in G['sourceConfig']['rain']) if m=='rain' else sources['coast' if m=='coastal' else 'river'].distance(Point(p))
 return .04+.80*min(1,dist/CONFIG['normalizers'][m])
for i,(z,x,y,a) in enumerate(homes):
 for m in build.MODES:
  assert abs(G['homeArrival'][m][i]-rank([x,y],m))<.00000051
  if i%17==0:
   for d,route in enumerate(anchors[a]['routes']):
    assert all(abs(v-rank(p,m))<.00000051 for v,p in zip(G['routeArrival'][m][i][d],route_points([[x,y]]+route)))
   assert all(abs(v-rank(p,m))<.00000051 for v,p in zip(G['accessArrival'][m][i],route_points([[x,y]]+anchors[a]['pickup'][z])))
for m in build.MODES:
 for z,a in enumerate(G['pickups']):
  for d,route in enumerate(anchors[a]['routes']):assert all(abs(v-rank(p,m))<.00000051 for v,p in zip(G['pickupArrival'][m][z][d],route_points(route)))
print('PASS: 2,416 distinct dry modeled homes, exact zone and resident counts, all road/pickup paths, dry assumed connectors and hazard-arrival check.',flush=True)
print('Modeled home-to-network connectors: median %.1f m; maximum %.1f m. Min dwelling center spacing %.2f m.'%(np.median(access),max(access),nearest.min()*10),flush=True)
rows=list(csv.DictReader((ROOT/'research'/'full_population_scenario_summary.csv').open()));assert len(rows)==140
rowmap={(r['mechanism'],float(r['reference_peak_m']),r['scenario']):r for r in rows};assert len(rowmap)==140
reports=[]
for m in build.MODES:
 sets=load('full-replay-'+m+'.js');assert len(sets)==7
 for p in build.DEPTHS:
  ds=sets[str(p)];fresh=build.runs_for(2026,m,p);assert ds['replicates']==25
  for j,r in enumerate(ds['runs']):
   assert r==fresh[j],(m,p,j,'replay reproduction');ev=r['events'];assert len(ev)==N
   t=sorted(e[3] for e in ev);thresholds=[round(t[math.ceil(q*N)-1],2) for q in (.5,.9,1)];assert r['metrics']==thresholds
   # Check every fleet trip against the passengers that are assigned to it.
   trips={};last={}
   for tr in r['trips']:
    v,z,origin,dest,start,arrive,leave,docked,end,passenger_load=tr;assert 0<=v<r['trucks']+r['vans'];assert start<=arrive<=leave<=docked<=end;assert start>=last.get(v,0)-.001;last[v]=end
    key=(v,z,dest,end);assert key not in trips;trips[key]=[passenger_load,0,arrive,leave]
   for i,(dep,ready,board,safe,dest,v,mode) in enumerate(ev):
    assert dep>=r['warning'] and ready>=dep and safe>=dep and 0<=dest<3
    if v>=0:
     assert ready<=board<=safe;key=(v,homes[i][0],dest,safe);assert key in trips,(m,p,j,i,key);trip=trips[key];trip[1]+=R['households'][i][1];assert trip[2]-.001<=board<=trip[3]+.001
    else:assert board==-1
   for (v,*_),tr in trips.items():assert tr[0]==tr[1]<= (30 if v<r['trucks'] else 14)
   for tt in (0,50,115,140,max(t)):
    hh=resident=waiting=notdeparted=transit=0;arrivals=[0,0,0]
    for i,(dep,ready,board,safe,dest,v,mode) in enumerate(ev):
     if safe<=tt:hh+=1;resident+=R['households'][i][1];arrivals[dest]+=1
     elif v>=0 and ready<=tt<board:waiting+=1
     elif tt<dep:notdeparted+=1
     else:transit+=1
    assert hh+waiting+notdeparted+transit==N and sum(arrivals)==hh and resident<=9630
    if tt==max(t):assert hh==N and resident==9630
   row=rowmap[m,p,r['name']];assert int(row['households'])==N and int(row['residents'])==9630 and int(row['replicates'])==25
   assert [float(row[k]) for k in ('t50_min','t90_min','all_safe_min')]==thresholds
   assert [float(row[k]) for k in ('all_safe_min_across_seeds','all_safe_max_across_seeds')]==ds['clearanceRanges'][j];assert ds['clearanceRanges'][j][0]<=thresholds[2]<=ds['clearanceRanges'][j][1]
   reports.append([m,p,r['name'],N,9630,*thresholds,*ds['clearanceRanges'][j],len(trips),'PASS'])
print('PASS: 140 replay records reproduced; every household event, fleet capacity, queue ordering, monitor partition and comparison/CSV threshold checked.',flush=True)
with (ROOT/'research'/'full_population_audit_results.csv').open('w',newline='') as f:
 w=csv.writer(f);w.writerow(['mechanism','peak_m','strategy','households','residents','t50','t90','all_safe','min_25','max_25','fleet_trips','event_and_capacity_audit']);w.writerows(reports)
if '--regenerate-ranges' in sys.argv:
 with ProcessPoolExecutor(max_workers=4) as pool:
  for m,p,ds in pool.map(build.job,itertools.product(build.MODES,build.DEPTHS)):
   stored=load('full-replay-'+m+'.js')[str(p)];assert ds['clearanceRanges']==stored['clearanceRanges'],(m,p,'seed range')
 print('PASS: all 25-seed clearance ranges independently regenerated for 140 configurations (3,500 runs).',flush=True)
