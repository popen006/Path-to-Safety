from pathlib import Path
import re,csv,io
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]/'dist';html=(root/'index.html').read_text();html=re.sub(r'<script src="([^"]+)"></script>',lambda m:'<script>'+ (root/m[1]).read_text().replace('</script','<\\/script')+'</script>',html);html=re.sub(r'<link[^>]*href="style.css"[^>]*>',lambda m:'<style>'+(root/'style.css').read_text()+'</style>',html)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--disable-webgl']);p=b.new_page(viewport={'width':1440,'height':920},accept_downloads=True);errors=[];p.on('pageerror',lambda e:errors.append(str(e)));p.set_content(html,wait_until='load',timeout=60000);p.wait_for_function('!!scene && !$(`play`).disabled',timeout=60000)
 assert p.locator('#compatibility').count()==0
 check='''() => [...$('comparison').rows].every((row,i)=>data.runs[i].metrics.every((v,j)=>row.cells[j+1].textContent===formatTime(v)))'''
 assert p.evaluate(check)
 for m,depth in [('coastal','1.75'),('combined','0.4'),('river','0'),('rain','0.72')]:
  p.select_option('#floodMechanism',m);p.select_option('#peakDepth',depth);assert p.evaluate(check);assert m in p.evaluate('selectedMechanism');assert depth in p.locator('#populationNote').inner_text()
 p.select_option('#case','2');assert p.locator('#comparison tr.selected').count()==1
 p.select_option('#mapView','geographic');assert p.evaluate(check)
 with p.expect_download() as dl:p.locator('#csv').click()
 f=dl.value.path(); rows=list(csv.DictReader(open(f)));assert len(rows)==100;assert all(r['flood_mechanism']=='rain' and float(r['peak_flood_m'])==.72 for r in rows)
 p.select_option('#population','full');assert p.evaluate(check);assert p.evaluate('data.households.length')==2416;assert not errors,errors;b.close()
print('PASS: no recovery button; comparison table, selected scenario, both map modes and populations, CSV export.')
