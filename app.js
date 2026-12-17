import {SCENES} from './geometry.js';
import {createEngine} from './engine.js';
import {createVisionLab} from './vision-lab.js';
import {createInput} from './input.js';

const el=id=>document.getElementById(id);
const engine=createEngine(el('field'));
const input=createInput(engine,el('ink'),name=>el('gesture').textContent=name);
let selected=1;
const buttons=SCENES.map((scene,index)=>{
  const button=document.createElement('button');
  button.className='scene';button.type='button';button.dataset.scene=scene.slug;
  button.setAttribute('aria-pressed',String(index===selected));
  const image=new Image();image.src='./art/'+scene.slug+'.webp';image.alt='';
  const label=document.createElement('span');label.textContent=scene.name;
  button.append(image,label);button.onclick=()=>select(index);el('scenes').append(button);
  return button;
});
function select(index){
  engine.change(index);selected=index;el('lab').classList.toggle('collapse',index===4);
  buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
  el('scene-name').textContent=SCENES[index].name;el('scene-en').textContent=SCENES[index].en;
  el('position').firstChild.nodeValue=String(index+1).padStart(2,'0')+' ';
  document.documentElement.style.setProperty('--lilac',SCENES[index].tint);
}
let timer=0;
function message(text,timeout=5200){
  clearTimeout(timer);el('notice').hidden=false;el('notice').textContent=text;
  if(timeout)timer=setTimeout(()=>{el('notice').hidden=true;},timeout);
}
const panel=el('panel');
for(const [id,title] of [['settings','显示设置'],['guide','操作指南']]){
  el(id).onclick=()=>{
    el('panel-title').textContent=title;el('settings-body').hidden=id!=='settings';
    el('help-body').hidden=id!=='guide';panel.showModal();
  };
}
el('dismiss').onclick=()=>panel.close();
panel.onclick=e=>{if(e.target===panel){const r=panel.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)panel.close();}};
el('full').hidden=!document.fullscreenEnabled;
el('full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{message('浏览器暂时无法进入全屏。');}};
document.addEventListener('fullscreenchange',()=>{const text=document.fullscreenElement?'退出全屏':'进入全屏';el('full').title=text;el('full').setAttribute('aria-label',text);});
el('reset').onclick=()=>{input.reset();select(1);panel.close();};

const quality=el('quality'), tiers=[6000,9000,12000,18000];
function preferred(){
  if(!engine.gpu)return 6000;
  return 18000;
}
let count=preferred(), bad=0,good=0;
function showCount(){el('count').textContent=count.toLocaleString('en-US');}
function applyQuality(){count=quality.value==='auto'?preferred():Number(quality.value);bad=good=0;engine.resolution(1);showCount();}
quality.onchange=applyQuality;applyQuality();

function trackRate(fps){
  if(quality.value!=='auto')return;
  bad=fps<30?bad+1:0;good=fps>52?good+1:0;
  const current=tiers.indexOf(count);
  if(bad>=3&&current>0){count=tiers[current-1];bad=good=0;showCount();}
  if(bad>=3&&current===0){engine.resolution(.72);bad=0;}
  if(good>=14&&current===0&&!engine.gpu){engine.resolution(1);good=0;}
  if(good>=14&&count<preferred()){engine.resolution(1);count=tiers[current+1];bad=good=0;showCount();}
}

const button=el('camera'),video=el('video');
let session=null,recentAssets=null,releaseAssets=0;
function forgetAssets(){clearTimeout(releaseAssets);recentAssets=null;}
const vision=createVisionLab(video,input,cameraUI);
function cameraUI(){
  const active=session?.recognizing, pending=!!session&&!active;
  button.querySelector('span').textContent=active?'关闭摄像头':pending?'取消开启':'开启摄像头';
  button.setAttribute('aria-pressed',String(!!active));
  el('mode').textContent=active?'手势识别':matchMedia('(pointer:coarse)').matches?'触屏模式':'指针模式';
  el('mode').parentElement.classList.toggle('active',!!active);
  el('hint').textContent=active?'张掌推开星尘，慢慢握拳让它们聚拢。':'划过星尘留下星轨，长按让星尘聚拢。';
  vision.sync(session);
}
el('showPreview').onchange=cameraUI;
el('hidePreview').onclick=()=>{
  if(['camera','dev'].includes(vision.mode)){vision.collapse();return;}
  el('showPreview').checked=false;cameraUI();
};
function stopCamera(){
  const old=session;session=null;
  if(old){
    old.controller.abort();clearTimeout(old.loadTimeout);clearTimeout(old.inferenceTimeout);old.worker?.terminate();old.rejectWorker?.(Error('Stopped'));
    old.tracker?.close();old.stream?.getTracks().forEach(t=>t.stop());
  }
  video.pause();video.srcObject=null;input.clearHands();cameraUI();
}
function dispatchHands(s,data){
  if(s!==session)return;
  s.busy=false;
  clearTimeout(s.inferenceTimeout);
  const duration=performance.now()-s.sent;
  s.cost=s.cost*.75+duration*.25;
  if(!s.recognizing){
    s.recognizing=true;performance.clearMeasures('stardust:first-inference');performance.measure('stardust:first-inference',{start:s.sent});
    cameraUI();
    if(vision.mode)el('notice').hidden=true;
    else message('手势识别已就绪，将手掌放进画面。');
  }
  vision.hands(data);
}
async function loadRecognition(s){
  if(window.Worker&&window.createImageBitmap&&window.OffscreenCanvas){
    try{
      await new Promise((resolve,reject)=>{
        s.rejectWorker=reject;
        const w=s.worker=new Worker('./tracker-worker.js?v=4');
        s.loadTimeout=setTimeout(()=>reject(Error('Worker initialization stalled')),30000);
        w.onerror=()=>reject(Error('Worker unavailable'));
        w.onmessage=({data})=>{
          if(data.type==='ready')resolve();
          if(data.type==='error')reject(Error(data.message));
        };
        w.postMessage({type:'load',assets:s.assets});
      });
      if(session!==s)return;
      clearTimeout(s.loadTimeout);
      s.rejectWorker=null;
      s.worker.onmessage=({data})=>{
        if(data.type==='result')dispatchHands(s,data);
        else if(data.type==='error')runtimeFailure(s);
      };
      s.worker.onerror=()=>runtimeFailure(s);
      return;
    }catch(error){
      clearTimeout(s.loadTimeout);s.worker?.terminate();s.worker=null;s.rejectWorker=null;
      if(session!==s)throw error;
    }
  }
  s.loadTimeout=setTimeout(()=>{
    if(session===s&&!s.ready){stopCamera();message('手部识别初始化超时，可重新开启摄像头。');}
  },45000);
  const tracker=await s.createTracker(s.assets);
  if(session!==s){tracker.close();return;}
  s.tracker=tracker;
}
async function runtimeFailure(s){
  if(s!==session)return;
  clearTimeout(s.inferenceTimeout);
  if(!s.worker){stopCamera();message('当前设备无法继续识别，可用鼠标或触屏操控。');return;}
  s.worker.terminate();s.worker=null;s.busy=true;
  try{
    const tracker=await s.createTracker(s.assets);
    if(s!==session){tracker.close();return;}
    s.tracker=tracker;s.busy=false;
  }catch{if(s===session){stopCamera();message('手势识别暂时不可用，仍可用鼠标或触屏操控。');}}
}
async function capture(s,time){
  if(!s.ready||s.busy||video.readyState<2||video.currentTime===s.videoTime||time-s.lastTime<Math.max(s.worker?50:82,Math.min(220,s.cost*(s.worker?1.08:2.5)),s.renderInterval||0))return;
  s.busy=true;s.sent=performance.now();s.lastTime=time;s.videoTime=video.currentTime;
  try{
    if(s.worker){
      s.inferenceTimeout=setTimeout(()=>runtimeFailure(s),8000);
      const frame=await createImageBitmap(video);
      if(s!==session||!s.worker){frame.close();return;}
      try{s.worker.postMessage({frame,time},[frame]);}catch(error){frame.close();throw error;}
    }else{
      const start=performance.now(),result=s.tracker.detectForVideo(video,time);
      dispatchHands(s,{time,ms:performance.now()-start,landmarks:result.landmarks,
        labels:result.handedness?.map(h=>h[0]?.categoryName),scores:result.handedness?.map(h=>h[0]?.score)});
    }
  }catch{if(s===session)runtimeFailure(s);}
}
button.onclick=async()=>{
  if(session){stopCamera();el('notice').hidden=true;return;}
  if(!navigator.mediaDevices?.getUserMedia){message('此浏览器无法调用摄像头，仍可用鼠标或触屏操控。');return;}
  const s=session={controller:new AbortController(),ready:false,busy:false,cost:30,lastTime:0,videoTime:-1};cameraUI();
  message('请允许使用前置摄像头。',0);
  try{
    const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:'user',width:{ideal:640},height:{ideal:480},frameRate:{ideal:24,max:30}}});
    if(session!==s){stream.getTracks().forEach(t=>t.stop());return;}
    s.stream=stream;video.srcObject=stream;
    stream.getVideoTracks()[0].addEventListener('ended',()=>{if(s===session){stopCamera();message('摄像头已断开。');}},{once:true});
    message('正在准备手部识别资源…',0);
    const {prepareTracker,createTracker}=await import('./tracker-assets.js');
    if(session!==s)return;
    let received=0,lastUpdate=0;
    const phases={};
    function report(force=false){
      if(session!==s||(!force&&performance.now()-lastUpdate<240))return;
      lastUpdate=performance.now();
      const detail=Object.entries(phases).map(([name,phase])=>name+' '+phase).join(' · ');
      message(detail+(received?' · '+(received/1000000).toFixed(1)+' MB':''),0);
    }
    const [assets]=await Promise.all([recentAssets || prepareTracker(s.controller.signal,
      bytes=>{received+=bytes;report();},
      (name,phase)=>{phases[name]=phase;report(true);}),video.play()]);
    if(session!==s)return;
    s.assets=assets;s.createTracker=createTracker;
    // A quick off/on reuses only the verified model and runtime, never frames.
    recentAssets=assets;clearTimeout(releaseAssets);releaseAssets=setTimeout(forgetAssets,90000);
    message('正在初始化手部识别…',0);const initStart=performance.now();
    await loadRecognition(s);if(s!==session)return;
    performance.clearMeasures('stardust:initialize');performance.measure('stardust:initialize',{start:initStart});
    clearTimeout(s.loadTimeout);s.ready=true;cameraUI();message('正在识别第一帧…',0);
  }catch(e){
    if(session!==s)return;
    stopCamera();
    const tip={NotAllowedError:'未获得摄像头权限，可在浏览器中允许后重试。',NotFoundError:'未找到摄像头，仍可用鼠标或触屏操控。',NotReadableError:'摄像头正被占用，请关闭占用它的应用后重试。'};
    message(tip[e.name]||'手部识别未能启动，请检查网络和浏览器版本。仍可用鼠标或触屏操控。');
  }
};
cameraUI();
const glowControl=el('glow');
let lastTime=0,windowStart=0,frames=0,animation=0;
function animate(time){
  const elapsed=Math.max(0,(time-(lastTime||time))/1000),dt=Math.min(.095,elapsed);lastTime=time;
  const controls=input.tick(dt);
  if(!vision.mode||vision.mode==='fusion')engine.draw(dt,controls,count,glowControl.checked,elapsed);
  if(session?.ready)capture(session,time);
  vision.tick(time);
  if(!windowStart)windowStart=time;
  frames++;
  if(time-windowStart>=1100){
    const fps=Math.round(frames*1000/(time-windowStart));el('fps').textContent=String(fps);
    if(session)session.renderInterval=fps<30?100:fps<45?67:0;
    if(!vision.mode||vision.mode==='fusion')trackRate(fps);
    frames=0;windowStart=time;
  }
  animation=requestAnimationFrame(animate);
}
animation=requestAnimationFrame(animate);
document.addEventListener('visibilitychange',()=>{
  cancelAnimationFrame(animation);lastTime=windowStart=frames=0;
  if(document.hidden){
    forgetAssets();
    if(session){stopCamera();el('notice').hidden=true;}
  }else animation=requestAnimationFrame(animate);
});
addEventListener('pagehide',()=>{stopCamera();forgetAssets();});
engine.canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();stopCamera();message('图形设备已暂停，正在等待浏览器恢复。',0);});
engine.canvas.addEventListener('webglcontextrestored',()=>location.reload());
document.addEventListener('keydown',e=>{
  if(panel.open||e.target.matches('input,select')||e.altKey||e.ctrlKey||e.metaKey||e.repeat)return;
  if(/^[1-5]$/.test(e.key))select(Number(e.key)-1);
  else if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();select((selected+(e.key==='ArrowRight'?1:4))%5);}
});
