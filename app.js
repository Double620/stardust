import {createCamera} from './camera.js';
import {SCENES} from './geometry.js';
import {createEngine} from './engine.js';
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
  clearTimeout(timer);el('notice').hidden=!text;el('notice').textContent=text;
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
let active=false;
const camera=createCamera(video,{
  onHands:input.hands, message,
  onState(recognizing,started){
    active=recognizing;
    if(!started)input.clearHands();
    button.querySelector('span').textContent=active?'关闭摄像头':started?'取消开启':'开启摄像头';
    button.setAttribute('aria-pressed',String(active));
    cameraUI();
  }
});
button.onclick=camera.toggle;
function cameraUI(){
  el('mode').textContent=active?'手势识别':matchMedia('(pointer:coarse)').matches?'触屏模式':'指针模式';
  el('mode').parentElement.classList.toggle('active',!!active);
  el('hint').textContent=active?'张掌推开星尘，慢慢握拳让它们聚拢。':'划过星尘留下星轨，长按让星尘聚拢。';
  el('preview').hidden=!(active&&el('showPreview').checked);
}
el('showPreview').onchange=cameraUI;
el('hidePreview').onclick=()=>{el('showPreview').checked=false;cameraUI();};
cameraUI();
const glowControl=el('glow');
let lastTime=0,windowStart=0,frames=0,animation=0;
function animate(time){
  const elapsed=Math.max(0,(time-(lastTime||time))/1000),dt=Math.min(.095,elapsed);lastTime=time;
  engine.draw(dt,input.tick(dt),count,glowControl.checked,elapsed);
  camera.tick(time);
  if(!windowStart)windowStart=time;
  frames++;
  if(time-windowStart>=1100){
    const fps=Math.round(frames*1000/(time-windowStart));el('fps').textContent=String(fps);
    camera.setRenderInterval(fps<30?100:0);
    trackRate(fps);frames=0;windowStart=time;
  }
  animation=requestAnimationFrame(animate);
}
animation=requestAnimationFrame(animate);
document.addEventListener('visibilitychange',()=>{
  cancelAnimationFrame(animation);lastTime=windowStart=frames=0;
  if(!document.hidden)animation=requestAnimationFrame(animate);
});
engine.canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();camera.stop();message('图形设备已暂停，正在等待浏览器恢复。',0);});
engine.canvas.addEventListener('webglcontextrestored',()=>location.reload());
document.addEventListener('keydown',e=>{
  if(panel.open||e.altKey||e.ctrlKey||e.metaKey||e.repeat)return;
  if(/^[1-5]$/.test(e.key))select(Number(e.key)-1);
  else if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();select((selected+(e.key==='ArrowRight'?1:4))%5);}
});
