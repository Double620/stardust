import {createCloud, MAX_COUNT} from './geometry.js';

import {makeDiscGPU, projectOrbit, orbitalRate, SHADOW} from './accretion.js';
import {makeCanvasDisc} from './disc-canvas.js';

const vertex = `#version 300 es
precision highp float;
precision highp int;
layout(location=0) in vec3 previous;
layout(location=1) in vec3 velocity;
layout(location=2) in vec3 origin;
layout(location=3) in vec3 destination;
layout(location=4) in vec4 trait;
layout(location=5) in vec4 orbit;
layout(location=6) in vec3 eclipseRest;
layout(location=7) in vec3 galaxyRest;
layout(location=8) in vec3 haloRest;
uniform float dt,clock,morph,zoom,dpr,glow,quality;
uniform vec2 extent,center,wind;
uniform vec4 hand;
uniform vec2 trail;
uniform float scene[5];
uniform int pass;
out vec3 updated;
out vec3 speed;
out vec3 color;
out float luminosity;
out float spark;
out vec2 axis;
out float streak;
out float visibleLight;

vec2 rotate(vec2 p,float a){
  float c=cos(a),s=sin(a);return vec2(c*p.x-s*p.y,s*p.x+c*p.y);
}
vec3 orbitAt(float angle,out vec2 tangent){
  float sn=sin(angle),cs=cos(angle),u=(orbit.x-.453)/1.05;
  if(orbit.z>.5)sn=abs(sn);
  float cap=mix(.439+.225*u,-.408-.085*u,orbit.z);
  float x=cs*orbit.x,dx=-sn*orbit.x,height=.173*orbit.x;
  float sideWidth=.50+.10*u;
  float factor=4.6*u/(sideWidth*sideWidth*sideWidth*sideWidth);
  float bend=sn>0.?exp(-x*x*x*x*factor):0.;
  float h=mix(height,cap,bend);
  float dh=-4.*factor*x*x*x*dx*bend*(cap-height);
  tangent=normalize(rotate(vec2(dx,cs*h+sn*dh),-.235)+vec2(.000001));
  return vec3(rotate(vec2(x,sn*h),-.235),-.025*sn);
}
vec3 spin(vec3 rest,float angle,float incline,bool galaxy){
  vec2 xy=rotate(rest.xy,-angle);
  vec2 yz=rotate(vec2(xy.y,rest.z),-incline);
  vec2 plane=vec2(xy.x,yz.x);
  xy=rotate(plane,clock*(galaxy?.18/(.44+length(plane)):.105));
  yz=rotate(vec2(xy.y,yz.y),incline);
  return vec3(rotate(vec2(xy.x,yz.x),angle),yz.y)-rest;
}
void main(){
  float bh=scene[4];
  vec3 base=mix(origin,destination,morph);
  float radius=length(base.xy);
  if(scene[1]>.001)base+=scene[1]*spin(galaxyRest,.27,1.,true);
  if(scene[3]>.001)base+=scene[3]*spin(haloRest,.32,.85,false);
  vec3 flow=vec3(sin(base.y*4.+clock*.38+trait.x*2.),cos(base.x*3.+clock*.29),sin(clock*.37+base.x*3.));
  base+=flow*(.012+.041*scene[0]+.039*scene[2])*(1.-bh);
  base*=1.+scene[0]*.025*sin(clock*.38+base.z);
  vec2 tangent=vec2(1.,0.);
  float angle=orbit.y+clock*.27/pow(orbit.x+.1,1.5);
  float fade=1.;
  bool foreground=false;
  if(bh>.001){
    if(orbit.w<.5){
      vec3 target=orbitAt(angle,tangent);
      base+=(target-eclipseRest)*bh;
      foreground=sin(angle)<0. && orbit.z<.5;
    }else{
      float cycle=fract(trait.x+clock*.033);
      float r=max(.001,length(eclipseRest.xy));
      vec2 spiral=rotate(eclipseRest.xy/r,cycle*2.3)*mix(.92+r*.58,.398,cycle);
      base.xy+=(spiral-eclipseRest.xy)*bh;
      fade=mix(1.,smoothstep(0.,.12,cycle)*(1.-smoothstep(.65,1.,cycle)),bh);
    }
  }
  base*=zoom;
  vec2 delta=previous.xy-hand.xy;
  float dist=length(delta);
  vec2 away=delta/max(dist,.018);
  float near=exp(-dist*dist*mix(3.8,13./(zoom*zoom),bh));
  float bind=mix(8.3,33.,bh);
  vec3 force=(base-previous)*bind;
  force.xy+=away*hand.z*near*(7.+2.*sin(dist*16.-clock*4.))*mix(1.,.38,bh);
  force.xy+=(-delta*18.+vec2(-away.y,away.x)*2.5)*near*hand.w;
  force.z+=sin(trait.y*6.28)*near*hand.z*2.4;
  force.xy+=wind*(1.4+.6*sin(previous.y*5.+clock))*mix(1.,.16+.25*near,bh);
  force.xy+=trail*near*(1.1+trait.y);
  speed=(velocity+force*dt)*exp(-mix(3.4,8.,bh)*dt);
  updated=previous+speed*dt;
  vec3 p=pass==1?previous:updated;
  float lens=1./(1.-clamp(p.z,-1.8,1.8)*.105);
  gl_Position=vec4(p.xy*lens*extent+center,0.,1.);
  vec3 cool=mix(vec3(.22,.31,.98),vec3(.73,.41,.98),trait.x*.85);
  cool=mix(cool,vec3(.57,.82,1.),smoothstep(.76,.99,trait.y));
  float core=exp(-radius*4.3);
  vec3 galaxy=mix(cool,vec3(1.,.76,.57),core);
  vec3 ice=mix(vec3(.16,.45,.95),vec3(.72,.75,1.),trait.x);
  vec3 neb=mix(vec3(.13,.55,.94),vec3(.95,.29,.76),smoothstep(-.5,.46,base.x+.22*sin(base.y*5.)));
  vec3 halo=mix(vec3(.87,.49,.23),vec3(.91,.87,.65),trait.x);
  float heat=exp(-3.2*(orbit.x-.453));
  vec3 fire=mix(vec3(.63,.30,.12),vec3(1.,.93,.78),heat);
  if(orbit.w>.5)fire=mix(fire,vec3(.29,.35,.42),trait.y*.7);
  color=scene[0]*ice+scene[1]*galaxy+scene[2]*neb+scene[3]*halo+scene[4]*fire;
  color=mix(color,vec3(.95,.93,1.),.34*pow(trait.z,5.)*(1.-bh));
  color=mix(color,vec3(1.,.79,.58),hand.w*near*.50);
  float depth=clamp(.75+p.z*.32,.45,1.25);
  spark=step(.985,trait.w)*(1.-bh);
  luminosity=(.40+.54*trait.y+.4*pow(trait.z,4.))*depth*(.87+.13*sin(clock*(.7+trait.y)+trait.x*94.));
  luminosity+=min(1.,length(speed))*.35;
  luminosity*=mix(1.+core*scene[1]*.55, (.18+.20*heat)*(1.-.36*orbit.z)*(1.-.16*cos(angle)),bh)*fade;
  float discY=dot(p.xy/zoom,vec2(.23284,.97251));
  visibleLight=(foreground && discY<-.055 && discY>-.29)?1.:mix(1.,smoothstep(.397,.408,length(p.xy)/zoom),bh);
  vec2 discPlane=rotate(p.xy/zoom,.235);
  float directRadius=length(vec2(discPlane.x,discPlane.y/.173));
  if(!foreground && discPlane.y<0.)visibleLight*=1.-bh*smoothstep(.45,.49,directRadius)*(1.-smoothstep(1.33,1.5,directRadius));
  axis=vec2(tangent.x,-tangent.y);
  streak=bh*(1.-orbit.w);

  if(pass==1){
    gl_PointSize=clamp((12.+trait.y*25.)*dpr*depth,1.,126.);
    luminosity*=glow*quality*.043*(1.-bh);
    if(trait.w>.08||bh>.995) gl_Position.xy=vec2(3.);
  }else{
    gl_PointSize=clamp(mix(1.+1.65*trait.z*trait.z+spark*3.7,4.+5.*heat+2.*min(length(speed),1.),streak)*dpr*lens,1.,26.);
  }
}`;
const fragment=`#version 300 es
precision mediump float;
precision highp int;
in vec3 color;
in float luminosity;
in float spark;
in vec2 axis;
in float streak;
in float visibleLight;
uniform int pass;
out vec4 outputColor;
void main(){
  vec2 uv=gl_PointCoord*2.-1.;
  float rr=dot(uv,uv);
  if(rr>1.) discard;
  float a;
  if(pass==1){a=exp(-4.5*rr)*(1.-rr);}
  else{
    a=.88*exp(-4.7*rr)+.13*exp(-1.8*rr)*(1.-rr);
    if(spark>.5) a=.94*exp(-15.*rr)+.25*(exp(-abs(uv.x)*20.)+exp(-abs(uv.y)*20.))*exp(-rr*3.);
  }
  if(streak>.001){
    float along=dot(uv,axis),across=dot(uv,vec2(-axis.y,axis.x));
    a=mix(a,exp(-2.8*along*along-64.*across*across)*(1.-rr),streak);
  }
  float power=a*luminosity*visibleLight;
  outputColor=vec4(color*power,min(1.,power));
}`;
function makeProgram(gl){
  const prog=gl.createProgram();
  for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
    const shader=gl.createShader(type); gl.shaderSource(shader,source); gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(prog,shader);
  }
  gl.transformFeedbackVaryings(prog,['updated','speed'],gl.INTERLEAVED_ATTRIBS);
  gl.linkProgram(prog);
  if(!gl.getProgramParameter(prog,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(prog));
  return prog;
}
function makeGPU(canvas,cloud,gl) {
  const prog=makeProgram(gl), drawDisc=makeDiscGPU(gl);gl.useProgram(prog);
  const uniforms={};
  for(const key of ['dt','clock','morph','zoom','dpr','extent','center','wind','hand','trail','scene','pass','glow','quality'])
    uniforms[key]=gl.getUniformLocation(prog,key==='scene'?'scene[0]':key);
  const stream=(data,mode)=>{
    const b=gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,b); gl.bufferData(gl.ARRAY_BUFFER,data,mode);return b;
  };
  const seed=new Float32Array(MAX_COUNT*6);
  for(let i=0;i<MAX_COUNT;i++) for(let k=0;k<3;k++)seed[i*6+k]=cloud.targets[1][i*3+k];
  const states=[stream(seed,gl.DYNAMIC_COPY),stream(seed,gl.DYNAMIC_COPY)];
  const orbits=stream(cloud.orbits,gl.STATIC_DRAW), eclipse=stream(cloud.targets[4],gl.STATIC_DRAW);
  const galaxy=stream(cloud.targets[1],gl.STATIC_DRAW),halo=stream(cloud.targets[3],gl.STATIC_DRAW);
  const traits=stream(cloud.traits,gl.STATIC_DRAW);
  const shapes=[stream(cloud.targets[1],gl.DYNAMIC_DRAW),stream(cloud.targets[1],gl.DYNAMIC_DRAW)];
  function attr(n,b,size,stride=0,offset=0){
    gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.enableVertexAttribArray(n);gl.vertexAttribPointer(n,size,gl.FLOAT,false,stride,offset);
  }
  const vaos=states.map(b=>{
    const a=gl.createVertexArray();gl.bindVertexArray(a);
    attr(0,b,3,24);attr(1,b,3,24,12);attr(2,shapes[0],3);attr(3,shapes[1],3);attr(4,traits,4);attr(5,orbits,4);attr(6,eclipse,3);attr(7,galaxy,3);attr(8,halo,3);
    return a;
  });
  gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER,null);
  gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.ONE,gl.ONE,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  let front=0;
  return {
    change(start,end){
      [start,end].forEach((v,i)=>{gl.bindBuffer(gl.ARRAY_BUFFER,shapes[i]);gl.bufferSubData(gl.ARRAY_BUFFER,0,v);});
      gl.bindBuffer(gl.ARRAY_BUFFER,null);
    },
    frame(f){
      gl.viewport(0,0,canvas.width,canvas.height);gl.clearColor(0,0,0,f.scene[4]);gl.clear(gl.COLOR_BUFFER_BIT);
      if(f.scene[4]>.001){
        gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
        drawDisc(f);
        gl.blendFuncSeparate(gl.ONE,gl.ONE,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(prog);
      }
      for(const k of ['dt','clock','morph','zoom','dpr','glow','quality']) gl.uniform1f(uniforms[k],f[k]);
      for(const k of ['extent','center','wind','trail']) gl.uniform2fv(uniforms[k],f[k]);
      gl.uniform4fv(uniforms.hand,f.hand);gl.uniform1fv(uniforms.scene,f.scene);
      gl.bindVertexArray(vaos[front]); gl.uniform1i(uniforms.pass,0);
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER,0,states[1-front]);
      gl.beginTransformFeedback(gl.POINTS);gl.drawArrays(gl.POINTS,0,f.count);gl.endTransformFeedback();
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER,0,null);
      front=1-front;
      if(f.glow>.01&&f.scene[4]<.995){
        gl.bindVertexArray(vaos[front]);gl.uniform1i(uniforms.pass,1);gl.drawArrays(gl.POINTS,0,f.count);
      }
      gl.bindVertexArray(null);
    }
  };
}
function makeCanvas(canvas,cloud) {
  canvas.style.mixBlendMode='screen';
  const ctx=canvas.getContext('2d',{alpha:false});
  const grains=document.createElement('canvas'), grainCtx=grains.getContext('2d',{alpha:false});
  const drawDisc=makeCanvasDisc(), orbitPoint=new Float32Array(3);
  const rates=Float32Array.from({length:cloud.count},(_,i)=>orbitalRate(cloud.orbits[4*i]));
  const mist=document.createElement('canvas'),mistCtx=mist.getContext('2d',{alpha:false});
  let a=cloud.targets[1], b=a, pixels,fogPixels,fog,raw;
  const p=new Float32Array(a), v=new Float32Array(a.length);
  // Orbit displacement = radial * (cos(theta)-1) + tangent * sin(theta).
  // Cache the two vectors in view space so interrupted morphs retain phase.
  const rotations=[1,3].map(id=>{
    const table=new Float32Array(cloud.count*7),rest=cloud.targets[id];
    const angle=id===1?.27:.32,tilt=id===1?1:.85;
    const ca=Math.cos(angle),sa=Math.sin(angle),ct=Math.cos(tilt),st=Math.sin(tilt);
    for(let i=0;i<cloud.count;i++){
      const j=i*3,x=rest[j]*ca+rest[j+1]*sa;
      const y=(-rest[j]*sa+rest[j+1]*ca)*ct+rest[j+2]*st;
      table.set([x*ca-y*ct*sa,x*sa+y*ct*ca,y*st,-y*ca-x*ct*sa,-y*sa+x*ct*ca,x*st,
        id===1?.18/(.44+Math.hypot(x,y)):.105],i*7);
    }
    return table;
  });
  const colors=cloud.targets.map((points,scene)=>{
    const rgb=new Uint8Array(cloud.count*3);
    for(let i=0;i<cloud.count;i++){
      const j=3*i, t=4*i, x=points[j],y=points[j+1];
      const core=Math.exp(-Math.hypot(x,y)*4.3), seed=cloud.traits[t],shine=cloud.traits[t+1]**4;
      const palette=[
        [79+62*seed,115+60*shine,233],
        [100+78*seed+125*core,85+48*shine+118*core,221-65*core+32*shine],
        [95+144*(.5+.5*Math.sin(x*3)),86+78*shine,222+30*seed],
        [243,146+80*shine,89+94*seed],
        [238,118+113*Math.exp(-3.2*(cloud.orbits[t]-.453)),61+139*Math.exp(-3.2*(cloud.orbits[t]-.453))]
      ][scene];
      for(let k=0;k<3;k++)rgb[j+k]=Math.min(255,palette[k]);
    }
    return rgb;
  });
  let from=new Float32Array(colors[1]),to=colors[1],blend=1;
  return {
    change(start,end){
      a=start;b=end;
      for(let i=0;i<from.length;i++)from[i]+=(to[i]-from[i])*blend;
      to=colors[cloud.targets.indexOf(end)];
    },
    frame(f){
      const w=canvas.width,h=canvas.height;
      if(!pixels||pixels.width!==w||pixels.height!==h){
        pixels=ctx.createImageData(w,h);
        grains.width=w;grains.height=h;raw=new Uint32Array(pixels.data.buffer);
        mist.width=Math.ceil(w/14);mist.height=Math.ceil(h/14);
        fogPixels=mistCtx.createImageData(mist.width,mist.height);
        new Uint32Array(fogPixels.data.buffer).fill(0xff000000);
        fog=new Float32Array(mist.width*mist.height*3);
      }
      raw.fill(0xff000000);
      fog.fill(0);blend=f.morph;
      const halfW=w*.5,halfH=h*.5,fw=mist.width,fh=mist.height;
      const data=pixels.data, density=Math.sqrt(18000/f.count);
      const bh=f.scene[4], haze=f.glow*(1-bh), drag=Math.exp(-(3.4+4.6*bh)*f.dt);
      const nearScale=3.8*(1-bh)+13*bh/(f.zoom*f.zoom);
      for(let i=0;i<f.count;i++){
        const j=3*i,t=4*i,dx=p[j]-f.hand[0],dy=p[j+1]-f.hand[1],r2=dx*dx+dy*dy;
        const near=Math.exp(-r2*nearScale),invR=1/Math.sqrt(r2+.000324);
        let x0=a[j]+(b[j]-a[j])*blend,y0=a[j+1]+(b[j+1]-a[j+1])*blend,z0=a[j+2]+(b[j+2]-a[j+2])*blend;
        for(let layer=0;layer<2;layer++){
          const weight=f.scene[layer===0?1:3];
          if(weight<.001)continue;
          const table=rotations[layer],off=7*i,turn=f.clock*table[off+6];
          const c=(Math.cos(turn)-1)*weight,s=Math.sin(turn)*weight;
          x0+=table[off]*c+table[off+3]*s;
          y0+=table[off+1]*c+table[off+4]*s;
          z0+=table[off+2]*c+table[off+5]*s;
        }
        const drift=(.012+.041*f.scene[0]+.039*f.scene[2])*(1-bh);
        x0+=drift*Math.sin(y0*4+f.clock*.38+cloud.traits[t]*2);
        y0+=drift*Math.cos(x0*3+f.clock*.29);
        let front=false,light=1;
        if(bh>.001){
          const o=cloud.orbits,rest=cloud.targets[4];
          if(!o[t+3]){
            let phase=o[t+1]+f.clock*rates[i];
            if(o[t+2])phase=Math.acos(Math.cos(phase));
            projectOrbit(o[t],phase,o[t+2],orbitPoint);
            front=Math.sin(phase)<0&&!o[t+2];
            light=.30*(1-.42*o[t+2])*(1-.16*Math.cos(phase));
          }else{
            const cycle=(cloud.traits[t]+f.clock*.033)%1,ang=cycle*2.3;
            const radius=Math.max(.001,Math.hypot(rest[j],rest[j+1]));
            const k=((.92+.58*radius)*(1-cycle)+.398*cycle)/radius;
            orbitPoint[0]=k*(rest[j]*Math.cos(ang)-rest[j+1]*Math.sin(ang));
            orbitPoint[1]=k*(rest[j]*Math.sin(ang)+rest[j+1]*Math.cos(ang));
            orbitPoint[2]=rest[j+2];light=.32*Math.min(1,cycle/.12,(1-cycle)/.35);
          }
          x0+=(orbitPoint[0]-rest[j])*bh;y0+=(orbitPoint[1]-rest[j+1])*bh;z0+=(orbitPoint[2]-rest[j+2])*bh;
        }
        const push=near*(invR*7*f.hand[2]*(1-.62*bh)-18*f.hand[3]);
        const swirl=near*invR*2.5*f.hand[3], gust=(1-bh*.8);
        const bind=8.3+24.7*bh;
        v[j]=(v[j]+((x0*f.zoom-p[j])*bind+dx*push-dy*swirl+f.trail[0]*near+f.wind[0]*gust)*f.dt)*drag;
        v[j+1]=(v[j+1]+((y0*f.zoom-p[j+1])*bind+dy*push+dx*swirl+f.trail[1]*near+f.wind[1]*gust)*f.dt)*drag;
        v[j+2]=(v[j+2]+(z0*f.zoom-p[j+2])*bind*f.dt)*drag;
        p[j]+=v[j]*f.dt;p[j+1]+=v[j+1]*f.dt;p[j+2]+=v[j+2]*f.dt;
        const lens=1/(1-Math.max(-1.8,Math.min(1.8,p[j+2]))*.105);
        const x=halfW*(1+f.center[0]+p[j]*lens*f.extent[0]),y=halfH*(1-f.center[1]-p[j+1]*lens*f.extent[1]);
        const ix=Math.floor(x),iy=Math.floor(y);
        if(ix<2||iy<2||ix>=w-2||iy>=h-2)continue;
        const discY=(.23284*p[j]+.97251*p[j+1])/f.zoom;
        if(bh>.001&&!front&&discY<0){
          const discX=(.97251*p[j]-.23284*p[j+1])/f.zoom,direct=discX*discX+(discY/.173)**2;
          if(direct>.49**2&&direct<1.33**2)light*=1-bh;
        }
        if((!front||discY>-.055||discY<-.29)&&p[j]*p[j]+p[j+1]*p[j+1]<(SHADOW*f.zoom)**2)light*=1-bh;
        const fracX=x-ix,fracY=y-iy,at=(ix+iy*w)*4,fa=(Math.floor(ix/14)+Math.floor(iy/14)*fw)*3;
        const shine=cloud.traits[t+2],bright=(.48+shine**4*1.22)*density*(1-bh+bh*light),flare=cloud.traits[t+3]>.985&&bh<.5;
        for(let k=0;k<3;k++){
          const c=from[j+k]+(to[j+k]-from[j+k])*blend,light=c*bright;
          data[at+k]+=light*(1-fracX)*(1-fracY);data[at+4+k]+=light*fracX*(1-fracY);
          data[at+w*4+k]+=light*(1-fracX)*fracY;data[at+w*4+4+k]+=light*fracX*fracY;
          if(flare){data[at+k]+=c*.55;data[at-4+k]+=c*.23;data[at+4+k]+=c*.23;data[at-w*4+k]+=c*.22;data[at+w*4+k]+=c*.22;}
          if(haze>.01)fog[fa+k]+=c*bright*.048*density;
        }
      }
      ctx.globalCompositeOperation='source-over';
      if(bh>.001){
        ctx.fillStyle='#000';ctx.fillRect(0,0,w,h);drawDisc(ctx,f);
        grainCtx.putImageData(pixels,0,0);ctx.globalCompositeOperation='lighter';ctx.drawImage(grains,0,0);
      }else ctx.putImageData(pixels,0,0);
      if(haze>.01){
        const glowData=fogPixels.data;
        for(let i=0;i<fw*fh;i++)for(let k=0;k<3;k++)glowData[4*i+k]=145*haze*(1-Math.exp(-fog[3*i+k]/220));
        mistCtx.putImageData(fogPixels,0,0);ctx.globalCompositeOperation='lighter';
        ctx.imageSmoothingEnabled=true;ctx.drawImage(mist,0,0,w,h);
      }
    }
  };
}
export function createEngine(canvas){
  const cloud=createCloud();
  let renderer, gpu=true;
  try {
    const gl=canvas.getContext('webgl2',{alpha:true,premultipliedAlpha:true,antialias:false,depth:false,stencil:false,powerPreference:'high-performance'});
    if(!gl)throw Error('WebGL2 unavailable');
    renderer=makeGPU(canvas,cloud,gl);
  }catch(e){
    console.info('Using the 2D renderer',e.message);
    const fallback=canvas.cloneNode();canvas.replaceWith(fallback);canvas=fallback;
    renderer=makeCanvas(canvas,cloud);gpu=false;
  }
  let start=new Float32Array(cloud.targets[1]), end=cloud.targets[1],previous=new Float32Array([0,1,0,0,0]);
  let progress=1, selected=1,clock=0;
  const weights=new Float32Array(previous), clamp=n=>Math.min(1,Math.max(0,n));
  const view={center:[0,0],extent:[1,1],dpr:1};
  let resolution=1;
  function resize(){
    const w=canvas.clientWidth,h=canvas.clientHeight,small=w<660;
    view.dpr=Math.min(devicePixelRatio||1, gpu?1.65:1)*resolution;
    const scale=small?Math.min(w*.38,h*.31):Math.min(w*.342,h*.49);
    view.center=[small?.01:.053,small?.03:.034];view.extent=[2*scale/w,2*scale/h];
    canvas.width=Math.max(1,Math.round(w*view.dpr));canvas.height=Math.max(1,Math.round(h*view.dpr));
  }
  resize();new ResizeObserver(resize).observe(canvas);
  const smooth=()=>progress*progress*(3-2*progress);
  const frame={}, extent=[1,1];
  return {canvas,gpu,
    resolution(value){if(value!==resolution){resolution=value;resize();}},
    point(x,y){return [(2*x/canvas.clientWidth-1-view.center[0])/extent[0],(1-2*y/canvas.clientHeight-view.center[1])/extent[1]];},
    change(id){
      if(selected===id)return;
      const ratio=smooth();
      for(let j=0;j<start.length;j++)start[j]+=(end[j]-start[j])*ratio;
      previous.set(weights); selected=id;end=cloud.targets[id];progress=0;
      renderer.change(start,end);
    },
    draw(dt,input,count,glow,elapsed=dt){
      clock+=Math.min(elapsed,.12);progress=clamp(progress+elapsed/1.85);
      const ratio=smooth();
      for(let i=0;i<5;i++)weights[i]=previous[i]*(1-ratio)+(i===selected?ratio:0);
      Object.assign(frame,view,input);
      const fit=1-.15*weights[4];
      extent[0]=view.extent[0]*fit;extent[1]=view.extent[1]*fit;frame.extent=extent;
      frame.clock=clock;frame.dt=dt;frame.morph=ratio;frame.count=count;frame.glow=Number(glow);
      frame.quality=Math.min(2,18000/count);frame.scene=weights;renderer.frame(frame);
    }
  };
}
