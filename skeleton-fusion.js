import {valid,inFrame} from './skeleton-renderer.js';

const distance=(a,b,aspect)=>Math.hypot((a.x-b.x)*aspect,a.y-b.y);
const sides=['Left','Right'];

// Exhaustive one-to-one assignment is cheap for at most two hands.
// An unmatched wrist is preferable to stretching an arm to a distant hand.
function assign(items,cost,limit){
  let best=Infinity,pair;
  for(let a=-1;a<items.length;a++)for(let b=-1;b<items.length;b++){
    if(a===b&&a!==-1)continue;
    const score=(a<0?limit:cost(items[a],0))+(b<0?limit:cost(items[b],1));
    if(score<best){best=score;pair=[items[a],items[b]];}
  }
  return pair;
}
export function createFusion(){
  let aspectRatio=1,hands=[],history=[],pose=[],poseTime=-Infinity,handTime=-Infinity,nextId=0;
  function reset(){history=[];hands=[];pose=[];poseTime=handTime=-Infinity;}
  function updateHands({landmarks,labels=[],scores=[],time},aspect){
    handTime=time;
    // Keep the model's label in sensor space. Only the display is mirrored.
    const items=landmarks.map((points,i)=>({
      points,wrist:points[0],label:labels[i]||'',
      confidence:scores[i]??0,index:i
    })).filter(h=>h.points.length===21);
    const ordered=assign(items,(h,side)=>{
      const old=history[side],age=time-old?.time;
      let score=h.label&&h.label!==sides[side] ? .18*h.confidence : 0;
      if(age<320){
        const future=Math.min(age,100);
        score+=Math.min(.32,distance(h.wrist,{x:old.wrist.x+future*old.dx,y:old.wrist.y+future*old.dy},aspect));
      }else score+=.17;
      return score;
    },1);
    hands=[];
    ordered.forEach((h,side)=>{
      if(!h)return;
      const old=history[side],dt=time-old?.time;
      const same=dt>0&&dt<320&&distance(h.wrist,old.wrist,aspect)<.42;
      h.id=same?old.id:++nextId;h.side=side;h.time=time;
      h.dx=same?(h.wrist.x-old.wrist.x)/dt:0;
      h.dy=same?(h.wrist.y-old.wrist.y)/dt:0;
      h.arm=same?old.arm:null;
      hands.push(h);history[side]=h;
    });
    link(aspect);
  }
  function updatePose(data,aspect){
    pose=data.landmarks[0]||[];poseTime=data.time;aspectRatio=aspect;
    link(aspect);
  }
  function link(aspect){
    const synced=Math.abs(handTime-poseTime)<220;
    const pair=assign(hands,(hand,side)=>{
      const wrist=pose[15+side];
      if(!synced||!valid(wrist)||!inFrame(hand.wrist))return Infinity;
      const d=distance(wrist,hand.wrist,aspect);
      if(d>.14||hand.confidence>.85&&hand.side!==side&&d>.065)return Infinity;
      return d+(hand.side!==side ? .055 : 0)+(hand.arm!=null&&hand.arm!==side ? .055 : 0);
    },.19);
    for(const hand of hands){
      const arm=pair.indexOf(hand);
      hand.arm=arm<0?null:arm;
    }
  }
  // A heavily cropped person can produce a high-confidence miniature arm
  // inside a palm. Suppress the overlay if its projected scale conflicts
  // with the hand. Keep the original pose for the diagnostic point count.
  function supported(side,aspect){
    const shoulder=pose[11+side],elbow=pose[13+side];
    if(!valid(elbow))return false;
    const h=hands.find(h=>h.arm===side)??hands.find(h=>h.side===side);
    if(!h||Math.abs(handTime-poseTime)>220||!inFrame(h.wrist)||!inFrame(h.points[9]))return true;
    const scale=distance(h.wrist,h.points[9],aspect);
    const wrist=h.arm===side?h.wrist:pose[15+side];
    if(!valid(shoulder)||!inFrame(wrist))return true;
    return distance(shoulder,elbow,aspect)+distance(elbow,wrist,aspect)>=2*scale;
  }
  function sample(time){
    if(time-handTime>360)hands=[];
    if(time-poseTime>480)pose=[];
    return {hands,pose,arms:pose.length?[supported(0,aspectRatio),supported(1,aspectRatio)]:null};
  }
  return {updateHands,updatePose,sample,reset};
}
