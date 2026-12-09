import csv,json,statistics,math
from pathlib import Path
import model,survey_model,hazard_model
D=Path('dist'); rows=[]; stats=[]
for m in hazard_model.MECHANISMS:
 sets={}
 for p in [0,.15,.4,.72,.755,1.255,1.75]:
  model.PEAK_DEPTH=p
  runs=[survey_model.generate_survey(seed,m)['runs'] for seed in range(2026,2051)]
  base=runs[0]; ranges=[];wet=sum(hazard_model.depth(140,p,a)>0 for a in hazard_model.HOME_ARRIVAL[m]);
  for j,r in enumerate(base):
   times=[x[j]['metrics'][2] for x in runs]; rg=[min(times),max(times)];ranges.append(rg)
   rows.append([m,p,r['name'],2026,25,*r['metrics'],*rg,wet]);stats.append([m,p,r['name'],25,statistics.mean(times),statistics.stdev(times),*rg])
  sets[p]=dict(runs=base,clearanceRanges=ranges,replicates=25,peakDepth=p)
 (D/f'hazard-replay-{m}.js').write_text('hazardReplays.'+m+'='+json.dumps(sets,separators=(',',':'))+';\n');print(m,'done',flush=True)
for name,header,data in [('scenario_summary.csv',['mechanism','reference_peak_m','scenario','display_seed','paired_replicates','t50_min','t90_min','all_safe_min','all_safe_min_across_seeds','all_safe_max_across_seeds','modeled_homes_wet_at_peak'],rows),('primary_clearance_statistics.csv',['mechanism','reference_peak_m','scenario','paired_replicates','mean_clearance_min','sd_clearance_min','min_clearance_min','max_clearance_min'],stats)]:
 with open('research/'+name,'w',newline='') as f: w=csv.writer(f);w.writerow(header);w.writerows(data)
