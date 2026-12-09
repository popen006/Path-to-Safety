"""Export original seeded agent parameters with the survey's assistance flag."""
import inspect,json,model,survey_model
from pathlib import Path
s=inspect.getsource(model.population).replace("group.append(dict(z=z,", "group.append(dict(help=p['help'],v=p['v'],z=z,")
exec(s,model.__dict__)
full=model.population(2026)
# Capture the original survey generator's sampled agents without changing random draws.
cap=[]
def capture(people,*args,**kw):
    if not cap: cap.extend(dict(h) for h in people)
    return {'metrics':[0,0,0]}
survey_model.simulate=capture
survey_model.generate_survey(2026)
profiles=json.loads(Path('profiles.json').read_text(encoding='utf-8-sig'))
for h,p in zip(cap,profiles): h['help']=p['help']; h['v']=p['v']
Path('dist/revision-inputs.js').write_text('const revisionInputs='+json.dumps({'survey':cap,'fullgeo':full},separators=(',',':'))+';\n')
