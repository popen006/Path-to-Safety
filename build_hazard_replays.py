import json, model, survey_model, hazard_model
from pathlib import Path
out=Path('dist')
for m in hazard_model.MECHANISMS:
    sets={}
    for depth in [0,.15,.4,.72,.755,1.255,1.75]:
        model.PEAK_DEPTH=depth
        result=survey_model.generate_survey(2026,m)
        ranges=[[r['metrics'][2]] for r in result['runs']]
        for seed in range(2027,2051):
            for a,r in zip(ranges,survey_model.generate_survey(seed,m)['runs']):a.append(r['metrics'][2])
        sets[depth]=dict(runs=result['runs'],clearanceRanges=[[min(a),max(a)] for a in ranges],replicates=25,peakDepth=depth)
    (out/f'hazard-replay-{m}.js').write_text(f'hazardReplays.{m}='+json.dumps(sets,separators=(',',':'))+';\n')
    print(m, sets[.72]['runs'][0]['metrics'],flush=True)
