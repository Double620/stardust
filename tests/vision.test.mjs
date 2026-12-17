import test from 'node:test';
import assert from 'node:assert/strict';
import {projection,valid} from '../skeleton-renderer.js';
import {createFusion} from '../skeleton-fusion.js';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createInput} from '../input.js';
import {createRenderer} from '../skeleton-renderer.js';
import {describeHand} from '../hands.js';
const point=x=>({x,y:.5,z:0});
const hand=x=>Array.from({length:21},()=>point(x));

test('contain projection respects offsets, aspect and reflection',()=>{
  for(const [width,height] of [[390,844],[1280,700],[844,390]])for(const mirror of [true,false]){
    const p=projection({left:10,top:20,width,height},4/3,mirror);
    assert.equal(p.x(point(.5)),10+width/2);
    assert.equal(p.y(point(.5)),20+height/2);
    assert.equal(p.x(point(0))>p.x(point(1)),mirror);
    assert.ok(Math.abs(Math.abs(p.x(point(1))-p.x(point(0)))-Math.min(width,height*4/3))<.001);
  }
});
test('crossing, detector reorder, missing elbow, weak wrist and expiry',()=>{
  const f=createFusion();
  for(const [i,x] of [.33,.45,.51,.62].entries()){
    const time=i*60,pose=[];
    pose[15]=point(x);pose[16]=point(1-x);
    assert.equal(valid(pose[13])||false,false);
    f.updatePose({landmarks:[pose],time},1);
    const flip=i%2;
    f.updateHands({landmarks:flip?[hand(1-x),hand(x)]:[hand(x),hand(1-x)],
      labels:flip?['Right','Left']:['Left','Right'],scores:[.96,.97],time},1);
    const {hands}=f.sample(time);
    assert.equal(hands[0].wrist.x,x);
    assert.deepEqual(hands.map(h=>[h.id,h.arm]),[[1,0],[2,1]]);
    pose[15].visibility=.1;
    f.updatePose({landmarks:[pose],time},1);
    assert.equal(f.sample(time).hands[0].arm,null);
  }
  f.updateHands({landmarks:[],time:200},1);
  assert.equal(f.sample(200).hands.length,0);
  assert.equal(f.sample(800).pose.length,0);
  assert.equal(valid(point(-.01)),false);
});
test('finger extension and pointing classification',()=>{
  const p=hand(.5);
  for(const i of [6,10,14,18])p[i].y=.4;
  p[8].y=.3;
  assert.equal(describeHand(p,1).pointing,true);
  assert.deepEqual(describeHand(p,1).open,[1,0,0,0]);
});

test('local pose parts reconstruct the original float16 task',()=>{
  const hash=createHash('sha256');
  for(let i=0;i<6;i++)hash.update(readFileSync(new URL('../vendor/pose_landmarker_lite.task.'+i,import.meta.url)));
  assert.equal(hash.digest('hex'),'59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a');
});

test('zero hand visibility, fused wrist and subsequent loss of association',()=>{
  const arcs=[];
  const ctx=new Proxy({arc:(...args)=>arcs.push(args)}, {get:(obj,k)=>obj[k]??(()=>{})});
  globalThis.devicePixelRatio=1;
  const renderer=createRenderer({clientWidth:100,clientHeight:100,getContext:()=>ctx});
  const view=projection({left:0,top:0,width:100,height:100},1,false);
  const pose=[];pose[13]=point(.7);pose[15]=point(.6);
  const h={id:1,side:0,arm:0,points:hand(.3).map(p=>({...p,visibility:0}))};
  const settings={dots:true,lines:true,dev:true};
  renderer.draw(0,view,{hands:[h],pose},settings);
  assert.equal(arcs.length,22);
  renderer.pick(30,50);
  h.arm=null;
  const node=renderer.draw(16,view,{hands:[h],pose},settings);
  assert.equal(node.raw.x,.3);
  assert.equal(node.name,'左腕部');
});

test('reject an occluded arm shorter than twice the palm length',()=>{
  const f=createFusion(),p=hand(.3),pose=[];
  p[9].x=.46;
  pose[11]=point(.42);pose[13]=point(.36);pose[15]=point(.3);
  f.updatePose({landmarks:[pose],time:0},1);
  f.updateHands({landmarks:[p],labels:['Left'],scores:[.95],time:0},1);
  assert.equal(f.sample(5).arms[0],false);
  pose[11]=point(.9);pose[13]=point(.6);
  f.updatePose({landmarks:[pose],time:10},1);
  assert.equal(f.sample(10).arms[0],true);
});

test('stable gestures, mapped input, storm and two-hand zoom',t=>{
  let now=1000;
  t.mock.method(performance,'now',()=>now);
  const input=createInput({canvas:{addEventListener(){}},point:(x,y)=>[x,y]},{getContext(){}},()=>{});
  const view={x:p=>1-p.x,y:p=>p.y};
  function run(n,x=.4,other){
    const p=hand(x);
    for(const i of [6,10,14,18])p[i].y=.4;
    for(let i=0;i<n;i++)p[8+4*i].y=.3;
    now+=60;
    return input.hands(other?[p,hand(other)]:[p],1,[],view);
  }
  run(4);assert.equal(run(4).mode,'张掌扩散');
  run(0);assert.equal(run(0).mode,'引力聚合');
  run(1);assert.equal(run(1).mode,'指尖星轨');
  assert.equal(run(1,.71).mode,'星尘风暴');
  assert.equal(run(1,.71,.3).mode,'双手缩放');
  assert.ok(run(1,.71,.1).zoom>1);
});
