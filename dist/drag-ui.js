(()=>{
const sceneEl=document.getElementById('scene'), monitor=document.getElementById('liveMonitor'), body=document.getElementById('monitorBody');
const cards=[...body.querySelectorAll('.monitorCard')];
// Keep the original monitor toggle and update targets intact.
const toggle=document.getElementById('monitorToggle');
const grip=document.createElement('div');grip.className='dragGrip';grip.textContent='⠿ Move monitor';monitor.prepend(grip);
const draggable=[];let z=10;
function bind(panel,handle,base=sceneEl){
 handle.classList.add('dragHandle');handle.title='Drag to move this panel';let start=null;
 handle.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();e.stopPropagation();const r=panel.getBoundingClientRect(),b=base.getBoundingClientRect();start={x:e.clientX,y:e.clientY,l:r.left-b.left,t:r.top-b.top};panel.style.zIndex=++z;handle.setPointerCapture(e.pointerId);});
 handle.addEventListener('pointermove',e=>{if(!start)return;const w=base.clientWidth,h=base.clientHeight;Object.assign(panel.style,{position:'absolute',left:Math.max(0,Math.min(w-panel.offsetWidth,start.l+e.clientX-start.x))+'px',top:Math.max(0,Math.min(h-panel.offsetHeight,start.t+e.clientY-start.y))+'px',right:'auto',bottom:'auto',margin:'0'});});
 handle.addEventListener('pointerup',()=>start=null);handle.addEventListener('pointercancel',()=>start=null);draggable.push(panel);
}
bind(monitor,grip);for(const panel of [document.getElementById('purokLegend'),sceneEl.querySelector('.camera'),document.getElementById('geocontrols')]){if(!panel)continue;const h=document.createElement('span');h.className='dragGrip';h.textContent='⠿';h.setAttribute('aria-label','Move controls');panel.prepend(h);bind(panel,h);}
const reset=document.createElement('button');reset.type='button';reset.textContent='Reset panels';reset.onclick=()=>{for(const el of draggable)el.removeAttribute('style');if(body.hidden)toggle.click();};sceneEl.querySelector('.camera').append(reset);
new ResizeObserver(()=>{for(const el of draggable){if(el.hidden||!el.style.left||el.parentElement===body)continue;el.style.left=Math.max(0,Math.min(sceneEl.clientWidth-el.offsetWidth,parseFloat(el.style.left)))+'px';el.style.top=Math.max(0,Math.min(sceneEl.clientHeight-el.offsetHeight,parseFloat(el.style.top)))+'px';}}).observe(sceneEl);
})();
