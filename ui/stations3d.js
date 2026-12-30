"use strict";
// =================================================================== real stations  (ui/stations3d.js)
// The game's own station models, from ui/stations/<Station>.js (tools/build_stations.py): every exterior
// piece where the game places it, coloured from the game's materials, its windows and lit signs glowing,
// and a point of light at each of the game's own light fixtures. They're downloaded (from the Quantum
// server, like the cities) as you get close, and take over from the map's stand-in model once the station
// is big enough on screen to show its shape. A station without a file keeps its stand-in. Models already on
// this PC load first, without the stand-in showing (see "already on this PC" below).
//
// The map calls Stations3D.show(o, v, d, t, f) for each station every frame (o: the map's station object,
// v: its position relative to the floating origin, d: the camera's distance, t: the time, f: the focal
// length in pixels). It returns true when the real model is drawn instead of the stand-in.
(()=>{
if(typeof THREE==="undefined") return;
const LOAD_KM=20000, MIN_PX=48;                // start downloading within this (or when the station is selected); at least
                                               // this many pixels across: further off, the model is drawn scaled up (as
                                               // the map's stand-in is), so the real station shows from any distance
const R={};
// Why a station's model didn't show (once per station, into Settings > Log): no file listed for it on the
// server, a download that failed, or a file with nothing to draw
const told=new Set();
function note(name,msg){ if(told.has(name+msg)) return; told.add(name+msg); try{ api().js_error("stations3d",`${name}: ${msg}`); }catch(_){} }                                    // station name -> {state, group, meta, span}
let index=null, indexP=null;
// The index is keyed by the game's own names, which aren't always Quantum's: "Checkmate" is Checkmate Station,
// "Stanton Gateway" (in Pyro) is Stanton Gateway Station (Pyro). Every name is also filed under a plain key
// (no case, spaces, punctuation or trailing "Station"), and a lookup tries Quantum's name, then that key.
const plain=n=>String(n||"").toLowerCase().replace(/\s*\((stanton|pyro|nyx)\)\s*$/,"").replace(/\bstation\b/g,"").replace(/[^a-z0-9]+/g,"");
// Two folders on the server: stations/ (stations and jump points) and outposts/ (ground sites and derelicts),
// each with its own index.js. Each entry remembers its folder.
const loadIdx=(dir,v)=>addScript(`${dir}/index.js`).then(()=>(Array.isArray(window[v])?window[v]:[]).map(e=>({...e,dir}))).catch(()=>[]);
// Outposts and derelicts (outposts/) are off for now: too small on the map to be worth the downloads and
// server space. Set OUTPOSTS=true to load them again.
const OUTPOSTS=false;
const getIndex=()=>indexP||(indexP=Promise.all([loadIdx("stations","QSTATION_INDEX"),OUTPOSTS?loadIdx("outposts","QOUTPOST_INDEX"):Promise.resolve([])]).then(([a,b])=>{
  const L=[...a.filter(e=>OUTPOSTS||e.kind!=="site"),...b.filter(e=>!a.some(x=>x.station===e.station))];
  index=new Map(L.map(e=>[e.station,e]));
  for(const e of L){ if(e.kind==="jump") continue;            // jump points: by exact name only (see entry)
    const k=`${(e.system||"").toLowerCase()}|${plain(e.station)}`; if(!index.has(k)) index.set(k,e);
    const k2=`|${plain(e.station)}`; if(!index.has(k2)) index.set(k2,e); } }).catch(()=>{ index=new Map(); }));
// Pyro's game files are turned 85.23° from the game's own frame (gateways.py has the measurement): a station
// placed in Pyro's system frame is turned the same way unless its file says it already is (ingame:true).
const SYS_TURN={pyro:-85.22993*Math.PI/180};
// A jump point is never a station, though its name can match one: "Nyx Gateway" (the wormhole) and "Nyx Gateway
// Station" are the same once "station" is dropped, so the jump point drew (tried to draw) the station's model.
// A jump point only takes a file built as one (tools/build_stations.py --jumps marks it kind "jump"), by its exact
// name; a station never takes a jump point's file.
function entry(L){ if(!index) return null;
  if(L.type==="jump"||L.to){ const e=index.get(L.name); return e&&e.kind==="jump"?e:null; }
  const e=index.get(L.name)||index.get(`${(L.system||"").toLowerCase()}|${plain(L.name)}`)
    ||(!L.system?index.get(`|${plain(L.name)}`):null)||null;
  return e&&e.kind==="jump"?null:e; }
const bytes=s=>{ if(s instanceof ArrayBuffer) return new Uint8Array(s);      // (unpacked already: read in a worker, see assets.js)
  const b=atob(s), u=new Uint8Array(b.length); for(let i=0;i<b.length;i++) u[i]=b.charCodeAt(i); return u; };
const LIN=k=>{ const c=k/255; return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4; };
const GLASS_C=[0.075,0.095,0.125], WIN_C=[1.0,0.82,0.6], GUIDE_C=0x3dff7a;
// The map's ambient light is blue (it keeps planets' night sides readable). A station's shaded side, lit by
// that alone, came out blue: all of Grim HEX, which sits in the shadow of its own asteroid. Station models
// take the same amount of ambient light, but grey.
const greyAmbient=sh=>{ sh.fragmentShader=sh.fragmentShader.replace("#include <lights_fragment_begin>",
  THREE.ShaderChunk.lights_fragment_begin.replace("getAmbientLightIrradiance( ambientLightColor )",
    "getAmbientLightIrradiance( vec3( dot( ambientLightColor, vec3( 0.2126, 0.7152, 0.0722 ) ) ) )")); };
// Parts that lie on one another (trim on a wall, a panel on a hull: the game draws one over the other) fight over
// which shows, and flicker as the camera moves (Grim HEX). Smaller models are drawn a hair nearer the camera
// than bigger ones (0.006% of the distance per size step: 2.4 cm at 400 m), so the smaller one, the trim, always
// wins; lit strips, signs and windows a bit more again (0.05%). Moved straight towards the camera, nothing
// shifts on screen.
const nudge=(f,key)=>sh=>{ sh.vertexShader=sh.vertexShader.replace("#include <project_vertex>",
  `#include <project_vertex>\n gl_Position = projectionMatrix * vec4(mvPosition.xyz * ${f.toFixed(6)}, 1.0);`); };
const STEP=0.00006, MATS=[];
// Stations were hard to see: the side away from the sun (and anything in its own shadow, like Grim HEX in its
// asteroid) only had the map's faint ambient light, so whole stations read as black shapes. A little of each
// surface's own colour is added back everywhere (as the game's exterior floodlights and bounce light would),
// so the dark side stays readable while the lit side keeps its shading.
const FILL=0.22;
const fillLight=sh=>{ sh.fragmentShader=sh.fragmentShader.replace("#include <emissivemap_fragment>",
  `#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * ${FILL.toFixed(3)};`); };
// (barely metallic: there's nothing round a station for metal to reflect, so a metallic finish just reads as dark grey)
function mats(b){ if(MATS[b]) return MATS[b];
  const solid=new THREE.MeshStandardMaterial({vertexColors:true,roughness:0.7,metalness:0.08,side:THREE.DoubleSide}),
    glow=new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,toneMapped:false}), fs=1-b*STEP, fg=fs*0.9995;
  solid.onBeforeCompile=sh=>{ greyAmbient(sh); fillLight(sh); if(b) nudge(fs)(sh); }; solid.customProgramCacheKey=()=>`station-solid-${b}`;
  glow.onBeforeCompile=nudge(fg); glow.customProgramCacheKey=()=>`station-glow-${b}`;
  return MATS[b]=[solid,glow]; }
// size step: 0 for the biggest pieces (hulls, rock), up to 3 for the small ones (trim, fittings)
const sizeStep=m=>{ const s=Math.max(...m.hi.map((v,i)=>v-m.lo[i])); return s>=150?0:s>=30?1:s>=5?2:3; };
const dotTex=(()=>{ const c=document.createElement("canvas"); c.width=c.height=32; const g=c.getContext("2d"), gr=g.createRadialGradient(16,16,0,16,16,16);
  gr.addColorStop(0,"rgba(255,255,255,1)"); gr.addColorStop(0.25,"rgba(255,255,255,0.6)"); gr.addColorStop(1,"rgba(255,255,255,0)");
  g.fillStyle=gr; g.fillRect(0,0,32,32); const t=new THREE.CanvasTexture(c); return t; })();

// One of the game's models: solid faces first, then the faces its materials make glow (windows, signs,
// light strips), as two groups drawn with the two materials.
function geometry(m){
  const q=new Int16Array(bytes(m.v).buffer), iu=bytes(m.i), idx=m.i32?new Uint32Array(iu.buffer):new Uint16Array(iu.buffer);
  const c=m.lo.map((v,i)=>(v+m.hi[i])/2), h=m.lo.map((v,i)=>(m.hi[i]-v)/2), nt=Math.floor(idx.length/3);
  const look=new Uint8Array(nt), col=new Array(nt), runs=m.parts||[[0,nt,150,155,160,0]];
  for(const [a,n,r,g,b,lk] of runs) for(let t=a;t<Math.min(nt,a+n);t++){ look[t]=lk;
    col[t]=lk===3?GLASS_C:lk===1?WIN_C.map((w,i)=>w*0.55+[LIN(r),LIN(g),LIN(b)][i]*0.45):[LIN(r),LIN(g),LIN(b)]; }
  const order=[...Array(nt).keys()].sort((x,y)=>(look[x]===1||look[x]===2)-(look[y]===1||look[y]===2));
  const nSolid=order.findIndex(t=>look[t]===1||look[t]===2), ns=nSolid<0?nt:nSolid;
  const pos=new Float32Array(nt*9), cc=new Float32Array(nt*9);
  order.forEach((t,j)=>{ for(let k=0;k<3;k++){ const w=idx[t*3+k];
    pos.set([c[0]+q[w*3]/32767*h[0], c[1]+q[w*3+1]/32767*h[1], c[2]+q[w*3+2]/32767*h[2]],j*9+k*3); cc.set(col[t],j*9+k*3); } });
  const g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.BufferAttribute(pos,3)); g.setAttribute("color",new THREE.BufferAttribute(cc,3));
  g.computeVertexNormals();
  g.addGroup(0,ns*3,0); if(ns<nt) g.addGroup(ns*3,(nt-ns)*3,1);
  // once it's on the graphics card the page lets go of its own copy (as much again as the card holds, kept for the
  // whole session): its bounds are worked out first, the only thing three.js reads back from it
  g.computeBoundingBox(); g.computeBoundingSphere();
  for(const a of Object.values(g.attributes)) a.onUpload(dropArray);
  return g; }
const dropArray=function(){ this.array=null; };

// A rough rock: a sphere pushed in and out by a fixed noise, flat-shaded (made once, shared by every rock)
const ROCK_MAT=new THREE.MeshStandardMaterial({color:0x3b3733,roughness:0.95,metalness:0,flatShading:true});
ROCK_MAT.onBeforeCompile=greyAmbient; ROCK_MAT.customProgramCacheKey=()=>"station-rock";
let ROCK_GEO=null;
function rockGeo(){ if(ROCK_GEO) return ROCK_GEO;
  const g=new THREE.IcosahedronGeometry(1,4), p=g.attributes.position, v=new THREE.Vector3();
  const n=(x,y,z)=>Math.sin(x*3.1+y*1.7)*0.5+Math.sin(y*4.3+z*2.9)*0.3+Math.sin(z*7.7+x*5.3)*0.2;
  for(let i=0;i<p.count;i++){ v.fromBufferAttribute(p,i); const k=1+0.18*n(v.x,v.y,v.z)+0.06*n(v.x*3,v.y*3,v.z*3); v.multiplyScalar(k); p.setXYZ(i,v.x,v.y,v.z); }
  g.computeVertexNormals(); return ROCK_GEO=g; }

// Built a few pieces per frame (about 6 ms at a time), so a big station arriving mid-flight doesn't stall it
const yieldFrame=()=>new Promise(r=>requestAnimationFrame(()=>r()));
async function build(name){
  const T=window.QSTATION?.[name]; if(!T||(!T.inst&&!T.guide?.length)) return null;
  // Levski: where its asteroid is and how big is in its own file too, so a server whose stations/index.js is older than
  // the model still gets the 75 km stand-in planet out of the way
  if(T.rock){ const ent=index?.get(name); if(ent&&JSON.stringify(ent.rock)!==JSON.stringify(T.rock)){ ent.rock=T.rock; try{ window.qRocksReady?.(); }catch(e){ console.warn(e); } } }
  const parts=[];                                                         // [mesh, its size in metres] of a very big model
  const IN=new Float32Array(bytes(T.inst||"").buffer), NI=IN.length/13, group=new THREE.Group(), byMesh=new Map();
  group.name="station: "+name;                                            // (for the memory report, Ctrl+Shift+M)
  for(let i=0;i<NI;i++){ const k=IN[i*13]; if(!byMesh.has(k)) byMesh.set(k,[]); byMesh.get(k).push(i); }
  const M=new THREE.Matrix4(); let lo=[1e9,1e9,1e9], hi=[-1e9,-1e9,-1e9], t0=performance.now();
  for(const [k,list] of byMesh){ const m=T.meshes[k]; if(!m) continue;
    // the game shades its asteroids with a shader of its own, so the file only has the builder's near-black for that
    // rock: drawn as the cool grey it is in pictures of Levski
    if(T.rock) for(const p of m.parts||[]) if(Math.abs(p[2]-58)<6&&Math.abs(p[3]-55)<6&&Math.abs(p[4]-51)<6){ p[2]=112; p[3]=116; p[4]=120; }
    if(performance.now()-t0>6){ await yieldFrame(); t0=performance.now(); }
    const im=new THREE.InstancedMesh(geometry(m),mats(sizeStep(m)),list.length); let n=0;
    for(const i of list){ const o=i*13+1;
      M.set(IN[o],IN[o+1],IN[o+2],IN[o+3], IN[o+4],IN[o+5],IN[o+6],IN[o+7], IN[o+8],IN[o+9],IN[o+10],IN[o+11], 0,0,0,1);
      im.setMatrixAt(n++,M); for(let a=0;a<3;a++){ lo[a]=Math.min(lo[a],IN[o+3+a*4]); hi[a]=Math.max(hi[a],IN[o+3+a*4]); } }
    im.frustumCulled=false; group.add(im);
    if(T.rock){ let sc=0; for(const i of list){ const o=i*13+1; sc=Math.max(sc,Math.hypot(IN[o],IN[o+4],IN[o+8])); }
      parts.push([im,Math.hypot(...m.hi.map((v,a)=>v-m.lo[a]))*sc]); } }
  if(T.lights){ const f=new Float32Array(bytes(T.lights).buffer), n=Math.floor(f.length/8), p=new Float32Array(n*3), c=new Float32Array(n*3);
    for(let i=0;i<n;i++){ const o=i*8, k=Math.min(1.6,Math.sqrt(Math.max(0,f[o+6])*Math.min(Math.max(f[o+7],1),60))/30);
      p.set([f[o],f[o+1],f[o+2]],i*3); c.set([f[o+3]*k,f[o+4]*k,f[o+5]*k],i*3); }
    const g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.BufferAttribute(p,3)); g.setAttribute("color",new THREE.BufferAttribute(c,3));
    const mat=new THREE.PointsMaterial({size:4,sizeAttenuation:true,map:dotTex,vertexColors:true,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending});
    mat.onBeforeCompile=sh=>{ sh.vertexShader=sh.vertexShader.replace("#include <logdepthbuf_vertex>",""+
      // thousands of lights (Levski has 8,000): from afar they'd pile up into a white patch, so each fades as it shrinks
      (n>1500?`vColor*=clamp(gl_PointSize*gl_PointSize/2.56,${(40/n).toFixed(4)},1.0);\n`:"")+"gl_PointSize=max(gl_PointSize,1.6);\n#include <logdepthbuf_vertex>"); };
    const pts=new THREE.Points(g,mat); pts.frustumCulled=false; group.add(pts); }
  // Asteroid rock the game file can't give us (Wikelo's emporiums sit in a big asteroid whose rock models only
  // read as fragments): the builder lists each rock's spot and size instead, drawn here as a rough rock.
  if(Array.isArray(T.rocks)) for(const [x,y,z,d] of T.rocks){ const m=new THREE.Mesh(rockGeo(),ROCK_MAT);
    m.position.set(x,y,z); m.scale.setScalar(Math.max(1,d/2)); m.rotation.set(x*0.001,y*0.001,z*0.001);
    m.frustumCulled=false; group.add(m); for(let a=0;a<3;a++){ lo[a]=Math.min(lo[a],[x,y,z][a]-d/2); hi[a]=Math.max(hi[a],[x,y,z][a]+d/2); } }
  // A jump point's guide lines (tools/build_stations.py --jumps): the green lines its markers make into the
  // wormhole, drawn glowing, with a bright point at each marker so the lanes read from far off
  if(Array.isArray(T.guide)&&T.guide.length){ const seg=[], dots=[];
    for(const L of T.guide){ for(let i=0;i+5<L.length;i+=3) seg.push(L[i],L[i+1],L[i+2],L[i+3],L[i+4],L[i+5]); }
    for(const m of T.markers||[]) dots.push(m[0],m[1],m[2]);
    for(let i=0;i<seg.length;i+=3) for(let a=0;a<3;a++){ lo[a]=Math.min(lo[a],seg[i+a]); hi[a]=Math.max(hi[a],seg[i+a]); }
    if(seg.length){ const g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.Float32BufferAttribute(seg,3));
      const ln=new THREE.LineSegments(g,new THREE.LineBasicMaterial({color:GUIDE_C,transparent:true,opacity:0.9,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false}));
      ln.frustumCulled=false; group.add(ln); }
    if(dots.length){ const g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.Float32BufferAttribute(dots,3));
      const mat=new THREE.PointsMaterial({color:GUIDE_C,size:7,sizeAttenuation:false,map:dotTex,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,toneMapped:false});
      const pts=new THREE.Points(g,mat); pts.frustumCulled=false; group.add(pts); } }
  scene.add(group);
  // its shaders compiled now, in the background where the browser can, not on the frame it first shows (a hitch
  // as you arrived); the station models share a handful of materials, so after the first one this is quick
  try{ if(typeof renderer!=="undefined"&&renderer.compileAsync){ group.visible=true; const p=renderer.compileAsync(group,camera,scene); group.visible=false;
    await Promise.race([p,new Promise(r=>setTimeout(r,4000))]); } }catch(_){}
  group.visible=false;
  delete window.QSTATION[name];
  // its geometry sent to the graphics card a few meshes a frame from now (city3d-core.js), rather than all on the
  // first frame it shows (a ~370 ms freeze as you arrived at a big station)
  window.qUploadSoon?.(group,{city:false});
  return {group, meta:T, parts, span:Math.max(50,T.rock?T.rock.radius*2:0,...hi.map((v,a)=>v-lo[a]))}; }

// ---- Station models already on this PC (downloaded before): they load from there in a moment, so they're
// fetched straight away (even while the camera glides, or from far off), built ahead of time for the
// system you're in, and the stand-in isn't drawn while one is being built: the real station shows first.
let local=null;                                  // Set of file names ("PortTressler") on this PC, once known
const localReady=(async()=>{ try{ await new Promise(r=>{ if(window.pywebview?.api?.assets_cached) r(); else window.addEventListener("pywebviewready",r,{once:true}); setTimeout(r,15000); });
  const r=await window.pywebview?.api?.assets_cached?.("stations");
  local=new Set((r?.files||[]).map(f=>decodeURIComponent(f.replace(/^stations\//,"").replace(/\.js$/,"")))); }catch(_){ local=new Set(); } })();
const isLocal=ent=>!!local&&(ent.dir||"stations")==="stations"&&local.has(ent.file);
// Load and build one station's model (once; a failed download is tried again a minute later, up to 4 times)
function load(name,ent){ let e=R[name];
  if(e?.state==="failed"&&Date.now()>=e.again&&e.tries<4) e.state="idle";
  if(e&&e.state!=="idle") return e;
  e=R[name]=Object.assign(e||{tries:0},{state:"loading"}); e.tries++;
  const dir=ent.dir||"stations", file=ent.file;
  const failed=()=>{ e.state="failed"; e.again=Date.now()+60000; note(name,`${dir}/${file}.js didn't load (try ${e.tries} of 4): not in manifest.json, or the download failed - see the asset lines in this log`); };
  addScript(`${dir}/${encodeURIComponent(file)}.js`).then(ok=>{
      if(ok===false) return failed();
      if(local&&dir==="stations") local.add(file);                      // on this PC now
      // (built under the name its file registered: the index's, which can differ from the map's)
      return build(window.QSTATION?.[ent.station]?ent.station:name).then(b=>{ if(b) Object.assign(e,b,{state:"ready",seen:performance.now()}); else { e.state="none"; note(name,`${dir}/${file}.js loaded but has no models to draw (it may not have registered under this name)`); } }); })
    .catch(failed);
  return e; }
// Ahead of time: the stations near you (within PREFETCH_KM of the camera) whose model is on this PC, one at a
// time, while the camera isn't gliding and you aren't down in a 3D city (building takes a few ms a frame). It used
// to be every station in the system, wherever you were: with nothing ever put away, after visiting each system
// that was 34 stations, about 2 GB on the graphics card (a memory report, Ctrl+Shift+M, measured it).
const PREFETCH_KM=300000;
const camWorld=()=>typeof O!=="undefined"&&typeof camera!=="undefined"?[O[0]+camera.position.x,O[1]+camera.position.y,O[2]+camera.position.z]:null;
function nearCam(L,km){ const c=camWorld(); if(!c||typeof globalPos!=="function") return true;
  const g=globalPos(L,typeof now==="function"?now():Date.now()/1000); if(!g) return false;
  return Math.hypot(g[0]-c[0],g[1]-c[1],g[2]-c[2])<km*1000; }
async function prefetch(){
  await Promise.all([getIndex(),localReady]);
  for(;;){ await new Promise(r=>setTimeout(r,1500));
    if(typeof S==="undefined"||!S.locs?.length||!S.system) continue;
    if(S.anim||(typeof city3dDown==="function"&&city3dDown())) continue;
    const todo=S.locs.filter(L=>L.system===S.system&&L.pos&&(L.type==="station"||L.type==="jump"||L.to)&&nearCam(L,PREFETCH_KM)).map(L=>[L,entry(L)])
      .filter(([L,ent])=>ent&&isLocal(ent)&&(!R[L.name]||R[L.name].state==="idle"));
    if(!todo.length) continue;
    const [L,ent]=todo[0], e=load(L.name,ent);
    while(e.state==="loading") await new Promise(r=>setTimeout(r,100)); } }
prefetch();
// A station that hasn't been drawn for IDLE_MS (and isn't the one you've picked) is put away: its models leave the
// graphics card and the page, and it's built again from this PC's copy, in the background, when you come back near
// it (the map's stand-in shows meanwhile). Before, every station ever loaded stayed for the whole session.
const IDLE_MS=90000;
function putAway(name){ const e=R[name]; if(!e?.group) return;
  try{ scene.remove(e.group);
    e.group.traverse(o=>{ o.geometry?.dispose?.(); if(o.isInstancedMesh) o.dispose?.();
      if((o.isPoints||o.isLine)&&o.material&&o.material!==ROCK_MAT) o.material.dispose?.(); }); }catch(_){}
  R[name]={state:"idle",tries:0}; }
setInterval(()=>{ const t=performance.now(), pick=typeof S!=="undefined"?[S.selected?.name,S.focus?.name]:[];
  for(const [name,e] of Object.entries(R)){ if(e.state!=="ready"||!e.group||pick.includes(name)||t-(e.seen||0)<=IDLE_MS) continue;
    // (and only once you're out of the range it's built ahead in: else it would be built again straight away)
    const L=typeof S!=="undefined"?S.locMap?.[name]:null; if(L&&L.system===S.system&&nearCam(L,PREFETCH_KM)) continue;
    putAway(name); } },5000);
const Rm=new THREE.Matrix4(), Rz=new THREE.Matrix4(), Off=new THREE.Vector3();
function show(o,v,d,t,f){
  const name=o.L.name;
  if(!index){ getIndex(); return false; }
  const ent=entry(o.L);
  if(!ent){ if(typeof S!=="undefined"&&S.selected?.name===name&&d<LOAD_KM*1000)
      note(name,`no 3D model listed for it in stations/index.js${OUTPOSTS?" or outposts/index.js":""} (${Math.floor(index.size/3)} stations listed; is the server's index.js the latest, and Quantum restarted since?)`);
    return false; }
  let e=R[name];
  const here=isLocal(ent);                                    // its model is on this PC
  if(!e||e.state==="idle"||e.state==="failed"){ const picked=typeof S!=="undefined"&&(S.selected?.name===name||S.focus?.name===name);
    // A model still to download: only when it's close (or picked), not while the camera glides past on its way
    // somewhere else, nor from down in a 3D city (a station overhead is a dot from there). One on this PC: now.
    if(!here){ if(d>LOAD_KM*1000&&!picked) return false;
      if(!picked&&((typeof S!=="undefined"&&S.anim)||(typeof city3dDown==="function"&&city3dDown()))) return false; }
    e=load(name,ent); }
  // being built from this PC's copy (well under a second): nothing rather than the stand-in, so the stand-in
  // doesn't show first and then swap for the real station
  if(e.state==="loading") return here&&d<LOAD_KM*1000;
  if(e.state!=="ready") return false;
  const k=o.ground?1:Math.max(1,MIN_PX*d/(e.span*f));              // scaled up when it would be smaller than MIN_PX (not on the ground)
  // the game's turn for the station, in its planet's frame (which turns with the planet) or the system's
  const r=e.meta.R; Rm.set(r[0],r[1],r[2],0, r[3],r[4],r[5],0, r[6],r[7],r[8],0, 0,0,0,1);
  const b=e.meta.frame==="planet"?S.bodyMap[e.meta.body||o.L.body]:null;
  const turn=!b&&!e.meta.ingame?SYS_TURN[String(e.meta.system||o.L.system||"").toLowerCase()]||0:0;
  if(b) Rz.makeRotationZ(bodyAngle(b,t)); else Rz.makeRotationZ(turn);
  Off.set(...e.meta.off).applyMatrix4(Rz);
  e.group.position.copy(v).add(Off.multiplyScalar(k)); e.group.quaternion.setFromRotationMatrix(Rz.multiply(Rm));
  // a very big model (Levski: 1,300 models, 12 million triangles): what would be smaller than a pixel isn't drawn
  if(e.parts?.length){ const near=Math.max(1,d-e.span*0.75); for(const [im,s] of e.parts) im.visible=s*k*f/near>1; }
  e.group.scale.setScalar(k); e.group.visible=true; e.seen=performance.now();
  return true; }
function hide(o){ const e=R[o.L.name]; if(e?.group) e.group.visible=false; }
// Ground sites (outposts, PAFs, distribution centres...) get the game's model too when the server has one.
// The map asks once the index is in which of its places have a file, so it only tracks those.
const has=L=>!!entry(L);
// An asteroid built with the station inside it (Levski, in Delamar: tools/build_levski.py): the index says which body
// it is, where its middle really is in the system and its size. -> {station, centre, radius} or null
const rock=body=>{ if(!index) return null; for(const e of index.values()) if(e.rock?.body===body&&e.rock.centre?.length===3&&e.rock.radius>0) return {...e.rock,station:e.station}; return null; };
const ready=()=>getIndex();
// Ahead of time, for the places named (the demo tour, before it flies past them): each one's model loaded, built
// in turn (a few pieces a frame as usual) and sent to the graphics card, so it's ready when the camera gets there
// rather than being built while it orbits. Resolves once they're all ready (or failed). Done ones are skipped.
async function warm(names){
  await Promise.all([getIndex(),localReady]);
  for(const n of names||[]){ const L=typeof S!=="undefined"?S.locMap?.[n]:null, ent=L&&entry(L); if(!ent) continue;
    const e=load(n,ent);
    while(e.state==="loading") await new Promise(r=>setTimeout(r,100));
    if(e.state==="ready") e.seen=performance.now()+180000;      // (the tour gets to them a few minutes later)
    // and drawn once, so its geometry is on the graphics card before the camera gets there: built() leaves that
    // to the first frame it shows, a ~370 ms freeze as you arrive at a big station. (The demo runs this behind its
    // title card, which covers the screen; the map's next frame draws over it.)
    if(e.state==="ready"&&e.group&&!e.sent&&typeof renderer!=="undefined"){
      try{ const v=e.group.visible; e.group.visible=true; renderer.render(scene,camera); e.group.visible=v; window.qUploadDone?.(e.group); }catch(_){}
      e.sent=true; await new Promise(r=>requestAnimationFrame(()=>r())); } } }
window.Stations3D={show, hide, has, ready, warm, rock};
getIndex().then(()=>{ try{ window.qRocksReady?.(); }catch(e){ console.warn(e); } });
})();
