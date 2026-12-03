let detector;
self.onmessage=async ({data})=>{
  try{
    if(data.type==='load'){
      const {createTracker}=await import('./tracker-assets.js');
      detector=await createTracker(data.assets);
      self.postMessage({type:'ready'});
    }else if(data.frame){
      try {
        const result=detector.detectForVideo(data.frame,data.time);
        self.postMessage({type:'hands',landmarks:result.landmarks,labels:result.handedness?.map(h=>h[0]?.categoryName)});
      }finally{data.frame.close();}
    }
  }catch(error){self.postMessage({type:'error',message:error.message});}
};
