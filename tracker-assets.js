// Keep verified model/runtime bytes between sessions. Only the selected WASM build is fetched.
import {FilesetResolver, HandLandmarker, PoseLandmarker} from './vendor/vision_bundle.mjs';

const vendor = new URL('./vendor/', import.meta.url);
const digests = {
  'pose_landmarker_lite.task': '59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a',
  'hand_landmarker.task': 'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1',
  'vision_wasm_internal.wasm': 'f82a8e6c05e08a44cc9f9e7ec5f845935bcbb1b1500ebe8c2f4812fb4e2917dc',
  'vision_wasm_nosimd_internal.wasm': '38b61feab2fd7934e05cbe9f68baa308978a5e3b7f85c1913bb8ae89b8ef8b97',
};
async function verified(bytes, expected) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(hash, b => b.toString(16).padStart(2, '0')).join('') === expected;
}
function measure(name,start){
  const key='stardust:'+name;performance.clearMeasures(key);performance.measure(key,{start});
}
async function download(url, signal, progress, retry, packed, phase, name) {
  const timeout=new AbortController();
  const cancel=()=>timeout.abort();
  signal.addEventListener('abort',cancel,{once:true});
  let timer,reader;
  const reset=()=>{clearTimeout(timer);timer=setTimeout(cancel,35000);};
  const start=performance.now();
  try{
    if(signal.aborted)throw new DOMException('Stopped','AbortError');
    reset();phase('下载');
    const response=await fetch(url,{signal:timeout.signal,cache:retry?'reload':'default'});
    if(!response.ok)throw Error('Asset HTTP '+response.status);
    const body=response.body || (await response.blob()).stream();
    reader=body.getReader();
    async function read(){
      const chunk=await reader.read();
      if(chunk.done){clearTimeout(timer);measure(name+':download',start);}
      else{progress(chunk.value.byteLength);reset();}
      return chunk;
    }
    // Some servers apply Content-Encoding even for .gz paths. Inspect the
    // actual prefix and feed it back to the decoder, including split headers.
    const prefix=[];
    let length=0;
    while(length<2){
      const chunk=await read();if(chunk.done)break;
      if(chunk.value.length){prefix.push(chunk.value);length+=chunk.value.length;}
    }
    const gzip=packed&&length>=2&&prefix[0][0]===31&&(prefix[0].length>1?prefix[0][1]:prefix[1][0])===139;
    const stream=new ReadableStream({
      start(controller){for(const bytes of prefix)controller.enqueue(bytes);},
      async pull(controller){const {done,value}=await read();if(done)controller.close();else controller.enqueue(value);},
      cancel(){return reader.cancel();}
    });
    const decodeStart=performance.now();
    if(gzip)phase('下载与解压');
    const decoded=gzip?stream.pipeThrough(new DecompressionStream('gzip')):stream;
    const bytes=await new Response(decoded).arrayBuffer();
    if(gzip)measure(name+':stream-decode',decodeStart);
    return bytes;
  }finally{
    clearTimeout(timer);signal.removeEventListener('abort',cancel);
    try{await reader?.cancel();}catch{/* An aborted read may already be closed. */}
  }
}
async function storeVerified(cache,key,blob){
  try{
    await cache.put(key,new Response(blob));
    for(const old of await cache.keys()){
      if(new URL(old.url).pathname===key.pathname&&old.url!==key.href)await cache.delete(old);
    }
  }catch{/* Disk quota does not prevent recognition with verified memory. */}
}
async function readAsset(url, cache, signal, progress, report) {
  const name=url.pathname.includes('/wasm/')?'WASM':'模型';
  const phase=text=>report(name,text);
  const expected = digests[url.pathname.split('/').pop()];
  const key = new URL(url);
  key.searchParams.set('sha256', expected);
  try {
    const hit = await cache?.match(key);
    if (hit) {
      phase('校验缓存');
      const blob=await hit.blob();
      if(await verified(await blob.arrayBuffer(),expected)){
        return name==='WASM'&&blob.type!=='application/wasm'?blob.slice(0,blob.size,'application/wasm'):blob;
      }
      await cache.delete(key);
    }
  } catch { /* Storage can be unavailable or full. */ }

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const packed = !url.pathname.endsWith('pose_landmarker_lite.task') && attempt === 0 && typeof DecompressionStream === 'function';
      const source = new URL(key);
      if (packed) source.pathname += '.gz';
      let bytes;
      if(source.pathname.endsWith('pose_landmarker_lite.task')){
        // Six static parts, one checksum and one cache entry for the original model.
        const batch=new AbortController();
        const abort=()=>batch.abort();
        signal.addEventListener('abort',abort,{once:true});
        try{
          if(signal.aborted)abort();
          const chunks=await Promise.all(Array.from({length:6},(_,i)=>{
            const part=new URL(source);part.pathname+='.'+i;
            return download(part,batch.signal,progress,attempt>0,false,phase,'上肢'+i);
          }));
          bytes=await new Blob(chunks).arrayBuffer();
        }finally{abort();signal.removeEventListener('abort',abort);}
      }else bytes=await download(source,signal,progress,attempt>0,packed,phase,name);
      phase('校验');
      if (!await verified(bytes, expected)) throw Error('Asset checksum mismatch');
      const blob=new Blob([bytes],{type:name==='WASM'?'application/wasm':'application/octet-stream'});
      if(cache)void storeVerified(cache,key,blob);
      return blob;
    } catch (error) {
      if (signal.aborted || attempt) throw error;
    }
  }
}
export async function prepareTracker(signal, progress, report=()=>{}) {
  const files = await FilesetResolver.forVisionTasks(new URL('wasm', vendor).href);
  let cache;
  try { cache = await caches.open('wenweb-stardust-verified'); } catch { /* Private mode. */ }
  const [model, wasm] = await Promise.all([
    readAsset(new URL('hand_landmarker.task', vendor), cache, signal, progress, report),
    readAsset(new URL(files.wasmBinaryPath), cache, signal, progress, report),
  ]);
  // Blobs share immutable backing storage when sent to the recognition worker.
  return {files,model,wasm};
}
export async function preparePose({files,wasm},signal){
  let cache;
  try { cache=await caches.open('wenweb-stardust-verified'); } catch { /* Private mode. */ }
  const model=await readAsset(new URL('pose_landmarker_lite.task',vendor),cache,signal,()=>{},()=>{});
  return {files,wasm,model,pose:true};
}
export async function createTracker({files, model, wasm, pose=false}) {
  const binary = URL.createObjectURL(wasm);
  try {
    const Task=pose?PoseLandmarker:HandLandmarker;
    const options=pose?{numPoses:1,minPoseDetectionConfidence:.55,minPosePresenceConfidence:.55,minTrackingConfidence:.55}:
      {numHands:2,minHandDetectionConfidence:.5,minHandPresenceConfidence:.5,minTrackingConfidence:.55};
    return await Task.createFromOptions({...files, wasmBinaryPath: binary}, {
      baseOptions: {modelAssetBuffer: new Uint8Array(await model.arrayBuffer()), delegate: 'CPU'}, runningMode: 'VIDEO', ...options,
    });
  } finally { URL.revokeObjectURL(binary); }
}
