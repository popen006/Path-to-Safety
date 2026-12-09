// Revised exploratory model. External location, journey time and individual counts are assumptions.
const shelterNames=['Main center','School 1','School 2','Mercedes Tech Vocational School'];
const vulnerableTypes=['Pregnant','Under 5','Child 5–17','Senior','PWD','Mobility difficulty','Chronic illness','Other vulnerable'];
const defaultShelterCaps=[300,200,200];let shelterCaps=[...defaultShelterCaps];
const externalGeo=[-100,-100];
const externalMinutes=20;
const revisions={survey:new Map(),fullgeo:new Map()};
function extendRoutes(){
 const ext=externalGeo.map((v,i)=>v*hazardConfig.scale+(i?hazardConfig.tz:hazardConfig.tx));
 for(const h of [...compactData.homes,...compactData.zones])h.routes.push([...h.routes[0],ext]);
 compactData.shelters.push(ext);
 for(const a of fullGeoData.anchors)a.routes.push([...a.routes[0],externalGeo]);
 // Keep original map dataset immutable except for rendering the new modeled site.
 osmData.shelters.push(externalGeo);
}
extendRoutes();
function revisionAgents(mode){return revisionInputs[mode].map((h,i)=>{const override=revisions[mode].get(i);const size=override?.size??h.size;const v=override?.v??h.v.slice();return {...h,size,v};});}
function modeledVulnerable(h){return Math.min(h.size,Math.max(h.help==='Yes'?1:0,h.v.reduce((a,b)=>a+b,0)));}
function runRevised(agents,base,scenario,caps,env){
 const n=agents.length,remaining=caps.slice(),events=[],trips=[],risks=agents.map((_,i)=>env.home(i,140)),vcounts=agents.map(modeledVulnerable);
 const warning=scenario===1?0:30,trucks=scenario===2?8:6,vans=scenario===2?10:8;
 const medians=Array.from({length:5},(_,z)=>{let a=agents.filter(h=>h.z===z&&h.mode==='lgu').map(h=>h.travel);if(!a.length)a=agents.filter(h=>h.z===z).map(h=>h.travel);a.sort((a,b)=>a-b);return a.length?(a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2:15;});
 const drive=(z,d,t)=>medians[z]*(1+.35*env.leg(z,d===3?0:d,t)/1.8)+(d===3?externalMinutes:0);
 const risk=i=>Math.min(1,risks[i]/1.8),priority=i=>15*(vcounts[i]>0)+5*vcounts[i]+10*risk(i);
 const pref=base.events.map(e=>e[4]);
 for(let i=0;i<n;i++){const h=agents[i],depart=warning+h.prep+(scenario===3?0:h.delay);events.push([depart,depart+(h.mode==='lgu'?h.access:0),-1,0,pref[i],-1,h.mode]);}
 // Priority-adjusted forecast reservations, not a physical shelter-arrival queue.
 const order=Array.from({length:n},(_,i)=>i).sort((a,b)=>(events[a][0]+agents[a].travel-priority(a))-(events[b][0]+agents[b].travel-priority(b))||a-b);
 for(const i of order){const h=agents[i],e=events[i],p=pref[i];const alt=[0,1,2].filter(d=>d!==p).sort((a,b)=>env.length(i,a)-env.length(i,b));const d=[p,...alt,3].find(d=>remaining[d]>=h.size);if(d===undefined)throw Error('Insufficient total modeled shelter space');remaining[d]-=h.size;e[4]=d;
  if(h.mode!=='lgu'){const local=d===3?0:d;const factor=1+.35*Math.max(env.home(i,e[0]),env.route(i,local,e[0]))/1.8;const ratio=local===p?1:Math.max(.25,env.length(i,local)/Math.max(.001,env.length(i,p)));e[3]=e[0]+h.travel*ratio*factor+(d===3?externalMinutes:0);}
 }
 const queues=new Map();for(let i=0;i<n;i++)if(agents[i].mode==='lgu'){const k=agents[i].z*4+events[i][4];if(!queues.has(k))queues.set(k,[]);queues.get(k).push(i);}
 const fleet=Array.from({length:trucks+vans},(_,v)=>[warning,v,v%3]);
 const rank=(i,t)=>priority(i)+Math.max(0,t-events[i][1])/6+10*Math.min(1,env.home(i,t)/1.8);
 while(queues.size){fleet.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const [free,v,origin]=fleet.shift(),cap=v<trucks?30:14;
  // A free vehicle may depart before pickup readiness; choose ready-on-arrival candidates, never board unready people.
  let best=null;
  for(const [k,q] of queues){const z=Math.floor(k/4),d=k%4,arr=free+drive(z,origin,free);let first=Infinity;for(const i of q)if(agents[i].size<=cap)first=Math.min(first,events[i][1]);if(!Number.isFinite(first))continue;
   const board=Math.max(first,arr);const eligible=q.filter(i=>agents[i].size<=cap&&events[i][1]<=board+2).sort((a,b)=>rank(b,board)-rank(a,board)||events[a][1]-events[b][1]||a-b);if(!eligible.length)continue;
   let load=0;const picked=[];for(const i of eligible)if(load+agents[i].size<=cap){picked.push(i);load+=agents[i].size;}
   const score=rank(picked[0],board)-(board-arr)*.8+(scenario===4?60*load/Math.max(1,drive(z,origin,free)+drive(z,d,board)+(board-arr)):0);
   if(!best||score>best.score||(score===best.score&&k<best.k))best={k,z,d,arr,board,picked,load,score};
  }
  if(!best){fleet.push([Math.max(free+1,Math.min(...fleet.filter(x=>x[1]<trucks).map(x=>x[0]))),v,origin]);continue;}
  const {k,z,d,arr,board,picked,load}=best;const boardEnd=Math.max(board,...picked.map(i=>events[i][1]));const leave=boardEnd+2+.08*load,docked=leave+drive(z,d,leave),end=docked+1+.05*load;
  trips.push([v,z,origin,d,free,arr,leave,docked,end,load]);const selected=new Set(picked);for(const i of picked){events[i][2]=Math.max(board,events[i][1]);events[i][3]=end;events[i][5]=v;}
  const rest=queues.get(k).filter(i=>!selected.has(i));if(rest.length)queues.set(k,rest);else queues.delete(k);fleet.push([end,v,d]);
 }
 const times=events.map(e=>e[3]).sort((a,b)=>a-b),assisted=events.filter(e=>e[5]>=0),vulnTotal=vcounts.reduce((a,b)=>a+b,0),vulnTime=events.reduce((s,e,i)=>s+vcounts[i]*e[3],0);
 const occupancy=caps.map((c,i)=>c-remaining[i]);return {name:base.name,warning,trucks,vans,events,trips,metrics:[.5,.9,1].map(q=>times[Math.ceil(n*q)-1]),occupancy,vcounts,risks,wait:assisted.length?assisted.reduce((s,e)=>s+e[2]-e[1],0)/assisted.length:0,travel:events.reduce((s,e)=>s+e[3]-e[0],0)/n,seat:trips.length?100*trips.reduce((s,t)=>s+t[9],0)/trips.reduce((s,t)=>s+(t[0]<trucks?30:14),0):0,vulnMean:vulnTotal?vulnTime/vulnTotal:null};
}
function revisionSnapshot(r,agents,t){const occ=[0,0,0,0],hh=[0,0,0,0],reserved=[...r.occupancy];let waiting=0,pending=0,transit=0,vulnArrived=0,evacuated=0,persons=0;for(let i=0;i<agents.length;i++){const e=r.events[i],a=agents[i];if(t>=e[3]){occ[e[4]]+=a.size;hh[e[4]]++;evacuated++;persons+=a.size;vulnArrived+=r.vcounts[i];}else if(t<e[0])pending++;else if(e[5]>=0&&t>=e[1]&&t<e[2])waiting++;else transit++;}return {occ,hh,reserved,waiting,pending,transit,vulnArrived,evacuated,persons};}
function revisionLabel(sprite,text,background){if(sprite.userData.revisionText===text)return;sprite.userData.revisionText=text;const c=sprite.material.map.image.getContext('2d');c.fillStyle=background;c.fillRect(0,0,c.canvas.width,c.canvas.height);c.fillStyle='#fff';c.font='bold 48px Arial';c.textAlign='center';c.textBaseline='middle';c.fillText(text,c.canvas.width/2,c.canvas.height/2,c.canvas.width-12);sprite.material.map.needsUpdate=true;}
function shelterStatus(i,s,caps){return s.occ[i]>=caps[i]?'FULL':s.reserved[i]>=caps[i]?'RESERVED':'AVAILABLE';}
function shelterMapText(i,s,caps){return `${i===3?'External (assumed)':shelterNames[i]} ${s.occ[i]}/${caps[i]} ${shelterStatus(i,s,caps)}`;}
