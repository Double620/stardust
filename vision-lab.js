import {createFusion} from './skeleton-fusion.js';
import {projection,createRenderer} from './skeleton-renderer.js';
import {startPose} from './pose-tracker.js';
import {createPanel} from './vision-panel.js';

export function createVisionLab(video,input,refresh){
  const el=id=>document.getElementById(id);
  const lab=el('lab'),entry=el('vision'),canvas=el('skeleton'),sensor=el('sensor');
  const fusion=createFusion(),renderer=createRenderer(canvas),panel=createPanel();
  let mode='',session,pose,poseState='',view,metrics,expanded=false;
  const buttons=el('modes').querySelectorAll('button');
  function layout(){
    if(view)input.clearHands();
    view=null;
  }
  new ResizeObserver(layout).observe(sensor);
  document.addEventListener('fullscreenchange',layout);
  video.addEventListener('resize',()=>{fusion.reset();renderer.reset();layout();});
  function project(){
    return view??=projection(sensor.getBoundingClientRect(),video.videoWidth/Math.max(1,video.videoHeight),el('mirror').checked);
  }
  function monitor(open){
    expanded=open;
    el('vision-panel').hidden=!open;
    el('monitor').setAttribute('aria-expanded',String(open));
    lab.classList.toggle('inspecting',open);
    layout();
  }
  function setMode(next){
    mode=next;
    if(mode)lab.dataset.vision=mode;
    else delete lab.dataset.vision;
    canvas.hidden=el('vision-controls').hidden=!mode;
    entry.textContent=mode?'返回星尘':'Vision Lab';
    entry.setAttribute('aria-pressed',String(!!mode));
    for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.view===mode));
    el('dev-options').hidden=mode!=='dev';
    monitor(mode==='dev');
    refresh();
  }
  entry.onclick=()=>setMode(mode?'':'camera');
  for(const b of buttons)b.onclick=()=>setMode(b.dataset.view);
  el('expandPreview').onclick=()=>setMode('camera');
  el('monitor').onclick=()=>monitor(!expanded);
  el('close-monitor').onclick=()=>monitor(false);
  el('mirror').onchange=()=>{layout();refresh();};
  el('arms').onchange=refresh;
  canvas.onclick=e=>{
    const r=canvas.getBoundingClientRect();
    renderer.pick(e.clientX-r.left,e.clientY-r.top);
    if(!expanded)monitor(true);
  };
  function sync(current){
    session=current;
    const active=!!session?.recognizing;
    lab.classList.toggle('awaiting-camera',!!mode&&!session);
    const large=mode==='camera'||mode==='dev';
    lab.classList.toggle('direct',!!mode&&!el('mirror').checked);
    el('showPreview').closest('label').hidden=!!mode&&mode!=='fusion';
    el('preview').hidden=!(active&&(large||(mode!=='skeleton'&&el('showPreview').checked)));
    el('vision-state').hidden=!mode;
    if(!mode||!active){
      fusion.reset();renderer.reset();metrics=null;panel.reset();
    }
    if(mode&&active&&el('arms').checked){
      pose??=startPose(video,session.assets,data=>{
        fusion.updatePose(data,video.videoWidth/video.videoHeight);
        panel.record('pose',data.ms);
      },text=>{poseState=text;});
    }else if(pose){
      pose.stop();pose=null;poseState='';panel.reset('pose');
      fusion.updatePose({landmarks:[],time:performance.now()},1);
    }
  }
  function hands(data){
    const aspect=video.videoWidth/Math.max(1,video.videoHeight);
    const result=input.hands(data.landmarks,aspect,data.labels,mode?project():null);
    if(!mode)return;
    metrics=result;
    fusion.updateHands(data,aspect);
    panel.record('hand',data.ms);
  }
  const defaults={lines:true,dots:true};
  function tick(time){
    if(!mode)return;
    const poseFloor=session?.renderInterval?180:session?.cost>85?120:0;
    pose?.capture(time,poseFloor,session?.lastTime===time);
    const sample=fusion.sample(time);
    const opts=mode==='dev'?panel.options:defaults;
    opts.fusion=mode==='fusion';
    const node=renderer.draw(time,project(),sample,opts);
    const state=el('vision-state');
    const text=!session?(mode==='fusion'?'开启摄像头，或用指针操控星尘':''):!session.recognizing?'':poseState||
      (!sample.hands.length&&!sample.pose.length?'请将双手或上肢移入画面':'');
    if(state.textContent!==text)state.textContent=text;
    state.hidden=!text;
    if(expanded)panel.update(time,sample,sample.hands.length?metrics:null,node,mode,video);
  }
  return {sync,hands,tick,get mode(){return mode;},collapse(){setMode('skeleton');}};
}
