"""Paired survey replay: one agent per respondent, no resampling of respondents."""
from model import *
import model as base_model
import hazard_model
DIST=[1.67,5,5,None,5,5,1,8.33,1.67,.33,1.67,8.33,5,15,1,5,5,3.75,5,8.33]
ZONE=[0,0,0,3,1,0,4,0,2,1,0,3,2,3,2,1,3,1,4,3]

def generate_survey(seed, mechanism=None):
    rng=random.Random(seed)
    profiles=json.loads((ROOT/'profiles.json').read_text(encoding='utf-8-sig'))
    slots=random.Random(2026)
    available=[slots.sample(range(12),12) for _ in ZONES]
    def duration(p,field,bands):
        v=p[field].replace('–','-')
        if v not in bands: v=rng.choice([q[field].replace('–','-') for q in profiles if q[field].replace('–','-') in bands])
        return rng.uniform(*bands[v])
    people=[]
    for i,p in enumerate(profiles):
        z=ZONE[i]; usual=p['mode']; mode='walk' if usual=='Walking' else 'own' if 'own' in usual else 'lgu' if 'LGU' in usual else 'shared'
        if p['need']=='Yes' and (p['help']=='Yes' or 'transportation' in p['decision']): mode='lgu'
        dest=0 if p['dest']=='Municipal Evacuation and Convention Center' else min((1,2),key=lambda s:abs((-64+32*z)-SHELTER_X[s]))
        people.append(dict(z=z,size=int(p['size'][0])+rng.randrange(2),slot=available[z].pop(),mode=mode,dest=dest,prep=duration(p,'prep',PREP),travel=duration(p,'travel',TRAVEL),delay=DELAY[p['decision']],access=rng.uniform(1,5)))
    zones=[[name,sum(h['z']==z for h in people),sum(h['size'] for h in people if h['z']==z)] for z,(name,_,_) in enumerate(ZONES)]
    # Travel bands calibrate independent motion; pooled fleet legs use median of
    # survey travel durations for assisted households in each zone.
    def household_factor(i, time):
        home=hazard_model.depth(time,base_model.PEAK_DEPTH,hazard_model.HOME_ARRIVAL[mechanism][i])
        route=hazard_model.route_mean_depth(i,people[i]['dest'],time,base_model.PEAK_DEPTH,mechanism)
        return 1 + .35 * max(home,route) / 1.8
    def calibrated_drive(zone, shelter, time):
        band=[h['travel'] for h in people if h['z']==zone and h['mode']=='lgu']
        if not band: band=[h['travel'] for h in people if h['z']==zone]
        factor = 1 + .35 * statistics.mean(hazard_model.route_mean_depth(i,shelter,time,base_model.PEAK_DEPTH,mechanism) for i,h in enumerate(people) if h['z']==zone) / 1.8 if mechanism else flood_factor(time)
        return statistics.median(band)*factor
    return dict(seed=seed,zones=zones,households=[[h['z'],h['size'],h['slot']] for h in people],runs=[simulate(people,n,calibrated_drive,household_factor if mechanism else None) for n in range(5)],survey=[dict(id=f'HH-{i+1:02}',distanceKm=DIST[i],reportedMode=p['mode'],reportedTravel=p['travel'],reportedDestination=p['dest'],sizeBand=p['size']) for i,p in enumerate(profiles)])

def write(seed=2026,replicates=25):
    result=generate_survey(seed)
    samples=[generate_survey(s) for s in range(seed,seed+replicates)]
    result['replicates']=replicates
    result['clearanceRanges']=[[min(x['runs'][i]['metrics'][2] for x in samples),max(x['runs'][i]['metrics'][2] for x in samples)] for i in range(5)]
    (ROOT/'dist'/'survey.js').write_text('const surveyData = '+json.dumps(result,separators=(',',':'))+';\n')
    return result
if __name__=='__main__': print(write()['zones'])
