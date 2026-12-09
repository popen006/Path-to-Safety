const $ = id => document.getElementById(id);
const stage = document.querySelector('.stage');
const fullscreenButton = $('fullscreen');

function updateFullscreenButton() {
  const active = document.fullscreenElement === stage || stage.classList.contains('expanded');
  fullscreenButton.textContent = active ? 'Exit full screen' : 'Full screen';
}

fullscreenButton.addEventListener('click', async () => {
  if (document.fullscreenElement === stage) {
    await document.exitFullscreen();
  } else if (stage.classList.contains('expanded')) {
    stage.classList.remove('expanded');
  } else {
    try {
      await stage.requestFullscreen();
    } catch {
      stage.classList.add('expanded');
    }
  }
  updateFullscreenButton();
});
document.addEventListener('fullscreenchange', updateFullscreenButton);
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && stage.classList.contains('expanded')) {
    stage.classList.remove('expanded');
    updateFullscreenButton();
  }
});

const descriptions = [
  'Existing fleet, survey-based preparation and decisions, and vulnerability/flood-risk priority. All strategies share the priority rule.',
  'The warning arrives at minute 0 instead of minute 30. The fleet and household behaviors stay the same.',
  'Two additional trucks and two additional L300 vans raise nominal fleet capacity from 292 to 380 seats per wave.',
  'Removes the additional decision delay; preparation time is still required.',
  'Same fleet; adds a load-per-cycle efficiency term to vulnerability, flood exposure and waiting-age priority.'
];
let compatibility=location.hash==='#compatibility', recovering=false;
function recoverRenderer(){
 if(recovering)return; recovering=true; compatibility=true;
 const wasPlaying=playing; play(false);
 try{scene?.dispose(); $('scene').querySelectorAll('canvas:not(#rainOverlay)').forEach(c=>c.remove()); scene=makeScene(); paint(); if(wasPlaying)play(true);}
 catch(e){$('notice').hidden=false;$('notice').textContent='3D renderer failed: '+e.message;console.error(e);}
 finally{recovering=false;}
}
let data, run, scene, current = 0, time = 0, playing = false, lastFrame = 0;

const spatialMode=()=>!!(data?.survey||data?.fullGeo);
const fullID=i=>"FP-"+String(i+1).padStart(4,"0");
const toLL=([x,z])=>[122.995+x*10/(111320*Math.cos(14.115*Math.PI/180)),14.115-z*10/110650];
const routeKm=pts=>pts.slice(1).reduce((l,p,i)=>l+Math.hypot(p[0]-pts[i][0],p[1]-pts[i][1]),0)/100;
const fmt = n => n.toLocaleString('en-US');
const duration = n => n==null?"Not reached":formatTime(n);
const formatTime = m => {const h=Math.floor(m/60),min=Math.floor(m%60);return h===0?min+' min':min===0?h+' hr':h+' hr '+min+' min'};
function paint(){
 const snap=revisionSnapshot(run,data.agents,time),caps=data.caps;data.snapshot=snap;
 const rows=items=>items.map(([label,n])=>'<div class="monitorRow"><span>'+label+'</span><b>'+fmt(n)+'</b></div>').join('');
 $('safe').textContent=fmt(snap.evacuated);$('residents').textContent=fmt(snap.persons);$('wait').textContent=fmt(snap.waiting);$('progress').value=snap.evacuated;$('timeline').value=time;$('clock').value=formatTime(time);
 const depth=floodDepthAt(time),rounded=Math.round(depth*100)/100; $('floodLevel').textContent=depth<=0?'No flooding':rounded<.30?'Below ankle level':rounded<=.50?'Ankle to knee level':rounded<=1?'Knee to waist level':rounded<=1.50?'Waist to chest level':'Above chest level';$('floodDepth').textContent=rounded.toFixed(2)+' m / '+selectedPeakDepth+' m peak';$('floodGauge').value=depth;$('monitorMechanism').textContent=hazardNames[selectedMechanism];$('monitorElapsed').textContent=formatTime(time);
 const shelterRows=shelterNames.map((name,i)=>[name,fmt(snap.occ[i])+' / '+fmt(caps[i])+' · '+shelterStatus(i,snap,caps)]);
 $('destinations').innerHTML=rows(shelterRows);$('monitorCounts').innerHTML=rows([['Total households',data.agents.length],['Total residents',data.totalPersons],['Arrived households',snap.evacuated],['Arrived residents',snap.persons],['Vulnerable arrived',snap.vulnArrived+' / '+data.vulnTotal]]);
 $('monitorMovement').innerHTML=rows([['Not yet departed',snap.pending],['Waiting for pickup',snap.waiting],['In transit',snap.transit],['Arrived',snap.evacuated]]);
 $('monitorExposure').innerHTML=rows([['Homes in flood area',data.agents.reduce((n,h,i)=>n+(hazardHomeDepth(i,time)>0),0)],['Local routes wet',run.events.reduce((n,e,i)=>n+(hazardRouteWet(i,e[4]===3?0:e[4],time,e[5]>=0)?1:0),0)],...shelterRows]);
 $('shelterLive').innerHTML=shelterNames.map((name,i)=>'<div class="shelterLiveRow"><span>'+name+'</span><strong>'+fmt(snap.occ[i])+' / '+fmt(caps[i])+'</strong><small>'+shelterStatus(i,snap,caps)+' · '+fmt(snap.reserved[i])+' assigned</small><progress max="'+Math.max(1,caps[i])+'" value="'+snap.occ[i]+'"></progress></div>').join('');
 try{scene?.update(run,time,data.households);}catch(e){if(!compatibility){console.warn(e);recoverRenderer();}else throw e;}
}
function play(on) {
  playing = on;
  $('play').textContent = on ? 'Pause' : time >= +$('timeline').max ? 'Replay' : 'Play';
  lastFrame = performance.now();
}
function frame(now) {
  if (playing) {
    time = Math.min(+$('timeline').max, time + Math.min(.2,(now-lastFrame)/1000) * +$('speed').value);
    paint();
    if (time >= +$('timeline').max) play(false);
  }
  weatherEffects.update(time,playing,now);
  lastFrame = now;
  requestAnimationFrame(frame);
}
function choose(index) {
  current = index; run = data.runs[current]; time = 0;
  $('timeline').max = Math.ceil(Math.max(140,...run.events.map(e=>e[3])));
  $('desc').textContent = descriptions[index]; $('trucks').textContent = run.trucks;
  $('vans').textContent = run.vans; $('case').value = index;
  [...$('comparison').rows].forEach((r,i)=>r.classList.toggle('selected',i===index));
  play(false); paint();
}
function exportCSV(){
 const rows=['scenario,household,purok,residents,pregnant,under5,child_5_17,senior,pwd,mobility_difficulty,chronic_illness,other_vulnerable,modeled_vulnerable_count,mode,vehicle,destination,departure_min,pickup_ready_min,board_min,arrival_min,home_peak_m,mechanism,peak_depth_m,local_cap_main,local_cap_school1,local_cap_school2,external_cap,external_extra_min,seed'];
 for(const r of data.runs)r.events.forEach((e,i)=>{const h=data.agents[i];rows.push([r.name,agentID(i),data.zones[h.z][0],h.size,...h.v,modeledVulnerable(h),e[6],e[5]<0?'':e[5]+1,shelterNames[e[4]],e[0],e[1],e[2]<0?'':e[2],e[3],r.risks[i],selectedMechanism,selectedPeakDepth,...data.caps,externalMinutes,2026].map(v=>'"'+String(v).replaceAll('"','""')+'"').join(','));});
 const url=URL.createObjectURL(new Blob([rows.join('\r\n')],{type:'text/csv'})),a=document.createElement('a');a.href=url;a.download='revised-evacuation-events.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
$('methods').onclick=()=>$('notes').showModal();$('close').onclick=()=>$('notes').close();
const agentID=i=>data.fullGeo?fullID(i):surveyData.survey[i].id;
function editorLoad(){const i=+$('editHouse').value,h=data.agents[i];if(!h)return;$('editSize').value=h.size;vulnerableTypes.forEach((_,j)=>$('v'+j).value=h.v[j]);$('editNote').textContent=(h.help==='Yes'?'Survey/profile reports assistance needed. ':'No confirmed assistance flag. ')+'Q5 categories are reported presence (synthetic profile in full mode); counts are proxies or user-entered.';}
function selectPopulation(keepScenario=false){
 const old=current,mode=$('population').value;selectedPeakDepth=+$('peakDepth').value;selectedMechanism=$('floodMechanism').value;activeFullGeo=mode==='fullgeo';
 const prevEditor=$('editHouse').value;const src=activeFullGeo?replayData:surveyData,agents=revisionAgents(mode),totalPersons=agents.reduce((n,h)=>n+h.size,0),caps=[...shelterCaps,totalPersons];
 const len=pts=>pts.slice(1).reduce((n,p,i)=>n+Math.hypot(p[0]-pts[i][0],p[1]-pts[i][1]),0);
 const lengths=activeFullGeo?fullGeoData.anchors.map(a=>a.routes.map(len)):osmData.homes.map(h=>h.routes.map(len));
 const env={home:hazardHomeDepth,route:(i,d,t)=>hazardRouteDepth(i,d,t),length:(i,d)=>activeFullGeo?lengths[fullGeoData.homes[i][3]][d]:lengths[i][d],leg:(z,d,t)=>{if(activeFullGeo)return fullGeoData.pickupArrival[selectedMechanism][z][d].reduce((n,a)=>n+hazardLocalDepth(t,a),0)/16;let n=0,k=0;agents.forEach((h,i)=>{if(h.z===z){n+=hazardRouteDepth(i,d,t);k++;}});return k?n/k:0;}};
 const base=(activeFullGeo?fullReplays:hazardReplays)[selectedMechanism][selectedPeakDepth];const zones=src.zones.map(([name],z)=>[name,agents.filter(h=>h.z===z).length,agents.filter(h=>h.z===z).reduce((n,h)=>n+h.size,0)]);
 data={...src,fullGeo:activeFullGeo,survey:activeFullGeo?null:surveyData.survey,agents,totalPersons,caps,zones,households:agents.map(h=>[h.z,h.size,h.slot]),vulnTotal:agents.reduce((n,h)=>n+modeledVulnerable(h),0),runs:base.runs.map((r,i)=>runRevised(agents,r,i,caps,env))};
 $('capacitySettings').hidden=false;$('capacityResults').hidden=false;$('advancedCapacity').hidden=false;$('fullModeNote').hidden=!activeFullGeo;$('fullModeNote').textContent=fmt(agents.length)+' synthetic households · '+fmt(totalPersons)+' modeled residents'+(totalPersons===9630?'':' (edited)');
 $('capTotal').textContent='Local capacity: '+fmt(shelterCaps.reduce((a,b)=>a+b,0))+' · external reserve: '+fmt(totalPersons)+' persons';$('safetyTitle').textContent='HOUSEHOLDS ARRIVED';$('residentTitle').textContent='Residents arrived';$('resultTitle').textContent='Five-strategy comparison';$('total').textContent=' / '+fmt(agents.length);$('progress').max=agents.length;
 $('case').innerHTML='';$('comparison').innerHTML='';$('resultHeaders').innerHTML='<tr><th>Strategy</th><th>Arrived HH</th><th>Persons</th><th>T50 (min)</th><th>T90 (min)</th><th>T100 (min)</th><th>Mean door-to-arrival (min)</th><th>Mean pickup wait (min)</th><th>Trips</th><th>Seat use %</th><th>Vulnerable mean arrival (min)</th><th>Δ T100 vs S1</th></tr>';
 data.runs.forEach((r,i)=>{$('case').add(new Option('S'+(i+1)+' · '+r.name,i));const row=$('comparison').insertRow();[r.name,fmt(agents.length),fmt(totalPersons),...r.metrics.map(duration),duration(r.travel),duration(r.wait),r.trips.length,duration(r.seat),duration(r.vulnMean),i===0?'Baseline':(r.metrics[2]-data.runs[0].metrics[2]).toFixed(1)].forEach(v=>row.insertCell().textContent=v);});
 $('capacityResults').innerHTML='<h3>Final occupancy by strategy (persons)</h3><div class="tablewrap"><table><thead><tr><th>Strategy</th>'+shelterNames.map(n=>'<th>'+n+'</th>').join('')+'</tr></thead><tbody>'+data.runs.map(r=>'<tr><td>'+r.name+'</td>'+r.occupancy.map((n,i)=>'<td>'+fmt(n)+' / '+fmt(caps[i])+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
 $('populationNote').textContent=hazardNames[selectedMechanism]+' · '+selectedPeakDepth+' m · seed 2026 · '+fmt(agents.length)+' households / '+fmt(totalPersons)+' persons. Same inputs across all five strategies.';$('variation').textContent='Revised single-seed experiment; previous manuscript statistics do not apply. All households are assigned a modeled shelter. T50/T90/T100 use all households; no claim of real-world safety. External center and individual vulnerability categories are assumptions.';
 $('zoneTable').innerHTML='<table><tr><th>Purok</th><th>Households</th><th>Residents</th></tr>'+zones.map(([z,h,p])=>'<tr><td>'+z+'</td><td>'+fmt(h)+'</td><td>'+fmt(p)+'</td></tr>').join('')+'</table>';$('seed').textContent='Paired input seed 2026.';
 $('editHouse').innerHTML=agents.map((h,i)=>'<option value="'+i+'">'+agentID(i)+' · Purok '+zones[h.z][0]+' · '+h.size+' persons</option>').join('');if(keepScenario&&prevEditor!==''&&+prevEditor<agents.length)$('editHouse').value=prevEditor;editorLoad();
 if(scene&&!keepScenario){scene.dispose();scene=makeScene();}choose(keepScenario?old:0);
}
function makeScene(){
 const survey=!!data.survey, full=!!data.fullGeo;
 const geo=false;
 $('geocontrols').hidden=!(survey||full);
 $('boundaryOption').hidden=!(survey||full); $('zonesToggle').checked=false; $('purokLegend').hidden=true; $('labelsToggle').checked=true; $('contextToggle').checked=full; $('contextOption').hidden=!(geo||full); $('routesToggle').checked=false; $('focusHome').value='';$('fullExtent').hidden=!full;
 $('focusHome').innerHTML='<option value="">Focus household…</option>';
 if(full){fullGeoData.homes.forEach((h,i)=>$('focusHome').add(new Option(fullID(i)+' · Purok '+data.zones[h[0]][0],i)));}else if(survey){osmData.homes.forEach((h,i)=>$('focusHome').add(new Option(h.id+' · Purok '+h.purok,i)));}
 [...$('purokLegend').querySelectorAll('div')].forEach((el,i)=>{const sw=el.querySelector('i');el.replaceChildren(sw,document.createTextNode('Purok '+['1-A','1-B (Foster)','2','3','4'][i]+(survey||full?' · '+fmt(data.zones[i][1])+' HH':'')));});
 document.querySelector('.scenehead span').textContent=full?'Full geographic map · 2,416 synthetic dwellings':survey?(geo?'Geographic map · modeled household positions':'Survey households · compact geographic representation'):'Simplified schematic terrain';
 const result=full?createFullGeoScene($('scene'),compatibility):geo?createGeoScene($('scene'),compatibility):createScene($('scene'),compatibility,survey);const canvas=$('scene').querySelector('canvas:not(#rainOverlay)');canvas?.addEventListener('webglcontextlost',e=>{e.preventDefault();setTimeout(recoverRenderer,0);},{once:true});if(compatibility)document.querySelector('.scenehead span').textContent+=' · compatibility mode';return result;
}
async function start() {
  if(new URLSearchParams(location.search).get('population')==='fullgeo')$('population').value='fullgeo';
  selectPopulation();
  $('editHouse').onchange=editorLoad;$('applyHouse').onclick=()=>{const i=+$('editHouse').value,size=+$('editSize').value,v=vulnerableTypes.map((_,j)=>+$('v'+j).value);if(!Number.isInteger(size)||size<1||size>14||v.some(x=>!Number.isInteger(x)||x<0)||v.some(x=>x>size)){$('editNote').textContent='Enter 1–14 members; each nonnegative category count must not exceed household size (categories may overlap).';return;}revisions[$('population').value].set(i,{size,v});selectPopulation(true);};$('resetHouse').onclick=()=>{revisions[$('population').value].delete(+$('editHouse').value);selectPopulation(true);};$('resetAllHouse').onclick=()=>{revisions[$('population').value].clear();selectPopulation(true);};
  const inputs=['capMain','capSchool1','capSchool2'];$('applyCaps').onclick=()=>{if(inputs.some(id=>!$(id).checkValidity()||$(id).value==='')){inputs.find(id=>!$(id).checkValidity()||$(id).value==='')&&$(inputs.find(id=>!$(id).checkValidity()||$(id).value==='')).reportValidity();return;}shelterCaps=inputs.map(id=>+$(id).value);selectPopulation(true);};$('resetCaps').onclick=()=>{inputs.forEach((id,i)=>$(id).value=defaultShelterCaps[i]);$('applyCaps').click();};
  $('floodMechanism').onchange=()=>selectPopulation(true); $('hazardToggle').onchange=e=>{showHazardContext=e.target.checked;$('hazardLegend').hidden=!showHazardContext;scene?.toggle?.('hazard',showHazardContext);paint();}; $('population').onchange=()=>selectPopulation(); $('peakDepth').onchange=()=>selectPopulation(true);
  $('case').onchange=e=>choose(+e.target.value);
  $('play').onclick=()=>{if(time>=+$('timeline').max)time=0;play(!playing);};
  $('timeline').oninput=e=>{time=+e.target.value;play(false);paint();};
  $('csv').onclick=exportCSV;
  $('play').disabled=false; choose(0); requestAnimationFrame(frame);
  try {

    scene=makeScene();
    paint();
  } catch (error) {
    console.warn('Switching to canvas replay',error);
    $('scene').querySelectorAll('canvas:not(#rainOverlay)').forEach(canvas=>canvas.remove());

    compatibility=true; scene=makeScene();

    paint();
  }
  $('street').onclick=()=>{play(false);time=Math.min(115,+$('timeline').max);scene.street();paint();};
  $('begin').onclick=()=>{time=0;play(false);paint();};
  scene.reset(); paint();
  $('overview').onclick=()=>scene.reset();$('externalFocus').onclick=()=>scene.external?.();$('fullExtent').onclick=()=>scene.entire?.();
  for(const [id,kind] of [['zonesToggle','zones'],['labelsToggle','labels'],['contextToggle','context'],['routesToggle','routes']]) $(id).onchange=e=>{if(kind==='zones')$('purokLegend').hidden=!e.target.checked;scene.toggle?.(kind,e.target.checked);};
  $('focusHome').onchange=e=>{if(e.target.value!=='')scene.focus?.(+e.target.value);};
  $('notice').hidden=true; $('resetcam').onclick=()=>scene.reset();
  $('closer').onclick=()=>scene.zoom(1.25); $('farther').onclick=()=>scene.zoom(.8);
}
$('monitorToggle').onclick=()=>{const body=$('monitorBody');body.hidden=!body.hidden;$('monitorToggle').setAttribute('aria-expanded',String(!body.hidden));$('monitorToggle').querySelector('span').textContent=body.hidden?'+':'−';};
start().catch(e=>{$('notice').textContent='Could not load the simulation. Extract the complete ZIP and open dist/index.html. Details: '+e.message+'';console.error(e);});
