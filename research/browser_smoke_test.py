from playwright.sync_api import sync_playwright
from pathlib import Path
import json,re
root=Path(__file__).resolve().parents[1]/'dist'; html=(root/'index.html').read_text(); html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'<script>'+ (root/m[1]).read_text().replace('</script','<\\/script')+'</script>',html); html=re.sub(r'<link[^>]*href="style.css"[^>]*>',lambda m:'<style>'+(root/'style.css').read_text()+'</style>',html)
with sync_playwright() as pw:
 for mode in ['compatibility','gpu']:
  b=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader'] if mode=='gpu' else ['--no-sandbox','--disable-dev-shm-usage','--disable-webgl'])
  page=b.new_page(viewport={'width':1440,'height':920});errs=[];page.on('pageerror',lambda e:errs.append(str(e)));page.set_content(html,wait_until='load',timeout=60000)
  page.wait_for_function("typeof data !== 'undefined' && data && document.querySelector('#scene canvas:not(#rainOverlay)') && document.getElementById('play').disabled===false",timeout=60000)
  page.wait_for_timeout(700)
  print(mode,'initial',page.evaluate("({n:data.households.length,depth:selectedPeakDepth,mechanism:selectedMechanism,scene:!!scene,compatibility,notice:document.getElementById('notice').textContent,hidden:document.getElementById('notice').hidden,monitor:$('monitorCounts').textContent})"),flush=True)
  assert page.evaluate("!!scene&&data.households.length===20&&selectedPeakDepth===.72&&selectedMechanism==='rain'")
  results={}
  for m in ['rain','river','coastal','combined']:
   page.select_option('#floodMechanism',m);page.evaluate("time=115;paint()");page.wait_for_timeout(100)
   results[m]=page.evaluate("({depth:floodDepthAt(time),local:hazardConfig.homeArrival[selectedMechanism].map((_,i)=>hazardHomeDepth(i,time)),metrics:run.metrics,monitor:$('monitorCounts').textContent})")
  assert len({tuple(v['metrics']) for v in results.values()})>1
  assert len({tuple(v['local']) for v in results.values()})>1
  print(mode,'results',[(m,v['metrics'],sum(x>0 for x in v['local'])) for m,v in results.items()],flush=True)
  page.check('#hazardToggle');page.evaluate('time=110;paint()');page.wait_for_timeout(200)
  page.select_option('#mapView','geographic');page.wait_for_timeout(400);assert page.evaluate('!!scene&&time===110')
  print(mode,'geographic',page.evaluate("({time,exposed:hazardConfig.homeArrival[selectedMechanism].filter((_,i)=>hazardHomeDepth(i,time)>0).length,visible:$('hazardLegend').hidden===false})"),flush=True)
  page.select_option('#peakDepth','0');page.evaluate('time=140;paint()');assert page.evaluate("hazardConfig.homeArrival[selectedMechanism].every((_,i)=>hazardHomeDepth(i,time)===0)")
  page.select_option('#peakDepth','1.75');page.evaluate('time=140;paint()');assert page.evaluate('hazardHomeDepth(0,time)>0')
  page.select_option('#population','full');page.wait_for_timeout(300);assert page.evaluate("data.households.length===2416&&$('hazardSettings').hidden")
  page.select_option('#population','survey');page.select_option('#mapView','compact');page.select_option('#peakDepth','0.72');page.select_option('#floodMechanism','rain');page.uncheck('#hazardToggle');page.evaluate('time=115;paint()');page.select_option('#focusHome','0');page.wait_for_timeout(500)
  page.screenshot(path=str(root.parent/f'hazard-{mode}-preview.png'));print(mode,'errors',errs,flush=True);assert not errs,errs
  b.close()
