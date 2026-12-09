"""Actual offline-file browser regression; full model + previous survey and legacy modes."""
from pathlib import Path
import csv,math,time,re
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1];dist=root/'dist';errors=[]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--disable-webgl','--allow-file-access-from-files']);p=b.new_page(viewport={'width':1440,'height':920},accept_downloads=True);p.on('pageerror',lambda e:errors.append(str(e)));p.on('console',lambda m: print('console',m.type,m.text[:300],flush=True) if m.type=='error' else None)
 # The sandbox blocks file and URL navigation. Load unchanged offline scripts individually.
 html=(dist/'index.html').read_text();scripts=re.findall(r'<script src="([^"]+)"></script>',html);html=re.sub(r'<script src="([^"]+)"></script>','',html);html=re.sub(r'<link[^>]*href="style.css"[^>]*>','<style>'+ (dist/'style.css').read_text()+'</style>',html)
 p.set_content(html,wait_until='load',timeout=60000)
 for src in scripts:
  p.add_script_tag(content=(dist/src).read_text());print('loaded',src,flush=True) if src in ('full-geography.js','app.js') else None
 p.wait_for_function('!!scene && !$(`play`).disabled',timeout=60000)
 assert p.evaluate('data.households.length')==20;assert p.evaluate('!data.fullGeo');assert p.locator('#liveMonitor .monitorCard').count()==4;assert p.locator('#compatibility').count()==0
 base=p.evaluate('data.runs.map(r=>r.metrics)')
 p.select_option('#population','fullgeo');p.wait_for_function('!!scene && data.fullGeo && data.households.length===2416',timeout=60000)
 print('full mode ready',p.locator('.scenehead span').inner_text(),flush=True)
 check='''() => [...$('comparison').rows].every((row,i)=>data.runs[i].metrics.every((v,j)=>row.cells[j+1].textContent===formatTime(v)))'''
 assert p.evaluate(check);assert p.evaluate('data.households.reduce((a,h)=>a+h[1],0)')==9630;assert p.locator('#focusHome option').count()==2417
 assert p.locator('#monitorCounts').inner_text().find('2,416')>=0;assert p.locator('#mapView').is_disabled();assert p.locator('#mapView').input_value()=='fullgeo'
 p.locator('#zonesToggle').check();assert p.locator('#purokLegend').is_visible();assert '574' in p.locator('#purokLegend').inner_text()
 p.screenshot(path='/mnt/data/full-population-overview.png')
 p.locator('#zonesToggle').uncheck();p.select_option('#focusHome','0');p.screenshot(path='/mnt/data/full-population-closeup.png')
 p.locator('#fullExtent').click();p.locator('#overview').click();p.locator('#geo').click();assert '2,416 synthetic' in p.locator('#geostatus').inner_text();p.locator('#geoclose').click()
 for m,d in [('coastal','1.75'),('combined','0.4'),('river','0'),('rain','0.72')]:
  p.select_option('#floodMechanism',m);p.select_option('#peakDepth',d);assert p.evaluate(check);assert p.evaluate('data.fullGeo');assert p.locator('#populationNote').inner_text().find(d)>=0
  p.evaluate("$('timeline').value='115';$('timeline').dispatchEvent(new Event('input'))")
  expect=p.evaluate('''() => {let hh=0,people=0,wet=0,exposed=0;run.events.forEach((e,i)=>{if(e[3]<=time){hh++;people+=data.households[i][1];}if(hazardHomeDepth(i,time)>0)exposed++;if(hazardRouteWet(i,e[4],time,e[5]>=0))wet++;});return {hh,people,wet,exposed}}''')
  assert f"{expect['hh']:,}" in p.locator('#monitorCounts').inner_text();assert f"{expect['people']:,}" in p.locator('#monitorCounts').inner_text()
  exposure=p.locator('#monitorExposure .monitorRow b').all_inner_texts();assert exposure[:2]==[f"{expect['exposed']:,}",f"{expect['wet']:,}"];assert d!='0' or expect['exposed']==expect['wet']==0
  print('tested',m,d,expect,flush=True)
 p.select_option('#case','2');assert p.locator('#comparison tr.selected').count()==1
 p.evaluate("$('timeline').value=$('timeline').max;$('timeline').dispatchEvent(new Event('input'))");assert p.locator('#safe').inner_text()=='2,416';assert p.locator('#residents').inner_text()=='9,630'
 with p.expect_download(timeout=60000) as dl:p.locator('#csv').click()
 rows=list(csv.DictReader(open(dl.value.path())));assert len(rows)==12080;assert all(r['population_mode']=='synthetic_full_geographic' and r['flood_mechanism']=='rain' and float(r['peak_flood_m'])==.72 and r['household'].startswith('FP-') and r['reported_travel']=='' and r['modeled_lon'] and r['modeled_route_km_to_destination'] for r in rows);assert len({r['household'] for r in rows})==2416
 p.select_option('#population','survey');assert p.evaluate('data.households.length')==20;assert p.evaluate('data.runs.map(r=>r.metrics)')==base;assert p.evaluate(check);assert p.locator('#focusHome option').count()==21
 p.select_option('#mapView','geographic');assert p.evaluate(check);p.select_option('#population','full');assert p.evaluate('data.households.length')==2416;assert not p.evaluate('data.fullGeo');assert p.evaluate(check)
 p.select_option('#population','survey');assert p.locator('#mapView').input_value()=='geographic';assert p.evaluate(check);assert not errors,errors
 b.close()
print('PASS: geographic 2,416 mode, all live counts, map controls, flood/depth controls, 12,080 CSV rows, legacy and unchanged survey mode; no JavaScript page errors.',flush=True)
