"use strict";
// =================================================================== 3D cities: the shared engine  (ui/city3d-core.js)
// Everything a 3D city needs that isn't the city itself. Each city is its own small file (city3d-NewBabbage.js,
// city3d-Lorville.js, later Area 18 and Orison) that calls City3D.define({...}) with its places, its
// weather and a build() that makes its terrain and buildings. This file does the rest:
//   - places the model on the planet's real curved surface from Quantum's data, turning with it
//   - fades it in as you descend from orbit, its edge dissolving into the planet in a circle
//   - the sky (a dome that fades in over the galaxy), haze, precipitation, the sun's light and shadows,
//     window lights after sunset, the planet's clouds thinning over the city, its atmosphere glow fading
//   - keeps the camera above the ground, and the panel on the map: local-time slider (it previews the
//     whole map at that time of day), weather toggles, camera views
//
// Optional: index.html loads it, then the city files, with <script> tags. Without this file the city
// files do nothing and the map works as before; without a city file that city is just flat.
// Loaded after index.html's main script, whose globals (THREE, scene, camera, sun, S, O...) it uses.
(()=>{
if(typeof THREE==="undefined"||typeof scene==="undefined"||typeof window.registerCity3D!=="function") return;

// ------------------------------------------------------------------ helpers shared with the city files
const hash=(x,y)=>{ let h=(Math.imul(x|0,374761393)+Math.imul(y|0,668265263))|0; h=Math.imul(h^(h>>>13),1274126177); return ((h^(h>>>16))>>>0)/4294967295; };
function vnoise(x,y){ const xi=Math.floor(x), yi=Math.floor(y), u0=x-xi, v0=y-yi, s=t=>t*t*(3-2*t), u=s(u0), v=s(v0);
  const a=hash(xi,yi), b=hash(xi+1,yi), c=hash(xi,yi+1), d=hash(xi+1,yi+1); return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v; }
function fbm(x,y){ let s=0,a=0.5,f=1; for(let i=0;i<5;i++){ s+=a*vnoise(x*f,y*f); f*=2.03; a*=0.5; } return s; }
const sstep=(a,b,x)=>{ const t=Math.min(1,Math.max(0,(x-a)/(b-a))); return t*t*(3-2*t); };
const seeded=seed=>()=>{ seed^=seed<<13; seed^=seed>>>17; seed^=seed<<5; return ((seed>>>0)%100000)/100000; };
const dot3=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const nrm=a=>{ const l=Math.hypot(a[0],a[1],a[2])||1; return [a[0]/l,a[1]/l,a[2]/l]; };
const crs=(a,b)=>[a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const tick=()=>new Promise(r=>setTimeout(r,0));
const reportErr=(where,e)=>{ console.error(e); try{ api().js_error(where,String(e&&e.stack||e).slice(0,1500)); }catch(_){} };

// ------------------------------------------------------------------ real heights from the game's elevation maps
// ui/terrain/<Body>.js files are made by tools/build_terrain.py from each world's elevation map, and
// ui/terrain/index.js lists them. A body's file is only loaded when you come down to it; without the
// files (or for a body with none) the ground is generated instead, as before.
// A grid: cols x rows of metres, column c at longitude lon0+c*dLon, row r at latitude lat0-r*dLat.
function gridSampler(G){ const W=G.cols, H=G.rows, m=G.data, wrap=!!G.wrap;
  const at=(c,r)=>{ r=r<0?0:r>=H?H-1:r; if(wrap){ c%=W; if(c<0) c+=W; } else c=c<0?0:c>=W?W-1:c; return m[r*W+c]; };
  const cr=(a,b,c,d,t)=>b+0.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)));        // Catmull-Rom, smooth between cells
  return (lat,lon)=>{ const dl=wrap?(((lon-G.lon0)%360)+360)%360:(((lon-G.lon0)%360+540)%360-180);
    const fc=dl/G.dLon, fr=(G.lat0-lat)/G.dLat, c0=Math.floor(fc), r0=Math.floor(fr), tc=fc-c0, tr=fr-r0;
    const row=r=>cr(at(c0-1,r),at(c0,r),at(c0+1,r),at(c0+2,r),tc);
    return cr(row(r0-1),row(r0),row(r0+1),row(r0+2),tr); }; }
const TERRAIN={};
let terrainIndex=null;                                       // bodies with a height file, once index.js has loaded
function loadScript(src){ return window.qLoadAsset(src); }   // server-hosted map data (see qLoadAsset in index.html)
// (not arrived: asked for again, instead of every planet staying flat until the next restart)
const askTerrain=n=>loadScript("terrain/index.js").then(()=>{ const L=window.QTERRAIN_INDEX; terrainIndex=Array.isArray(L)?L:[];
  if(!Array.isArray(L)&&n<5) setTimeout(()=>askTerrain(n+1),[10,30,60,120,300][n]*1000); });
askTerrain(0);
const hasTerrain=body=>!!terrainIndex&&terrainIndex.includes(body);
// -> {state:"loading"|"ok"|"missing", sample:(lat,lon)=>metres, ready:Promise}
function loadTerrain(body){ let rec=TERRAIN[body]; if(rec) return rec; rec=TERRAIN[body]={state:"loading",sample:null};
  const take=()=>{ const T=window.QTERRAIN?.[body]; if(!T||!T.b64){ rec.state="missing"; return; }
    try{ let u8; if(T.b64 instanceof ArrayBuffer) u8=new Uint8Array(T.b64);       // (unpacked already: read in a worker)
      else { const bin=atob(T.b64); u8=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) u8[i]=bin.charCodeAt(i); }
      rec.sample=gridSampler({cols:T.w,rows:T.h,lat0:T.lat0,lon0:T.lon0,dLat:T.dLat,dLon:T.dLon,data:new Int16Array(u8.buffer),wrap:true});
      rec.info=T; delete T.b64; rec.state="ok"; }
    catch(e){ rec.state="missing"; reportErr("terrain/"+body+".js",e); } };
  if(window.QTERRAIN?.[body]){ take(); rec.ready=Promise.resolve(rec); }
  else if(terrainIndex&&!hasTerrain(body)){ rec.state="missing"; rec.ready=Promise.resolve(rec); }
  else rec.ready=loadScript(`terrain/${encodeURIComponent(body)}.js`).then(()=>{ take();
    if(rec.state==="missing") setTimeout(()=>{ if(TERRAIN[body]===rec) delete TERRAIN[body]; },30000);      // the download failed: tried again next time it's needed
    return rec; });
  return rec; }
// How the elevation map lines up with the planet, checked against every surveyed place on it (outposts,
// PAFs, landing zones... each has its real altitude). A map whose longitudes start somewhere else, run the
// other way, or whose heights are scaled differently still looks right next to a city, because the city's
// places pin the ground to their real heights there, but out in the wilds there are no pins and the hills
// come out in the wrong places. So the map is tried with each way its longitudes could run, and its heights
// fitted (scale and offset) to the places; the fit is only used when it's clearly better than the map as
// it is. Done once per planet (when there are enough places to tell).
function terrainFit(body,rec){ if(rec.fit!==undefined) return rec.fit; rec.fit=null;
  const B=typeof S!=="undefined"&&S.bodyMap?.[body]; if(!B||!rec.sample) return null; const D=180/Math.PI;
  const pts=[]; for(const o of S.locs||[]){ if(o.body!==body||o.kind!=="surface"||!o.pos||o.source!=="db"||o.type==="cave"||o.type==="city") continue;
    const r=Math.hypot(o.pos[0],o.pos[1],o.pos[2]), alt=r-B.radius; if(alt<-1500||alt>12000) continue;
    pts.push({lat:Math.asin(o.pos[2]/r)*D, lon:Math.atan2(o.pos[1],o.pos[0])*D, alt}); }
  if(pts.length<12) return null;
  const med=a=>{ const b=[...a].sort((x,y)=>x-y), m=b.length>>1; return b.length%2?b[m]:(b[m-1]+b[m])/2; };
  const score=(sg,off)=>{ const h=pts.map(p=>rec.sample(p.lat,sg*p.lon+off)), n=h.length;
    // least squares alt = a*h + b, then the median miss (robust against a place on a roof or in a pit)
    const mh=h.reduce((s,v)=>s+v,0)/n, ma=pts.reduce((s,p)=>s+p.alt,0)/n;
    let sxy=0,sxx=0; for(let i=0;i<n;i++){ sxy+=(h[i]-mh)*(pts[i].alt-ma); sxx+=(h[i]-mh)**2; }
    let a=sxx>0?sxy/sxx:1; a=Math.max(0.5,Math.min(2,a)); const b=ma-a*mh;
    return {sg,off,a,b,err:med(pts.map((p,i)=>Math.abs(p.alt-(a*h[i]+b)))), raw:med(pts.map((p,i)=>Math.abs(p.alt-h[i])))}; };
  const base=score(1,0); let best=base;
  for(const sg of [1,-1]) for(const off of [0,90,180,270]){ const c=score(sg,off); if(c.err<best.err) best=c; }
  // only when it's clearly better than the map read as it is
  if(best.err<0.7*base.raw&&base.raw-best.err>40){ rec.fit=best;
    console.info(`[terrain] ${body}: lined up with ${pts.length} places (lon×${best.sg}${best.off?` +${best.off}°`:""}, height×${best.a.toFixed(2)}${best.b>=0?"+":""}${Math.round(best.b)} m): median miss ${Math.round(base.raw)} m → ${Math.round(best.err)} m`); }
  else console.info(`[terrain] ${body}: matches ${pts.length} places as it is (median miss ${Math.round(base.raw)} m)`);
  return rec.fit; }
// A city's real building layout: ui/cities/<City>.js, made by tools/build_city.py from the game's object
// containers, listed in ui/cities/index.js. -> {a0, boxes:Float32Array (8 per box)} or null.
let cityIndex=null;
const cityIndexReady=loadScript("cities/index.js").then(()=>{ cityIndex=Array.isArray(window.QCITY_INDEX)?window.QCITY_INDEX:[]; });
const LAYOUTS={};
async function loadLayout(city){ if(city in LAYOUTS) return LAYOUTS[city];
  const file=city.replace(/\W/g,""); await cityIndexReady;
  // Listed in the index or not, try the city's own file: a stale index on the server mustn't hide a city
  // that's there (the download just fails quietly when it isn't).
  if(!window.QCITY?.[city]){ try{ await loadScript(`cities/${file}.js`); }catch(e){} }
  const T=window.QCITY?.[city], raw=T?.inst||T?.b64;
  if(!raw){ if(cityIndex.includes(file)) reportErr(`cities/${file}.js`,new Error(`${city}'s layout didn't load: it isn't on the server `+
      `(or not in its manifest.json) and there's no copy in the ui folder`)); return LAYOUTS[city]=null; }
  try{ let u8; if(raw instanceof ArrayBuffer) u8=new Uint8Array(raw);               // (unpacked already: read in a worker)
    else { const bin=atob(raw); u8=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) u8[i]=bin.charCodeAt(i); }
    const f=new Float32Array(u8.buffer);
    LAYOUTS[city]=T.inst?{...T, inst:f}:{...T, b64:undefined, boxes:f}; }
  catch(e){ reportErr(`cities/${file}.js`,e); LAYOUTS[city]=null; }
  return LAYOUTS[city]; }
// 3D value noise, so detail added on top of the map is fixed to the planet (the same wherever a patch of
// ground is built from)
function vnoise3(x,y,z){ const xi=Math.floor(x), yi=Math.floor(y), zi=Math.floor(z), s=t=>t*t*(3-2*t), u=s(x-xi), v=s(y-yi), w=s(z-zi);
  const h=(a,b,c)=>hash(a+Math.imul(c|0,1013),b-Math.imul(c|0,7919));
  const l=(a,b,t)=>a+(b-a)*t, f=k=>l(l(h(xi,yi,zi+k),h(xi+1,yi,zi+k),u),l(h(xi,yi+1,zi+k),h(xi+1,yi+1,zi+k),u),v);
  return l(f(0),f(1),w); }
function fbm3(x,y,z,oct=5){ let s=0,a=0.5,f=1; for(let i=0;i<oct;i++){ s+=a*vnoise3(x*f,y*f,z*f); f*=2.03; a*=0.5; } return s; }

// ------------------------------------------------------------------ lit windows and street lamps
// litWindows(material, {floor, col, lit, glass}): the material's emissive light (its colour times
// emissiveIntensity, which the city turns up after dark) shows only in windows: floors 'floor' metres apart,
// panes 'col' metres wide, on walls (not roofs), from the second floor up. Each building has its own way of
// being lit, picked from where it stands: an office lit a block of windows at a time, a building lit whole
// floor by floor, or scattered flats; and its own light (warm, neutral or cool white). 'lit' is how much of
// a typical building is on. Once windows are smaller than a pixel they turn into their average glow, so a
// lit city doesn't shimmer from afar. For the game's models, which are z-up and placed by instancing; set
// the material's emissive colour to white.
const WIN_VERT=`
        { vec3 wsc=vec3(1.0); vWinSeed=0.37;
          #ifdef USE_INSTANCING
            wsc=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
            vec3 it=instanceMatrix[3].xyz; vWinSeed=fract(sin(dot(floor(it*0.5),vec3(0.0123,0.0457,0.0789)))*43758.5453);
          #endif
          vec3 wp=transformed*wsc; vec3 on=normalize(objectNormal+1e-6);
          vec2 t=normalize(vec2(-on.y,on.x)+1e-6);
          vWin=vec3(dot(wp.xy,t), wp.z, abs(on.z)); vWinXY=wp.xy; }`;
function shaderHook(m,key,vert,frag){
  const prev=m.onBeforeCompile, prevKey=m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey=()=>prevKey()+"|"+key;
  m.onBeforeCompile=(sh,r)=>{ prev.call(m,sh,r);
    const dec="\nvarying vec3 vWin; varying vec2 vWinXY; varying float vWinSeed;";
    sh.vertexShader=sh.vertexShader.replace("#include <common>","#include <common>"+dec).replace("#include <begin_vertex>","#include <begin_vertex>"+vert);
    sh.fragmentShader=sh.fragmentShader.replace("#include <common>","#include <common>"+dec+"\nfloat wHash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }")
      .replace("#include <emissivemap_fragment>","#include <emissivemap_fragment>\n"+frag); };
  m.needsUpdate=true; return m; }
function litWindows(m,{floor=4.2,col=3.4,lit=0.3,glass=false}={}){
  const f=v=>(+v).toFixed(3);
  return shaderHook(m,`win${f(floor)},${f(col)},${f(lit)},${glass}`,WIN_VERT,`
        { vec2 q=vWin.xy/vec2(${f(col)},${f(floor)}), id=floor(q), w=fract(q);
          float sd=vWinSeed*311.0, style=fract(vWinSeed*13.7), tone=fract(vWinSeed*5.31);
          // the building's way of being lit: blocks of windows (offices), whole floors, or single windows (flats)
          vec2 gs=${glass?"vec2(3.0,2.0)":"style<0.45?vec2(4.0,3.0):style<0.75?vec2(64.0,1.0):vec2(1.0,1.0)"};
          vec2 gq=q/gs, gid=floor(gq);
          float hg=wHash(gid+vec2(sd,sd*0.57)), h=wHash(id+vec2(sd*1.31,sd*0.71));
          float busy=${f(lit)}*(0.2+1.6*vWinSeed*vWinSeed);                     // a few busy buildings, many quiet ones
          float onG=step(1.0-busy,hg);
          float onW=onG*step(0.12,h)+(1.0-onG)*step(0.965,h);                   // most of a lit group; a few strays elsewhere
          float pane=${glass?"step(0.06,w.x)*step(w.x,0.94)*step(0.12,w.y)*step(w.y,0.92)":"step(0.16,w.x)*step(w.x,0.84)*step(0.24,w.y)*step(w.y,0.84)"};
          float fill=${glass?"0.79":"0.46"};
          float pxW=length(fwidth(q)), pxG=length(fwidth(gq));
          float near=onW*pane, mid=(onG*0.88+(1.0-onG)*0.035)*fill, far=(busy*0.88+(1.0-busy)*0.035)*fill*0.28;
          far*=1.0+2.2*smoothstep(2.0,7.0,pxG);                                   // tens of km out: glow again
          float lvl=mix(mix(near,mid,smoothstep(0.5,1.1,pxW)),far,smoothstep(0.55,1.2,max(pxG,pxW*0.25)));
          lvl*=(1.0-smoothstep(0.35,0.6,vWin.z))*step(5.5,vWin.y);              // walls only, from the second floor
          vec3 wc=tone<0.55?vec3(1.0,0.73,0.45):tone<0.86?vec3(1.0,0.88,0.72):vec3(0.80,0.88,1.0);   // the building's own light
          totalEmissiveRadiance*=lvl*wc*(0.75+0.5*h); }`); }
// litLamps(material, {spacing, warm}): street lamps on whatever faces up (plates, decks, pads): a lamp in
// most cells of a 'spacing' metre grid, each a bright point with a pool of light round it on the ground.
function litLamps(m,{spacing=34,warm=true,pool=0.35}={}){
  const f=v=>(+v).toFixed(3);
  return shaderHook(m,`lamp${f(spacing)},${warm},${f(pool)}`,WIN_VERT,`
        { vec2 q=vWinXY/${f(spacing)}, id=floor(q), w=fract(q);
          float h=wHash(id+vWinSeed*91.0), on=step(0.3,h);
          vec2 o=vec2(wHash(id+1.7),wHash(id+3.1))*0.5+0.25; float d=length(w-o)*${f(spacing)};
          float pix=length(fwidth(q));
          float near=on*(smoothstep(1.6,0.0,d)*1.4+exp(-d*d/${f(spacing*spacing*0.04)})*${f(pool)});
          float avg=0.7*${f(pool)}*0.13;
          float lvl=mix(near,avg,smoothstep(0.35,0.8,pix))*smoothstep(0.75,0.9,vWin.z);
          vec3 lc=${warm?"vec3(1.0,0.68,0.36)":"vec3(0.92,0.95,1.0)"};
          totalEmissiveRadiance*=lvl*lc; }`); }

// litCity(material, {lit, spacing}): for models coloured from the game's materials (build_city.py), whose
// triangles carry a 'lite' attribute saying what each one is: 1 a window (the game's own window faces: lit
// floor by floor, block by block or flat by flat, as litWindows), 2 a light strip or lit sign (glows its own
// colour), 3 glass (a faint glow from inside), 5 the top of a plate, deck or pad (street lamps, as litLamps);
// anything else stays dark. The material's emissive colour should be white; the city scales
// emissiveIntensity with the night.
function litCity(m,{lit=0.3,spacing=36}={}){
  const f=v=>(+v).toFixed(3);
  const prev=m.onBeforeCompile, prevKey=m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey=()=>prevKey()+`|city${f(lit)},${f(spacing)}`;
  m.onBeforeCompile=(sh,r)=>{ prev.call(m,sh,r);
    const dec="\nvarying vec3 vWin; varying vec2 vWinXY; varying float vWinSeed; varying float vLite;";
    sh.vertexShader=sh.vertexShader.replace("#include <common>","#include <common>"+dec+"\nattribute float lite;")
      .replace("#include <begin_vertex>","#include <begin_vertex>"+WIN_VERT+"\nvLite=lite;");
    sh.fragmentShader=sh.fragmentShader.replace("#include <common>","#include <common>"+dec+"\nfloat wHash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }")
      .replace("#include <emissivemap_fragment>",`#include <emissivemap_fragment>
        { float L=floor(vLite+0.5); vec3 em=vec3(0.0);
          if(L==1.0){                                                        // a window face
            vec2 q=vWin.xy/vec2(3.4,4.2), id=floor(q), w=fract(q);
            float sd=vWinSeed*311.0, style=fract(vWinSeed*13.7), tone=fract(vWinSeed*5.31);
            vec2 gs=style<0.45?vec2(4.0,3.0):style<0.75?vec2(64.0,1.0):vec2(1.0,1.0), gq=q/gs, gid=floor(gq);
            float hg=wHash(gid+vec2(sd,sd*0.57)), h=wHash(id+vec2(sd*1.31,sd*0.71));
            float busy=${f(lit)}*(0.2+1.6*vWinSeed*vWinSeed), onG=step(1.0-busy,hg);
            float onW=onG*step(0.12,h)+(1.0-onG)*step(0.965,h);
            float pane=step(0.08,w.x)*step(w.x,0.92)*step(0.14,w.y)*step(w.y,0.9), fill=0.7;
            float pxW=length(fwidth(q)), pxG=length(fwidth(gq));
            float near=onW*pane, mid=(onG*0.88+(1.0-onG)*0.035)*fill, far=(busy*0.88+(1.0-busy)*0.035)*fill*0.3;
            far*=1.0+2.2*smoothstep(2.0,7.0,pxG);
            float lvl=mix(mix(near,mid,smoothstep(0.5,1.1,pxW)),far,smoothstep(0.55,1.2,max(pxG,pxW*0.25)));
            vec3 wc=tone<0.55?vec3(1.0,0.73,0.45):tone<0.86?vec3(1.0,0.88,0.72):vec3(0.80,0.88,1.0);
            em=lvl*wc*(0.75+0.5*h); }
          else if(L==2.0) em=(vColor.rgb*0.7+vec3(0.3))*0.9;                // light strips and signs: their own colour
          else if(L==3.0) em=vec3(1.0,0.86,0.66)*0.07;                      // glass: lit from inside
          else if(L==5.0){                                                  // street lamps on the tops of plates and decks
            vec2 q=vWinXY/${f(spacing)}, id=floor(q), w=fract(q);
            float h=wHash(id+vWinSeed*91.0), on=step(0.3,h);
            vec2 o=vec2(wHash(id+1.7),wHash(id+3.1))*0.5+0.25; float d=length(w-o)*${f(spacing)};
            float pix=length(fwidth(q));
            float near=on*(smoothstep(1.6,0.0,d)*1.4+exp(-d*d/${f(spacing*spacing*0.04)})*0.35);
            em=vec3(1.0,0.68,0.36)*mix(near,0.03,smoothstep(0.35,0.8,pix))*smoothstep(0.75,0.9,vWin.z); }
          totalEmissiveRadiance*=em; }`); };
  m.needsUpdate=true; return m; }

// ------------------------------------------------------------------ the fade every city material takes part in
// Its alpha is multiplied by FADE (0-1, from altitude) and by a circular edge set per city (by default 1
// out to 24 km, 0 by 66 km), so the square of terrain never shows. Materials stay "transparent" so the
// planet beneath shows through while they fade; at full strength they draw opaque as before.
function fadeable(m,FADE,edge,SUNLIT){ if(!m||m.userData.fade) return m; m.userData.fade=true; m.transparent=true; if(m.depthWrite!==false) m.depthWrite=true;
  const prev=m.onBeforeCompile, prevKey=m.customProgramCacheKey.bind(m);      // keep any shader changes the city made (lit windows)
  m.customProgramCacheKey=()=>prevKey()+"|fade"+edge.join(",");
  m.onBeforeCompile=(sh,r)=>{ prev.call(m,sh,r); sh.uniforms.FADE=FADE; sh.uniforms.SUNLIT=SUNLIT||{value:1};
    sh.vertexShader=sh.vertexShader.replace("#include <common>","#include <common>\nvarying float vEdge;")
      .replace("#include <begin_vertex>",`#include <begin_vertex>
        vec3 fp=transformed;
        #ifdef USE_INSTANCING
          fp=(instanceMatrix*vec4(fp,1.0)).xyz;
        #endif
        vEdge=1.0-smoothstep(${edge[0].toFixed(1)},${edge[1].toFixed(1)},length(fp.xz));`);
    // direct sunlight only while the sun is above the city's horizon: on the way down the scene's sun
    // is still part planet-lit, and it was lighting the city's walls from below the ground at night
    sh.fragmentShader=sh.fragmentShader.replace("#include <common>","#include <common>\nvarying float vEdge; uniform float FADE; uniform float SUNLIT;")
      .replace("#include <lights_fragment_end>","#include <lights_fragment_end>\nreflectedLight.directDiffuse*=SUNLIT; reflectedLight.directSpecular*=SUNLIT;")
      .replace("#include <dithering_fragment>","#include <dithering_fragment>\ngl_FragColor.a*=FADE*vEdge;"); };
  m.needsUpdate=true; return m; }

// ------------------------------------------------------------------ shared scene pieces (one set for all cities)
const ambient=scene.children.find(o=>o.isAmbientLight), AMB0=ambient?.intensity??1, SUN0=sun.intensity, SUNCOL0=sun.color.clone();
const hemi=new THREE.HemisphereLight(0xcfe3ff,0x8a99ad,0.6);
const fog=new THREE.Fog(0xc4d4e6,7000,52000);
// The sky: a dome around the camera, drawn first and fading in over the galaxy as you descend. Deeper
// overhead, paler at the horizon, a glow round the sun. Opaque pass with its own blending so everything
// else draws over it.
const dome=new THREE.Mesh(new THREE.SphereGeometry(1,48,24),new THREE.ShaderMaterial({
  uniforms:{A:{value:0},UP:{value:new THREE.Vector3(0,0,1)},SUN:{value:new THREE.Vector3(1,0,0)},ZEN:{value:new THREE.Color()},HOR:{value:new THREE.Color()},SUNK:{value:0},GLOW:{value:new THREE.Color(1,0.86,0.62)}},
  vertexShader:`varying vec3 vD; void main(){ vD=normalize(position); gl_Position=projectionMatrix*viewMatrix*vec4(position*1.0e5+cameraPosition,1.0); }`,
  fragmentShader:`varying vec3 vD; uniform float A, SUNK; uniform vec3 UP, SUN, ZEN, HOR, GLOW;
    void main(){ vec3 d=normalize(vD); float h=dot(d,UP);
      vec3 c=mix(HOR,ZEN,pow(clamp(h,0.0,1.0),0.55));
      float s=max(dot(d,normalize(SUN)),0.0); c+=GLOW*(pow(s,12.0)*0.25+pow(s,300.0)*0.6)*SUNK;
      gl_FragColor=vec4(c,A); }`,
  side:THREE.BackSide, depthTest:false, depthWrite:false, transparent:false,
  blending:THREE.CustomBlending, blendSrc:THREE.SrcAlphaFactor, blendDst:THREE.OneMinusSrcAlphaFactor}));
dome.renderOrder=-1000; dome.frustumCulled=false; dome.visible=false; scene.add(dome);
// The stars dim as the sky brightens (the map's starfield shader gets one extra uniform, once).
const STARK={value:1};
// (only the map's own shader materials: a planet without a custom look has a plain haze shell, no uniforms to add)
function patchShader(m,uniforms,find,repl){ if(!m||m.userData.c3d) return m?.userData.c3d; if(!m.uniforms||typeof m.fragmentShader!=="string") return null;
  Object.assign(m.uniforms,uniforms);
  const f=Object.entries(uniforms).filter(([,u])=>typeof u.value==="number").map(([k])=>k), v=Object.entries(uniforms).filter(([,u])=>u.value?.isVector3).map(([k])=>k);
  m.fragmentShader=m.fragmentShader.replace(/void main\(\)\{/,`${f.length?`uniform float ${f.join(",")};`:""}${v.length?` uniform vec3 ${v.join(",")};`:""}\nvoid main(){`).replace(find,repl);
  m.userData.c3d=uniforms; m.needsUpdate=true; return uniforms; }
if(typeof starfield!=="undefined") patchShader(starfield.material,{STARK},"gl_FragColor=vec4(vC*(core+halo),1.0);","gl_FragColor=vec4(vC*(core+halo)*STARK,1.0);");
// Each planet's clouds thin out over the city as you come down (they'd cover it from above) and its
// atmosphere glow fades as you pass into it. Its own uniforms, so cities on different worlds don't mix.
function planetFx(o){ if(!o) return null; if(o.userData_c3d) return o.userData_c3d;
  const fx={CLOUDK:{value:0},CITYP:{value:new THREE.Vector3(0,0,1)},ATMOK:{value:1}};
  if(o.clouds) patchShader(o.clouds.material,{CLOUDK:fx.CLOUDK,CITYP:fx.CITYP},/gl_FragColor=vec4\(([^;]*),d\*0\.92\*mix\(0\.35,1\.0,day\)\);/,
    (m0,rgb)=>`gl_FragColor=vec4(${rgb},d*0.92*mix(0.35,1.0,day)*(1.0-CLOUDK*(1.0-smoothstep(0.045,0.09,distance(vP,CITYP)))));`);
  if(o.atmo?.material?.uniforms) patchShader(o.atmo.material,{ATMOK:fx.ATMOK},"gl_FragColor=vec4(pow(ATMO,vec3(2.2))*a*lit*0.9*K,1.0);","gl_FragColor=vec4(pow(ATMO,vec3(2.2))*a*lit*0.9*K*ATMOK,1.0);");
  else if(o.atmo?.material&&"opacity" in o.atmo.material) fx.plainAtmo={m:o.atmo.material, base:o.atmo.material.opacity};   // faded by hand
  // A rock (Delamar) is one plain mesh: while you're down at a city on it, it gets a hole round the city, as
  // the game cuts its own terrain away round Levski. The city's own ground and rock take over there.
  if(o.b?.kind==="asteroid"&&o.mesh?.material&&!o.mesh.material.userData.hole){ const m=o.mesh.material; fx.HOLE={value:0};
    m.userData.hole=true; const prev=m.onBeforeCompile;
    m.onBeforeCompile=(sh,r)=>{ prev?.call(m,sh,r); sh.uniforms.CITYP=fx.CITYP; sh.uniforms.HOLE=fx.HOLE;
      sh.vertexShader=sh.vertexShader.replace("#include <common>","#include <common>\nvarying vec3 vHoleDir;").replace("#include <begin_vertex>","#include <begin_vertex>\nvHoleDir=normalize(position);");
      sh.fragmentShader=sh.fragmentShader.replace("#include <common>","#include <common>\nvarying vec3 vHoleDir; uniform vec3 CITYP; uniform float HOLE;")
        .replace("void main() {","void main() {\n  if(HOLE>0.0&&distance(vHoleDir,CITYP)<HOLE) discard;"); };
    m.customProgramCacheKey=()=>"c3dhole"; m.needsUpdate=true; }
  o.userData_c3d=fx; return fx; }
// Precipitation round the camera: soft round particles kept 40-300 m away (closer ones drew as big
// squares). Each city's weather sets colour, size and how they fall: snow, rain, dust...
const PRECIP_N=5000, pg=new THREE.BufferGeometry(), pp=new Float32Array(PRECIP_N*3);
for(let i=0;i<PRECIP_N;i++){ const a=Math.random()*Math.PI*2, r=40+Math.random()*260; pp[i*3]=Math.cos(a)*r; pp[i*3+1]=(Math.random()-0.5)*600; pp[i*3+2]=Math.sin(a)*r; }
pg.setAttribute("position",new THREE.BufferAttribute(pp,3));
const dot=(()=>{ const c=document.createElement("canvas"); c.width=c.height=32; const g=c.getContext("2d"), gr=g.createRadialGradient(16,16,0,16,16,16);
  gr.addColorStop(0,"rgba(255,255,255,1)"); gr.addColorStop(0.5,"rgba(255,255,255,.6)"); gr.addColorStop(1,"rgba(255,255,255,0)"); g.fillStyle=gr; g.fillRect(0,0,32,32); return new THREE.CanvasTexture(c); })();
const precip=new THREE.Points(pg,new THREE.PointsMaterial({color:0xffffff,map:dot,size:1.2,transparent:true,opacity:0.9,depthWrite:false,fog:false}));
precip.visible=false; precip.frustumCulled=false; scene.add(precip);
renderer.shadowMap.enabled=true; renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate=false;            // redrawn only when something it shows moved (see update)
let shadowKey="", shadowAt=0;
// How many close-up triangles the cities may draw: set by the frame rate while you're at a city. It starts
// modest and grows while frames come quickly, and shrinks when they don't, so a dense city (Area 18's
// towers) can't ask more of the graphics card than it has. Each change bumps the version, which makes the
// cities pick their close-ups again.
// Steady, not see-sawing: it comes down quickly when frames are slow, but only goes back up after a long
// run of quick frames and never soon after coming down (each change re-picks and re-sends the close-ups).
const nearBudget={tris:5e6, min:1.5e6, max:14e6, ver:0, ema:16, at:0, down:0, last:0};
window.qNearBudget=()=>nearBudget;
// What the cities have been doing, for the demo's timing log (demo_perf.log)
const cityStats={shadowDraws:0, lodPicks:0, lodUploads:0, building:""};
window.qCityStats=()=>cityStats;
function budgetFrame(now){ const dt=now-(nearBudget.last||now); nearBudget.last=now;
  if(!(dt>0&&dt<250)) return;                                     // (a hidden window, or the first frame)
  const B=nearBudget; B.ema+=(dt-B.ema)*0.06;
  if(B.ema>26&&B.tris>B.min&&now-B.at>2000){ B.tris=Math.max(B.min,B.tris*0.7); B.ver++; B.at=B.down=now; }     // under ~38 fps
  else if(B.ema<13&&B.tris<B.max&&now-B.at>4000&&now-B.down>10000){ B.tris=Math.min(B.max,B.tris*1.15); B.ver++; B.at=now; } }   // ~75 fps and up
window.qShadowStale=()=>{ shadowKey=""; };       // something that casts shadows changed (a close-up swapped in)

// ------------------------------------------------------------------ sending models to the graphics card a few at a time
// A model's geometry goes to the graphics card the first time it's drawn. For a city (tens of millions of
// triangles) or a big station that was one frame of a quarter to half a second, right as it came into view on
// the way down. Instead, anything built is queued here and sent over a few meshes a frame, just before the map
// draws its frame: each batch goes through the renderer on a layer of its own (with the scene's lights, so its
// shaders are the ones already compiled), clipped to a single pixel, which the frame drawn straight after
// covers. Nothing changes in what's drawn or how: the same models, on the card sooner. (Used for cities and
// their close-ups here, and by stations3d.js and city3d-NewBabbage.js through window.qUploadSoon.)
const UP_LAYER=31, UP_VERTS=1.2e6, UP_MAX=10, upQueue=[], upSent=new WeakSet(), upVec=new THREE.Vector4();
let upCam=null, upLights=[], upLightsAt=-1e9;
// city: lit as at a city (its hemisphere light, haze as set), for a city's models; off for a station
function uploadSoon(root,{city=true,onDone=null}={}){ if(root) upQueue.push({root,city,onDone,list:null}); }
window.qUploadSoon=uploadSoon;
// already on the card (drawn whole behind the demo's title card): not stepped through again
const uploadDone=root=>{ root?.traverse(o=>{ if(o.geometry) upSent.add(o.geometry); }); };
window.qUploadDone=uploadDone;
const inScene=o=>{ let t=o; while(t.parent) t=t.parent; return t===scene; };
function uploadDrain(){
  if(!upQueue.length) return;
  const job=upQueue[0];
  if(!job.list){ job.list=[];
    if(inScene(job.root)) job.root.traverse(o=>{ if((o.isMesh||o.isPoints||o.isLine)&&o.geometry&&!upSent.has(o.geometry)) job.list.push(o); }); }
  const batch=[]; let verts=0;
  while(job.list.length&&batch.length<UP_MAX&&verts<UP_VERTS){ const o=job.list.shift();
    if(!o.geometry||upSent.has(o.geometry)||!inScene(o)) continue;          // (put away meanwhile: not sent)
    batch.push(o); verts+=o.geometry.attributes?.position?.count||0; }
  if(!batch.length){ upQueue.shift(); try{ job.onDone?.(); }catch(_){} return; }
  const now=performance.now();
  if(now-upLightsAt>2000){ upLightsAt=now; upLights=[]; scene.traverse(o=>{ if(o.isLight) upLights.push(o); }); }
  if(!upCam) upCam=new THREE.PerspectiveCamera();
  upCam.copy(camera); upCam.layers.set(UP_LAYER);
  const addHemi=job.city&&!hemi.parent, fog0=scene.fog, shown=[], culled=[], lit=upLights.slice();
  const SM=renderer.shadowMap, smU=SM.needsUpdate, rt=renderer.getRenderTarget(), sct=renderer.getScissorTest(); renderer.getScissor(upVec);
  try{
    if(addHemi){ scene.add(hemi); lit.push(hemi); }
    if(job.city) scene.fog=opt.haze?fog:null;
    for(const L of lit) L.layers.enable(UP_LAYER);
    for(const o of batch){ o.layers.enable(UP_LAYER); if(o.frustumCulled){ o.frustumCulled=false; culled.push(o); }
      for(let q=o; q; q=q.parent) if(!q.visible){ q.visible=true; shown.push(q); } }
    SM.needsUpdate=false;                      // (the shadow map isn't redrawn by this: it would hold only this batch)
    renderer.setRenderTarget(null); renderer.setScissor(0,0,1,1); renderer.setScissorTest(true);
    const mwa=scene.matrixWorldAutoUpdate; scene.matrixWorldAutoUpdate=false;
    for(const o of batch) o.updateMatrixWorld(false);
    try{ renderer.render(scene,upCam); } finally{ scene.matrixWorldAutoUpdate=mwa; }
  }catch(e){ console.warn("city3d: sending models to the graphics card",e); }
  finally{
    renderer.setScissor(upVec); renderer.setScissorTest(sct); renderer.setRenderTarget(rt); SM.needsUpdate=smU;
    for(const q of shown) q.visible=false; for(const o of culled) o.frustumCulled=true;
    for(const o of batch){ o.layers.disable(UP_LAYER); upSent.add(o.geometry); }
    for(const L of lit) L.layers.disable(UP_LAYER);
    if(addHemi) scene.remove(hemi); scene.fog=fog0; }
  cityStats.uploads=(cityStats.uploads||0)+batch.length;
}

// ------------------------------------------------------------------ building models' geometry off the map's thread
// Turning a model into something the graphics card can draw (every triangle written out with its colour, and the
// shading worked out smooth across gentle bends but sharp at real edges) is most of the work of building a city:
// about 1.4 s for New Babbage's 701 models and 3 s more for its 562 close-ups. Done on the map's own thread, a
// slice at a time, that was seconds of the map sharing every frame with it, and a city that took 3 to 6 s to
// appear. Here a couple of workers (two at most, so the map, the graphics process and the game keep their share of
// the processor) do it in parallel and hand the finished
// arrays over without copying; the map's thread only wraps them up. The same code as the cities' own makeGeo
// (both versions: the shared one, and New Babbage's with its snow and sky-blue glass), so the models come out
// exactly as before. If workers aren't available the cities build them themselves, as they did.
const GEO_WORKER=`
const LIN=k=>{ const c=k/255; return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4; };
const toU8=s=>{ if(s instanceof ArrayBuffer) return new Uint8Array(s); const b=atob(s), u=new Uint8Array(b.length); for(let i=0;i<b.length;i++) u[i]=b.charCodeAt(i); return u; };
// the shared cities' shading (city3d-core.js, gameLayout's crease)
const crease=(pos,nt,keys,cosMax=0.766)=>{ const fn=new Float32Array(nt*3), out=new Float32Array(nt*9);
  for(let t=0;t<nt;t++){ const o=t*9, ux=pos[o+3]-pos[o], uy=pos[o+4]-pos[o+1], uz=pos[o+5]-pos[o+2], vx=pos[o+6]-pos[o], vy=pos[o+7]-pos[o+1], vz=pos[o+8]-pos[o+2];
    const x=uy*vz-uz*vy, y=uz*vx-ux*vz, z=ux*vy-uy*vx, l=Math.hypot(x,y,z)||1; fn[t*3]=x/l; fn[t*3+1]=y/l; fn[t*3+2]=z/l; }
  const at=new Map(); for(let v=0;v<nt*3;v++){ let L=at.get(keys[v]); if(!L) at.set(keys[v],L=[]); L.push(v); }
  for(const L of at.values()) for(const v of L){ const t=(v/3)|0; let x=0,y=0,z=0;
    for(const w of L){ const u=(w/3)|0; if(fn[t*3]*fn[u*3]+fn[t*3+1]*fn[u*3+1]+fn[t*3+2]*fn[u*3+2]>=cosMax){ x+=fn[u*3]; y+=fn[u*3+1]; z+=fn[u*3+2]; } }
    const l=Math.hypot(x,y,z)||1; out[v*3]=x/l; out[v*3+1]=y/l; out[v*3+2]=z/l; }
  return out; };
// New Babbage's shading (city3d-NewBabbage.js, creaseNormals)
function creaseNormals(pos,nt,keys,cosMax=0.766){
  const fn=new Float32Array(nt*3), fu=new Float32Array(nt*3);
  for(let t=0;t<nt;t++){ const o=t*9;
    const ux=pos[o+3]-pos[o], uy=pos[o+4]-pos[o+1], uz=pos[o+5]-pos[o+2], vx=pos[o+6]-pos[o], vy=pos[o+7]-pos[o+1], vz=pos[o+8]-pos[o+2];
    const x=uy*vz-uz*vy, y=uz*vx-ux*vz, z=ux*vy-uy*vx, l=Math.hypot(x,y,z)||1;
    fn[t*3]=x; fn[t*3+1]=y; fn[t*3+2]=z; fu[t*3]=x/l; fu[t*3+1]=y/l; fu[t*3+2]=z/l; }
  const at=new Map();
  for(let v=0;v<nt*3;v++){ const k=keys[v]; let L=at.get(k); if(!L) at.set(k,L=[]); L.push(v); }
  const out=new Float32Array(nt*9);
  for(const L of at.values()) for(const v of L){ const t=(v/3)|0; let x=0,y=0,z=0;
    for(const w of L){ const s=(w/3)|0; if(fu[s*3]*fu[t*3]+fu[s*3+1]*fu[t*3+1]+fu[s*3+2]*fu[t*3+2]>=cosMax){ x+=fn[s*3]; y+=fn[s*3+1]; z+=fn[s*3+2]; } }
    const l=Math.hypot(x,y,z)||1; out[v*3]=x/l; out[v*3+1]=y/l; out[v*3+2]=z/l; }
  return out; }
function build(d){
  const q=new Int16Array(toU8(d.v).buffer), iu=toU8(d.i), idx=d.i32?new Uint32Array(iu.buffer):new Uint16Array(iu.buffer);
  const b=d.box, nb=d.mode==="nb", nt=Math.floor(idx.length/3), pos=new Float32Array(nt*9), col=new Float32Array(nt*9), kc=d.kc;
  const P=k=>[b.c[0]+q[k*3]/32767*b.h[0], b.c[1]+q[k*3+1]/32767*b.h[1], b.c[2]+q[k*3+2]/32767*b.h[2]];
  const runs=d.parts||null, lite=runs?new Float32Array(nt*3):null, lampTop=d.lampTop, keys=new Float64Array(nt*3);
  for(let v=0;v<nt*3;v++){ const w=idx[v]; keys[v]=(q[w*3]+32768)*4294967296+(q[w*3+1]+32768)*65536+(q[w*3+2]+32768); }
  let ri=0;
  for(let t=0;t<nt;t++){ const A=P(idx[t*3]), B_=P(idx[t*3+1]), C_=P(idx[t*3+2]);
    const ux=B_[0]-A[0], uy=B_[1]-A[1], uz=B_[2]-A[2], vx=C_[0]-A[0], vy=C_[1]-A[1], vz=C_[2]-A[2];
    const nx=uy*vz-uz*vy, ny=uz*vx-ux*vz, nz=ux*vy-uy*vx, up=Math.abs(nz/(Math.hypot(nx,ny,nz)||1))>0.8;
    let c, L=0;
    if(nb){
      if(runs){ while(ri<runs.length-1&&t>=runs[ri][0]+runs[ri][1]) ri++;
        const r=runs[ri], look=r[5]; c=look===3?d.glass:[LIN(r[2]),LIN(r[3]),LIN(r[4])];
        L=look===1||look===2||look===3?look:0;
        if(up&&look===0){ c=d.snow; if(lampTop) L=5; } }
      else c=d.kind!==5&&up?d.snow:kc; }
    else {
      if(runs){ while(ri<runs.length-1&&t>=runs[ri][0]+runs[ri][1]) ri++;
        const r=runs[ri], look=r[5]; c=look===3?d.glass:look===4&&d.roofs?d.roofs:[LIN(r[2]),LIN(r[3]),LIN(r[4])];
        L=look===1||look===2||look===3?look:0; if(up&&look===0&&lampTop) L=5;
        if(up&&look===2){ c=d.road; L=5; } }
      else c=d.roofs&&d.kind!==5&&up?d.roofs:kc; }
    for(let k=0;k<3;k++){ const v=[A,B_,C_][k]; pos.set(v,t*9+k*3); col.set(c,t*9+k*3); if(lite) lite[t*3+k]=L; } }
  const normal=nb?creaseNormals(pos,nt,keys):crease(pos,nt,keys);
  return {pos,col,lite,normal,idx,nsrc:q.length/3}; }
// Corners that are exactly alike (position, colour, shading and light flag, bit for bit: about 60% of them in
// New Babbage) stored once and shared through an index, as the game's own models are; then colour and shading
// kept as 16-bit fractions (65,535 steps, finer than any screen shows) and the light flag (0-5) as a byte. The
// same triangles, with the same look, in about a third of the memory, here and on the graphics card.
function share(r){ const n=r.pos.length/3, idx=r.idx, ns=r.nsrc;
  // corners can only be alike when they're the same corner of the model (the same stored vertex): grouped by
  // that, each is compared with the few others there, not with every corner of the model
  const start=new Uint32Array(ns+1); for(let v=0;v<n;v++) start[idx[v]+1]++; for(let k=0;k<ns;k++) start[k+1]+=start[k];
  const at=start.slice(0,ns), order=new Uint32Array(n); for(let v=0;v<n;v++) order[at[idx[v]]++]=v;
  const C=new Uint32Array(r.col.buffer), N=new Uint32Array(r.normal.buffer), Lt=r.lite;          // (colour and shading compared bit for bit)
  const first=new Uint32Array(n), remap=new Uint32Array(n); let u=0;
  for(let g=0;g<ns;g++){ const u0=u;
    for(let p=start[g];p<start[g+1];p++){ const v=order[p], v3=v*3; let hit=-1;
      for(let j=u0;j<u;j++){ const f3=first[j]*3;
        if(C[f3]===C[v3]&&C[f3+1]===C[v3+1]&&C[f3+2]===C[v3+2]&&N[f3]===N[v3]&&N[f3+1]===N[v3+1]&&N[f3+2]===N[v3+2]&&(!Lt||Lt[first[j]]===Lt[v])){ hit=j; break; } }
      if(hit<0){ first[u]=v; remap[v]=u++; } else remap[v]=hit; } }
  const pos=new Float32Array(u*3), col=new Uint16Array(u*3), normal=new Int16Array(u*3), lite=Lt?new Uint8Array(u):null;
  const RP=r.pos, RC=r.col, RN=r.normal;
  for(let j=0;j<u;j++){ const v3=first[j]*3, j3=j*3;
    for(let k=0;k<3;k++){ pos[j3+k]=RP[v3+k];
      let c=RC[v3+k]; c=c<0?0:c>1?1:c; col[j3+k]=(c*65535+0.5)|0;
      let w=RN[v3+k]; w=w<-1?-1:w>1?1:w; normal[j3+k]=Math.round(w*32767); }
    if(lite) lite[j]=Lt[first[j]]; }
  const index=u<65536?new Uint16Array(remap.subarray(0,n)):remap;
  return {pos,col,lite,normal,index}; }
onmessage=e=>{ const {id,d}=e.data;
  try{ const r=share(build(d)), tr=[r.pos.buffer,r.col.buffer,r.normal.buffer,r.index.buffer]; if(r.lite) tr.push(r.lite.buffer); postMessage({id,ok:true,...r},tr); }
  catch(err){ postMessage({id,ok:false,error:String(err&&err.message||err)}); } };`;
let geoPool=null, geoSeq=0;
const geoWait=new Map();
function geoWorkers(){
  if(geoPool!==null) return geoPool;
  try{ if(typeof Worker==="undefined") return geoPool=false;
    const url=URL.createObjectURL(new Blob([GEO_WORKER],{type:"text/javascript"})), n=Math.max(1,Math.min(2,(navigator.hardwareConcurrency||4)-2));
    geoPool=[];
    for(let i=0;i<n;i++){ const w=new Worker(url); w.busy=0;
      w.onmessage=e=>{ const r=e.data, p=geoWait.get(r.id); if(!p) return; geoWait.delete(r.id); w.busy--; r.ok?p.res(r):p.rej(new Error(r.error)); };
      // a worker that fails: what it had to do is given back (the city builds those itself), and it's not used again
      w.onerror=ev=>{ try{ ev.preventDefault(); }catch(_){} geoPool=geoPool&&geoPool.filter(x=>x!==w);
        for(const [id,p] of geoWait) if(p.w===w){ geoWait.delete(id); p.rej(new Error("geometry worker failed")); } };
      geoPool.push(w); } }
  catch(e){ console.warn("city3d: no geometry workers",e); geoPool=false; }
  return geoPool; }
// d: a model ({v, i, i32, parts, kind}) with its box and how it's coloured ({mode, kc, glass, road|snow, roofs, lampTop})
// -> Promise of {pos, col, lite, normal}, or null when there are no workers (the caller builds it itself)
function geoBuild(d){ const P=geoWorkers(); if(!P||!P.length) return null;
  const w=P.reduce((a,b)=>a.busy<=b.busy?a:b); w.busy++; const id=++geoSeq;
  // (the packed data is copied, not handed over: the city file keeps its own for a rebuild)
  const v=d.v instanceof ArrayBuffer?d.v.slice(0):d.v, i=d.i instanceof ArrayBuffer?d.i.slice(0):d.i, tr=[v,i].filter(x=>x instanceof ArrayBuffer);
  return new Promise((res,rej)=>{ geoWait.set(id,{res,rej,w}); try{ w.postMessage({id,d:{...d,v,i}},tr); }catch(e){ geoWait.delete(id); w.busy--; rej(e); } }); }
function geoFrom(r){ const g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.BufferAttribute(r.pos,3));
  g.setAttribute("color",new THREE.BufferAttribute(r.col,3,true));                     // 16-bit fractions, read as 0..1
  if(r.lite) g.setAttribute("lite",new THREE.BufferAttribute(r.lite,1));               // a byte, read as the number it is
  g.setAttribute("normal",new THREE.BufferAttribute(r.normal,3,true));                 // 16-bit fractions, read as -1..1
  if(r.index) g.setIndex(new THREE.BufferAttribute(r.index,1));
  return gpuOnly(g); }
// Once a model's arrays are on the graphics card, the page lets go of its own copy (it was kept for the whole
// session, as much again as the card holds). Nothing reads them back: these models are only ever drawn.
// (Counts stay: the close-up budget reads how many triangles a model has.)
const dropArray=function(){ this.array=null; };
// Its bounds are worked out first, while the positions are still here: three.js asks for them when it sorts what
// to draw (an instanced model's bounds are its copies' bounds, made from the model's), and working them out later
// read the released positions (a crash on every frame).
function gpuOnly(g){ g.computeBoundingBox(); g.computeBoundingSphere();
  for(const a of Object.values(g.attributes)) a.onUpload(dropArray); g.index?.onUpload(dropArray); return g; }
// a model's geometry from the workers, or made here (sync) when they can't
let geoWarned=false;
async function geoOff(d,here){ try{ const p=geoBuild(d); if(p) return geoFrom(await p); }
  catch(e){ if(!geoWarned){ geoWarned=true; console.warn("city3d: a geometry worker failed; its models are built on the map's thread instead",e); } }
  return here(); }
window.qGeoOff=geoOff;
sun.shadow.mapSize.set(2048,2048); sun.shadow.bias=-0.0006; sun.shadow.normalBias=1.5; sun.shadow.camera.near=100; sun.shadow.camera.far=70000;
// Weather (snow, rain, dust) and haze start off: Settings > Map look can turn either on as the default.
// The 3D city panel's switches change them for now; the Settings switches change them and save the default.
const wxPref=k=>{ try{ return localStorage.getItem(`q-wx-${k}`)==="1"; }catch{ return false; } };
const opt={precip:wxPref("precip"),haze:wxPref("haze")};
window.qCityWeather=(k,on)=>{ if(!(k in opt)) return; opt[k]=!!on; const b=document.getElementById(`c3d-${k}`); if(b) b.checked=opt[k]; };
const reduceMotion=()=>matchMedia("(prefers-reduced-motion: reduce)").matches;

// Defaults a city can override in its define({...}).
// ------------------------------------------------------------------ a city drawn from the game's own layout
// gameLights(layout, {curve, inner, lift, R0}): the game's own light fixtures (the city file's 'lights', from
// build_city.py: each Light entity the game places, with its colour, intensity and reach) as a point of light
// at each, in its own colour, brighter for stronger, farther-reaching lights: the spaceports' red beacons, the
// white runs along their decks, the cyan trim. Added to 'inner', hidden until night (set .material.opacity
// and .visible from the night, see gameLayout's onNight). Shared by gameLayout and New Babbage's own build.
// -> the Points, or null when the layout has no lights
function gameLights(LAY,{curve,inner,lift=0,R0}){ if(!LAY?.lights) return null;
  const raw=LAY.lights, u8=raw instanceof ArrayBuffer?new Uint8Array(raw):Uint8Array.from(atob(raw),c=>c.charCodeAt(0));   // (unpacked already when read in a worker)
  const f=new Float32Array(u8.buffer,0,u8.byteLength>>2), n=Math.floor(f.length/8), pos=new Float32Array(n*3), col=new Float32Array(n*3);
  for(let i=0;i<n;i++){ const o=i*8, x=f[o], z=f[o+2], y=f[o+1]+lift+(x*x+z*z)/(2*R0);
    pos.set(curve(x,y,z),i*3);
    const k=Math.min(1.6,Math.sqrt(Math.max(0,f[o+6])*Math.min(Math.max(f[o+7],1),60))/30);
    col.set([f[o+3]*k,f[o+4]*k,f[o+5]*k],i*3); }
  const g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.BufferAttribute(pos,3)); g.setAttribute("color",new THREE.BufferAttribute(col,3));
  const mat=new THREE.PointsMaterial({size:6,sizeAttenuation:true,map:dot,vertexColors:true,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,opacity:0,fog:false});
  mat.onBeforeCompile=sh=>{ sh.vertexShader=sh.vertexShader.replace("#include <logdepthbuf_vertex>","gl_PointSize=max(gl_PointSize,1.6);\n#include <logdepthbuf_vertex>"); };
  const P=new THREE.Points(g,mat); P.frustumCulled=false; P.visible=false; inner.add(P); return P; }

// gameLayout(ctx, opts): every model in ui/cities/<City>.js (made by tools/build_city.py) placed where the
// game places it, instanced, coloured from the game's materials, with close-up versions (<City>.near.js)
// swapped in near the camera. For the cities after New Babbage (whose own file still draws its layout its
// own way). opts:
//   lightClass(mesh) -> "none"|"tower"|"base"|"plate"|"port"|"dome"|"glass": what a model gives at night
//   lift   metres from the layout's origin to the model's ground zero (layout.a0 - C.alt0)
//   roofs  colour for faces that point up on plain models (snow, dust), or null for their own colour
//   nearFile  the close-up file to load, or null for none
//   landmarks {key: /model name/}: where the first copy of each stands (for camera views)
//   lampTops  which light classes get street lamps on their flat tops (default plate and port)
// The city file's 'lights' (the game's own light fixtures) are drawn as points of light after dark.
// -> {LIT, landmarks, footprint({reach}), update(now), onNight(night), ready}
function gameLayout(ctx,{lightClass,lift=0,roofs=null,nearFile=null,landmarks={},lampTops=/plate|port/}={}){
  const {layout:LAY, F, inner, curve}=ctx, R0=F.B.radius;
  const IN=LAY.inst, NI=IN.length/13;
  const bytes=s=>{ if(s instanceof ArrayBuffer) return new Uint8Array(s);      // (unpacked already: read in a worker, see assets.js)
  const b=atob(s), u=new Uint8Array(b.length); for(let i=0;i<b.length;i++) u[i]=b.charCodeAt(i); return u; };
  const boxOf=m=>({c:m.lo.map((v,i)=>(v+m.hi[i])/2), h:m.lo.map((v,i)=>(m.hi[i]-v)/2)});
  const MB=LAY.meshes.map(boxOf);
  const std=(o={})=>new THREE.MeshStandardMaterial({vertexColors:true,roughness:0.8,metalness:0.15,emissive:0xffffff,emissiveIntensity:0,side:THREE.DoubleSide,shadowSide:THREE.BackSide,...o});
  const LIT={none:std(), glass:std({roughness:0.2,metalness:0.55}), tower:std(), base:std(), plate:std(), port:std(), dome:std({emissive:0xffe2b8}), city:std()};
  litWindows(LIT.tower,{floor:4.2,col:3.4,lit:0.3}); litWindows(LIT.base,{floor:5.0,col:4.0,lit:0.16});
  litWindows(LIT.glass,{floor:4.0,col:2.2,lit:0.5,glass:true});
  litLamps(LIT.plate,{spacing:36,warm:true}); litLamps(LIT.port,{spacing:24,warm:false,pool:0.5});
  litCity(LIT.city,{lit:0.3,spacing:36});
  const LIN=k=>{ const c=k/255; return c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4; };
  const GLASS_C=[0.075,0.095,0.125], ROAD_C=[0.028,0.026,0.024], KC=[[0.5,0.48,0.45],[0.46,0.44,0.42],[0.62,0.6,0.56],[0.5,0.5,0.5],[0.5,0.48,0.45],[0.36,0.42,0.5]];
  // sharp at real edges, smooth across gentle bends (as New Babbage does)
  const crease=(pos,nt,keys,cosMax=0.766)=>{ const fn=new Float32Array(nt*3), out=new Float32Array(nt*9);
    for(let t=0;t<nt;t++){ const o=t*9, ux=pos[o+3]-pos[o], uy=pos[o+4]-pos[o+1], uz=pos[o+5]-pos[o+2], vx=pos[o+6]-pos[o], vy=pos[o+7]-pos[o+1], vz=pos[o+8]-pos[o+2];
      const x=uy*vz-uz*vy, y=uz*vx-ux*vz, z=ux*vy-uy*vx, l=Math.hypot(x,y,z)||1; fn[t*3]=x/l; fn[t*3+1]=y/l; fn[t*3+2]=z/l; }
    const at=new Map(); for(let v=0;v<nt*3;v++){ let L=at.get(keys[v]); if(!L) at.set(keys[v],L=[]); L.push(v); }
    for(const L of at.values()) for(const v of L){ const t=(v/3)|0; let x=0,y=0,z=0;
      for(const w of L){ const u=(w/3)|0; if(fn[t*3]*fn[u*3]+fn[t*3+1]*fn[u*3+1]+fn[t*3+2]*fn[u*3+2]>=cosMax){ x+=fn[u*3]; y+=fn[u*3+1]; z+=fn[u*3+2]; } }
      const l=Math.hypot(x,y,z)||1; out[v*3]=x/l; out[v*3+1]=y/l; out[v*3+2]=z/l; }
    return out; };
  const makeGeo=(m,b)=>{ const q=new Int16Array(bytes(m.v).buffer), iu=bytes(m.i), idx=m.i32?new Uint32Array(iu.buffer):new Uint16Array(iu.buffer);
    const nt=Math.floor(idx.length/3), pos=new Float32Array(nt*9), col=new Float32Array(nt*9), kc=KC[m.kind]||KC[0];
    const P=k=>[b.c[0]+q[k*3]/32767*b.h[0], b.c[1]+q[k*3+1]/32767*b.h[1], b.c[2]+q[k*3+2]/32767*b.h[2]];
    const runs=m.parts||null, lite=runs?new Float32Array(nt*3):null, lampTop=lampTops.test(lightClass(m)), keys=new Float64Array(nt*3);
    for(let v=0;v<nt*3;v++){ const w=idx[v]; keys[v]=(q[w*3]+32768)*4294967296+(q[w*3+1]+32768)*65536+(q[w*3+2]+32768); }
    let ri=0;
    for(let t=0;t<nt;t++){ const A=P(idx[t*3]), B_=P(idx[t*3+1]), C_=P(idx[t*3+2]);
      const ux=B_[0]-A[0], uy=B_[1]-A[1], uz=B_[2]-A[2], vx=C_[0]-A[0], vy=C_[1]-A[1], vz=C_[2]-A[2];
      const nx=uy*vz-uz*vy, ny=uz*vx-ux*vz, nz=ux*vy-uy*vx, up=Math.abs(nz/(Math.hypot(nx,ny,nz)||1))>0.8;
      let c, L=0;
      if(runs){ while(ri<runs.length-1&&t>=runs[ri][0]+runs[ri][1]) ri++;
        const r=runs[ri], look=r[5]; c=look===3?GLASS_C:look===4&&roofs?roofs:[LIN(r[2]),LIN(r[3]),LIN(r[4])];
        L=look===1||look===2||look===3?look:0; if(up&&look===0&&lampTop) L=5;
        // A glowing material laid flat is a road or deck with the game's scrolling traffic lights on it (Lorville's
        // streets and trench floors): its colour is the light's, near white, which in daylight read as white paint.
        // By day it's dark asphalt; at night its lights show as points along it.
        if(up&&look===2){ c=ROAD_C; L=5; } }
      else c=roofs&&m.kind!==5&&up?roofs:kc;                 // the game's models are z-up
      for(let k=0;k<3;k++){ const v=[A,B_,C_][k]; pos.set(v,t*9+k*3); col.set(c,t*9+k*3); if(lite) lite[t*3+k]=L; } }
    const g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.BufferAttribute(pos,3)); g.setAttribute("color",new THREE.BufferAttribute(col,3));
    if(lite) g.setAttribute("lite",new THREE.BufferAttribute(lite,1));
    g.setAttribute("normal",new THREE.BufferAttribute(crease(pos,nt,keys),3)); return g; };
  const LOD={}, LM={}, foot=[], tall=[];
  const byMesh=new Map(); for(let i=0;i<NI;i++){ const k=IN[i*13]; if(!byMesh.has(k)) byMesh.set(k,[]); byMesh.get(k).push(i); }
  const Mx=new THREE.Matrix4(), Q=new THREE.Quaternion(), Y=new THREE.Vector3(0,1,0), U=new THREE.Vector3(), Tm=new THREE.Matrix4(), Cv=new THREE.Vector3();
  const place=o=>{ const x=IN[o+3], z=IN[o+11], y=IN[o+7]+lift+(x*x+z*z)/(2*R0); return [x,y,z]; };
  // a model's geometry, from the workers (geoOff), or made here when there aren't any
  const geoJob=(m,b)=>({v:m.v, i:m.i, i32:m.i32, parts:m.parts, kind:m.kind, box:b, mode:"core", kc:KC[m.kind]||KC[0], glass:GLASS_C, road:ROAD_C, roofs, lampTop:lampTops.test(lightClass(m))});
  const geoOf=(m,b)=>geoOff(geoJob(m,b),()=>makeGeo(m,b));
  async function build(){ let done=0, tb=performance.now();
    const geoP=new Map(); for(const k of byMesh.keys()) geoP.set(k,geoOf(LAY.meshes[k],MB[k]));      // all of them under way at once
    for(const [k,list] of byMesh){ const m=LAY.meshes[k], cls=lightClass(m), mat=m.parts?LIT.city:LIT[cls]||LIT.none, b=MB[k];
      const im=new THREE.InstancedMesh(await geoP.get(k),mat,list.length);
      const mats=new Float32Array(list.length*16), cen=new Float32Array(list.length*3), rad=new Float32Array(list.length); let n=0;
      for(const i of list){ const o=i*13+1, [x,y,z]=place(o);
        const p=curve(x,y,z); U.set(p[0],p[1]+F.Rb,p[2]).normalize(); Q.setFromUnitVectors(Y,U);
        Mx.set(IN[o],IN[o+1],IN[o+2],0, IN[o+4],IN[o+5],IN[o+6],0, IN[o+8],IN[o+9],IN[o+10],0, 0,0,0,1);
        Tm.makeRotationFromQuaternion(Q).multiply(Mx).setPosition(p[0],p[1],p[2]);
        im.setMatrixAt(n,Tm); Tm.toArray(mats,n*16);
        Cv.set(b.c[0],b.c[1],b.c[2]).applyMatrix4(Tm); cen.set([Cv.x,Cv.y,Cv.z],n*3);
        const s=Math.max(Math.hypot(IN[o],IN[o+4],IN[o+8]),Math.hypot(IN[o+1],IN[o+5],IN[o+9]),Math.hypot(IN[o+2],IN[o+6],IN[o+10]));
        rad[n]=Math.hypot(b.h[0],b.h[1],b.h[2])*s;
        // its footprint and the height its base sits at (for fitting the ground under the city)
        const at=(a,bb,c)=>[IN[o]*a+IN[o+1]*bb+IN[o+2]*c+IN[o+3], IN[o+4]*a+IN[o+5]*bb+IN[o+6]*c+IN[o+7], IN[o+8]*a+IN[o+9]*bb+IN[o+10]*c+IN[o+11]];
        let lo=1e9, hi=-1e9; for(let c=0;c<8;c++){ const yy=at(b.c[0]+(c&1?1:-1)*b.h[0], b.c[1]+(c&2?1:-1)*b.h[1], b.c[2]+(c&4?1:-1)*b.h[2])[1]; lo=Math.min(lo,yy); hi=Math.max(hi,yy); }
        const rise=y-IN[o+7];
        if(rad[n]>12&&rad[n]<1500) foot.push([x,z,Math.hypot(b.h[0],b.h[1])*s,lo+rise]);
        if(m.kind===0&&hi-lo>40) tall.push([x,z,lo+rise,hi+rise]);
        for(const [key,rx] of Object.entries(landmarks)) if(!LM[key]&&rx.test(m.name)){ const c=at(...b.c); LM[key]={t:[c[0],c[2]], y:c[1]+rise, base:lo+rise, top:hi+rise}; }
        n++; }
      im.count=n; im.castShadow=true; im.receiveShadow=true; im.frustumCulled=false; inner.add(im);
      LOD[k]={far:im, near:null, mat, n, mats, cen, rad, b};
      ++done; if(performance.now()-tb>6){ await ctx.tick(); tb=performance.now(); } }
    fixtures(); }
  // The game's own light fixtures (the city file's 'lights', from build_city.py: each Light entity the game
  // places, with its colour, intensity and reach): a point of light at each, in its own colour, brighter for
  // stronger, farther-reaching lights. Shown after dark; never anywhere the game has no light.
  let FIX=null;
  function fixtures(){ FIX=gameLights(LAY,{curve,inner,lift,R0}); }
  // close-up versions near the camera (the biggest-looking copies first, within a triangle budget)
  const NEAR_K=48, NEAR_MIN=2500, NEAR_TRIS=12e6; let dirty=true, at=0, cityReach=0, nearOn=false; const camAt=new THREE.Vector3(1e12,0,0), camL=new THREE.Vector3();
  let budgetVer=-1;
  function update(now){ if(now-at<300) return; at=now;
    camera.getWorldPosition(camL); inner.worldToLocal(camL);
    if(budgetVer!==nearBudget.ver){ budgetVer=nearBudget.ver; dirty=true; }
    if(!dirty&&camAt.distanceToSquared(camL)<Math.max(40,0.02*camL.length())**2) return; camAt.copy(camL); dirty=false;
    const ents=Object.values(LOD).filter(e=>e.near); if(!ents.length) return;
    // far out (coming down from space) nothing is close enough for a close-up: skip the sort, and the
    // re-upload of every building's position, until the camera is within reach of the city
    const reach=cityReach||(cityReach=Math.max(3000,...ents.map(e=>{ let m=0; for(let i=0;i<e.n;i++){ const q=Math.hypot(e.cen[i*3],e.cen[i*3+1],e.cen[i*3+2])+Math.max(e.rad[i]*(NEAR_K*2+1),NEAR_MIN+e.rad[i])+500; if(q>m) m=q; } return m; })));
    if(camL.length()>reach&&!nearOn) return;
    const all=[]; ents.forEach((e,ei)=>{ const ng=e.near.geometry; e.nt=e.nt||(ng.index?ng.index.count:ng.attributes.position.count)/3;
      for(let i=0;i<e.n;i++){ const dx=e.cen[i*3]-camL.x, dy=e.cen[i*3+1]-camL.y, dz=e.cen[i*3+2]-camL.z, gap=Math.max(1,Math.sqrt(dx*dx+dy*dy+dz*dz)-e.rad[i]);
        const sc=gap<NEAR_MIN?1e9-gap:e.rad[i]*2/gap; if(sc>1/NEAR_K) all.push([sc,ei,i]); } });
    all.sort((a,b)=>b[0]-a[0]); const pick=ents.map(e=>new Uint8Array(e.n)); let tris=0;
    const cap=Math.min(NEAR_TRIS,nearBudget.tris);
    for(const [,ei,i] of all){ const t=ents[ei].nt; if(tris+t>cap) continue; tris+=t; pick[ei][i]=1; }
    // only the kinds of building whose close-up set changed are rewritten and sent to the graphics card again
    // (rewriting all of them every 300 ms on the way down was a steady stutter)
    let any=false;
    ents.forEach((e,ei)=>{ const p=pick[ei]; if(e.pick&&e.pick.length===p.length){ let same=true; for(let i=0;i<p.length;i++) if(p[i]!==e.pick[i]){ same=false; break; } if(same){ if(e.near.count) any=true; return; } }
      e.pick=p; const fa=e.far.instanceMatrix.array, na=e.near.instanceMatrix.array; let nf=0, nn=0;
      for(let i=0;i<e.n;i++){ const mm=e.mats.subarray(i*16,i*16+16); if(p[i]) na.set(mm,(nn++)*16); else fa.set(mm,(nf++)*16); }
      e.far.count=nf; e.near.count=nn; e.far.instanceMatrix.needsUpdate=true; e.near.instanceMatrix.needsUpdate=true; if(nn) any=true; shadowKey=""; cityStats.lodUploads++; });
    cityStats.lodPicks++;
    nearOn=any; }
  const loadNear=async()=>{ if(!nearFile) return; const city=LAY.city;
    if(!window.QCITYNEAR?.[city]) await loadScript(nearFile);
    const NM=window.QCITYNEAR?.[city]?.meshes; if(!NM) return; let c=0;
    const nearG=new Map(); for(const [ks,m] of Object.entries(NM)){ const e=LOD[+ks]; if(e&&e.n) nearG.set(ks,geoOf(m,boxOf(m))); }   // all under way at once
    // each starts with every copy far (the far mesh holds them all, the close-up none): recorded as its
    // pick, so the first look at the city only rewrites the models that get a close-up. Without it, that
    // first pass re-sent all ~550 models' placements to the graphics card at once (a 250 ms freeze on the way down).
    for(const [ks,m] of Object.entries(NM)){ const e=LOD[+ks]; if(!e||!e.n) continue;
      try{ const near=new THREE.InstancedMesh(await (nearG.get(ks)||makeGeo(m,boxOf(m))),e.mat,e.n); near.count=0; near.castShadow=true; near.receiveShadow=true;
        near.frustumCulled=false; near.userData.closeUp=true; inner.add(near); e.near=near; uploadSoon(near,{city:true});
        e.pick=new Uint8Array(e.n); }catch(err){ console.warn("near",m.name,err); }
      if(++c%2===0) await ctx.tick(); }
    delete window.QCITYNEAR[city]; dirty=true; };
  // The ground the city stands on: the lowest base of the pieces in each 150 m cell, filled out from the
  // cells around it and smoothed, so the ground can be fitted under the city's real floor. -> (x,z) =>
  // {floor, w} (w: 1 inside the city, falling to 0 a few hundred metres outside), or null far from it.
  function footprint({reach=3}={}){ const CELL=150, half=Math.ceil(Math.max(2000,...foot.map(f=>Math.max(Math.abs(f[0]),Math.abs(f[1]))+f[2]))/CELL)+4, N=half*2;
    const lo=new Float32Array(N*N).fill(Infinity);
    for(const [x,z,r,b] of foot){ const rr=Math.min(r,600);
      for(let gz=Math.floor((z-rr)/CELL)+half; gz<=Math.floor((z+rr)/CELL)+half; gz++) for(let gx=Math.floor((x-rr)/CELL)+half; gx<=Math.floor((x+rr)/CELL)+half; gx++){
        if(gx<0||gz<0||gx>=N||gz>=N) continue; const k=gz*N+gx; if(b<lo[k]) lo[k]=b; } }
    const w=new Float32Array(N*N), fl=new Float32Array(N*N);
    for(let gz=0;gz<N;gz++) for(let gx=0;gx<N;gx++){ let s=0, sw=0, m=0;            // fill and soften over ~3 cells
      const R2=reach*reach, sg=Math.max(4,R2/2.25);
      for(let dz=-reach;dz<=reach;dz++) for(let dx=-reach;dx<=reach;dx++){ if(dx*dx+dz*dz>R2) continue; const x=gx+dx, z=gz+dz; if(x<0||z<0||x>=N||z>=N) continue; const v=lo[z*N+x]; if(!isFinite(v)) continue;
        const ww=Math.exp(-(dx*dx+dz*dz)/sg); s+=v*ww; sw+=ww; if(dx*dx+dz*dz<=2) m=1; }
      fl[gz*N+gx]=sw?s/sw:0; w[gz*N+gx]=sw?Math.min(1,sw/3)*(m||reach>3?1:0.6):0; }
    return (x,z)=>{ const fx=x/CELL+half-0.5, fz=z/CELL+half-0.5, x0=Math.floor(fx), z0=Math.floor(fz), tx=fx-x0, tz=fz-z0;
      if(x0<0||z0<0||x0>=N-1||z0>=N-1) return null;
      const g=(a,k)=>a[k]; let W=0, Fl=0;
      for(const [dx,dz,ww] of [[0,0,(1-tx)*(1-tz)],[1,0,tx*(1-tz)],[0,1,(1-tx)*tz],[1,1,tx*tz]]){ const k=(z0+dz)*N+x0+dx; W+=g(w,k)*ww; Fl+=g(fl,k)*g(w,k)*ww; }
      return W>0.001?{floor:Fl/W, w:W}:null; }; }
  // Where the city stands tallest (its skyline): the middle of its tallest buildings, the ground under them
  // and how far they spread, for a camera view that shows the city rather than a street between two towers.
  function skyline(){ if(!tall.length) return null;
    const T=[...tall].sort((a,b)=>b[3]-a[3]).slice(0,Math.max(12,Math.round(tall.length*0.06)));
    const med=a=>{ const v=[...a].sort((p,q)=>p-q); return v[v.length>>1]; };
    const cx=med(T.map(t=>t[0])), cz=med(T.map(t=>t[1])), ground=med(T.map(t=>t[2])), top=med(T.map(t=>t[3]));
    const spread=med(T.map(t=>Math.hypot(t[0]-cx,t[1]-cz)))*1.6+300;
    return {t:[cx,cz], ground, top, spread}; }
  // the spaceport where the game has it (build_city.py writes the middle of its own container's pieces)
  const port=LAY.port?(()=>{ const [x,z]=LAY.port.t, k=lift+(x*x+z*z)/(2*R0);      // (lifted as place() lifts the pieces)
    return {t:[x,z], base:LAY.port.base+k, top:LAY.port.top+k, r:LAY.port.r}; })():null;
  return {LIT, landmarks:LM, build, footprint, update, loadNear, skyline, port,
    onNight(night){ LIT.tower.emissiveIntensity=1.4*night; LIT.base.emissiveIntensity=1.3*night; LIT.glass.emissiveIntensity=1.6*night;
      LIT.plate.emissiveIntensity=1.2*night; LIT.port.emissiveIntensity=1.5*night; LIT.dome.emissiveIntensity=0.14*night; LIT.city.emissiveIntensity=1.4*night;
      if(FIX){ FIX.material.opacity=Math.min(1,night*1.2); FIX.visible=night>0.02; } } }; }

const DEFAULTS={
  alt0:0,                     // altitude (m) of the model's ground zero
  extent:70000,               // terrain reaches this far out from the city each way (m)
  edge:[24000,66000],         // the model's circular edge: solid out to the first, gone by the second (m)
  buildDist:900000,           // the model is built (once, in the background) within this distance (m)
  reveal:[300000,45000],      // it fades in between these altitudes
  revealDist:[300000,700000], // ...and within these distances of the city
  ground:[70000,15000],       // the ground's sky, haze and light blend in between these altitudes
  groundDist:[60000,140000],
  panelAlt:90000, panelDist:200000,   // the panel shows within these
  ownDist:45000,              // on a planet with real terrain, the city takes over when you look within this of it (m)
  weather:{
    sky:{day:0xc4d4e6, dusk:0x6f6f8c, night:0x0a1222},      // the horizon
    zenith:{day:0x7fa3cf, dusk:0x3b3f66, night:0x060b18},   // overhead
    sunGlow:0xffdb9e,
    haze:{near:6000, far:46000},                             // fog distances at ground level (m)
    hemi:[0xcfe3ff,0x8a99ad],                                // sky and ground light colours
    precip:{label:"Snowfall", color:0xffffff, size:1.2, opacity:0.9, fall:[9,15], drift:0.6, maxAlt:8000},
  },
};
const merge=(a,b)=>{ const o={...a}; for(const k in b||{}) o[k]=b[k]&&typeof b[k]==="object"&&!Array.isArray(b[k])&&a[k]&&typeof a[k]==="object"?merge(a[k],b[k]):b[k]; return o; };
const col=v=>new THREE.Color(v);

// ------------------------------------------------------------------ a city
const cities=[]; let owner=null;

function define(spec){
  const C=merge(DEFAULTS,spec); C.places=[C.city,...(C.alsoAt||[])];
  const W=C.weather;
  const SKY={day:col(W.sky.day),dusk:col(W.sky.dusk),night:col(W.sky.night)}, ZEN={day:col(W.zenith.day),dusk:col(W.zenith.dusk),night:col(W.zenith.night)};
  const st={C, F:null, FR:null, FRv:-1, built:false, building:false, root:null, inner:null, model:null, FADE:{value:0}, SUNLIT:{value:1}, r:0, g:0, frame:null};

  // Model coordinates: x east, z south, y up (metres), origin on the ground at the city. Read from
  // Quantum's data: the city's saved position, and every surveyed place within reach as a "pin" with
  // its real altitude (outposts, caves, viewpoints) for the terrain to honour. A planet's own terrain
  // (C.anchorAt) has no fixed place: its origin is wherever it was last built round.
  function frameFromData(){
    const B=S.bodyMap[C.body], L=C.anchorAt?C.anchorAt():S.locMap[C.city]; if(!B||!L?.pos) return null;
    const p=L.pos, r=Math.hypot(p[0],p[1],p[2]), up=[p[0]/r,p[1]/r,p[2]/r];
    let east=crs([0,0,1],up); east=Math.hypot(...east)<1e-6?[1,0,0]:nrm(east); const north=crs(up,east);
    const Rb=B.radius+C.alt0, A=up.map(v=>v*Rb);
    const enu=q=>{ const d=[q[0]-p[0],q[1]-p[1],q[2]-p[2]]; return {x:dot3(d,east), z:-dot3(d,north), alt:Math.hypot(q[0],q[1],q[2])-B.radius}; };
    const pins=[], places={}, a0=r-B.radius;      // (heights round the city's own: Orison's places are all ~79 km up)
    for(const o of S.locs){ if(o.body!==C.body||o.kind!=="surface"||!o.pos||o.source!=="db") continue;
      const q=enu(o.pos); if(Math.hypot(q.x,q.z)>C.extent*0.85||q.alt<Math.min(-100,a0-3000)||q.alt>Math.max(6000,a0+6000)) continue;     // orbital markers and the like are out
      places[o.name]=q; if(!C.places.includes(o.name)) pins.push({name:o.name,...q}); }
    return {B,L,up,east,north,Rb,A,pins,places};
  }

  async function build(){
    st.building=true; cityStats.building=(C.world?"ground of ":"")+C.city;
    try{
      const F=frameFromData(); if(!F){ st.building=false; cityStats.building=""; return; }
      const tr=loadTerrain(C.body); if(tr.state==="loading") await tr.ready;     // the real heights, if there are any
      const layout=C.world?null:await loadLayout(C.city);                       // the real buildings, if there are any
      const Rb=F.Rb, FADE=st.FADE;
      // the model follows the planet's curve: (x, height, z) on a flat map -> on the sphere
      const curve=(x,y,z)=>{ const s=Math.hypot(x,z); if(s<1e-3) return [x,y,z]; const th=s/Rb, r=Rb+y, k=r*Math.sin(th)/s; return [x*k, r*Math.cos(th)-Rb, z*k]; };
      const toFlat=(x,y,z)=>{ const yy=y+Rb, r=Math.hypot(x,yy,z), sH=Math.hypot(x,z); if(sH<1e-3) return [x,r-Rb,z];
        const s=Math.atan2(sH,yy)*Rb; return [x/sH*s, r-Rb, z/sH*s]; };
      const root=new THREE.Group(); root.visible=false; const inner=new THREE.Group(); root.add(inner);
      root.name=(C.world?"ground: ":"city: ")+C.city;                     // (for the memory report, Ctrl+Shift+M)
      inner.matrixAutoUpdate=false;
      { const e=new THREE.Vector3(...F.east), u=new THREE.Vector3(...F.up), sth=new THREE.Vector3(...F.north).negate();
        inner.matrix.makeBasis(e,u,sth).setPosition(F.A[0],F.A[1],F.A[2]); }
      scene.add(root);
      const fade=m=>fadeable(m,FADE,C.edge,st.SUNLIT);

      // Merged geometry, one draw call per material (as Quantum does for its stations). add() takes any
      // geometry with a transform; roofs facing up can go to another material (snow on a roof, say).
      function parts({roof={}}={}){ const P={};
        const at=(x,y,z)=>new THREE.Matrix4().makeTranslation(x,y,z), ry=a=>new THREE.Matrix4().makeRotationY(a), rx=a=>new THREE.Matrix4().makeRotationX(a);
        // add(geo, material, matrix): the geometry's triangles, moved by the matrix, go into that material's
        // batch. Shapes used over and over (box(), cyl()) are made once and only their numbers are copied,
        // which keeps a city of thousands of buildings quick to build.
        const shape=geo=>geo.userData.c3dTri||(geo.userData.c3dTri=(geo.index?geo.toNonIndexed():geo).attributes.position.array.slice());
        function add(geo,mat,m,{shared=false}={}){ const src=shape(geo), e=m.elements;
          if(!shared) geo.dispose();
          const v=new Float32Array(9);
          for(let t=0;t<src.length;t+=9){
            for(let k=0;k<9;k+=3){ const x=src[t+k],y=src[t+k+1],z=src[t+k+2];
              v[k]=e[0]*x+e[4]*y+e[8]*z+e[12]; v[k+1]=e[1]*x+e[5]*y+e[9]*z+e[13]; v[k+2]=e[2]*x+e[6]*y+e[10]*z+e[14]; }
            // the face's normal, as computeVertexNormals would give it for unshared vertices
            const ax=v[3]-v[0], ay=v[4]-v[1], az=v[5]-v[2], bx=v[6]-v[0], by=v[7]-v[1], bz=v[8]-v[2];
            let nx=ay*bz-az*by, ny=az*bx-ax*bz, nz=ax*by-ay*bx; const l=Math.hypot(nx,ny,nz)||1; nx/=l; ny/=l; nz/=l;
            let into=mat; if(roof[mat]&&ny>roof[mat][1]) into=roof[mat][0];
            const o=P[into]||(P[into]={p:[],u:[]});
            for(let k=0;k<9;k+=3){ const x=v[k],y=v[k+1],z=v[k+2]; o.p.push(x,y,z);
              if(Math.abs(ny)>0.6) o.u.push(x/14,z/14); else if(Math.abs(nx)>Math.abs(nz)) o.u.push(z/14,y/21); else o.u.push(x/14,y/21); } } }
        const UNIT_BOX=new THREE.BoxGeometry(1,1,1), CYLS=new Map(), sc=(x,y,z)=>new THREE.Matrix4().makeScale(x,y,z);
        const unitCyl=(rt,rb,seg)=>{ const r=Math.max(rt,rb)||1, k=`${(rt/r).toFixed(2)}|${(rb/r).toFixed(2)}|${seg}`;
          if(!CYLS.has(k)) CYLS.set(k,new THREE.CylinderGeometry(+(rt/r).toFixed(2),+(rb/r).toFixed(2),1,seg)); return [CYLS.get(k),r]; };
        const box=(w,h,d,x,y,z,a=0,mat="facade")=>add(UNIT_BOX,mat,at(x,y+h/2,z).multiply(ry(a)).multiply(sc(w,h,d)),{shared:true});
        const cyl=(rt,rb,h,seg,x,y,z,mat="facade",a=0)=>{ const [g,r]=unitCyl(rt,rb,seg); add(g,mat,at(x,y+h/2,z).multiply(ry(a)).multiply(sc(r,h,r)),{shared:true}); };
        // curve everything onto the planet and add it to the model
        function finish(M,{noShadow=[],order={}}={}){ for(const [k,o] of Object.entries(P)){ const n=o.p.length/3, pos=new Float32Array(o.p.length);
            for(let v=0;v<n;v++){ const c=curve(o.p[v*3],o.p[v*3+1],o.p[v*3+2]); pos[v*3]=c[0]; pos[v*3+1]=c[1]; pos[v*3+2]=c[2]; }
            const g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.BufferAttribute(pos,3)); g.setAttribute("uv",new THREE.Float32BufferAttribute(o.u,2));
            g.computeVertexNormals(); g.computeBoundingSphere();
            const m=new THREE.Mesh(g,fade(M[k])); m.castShadow=!noShadow.includes(k); m.receiveShadow=M[k].depthWrite!==false; if(order[k]) m.renderOrder=order[k]; inner.add(m); } }
        return {add,box,cyl,finish,at,ry,rx}; }

      // Terrain: a grid that's dense near the city and coarser out to the extent, on the curved surface,
      // with a skirt under its edge. colour(x,z,y,normalY) -> [r,g,b] in 0-1.
      async function terrain(hgt,material,colour,{seg=420}={}){ const SEG=seg, N=SEG+1, EXT=C.extent, map=u=>{ const w=2*u-1, a=Math.abs(w); return Math.sign(w)*EXT*(0.29*a+0.71*a**2.2); };
        const pos=new Float32Array(N*N*3), cl=new Float32Array(N*N*3), flat=new Float32Array(N*N*3);
        // handed back to the map every few ms throughout (it was every 40 rows, ~17,000 points of noise, for the
        // heights, and the colours and the curve for all ~180,000 points in one go: a long freeze when the ground
        // was first built on the way down to a city)
        let tb=performance.now(); const breathe=async()=>{ if(performance.now()-tb>6){ await tick(); tb=performance.now(); } };
        for(let j=0;j<N;j++){ const z=map(j/SEG); for(let i=0;i<N;i++){ const x=map(i/SEG), k=(j*N+i)*3;
            let y=hgt(x,z); if(i===0||j===0||i===SEG||j===SEG) y=-900;
            flat[k]=x; flat[k+1]=y; flat[k+2]=z; } await breathe(); }
        const idx32=new Uint32Array(SEG*SEG*6); let ix=0;
        for(let j=0;j<SEG;j++){ for(let i=0;i<SEG;i++){ const a=j*N+i, b=a+1, c=a+N, d=c+1; idx32[ix++]=a; idx32[ix++]=c; idx32[ix++]=b; idx32[ix++]=b; idx32[ix++]=c; idx32[ix++]=d; } if(j%60===0) await breathe(); }
        const g=new THREE.BufferGeometry(); g.setIndex(new THREE.BufferAttribute(idx32,1)); g.setAttribute("position",new THREE.BufferAttribute(flat,3)); g.computeVertexNormals();
        await breathe();
        const nr=g.attributes.normal;
        for(let v=0;v<N*N;v++){ const k=v*3, c3=colour(flat[k],flat[k+2],flat[k+1],nr.getY(v)); cl[k]=c3[0]; cl[k+1]=c3[1]; cl[k+2]=c3[2];
          const c=curve(flat[k],flat[k+1],flat[k+2]); pos[k]=c[0]; pos[k+1]=c[1]; pos[k+2]=c[2]; if(v%2000===0) await breathe(); }
        g.setAttribute("position",new THREE.BufferAttribute(pos,3)); g.setAttribute("color",new THREE.BufferAttribute(cl,3)); g.computeVertexNormals(); g.computeBoundingSphere();
        const m=new THREE.Mesh(g,fade(material)); m.receiveShadow=true; m.castShadow=true; inner.add(m); return m; }

      // Ground height with surveyed places honoured: each pin pulls the ground to its real altitude (a
      // smooth bump or dip round it), and the terrain sinks a little at its outer edge. skip(pin) leaves
      // a pin out (one inside the city footprint, say).
      function pinned(base,skip=()=>false){ const pins=[];
        for(const p of F.pins){ if(skip(p)) continue; const r=(p.alt-C.alt0)-base(p.x,p.z); pins.push({x:p.x,z:p.z,r,s2:Math.max(2200,Math.abs(r)*2.5)**2}); }
        return (x,z)=>{ let h=base(x,z); for(const p of pins){ const d2=(x-p.x)**2+(z-p.z)**2; if(d2<9*p.s2) h+=p.r*Math.exp(-d2/p.s2); }
          const m=Math.max(Math.abs(x),Math.abs(z)), e=1-sstep(0.8*C.extent,0.96*C.extent,m); return h*e-40*(1-e); }; }

      // Real ground heights from a cut-out of the planet's elevation map (equirectangular: column c is
      // longitude lon0+c*dLon, row r latitude lat0-r*dLat, at cell centres; m = heights in metres above
      // the planet's radius, row by row). -> (x,z) => metres above alt0 in the model's frame, smoothly
      // (bicubic) between the cells, or null without a grid. Outside the cut-out it holds the edge.
      function heights(G){
        const smp=G&&G.m?gridSampler({...G,data:typeof G.m==="string"?G.m.trim().split(/[\s,]+/).map(Number):G.m})
          :tr.state==="ok"?tr.sample:null;
        if(!smp) return null;
        const up=F.up, e=F.east, n=F.north, D=180/Math.PI, fit=!(G&&G.m)?terrainFit(C.body,tr):null;
        if(fit) return (x,z)=>{ const d=dirAt(x,z); return fit.a*smp(Math.asin(Math.max(-1,Math.min(1,d[2])))*D, fit.sg*Math.atan2(d[1],d[0])*D+fit.off)+fit.b-C.alt0; };
        return (x,z)=>{ const d=dirAt(x,z); return smp(Math.asin(Math.max(-1,Math.min(1,d[2])))*D, Math.atan2(d[1],d[0])*D)-C.alt0; }; }
      // the direction from the planet's centre (planet-fixed) under a point of the model
      function dirAt(x,z){ const s=Math.hypot(x,z), up=F.up; if(s<1e-3) return up;
        const th=s/Rb, c=Math.cos(th), k=Math.sin(th)/s, e=F.east, n=F.north;
        return [up[0]*c+(e[0]*x-n[0]*z)*k, up[1]*c+(e[1]*x-n[1]*z)*k, up[2]*c+(e[2]*x-n[2]*z)*k]; }

      const ctx={F, C, inner, curve, fade, litWindows, litLamps, litCity, parts, terrain, pinned, heights, dirAt, layout, tick, fbm, fbm3, sstep, hash, rnd:seeded(C.seed||20251), THREE};
      ctx.gameLayout=opts=>gameLayout(ctx,opts);
      ctx.gameLights=(L,o)=>gameLights(L,{curve,inner,...o});
      // Where to aim a view at a named place: its label on the map (Quantum's pin, where you see the name) when
      // it sits on the game's own spaceport (or there's nothing to check it against); the game's spaceport
      // otherwise (Quantum's pin can be a km or two off). -> {t:[x,z], y} in model terms, or null
      ctx.aimAt=(pin,gp)=>{ if(pin&&(!gp||Math.hypot(pin.x-gp.t[0],pin.z-gp.t[1])<Math.max(800,gp.r*1.5))) return {t:[pin.x,pin.z], y:pin.alt-C.alt0, pin:true};
        return gp?{t:gp.t, y:gp.base+(gp.top-gp.base)*0.25}:null; };         // a city drawn from the game's own layout (see above)
      const model=await C.build(ctx);
      // Places the city's own layout puts more exactly than Quantum's data (Teasa Spaceport): their map labels
      // move onto the game's spot, and stay there when the map data is reloaded (QPLACE_FIX, see loadStatic).
      for(const [name,a] of Object.entries(model?.placeAt||{})){ const d=dirAt(a.t[0],a.t[1]), r=F.B.radius+C.alt0+a.y;
        const pos=d.map(v=>v*r); (window.QPLACE_FIX=window.QPLACE_FIX||{})[name]=pos;
        const L=S.locMap?.[name]; if(L&&L.source==="db") L.pos=pos; }
      inner.traverse(o=>{ if(o.material) fade(o.material); });      // everything the city added fades with it
      // swap in the new model (a planet's terrain is rebuilt as you travel; the old one stays up meanwhile)
      const old=st.root; if(old){ scene.remove(old); old.traverse(o=>{ o.geometry?.dispose?.(); o.material?.dispose?.(); }); }
      root.visible=!!old?.visible; st.root=root; st.inner=inner; st.F=F;
      st.model=model; st.frame={curve,toFlat};
      st.built=true; st.building=false; cityStats.building=""; if(owner===st) ui.views(st);
      if(!C.world) readySoon(st);
    } catch(e){ st.building=false; cityStats.building=""; reportErr(C.file||C.city,e); }
  }

  // a point in model coordinates (x, z and its height y), as a place on the planet (planet-fixed)
  function spot(v){ const F=st.F; if(!F) return null;
    const [x,z]=v.t, s=Math.hypot(x,z), th=s/F.Rb, r=F.Rb+v.y, kk=s>1e-3?r*Math.sin(th)/s:1;
    const lx=x*kk, ly=s>1e-3?r*Math.cos(th)-F.Rb:v.y, lz=z*kk;
    return [0,1,2].map(i=>F.A[i]+F.east[i]*lx+F.up[i]*ly-F.north[i]*lz); }
  // fly to a view: {t:[x,z], y, d, yaw, p} in model terms (or the name of one of the city's views)
  function go(k,{dur=null}={}){ const v=typeof k==="string"?st.model?.views?.[k]:k, b=v&&spot(v); if(!b) return;
    if(S.follow) setFollow(false);
    flyTo({kind:"local",body:C.body,pos:b}, v.d, {pitch:v.p, yaw:v.yaw-Math.PI/2, dur, key:"city3d:"+C.city+":"+(typeof k==="string"?k:JSON.stringify(v))}); }
  // put the camera on a view at once, no glide (for moving it along a path frame by frame)
  function aim(v){ const b=spot(v); if(!b) return;
    S.anim=null; if(S.cam.lock) setLock(null);
    S.focus={kind:"local",body:C.body,pos:b}; S.cam.yaw=v.yaw-Math.PI/2; S.cam.pitch=v.p; S.cam.dist=v.d; S.cam.roll=0; }
  function open(place){ const B=S.bodyMap[C.body]; if(!B) return; const view=C.openView?.[place]||"overview";
    if(S.system!==B.system&&typeof setSystem==="function") setSystem(B.system,false);
    if(st.built){ go(view); return; }
    // not built yet: fly down first; the city builds on the way and the view is picked once it's ready
    focusLoc(C.city,true); if(!st.building) build();
    const wait=setInterval(()=>{ if(st.built){ clearInterval(wait); go(view); } else if(!st.building){ clearInterval(wait); } },400); }

  // where the camera is relative to this city, this frame: how much of it to show (r), how much of the
  // ground's sky (g); builds it when you come near
  function measure(t){ st.r=st.g=0; st.inUse=false; const B=S.bodyMap[C.body];
    if(!B||S.system!==B.system||B.rockFit) return;      // (B.rockFit: a rock with its own model, the place is part of that)
    const ang=bodyAngle(B,t), c=Math.cos(ang), s=Math.sin(ang), rot=v=>[v[0]*c-v[1]*s, v[0]*s+v[1]*c, v[2]];
    const cam=[O[0]+camera.position.x,O[1]+camera.position.y,O[2]+camera.position.z];
    const camAlt=d3(cam,B.center)-B.radius, look=lookPoint(B,cam);
    if(C.anchorAt){
      // the planet's own terrain: (re)built round the ground you're looking at once you're low enough
      // and have moved far enough from where it was last built
      if(camAlt>C.reveal[0]*1.15) return;
      st.inUse=true;
      const lb=[look[0]-B.center[0],look[1]-B.center[1],look[2]-B.center[2]], lr=Math.hypot(...lb);
      const ll=[lb[0]*c+lb[1]*s, -lb[0]*s+lb[1]*c, lb[2]].map(v=>v/lr*B.radius);       // planet-fixed
      const far=!st.F||d3(ll,st.F.up.map(v=>v*B.radius))>C.rebuildDist;
      // (a rebuild waits while the camera is gliding somewhere: the ground under a flight's path is never
      // looked at, and building it mid-flight was a stall on the way down to a city)
      if(far&&!st.building&&!(st.F&&S.anim)&&tr0().state!=="missing"){ st.want=ll; build(); }
    } else if(st.FRv!==S.staticVersion){ st.FRv=S.staticVersion; st.FR=st.F||frameFromData(); }   // read once per data load
    const fr=st.F||st.FR; if(!fr) return;
    const upG=rot(fr.up), Ag=rot(fr.A).map((v,i)=>v+B.center[i]);
    const dCity=C.anchorAt?0:d3(cam,Ag), dLook=d3(look,Ag);
    // (a city you've picked or are flying to is kept, wherever you are; it's built ahead of time while the map
    // sits still, see prebuild, and otherwise once you're within buildDist)
    const aimed=!C.world&&((S.selected?.kind==="loc"&&C.places.includes(S.selected.name))||(S.focus?.kind==="loc"&&C.places.includes(S.focus.name)));
    if(dCity<C.buildDist||aimed) st.inUse=true;
    if(!st.built&&!st.building&&dCity<C.buildDist) build();
    st.r=(1-sstep(C.reveal[1],C.reveal[0],camAlt))*(1-sstep(C.revealDist[0],C.revealDist[1],dCity));
    st.g=(1-sstep(C.ground[1],C.ground[0],camAlt))*(1-sstep(C.groundDist[0],C.groundDist[1],dCity));
    Object.assign(st,{B,fr,ang,upG,Ag,camAlt,dCity,dLook}); }
  const tr0=()=>loadTerrain(C.body);
  // where the clock is read: the city, or (for a planet's terrain) the ground it was built round
  const loc=()=>C.anchorAt?(st.F?{kind:"surface",body:C.body,pos:st.F.up.map(v=>v*st.F.B.radius)}:null):S.locMap[C.city];

  // Put away once it hasn't been in use for a while (see sweep below): its meshes and textures leave the
  // graphics card and its layout leaves memory. It's built again from this PC's copy when you come back.
  function unload(){ if(!st.built||st.building||owner===st) return false;
    const root=st.root; if(root){ scene.remove(root); disposeTree(root); }
    Object.assign(st,{root:null, inner:null, model:null, frame:null, F:null, FR:null, FRv:-1, built:false, fx:null, r:0, g:0});
    if(!C.world){ delete LAYOUTS[C.city]; if(window.QCITY) delete window.QCITY[C.city]; if(window.QCITYNEAR) delete window.QCITYNEAR[C.city]; }
    cityStats.unloads=(cityStats.unloads||0)+1;
    console.info(`[city3d] put away ${C.world?"the ground of ":""}${C.city} (not looked at for ${Math.round(IDLE_MS/1000)} s)`);
    return true; }
  st.seen=performance.now();
  Object.assign(st,{SKY,ZEN,W,measure,go,aim,spot,open,build,loc,unload});
  cities.push(st); return st;
}

// What the camera is looking at on a body: the point it orbits when that's on the ground, otherwise the
// ground straight below the camera.
function lookPoint(B,cam){ const T=S.cam?.target;
  if(T&&T.every(Number.isFinite)){ const d=d3(T,B.center); if(d>B.radius*0.9&&d<B.radius+30000) return T; }
  const d=nrm([cam[0]-B.center[0],cam[1]-B.center[1],cam[2]-B.center[2]]); return d.map((v,i)=>B.center[i]+v*B.radius); }

// ------------------------------------------------------------------ a planet's own terrain, anywhere on it
// For a body with a height file: a patch of real ground about 200 km across, built round wherever you
// look once you're below ~160 km and rebuilt as you travel. Its looks (snow, dust, ice seas...) per body.
const WORLD_LOOKS={
  microTech:{ sea:5, weather:{                                       // frozen seas, snow, rock on the steep ground
      sky:{day:0xc4d4e6, dusk:0x6f6f8c, night:0x0a1222}, zenith:{day:0x7fa3cf, dusk:0x3b3f66, night:0x060b18},
      sunGlow:0xffdb9e, hemi:[0xcfe3ff,0x8a99ad], haze:{near:6000, far:46000},
      precip:{label:"Snowfall", color:0xffffff, size:1.2, opacity:0.9, fall:[9,15], drift:0.6, maxAlt:8000} },
    ground:{low:[0.8,0.85,0.92], high:[0.93,0.95,0.98], rock:[0.3,0.33,0.38], sea:[0.86,0.9,0.955]} },
  default:{ sea:null, weather:{
      sky:{day:0xcdbfa8, dusk:0x7a6658, night:0x0d0d14}, zenith:{day:0x8a9cb5, dusk:0x40384f, night:0x05060c},
      sunGlow:0xffd9a0, hemi:[0xe6dccb,0x6e6457], haze:{near:9000, far:70000}, precip:null },
    ground:{low:[0.55,0.5,0.44], high:[0.66,0.63,0.58], rock:[0.36,0.33,0.3], sea:[0.6,0.6,0.62]} },
};
const worlds={}, PCOL={};
// A planet's colour map as pixels for sampling (planetImage is the map's own loader), shrunk to at most 2048 wide
function planetColours(body){ return PCOL[body]||(PCOL[body]=(async()=>{ try{
    if(typeof planetImage!=="function") return null; const m=await planetImage(body); if(!m?.img) return null;
    const w=Math.min(2048,m.img.naturalWidth||m.img.width), h=Math.round(w*(m.img.naturalHeight||m.img.height)/(m.img.naturalWidth||m.img.width));
    const c=document.createElement("canvas"); c.width=w; c.height=h; const g=c.getContext("2d",{willReadFrequently:true}); g.drawImage(m.img,0,0,w,h);
    const lin=new Float32Array(256); for(let i=0;i<256;i++){ const x=i/255; lin[i]=x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4; }
    return {w,h,px:g.getImageData(0,0,w,h).data,lin,du:m.du||0,dv:m.dv||0}; }catch(e){ return null; } })()); }
function worldFor(body){ if(worlds[body]) return worlds[body];
  const look=WORLD_LOOKS[body]||WORLD_LOOKS.default, G=look.ground; let wst=null;
  wst=worlds[body]=define({ city:body, body, file:`terrain/${body}.js`, world:true,
    anchorAt:()=>wst.want?{pos:wst.want}:null, alt0:0, extent:110000, edge:[45000,100000], rebuildDist:28000,
    reveal:[160000,40000], revealDist:[1e12,2e12], groundDist:[1e12,2e12], buildDist:1e12, panelDist:1e12,
    weather:look.weather,
    async build({F, terrain, pinned, heights, dirAt, fbm3, sstep, THREE}){
      const REAL=heights(), R=F.B.radius, sea=look.sea; if(!REAL) return {hgt:()=>0};
      // The game's own colour map of the planet (planets/<Body>.js, the one the map's globe uses), when there is
      // one: the ground takes its colours, so microTech's green valleys and forests show instead of snow
      // everywhere, and it only snows where that map is snowy. Without one, the planet's hand-made look.
      const MAP=await planetColours(body);
      const mapAt=d=>{ if(!MAP) return null; const lon=Math.atan2(d[1],d[0])/(2*Math.PI), lat=Math.asin(Math.max(-1,Math.min(1,d[2])));
        let u=((lon+MAP.du)%1+1)%1, v=lat/Math.PI+0.5+MAP.dv; v=Math.max(0,Math.min(1,v));
        const fx=u*MAP.w-0.5, fy=(1-v)*MAP.h-0.5, x0=Math.floor(fx), y0=Math.max(0,Math.min(MAP.h-1,Math.floor(fy))), tx=fx-x0, ty=Math.max(0,Math.min(1,fy-y0));
        const px=(x,y)=>{ x=((x%MAP.w)+MAP.w)%MAP.w; y=Math.max(0,Math.min(MAP.h-1,y)); const k=(y*MAP.w+x)*4; return [MAP.lin[MAP.px[k]],MAP.lin[MAP.px[k+1]],MAP.lin[MAP.px[k+2]]]; };
        const a=px(x0,y0), b=px(x0+1,y0), c=px(x0,y0+1), e=px(x0+1,y0+1);
        return [0,1,2].map(i=>(a[i]*(1-tx)+b[i]*tx)*(1-ty)+(c[i]*(1-tx)+e[i]*tx)*ty); };
      const snowy=c=>{ if(!c) return 1; const mx=Math.max(...c), mn=Math.min(...c); return sstep(0.45,0.7,mx)*(1-sstep(0.12,0.3,(mx-mn)/(mx+1e-6))); };
      if(MAP&&wst.want){ const u=Math.hypot(...wst.want), d=wst.want.map(v=>v/u); wst.snowy=snowy(mapAt(d))>0.5; }
      const det=(x,z,r)=>{ const d=dirAt(x,z), X=d[0]*R, Y=d[1]*R, Z=d[2]*R, A=40+0.2*Math.min(Math.abs(r-(sea??0)),2600);
        return (fbm3(X/2600+7,Y/2600+3,Z/2600+5)-0.48)*2*A+(fbm3(X/700+1,Y/700+6,Z/700+2,4)-0.48)*0.5*A; };
      const base=(x,z)=>{ const r=REAL(x,z); let h=r+det(x,z,r); if(sea!=null) h=Math.max(h,sea); return h; };
      const hgt=pinned(base);
      const mat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:0.93,metalness:0});
      await terrain(hgt,mat,(x,z,y,ny)=>{ const d=dirAt(x,z), n=fbm3(d[0]*R/900,d[1]*R/900,d[2]*R/900,3);
        const rock=Math.min(1,sstep(0.94,0.76,ny)+sstep(0.985,0.9,ny)*sstep(0.42,0.6,n)*sstep(500,1500,y)), up=sstep(300,2200,y);
        const ice=sea!=null?1-sstep(sea+0.3,sea+3,y):0;
        const mc=mapAt(d), sn=mc?snowy(mc):1;
        // with the map: its colour, a touch of fine variation, snow on the high ground only where the map is
        // snowy, frozen seas only where it's cold; rock on the steep ground as before
        const ice2=ice*sn;
        return [0,1,2].map(i=>{ const g0=G.low[i]*(1-up)+G.high[i]*up, g=(mc?mc[i]*(1-up*sn*0.5)+g0*up*sn*0.5:g0)+0.04*(n-0.5);
          return (g*(1-rock)+G.rock[i]*rock)*(1-ice2)+G.sea[i]*ice2; }); },{seg:320});
      return {hgt}; } });
  return wst; }

// ------------------------------------------------------------------ putting away what isn't looked at
// A city (or a planet's ground) that's been out of range for IDLE_MS is unloaded: without this every city
// visited stayed on the graphics card and in memory for the whole session, and WebView2's memory kept growing.
// "In range" is the same test that builds it (within buildDist of a city, low enough over a planet for its
// ground), so a model put away isn't straight away built again.
const IDLE_MS=60000; let sweepAt=0, lastOwner=null;     // lastOwner: the city you were last at, kept (see sweep)
function disposeTree(root){ const seen=new Set();
  root.traverse(o=>{ o.geometry?.dispose?.();
    for(const m of [].concat(o.material||[])){ if(!m||seen.has(m)) continue; seen.add(m);
      for(const v of Object.values(m)) if(v&&v.isTexture&&v!==dot) v.dispose();
      for(const u of Object.values(m.uniforms||{})) if(u?.value?.isTexture&&u.value!==dot) u.value.dispose();
      m.dispose?.(); } }); }
function sweep(now){ if(now-sweepAt<2000) return; sweepAt=now;
  for(const st of cities){ if(st===owner||st===lastOwner||st.keep||st.building||st.inUse||st.r>=0.003||
      (st.C.world&&cities.some(c=>!c.C.world&&c.C.body===st.C.body&&(c.keep||c.inUse||c===owner||c===lastOwner)))){ st.seen=now; continue; }
    if(st.built&&now-st.seen>IDLE_MS) st.unload(); }
  // a planet's elevation grid and colour map, once nothing on that planet is built or being built
  for(const body of Object.keys(TERRAIN)){ const rec=TERRAIN[body]; if(rec.state!=="ok") continue;
    if(cities.some(st=>st.C.body===body&&(st.built||st.building||now-st.seen<=IDLE_MS))) continue;
    delete TERRAIN[body]; if(window.QTERRAIN) delete window.QTERRAIN[body]; delete PCOL[body];
    console.info(`[city3d] put away ${body}'s terrain`); } }

// ------------------------------------------------------------------ every frame: the nearest city owns the sky
let lastNow=performance.now(), panelT=0, panel=false;
function release(){ if(!owner) return; const st=owner; owner=null; if(!st.C.world) lastOwner=st;
  if(st.root) st.root.visible=false; st.FADE.value=0;
  precip.visible=false; dome.visible=false; scene.remove(hemi);
  sun.intensity=SUN0; sun.castShadow=false; sun.color.copy(SUNCOL0); if(ambient) ambient.intensity=AMB0;
  scene.fog=null; STARK.value=1; const fx=st.fx; if(fx){ fx.CLOUDK.value=0; fx.ATMOK.value=1; if(fx.plainAtmo) fx.plainAtmo.m.opacity=fx.plainAtmo.base; }
  setPanel(false); }
function setPanel(on){ if(panel===on) return; panel=on; ui.show(on?owner:null); if(!on&&S.timeShift) S.timeShift=0; }

// ---- getting cities ready while nothing's moving
// A city's first build (its models, shaders, ground, and sending it all to the graphics card) is seconds of work,
// and any of it done while the camera flies shows as stutter: so the first fly-in to each city was rough, and
// starting the build as you picked the city only spread it over the whole flight. Instead, once the map has sat
// still for a few seconds (no flight, no dragging), the cities of the system you're in are built one at a time,
// and kept for the session (about 180 MB of graphics memory each), so a fly-in finds its city ready. While the
// camera is moving, the uploads and shader work wait.
let stillSince=performance.now();
const camBusy=()=>!!(S.anim||S.ptrDown);
function prebuild(now){
  if(camBusy()){ stillSince=now; return; }
  if(now-stillSince<3000||upQueue.length||cities.some(c=>c.building)) return;
  const st=cities.find(c=>!c.C.world&&!c.built&&!c.building&&!c.prebuilt&&S.bodyMap[c.C.body]?.system===S.system&&!S.bodyMap[c.C.body].rockFit);
  if(!st) return;
  st.prebuilt=true; st.keep=true; st.build();
}
function update(t){
  // models built but not yet on the graphics card: sent while the camera isn't moving
  try{ if(!camBusy()) uploadDrain(); }catch(e){ reportErr("city3d upload",e); }
  try{ prebuild(performance.now()); }catch(e){ reportErr("city3d prebuild",e); }
  // a planet with real terrain under you: its terrain, built round where you look
  if(terrainIndex) for(const name of terrainIndex){ const B=S.bodyMap[name]; if(!B||B.system!==S.system||worlds[name]||B.kind==="asteroid") continue;
    if(d3([O[0]+camera.position.x,O[1]+camera.position.y,O[2]+camera.position.z],B.center)-B.radius<400000) worldFor(name); }
  let best=null, world=null;
  for(const st of cities){ try{ st.measure(t); }catch(e){ reportErr(st.C.city,e); } if(!(st.built&&st.r>=0.003)) continue;
    if(st.C.world){ if(!world||st.r>world.r) world=st; } else if(!best||st.r>best.r) best=st; }
  // a city owns the view while you look at it; look away across the planet and its terrain takes over
  if(best&&world&&world.C.body===best.C.body&&best.dLook>best.C.ownDist) best=null;
  if(!best) best=world;
  for(const st of cities) if(st!==best&&st.root) st.root.visible=false;
  if(best!==owner){ release(); if(best){ owner=best; scene.add(hemi); ui.views(best); } }
  try{ sweep(performance.now()); }catch(e){ reportErr("city3d sweep",e); }
  if(!owner){ nearBudget.last=0; return; }
  budgetFrame(performance.now());
  const st=owner, C=st.C, W=st.W, {B,fr,ang,upG,Ag,camAlt,r,g}=st, M=st.model||{};
  st.root.visible=true; st.FADE.value=r;
  // Looking at a station (or anything else in space), the camera can swing down into the planet's air as it
  // circles: the city's clock, snow and haze are for the ground, not for that, so they stay off
  const inSpace=S.focus?.kind==="loc"&&!surfaceBodyOf(S.focus);
  setPanel(!inSpace&&camAlt<C.panelAlt&&st.dCity<C.panelDist);
  st.root.position.set(B.center[0]-O[0],B.center[1]-O[1],B.center[2]-O[2]); st.root.rotation.set(0,0,ang); st.root.updateMatrixWorld(true);

  // the sun as seen from the city
  const star=sysObjs.find(o=>o.b.kind==="star"); const stp=star?star.b.center:[0,0,0];
  const sunDir=nrm([stp[0]-Ag[0],stp[1]-Ag[1],stp[2]-Ag[2]]), sinEl=dot3(sunDir,upG);
  const day=sstep(-0.06,0.12,sinEl), night=1-day, low=1-sstep(0.05,0.35,sinEl); st.SUNLIT.value=sstep(-0.03,0.06,sinEl);
  // the map's lights blend to the city's as you come down (from orbit the planet keeps its own lighting)
  sun.intensity=SUN0*(1-r+r*day); sun.color.copy(SUNCOL0).lerp(new THREE.Color(1,0.94-0.3*low,0.86-0.5*low),r);
  // C.fill: a floor under the soft light for places the sun hardly reaches (Levski, sunk in Delamar's rock),
  // so the game's own layout can be seen; no lamps or glow are added, it only lifts the shadows
  const FA=C.fill?.amb||0, FH=C.fill?.hemi||0;
  if(ambient) ambient.intensity=AMB0*(1-r)+Math.max(0.12+0.25*day,FA)*r;
  hemi.color.set(W.hemi[0]); hemi.groundColor.set(W.hemi[1]); hemi.intensity=Math.max(0.15+0.55*day,FH)*r; hemi.position.set(...upG);
  try{ M.onFrame?.({night, day, sinEl, now:performance.now(), r, g}); }catch(e){ reportErr(C.city,e); }   // window lights, beacons...

  // sky and haze: they thicken smoothly as you come down through the atmosphere
  const skyCol=st.SKY.night.clone().lerp(st.SKY.dusk,sstep(-0.18,0,sinEl)).lerp(st.SKY.day,sstep(0,0.3,sinEl));
  const zenCol=st.ZEN.night.clone().lerp(st.ZEN.dusk,sstep(-0.18,0,sinEl)).lerp(st.ZEN.day,sstep(0,0.3,sinEl));
  const pl=sysObjs.find(o=>o.b.name===C.body);
  if(pl){ st.fx=planetFx(pl); if(pl.grid&&r>0.5) pl.grid.visible=false;
    if(st.fx){ st.fx.CITYP.value.set(...fr.up); st.fx.CLOUDK.value=sstep(0,0.6,r); st.fx.ATMOK.value=1-g;
      if(st.fx.plainAtmo) st.fx.plainAtmo.m.opacity=st.fx.plainAtmo.base*(1-g);
      // only once you're down at the city (its own ground drawn and solid round you), and only as wide as that
      // ground is solid: from further off the rock stays whole (a hole there showed as a black crater)
      if(st.fx.HOLE) st.fx.HOLE.value=!C.world&&st.model&&r>0.9&&g>0.6?C.edge[0]/B.radius:0; } }
  const bright=sstep(-0.12,0.15,sinEl), du=dome.material.uniforms;
  dome.visible=g>0.002; du.A.value=g*(0.35+0.65*bright);
  du.UP.value.set(...upG); du.SUN.value.set(...sunDir); du.ZEN.value.copy(zenCol); du.HOR.value.copy(skyCol); du.SUNK.value=bright; du.GLOW.value.set(W.sunGlow);
  STARK.value=1-g*(0.25+0.75*bright);
  if(!inSpace&&opt.haze&&W.haze&&g>0.002){ fog.color.copy(skyCol); fog.near=W.haze.near+camAlt*0.4; fog.far=fog.near+(W.haze.far+camAlt)/Math.max(g,1e-3); scene.fog=fog; } else scene.fog=null;

  // shadows over what you're looking at
  const sd=nrm([stp[0]-O[0],stp[1]-O[1],stp[2]-O[2]]);
  const wasShadow=sun.castShadow;
  sun.castShadow=day>0.05&&r>0.95&&S.cam.dist<30000;
  if(sun.castShadow){ sun.position.set(sd[0]*30000,sd[1]*30000,sd[2]*30000); sun.target.position.set(0,0,0); sun.target.updateMatrixWorld();
    // the shadowed area in steps (not a new size every frame of a zoom), and the shadow map drawn again only
    // when the sun, the city's place round the camera's target or that area has changed: circling the city
    // or sitting still, it isn't redrawn at all, which was a whole second pass over the city every frame
    const half=Math.min(9000,900*1.3**Math.ceil(Math.log(Math.max(900,S.cam.dist*0.8)/900)/Math.log(1.3))), sc=sun.shadow.camera;
    if(sc.right!==half){ sc.left=-half; sc.right=half; sc.top=half; sc.bottom=-half; sc.updateProjectionMatrix(); }
    const p=st.root.position, key=[p.x,p.y,p.z].map(v=>Math.round(v*2)).join()+"|"+Math.round(ang*2e5)+"|"+sd.map(v=>Math.round(v*1e4)).join()+"|"+half;
    const nowS=performance.now();
    if(!wasShadow||key!==shadowKey||nowS-shadowAt>2000){
      // while it's moving, at most every other frame
      if(!wasShadow||nowS-shadowAt>28){ shadowKey=key; shadowAt=nowS; renderer.shadowMap.needsUpdate=true; cityStats.shadowDraws++; } } }

  // keep what the camera turns round on the ground, not under it. The view's centre sits on the planet's
  // sphere (its radius), but real ground can be kilometres above that: moons like Daymar have a lot of
  // relief for their size, so the centre ended up inside a hill, the camera was pushed up out of it every
  // frame with its tilt forced to straight down, and right-drag couldn't turn or tilt the view. The
  // centre is lifted onto the ground instead (once; it stays a place on the planet like any other).
  if(M.hgt&&r>0.9&&S.focus?.kind==="local"&&S.focus.body===C.body&&!S.anim){
    const lt=st.inner.worldToLocal(new THREE.Vector3(0,0,0)), [tx,ty,tz]=st.frame.toFlat(lt.x,lt.y,lt.z), E=C.extent*0.8;
    if(Math.abs(tx)<E&&Math.abs(tz)<E){ const gt=M.hgt(tx,tz)+2;
      if(ty<gt-5){ const q=S.focus.pos;
        // Slide it up the line of sight to that height, so the picture stays put. (Lifting it straight up
        // carried the camera up with it: at Orison, kilometres at a time, so the view jumped about.)
        const lc=st.inner.worldToLocal(camera.position.clone()), cy=st.frame.toFlat(lc.x,lc.y,lc.z)[1];
        if(cy>gt+5){ const s=(gt-ty)/(cy-ty), cl=toLocal(B,[O[0]+camera.position.x,O[1]+camera.position.y,O[2]+camera.position.z],t);
          S.focus={...S.focus,pos:[0,1,2].map(i=>q[i]+(cl[i]-q[i])*s)}; S.cam.dist=Math.max(20,S.cam.dist*(1-s)); }
        else { const ql=Math.hypot(q[0],q[1],q[2]); if(ql>1){ const k=(ql+(gt-ty))/ql; S.focus={...S.focus,pos:[q[0]*k,q[1]*k,q[2]*k]}; } } } } }
  // keep the camera above the ground
  if(M.hgt&&r>0.9){ const lp=st.inner.worldToLocal(camera.position.clone()), [fx,fy,fz]=st.frame.toFlat(lp.x,lp.y,lp.z), gh=M.hgt(fx,fz)+12;
    if(fy<gh){ camera.position.addScaledVector(new THREE.Vector3(...upG),gh-fy); camera.lookAt(0,0,0); camera.updateMatrixWorld();
      // and set the tilt to exactly what keeps the camera there, so the next frame is placed right to begin
      // with. (Nudging the tilt a bit each frame while the camera was pushed up made it wobble as you
      // right-dragged: the drag and the push fought every frame.)
      if(surfaceBodyOf(S.focus)){ const d=Math.max(S.cam.dist,1), ty=fy-d*Math.sin(S.cam.pitch), need=(gh-ty)/d;
        // (a view taken over the top, tilt past 90°, is the same thing mirrored)
        const over=S.cam.pitch>Math.PI/2, q=over?Math.PI-S.cam.pitch:S.cam.pitch;
        const q2=need<0.999?Math.min(1.55,Math.max(q,Math.asin(Math.max(-1,need)))):1.55;
        S.cam.pitch=over?Math.PI-q2:q2; } } }

  // precipitation round the camera, near the ground
  const P=W.precip, now_=performance.now(), dt=Math.min(0.1,(now_-lastNow)/1000); lastNow=now_;
  precip.visible=!inSpace&&!!P&&opt.precip&&camAlt<P.maxAlt&&g>0.5&&!reduceMotion()&&st.snowy!==false;
  if(precip.visible){ const pm=precip.material; pm.color.set(P.color); pm.size=P.size; pm.opacity=P.opacity;
    precip.position.copy(camera.position); precip.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),new THREE.Vector3(...upG));
    const p=pg.attributes.position.array, f0=P.fall[0], f1=P.fall[1]-P.fall[0];
    for(let i=0;i<PRECIP_N;i++){ p[i*3+1]-=dt*(f0+f1*(i%7)/6); p[i*3]+=dt*Math.sin(now_*0.0004+i)*P.drift; if(p[i*3+1]<-300) p[i*3+1]+=600; }
    pg.attributes.position.needsUpdate=true; }

  if(panel&&now_-panelT>200){ panelT=now_; ui.tick(sinEl); }
}

// ------------------------------------------------------------------ the panel on the map
const ui=(()=>{
  const css=document.createElement("style"); css.textContent=`
  .c3d{position:absolute;right:16px;bottom:64px;width:min(300px,calc(100% - 32px));padding:12px 14px;display:flex;flex-direction:column;gap:10px;z-index:6;pointer-events:auto}
  .c3d[hidden],.c3d [hidden]{display:none!important}
  .c3d .h{display:flex;align-items:baseline;gap:8px}.c3d .h b{font:600 15px var(--display)}.c3d .h .muted{font-size:12px}
  .c3d .h .x{margin-left:auto;background:none;border:0;color:var(--ink-2);font-size:18px;line-height:1;cursor:pointer}
  .c3d .lbl{font:600 10.5px var(--display);letter-spacing:.14em;text-transform:uppercase;color:var(--ink-2)}
  .c3d .clock{display:flex;align-items:baseline;gap:8px}.c3d .clock span.v{font:600 19px var(--display);font-variant-numeric:tabular-nums}
  .c3d .chip{padding:1px 8px;border-radius:10px;border:1px solid rgba(127,231,255,.35);color:#cfe9ff;font-size:11.5px}
  .c3d .chip.pv{border-color:rgba(242,193,78,.6);color:#f2d38a}
  .c3d .sunl{font-size:12px;color:var(--ink-2)}
  .c3d input[type=range]{width:100%;accent-color:var(--route)}
  .c3d .row{display:flex;gap:12px;align-items:center;flex-wrap:wrap;font-size:13px}.c3d .row label{display:flex;gap:6px;align-items:center;cursor:pointer}
  .c3d .views{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px}
  .c3d .views button{font:500 12px var(--text,inherit);color:var(--ink);background:rgba(75,141,255,.08);border:1px solid var(--line-2);border-radius:7px;padding:6px 2px;cursor:pointer}
  .c3d .views button:hover{border-color:rgba(127,231,255,.5)}
  .c3d .note{font-size:11.5px;color:var(--dim)}
  .c3d .h .up{background:none;border:1px solid var(--line-2);border-radius:6px;color:var(--ink-2);font-size:11.5px;padding:1px 7px;cursor:pointer;margin-left:auto}
  .c3d .h .up+.x{margin-left:4px}
  .c3d-mini{position:absolute;right:16px;bottom:64px;z-index:6;display:flex;align-items:center;gap:7px;padding:7px 12px;cursor:pointer;
    font:600 13px var(--display);color:var(--ink);pointer-events:auto}
  .c3d-mini[hidden]{display:none!important}
  .c3d-mini:hover{border-color:rgba(127,231,255,.5)}
  .c3d-mini .ic{font-size:14px;color:#9fd8ff}`;
  document.head.appendChild(css);
  const el=document.createElement("div"); el.className="card c3d"; el.id="city3d"; el.hidden=true;
  el.innerHTML=`<div class="h"><b id="c3d-name">City</b><span class="muted" id="c3d-kind">3D city</span><button class="up" id="c3d-up" title="Leave the 3D view and fly back up">Fly up</button><button class="x" id="c3d-x" title="Hide this panel (the city stays)" aria-label="Hide this panel">×</button></div>
    <div><div class="lbl">Local time</div><div class="clock"><span class="v" id="c3d-clock">–</span><span class="chip" id="c3d-mode">Live</span></div></div>
    <input type="range" id="c3d-t" min="0" max="24" step="0.05" aria-label="Preview another time of day">
    <div class="sunl" id="c3d-sun"></div>
    <div class="row"><label id="c3d-precip-l"><input type="checkbox" id="c3d-precip" ${opt.precip?"checked":""}> <span>Snowfall</span></label><label id="c3d-haze-l"><input type="checkbox" id="c3d-haze" ${opt.haze?"checked":""}> Haze</label>
      <button class="btn small" id="c3d-live" hidden>Back to live</button></div>
    <div class="views" id="c3d-views"></div>`;
  ($("mapwrap")||document.body).appendChild(el);
  // × tucks the panel away to a small button in its corner (the city stays, with the whole view to itself);
  // the button brings it back. "Fly up" leaves the 3D view, as × used to.
  const mini=document.createElement("button"); mini.className="card c3d-mini"; mini.hidden=true; mini.title="Show the 3D city panel";
  mini.innerHTML=`<span class="ic">▣</span><span id="c3d-mini-name">City</span>`;
  ($("mapwrap")||document.body).appendChild(mini);
  let tucked=false;
  const place=()=>{ el.hidden=!cur||tucked; mini.hidden=!cur||!tucked; };
  mini.onclick=()=>{ tucked=false; place(); };
  const q=s=>el.querySelector(s);
  let cur=null, dragging=false, lastSin=0;
  const slider=q("#c3d-t");
  slider.addEventListener("pointerdown",()=>dragging=true); window.addEventListener("pointerup",()=>dragging=false);
  slider.addEventListener("input",()=>{ if(!cur) return; const L=cur.loc(), B=S.bodyMap[cur.C.body]; if(!L||!B) return;
    const live=localTime(L,now()); if(!live) return;
    const dh=((+slider.value-live.h)%24+36)%24-12;                                    // shortest way round the clock
    S.timeShift=dh/24*B.period*3600; tick(); });
  q("#c3d-live").onclick=()=>{ S.timeShift=0; tick(); };
  q("#c3d-precip").onchange=e=>opt.precip=e.target.checked;
  q("#c3d-haze").onchange=e=>opt.haze=e.target.checked;
  q("#c3d-x").onclick=()=>{ tucked=true; place(); };
  // up to the planet (or moon) itself, as Fly to on it: centred, and orbit circles it. (Flying to the city from
  // far out left the city in the middle, so orbit still turned round it, like on the ground.)
  q("#c3d-up").onclick=()=>{ if(!cur) return; focusBody(cur.C.body); };
  q("#c3d-views").onclick=e=>{ const b=e.target.closest("[data-v]"); if(b&&cur) cur.go(b.dataset.v); };
  function tick(sinEl){ if(sinEl!=null) lastSin=sinEl; if(!cur) return; const L=cur.loc(); if(!L) return;
    const shift=S.timeShift||0, lt=localTime(L,now()+shift);
    if(!lt){ const e=Math.round(Math.asin(Math.max(-1,Math.min(1,lastSin)))*180/Math.PI), Bn=cur.C.body;
      q("#c3d-clock").textContent=`${e>=0?"☀":"☾"} Fixed`; q("#c3d-mode").textContent="No day"; q("#c3d-live").hidden=true;
      q("#c3d-sun").textContent=`${Bn} doesn't rotate like a planet and the sun stays fixed at ${Math.abs(e)}° ${e>=0?"above":"below"} the horizon.`; return; }
    q("#c3d-clock").textContent=`${lt.day?"☀":"☾"} ${fmtClock(lt.h)}`;
    const m=q("#c3d-mode"); m.textContent=shift?"Preview":"Live"; m.classList.toggle("pv",!!shift);
    q("#c3d-live").hidden=!shift;
    if(!dragging) slider.value=lt.h.toFixed(2);
    const e=Math.round(Math.asin(Math.max(-1,Math.min(1,lastSin)))*180/Math.PI);
    q("#c3d-sun").textContent=`Sun ${Math.abs(e)}° ${e>=0?"up":"below the horizon"}${lt.polar?"":` · ${lt.day?"sunset":"sunrise"} in ~${fmtMins(lt.mins)}`}${shift?` · live: ${fmtClock(localTime(L,now()).h)}`:""}`; }
  function views(st){ if(st!==cur&&st!==owner) return; const v=st?.model?.views;
    q("#c3d-views").innerHTML=v?Object.entries(v).map(([k,x])=>`<button data-v="${k}">${esc(x.label)}</button>`).join(""):""; }
  function show(st){ cur=st; place(); if(!st) return;
    q("#c3d-name").textContent=st.C.city; mini.querySelector("#c3d-mini-name").textContent=st.C.city; q("#c3d-kind").textContent=st.C.world?"3D terrain":"3D city";
    const P=st.W.precip; q("#c3d-precip-l").hidden=!P; if(P) q("#c3d-precip-l span").textContent=P.label;
    q("#c3d-haze-l").hidden=!st.W.haze; q("#c3d-precip").checked=opt.precip; q("#c3d-haze").checked=opt.haze;
    const B=S.bodyMap[st.C.body]; slider.hidden=!(B?.period>0);                    // a body that doesn't turn: its time never changes
    views(st); tick(); }
  return {show,tick,views};
})();

// ------------------------------------------------------------------ getting a city ready ahead of time
// Everything that would otherwise happen on the way down (and make the glide stutter): the city's model
// and its close-up versions, the planet's ground round it, the shaders for the city's light and haze,
// and its geometry sent to the graphics card. Used by the demo, behind its title card.
// Without the demo: a city is built in the background once you're within its buildDist (900 km), well before
// you reach it, but its shaders were compiled and its models sent to the graphics card only on the frame it first
// showed: the stutter flying in. Now both start as soon as it's built: the shaders compiled where the browser can
// in the background (as for the demo, without its one big draw), and the models sent over a few a frame.
function readySoon(st){ if(!st.root||st.readied===st.root) return; st.readied=st.root;
  const root=st.root;
  (async()=>{ try{ await until(()=>!camBusy(),120000); await warm(st,{draw:false}); }catch(_){} if(st.root===root) uploadSoon(root,{city:true});
    // a city on a planet with real terrain (New Babbage on microTech): that ground, built round the city now,
    // while you're still far off. It was built the first time you dropped low over the planet, mid-flight down
    // to the city. (Once built, a flight doesn't rebuild it: see measure.)
    try{ const B=S.bodyMap[st.C.body], L=S.locMap[st.C.city];
      if(B&&L?.pos&&B.kind!=="asteroid"&&terrainIndex?.includes(B.name)){ const w=worldFor(B.name);
        if(!w.built&&!w.building){ const r=Math.hypot(...L.pos); w.want=L.pos.map(v=>v/r*B.radius); w.build(); } } }catch(_){} })(); }
const until=(ok,ms=90000)=>new Promise(r=>{ const t0=performance.now(), f=()=>ok()||performance.now()-t0>ms?r():setTimeout(f,150); f(); });
const prepared={};
function prepare(name){
  return prepared[name]||(prepared[name]=(async()=>{
    const st=cities.find(c=>!c.C.world&&c.C.city===name); if(!st) return null;
    const B=S.bodyMap[st.C.body], L=S.locMap[st.C.city];
    if(!st.built){ if(!st.building) st.build(); await until(()=>st.built||!st.building); }
    if(!st.built) return null;
    if(st.model?.ready) await Promise.race([st.model.ready, new Promise(r=>setTimeout(r,60000))]);
    // the planet's own ground, built round the city (as it would be once you're looking at it)
    if(B&&L?.pos&&B.kind!=="asteroid"&&terrainIndex?.includes(B.name)){ const w=worldFor(B.name);
      if(!w.built&&!w.building){ const r=Math.hypot(...L.pos); w.want=L.pos.map(v=>v/r*B.radius); w.build(); }
      await until(()=>w.built||!w.building); }
    await warm(st); return st; })());
}
// Compile every city's shaders for how they'll be drawn (sky light, haze, sun shadows on and off) and
// upload their geometry, by drawing them once now. The screen is covered (the demo's title card) while
// this runs; the next frame draws over it.
// Only the city being got ready (st): warming every city redrew all of them at once (New Babbage's 64M
// triangles again when Area 18 was got ready, while the map was on screen in the demo).
async function warm(only=null,{draw=true}={}){
  const mine=st=>!only||st===only||(st.C.world&&st.C.body===only.C.body);     // (and its planet's terrain)
  // the shaders first, compiled in the background where the browser can (compileAsync), then one quick draw
  // of each lighting setup to send the geometry to the graphics card
  // fogOn: with the haze or without it. They're different shaders, and haze is off unless you turn it on, so
  // warming up only the hazy ones left the clear ones to compile mid-flight: a freeze on the way down to the
  // first city of a session (New Babbage in the demo), but not the next ones, which use the same shaders.
  const setUp=(fogOn=true)=>{ const undo=[], fog0=scene.fog, hadHemi=!!hemi.parent, sh=sun.castShadow, sv=[dome.visible,precip.visible];
    for(const st of cities) if(st.root&&mine(st)){ undo.push([st.root,st.root.visible]); st.root.visible=true; }
    const culled=[]; for(const st of cities) if(st.root&&mine(st)) st.root.traverse(o=>{ if((o.isMesh||o.isPoints)&&o.frustumCulled){ o.frustumCulled=false; culled.push(o); } });
    scene.fog=fogOn?fog:null; if(!hadHemi) scene.add(hemi); dome.visible=true; precip.visible=true;
    return ()=>{ scene.fog=fog0; if(!hadHemi) scene.remove(hemi); sun.castShadow=sh; [dome.visible,precip.visible]=sv;
      for(const [r,v] of undo) r.visible=v; for(const o of culled) o.frustumCulled=true; }; };
  try{
    // shaders handed to the driver, then waited for without blocking (where the browser compiles them in the
    // background: KHR_parallel_shader_compile, which Chrome and Edge's WebView have), up to 8 s
    const mats=new Set();
    // (the way it will be drawn goes last: the wait below checks each material's most recent shader)
    // (without the demo's draw: only the city's own models are gone through, lit by the scene's lights. Going
    // through every object on the map, four times over, was itself a stall on the way in.)
    const what=!draw&&only?.root?only.root:scene;
    for(const fz of [!opt.haze,!!opt.haze]) for(const s of [false,true]){ const undo=setUp(fz); try{ sun.castShadow=s; const got=renderer.compile(what,camera,scene); if(got) for(const m of got) mats.add(m); } finally{ undo(); } }
    const ready=m=>{ try{ const pr=renderer.properties.get(m)?.currentProgram; return !pr||typeof pr.isReady!=="function"||pr.isReady(); }catch(_){ return true; } };
    const t0=performance.now(); while(performance.now()-t0<8000&&[...mats].some(m=>!ready(m))) await new Promise(r=>setTimeout(r,50));
    // then one draw of each lighting setup, to send the geometry to the graphics card
    // (drawn the way it will be: with the haze only if it's on). Only behind the demo's title card: on screen,
    // the models are sent a few a frame instead (readySoon, uploadSoon).
    if(draw){ for(const s of [false,true]){ const undo=setUp(!!opt.haze); try{ sun.castShadow=s; if(s) renderer.shadowMap.needsUpdate=true; renderer.render(scene,camera); } finally{ undo(); } await tick(); }
      for(const st of cities) if(st.root&&mine(st)) uploadDone(st.root); }
  }catch(e){ console.warn("3D city warm-up",e); }
}

// ------------------------------------------------------------------ hook up with the map
// One entry in index.html's 3D-city registry stands for all of them.
const cityNamed=name=>cities.find(c=>!c.C.world&&c.C.city===name);
window.City3D={define, get cities(){ return cities.map(c=>c.C.city); }, prepare,
  model:name=>cityNamed(name)?.model||null,                  // what the city's file returned (views, tour...)
  go:(name,v,o)=>cityNamed(name)?.go(v,o), aim:(name,v)=>cityNamed(name)?.aim(v)};
const forPlace=name=>cities.find(st=>!st.C.world&&st.C.places.includes(name)&&!S.bodyMap?.[st.C.body]?.rockFit);
window.registerCity3D({name:"3D cities", update,
  has:name=>!!forPlace(name), titleFor:name=>forPlace(name)?.C.city, open:name=>forPlace(name)?.open(name),
  closeDist:name=>forPlace(name)?.C.focusDist||null,         // how far out "go to" a place stops (a city's focusDist)
  get active(){ return panel; },
  get inCity(){ return !!(panel&&owner&&!owner.C.world); },
  // A city that floats high above its planet's surface (Orison, ~79 km up): the height of its floor, for the
  // map's zoom and drag to work at (they aimed at the planet's surface far below it, so one notch of the wheel
  // flew the camera kilometres away and the city was out of view at once). null for everywhere else.
  groundAlt(body){ const st=owner; return st&&!st.C.world&&st.C.body===body&&st.r>0.5&&Number.isFinite(st.model?.floorAlt)?st.model.floorAlt:null; }});    // down in a city itself (the map hides its distance rings then)
})();
