import json
from pathlib import Path
from shapely.geometry import LineString,Polygon,box,Point
from shapely.ops import unary_union
D=Path(__file__).resolve().parent/'dist'
load=lambda n:json.loads((D/n).read_text().split('=',1)[1].strip().rstrip(';'))
c=load('compact-data.js');co=load('coastal-data.js');S=.85
paths=unary_union([LineString([h['house'],h['road']]) for h in c['homes']]); clearance=paths.buffer(4)
# Remove connected decorative terrain patches that conflict with access paths.
patches=[]; removed=0
for color,vs in co['patches']:
 triangles=[Polygon([(vs[i+j],vs[i+j+2]) for j in (0,3,6)]) for i in range(0,len(vs),9)]
 # Slight buffer joins triangles even if rounded coordinates create tiny seams.
 merged=unary_union([t.buffer(.005) for t in triangles]);parts=list(merged.geoms) if merged.geom_type=='MultiPolygon' else [merged]
 bad=unary_union([p for p in parts if p.intersects(clearance)])
 kept=[]
 for i,t in enumerate(triangles):
  if not bad.is_empty and bad.intersects(t.representative_point()):removed+=1;continue
  kept.extend(vs[i*9:i*9+9])
 if kept:patches.append([color,kept])
fillers=[];removed_f=0
for f in c['fillers']:
 kind,x,z=f; footprint=box(x-6.5,z-6.5,x+6.5,z+6.5) if kind=='field' else Point(x,z).buffer(4 if kind in ('tree','house','palm') else 3)
 if clearance.intersects(footprint):removed_f+=1;continue
 fillers.append(f)
# Keep source geometry untouched; transform display geometry only at startup.
js='''// Visual-only compact map adjustment. Source geography, replay timings and hazard arrival data are unchanged.
const compactDisplayScale = 0.85;
(()=>{
 const k=compactDisplayScale, p=a=>[a[0]*k,a[1]*k], line=a=>a.map(p);
 compactData.roads.forEach(r=>r.coords=line(r.coords));
 compactData.buildings=line(compactData.buildings);
 for(const h of [...compactData.homes,...compactData.zones]){h.house=p(h.house);h.road=p(h.road);h.routes=h.routes.map(line);}
 compactData.shelters=line(compactData.shelters);compactData.boundary=line(compactData.boundary);compactData.creekBase*=k;
 compactData.fillers=FILLERS.map(([kind,x,z])=>[kind,x*k,z*k]);
 coastalTerrain.x0*=k;coastalTerrain.x1*=k;coastalTerrain.shore=line(coastalTerrain.shore);
 coastalTerrain.patches=PATCHES.map(([color,vs])=>[color,vs.map((v,i)=>i%3===1?v:v*k)]);
 hazardConfig.scale*=k;hazardConfig.tx*=k;hazardConfig.tz*=k;
})();
'''.replace('FILLERS',json.dumps(fillers,separators=(',',':'))).replace('PATCHES',json.dumps(patches,separators=(',',':')))
(D/'compact-display.js').write_text(js)
print('Removed',removed,'terrain triangles and',removed_f,'decorative objects near household paths')
