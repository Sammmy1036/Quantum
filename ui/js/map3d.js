// Quantum UI: The 3D map: three.js scene, sky, planets, stations, camera, projection, overlay drawing, the frame loop and input.
// One of several classic scripts sharing one global scope; index.html loads them in order.
"use strict";
// =================================================================== three.js scene
const glc=$("gl"), ovc=$("overlay"), ctx=ovc.getContext("2d");
const renderer=new THREE.WebGLRenderer({canvas:glc, antialias:true, logarithmicDepthBuffer:true});
renderer.setClearColor(0x02050b);
const scene=new THREE.Scene();
const camera=new THREE.PerspectiveCamera(50,1,0.5,1e14); camera.up.set(0,0,1);
scene.add(new THREE.AmbientLight(0x4a5a80,1.0));   // keep night sides readable
const sun=new THREE.DirectionalLight(0xfff0dc,2.4); scene.add(sun); scene.add(sun.target);
let W=0,H=0,DPR=1, O=[0,0,0];    // O = floating origin (world meters), everything is drawn relative to it
function resize(){ const r=$("gl").getBoundingClientRect();     // (narrower than the page beside a call: dispatch.js)
  W=r.width; H=r.height; DPR=window.devicePixelRatio||1;
  renderer.setPixelRatio(DPR); renderer.setSize(W,H,false); camera.aspect=W/H; camera.updateProjectionMatrix();
  ovc.width=Math.round(W*DPR); ovc.height=Math.round(H*DPR); ctx.setTransform(DPR,0,0,DPR,0,0); }
window.addEventListener("resize",resize);
// The map's area can change size without the browser window's resize event: Quantum's own title bar appearing
// after start-up, Windows restoring, snapping or un-maximising the frameless window, a display-scale change.
// Measured only on "resize", W and H went stale: the picture was stretched to the new size while labels, icons
// and clicks still used the old one, so a click had to land well below what it was aimed at. Re-measure
// whenever the area itself changes, and whenever the screen's scale does.
{ const ro=new ResizeObserver(()=>{ const r=$("gl").getBoundingClientRect(); if(r.width&&r.height&&(Math.abs(r.width-W)>0.5||Math.abs(r.height-H)>0.5)){ resize(); mapBusy(); } }); ro.observe($("mapwrap")); ro.observe($("gl")); }
(function watchDpr(){ const m=matchMedia(`(resolution: ${window.devicePixelRatio||1}dppx)`);
  m.addEventListener("change",()=>{ resize(); mapBusy(); watchDpr(); },{once:true}); })();
// The mouse in the map's own coordinates (those of W and H), whatever size the overlay is drawn at right now
function mapXY(e){ const r=ov.getBoundingClientRect(); return [(e.clientX-r.left)*(r.width?W/r.width:1),(e.clientY-r.top)*(r.height?H/r.height:1)]; }

// =================================================================== sky
// What's behind the map, in the spirit of the in-game starmap: a galaxy backdrop (nebula clouds and the
// Milky Way band with its dust lanes) and a field of stars that crowd along that band, each with a star's
// own colour. The backdrop is noise worked out on the GPU once per system and kept in a cube map, so after
// that it costs nothing a frame. Each system has its own colours. Layers > Galaxy background turns it off.
const SKY_LOOK={
  Stanton:{a:[0.006,0.035,0.16], b:[0.09,0.012,0.15], c:[0.0,0.10,0.14], band:[0.50,0.58,0.80], tilt:[0.32,-0.18,0.93], seed:1.37},
  Pyro:   {a:[0.20,0.022,0.004], b:[0.22,0.075,0.006], c:[0.09,0.006,0.035], band:[0.80,0.52,0.36], tilt:[-0.25,0.40,0.88], seed:4.71},
  Nyx:    {a:[0.07,0.012,0.17], b:[0.012,0.05,0.17], c:[0.15,0.012,0.12], band:[0.60,0.50,0.85], tilt:[0.45,0.30,0.84], seed:8.09}};
const NOISE_GLSL=`
  vec3 h3(vec3 p){ p=vec3(dot(p,vec3(127.1,311.7,74.7)),dot(p,vec3(269.5,183.3,246.1)),dot(p,vec3(113.5,271.9,124.6))); return -1.0+2.0*fract(sin(p)*43758.5453123); }
  float noise(vec3 p){ vec3 i=floor(p), f=fract(p), u=f*f*(3.0-2.0*f);
    return mix(mix(mix(dot(h3(i),f),dot(h3(i+vec3(1,0,0)),f-vec3(1,0,0)),u.x),mix(dot(h3(i+vec3(0,1,0)),f-vec3(0,1,0)),dot(h3(i+vec3(1,1,0)),f-vec3(1,1,0)),u.x),u.y),
               mix(mix(dot(h3(i+vec3(0,0,1)),f-vec3(0,0,1)),dot(h3(i+vec3(1,0,1)),f-vec3(1,0,1)),u.x),mix(dot(h3(i+vec3(0,1,1)),f-vec3(0,1,1)),dot(h3(i+vec3(1,1,1)),f-vec3(1,1,1)),u.x),u.y),u.z); }
  float fbm(vec3 p){ float v=0.0, a=0.5; for(int i=0;i<6;i++){ v+=a*noise(p); p=p*2.03+vec3(1.7,9.2,3.1); a*=0.5; } return v; }`;
const sky=(()=>{
  const rt=new THREE.WebGLCubeRenderTarget(1536,{generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter});
  const cam=new THREE.CubeCamera(0.1,100,rt), sc=new THREE.Scene();
  const mat=new THREE.ShaderMaterial({side:THREE.BackSide, depthTest:false, depthWrite:false,
    uniforms:{A:{value:new THREE.Vector3()},B:{value:new THREE.Vector3()},C:{value:new THREE.Vector3()},BAND:{value:new THREE.Vector3()},TILT:{value:new THREE.Vector3(0,0,1)},SEED:{value:0}},
    vertexShader:`varying vec3 vDir; void main(){ vDir=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader:`varying vec3 vDir; uniform vec3 A,B,C,BAND,TILT; uniform float SEED;${NOISE_GLSL}
      void main(){ vec3 d=normalize(vDir), s=vec3(SEED,SEED*1.7,SEED*0.6);
        float h=dot(d,normalize(TILT));                                   // distance from the galactic plane
        float warp=fbm(d*2.2+s)*0.35;
        float band=exp(-pow((h+warp*0.6)/0.20,2.0));                       // the Milky Way
        float core=exp(-pow((h+warp*0.5)/0.07,2.0));
        float dust=smoothstep(0.05,0.55,fbm(d*7.0+s*2.0+warp*2.0));        // dark lanes through the band
        float grain=pow(max(0.0,fbm(d*42.0+s)),1.5);                       // unresolved stars along it
        float n1=fbm(d*1.6+s+warp), n2=fbm(d*3.1-s*1.3), n3=fbm(d*5.4+s*0.4);
        float neb=pow(smoothstep(0.0,0.55,n1),1.8)*0.9+pow(smoothstep(0.12,0.6,n2),2.0)*0.45;  // nebula clouds, dark gaps between
        vec3 col=mix(A,B,smoothstep(-0.2,0.4,n2)); col=mix(col,C,smoothstep(0.1,0.5,n3));
        vec3 c=col*neb*(0.6+1.1*band);
        c+=BAND*(band*0.07+core*0.13)*(1.0-dust*0.9);
        c+=BAND*grain*band*0.22*(1.0-dust*0.75);
        c+=(fract(sin(dot(d.xy*917.0+d.z,vec2(12.9898,78.233)))*43758.5453)-0.5)/255.0;  // dither: no banding
        gl_FragColor=vec4(max(c,0.0),1.0); }`});
  sc.add(new THREE.Mesh(new THREE.SphereGeometry(10,64,32),mat));
  const v3=a=>new THREE.Vector3(...a);
  return { texture:rt.texture, bake(sys){ const L=SKY_LOOK[sys]||SKY_LOOK.Stanton, u=mat.uniforms;
      u.A.value=v3(L.a); u.B.value=v3(L.b); u.C.value=v3(L.c); u.BAND.value=v3(L.band); u.TILT.value=v3(L.tilt); u.SEED.value=L.seed;
      cam.update(renderer,sc); this.tilt=L.tilt; } };
})();

// The stars: a fixed sphere of points that travels with the camera. Most are faint pinpricks; they
// crowd toward the galactic band, take a real star's colour (blue-white to red), and the brightest
// few get a soft glow and twinkle a little.
const STAR_COLORS=[[0.66,0.76,1.0,0.10],[0.84,0.89,1.0,0.22],[1.0,0.98,0.95,0.30],[1.0,0.92,0.78,0.20],[1.0,0.78,0.58,0.12],[1.0,0.62,0.48,0.06]];
const starfield=(()=>{ const n=22000, R=1e12, pos=new Float32Array(n*3), col=new Float32Array(n*3), size=new Float32Array(n), ph=new Float32Array(n); let seed=7;
  const rnd=()=>{ seed=(seed*16807)%2147483647; return seed/2147483647; };
  for(let i=0;i<n;i++){
    let x,y,z; const u=rnd()*2-1, th=rnd()*Math.PI*2, r=Math.sqrt(1-u*u); x=r*Math.cos(th); y=r*Math.sin(th); z=u;
    if(rnd()<0.6){ z=(rnd()+rnd()+rnd()-1.5)*0.17; const l=Math.hypot(x,y,z); x/=l; y/=l; z/=l; }   // into the band (tilted later)
    pos.set([x*R,y*R,z*R],i*3);
    let pick=rnd(), c=STAR_COLORS[0]; for(const sc of STAR_COLORS){ if((pick-=sc[3])<=0){ c=sc; break; } }
    const m=Math.pow(rnd(),9), b=0.28+0.72*Math.pow(rnd(),2.2);                // most faint, a few bright
    col.set([c[0]*b,c[1]*b,c[2]*b],i*3); size[i]=1.15+m*7.0+b*1.0; ph[i]=rnd()*6.283; }
  const g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.BufferAttribute(pos,3)); g.setAttribute("color",new THREE.BufferAttribute(col,3));
  g.setAttribute("size",new THREE.BufferAttribute(size,1)); g.setAttribute("phase",new THREE.BufferAttribute(ph,1));
  const mat=new THREE.ShaderMaterial({transparent:true, depthWrite:false, blending:THREE.AdditiveBlending, uniforms:{T:{value:0},PR:{value:1}},
    vertexShader:`#include <common>
      #include <logdepthbuf_pars_vertex>
      attribute float size; attribute float phase; attribute vec3 color; uniform float T,PR; varying vec3 vC; varying float vS;
      void main(){ float tw=size>3.0?0.82+0.18*sin(T*(1.3+fract(phase)*1.7)+phase*7.0):1.0; vC=color*tw; vS=size;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_PointSize=size*PR;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader:`#include <common>
      #include <logdepthbuf_pars_fragment>
      varying vec3 vC; varying float vS;
      void main(){
        #include <logdepthbuf_fragment>
        float d=length(gl_PointCoord-0.5)*2.0; if(d>1.0) discard;
        float core=exp(-d*d*(vS>3.0?14.0:5.0)), halo=vS>3.0?exp(-d*3.2)*0.35:0.0;
        gl_FragColor=vec4(vC*(core+halo),1.0); }`});
  const p=new THREE.Points(g,mat); p.frustumCulled=false; p.renderOrder=-5; scene.add(p); return p; })();
function setSky(sys){
  sky.bake(sys);
  // Lay the stars' band along the backdrop's Milky Way: their crowded plane (z) turned to its tilt
  const t=new THREE.Vector3(...sky.tilt).normalize(); starfield.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),t);
  scene.background=S.show.sky?sky.texture:null; }

// The stars as the game shows them: the light is far brighter than the exposure, so the disc burns out to white and
// melts into its own glow, with no hard edge and no orange ball. What differs from star to star is the tint: Stanton
// a clean white, Pyro a warm white in an amber haze, Nyx blue-white with a cold halo.
//   core: the disc; rim: the colour it falls to at its edge; glow: the light round it (all linear light)
//   reach: how far the glow carries; soft: how quickly it falls off right at the edge
// core and rim come from the game's own sun entities (stantonstar, pyrostar and nyxstar.socpak, 5.0): Stanton's light
// is plain white, Pyro's sRGB 255 219 195, Nyx's 240 251 255. The glow is that light in each system's haze, matched to
// how it looks in game. A disc's edge is between that light and the star's own material colour (star_g5v, m4v, f2v_class1:
// 1 .905 .807, 1 .497 .198, white). Only Nyx's material has a surface texture (tools/build_stars.py: ui/planets/stars.js).
const STAR_LOOK={
  Stanton: {core:[1.00,1.00,1.00], rim:[1.00,0.952,0.904], glow:[0.95,0.95,0.90], reach:1.00, soft:3.2},
  Pyrostar:{core:[1.00,0.93,0.88],  rim:[1.00,0.60,0.37], glow:[1.00,0.58,0.22], reach:1.15, soft:2.6},
  Nyx:     {core:[0.97,0.99,1.00],  rim:[0.871,0.965,1.00], glow:[0.46,0.80,0.92], reach:1.10, soft:2.9}};
const starLook=b=>({...(STAR_LOOK[b.name]||STAR_LOOK.Stanton),jpg:(window.QSTARS?.[b.name]||window.QSTARS?.[b.system]||{}).jpg});
const SUN_GLSL_V=`#include <common>
  #include <logdepthbuf_pars_vertex>
  varying vec3 vN, vV, vP; varying float vD;
  void main(){ vP=normalize(position); vec4 mv=modelViewMatrix*vec4(position,1.0); vD=length((modelViewMatrix*vec4(0.0,0.0,0.0,1.0)).xyz)/length(modelMatrix[0].xyz); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz);
    gl_Position=projectionMatrix*mv;
    #include <logdepthbuf_vertex>
  }`;
function sunMaterial(L){
  const m=new THREE.ShaderMaterial({uniforms:{T:{value:0},CORE:{value:new THREE.Vector3(...L.core)},RIM:{value:new THREE.Vector3(...L.rim)},
      SMAP:{value:null},HASS:{value:0}}, vertexShader:SUN_GLSL_V,
    fragmentShader:`#include <common>
      #include <logdepthbuf_pars_fragment>
      varying vec3 vN, vV, vP; varying float vD; uniform float T, HASS; uniform vec3 CORE, RIM; uniform sampler2D SMAP;${NOISE_GLSL}
      float surf(vec3 p){ vec3 w=pow(abs(p),vec3(4.0)); w/=w.x+w.y+w.z;                  // the game's surface texture, from three sides (no seam or poles)
        float d=T*0.0006; vec3 l=vec3(0.299,0.587,0.114);
        return dot(texture2D(SMAP,p.yz*1.5+d).rgb,l)*w.x+dot(texture2D(SMAP,p.zx*1.5-d).rgb,l)*w.y+dot(texture2D(SMAP,p.xy*1.5+d).rgb,l)*w.z; }
      void main(){
        #include <logdepthbuf_fragment>
        float mu=clamp(dot(normalize(vN),normalize(vV)),0.0,1.0);
        float cells=HASS>0.5?surf(vP):(fbm(vP*22.0-vec3(T*0.03))*0.5+0.5)*0.7+(fbm(vP*7.0+vec3(0.0,0.0,T*0.015))*0.5+0.5)*0.3;
        // burnt out from afar; close to, the exposure comes down (as your eyes' would), and the star's own colour and
        // its surface start to show, most toward the edge
        float close_=1.0-smoothstep(3.0,11.0,vD), edge=pow(1.0-mu,1.7);
        vec3 c=mix(CORE,RIM,edge*(0.30+0.25*close_)+0.16*close_)*(1.22-0.24*close_);
        c*=1.0+(cells-0.5)*(0.04+0.34*close_);
        gl_FragColor=vec4(c,1.0);
        #include <colorspace_fragment>
      }`});
  return m; }
// The light round the disc: one sheet facing the camera, its brightness worked out from the distance to the disc's
// edge, starting as bright as the disc itself, so there is no line between the two.
const GLOW_K=11;                       // the sheet reaches this many star radii from the middle
function sunGlowMaterial(L){
  return new THREE.ShaderMaterial({transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
    uniforms:{GLOW:{value:new THREE.Vector3(...L.glow)},RIM:{value:new THREE.Vector3(...L.rim)},REACH:{value:L.reach},SOFT:{value:L.soft}},
    vertexShader:`#include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec2 vQ; varying float vD;
      void main(){ vQ=position.xy; vec4 c=modelViewMatrix*vec4(0.0,0.0,0.0,1.0); float s=length(modelMatrix[0].xyz);
        // the disc is seen a little larger than its radius from close by: the sheet is sized to the edge you see
        float d=length(c.xyz); vD=d/s; float k=d>s*1.02?d/sqrt(d*d-s*s):5.0; vec3 z=normalize(-c.xyz), x=normalize(cross(vec3(0.0,1.0,0.0),z)), y=cross(z,x);
        gl_Position=projectionMatrix*vec4(c.xyz+(x*position.x+y*position.y)*s*k,1.0);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader:`#include <common>
      #include <logdepthbuf_pars_fragment>
      varying vec2 vQ; varying float vD; uniform vec3 GLOW, RIM; uniform float REACH, SOFT;
      void main(){
        #include <logdepthbuf_fragment>
        float r=length(vQ), t=max(r-1.0,0.0); if(r>${GLOW_K.toFixed(1)}) discard;
        float near=exp(-t*SOFT*2.6), mid=0.30*exp(-t*1.25/REACH), far=0.055/(1.0+t*t*0.6/REACH);
        float out_=1.0-smoothstep(${(GLOW_K*0.45).toFixed(1)},${GLOW_K.toFixed(1)},r);
        float dim=smoothstep(1.5,12.0,vD); vec3 c=(mix(RIM,vec3(1.0),0.35)*near*0.95*(0.6+0.4*dim)+(mix(RIM,GLOW,0.6)*mid+GLOW*far)*(0.25+0.75*dim))*out_;
        c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-0.5)/255.0;     // dither: no banding
        gl_FragColor=vec4(max(c,0.0),1.0);
        #include <colorspace_fragment>
      }`}); }
// From far off the disc is smaller than a pixel: a soft point of light of a fixed size on screen stands in for it
function starPointTexture(L){ const N=256, c=document.createElement("canvas"); c.width=c.height=N; const x=c.getContext("2d");
  const s=v=>v.map(k=>Math.round(255*Math.pow(Math.min(1,k),1/2.2))).join(","), g=x.createRadialGradient(N/2,N/2,0,N/2,N/2,N/2);
  g.addColorStop(0,`rgba(${s(L.core)},1)`); g.addColorStop(0.05,`rgba(${s(L.core)},.95)`); g.addColorStop(0.12,`rgba(${s(L.rim)},.42)`);
  g.addColorStop(0.28,`rgba(${s(L.glow)},.13)`); g.addColorStop(0.6,`rgba(${s(L.glow)},.035)`); g.addColorStop(1,`rgba(${s(L.glow)},0)`);
  x.fillStyle=g; x.fillRect(0,0,N,N); const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; return t; }
async function applyStarMap(b,mat){ await planetStars; const P=starLook(b); if(!P.jpg) return;
  const img=new Image(); img.src="data:image/jpeg;base64,"+P.jpg; try{ await img.decode(); }catch(_){ return; }
  const t=new THREE.Texture(img); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=4; t.needsUpdate=true; mat.uniforms.SMAP.value=t; mat.uniforms.HASS.value=1; }

// =================================================================== planets
// Planets with a look of their own, drawn on the GPU and matched to how they look from orbit in game
// (Alpha 4.3): the surface is worked out from noise in the planet's own frame, so it turns with the planet;
// it's lit from where the star really is, seen through the planet's own hazy atmosphere, with a glowing
// rim, puffy clouds that cast light and shade, and the lights of its real cities on the night side (placed
// at their real positions, so they're dark or lit exactly when they are in game). Planets not listed keep
// the simpler painted look.
//   haze: how much of the surface the atmosphere veils (0-1), hazeCol its colour; atmo: the rim's colour
const PLANET_LOOK={
  ArcCorp:   {type:1, atmo:[0.55,0.90,0.88], haze:0.36, hazeCol:[0.62,0.78,0.76], clouds:0.17, cloudCol:[0.84,0.93,0.91], cityR:0.07, seed:2.1},
  Hurston:   {type:2, atmo:[0.78,0.93,0.90], haze:0.52, hazeCol:[0.80,0.86,0.83], clouds:0.24, cloudCol:[0.92,0.90,0.83], cityR:0.08, seed:5.3},
  Crusader:  {type:3, atmo:[0.55,0.85,0.95], haze:0.18, hazeCol:[0.86,0.92,0.95], clouds:0.0,  cloudCol:[1,1,1],          cityR:0.012, seed:7.7},
  microTech: {type:4, atmo:[0.62,0.80,1.00], haze:0.14, hazeCol:[0.85,0.90,1.00], clouds:0.16, cloudCol:[0.97,0.98,1.00], cityR:0.06, seed:3.9},
  // terraformed (oxygen-nitrogen air, oceans, cloud cover in the game's files); its colours are the game's own
  // map (ui/planets/Nyx I.js), the type only shows until that has loaded
  "Nyx I":   {type:2, atmo:[0.52,0.76,1.00], haze:0.16, hazeCol:[0.80,0.88,0.96], clouds:0.20, cloudCol:[0.95,0.96,0.97], cityR:0.0, seed:6.4}};
const PLANET_MATS=[];          // their materials, for the sun's position and time each frame
const PLANET_V=`#include <common>
  #include <logdepthbuf_pars_vertex>
  uniform vec3 SUN; varying vec3 vP, vW, vN, vL, vE;
  void main(){ vP=normalize(position); vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal);
    vec3 e=vec3(-position.y,position.x,0.0); vE=mat3(modelMatrix)*(dot(e,e)>1e-12?normalize(e):vec3(1.0,0.0,0.0));   // east (relief maps)
    vL=normalize(transpose(mat3(modelMatrix))*(SUN-w.xyz));            // toward the sun, in the planet's own frame
    gl_Position=projectionMatrix*viewMatrix*w;
    #include <logdepthbuf_vertex>
  }`;
const PLANET_F=`#include <common>
  #include <logdepthbuf_pars_fragment>
  varying vec3 vP, vW, vN, vL; uniform vec3 SUN, ATMO, HAZEC; uniform float T, SEED, HAZE, CITYR; uniform int TYPE;
  uniform sampler2D CLT0, CLT1; uniform vec4 CLD[2]; uniform vec4 CLE[2]; uniform sampler2D MAP; uniform float HASMAP; uniform vec2 MAPOFF;
  varying vec3 vE; uniform sampler2D NMAP; uniform float HASNMAP, NSTR; uniform vec2 NMAPOFF; uniform sampler2D LMAP; uniform float HASLMAP; uniform vec2 LMAPOFF;${NOISE_GLSL}
  // any whole-world map laid out like the colour maps (the relief map: tools/build_extras.py)
  vec3 mapAt(sampler2D T, vec2 OFF, vec3 p){
    float lon=atan(p.y,p.x)/6.28318531, v=asin(clamp(p.z,-1.0,1.0))/3.14159265+0.5+OFF.y;
    float u1=fract(lon+OFF.x), u2=fract(lon+OFF.x+0.5)-0.5;
    vec2 a1=vec2(dFdx(u1),dFdy(u1)), a2=vec2(dFdx(u2),dFdy(u2)); bool b=dot(a2,a2)<dot(a1,a1);
    vec2 a=b?a2:a1; return textureGrad(T,vec2(b?u2:u1,v),vec2(a.x,dFdx(v)),vec2(a.y,dFdy(v))).rgb; }
  // The game's own colour map of the planet (ui/planets/<Body>.js): longitude 0 at the left, north at the
  // top. Read with the derivatives of whichever of two longitude ranges is smooth here, so the line where
  // the map's ends meet doesn't show.
  vec3 mapColor(vec3 p){
    float lon=atan(p.y,p.x)/6.28318531, v=asin(clamp(p.z,-1.0,1.0))/3.14159265+0.5+MAPOFF.y;
    float u1=fract(lon+MAPOFF.x), u2=fract(lon+MAPOFF.x+0.5)-0.5;
    vec2 a1=vec2(dFdx(u1),dFdy(u1)), a2=vec2(dFdx(u2),dFdy(u2)); bool b=dot(a2,a2)<dot(a1,a1);
    vec2 a=b?a2:a1; return textureGrad(MAP,vec2(b?u2:u1,v),vec2(a.x,dFdx(v)),vec2(a.y,dFdy(v))).rgb; }
  float h1(vec3 p){ return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453); }
  float ridge(vec3 p){ return 1.0-abs(fbm(p)*2.0); }
  // Lights scattered like a city seen from orbit: many small points in clusters. Up close they're points;
  // once they're too small on screen they blend into their average glow (no flicker).
  float speckle(vec3 p, float k, float th){ float f=1.0-smoothstep(0.25,0.9,length(fwidth(p*k)));
    return mix(1.0-th, step(th,h1(floor(p*k))), f); }
  // Round points of light, one at a random spot in some of the cells; fade to their average glow when a
  // cell gets smaller than a couple of pixels
  float dots(vec3 p, float k, float th){ vec3 q=p*k, c=floor(q), f=fract(q); float h=h1(c);
    vec3 o=vec3(h1(c+1.3),h1(c+2.7),h1(c+5.1))*0.5+0.25; float pix=length(fwidth(q));
    float r=max(0.16,pix*0.9), d=step(th,h)*smoothstep(r,r*0.35,length(f-o))*(0.6+0.8*h1(c+9.7));
    return mix((1.0-th)*0.08,d,1.0-smoothstep(0.35,0.7,pix)); }
  // A city's night lights, from its real buildings (ui/citylights/<City>.js): t holds how much is built at
  // each spot (about 65 m a texel); d = the city's direction (planet-local), d.w = planet radius / the grid's
  // size; e = east there, e.w = planet radius / 45 m.
  // Like the game seen from above: crisp separate points, not lit blocks. Windows in clusters over the
  // buildings, rows of street lamps along the roads, and an even scatter of lamps over the ground between
  // the districts. Each point decides once (at its own spot) whether it's lit, so points never get cut by a
  // building's edge, and points stay about a pixel or two across: further out, the lattice gets coarser
  // (fewer, merged lights) instead of smearing into a glow. From orbit they become the city's soft glow.
  // -> the light's colour (linear)
  float hash12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*0.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
  // One lattice of possible lights: spacing S metres, jitter j (0 = a perfect grid). kind 0 windows,
  // 1 road lamps, 2 lamps between districts. pm = metres per pixel. -> (brightness, colour pick)
  vec2 lampLattice(sampler2D t, vec2 x, float size, float S, float j, float pm, int kind, float salt){
    vec2 q=x/S, c=floor(q), f=fract(q);
    vec2 o=0.5+(vec2(hash12(c+salt),hash12(c+salt+17.13))-0.5)*j;
    vec2 puv=(c+o)*S/size+0.5;                                   // where this cell's light stands
    float Lp=textureLod(t,puv,0.0).r, p;
    if(kind==0){ vec2 bl=floor(puv*vec2(textureSize(t,0))/2.0);   // windows: busier buildings, more of them,
      p=smoothstep(0.035,0.30,Lp)*0.3*(0.2+1.3*hash12(bl+salt)); } // and some blocks lit up more than others
    else if(kind==1){ float Lr=textureLod(t,puv,1.0).r, L3=textureLod(t,puv,3.0).r, Lb=textureLod(t,puv,4.0).r;
      // A road: a line one texel wide. Blurring a line 4x thins it about 4x; a lone building (a blob)
      // thins far more, a district hardly at all. So lamps only where it thins like a line, near this
      // lamp's own spot, with not much built around.
      float k=Lr/max(L3,1e-4), line=smoothstep(1.4,2.2,k)*(1.0-smoothstep(9.0,13.0,k));
      p=smoothstep(0.006,0.02,Lr)*line*(1.0-smoothstep(0.022,0.045,Lb))*0.95; }
    else { float area=textureLod(t,puv,6.0).r;                   // inside the city, between the buildings
      p=0.32*smoothstep(0.02,0.08,area)*(1.0-smoothstep(0.015,0.06,Lp)); }
    float h=hash12(c+salt+5.71); if(h>=p) return vec2(0.0);
    float dpx=length((f-o)*S)/pm;                                  // distance from the light, in pixels
    float b=(0.55+0.9*hash12(c+salt+9.3))*(kind==0?0.5:1.0);
    return vec2(b*(exp(-dpx*dpx/1.1)+0.10*exp(-dpx*dpx/9.0)), hash12(c+salt+3.3)); }
  // The lattice at the right coarseness for this distance: cells at least ~4 pixels, the two nearest
  // coarseness levels crossfaded so nothing pops while you zoom.
  vec2 lampLevels(sampler2D t, vec2 x, float size, float s, float j, float pm, float minPx, int kind, float salt){
    float lv=max(0.0,log2(minPx*pm/s)), k=floor(lv), w=lv-k;
    vec2 a=lampLattice(t,x,size,s*exp2(k),j,pm,kind,salt+k*31.0), b=lampLattice(t,x,size,s*exp2(k+1.0),j,pm,kind,salt+(k+1.0)*31.0);
    return vec2(mix(a.x,b.x,smoothstep(0.0,1.0,w)), a.x>b.x?a.y:b.y); }
  vec3 cityLights(sampler2D t, vec4 d, vec4 e){
    if(d.w<=0.0) return vec3(0.0); float c=dot(vP,d.xyz); if(c<0.9) return vec3(0.0);
    vec3 n=cross(d.xyz,e.xyz); vec2 uv=vec2(0.5+dot(vP,e.xyz)/c*d.w, 0.5-dot(vP,n)/c*d.w);
    if(any(lessThan(uv,vec2(0.0)))||any(greaterThan(uv,vec2(1.0)))) return vec3(0.0);
    if(textureLod(t,uv,7.0).r<0.002) return vec3(0.0);            // nowhere near the city
    float size=45.0*e.w/d.w;                                         // the grid's size in metres
    vec2 x=(uv-0.5)*size; float pm=max(length(fwidth(x)),0.05);
    vec2 w=lampLevels(t,x,size,22.0,0.75,pm,2.6,0,0.0);                  // windows
    vec2 r=lampLevels(t,x,size,40.0,0.12,pm,8.0,1,101.0);               // road lamps, evenly spaced
    vec2 s=lampLevels(t,x,size,360.0,0.45,pm,11.0,2,211.0);              // lamps between the districts
    vec3 cream=vec3(1.0,0.86,0.64), white=vec3(0.92,0.95,1.0), cyan=vec3(0.35,0.85,1.0), red=vec3(1.0,0.28,0.2);
    vec3 wc=w.y<0.03?cyan:w.y<0.045?red:w.y<0.4?white:cream;         // the odd sign or beacon among the windows
    vec3 col=wc*w.x*1.5+cream*r.x*1.3+mix(cream,white,s.y)*s.x*1.2;
    // The buildings themselves, faintly lit: the districts' shapes show between their lights
    float Lf=textureLod(t,uv,max(0.0,log2(pm/65.0))).r;
    col+=vec3(0.75,0.70,0.62)*Lf*0.10;
    // From far off the points are too few to show the city: its soft glow takes over.
    float far=smoothstep(40.0,300.0,pm), g=textureLod(t,uv,clamp(log2(pm/65.0),0.0,8.0)).r;
    col+=cream*g*g*far*2.2;
    return col; }
  // ArcCorp: rose-grey city crust under a teal haze (only until the game's own map has loaded). It has no lights of
  // its own here: the ones on its night side are the game's (cityLights, and the planet's light map below).
  vec3 arccorp(vec3 p){ vec3 s=vec3(SEED);
    float big=fbm(p*1.8+s), mid=fbm(p*6.0-s), fine=fbm(p*40.0+s), grain=fbm(p*160.0);
    vec3 col=mix(vec3(0.60,0.48,0.51),vec3(0.70,0.57,0.57),smoothstep(-0.3,0.3,big));
    col=mix(col,vec3(0.48,0.40,0.45),smoothstep(0.05,0.4,mid)*0.55);
    col=mix(col,vec3(0.70,0.62,0.58),smoothstep(0.2,0.5,fbm(p*14.0+s*2.0))*0.4);
    return col*(0.86+0.16*fine+0.14*grain); }
  // Hurston: maroon, rose and ochre ground with dark patches (only until the game's own map has loaded)
  vec3 hurston(vec3 p){ vec3 s=vec3(SEED);
    float w=fbm(p*1.6+s)*0.7, n=fbm(p*2.6+s+w), d=fbm(p*8.0-s+w*2.0), e=fbm(p*30.0+w*3.0);
    vec3 col=mix(vec3(0.46,0.28,0.30),vec3(0.60,0.42,0.33),smoothstep(-0.3,0.3,n));
    col=mix(col,vec3(0.66,0.50,0.34),smoothstep(0.15,0.45,d)*0.55);                           // ochre
    col=mix(col,vec3(0.26,0.17,0.19),smoothstep(0.25,0.5,fbm(p*4.5-s*1.7+w))*0.6);           // dark ground
    return col*(0.85+0.25*(e*0.5+0.5)); }
  // Crusader: cream gas giant with streaky rose-mauve patches along its bands
  vec3 crusader(vec3 p){ vec3 s=vec3(SEED);
    float warp=fbm(p*vec3(2.0,2.0,5.0)+s+vec3(T*0.003,0.0,0.0))*0.28;
    float lat=p.z+warp*0.5, band=sin(lat*10.0+fbm(p*2.4)*2.6)*0.5+0.5;
    float patchN=fbm(vec3(p.xy*6.0,p.z*30.0)+s+vec3(warp*6.0));                               // stretched along the bands
    float pink=smoothstep(-0.06,0.08,patchN)*smoothstep(0.15,0.55,band), deep=smoothstep(0.12,0.26,patchN)*pink;
    vec3 col=mix(vec3(0.95,0.93,0.86),vec3(0.83,0.81,0.88),smoothstep(-0.1,0.4,fbm(p*3.0-s+warp*2.0))*0.6);
    col=mix(col,vec3(0.86,0.60,0.66),pink*0.8);
    col=mix(col,vec3(0.76,0.46,0.56),deep*0.7);
    col*=0.95+0.08*fbm(p*36.0+vec3(warp*10.0));                                                 // fine swirls
    return col; }
  // microTech: snow with broad blue-lavender lowlands
  vec3 microtech(vec3 p){ vec3 s=vec3(SEED);
    float w=fbm(p*1.8+s)*0.55, n=fbm(p*2.6+s+w)+fbm(p*9.0-s+w)*0.25;
    float low=smoothstep(0.0,0.04,-n+0.05);
    float isl=smoothstep(0.16,0.24,fbm(p*14.0+s*2.0))*low;                                     // snow islands in the lowlands
    vec3 blue=mix(vec3(0.57,0.65,0.85),vec3(0.70,0.76,0.92),smoothstep(-0.2,0.3,fbm(p*6.0+s)));
    vec3 col=mix(vec3(0.95,0.94,0.95),blue,low*(1.0-isl*0.8));
    col*=0.95+0.07*fbm(p*40.0+w);
    return col; }
  void main(){
    #include <logdepthbuf_fragment>
    vec3 N=normalize(vN), L=normalize(SUN-vW), V=normalize(cameraPosition-vW);
    vec3 alb;
    if(TYPE==1) alb=arccorp(vP); else if(TYPE==2) alb=hurston(vP); else if(TYPE==3) alb=crusader(vP); else if(TYPE==5) alb=vec3(0.35); else alb=microtech(vP);
    if(HASMAP>0.5){ alb=mapColor(vP)*(0.95+0.10*fbm(vP*160.0)); }   // the real map
    alb=pow(alb,vec3(2.2));
    float nl=dot(N,L), day=smoothstep(-0.12,0.18,nl), diff=max(nl,0.0), nv=max(dot(N,V),0.0);
    // relief: the ground's own slope (red east, green north, blue up) tilts the light it gets
    vec3 rn=mapAt(NMAP,NMAPOFF,vP)*2.0-1.0;
    if(HASNMAP>0.5){ vec3 E=normalize(vE-N*dot(vE,N)), No=cross(N,E); vec3 NR=normalize(N*max(rn.z,0.05)+(E*rn.x+No*rn.y)*NSTR);
      diff=max(dot(NR,L),0.0)*smoothstep(-0.08,0.06,nl); }
    vec3 c=alb*(0.0025+1.0*diff);
    // the atmosphere: a veil over the whole disc, thicker toward the edge, lit by the sun
    float hz=HAZE*(0.35+0.65*pow(1.0-nv,1.4)), hl=smoothstep(-0.15,0.6,nl);
    c=mix(c,pow(HAZEC,vec3(2.2))*(0.02+0.95*hl),hz);
    c=mix(c,pow(ATMO,vec3(2.2))*(0.15+0.9*diff),pow(1.0-nv,3.5)*0.6*day);
    // the cities' night lights, where their real buildings are
    vec3 cityCol=cityLights(CLT0,CLD[0],CLE[0])+cityLights(CLT1,CLD[1],CLE[1]);   // each city's own lights, coloured
    // the rest of the planet's: its light fixtures as the game places them all round the globe, and any night-light
    // map the game has for it (tools/build_arccorp.py -> planets/<Body>.lights.js). None without that file.
    if(HASLMAP>0.5){ vec3 lm=mapAt(LMAP,LMAPOFF,vP); cityCol+=vec3(1.0,0.86,0.64)*lm.r*lm.r*1.6; }
    c+=cityCol*(1.0-day)*(1.0-hz*0.4);
    gl_FragColor=vec4(c,1.0);
    #include <colorspace_fragment>
  }`;
function planetMaterial(look){
  const m=new THREE.ShaderMaterial({uniforms:{SUN:{value:new THREE.Vector3()},T:{value:0},SEED:{value:look.seed},TYPE:{value:look.type},
    ATMO:{value:new THREE.Vector3(...look.atmo)},HAZE:{value:look.haze},HAZEC:{value:new THREE.Vector3(...look.hazeCol)},CITYR:{value:look.cityR},
    CLT0:{value:null},CLT1:{value:null},CLD:{value:[new THREE.Vector4(),new THREE.Vector4()]},CLE:{value:[new THREE.Vector4(1,0,0,0),new THREE.Vector4(1,0,0,0)]},
    MAP:{value:null},HASMAP:{value:0},MAPOFF:{value:new THREE.Vector2()},
    NMAP:{value:null},HASNMAP:{value:0},NMAPOFF:{value:new THREE.Vector2()},NSTR:{value:1},
    LMAP:{value:null},HASLMAP:{value:0},LMAPOFF:{value:new THREE.Vector2()}},
    vertexShader:PLANET_V, fragmentShader:PLANET_F});
  PLANET_MATS.push(m); return m; }
// The glow around the planet: a bright rim along the lit edge fading out into space
function atmosphereMaterial(look){
  const m=new THREE.ShaderMaterial({transparent:true, depthWrite:false, side:THREE.BackSide, blending:THREE.AdditiveBlending,
    uniforms:{SUN:{value:new THREE.Vector3()},ATMO:{value:new THREE.Vector3(...look.atmo)},K:{value:0.55+look.haze}}, vertexShader:PLANET_V,
    fragmentShader:`#include <common>
      #include <logdepthbuf_pars_fragment>
      varying vec3 vP, vW, vN, vL; uniform vec3 SUN, ATMO; uniform float K;
      void main(){
        #include <logdepthbuf_fragment>
        vec3 N=normalize(vN), L=normalize(SUN-vW), V=normalize(cameraPosition-vW);
        float lit=smoothstep(-0.35,0.45,dot(N,L));
        float t=clamp(-dot(N,V)/0.29,0.0,1.0), a=pow(t,2.4);
        gl_FragColor=vec4(pow(ATMO,vec3(2.2))*a*lit*0.9*K,1.0);
        #include <colorspace_fragment>
      }`});
  PLANET_MATS.push(m); return m; }
// Clouds: puffy patches with a lit top and a shaded side away from the sun
function cloudMaterial(look){
  const m=new THREE.ShaderMaterial({transparent:true, depthWrite:false,
    uniforms:{SUN:{value:new THREE.Vector3()},T:{value:0},SEED:{value:look.seed+11.0},COV:{value:look.clouds},COL:{value:new THREE.Vector3(...look.cloudCol)},
      CMAP:{value:null},HASCMAP:{value:0},CMAPOFF:{value:new THREE.Vector2()}},
    vertexShader:PLANET_V, fragmentShader:`#include <common>
      #include <logdepthbuf_pars_fragment>
      varying vec3 vP, vW, vN, vL; uniform vec3 SUN, COL; uniform float T, SEED, COV;
      uniform sampler2D CMAP; uniform float HASCMAP; uniform vec2 CMAPOFF;${NOISE_GLSL}
      // the game's own cloud cover (ui/planets/<Body>.js, its red channel), laid out like the colour maps
      float cover(vec3 p){ float lon=atan(p.y,p.x)/6.28318531, v=asin(clamp(p.z,-1.0,1.0))/3.14159265+0.5+CMAPOFF.y;
        float u1=fract(lon+CMAPOFF.x), u2=fract(lon+CMAPOFF.x+0.5)-0.5;
        vec2 a1=vec2(dFdx(u1),dFdy(u1)), a2=vec2(dFdx(u2),dFdy(u2)); bool b=dot(a2,a2)<dot(a1,a1);
        vec2 a=b?a2:a1; return textureGrad(CMAP,vec2(b?u2:u1,v),vec2(a.x,dFdx(v)),vec2(a.y,dFdy(v))).r; }
      float dens(vec3 p){ float w=fbm(p*2.6+vec3(SEED))*0.55;
        float n=fbm(p*9.0+vec3(SEED)+w)*0.9+fbm(p*3.0-vec3(SEED))*0.35+((1.0-abs(fbm(p*30.0+w*3.0)))-0.75)*0.38+fbm(p*80.0)*0.08;
        float th=0.60-COV*0.22; return smoothstep(th-0.02,th+0.05,n*0.5+0.5); }
      void main(){
        #include <logdepthbuf_fragment>
        float a=T*0.0003; vec3 p=vec3(vP.x*cos(a)-vP.y*sin(a), vP.x*sin(a)+vP.y*cos(a), vP.z);    // they drift slowly
        vec3 l=vec3(vL.x*cos(a)-vL.y*sin(a), vL.x*sin(a)+vL.y*cos(a), vL.z);
        float d, shade;
        if(HASCMAP>0.5){ d=cover(p); float d2=cover(p+l*0.008); if(d<0.01) discard; shade=clamp(1.0-(d2-d)*2.2,0.3,1.0); }
        else { d=dens(p); if(d<0.01) discard; shade=clamp(1.0-(dens(p+l*0.008)-d)*2.2,0.3,1.0); }                                   // denser toward the sun: in shadow
        shade*=0.66+0.34*(1.0-abs(fbm(p*55.0)))*(0.8+0.2*fbm(p*140.0));                             // puffy texture
        vec3 N=normalize(vN), L=normalize(SUN-vW); float diff=max(dot(N,L),0.0);
        float day=smoothstep(-0.15,0.2,dot(N,L));
        gl_FragColor=vec4(pow(COL,vec3(2.2))*vec3(0.92,0.96,1.0)*(0.004+diff*mix(0.55,1.0,shade)),d*0.92*mix(0.35,1.0,day));
        #include <colorspace_fragment>
      }`});
  PLANET_MATS.push(m); return m; }
// Night lights: only where a city's real buildings are (ui/citylights/<City>.js, baked by tools/city_lights.py
// from ui/cities), up to two per planet. A city without a 3D layout yet shows none.
const CITYLIGHT={};
const cityLightIndex=mapFile("citylights/index.js",()=>Array.isArray(window.QCITYLIGHTS_INDEX)?window.QCITYLIGHTS_INDEX:null);
async function applyCityLights(b,mat,n=0){ if(!mat?.uniforms?.CLD) return;
  const list=await cityLightIndex(); let slot=0; if(list===undefined) return mapAgain(applyCityLights,b,mat,n);
  for(const {city,file} of list){ if(slot>1) break;
    if(!window.QCITYLIGHTS?.[city]) await addScript(`citylights/${encodeURIComponent(file)}.js`);
    const G=window.QCITYLIGHTS?.[city], L=S.locMap?.[city]; if(!G){ if(L?.body===b.name) mapAgain(applyCityLights,b,mat,n); continue; }
    if(G.body!==b.name||!L?.pos) continue;
    let tex=CITYLIGHT[city];
    if(!tex){
      if(G.png){ const img=new Image(); img.src="data:image/png;base64,"+G.png;              // the grid, as a greyscale PNG
        try{ await img.decode(); }catch(e){ console.warn(`citylights/${file}.js`,e); continue; }
        tex=new THREE.Texture(img); tex.flipY=false; }
      else { const bin=atob(G.b64), u8=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) u8[i]=bin.charCodeAt(i);
        tex=new THREE.DataTexture(u8,G.n,G.n,THREE.RedFormat,THREE.UnsignedByteType); }
      tex.minFilter=THREE.LinearMipmapLinearFilter; tex.magFilter=THREE.LinearFilter; tex.generateMipmaps=true; tex.anisotropy=8; tex.needsUpdate=true;
      CITYLIGHT[city]=tex; }
    const up=new THREE.Vector3(...L.pos).normalize(), east=new THREE.Vector3(0,0,1).cross(up).normalize();   // as tools/build_city.py lines the city up
    mat.uniforms["CLT"+slot].value=tex; mat.uniforms.CLD.value[slot].set(up.x,up.y,up.z,b.radius/G.size); mat.uniforms.CLE.value[slot].set(east.x,east.y,east.z,b.radius/45); slot++; } }

// The game's own colour maps (ui/planets/<Body>.js, made by tools/build_planet_textures.py), listed in
// ui/planets/index.js. A body without one keeps the look drawn here.
// A map file that didn't download (the server busy, the connection down as Quantum started) used to be given up on
// for the whole session: the planet kept the stand-in look drawn above until the next restart. Now "it isn't there"
// (null) and "it didn't arrive" (undefined) are told apart, nothing is remembered for the second, and the planet
// asks again after a while for as long as it's on the map.
const MAP_AGAIN=[6,15,40,90,240,600];                      // seconds to the next try
function mapAgain(fn,b,mat,n){ const k="again:"+fn.name; if(!(n<MAP_AGAIN.length)||!mat||mat.userData[k]) return; mat.userData[k]=true;
  setTimeout(()=>{ mat.userData[k]=false; if(sysObjs.some(o=>o.mesh.material===mat||o.clouds?.material===mat)) fn(b,mat,n+1); },MAP_AGAIN[n]*1000); }
// a small file asked for by several (an index): loaded once, kept once it's here
function mapFile(path,get){ let p=null; return ()=>p||(p=addScript(path).then(()=>{ const v=get(); if(v==null) p=null; return v??undefined; },()=>{ p=null; return undefined; })); }
const PLANET_IMG={};
function addScript(src){ return window.qLoadAsset(src); }   // server-hosted map data (see qLoadAsset)
const planetIndex=mapFile("planets/index.js",()=>Array.isArray(window.QPLANET_INDEX)?window.QPLANET_INDEX:null);
// The stars' own look from the game files, where the server has it (asked for only when the index lists it)
const planetStars=planetIndex().then(L=>L?.includes("stars")?addScript("planets/stars.js"):null).catch(()=>null);
// -> the body's colour map, null when there's none for it, undefined when it couldn't be fetched this time
function planetImage(name){
  return PLANET_IMG[name]||(PLANET_IMG[name]=(async()=>{
    const L=await planetIndex(); if(L===undefined) return undefined; if(!L.includes(name)) return null;
    if(!window.QPLANET?.[name]) await addScript(`planets/${encodeURIComponent(name)}.js`);
    const P=window.QPLANET?.[name]; if(!P?.jpg) return undefined;
    const img=new Image(); img.src="data:image/jpeg;base64,"+P.jpg;
    try{ await img.decode(); }catch(e){ console.warn(`planets/${name}.js`,e); return null; }
    let cimg=null;
    if(P.clouds){ cimg=new Image(); cimg.src="data:image/jpeg;base64,"+P.clouds;
      try{ await cimg.decode(); }catch(e){ console.warn(`planets/${name}.js clouds`,e); cimg=null; } }
    delete P.jpg; delete P.clouds; return {img,du:P.du||0,dv:P.dv||0,cimg,cdu:P.cdu||0,cdv:P.cdv||0}; })()
    .catch(()=>undefined).then(v=>{ if(v===undefined) delete PLANET_IMG[name]; return v; })); }
// Where a whole planet's lights are at night (planets/<Body>.lights.js, tools/build_arccorp.py)
async function applyNightMap(b,mat,n=0){ if(!mat?.uniforms?.LMAP) return; const key=b.name+".lights", L=await planetIndex();
  if(L===undefined) return mapAgain(applyNightMap,b,mat,n); if(!L.includes(key)) return;
  if(!window.QNIGHT?.[b.name]) await addScript(`planets/${encodeURIComponent(key)}.js`);
  const P=window.QNIGHT?.[b.name]; if(!P?.png) return mapAgain(applyNightMap,b,mat,n);
  const img=new Image(); img.src="data:image/png;base64,"+P.png; try{ await img.decode(); }catch(e){ console.warn(key,e); return; }
  const t=new THREE.Texture(img); t.wrapS=THREE.RepeatWrapping; t.anisotropy=8; t.needsUpdate=true;
  mat.uniforms.LMAP.value=t; mat.uniforms.HASLMAP.value=1; mat.uniforms.LMAPOFF.value.set(P.du||0,P.dv||0); }
async function applyCloudMap(b,mat,n=0){
  const m=await planetImage(b.name); if(m===undefined) return mapAgain(applyCloudMap,b,mat,n); if(!m?.cimg||!mat?.uniforms?.CMAP) return;
  const tex=new THREE.Texture(m.cimg); tex.wrapS=THREE.RepeatWrapping; tex.anisotropy=4; tex.needsUpdate=true;
  mat.uniforms.CMAP.value=tex; mat.uniforms.HASCMAP.value=1; mat.uniforms.CMAPOFF.value.set(m.cdu,m.cdv); }
// Looks worked out from the game's own atmosphere and cloud settings (tools/build_lut_colours.py ->
// ui/planets/looks.js), for the bodies without a hand-made one above (Pyro's). When they arrive after the
// system is already drawn, it's drawn again so they show.
const planetLooks=addScript("planets/looks.js").then(()=>window.QPLANET_LOOKS||{},()=>({}));
function lookOf(b){ return PLANET_LOOK[b.name]||window.QPLANET_LOOKS?.[b.name]||null; }
// A look or ring that arrives after the system is drawn needs it drawn again. Never while the splash is up: start-up
// waits for these files before its first draw (main.js), and rebuilding then would dispose the planets' materials
// while renderer.compileAsync is still waiting on them, which leaves its promise hanging (an endless splash).
function rebuildForAssets(){ try{ if(!sysObjs.length) return; if(S.splashUp){ S.rebuildAfterSplash=true; return; } buildSystem(); }
  catch(e){ console.warn("planet looks/extras",e); } }
planetLooks.then(L=>{ if(sysObjs.some(o=>!PLANET_LOOK[o.b.name]&&L[o.b.name])) rebuildForAssets(); });
// Relief and rings from the game files (tools/build_extras.py -> ui/planets/extras.js, <Body>.relief.js)
const planetExtras=addScript("planets/extras.js").then(()=>window.QPLANET_EXTRAS||{},()=>({}));
planetStars.then(()=>{ if(window.QSTARS&&sysObjs.some(o=>o.b.kind==="star")) rebuildForAssets(); });
planetExtras.then(X=>{ if(sysObjs.some(o=>X[o.b.name]?.rings?.length)) rebuildForAssets(); });
// Either of those two not having arrived at start-up: asked for once more a little later
setTimeout(async()=>{ await Promise.allSettled([planetLooks,planetExtras]); const had=!!window.QPLANET_LOOKS&&!!window.QPLANET_EXTRAS; if(had) return;
  if(!window.QPLANET_LOOKS) await addScript("planets/looks.js"); if(!window.QPLANET_EXTRAS) await addScript("planets/extras.js");
  if(window.QPLANET_LOOKS||window.QPLANET_EXTRAS) rebuildForAssets(); },20000);
const RELIEF_IMG={};
function reliefImage(name){
  return RELIEF_IMG[name]||(RELIEF_IMG[name]=(async()=>{
    await planetExtras; if(!window.QPLANET_EXTRAS?.[name]?.relief) return null;
    if(!window.QRELIEF?.[name]) await addScript(`planets/${encodeURIComponent(name)}.relief.js`);
    const P=window.QRELIEF?.[name]; if(!P?.jpg) return undefined;
    const img=new Image(); img.src="data:image/jpeg;base64,"+P.jpg;
    try{ await img.decode(); }catch(e){ console.warn(`planets/${name}.relief.js`,e); return null; }
    delete P.jpg; return {img,du:P.du||0,dv:P.dv||0}; })()
    .catch(()=>undefined).then(v=>{ if(v===undefined) delete RELIEF_IMG[name]; return v; })); }
// the relief map on a planet: its own shader (the looks above) or a plain lit sphere (three's normal map)
async function applyRelief(b,mat,n=0){
  const m=await reliefImage(b.name); if(m===undefined) return mapAgain(applyRelief,b,mat,n); if(!m||!mat) return;
  const tex=new THREE.Texture(m.img); tex.wrapS=THREE.RepeatWrapping; tex.anisotropy=8; tex.needsUpdate=true;   // data, not colour
  if(mat.uniforms?.NMAP){ mat.uniforms.NMAP.value=tex; mat.uniforms.HASNMAP.value=1; mat.uniforms.NMAPOFF.value.set(m.du,m.dv); return; }
  if(!("normalMap" in mat)) return;
  tex.offset.set(0.5+m.du,m.dv);                              // as applyPlanetMap turns a plain sphere's map
  mat.normalMap?.dispose?.(); mat.normalMap=tex; mat.normalScale.set(1,1); mat.needsUpdate=true; }
// A ring the game places around the body: a flat disc at its real size, tilt and spot (in the body's own frame, so
// it turns with it as the game's does), coloured by its radial profile (worked out from the ring's model and
// texture), lit by the sun from either side, and in the planet's shadow where the planet is between it and the sun.
function ringMesh(b,r){
  const R=b.radius, n=new THREE.Vector3(...r.normal).normalize();
  const g=new THREE.RingGeometry(r.inner/R,r.outer/R,256,1), p=g.attributes.position, t=new Float32Array(p.count);
  for(let i=0;i<p.count;i++) t[i]=(Math.hypot(p.getX(i),p.getY(i))*R-r.inner)/(r.outer-r.inner);
  g.setAttribute("rt",new THREE.BufferAttribute(t,1));
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,1),n));
  g.translate(r.centre[0]/R,r.centre[1]/R,r.centre[2]/R);
  const img=new Image(), tex=new THREE.Texture(img);
  tex.minFilter=tex.magFilter=THREE.LinearFilter; tex.generateMipmaps=false; tex.wrapS=tex.wrapT=THREE.ClampToEdgeWrapping;
  img.onload=()=>{ tex.needsUpdate=true; }; img.src="data:image/png;base64,"+r.profile;
  const m=new THREE.ShaderMaterial({transparent:true, depthWrite:false, side:THREE.DoubleSide,
    uniforms:{SUN:{value:new THREE.Vector3()},PROF:{value:tex},TINT:{value:new THREE.Vector3(...r.tint)},GLOW:{value:r.glow||0},NRM:{value:n.clone()}},
    vertexShader:`#include <common>
      #include <logdepthbuf_pars_vertex>
      attribute float rt; uniform vec3 NRM; varying float vT, vR; varying vec3 vW, vC, vNr;
      void main(){ vT=rt; vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; vC=(modelMatrix*vec4(0.0,0.0,0.0,1.0)).xyz;
        vR=length(mat3(modelMatrix)*vec3(1.0,0.0,0.0)); vNr=normalize(mat3(modelMatrix)*NRM);
        gl_Position=projectionMatrix*viewMatrix*w;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader:`#include <common>
      #include <logdepthbuf_pars_fragment>
      uniform sampler2D PROF; uniform vec3 SUN, TINT; uniform float GLOW; varying float vT, vR; varying vec3 vW, vC, vNr;
      void main(){
        #include <logdepthbuf_fragment>
        vec4 pr=texture(PROF,vec2(clamp(vT,0.0,1.0),0.5)); if(pr.a<0.002) discard;
        vec3 L=normalize(SUN-vW), oc=vW-vC; float bq=dot(oc,L), cq=dot(oc,oc)-vR*vR;
        float shadow=(bq<0.0&&bq*bq-cq>0.0)?0.06:1.0;                  // the planet between this spot and the sun
        float lit=(0.35+0.65*abs(dot(vNr,L)))*shadow;
        gl_FragColor=vec4(pow(pr.rgb,vec3(2.2))*TINT*(lit+GLOW*3.0),pr.a);
        #include <colorspace_fragment>
      }`});
  PLANET_MATS.push(m);
  const mesh=new THREE.Mesh(g,m); mesh.scale.setScalar(R); mesh.renderOrder=2; return mesh; }
async function applyPlanetMap(b,mat,n=0){
  const m=await planetImage(b.name); if(m===undefined) return mapAgain(applyPlanetMap,b,mat,n); if(!m||!mat) return;
  const tex=new THREE.Texture(m.img); tex.wrapS=THREE.RepeatWrapping; tex.anisotropy=8; tex.needsUpdate=true;
  if(mat.uniforms?.MAP){ mat.uniforms.MAP.value=tex; mat.uniforms.HASMAP.value=1; mat.uniforms.MAPOFF.value.set(m.du,m.dv); return; }
  // a plain sphere (rotated so its own u=0 is at longitude 180): turn the map half-way round
  tex.colorSpace=THREE.SRGBColorSpace; tex.offset.set(0.5+m.du,m.dv);
  mat.map?.dispose?.(); mat.map=tex; mat.color?.set(0xffffff); mat.needsUpdate=true; }
function seededRand(name){ let h=2166136261; for(const c of name){ h^=c.charCodeAt(0); h=Math.imul(h,16777619); } return ()=>{ h^=h<<13; h^=h>>>17; h^=h<<5; return ((h>>>0)%100000)/100000; }; }
const KIND_LABEL={star:"Star",planet:"Planet",moon:"Moon",asteroid:"Asteroid"};
function kindLabel(b){ return KIND_LABEL[b.kind]||"Planet"; }
// Asteroids (Delamar) aren't round: a lumpy, cratered rock, the same shape every time (seeded by name).
// Faceted on purpose. Scaled so its average radius matches the data's radius.
function asteroidGeometry(name){
  const rnd=seededRand(name+"#rock"), dir=()=>new THREE.Vector3(rnd()-.5,rnd()-.5,rnd()-.5).normalize();
  const lobes=[...Array(10)].map(()=>[dir(),(rnd()-.4)*0.5]);                 // big bulges and dents
  const craters=[...Array(22)].map(()=>[dir(),0.10+Math.pow(rnd(),2)*0.32,0.025+rnd()*0.05]); // [centre, size (rad), depth]
  const g=new THREE.IcosahedronGeometry(1,20), p=g.attributes.position, v=new THREE.Vector3(); let sum=0;
  for(let i=0;i<p.count;i++){ v.fromBufferAttribute(p,i).normalize(); let r=1;
    for(const [d,a] of lobes) r+=a*Math.pow(Math.max(0,v.dot(d)),2.2);
    for(const [d,sz,dp] of craters){ const u=Math.acos(Math.min(1,v.dot(d)))/sz;  // bowl, then a low rim
      if(u<1) r-=dp*(1-u*u); else if(u<1.3) r+=dp*0.35*Math.sin((u-1)/0.3*Math.PI); }
    r+=0.012*Math.sin(v.x*37)*Math.sin(v.y*41)*Math.sin(v.z*43);                 // grit (from position, so faces stay joined)
    v.multiplyScalar(r); v.x*=1.3; v.y*=0.88; v.z*=0.74; p.setXYZ(i,v.x,v.y,v.z); sum+=v.length(); }
  const k=p.count/sum; for(let i=0;i<p.count;i++) p.setXYZ(i,p.getX(i)*k,p.getY(i)*k,p.getZ(i)*k);
  g.computeVertexNormals(); return g; }
function bodyTexture(b){
  const [h,s,l]=BODY_HSL[b.name]||[(b.name.length*47)%360,18,50]; const c=document.createElement("canvas"); c.width=512; c.height=256; const x=c.getContext("2d");
  const rnd=seededRand(b.name);
  if(GAS.has(b.name)){ for(let y=0;y<256;y+=2){ const v=Math.sin(y*0.11+rnd()*0.6)*8+Math.sin(y*0.031)*10; x.fillStyle=`hsl(${h+v*0.4} ${s}% ${l+v}%)`; x.fillRect(0,y,512,2); } }
  else { x.fillStyle=`hsl(${h} ${s}% ${l}%)`; x.fillRect(0,0,512,256);
    for(let i=0;i<900;i++){ const r=2+Math.pow(rnd(),3)*38, px=rnd()*512, py=rnd()*256, dl=(rnd()-.5)*22;
      x.fillStyle=`hsla(${h+(rnd()-.5)*14} ${s}% ${l+dl}% / ${0.10+rnd()*0.16})`; x.beginPath(); x.arc(px,py,r,0,7); x.fill(); if(px<r) { x.beginPath(); x.arc(px+512,py,r,0,7); x.fill(); } }
    if(ICY.has(b.name)||b.name==="microTech"){ const g=x.createLinearGradient(0,0,0,256); g.addColorStop(0,"rgba(245,250,255,.85)"); g.addColorStop(.13,"rgba(245,250,255,0)"); g.addColorStop(.87,"rgba(245,250,255,0)"); g.addColorStop(1,"rgba(245,250,255,.85)"); x.fillStyle=g; x.fillRect(0,0,512,256); } }
  const t=new THREE.CanvasTexture(c); t.colorSpace=THREE.SRGBColorSpace; t.anisotropy=4; return t;
}
function gratGeometry(){ // lat/lon grid on a unit sphere, z = north
  const v=[]; const seg=96;
  for(let lat=-75;lat<=75;lat+=15){ const z=Math.sin(lat*Math.PI/180), r=Math.cos(lat*Math.PI/180);
    for(let i=0;i<seg;i++){ const a1=i/seg*Math.PI*2, a2=(i+1)/seg*Math.PI*2; v.push(r*Math.cos(a1),r*Math.sin(a1),z, r*Math.cos(a2),r*Math.sin(a2),z); } }
  for(let lon=0;lon<360;lon+=15){ const a=lon*Math.PI/180;
    for(let i=0;i<seg/2;i++){ const p1=-Math.PI/2+i/(seg/2)*Math.PI, p2=-Math.PI/2+(i+1)/(seg/2)*Math.PI;
      v.push(Math.cos(p1)*Math.cos(a),Math.cos(p1)*Math.sin(a),Math.sin(p1), Math.cos(p2)*Math.cos(a),Math.cos(p2)*Math.sin(a),Math.sin(p2)); } }
  const g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.Float32BufferAttribute(v,3)); return g; }
const GRAT=gratGeometry();
function glowTexture(color){ const c=document.createElement("canvas"); c.width=c.height=128; const x=c.getContext("2d"); const g=x.createRadialGradient(64,64,0,64,64,64);
  g.addColorStop(0,color); g.addColorStop(0.25,color.replace(/[\d.]+\)$/,"0.35)")); g.addColorStop(1,"rgba(0,0,0,0)"); x.fillStyle=g; x.fillRect(0,0,128,128); return new THREE.CanvasTexture(c); }

let sysObjs=[];  // three objects of the current system
// An asteroid whose real model the server has (Levski's, tools/build_levski.py). The community data still has Delamar
// as the 75 km planet it was until 2021; since Alpha 4.4 it's a rock of a few km with Levski built through it. The
// model's file says where the rock really is and how big: the body is put there at that size, and the places on it
// keep the spots they had in space.
// Until that note is in (or on a server without it), Levski's own spot and the size the builder measured stand in, so
// the 75 km planet is never drawn.
const ROCK_GUESS={Delamar:{station:"Levski",radius:5980}};
function fitRocks(){ let n=0;                                       // -> how many were moved
  for(const b of S.bodies){ if(b.kind!=="asteroid") continue;
    let k=window.Stations3D?.rock?.(b.name);
    if(!k){ const g=!b.rockFit&&ROCK_GUESS[b.name], L=g&&S.locs.find(L=>L.name===g.station&&L.body===b.name&&L.pos); if(!L) continue;
      k={...g,centre:b.center.map((v,i)=>v+L.pos[i])}; }
    const d=b.center.map((v,i)=>v-k.centre[i]); if(b.rockFit&&Math.hypot(...d)<1&&b.radius===k.radius) continue;
    for(const L of S.locs) if(L.kind==="surface"&&L.body===b.name&&L.pos) L.pos=L.pos.map((v,i)=>v+d[i]);
    b.center=[...k.centre]; b.radius=k.radius; b.rockFit=k.station; b.rockShift=d.map((v,i)=>v+(b.rockShift?.[i]||0)); n++; }
  return n; }
// Where you, your friends or a contract's marker are "on Delamar" comes from the app, which measures from the old
// middle: the same shift, once per reading
function rockLocal(o,k="local"){ const s=o&&S.bodyMap?.[o.body]?.rockShift;
  if(s&&Array.isArray(o[k])&&o.rockDone!==s){ const was=o.rockDone||[0,0,0]; o[k]=o[k].map((v,i)=>v+s[i]-was[i]); o.rockDone=s; } return o; }
function rockLive(live){ if(!live||!S.bodies.some(b=>b.rockShift)) return; rockLocal(live.player); rockLocal(live.player_est);
  for(const c of live.contracts||[]) for(const o of c.objectives||[]) if(o?.marker) rockLocal(o.marker,"pos"); }
window.qRocksReady=()=>{ if(fitRocks()) rebuildForAssets(); };   // (stations3d.js, once its index or the model is in)
function buildSystem(){
  fitRocks();
  for(const o of sysObjs){ scene.remove(o.group); o.group.traverse(n=>{ n.geometry?.dispose?.(); n.material?.map?.dispose?.(); n.material?.dispose?.(); });
    if(o.orbit){ scene.remove(o.orbit); o.orbit.geometry.dispose(); o.orbit.material.dispose(); } }   // leftover rings = "ghost" orbits
  sysObjs=[]; PLANET_MATS.length=0;
  for(const b of S.bodies.filter(b=>b.system===S.system)){
    const group=new THREE.Group(); const spin=new THREE.Group(); group.add(spin);
    const isStar=b.kind==="star", isRock=b.kind==="asteroid";
    let geo; if(isRock) geo=asteroidGeometry(b.name); else { geo=new THREE.SphereGeometry(1,96,64); geo.rotateX(Math.PI/2); }
    const look=!isStar&&!isRock&&lookOf(b);
    const mat= isStar ? sunMaterial(starLook(b)) : look ? planetMaterial(look)
                      : new THREE.MeshStandardMaterial({map:bodyTexture(b), roughness:isRock?1:0.95, metalness:0, flatShading:isRock});
    const mesh=new THREE.Mesh(geo,mat); mesh.scale.setScalar(b.radius); spin.add(mesh);
    if(!isStar&&!isRock){ applyPlanetMap(b,mat); applyCityLights(b,mat); applyNightMap(b,mat); applyRelief(b,mat);
      for(const r of window.QPLANET_EXTRAS?.[b.name]?.rings||[]) spin.add(ringMesh(b,r)); }
    let grid=null, atmo=null, clouds=null;
    if(isRock){ /* no lat/lon grid or atmosphere on a rock */ }
    else if(!isStar){
      grid=new THREE.LineSegments(GRAT,new THREE.LineBasicMaterial({color:0xa9c3ff,transparent:true,opacity:0.16,depthWrite:false}));
      grid.scale.setScalar(b.radius*1.002); spin.add(grid);
      const [h]=BODY_HSL[b.name]||[210];
      if(look){
        atmo=new THREE.Mesh(new THREE.SphereGeometry(1,96,64), atmosphereMaterial(look)); atmo.scale.setScalar(b.radius*1.05); group.add(atmo);
        if(look.clouds>0){ const cl=new THREE.Mesh(geo, cloudMaterial(look)); cl.scale.setScalar(b.radius*1.008); spin.add(cl); clouds=cl;
          if(look.cloudMap) applyCloudMap(b,cl.material); }
      } else {
      atmo=new THREE.Mesh(new THREE.SphereGeometry(1,48,32), new THREE.MeshBasicMaterial({color:new THREE.Color(`hsl(${h},60%,70%)`),transparent:true,opacity:0.08,side:THREE.BackSide,depthWrite:false}));
      atmo.scale.setScalar(b.radius*1.035); group.add(atmo); }
    } else {
      const L=starLook(b); applyStarMap(b,mat);
      const glow=new THREE.Mesh(new THREE.PlaneGeometry(GLOW_K*2,GLOW_K*2),sunGlowMaterial(L)); glow.scale.setScalar(b.radius); glow.frustumCulled=false; group.add(glow);
      // a fixed share of the screen, so the star still shines when the whole system is in view
      const point=new THREE.Sprite(new THREE.SpriteMaterial({map:starPointTexture(L),depthWrite:false,transparent:true,blending:THREE.AdditiveBlending,fog:false,sizeAttenuation:false,opacity:0.9}));
      point.scale.setScalar(0.15); group.add(point);
    }
    scene.add(group);
    // orbit ring around the parent (drawn in the parent's plane)
    let orbit=null; const par=b.parent&&S.bodyMap[b.parent];
    if(par){ const r=Math.hypot(b.center[0]-par.center[0], b.center[1]-par.center[1]); const pts=[];
      for(let i=0;i<=256;i++){ const a=i/256*Math.PI*2; pts.push(new THREE.Vector3(Math.cos(a)*r,Math.sin(a)*r,0)); }
      orbit=new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({color:S.orbitColor,transparent:true,opacity:par.kind==="star"?0.42:0.24,depthWrite:false}));
      scene.add(orbit); }
    sysObjs.push({b,group,spin,mesh,grid,atmo,clouds,orbit,par,orbitZ:b.center[2],orbitR:par?Math.hypot(b.center[0]-par.center[0],b.center[1]-par.center[1]):0});
  }
  sysObjs.group=null;
  buildStations();
}
// =================================================================== space stations
// Each station gets a 3D model in the style of the game's stations: a long spine with big spoked rings
// around it, habitat blocks with lit windows, a cluster of tanks, a small ring and an antenna. Four designs,
// made once; each station picks one by its name and is turned its own way. Real stations are only a km or
// two long, so a model keeps a readable size on screen as you zoom out, and is hidden in the whole-system
// view (its marker and name still show). Follows the Stations layer.
const STATION_MATS=[new THREE.MeshStandardMaterial({color:0x9aa4b0,metalness:0.65,roughness:0.42}),
  new THREE.MeshStandardMaterial({color:0xc6a04e,metalness:0.4,roughness:0.5}),
  new THREE.MeshBasicMaterial({color:0xffe2a8}),
  new THREE.MeshStandardMaterial({color:0x5f6873,metalness:0.7,roughness:0.5})];
function mergeParts(parts){ const out=STATION_MATS.map(()=>({pos:[],nor:[]}));
  for(const [geo,mat,m] of parts){ const g=(geo.index?geo.toNonIndexed():geo.clone()).applyMatrix4(m); g.computeVertexNormals?.();
    const P=g.attributes.position.array, N=g.attributes.normal.array; for(let i=0;i<P.length;i++){ out[mat].pos.push(P[i]); out[mat].nor.push(N[i]); } g.dispose(); }
  return out.map(o=>{ const g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.Float32BufferAttribute(o.pos,3)); g.setAttribute("normal",new THREE.Float32BufferAttribute(o.nor,3)); g.computeBoundingSphere(); return g; }); }
const STATION_DESIGNS=[0,1,2,3].map(v=>{ const rnd=seededRand("station-design-"+v), parts=[], M=()=>new THREE.Matrix4();
  const at=(x,y=0,z=0)=>M().makeTranslation(x,y,z), rotX=a=>M().makeRotationX(a), rotY=a=>M().makeRotationY(a), rotZ=a=>M().makeRotationZ(a);
  const L=950+rnd()*350, nRing=2+Math.floor(rnd()*2.6), R0=250+rnd()*110;
  parts.push([new THREE.CylinderGeometry(26,26,L,16),0,rotZ(Math.PI/2)]);                                     // spine along x
  for(let k=0;k<4;k++){ const a=k*Math.PI/2+Math.PI/4;                                                         // truss round it
    parts.push([new THREE.BoxGeometry(L*0.92,7,7),3,rotX(a).multiply(at(0,44,0))]);
    for(let j=0;j<14;j++) parts.push([new THREE.BoxGeometry(5,62,5),3,at(-L*0.46+j*L*0.92/13).multiply(rotX(a))]); }
  parts.push([new THREE.CylinderGeometry(6,3,L*0.32,6),3,at(L*0.5+L*0.16,0,0).multiply(rotZ(Math.PI/2))]);   // antenna mast
  for(let i=0;i<nRing;i++){ const x=-L*0.42+i*(L*0.62/Math.max(1,nRing-1)), R=R0*(0.9+rnd()*0.2), tube=20+rnd()*8, spokes=3+Math.floor(rnd()*4);
    const ringM=at(x).multiply(rotY(Math.PI/2));
    parts.push([new THREE.TorusGeometry(R,tube,12,96),i%2?1:0,ringM]);                                       // the ring
    parts.push([new THREE.TorusGeometry(R+tube*0.9,tube*0.35,6,96),3,ringM.clone()]);                          // its outer rim
    for(let k=0;k<24;k++){ const a=k/24*Math.PI*2;                                                             // habitat segments with windows
      const seg=at(x).multiply(rotX(a)).multiply(at(0,R,0));
      parts.push([new THREE.BoxGeometry(tube*2.4,tube*1.4,R*0.2),k%6===0?1:0,seg]);
      parts.push([new THREE.BoxGeometry(tube*2.45,tube*0.25,R*0.16),2,seg.clone().multiply(at(0,tube*0.2,0))]); }
    parts.push([new THREE.CylinderGeometry(62,62,70,20),0,at(x).multiply(rotZ(Math.PI/2))]);                // hub
    for(let k=0;k<spokes;k++){ const a=k/spokes*Math.PI*2+rnd();
      parts.push([new THREE.CylinderGeometry(7,7,R,8),3,at(x).multiply(rotX(a)).multiply(at(0,R/2,0))]); } }
  const hx=L*0.30;                                                                                            // the main module cluster
  parts.push([new THREE.BoxGeometry(230,120,150),0,at(hx)]);
  parts.push([new THREE.BoxGeometry(236,14,152),2,at(hx,30,0)]);
  for(let k=0;k<9+Math.floor(rnd()*5);k++){ const a=rnd()*Math.PI*2, w=60+rnd()*90, h=40+rnd()*60, len=90+rnd()*150;
    const m=at(hx+(rnd()-0.5)*260).multiply(rotX(a)).multiply(at(0,70+h/2+rnd()*40,0));
    parts.push([new THREE.BoxGeometry(len,h,w),k%3===0?1:0,m]);
    for(let j=0;j<3;j++) parts.push([new THREE.BoxGeometry(len*1.01,h*0.12,w*0.7),2,m.clone().multiply(at(0,(j-1)*h*0.28,0))]); }
  const tx=L*0.04+rnd()*L*0.06;                                                                                // tanks
  for(let k=0;k<8;k++){ const a=k/8*Math.PI*2; parts.push([new THREE.SphereGeometry(40,16,10),0,at(tx+(k%2)*60).multiply(rotX(a)).multiply(at(0,70,0))]); }
  const sx=L*0.5;                                                                                              // the small ring at the end
  parts.push([new THREE.TorusGeometry(140,11,8,64),0,at(sx).multiply(rotY(Math.PI/2))]);
  for(let k=0;k<4;k++) parts.push([new THREE.CylinderGeometry(4,4,140,6),3,at(sx).multiply(rotX(k*Math.PI/2)).multiply(at(0,70,0))]);
  return {geos:mergeParts(parts), length:L*1.2}; });
let stationObjs=[], stationGen=0;
function buildStations(){
  for(const o of stationObjs){ if(o.group) scene.remove(o.group); window.Stations3D?.hide(o); } stationObjs=[]; const gen=++stationGen;
  for(const L of S.locs||[]){
    if(L.type!=="station"||L.system!==S.system||!L.pos) continue;
    if(L.kind==="surface"){ const b=S.bodyMap[L.body]; if(!b||Math.hypot(...L.pos)<b.radius*1.02) continue; }   // ground stations: no model
    const rnd=seededRand(L.name), d=STATION_DESIGNS[Math.floor(rnd()*STATION_DESIGNS.length)], group=new THREE.Group();
    d.geos.forEach((g,i)=>{ if(g.attributes.position.count) group.add(new THREE.Mesh(g,STATION_MATS[i])); });
    group.quaternion.setFromEuler(new THREE.Euler(rnd()*6.28,rnd()*6.28,rnd()*6.28)); group.visible=false; scene.add(group);
    stationObjs.push({L,group,len:d.length,spin:(rnd()-0.5)*0.06}); }
  // Ground sites and anything else the server has the game's model for (Wikelo's emporiums, PAFs,
  // distribution centres, outposts): no stand-in, just the real model once it's close enough.
  window.Stations3D?.ready?.().then(()=>{ if(gen!==stationGen) return; const have=new Set(stationObjs.map(o=>o.L.name));
    for(const L of S.locs||[]) if(L.pos&&L.system===S.system&&!have.has(L.name)&&window.Stations3D.has(L)) stationObjs.push({L,group:null,ground:true}); }); }
function updateStations(t){ const f=H/2/Math.tan(camera.fov*Math.PI/360), on=S.layers?.station!==false, v=new THREE.Vector3();
  for(const o of sysObjs) if(o.b.rockFit) o.mesh.visible=true;             // (until its model is drawn, below)
  for(const o of stationObjs){ const g=on&&!(S.layers.wikelo===false&&isWikelo(o.L))?globalPos(o.L,t):null; if(!g){ if(o.group) o.group.visible=false; window.Stations3D?.hide(o); continue; }
    v.set(g[0]-O[0],g[1]-O[1],g[2]-O[2]); const d=camera.position.distanceTo(v);
    if(d>(o.ground?2e6:1.6e7)){ if(o.group) o.group.visible=false; window.Stations3D?.hide(o); continue; }       // whole-system view: just the marker
    // The game's own model (stations3d.js), once it's downloaded, takes the stand-in's place
    let real=false; try{ real=!!window.Stations3D?.show(o,v,d,t,f); }catch(e){ console.warn(e); }
    if(real) for(const x of sysObjs) if(x.b.rockFit===o.L.name) x.mesh.visible=false;     // the rock itself is part of its model
    if(!o.group) continue;
    if(real){ o.group.visible=false; continue; }
    o.group.visible=true; o.group.position.copy(v); o.group.scale.setScalar(Math.max(1,48*d/(o.len*f)));
    o.group.rotateX(o.spin*0.016); } }

function place(obj,p){ obj.position.set(p[0]-O[0],p[1]-O[1],p[2]-O[2]); }

// =================================================================== camera
function lockBodyOf(f){ return f.kind==="body" ? f.name : null; }   // orbit a planet in its rotating frame
// A place stored on a planet or moon but well above it (Grim HEX, orbital markers, comm arrays, ship
// graveyards): it turns with the body, but it isn't on the ground, so the map treats it like a station.
// A station counts as soon as it's clear of the ground (Port Tressler is only ~130 km over microTech).
function isOrbital(L){ const b=L&&L.kind==="surface"&&L.pos&&S.bodyMap[L.body]; if(!b) return false; if(b.rockFit) return true;      // built into a rock in space: a station
  const alt=Math.hypot(L.pos[0],L.pos[1],L.pos[2])-b.radius;
  return alt > Math.max(50000,b.radius*0.15) || (L.type==="station" && alt > b.radius*0.02); }
function surfaceBodyOf(f){ if(f.kind==="loc"){ const L=S.locMap[f.name]; return L&&L.kind==="surface"&&!isOrbital(L)?L.body:null; }
  if(f.kind==="local") return f.body; if(f.kind==="player") return S.live?.player?.body||null; return null; }
function focusPos(f,t){
  // What the camera looks at can disappear while you look at it: a contract's stop is removed when the
  // contract is done, a waypoint deleted, a system switched. Then the view stays where it is.
  const gone=()=>{ const p=S.cam?.target&&S.cam.target.every(Number.isFinite)?[...S.cam.target]:systemCenter();
    if(f===S.focus) S.focus={kind:"point",pos:p}; return p; };
  if(f.kind==="body") return S.bodyMap[f.name]?.center||gone();
  if(f.kind==="loc"){ const L=S.locMap[f.name]; return (L&&globalPos(L,t))||gone(); }
  if(f.kind==="local") return S.bodyMap[f.body]?toGlobal(S.bodyMap[f.body],f.pos,t):gone();
  if(f.kind==="point") return f.pos;
  if(f.kind==="player") return playerG(t) || S.cam.target;
  return systemCenter();
}
// Systems are framed around their star: the orbit rings are centred on it, so the view is balanced
// (averaging the planets pulled Pyro off to one side, because Terminus is so far out).
function systemCenter(){ const star=S.bodies.find(b=>b.system===S.system&&b.kind==="star"); if(star) return star.center;
  const bs=S.bodies.filter(b=>b.system===S.system&&b.kind==="planet"); if(!bs.length) return [0,0,0];
  return [0,1,2].map(i=>bs.reduce((s,b)=>s+b.center[i],0)/bs.length); }
function systemExtent(){ const c=systemCenter(); let m=1e9; for(const b of S.bodies) if(b.system===S.system&&b.kind!=="star") m=Math.max(m,d3(b.center,c)); for(const L of S.locs) if(L.system===S.system&&L.pos&&L.kind==="space"&&(L.type==="lpoint"||L.type==="jump")) m=Math.max(m,d3(L.pos,c)); return m; }
const norm3=v=>{ const l=Math.hypot(v[0],v[1],v[2])||1; return [v[0]/l,v[1]/l,v[2]/l]; };
const cross3=(a,b)=>[a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
// Camera direction and up vector for the current focus. Near a surface the view uses the local
// horizon (east/north/up) so you look down at the ground with north at the top of the screen.
function viewFrame(t,goal){
  const c=S.cam, sb=surfaceBodyOf(S.focus);
  if(sb && S.bodyMap[sb]) return groundFrame(S.bodyMap[sb],goal,c.pitch,c.yaw,c.roll||0);
  const yaw=c.yaw+(c.lock&&S.bodyMap[c.lock]?bodyAngle(S.bodyMap[c.lock],t):0);
  // Screen up is the way the camera moves as the tilt grows, so it stays smooth right over the top (straight above
  // or below a planet, a moon or the system): the view goes over the pole and keeps turning, upside down beyond it,
  // instead of stopping there. Up to straight above or below it's the same picture as "north up" always was.
  return spaceFrame(c.pitch,yaw,c.sroll||0); }
// The orbit camera's frame in space: dir (centre to camera) from yaw and tilt, up along the way the tilt moves (smooth
// over the poles), then sroll turns the picture about the view direction: what lets the camera orbit freely the way
// the mouse goes (a trackball) rather than round the system's axis only, which twisted the view near the poles.
function spaceFrame(pitch,yaw,roll){ const cp=Math.cos(pitch), sp=Math.sin(pitch);
  const dir=[cp*Math.cos(yaw),cp*Math.sin(yaw),sp]; let u=[-sp*Math.cos(yaw),-sp*Math.sin(yaw),cp];
  if(roll){ const x=cross3(dir,u), cr=Math.cos(roll), sr=Math.sin(roll); u=[0,1,2].map(i=>u[i]*cr+x[i]*sr); }
  return {dir,up:norm3(u)};
}
// The ground camera at G over B. An orbit camera: "up" on screen is the way you're facing over the ground
// (tilted toward the sky as you look at the horizon), so right-drag turns the view round. Holding north at
// the top made it stick and wobble instead. The default top-down heading still has north at the top.
// roll turns the picture about the view direction: it is what keeps the screen exactly as it was when the
// view moves onto a planet's ground (scroll-zooming in), instead of the planet visibly turning.
function groundAxes(B,G){ const up=norm3([G[0]-B.center[0],G[1]-B.center[1],G[2]-B.center[2]]);
  let east=cross3([0,0,1],up); if(Math.hypot(...east)<1e-6) east=[1,0,0]; east=norm3(east); return {up,east,north:cross3(up,east)}; }
function groundFrame(B,G,pitch,yaw,roll){ const {up,east,north}=groundAxes(B,G);
  const h=[0,1,2].map(i=>Math.cos(yaw)*east[i]+Math.sin(yaw)*north[i]);
  const dir=[0,1,2].map(i=>Math.cos(pitch)*h[i]+Math.sin(pitch)*up[i]);
  let u=[0,1,2].map(i=>Math.cos(pitch)*up[i]-Math.sin(pitch)*h[i]);
  if(roll){ const x=cross3(dir,u), cr=Math.cos(roll), sr=Math.sin(roll); u=[0,1,2].map(i=>u[i]*cr+x[i]*sr); }
  return {dir,up:norm3(u)}; }
function setLock(name){ const t=viewT(); const old=S.cam.lock&&S.bodyMap[S.cam.lock];
  if(old) S.cam.yaw+=bodyAngle(old,t); const nb=name&&S.bodyMap[name]; if(nb) S.cam.yaw-=bodyAngle(nb,t); S.cam.lock=nb?name:null; }
// Zoom-and-pan along the path from van Wijk & Nuij ("Smooth and efficient zooming and panning"):
// it zooms out just enough to keep both ends in view and moves at an even perceived speed, so a long
// fly-in reads as one gliding motion instead of a zoom, a pause and a slide.
function zoomPath(d, w0, w1){ const rho=Math.SQRT2;
  if(d<1e-9*Math.max(w0,w1)){ const S=Math.log(w1/w0)/rho; return {S, at:s=>[s/(S||1), w0*Math.exp(rho*s)], flat:true}; }
  const b0=(w1*w1-w0*w0+4*d*d)/(2*w0*2*d), b1=(w1*w1-w0*w0-4*d*d)/(2*w1*2*d);
  const r0=-Math.asinh(b0), r1=-Math.asinh(b1), S=(r1-r0)/rho, c0=Math.cosh(r0);
  return {S, at:s=>[w0/(2*d)*(c0*Math.tanh(rho*s+r0)-Math.sinh(r0)), w0*c0/Math.cosh(rho*s+r0)]}; }
function flyTo(focus,dist,{pitch=null,yaw=null,dur=null,key=null}={}){
  // Already gliding to the same thing? Keep going, just aim at where it is now. The follow camera
  // asks again on every position update with slightly different coordinates; restarting the glide
  // each time is what made the fly-in go zoom, pause, zoom, pause.
  key=key||JSON.stringify(focus);
  if(S.anim&&S.anim.key===key&&Math.abs(Math.log(dist/S.anim.toDist))<0.6){ S.focus=focus; return; }
  const fromDir=norm3([camera.position.x,camera.position.y,camera.position.z]), fromUp=[camera.up.x,camera.up.y,camera.up.z];
  setLock(lockBodyOf(focus)); if(yaw!=null) S.cam.yaw=yaw;
  const from=[...S.cam.target], goal=focusPos(focus,viewT()), k=2*Math.tan(camera.fov*Math.PI/360);
  const path=zoomPath(d3(from,goal), S.cam.dist*k, dist*k);
  const reduce=matchMedia("(prefers-reduced-motion: reduce)").matches;
  S.anim={key, from, fromDist:S.cam.dist, toDist:dist, k, path, fromPitch:S.cam.pitch, toPitch:pitch??S.cam.pitch, fromDir, fromUp,
          t0:performance.now(), dur:reduce?1:(dur??Math.max(900,Math.min(2600,Math.abs(path.S)*620)))};
  S.focus=focus; S.cam.roll=0; S.cam.sroll=0;
}
function updateCamera(t){
  S.camT=t;                                            // the moment the camera was last placed for (see the wheel)
  const c=S.cam, goal=focusPos(S.focus,t); let e=1;
  if(S.anim){ const a=S.anim, u=Math.min(1,(performance.now()-a.t0)/a.dur);
    e=(1-Math.cos(Math.PI*u))/2;                       // gentle start and finish, no plateaus
    let [p,w]=a.path.at(a.path.S*e); if(a.path.flat) p=e;
    if(u>=1){ p=1; w=a.toDist*a.k; }
    c.target=[0,1,2].map(i=>a.from[i]+(goal[i]-a.from[i])*Math.max(0,Math.min(1,p))); c.dist=w/a.k; c.pitch=a.fromPitch+(a.toPitch-a.fromPitch)*e;
  } else c.target=goal;
  O=c.target;
  let {dir,up}=viewFrame(t,c.target);
  if(S.anim){ const a=S.anim; dir=norm3(dir.map((v,i)=>a.fromDir[i]+(v-a.fromDir[i])*e)); up=norm3(up.map((v,i)=>a.fromUp[i]+(v-a.fromUp[i])*e)); if(e>=1) S.anim=null; }
  camera.position.set(dir[0]*c.dist,dir[1]*c.dist,dir[2]*c.dist); camera.up.set(up[0],up[1],up[2]);
  // Keep what you're looking at clear of the cards on the left: shift the view's centre right.
  const want=viewShift(); S.shift=(S.shift||0)+(want-(S.shift||0))*0.12;
  if(Math.abs(S.shift)>0.5) camera.setViewOffset(W,H,-S.shift,0,W,H); else camera.clearViewOffset();
  camera.near=Math.max(0.5,c.dist*1e-4); camera.far=1e14; camera.updateProjectionMatrix(); camera.lookAt(0,0,0); camera.updateMatrixWorld();
}
// A system with just one body we know frames that body instead of empty space around it.
function fitSystem(){ const bs=S.bodies.filter(b=>b.system===S.system&&b.kind!=="star");
  const far=S.locs.some(L=>L.system===S.system&&L.pos&&L.kind==="space"&&(L.type==="lpoint"||L.type==="jump"));
  if(bs.length===1&&!far) return flyTo({kind:"body",name:bs[0].name}, bs[0].radius*5, {pitch:0.9});
  flyTo({kind:"system"}, systemExtent()*2.4, {pitch:1.0}); }
function focusBody(name){ const b=S.bodyMap[name]; if(!b) return; if(S.follow) setFollow(false); if(b.system!==S.system) setSystem(b.system,false); flyTo({kind:"body",name}, b.radius*(b.kind==="star"?12:3.2)); }
const TOPDOWN={pitch:1.25,yaw:-Math.PI/2};
const STATION_VIEW=45000, STATION_MIN=10;     // open a station 45 km out; the wheel can close in to 10 m
const isStation=L=>!!L&&L.type==="station"&&!(L.kind==="surface"&&!isOrbital(L));
function stationFocus(){ const f=S.focus; return f&&f.kind==="loc"&&isStation(S.locMap[f.name])?S.locMap[f.name]:null; }  // looking down, slightly from the south: north is up
function focusLoc(name,close=false){ const L=S.locMap[name]; if(!L) return; if(S.follow) setFollow(false); if(L.system!==S.system) setSystem(L.system,false); if(!L.pos) return;
  // close: 6% of the planet's radius (about 60 km on microTech or Hurston), at most 60 km: on a gas giant 6% was
  // ~450 km (Crusader), so Orison was a speck. A 3D city can ask for its own distance (closeDist: Orison's 35 km).
  if(L.kind==="surface"&&!isOrbital(L)){ const b=S.bodyMap[L.body], own=close&&typeof city3dFor==="function"?city3dFor(name)?.closeDist?.(name):null;
    flyTo({kind:"loc",name}, close?(own||Math.min(60000,Math.max(15000,b.radius*0.06))):b.radius*1.4, TOPDOWN); }
  else flyTo({kind:"loc",name}, isStation(L)?STATION_VIEW:(close?60000:4e6)); }
// Follow: when your position changes (a /showlocation, a landing, a jump, a stop ticked off), the view
// moves with you: you and your next stop if there's a route, otherwise just you. Dragging or zooming the
// map yourself pauses it; ◎ (or Y) turns it back on.
function setFollow(on){ S.follow=on; S.youZoom=null; S.followMe=false; $("z-you").classList.toggle("on",on); $("z-you").title=on?"Following you (drag the map to stop; + and − zoom in on you)":"Zoom to me and follow (Y)"; }
// The ◎ button (Y): right in on you, whatever the route, and it stays on you as you travel. (⌖ frames the route; Guide
// me and a new route still frame you and the next stop.) 50 km out on a planet or moon, 1 Mm out in space.
const YOU_NEAR_M=50e3, YOU_SPACE_M=1e6, YOU_LOW_M=100e3;       // YOU_LOW_M: up to this height counts as at the planet
function youDist(){ const B=S.bodyMap[S.live?.player?.body], g=B&&playerG(viewT()); return g&&d3(g,B.center)-B.radius<YOU_LOW_M?YOU_NEAR_M:YOU_SPACE_M; }
function followMe(){ setFollow(true); S.followMe=true; if(!S.live?.player) return toast("Type /showlocation in game chat first"); followNow(); }
function followNow(){ const live=S.live, p=live?.player; if(!p) return;
  // Follow me: on you at its own distance (closer again once you come down to a planet) until you zoom yourself
  if(S.followMe){ if(p.system!==S.system) setSystem(p.system,false);
    if(!S.youZoom||S.youZoom.auto||S.youZoom.at!==youWhere()){ const dist=youDist(), to=S.anim?S.anim.toDist:S.cam.dist;
      S.youZoom={dist,at:youWhere(),auto:true}; if(S.focus.kind!=="player"||Math.abs(Math.log(to/dist))>0.01) youFly(dist,null); return; } }
  // You've zoomed while following: the view stays on you at that zoom (it moves with you by itself) until you reach
  // another planet, moon or system, or press ◎ (Y)
  if(S.youZoom&&S.youZoom.at===youWhere()&&p.system===S.system){ if(S.focus.kind!=="player") youFly(S.youZoom.dist); return; }
  S.youZoom=null;
  if(live.route?.length && S.locMap[live.route[0]]?.system===p.system) fitRoute(false,[live.route[0]]);
  else if(live.guide?.name && S.locMap[live.guide.name]?.system===p.system) fitRoute(false,[live.guide.name]);   // guiding to a waypoint: you and it
  else focusPlayer(true); }
function focusPlayer(quiet){ const p=S.live?.player; if(!p) return quiet?null:toast("Type /showlocation in game chat first");
  if(p.system!==S.system) setSystem(p.system,false);
  // {kind:"player"} is looked up every frame (focusPos), so once the camera is on you it stays on you as your
  // position moves: a new /showlocation, or Quantum tracking you from the log as you travel.
  if(p.body&&S.bodyMap[p.body]) flyTo({kind:"player"}, Math.max(30000,S.bodyMap[p.body].radius*0.08), {...TOPDOWN,key:"player:"+p.body});
  else flyTo({kind:"player"}, 5e6, {key:"player:space"}); }
// Zooming on you: + and − while following, and the wheel when Settings > Map controls has it zoom to your location.
// Following with a route or a guide frames you and the next stop, so zooming on that view's centre closed in on the
// empty middle between the two. The first step glides over to you, the next ones close in; following stays on.
// S.youZoom: the distance you chose and where ({dist, at}), so the next position update doesn't undo it.
const youWhere=()=>{ const p=S.live?.player; return p?`${p.system}|${p.body||""}`:""; };
function youFly(dist,dur=450){ const p=S.live.player, onYou=S.focus.kind==="player", B=p.body&&S.bodyMap[p.body];
  flyTo({kind:"player"},dist,{...(onYou?{pitch:S.anim?.toPitch??null}:B?TOPDOWN:{}), dur, key:"you:"+dist}); }
function zoomOnYou(k){ const p=S.live?.player, g=p&&p.system===S.system?playerG(viewT()):null; if(!g||!g.every(Number.isFinite)) return false;
  const onYou=S.focus.kind==="player", cw=[0,1,2].map(i=>O[i]+[camera.position.x,camera.position.y,camera.position.z][i]);
  const from=onYou?(S.anim?S.anim.toDist:S.cam.dist):d3(cw,g), dist=Math.min(4e12,Math.max(20,from*k));
  if(!S.follow) setFollow(true);
  S.youZoom={dist,at:youWhere()};
  if(onYou&&!S.anim) S.cam.dist=dist; else youFly(dist);
  return true; }
// The + and − buttons (and keys): on you while following, otherwise on the middle of the view
function zoomStep(k){ if(S.follow&&zoomOnYou(k)) return; stopAnim(); S.cam.dist*=k; }

// =================================================================== projection & occlusion
const V3=new THREE.Vector3();
function proj(p){ V3.set(p[0]-O[0],p[1]-O[1],p[2]-O[2]).applyMatrix4(camera.matrixWorldInverse); if(V3.z>-camera.near) return null;
  const depth=-V3.z; V3.applyMatrix4(camera.projectionMatrix); return [(V3.x+1)/2*W,(1-V3.y)/2*H,depth]; }
let occluders=[], camW=[0,0,0];
const SPACEPORT_SHOW_M=350e3;   // spaceport icons appear once the camera is this close
function prepOcclusion(){ camW=[camera.position.x+O[0],camera.position.y+O[1],camera.position.z+O[2]]; occluders=[];
  const f=H/2/Math.tan(camera.fov*Math.PI/360);
  for(const o of sysObjs){ const b=o.b; const d=d3(camW,b.center); const pr=b.radius/Math.max(d,1)*f; o.pr=pr; if(pr>1.5&&!b.rockFit) occluders.push(b); } }      // (a rock with a hole through it, and a station inside, hides nothing)
function visible(p, ownBody){ // is world point p hidden behind a planet?
  for(const b of occluders){ const c=b.center;
    if(b.name===ownBody){ const n=[p[0]-c[0],p[1]-c[1],p[2]-c[2]], v=[camW[0]-p[0],camW[1]-p[1],camW[2]-p[2]];
      const ln=Math.hypot(...n)||1, lv=Math.hypot(...v)||1;
      // On the ground: hidden once it's past the horizon. High above it (an orbital marker sits at about
      // 1.5x the radius) it can be seen well past that, beside the planet, so it gets the line-of-sight
      // test below instead; the horizon test used to hide most OMs.
      if(ln<b.radius*1.05){ if((n[0]*v[0]+n[1]*v[1]+n[2]*v[2])/(ln*lv) < -0.03) return false; continue; } }
    const dx=p[0]-camW[0],dy=p[1]-camW[1],dz=p[2]-camW[2], L=Math.hypot(dx,dy,dz)||1, ux=dx/L,uy=dy/L,uz=dz/L;
    const ox=c[0]-camW[0],oy=c[1]-camW[1],oz=c[2]-camW[2], tc=ox*ux+oy*uy+oz*uz; if(tc<0||tc>L) continue;
    const d2=ox*ox+oy*oy+oz*oz-tc*tc, r=b.radius*0.998; if(d2<r*r && tc-Math.sqrt(r*r-d2)<L) return false; }
  return true; }

// =================================================================== overlay drawing
let labelBoxes=[];
function labelFree(x,y,w,h){ for(const b of labelBoxes) if(x<b[2]&&x+w>b[0]&&y<b[3]&&y+h>b[1]) return false; labelBoxes.push([x,y,x+w,y+h]); return true; }
// A commodity's terminals on the map. Places close together (the stations and outposts round one planet)
// would print their prices on top of each other, so each label that would overlap one already placed moves
// down a row, and a thin line runs back from it to its place: a little list beside the cluster.
function drawMarkLabels(t){
  const font="600 12px 'Inter',sans-serif", rowH=17, pts=[];
  for(const m of S.mapMarks){ const nd=nodeOf(m.name,t), q=nd&&proj(nd.g); if(!q) continue;
    ctx.beginPath(); ctx.arc(q[0],q[1],8,0,Math.PI*2); ctx.strokeStyle=m.color; ctx.lineWidth=2; ctx.stroke(); pts.push({m,q}); }
  pts.sort((a,b)=>a.q[1]-b.q[1]||a.q[0]-b.q[0]);
  const placed=[]; ctx.font=font;
  const hits=(x0,y0,x1,y1)=>placed.some(b=>x0<b[2]&&x1>b[0]&&y0<b[3]&&y1>b[1]);
  for(const {m,q} of pts){ const text=`${m.name} · ${m.label}`, w=ctx.measureText(text).width;
    // first choice right of the ring; when that's taken, the first free row below it
    let x=q[0]+13, y=q[1]+16, n=0; while(hits(x-2,y-13,x+w+2,y+5)&&n<60){ y+=rowH; n++; }
    // a long way down: try the left side too, and keep whichever is nearer its place
    if(n>3){ const xl=q[0]-13-w; let yl=q[1]+16, k=0; while(hits(xl-2,yl-13,xl+w+2,yl+5)&&k<60){ yl+=rowH; k++; } if(k<n){ x=xl; y=yl; n=k; } }
    placed.push([x-2,y-13,x+w+2,y+5]);
    if(n){ const toLeft=x<q[0], ex=toLeft?x+w+4:x-4;
      ctx.save(); ctx.globalAlpha=.55; ctx.strokeStyle=m.color; ctx.lineWidth=1; ctx.beginPath();
      ctx.moveTo(q[0]+(toLeft?-6:6),q[1]+6); ctx.lineTo(ex,y-4); ctx.stroke(); ctx.restore(); }
    label(text,x,y,{color:m.color,font,force:true}); } }
// A place's name, just drawn by label(), can be clicked like its icon (the box label() just took)
function namePick(name,depth,kind="loc"){ const b=labelBoxes[labelBoxes.length-1]; if(b) S.picks.push({kind,name,box:b,x:(b[0]+b[2])/2,y:(b[1]+b[3])/2,r:0,depth}); }
// A planet built from the game files (Nyx I: about a thousand places) would pile its icons on top of each other
// from afar. The most important place keeps its spot (city, station, places with a QT marker, then the nearest),
// and any place whose icon would land within DECLUTTER_PX of one already kept waits until you zoom in.
// Route stops, the selected place, the guide's target, previews, map marks and waypoints always show.
const DECLUTTER_PX=16;
const DECLUTTER_RANK={city:0,station:1,jump:1,lpoint:2,om:2};
function declutterPlaces(drawn){
  const rank=d=>d.special||d.isWp?-1:(DECLUTTER_RANK[d.L.type]??(d.L.qt?3:4));
  const order=drawn.map((d,i)=>[d,i]).sort((a,b)=>rank(a[0])-rank(b[0])||a[0].q[2]-b[0].q[2]);
  const grid=new Map(), cell=DECLUTTER_PX, key=(cx,cy)=>cx+","+cy, keep=new Set();
  for(const [d,i] of order){ const cx=Math.floor(d.q[0]/cell), cy=Math.floor(d.q[1]/cell);
    if(rank(d)>=0){ let near=false;
      for(let dx=-1;dx<=1&&!near;dx++) for(let dy=-1;dy<=1&&!near;dy++) for(const o of grid.get(key(cx+dx,cy+dy))||[])
        if(Math.hypot(o[0]-d.q[0],o[1]-d.q[1])<DECLUTTER_PX){ near=true; break; }
      if(near) continue; }
    const k=key(cx,cy); if(!grid.has(k)) grid.set(k,[]); grid.get(k).push(d.q); keep.add(i); }
  const kept=drawn.filter((d,i)=>keep.has(i)); drawn.length=0; drawn.push(...kept); }
function label(text,x,y,{color="#c3cee0",font="500 12px 'Inter',Segoe UI,sans-serif",force=false,align="left"}={}){
  ctx.font=font; const w=ctx.measureText(text).width, h=14, lx=align==="center"?x-w/2:x;
  if(!force && !labelFree(lx-2,y-h+3,w+4,h+2)) return false; if(force) labelBoxes.push([lx-2,y-h+3,lx+w+2,y+5]);
  ctx.fillStyle="rgba(5,8,15,.85)"; ctx.fillText(text,lx+1,y+1); ctx.fillStyle=color; ctx.fillText(text,lx,y); return true; }
function glyph(type,x,y,r,color){
  ctx.save(); ctx.strokeStyle=color; ctx.fillStyle=color; ctx.lineWidth=1.6;
  switch(type){
    case "city": ctx.fillRect(x-r,y-r,2*r,2*r); break;
    case "station": ctx.beginPath(); ctx.moveTo(x,y-r-1.5); ctx.lineTo(x+r+1.5,y); ctx.lineTo(x,y+r+1.5); ctx.lineTo(x-r-1.5,y); ctx.closePath(); ctx.stroke(); break;
    case "cave": ctx.beginPath(); ctx.moveTo(x,y-r); ctx.lineTo(x+r,y+r*.8); ctx.lineTo(x-r,y+r*.8); ctx.closePath(); ctx.fill(); break;
    case "wreck": ctx.beginPath(); ctx.moveTo(x-r,y-r); ctx.lineTo(x+r,y+r); ctx.moveTo(x+r,y-r); ctx.lineTo(x-r,y+r); ctx.stroke(); break;
    case "field": ctx.setLineDash([2,2]); ctx.beginPath(); ctx.arc(x,y,r,0,7); ctx.stroke(); break;
    case "comm": ctx.strokeRect(x-r*.8,y-r*.8,1.6*r,1.6*r); break;
    case "jump": ctx.lineWidth=2; ctx.beginPath(); ctx.arc(x,y,r+1.5,0,7); ctx.stroke(); ctx.beginPath(); ctx.arc(x,y,r-1.5,0,7); ctx.stroke(); break;
    case "om": case "lpoint": ctx.beginPath(); ctx.arc(x,y,r*.9,0,7); ctx.moveTo(x-r-2,y); ctx.lineTo(x+r+2,y); ctx.moveTo(x,y-r-2); ctx.lineTo(x,y+r+2); ctx.stroke(); break;
    default: ctx.beginPath(); ctx.arc(x,y,r*.8,0,7); ctx.fill();
  } ctx.restore(); }
function flag(x,y,color,big){ const s=big?1.25:1; ctx.save(); ctx.strokeStyle="#05080f"; ctx.lineWidth=1.5; ctx.fillStyle=color;
  ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(x,y-18*s); ctx.lineTo(x+11*s,y-14*s); ctx.lineTo(x,y-10*s); ctx.closePath(); ctx.stroke(); ctx.fill();
  ctx.strokeStyle=color; ctx.lineWidth=1.6; ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(x,y-18*s); ctx.stroke(); ctx.restore(); }
function diamond(x,y,color){ ctx.save(); ctx.translate(x,y-15); ctx.fillStyle=color; ctx.strokeStyle="#05080f"; ctx.lineWidth=1.5;
  ctx.beginPath(); ctx.moveTo(0,9); ctx.lineTo(-7,0); ctx.lineTo(0,-8); ctx.lineTo(7,0); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  ctx.strokeStyle="rgba(255,95,168,.7)"; ctx.beginPath(); ctx.moveTo(x,y-6); ctx.lineTo(x,y); ctx.stroke(); }

// Active contract objectives with a map position in the current system.
function missionMarks(t){
  const out=[]; if(!S.live||!S.show.missions) return out;
  for(const c of S.live.contracts) if(c.status==="active") for(const o of c.objectives){ if(o.status!=="active") continue;
    let g=null, body=null;
    if(o.marker && o.marker.system===S.system && !o.marker.body){ g=o.marker.pos; }          // rest stop at a Lagrange point
    else if(o.marker && o.marker.system===S.system && S.bodyMap[o.marker.body]){ body=o.marker.body; g=toGlobal(S.bodyMap[body],o.marker.pos,t); }
    else if(o.location && S.locMap[o.location]?.system===S.system){ const L=S.locMap[o.location]; g=globalPos(L,t); body=L.body; }
    if(g) out.push({c,o,g,body}); }
  return out; }

// A path through the route, sampled so surface legs follow the planet's curve.
function legSamples(a,b,t){ // a,b: {g, body, local}
  if(a.body && a.body===b.body && a.local && b.local && S.bodyMap[a.body]){ const B=S.bodyMap[a.body], ra=Math.hypot(...a.local), rb=Math.hypot(...b.local), chord=d3(a.local,b.local);
    if(ra&&rb){ const hump=Math.min(B.radius*0.004, chord*0.03)+30;   // keep the arc just above the ground
    const n=Math.min(120,Math.max(12,Math.round(chord/B.radius*80))); const pts=[];
    for(let i=0;i<=n;i++){ const f=i/n; const R=ra+(rb-ra)*f+hump*Math.sin(Math.PI*f); pts.push({g:toGlobal(B,slerpLocal(a.local,b.local,f,R),t),body:a.body}); } return pts; } }
  // Between two bodies (or a body and space): up from the ground to orbit, across, and down. A straight chord
  // from one surface to another used to run through the planet it left (or the one it went to) when that
  // place was on the far side, so the whole leg was hidden behind the globe and the stop looked unlinked.
  const up=n=>{ const B=n.body&&n.local&&S.bodyMap[n.body]; if(!B) return null; const r=Math.hypot(...n.local); if(!r) return null;
    const R=Math.max(r,(B.om||0)>B.radius?B.om:B.radius*1.45); return {B,r,R}; };
  const ua=up(a), ub=up(b), pts=[];
  const climb=(n,u,rev)=>{ const out=[]; for(let i=0;i<=8;i++){ const f=i/8, R=u.r+(u.R-u.r)*f; out.push({g:toGlobal(u.B,n.local.map(v=>v/u.r*R),t),body:n.body}); } return rev?out.reverse():out; };
  const A=ua?climb(a,ua,false):[{g:a.g,body:null}], Bp=ub?climb(b,ub,true):[{g:b.g,body:null}];
  const s=A[A.length-1].g, e=Bp[0].g; pts.push(...A);
  for(let i=1;i<24;i++){ const f=i/24; pts.push({g:[0,1,2].map(k=>s[k]+(e[k]-s[k])*f), body:null}); }
  pts.push(...Bp); return pts; }
function nodeOf(name,t){ const L=S.locMap[name];
  if(!L){ const b=S.bodyMap?.[name]; return b&&b.center&&b.system===S.system?{g:b.center,body:null,local:null,r:b.radius||0}:null; }      // a planet or moon (map marks): r so framing keeps all of it in view
  if(!L.pos||L.system!==S.system) return null; return {g:globalPos(L,t), body:L.kind==="surface"?L.body:null, local:L.kind==="surface"?L.pos:null}; }
// On a planet you turn with it, so place the last reading by its ground position, not its old space position.
// Between readings the server estimates where you've got to from the game's telemetry (game/deadreckon.py):
// flying over a planet from your heading, speed and altitude, or along a quantum jump. The map draws you there,
// with a dashed ring the size of the error; calibrations and datarunner readings still use the real reading.
function playerEst(){ const e=S.live?.player_est, p=S.live?.player; if(!e||!p||(e.system||p.system)!==p.system) return null; return e; }
function playerG(t){ const p=S.live?.player; if(!p) return null; const e=playerEst();
  if(e) return e.body&&e.local&&S.bodyMap[e.body] ? toGlobal(S.bodyMap[e.body],e.local,t) : e.pos;
  return p.body&&p.local&&S.bodyMap[p.body] ? toGlobal(S.bodyMap[p.body],p.local,t) : p.pos; }
function playerNode(){ const p=S.live?.player, e=playerEst();
  if(p&&p.system===S.system){ const body=e?e.body:p.body, local=e?e.local:p.local;
    S.lastPN={sys:p.system, body, local, pos:e?e.pos:p.pos, at:Date.now()}; return {g:playerG(now()), body, local, est:e}; }
  // Your position dropped out for a moment (or the log briefly named another system): keep the route and guide
  // lines drawn from where you were last seen, for up to 10 minutes, instead of losing them until the next reading.
  const L=S.lastPN; if(!L||L.sys!==S.system||S.live?.game_off||Date.now()-L.at>600000) return null;
  const B=L.body&&L.local&&S.bodyMap[L.body]; return {g:B?toGlobal(B,L.local,now()):L.pos, body:L.body, local:L.local, stale:true}; }
// The way your ship is pointing (the game's telemetry: compass heading, 0 = north), drawn as an arrow from
// the "You" marker. Near a planet or moon only: that's where a compass heading means something. Your
// position itself still comes from /showlocation; the arrow turns live as you turn.
// facingDir: the screen direction of that heading ({dx,dy}, unit length), or null
function facingDir(pn,q){ const v=S.live?.telemetry?.vehicle; if(!v||v.heading==null||!pn.body||!pn.local) return null;
  const B=S.bodyMap?.[pn.body]; if(!B) return;
  if(B.kind==="asteroid") return null;      // Delamar (Levski's rock) has no pole: the game's compass heading there points nowhere real
  if(typeof drHigh==="function"&&drHigh(pn.body,pn.local)) return null;   // Grim HEX, high over Yela: no ground for the heading
  const p=pn.local, r=Math.hypot(p[0],p[1],p[2]); if(!r) return;
  const u=[p[0]/r,p[1]/r,p[2]/r];
  let N=[-u[2]*u[0],-u[2]*u[1],1-u[2]*u[2]]; const nl=Math.hypot(...N); if(nl<1e-6) return; N=N.map(x=>x/nl);   // north: towards the pole
  const E=[-u[1],u[0],0].map(x=>x/(Math.hypot(u[0],u[1])||1));                                            // east: pole x up
  const h=v.heading*Math.PI/180, d=[N[0]*Math.cos(h)+E[0]*Math.sin(h),N[1]*Math.cos(h)+E[1]*Math.sin(h),N[2]*Math.cos(h)+E[2]*Math.sin(h)];
  // the step along the heading grows with the camera's distance: a fixed few km came out under a pixel once you
  // zoomed out past the planet, so there was no direction and the ship icon stopped turning (it pointed straight up)
  const cd=typeof camW!=="undefined"&&pn.g?d3(camW,pn.g):0, k=Math.max(r*0.002,50,cd*0.05), q2=proj(toGlobal(B,[p[0]+d[0]*k,p[1]+d[1]*k,p[2]+d[2]*k],now())); if(!q2) return;
  let dx=q2[0]-q[0], dy=q2[1]-q[1]; const l=Math.hypot(dx,dy); if(l<0.01) return null; return {dx:dx/l,dy:dy/l}; }
// Out in space there's no compass heading, so the ship is turned the way it's going instead, worked out from what
// Quantum knows (kept as a direction in space, S.youHead, so it holds as the camera moves):
//  - in a quantum jump: at its destination (or the place you're being guided to, when the log's destination isn't known);
//  - once a jump ends: the way the jump went (from where it started to where it ended), since that's how you came out;
//  - after that, each new position (a /showlocation, or the estimate between them) more than 1 km from the last turns it
//    the way you moved; and when that's roughly towards your next stop or guide (within 25°), straight at it.
//  - a real /showlocation counts mid-jump too, and beats the guesses above for that jump (trackFix): the log often
//    doesn't say where a jump is going, or never logs it ending.
// Null when none of these is known (the icon then points up).
// The guide first, then the next stop. One in another system has no direction from here: the gateway to it does.
function youTarget(t){ const sys=S.live?.player?.system;
  for(const x of [S.live?.guide,S.live?.next]){ if(!x?.name) continue; const nd=nodeOf(x.name,t); if(nd) return nd.g; }
  for(const x of [S.live?.guide,S.live?.next]){ if(!x?.system||!sys||x.system===sys) continue;
    const nd=nodeOf(`${x.system} Gateway`,t)||nodeOf(`${x.system} Gateway (${sys})`,t); if(nd) return nd.g; }
  return null; }
function headSet(dir,how){ if(!dir) return; const l=Math.hypot(dir[0],dir[1],dir[2]); if(!(l>0)) return; S.youHead={dir:[dir[0]/l,dir[1]/l,dir[2]/l],how,at:Date.now()}; }
// The way you moved, or straight at `g` when that's within 25° of it
function headAim(dir,from,g){ if(!g) return {dir,how:"moved"}; const w=[g[0]-from[0],g[1]-from[1],g[2]-from[2]];
  const c=(dir[0]*w[0]+dir[1]*w[1]+dir[2]*w[2])/((Math.hypot(...dir)*Math.hypot(...w))||1);
  return c>Math.cos(25*Math.PI/180)?{dir:w,how:"towards"}:{dir,how:"moved"}; }
// Has a /showlocation taken during this jump already said which way you're going?
function headRead(at){ const h=S.youHead; return !!h&&h.jump!=null&&h.jump===at; }
// Each new real /showlocation (not a place the log named, not an estimate): the ship faces the way you went since the
// one before, or since the jump started. Near a planet its spin also moves you, so there it takes a long way (10 Mm).
function trackFix(pn,t){ const p=S.live?.player; if(!p||p.approx||!p.fix_t||!p.pos) return; const F=S.youFix;
  if(F&&F.t===p.fix_t) return;
  const here={t:p.fix_t,g:p.pos,body:p.body||null,sys:p.system};
  if(!F||F.sys!==here.sys){ S.youFix=here; return; }
  const dir=[0,1,2].map(i=>here.g[i]-F.g[i]);
  if(Math.hypot(...dir)<=(here.body||F.body?1e7:1000)){ if(here.body||F.body) S.youFix=here; else F.t=here.t; return; }   // hardly moved: measured from the same spot next time
  const tv=S.live?.travel, jump=tv?.state==="jumping"?tv.at:null, nd=jump!=null&&tv.to&&nodeOf(tv.to,t);
  const a=headAim(dir,here.g,nd?nd.g:youTarget(t)); headSet(a.dir,a.how); if(S.youHead) S.youHead.jump=jump;
  S.youFix=here; }
function travelDir(pn,q){ const t=now(), sd=(g)=>{ const q2=g&&proj(g); if(!q2) return null; let dx=q2[0]-q[0], dy=q2[1]-q[1]; const l=Math.hypot(dx,dy);
    return l>0.5?{dx:dx/l,dy:dy/l}:null; };
  const tv=S.live?.travel, e=S.live?.player_est, to=(e&&e.how==="qt"&&e.to)||(tv&&tv.state==="jumping"&&tv.to);
  const read=tv?.state==="jumping"&&headRead(tv.at);      // (then S.youHead, below)
  if(to&&!read){ const nd=nodeOf(to,t); const d=nd&&sd(nd.g); if(d) return d; }
  if(tv?.state==="jumping"&&!read){ const g=youTarget(t), d=g&&sd(g); if(d) return d; }
  const h=S.youHead; if(h&&Date.now()-h.at<3600000){ const k=Math.max(d3(camW,pn.g)*0.05,1000);
    const d=sd([pn.g[0]+h.dir[0]*k,pn.g[1]+h.dir[1]*k,pn.g[2]+h.dir[2]*k]); if(d) return d; }
  const tr=S.youTrail; if(tr&&tr.prev&&Date.now()-tr.at<600000){ const q0=proj(tr.prev), q1=proj(pn.g); if(q0&&q1){ let dx=q1[0]-q0[0], dy=q1[1]-q0[1]; const l=Math.hypot(dx,dy);
      if(l>0.5) return {dx:dx/l,dy:dy/l}; } }
  return null; }
// Remembers where you were before your latest position (more than 1 km away), for travelDir. In the body's own frame
// when you're on or near one (so its spin isn't taken for movement); otherwise in space. Also keeps S.youHead (above).
function trackYou(pn){ if(!pn||pn.stale) return; const tr=S.youTrail||(S.youTrail={cur:null,prev:null,at:0}), cur=tr.cur;
  const here={g:pn.g, body:pn.body, local:pn.local}, t=now();
  // the jump: where it started, where it's going; when it ends, the ship faces the way it went
  const tv=S.live?.travel, J=S.youJump;
  if(tv?.state==="jumping"){ if(!J||J.at!==tv.at){ S.youJump={at:tv.at,from:cur?cur.g:pn.g,to:tv.to,done:false};
      // a new jump: the way you faced before it says nothing any more, and readings are measured from where it started
      S.youHead=null; tr.prev=null; if(cur) S.youFix={t:S.youFix?.t??null,g:cur.g,body:cur.body||null,sys:S.live.player?.system}; }
    else if(tv.to&&!J.to) J.to=tv.to;
    const nd=S.youJump.to&&nodeOf(S.youJump.to,t), g=nd?nd.g:youTarget(t); if(g&&!pn.body&&!headRead(tv.at)) headSet([g[0]-pn.g[0],g[1]-pn.g[1],g[2]-pn.g[2]],"jump"); }
  else if(J&&!J.done){ J.done=true; const nd=J.to&&nodeOf(J.to,t), g=nd?nd.g:pn.g;
    if(J.from&&d3(J.from,g)>1e5&&!headRead(J.at)) headSet([g[0]-J.from[0],g[1]-J.from[1],g[2]-J.from[2]],"jumped"); }
  const moved=!cur?Infinity:(cur.body&&cur.body===here.body&&cur.local&&here.local)?d3(cur.local,here.local):(!cur.body&&!here.body?d3(cur.g,here.g):Infinity);
  if(moved>1000){ if(cur&&moved!==Infinity){ tr.prev=cur; tr.at=Date.now();
      // out in space and not mid-jump: you moved this way. Heading roughly for your next stop? Then at it.
      if(!here.body&&!cur.body&&tv?.state!=="jumping"){ const dir=[here.g[0]-cur.g[0],here.g[1]-cur.g[1],here.g[2]-cur.g[2]], g=youTarget(t);
        const a=headAim(dir,here.g,g); headSet(a.dir,a.how); } }
    else if(cur){ tr.prev=null; } tr.cur=here; }
  trackFix(pn,t);
  if(tr.prev&&tr.prev.body&&tr.prev.local&&S.bodyMap[tr.prev.body]) tr.prev={...tr.prev, g:toGlobal(S.bodyMap[tr.prev.body],tr.prev.local,now())}; }
function facingArrow(pn,q){ const f=facingDir(pn,q); if(!f) return; const {dx,dy}=f;
  const L=30, tx=q[0]+dx*L, ty=q[1]+dy*L, nx=-dy, ny=dx;
  ctx.save(); ctx.lineCap="round"; ctx.strokeStyle="rgba(5,8,15,.85)"; ctx.lineWidth=5; ctx.beginPath(); ctx.moveTo(q[0]+dx*7,q[1]+dy*7); ctx.lineTo(tx-dx*6,ty-dy*6); ctx.stroke();
  ctx.strokeStyle="#7fe7ff"; ctx.lineWidth=2.5; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(tx,ty); ctx.lineTo(tx-dx*11+nx*6,ty-dy*11+ny*6); ctx.lineTo(tx-dx*8,ty-dy*8); ctx.lineTo(tx-dx*11-nx*6,ty-dy*11-ny*6); ctx.closePath();
  ctx.fillStyle="#7fe7ff"; ctx.strokeStyle="#05080f"; ctx.lineWidth=1.5; ctx.fill(); ctx.stroke(); ctx.restore(); }
const YOU_SHIP_PX=30;
// A ship with no icon of its own gets its size class's generic marker (snub, small, medium, heavy, capital), and
// one Quantum can't place at all gets the plain player marker. Which class is asked of the app once per ship
// (api_catalog.ship_marker_class); until it answers, the dot is drawn as before.
S.youShipCls=S.youShipCls||{};
function youShipGeneric(v){ const key=`${v.name||""}|${v.class||""}`, have=S.youShipCls[key];
  if(have!==undefined) return have==="…"?null:have?"generic_"+have:"generic_player";
  S.youShipCls[key]="…";
  // the map redraws every frame, so the answer shows by itself; no answer: the player marker
  Promise.resolve(api()?.ship_marker_class?.(v.name||null,v.class||null)).then(r=>{ S.youShipCls[key]=r?.ok?(r.cls||""):"";
      if(!S.youShipCls[key]) setTimeout(()=>{ delete S.youShipCls[key]; },60000); })      // not known (yet): asked again in a minute
    .catch(()=>{ S.youShipCls[key]=""; setTimeout(()=>{ delete S.youShipCls[key]; },60000); });
  return null; }
function drawYouShip(pn,q){ const v=S.live?.telemetry?.vehicle; if(!v||pn.stale||typeof shipIconKey!=="function") return false;
  const k=shipIconKey(v.class||v.name)||shipIconKey(v.name)||youShipGeneric(v); if(!k) return false;
  const px=YOU_SHIP_PX, cv=gameIconCanvas("ship:"+k,"#7fe7ff",px*(window.devicePixelRatio||1)); if(!cv) return false;      // (still loading: the dot this frame)
  const f=facingDir(pn,q)||travelDir(pn,q), a=f?Math.atan2(f.dy,f.dx):-Math.PI/2;                                      // the icons point right (+x)
  ctx.save(); ctx.translate(q[0],q[1]); ctx.rotate(a); ctx.shadowColor="rgba(2,5,12,.95)"; ctx.shadowBlur=5;
  ctx.drawImage(cv,-px/2,-px/2,px,px); ctx.shadowBlur=0; ctx.drawImage(cv,-px/2,-px/2,px,px); ctx.restore(); return true; }
function strokePath(samples,{color,width,glow,dash=null,offset=0,alpha=1}){
  let prev=null; const segs=[]; let cur=[];
  for(const s of samples){ const q=proj(s.g); const vis=q&&visible(s.g,s.body); if(vis){ cur.push(q); } else { if(cur.length>1) segs.push(cur); cur=[]; } }
  if(cur.length>1) segs.push(cur);
  ctx.save(); ctx.lineCap="round"; ctx.lineJoin="round"; ctx.globalAlpha=alpha;
  for(const seg of segs){ if(glow){ ctx.strokeStyle=glow; ctx.lineWidth=width+6; ctx.beginPath(); seg.forEach((q,i)=>i?ctx.lineTo(q[0],q[1]):ctx.moveTo(q[0],q[1])); ctx.stroke(); }
    ctx.strokeStyle=color; ctx.lineWidth=width; if(dash){ ctx.setLineDash(dash); ctx.lineDashOffset=offset; }
    ctx.beginPath(); seg.forEach((q,i)=>i?ctx.lineTo(q[0],q[1]):ctx.moveTo(q[0],q[1])); ctx.stroke(); ctx.setLineDash([]); }
  ctx.restore(); }

// Distance rings on the ground around the view point (only when close to a surface).
function drawRangeRings(t){
  if(!S.show.rings) return;                                                    // Layers > Distance rings
  if(city3dInCity()) return;                  // hidden while you're in a 3D city (they cut across the buildings); back when you leave
  const sb=surfaceBodyOf(S.focus); if(!sb) return; const B=S.bodyMap[sb]; if(S.cam.dist>B.radius*0.4) return;
  const c=toLocal(B,S.cam.target,t), R=Math.hypot(...c), up=norm3(c); let east=cross3([0,0,1],up); if(Math.hypot(...east)<1e-6) east=[1,0,0]; east=norm3(east); const north=cross3(up,east);
  const target=S.cam.dist*0.35, p10=Math.pow(10,Math.floor(Math.log10(target))); let step=p10; for(const m of [1,2,5]) if(m*p10<=target) step=m*p10;
  ctx.save(); ctx.font="600 11px 'Exo 2',sans-serif";
  for(let k=1;k<=3;k++){ const rr=step*k, ang=rr/R; let first=null, prev=null; ctx.strokeStyle="rgba(200,220,255,.22)"; ctx.lineWidth=1; ctx.setLineDash([3,5]); ctx.beginPath();
    for(let i=0;i<=96;i++){ const a=i/96*Math.PI*2, dir=[0,1,2].map(j=>Math.cos(a)*east[j]+Math.sin(a)*north[j]);
      const pl=[0,1,2].map(j=>(up[j]*Math.cos(ang)+dir[j]*Math.sin(ang))*R); const q=proj(toGlobal(B,pl,t)); if(!q){ prev=null; continue; }
      if(prev) ctx.lineTo(q[0],q[1]); else ctx.moveTo(q[0],q[1]); prev=q; }
    ctx.stroke(); ctx.setLineDash([]);
    const lp=[0,1,2].map(j=>(up[j]*Math.cos(ang)-east[j]*Math.sin(ang))*R); const q=proj(toGlobal(B,lp,t)); if(q){ ctx.fillStyle="rgba(200,220,255,.55)"; ctx.fillText(fmtDist(rr),q[0]+4,q[1]-4); } }
  // north tick
  const np=[0,1,2].map(j=>(up[j]*Math.cos(step*3.4/R)+north[j]*Math.sin(step*3.4/R))*R); const qn=proj(toGlobal(B,np,t));
  if(qn){ ctx.fillStyle="rgba(127,231,255,.8)"; ctx.font="700 13px 'Exo 2',sans-serif"; ctx.textAlign="center"; ctx.fillText("N",qn[0],qn[1]+4); ctx.textAlign="left"; }
  ctx.restore(); }
// Arrow at the screen edge pointing to an off-screen target.
function edgeArrow(g,color,text){
  V3.set(g[0]-O[0],g[1]-O[1],g[2]-O[2]).applyMatrix4(camera.matrixWorldInverse); const behind=V3.z>0;
  const q=proj(g); if(q && q[0]>30 && q[0]<W-30 && q[1]>30 && q[1]<H-30) return;
  let dx,dy; if(q&&!behind){ dx=q[0]-W/2; dy=q[1]-H/2; } else { dx=V3.x*(behind?-1:1); dy=-V3.y*(behind?-1:1); if(behind){ dx=-dx; dy=-dy; } }
  const L=Math.hypot(dx,dy)||1; dx/=L; dy/=L; const m=40, k=Math.min((W/2-m)/Math.abs(dx||1e-9),(H/2-m)/Math.abs(dy||1e-9)); const x=W/2+dx*k, y=H/2+dy*k;
  ctx.save(); ctx.translate(x,y); ctx.rotate(Math.atan2(dy,dx)); ctx.fillStyle=color; ctx.beginPath(); ctx.moveTo(12,0); ctx.lineTo(-7,-8); ctx.lineTo(-3,0); ctx.lineTo(-7,8); ctx.closePath(); ctx.fill(); ctx.restore();
  ctx.font="600 12px 'Exo 2',sans-serif"; const w=ctx.measureText(text).width;
  const lx=Math.min(Math.max(x-dx*22-(dx>0?w:dx<0?0:w/2),8),W-w-8), ly=Math.min(Math.max(y-dy*22+4,18),H-8);
  label(text,lx,ly,{color,font:"600 12px 'Exo 2',sans-serif",force:true}); }
function drawOverlay(t){
  ctx.clearRect(0,0,W,H); labelBoxes=[]; S.picks=[];
  if(!S.bodies.length){ ctx.fillStyle="#7684a0"; ctx.font="500 15px 'Inter',sans-serif"; ctx.textAlign="center";
    ctx.fillText("No map data yet. Run  python import_data.py  and restart the app.",W/2,H/2); ctx.textAlign="left"; return; }
  prepOcclusion();
  // While a trade run is previewed, the map shows only that run: your Route and the guide line come back when it closes.
  // A trade preview or a commodity's terminals on the map show just that: your own route stays hidden meanwhile
  const solo=!!(S.preview||S.mapMarks), live=S.live, route=solo?[]:(live?.route||[]), stopIdx=Object.fromEntries(route.map((n,i)=>[n,i+1]));
  const f=H/2/Math.tan(camera.fov*Math.PI/360);
  drawRangeRings(t);
  // ---- route & guide paths (under the markers)
  const dash=(performance.now()/60)%20;
  // After "Plan route" the path draws itself stop by stop.
  const rv=S.reveal?Math.min(1,Math.max(0,(performance.now()-S.reveal-700)/(700+route.length*260))):1; if(rv>=1) S.reveal=null;
  const P=rv*route.length; S.revealP=P;
  if(route.length){ let prev=playerNode(); route.forEach((n,i)=>{ const nd=nodeOf(n,t); const f=Math.min(1,Math.max(0,P-i));
      if(prev&&nd&&f>0){ let smp=legSamples(prev,nd,t); if(f<1) smp=smp.slice(0,Math.max(2,Math.ceil(smp.length*f)));
        strokePath(smp,{color:"#4b8dff",width:i===0?2.8:2,glow:"rgba(75,141,255,.24)",dash:i===0?[10,9]:[6,6],offset:i===0?-dash:0}); }
    prev=nd||prev; }); }
  const guide=solo?null:live?.guide; let gnode=null;
  if(guide && S.locMap[guide.name]){ gnode=nodeOf(guide.name,t); const pn=playerNode(); if(gnode&&pn) strokePath(legSamples(pn,gnode,t),{color:"#7fe7ff",width:2.4,glow:"rgba(127,231,255,.18)",dash:[4,7],offset:-dash}); }
  if(S.preview){ let prev=nodeOf(S.preview[0],t)?playerNode():null; for(const n of S.preview){ const nd=nodeOf(n,t);
      if(prev&&nd) strokePath(legSamples(prev,nd,t),{color:"#57e39b",width:2.6,glow:"rgba(87,227,155,.22)",dash:[9,8],offset:-dash}); prev=nd||prev; } }
  // ---- bodies: dots and labels when small, labels always
  const bodyLabels=[];
  for(const o of sysObjs){ const b=o.b, q=proj(b.center); if(!q) continue; const pr=o.pr;
    if(city3dDown()&&!visible(b.center,null)) continue;   // below the city's horizon
    if(pr<3&&S.labels?.icons!==false){ const gi=b.kind==="moon"?"moon":b.kind==="planet"?"planet":b.kind==="asteroid"?"asteroid":null;   // the game's marks when tiny
      if(!(gi&&drawGameIcon(ctx,gi,q[0],q[1],b.kind==="planet"?15:12,"#8fa9d0"))){
        if(b.kind!=="star"){ ctx.fillStyle="#8fa9d0"; ctx.beginPath(); ctx.arc(q[0],q[1],b.kind==="planet"?3.2:2.2,0,7); ctx.fill(); } } }
    S.picks.push({kind:"body",name:b.name,x:q[0],y:q[1],r:Math.max(pr,12),pr,depth:q[2]});
    bodyLabels.push([b,q,pr]); }
  // ---- locations
  const drawn=[];
  const selName=S.selected?.kind==="loc"?S.selected.name:null;
  for(const L of S.locs){ if(L.system!==S.system||!L.pos) continue;
    const special = stopIdx[L.name] || L.name===selName || L.name===guide?.name || S.preview?.includes(L.name) || S.mapMarks?.some(m=>m.name===L.name);
    const isWp = L.source==="user" || L.source==="mission";
    if(!special){ if(isWp){ if(!S.show.waypoints || (L.source==="user"&&!L.pinned)) continue; } else if(!S.layers[L.type]||(S.layers.wikelo===false&&isWikelo(L))) continue;
      if(L.mergedInto && S.layers[S.locMap[L.mergedInto]?.type]) continue; }   // shown as its station
    // Orbital markers float well clear of the planet, so they show from further out than ground places.
    let bodyPx=Infinity; if(L.kind==="surface"){ const o=sysObjs.find(o=>o.b.name===L.body); bodyPx=o?o.pr:0; if(bodyPx < (isWp?6:L.type==="om"?14:70) && !special) continue; }
    const g=globalPos(L,t), q=proj(g); if(!q||q[0]<-40||q[0]>W+40||q[1]<-40||q[1]>H+40) continue;
    if(city3dDown() && !special && L.kind==="space" && q[2]>5e5) continue;   // in the 3D city, far stations don't fill its sky
    // A city's spaceport sits right beside it: from afar its icon covers the city's, so it shows only within 350 km
    if(!special && L.kind==="surface" && /spaceport/i.test(L.name) && Math.hypot(g[0]-camW[0],g[1]-camW[1],g[2]-camW[2])>SPACEPORT_SHOW_M) continue;
    if(!visible(g, L.kind==="surface"?L.body:null)) continue;
    drawn.push({L,q,bodyPx,isWp,special:!!special}); }
  declutterPlaces(drawn);
  for(const d of drawn){ const {L,q,isWp}=d; if(isWp) continue; const col=TYPES[L.type]?.color||"#aab", gi=locIcon(L);
    // Layers > Place icons off: the place stays (its 3D city or station, hover and click) without its map symbol
    if(S.labels?.icons===false && !d.special){ S.picks.push({kind:"loc",name:L.name,x:q[0],y:q[1],r:11,depth:q[2]}); continue; }
    // the game's own symbol where there is one (stations, outposts, mining, spaceports, Wikelo), else the drawn shape
    if(!(gi&&drawGameIcon(ctx,gi,q[0],q[1],gi==="spaceport"||gi==="wikelo"||L.type==="city"?19:16,col))) glyph(L.type,q[0],q[1],L.type==="city"?4.5:3.6,col);
    S.picks.push({kind:"loc",name:L.name,x:q[0],y:q[1],r:11,depth:q[2]}); }
  // ---- mission markers
  const marks=missionMarks(t);
  for(const m of marks){ const q=proj(m.g); if(!q||!visible(m.g,m.body)) continue; if(!drawGameIcon(ctx,"objective",q[0],q[1]-14,17,"#ff5fa8")) diamond(q[0],q[1],"#ff5fa8");   // the game's objective mark
    S.picks.push({kind:"mission",name:m.o.location||m.o.label,x:q[0],y:q[1]-15,r:10,mission:m,depth:q[2]}); labelBoxes.push([q[0]-8,q[1]-25,q[0]+8,q[1]]); }
  // ---- waypoints (flags)
  for(const d of drawn){ if(!d.isWp) continue; const {L,q}=d; const wc=L.source==="mission"?"#ff5fa8":"#9dff7a", wz=L.name===guide?.name?24:19;   // the game's destination pin, its tip on the spot
    if(L.icon&&L.source==="user"){ if(!drawGameIcon(ctx,L.icon,q[0],q[1]-wz/2,wz,wc)) flag(q[0],q[1],wc,L.name===guide?.name); }   // its own icon, picked when saved
    else if(!drawGameIcon(ctx,L.source==="mission"?"objective":"nav_destination",q[0],q[1]-wz/2,wz,wc)) flag(q[0],q[1],wc,L.name===guide?.name);
    S.picks.push({kind:"loc",name:L.name,x:q[0]+4,y:q[1]-12,r:12,depth:q[2]}); labelBoxes.push([q[0]-2,q[1]-20,q[0]+14,q[1]]); }
  // ---- route waypoint numbers
  const seen=new Set();
  route.forEach((n,i)=>{ if(P<i+0.999||seen.has(n)) return; const nd=nodeOf(n,t); if(!nd) return; const q=proj(nd.g); if(!q||!visible(nd.g,nd.body)) return;
    seen.add(n); const nums=route.map((m,k)=>m===n&&P>=k+0.999?k+1:0).filter(Boolean).join(" · ");
    ctx.font="700 11px 'Exo 2',sans-serif"; const bw=Math.max(20,ctx.measureText(nums).width+12);
    ctx.beginPath(); if(ctx.roundRect) ctx.roundRect(q[0]-bw/2,q[1]-10,bw,20,10); else ctx.arc(q[0],q[1],10,0,7);
    ctx.fillStyle=i===0?"#4b8dff":"#05080f"; ctx.fill(); ctx.lineWidth=2; ctx.strokeStyle="#4b8dff"; ctx.stroke();
    ctx.fillStyle=i===0?"#ffffff":"#4b8dff"; ctx.textAlign="center"; ctx.fillText(nums,q[0],q[1]+4); ctx.textAlign="left";
    S.picks.push({kind:"loc",name:n,x:q[0],y:q[1],r:11,depth:q[2]}); labelBoxes.push([q[0]-bw/2,q[1]-11,q[0]+bw/2,q[1]+11]);
    label(n,q[0]+bw/2+4,q[1]+4,{color:"#bcd9ff",font:"600 12.5px 'Inter',sans-serif",force:i===0}); });
  // ---- player
  const pn=playerNode(); trackYou(pn);
  if(pn){ const q=proj(pn.g); if(q&&visible(pn.g,pn.body)){ const ph=(performance.now()/1400)%1;
    ctx.strokeStyle=`rgba(127,231,255,${.55*(1-ph)})`; ctx.lineWidth=2; ctx.beginPath(); ctx.arc(q[0],q[1],7+ph*18,0,7); ctx.stroke();
    if(S.live.player?.approx||pn.stale){ ctx.save(); ctx.setLineDash([3,3]); ctx.strokeStyle="#7fe7ff"; ctx.lineWidth=1.5; ctx.beginPath(); ctx.arc(q[0],q[1],12,0,7); ctx.stroke(); ctx.restore(); }
    if(pn.est&&pn.est.err_m){ const e=pn.est, D=d3(camW,pn.g), px=Math.max(12,Math.min(220,e.err_m/Math.max(D,1)*f));   // the estimate's error, to scale
      ctx.save(); ctx.setLineDash([2,5]); ctx.strokeStyle="rgba(127,231,255,.55)"; ctx.lineWidth=1.2; ctx.beginPath(); ctx.arc(q[0],q[1],px,0,7); ctx.stroke(); ctx.restore(); }
    // In a ship Quantum has an icon for (shipicons.js): that ship instead of the dot, its nose turned to its heading
    // (straight up when there's no heading). Otherwise the dot, with the heading arrow.
    if(!drawYouShip(pn,q)){ facingArrow(pn,q);
      ctx.fillStyle="#7fe7ff"; ctx.beginPath(); ctx.arc(q[0],q[1],5.5,0,7); ctx.fill(); ctx.strokeStyle="#05080f"; ctx.lineWidth=2; ctx.stroke(); }
    labelBoxes.push([q[0]-10,q[1]-10,q[0]+10,q[1]+10]); label(pn.stale?"You (last seen)":pn.est?(pn.est.how==="qt"?`You · quantum ${Math.round((pn.est.progress||0)*100)}%`:"You (estimated)"):"You",q[0]+10,q[1]-8,{color:"#7fe7ff",font:"700 12px 'Exo 2',sans-serif",force:true});
    // Ships that just streamed in near you (profile.js contactsNear): a red ring round you and their names to
    // the left. The log never says where they are, only that they're within streaming range.
    const ct=typeof contactsNear==="function"?contactsNear():[];
    if(ct.length){ const hi=ct.some(c=>c.level==="high"), ph2=(performance.now()/900)%1;
      ctx.strokeStyle=hi?`rgba(255,90,90,${.8*(1-ph2)})`:`rgba(255,211,138,${.6*(1-ph2)})`; ctx.lineWidth=2.5;
      ctx.beginPath(); ctx.arc(q[0],q[1],16+ph2*34,0,7); ctx.stroke();
      ct.slice(0,4).forEach((c,k)=>{ const tx=`${c.level==="high"?"⚠ ":""}${c.name}`; ctx.font="700 11.5px 'Exo 2',sans-serif";
        const w=ctx.measureText(tx).width; label(tx,q[0]-18-w,q[1]-8+k*14,{color:c.level==="high"?"#ff6b6b":"#ffd38a",font:"700 11.5px 'Exo 2',sans-serif",force:true}); }); }
    // The place you're at sits under the "You" marker: name it just below "You" so both show.
    const under=drawn.filter(d=>!d.isWp).map(d=>[d,Math.hypot(d.q[0]-q[0],d.q[1]-q[1])]).filter(x=>x[1]<24).sort((a,b)=>a[1]-b[1])[0]?.[0];
    S.youAt=under?.L.name||null;
    if(under) label(under.L.name,q[0]+10,q[1]+8,{color:under.L.type==="city"?"#ffffff":"#c3cee0",font:"600 12px 'Inter',sans-serif",force:true}); }
    else S.youAt=null; } else S.youAt=null;
  // ---- friends sharing their location (friendmap.js)
  drawFriends(t);
  if(typeof drawDeathSpot==="function"&&!S.dsp?.callOn) drawDeathSpot(t);       // where you died (friendmap.js)
  if(typeof drawDispatch==="function") drawDispatch(t);         // clients of the jobs you've accepted (dispatch.js)
  // ---- selection ring
  if(selName){ const p=S.picks.find(p=>p.kind==="loc"&&p.name===selName); if(p){ ctx.strokeStyle="#7fe7ff"; ctx.lineWidth=2; ctx.beginPath(); ctx.arc(p.x,p.y,14,0,7); ctx.stroke();
    labelBoxes.push([p.x-14,p.y-14,p.x+14,p.y+14]); if(!stopIdx[selName]) label(selName,p.x+17,p.y+4,{color:"#7fe7ff",font:"600 13px 'Inter',sans-serif",force:true}); } }
  // ---- labels, by priority
  if(S.mapMarks) drawMarkLabels(t);
  if(S.preview) for(const n of S.preview){ const nd=nodeOf(n,t), q=nd&&proj(nd.g); if(!q) continue;
    ctx.beginPath(); ctx.arc(q[0],q[1],9,0,Math.PI*2); ctx.strokeStyle="#57e39b"; ctx.lineWidth=2; ctx.stroke();
    label(`${S.previewLabels?.[n]||""} · ${n}`,q[0]+14,q[1]+18,{color:"#8ff0bd",font:"600 12.5px 'Inter',sans-serif",force:true}); }
  if(S.labels?.waypoints!==false) for(const d of drawn){ if(!d.isWp||stopIdx[d.L.name]||d.L.name===selName) continue; if(label(d.L.name,d.q[0]+14,d.q[1]-8,{color:d.L.source==="mission"?"#ffb3d6":"#c9ffb3",font:"600 12px 'Inter',sans-serif"})) namePick(d.L.name,d.q[2]); }
  bodyLabels.sort((a,b)=>b[0].radius-a[0].radius);
  if(S.labels?.bodies!==false) for(const [b,q,pr] of bodyLabels){ if(b.kind==="moon"&&pr<1.2&&S.cam.dist>2e10) continue;
    if(city3dDown()) continue;               // down in a 3D city: other worlds' names don't float over the ground
    if(label(b.name,q[0],q[1]-Math.max(pr,4)-8,{color:b.kind==="star"?"#ffd98a":"#9fb8dd",font:"600 13px 'Exo 2',Bahnschrift,sans-serif",align:"center",force:b.kind!=="moon"})) namePick(b.name,q[2],"body"); }
  if(S.labels?.places!==false) for(const d of drawn){ if(d.isWp||stopIdx[d.L.name]||d.L.name===selName||d.L.name===S.youAt) continue;
    if(d.L.type==="om"){ if(d.bodyPx>=40) label(d.L.name.replace(/\s*\(.*\)$/,""),d.q[0]+8,d.q[1]+4,{color:TYPES.om.color}); continue; }
    if(d.L.kind==="surface"&&d.bodyPx<220&&d.L.type!=="city"&&!(d.L.type==="station"&&S.bodyMap[d.L.body]?.kind==="asteroid")) continue;
    if(label(d.L.name,d.q[0]+8,d.q[1]+4,{color:d.L.type==="city"?"#ffffff":"#b7c3d8",font:d.L.type==="city"?"600 12.5px 'Inter',sans-serif":undefined})) namePick(d.L.name,d.q[2]); }
  // ---- off-screen pointers for the guide target and next stop
  if(gnode) edgeArrow(gnode.g,"#7fe7ff",`${guide.name}${guide.ground!=null?" · "+fmtDist(guide.ground):guide.distance!=null?" · "+fmtDist(guide.distance):""}`);
  // camera readout
  const lk=S.cam.lock?` · locked to ${S.cam.lock}`:""; $("camtxt").textContent=`view distance ${fmtDist(S.cam.dist)}${lk}`;
}

// =================================================================== frame
let frame=function(){
  const t=now()+(S.timeShift||0); S.frameT=t; updateCamera(t);     // timeShift: the 3D city's time-of-day preview
  // Above 450 km the view always belongs to space, however the camera got there (scrolling, raising, a selected
  // place or city still holding the view, follow, a city's own camera moves): checked every frame, not just on
  // some controls. The picture doesn't move; from the next frame orbit turns round the planet.
  if(!S.anim&&!S.splashUp&&!S.follow){ try{ if(leaveGroundIfHigh()) updateCamera(t); }catch(e){ reportFrameError(e); } }
  for(const o of sysObjs){ place(o.group,o.b.center); o.spin.rotation.z=bodyAngle(o.b,t);
    if(o.grid) o.grid.visible=S.show.grid && o.pr>40;
    if(o.orbit){ o.orbit.visible=S.show.orbits && S.cam.dist>o.orbitR*0.04; o.orbit.position.set(o.par.center[0]-O[0],o.par.center[1]-O[1],o.orbitZ-O[2]); } }
  const star=sysObjs.find(o=>o.b.kind==="star"); const sp=star?star.b.center:[0,0,0];
  sun.position.set(sp[0]-O[0],sp[1]-O[1],sp[2]-O[2]); sun.target.position.set(0,0,0); sun.target.updateMatrixWorld();
  updateStations(t);
  starfield.position.copy(camera.position); starfield.material.uniforms.T.value=performance.now()/1000; starfield.material.uniforms.PR.value=DPR;
  if(star) star.mesh.material.uniforms.T.value=performance.now()/1000;
  for(const m of PLANET_MATS){ m.uniforms.SUN.value.set(sp[0]-O[0],sp[1]-O[1],sp[2]-O[2]); if(m.uniforms.T) m.uniforms.T.value=performance.now()/1000; }
  for(const c of CITIES3D){ try{ c.update(t); }catch(e){ reportFrameError(e); } }   // 3D cities (city3d-NewBabbage.js, ...)
  renderer.render(scene,camera);
  drawOverlay(t);
}
// The render loop asks for its next frame before drawing this one, and a drawing error is caught and
// reported, so one bad value (a contract marker, a reading) can't stop the map for good: it would
// freeze on the last frame while the rest of the app kept working.
// The map draws only as often as it needs to. Star Citizen caps its own frame rate; a browser canvas
// otherwise redraws at the monitor's full refresh rate (60, 144, 240 times a second) whether anything
// moved or not, and that's what had Quantum's map at 100% GPU. So: full speed while you drag, zoom or fly
// (capped at Settings > Map frame rate), a gentle 30 a second when the map just sits there, 10 when
// Quantum isn't the focused window (the game on another monitor, say), and nothing at all when the map
// can't be seen: behind the game, minimised, in the tray, or under a full-page tab (Fleet, Components…).
// The picture itself is drawn exactly as before, so there's no loss of quality.
const _frame=frame;
const GOV={last:0, active:0, covered:false};
S.fpsMax=(()=>{ try{ const v=+localStorage.getItem("q-fps"); return [30,60,0].includes(v)&&localStorage.getItem("q-fps")!==null?v:60; }catch{ return 60; } })();
// Orbit line colour (Settings > Map look). Kept on this PC; changes the rings already drawn straight away.
const ORBIT_DEFAULT="#4fb6e0";
const ORBIT_PRESETS=[["#4fb6e0","Quantum blue"],["#8cc4ff","Pale blue"],["#7fe7c4","Teal"],["#f2c14e","Amber"],["#ff8a5c","Orange"],["#c79bff","Violet"],["#e6edf7","White"]];
S.orbitColor=(()=>{ try{ const v=localStorage.getItem("q-orbit-color"); return /^#[0-9a-f]{6}$/i.test(v||"")?v:ORBIT_DEFAULT; }catch{ return ORBIT_DEFAULT; } })();
function setOrbitColor(v,save=true){ if(!/^#[0-9a-f]{6}$/i.test(v||"")) return; S.orbitColor=v.toLowerCase();
  for(const o of sysObjs) if(o.orbit) o.orbit.material.color.set(S.orbitColor);
  if(save){ try{ localStorage.setItem("q-orbit-color",S.orbitColor); }catch{} }
  for(const b of document.querySelectorAll("[data-orbitc]")) b.classList.toggle("on",b.dataset.orbitc===S.orbitColor);
  mapBusy(); }
// City weather defaults (off unless turned on here): snow/rain/dust, and haze/fog near the ground
const WX_KEYS=[["precip","Weather (snow, rain, dust)"],["haze","Haze"]];
function wxDefault(k){ try{ return localStorage.getItem(`q-wx-${k}`)==="1"; }catch{ return false; } }
function setWxDefault(k,on){ try{ localStorage.setItem(`q-wx-${k}`,on?"1":"0"); }catch{} window.qCityWeather?.(k,on); mapBusy(); }
function setMapFps(v){ S.fpsMax=+v; try{ localStorage.setItem("q-fps",String(S.fpsMax)); }catch{} mapBusy(); }
function mapBusy(){ GOV.active=performance.now(); }
for(const ev of ["pointerdown","pointermove","wheel","keydown","input"]) window.addEventListener(ev,mapBusy,{capture:true,passive:true});
window.addEventListener("resize",mapBusy);
window.addEventListener("focus",()=>{ GOV.covered=false; mapBusy(); });
document.addEventListener("visibilitychange",mapBusy);
setInterval(async()=>{ if(document.hasFocus()){ GOV.covered=false; return; }
  try{ GOV.covered=!!(await api().map_covered()); }catch(_){ GOV.covered=false; } },1000);
function mapHidden(){ return S.splashUp || document.hidden || GOV.covered
  || !!document.querySelector("#mapwrap > .pic-panel.show:not(.over-map), #vh-gallery.show"); }
function mapFps(){ if(mapHidden()) return 0;
  const max=S.fpsMax||1000;                                             // 0 = the monitor's refresh rate
  if(drag||S.anim||performance.now()-GOV.active<1500) return max;      // you're moving the map, or it's flying
  return Math.min(max, document.hasFocus()?30:10); }
frame=function(ts){ requestAnimationFrame(frame);
  const fps=mapFps(); if(!fps) return;
  const iv=1000/fps, el=ts-GOV.last; if(el<iv-1) return;
  GOV.last=el>iv*4?ts:ts-(el%iv);                                       // keeps an even pace on 144 Hz screens
  try{ _frame(); }
  catch(e){ reportFrameError(e); try{ ctx.restore(); }catch(_){} } };
function reportFrameError(e){ const msg=String(e&&e.stack||e).slice(0,1500), k=msg.slice(0,200);
  S.frameErrs=S.frameErrs||{}; if(S.frameErrs[k]) return; S.frameErrs[k]=1; console.error(e);
  try{ api().js_error("map", msg); }catch(_){} }

// =================================================================== input
let drag=null, moved=false;
const ov=$("overlay");
// A right-click that didn't turn the view, on a place: its menu (Set as ending location…, profile.js)
ov.addEventListener("contextmenu",e=>{ e.preventDefault(); if(moved||(e.buttons&1)||typeof routeStopMenu!=="function") return;
  const [x,y]=mapXY(e), hit=pick(x,y); if(hit?.kind==="loc"&&S.locMap[hit.name]) routeStopMenu(e,hit.name); });
// The view's centre is a free point in space (after panning, say) but sits on or just above a planet:
// make it a place on that planet instead, so the view turns with the planet (a fixed point in space has
// the planet rotating away under it, and the view drifts) and dragging works the ground's way. The
// camera keeps looking the same way.
// Put the camera on B's ground at G without the picture moving at all: same view direction d (centre to
// camera) and same screen up u. Pitch and heading come from d (from u when looking straight down, where d
// has no heading); the roll takes up whatever is left, so the planet doesn't turn as you scroll in.
function enterGround(B,G,d,u){ const {up,east,north}=groundAxes(B,G);
  const du=d[0]*up[0]+d[1]*up[1]+d[2]*up[2], uu=u[0]*up[0]+u[1]*up[1]+u[2]*up[2];
  let h=[0,1,2].map(i=>d[i]-du*up[i]); if(Math.hypot(...h)<1e-4) h=[0,1,2].map(i=>-(u[i]-uu*up[i]));
  const he=h[0]*east[0]+h[1]*east[1]+h[2]*east[2], hn=h[0]*north[0]+h[1]*north[1]+h[2]*north[2];
  S.cam.lock=null; S.cam.pitch=Math.max(-1.5707,Math.min(1.5707,Math.asin(Math.max(-1,Math.min(1,du)))));
  if(Math.hypot(he,hn)>1e-12) S.cam.yaw=Math.atan2(hn,he);
  // The same view direction can also be had from over the top (tilt past straight down, heading turned round): take
  // whichever has the screen's up nearest the picture's now, so a view taken over the pole stays that way round.
  { const a=groundFrame(B,G,S.cam.pitch,S.cam.yaw,0), bp=Math.PI-S.cam.pitch, by=S.cam.yaw+Math.PI, b=groundFrame(B,G,bp,by,0);
    const dot=(x,y)=>x[0]*y[0]+x[1]*y[1]+x[2]*y[2];
    if(S.cam.pitch>0&&dot(b.up,u)>dot(a.up,u)+1e-6){ S.cam.pitch=bp; S.cam.yaw=by; } }
  const f=groundFrame(B,G,S.cam.pitch,S.cam.yaw,0), x=cross3(f.up,u);
  S.cam.roll=Math.atan2(x[0]*f.dir[0]+x[1]*f.dir[1]+x[2]*f.dir[2], f.up[0]*u[0]+f.up[1]*u[1]+f.up[2]*u[2]); }
// Scrolling onto the ground keeps the picture still with a roll, but right-drag turns and tilts about the
// ground's own heading: with a roll left in, dragging down tilted the view sideways (it looked stuck and
// wobbly). So a right-drag first hands the roll over to the heading, over a few moves: the screen's up
// stays where it is and the turning follows the mouse again.
function unroll(){ const sb=surfaceBodyOf(S.focus), B=S.bodyMap[sb], r=S.cam.roll||0; if(!B||!r) return;
  const G=S.cam.target, f=groundFrame(B,G,S.cam.pitch,S.cam.yaw,r), {up,east,north}=groundAxes(B,G);
  const uu=f.up[0]*up[0]+f.up[1]*up[1]+f.up[2]*up[2], h=[0,1,2].map(i=>-(f.up[i]-uu*up[i]));   // the heading that has this screen up
  const he=h[0]*east[0]+h[1]*east[1]+h[2]*east[2], hn=h[0]*north[0]+h[1]*north[1]+h[2]*north[2];
  if(Math.hypot(he,hn)<1e-9||Math.abs(r)<0.01){ S.cam.roll=0; return; }
  const want=Math.atan2(hn,he), dy=Math.atan2(Math.sin(want-S.cam.yaw),Math.cos(want-S.cam.yaw));
  const k=Math.abs(r)<0.05?1:0.35; S.cam.yaw+=dy*k; S.cam.roll=r*(1-k); }
function screenUp(){ const v=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,1); return norm3([v.x,v.y,v.z]); }
// Ground or space: decided by where the camera itself is. Inside the atmosphere (the glow the map draws round a planet)
// the controls work the ground's way; climb out of it and they switch to space, wherever the view started (a 3D city,
// a place on the ground). Coming back down, ground controls return a little lower than they left, so the switch
// doesn't flick back and forth at the edge (ground again below 360 km). The edge: 450 km above the ground.
const camAlt=B=>{ const cw=[O[0]+camera.position.x,O[1]+camera.position.y,O[2]+camera.position.z]; return d3(cw,B.center)-groundR(B); };
const groundEdge=B=>450000;                                         // 450 km up: space from there
function camNearGround(B){ return camAlt(B)<groundEdge(B)*0.8; }
// The camera has two ways of working near a planet or moon: on its ground (below 360 km: orbit circles the spot
// in the middle of the view) and on the planet itself (above 450 km: exactly as after Fly to on it, orbit circles
// the planet). toPlanet makes that change: a short glide (under half a second) from where the camera is, keeping
// its distance, to looking at the planet's centre. The planet way has to look at the centre, so the picture
// re-centres; the glide keeps it smooth.
function toPlanet(B,P){ const v=[P[0]-B.center[0],P[1]-B.center[1],P[2]-B.center[2]], dist=Math.hypot(...v), a=spaceAngles(norm3(v));
  S.anim=null; S.cam.roll=0; S.cam.sroll=0;
  flyTo({kind:"body",name:B.name}, Math.max(B.radius*1.05,dist), {pitch:a.pitch, yaw:a.yaw-bodyAngle(B,viewT()), dur:450, key:"to-planet"}); }
// On a body's ground but the camera has climbed past 450 km: over to the planet way. -> true when it switched
function leaveGroundIfHigh(alt=null,dv=null){ const sb=surfaceBodyOf(S.focus), B=sb&&S.bodyMap[sb]; if(!B||(alt??camAlt(B))<groundEdge(B)) return false;
  const d=dv||camDir(), T=S.cam.target; toPlanet(B,[0,1,2].map(i=>T[i]+d[i]*S.cam.dist)); return true; }
// A free point in space (after panning, say) close to a planet or moon, with the camera over 450 km up: the planet
// it's near (or null)
function pointPlanet(){ if(S.focus.kind!=="point") return null; const T=S.cam.target;
  const B=S.bodies.find(b=>b.system===S.system&&b.kind!=="star"&&d3(T,b.center)<b.radius*1.15); return B&&camAlt(B)>=groundEdge(B)?B:null; }
function attachToGround(){ if(S.focus.kind!=="point") return; const t=viewT(); let G=S.cam.target;
  const B=S.bodies.find(b=>b.system===S.system&&b.kind!=="star"&&b.kind!=="asteroid"&&d3(G,b.center)<b.radius*1.15); if(!B) return;
  if(!camNearGround(B)) return;                                     // far out (after a pan, say): stay in space
  const d=norm3([camera.position.x,camera.position.y,camera.position.z]);
  // Grabbed during the last part of a fly-in to a planet, the view's centre is still inside it (the glide
  // heads for the planet's middle). A point in the core turns with the planet and swung the whole view
  // round (Bloom spinning wildly). Slide it back along the line of sight to where that meets the ground:
  // the picture doesn't move, and dragging then rolls the ground as it should.
  if(d3(G,B.center)<B.radius*0.999){ const P=[0,1,2].map(i=>G[i]+d[i]*S.cam.dist), oc=[0,1,2].map(i=>P[i]-B.center[i]);
    const bq=oc[0]*d[0]+oc[1]*d[1]+oc[2]*d[2], disc=bq*bq-(oc[0]*oc[0]+oc[1]*oc[1]+oc[2]*oc[2]-B.radius*B.radius);
    if(disc>=0&&bq-Math.sqrt(disc)>20){ const s=bq-Math.sqrt(disc); G=[0,1,2].map(i=>P[i]-d[i]*s); S.cam.dist=s; }
    else { G=[0,1,2].map(i=>B.center[i]+d[i]*B.radius); S.cam.dist=Math.max(20,d3(P,G)); }   // looking past its edge: the near side
    S.cam.target=G; }                                // the drag that follows in this same event reads it
  enterGround(B,G,d,screenUp());
  S.anim=null; S.focus={kind:"local",body:B.name,pos:toLocal(B,G,t)}; }
// Drag the planet under the cursor: the point you look at slides across the globe, so you can
// roam freely instead of circling one fixed spot. Works from ground level up to orbit.
function grabGlobe(dx,dy){
  const sb=surfaceBodyOf(S.focus), B=S.bodyMap[sb]; if(!B) return; const t=viewT();
  const G=S.cam.target, C=B.center, R0=Math.max(d3(G,C),B.radius*0.5);
  // How far the ground turns per pixel comes from how far the camera is from the planet itself (the size of a
  // pixel on the ground facing you), not from the view's centre: that centre can sit off the ground the
  // camera sees (on ArcCorp from a few Mm out it did), and the globe then spun many times faster than the mouse.
  const cw=[O[0]+camera.position.x,O[1]+camera.position.y,O[2]+camera.position.z], hgt=Math.max(d3(cw,C)-B.radius,B.radius*0.02);
  const px=Math.min(hgt,B.radius*3)*2*Math.tan(camera.fov*Math.PI/360)/H;         // metres per pixel on the ground
  const k=px*R0/B.radius;                                                         // the same turn at the centre's height
  const rt=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,0), up=new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld,1);
  let mv=[-(rt.x*dx-up.x*dy)*k, -(rt.y*dx-up.y*dy)*k, -(rt.z*dx-up.z*dy)*k];
  const L=Math.hypot(...mv), cap=R0*0.15; if(L>cap) mv=mv.map(v=>v*cap/L);          // no wild jumps
  const dir=norm3([G[0]+mv[0]-C[0],G[1]+mv[1]-C[1],G[2]+mv[2]-C[2]]);
  S.anim=null; S.focus={kind:"local",body:sb,pos:toLocal(B,[C[0]+dir[0]*R0,C[1]+dir[1]*R0,C[2]+dir[2]*R0],t)};
}
// Turning the view is the same everywhere: drag right and what you look at turns right with the mouse, drag
// down and you look at it more from above. (On planets and moons it used to turn the other way to space.)
const TURN_RATE=0.006, GROUND_LO=0.06, GROUND_HI=Math.PI-0.06;
// The tilt has no stop in space (round a planet, moon or station, or the system): it carries on over the poles,
// kept within -180..180°. Over the ground it can go from just above the horizon on one side, over the top, to just
// above it on the other (it never goes under the ground). Past the top the picture is upside down, so the left-right
// turn is mirrored there to keep following the mouse.
function turnView(dx,dy,lo=null,hi=null){ const flip=Math.cos(S.cam.pitch)<0?-1:1;
  S.cam.yaw-=dx*TURN_RATE*flip;
  let p=S.cam.pitch+dy*TURN_RATE;
  if(lo!=null) p=Math.max(lo,Math.min(hi,p));
  else p=Math.atan2(Math.sin(p),Math.cos(p));
  S.cam.pitch=p; }
// Yaw, tilt and roll that give exactly this view (d: centre to camera, u: screen up) in space. Of the two ways to
// look along d (the right way up, or over the top), the one needing the least roll. Locked to a planet's turning, the
// yaw is kept in its frame. Used wherever the view changes hands, so the picture never jumps or flips.
function setSpaceView(d,u){ const a=Math.asin(Math.max(-1,Math.min(1,d[2]))), y=Math.atan2(d[1],d[0]);
  const dot=(p,q)=>p[0]*q[0]+p[1]*q[1]+p[2]*q[2];
  let best=null; for(const [p,yy] of [[a,y],[Math.PI-a,y+Math.PI]]){ const f=spaceFrame(p,yy,0), x=cross3(f.up,u);
    const r=Math.atan2(dot(x,f.dir),dot(f.up,u)); if(!best||Math.abs(r)<Math.abs(best.r)) best={p,y:yy,r}; }
  const lk=S.cam.lock&&S.bodyMap[S.cam.lock]?bodyAngle(S.bodyMap[S.cam.lock],viewT()):0;
  S.cam.pitch=Math.atan2(Math.sin(best.p),Math.cos(best.p)); S.cam.yaw=best.y-lk; S.cam.sroll=best.r; }
function spaceAngles(d){ const a=Math.asin(Math.max(-1,Math.min(1,d[2]))), y=Math.atan2(d[1],d[0]);
  return camera.up.z<0?{yaw:y+Math.PI,pitch:Math.PI-a}:{yaw:y,pitch:a}; }
const camDir=()=>norm3([camera.position.x,camera.position.y,camera.position.z]), camUp=()=>norm3([camera.up.x,camera.up.y,camera.up.z]);
function rot3(v,n,ang){ const c=Math.cos(ang), s=Math.sin(ang), k=n[0]*v[0]+n[1]*v[1]+n[2]*v[2], x=cross3(n,v);
  return [0,1,2].map(i=>v[i]*c+x[i]*s+n[i]*k*(1-c)); }
// Orbit in space (round a planet, moon, station or the system): the camera goes the way you drag, whichever way
// up the view is: left-right about the screen's up, up-down over the top. No stops, no twisting.
// (from the camera's own state, not the last frame drawn: several mouse moves can come between two frames)
function curView(){ return viewFrame(viewT(),S.cam.target); }
function orbitSpace(dx,dy){ let {dir:d,up:u}=curView();
  if(dx){ d=rot3(d,u,-dx*TURN_RATE); }
  if(dy){ const ax=norm3(cross3(d,u)); d=rot3(d,ax,dy*TURN_RATE); u=rot3(u,ax,dy*TURN_RATE); }
  setSpaceView(norm3(d),norm3(u)); }
// Rotate (left + right drag): twist the view left or right about its centre. In space it turns the picture about the
// line of sight; over the ground it turns the map about the spot you look at (and up-down tilts it there).
function twistView(dx,dy,surf){ if(surf){ unroll(); turnView(dx,dy,GROUND_LO,GROUND_HI); return; }
  if(dx){ const f=curView(); setSpaceView(f.dir,rot3(f.up,f.dir,-dx*TURN_RATE)); } }
// Raise (f>1) or lower (f<1) the camera. Over a planet or moon the camera goes straight up or down over the
// ground and keeps looking the same way (the spot you look at slides along with it); in space the view's
// centre moves up or down the system's plane. Middle-drag (or Ctrl/Alt + drag), or Q / E (Page Down / Page Up).
function raiseView(f){ if(!(f>0)||f===1) return; stopAnim(); if(S.follow) setFollow(false);
  if(S.focus.kind==="body"){ const b=S.bodyMap[S.focus.name];        // a whole planet or moon in view: further out or closer in
    S.cam.dist=Math.max((b?.radius||10)*1.05,Math.min(4e12,S.cam.dist*f)); return; }
  if(S.focus.kind==="point") attachToGround();
  const sb=surfaceBodyOf(S.focus), B=sb&&S.bodyMap[sb];
  if(B){ const t=viewT(), C=B.center, RG=groundR(B), G=S.cam.target;
    const d=norm3([camera.position.x,camera.position.y,camera.position.z]);
    const P=[0,1,2].map(i=>G[i]+d[i]*S.cam.dist), r=d3(P,C), h=Math.max(1,r-RG);
    // The camera goes straight up or down and keeps looking at the same spot (it tilts to keep it in view); the
    // spot never moves. (Moving the spot instead, to where the line of sight met the planet's sphere, flung the
    // camera forward in 3D cities: looking towards the horizon the line missed the sphere and the camera just
    // closed in, and where it hit, the hit was under the city's ground and got pulled back towards the camera.)
    const h2=Math.max(5,Math.min(B.radius*20,h*f)); if(Math.abs(h2-h)<0.01) return;
    const upP=[0,1,2].map(i=>(P[i]-C[i])/r), P2=[0,1,2].map(i=>C[i]+upP[i]*(RG+h2));
    const v=[0,1,2].map(i=>P2[i]-G[i]), dist2=Math.hypot(...v); if(dist2<5) return;
    const d2=v.map(x=>x/dist2), gu=norm3([G[0]-C[0],G[1]-C[1],G[2]-C[2]]);
    if(f<1&&d2[0]*gu[0]+d2[1]*gu[1]+d2[2]*gu[2]<Math.sin(GROUND_LO)) return;   // lowering: no lower than just above the spot's horizon
    const ax=cross3(d,d2), sn=Math.hypot(...ax), cs=d[0]*d2[0]+d[1]*d2[1]+d[2]*d2[2], u0=screenUp();
    const u2=sn>1e-9?rot3(u0,ax.map(x=>x/sn),Math.atan2(sn,cs)):u0;   // the picture's up turns with the tilt, no roll
    enterGround(B,G,d2,norm3(u2)); S.cam.dist=dist2;
    if(h2>=groundEdge(B)) leaveGroundIfHigh(h2,d2);                    // climbed past 450 km: over to the planet way
    return; }
  // space: up or down the system's plane, a share of the view distance at a time
  const tg=[...S.cam.target]; S.anim=null;
  if(S.cam.lock){ const d=norm3([camera.position.x,camera.position.y,camera.position.z]); S.cam.lock=null; setSpaceView(d,camUp()); }
  S.focus={kind:"point",pos:[tg[0],tg[1],tg[2]+(f-1)*S.cam.dist]}; }
// =================================================================== map controls (Settings > Map controls)
// One set of controls that means the same thing everywhere (in space, round a station, on a planet's ground, in a
// city), and the view always stays upright. Kept on this PC ("q-cam"). The actions:
//   orbit      circle round what you're looking at: in space the planet, moon or station; on the ground the spot
//              in the middle of the view. Left-right turns level, up-down tilts, never past straight above or below.
//   fastorbit  the same, 2.5 times as fast
//   pan        move the view: in space it slides; on the ground you travel across it (it stays under the cursor)
//   height     raise or lower the camera
//   none       nothing
// [key, name in the drop-down, what it does (Settings shows this under the list)]
const CAM_ACTIONS=[["orbit","Orbit","circle round what you're looking at (a station or planet in space, the spot in the middle of the view on the ground)"],
  ["fastorbit","Fast orbit","the same as Orbit, 2.5 times as fast"],
  ["pan","Pan","move the view: in space it slides, on the ground you travel across it"],
  ["height","Raise / lower","drag up or down to move the camera straight up or down; drag clearly sideways to twist the view (right: clockwise)"],["none","Nothing",""]];
const CAM_INPUTS=[["left","Left drag"],["right","Right drag"],["middle","Wheel (middle) drag"],["both","Left + right drag"],["shift","Shift + left drag"],["ctrl","Ctrl / Alt + left drag"]];
const FAST_ORBIT=2.5;
const CAM_DEFAULT={left:"orbit",right:"fastorbit",middle:"pan",both:"height",shift:"none",ctrl:"none",
  spaceOrbit:"free", zoomTo:"cursor",
  orbitSpeed:1.7, panSpeed:1, zoomStep:1.25, heightStep:1.12, invertX:false, invertY:false, invertZoom:false};
// (a saved choice that's no longer an action, from an older version, goes back to its default)
S.camPrefs=(()=>{ let P; try{ P={...CAM_DEFAULT,...JSON.parse(localStorage.getItem("q-cam")||"{}")}; }catch{ P={...CAM_DEFAULT}; }
  for(const [k,d] of Object.entries(CAM_DEFAULT)) if(typeof d==="string"&&k!=="spaceOrbit"&&k!=="zoomTo"&&!CAM_ACTIONS.some(([a])=>a===P[k])) P[k]=d;
  if(P.spaceOrbit!=="free"&&P.spaceOrbit!=="turntable") P.spaceOrbit="free";
  if(P.zoomTo!=="you") P.zoomTo="cursor";
  return P; })();
function setCamPref(k,v){ if(!(k in CAM_DEFAULT)) return;
  const d=CAM_DEFAULT[k]; v=typeof d==="boolean"?!!v:typeof d==="number"?(+v||d):String(v);
  if(k==="spaceOrbit"){ if(v!=="free"&&v!=="turntable") return; }
  else if(k==="zoomTo"){ if(v!=="cursor"&&v!=="you") return; }
  else if(typeof d==="string"&&!CAM_ACTIONS.some(([a])=>a===v)) return;
  S.camPrefs[k]=v; try{ localStorage.setItem("q-cam",JSON.stringify(S.camPrefs)); }catch{} updateMapHelp(); }
function resetCamPrefs(){ S.camPrefs={...CAM_DEFAULT}; try{ localStorage.removeItem("q-cam"); }catch{} updateMapHelp(); }
// The hint along the bottom of the map, worded from the current choices
function updateMapHelp(){ const el=$("help"); if(!el) return; const P=S.camPrefs, name=a=>({orbit:"orbit",fastorbit:"orbit faster",pan:"pan",height:"raise / lower"})[a]||a;
  const by={}; for(const [k,l] of CAM_INPUTS.slice(0,4)) if(P[k]!=="none") (by[P[k]]=by[P[k]]||[]).push(l.replace(" drag","").replace(" (middle)","").toLowerCase());
  el.textContent=[...Object.entries(by).map(([a,ins])=>`${ins.join(" or ")}-drag to ${name(a)}`),"Q / E to raise / lower",P.zoomTo==="you"?"scroll to zoom in on you":"scroll to zoom in on the cursor","double-click to fly"].join(" · ").replace(/^./,c=>c.toUpperCase()); }
// Orbit in space, upright: left-right turns round the system's up, up-down tilts, stopping short of straight above or
// below so the view never goes over the top. A twist you've given the picture stays as you orbit.
function orbitUpright(dx,dy){ const c=S.cam; let p=Math.atan2(Math.sin(c.pitch),Math.cos(c.pitch));
  if(Math.abs(p)>Math.PI/2){ p=(p>0?Math.PI:-Math.PI)-p; c.yaw+=Math.PI; }        // was over the top: the same spot, right way up
  c.yaw-=dx*TURN_RATE; c.pitch=Math.max(-1.55,Math.min(1.55,p+dy*TURN_RATE)); }
// Twist: turn the picture round the middle of the view (drag right: clockwise). In space it turns round the line of
// sight and stays turned as you orbit; over the ground it turns the heading round the spot you look at, which keeps
// the horizon level (looking down, the same clockwise turn).
function twistPicture(dx){ if(!dx) return; stopAnim(); if(S.follow) setFollow(false);
  if(S.focus.kind==="point") attachToGround();
  if(surfaceBodyOf(S.focus)){ S.cam.yaw+=dx*TURN_RATE; return; }
  const f=curView(); setSpaceView(f.dir,rot3(f.up,f.dir,dx*TURN_RATE)); }
// Orbit on the ground, upright: round the spot in the middle of the view, from just above the horizon to straight down
function orbitGround(dx,dy){ unroll();
  if(S.cam.pitch>Math.PI/2){ S.cam.pitch=Math.PI-S.cam.pitch; S.cam.yaw+=Math.PI; }   // was over the top: right way up
  turnView(dx,dy,GROUND_LO,1.5607); }
// Which input a pointer move belongs to (the buttons held right now, so pressing a second button mid-drag switches)
function camInput(e){ const b=e.buttons||0, L=b&1, R=b&2, M=b&4;
  return L&&R?"both":M?"middle":R?"right":L&&(e.ctrlKey||e.altKey)?"ctrl":L&&e.shiftKey?"shift":L?"left":null; }
// Move the view's centre in the plane of the screen, the picture following the mouse. On a planet's ground the view
// first becomes a free point (looking the same way, nothing moves), so up and down on screen is really up and down.
function screenPan(dx,dy){ if(!dx&&!dy) return;
  const f=curView(), k=S.cam.dist*2*Math.tan(camera.fov*Math.PI/360)/H;
  const d=f.dir, u=f.up, rt=cross3(u,d);                             // screen right (camera looks along -d)
  const tg=[...S.cam.target]; S.anim=null; if(S.follow) setFollow(false);
  if(surfaceBodyOf(S.focus)||S.cam.lock||S.focus.kind!=="point"){ S.cam.lock=null; setSpaceView(d,u); }
  S.focus={kind:"point",pos:[0,1,2].map(i=>tg[i]-(rt[i]*dx-u[i]*dy)*k)}; S.cam.target=S.focus.pos; }
// Grabbing the map always wins: an unfinished fly-in stops where it is.
function stopAnim(){ if(!S.anim) return;
  // the short glide over to the planet: finish it at once (the view stays on the planet), don't cut it short
  if(S.anim.key==="to-planet"){ const a=S.anim; S.cam.dist=a.toDist; S.cam.pitch=a.toPitch; S.anim=null; return; }
  const sb=surfaceBodyOf(S.focus);
  if(sb&&S.bodyMap[sb]){ S.anim=null; S.focus={kind:"local",body:sb,pos:toLocal(S.bodyMap[sb],S.cam.target,viewT())}; return; }  // stay on the globe
  const d=norm3([camera.position.x,camera.position.y,camera.position.z]);
  S.anim=null; S.focus={kind:"point",pos:[...S.cam.target]}; setLock(null); setSpaceView(d,camUp()); }
let downHit=null;
ov.addEventListener("pointerdown",e=>{ { const [x,y]=mapXY(e); downHit=pick(x,y); } stopAnim(); if(S.follow) setFollow(false); drag={x:e.clientX,y:e.clientY}; if(e.button===1) e.preventDefault(); moved=false; ov.classList.add("dragging");
  try{ ov.setPointerCapture(e.pointerId); }catch(_){} $("help").style.display="none"; });
const endDrag=()=>{ const sp=drag?.screenPan; drag=null; ov.classList.remove("dragging");
  if(sp&&S.focus.kind==="point") attachToGround(); };                // a wheel-drag pan over a planet: back onto its ground
window.addEventListener("pointerup",endDrag); window.addEventListener("pointercancel",endDrag);
window.addEventListener("pointermove",e=>{
  const [mx,my]=mapXY(e);
  if(drag){ const dx=e.clientX-drag.x, dy=e.clientY-drag.y; if(Math.abs(dx)+Math.abs(dy)>2) moved=true; drag.x=e.clientX; drag.y=e.clientY;
    // The same controls everywhere (Settings > Map controls)
    const P=S.camPrefs, inp=camInput(e), act=inp?(P[inp]||"none"):"none";
    if(act==="none"){ hideTip(); return; }
    // Raise / lower: up-down moves the camera up or down; a clearly sideways drag twists the view instead (right:
    // clockwise). Each drag picks one once the mouse has moved ~12 px (sideways only when it's more than twice as
    // much sideways as up-down) and keeps it until the buttons are let go, so a wobbly raise never twists.
    if(act==="height"){ if(drag.hInp!==inp){ drag.hInp=inp; drag.hAxis=null; drag.hx=0; drag.hy=0; }
      if(!drag.hAxis){ drag.hx+=dx; drag.hy+=dy;
        if(Math.hypot(drag.hx,drag.hy)>=12) drag.hAxis=Math.abs(drag.hx)>2*Math.abs(drag.hy)?"twist":"height";
        hideTip(); return; }
      if(drag.hAxis==="twist") twistPicture(dx);
      else if(dy) raiseView(Math.pow(P.heightStep,-dy/12));
      hideTip(); return; }
    if(S.anim?.key==="to-planet"){ hideTip(); return; }               // gliding over to the planet: a moment
    if(leaveGroundIfHigh()){ hideTip(); return; }                    // past 450 km: over to the planet way
    if(S.focus.kind==="point") attachToGround();                     // a free point low over a planet: its ground                     // a free point low over a planet: back onto its ground
    const surf=!!surfaceBodyOf(S.focus);
    if(act==="orbit"||act==="fastorbit"){ const f=P.orbitSpeed*(act==="fastorbit"?FAST_ORBIT:1), ox=dx*f*(P.invertX?-1:1), oy=dy*f*(P.invertY?-1:1);
      const pp=!surf&&pointPlanet();                                  // panned near a planet, high up: orbit it, the planet way
      if(pp){ const T=S.cam.target, d=camDir(); toPlanet(pp,[0,1,2].map(i=>T[i]+d[i]*S.cam.dist)); hideTip(); return; }
      // in space, Settings picks the style: "free" (trackball, as before: the view turns the way you drag on screen)
      // or "turntable" (round the system's up axis, staying level; seen from above it turns like a steering wheel)
      if(surf) orbitGround(ox,oy); else if(P.spaceOrbit==="turntable") orbitUpright(ox,oy); else orbitSpace(ox,oy); }
    else { const px=dx*P.panSpeed, py=dy*P.panSpeed;                  // pan
      if(surf){ unroll(); grabGlobe(px,py); } else screenPan(px,py); }
    hideTip(); return; }
  if(e.target!==ov){ hideTip(); return; }
  const hit=pick(mx,my); if(hit) showTip(hit,mx,my); else hideTip(); });
// Zooming in goes toward what's under the mouse, everywhere: a place, a planet or moon, or just that part of space.
// The camera moves straight at it without turning, so it stays under the cursor. Low over a planet the view then
// belongs to that ground, so you can scroll from a station in orbit straight down into a city below. Zooming out backs
// away from the view's centre. Settings > Map controls can have the wheel zoom to your location instead (zoomOnYou).
const _ray=new THREE.Raycaster();
// The height the wheel aims at on a body: its surface, or the floor of a 3D city floating above it (Orison,
// ~79 km over Crusader) while you're down in that city. Aiming at the surface there put the view's centre
// 79 km under the platforms on every notch, then the city lifted it back up, so the camera leapt about.
function groundR(b){ for(const c of CITIES3D){ let a=null; try{ a=c.groundAlt?.(b.name); }catch(_){}
    if(Number.isFinite(a)) return b.radius+a; }
  return b.radius; }
function groundUnderMouse(e){ const r=ov.getBoundingClientRect();
  _ray.setFromCamera(new THREE.Vector2((e.clientX-r.left)/r.width*2-1, -((e.clientY-r.top)/r.height*2-1)), camera);
  const o=_ray.ray.origin, dv=_ray.ray.direction; let best=null;
  for(const b of S.bodies){ if(b.system!==S.system||b.kind==="star") continue;
    const c=[b.center[0]-O[0],b.center[1]-O[1],b.center[2]-O[2]], oc=[o.x-c[0],o.y-c[1],o.z-c[2]];
    const R=groundR(b), bq=oc[0]*dv.x+oc[1]*dv.y+oc[2]*dv.z, cq=oc[0]*oc[0]+oc[1]*oc[1]+oc[2]*oc[2]-R*R, disc=bq*bq-cq;
    if(disc<0) continue; const tt=-bq-Math.sqrt(disc); if(tt<=0) continue;
    if(!best||tt<best.t) best={b,t:tt,g:[O[0]+o.x+dv.x*tt, O[1]+o.y+dv.y*tt, O[2]+o.z+dv.z*tt]}; }
  return best; }
// The spot in space the wheel aims at: the place, planet or moon whose icon or name is under the mouse, else where the
// mouse's line of sight meets the system's plane (planets and stations sit about in it) when the whole system is in
// view, else the view's own depth.
function spaceUnderMouse(e,over){ const t=viewT();
  if(over?.kind==="body"&&S.bodyMap[over.name]) return S.bodyMap[over.name].center;
  if(over?.kind==="loc"){ const L=S.locMap[over.name], g=L?.pos&&L.system===S.system&&globalPos(L,t); if(g) return g; }
  const r=ov.getBoundingClientRect();
  _ray.setFromCamera(new THREE.Vector2((e.clientX-r.left)/r.width*2-1, -((e.clientY-r.top)/r.height*2-1)), camera);
  const c=camera.position, v=_ray.ray.direction, D=c.length(), at=s=>[O[0]+c.x+v.x*s,O[1]+c.y+v.y*s,O[2]+c.z+v.z*s];
  if(over?.depth) return at(over.depth*D/-(v.x*c.x+v.y*c.y+v.z*c.z));           // someone, or a contract's marker
  if(D>1e9){ const s=(systemCenter()[2]-O[2]-c.z)/v.z; if(s>0.05*D&&s<4*D) return at(s); }
  return at(D*D/-(v.x*c.x+v.y*c.y+v.z*c.z)); }
// Close in on point A, facing the same way (d: centre to camera, u: screen up): A stays where it is on screen
function zoomToward(A,k,d,u){ const t=viewT(), T=focusPos(S.focus,t), dist=Math.max(20,S.cam.dist*k), kk=dist/S.cam.dist; if(kk>=1) return;
  S.anim=null; S.cam.lock=null; setSpaceView(d,u);
  S.focus={kind:"point",pos:[0,1,2].map(i=>A[i]+(T[i]-A[i])*kk)}; S.cam.target=S.focus.pos; S.cam.dist=dist; }
ov.addEventListener("wheel",e=>{ e.preventDefault(); const zs=S.camPrefs.zoomStep||1.25, k=(e.deltaY<0)!==!!S.camPrefs.invertZoom?1/zs:zs;
  // Zoom to your location: in always goes to you, out backs away from you while following. (No position yet: the cursor.)
  if(S.camPrefs.zoomTo==="you"&&(k<1||S.follow)&&zoomOnYou(k)) return;
  if(S.follow) setFollow(false);
  const over=k<1?pick(...mapXY(e)):null, oL=over?.kind==="loc"?S.locMap[over.name]:null, overSt=isStation(oL)&&oL.system===S.system&&oL.pos?oL:null;
  // Looking at a station: the wheel zooms on the station only (never on the planet behind it) and stops
  // short of flying through it. Pan or pick something else to let go.
  let st=stationFocus();
  if(st&&k<1&&!S.anim&&S.cam.dist>STATION_VIEW*4&&overSt!==st) st=null;        // still far from it, and the mouse is on something else
  // A station under the mouse: scrolling in zooms onto it once it's picked (clicked, not flown to yet) or close by.
  if(!st && overSt && ((S.selected?.kind==="loc"&&S.selected.name===overSt.name) || d3(focusPos(S.focus,viewT()),globalPos(overSt,viewT()))+S.cam.dist<STATION_VIEW*4)){
    stopAnim(); const d=norm3([camera.position.x,camera.position.y,camera.position.z]);
    flyTo({kind:"loc",name:overSt.name}, Math.max(STATION_MIN,Math.min(S.cam.dist*k, STATION_VIEW*4)),
          {...spaceAngles(d), dur:650});
    return; }
  if(st){ if(S.anim){ const to=Math.min(4e12,Math.max(STATION_MIN,S.anim.toDist*k));             // mid fly-in: carry on to the new distance
      S.anim=null; flyTo(S.focus,to,{dur:700,key:"wheel:"+st.name+":"+to}); return; }
    S.cam.dist=Math.min(4e12,Math.max(STATION_MIN,S.cam.dist*k)); return; }
  stopAnim();
  const hit=k<1&&!overSt?groundUnderMouse(e):null;
  // Out in space (or on a station's icon, wherever it is): toward the spot under the mouse
  if(k<1&&!hit&&(overSt||!surfaceBodyOf(S.focus))) return zoomToward(spaceUnderMouse(e,over),k,camDir(),camUp());
  if(hit){ const t=now()+(S.timeShift||0), B=hit.b, RG=groundR(B);
    // The mouse ray used the camera as last drawn; the planet has turned a little since. Carry the spot
    // and the view's centre forward with it, so the aim is exact even when frames are slow.
    const t0=S.camT??t, da=bodyAngle(B,t)-bodyAngle(B,t0), ca=Math.cos(da), sa=Math.sin(da);
    hit.g=toGlobal(B,toLocal(B,hit.g,t0),t); const T=focusPos(S.focus,t);
    const rotz=v=>[v[0]*ca-v[1]*sa, v[0]*sa+v[1]*ca, v[2]];
    const d=norm3(rotz([camera.position.x,camera.position.y,camera.position.z])), u=norm3(rotz(screenUp()));
    // The camera keeps exactly the way it faces and moves straight at the spot under the mouse.
    const P=[0,1,2].map(i=>T[i]+d[i]*S.cam.dist), A=hit.g;
    const P2=[0,1,2].map(i=>A[i]+(P[i]-A[i])*k);                    // where the camera goes
    // The view's centre goes where the line of sight meets the ground, so the camera then belongs to that
    // ground (a point in the planet's core made it jump as soon as you dragged or scrolled again).
    const oc=[0,1,2].map(i=>P2[i]-B.center[i]), bq=oc[0]*d[0]+oc[1]*d[1]+oc[2]*d[2], disc=bq*bq-(oc[0]*oc[0]+oc[1]*oc[1]+oc[2]*oc[2]-RG*RG);
    let T2, dist;
    if(disc>=0&&bq-Math.sqrt(disc)>20){ dist=bq-Math.sqrt(disc); T2=[0,1,2].map(i=>P2[i]-d[i]*dist); }
    else { T2=[0,1,2].map(i=>A[i]+(T[i]-A[i])*k); dist=Math.max(20,d3(P2,T2)); }
    // Still above the atmosphere: the view stays in space (ground controls start once you're down in it)
    // The camera only slides over, it doesn't turn, so the planet doesn't look like it's turning either.
    if(d3(P2,B.center)-RG>=groundEdge(B)*0.8) return zoomToward(A,k,d,u);
    // the view turns with that planet from now on (a fixed point in space has it rotate away underneath)
    enterGround(B,T2,d,u);
    S.focus={kind:"local",body:B.name,pos:toLocal(B,T2,t)}; S.cam.dist=dist;
    return; }
  let min=20; if(S.focus.kind==="body"&&S.bodyMap[S.focus.name]){ min=S.bodyMap[S.focus.name].radius*1.05; }
  S.cam.dist=Math.min(4e12,Math.max(min,S.cam.dist*k));
  if(k>1){ const sb=surfaceBodyOf(S.focus), B=sb&&S.bodyMap[sb];   // scrolled out of the atmosphere: space from here
    if(B){ const G=S.cam.target, d=camDir(), P=[0,1,2].map(i=>G[i]+d[i]*S.cam.dist); leaveGroundIfHigh(d3(P,B.center)-groundR(B)); } } },{passive:false});
function jumpTarget(L){ if(L?.to) return L.to; const m=L&&L.type==="jump"&&L.name.match(/^(.+?)\s+(?:Gateway|Jump\s*Point)(?:\s*\([^)]*\))?$/i); return m?m[1]:null; }
function jumpThrough(name){ const L=S.locMap[name], to=jumpTarget(L); if(!to) return;
  if(S.systems.includes(to)){ S.autoSystem=false; setSystem(to);
    const back=S.locs.find(o=>o.system===to&&(o.type==="jump"||o.to)&&jumpTarget(o)===L.system);
    if(back){ select({kind:"loc",name:back.name}); if(back.pos) focusLoc(back.name,false); } else select(null);
    toast(`Jumped to ${to}`); }
  else { select({kind:"loc",name}); toast(`${to} isn't charted in Quantum yet`); } }
ov.addEventListener("click",e=>{ if(moved) return; const [x,y]=mapXY(e); const hit=downHit||pick(x,y); downHit=null;
  if(e.detail===3 && hit?.kind==="loc" && jumpTarget(S.locMap[hit.name])) return jumpThrough(hit.name);
  if(!hit) return select(null); if(hit.kind==="friend") return fmPickFriend(hit.id); if(hit.kind==="death") return deathFly(); if(hit.kind==="dispatch") return dspGo("desk"); if(hit.kind==="mission"){ const L=hit.mission.o.location; select(L?{kind:"loc",name:L}:{kind:"mission",m:hit.mission}); return; }
  select({kind:hit.kind,name:hit.name}); });
ov.addEventListener("dblclick",e=>{ const [x,y]=mapXY(e); const hit=pick(x,y); if(!hit) return;
  if(hit.kind==="body") focusBody(hit.name);
  else if(hit.kind==="friend") fmFlyTo(hit.id);
  else if(hit.kind==="death") deathFly();
  else if(hit.kind==="dispatch") dspGo("desk");
  else if(hit.kind==="mission"){ const m=hit.mission; if(m.o.marker){ if(!m.o.marker.body) flyTo({kind:"point",pos:m.o.marker.pos},60000);
      else flyTo({kind:"local",body:m.o.marker.body,pos:m.o.marker.pos}, Math.max(15000,S.bodyMap[m.o.marker.body].radius*0.06), TOPDOWN); } }
  else focusLoc(hit.name,true); });
function pick(x,y){ let best=null,bs=1e9; for(const p of S.picks){
  const d=p.box?(x>=p.box[0]&&x<=p.box[2]&&y>=p.box[1]-2&&y<=p.box[3]+2?4:Infinity):Math.hypot(p.x-x,p.y-y); if(d>(p.box?4:p.r)) continue;
  const score=(p.kind==="body"?d+30:d); if(score<bs){ bs=score; best=p; } }
  // Zoomed out, a planet's moons sit a few pixels from it and a click on the planet kept landing on one. While
  // the moon is only a dot and sits close to its planet on screen, the click goes to the planet: to reach a
  // moon, zoom in (or search for it).
  if(best?.kind==="body"&&!best.box){ const b=S.bodyMap[best.name], par=b?.kind==="moon"&&b.parent?S.picks.find(p=>p.kind==="body"&&p.name===b.parent):null;
    if(par&&(best.pr??0)<6&&Math.hypot(par.x-best.x,par.y-best.y)<Math.max(36,par.r*2.5)&&Math.hypot(par.x-x,par.y-y)<Math.max(36,par.r*2.5)) best=par; }
  return best; }
const tip=$("tooltip");
function showTip(hit,x,y){ let t="",s="";
  if(hit.kind==="body"){ const b=S.bodyMap[hit.name]; t=b.name; s=b.kind==="star"?"Star":`${kindLabel(b)}, ${fmtDist(b.radius)} ${b.kind==="asteroid"?"average radius":"radius"}. Double-click to fly there`; }
  else if(hit.kind==="friend"){ const f=fmTip(hit); if(!f) return; t=f.t; s=f.s; }
  else if(hit.kind==="dispatch"){ const f=dspTip(hit); if(!f) return; t=f.t; s=f.s; }
  else if(hit.kind==="death"){ const f=deathTip(); if(!f) return; t=f.t; s=f.s; }
  else if(hit.kind==="mission"){ const m=hit.mission; t=m.o.label; s=`${m.c.subtitle?m.c.subtitle+" · ":""}${m.c.name}`; }
  else { const L=S.locMap[hit.name]; if(!L) return; t=L.name; s=[L.source==="user"?"Your waypoint":TYPES[L.type]?.one, L.body, padOf(L)!=="unknown"?`pad: ${padLabel(padOf(L))}`:null, L.qt?"QT marker":null].filter(Boolean).join(", "); }
  tip.innerHTML=`<div class="t">${esc(t)}</div><div class="s">${esc(s)}</div>`; tip.style.display="block";
  const r=tip.getBoundingClientRect(); tip.style.left=Math.min(x+14,W-r.width-8)+"px"; tip.style.top=Math.max(y-r.height-10,8)+"px"; }
function hideTip(){ tip.style.display="none"; }
window.addEventListener("keydown",e=>{ if(e.target.matches("input,textarea,select")) return;
  if(e.key==="Escape") select(null); if(e.key==="r"||e.key==="R") fitRoute(false); if(e.key==="f"||e.key==="F") fitSystem(); if(e.key==="y"||e.key==="Y") followMe();
  if(e.key==="+"||e.key==="=") zoomStep(1/1.5); if(e.key==="-") zoomStep(1.5);
  if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.target.isContentEditable&&!mapHidden()){ const k=e.key.toLowerCase();                  // raise / lower the camera (hold to keep going)
    const hs=S.camPrefs.heightStep||1.12, st=e.shiftKey?hs*hs*hs:hs;
    if(k==="e"||e.key==="PageUp"){ e.preventDefault(); raiseView(st); }
    if(k==="q"||e.key==="PageDown"){ e.preventDefault(); raiseView(1/st); } } });
updateMapHelp();
$("z-in").onclick=()=>zoomStep(1/1.6); $("z-out").onclick=()=>zoomStep(1.6); $("z-fit").onclick=fitSystem; $("z-you").onclick=followMe; $("z-route").onclick=()=>fitRoute(false);
