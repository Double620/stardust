const chains=[[0,1,2,3,4],[0,5,6,7,8],[5,9,10,11,12],[9,13,14,15,16],[13,17,18,19,20],[0,17]];
const armPaths=[[0,1,2]];
const joints=['腕部','拇指腕掌','拇指掌指','拇指指间','拇指尖',
  ...['食指','中指','无名指','小指'].flatMap(f=>['掌指','近端','远端','尖'].map(s=>f+s))];
const colors=['#64f7de','#c5abff'];
export function projection(rect,aspect,mirror=true){
  const height=Math.min(rect.height,rect.width/aspect),width=height*aspect;
  const x=rect.left+(rect.width-width)/2,y=rect.top+(rect.height-height)/2;
  return {x:p=>x+width*(mirror?1-p.x:p.x),y:p=>y+height*p.y};
}

// Hand Landmarker sets visibility to 0 for every joint. Its confidence gates run per hand.
export function inFrame(p){
  return p && p.x>=0 && p.x<=1 && p.y>=0 && p.y<=1 &&
    Number.isFinite(p.z);
}
export function valid(p){
  return inFrame(p) && (p.visibility??1)>=.8 && (p.presence??1)>=.55;
}

export function createRenderer(canvas){
  const ctx=canvas.getContext('2d'),tracks=new Map();
  let width,height,ratio,previous,selection;
  function reset(){
    tracks.clear();selection=null;
    ctx.clearRect(0,0,width,height);
  }
  function resize(){
    const dpr=Math.min(devicePixelRatio||1,2);
    if(width===canvas.clientWidth&&height===canvas.clientHeight&&ratio===dpr)return;
    width=canvas.clientWidth;height=canvas.clientHeight;ratio=dpr;
    canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.lineJoin=ctx.lineCap='round';
    ctx.font='11px ui-monospace, monospace';
  }
  function group(key,points,color,paths,thickness,wrist){
    let nodes=tracks.get(key);
    if(!nodes){nodes=[];tracks.set(key,nodes);}
    nodes.live=true;nodes.key=key;
    for(let i=0;i<points.length;i++){
      const p=points[i];
      if(!(paths===chains?inFrame(p):valid(p))){nodes[i]=null;continue;}
      let n=nodes[i];
      if(!n||n.key!==key)n=nodes[i]={x:p.x,y:p.y,history:[],key,i};
      // Follow large movements faster. Smooth in sensor space before projecting.
      const rate=1-Math.exp(-dt*(24+Math.min(70,Math.hypot(n.x-p.x,n.y-p.y)*650)));
      n.x+=(p.x-n.x)*rate;n.y+=(p.y-n.y)*rate;
      n.u=view.x(n);n.v=view.y(n);n.raw=p;
    }
    if(wrist)nodes[2]=wrist;
    ctx.shadowColor=color;ctx.strokeStyle=color;ctx.fillStyle=color;
    if(options.lines){
      ctx.beginPath();
      for(const path of paths){
        let join=false;
        for(const id of path){
          const n=nodes[id];
          if(n){
            if(join)ctx.lineTo(n.u,n.v);
            else ctx.moveTo(n.u,n.v);
          }
          join=!!n;
        }
      }
      ctx.lineWidth=thickness;ctx.shadowBlur=6;ctx.stroke();
    }
    if(options.dots){
      ctx.beginPath();
      for(const n of nodes)if(n&&n.key===key){
        const r=n.i%4===0?3.3:2.2;
        ctx.moveTo(n.u+r,n.v);ctx.arc(n.u,n.v,r,0,2*Math.PI);
      }
      ctx.shadowBlur=8;ctx.fill();ctx.shadowBlur=0;
      ctx.strokeStyle='#edffff';ctx.lineWidth=.85;ctx.stroke();
    }
    ctx.shadowBlur=0;
    return nodes;
  }
  let options,view,dt;
  function decorate(nodes,side,arm,time){
    const color=colors[side];
    for(const n of nodes){
      if(!n||n.key!==nodes.key)continue;
      if(!options.dev){n.history.length=0;continue;}
      n.name=(side?'右':'左')+(arm?['肩','肘','腕'][n.i]:joints[n.i]);
      n.number=arm?11+side+n.i*2:n.i;
      if(options.trails){
        const list=n.history;
        if(!list.length||time-list.at(-1).time>32)list.push({x:n.x,y:n.y,time});
        while(list.length&&time-list[0].time>480)list.shift();
        ctx.beginPath();
        for(const p of list)ctx.lineTo(view.x(p),view.y(p));
        ctx.strokeStyle=color+'66';ctx.lineWidth=1;ctx.stroke();
      }else n.history.length=0;
      if(options.numbers){
        ctx.lineWidth=3;ctx.strokeStyle='#030a15';
        ctx.strokeText(n.number,n.u+5,n.v-5);
        ctx.fillStyle=color;ctx.fillText(n.number,n.u+5,n.v-5);
      }
    }
  }
  function pick(x,y){
    let best=26;
    selection=null;
    for(const nodes of tracks.values())for(const n of nodes)if(n){
      const d=Math.hypot(x-n.u,y-n.v);
      if(d<best){best=d;selection=n;}
    }
  }
  function draw(time,projection,{hands,pose,arms},settings){
    resize();view=projection;options=settings;
    dt=Math.max(0,(time-(previous??time))/1000);previous=time;
    ctx.clearRect(0,0,width,height);
    ctx.globalAlpha=settings.fusion ? .65 : 1;
    for(const nodes of tracks.values())nodes.live=false;
    for(const hand of hands){
      const nodes=group(hand.id,hand.points,colors[hand.side],chains,1.55);
      decorate(nodes,hand.side,false,time);
    }
    if(pose.length)for(let side=0;side<2;side++){
      // An isolated pose dot has no supporting upper-arm or forearm segment.
      if(arms&&!arms[side]||!valid(pose[13+side])||(!valid(pose[11+side])&&!valid(pose[15+side])))continue;
      const match=hands.find(h=>h.arm===side);
      const wrist=match&&tracks.get(match.id)[0];
      const nodes=group('arm'+side,[pose[11+side],pose[13+side],wrist?null:pose[15+side]],colors[side],armPaths,3,wrist);
      decorate(nodes,side,true,time);
    }
    for(const [key,nodes] of tracks)if(!nodes.live)tracks.delete(key);
    if(selection&&tracks.get(selection.key)?.[selection.i]!==selection)selection=null;
    if(settings.dev){
      const n=selection||tracks.get(hands[0]?.id)?.[8]||tracks.get('arm0')?.[1]||tracks.get('arm1')?.[1];
      if(n&&settings.coords){
        ctx.strokeStyle='#fff';ctx.lineWidth=1;ctx.beginPath();
        ctx.arc(n.u,n.v,9,0,2*Math.PI);ctx.stroke();
      }
      return n;
    }
  }
  return {draw,reset,pick};
}
