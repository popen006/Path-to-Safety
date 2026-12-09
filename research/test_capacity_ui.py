from pathlib import Path
import re,csv
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1];dist=root/'dist';errors=[]
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--disable-webgl']);p=b.new_page(viewport={'width':1440,'height':920},accept_downloads=True);p.on('pageerror',lambda e:errors.append(str(e)))
 html=(dist/'index.html').read_text();scripts=re.findall(r'<script src="([^"]+)"></script>',html);html=re.sub(r'<script src="([^"]+)"></script>','',html);html=re.sub(r'<link[^>]*href="style.css"[^>]*>','<style>'+ (dist/'style.css').read_text()+'</style>',html)
 p.set_content(html,wait_until='load');
 for src in scripts:p.add_script_tag(content=(dist/src).read_text())
 p.wait_for_function('!!scene && !$(`play`).disabled',timeout=60000)
 base=p.evaluate('JSON.stringify(data.runs)');assert p.locator('#capacitySettings').is_hidden()
 p.select_option('#population','fullgeo');assert p.locator('#capacitySettings').is_visible();assert p.evaluate('data.runs.every(r=>r.occupancy.every((n,i)=>n<=shelterCaps[i]))');assert p.locator('#capacityResults').is_visible()
 p.evaluate("$('timeline').value=$('timeline').max;$('timeline').dispatchEvent(new Event('input'))")
 assert p.evaluate('run.persons.public_shelter+run.persons.relative_friend===Number($("residents").textContent.replaceAll(",",""))');assert 'Stayed at home' in p.locator('#monitorMovement').inner_text();assert 'At relatives/friends' in p.locator('#monitorMovement').inner_text()
 assert 'Not reached' not in p.locator('#comparison').inner_text();assert 'Not calculated' not in p.locator('#comparison').inner_text();assert p.evaluate('capacitySnapshot(run,data.households,time).totalHH===2416 && capacitySnapshot(run,data.households,time).totalPersons===9630');assert p.locator('#monitorMovement').inner_text().count('9,630')==1
 print('default:',p.evaluate('({counts:run.counts,persons:run.persons,occupancy:run.occupancy})'),flush=True)
 p.fill('#capMain','0');p.fill('#capSchool1','0');p.fill('#capSchool2','0');p.click('#applyCaps');assert p.evaluate('data.runs.every(r=>r.counts.public_shelter===0)');p.click('#resetCaps');assert p.evaluate('shelterCaps.join()==="300,200,200"')
 p.select_option('#floodMechanism','coastal');p.select_option('#peakDepth','1.75');p.select_option('#case','2');assert p.evaluate('data.runs.every(r=>r.occupancy.every((n,i)=>n<=shelterCaps[i]))')
 with p.expect_download(timeout=60000) as dl:p.click('#csv')
 rows=list(csv.DictReader(open(dl.value.path())));assert len(rows)==12080;assert all(row['modeled_outcome'] in ['public_shelter','relative_friend','stayed_home'] for row in rows)
 p.select_option('#floodMechanism','rain');p.select_option('#peakDepth','0.72');p.select_option('#population','survey');assert p.locator('#capacitySettings').is_hidden();assert p.evaluate('JSON.stringify(data.runs)')==base;assert not errors,errors
 b.close()
print('PASS: UI, editable capacities, reset, monitor, CSV, flood/scenario changes, survey regression; no page errors.')
