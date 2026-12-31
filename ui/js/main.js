// Quantum UI: poll() (the app's live state, several times a second) and start-up. Loads last.
// One of several classic scripts sharing one global scope; index.html loads them in order.
"use strict";
async function poll(){
  const live=await api().get_live(); syncUexTabs(!!live.log?.uex_token); const prevSys=S.live?.player?.system||S.live?.where?.system; rockLive(live); S.live=live; S.liveAt=performance.now();
  // What re-frames the follow view: a new reading, a change of system, body or travel state, the next stop, and
  // (with a route, which is framed as you + the next stop) moving a fair way, so the frame keeps up as you fly.
  const pl=live.player, step=pl?.body?Math.max(5000,(S.bodyMap?.[pl.body]?.radius||1e6)*0.15):2e7;
  const moved=pl?(pl.local||pl.pos||[]).map(v=>Math.round(v/step)).join(","):"";
  const fk=JSON.stringify([pl?.fix_t, pl?.approx, pl?.system, pl?.body, live.travel?.state, live.travel?.place, live.route?.[0], live.guide?.name, (live.route?.length||live.guide)?moved:""]);
  // At most once every 8 s unless it's a fresh /showlocation: if something flips back and forth (where the log puts
  // you while you hover over a landing spot), the map doesn't keep zooming in and out with it.
  if(fk!==S.followKey){ const first=S.followKey===undefined, fresh=pl?.fix_t!==S.followFix; S.followKey=fk; S.followFix=pl?.fix_t;
    if(!first && S.follow && live.player){ const wait=fresh?0:8000-(performance.now()-(S.followAt||0));
      clearTimeout(S.followT);                    // held back: the latest one still happens once the 8 s are up
      S.followT=setTimeout(()=>{ S.followAt=performance.now(); if(S.follow&&S.live?.player) followNow(); },Math.max(50,wait)); } }
  // A fresh /showlocation while the Contracts tab is open recentres the map on you (and your next stop, if
  // there's a route), even when follow is off: it's how you check where you are against your objectives.
  { const fx=live.player?.fix_t||null; if(fx!==S.fixSeen){ const first=S.fixSeen===undefined; S.fixSeen=fx;
      // Guiding you to a waypoint: a fresh /showlocation turns following back on, so the map tracks you along the way
      // Any fresh /showlocation is you asking where you are: centre on it, and keep following from there
      if(!first&&fx&&!live.player?.approx){ if(!S.follow) setFollow(true); S.anim=null; setTimeout(followNow,60); } } }
  watchNewObjectives(live); try{ watchContractsNav(live); }catch(e){ console.warn("contracts nav",e); }
  // settings.json couldn't be read at start: say so once, long enough to read
  if(live.settings_note&&!S.settingsNoted){ S.settingsNoted=true; toast(live.settings_note); clearTimeout(toastT);
    toastT=setTimeout(()=>$("toast").classList.remove("show"),15000); }
  document.body.classList.toggle("wiki-down",!!live.wiki_down);   // hides the buttons to its item pages until it's back
  if(live.static_version!==S.staticVersion){ await loadStatic(); if(S.tab==="datarunner"&&S.dr?.view==="jobs") renderDrJobs(); }
  if(live.photos_version!==S.photosVersion){ const first=S.photosVersion===undefined; S.photosVersion=live.photos_version; if(!first) refreshPictures(); }
  if(live.trade_ver!==S.tradeVer){ const first=S.tradeVer===undefined; S.tradeVer=live.trade_ver;
    if(typeof runsSync==="function") runsSync(first); }                 // (says what the log moved along, trade.js)
  const here=live.player?.system||live.where?.system;
  // You changed system (went through a jump point): the map goes with you, even if you'd been looking at
  // another system (a cross-system contract's drop-off, a route preview). Following picks up from there.
  if(here && here!==prevSys){ renderSysSeg();
    if(prevSys){ S.autoSystem=true; if(here!==S.system) setSystem(here, !S.follow); if(S.follow&&live.player) setTimeout(followNow,80); }
    else if(S.autoSystem && here!==S.system) setSystem(here); }
  const rk=JSON.stringify([live.route,live.legs.map(x=>x&&Math.round(x/1000)),live.stop_roles,live.route_warning,Object.entries(live.no_qt||{}).map(([n,q])=>[n,q.contract,q.approach?.[0]?.name,Math.round((q.approach?.[0]?.ground||0)/1000)])]); if(rk!==S.routeKey){ S.routeKey=rk; renderRoute(); renderResults(); }
  const ck=JSON.stringify([live.contracts_version,live.route,live.contracts.map(c=>c.tracking&&[c.tracking.stage,Math.round((c.tracking.to_go||0)/100)])]);
  if(ck!==S.contractsKey||Math.round(live.now)%30===0){ S.contractsKey=ck; renderContracts(); }
  const ar=live.arrived; if(ar&&ar.at!==S.arrSeen){ if(S.arrSeen!==undefined) toast(ar.advanced?`Arrived at ${ar.place}${live.route.length?". Next: "+live.route[0]:". Route complete"}`:`Arrived at ${ar.place}`); S.arrSeen=ar.at; }
  try{ autoOpenCard(live); }catch(e){ console.warn("auto card",e); }
  try{ autoCloseCard(live); }catch(e){ console.warn("auto close card",e); }
  // the Vehicles list (ship photos for Org, Fleet, placards…) is fetched in the background soon after start, not when
  // a page first needs it
  if(!S.vehWarm&&typeof trLoadVehicles==="function"){ S.vehWarm=true; setTimeout(()=>{ if(!S.veh) trLoadVehicles().catch(()=>{}); },3000); }   // Settings > Placards: open the place's card on arrival
  renderHud(); renderStatus(); renderCapture(); renderWaypoints(false);
  try{ window.onyxTick?.(); }catch(e){ console.warn("onyx",e); }        // a /showlocation inside an Onyx Facility: its floor plans
  if(S.qVersion===undefined){ S.qVersion=""; api().update_status().then(st=>{ S.qVersion=st.current; S.qBuild=st.build||""; if(st.just_updated) toast(`Quantum updated to ${st.current}`); }); }
  if((live.update?.version||null)!==(S.updSeen||null)){ S.updSeen=live.update?.version||null; renderUpdateBar(); }
  if((live.game_update?.build||null)!==(S.gameUpdSeen||null)){ S.gameUpdSeen=live.game_update?.build||null; renderGameUpdate(); }
  S.drHasSecret=!!live.datarunner?.has_secret;
  if(S.pfSec!==S.drHasSecret){ const first=S.pfSec===undefined; S.pfSec=S.drHasSecret; if(!first){ S.drProf=null; qForget("drProf","drTrust"); setTimeout(()=>pfPrime(true).catch(()=>{}),300); } }   // key added or removed: the rail's picture
  { const dj=live.datarunner?.job, js=live.datarunner?.job_state;      // a screenshot from the hotkey
    if(dj&&dj!==S.drJobSeen&&!S.drWaiting&&(js==="done"||js==="error")){ S.drJobSeen=dj;
      if(js==="error") api().dr_job().then(j=>toast(j.error||"The screenshot failed")); } }
  try{ dspSync(live); }catch(e){ console.warn("services",e); }          // services on duty, your requests, the medic offer (dispatch.js)
  try{ navIconSync(live); }catch(_){}                                   // the guide over the game: the icon of where it points
  fmSync(live);                                                         // Friend Map: its count, and the list while open
  // A price alert went off (api_watch.py): a note, and the watchlist and the tab's count catch up
  if(live.watch?.notices&&typeof ntSync==="function") ntSync(live.watch.notices);        // the bell (notices.js)
  if(live.watch){ const wn=live.watch.note; if(wn&&wn.n!==S.paNoteN){ if(S.paNoteN!==undefined) toastLong(wn.text); S.paNoteN=wn.n; qForget("watch");
      paLoad(true).then(()=>{ syncWatchCount(); if(S.tab==="alerts"||S.tab==="calerts") renderAlerts(); }).catch(()=>{}); }
    else if(S.paNoteN===undefined) S.paNoteN=wn?.n??null;
    if(live.watch.n&&!S.pa) paLoad().then(syncWatchCount).catch(()=>{}); }
  // The shopping list changed in the background (a purchase in game ticked an item off)
  if(live.shopping) setCartCount(live.shopping.count);
  if(live.shopping&&live.shopping.ver!==S.shVer){ const first=S.shVer===undefined; S.shVer=live.shopping.ver;
    if(!first&&live.shopping.note&&live.shopping.note.n!==S.shNoteN){ S.shNoteN=live.shopping.note.n; toast(live.shopping.note.text); }
    if(first&&live.shopping.note) S.shNoteN=live.shopping.note.n;
    if(!first&&S.tab==="shopping") renderShopping(); }
  // The Quantum server going down or coming back (checked in the background, more often while it's down):
  // Settings shows the new state without being reopened, and a note says when it's back.
  if(live.server){ const ok=!!live.server.ok;
    if(S.srvOk!==undefined&&ok!==S.srvOk){
      if(ok) toast("Quantum server is back online");
      if(S.communityStatus) S.communityStatus={...S.communityStatus,ok,error:live.server.error};
      if(S.selected?.kind==="settings") keepScroll($("detail"),renderDetail);
      if(ok&&S.tab==="market") openMarket?.(); }
    S.srvOk=ok; }
  if(!S.bkNext||Date.now()>S.bkNext){ S.bkNext=Date.now()+15000;      // a background restore finished?
    api().backup_status().then(b=>{ if(b?.note){ toast(b.note); afterRestore(); } if(S.bk) S.bk=b; }); }
  if(S.drMapJob&&S.tab==="datarunner"&&S.dr?.view==="jobs"&&S.drMapJob.state==="go"&&S.drMapJob.arrived) drMapJobPaint();
  if(S.drAlignJob&&S.tab==="datarunner"&&S.dr?.view==="jobs"&&S.drAlignJob.arrived&&S.drAlignJob.state!=="sent") drAlignCheck();
  if(S.drPriceJob&&S.tab==="datarunner"&&S.dr?.view==="jobs"&&Date.now()-(S.drPjPaint||0)>20000){ S.drPjPaint=Date.now(); drPriceJobPaint(); }
  if(S.tab==="datarunner"&&S.dr&&(!!live.game_off)!==S.drGameOff){ S.drGameOff=!!live.game_off; drSyncInputs(); }
  const dq=live.datarunner?.seq; if(dq!==undefined&&dq!==S.drSeq){ const grew=S.drSeq!==undefined&&live.datarunner.shots>(S.drShotN||0);
    S.drSeq=dq; S.drShotN=live.datarunner.shots; if(grew) toast(`Terminal screenshot ${live.datarunner.shots} saved for your UEX report`); if(S.tab==="datarunner") renderDrShots(); }
}
// Startup runs behind the splash in short steps, with a frame painted between them, so the loading bar
// keeps moving: one long block of work (reading the map, building the system, compiling the planets'
// shaders) is what made it stutter. The 3D map doesn't draw until the splash is gone (frame() checks
// S.splashUp), and the planet shaders are compiled off the main thread first where the GPU allows it.
const breathe=()=>new Promise(r=>requestAnimationFrame(()=>setTimeout(r,0)));
async function init(){
  resize(); buildLayers(); buildFilters(); await breathe(); await loadStatic(); await breathe();
  const live=await api().get_live(); rockLive(live); S.live=live; const here=live.player?.system||live.where?.system; if(here&&S.systems.includes(here)) S.system=here;
  // the planets' looks and rings (map3d.js) before the first draw, so it's drawn once: at most 3 s, then without
  await Promise.race([Promise.all([planetLooks,planetExtras]),new Promise(r=>setTimeout(r,3000))]).catch(()=>{});
  buildSystem(); setSky(S.system); renderSysSeg(); S.cam.target=systemCenter(); S.cam.dist=systemExtent()*2.4; S.cam.pitch=1.0; S.focus={kind:"system"};
  setFollow(true); await breathe();
  // Compile the shaders ahead (off the main thread where the GPU allows), but never wait more than 8 s: three's
  // compileAsync never settles if a material is disposed while it waits, and start-up must not hang on it
  try{ updateCamera(now()); if(renderer.compileAsync) await Promise.race([renderer.compileAsync(scene,camera).catch(e=>console.warn(e)),
    new Promise(r=>setTimeout(()=>{ console.warn("shader compile still going after 8 s: carrying on"); r(); },8000))]); }catch(e){ console.warn(e); }
  await breathe();
  await poll(); renderContracts(); requestAnimationFrame(frame);
  setTimeout(()=>ownerCheck().catch(()=>{}),4000);                 // the server owner gets Replace buttons on pictures
  setTimeout(()=>prefetchAssets().catch(()=>{}),1500);            // logos and pictures into the cache from the first start
  pfPrime(false).catch(()=>{});                                     // your picture and name on the rail
  setInterval(()=>poll().catch(console.error),700); setTimeout(()=>$("help").style.display="none",12000);
  setInterval(()=>{ const a=document.activeElement; if(S.selected?.kind==="align") return;
  // Settings: not while you're scrolling it (the wheel too), and the scroll boxes inside it (Bar items) keep their place
  if(S.selected?.kind==="settings"){ if(!S.ccDrag&&!S.tlDrag&&!S.ptrDown&&Date.now()-(S.ptrAt||0)>700&&Date.now()-(S.scrollAt||0)>1500&&!(a&&$("detail").contains(a)&&/^(SELECT|INPUT|TEXTAREA)$/.test(a.tagName))) keepScroll($("detail"),renderDetail); return; } if(S.selected&&!ptrHeld()&&Date.now()-(S.ptrAt||0)>400&&!(a&&$("detail").contains(a))) renderDetail(); },2000);
}
// Draw something again without losing where its inner scroll boxes were scrolled to (by their ids)
function keepScroll(root,draw){ const keep=root?[...root.querySelectorAll("[id]")].filter(e=>e.scrollTop>0).map(e=>[e.id,e.scrollTop]):[];
  draw(); for(const [id,top] of keep){ const e=document.getElementById(id); if(e) e.scrollTop=top; } }
// Scrolling the side panel (wheel, trackpad or keys) counts as using it, like a click: the timed redraw waits
$("detail")?.addEventListener("scroll",()=>{ S.scrollAt=Date.now(); },true);
S.splashUp=true;
window.addEventListener("pywebviewready",async()=>{ const t0=performance.now();
  const pic=pfPicture();                                            // your picture on the rail: asked for now, while the rest loads
  try{ await init(); await Promise.race([pic,new Promise(r=>setTimeout(r,4000))]); } finally {     // (a slow connection: at most 4 s more)
 
  setTimeout(()=>{ S.splashUp=false; $("splash").classList.add("hide");
    if(S.rebuildAfterSplash){ S.rebuildAfterSplash=false; try{ buildSystem(); }catch(e){ console.warn(e); } } },   // (map3d.js)
    Math.max(0,1400-(performance.now()-t0))); } });
// ---- your settings in the backup: the page's own choices (map layers and controls, button style, colours,
// dashboards...) live in this page's storage. They're handed to the app whenever they change, so they go into your
// encrypted backup with the rest (api_backup.ui_prefs_put; the same keys, checked again there). After a backup is
// brought back, the ones not set here yet are put in place and the page reloads once to use them.
const UI_KEY=/^(q-[A-Za-z0-9_.:-]{1,70}|onyxMode|spotSort|ajWhyOpen)$/;
const UI_SKIP=new Set(["q-me","q-pub","q-note","q-trip","q-cal-fired","q-launcher-last","q-auto-card","q-auto-card-close","q-card-open","q-card-close"]);
let uiPrefsSent=null;
function uiPrefsNow(){ const o={}; try{ for(let i=0;i<localStorage.length;i++){ const k=localStorage.key(i);
  if(UI_KEY.test(k)&&!UI_SKIP.has(k)){ const v=localStorage.getItem(k); if(typeof v==="string"&&v.length<=20000) o[k]=v; } } }catch(_){}
  return o; }
async function uiPrefsSync(){ try{ const o=uiPrefsNow(), j=JSON.stringify(Object.keys(o).sort().map(k=>[k,o[k]]));
  if(j!==uiPrefsSent){ const r=await api().ui_prefs_put(o); if(r?.ok) uiPrefsSent=j; } }catch(_){} }
async function uiPrefsRestore(){ try{ const r=await api().ui_prefs_pending(); const p=r?.prefs||{}; let n=0;
  for(const [k,v] of Object.entries(p)){ if(UI_KEY.test(k)&&!UI_SKIP.has(k)&&localStorage.getItem(k)==null){ localStorage.setItem(k,v); n++; } }
  if(n){ try{ localStorage.setItem("q-note","Your settings were brought back from your backup"); }catch(_){} location.reload(); return true; } }catch(_){}
  return false; }
window.addEventListener("pywebviewready",()=>{ setTimeout(async()=>{ if(!(await uiPrefsRestore())) uiPrefsSync(); },4000);
  setInterval(async()=>{ if(!(await uiPrefsRestore())) uiPrefsSync(); },15000); });
