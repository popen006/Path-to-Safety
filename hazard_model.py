"""Screenshot-informed exploratory flood arrival model, not a hydrodynamic solver.
All distances below are in existing projected map display coordinates.
"""
import math, json
from pathlib import Path
ROOT=Path(__file__).resolve().parent

def load_js(name):
    return json.loads((ROOT/'dist'/name).read_text().split('=',1)[1].strip().rstrip(';'))
GEO=load_js('osm-data.js'); COMPACT=load_js('compact-data.js'); COAST=load_js('coastal-data.js')
SCALE=3.17475; TX=10.98195; TZ=-47.23273

def to_geo(x,z): return [(x-TX)/SCALE,(z-TZ)/SCALE]

def bank(x): return COMPACT['creekBase']+3.825*(math.sin(x/3.825*.038)*3+math.sin(x/3.825*.083)*1.2)
COAST_LINE=[to_geo(x,z+8) for x,z in COAST['shore'][::4]]
RIVER_LINE=[to_geo(x,bank(x)) for x in range(-250,301,20)]
# Hypothetical depressions, not surveyed terrain: central residential and south agricultural zones.
RAIN_POINTS=[[-5,-22],[-15,48],[42,25]]
CONFIG=dict(scale=SCALE,tx=TX,tz=TZ,coast=COAST_LINE,river=RIVER_LINE,rain=RAIN_POINTS,reachBase=.45,referenceDepth=.72,reachScale=.55,arrivalBase=.04,arrivalScale=.80,attenuation=.35,normalizers=dict(rain=90,river=205,coastal=205),onset=50,duration=90)
MECHANISMS=['rain','river','coastal','combined']

def segment_distance(p,a,b):
    dx,dz=b[0]-a[0],b[1]-a[1]; den=dx*dx+dz*dz
    f=max(0,min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/den)) if den else 0
    return math.hypot(p[0]-a[0]-f*dx,p[1]-a[1]-f*dz)

def arrival(p,mechanism):
    if mechanism=='combined': return min(arrival(p,m) for m in MECHANISMS[:3])
    if mechanism=='rain': dist=min(math.dist(p,a) for a in RAIN_POINTS)
    else:
        line=COAST_LINE if mechanism=='coastal' else RIVER_LINE
        dist=min(segment_distance(p,a,b) for a,b in zip(line,line[1:]))
    return .04+.80*min(1,dist/CONFIG['normalizers'][mechanism])

def depth(t,peak,a):
    if peak<=0: return 0.
    reach=min(1,.45+.55*peak/.72)
    start=a/reach
    if start>=1: return 0.
    progress=max(0,min(1,(t-50)/90))
    return peak*max(0,min(1,(progress-start)/(1-start)))*(1-.35*a)

HOME_ARRIVAL={m:[arrival(h['xy'],m) for h in GEO['homes']] for m in MECHANISMS}
CONFIG['homeArrival']=HOME_ARRIVAL
# Equal arc-length midpoint samples along the existing mapped routes (16 each).
def route_points(route,n=16):
    lens=[math.dist(a,b) for a,b in zip(route,route[1:])]; total=sum(lens)
    if not total: return [route[0]]*n
    result=[]; j=0; passed=0
    for k in range(n):
        target=total*(k+.5)/n
        while j<len(lens)-1 and passed+lens[j]<target: passed+=lens[j];j+=1
        a,b=route[j:j+2]; f=(target-passed)/lens[j] if lens[j] else 0
        result.append([a[0]+f*(b[0]-a[0]),a[1]+f*(b[1]-a[1])])
    return result
ROUTE_ARRIVAL={m:[[[arrival(p,m) for p in route_points(route)] for route in h['routes']] for h in GEO['homes']] for m in MECHANISMS}
CONFIG['routeArrival']=ROUTE_ARRIVAL

def route_mean_depth(i,dest,t,peak,mechanism):
    values=ROUTE_ARRIVAL[mechanism][i][dest]
    return sum(depth(t,peak,a) for a in values)/len(values)

if __name__=='__main__':
    (ROOT/'dist'/'hazard-data.js').write_text('const hazardConfig='+json.dumps(CONFIG,separators=(',',':'))+';\n')
