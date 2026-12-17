import {inFrame,valid} from './skeleton-renderer.js';

const features=['食指','中指','无名指','小指','平均'];
const layers={lines:'连线',dots:'关节',numbers:'编号',coords:'坐标',trails:'轨迹',gesture:'手势',perf:'性能'};
const commands={
  '张掌扩散':'OPEN PALM → SPREAD','引力聚合':'FIST → PULL','指尖星轨':'POINTING → TRAIL',
  '双手缩放':'TWO HANDS → ZOOM','星尘风暴':'FAST SWIPE → STORM'
};
const kinds={spread:'张掌',pull:'握拳',trail:'食指',idle:'过渡'};
const row=(label,id)=>'<div class="readout">'+label+'<output id="'+id+'"></output></div>';

export function createPanel(){
  const el=id=>document.getElementById(id);
  const options={dev:true,lines:true,dots:true,coords:true,gesture:true,perf:true};
  el('vision-panel').innerHTML=`
    <div class="readout"><h3>识别监视器</h3><button class="tool" id="close-monitor" aria-label="收起监视器"><svg><use href="#closeIcon"/></svg></button></div>
    <div id="dev-options" hidden>${Object.entries(layers).map(([key,label])=>
      '<label><input type="checkbox" name="'+key+'" '+(options[key]?'checked':'')+'>'+label+'</label>').join('')}</div>
    <section id="point-data"></section>
    <section>${row('本机视频','dimensions')}${row('手部 · 有效点','hands-count')}${row('人体 · 有效点','body-count')}${row('左右手分类','labels')}</section>
    <section id="interpret">
      <strong id="instruction"></strong>
      ${row('主手 · 手势','classification')}
      ${features.map((label,i)=>'<div class="bar">'+label+'<span><i></i></span><output id="finger-'+i+'"></output></div>').join('')}
      ${row('双掌间距','span-value')}${row('掌心速度','speed-value')}
      <p id="math"></p>
    </section>
    <section id="timing">${row('手部推理','hand-ms')}${row('人体推理','pose-ms')}${row('页面渲染','render-fps')}</section>`;
  const bars=el('interpret').querySelectorAll('.bar i');
  el('dev-options').onchange=e=>{options[e.target.name]=e.target.checked;};
  const clocks={};
  let last=-Infinity;
  function reset(key){
    if(key)delete clocks[key];
    else {delete clocks.hand;delete clocks.pose;}
    last=-Infinity;
  }
  function record(key,ms){
    const now=performance.now(),clock=clocks[key]??={samples:[]};
    clock.ms=ms;
    clock.samples.push(now);
    while(clock.samples[0]<now-1500)clock.samples.shift();
  }
  function timing(key){
    const clock=clocks[key],s=clock?.samples;
    if(!s||performance.now()-s.at(-1)>1000)return '暂无数据';
    const rate=s.length>1?((s.length-1)*1000/(s.at(-1)-s[0])).toFixed(1):'…';
    return clock.ms.toFixed(1)+' ms · '+rate+' FPS';
  }
  function put(id,text){
    const target=el(id);
    if(target.textContent!==text)target.textContent=text;
  }
  function update(time,{hands,pose},metrics,node,mode,video){
    if(time-last<110)return;
    last=time;
    const dev=mode==='dev',main=metrics?.main;
    const lead=hands.find(h=>h.index===main?.index);
    const side=h=>h.side?'右手':'左手';
    el('point-data').hidden=!dev||!options.coords;
    if(dev&&options.coords){
      const p=node?.raw;
      put('point-data',p?node.name+' #'+node.number+' · 点选切换\nX '+p.x.toFixed(3)+'   Y '+p.y.toFixed(3)+'   Z '+p.z.toFixed(3):'点选关节查看模型坐标');
    }
    put('dimensions',video.srcObject&&video.videoWidth?video.videoWidth+' × '+video.videoHeight:'未连接');
    put('hands-count',hands.length+' 只 · '+hands.reduce((sum,h)=>sum+h.points.filter(inFrame).length,0)+' 点');
    put('body-count',(pose.length?1:0)+' 人 · '+pose.filter(valid).length+' 点');
    put('labels',hands.map(h=>(h.label==='Left'?'左手':h.label==='Right'?'右手':'未知')+' '+Math.round(h.confidence*100)+'%').join(' / ')||'未检出');
    el('interpret').hidden=dev&&!options.gesture;
    el('timing').hidden=dev&&!options.perf;
    put('instruction',commands[metrics?.mode]||(main?'等待稳定手势':'暂无手势指令'));
    put('classification',lead?side(lead)+' · '+(kinds[metrics.stableKind]||'判断中'):'暂无');
    for(let i=0;i<5;i++){
      const n=i===4?main?.openness:main?.open[i];
      bars[i].style.transform='scaleX('+(n??0)+')';
      put('finger-'+i,n==null?'·':Math.round(n*100)+'%');
    }
    put('span-value',metrics?.separation!=null?metrics.separation.toFixed(3)+' 画高':'暂无');
    put('speed-value',metrics?.speed!=null?metrics.speed.toFixed(2)+' 画高/秒':'暂无');
    el('math').hidden=!dev;
    const evidence=metrics?.separation!=null?
      '初始间距 '+metrics.initialSpan.toFixed(3)+'，缩放目标 '+metrics.zoom.toFixed(2)+'×。':
      metrics?.mode==='星尘风暴'?'挥动速度 '+metrics.swipeSpeed.toFixed(2)+' > 3.8 星场单位/秒。':'';
    put('math',evidence+(main?'候选'+kinds[metrics.raw]+' · 稳定 45 ms 生效。平均值 > '+Math.round(metrics.high*100)+'% 张掌，< '+Math.round(metrics.low*100)+'% 握拳。食指 > 73% 且其余三指均 < 46% 时优先判为指向。':'伸展度由指尖和近端指关节到手腕的距离比计算。'));
    put('hand-ms',timing('hand'));put('pose-ms',timing('pose'));
    put('render-fps',el('fps').textContent+' FPS');
  }
  return {record,update,reset,options};
}
