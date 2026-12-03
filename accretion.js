// One inclined disc, seen directly on its near side and through two images
// of its far side. All coordinates are in the particle engine's view units.
export const TAU = Math.PI * 2;
const tilt = -.235, cosTilt = Math.cos(tilt), sinTilt = Math.sin(tilt);
export const SHADOW = .397;

export function projectOrbit(radius, angle, secondary, out, offset = 0) {
  const s = Math.sin(angle), c = Math.cos(angle);
  const u = (radius - .453) / 1.05;
  const x = c * radius;
  const height = .173 * radius;
  const cap = secondary ? -.408 - .085 * u : .439 + .225 * u;
  const side = Math.abs(x) / (.50 + .10 * u);
  const lens = s > 0 ? Math.exp(-(side ** 4) * u * 4.6) : 0;
  const y = s * (height + (cap - height) * lens);
  out[offset] = x * cosTilt - y * sinTilt;
  out[offset + 1] = x * sinTilt + y * cosTilt;
  out[offset + 2] = -s * .025;
}

export function discRadius(u) { return .453 + 1.05 * u; }
export function orbitalRate(radius) { return .27 / Math.pow(radius + .1, 1.5); }

// The ribbon mesh supplies the continuous emission between individual grains.
// Its coordinates also seed the Canvas fallback. Texture is generated at runtime.
const bands = 36, steps = 112;
export function makeDiscMesh() {
  const data = [], strips = [];
  const point = new Float32Array(3);
  for (const [secondary, start] of [[1, 0], [0, 0], [0, steps / 2]]) {
    const n = steps / 2;
    for (let band = 0; band < bands; band++) {
      const first = data.length / 6;
      for (let i = 0; i <= n; i++) {
        const angle = TAU * (start + i) / steps;
        for (let edge = 0; edge < 2; edge++) {
          const u = (band + edge) / bands;
          projectOrbit(discRadius(u), angle, secondary, point);
          data.push(point[0], point[1], u, Math.cos(angle), Math.sin(angle), secondary);
        }
      }
      strips.push([first, (n + 1) * 2]);
    }
  }
  // Join the triangle strips using two degenerate vertices at each boundary.
  const indices = [];
  for (const [first, length] of strips) {
    if (indices.length) indices.push(indices[indices.length - 1], first);
    for (let i = first; i < first + length; i++) indices.push(i);
  }
  return {vertices: new Float32Array(data), indices: new Uint16Array(indices)};
}

export const deformGLSL = `
vec2 discOffset(vec2 p,vec4 hand,vec2 wind,vec2 trail,float zoom){
  vec2 delta=p-hand.xy/zoom;
  float d=dot(delta,delta);
  float near=exp(-d*15.);
  return near*(delta*(hand.z*.77-hand.w*.88)+trail*.012)+wind*.012*exp(-d*2.);
}`;

const material = `#version 300 es
precision highp float;
in vec4 orbit;
in vec2 plane;
uniform float clock, weight, glow;
out vec4 result;
void main() {
  float u=orbit.x, c=orbit.y, s=orbit.z, lower=orbit.w;
  if(s>0. && length(plane)<.397) discard;
  float angle=atan(s,c);
  float phase=angle-clock*.27/pow(.553+1.05*u,1.5);
  float turbulence=.44*sin(phase*3.+u*18.)+.17*sin(phase*7.-u*21.);
  float ridges=.5+.5*sin(208.*u+4.*turbulence+1.8*sin(47.*u+phase*2.));
  float fine=.5+.5*sin(473.*u+6.*turbulence);
  // Suppress subpixel bands as the disc recedes on a small screen.
  fine=mix(fine,.5,smoothstep(.15,1.,fwidth(u)*75.));
  float heat=exp(-2.9*u*u-1.65*u);
  float texture=.74+.19*ridges+.07*fine;
  float exposure=(1.-.13*c+.065*sin(phase+u*8.))*mix(1.,.66,lower);
  float edge=smoothstep(0.,.016,u)*(1.-smoothstep(.72,1.,u));
  vec3 ember=mix(vec3(.31,.103,.035),vec3(.98,.64,.32),exp(-u*1.9));
  vec3 hot=mix(ember,vec3(1.,.953,.839),heat);
  hot+=vec3(.09,.08,.06)*exp(-pow((u-.035)/.021,2.));
  float a=weight*edge;
  result=vec4(hot*a*exposure*texture*(.90+.10*glow),a);
}`;

export function makeDiscGPU(gl) {
  const program=gl.createProgram();
  const vertex=`#version 300 es
precision highp float;
layout(location=0) in vec2 position;
layout(location=1) in vec4 params;
uniform vec2 extent,center,wind,trail;
uniform vec4 hand;
uniform float zoom;
out vec4 orbit;
out vec2 plane;
${deformGLSL}
void main(){
  plane=position+discOffset(position,hand,wind,trail,zoom);
  orbit=params;
  gl_Position=vec4(plane*zoom*extent+center,0.,1.);
}`;
  for(const [type,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,material]]){
    const shader=gl.createShader(type);
    gl.shaderSource(shader,src);gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  const uniforms={};
  for(const key of ['extent','center','wind','trail','hand','zoom','clock','weight','glow'])uniforms[key]=gl.getUniformLocation(program,key);
  const mesh=makeDiscMesh(), vao=gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,mesh.vertices,gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,24,0);
  gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,4,gl.FLOAT,false,24,8);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.indices,gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  const count=mesh.indices.length;
  return f=>{
    gl.useProgram(program);gl.bindVertexArray(vao);
    for(const k of ['extent','center','wind','trail'])gl.uniform2fv(uniforms[k],f[k]);
    gl.uniform4fv(uniforms.hand,f.hand);
    for(const k of ['zoom','clock','glow'])gl.uniform1f(uniforms[k],f[k]);
    gl.uniform1f(uniforms.weight,f.scene[4]);
    gl.drawElements(gl.TRIANGLE_STRIP,count,gl.UNSIGNED_SHORT,0);
  };
}
