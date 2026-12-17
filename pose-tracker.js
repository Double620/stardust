// One slot per detector. Never queue video frames behind a slow inference.
export function startPose(video,shared,onResult,onState){
  const controller=new AbortController();
  const {signal}=controller;
  let worker,detector,timer,ready=false,busy=false,last=-Infinity,frameTime=-1,cost=55;
  function stop(){
    controller.abort();clearTimeout(timer);worker?.terminate();worker=null;
    detector?.close();detector=null;ready=false;
  }
  function fail(){
    if(signal.aborted)return;
    stop();onState('上肢识别不可用，可关闭再开启上肢重试');
  }
  function complete(data){
    if(signal.aborted)return;
    clearTimeout(timer);busy=false;
    cost=.8*cost+.2*(performance.now()-data.time);
    onState('');onResult(data);
  }
  async function init(){
    onState('正在加载上肢模型…');
    const {preparePose,createTracker}=await import('./tracker-assets.js');
    if(signal.aborted)return;
    const assets=await preparePose(shared,signal);
    if(signal.aborted)return;
    timer=setTimeout(fail,45000);
    if(window.Worker&&window.createImageBitmap&&window.OffscreenCanvas){
      try{
        worker=new Worker('./tracker-worker.js?v=4');
        worker.onmessage=({data})=>{
          if(signal.aborted)return;
          if(data.type==='ready'){ready=true;clearTimeout(timer);}
          else if(data.type==='result')complete(data);
          else fail();
        };
        worker.onerror=fail;
        worker.postMessage({type:'load',assets});
        return;
      }catch{worker?.terminate();worker=null;}
    }
    const task=await createTracker(assets);
    if(signal.aborted){task.close();return;}
    clearTimeout(timer);detector=task;ready=true;
  }
  async function capture(time,minimum=0,handSent=false){
    const interval=Math.max(worker?82:165,minimum,Math.min(400,cost*(worker?1.4:3)));
    if(!ready||busy||video.readyState<2||video.currentTime===frameTime||time-last<interval)return;
    // Prefer an intervening display frame, but avoid starvation on a slow device.
    if(handSent&&time-last<interval+45)return;
    busy=true;last=time;frameTime=video.currentTime;
    try{
      if(worker){
        timer=setTimeout(fail,8000);
        const frame=await createImageBitmap(video);
        if(signal.aborted){frame.close();return;}
        try{worker.postMessage({frame,time},[frame]);}catch(error){frame.close();throw error;}
      }else{
        const start=performance.now();
        const {landmarks}=detector.detectForVideo(video,time);
        complete({landmarks,ms:performance.now()-start,time});
      }
    }catch{fail();}
  }
  init().catch(fail);
  return {capture,stop};
}
