// Map data (cities/, citylights/, planets/, terrain/, onyx/) is hosted on the Quantum server. The app downloads
// each file when it's first needed, checks it against the server's manifest, caches it, and serves it to
// the map from a local address. qLoadAsset("terrain/Hurston.js") loads one; if that has nothing (no app
// side yet, offline without a cached copy), it falls back to the copy in this ui folder, if there is one.
(function(){
  let base=null;
  // The address, once the app has said what it is. It gets 10 s: a slow start used to end here for good, with every
  // map file of the session looked for in this ui folder, where a release has none (planets in their stand-in look
  // until the next restart). Now only the files asked for in those 10 s go that way, and the next one asks again.
  const getBase=()=>base||(base=new Promise(res=>{ let settled=false;
    const done=b=>{ if(settled) return; settled=true; if(!b) base=null; res(b||""); };
    const go=()=>{ try{ window.pywebview.api.assets_base().then(done,()=>done("")); }catch(e){ done(""); } };
    if(window.pywebview?.api?.assets_base) go(); else window.addEventListener("pywebviewready",go,{once:true});
    setTimeout(()=>done(""),10000); }));
  window.qAssetsBase=getBase;
  const tag=src=>new Promise(res=>{ const s=document.createElement("script"); s.src=src; s.async=true;
    // once it has run, its tag goes: what it set up stays (window.QCITY...), and the file's text (tens of MB
    // for a city) isn't kept in the page for the rest of the session
    s.onload=()=>{ s.remove(); res(true); }; s.onerror=()=>{ s.remove(); res(false); }; document.head.appendChild(s); });
  // Status pill while files download (the first visit to a city can be tens of MB): what it is and how far.
  const LISTS={cities:"3D cities list",terrain:"terrain list",planets:"planet surfaces list",citylights:"city lights list",stations:"stations list",outposts:"outposts list",onyx:"Onyx floor plans"};
  const nice=p=>{ const m=p.match(/^(\w+)\/(.+?)(\.near)?\.js$/); if(!m) return p; if(m[2]==="index") return `${LISTS[m[1]]||m[1]+" list"} (${p})`;
    const n=decodeURIComponent(m[2]).replace(/([a-z])([A-Z])/g,"$1 $2");
    return {cities:`${n} 3D city${m[3]?" (close-up detail)":""}`, terrain:`${n} terrain`, planets:`${n} surface map`, citylights:`${n} city lights`, onyx:"Onyx Facility floor plans"}[m[1]]||n; };
  const mb=b=>(b/1048576).toFixed(b<10485760?1:0);
  let pending=0, polling=false, pill=null, hideT=0;
  const showPill=html=>{ if(!pill){ pill=document.createElement("div"); pill.id="dl-pill";
      const host=document.getElementById("mapwrap"); pill.style.cssText=(host?"position:absolute;":"position:fixed;")+"left:50%;bottom:64px;transform:translateX(-50%);z-index:60;min-width:300px;max-width:min(520px,90vw);padding:10px 14px;border-radius:10px;background:rgba(10,18,32,.92);border:1px solid rgba(127,231,255,.35);box-shadow:0 10px 30px rgba(0,0,0,.45);color:#dbe8ff;font:13px Inter,'Segoe UI',sans-serif;pointer-events:none;transition:opacity .3s";
      (host||document.body).appendChild(pill); }   // centred on the map, not the whole window
    clearTimeout(hideT); holdUntil=0; pill.innerHTML=html; pill.style.opacity="1"; };
  let holdUntil=0;     // a "couldn't download" note stays up a while even after loading stops
  const hidePill=(ms=0)=>{ ms=Math.max(ms,holdUntil-Date.now()); clearTimeout(hideT); hideT=setTimeout(()=>{ if(pill) pill.style.opacity="0"; },ms); };
  const poll=async()=>{ if(polling) return; polling=true;
    try{ while(pending>0){ let st=null; try{ st=await window.pywebview.api.assets_progress(); }catch(e){}
        const a=st?.active||[];
        if(a.length){ const done=a.reduce((s,x)=>s+x.done,0), total=a.reduce((s,x)=>s+x.total,0), pct=total?Math.min(100,done/total*100):0;
          const big=a.slice().sort((x,y)=>y.total-x.total)[0];
          showPill(`<div style="display:flex;justify-content:space-between;gap:12px;margin-bottom:7px"><span>Downloading <b>${nice(big.path)}</b>${a.length>1?` <span style="opacity:.7">+${a.length-1} more</span>`:""}</span><span style="opacity:.8;font-variant-numeric:tabular-nums;white-space:nowrap">${mb(done)} / ${mb(total)} MB</span></div>
            <div style="height:5px;border-radius:3px;background:rgba(127,231,255,.15);overflow:hidden"><i style="display:block;height:100%;width:${pct.toFixed(1)}%;background:linear-gradient(90deg,#3ccf6e,#7fe7ff);transition:width .3s"></i></div>
            <div style="margin-top:6px;font-size:11.5px;opacity:.65">First time only: it's kept on this PC after this.</div>`); }
        else hidePill(400);
        await new Promise(r=>setTimeout(r,400)); }
    } finally { polling=false; hidePill(400); } };
  // ---- read in the background. A map data file is a script, and a <script> tag reads and runs the whole thing on
  // the page's own thread: for a city's close-up file (New Babbage's is 63 MB) that held up the map for a good
  // fraction of a second, mid-flight. Instead a worker reads it, the models' packed data (base64 text) is turned
  // into plain binary there, and that's handed over without being copied: the map's thread only takes the result.
  // Whatever the file sets (window.QCITY["New Babbage"], ...) ends up just as the <script> tag left it, except
  // that the packed fields arrive already unpacked (an ArrayBuffer instead of text: the city, station and
  // terrain code takes either). Anything a worker can't do falls back to the <script> tag.
  const WORKER=`self.window=self;
const B64={QCITY:["inst","b64","lights"],QCITYNEAR:[],QSTATION:["inst","lights"],QTERRAIN:["b64"]};
onmessage=e=>{ const keep=new Set(Object.getOwnPropertyNames(self)), tr=[];
  try{ importScripts(e.data.url); }catch(err){ postMessage({ok:false,error:String(err&&err.message||err)}); return; }
  const dec=s=>{ const b=atob(s), u=new Uint8Array(b.length); for(let i=0;i<b.length;i++) u[i]=b.charCodeAt(i); tr.push(u.buffer); return u.buffer; };
  const out={};
  for(const k of Object.getOwnPropertyNames(self)){ if(keep.has(k)) continue; const v=self[k]; out[k]=v;
    if(!(k in B64)||!v||typeof v!=="object") continue;
    for(const T of Object.values(v)){ if(!T||typeof T!=="object") continue;
      for(const f of B64[k]) if(typeof T[f]==="string") T[f]=dec(T[f]);
      if(T.meshes&&typeof T.meshes==="object") for(const m of Object.values(T.meshes)) if(m&&typeof m==="object"){
        if(typeof m.v==="string") m.v=dec(m.v); if(typeof m.i==="string") m.i=dec(m.i); } } }
  try{ postMessage({ok:true,out},tr); }catch(err){ postMessage({ok:false,error:String(err&&err.message||err)}); } };`;
  let workerUrl=null;
  const viaWorker=src=>new Promise(res=>{ let w=null;
    try{ if(typeof Worker==="undefined") return res(null);
      workerUrl=workerUrl||URL.createObjectURL(new Blob([WORKER],{type:"text/javascript"}));
      w=new Worker(workerUrl); }catch(e){ return res(null); }
    const done=v=>{ try{ w.terminate(); }catch(_){} res(v); };
    w.onmessage=e=>{ const d=e.data;
      if(!d?.ok) return done(null);
      try{ for(const [k,v] of Object.entries(d.out)){
          // (several files add to one object, QCITY holding every city: merged in, not replaced)
          if(v&&typeof v==="object"&&!Array.isArray(v)&&window[k]&&typeof window[k]==="object"&&!Array.isArray(window[k])) Object.assign(window[k],v);
          else window[k]=v; }
        done(true); }catch(e){ done(null); } };
    w.onerror=e=>{ try{ e.preventDefault(); }catch(_){} done(null); };
    w.postMessage({url:new URL(src,location.href).href}); });
  // the worker first; the <script> tag if it can't (or the file didn't load there: tried once more as a tag)
  const load=async src=>{ const r=await viaWorker(src); return r===true?true:tag(src); };
  const told=new Set();
  window.qLoadAsset=async path=>{ const b=await getBase(); if(!b) return load(path);
    pending++; if(window.pywebview?.api?.assets_progress) poll();
    try{ if(await load(b+path)){ told.delete(path); return true; }
      if(await tag(path)) return true;        // a copy in the ui folder (development)
      if(told.has(path)) return false;         // (tried again later on, map3d.js mapAgain: said once, not each time)
      told.add(path);
      try{ window.pywebview.api.js_error("map data",`Couldn't load ${path}: see quantum_errors.log for why (not in the server's manifest.json, or the download failed)`); }catch(e){}
      showPill(`Couldn't download <b>${nice(path)}</b>. Check your connection; Quantum will try again next time it's needed.`); holdUntil=Date.now()+7000; hidePill(7000);
      return false; }
    finally{ pending--; } };
})();

// =================================================================== pictures from this PC
// Every card picture (they're all loading="lazy") is pointed at the app's own copy as it's put on the page, before the
// browser starts loading it: a lazy picture only starts once it's near the view, after the script that added it is
// done, and this runs in between. The app downloads each once, in a sensible size, and serves it from disk after that
// (desktop/pics.py). The original address stays in data-qsrc. The ones further down the page are fetched ahead.
//   qPicUrl(url)     the address to load a picture from now (the web's own until the app has said where its copies are)
//   qPicOf(img)   the original address of a picture on the page
//   qPicStore     what's been learnt about pictures, kept between launches: which picture an item has (so its card shows
//                 it at once instead of a placeholder while the name is looked up), and which ones have a sharper copy
(function(){
  let bases=[], hosts=[]; const warmed=new Set(), want=new Set(); let warmT=0;
  const hostOk=u=>{ try{ const h=new URL(u).hostname.toLowerCase(); return hosts.some(x=>h===x||h.endsWith("."+x)); }catch(_){ return false; } };
  const hash=s=>{ let h=0; for(let i=0;i<s.length;i++) h=(h*31+s.charCodeAt(i))|0; return h>>>0; };
  window.qPicUrl=u=>bases.length&&typeof u==="string"&&u.startsWith("https://")&&u.length<1400&&hostOk(u)?bases[hash(u)%bases.length]+encodeURIComponent(u):u;
  window.qPicOf=im=>im?.dataset?.qsrc||im?.getAttribute?.("src")||"";
  // ---- kept between launches (not under a "q-" name: those go into the settings backup, and this is only a cache)
  const LS="picstore.v1", DAY=864e5; let P={at:Date.now(),names:{},gear:{},hi:{}};
  try{ const v=JSON.parse(localStorage.getItem(LS)||"null"); if(v?.names&&v.gear&&v.hi&&Date.now()-v.at<21*DAY) P=v; }catch(_){}
  let saveT=0; const save=()=>{ clearTimeout(saveT); saveT=setTimeout(()=>{ try{ localStorage.setItem(LS,JSON.stringify(P)); }catch(_){ P={at:Date.now(),names:{},gear:{},hi:{}}; } },2000); };
  window.qPicStore={ get:(k,n)=>P[k][n], all:k=>({...P[k]}),
    put(k,o){ let n=0; for(const [a,b] of Object.entries(o||{})) if(P[k][a]!==b&&(b||k==="hi"||a in P[k])){ if(b||k==="hi") P[k][a]=b||0; else delete P[k][a]; n++; } if(n) save(); },
    clear(){ P={at:Date.now(),names:{},gear:{},hi:{}}; save(); } };
  // ---- as pictures arrive on the page
  const swap=im=>{ if(im.dataset.qsrc) return; const u=im.getAttribute("src"); if(!u||!u.startsWith("https://")) return;
    const best=P.hi[u]||u, to=qPicUrl(best); if(to===u) return;
    im.dataset.qsrc=best; im.src=to; if(!warmed.has(best)){ want.add(best); if(!warmT) warmT=setTimeout(warm,1200); } };
  function warm(){ warmT=0; const L=[...want]; want.clear(); for(const u of L) warmed.add(u); try{ window.pywebview.api.pics_warm(L); }catch(_){} }
  const scan=n=>{ if(n.nodeType!==1) return; if(n.tagName==="IMG"){ if(n.loading==="lazy") swap(n); }
    else for(const im of n.querySelectorAll('img[loading="lazy"]')) swap(im); };
  new MutationObserver(L=>{ if(bases.length) for(const m of L) for(const n of m.addedNodes) scan(n); }).observe(document.documentElement,{childList:true,subtree:true});
  const ask=async(n=0)=>{ let r=null; try{ r=await window.pywebview?.api?.pics_base?.(); }catch(_){}
    if(r?.ok&&r.bases?.length&&Array.isArray(r.hosts)){ hosts=r.hosts; bases=r.bases; scan(document.documentElement); }
    else if(n<5) setTimeout(()=>ask(n+1),3000); };
  if(window.pywebview?.api?.pics_base) ask(); else window.addEventListener("pywebviewready",()=>ask(),{once:true});
})();
