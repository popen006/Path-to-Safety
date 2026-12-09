import json, csv, math, collections
from pathlib import Path
import sys
root=Path(__file__).resolve().parents[1];sys.path.insert(0,str(root))
import hazard_model, survey_model, model
D=root/'dist';load=lambda p:json.loads(p.read_text().split('=',1)[1].strip().rstrip(';'))
survey=load(D/'survey.js');geo=load(D/'osm-data.js');haz=load(D/'hazard-data.js');rows=list(csv.DictReader((root/'research/scenario_summary.csv').open()));assert len(rows)==140
from shapely.geometry import Point,Polygon
labels=['1-A','1-B','2','3','4'];counts=collections.Counter(h['purok'] for h in geo['homes']);assert [counts[x] for x in labels]==[6,4,3,5,2]
for i,h in enumerate(geo['homes']):
 assert h['id']==survey['survey'][i]['id'];assert labels[survey['households'][i][0]]==h['purok'];assert Polygon(geo['zones'][labels.index(h['purok'])]).covers(Point(h['xy']))
for m in hazard_model.MECHANISMS:
 assert haz['homeArrival'][m]==hazard_model.HOME_ARRIVAL[m];assert haz['routeArrival'][m]==hazard_model.ROUTE_ARRIVAL[m]
 sets=load(D/f'hazard-replay-{m}.js')
 for k,ds in sets.items():
  model.PEAK_DEPTH=float(k); fresh=survey_model.generate_survey(2026,m)
  for j,r in enumerate(ds['runs']):
   assert r['events']==fresh['runs'][j]['events'],(m,k,j,'events')
   times=sorted(e[3] for e in r['events']); assert r['metrics']==[round(times[math.ceil(len(times)*q)-1],2) for q in [.5,.9,1]]
   row=next(a for a in rows if a['mechanism']==m and float(a['reference_peak_m'])==float(k) and a['scenario']==r['name']);assert [float(row[x]) for x in ['t50_min','t90_min','all_safe_min']]==r['metrics'];assert [float(row[x]) for x in ['all_safe_min_across_seeds','all_safe_max_across_seeds']]==ds['clearanceRanges'][j]
print('PASS: 20 household assignments, current hazard arrays, 140 configurations regenerated at seed 2026, display metrics and research CSV.')
for p in D.glob('depth-full-*.js'):
 ds=load(p)
 for r in ds['runs']:
  t=sorted(e[3] for e in r['events']);assert len(t)==2416;assert r['metrics']==[round(t[math.ceil(len(t)*q)-1],2) for q in [.5,.9,1]]
print('PASS: 35 legacy full-population outcome rows match embedded event records.')
