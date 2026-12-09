
const ZONES = [-64, -32, 0, 32, 64];
const SHELTERS = [-76, 0, 76];
const PUR = ['1A','1B','2','3','4'];
const ROWS = [-21,-10,0,21,31,41];
const TAU = 2 * Math.PI;
const clamp = (v,a,b)=> Math.max(a,Math.min(b,v));
function door(zone,slot) {
  const side = slot%2 ? 1 : -1;
  return [ZONES[zone] + side*6.5, ROWS[Math.floor(slot/2)]];
}
function along(points,t) {
  const lengths = points.slice(1).map(([x,z],i)=>Math.hypot(x-points[i][0],z-points[i][1]));
  let distance = lengths.reduce((a,b)=>a+b,0)*clamp(t,0,1);
  for(let i=0;i<lengths.length;i++){
    const len=lengths[i];
    if(distance<=len || i===lengths.length-1){
      const [x,z]=points[i], dx=points[i+1][0]-x, dz=points[i+1][1]-z;
      const f = len ? distance/len : 0;
      return [x+f*dx,z+f*dz,Math.atan2(dx,dz)];
    }
    distance-=len;
  }
}
const phase = (t,a,b)=>clamp((t-a)/Math.max(0.001,b-a),0,1);

// Reuse geometry and per-instance colors for the entire neighborhood.
function batches(scene, geometries, material, limits) {
  const pending = {}, counts = {}, meshes = {}, tmp=new T.Object3D();
  return {
    add(type,x,y,z,w,h,d,paint,rx=0,ry=0,rz=0){
      tmp.position.set(x,y,z); tmp.rotation.set(rx,ry,rz,'YXZ'); tmp.scale.set(w,h,d); tmp.updateMatrix();
      const batch=pending[type] ||= [];
      const index=counts[type]||0;
      if(!batch[index]) batch[index]=[new T.Matrix4(),new T.Color()];
      batch[index][0].copy(tmp.matrix); batch[index][1].set(paint); counts[type]=index+1;
    },
    flush(){
      for(const type of Object.keys(geometries)){
        const items=pending[type] || [];
        const count=counts[type]||0; if(!count && !meshes[type]) continue;
        let mesh=meshes[type];
        if(!mesh || count>mesh.instanceMatrix.count){
          if(mesh){scene.remove(mesh);mesh.dispose();}
          mesh=new T.InstancedMesh(geometries[type],material,Math.max(count,limits||1));
          mesh.castShadow=true; mesh.receiveShadow=true; mesh.frustumCulled=false;
          mesh.userData.moving=Boolean(limits);
          if(limits) mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
          scene.add(mesh);meshes[type]=mesh;
        }
        mesh.count=count;
        for(let i=0;i<count;i++){mesh.setMatrixAt(i,items[i][0]); mesh.setColorAt(i,items[i][1]);}
        mesh.instanceMatrix.needsUpdate=true;
        if(mesh.instanceColor) mesh.instanceColor.needsUpdate=true;
        counts[type]=0;
      }
    }
  };
}

function frond(){
  const pos=[];
  function tri(...points){for(const p of points)pos.push(...p);}
  for(let i=0;i<10;i++){
    const a=i/10,b=(i+1)/10;
    const stem=t=>[t,Math.sin(t*Math.PI)*.22-t*t*.15,0];
    const A=stem(a),B=stem(b),width=.12*Math.sin((i+.6)/10*Math.PI)+.03;
    tri(A,B,[b+.08,B[1]-.08,width]);
    tri(A,[b+.08,B[1]-.08,-width],B);
    tri([a,A[1],-.012],[b,B[1],0],[a,A[1],.012]);
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.computeVertexNormals();return g;
}
// Keep readable labels at every zoom while retaining their world anchors.
function layoutMapLabels(scene,camera,container,items){
  const w=Math.max(1,container.clientWidth),h=Math.max(1,container.clientHeight);
  camera.updateMatrixWorld(true);
  const placed=[];
  const sorted=items.slice().sort((a,b)=>({zone:0,other:1,house:2}[a.userData.labelKind]??2)-({zone:0,other:1,house:2}[b.userData.labelKind]??2));
  const monitor=container.querySelector('#liveMonitor');
  if(monitor){const r=monitor.getBoundingClientRect(),c=container.getBoundingClientRect();if(r.width&&r.height)placed.push({x:r.left-c.left+r.width/2,y:r.top-c.top+r.height/2,w:r.width+12,h:r.height+12});}
  const legend=container.querySelector('#purokLegend');if(legend&&!legend.hidden){const r=legend.getBoundingClientRect(),c=container.getBoundingClientRect();placed.push({x:r.left-c.left+r.width/2,y:r.top-c.top+r.height/2,w:r.width+12,h:r.height+12});}
  const overlaps=(a,b)=>Math.abs(a.x-b.x)<(a.w+b.w)/2+3&&Math.abs(a.y-b.y)<(a.h+b.h)/2+3;
  for(const l of sorted){
    const d=l.userData;
    if(!d.mapAnchor){d.mapAnchor=l.position.clone();const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(new Float32Array(6),3));d.leader=new T.LineSegments(g,new T.LineBasicMaterial({color:0x31594e,depthTest:false,transparent:true,opacity:.8}));d.leader.frustumCulled=false;d.leader.renderOrder=99;scene.add(d.leader);}
    l.position.copy(d.mapAnchor);d.leader.visible=false;
    if(!l.visible)continue;
    const q=d.mapAnchor.clone().project(camera),x=(1+q.x)*w/2,y=(1-q.y)*h/2;
    if(q.z< -1||q.z>1||x< -10||x>w+10||y< -10||y>h+10)continue;
    const lw=l.scale.x*w/(camera.right-camera.left),lh=l.scale.y*h/(camera.top-camera.bottom);
    const elevated=d.labelKind!=="zone"&&!d.shopLabel;
    const preferredY=y-(elevated?Math.max(30,lh/2+22):0);
    let spot={x,y:preferredY,w:lw,h:lh};
    const fits=a=>a.x-a.w/2>=4&&a.x+a.w/2<=w-4&&a.y-a.h/2>=4&&a.y+a.h/2<=h-92&&!placed.some(b=>overlaps(a,b));
    if(!fits(spot)){
      let found=false;
      for(let r=18;r<=Math.max(w,h);r+=18){for(let j=0;j<24;j++){const a=-Math.PI/2+j*2*Math.PI/24;const c={x:x+r*Math.cos(a),y:preferredY+r*Math.sin(a),w:lw,h:lh};if((!elevated||c.y<=y-lh/2-8)&&fits(c)){spot=c;found=true;break;}}if(found)break;}
    }
    placed.push(spot);
    if(Math.hypot(spot.x-x,spot.y-y)>3){const end=new T.Vector3(spot.x*2/w-1,1-spot.y*2/h,q.z).unproject(camera);l.position.copy(end);const a=d.leader.geometry.attributes.position;a.setXYZ(0,d.mapAnchor.x,d.mapAnchor.y,d.mapAnchor.z);const tip=new T.Vector3(spot.x*2/w-1,1-(spot.y+lh/2)*2/h,q.z).unproject(camera);a.setXYZ(1,tip.x,tip.y,tip.z);a.needsUpdate=true;d.leader.visible=true;}
  }
}
function createScene(container,software=false,compact=false){
  const spread=compact?3.825*compactDisplayScale:1;
  let renderer;
  try {if(software)throw Error("Software rendering requested");renderer=new T.WebGLRenderer({antialias:true,alpha:false});}
  catch {renderer=new SoftwareRenderer();document.querySelector('.scenehead span').textContent='3D terrain · software rendering';}
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.25));
  renderer.setClearColor(0xc4dbce);
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
  renderer.domElement.style.cssText='display:block;width:100%;height:100%;touch-action:none;cursor:grab';
  renderer.domElement.setAttribute('aria-label','Illustrative 3D evacuation model. Drag to orbit, scroll to zoom. Use arrow keys to pan.');
  renderer.domElement.tabIndex=0;
  container.appendChild(renderer.domElement);
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-100,100,70,-70,.1,1800*spread);
  scene.background=new T.Color(0xadbcc1);scene.fog=new T.FogExp2(0xb5c2c1,.0016/spread);
  scene.add(new T.HemisphereLight(0xfff9e4,0x628878,1.9));
  const sun=new T.DirectionalLight(0xffedce,2.1);sun.position.set(-57*spread,94*spread,54*spread);sun.castShadow=true;
  Object.assign(sun.shadow.camera,{left:-117*spread,right:117*spread,top:97*spread,bottom:-97*spread,near:2,far:240*spread});
  sun.shadow.mapSize.set(1024,1024);sun.shadow.normalBias=.065;sun.shadow.bias=-.00012;scene.add(sun);
  const roofSection=new T.Shape();
  roofSection.moveTo(-.5,0);roofSection.lineTo(.5,0);roofSection.lineTo(0,1);roofSection.closePath();
  const gable=new T.ExtrudeGeometry(roofSection,{depth:1,bevelEnabled:false});
  gable.translate(0,0,-.5);gable.rotateY(Math.PI/2);
  const ring=new T.TorusGeometry(.5,.012,3,22);ring.rotateX(-Math.PI/2);
  const geom={gable,ring,box:new T.BoxGeometry(),ball:new T.IcosahedronGeometry(.5,1),
    pole:new T.CylinderGeometry(.43,.5,1,8),wheel:new T.CylinderGeometry(.5,.5,1,12),leaf:frond()};
  const material=new T.MeshStandardMaterial({roughness:.87,side:T.DoubleSide,flatShading:true});
  material.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 surfacePosition;\n'+shader.vertexShader.replace('#include <project_vertex>',
      '#ifdef USE_INSTANCING\nsurfacePosition=(instanceMatrix*vec4(transformed,1.)).xyz;\n#else\nsurfacePosition=transformed;\n#endif\n#include <project_vertex>');
    shader.fragmentShader='varying vec3 surfacePosition;\n'+shader.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\nvec3 cell=floor(surfacePosition*16.);float grain=fract(sin(dot(cell,vec3(12.9898,78.233,39.425)))*43758.5453);diffuseColor.rgb *= .94+.09*grain;');
  };
  const staticBatch=batches(scene,geom,material),dynamic=batches(scene,geom,material,600);
  let shiftX=0,shiftZ=0,localScale=1,anchorX=0,anchorZ=0;
  const add=(type,x,y,z,w,h,d,...rest)=>staticBatch.add(type,shiftX+anchorX+(x-anchorX)*localScale,y*localScale,shiftZ+anchorZ+(z-anchorZ)*localScale,w*localScale,h*localScale,d*localScale,...rest), box=(...args)=>add('box',...args);
  const labels=[], zoneLabels=[], routesLayer=new T.Group(); scene.add(routesLayer); routesLayer.visible=false;
  const zonesLayer=compact?makePurokSections(scene,true,.015):new T.Group();if(!compact)scene.add(zonesLayer);zonesLayer.visible=false;
  function moveTo(x,z,nx,nz,scale=1){anchorX=x;anchorZ=z;shiftX=nx-x;shiftZ=nz-z;localScale=scale;}
  function clearMove(){shiftX=shiftZ=anchorX=anchorZ=0;localScale=1;}

  let seed=31995;
  const rnd=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  const pick=values=>values[Math.floor(rnd()*values.length)];
  function billboard(text,x,h,z,color='#1b5548',scale=1){
    const cn=document.createElement('canvas');cn.width=text.startsWith('HH-')?256:480;cn.height=84;
    const g=cn.getContext('2d');g.fillStyle=color;g.fillRect(0,0,480,84);
    g.fillStyle='#ffffff';g.font=`bold ${text.startsWith('HH-')?56:55}px Arial`;g.textAlign='center';g.textBaseline='middle';g.fillText(text,cn.width/2,44,cn.width-16);
    const tex=new T.CanvasTexture(cn);tex.colorSpace=T.SRGBColorSpace;
    const sprite=new T.Sprite(new T.SpriteMaterial({map:tex,depthWrite:false,depthTest:false}));
    sprite.position.set(shiftX+anchorX+(x-anchorX)*localScale,h*localScale,shiftZ+anchorZ+(z-anchorZ)*localScale);sprite.userData.labelKind=text.startsWith("HH-")?"house":text.startsWith("PUROK")?"zone":"other";sprite.userData.baseScale=scale;sprite.userData.shopLabel=text.startsWith("SARI-SARI");sprite.renderOrder=100; (sprite.userData.labelKind==="zone"?zoneLabels:labels).push(sprite);sprite.scale.set(12.9*scale,2.25*scale,1);scene.add(sprite);
  }
  function road(x,z,w,d){
    box(x,.02,z,w+.9,.15,d+.85,'#b5ad96');box(x,.12,z,w,.12,d,'#747c75');
  }
  function palm(x,z,h=7){
    const tilt=(rnd()-.5)*.18;
    add('pole',x,h/2,z,.46,h,.46,'#947e5b',0,0,tilt);
    for(let k=0;k<9;k++){
      const a=k*TAU/9+rnd()*.28;
      add('leaf',x-h/2*Math.sin(tilt),h-.12,z,3+rnd(),3.4,3.3,
          pick(['#548247','#507a3c','#65964e','#447b48']),0,a,(rnd()-.5)*.28);
    }
  }
  function tree(x,z,h){
    add('pole',x,h*.28,z,.5,h*.56,.5,'#765f47');
    for(let i=0;i<4;i++){
      const a=i*2.3;
      add('ball',x+Math.sin(a)*.83,h*.66+(i%2)*.6,z+Math.cos(a)*.83,3.6,h*.58,3.65,
        pick(['#719357','#627e49','#5d8e55','#829f60']));
    }
  }
  if(!compact)box(0,-1,0,470*spread,1.75,345*spread,'#9aa97c');
  for(let i=0;i<(compact?0:13);i++){
    add('ball',(-210+i*34)*spread,-8,(-116-rnd()*19)*spread,64+rnd()*25,25+rnd()*17,38+rnd()*21,
      pick(['#8d9e7d','#8eaa8a','#92a985']));
  }
  for(let i=0;i<(compact?0:85);i++){
    let x=(rnd()*245-122)*spread,z=(-60-rnd()*72)*spread;
    if(i%3===0) palm(x,z,5+rnd()*6);else tree(x,z,5+rnd()*5);
  }
  // The creek follows an irregular bank along the foreground fringe.
  function bank(x){return (compact?compactData.creekBase:53)+spread*(Math.sin(x/spread*.038)*3+Math.sin(x/spread*.083)*1.2);}
  // Flood-prone purok (residential) x-ranges — flooding only appears near puroks, not across the whole map.
  const purokXRanges=osmData.zones.map(poly=>{let mn=Infinity,mx=-Infinity;for(const [px,]of poly){mn=Math.min(mn,px);mx=Math.max(mx,px);}return [mn,mx];});
  function inPurokX(x){for(const [mn,mx]of purokXRanges)if(x>=mn&&x<=mx)return true;return false;}
  const minX=compact?coastalTerrain.x0:-225*spread,maxX=compact?coastalTerrain.x1:225*spread,dxStrip=compact?5:4*spread;
  const bed=[],water=[],farbank=[];
  for(let x=minX;x<maxX;x+=dxStrip){
    const a=bank(x),b=bank(x+dxStrip);
    function strip(arr,na,nb,fa,fb,y){
      arr.push(x,y,na,x+dxStrip,y,nb,x,y,fa,x+dxStrip,y,nb,x+dxStrip,y,fb,x,y,fa);
    }
    strip(bed,a-1,b-1,a+21,b+21,.01);strip(water,a+1,b+1,a+19,b+19,.08);
    strip(farbank,a+19,b+19,a+22,b+22,.09);
  }
  function surface(points,color){
    const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(points,3));geo.computeVertexNormals();
    const m=new T.Mesh(geo,new T.MeshStandardMaterial({color,side:T.DoubleSide,roughness:.46}));
    m.receiveShadow=true;scene.add(m);return m;
  }
  let coastalWaves=null;
  if(compact){
    // Non-casting continuous ground: removes rectangular ground/shadow artifacts.
    const coast=coastalTerrain.shore;
    const strip=(front,back,y,color,receive=true)=>{
      const a=[];for(let i=1;i<coast.length;i++){const [x,z]=coast[i-1],[xx,zz]=coast[i];const f=front(x,z),ff=front(xx,zz),b=back(x,z),bb=back(xx,zz);a.push(x,y,f,xx,y,ff,x,y,b,xx,y,ff,xx,y,bb,x,y,b);}
      const m=surface(a,color);m.castShadow=false;m.receiveShadow=receive;return m;
    };
    strip((x,z)=>z,(x,z)=>bank(x)+23,-.125,'#a0ae80');
    // A compact beach and coastal sea behind the village (separate from foreground creek).
    strip((x,z)=>z-2,(x,z)=>z+13,-.10,'#d9c69e');
    strip((x,z)=>z-7,(x,z)=>z+1,-.065,'#b4d3c3',false);
    strip((x,z)=>z-24,(x,z)=>z-7,-.065,'#76b5b1',false);
    strip((x,z)=>z-105,(x,z)=>z-24,-.065,'#488d9e',false);
    for(const [color,vertices] of coastalTerrain.patches){const m=surface(vertices,color);m.castShadow=false;m.receiveShadow=true;}
    // Thin moving wave crests parallel to the shoreline. No additional flood hazard implied.
    const vertices=new Float32Array((coast.length-1)*3*6),geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(vertices,3));
    coastalWaves=new T.LineSegments(geo,new T.LineBasicMaterial({color:0xe2eee4,transparent:true,opacity:.63,depthWrite:false}));coastalWaves.frustumCulled=false;scene.add(coastalWaves);
    coastalWaves.userData.update=t=>{let j=0;for(let band=0;band<3;band++)for(let i=1;i<coast.length;i++){const [x,z]=coast[i-1],[xx,zz]=coast[i];const offset=(v)=>3+band*7+1.7*Math.sin(v*.045+t*.28+band);const a=geo.attributes.position;a.setXYZ(j++,x,.015,z-offset(x));a.setXYZ(j++,xx,.015,zz-offset(xx));}geo.attributes.position.needsUpdate=true;};coastalWaves.userData.update(0);
  }
  surface(bed,'#ad9970');surface(water,'#609e9c');surface(farbank,'#9b9567');
  const fringe=[];
  for(let x=minX;x<=maxX;x+=dxStrip)fringe.push(x,.16,bank(x)+1.05,x,.16,bank(x)+1.05);
  const fringeGeo=new T.BufferGeometry(), frPos=new T.Float32BufferAttribute(fringe,3), index=[];
  for(let i=0;i<fringe.length/3-2;i+=2)index.push(i,i+2,i+1,i+2,i+3,i+1);
  fringeGeo.setAttribute('position',frPos);fringeGeo.setIndex(index);
  const waterMat=new T.MeshPhongMaterial({color:0x647e72,specular:0xbcd9d4,shininess:65,side:T.DoubleSide,transparent:true,opacity:.82});
  const tide={value:0};
  waterMat.onBeforeCompile=shader=>{
    shader.uniforms.rippleTime=tide;
    shader.vertexShader='varying vec2 waterXZ;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nwaterXZ=position.xz;');
    shader.fragmentShader='uniform float rippleTime; varying vec2 waterXZ;\n'+shader.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\nfloat swirl=sin(waterXZ.x*.71+waterXZ.y*.19+rippleTime);float wave=sin(waterXZ.y*5.3+swirl*2.4+sin(waterXZ.x*.42)+rippleTime*1.8);float ripple=sin(waterXZ.y*11.0-waterXZ.x*.74+rippleTime*2.1);diffuseColor.rgb*=.84+.12*wave+.08*ripple;diffuseColor.rgb+=vec3(.12,.15,.15)*smoothstep(.82,.99,wave)*smoothstep(.45,.9,ripple);');
  };
  const floodFringe=new T.Mesh(fringeGeo,waterMat);
  floodFringe.userData.moving=true;floodFringe.frustumCulled=false;scene.add(floodFringe);
  const edge=(x,s)=>bank(x)+1.05-s*spread*(59+6*Math.sin(x/spread*.045)+3*Math.cos(x/spread*.16));
  const shoreAt=x=>{const p=coastalTerrain.shore;const i=Math.max(0,Math.min(p.length-2,Math.floor((x-p[0][0])/(p[1][0]-p[0][0]))));const [a,b]=p[i],[c,d]=p[i+1];return b+(d-b)*(x-a)/(c-a);};
  if(compact)waterMat.color.setHex(0x4c94ab);
  const hazardSurface=compact?makeHazardSurface(scene,waterMat,{compact:true,bounds:[minX,Math.min(...coastalTerrain.shore.map(p=>p[1])),maxX,compactData.creekBase+15],land:(x,z)=>z>=shoreAt(x)+3&&z<=bank(x)+1,landSigned:(x,z)=>Math.min(z-shoreAt(x)-3,bank(x)+1-z),polygon:compactData.boundary,baseY:.205,depthScale:.65}):null;

  const makeLines=(count,color,opacity)=>{
    const attr=new T.Float32BufferAttribute(new Float32Array(count*6),3);
    const geo=new T.BufferGeometry();geo.setAttribute('position',attr);
    const obj=new T.LineSegments(geo,new T.LineBasicMaterial({color,transparent:true,opacity,depthWrite:false}));
    obj.frustumCulled=false;scene.add(obj);return {attr,obj};
  };
  const currents=makeLines(1250,0xc1cec0,.53),rain=makeLines(850,0xdcecf4,.65);
  const noise=n=>{const v=Math.sin(n*78.233+12.9898)*43758.5453;return v-Math.floor(v);};
  const drops=Array.from({length:850},(_,i)=>[(noise(i)*208-104)*spread,noise(i+880)*21,(noise(i+1770)*114-48)*spread]);
  const streaks=Array.from({length:1250},(_,i)=>[compact?minX+noise(i+2100)*(maxX-minX):(noise(i+2100)*228-114)*spread,noise(i+3500),noise(i+5000)]);
  function inundate(t){
    tide.value=t*.8; if(coastalWaves)coastalWaves.userData.update(t);
    const severity=floodSeverity(t);
    for(let j=0;j<frPos.count;j+=2){
      const x=frPos.getX(j);
      const bx=bank(x);
      // Only spread flood water in flood-prone purok areas (near river/coast/rain sources, within purok x-range)
      const nearPurok=inPurokX(x);
      const prone=!compact?(nearPurok&&hazardDepthAt(x,bx,t,false)>0):true;
      const s=prone?severity:0;
      const level=.19+s*.45;
      frPos.setXYZ(j,x,level,edge(x,s));
      frPos.setXYZ(j+1,x,level+.02,bank(x)+2);
    }
    frPos.needsUpdate=true;fringeGeo.computeVertexNormals();floodFringe.visible=!compact&&severity>0;if(hazardSurface)hazardSurface.update(t);
    waterMat.opacity=.55+severity*.33;
    currents.obj.visible=severity>0;
    if(severity>0)streaks.forEach(([x,f,r],i)=>{
      let lip=edge(x,severity),z=lip+f*(bank(x)+1-lip),y=.217+severity*.45;
      if(compact){z=shoreAt(x)+3+f*(bank(x)-shoreAt(x)-3);const dep=hazardDepthAt(x,z,t,true);if(dep<=0){currents.attr.setXYZ(2*i,x,-5,z);currents.attr.setXYZ(2*i+1,x,-5,z);return;}y=.218+dep*.65;}
      else{const dep=hazardDepthAt(x,bank(x),t,false);if(!inPurokX(x)||dep<=0){currents.attr.setXYZ(2*i,x,-5,z);currents.attr.setXYZ(2*i+1,x,-5,z);return;}}
      const offset=.4*Math.sin(t*2+i);
      currents.attr.setXYZ(2*i,x+offset,y,z);currents.attr.setXYZ(2*i+1,x+offset+.25+r*1.7,y+.01,z+.07);
    });
    currents.attr.needsUpdate=true;
    rain.obj.visible=t>=32;
    if(rain.obj.visible)drops.forEach(([x,h,z],i)=>{
      const y=((h-t*1.4)%21+21)%21;
      if(compact){const range=Math.min(1,3/zoomLevel);const rx=targetX+x*range,rz=targetZ+z*range;rain.attr.setXYZ(2*i,rx+y*.16,y,rz);rain.attr.setXYZ(2*i+1,rx+y*.16-.15,y-1.05,rz+.04);return;}
      rain.attr.setXYZ(2*i,x+y*.16,y,z);rain.attr.setXYZ(2*i+1,x+y*.16-.12,y-.7,z+.04);
    });
    rain.attr.needsUpdate=true;
  }
  for(let i=0;i<180;i++){
    const x=compact?minX+rnd()*(maxX-minX):(rnd()*246-123)*spread;
    box(x,.14,bank(x)+2+rnd()*16,1+rnd()*3,.014,.055,pick(['#8eb6a8','#77aba3','#78a49e']));
  }
  if(!compact){road(0,10,168,5.4);road(0,-32,169,6);
  for(let x=-81;x<83;x+=5) if(!ZONES.some(v=>Math.abs(v-x)<3)){
    box(x,.202,10,2,.016,.14,'#e1d9b6');box(x,.202,-32,2,.016,.14,'#e1d9b6');
  }
  for(const x of ZONES)road(x,4.5,3.65,79);}else{
    for(const r of compactData.roads){const w=/secondary|tertiary/.test(r.type)?3.5:/path|footway/.test(r.type)?1.1:2.5;
      for(let i=1;i<r.coords.length;i++){const [a,b]=[r.coords[i-1],r.coords[i]],dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz);if(l<.01)continue;const yaw=Math.atan2(dx,dz);box((a[0]+b[0])/2,.04,(a[1]+b[1])/2,w+.55,.16,l+.55,'#b5ad96',0,yaw);box((a[0]+b[0])/2,.13,(a[1]+b[1])/2,w,.12,l+.25,'#747c75',0,yaw);}
    }
    for(const h of compactData.homes){const [a,b]=[h.house,h.road],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);if(len>.01)box((a[0]+b[0])/2,.015,(a[1]+b[1])/2,.72,.025,len,'#c6b791',0,Math.atan2(dx,dz));const g=new T.BufferGeometry().setFromPoints([h.house,...h.routes[0]].map(([x,z])=>new T.Vector3(x,.24,z)));routesLayer.add(new T.Line(g,new T.LineBasicMaterial({color:0x147e94})));}
  }
  function building(x,z,w,d,h,wall,roof,front=1){
    const wallbottom=.52;
    box(x,.22,z,w+.65,.53,d+.65,'#999c8b');
    box(x,wallbottom+h/2,z,w,h,d,wall);
    const slope=.34, half=d/4+.23, rise=half*Math.tan(slope);
    add('gable',x,h+wallbottom-.05,z,w,.02+2*rise,d,wall);
    for(const sign of [-1,1]){
      box(x,h+wallbottom+rise-.03,z+sign*half,w+.9,.18,half*2/Math.cos(slope),roof,sign*slope);
      for(let dx=-w/2;dx<w/2+.1;dx+=.62)
        box(x+dx,h+wallbottom+rise+.07,z+sign*half,.042,.06,half*2/Math.cos(slope),roof,sign*slope);
    }
    box(x,h+wallbottom+2*rise,z,w+1,.13,.17,roof);
    const fz=z+front*(d/2+.04);
    box(x+w*.16,1.46,fz,.83,1.88,.09,'#675843');
    for(const dx of [-w*.29,w*.35]){
      box(x+dx,2.08,fz,1.16,1.02,.11,'#ceccae');
      box(x+dx,2.08,fz+front*.068,.96,.83,.08,'#537274');
      box(x+dx,2.08,fz+front*.13,.075,.84,.045,'#c8c5ad');
    }
    box(x+w*.15,.28,fz+front*.48,1.62,.24,1.15,'#b6b09c');
  }
  const walls=['#dacaa7','#d5b79a','#9db4aa','#bfb99e','#d7caae','#b5c2b4','#bea78b'];
  const roofs=['#9b5144','#8f6355','#82908d','#617d7d','#aa6b4f','#6d8281','#9a8a75'];
  for(let zone=0;zone<5;zone++){
    const x=ZONES[zone];
    for(let slot=0;slot<12;slot++){
      const side=slot%2?1:-1, z=ROWS[Math.floor(slot/2)];
      const hx=x+side*9.6,w=4.6+rnd()*1.55,d=3.9+rnd()*1.25;
      if(compact){const id=surveyData.households.findIndex(h=>h[0]===zone&&h[2]===slot);if(id<0)continue;const h=compactData.homes[id];moveTo(hx,z,...h.house,.72);}
      box(hx,.012,z,9.4,.1,8.1,pick(['#acaf83','#b9b894','#a9ad83','#a3ac7b']));
      box(x+side*4.3,.10,z,5.4,.07,.81,'#c3b99d');
      building(hx,z,w,d,2.35+rnd()*1.14,pick(walls),pick(roofs),1);
      if(slot%3===0){ // small attached veranda / sari-sari frontage
        box(hx,2.45,z+d*.5+.95,w*.67,.14,2.25,'#788b7a',.10);
        for(const a of [-1,1])box(hx+a*w*.28,1.19,z+d*.5+1.7,.12,2.3,.12,'#7d6b50');
        box(hx,.85,z+d*.5+.8,1.9,.83,.67,'#987652');
        if(slot===6 || slot===3){
          billboard('SARI-SARI STORE',hx,2.62,z+d*.5+1.7,'#a34c39',.32);
          for(let j=0;j<9;j++)box(hx-.85+j*.2,1.38,z+d*.5+.92,.13,.27,.15,pick(['#ca933d','#7eaa88','#b55542']));
        }
      }
      // Rain barrels, jalousie window slats and laundry brighten individual frontages.
      if(slot%3===1)add('pole',hx-w*.59,.65,z+d*.32,.85,1.15,.85,'#4b7d88');
      if(!compact&&slot%4===2){
        building(hx+w*.43,z-d*.46,3.3,2.8,4.3,'#b6ab8d','#556c73');
        for(const sign of [-1,1])box(hx+sign*w*.31,1.05,z+d*.6,.12,2,.12,'#826f53');
        box(hx,2.16,z+d*.6,w*.78,.12,1.5,'#9a6a47',.15);
      }
      if(slot%5===0){
        for(let j=0;j<6;j++)add('ball',hx-1.4+j*.53,.28+(j%2)*.07,z+d*.6,.69,.34,.45,'#ab986f');
      }
      const wz=z+d*.5+.18;
      for(const dx of [-w*.29,w*.35])for(let j=0;j<3;j++)box(hx+dx,1.83+j*.23,wz,.92,.06,.10,'#aab9ad');
      if(slot%4===1){
        for(const a of [-1,1])box(hx+a*2,1.05,z-3.3,.09,2.1,.09,'#796c52');
        box(hx,1.98,z-3.3,4,.045,.045,'#645e50');
        for(let j=0;j<4;j++)box(hx-1.42+j*.84,1.61,z-3.3,.6,.71,.065,pick(['#d5bc77','#9bb8b3','#c27961']));
      }
      if(slot%2===0 || rnd()>.5) palm(x+side*13.7,z+2.5,5+rnd()*3);
      else tree(x+side*13.4,z+2.5,4+rnd()*2);
      // Bamboo slat fence along the garden edge.
      for(let j=0;j<6;j++)box(hx-2+j*.79,.48,z-3.9,.10,.95,.1,'#978967');
      box(hx,.59,z-3.9,4,.1,.09,'#aa9470');
      if(compact){const id=surveyData.households.findIndex(h=>h[0]===zone&&h[2]===slot);billboard(compactData.homes[id].id,hx,7,z,'#e99455',.36);labels.at(-1).userData.houseIndex=id;clearMove();}
    }
    // Pickup waiting shed at the road junction.
    const sx=x+3.8; if(compact)moveTo(sx,13.7,...compactData.zones[zone].road,.65);
    box(sx,.27,13.7,3.5,.37,2.2,'#b7b8a6');
    for(const dx of [-1.44,1.44])for(const dz of [-.68,.68])box(sx+dx,1.47,13.7+dz,.12,2.6,.12,'#627a70');
    box(sx,2.9,13.7,3.72,.19,2.32,'#cc9b56',.1);
    box(sx,.82,14.4,2.6,.14,.53,'#8c7659');
    if(!compact)billboard('PUROK '+['1-A','1-B','2','3','4'][zone],sx,9,13.7,'#325d50',.95);clearMove();
  }
  // Only the 20 survey dwellings are rendered in compact mode.
  for(let k=0;k<(compact?4:3);k++){
    const x=SHELTERS[k%3],z=-42;if(compact)moveTo(x,z,...compactData.shelters[k],.72);
    box(x,.22,z,19,.65,13,'#c4c1aa');
    building(x,z,k?14:12,7,4,k?'#ddd3af':'#d2d7c0',k?'#93584a':'#4c7975');
    // Wide covered walkway and broad entry steps.
    box(x,3.55,-36.8,13,.23,2.6,'#7e9c91',.06);
    for(let dx=-6;dx<=6;dx+=3)box(x+dx,1.76,-36,.2,3.4,.2,'#ded6bf');
    for(let j=0;j<3;j++)box(x,.15+j*.09,-34.6-j*.34,6,.25+j*.12,.54,'#bdbeac');
    if(k){
      building(x+12,z-3,8,5,3,'#eddab2','#a15e4e');
      for(let j=-5;j<=5;j+=2)box(x+j,2.3,z+3.6,1.2,1.15,.14,'#40797c');
      add('pole',x-8,3.1,z+3,.12,6.2,.12,'#999f9b');
      box(x-7.42,5.6,z+3,1.1,.38,.035,'#365895');box(x-7.42,5.23,z+3,1.1,.37,.035,'#ae4040');
    }
    billboard(['EVACUATION CENTER','SCHOOL 1','SCHOOL 2','EXTERNAL (ASSUMED)'][k],x,8.7,z,'#2368ad',1.09);labels.at(-1).userData.shelterIndex=k;clearMove();
  }
  if(compact)for(const [kind,x,z] of compactData.fillers){
    if(kind==='house'){tree(x,z,4.5+rnd()*2);}
    else if(kind==='shed'){box(x,.08,z,4,.16,3,'#c8c2ac');for(const a of [-1,1])for(const b of [-1,1])box(x+a*1.6,1.15,z+b*1.1,.15,2.3,.15,'#88795d');box(x,2.4,z,4.2,.19,3.2,'#a38b61',.07);}
    else if(kind==='field'){box(x,.02,z,13,.08,13,'#a3b26e');for(let k=-5;k<=5;k+=2)box(x+k,.11,z,.62,.16,12,'#718f48');}
    else if(kind==='palm')palm(x,z,5.5+rnd()*3);
    else if(kind==='tree')tree(x,z,4.5+rnd()*2);
    else for(let k=0;k<3;k++)add('ball',x+k*.7-.7,.6,z,1.35,1.15,1.25,'#688e4e');
  }
  // Utility lines follow the roadside. Fine wires use line segments rather than thick rods.
  const wires=[];
  for(let x=-84;!compact&&x<=84;x+=14){
    add('pole',x,2.9,6.35,.26,5.8,.26,'#877b62');
    box(x,5.63,6.35,.2,.17,1.6,'#645e4d');
    if(x<84)for(const dz of [-.58,.58])for(let p=0;p<5;p++){
      const y=v=>5.78-.46*Math.sin(Math.PI*v);
      wires.push(x+14*p/5,y(p/5),6.35+dz,x+14*(p+1)/5,y((p+1)/5),6.35+dz);
    }
  }
  if(compact){
    const priorSeed=seed;
    const colors=['#597a43','#829b46','#a4ae59','#b8a35d','#8d7850','#7b614c','#668d64'];
    const blooms=['#d99a46','#cf797e','#c5a0d0','#f0d58a','#c36d58','#eee2c4'];
    for(const [kind,x,z] of landscapeData.plants){
      if(kind==='palm'){palm(x,z,5+rnd()*5);continue;}
      if(kind==='tree'){
        const h=4+rnd()*5,base=pick(colors);add('pole',x,h*.30,z,.42,h*.6,.42,'#806951');
        for(let j=0;j<4;j++){const a=j*2.4;add('ball',x+Math.sin(a)*.85,h*.68+(j%2)*.55,z+Math.cos(a)*.85,3+rnd()*.9,h*.58,3+rnd()*.7,base);}continue;
      }
      const base=pick(colors),bloom=pick(blooms);
      for(let j=0;j<5;j++){const a=j*2.4,r=.35+j*.27,xx=x+Math.cos(a)*r,zz=z+Math.sin(a)*r;add('ball',xx,.46,zz,1.18,.85,1.05,base);if(kind==='flower')for(let k=0;k<3;k++){const b=k*2.1;add('ball',xx+Math.cos(b)*.25,.89,zz+Math.sin(b)*.25,.34,.26,.34,bloom);}}
    }
    for(const [x,z,yaw] of landscapeData.poles){add('pole',x,2.9,z,.26,5.8,.26,'#877b62');box(x,5.63,z,1.6,.17,.2,'#645e4d',0,yaw);for(const a of [-.58,.58]){const xx=x+a*Math.cos(yaw),zz=z-a*Math.sin(yaw);add('pole',xx,5.78,zz,.15,.23,.15,'#d4d7ce');}}
    for(const [a,b] of landscapeData.wires)for(const side of [-.58,.58])for(let j=0;j<8;j++){const point=t=>[a[0]+(b[0]-a[0])*t+side*((1-t)*Math.cos(a[2])+t*Math.cos(b[2])),5.89-.48*Math.sin(Math.PI*t),a[1]+(b[1]-a[1])*t-side*((1-t)*Math.sin(a[2])+t*Math.sin(b[2]))];wires.push(...point(j/8),...point((j+1)/8));}
    seed=priorSeed;
  }
  const wireGeo=new T.BufferGeometry();wireGeo.setAttribute('position',new T.Float32BufferAttribute(wires,3));
  scene.add(new T.LineSegments(wireGeo,new T.LineBasicMaterial({color:0x666858,transparent:true,opacity:.6})));
  staticBatch.flush();
  function localShape(x,z,yaw,scale=1){
    if(compact)scale*=.72;const c=Math.cos(yaw),s=Math.sin(yaw);
    return (type,u,y,v,w,h,d,paint,rx=0,rz=0)=>{
      dynamic.add(type,x+(u*c+v*s)*scale,y*scale,z+(-u*s+v*c)*scale,
        w*scale,h*scale,d*scale,paint,rx,yaw,rz);
    };
  }
  function vehicle(x,z,angle,kind,loaded=false){
    const part=localShape(x,z,angle), truck=kind==='truck', personal=kind==='private';
    const w=personal?1.02:truck?1.79:1.53, l=personal?2.12:truck?4.95:3.67;
    const body=truck?'#c78839':personal?'#527c82':'#e7e0c9';
    const cube=(...args)=>part('box',...args);
    for(const side of [-1,1])for(const axle of [-1,1]){
      part('wheel',side*w*.49,.50,axle*l*.31,.74,.24,.74,'#3d413d',0,Math.PI/2);
      part('wheel',side*w*.55,.50,axle*l*.31,.31,.10,.31,'#a2a497',0,Math.PI/2);
    }
    cube(0,.72,0,w,.40,l,'#525a54');
    if(truck){
      cube(0,1.14,l*.32,w,.68,1.31,body);
      cube(0,1.77,l*.32,w*.92,.65,1.12,'#4b696a');
      cube(0,2.12,l*.32,w*1.01,.17,1.32,body);
      for(const side of [-1,1]){
        cube(side*w*.47,1.38,-.72,.09,.52,2.88,body);
        for(const p of [-1.8,-.7,.35])cube(side*w*.46,1.94,p,.08,1.16,.09,'#766957');
      }
      cube(0,1.32,-2.17,w,.62,.10,body);
      if(loaded)for(let k=0;k<4;k++)
        part('ball',(k%2-.5)*.84,1.63,-.35-Math.floor(k/2)*.85,.42,.46,.42,'#b88761');
      cube(0,2.48,-.74,w*1.03,.2,3.05,'#8b937c');
    }else{
      cube(0,1.00,0,w,.63,l,body);
      cube(0,1.53,-.06,w*.94,.53,l*.88,'#4c6869');
      cube(0,1.84,-.06,w*.99,.16,l*.90,body);
      for(const side of [-1,1])for(const dz of [-.8,-.1,.56])
        cube(side*w*.473,1.55,dz,.065,.5,.10,body);
      if(!personal)for(const side of [-1,1])
        cube(side*w*.504,1.03,0,.033,.12,l*.91,'#698d80');
    }
    for(const side of [-1,1])cube(side*w*.31,.91,l*.50,.24,.13,.045,'#ffedb0');
  }
  const shirts=['#bc644b','#517e8c','#b38a41','#647052','#936f83','#9eac99','#3f7067'];
  const skin=['#a36e4e','#c18e66','#cc9f79','#996345'];
  function person(x,z,angle,i,walking,t,scale,vulnerable=false){
    const pose=walking?Math.sin(t*7+i):0, part=localShape(x,z,angle,scale);
    const severity=floodSeverity(t);
    if(severity && (compact?hazardDepthAt(x,z,t,true)>0:z>edge(x,severity))){
      const width=.48+.55*((t*.75+i*.17)%1);
      dynamic.add('ring',x,compact?.22+hazardDepthAt(x,z,t,true)*.65:.22+severity*.45,z,width,1,width*.78,'#adb8a9');
    }
    const shirt=vulnerable?'#e32482':shirts[i%shirts.length], tone=skin[i%4], pants=i%3?'#394653':'#74674e';
    for(const side of [-1,1]){
      const stride=side*pose;
      part('ball',side*.115,.69,stride*.08,.23,.48,.24,pants,stride*.4);
      part('pole',side*.118,.34,stride*.20,.14,.40,.15,i%4?pants:tone,stride*.23);
      part('ball',side*.118,.115,.055+stride*.24,.18,.14,.32,'#383a39');
      part('ball',side*.255,1.22,-stride*.035,.21,.30,.23,shirt,-stride*.32);
      part('pole',side*.285,1.00,-stride*.093,.13,.26,.14,tone,-stride*.45);
      part('ball',side*.29,.86,-stride*.14+.04,.14,.15,.15,tone);
    }
    part('ball',0,1.1,0,.54,.65,.35,shirt);
    part('pole',0,1.445,0,.135,.18,.14,tone);
    part('ball',0,1.62,.006,.32,.41,.31,tone);
    part('ball',0,1.75,-.024,.33,.21,.32,'#36312d');
    part('ball',0,1.60,.156,.075,.08,.07,tone);
    if(i%3===0)part('ball',0,1.57,-.13,.28,.32,.21,'#36312d');
    if(i%4===0){
      part('ball',0,1.15,-.20,.36,.46,.21,'#ae7845');
      for(const side of [-1,1])part('box',side*.16,1.20,.145,.055,.37,.05,'#796046');
    }
    if(i%7===0){
      part('pole',.29,1.54,.1,.025,1.26,.025,'#5e5650');
      part('ball',.29,2.16,.1,1.22,.37,1.22,i%2?'#bd683e':'#4c8190');
    }
  }
  if(compact){const [x,z]=compactData.shelters[0],[xx,zz]=compactData.shelters[3];const g=new T.BufferGeometry().setFromPoints([new T.Vector3(x,.25,z),new T.Vector3(xx,.25,zz)]);const link=new T.Line(g,new T.LineDashedMaterial({color:0xc02670,dashSize:3,gapSize:2}));link.computeLineDistances();scene.add(link);}
  const canvas=renderer.domElement;
  let azimuth=.43, elevation=.76, zoomLevel=1, targetX=compact?(minX+maxX)/2:0,targetZ=compact?-100*compactDisplayScale:3, cachedRun=null, visible=[],tripsById=[];
  function resize(){
    const w=Math.max(1,container.clientWidth),h=Math.max(1,container.clientHeight), aspect=w/h;
    renderer.setSize(w,h,false);
    const span=(compact?Math.max(102,112/aspect)*spread:Math.max(46,87/aspect))/zoomLevel;
    camera.left=-span*aspect;camera.right=span*aspect;camera.top=span;camera.bottom=-span;
    camera.position.set(targetX+Math.sin(azimuth)*Math.cos(elevation)*240*spread,
       Math.sin(elevation)*240*spread,targetZ+Math.cos(azimuth)*Math.cos(elevation)*240*spread);
    camera.lookAt(targetX,0,targetZ);camera.updateProjectionMatrix();if(compact){for(const l of [...labels,...zoneLabels]){const kind=l.userData.labelKind;if(kind==="other"&&l.userData.shopLabel)l.visible=zoomLevel>8;const px=kind==="house"?(zoomLevel<4?58:67):kind==="zone"?125:100;const width=px*2*span/h;l.scale.set(width,width*(kind==="house"?.30:.22),1);}layoutMapLabels(scene,camera,container,[...labels,...zoneLabels]);}renderer.render(scene,camera);
  }
  const zoom=f=>{zoomLevel=clamp(zoomLevel*f,.64,compact?123:14);resize();};
  function reset(){azimuth=.43;elevation=.76;zoomLevel=1;targetX=compact?(minX+maxX)/2:0;targetZ=compact?-100*compactDisplayScale:3*spread;resize();}
  function street(){azimuth=.06;elevation=.48;zoomLevel=compact?45.9:8.4;[targetX,targetZ]=compact?compactData.homes[0].house:[1,11];resize();}
  const pointers=new Map();
  canvas.oncontextmenu=e=>e.preventDefault();
  canvas.onpointerdown=e=>{
    pointers.set(e.pointerId,[e.clientX,e.clientY]);canvas.setPointerCapture(e.pointerId);canvas.style.cursor='grabbing';
  };
  canvas.onpointermove=e=>{
    const old=pointers.get(e.pointerId);if(!old)return;
    const other=[...pointers.entries()].find(([id])=>id!==e.pointerId)?.[1];
    const dx=e.clientX-old[0],dy=e.clientY-old[1];
    pointers.set(e.pointerId,[e.clientX,e.clientY]);
    if(other){
      const a=Math.hypot(old[0]-other[0],old[1]-other[1]),b=Math.hypot(e.clientX-other[0],e.clientY-other[1]);
      if(a>4) zoom(b/a);
    }else if(e.shiftKey||e.buttons===2){
      const k=2.2*(camera.top-camera.bottom)/Math.max(container.clientHeight,1);
      targetX-=k*(dx*Math.cos(azimuth)+dy*Math.sin(azimuth));
      targetZ+=k*(dx*Math.sin(azimuth)-dy*Math.cos(azimuth));resize();
    }else{
      azimuth-=dx*.007;elevation=clamp(elevation+dy*.006,.17,1.51);resize();
    }
  };
  canvas.onpointerup=canvas.onpointercancel=e=>{pointers.delete(e.pointerId);if(!pointers.size)canvas.style.cursor='grab';};
  canvas.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(-clamp(e.deltaY,-160,160)*.0021));},{passive:false});
  canvas.onkeydown=e=>{
    if(!['+','=','-','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home'].includes(e.key))return;
    e.preventDefault(); const d=15/zoomLevel;
    if(e.key==='Home')reset();
    else if(e.key==='+'||e.key==='=')zoom(1.2);else if(e.key==='-')zoom(1/1.2);
    else{targetX+=(e.key==='ArrowRight'?d:e.key==='ArrowLeft'?-d:0);targetZ+=(e.key==='ArrowDown'?d:e.key==='ArrowUp'?-d:0);resize();}
  };
  const observer=new ResizeObserver(resize);observer.observe(container);resize();
  function fleetRoute(trip,t){
    const [vehicleId,zone,origin,dest,start,arrived,left,docked,end]=trip;
    if(compact){const h=compactData.zones[zone],out=[...h.routes[origin]].reverse(),back=h.routes[dest];if(t<arrived)return along(out,phase(t,start,arrived));if(t<left)return [...h.road,0];if(t<docked)return along(back,phase(t,left,docked));return [...compactData.shelters[dest],0];}
    const x=ZONES[zone], sx=SHELTERS[origin],dx=SHELTERS[dest];
    const offset=(vehicleId%3-1)*.65;
    const pickup=[x+offset,10+offset];
    const outbound=[[sx,-32],[x+offset,-32],pickup];
    const inbound=[pickup,[x+offset,-32],[dx,-32]];
    if(t<arrived)return along(outbound,phase(t,start,arrived));
    if(t<left)return [...pickup,0];
    if(t<docked)return along(inbound,phase(t,left,docked));
    return [dx,-32,dx>0?Math.PI/2:-Math.PI/2];
  }
  function update(run,time,households){
    if(!run||!households)return;
    if(compact&&data.snapshot){for(const l of labels){const d=l.userData.shelterIndex,i=l.userData.houseIndex;if(d!==undefined)revisionLabel(l,shelterMapText(d,data.snapshot,data.caps),shelterStatus(d,data.snapshot,data.caps)==='FULL'?'#a23736':'#2368ad');if(i!==undefined)revisionLabel(l,`${compactData.homes[i].id} · ${households[i][1]}p${run.vcounts[i]?' · V'+run.vcounts[i]:''}`,run.vcounts[i]?'#a92f69':'#b16a33');}}
    if(run!==cachedRun){
      cachedRun=run;tripsById=Array.from({length:run.trucks+run.vans},()=>[]);
      for(const trip of run.trips) tripsById[trip[0]].push(trip);
      // Stratify actors by time within each represented home. Population statistics still use every household.
      const groups=new Map();
      households.forEach(([zone,size,slot],i)=>{
        const k=zone+'-'+slot;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(i);
      });
      visible=[];
      for(const group of groups.values()){
        group.sort((a,b)=>run.events[a][0]-run.events[b][0]);
        for(const i of new Set([.12,.44,.78].map(p=>group[Math.min(group.length-1,Math.floor(group.length*p))]))) visible.push(i);
      }
    }
    for(let vid=0;vid<tripsById.length;vid++){
      const list=tripsById[vid];
      const idx=list.findIndex(trip=>time>=trip[4] && time<trip[8]);
      let x,z,yaw,onboard=false;
      if(idx>=0){
        const trip=list[idx];[x,z,yaw]=fleetRoute(trip,time);onboard=time>=trip[6] && time<trip[7];
      }else{
        let prev=null;for(const trip of list){if(trip[8]<=time) prev=trip;else break;}
        const dest=prev?prev[3]:(list[0]?.[2]??vid%3);
        if(compact){[x,z]=compactData.shelters[dest];x+=(vid%5-2)*1.8;z+=5+Math.floor(vid/5)*2;}else{x=SHELTERS[dest]+(vid%5-2)*2.2;z=-27+Math.floor(vid/5)*2;}yaw=Math.PI;
      }
      vehicle(x,z,yaw,vid<run.trucks?'truck':'van',onboard);
    }
    visible.forEach((id,i)=>{
      const [zone,size,slot]=households[id],[start,ready,board,safe,dest,vid,mode]=run.events[id];
      if(compact){const h=compactData.homes[id],pickup=compactData.zones[zone],route=[h.house,h.road,...h.routes[dest].slice(1)];let pos,walk=false;
        if(time>=safe)return;
        if(time<start){pos=[h.house[0],h.house[1]+2,0];}
        else if(vid>=0){if(time>=board)return;const a=h.routes[0],b=pickup.routes[0];let i=a.length-1,j=b.length-1;while(i>0&&j>0&&Math.hypot(a[i-1][0]-b[j-1][0],a[i-1][1]-b[j-1][1])<.001){i--;j--;}const path=[h.house,...a.slice(0,i+1),...b.slice(0,j).reverse()];pos=along(path,phase(time,start,ready));walk=time<ready;}
        else {pos=along(route,phase(time,start,safe));walk=true;if(mode!=='walk'){vehicle(...pos,'private');dynamic.add('ball',pos[0],2.7,pos[1],.48+.09*size,.48+.09*size,.48+.09*size,run.vcounts[id]?'#e32482':'#267e93');return;}}
        for(let j=0;j<size;j++)person(pos[0]+(j%4)*.58,pos[1]+Math.floor(j/4)*.60,pos[2],id+j,walk,time,j?.81:1,j<run.vcounts[id]);return;
      }
      if(time>=safe){
        if(time<safe+3){
          const f=phase(time,safe,safe+3);
          person(SHELTERS[dest]+(i%5-2)*.45,-32-4*f,Math.PI,id,true,time,1);
        }
        return;
      }
      const [hx,hz]=door(zone,slot), x=ZONES[zone], sx=SHELTERS[dest],side=slot%2?1:-1;
      const lateral=side*(1.15+(i%3)*.25);
      let pos,moving=false;
      if(time<start){
        if(i%3!==0)return;
        pos=[hx,hz,side*Math.PI/2];
      }else if(vid>=0){
        if(time>=board)return;
        moving=time<ready;
        pos=along([[hx,hz],[x+lateral,hz],[x+lateral,10]],phase(time,start,ready));
        if(!moving){pos[0]+=(i%4-1.5)*.56;pos[1]+=(i%9)*.54;}
      }else{
        moving=true;
        pos=along([[hx,hz],[x+lateral,hz],[x+lateral,-32],[sx,-32],[sx,-35]],phase(time,start,safe));
      }
      const [px,pz,yaw]=pos;
      if(vid<0 && time>=start && mode!=='walk'){
        vehicle(px,pz,yaw,'private');return;
      }
      for(let j=0;j<Math.min(size,2);j++)person(px+j*.58,pz+j*.29,yaw,id+j,moving,time,j?.81:1);
    });
    inundate(time); dynamic.flush(); renderer.render(scene,camera);
  }
  return {update,reset,zoom,street,external(){[targetX,targetZ]=compactData.shelters[3];zoomLevel=12;resize();},homeFlooded(i,t,hh){if(compact)return hazardHomeDepth(i,t)>0;const severity=floodSeverity(t);if(severity<=0)return false;const [x,z]=compact?compactData.homes[i].house:door(hh[i][0],hh[i][2]);return z>=edge(x,severity)&&z<=bank(x)+2;},focus(i){if(compact){[targetX,targetZ]=compactData.homes[i].house;zoomLevel=61.2;resize();}},toggle(k,on){if(k==='hazard')hazardSurface?.toggle(on);if(k==='labels')labels.forEach(l=>{if(l.userData.labelKind==='house')l.visible=on;});if(k==='purokLabels')zoneLabels.forEach(l=>l.visible=on);if(k==='zones')zonesLayer.visible=on;renderer.cameraKey='';if(k==='routes')routesLayer.visible=on;resize();},dispose(){observer.disconnect();renderer.dispose?.();renderer.domElement.remove();}};
}
