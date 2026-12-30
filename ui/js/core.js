// Quantum UI: Constants, the shared state S, small helpers (api(), qFetch) and math.
// One of several classic scripts sharing one global scope; index.html loads them in order.
"use strict";
// The button style picked in Settings > Window (none: Quantum's own), on before anything is drawn
const BTN_STYLES=[["","A. Classic","Rounded Buttons / No Capitalization"],["a","B. HUD Chamfer","Capitalization"],["b","C. RSI Launcher Outline","Capitalization"],
  ["c","D. Angled","Capitalization"],["d","E. Bracketed Glass","Targeting Corners / Capitalization"]];
// HUD Chamfer until you pick another; "cur" is Classic, picked. (An empty value saved by an earlier build counts as
// not picked, so it moves to HUD Chamfer too.)
function btnStyle(){ try{ const v=localStorage.getItem("q-btnstyle"); if(v==="cur") return ""; return v&&BTN_STYLES.some(x=>x[0]===v)?v:"a"; }catch(_){ return "a"; } }
function setBtnStyle(v){ try{ localStorage.setItem("q-btnstyle",v||"cur"); }catch(_){}
  if(v) document.body.dataset.bs=v; else delete document.body.dataset.bs; }
if(btnStyle()) document.body.dataset.bs=btnStyle();
// =================================================================== constants
const TYPES = {
  city:{label:"Cities",one:"City",color:"#eef3fb",def:true}, station:{label:"Stations",one:"Station",color:"#f2c14e",def:true},
  outpost:{label:"Outposts",one:"Outpost",color:"#7fd18b",def:true}, cave:{label:"Caves",one:"Cave",color:"#c9a27a",def:false},
  wreck:{label:"Wrecks",one:"Wreck",color:"#b98cf0",def:false}, field:{label:"Mining & clouds",one:"Mining area",color:"#8fb3d9",def:false},
  comm:{label:"Comm arrays",one:"Comm array",color:"#7fc6d9",def:false}, jump:{label:"Gateways",one:"Gateway (jump point)",color:"#c9a7ff",def:true},
  poi:{label:"Other",one:"Point of interest",color:"#a9b6cc",def:false}, om:{label:"Orbital markers",one:"Orbital marker",color:"#9db3dc",def:false},
  lpoint:{label:"Lagrange points",one:"Lagrange point",color:"#7684a0",def:true},
};
// Wikelo's emporiums are stations (their cards, 3D models and routes work as stations do), with a Layers
// switch of their own under Stations so they can be hidden without hiding every station
const isWikelo=L=>!!L&&/wikelo/i.test(L.name||"");
const PADS = ["unknown","none","vehicle","small","medium","large","xl","hangar"];
const BODY_HSL = { Hurston:[32,38,46], ArcCorp:[14,52,48], microTech:[200,30,72], Crusader:[205,32,62], Arial:[20,45,45],
  Aberdeen:[45,40,48], Magda:[195,12,58], Ita:[40,18,52], Cellin:[48,12,55], Daymar:[30,40,52], Yela:[200,20,78], Calliope:[210,15,70],
  Clio:[190,22,76], Euterpe:[205,18,80], Lyria:[215,20,68], Wala:[25,25,50], Delamar:[25,12,42], Pyro1:[18,40,42], Monox:[35,12,52],
  Bloom:[95,22,44], Pyro4:[12,38,40], Pyro5:[24,45,55], Terminus:[205,14,62], Ignis:[12,55,45], Vatra:[28,25,50], Adir:[200,10,62],
  Fairo:[40,30,55], Fuego:[8,55,45], Vuur:[4,45,40], Stanton:[45,100,70], Pyrostar:[18,100,62] };
const GAS = new Set(["Crusader","Pyro5"]);
const ICY = new Set(["microTech","Yela","Clio","Euterpe","Calliope","Lyria","Terminus","Adir"]);

// =================================================================== state
const S = {
  bodies:[], bodyMap:{}, locs:[], locMap:{}, systems:["Stanton","Pyro","Nyx"], staticVersion:0, live:null,
  system:"Stanton", routeKey:"", contractsVersion:-1, wpKey:"",
  layers:{...Object.fromEntries(Object.entries(TYPES).map(([k,v])=>[k,v.def])), wikelo:true},   // wikelo: see isWikelo
  // Layers > Labels: names on the map can be turned off while the objects themselves stay (kept on this PC)
  labels:(()=>{ const d={bodies:true,places:true,waypoints:true,icons:true}; try{ return {...d,...JSON.parse(localStorage.getItem("q-labels")||"{}")}; }catch{ return d; } })(),
  show:{missions:true, waypoints:true, orbits:true, grid:(()=>{ try{ return localStorage.getItem("q-grid")==="1"; }catch{ return false; } })(), rings:(()=>{ try{ return localStorage.getItem("q-rings")!=="0"; }catch{ return true; } })(), sky:(()=>{ try{ return localStorage.getItem("q-sky")!=="0"; }catch{ return true; } })()},
  cam:{target:[0,0,0], dist:1e11, yaw:-1.2, pitch:0.9, lock:null}, focus:{kind:"system"}, anim:null,
  selected:null, picks:[], search:"", typeFilter:null, tab:"route", editing:null, autoSystem:true,
};
const $ = id => document.getElementById(id);
const api = () => window.pywebview.api;
// Opens a link in the browser. A page the wiki answers 404 for isn't opened: its button goes, with a word why.
async function openUrl(u){
  const r=await api().open_url(u); if(!r?.gone) return r;
  toast(r.error); if(r.down){ document.body.classList.add("wiki-down"); return r; }
  let st=$("wiki-gone"); if(!st){ st=document.createElement("style"); st.id="wiki-gone"; document.head.append(st); }
  const q=JSON.stringify(u); st.append(`button[data-ext=${q}],button[data-url=${q}],.wk-link[data-url=${q}]{display:none!important}\n`); return r; }
// A mouse button held (or just pressed): the timed redraws wait, so the button you're clicking isn't replaced mid-click
addEventListener("pointerdown",e=>{ S.ptrDown=true; S.ptrAt=Date.now(); S.ptrDetail=!!$("detail")?.contains(e.target); },true);
addEventListener("pointerup",()=>{ S.ptrDown=false; S.ptrAt=Date.now(); flushHeld(); },true);
addEventListener("pointercancel",()=>{ S.ptrDown=false; flushHeld(); },true);
// Moving or resizing the window from the title bar or its edges hands the mouse to Windows (desktop/frameless.py:
// ReleaseCapture), so the page never hears the button go up and S.ptrDown stayed true: the card's timed redraws
// stopped until the next click. The button counts as up again on any move without it, when the window loses focus,
// and after 2 s whatever happens (no click on the card lasts that long).
addEventListener("pointermove",e=>{ if(S.ptrDown&&!e.buttons){ S.ptrDown=false; flushHeld(); } },true);
addEventListener("blur",()=>{ if(S.ptrDown){ S.ptrDown=false; flushHeld(); } });
const ptrHeld=()=>S.ptrDown&&Date.now()-(S.ptrAt||0)<2000;
// The place card is redrawn whenever something it shows arrives (its services, the shop and trade lists, its
// photo, new map data) and every 2 s. A redraw between pressing and releasing the mouse swapped the tile you were
// clicking for a new copy, and the click was lost: on a fresh start, when all of those arrive in the first few
// seconds, the first click on Hospital, Rent Vehicles, Buy Armor... often did nothing. holdRedraw(key, fn) runs fn
// now, or, while a button is held down on the card, once it's released and the click has gone through.
const HELD=new Map();
function holdRedraw(key,fn){ if(ptrHeld()&&S.ptrDetail){ HELD.set(key,fn); if(!HELD.t) HELD.t=setTimeout(()=>{ HELD.t=0; S.ptrDown=false; flushHeld(); },2100); return true; }
  HELD.delete(key); fn(); return false; }
function flushHeld(){ clearTimeout(HELD.t); HELD.t=0; if(!HELD.size) return; const fns=[...HELD.values()]; HELD.clear();
  setTimeout(()=>{ for(const f of fns){ try{ f(); }catch(e){ console.error(e); } } },0); }   // after the click event
// ---- Asking the app for something and keeping the answer a while (qFetch)
// Only a good answer is kept: one that failed ({ok:false}, null, or an error) is asked for again next time instead
// of standing in for the real thing. The same question already on its way is shared rather than asked twice.
// force: ask again now. ttl: how long a good answer is kept (ms). ok: what counts as a good answer.
const QC={val:{},busy:{}};
function qFetch(key,fn,{ttl=60000,force=false,ok=v=>v!=null&&v.ok!==false}={}){
  const c=QC.val[key];
  if(!force&&c&&Date.now()-c.at<ttl) return Promise.resolve(c.v);
  if(QC.busy[key]&&!force) return QC.busy[key];
  const p=Promise.resolve().then(fn).then(v=>{ if(ok(v)) QC.val[key]={v,at:Date.now()}; else delete QC.val[key]; return v; })
    .finally(()=>{ if(QC.busy[key]===p) delete QC.busy[key]; });
  return QC.busy[key]=p; }
// Throw away kept answers (all of them with no keys): after signing out, a new key, a withdrawn report...
function qForget(...keys){ if(!keys.length){ QC.val={}; return; } keys.forEach(k=>{ delete QC.val[k]; }); }
// Your datarunner profile and trust status, kept in S for drawing
function drProfLoad(force){ return qFetch("drProf",()=>api().dr_profile(false),{ttl:60000,force})
  .then(p=>{ if(p?.ok){ S.drProf=p; S.drProfAt=Date.now(); } return p; }); }
function drTrustLoad(force){ return qFetch("drTrust",()=>api().trust_status(),{ttl:120000,force})
  .then(x=>{ if(x&&(x.ok||!S.drTrust?.ok)) S.drTrust=x; return x; }); }
// 3D cities: each one is its own optional file in ui/ (city3d-NewBabbage.js, ...) that registers itself here.
// A missing file just means no 3D for that city; nothing else depends on them.
const CITIES3D=[];
window.registerCity3D=c=>{ if(c&&!CITIES3D.includes(c)) CITIES3D.push(c); };
const city3dDown=()=>CITIES3D.some(c=>c.active);                    // down in one of them, at ground level
const city3dInCity=()=>CITIES3D.some(c=>c.inCity);                  // in a 3D city itself (not just a planet's terrain)
const city3dFor=name=>CITIES3D.find(c=>c.has(name))||null;
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const now = () => Date.now()/1000;
// The time the view was last drawn for: the clock plus the 3D city's time-of-day preview. Anything that turns
// the camera's target (where it was drawn) back into a spot on a planet must use this same time: with the live
// clock instead, a preview hours away turned the spot half-way round the planet (a click in Lorville while
// previewing the morning flew to the far side of Hurston), and even a slow frame moved it a few km.
const viewT = () => S.frameT ?? (now()+(S.timeShift||0));

// =================================================================== math
function fmtDist(m){
  if(m==null||!isFinite(m)) return "–"; const a=Math.abs(m);
  if(a<1e3) return `${m.toFixed(0)} m`; if(a<1e6) return `${(m/1e3).toFixed(a<1e4?2:1)} km`;
  if(a<1e9) return `${(m/1e6).toFixed(2)} Mm`; return `${(m/1e9).toFixed(3)} Gm`;
}
function bodyAngle(b,t){ let d=b.offset; if(b.period>0) d+=360*((t-b.epoch)/3600)/b.period; return ((d%360)+360)%360*Math.PI/180; }
function toGlobal(b,p,t){ const a=bodyAngle(b,t),c=Math.cos(a),s=Math.sin(a); return [b.center[0]+p[0]*c-p[1]*s, b.center[1]+p[0]*s+p[1]*c, b.center[2]+p[2]]; }
function toLocal(b,g,t){ const a=-bodyAngle(b,t),c=Math.cos(a),s=Math.sin(a),x=g[0]-b.center[0],y=g[1]-b.center[1]; return [x*c-y*s,x*s+y*c,g[2]-b.center[2]]; }
function globalPos(L,t){ if(!L.pos) return null; if(L.kind==="surface"){ const b=S.bodyMap[L.body]; if(b) return toGlobal(b,L.pos,t); } return L.pos; }
// Local solar time at a place on a planet or moon, from the same rotation the map uses: noon when the
// system's star is due overhead, a 24-hour clock per rotation (so "2 PM" means the same sun angle on
// every planet; the real minutes differ with each one's day length). Bodies spin about their z axis;
// Stanton's star sits ~12° off that plane, so sunrise and sunset shift with latitude like on Earth.
// Only as good as the planet's rotation alignment (community offset, or yours once calibrated).
// Where a place is, for a card's subtitle: " on Hurston", or " near Yela" for one stored on a moon but well above it
// (Grim HEX, in Yela's asteroid belt; orbital markers), or " in Stanton" for anything out in space
function locWhere(L){ if(!L) return ""; if(!L.body) return " in "+L.system;
  return (typeof isOrbital==="function"&&isOrbital(L)?" near ":" on ")+L.body; }
function localTime(L,t){
  if(!L||L.kind!=="surface"||!L.pos) return null;
  if(typeof isOrbital==="function"&&isOrbital(L)) return null;            // above the ground (Grim HEX): no local time
  const b=S.bodyMap[L.body]; if(!b||!(b.period>0)) return null;
  const star=S.bodies.find(x=>x.system===b.system&&x.kind==="star"); if(!star) return null;
  const g=globalPos(L,t), n=[g[0]-b.center[0],g[1]-b.center[1],g[2]-b.center[2]], s=[star.center[0]-b.center[0],star.center[1]-b.center[1],star.center[2]-b.center[2]];
  if(Math.hypot(n[0],n[1])<Math.hypot(...n)*0.02) return null;                // at a pole the clock means nothing
  let h=12+(Math.atan2(n[1],n[0])-Math.atan2(s[1],s[0]))/(2*Math.PI)*24; h=((h%24)+24)%24;
  const lat=Math.asin(n[2]/Math.hypot(...n)), dec=Math.asin(s[2]/Math.hypot(...s));
  const c=-Math.tan(lat)*Math.tan(dec), half=c>=1?0:c<=-1?12:Math.acos(c)*12/Math.PI;   // hours from noon to sunset
  const rise=12-half, set=12+half, day=half>=12||(h>=rise&&h<set);
  const next=half<=0||half>=12?null:day?set-h:(h<rise?rise-h:24-h+rise);       // local hours to sunset / sunrise
  return {h, day, polar:half<=0?"night":half>=12?"day":null, mins:next==null?null:next/24*b.period*60,
    period:b.period, calibrated:!!b.calibrated}; }
function fmtClock(h){ let m=Math.floor(h*60)%1440; const hh=Math.floor(m/60), mm=m%60;      // to the minute
  return `${(hh%12)||12}:${String(mm).padStart(2,"0")} ${hh<12?"AM":"PM"}`; }
const ltChip=lt=>`${lt.day?"☀":"☾"} ${fmtClock(lt.h)}`;
const ltRow=lt=>`≈ <b>${fmtClock(lt.h)}</b> <span class="muted">· ${lt.polar?(lt.polar==="day"?"sun never sets here":"sun never rises here"):`${lt.day?"sunset":"sunrise"} in ~${fmtMins(lt.mins)}`}</span>`;
// The card's clock ticks on its own, every second, whatever has focus. (The whole card is only redrawn
// every 2 s, and not while you're using something in it, so the time used to freeze after a click there.)
setInterval(()=>{ const sel=S.selected; if(sel?.kind!=="loc") return; const L=S.locMap[sel.name];
  const c=document.querySelector("#detail [data-lt-chip]"), r=document.querySelector("#detail [data-lt-row]"); if(!L||(!c&&!r)) return;
  const lt=localTime(L,now()); if(!lt) return;
  if(c){ const v=ltChip(lt); if(c.textContent!==v) c.textContent=v; }
  if(r){ const v=ltRow(lt); if(r.innerHTML!==v) r.innerHTML=v; } },1000);
function fmtMins(m){ m=Math.max(1,Math.round(m)); return m<60?`${m} min`:`${Math.floor(m/60)} h ${String(m%60).padStart(2,"0")} min`; }
function latLon(p){ const r=Math.hypot(p[0],p[1],p[2])||1e-9; return {lat:Math.asin(Math.max(-1,Math.min(1,p[2]/r)))*180/Math.PI, lon:-Math.atan2(p[0],p[1])*180/Math.PI}; }
const d3 = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
function slerpLocal(a,b,f,R){ // great-circle point between two body-local vectors, at radius R
  const la=Math.hypot(...a), lb=Math.hypot(...b); const ua=a.map(v=>v/la), ub=b.map(v=>v/lb);
  const dot=Math.max(-1,Math.min(1,ua[0]*ub[0]+ua[1]*ub[1]+ua[2]*ub[2])), om=Math.acos(dot);
  let p; if(om<1e-6) p=ua; else { const s=Math.sin(om), k1=Math.sin((1-f)*om)/s, k2=Math.sin(f*om)/s; p=[ua[0]*k1+ub[0]*k2, ua[1]*k1+ub[1]*k2, ua[2]*k1+ub[2]*k2]; }
  return p.map(v=>v*R);
}

// =================================================================== keeping your place in a redrawn box
// Windows that are drawn again every few seconds (the Route planned card, the aUEC balance changes…) used to jump
// back to the top of any list you'd scrolled, because setting innerHTML makes new elements. setHtmlKeepScroll
// skips the redraw when nothing changed, and otherwise puts every scrolled list back where you left it (found by
// its place in the tree, so it works for any window without ids).
// (A button the page disabled itself while it waits, e.g. "Planning…", always gets the fresh copy back.)
function setHtmlKeepScroll(root,html){ if(!root) return false;
  if(root._qHtml===html&&root.innerHTML&&!root.querySelector("button:disabled,input:disabled")) return false;
  const pathOf=el=>{ const p=[]; for(let e=el;e&&e!==root;e=e.parentElement) p.unshift([...e.parentElement.children].indexOf(e)); return p; };
  const saved=[...root.querySelectorAll("*")].filter(e=>e.scrollTop>0||e.scrollLeft>0).map(e=>[pathOf(e),e.scrollTop,e.scrollLeft]);
  const rt=root.scrollTop, rl=root.scrollLeft;
  root.innerHTML=html; root._qHtml=html;
  for(const [p,t,l] of saved){ let e=root; for(const i of p){ e=e?.children[i]; if(!e) break; } if(e){ e.scrollTop=t; e.scrollLeft=l; } }
  if(rt||rl){ root.scrollTop=rt; root.scrollLeft=rl; }
  return true; }
