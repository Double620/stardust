// Rasterize the shared mesh to orbital coordinates once. Each rendered frame
// samples that map with the current force field, orbit phase and temperature.
import {makeDiscMesh, SHADOW} from './accretion.js';

const width=640,height=320,scale=width/3.18;
const phaseSteps=1024, phaseMask=phaseSteps-1;
const wave=Float32Array.from({length:phaseSteps},(_,i)=>Math.sin(i*2*Math.PI/phaseSteps));

function materialMap(){
  const {vertices,indices}=makeDiscMesh();
  const radii=new Uint8Array(width*height),angles=new Uint16Array(radii.length),layers=new Uint8Array(radii.length);
  for(let i=2;i<indices.length;i++){
    const a=indices[i-2]*6,b=indices[i-1]*6,c=indices[i]*6;
    if(a===b||b===c||a===c)continue;
    const ax=width/2+vertices[a]*scale,ay=height/2-vertices[a+1]*scale;
    const bx=(vertices[b]-vertices[a])*scale,by=(vertices[a+1]-vertices[b+1])*scale;
    const cx=(vertices[c]-vertices[a])*scale,cy=(vertices[a+1]-vertices[c+1])*scale;
    const det=bx*cy-by*cx;
    if(Math.abs(det)<.000001)continue;
    const minX=Math.max(0,Math.floor(ax+Math.min(0,bx,cx))),maxX=Math.min(width-1,Math.ceil(ax+Math.max(0,bx,cx)));
    const minY=Math.max(0,Math.floor(ay+Math.min(0,by,cy))),maxY=Math.min(height-1,Math.ceil(ay+Math.max(0,by,cy)));
    for(let y=minY;y<=maxY;y++)for(let x=minX;x<=maxX;x++){
      const dx=x+.5-ax,dy=y+.5-ay,u=(dx*cy-dy*cx)/det,v=(bx*dy-by*dx)/det,w=1-u-v;
      if(u<0||v<0||w<0)continue;
      const sin=w*vertices[a+4]+u*vertices[b+4]+v*vertices[c+4];
      const cos=w*vertices[a+3]+u*vertices[b+3]+v*vertices[c+3];
      const p=x+y*width;
      if(sin>0&&(x-width/2)**2+(y-height/2)**2<(SHADOW*scale)**2)continue;
      radii[p]=Math.round(255*(w*vertices[a+2]+u*vertices[b+2]+v*vertices[c+2]));
      angles[p]=Math.round(Math.atan2(sin,cos)*phaseSteps/(Math.PI*2))&phaseMask;
      layers[p]=vertices[a+5]?2:1;
    }
  }
  return {radii,angles,layers};
}
export function makeCanvasDisc(){
  let map,surface,buffer,last=-Infinity;
  const colors=new Float32Array(256*3),speed=new Float32Array(256);
  for(let i=0;i<256;i++){
    const u=i/255,heat=Math.exp(-2.9*u*u-1.65*u),ember=Math.exp(-u*1.9);
    const edge=Math.min(1,u/.012,(1-u)/.27);
    for(const [k,lo,mid,hi] of [[0,.31,.98,1],[1,.103,.64,.953],[2,.035,.32,.839]]){
      const warm=lo+(mid-lo)*ember;
      colors[i*3+k]=255*edge*(warm+(hi-warm)*heat);
    }
    speed[i]=.27/(.553+u*1.05)**1.5*phaseSteps/(2*Math.PI);
  }
  return (ctx,f)=>{
    if(!map){
      map=materialMap();surface=document.createElement('canvas');surface.width=width;surface.height=height;
      buffer=surface.getContext('2d').createImageData(width,height);
    }
    if(f.clock-last>=1/20||last===-Infinity){
      last=f.clock;
      const {radii,angles,layers}=map,pixels=buffer.data;
      const push=.77*f.hand[2]-.88*f.hand[3],hx=f.hand[0]/f.zoom,hy=f.hand[1]/f.zoom;
      const active=Math.abs(push)+Math.hypot(...f.trail,...f.wind)>.02;
      // The field varies slowly over eight texels. Evaluate the expensive
      // exponential once per block instead of once per pixel.
      for(let y=0;y<height;y++){
        const dy=(height/2-y)/scale-hy;
        for(let x=0;x<width;x+=8){
          let shiftX=0,shiftY=0;
          if(active){
            const dx=(x+4-width/2)/scale-hx,d=dx*dx+dy*dy,near=Math.exp(-15*d),wind=.012*Math.exp(-2*d);
            shiftX=Math.round(-scale*(near*(dx*push+.012*f.trail[0])+wind*f.wind[0]));
            shiftY=Math.round(scale*(near*(dy*push+.012*f.trail[1])+wind*f.wind[1]));
          }
          for(let k=x;k<x+8;k++){
            const p=y*width+k,src=(y+shiftY)*width+k+shiftX,layer=layers[src];
            if(!layer){pixels[p*4+3]=0;continue;}
            const u=radii[src],a=angles[src],phase=(a-f.clock*speed[u])|0;
            const warp=wave[(3*phase+u*12)&phaseMask]*145+wave[(7*phase-u*14)&phaseMask]*55;
            const ridges=wave[(u*133+warp+118*wave[(30*u+2*phase)&phaseMask])&phaseMask];
            const fine=wave[(u*302+warp*1.5)&phaseMask];
            const glow=(.88+.09*ridges+.03*fine)*(1.-.13*wave[(a+256)&phaseMask]+.065*wave[(phase+5*u)&phaseMask])*(layer===2?.66:1)*(.90+.10*f.glow);
            for(let j=0;j<3;j++)pixels[4*p+j]=colors[3*u+j]*glow;
            pixels[4*p+3]=255;
          }
        }
      }
      surface.getContext('2d').putImageData(buffer,0,0);
    }
    const w=ctx.canvas.width,h=ctx.canvas.height,k=w*.5*f.extent[0]*f.zoom/scale;
    ctx.save();ctx.globalAlpha=f.scene[4];
    ctx.drawImage(surface,w*.5*(1+f.center[0])-width*k/2,h*.5*(1-f.center[1])-height*k/2,width*k,height*k);
    ctx.restore();
  };
}
