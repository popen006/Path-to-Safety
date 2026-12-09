// Full Barangay (alternative): forecast reservations, then redispatch admitted LGU households.
const defaultShelterCaps=[300,200,200];let shelterCaps=[...defaultShelterCaps];
let cachedCapacityRoutes=null;
function capacityRun(base,hh,caps,mechanism,peak,medians,geo){
 const n=hh.length, remaining=caps.slice(),events=base.events.map(e=>e.slice()),outcomes=Array(n),admitted=Array(n).fill(false),order=Array.from({length:n},(_,i)=>i).sort((a,b)=>events[a][3]-events[b][3]||a-b);
 const reach=Math.min(1,.45+.55*peak/.72),depth=(a,t)=>{const s=a/reach;return s>=1?0:peak*Math.max(0,Math.min(1,(Math.max(0,Math.min(1,(t-50)/90))-s)/(1-s)))*(1-.35*a);};
 const drive=(z,d,t)=>medians[z]*(1+.35*geo.pickupArrival[mechanism][z][d].reduce((s,a)=>s+depth(a,t),0)/16/1.8);
 const dist=pts=>pts.slice(1).reduce((s,p,j)=>s+Math.hypot(p[0]-pts[j][0],p[1]-pts[j][1]),0);
 const lengths=cachedCapacityRoutes??(cachedCapacityRoutes=geo.anchors.map(a=>a.routes.map(dist)));
 const routeOrder=i=>{const a=lengths[geo.homes[i][3]];return [0,1,2].sort((x,y)=>a[x]-a[y]||x-y);};
 const rand=i=>{let x=Math.imul(i+1,0x9e3779b1)^2026;x=Math.imul(x^(x>>>16),0x21f0aaad);x=Math.imul(x^(x>>>15),0x735a2d97);return ((x^(x>>>15))>>>0)/4294967296;};
 for(const i of order){const e=events[i],size=hh[i][1],preferred=e[4],d=[preferred,...routeOrder(i).filter(d=>d!==preferred)].find(d=>remaining[d]>=size);
  if(d!==undefined){remaining[d]-=size;admitted[i]=true;outcomes[i]='public_shelter';e[4]=d;
   if(e[5]<0&&d!==preferred){const a=geo.anchors[geo.homes[i][3]],home=geo.homes[i],access=Math.hypot(home[1]-a.xy[0],home[2]-a.xy[1]);e[3]=e[0]+(e[3]-e[0])*Math.max(.25,(access+lengths[home[3]][d])/Math.max(.001,access+lengths[home[3]][preferred]));}
  }else{const mode=e[6],prob={own:.85,shared:.65,walk:.45,lgu:.20}[mode]??.45;const exposed=depth(geo.homeArrival[mechanism][i],140)>0;const alternate=rand(i)<Math.min(.95,prob+(exposed?.10:0));outcomes[i]=alternate?'relative_friend':'stayed_home';e[5]=-1;e[2]=-1;e[1]=e[0];e[3]=alternate?e[0]+(mode==='own'?12:mode==='shared'?20:mode==='walk'?30:40)*(1+.35*depth(geo.homeArrival[mechanism][i],e[0])/1.8):e[0];}
 }
 // Redispatch only admitted households requiring the public fleet. Keep fleet sizes and dispatch policy.
 const queues=new Map(),trips=[],fleet=Array.from({length:base.trucks+base.vans},(_,v)=>[base.warning,v,v%3]);
 for(let i=0;i<n;i++)if(admitted[i]&&events[i][6]==='lgu'){const z=hh[i][0],d=events[i][4],k=z*3+d;if(!queues.has(k))queues.set(k,[]);queues.get(k).push(i);}
 for(const q of queues.values())q.sort((a,b)=>events[a][1]-events[b][1]||a-b);
 while(queues.size){fleet.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);const [start,v,origin]=fleet.shift(),cap=v<base.trucks?30:14;let key;
  if(base.name==='Improved Assignment'){let best=-Infinity;for(const [k,q] of queues){const z=Math.floor(k/3),d=k%3,first=events[q[0]][1],arrive=start+drive(z,origin,start),avail=q.slice(0,cap).reduce((s,i)=>s+(events[i][1]<=Math.max(first,arrive)+2?hh[i][1]:0),0),cycle=Math.max(0,first-arrive)+drive(z,origin,start)+drive(z,d,arrive),score=Math.min(cap,avail)/Math.max(1,cycle)+Math.max(0,start-first)/60;if(score>best){best=score;key=k;}}}else{key=[...queues.keys()].sort((a,b)=>events[queues.get(a)[0]][1]-events[queues.get(b)[0]][1]||a-b)[0];}
  const z=Math.floor(key/3),dest=key%3,q=queues.get(key),arrive=start+drive(z,origin,start),board=Math.max(arrive,events[q[0]][1]);let load=0,boarded=[];
  while(q.length&&events[q[0]][1]<=board+2&&load+hh[q[0]][1]<=cap){const i=q.shift();boarded.push(i);load+=hh[i][1];}if(!boarded.length)throw Error('Household exceeds fleet capacity');
  const leave=board+2+load*.08,docked=leave+drive(z,dest,leave),end=docked+1+load*.05;trips.push([v,z,origin,dest,start,arrive,leave,docked,end,load]);for(const i of boarded){events[i][2]=Math.max(board,events[i][1]);events[i][3]=end;events[i][5]=v;}if(!q.length)queues.delete(key);fleet.push([end,v,dest]);
 }
 const times=events.filter((e,i)=>admitted[i]).map(e=>e[3]).sort((a,b)=>a-b),metrics=[.5,.9,1].map(q=>times[Math.ceil(n*q)-1]??null);
 const counts={public_shelter:0,relative_friend:0,stayed_home:0},persons={...counts};outcomes.forEach((o,i)=>{counts[o]++;persons[o]+=hh[i][1];});return {...base,events,trips,metrics,outcomes,counts,persons,occupancy:caps.map((c,i)=>c-remaining[i]),end:Math.max(...events.map(e=>e[3]))};
}

const capacityMedians=[17.467971042704644, 18.094972273969198, 17.764511824953395, 18.248104656874112, 17.555952265667237];

// Mutually exclusive live states. Each household and its members are counted once.
function capacitySnapshot(r,hh,t){
 const keys=['pending','pickup','transit','public_shelter','relative_friend','stayed_home'];
 const states=Object.fromEntries(keys.map(k=>[k,{hh:0,persons:0}]));
 const shelterHH=[0,0,0],shelterPersons=[0,0,0];
 r.events.forEach((e,i)=>{const [depart,ready,board,arrival,dest,vehicle]=e,o=r.outcomes[i],size=hh[i][1];
  const key=t>=arrival?o:t<depart?'pending':vehicle>=0&&t>=ready&&t<board?'pickup':'transit';
  states[key].hh++;states[key].persons+=size;
  if(key==='public_shelter'){shelterHH[dest]++;shelterPersons[dest]+=size;}
 });
 const totalHH=keys.reduce((n,k)=>n+states[k].hh,0),totalPersons=keys.reduce((n,k)=>n+states[k].persons,0);
 return {states,shelterHH,shelterPersons,totalHH,totalPersons,evacuatedHH:states.public_shelter.hh+states.relative_friend.hh,evacuatedPersons:states.public_shelter.persons+states.relative_friend.persons};
}
// Timing denominators are explicitly the households that actually evacuate, not all households.
function capacityTiming(r,hh){
 const evac=[],pub=[];
 r.events.forEach((e,i)=>{if(r.outcomes[i]!=='stayed_home'){evac.push(e[3]);if(r.outcomes[i]==='public_shelter')pub.push(e[3]);}});
 evac.sort((a,b)=>a-b);pub.sort((a,b)=>a-b);
 return {evacHH:evac.length,evacPersons:r.persons.public_shelter+r.persons.relative_friend,t50:evac[Math.ceil(evac.length*.5)-1]??null,t90:evac[Math.ceil(evac.length*.9)-1]??null,t100:evac.at(-1)??null,lastPublic:pub.at(-1)??null,lastOutcome:Math.max(...r.events.map(e=>e[3]))};
}
