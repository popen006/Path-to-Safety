// Screenshot-informed exploratory flood field; no georeferenced hazard polygons or DEM.
const hazardReplays={}, fullReplays={};
let activeFullGeo=false;
let selectedMechanism='rain', showHazardContext=false;
const hazardNames={rain:'Rainfall accumulation',river:'River overflow',coastal:'Coastal inundation',combined:'Combined flooding'};
function hazardGeo(x,z,compact){return compact?[(x-hazardConfig.tx)/hazardConfig.scale,(z-hazardConfig.tz)/hazardConfig.scale]:[x,z];}
function hazardDistance(p,a,b){const dx=b[0]-a[0],dz=b[1]-a[1],d=dx*dx+dz*dz;const f=d?Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dz)/d)):0;return Math.hypot(p[0]-a[0]-f*dx,p[1]-a[1]-f*dz);}
function hazardArrival(p,mode){if(mode==='combined')return Math.min(...['rain','river','coastal'].map(m=>hazardArrival(p,m)));let d=Infinity;const sources=activeFullGeo?fullGeoData.sourceConfig:hazardConfig;if(mode==='rain'){for(const a of sources.rain)d=Math.min(d,Math.hypot(p[0]-a[0],p[1]-a[1]));}else{const line=mode==='river'?sources.river:sources.coast;for(let i=1;i<line.length;i++)d=Math.min(d,hazardDistance(p,line[i-1],line[i]));}return hazardConfig.arrivalBase+hazardConfig.arrivalScale*Math.min(1,d/hazardConfig.normalizers[mode]);}
function hazardReach(){return Math.min(1,hazardConfig.reachBase+hazardConfig.reachScale*selectedPeakDepth/hazardConfig.referenceDepth);}
function hazardLocalDepth(t,a){if(selectedPeakDepth<=0)return 0;const start=a/hazardReach();if(start>=1)return 0;const p=Math.max(0,Math.min(1,(t-hazardConfig.onset)/hazardConfig.duration));return selectedPeakDepth*Math.max(0,Math.min(1,(p-start)/(1-start)))*(1-hazardConfig.attenuation*a);}
function hazardHomeDepth(i,t){const cfg=activeFullGeo?fullGeoData:hazardConfig;return hazardLocalDepth(t,cfg.homeArrival[selectedMechanism][i]);}
function hazardSamples(i,d,assisted=false){if(!activeFullGeo)return hazardConfig.routeArrival[selectedMechanism][i][d];if(!assisted)return fullGeoData.routeArrival[selectedMechanism][i][d];return [...fullGeoData.accessArrival[selectedMechanism][i],...fullGeoData.pickupArrival[selectedMechanism][fullGeoData.homes[i][0]][d]];}
function hazardRouteDepth(i,d,t,assisted=false){const a=hazardSamples(i,d,assisted);return a.reduce((v,k)=>v+hazardLocalDepth(t,k),0)/a.length;}
function hazardRouteWet(i,d,t,assisted=false){if(selectedPeakDepth<=0||t<=hazardConfig.onset)return false;const threshold=hazardReach()*Math.max(0,Math.min(1,(t-hazardConfig.onset)/hazardConfig.duration));if(activeFullGeo&&assisted)return fullGeoData.accessArrival[selectedMechanism][i].some(a=>a<threshold)||fullGeoData.pickupArrival[selectedMechanism][fullGeoData.homes[i][0]][d].some(a=>a<threshold);return hazardSamples(i,d,false).some(a=>a<threshold);}
function hazardDepthAt(x,z,t,compact){return hazardLocalDepth(t,hazardArrival(hazardGeo(x,z,compact),selectedMechanism));}
function hazardInside(x,z,poly){let inside=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const [a,b]=poly[i],[c,d]=poly[j];if((b>z)!==(d>z)&&x<(c-a)*(z-b)/(d-b)+a)inside=!inside;}return inside;}
// A clipped triangle surface avoids rectangular flood fronts. Heights and arrival ranks are assumptions.
function makeHazardSurface(scene,material,{compact=false,bounds,land,landSigned,polygon,baseY,depthScale}){
 const [x0,z0,x1,z1]=bounds, nx=64,nz=72, dx=(x1-x0)/nx,dz=(z1-z0)/nz;
 const modes=['rain','river','coastal','combined'];
 const points=Array.from({length:(nx+1)*(nz+1)},(_,i)=>{const x=x0+(i%(nx+1))*dx,z=z0+Math.floor(i/(nx+1))*dz,p=hazardGeo(x,z,compact);const vals=modes.slice(0,3).map(m=>hazardArrival(p,m));vals.push(Math.min(...vals));return {x,z,vals};});
 const tris=[];for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){const a=j*(nx+1)+i,b=a+1,c=a+nx+1,d=c+1;for(const ids of [[a,c,b],[b,c,d]]){const q=ids.map(k=>points[k]);if(!landSigned){if(q.every(p=>land(p.x,p.z)))tris.push(q);continue;}
 const clipped=[];for(let k=0;k<3;k++){const a=q[k],b=q[(k+1)%3],sa=landSigned(a.x,a.z),sb=landSigned(b.x,b.z);if(sa>=0)clipped.push(a);if((sa>=0)!==(sb>=0)){let lo=0,hi=1;for(let iter=0;iter<14;iter++){const f=(lo+hi)/2;if((landSigned(a.x+(b.x-a.x)*f,a.z+(b.z-a.z)*f)>=0)===(sa>=0))lo=f;else hi=f;}const f=(lo+hi)/2,x=a.x+(b.x-a.x)*f,z=a.z+(b.z-a.z)*f;clipped.push({x,z,vals:a.vals.map((v,i)=>v+(b.vals[i]-v)*f)});}}
 for(let k=1;k<clipped.length-1;k++)tris.push([clipped[0],clipped[k],clipped[k+1]]);}}
 // Overlay is only the submitted footprint with predominant classification, not actual hazard boundaries.
 const poly=polygon.slice(0,-1);const overlayGeo=new T.ShapeGeometry(new T.Shape(poly.map(([x,z])=>new T.Vector2(x,-z))));overlayGeo.rotateX(-Math.PI/2);
 const overlay=new T.Mesh(overlayGeo,new T.MeshBasicMaterial({color:0x082d7d,side:T.DoubleSide,transparent:true,opacity:.20,depthWrite:false}));overlay.position.y=baseY-.015;overlay.userData.moving=true;overlay.visible=false;scene.add(overlay);
 const geom=new T.BufferGeometry(),positions=new Float32Array(tris.length*18);const positionAttr=new T.BufferAttribute(positions,3);positionAttr.setUsage(T.DynamicDrawUsage);geom.setAttribute('position',positionAttr);geom.setDrawRange(0,0);
 const mesh=new T.Mesh(geom,material);mesh.userData.moving=true;mesh.frustumCulled=false;mesh.visible=false;scene.add(mesh);
 let lastKey='';
 function update(t){overlay.visible=showHazardContext;const mode=modes.indexOf(selectedMechanism),reach=hazardReach(),threshold=reach*Math.max(0,Math.min(1,(t-50)/90));const key=[mode,selectedPeakDepth,t].join(':');if(key===lastKey)return;lastKey=key;
   const vertices=[];if(selectedPeakDepth>0&&threshold>0){for(const tri of tris){const input=tri.map(p=>({x:p.x,z:p.z,a:p.vals[mode]}));const clipped=[];for(let i=0;i<3;i++){const a=input[i],b=input[(i+1)%3],ina=a.a<threshold,inb=b.a<threshold;if(ina)clipped.push(a);if(ina!==inb){const f=(threshold-a.a)/(b.a-a.a);clipped.push({x:a.x+(b.x-a.x)*f,z:a.z+(b.z-a.z)*f,a:threshold});}}for(let i=1;i<clipped.length-1;i++)for(const p of [clipped[0],clipped[i],clipped[i+1]])vertices.push(p.x,baseY+depthScale*hazardLocalDepth(t,p.a),p.z);}}
   positions.fill(0);positions.set(vertices);positionAttr.needsUpdate=true;geom.setDrawRange(0,vertices.length/3);if(vertices.length)geom.computeVertexNormals();mesh.visible=vertices.length>0;
 }
 return {update,toggle(on){overlay.visible=on;},land};
}

const purokColors=['#ffd800','#f51d25','#83cf20','#f58b14','#9229e8'];
function makePurokSections(scene,compact,landY){
 const group=new T.Group(); group.visible=false; scene.add(group);
 osmData.zones.forEach((poly,i)=>{
  const points=poly.map(([x,z])=>compact?[x*hazardConfig.scale+hazardConfig.tx,z*hazardConfig.scale+hazardConfig.tz]:[x,z]);
  const geo=new T.ShapeGeometry(new T.Shape(points.map(([x,z])=>new T.Vector2(x,-z))));geo.rotateX(-Math.PI/2);
  const m=new T.Mesh(geo,new T.MeshBasicMaterial({color:purokColors[i],side:T.DoubleSide,transparent:true,opacity:.48,depthWrite:false}));m.position.y=landY;m.userData.moving=true;m.renderOrder=-1;group.add(m);
 });return group;
}

function hazardPolygonSigned(x,z,poly){let d=Infinity;for(let i=0;i<poly.length;i++)d=Math.min(d,hazardDistance([x,z],poly[i],poly[(i+1)%poly.length]));return hazardInside(x,z,poly)?d:-d;}
