import json, model, survey_model
from pathlib import Path
DEPTHS=[0,.15,.4,.72,.755,1.255,1.75]
for depth in DEPTHS:
    model.PEAK_DEPTH=depth
    for name,generate in [('survey',survey_model.generate_survey),('full',model.generate)]:
        result=generate(2026)
        ranges=[[r['metrics'][2]] for r in result['runs']]
        for seed in range(2027,2051):
            for a,r in zip(ranges,generate(seed)['runs']):a.append(r['metrics'][2])
        result.update(replicates=25,clearanceRanges=[[min(a),max(a)] for a in ranges],peakDepth=depth)
        payload={k:result[k] for k in ['runs','clearanceRanges','replicates','peakDepth']}
        dest=Path('dist')/f'depth-{name}-{str(depth).replace(".","p")}.js'
        dest.write_text(f'depthReplays.{name}[{depth}]='+json.dumps(payload,separators=(',',':'))+';\n')
        print(depth,name, [r['metrics'][2] for r in result['runs']],flush=True)
