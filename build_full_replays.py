"""Whole-population spatial extrapolation, using fixed synthetic homes and paired seeds."""
import csv,json,math,statistics,time,itertools,os
from pathlib import Path
from concurrent.futures import ProcessPoolExecutor
import numpy as np
import model
ROOT=Path(__file__).resolve().parent;D=ROOT/'dist'
G=json.loads((D/'full-geography.js').read_text().split('=',1)[1].strip().rstrip(';'))
MODES=['rain','river','coastal','combined'];DEPTHS=[0,.15,.4,.72,.755,1.255,1.75];SEEDS=range(2026,2051)
HOME={k:np.array(G['homeArrival'][k]) for k in MODES};ROUTE={k:np.array(G['routeArrival'][k]) for k in MODES};PICKUP={k:np.array(G['pickupArrival'][k]) for k in MODES}
HOMES=np.array(G['homes']);Z=HOMES[:,0].astype(int);N=len(Z)
def length(route):return sum(math.dist(a,b) for a,b in zip(route,route[1:]))
NEAREST_SCHOOL=np.array([min([1,2],key=lambda d:length(G['anchors'][a]['routes'][d])) for _,x,y,a in G['homes']])
def sample(seed):
 people=model.population(seed);assert len(people)==N and [h['z'] for h in people]==Z.tolist()
 for i,h in enumerate(people):
  if h['dest']!=0:h['dest']=int(NEAREST_SCHOOL[i])
 return people
SAMPLES={seed:sample(seed) for seed in SEEDS}
def depth_at(t,peak,a):
 if peak<=0:return np.zeros_like(a,dtype=float)
 reach=min(1,.45+.55*peak/.72);start=a/reach;p=np.clip((t-50)/90,0,1)
 return peak*np.clip((p-start)/np.maximum(1e-12,1-start),0,1)*(1-.35*a)*(start<1)
def runs_for(seed,mechanism,peak):
 people=SAMPLES[seed];destinations=np.array([h['dest'] for h in people]);hArr=HOME[mechanism];rArr=ROUTE[mechanism][np.arange(N),destinations];pArr=PICKUP[mechanism]
 medians=[]
 for z in range(5):
  vals=[h['travel'] for h in people if h['z']==z and h['mode']=='lgu'] or [h['travel'] for h in people if h['z']==z];medians.append(statistics.median(vals))
 reach=min(1,.45+.55*peak/.72);factors=[]
 for z in range(5):
  row=[]
  for d in range(3):
   vals=[]
   for a in pArr[z,d]:
    start=a/reach
    if start<1 and peak>0:vals.append((float(start),float(peak*(1-.35*a)/(1-start)/16)))
   row.append(vals)
  factors.append(row)
 def drive(z,d,t):
  progress=min(1,max(0,(t-50)/90));dep=sum(max(0,progress-s)*c for s,c in factors[z][d]);return medians[z]*(1+.35*dep/1.8)
 runs=[]
 for scenario in range(5):
  warn=0 if scenario==1 else 30
  t=np.array([warn+h['prep']+(0 if scenario==3 else h['delay']) for h in people]);hf=depth_at(t,peak,hArr);rf=depth_at(t[:,None],peak,rArr).mean(axis=1);factor=1+.35*np.maximum(hf,rf)/1.8
  r=model.simulate(people,scenario,drive,lambda i,_t:float(factor[i]));times=sorted(e[3] for e in r['events']);r['metrics']=[round(times[math.ceil(len(times)*q)-1],2) for q in (.5,.9,1)];runs.append(r)
 return runs
def job(args):
 m,p=args;base=runs_for(2026,m,p);mins=[r['metrics'][2] for r in base];maxs=mins.copy()
 for seed in range(2027,2051):
  for j,r in enumerate(runs_for(seed,m,p)):
   mins[j]=min(mins[j],r['metrics'][2]);maxs[j]=max(maxs[j],r['metrics'][2])
 return m,p,dict(runs=base,clearanceRanges=list(map(list,zip(mins,maxs))),replicates=25,peakDepth=p)
if __name__=='__main__':
 start=time.time();sets={m:{} for m in MODES};workers=min(4,os.cpu_count() or 1)
 with ProcessPoolExecutor(max_workers=workers) as pool:
  for m,p,ds in pool.map(job,itertools.product(MODES,DEPTHS)):
   sets[m][p]=ds;print(m,p,'complete',round(time.time()-start,1),flush=True)
   if len(sets[m])==len(DEPTHS):(D/f'full-replay-{m}.js').write_text('fullReplays.'+m+'='+json.dumps(sets[m],separators=(',',':'))+';\n')
 with (ROOT/'research'/'full_population_scenario_summary.csv').open('w',newline='') as f:
  w=csv.writer(f);w.writerow(['population','households','residents','mechanism','reference_peak_m','scenario','seed','t50_min','t90_min','all_safe_min','all_safe_min_across_seeds','all_safe_max_across_seeds','replicates'])
  for m in MODES:
   for p in DEPTHS:
    ds=sets[m][p]
    for r,rg in zip(ds['runs'],ds['clearanceRanges']):w.writerow(['synthetic_full_geographic',N,9630,m,p,r['name'],2026,*r['metrics'],rg[0],rg[1],25])
 print('Full population: 140 configurations / 3500 runs',round(time.time()-start,1),flush=True)
