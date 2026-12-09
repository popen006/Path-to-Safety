from pathlib import Path
import json,re,collections,math
from shapely.geometry import Polygon,Point
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]/'dist'
load=lambda f:json.loads((root/f).read_text().split('=',1)[1].strip().rstrip(';'))
g,c=load('osm-data.js'),load('compact-data.js'); labels=['1-A','1-B','2','3','4']; expected=[6,4,3,5,2];counts=[0]*5
for a,b in zip(g['homes'],c['homes']):
 i=labels.index(a['purok']);p=Polygon(g['zones'][i]); assert p.covers(Point(a['xy'])); assert p.covers(Point((b['house'][0]-10.98195)/3.17475,(b['house'][1]+47.23273)/3.17475));assert a['id']==b['id'];counts[i]+=1
assert counts==expected
html=(root/'index.html').read_text(); html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'<script>'+ (root/m[1]).read_text().replace('</script','<\\/script')+'</script>',html);html=re.sub(r'<link[^>]*href="style.css"[^>]*>',lambda m:'<style>'+(root/'style.css').read_text()+'</style>',html)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--disable-webgl']);p=b.new_page(viewport={'width':1440,'height':920});errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.set_content(html,wait_until='load',timeout=60000);p.wait_for_function('!!scene && !$("play").disabled',timeout=60000)
 assert p.locator('.monitorCard').count()==4
 assert p.evaluate('compactDisplayScale===0.85 && compactData.homes.length===20')
 assert p.locator('#monitorBody .dragHandle').count()==0
 assert p.evaluate('Math.abs(hazardConfig.scale-3.17475*0.85)<1e-8')
 assert p.locator('#monitorElapsed').inner_text()=='0 min'
 assert '20' in p.locator('#monitorCounts').inner_text()
 assert 'Not yet departed\n20' in p.locator('#monitorMovement').inner_text()
 assert 'Routes with floodwater\n0' in p.locator('#monitorExposure').inner_text()
 p.evaluate("document.querySelector('.stage').classList.add('expanded');scene.reset();paint()")
 p.check('#zonesToggle');
 for selector in ['#liveMonitor > .dragGrip','#purokLegend .dragGrip','.camera .dragGrip','#geocontrols .dragGrip']:
  h=p.locator(selector); box=h.bounding_box(); assert box,selector; x=box['x']+box['width']/2;y=box['y']+box['height']/2;p.mouse.move(x,y);p.mouse.down();p.mouse.move(x-55,y+20,steps=4);p.mouse.up();
 assert p.locator('.floatingMonitor').count()==0;assert p.locator('#monitorBody > .monitorCard').count()==4;assert p.locator('#liveMonitor').evaluate('(e)=>!!e.style.left');assert p.locator('#purokLegend').evaluate('(e)=>!!e.style.left');p.get_by_role('button',name='Reset panels').click();assert p.locator('.floatingMonitor').count()==0;
 p.screenshot(path='/mnt/data/tidy-monitor-preview.png');p.evaluate('time=115;paint()');assert p.locator('#monitorElapsed').inner_text()=='1 hr 55 min';p.click('#monitorToggle');assert not p.locator('#monitorBody').is_visible();p.click('#monitorToggle');p.select_option('#mapView','geographic');assert p.evaluate('time===115');p.check('#zonesToggle');p.select_option('#focusHome','6');p.select_option('#focusHome','18');p.select_option('#floodMechanism','coastal');p.evaluate('time=140;paint()');p.select_option('#population','full');assert p.evaluate('data.households.length===2416');assert not errors,errors;b.close()
print('PASS: 20 homes contained in assigned zones in both views; monitor cards, live values, toggling, map switch, Purok 4 focus, coastal mechanism and legacy population')
