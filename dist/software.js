const T = three;

// A CPU triangle renderer for the same scene graph that WebGL draws. Cache the
// stationary buildings and their depth buffer until the camera moves.
class SoftwareRenderer {
  constructor() {
    this.domElement=document.createElement('canvas');
    this.ctx=this.domElement.getContext('2d',{alpha:false});
    if(!this.ctx)throw Error('Canvas unavailable');
    this.shadowMap={};
    this.cameraKey='';
    this.matrix=new T.Matrix4(); this.instance=new T.Matrix4(); this.color=new T.Color();
    this.pv=new T.Matrix4();this.clip=new T.Matrix4();
    this.palette=new Map();
  }
  setClearColor(){}
  setPixelRatio(){}
  setSize(w,h){
    const scale=Math.min(1,920/w,620/h);
    w=Math.max(1,Math.round(w*scale));h=Math.max(1,Math.round(h*scale));
    if(w===this.domElement.width && h===this.domElement.height && this.img)return;
    this.domElement.width=w;this.domElement.height=h;
    this.img=this.ctx.createImageData(w,h);this.pixels=new Uint32Array(this.img.data.buffer);
    this.depth=new Float32Array(w*h);this.cameraKey='';
  }
  drawMesh(mesh,camera) {
    const pos=mesh.geometry.attributes.position;
    const indices=mesh.geometry.index?.array;
    const m=mesh.material, opacity=m.opacity??1;
    const w=this.img.width,h=this.img.height;
    const pts=new Float32Array(pos.count*3);
    const count=mesh.isInstancedMesh?mesh.count:1;
    const sphere=mesh.geometry.boundingSphere;
    for(let item=0;item<count;item++){
      this.matrix.copy(mesh.matrixWorld);
      if(mesh.isInstancedMesh){mesh.getMatrixAt(item,this.instance);this.matrix.multiply(this.instance);}
      this.clip.multiplyMatrices(this.pv,this.matrix);
      const e=this.clip.elements;
      if(sphere){
        const {x,y,z}=sphere.center;
        const margin=this.matrix.getMaxScaleOnAxis()*sphere.radius;
        if(Math.abs(e[0]*x+e[4]*y+e[8]*z+e[12])>1+2*margin/(camera.right-camera.left) ||
           Math.abs(e[1]*x+e[5]*y+e[9]*z+e[13])>1+2*margin/(camera.top-camera.bottom))continue;
      }
      for(let i=0;i<pos.count;i++){
        const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i),j=i*3;
        pts[j]=(1+e[0]*x+e[4]*y+e[8]*z+e[12])*w/2;
        pts[j+1]=(1-e[1]*x-e[5]*y-e[9]*z-e[13])*h/2;
        pts[j+2]=e[2]*x+e[6]*y+e[10]*z+e[14];
      }
      this.color.copy(m.color);
      if(mesh.instanceColor)mesh.getColorAt(item,this.color);
      const base=this.color.getHex(), n=Math.min(indices?.length??pos.count,mesh.geometry.drawRange.count);
      for(let k=0;k<n;k+=3){
        const a=(indices?indices[k]:k)*3,b=(indices?indices[k+1]:k+1)*3,c=(indices?indices[k+2]:k+2)*3;
        const x=pts[a],y=pts[a+1],dx=pts[b]-x,dy=pts[b+1]-y,ex=pts[c]-x,ey=pts[c+1]-y;
        const det=dx*ey-dy*ex;
        if(Math.abs(det)<.035 || (m.side===T.FrontSide && det>=0))continue;
        const left=Math.max(0,Math.floor(Math.min(x,x+dx,x+ex))),right=Math.min(w-1,Math.ceil(Math.max(x,x+dx,x+ex)));
        const top=Math.max(0,Math.floor(Math.min(y,y+dy,y+ey))),bottom=Math.min(h-1,Math.ceil(Math.max(y,y+dy,y+ey)));
        if(left>right||top>bottom)continue;
        const dz=pts[b+2]-pts[a+2],ez=pts[c+2]-pts[a+2];
        const zx=(dz*ey-ez*dy)/det,zy=(ez*dx-dz*ex)/det;
        const nx=zx*(camera.far-camera.near)*w/(camera.right-camera.left)/2;
        const ny=zy*(camera.far-camera.near)*h/(camera.top-camera.bottom)/2;
        const shade=m.isMeshBasicMaterial?1:Math.min(1.19,.74+.43*(.78-.38*nx-.62*ny)/Math.hypot(nx,ny,1));
        const red=Math.min(255,Math.round((base>>16)*shade)),green=Math.min(255,Math.round((base>>8&255)*shade)),blue=Math.min(255,Math.round((base&255)*shade));
        const value=0xff000000|(blue<<16)|(green<<8)|red;
        for(let row=top;row<=bottom;row++){
          const sy=row+.5-y;
          let u=((left+.5-x)*ey-sy*ex)/det,v=(sy*dx-(left+.5-x)*dy)/det;
          for(let col=left;col<=right;col++,u+=ey/det,v-=dy/det){
            if(u<0||v<0||u+v>1)continue;
            const at=row*w+col,depth=pts[a+2]+u*dz+v*ez;
            if(depth>=this.depth[at])continue;
            if(opacity>=.99)this.pixels[at]=value;
            else {
              const old=this.pixels[at], inv=1-opacity;
              this.pixels[at]=0xff000000|((blue*opacity+(old>>16&255)*inv)<<16)|((green*opacity+(old>>8&255)*inv)<<8)|(red*opacity+(old&255)*inv);
            }
            if(m.depthWrite)this.depth[at]=depth;
          }
        }
      }
    }
  }
  render(scene,camera){
    if(!this.img)return;
    scene.updateMatrixWorld();camera.updateMatrixWorld();
    this.pv.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    const key=this.pv.elements.join(',');
    if(key!==this.cameraKey){
      this.pixels.fill(0xffc1bcad);this.depth.fill(Infinity);
      scene.traverseVisible(o=>{if(o.isMesh && o.visible && !o.userData.moving)this.drawMesh(o,camera);});
      this.back=this.pixels.slice();this.zBack=this.depth.slice();this.cameraKey=key;
    }else{this.pixels.set(this.back);this.depth.set(this.zBack);}
    scene.traverseVisible(o=>{if(o.isMesh && o.visible && o.userData.moving)this.drawMesh(o,camera);});
    this.ctx.putImageData(this.img,0,0);
    const w=this.img.width,h=this.img.height;
    const project=(x,y,z)=>new T.Vector3(x,y,z).applyMatrix4(this.pv);
    const overlays=[];scene.traverseVisible(o=>{if(o.isSprite||o.isLineSegments||o.isLine)overlays.push(o);});overlays.sort((a,b)=>(a.isSprite?1:0)-(b.isSprite?1:0));
    for(const o of overlays){
      if(o.isSprite){
        const p=project(o.position.x,o.position.y,o.position.z);
        const tw=o.scale.x*w/(camera.right-camera.left),th=o.scale.y*h/(camera.top-camera.bottom);
        this.ctx.drawImage(o.material.map.image,(1+p.x)*w/2-tw/2,(1-p.y)*h/2-th/2,tw,th);
      }else if(o.isLineSegments||o.isLine){
        const pts=o.geometry.attributes.position;this.ctx.beginPath();
        for(let i=0;i<pts.count;i++){
          const p=project(pts.getX(i),pts.getY(i),pts.getZ(i));
          this.ctx[(o.isLineSegments?i%2:i>0)?'lineTo':'moveTo']((1+p.x)*w/2,(1-p.y)*h/2);
        }
        this.ctx.strokeStyle='#'+o.material.color.getHexString();this.ctx.globalAlpha=o.material.opacity;
        this.ctx.lineWidth=o.material.color.getHex()===0xffffff?1.5:.7;this.ctx.stroke();this.ctx.globalAlpha=1;
      }
    }
  }
}
