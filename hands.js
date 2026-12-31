// Retain the original module entry point for callers outside the lab.
export async function createTracker(){
  const {prepareTracker,createTracker:initialize}=await import('./tracker-assets.js');
  const assets=await prepareTracker(new AbortController().signal,()=>{});
  return initialize(assets);
}
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
const dist=(a,b,aspect)=>Math.hypot((a.x-b.x)*aspect,a.y-b.y);
export function describeHand(points,aspect){
  const palm={x:(points[0].x+points[5].x+points[9].x+points[17].x)/4,
    y:(points[0].y+points[5].y+points[9].y+points[17].y)/4};
  const open=[8,12,16,20].map(tip=>{
    const extension=dist(points[tip],points[0],aspect)/Math.max(.015,dist(points[tip-2],points[0],aspect));
    return clamp((extension-.89)/.57,0,1);
  });
  const openness=open.reduce((a,b)=>a+b,0)/4;
  const pointing=open[0]>.73&&open.slice(1).every(n=>n<.46);
  return {open,palm,tip:points[8],pointing,openness,scale:dist(points[0],points[9],aspect),spread:pointing?0:clamp((openness-.49)*2.1,0,1),pull:pointing?0:clamp((.49-openness)*2.25,0,1)};
}
