// Offline visual ambience and procedural audio; never changes simulation events.
const weatherEffects=(()=>{
 const cv=document.getElementById('rainOverlay'),ctx=cv.getContext('2d'),button=document.getElementById('sound');
 const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
 let audio=null,master=null,rainGain=null,waterGain=null,windGain=null,enabled=false,phase=0,last=0,active=false,previousTime=0,nextStrike=9,strikeAt=-99,thunderAt=-99,thunderPlayed=true;
 const drops=Array.from({length:380},()=>[Math.random(),Math.random(),.5+Math.random()]);
 const gusts=Array.from({length:22},()=>[Math.random(),Math.random(),.6+Math.random()]);
 function initAudio(){
  const AC=window.AudioContext||window.webkitAudioContext;if(!AC)throw Error('Audio unavailable');
  audio=new AC();master=audio.createGain();master.gain.value=.45;master.connect(audio.destination);
  const buffer=audio.createBuffer(1,audio.sampleRate*4,audio.sampleRate),a=buffer.getChannelData(0);for(let i=0;i<a.length;i++)a[i]=Math.random()*2-1;
  function layer(type,freq){const src=audio.createBufferSource(),filter=audio.createBiquadFilter(),gain=audio.createGain();src.buffer=buffer;src.loop=true;filter.type=type;filter.frequency.value=freq;gain.gain.value=0;src.connect(filter);filter.connect(gain);gain.connect(master);src.start();return gain;}
  rainGain=layer('highpass',1700);waterGain=layer('lowpass',480);windGain=layer('bandpass',330);
 }
 function thunder(strength){
  if(!audio||!enabled)return;
  const at=audio.currentTime,duration=4.2,buffer=audio.createBuffer(1,Math.ceil(audio.sampleRate*duration),audio.sampleRate),a=buffer.getChannelData(0);let low=0;
  for(let i=0;i<a.length;i++){const t=i/audio.sampleRate;low=.94*low+.06*(Math.random()*2-1);a[i]=low*(Math.exp(-t*.95)+.45*Math.exp(-Math.abs(t-.7)*5))+.07*(Math.random()*2-1)*Math.exp(-t*9);}
  const src=audio.createBufferSource(),filter=audio.createBiquadFilter(),gain=audio.createGain();src.buffer=buffer;filter.type='lowpass';filter.frequency.value=420;gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(.65*strength,at+.14);gain.gain.exponentialRampToValueAtTime(.001,at+duration);src.connect(filter);filter.connect(gain);gain.connect(master);src.start();src.stop(at+duration);src.onended=()=>{src.disconnect();filter.disconnect();gain.disconnect();};
 }
 button.onclick=async()=>{try{if(!audio)initAudio();enabled=!enabled;if(enabled)await audio.resume();master.gain.cancelScheduledValues(audio.currentTime);master.gain.setTargetAtTime(enabled?.45:0,audio.currentTime,.03);button.textContent=enabled?'Sound on':'Sound off';button.setAttribute('aria-pressed',String(enabled));}catch(e){enabled=false;button.textContent='Sound unavailable';button.setAttribute('aria-pressed','false');}};
 function update(t,playing,now){
  const raining=t>=32&&selectedPeakDepth>0,flood=floodSeverity(t),dt=last?Math.max(0,Math.min(.08,(now-last)/1000)):0;last=now;
  if(t<previousTime-.5||!raining){phase=0;nextStrike=9;strikeAt=-99;thunderPlayed=true;}previousTime=t;
  if(playing&&raining)phase+=dt;
  const strength=.35+.65*Math.min(1,selectedPeakDepth/1.75),gust=(.5+.5*Math.sin(phase*.83+Math.sin(phase*.29)))*strength;
  if(playing&&raining&&phase>=nextStrike){strikeAt=phase;thunderAt=phase+.9+Math.random()*1.1;thunderPlayed=false;nextStrike=phase+14+Math.random()*14;}
  if(playing&&raining&&!thunderPlayed&&phase>=thunderAt){thunderPlayed=true;thunder(strength);}
  if(raining){const w=cv.clientWidth||cv.parentElement.clientWidth,h=cv.clientHeight||cv.parentElement.clientHeight;cv.style.display='block';if(cv.width!==w||cv.height!==h){cv.width=w;cv.height=h;}
   ctx.clearRect(0,0,w,h);ctx.strokeStyle='rgba(225,240,250,.56)';ctx.lineWidth=1.15;ctx.beginPath();for(const [x,y,v] of drops){const yy=((y+phase*v*.8)%1)*h,xx=((x+phase*v*.08)%1)*w;ctx.moveTo(xx,yy);ctx.lineTo(xx-(4+gust*12)*v,yy+15*v);}ctx.stroke();
   if(!reduced.matches){ctx.strokeStyle=`rgba(235,248,249,${.07+gust*.12})`;ctx.lineWidth=1.3;ctx.beginPath();for(const [x,y,v] of gusts){const xx=((x+phase*.19*v)%1)*w,yy=((y+phase*.018)%1)*h;ctx.moveTo(xx,yy);ctx.quadraticCurveTo(xx+25*v,yy-5*v,xx+(48+gust*45)*v,yy-9*v);}ctx.stroke();
    const age=phase-strikeAt;if(playing&&age>=0&&age<.55){ctx.fillStyle=`rgba(224,235,255,${.15*(1-age/.55)*strength})`;ctx.fillRect(0,0,w,h);}}
   active=true;
  }else if(active){cv.style.display='none';ctx.clearRect(0,0,cv.width,cv.height);active=false;}
  if(audio&&enabled){const at=audio.currentTime;rainGain.gain.setTargetAtTime(playing&&raining?.19:0,at,.12);waterGain.gain.setTargetAtTime(playing?flood*.25:0,at,.2);windGain.gain.setTargetAtTime(playing&&raining?.10+gust*.17:0,at,.25);}
  if(audio){master.gain.setTargetAtTime(enabled&&playing?.45:0,audio.currentTime,.04);}
 }
 return {update};
})();
