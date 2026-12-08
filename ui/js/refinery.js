// Quantum UI: Refinery orders (Inventory › Refinery) and mining goals.
// Ore you've left at a refinery: where, what went in, the method and how long the terminal said. Quantum counts it
// down, tells you when it's ready (a toast and a card that stays up on every page until you deal with it), takes you
// back there (Add to route) and, when you collect it, puts what came out in your inventory at that station, where a
// mining goal counts it. The app keeps the orders (api_personal.py ref_*) and, signed in, so does your Quantum account.
// Mining goals: a goal for a commodity you mine (Goals) gets "Where to mine" (the best places, each one click from
// your route) and shows what's still in the refinery for it.
// One of several classic scripts sharing one global scope; index.html loads it after inventory.js.
"use strict";
S.rf=S.rf||{orders:null,sync:null,methods:[],places:null,show:"active",form:null,busy:false};
const RF_SVG='<svg class="ofc" viewBox="0 0 64 64" aria-hidden="true"><polygon points="22.3,15.5 12.9,13 12.9,18 22.3,20.5"/><polygon points="51.1,23.2 51.1,51 46.2,51 46.2,42.4 30.9,42.4 30.9,51 12.9,51 12.9,23.5 22.3,26.1 22.3,33 36.7,23.2 36.7,33"/></svg>';   // the game's refinery marker, the same as Industry's
const PICK_SVG='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 4.5c2.6-.6 4.6-.2 5.5.7-1.7-.2-3.6.3-5.2 1.3"/><path d="M14.5 4.5c-2.2 1-4 2.6-5 4.5l2 2c1.9-1 3.5-2.8 4.5-5"/><path d="M11.5 11 4 18.5 5.5 20 13 12.5"/></svg>';
const RF_TOLD="q-rf-told";

// ---- time
const rfNow=()=>Date.now()/1000;
function rfLeft(o){ return o.ready_at?o.ready_at-rfNow():null; }
function rfReady(o){ return o.status!=="collected"&&o.ready_at&&rfLeft(o)<=0; }
function rfDur(s){ s=Math.max(0,Math.round(s)); const d=Math.floor(s/86400), h=Math.floor(s%86400/3600), m=Math.floor(s%3600/60);
  return d?`${d}d ${h}h`:h?`${h}h ${String(m).padStart(2,"0")}m`:m?`${m}m`:`${s}s`; }
function rfPct(o){ if(!o.ready_at||!o.started) return 0; const t=o.ready_at-o.started; return t>0?Math.max(0,Math.min(100,Math.round((rfNow()-o.started)/t*100))):100; }
const rfOreLine=r=>`${ivQty(r.qty,r.unit||"SCU").replace("×","")} ${r.name}${r.yield?` → ${ivQty(r.yield,r.unit||"SCU").replace("×","")}`:""}`;

// ---- data
async function rfLoad(){ let r; try{ r=await api().ref_list(); }catch(_){ r=null; } if(!r?.ok) return S.rf.orders||[];
  S.rf.orders=r.orders; S.rf.sync=r.sync; S.rf.methods=r.methods||[];
  if(r.sync?.busy&&!S.rf.again){ S.rf.again=setTimeout(async()=>{ S.rf.again=null; await rfLoad(); rfRedraw(); },2000); }
  rfBadge(); return r.orders; }
async function rfPlaces(){ if(S.rf.places) return S.rf.places; try{ const r=await api().refinery_places(); S.rf.places=r.ok?r.places:[]; }catch(_){ S.rf.places=[]; }
  const dl=$("ref-dl"); if(dl) dl.innerHTML=S.rf.places.map(p=>`<option value="${esc(p.name)}" data-g="${esc(p.system)}"></option>`).join("");
  return S.rf.places; }
// ores and harvestables for the form's suggestions: the planets' resource lists, and UEX's raw commodities
async function rfOres(){ const dl=$("ref-ore-dl"); if(!dl||dl.dataset.done) return; const names=new Set();
  try{ const cat=typeof resCatalog==="function"?await resCatalog():{}; for(const k of ["ship","roc","hand"]) for(const n of Object.keys(cat[k]||{})) names.add(n); }catch(_){}
  for(const c of S.mk||[]) if(c.raw||c.mineral) names.add(c.name);
  dl.innerHTML=[...names].sort().map(n=>`<option value="${esc(n)}"></option>`).join(""); dl.dataset.done="1"; }
function rfRedraw(){ if(S.tab==="refinery") renderRefinery(); else if(S.tab==="pgoals"&&typeof pgMain==="function") pgMain(); rfCard(); }

// ---- the tab
async function openRefinery(){ $("iv-panel").classList.add("show");
  if(S.rf.orders) renderRefinery(); else $("iv-panel").innerHTML=qLoader("Opening your refinery orders…");
  await Promise.all([rfLoad(),rfPlaces(),typeof pgLoad==="function"?pgLoad():null]); renderRefinery(); }
function renderRefinery(){ if(S.tab!=="refinery") return; rfSide(); rfMain();
  // opened on Refine or sell? with an ore already picked (a commodity's page, a place card): look it up
  const R=S.ind?.refine; if(S.rf.show==="calc"&&R&&R.ore&&!R.res&&!R.busy&&typeof api==="function"){ R.busy=true;
    api().ind_refine(R.ore).then(r=>{ R.res=r; }).catch(e=>{ R.res={ok:false,error:String(e)}; }).finally(()=>{ R.busy=false; if(S.tab==="refinery") rfMain(); }); } }
function rfLists(){ const L=S.rf.orders||[]; const act=L.filter(o=>o.status!=="collected");
  return {ready:act.filter(rfReady),proc:act.filter(o=>!rfReady(o)).sort((a,b)=>(a.ready_at||9e12)-(b.ready_at||9e12)),done:L.filter(o=>o.status==="collected")}; }
function rfSide(){ const P=$("pane-refinery"); if(!P) return; const {ready,proc,done}=rfLists();
  P.innerHTML=`<div class="wl-side"><div class="wk-hero sm"><span class="pg-ic">${RF_SVG}</span><div><b>Refinery</b><div class="muted" style="font-size:12px">Ore you've left to refine, and when it's ready.</div></div></div>
    <nav class="iv-kinds" style="margin-top:12px"><button class="${S.rf.show==="active"||!S.rf.show?"on":""}" data-rfshow="active"><span>Refining &amp; ready</span><b>${proc.length+ready.length}</b></button>
      <button class="${S.rf.show==="done"?"on":""}" data-rfshow="done"><span>Collected</span><b>${done.length}</b></button>
      ${typeof indRefineHtml==="function"?`<button class="${S.rf.show==="calc"?"on":""}" data-rfshow="calc"><span>Refine or sell?</span></button>`:""}</nav>
    ${ready.length?`<div class="pg-sidelist">${ready.map(o=>`<button class="pg-sl" data-rfjump="${esc(o.id)}"><span class="rf-dot ok"></span><span>${esc(o.location)}</span><b style="color:var(--ok)">Ready</b></button>`).join("")}</div>`:""}
    ${proc.length?`<div class="pg-sidelist">${proc.map(o=>`<button class="pg-sl" data-rfjump="${esc(o.id)}"><span class="rf-dot"></span><span>${esc(o.location)}</span><b data-rfleft="${esc(o.id)}">${o.ready_at?rfDur(rfLeft(o)):"—"}</b></button>`).join("")}</div>`:""}
    <div style="margin-top:14px">${ivSyncLine(S.rf.sync)}</div></div>`; }
function rfOrderCard(o){ const ready=rfReady(o), left=rfLeft(o), pc=rfPct(o), done=o.status==="collected", inRoute=S.live?.route?.includes(o.location);
  const goal=o.goal?(S.pg.goals||[]).find(g=>g.id===o.goal):null;
  return `<article class="pg-goal rf-card ${ready?"ready":""} ${done?"done":""}" id="rf-${esc(o.id)}">
    <div class="pg-art rf-art"><span class="pg-art-ic">${RF_SVG}</span></div>
    <div class="pg-b"><div class="row h"><a class="rf-loc" data-rfopen="${esc(o.location)}" title="Show ${esc(o.location)} on the map">${esc(o.location)}</a>
        ${done?`<span class="obk-tag done">Collected</span>`:ready?`<span class="obk-tag item">Ready to collect</span>`:`<span class="obk-tag auec">Refining</span>`}
        ${o.method?`<span class="obk-tag">${esc(o.method)}</span>`:""}${goal?`<span class="obk-tag wikelo" title="Counts toward this goal once collected">${PICK_SVG} ${esc(goal.title)}</span>`:""}</div>
      <div class="s">${o.ores.map(r=>esc(rfOreLine(r))).join(" · ")}${o.cost?` · cost ${shortMoney(o.cost)} aUEC`:""}</div>
      ${done?`<div class="s">Collected ${o.collected?agoTs(o.collected):""}</div>`
        :`<div class="obk-meter lg ${ready?"item":"auec"}"><i style="width:${ready?100:pc}%"></i></div>
      <div class="row"><span>${ready?`<b class="big" style="color:var(--ok)">Ready</b> <span class="muted">since ${agoTs(o.ready_at)}</span>`:o.ready_at?`<b class="big" data-rfleft="${esc(o.id)}">${rfDur(left)}</b> <span class="muted">left · ready ${new Date(o.ready_at*1000).toLocaleString([], {weekday:"short",hour:"2-digit",minute:"2-digit"})}</span>`:`<span class="muted">No processing time set</span>`}</span>
        <span class="muted">${o.started?`put in ${agoTs(o.started)}`:""}</span></div>`}
      ${o.note?`<div class="s">${esc(o.note)}</div>`:""}</div>
    <div class="acts">${done?`<button class="btn small ghost" data-rfreopen="${esc(o.id)}">Not collected yet</button>`
      :`<button class="btn small ${ready?"primary":""}" data-rfcollect="${esc(o.id)}" title="What came out goes in your inventory at ${esc(o.location)}">Collect</button>
        ${S.locMap?.[o.location]?`<button class="btn small ghost ${inRoute?"on":""}" data-rfroute="${esc(o.location)}">${inRoute?"✓ In your route":"Add to route"}</button>`:""}`}
      <button class="btn small ghost" data-rfedit="${esc(o.id)}">Edit</button><button class="btn small ghost" data-rfdel="${esc(o.id)}">Delete</button></div></article>`; }
function rfMain(){ const P=$("iv-panel"); if(!P) return;
  // Refine or sell? (Industry, industry.js): its own page in this tab
  if(S.rf.show==="calc"&&typeof indRefineHtml==="function"&&!S.rf.form){ P.innerHTML=indRefineHtml(); indRefineWire(P); return; }
  const {ready,proc,done}=rfLists();
  const show=S.rf.show==="done"?done:[...ready,...proc];
  P.innerHTML=`<div class="iv-wrap"><div class="wk-hero"><span class="pg-ic big">${RF_SVG}</span><div><h2>Refinery orders</h2><div class="muted">Track the ore you've put in to refine. Quantum tells you when it's ready, wherever you are in the app.</div></div>
      <span class="obk-sp"></span><button class="btn small primary" data-rfnew="1">+ New order</button></div>
    ${show.length?`<div class="pg-list">${show.map(rfOrderCard).join("")}</div>`:`<div class="ogx-card"><div class="ogx-empty">${S.rf.show==="done"?"Nothing collected yet.":"No refinery orders yet. When you put ore in at a refinery terminal, add it here with + New order."}</div></div>`}
    </div>${S.rf.form?rfFormHtml(S.rf.form):""}`;
  rfWire(P); }

// ---- the order form
function rfFormHtml(f){ const goals=(S.pg.goals||[]).filter(g=>g.status!=="done"&&g.kind!=="wikelo");
  const row=(r,i)=>`<div class="rf-ore"><input class="field" data-rfo="${i}" data-k="name" data-qlist="ref-ore-dl" value="${esc(r.name||"")}" placeholder="Ore, e.g. Quantanium" autocomplete="off" spellcheck="false" aria-label="Ore">
      <input class="field" data-rfo="${i}" data-k="qty" inputmode="decimal" value="${esc(r.qty??"")}" placeholder="SCU in" aria-label="How much went in">
      <select class="field" data-rfo="${i}" data-k="unit" aria-label="Unit">${["SCU","cSCU"].map(u=>`<option ${(r.unit||"SCU")===u?"selected":""}>${u}</option>`).join("")}</select>
      <input class="field" data-rfo="${i}" data-k="yield" inputmode="decimal" value="${esc(r.yield??"")}" placeholder="Yield (opt.)" title="How much the terminal said comes out (refined). Left empty: what went in" aria-label="Yield">
      <button type="button" class="obk-x" data-rform="${i}" aria-label="Remove" ${f.ores.length<2?"disabled":""}>×</button></div>`;
  return `<div class="obk-modal" data-rfbg="1"><form class="ogx-card obk-form rf-form" data-rfgo="1" novalidate><div class="ogx-ch"><h3>${f.id?"Edit refinery order":"New refinery order"}</h3><div class="ogx-ch-r"><button type="button" class="obk-x" data-rfclose="1" aria-label="Close">×</button></div></div>
    <label class="obk-fl"><span>Refinery</span><input class="field" data-rff="location" data-qlist="ref-dl" maxlength="80" value="${esc(f.location||"")}" placeholder="e.g. HUR-L1 Green Glade Station" autocomplete="off" spellcheck="false"></label>
    <label class="obk-fl"><span>Method (optional)</span><select class="field" data-rff="method"><option value="">—</option>${(S.rf.methods||[]).map(m=>`<option ${f.method===m?"selected":""}>${esc(m)}</option>`).join("")}</select></label>
    <div class="obk-fl"><span>What went in</span>${f.ores.map(row).join("")}<button type="button" class="obk-lnk" data-rfaddore="1">+ Another ore</button></div>
    <div class="obk-fl"><span>Processing time (what the terminal shows)</span><div class="rf-time">
      <input class="field" data-rff="d" inputmode="numeric" value="${esc(f.d??"")}" placeholder="0" aria-label="Days"><em>d</em>
      <input class="field" data-rff="h" inputmode="numeric" value="${esc(f.h??"")}" placeholder="0" aria-label="Hours"><em>h</em>
      <input class="field" data-rff="m" inputmode="numeric" value="${esc(f.m??"")}" placeholder="0" aria-label="Minutes"><em>m</em></div></div>
    <div class="obk-two sm"><label class="obk-fl"><span>Put in</span><input class="field" type="datetime-local" data-rff="start" value="${esc(f.start||"")}"></label>
      <label class="obk-fl"><span>Cost (optional)</span><input class="field" data-rff="cost" inputmode="decimal" value="${esc(f.cost??"")}" placeholder="aUEC"></label></div>
    ${goals.length?`<label class="obk-fl"><span>Counts toward a goal (optional)</span><select class="field" data-rff="goal"><option value="">None</option>${goals.map(g=>`<option value="${esc(g.id)}" ${f.goal===g.id?"selected":""}>${esc(g.title)}</option>`).join("")}</select></label>`:""}
    <label class="obk-fl"><span>Note (optional)</span><input class="field" data-rff="note" maxlength="200" value="${esc(f.note||"")}"></label>
    <div class="obk-note">When it's ready, Quantum shows it on every page until you collect it. Collect puts what came out in your inventory at the refinery.</div>
    <div class="ogx-acts"><span class="obk-sp"></span><button type="button" class="btn small ghost" data-rfclose="1">Cancel</button><button type="submit" class="btn small primary" ${S.rf.busy?"disabled":""}>${f.id?"Save":"Start tracking"}</button></div></form></div>`; }
const rfLocalDT=ts=>{ const d=new Date(ts*1000); d.setMinutes(d.getMinutes()-d.getTimezoneOffset()); return d.toISOString().slice(0,16); };
function rfOpenForm(o,pre){ if(o){ const mins=o.ready_at&&o.started?Math.round((o.ready_at-o.started)/60):null;
    S.rf.form={id:o.id,location:o.location,method:o.method||"",ores:o.ores.map(r=>({...r})),d:mins!=null?String(Math.floor(mins/1440)||""):"",h:mins!=null?String(Math.floor(mins%1440/60)||""):"",
      m:mins!=null?String(mins%60||""):"",start:o.started?rfLocalDT(o.started):"",cost:o.cost??"",goal:o.goal||"",note:o.note||""}; }
  else S.rf.form={location:pre?.location||"",ores:[{name:pre?.ore||"",qty:"",unit:"SCU"}],start:rfLocalDT(rfNow()),goal:pre?.goal||"",method:""};
  rfPlaces(); rfOres();
  if(S.tab!=="refinery"){ document.querySelector('.tab[data-tab="refinery"]')?.click(); return; }
  rfMain(); setTimeout(()=>$("iv-panel").querySelector('[data-rff="location"]')?.focus(),40); }
async function rfSubmit(f){
  const ores=f.ores.filter(r=>String(r.name||"").trim()&&obkNum(r.qty)>0).map(r=>({name:r.name.trim(),qty:obkNum(r.qty),unit:r.unit||"SCU",yield:obkNum(r.yield)>0?obkNum(r.yield):null}));
  if(!String(f.location||"").trim()){ toast("Which refinery is it at?"); return false; }
  if(!ores.length){ toast("Add the ore you put in, and how much"); return false; }
  const n=v=>Math.max(0,parseInt(v,10)||0), minutes=n(f.d)*1440+n(f.h)*60+n(f.m);
  if(!minutes&&!await qConfirm({title:"No processing time?",text:"Without the time the terminal shows, Quantum can't tell you when it's ready. Save it anyway?",ok:"Save anyway"})) return false;
  const started=f.start?Math.round(new Date(f.start).getTime()/1000):null;
  const r=await api().ref_save({id:f.id||null,location:f.location.trim(),method:f.method||null,ores,minutes:minutes||null,started,cost:obkNum(f.cost)>=0&&f.cost!==""?obkNum(f.cost):null,note:f.note||"",goal:f.goal||null});
  if(!r.ok){ toast(r.error); return false; }
  try{ const told=JSON.parse(localStorage.getItem(RF_TOLD)||"{}"); delete told[r.order.id]; localStorage.setItem(RF_TOLD,JSON.stringify(told)); }catch(_){}
  toast(f.id?"Order saved":minutes?`Tracking it: ready in ${rfDur(minutes*60)}`:"Order saved"); return true; }
async function rfCollect(id){ const o=(S.rf.orders||[]).find(x=>x.id===id); if(!o) return;
  const r=await api().ref_collect(id,true); if(!r.ok) return toast(r.error);
  await Promise.all([rfLoad(),typeof ivLoad==="function"?ivLoad():null,typeof pgLoad==="function"?pgLoad():null]); rfRedraw();
  toast(r.added?.length?`Collected: ${r.added.map(a=>`${ivQty(a.qty,a.unit).replace("×","")} ${a.name}`).join(", ")} added to your inventory at ${o.location}`:"Marked collected"); }
async function rfRoute(name){ const r=await api().add_stops([name],true); if(typeof poll==="function") await poll();
  if(typeof markAdded==="function") markAdded(name); toast(r?.added?.length?`Added ${name} to your route`:`${name} is already your last stop`); rfRedraw(); }
function rfWire(P){ const on=(sel,fn)=>{ for(const el of P.querySelectorAll(sel)) el.onclick=e=>{ e.preventDefault(); fn(el,e); }; };
  on("[data-rfnew]",()=>rfOpenForm(null));
  on("[data-rfedit]",el=>rfOpenForm((S.rf.orders||[]).find(o=>o.id===el.dataset.rfedit)));
  on("[data-rfcollect]",el=>rfCollect(el.dataset.rfcollect));
  on("[data-rfreopen]",async el=>{ const r=await api().ref_reopen(el.dataset.rfreopen); if(!r.ok) return toast(r.error); await rfLoad(); rfRedraw(); });
  on("[data-rfroute]",el=>rfRoute(el.dataset.rfroute));
  on("[data-rfopen]",el=>{ const n=el.dataset.rfopen; if(!S.locMap?.[n]) return toast(`${n} isn't on Quantum's map`); document.querySelector('.tab[data-tab="route"]')?.click(); setTimeout(()=>{ select({kind:"loc",name:n}); focusLoc(n,true); },120); });
  on("[data-rfdel]",async el=>{ const o=(S.rf.orders||[]).find(x=>x.id===el.dataset.rfdel);
    if(!await qConfirm({title:`Delete the order at ${o?.location||"this refinery"}?`,text:"It comes off your list. Nothing changes in your inventory.",ok:"Delete",danger:true})) return;
    const r=await api().ref_delete(el.dataset.rfdel); if(!r.ok) return toast(r.error); await rfLoad(); rfRedraw(); toast("Order deleted"); });
  const f=S.rf.form, F=P.querySelector("[data-rfgo]"); if(!f||!F) return;
  const close=()=>{ S.rf.form=null; rfMain(); };
  for(const el of P.querySelectorAll("[data-rfclose]")) el.onclick=close;
  const bg=P.querySelector("[data-rfbg]"); if(bg) bg.onclick=e=>{ if(e.target===bg) close(); };
  for(const el of F.querySelectorAll("[data-rff]")) el.oninput=el.onchange=()=>{ f[el.dataset.rff]=el.value; };
  for(const el of F.querySelectorAll("[data-rfo]")) el.oninput=el.onchange=()=>{ f.ores[+el.dataset.rfo][el.dataset.k]=el.value; };
  for(const el of F.querySelectorAll("[data-rform]")) el.onclick=()=>{ f.ores.splice(+el.dataset.rform,1); rfMain(); };
  const add=F.querySelector("[data-rfaddore]"); if(add) add.onclick=()=>{ f.ores.push({name:"",qty:"",unit:"SCU"}); rfMain(); setTimeout(()=>{ const L=$("iv-panel").querySelectorAll('[data-k="name"]'); L[L.length-1]?.focus(); },30); };
  F.onsubmit=async e=>{ e.preventDefault(); if(S.rf.busy) return; S.rf.busy=true; let ok=false; try{ ok=await rfSubmit(f); } finally{ S.rf.busy=false; }
    if(ok){ S.rf.form=null; S.rf.show="active"; await rfLoad(); rfRedraw(); } }; }
document.addEventListener("click",e=>{ const a=e.target.closest("#pane-refinery [data-rfshow],#pane-refinery [data-rfjump]"); if(!a) return;
  if(a.dataset.rfshow){ S.rf.show=a.dataset.rfshow; return renderRefinery(); }
  const o=(S.rf.orders||[]).find(x=>x.id===a.dataset.rfjump); S.rf.show=o?.status==="collected"?"done":"active"; renderRefinery();
  setTimeout(()=>document.getElementById("rf-"+a.dataset.rfjump)?.scrollIntoView({block:"center",behavior:"smooth"}),60); });

// ---- ready: a toast once, and a card that stays on every page until you collect it or put it away
function rfTold(){ try{ return JSON.parse(localStorage.getItem(RF_TOLD)||"{}")||{}; }catch(_){ return {}; } }
function rfBadge(){ const n=(S.rf.orders||[]).filter(rfReady).length, tab=document.querySelector('.tab[data-tab="refinery"]'); if(!tab) return;
  let b=tab.querySelector(".count"); if(!b){ b=document.createElement("span"); b.className="count"; tab.appendChild(document.createTextNode(" ")); tab.appendChild(b); }
  b.textContent=n; b.hidden=!n; }
function rfCard(){ const told=rfTold(), W=(S.rf.orders||[]).filter(o=>rfReady(o)&&told[o.id]!=="hidden");
  let el=$("rf-ready");
  if(!W.length||S.tab==="refinery"){ if(el) el.hidden=true; return; }
  if(!el){ el=document.createElement("div"); el.id="rf-ready"; el.className="rf-ready"; el.setAttribute("role","status"); document.body.appendChild(el);
    el.addEventListener("click",e=>{ const c=e.target.closest("[data-rfrc]"), r=e.target.closest("[data-rfrr]"), x=e.target.closest("[data-rfrx]"), v=e.target.closest("[data-rfrv]");
      if(c) rfCollect(c.dataset.rfrc);
      if(r) rfRoute(r.dataset.rfrr);
      if(v){ S.rf.show="active"; document.querySelector('.tab[data-tab="refinery"]')?.click(); }
      if(x){ const t=rfTold(); t[x.dataset.rfrx]="hidden"; try{ localStorage.setItem(RF_TOLD,JSON.stringify(t)); }catch(_){} rfCard(); } }); }
  el.hidden=false;
  el.innerHTML=`<div class="rf-ready-h">${RF_SVG}<b>Refinery order${W.length>1?"s":""} ready</b></div>${W.slice(0,4).map(o=>`<div class="rf-ready-r">
      <div><b>${esc(o.location)}</b><span>${esc(o.ores.map(r=>r.name).join(", "))} · ready ${agoTs(o.ready_at)}</span></div>
      ${S.locMap?.[o.location]&&!S.live?.route?.includes(o.location)?`<button class="btn small" data-rfrr="${esc(o.location)}">Add to route</button>`:""}
      <button class="btn small primary" data-rfrc="${esc(o.id)}">Collect</button>
      <button class="rf-ready-x" data-rfrx="${esc(o.id)}" aria-label="Hide this until it's collected">✕</button></div>`).join("")}
    ${W.length>4?`<div class="rf-ready-r"><a data-rfrv="1">${W.length-4} more in Refinery</a></div>`:""}`; }
function rfWatch(){ const told=rfTold(); let n=0;
  for(const o of S.rf.orders||[]) if(rfReady(o)&&!told[o.id]){ told[o.id]="told"; n++;
    toastLong(`Your refinery order at ${o.location} is ready to collect (${o.ores.map(r=>r.name).join(", ")})`); }
  if(n){ try{ localStorage.setItem(RF_TOLD,JSON.stringify(told)); }catch(_){} if(S.tab==="refinery") renderRefinery(); }
  // the live countdowns, without redrawing the page (a form may be open)
  for(const el of document.querySelectorAll("[data-rfleft]")){ const o=(S.rf.orders||[]).find(x=>x.id===el.dataset.rfleft); if(o&&o.ready_at) el.textContent=rfReady(o)?"Ready":rfDur(rfLeft(o)); }
  rfBadge(); rfCard(); }
setInterval(()=>{ try{ rfWatch(); }catch(_){} },5000);
// the orders are looked at on start and every few minutes (another PC may have put one in), not only on this tab
setTimeout(()=>{ rfLoad().then(rfWatch).catch(()=>{}); },8000);
setInterval(()=>{ if(S.tab!=="refinery"||!S.rf.form) rfLoad().then(rfWatch).catch(()=>{}); },300000);

// =================================================================== mining goals (Goals)
// A goal's commodity target that's mined or harvested: what's still in the refinery for it, and where to mine it.
const rfRefining=name=>{ const k=resKey(name); return (S.rf.orders||[]).filter(o=>o.status!=="collected")
  .reduce((a,o)=>a+o.ores.filter(r=>resKey(r.name)===k).reduce((b,r)=>b+(+(r.yield||r.qty)||0)*(r.unit==="cSCU"?0.01:1),0),0); };
async function rfMineable(name){ const k=resKey(name);
  const c=(S.mk||[]).find(x=>resKey(x.name)===k); if(c&&(c.raw||c.mineral||c.harvestable)) return true;
  const cat=typeof resCatalog==="function"?await resCatalog():{};
  return ["ship","roc","hand","harvest"].some(kd=>Object.keys(cat[kd]||{}).some(n=>squash(n)===k)); }
// one line under the target: what's refining for it (shown in pgNeedRow)
function rfNeedNote(n){ if(n.kind!=="commodity") return ""; const q=rfRefining(n.name); return q>0?` · ${ivQty(+q.toFixed(2),"").replace("×","")} SCU refining`:""; }
// the buttons on a commodity target: Where to mine (opens the places under it), Log a refinery order
function rfNeedActs(g,n){ if(n.kind!=="commodity") return "";
  return `<button class="btn small ghost mine-btn" data-mine="${esc(n.name)}" data-goal="${esc(g.id)}" title="The best places to mine or gather it, each one click from your route">${PICK_SVG} Where to mine</button>`
    +`<button class="btn small ghost" data-rfnewfor="${esc(n.name)}" data-goal="${esc(g.id)}" title="Ore you've put in at a refinery for this goal: Quantum tells you when it's ready">+ Refinery order</button>`; }
S.mineOpen=S.mineOpen||{};
async function mineSpots(name){ S.mineSrc=S.mineSrc||{}; if(S.mineSrc[name]) return S.mineSrc[name];
  let r=null; try{ r=await api().commodity_sources(name); }catch(_){ r=null; }
  const t=now()+(S.timeShift||0); let out=[];
  if(r?.ok&&r.found&&r.sources?.length){
    out=r.sources.map(x=>{ let place=x.place&&S.locMap[x.place]?(S.locMap[x.place].mergedInto&&S.locMap[S.locMap[x.place].mergedInto]?S.locMap[x.place].mergedInto:x.place):null;
      const bn=x.body&&S.bodyMap[x.body]?x.body:(x.name&&typeof wikiBodyName==="function"&&S.bodyMap[wikiBodyName(x.name)]?wikiBodyName(x.name):null);
      if(!place&&bn&&S.locMap[`OM-1 (${bn})`]) place=`OM-1 (${bn})`;
      let d=null; try{ const L=place&&S.locMap[place]; d=L?.pos?distFromYou(globalPos(L,t),L.system):null; }catch(_){ d=null; }
      return {name:x.display||x.name,place,body:bn,chance:x.chance||0,dist:d,methods:x.methods||[],system:x.system}; }); }
  else { const cat=typeof resCatalog==="function"?await resCatalog():{};
    for(const [kd,o] of Object.entries(cat)) for(const [n,L] of Object.entries(o)) if(squash(n)===resKey(name)) for(const b of L){ const bn=typeof wikiBodyName==="function"?wikiBodyName(b.body):b.body;
      const place=S.locMap[`OM-1 (${bn})`]?`OM-1 (${bn})`:null; let d=null; try{ const B=S.bodyMap[bn]; d=B?Math.max(0,distFromYou(B.center,B.system)-B.radius):null; }catch(_){}
      out.push({name:b.body+(b.caves?" (caves)":""),place,body:bn,chance:0,dist:d,methods:[{ship:"Ship mining",roc:"Vehicle mining",hand:"Hand mining",harvest:"Harvesting"}[kd]],system:b.system}); } }
  const seen=new Set(); out=out.filter(x=>{ const k=x.place||x.name; if(seen.has(k)) return false; seen.add(k); return true; });
  const near=out.some(x=>x.dist!=null);
  out.sort(near?(a,b)=>(a.system!==S.system)-(b.system!==S.system)||(a.dist??9e15)-(b.dist??9e15)||b.chance-a.chance:(a,b)=>b.chance-a.chance||a.name.localeCompare(b.name));
  return S.mineSrc[name]={list:out,near}; }
function mineBoxHtml(name,res){ if(!res) return `<div class="mine-box"><div class="muted" style="font-size:12.5px">Looking up where to find ${esc(name)}…</div></div>`;
  const L=res.list.slice(0,6);
  if(!L.length) return `<div class="mine-box"><div class="muted" style="font-size:12.5px">Quantum doesn't know where ${esc(name)} is found yet. <a data-mkopen="${esc(name)}">Open it in Commodities</a></div></div>`;
  return `<div class="mine-box"><div class="mine-h"><b>Where to mine ${esc(name)}</b><span class="muted">${res.near?"nearest first":"best odds first"}</span><span class="obk-sp"></span>
      ${L[0].place?`<button class="btn small primary" data-mineadd="${esc(L[0].place)}" title="The ${res.near?"nearest":"likeliest"} place, as the next stop of your route">Add best spot to route</button>`:""}<a class="muted" data-mkopen="${esc(name)}" style="font-size:12px;margin-left:8px">All places</a></div>
    <div class="mine-list">${L.map(x=>{ const inR=x.place&&S.live?.route?.includes(x.place);
      return `<div class="mine-r"><div><b>${esc(x.name)}</b><span>${esc([x.system,x.methods.join(", "),x.chance?`${x.chance<0.01?"<1":Math.round(x.chance*100)}% of deposits`:"",x.dist!=null?`${fmtDist(x.dist)} away`:""].filter(Boolean).join(" · "))}</span></div>
        ${x.place?`<button class="iconbtn ${inR?"added":""}" data-mineadd="${esc(x.place)}" title="${inR?"In your route":`Add ${esc(x.place)} to your route`}">${inR?"✓":"+"}</button>`:""}</div>`; }).join("")}</div></div>`; }
async function mineToggle(btn){ const name=btn.dataset.mine, need=btn.closest(".pg-need"); if(!need) return;
  const open=need.nextElementSibling?.classList.contains("mine-box"); if(open){ need.nextElementSibling.remove(); delete S.mineOpen[name]; return; }
  S.mineOpen[name]=true; need.insertAdjacentHTML("afterend",mineBoxHtml(name,null));
  const res=await mineSpots(name); const box=need.nextElementSibling; if(box?.classList.contains("mine-box")) box.outerHTML=mineBoxHtml(name,res); }
document.addEventListener("click",async e=>{ const m=e.target.closest("#iv-panel [data-mine]"); if(m){ e.preventDefault(); return mineToggle(m); }
  const a=e.target.closest("#iv-panel [data-mineadd]"); if(a){ e.preventDefault(); const n=a.dataset.mineadd; const r=await api().add_stops([n],true); if(typeof poll==="function") await poll();
    a.classList.add("added"); if(a.classList.contains("iconbtn")) a.textContent="✓"; toast(r?.added?.length?`Added ${n} to your route`:`${n} is already your last stop`); return; }
  const lr=e.target.closest("#iv-panel [data-rfnewfor]"); if(lr){ e.preventDefault(); rfOpenForm(null,{ore:lr.dataset.rfnewfor,goal:lr.dataset.goal||""}); } });
// a mining goal's open "Where to mine" boxes come back after Goals redraws
function mineReopen(P){ for(const name of Object.keys(S.mineOpen||{})){ const b=[...P.querySelectorAll("[data-mine]")].find(x=>x.dataset.mine===name); if(b&&S.mineSrc?.[name]){
  const need=b.closest(".pg-need"); if(need&&!need.nextElementSibling?.classList.contains("mine-box")) need.insertAdjacentHTML("afterend",mineBoxHtml(name,S.mineSrc[name])); } } }
