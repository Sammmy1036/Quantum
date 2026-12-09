// Quantum UI: Industry (the rail section that was Blueprints). Mining, salvage, refining and crafting, in one place
// and tied into the rest of the app (api_industry.py on the app's side):
//   Overview        what's going on: refinery orders, mining goals, the craft queue, your orgs' mining and salvage
//                   ops, today's ore and salvage earnings, and every tool one click away
//   Mining          Will it crack? (your My Fleet ship's own lasers, modules and a gadget against a rock), the rock
//                   log, the signature lookup, and Where to mine (by quality, on the map, into your route)
//   Salvage         a salvage run's worth (RMC and construction materials at the best prices, salvage rights, time),
//                   your salvage ships' scraper numbers, and wreck sightings from other players
//   Refinery        your orders (refinery.js) and Refine or sell? (in that tab: indRefineHtml)
//   Blueprints      as before (gear.js), with Can I craft it? on every blueprint (indCraftBox)
//   Craft Planner   a queue of blueprints, everything they take added up against your inventory and your org's
//                   stores, and what's missing turned into a goal, an org goal or a route
// Org work stays in Org: an op's payout is split from the event itself (Org › Calendar › "Split the payout": indPayoutOpen),
// and ore goes into the org's stores from Org › Bank & Stores. Industry links there and can ask an org for materials.
// One of several classic scripts sharing one global scope; index.html loads it after svcpages.js.
"use strict";
S.ind=S.ind||{ships:null,crack:{uid:null,mass:"",res:"",inst:"",gadget:"auto",actives:true,result:null,curve:null,busy:false},
  gadgets:null,rocks:null,sig:{q:"",res:null,bases:null},mine:{q:"",minq:"",res:null,busy:false},
  salv:{uid:"",rmc:"",cmat:"",mins:"",cost:"",rights:"",prices:null,ships:null,rightsList:null},wrecks:null,wreckForm:null,
  refine:{ore:"",scu:"",res:null,busy:false,quote:{yield:"",cost:"",d:"",h:"",m:"",method:""},place:""},
  craft:{q:"",queue:null,check:null,org:"",orgStores:null,compare:{},busy:false},
  org:{orgs:null},stats:null};
// The rail icon (the game's own refinery marker, marker_icon_refinery.svg): drawn from the rail button
const IND_IC=()=>document.querySelector('#rail [data-group="crafting"] svg')?.outerHTML||"";
const IND_TABS=["ind-overview","ind-mining","ind-salvage","ind-craft","ind-profit"];
const indN=v=>{ const n=parseFloat(String(v??"").replace(/[, ]/g,"")); return isFinite(n)?n:null; };
const indMoney=n=>n==null?"–":`${Math.round(n).toLocaleString()} aUEC`;
const indShort=n=>n==null?"–":typeof shortMoney==="function"?shortMoney(n):Math.round(n).toLocaleString();
const indTab=t=>document.querySelector(`.tab[data-tab="${t}"]`)?.click();

// Open a tool from anywhere (a ship's Recommended loadout, a place card's Refinery page, a blueprint…)
function indOpen(tab,opts){ opts=opts||{};
  if(tab==="crack"){ if(opts.uid) S.ind.crack.uid=opts.uid; S.ind.crack.result=null; S.ind.crack.curve=null; tab="ind-mining"; S.ind.focus="crack"; }
  if(tab==="refinery"){ if(opts.calc&&typeof S.rf==="object"){ const R=S.ind.refine; S.rf.show="calc"; if(opts.place) R.place=opts.place;
    if(opts.ore&&opts.ore!==R.ore){ R.ore=opts.ore; R.res=null; } }
    if(S.tab==="refinery"&&typeof renderRefinery==="function") return renderRefinery(); }
  if(tab==="salvage") tab="ind-salvage";
  indTab(tab); }
function indPanel(){ return $("in-panel"); }
function openIndustry(tab){ const P=indPanel(); if(!P) return; P.classList.add("show");
  ({"ind-overview":indOverview,"ind-mining":indMining,"ind-salvage":indSalvage,"ind-craft":indCraft,"ind-profit":typeof indProfit==="function"?indProfit:null})[tab]?.(); }
// ---- the side panes: what's on the page, and the way to the other tools
function indSide(tab){ const P=$("pane-"+tab); if(!P) return;
  const items={"ind-overview":[["Overview","Everything industrial at a glance"]],"ind-mining":[["crack","Will it crack?"],["sig","Signature lookup"],["where","Where to mine"],["log","Rock log"]],
    "ind-salvage":[["run","Salvage run"],["ships","Your salvage ships"],["wrecks","Wrecks"]],"ind-craft":[["queue","Craft queue"],["mats","Materials"]],
    "ind-profit":[["best","Best mining"],["refine","Is refining worth it?"],["craftp","Craft for profit"],["ops","Operations"]]}[tab]||[];
  const blurb={"ind-overview":"Mining, salvage, refining and crafting: what's going on and every tool in one click.",
    "ind-mining":"Test a rock against your own ship, read a signature, and find where an ore is found.",
    "ind-salvage":"What a salvage run is worth, your scrapers, and wrecks other players have seen.",
    "ind-craft":"Queue blueprints and see everything they take, against what you and your org have.",
    "ind-profit":"What pays right now, where to sell it, and what your operations actually made."}[tab]||"";
  P.innerHTML=`<div class="wl-side"><div class="wk-hero sm"><span class="pg-ic ind-ic">${IND_IC()}</span><div><b>${esc({"ind-overview":"Overview","ind-mining":"Mining","ind-salvage":"Salvage","ind-craft":"Craft Planner","ind-profit":"Profit"}[tab]||"")}</b><div class="muted" style="font-size:12px">${esc(blurb)}</div></div></div>
    ${tab!=="ind-overview"?`<nav class="iv-kinds" style="margin-top:12px">${items.map(([k,t])=>`<button data-indjump="${k}"><span>${esc(t)}</span></button>`).join("")}</nav>`:""}
    <div class="pg-sidelist">${[["ind-overview","Overview"],["ind-mining","Mining"],["ind-salvage","Salvage"],["refinery","Refinery"],["blueprints","Blueprints"],["ind-craft","Craft Planner"],["ind-profit","Profit"],["orgs","Org"]].filter(([k])=>k!==tab)
      .map(([k,t])=>`<button class="pg-sl" data-indtab="${k}"><span class="ind-slic">${indTabIc(k)}</span><span>${esc(t)}</span></button>`).join("")}</div></div>`; }
// each tab's own mark, the same ones its page header and the Overview's tools use
function indTabIc(k){ return ({"ind-overview":IND_IC(),"ind-mining":gameIcon("mining"),"ind-salvage":gameIcon("salvageable"),
  "refinery":typeof RF_SVG!=="undefined"?RF_SVG:IND_IC(),"blueprints":typeof BP_SVG!=="undefined"?BP_SVG:"",
  "ind-craft":`<svg class="ln" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h10M4 18h7"/></svg>`,
  "ind-profit":typeof ipIc==="function"?ipIc():"",
  "orgs":document.querySelector('#rail [data-group="org"] svg')?.outerHTML||""})[k]||""; }
document.addEventListener("click",e=>{ const j=e.target.closest("[data-indjump]"); if(j){ e.preventDefault(); document.getElementById("ind-"+j.dataset.indjump)?.scrollIntoView({block:"start",behavior:"smooth"}); return; }
  const t=e.target.closest("[data-indtab]"); if(t){ e.preventDefault(); indTab(t.dataset.indtab); return; }
  const c=e.target.closest("[data-indcrack]"); if(c){ e.preventDefault(); indOpen("crack",{uid:c.dataset.indcrack}); return; }
  const ev=e.target.closest("[data-indev]"); if(ev){ e.preventDefault(); const [o,id,st]=ev.dataset.indev.split("|"); indOpenOrgEvent(+o,+id,+st); return; }
  const rf=e.target.closest("[data-indrefine]"); if(rf){ e.preventDefault(); indOpen("refinery",{calc:true,ore:rf.dataset.indrefine||""}); return; } });

// =================================================================== data
async function indShips(){ if(S.ind.ships) return S.ind.ships; let r; try{ r=await api().ind_ships(); }catch(_){ r=null; } S.ind.ships=r?.ok?r.ships:[]; return S.ind.ships; }
async function indStats(){ let r; try{ r=await api().ind_stats(); }catch(_){ r=null; } S.ind.stats=r?.ok?r:null; return S.ind.stats; }
async function indOrgs(){ if(S.ind.org.orgs) return S.ind.org.orgs; let r; try{ r=await ogCall("mine"); }catch(_){ r=null; }
  S.ind.org.orgs=r?.ok?(r.orgs||[]):[]; S.ind.org.signedOut=!r?.ok; return S.ind.org.orgs; }
async function indOrgData(id){ if(!id) return null; let r; try{ r=await ogCall(`org?id=${id}`); }catch(_){ r=null; } return r?.ok?r:null; }
async function indOrgBank(id){ if(!id) return null; let r; try{ r=await ogCall("bank?org="+id); }catch(_){ r=null; } return r?.ok?r:{error:r?.error||"The org bank couldn't be loaded"}; }

// =================================================================== Overview
async function indOverview(){ indSide("ind-overview"); const P=indPanel();
  if(!S.ind.ovLoaded) P.innerHTML=qLoader("Gathering your industry…");
  await Promise.all([typeof rfLoad==="function"?rfLoad().catch(()=>{}):null,typeof pgLoad==="function"?pgLoad().catch(()=>{}):null,indStats(),indCraftQueue(),indOrgs().catch(()=>[])]);
  S.ind.ovLoaded=true;
  // your orgs' mining and salvage ops coming up (or still going)
  if(!S.ind.ovOps||Date.now()-S.ind.ovOpsAt>120000){ const orgs=S.ind.org.orgs||[], now=Date.now()/1000;
    const all=await Promise.all(orgs.slice(0,6).map(o=>indOrgData(o.id).then(d=>(d?.events||[]).map(e=>({...e,org:o}))).catch(()=>[])));
    S.ind.ovOps=all.flat().filter(e=>/mining|salvage/i.test(e.kind||"")&&e.starts+(e.minutes||60)*60>now-6*3600).sort((a,b)=>a.starts-b.starts).slice(0,5); S.ind.ovOpsAt=Date.now(); }
  if(S.tab==="ind-overview") indOverviewPaint(); }
function indOverviewPaint(){ const P=indPanel(), st=S.ind.stats, rf=typeof rfLists==="function"?rfLists():{ready:[],proc:[],done:[]};
  const goals=(S.pg?.goals||[]).filter(g=>g.status!=="done"&&(g.needs||[]).some(n=>n.kind==="commodity")).slice(0,3);
  const q=S.ind.craft.queue||[], ops=S.ind.ovOps||[];
  const tile=(v,k,sub)=>`<div class="ind-stat"><b>${v}</b><span>${esc(k)}</span>${sub?`<small>${esc(sub)}</small>`:""}</div>`;
  const tool=(ic,t,s,attr)=>`<button class="ind-tool" ${attr}><span class="ind-tool-ic">${ic}</span><span><b>${esc(t)}</b><small>${esc(s)}</small></span></button>`;
  P.innerHTML=`<div class="iv-wrap wide ind-wrap"><div class="wk-hero"><span class="pg-ic big ind-ic">${IND_IC()}</span><div><h2>Industry</h2><div class="muted">Mining, salvage, refining and crafting. What's going on, and every tool one click away.</div></div></div>
    <div class="ind-stats">${tile(indShort(st?.today||0),"aUEC from ore & salvage today",st?.telemetry===false?"Turn on Game telemetry to count it":"")}${tile(indShort(st?.week||0),"this week")}
      ${tile(indShort(st?.by_kind?.mining?.today||0),"mining today")}${tile(indShort(st?.by_kind?.salvage?.today||0),"salvage today")}
      ${tile(rf.ready.length,"refinery orders ready",rf.proc.length?`${rf.proc.length} still refining`:"")}</div>
    <div class="ind-tools">${tool(gameIcon("mining"),"Will it crack?","Test a rock against your ship",'data-indtab="ind-mining"')}
      ${tool(IND_IC(),"Refine or sell?","Is refining worth it here?",'data-indrefine=""')}
      ${tool(gameIcon("salvageable"),"Salvage run","What your haul is worth",'data-indtab="ind-salvage"')}
      ${tool(gameIcon("vehicle_medium"),"Wrecks","Wreck sites near you",'data-indtab="ind-salvage"')}
      ${tool(`<svg class="ln" viewBox="0 0 24 24"><path d="M4 6h16M4 12h10M4 18h7"/></svg>`,"Craft Planner","What your blueprints take",'data-indtab="ind-craft"')}
      ${tool(typeof ipIc==="function"?ipIc():"","Profit","What pays, and what you made",'data-indtab="ind-profit"')}
</div>
    <div class="ind-grid">
      <section class="ogx-card"><div class="ogx-ch"><h3>Refinery</h3><span class="obk-sp"></span><button class="btn small ghost" data-indtab="refinery">Open</button></div>
        ${rf.ready.length+rf.proc.length?[...rf.ready,...rf.proc].slice(0,4).map(o=>{ const rd=rfReady(o);
          return `<div class="ind-row"><div><b>${esc(o.location)}</b><small>${esc(o.ores.map(r=>r.name).join(", "))}</small></div><span class="${rd?"ok":""}">${rd?"Ready":o.ready_at?`<span data-rfleft="${esc(o.id)}">${rfDur(rfLeft(o))}</span>`:"—"}</span></div>`; }).join("")
          :`<div class="ogx-empty">No ore refining. When you put some in, log it in Refinery and Quantum counts it down.</div>`}</section>
      <section class="ogx-card"><div class="ogx-ch"><h3>Mining goals</h3><span class="obk-sp"></span><button class="btn small ghost" data-indtab="pgoals">Goals</button></div>
        ${goals.length?goals.map(g=>{ const pc=g.target?Math.round(Math.min(1,g.have/g.target)*100):0;
          return `<div class="ind-row col"><div class="row"><b>${esc(g.title)}</b><span>${pc}%</span></div><div class="obk-meter"><i style="width:${pc}%"></i></div>
            <small>${esc((g.needs||[]).filter(n=>n.kind==="commodity").map(n=>`${n.name} ${nf(n.have)}/${nf(n.qty)} ${n.unit||""}`).join(" · "))}</small></div>`; }).join("")
          :`<div class="ogx-empty">No mining goals. Make one in Inventory › Goals, or from a blueprint's missing materials.</div>`}</section>
      <section class="ogx-card"><div class="ogx-ch"><h3>Craft queue</h3><span class="obk-sp"></span><button class="btn small ghost" data-indtab="ind-craft">Plan</button></div>
        ${q.length?q.slice(0,5).map(x=>`<div class="ind-row"><div><b>${esc(x.name)}</b></div><span>× ${x.qty}</span></div>`).join(""):`<div class="ogx-empty">Nothing queued. Add blueprints in Craft Planner, or from a blueprint's page.</div>`}</section>
      <section class="ogx-card"><div class="ogx-ch"><h3>Org ops</h3><span class="obk-sp"></span><button class="btn small ghost" data-indtab="orgs">Org</button></div>
        ${ops.length?ops.map(e=>`<button class="ind-row" data-indev="${esc(e.org.id)}|${esc(e.id)}|${e.starts}" title="Open it on ${esc(e.org.name)}'s calendar${e.starts<Date.now()/1000?": split the payout there":""}"><div><b>${esc(e.title)}</b><small>${esc(e.org.name)} · ${esc(e.kind)} · ${new Date(e.starts*1000).toLocaleString([], {weekday:"short",hour:"2-digit",minute:"2-digit"})}</small></div><span>${(e.going||[]).length} going</span></button>`).join("")
          :`<div class="ogx-empty">${S.ind.org.signedOut?"Sign in to your Quantum account to see your orgs' ops.":(S.ind.org.orgs||[]).length?"No mining or salvage ops coming up in your orgs.":"You're not in an org yet. Orgs plan mining and salvage ops together in Org."}</div>`}</section>
      <section class="ogx-card ind-wide"><div class="ogx-ch"><h3>Recent ore &amp; salvage sales</h3></div>
        ${(st?.recent||[]).length?st.recent.map(x=>`<div class="ind-row"><div><b>+${Math.round(x.delta).toLocaleString()} aUEC</b><small>${esc(x.kind==="mining"?"Ore":"Salvage")}${x.ship?` · ${esc(String(x.ship).replace(/^[A-Z]{3,4}_/,"").replace(/_/g," "))}`:""}</small></div><span class="muted">${agoTs(x.t)}</span></div>`).join("")
          :`<div class="ogx-empty">No ore or salvage sales seen yet. Quantum counts them from your aUEC balance through the game's telemetry (Settings › Game telemetry).</div>`}
        ${(st?.sessions||[]).filter(s=>s.per_hour).length?`<div class="ind-sess">${st.sessions.filter(s=>s.per_hour).map(s=>`<span><b>${indShort(s.per_hour)}</b>/h · ${s.hours} h · ${new Date(s.started*1000).toLocaleDateString()}</span>`).join("")}</div>`:""}</section>
    </div></div>`; }

// =================================================================== Mining
async function indMining(){ indSide("ind-mining"); const P=indPanel();
  if(!S.ind.ships) P.innerHTML=qLoader("Looking at your fleet…");
  await Promise.all([indShips(),S.ind.rocks?null:api().ind_rocks().then(r=>{ S.ind.rocks=r?.ok?r.rocks:[]; }).catch(()=>{ S.ind.rocks=[]; })]);
  const C=S.ind.crack; if(!C.uid){ const s=(S.ind.ships||[]).find(x=>x.kind==="mining"); C.uid=s?.uid||null; }
  if(S.tab!=="ind-mining") return; indMiningPaint();
  if(!S.ind.gadgets) api().ind_gadgets().then(r=>{ S.ind.gadgets=r?.gadgets||[]; if(S.tab==="ind-mining") indCrackFormPaint(); }).catch(()=>{ S.ind.gadgets=[]; });
  if(S.ind.focus==="crack"){ S.ind.focus=null; setTimeout(()=>document.getElementById("ind-crack")?.scrollIntoView({block:"start"}),50); }
  indRockDl(); }
function indMiningPaint(){ const P=indPanel(), C=S.ind.crack;
  P.innerHTML=`<div class="iv-wrap wide ind-wrap"><div class="wk-hero"><span class="pg-ic big ind-ic">${gameIcon("mining")}</span><div><h2>Mining</h2><div class="muted">Will a rock crack with your ship? What's that signature? Where is an ore found?</div></div></div>
    <div class="ind-grid two">
      <section class="ogx-card ind-wide" id="ind-crack"><div class="ogx-ch"><h3>Will it crack?</h3><span class="muted" style="font-size:12px">Your ship's own lasers and modules from My Fleet</span></div>
        <div id="ind-crack-form"></div><div id="ind-crack-out"></div></section>
      <section class="ogx-card" id="ind-sig"><div class="ogx-ch"><h3>Signature lookup</h3></div><div id="ind-sig-body"></div></section>
      <section class="ogx-card" id="ind-where"><div class="ogx-ch"><h3>Where to mine</h3></div><div id="ind-where-body"></div></section>
      <section class="ogx-card ind-wide" id="ind-log"><div class="ogx-ch"><h3>Rock log</h3><span class="muted" style="font-size:12px">Rocks you've checked or logged</span></div><div id="ind-log-body"></div></section>
    </div></div>`;
  indCrackFormPaint(); indCrackOutPaint(); indSigPaint(); indWherePaint(); indLogPaint(); }
function indCrackFormPaint(){ const el=$("ind-crack-form"); if(!el) return; const C=S.ind.crack, ships=S.ind.ships||[];
  if(!ships.length){ el.innerHTML=`<div class="ogx-empty">Add your mining ship to My Fleet (Ships › My Fleet) and its lasers and modules are used here. <button class="btn small ghost" data-indtab="fleet">Open My Fleet</button></div>`; return; }
  const gl=S.ind.gadgets;
  el.innerHTML=`<form class="ind-form" data-indcrackgo="1" novalidate>
    <label class="obk-fl"><span>Ship</span><select class="field" data-indc="uid">${ships.map(s=>`<option value="${esc(s.uid)}" ${s.uid===C.uid?"selected":""}>${esc(s.full)}${s.kind==="mining"?"":" (no mining laser?)"}${s.loadout?` · ${esc(s.loadout)}`:""}</option>`).join("")}</select></label>
    <div class="ind-three"><label class="obk-fl"><span>Mass (kg)</span><input class="field" data-indc="mass" inputmode="decimal" value="${esc(C.mass)}" placeholder="e.g. 18400"></label>
      <label class="obk-fl"><span>Resistance %</span><input class="field" data-indc="res" inputmode="decimal" value="${esc(C.res)}" placeholder="e.g. 32"></label>
      <label class="obk-fl"><span>Instability</span><input class="field" data-indc="inst" inputmode="decimal" value="${esc(C.inst)}" placeholder="optional"></label></div>
    <div class="ind-two"><label class="obk-fl"><span>Gadget on the rock</span><select class="field" data-indc="gadget"><option value="auto" ${C.gadget==="auto"?"selected":""}>None (suggest one if needed)</option>
        ${(gl||[]).filter(g=>g.resistance!=null).map(g=>`<option value="${esc(g.name)}" ${C.gadget===g.name?"selected":""}>${esc(g.name)} (resistance ${g.resistance>0?"+":""}${g.resistance}%)</option>`).join("")}</select>${gl===null?`<small class="muted">Loading gadgets…</small>`:""}</label>
      <label class="ind-chk"><input type="checkbox" data-indc="actives" ${C.actives?"checked":""}> Count active (consumable) modules as fired</label></div>
    <div class="row" style="gap:8px;margin-top:6px"><button class="btn small primary" type="submit" ${C.busy?"disabled":""}>${C.busy?"Checking…":"Check the rock"}</button><span class="muted" style="font-size:12px">From the scanner: mass, resistance and instability. The fracture model is the community's (a rock breaks when your lasers' power, less its resistance, reaches a fifth of its mass).</span></div></form>`;
  const F=el.querySelector("form");
  for(const x of F.querySelectorAll("[data-indc]")) x.oninput=x.onchange=()=>{ const k=x.dataset.indc; C[k]=x.type==="checkbox"?x.checked:x.value; if(k==="uid"||k==="gadget"||k==="actives"){ C.curve=null; if(C.result) indCrackRun(); } };
  F.onsubmit=e=>{ e.preventDefault(); indCrackRun(); }; }
async function indCrackRun(){ const C=S.ind.crack; if(!C.uid) return toast("Pick your ship");
  if(indN(C.mass)==null||indN(C.res)==null) return toast("Type the rock's mass and resistance");
  C.busy=true; indCrackFormPaint();
  let r; try{ r=await api().ind_crack(C.uid,indN(C.mass),indN(C.res),indN(C.inst),C.gadget==="auto"?null:C.gadget,!!C.actives); }catch(e){ r={ok:false,error:String(e)}; }
  C.busy=false; C.result=r; indCrackFormPaint(); indCrackOutPaint();
  if(r?.ok&&!C.curve) api().ind_crack_curve(C.uid,C.gadget==="auto"?null:C.gadget,!!C.actives).then(c=>{ C.curve=c?.ok?c.points:null; indCrackOutPaint(); }).catch(()=>{}); }
const IND_VERDICT={easy:["Cracks easily","ok"],ok:["Cracks: hold the power steady","ok"],crew:["Cracks with several lasers","warn"],gadget:["Needs a gadget","warn"],no:["Won't crack with this ship","bad"]};
function indCrackOutPaint(){ const el=$("ind-crack-out"); if(!el) return; const C=S.ind.crack, r=C.result;
  if(!r){ el.innerHTML=""; return; }
  if(!r.ok){ el.innerHTML=`<div class="ogx-empty">${esc(r.error||"Couldn't check it")}</div>`; return; }
  const [vt,vc]=IND_VERDICT[r.verdict]||["",""], pct=Math.round(r.ratio*100);
  const multi=r.lasers.length>1;
  const sub=r.verdict==="crew"?`It takes ${r.lasers_needed} of the ${r.lasers.length} lasers on it at once: ${r.lasers_needed} people on the turrets.`
    :r.verdict==="gadget"?`Put a ${esc(r.gadgets.find(g=>g.works)?.name||"gadget")} on the rock first: it cuts the rock's resistance enough to break it.`
    :r.verdict==="no"?`Your lasers reach ${pct}% of what it takes. ${multi?"Even with every laser on it. ":""}Try a rock with less mass or resistance, a gadget, or a Max Power loadout.`
    :r.throttle!=null?`About ${Math.ceil(r.throttle)}% laser power ${multi?"on each laser ":""}breaks it. Bring the power up slowly and keep the charge in the green.`:"";
  const lasers=r.lasers.map(L=>`<tr><td><b>${esc(L.name)}</b><small>${esc(L.label||"")}${L.modules.length?` · ${esc(L.modules.map(m=>m.name+(m.active?" (active)":"")).join(", "))}`:""}${L.skipped?.length?` · not counted: ${esc(L.skipped.join(", "))}`:""}</small></td>
      <td>${Math.round(L.power_now).toLocaleString()}</td><td>${L.eff_res}%</td><td>${Math.round(L.effective).toLocaleString()}</td></tr>`).join("");
  const g=r.gadgets||[];
  el.innerHTML=`<div class="ind-verdict ${vc}"><div><b>${esc(vt)}</b><span>${sub}</span></div><div class="ind-ratio"><b>${pct}%</b><small>of the power it takes</small></div></div>
    <div class="ind-meter ${vc}"><i style="width:${(pct/Math.max(100,pct)*100).toFixed(1)}%"></i><em style="left:${(100/Math.max(100,pct)*100).toFixed(1)}%" title="What it takes"></em></div>
    <div class="ind-cols"><div><table class="svp-table ind-table"><thead><tr><th>Laser</th><th>Power</th><th>Rock resists</th><th>Gets through</th></tr></thead><tbody>${lasers}</tbody></table>
        <div class="ind-kv"><span>It takes</span><b>${Math.round(r.need).toLocaleString()}</b><span>You bring</span><b>${Math.round(r.have).toLocaleString()}</b>${r.instability!=null?`<span>Instability with your gear</span><b>${r.instability}</b>`:""}${r.gadget?`<span>Gadget</span><b>${esc(r.gadget.name)}</b>`:""}</div>
        ${g.length&&r.verdict!=="easy"?`<div class="mk-h" style="margin-top:12px">With a gadget</div>${g.slice(0,5).map(x=>`<div class="ind-row"><div><b>${esc(x.name)}</b><small>resistance ${x.resistance>0?"+":""}${x.resistance}%${x.instability!=null?` · instability ${x.instability>0?"+":""}${x.instability}%`:""}</small></div><span class="${x.works?"ok":""}">${Math.round(x.ratio*100)}%${x.works?" ✓":""}</span></div>`).join("")}`:""}</div>
      <div>${indCurveSvg(C.curve,indN(C.res),indN(C.mass))}</div></div>
    <div class="row ind-acts"><button class="btn small primary" data-indlog="1">It cracked: log it</button><button class="btn small ghost" data-indlog="0">It didn't: log it</button>
      <button class="btn small ghost" data-indrec="${esc(C.uid)}" title="My Fleet › this ship › Recommended loadout, on Max Power">Best loadout for this rock</button></div>`;
  for(const b of el.querySelectorAll("[data-indlog]")) b.onclick=()=>indRockLogFromCrack(b.dataset.indlog==="1");
  const rec=el.querySelector("[data-indrec]"); if(rec) rec.onclick=()=>indOpenRec(rec.dataset.indrec); }
// The breakability curve: the heaviest rock your ship breaks at each resistance, and this rock on it
function indCurveSvg(pts,res,mass){ if(!pts?.length) return `<div class="ind-curve-wait">${qLoader("Drawing what your ship can break…")}</div>`;
  const W=420,H=230,pl=52,pb=30,pt=12,pr=12, maxY=Math.max(...pts.map(p=>p[1]),mass||0)*1.08||1;
  const x=r=>pl+(r/90)*(W-pl-pr), y=v=>H-pb-(v/maxY)*(H-pb-pt);
  const path=pts.map((p,i)=>`${i?"L":"M"}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(" ");
  const area=`${path} L${x(90)},${H-pb} L${x(0)},${H-pb} Z`;
  const ticks=[0,.25,.5,.75,1].map(f=>f*maxY);
  const dot=res!=null&&mass!=null?`<circle cx="${x(Math.min(90,res))}" cy="${y(mass)}" r="5" class="ind-dot"/><text x="${x(Math.min(90,res))+8}" y="${y(mass)-6}" class="ind-lbl">this rock</text>`:"";
  return `<svg class="ind-curve" viewBox="0 0 ${W} ${H}" role="img" aria-label="The heaviest rock your ship breaks at each resistance">
    ${ticks.map(v=>`<line x1="${pl}" x2="${W-pr}" y1="${y(v)}" y2="${y(v)}" class="g"/><text x="${pl-6}" y="${y(v)+4}" class="t" text-anchor="end">${v>=1000?Math.round(v/1000)+"k":Math.round(v)}</text>`).join("")}
    ${[0,30,60,90].map(r=>`<text x="${x(r)}" y="${H-10}" class="t" text-anchor="middle">${r}%</text>`).join("")}
    <path d="${area}" class="a"/><path d="${path}" class="l"/>${dot}
    </svg><div class="muted" style="font-size:12px;margin-top:4px">Resistance along the bottom, mass (kg) up the side. Under the line: your ship breaks it.</div>`; }
// "Best loadout": My Fleet with this ship open on its Recommended card, set to the job (Max Power for a rock that
// won't break, the salvage role for a salvage ship), and a "← Back to Mining" button to come straight back
async function indToFleetRec(uid,role,rock,back){ S.flSel=uid; S.flSlot=null; S.flRec=null; S.ind.back=back;
  indTab("fleet");
  let ready=false;
  for(let k=0;k<100;k++){ await new Promise(r=>setTimeout(r,100)); if(S.tab!=="fleet") return; indBackBtn(); if($("fl-recbtn")&&S.flLoad?.uid===uid){ ready=true; break; } }
  if(!ready||typeof recLoad!=="function"||S.tab!=="fleet") return;            // the ship didn't load: the back button stays
  await recLoad(uid,role,rock||"any"); indBackBtn();
  setTimeout(()=>$("fl-rec")?.scrollIntoView({behavior:"smooth",block:"start"}),120); }
function indOpenRec(uid){ const res=indN(S.ind.crack.res);
  return indToFleetRec(uid,"mine_power",res!=null&&res>=35?"dense":"any",{tab:"ind-mining",label:"Mining",focus:"crack"}); }
// the back button, kept at the top of My Fleet's page while you came from Industry (it redraws often)
function indBackBtn(){ const P=$("fl-panel"); if(!P||S.tab!=="fleet"||!S.ind.back){ document.getElementById("ind-back")?.remove(); return; }
  if(document.getElementById("ind-back")) return;
  const b=Object.assign(document.createElement("div"),{id:"ind-back",className:"ind-back"});
  b.innerHTML=`<button class="btn small primary">← Back to ${esc(S.ind.back.label)}</button>`;
  b.firstChild.onclick=()=>{ const t=S.ind.back; S.ind.back=null; b.remove(); if(t.focus) S.ind.focus=t.focus; indTab(t.tab); };
  P.prepend(b); }
new MutationObserver(()=>{ if(S.ind?.back) indBackBtn(); }).observe(document.getElementById("fl-panel")||document.body,{childList:true});
// any other tab or rail click you make yourself ends the trip
document.addEventListener("click",e=>{ if(e.isTrusted&&S.ind?.back&&e.target.closest("#tabs .tab,#rail [data-group]")) S.ind.back=null; },true);
async function indRockLogFromCrack(cracked){ const C=S.ind.crack, s=(S.ind.ships||[]).find(x=>x.uid===C.uid);
  const r=await api().ind_rock_log({mass:indN(C.mass),resistance:indN(C.res),instability:indN(C.inst),cracked,ship:s?.full||null,gadget:C.gadget!=="auto"?C.gadget:null,place:S.live?.travel?.place||S.youAt||null});
  if(!r.ok) return toast(r.error); S.ind.rocks=[r.rock,...(S.ind.rocks||[])]; indLogPaint(); toast(cracked?"Logged: it cracked":"Logged: it didn't crack"); }
// ---- Signature lookup
function indSigPaint(){ const el=$("ind-sig-body"); if(!el) return; const G=S.ind.sig, r=G.res;
  el.innerHTML=`<p class="muted ind-p">A rock's radar signature is its type's base signature times how many rocks are there. Type what your scanner shows.</p>
    <form class="row" style="gap:6px" data-indsiggo="1"><input class="field" data-indsig="q" inputmode="numeric" value="${esc(G.q)}" placeholder="e.g. 9510" style="flex:1"><button class="btn small primary" type="submit">Look up</button></form>
    ${r?r.ok?(r.matches.length?`<div class="ind-list">${r.matches.map(m=>`<div class="ind-row"><div><b>${m.count} × ${esc(m.type)}</b><small>base ${Math.round(m.base).toLocaleString()} · ${esc(m.source)}${m.off_pct>0.05?` · ${m.off_pct}% off`:""}</small></div></div>`).join("")}</div>`
      :`<div class="ogx-empty">${r.known?"No known rock type adds up to that.":"Quantum doesn't know any base signatures yet."} Log rocks with their signature and how many there were (Rock log below) and it learns them.</div>`)
      :`<div class="ogx-empty">${esc(r.error)}</div>`:""}
    <details class="ind-det"><summary>Known base signatures</summary><div id="ind-sig-bases">${G.bases?G.bases.length?G.bases.map(b=>`<div class="ind-row"><div><b>${esc(b.type)}</b><small>${esc(b.source)}${b.n?` · ${b.n} rocks`:""}</small></div><span>${Math.round(b.base).toLocaleString()}</span></div>`).join(""):`<div class="muted" style="font-size:12.5px">None yet.</div>`:qLoader("Loading…")}</div></details>`;
  const F=el.querySelector("form"); F.querySelector("input").oninput=e=>{ G.q=e.target.value; };
  F.onsubmit=async e=>{ e.preventDefault(); if(!G.q.trim()) return; let r; try{ r=await api().ind_signature_lookup(G.q); }catch(err){ r={ok:false,error:String(err)}; } G.res=r; indSigPaint(); };
  const det=el.querySelector("details"); det.ontoggle=()=>{ if(det.open&&!G.bases) api().ind_signatures().then(r=>{ G.bases=r?.bases||[]; indSigPaint(); el.querySelector("details").open=true; }).catch(()=>{}); }; }
// ---- Where to mine: an ore's places by quality, on the map, into your route
function indRockDl(){ if(typeof rfOres==="function") rfOres(); }
function indWherePaint(){ const el=$("ind-where-body"); if(!el) return; const M=S.ind.mine, r=M.res;
  const minq=indN(M.minq);
  const L=r?.list?r.list.filter(x=>minq==null||!x.quality||x.quality[1]>=minq):[];
  el.innerHTML=`<form class="row" style="gap:6px" data-indwherego="1"><input class="field" data-indw="q" data-qlist="ref-ore-dl" value="${esc(M.q)}" placeholder="Ore, e.g. Quantanium" style="flex:1" autocomplete="off">
      <input class="field" data-indw="minq" inputmode="numeric" value="${esc(M.minq)}" placeholder="Min quality" style="width:110px" title="Only places where the ore can be this quality or better (crafting asks for quality)">
      <button class="btn small primary" type="submit">Find</button></form>
    ${M.busy?qLoader("Looking it up…"):r?r.error?`<div class="ogx-empty">${esc(r.error)}</div>`:L.length?`<div class="row" style="gap:6px;margin:8px 0"><button class="btn small" data-indwmap="1">Show on map</button>${L[0].place?`<button class="btn small ghost" data-indwadd="${esc(L[0].place)}">Add best spot to route</button>`:""}<span class="muted" style="font-size:12px">${r.near?"Nearest first":"Best odds first"}</span></div>
      <div class="ind-list">${L.slice(0,10).map(x=>{ const inR=x.place&&S.live?.route?.includes(x.place);
        return `<div class="ind-row"><div><b>${esc(x.name)}</b><small>${esc([x.system,(x.methods||[]).join(", "),x.chance?`${x.chance<0.01?"<1":Math.round(x.chance*100)}% of deposits`:"",x.quality?`quality ${x.quality[0]}–${x.quality[1]}`:"",x.dist!=null?`${fmtDist(x.dist)} away`:""].filter(Boolean).join(" · "))}</small></div>
          ${x.place?`<button class="iconbtn ${inR?"added":""}" data-indwadd="${esc(x.place)}" title="${inR?"In your route":"Add to your route"}">${inR?"✓":"+"}</button>`:""}</div>`; }).join("")}</div>`
      :`<div class="ogx-empty">No places found${minq!=null?" at that quality":""}.</div>`:`<p class="muted ind-p">Where an ore, gem or harvestable is found, with the odds and the quality range each place gives, from the Star Citizen Wiki's resource data.</p>`}`;
  const F=el.querySelector("form"); for(const x of F.querySelectorAll("[data-indw]")) x.oninput=()=>{ M[x.dataset.indw]=x.value; if(x.dataset.indw==="minq"&&M.res) indWherePaint(); };
  F.onsubmit=async e=>{ e.preventDefault(); if(!M.q.trim()) return; M.busy=true; indWherePaint(); M.res=await indWhereFind(M.q.trim()); M.busy=false; indWherePaint(); };
  for(const b of el.querySelectorAll("[data-indwadd]")) b.onclick=async()=>{ const n=b.dataset.indwadd; const rr=await api().add_stops([n],true); if(typeof poll==="function") await poll(); toast(rr?.added?.length?`Added ${n} to your route`:`${n} is already your last stop`); indWherePaint(); };
  const mp=el.querySelector("[data-indwmap]"); if(mp) mp.onclick=()=>indWhereMap(L); }
async function indWhereFind(name){ let r; try{ r=await api().commodity_sources(name); }catch(_){ r=null; }
  // the places as Quantum's map knows them (mineSpots in refinery.js), with each one's quality range
  let spots=null; try{ spots=typeof mineSpots==="function"?await mineSpots(name):null; }catch(_){ spots=null; }
  if(!spots?.list?.length&&!(r?.ok&&r.sources?.length)) return {error:`Quantum doesn't know where ${name} is found yet.`};
  const q={}; for(const x of r?.sources||[]) q[squash(x.display||x.name)]=x.quality;
  return {near:spots?.near,list:(spots?.list||[]).map(x=>({...x,quality:q[squash(x.name)]||null}))}; }
function indWhereMap(L){ const marks={}; for(const x of L){ const n=x.place||x.body; if(!n||marks[n]) continue; if(!S.locMap[n]&&!S.bodyMap[n]) continue;
    marks[n]={name:n,label:`${(x.methods||[]).join(", ")||"Found here"}${x.quality?` · Q${x.quality[0]}–${x.quality[1]}`:""}`,color:"#ffb454"}; }
  const list=Object.values(marks); if(!list.length) return toast("None of these places are on Quantum's map yet");
  const sysOf=n=>S.locMap[n]?.system||S.bodyMap[n]?.system, here=list.some(m=>sysOf(m.name)===S.system)?S.system:sysOf(list[0].name);
  if(here&&here!==S.system) setSystem(here,false);
  S.mapMarks=list; S.mapMarksBy="ind"; indPanel().classList.remove("show"); $("map-back")?.classList.add("show");
  S.ind.mapBack=true; fitRoute(true,list.filter(m=>sysOf(m.name)===here).map(m=>m.name)); }
// ---- the rock log
function indLogPaint(){ const el=$("ind-log-body"); if(!el) return; const L=S.ind.rocks||[], f=S.ind.logForm;
  el.innerHTML=`${f?`<form class="ind-form ind-logform" data-indloggo="1"><div class="ind-three"><label class="obk-fl"><span>Rock type</span><input class="field" data-indl="type" value="${esc(f.type||"")}" placeholder="e.g. Quantanium (or Granite)"></label>
        <label class="obk-fl"><span>Signature</span><input class="field" data-indl="signature" inputmode="numeric" value="${esc(f.signature||"")}" placeholder="radar"></label>
        <label class="obk-fl"><span>How many rocks</span><input class="field" data-indl="count" inputmode="numeric" value="${esc(f.count||"")}" placeholder="e.g. 3"></label></div>
      <div class="ind-three"><label class="obk-fl"><span>Mass (kg)</span><input class="field" data-indl="mass" inputmode="decimal" value="${esc(f.mass||"")}"></label>
        <label class="obk-fl"><span>Resistance %</span><input class="field" data-indl="resistance" inputmode="decimal" value="${esc(f.resistance||"")}"></label>
        <label class="obk-fl"><span>Where</span><input class="field" data-indl="place" value="${esc(f.place||"")}" data-qlist="places-dl"></label></div>
      <div class="row" style="gap:6px"><button class="btn small primary" type="submit">Log it</button><button class="btn small ghost" type="button" data-indlogx="1">Cancel</button><span class="muted" style="font-size:12px">Signatures with a count teach the lookup above (and, signed in, everyone's).</span></div></form>`
      :`<div class="row" style="gap:6px;margin-bottom:8px"><button class="btn small" data-indlogadd="1">+ Log a rock</button></div>`}
    ${L.length?`<div class="svp-tw"><table class="svp-table ind-table"><thead><tr><th>When</th><th>Rock</th><th>Mass</th><th>Resist.</th><th>Signature</th><th>Cracked</th><th></th></tr></thead><tbody>
      ${L.slice(0,25).map(r=>`<tr><td>${agoTs(r.at)}</td><td>${esc(r.type||"—")}${r.place?`<small>${esc(r.place)}</small>`:""}</td><td>${r.mass!=null?Math.round(r.mass).toLocaleString():"—"}</td><td>${r.resistance!=null?r.resistance+"%":"—"}</td>
        <td>${r.signature!=null?Math.round(r.signature).toLocaleString()+(r.count?` (${r.count})`:""):"—"}</td><td>${r.cracked===true?`<span class="ok">Yes</span>`:r.cracked===false?`<span class="bad">No</span>`:"—"}${r.ship?`<small>${esc(r.ship)}</small>`:""}</td>
        <td><button class="obk-x" data-indrockdel="${esc(r.id)}" aria-label="Delete">×</button></td></tr>`).join("")}</tbody></table></div>`:`<div class="ogx-empty">Nothing logged yet.</div>`}`;
  const add=el.querySelector("[data-indlogadd]"); if(add) add.onclick=()=>{ S.ind.logForm={place:S.live?.travel?.place||""}; indLogPaint(); };
  const x=el.querySelector("[data-indlogx]"); if(x) x.onclick=()=>{ S.ind.logForm=null; indLogPaint(); };
  const F=el.querySelector("[data-indloggo]"); if(F){ for(const i of F.querySelectorAll("[data-indl]")) i.oninput=()=>{ S.ind.logForm[i.dataset.indl]=i.value; };
    F.onsubmit=async e=>{ e.preventDefault(); const r=await api().ind_rock_log({...S.ind.logForm,mass:indN(f.mass),resistance:indN(f.resistance),signature:indN(f.signature),count:f.count});
      if(!r.ok) return toast(r.error); S.ind.rocks=[r.rock,...L]; S.ind.logForm=null; S.ind.sig.bases=null; indLogPaint(); toast("Rock logged"); }; }
  for(const b of el.querySelectorAll("[data-indrockdel]")) b.onclick=async()=>{ await api().ind_rock_delete(b.dataset.indrockdel); S.ind.rocks=L.filter(r=>r.id!==b.dataset.indrockdel); indLogPaint(); }; }

// =================================================================== Salvage
async function indSalvage(){ indSide("ind-salvage"); const P=indPanel();
  if(!S.ind.salv.prices) P.innerHTML=qLoader("Looking up salvage prices…");
  const V=S.ind.salv;
  await Promise.all([V.prices?null:api().ind_salvage_prices().then(r=>{ V.prices=r?.ok?r.goods:{error:r?.error}; }).catch(e=>{ V.prices={error:String(e)}; }),
    V.rightsList?null:api().ind_salvage_rights().then(r=>{ V.rightsList=r?.rights||[]; }).catch(()=>{ V.rightsList=[]; }),
    S.ind.wrecks?null:indWrecksLoad()]);
  if(S.tab!=="ind-salvage") return; indSalvagePaint();
  if(!V.ships) api().ind_salvage_ships().then(r=>{ V.ships=r?.ships||[]; if(!V.uid&&V.ships[0]) V.uid=V.ships[0].uid; if(S.tab==="ind-salvage") indSalvagePaint(); }).catch(()=>{ V.ships=[]; }); }
async function indWrecksLoad(){ let r; try{ r=await api().ind_wrecks(); }catch(_){ r=null; } S.ind.wrecks=r||{ok:false,wrecks:[]}; return S.ind.wrecks; }
function indSalvagePaint(){ const P=indPanel(), V=S.ind.salv;
  P.innerHTML=`<div class="iv-wrap wide ind-wrap"><div class="wk-hero"><span class="pg-ic big ind-ic">${gameIcon("salvageable")}</span><div><h2>Salvage</h2><div class="muted">What a haul is worth and where to sell it, your scrapers, and wrecks other players have seen.</div></div></div>
    <div class="ind-grid two"><section class="ogx-card ind-wide" id="ind-run"><div class="ogx-ch"><h3>Salvage run</h3></div><div id="ind-run-body"></div></section>
      <section class="ogx-card" id="ind-ships"><div class="ogx-ch"><h3>Your salvage ships</h3></div><div id="ind-ships-body"></div></section>
      <section class="ogx-card" id="ind-wrecks"><div class="ogx-ch"><h3>Wrecks</h3><span class="obk-sp"></span>${S.ind.wrecks?.ok?`<button class="btn small" data-indwreckadd="1">+ Report a wreck</button>`:""}</div><div id="ind-wrecks-body"></div></section></div></div>`;
  indRunPaint(); indSalvShipsPaint(); indWrecksPaint();
  const wa=P.querySelector("[data-indwreckadd]"); if(wa) wa.onclick=()=>{ S.ind.wreckForm={place:S.live?.travel?.place||"",size:"",ship:"",region:"US",note:""}; indWrecksPaint(); }; }
function indRunPaint(){ const el=$("ind-run-body"); if(!el) return; const V=S.ind.salv, G=Array.isArray(V.prices)?V.prices:[];
  const best=code=>G.find(g=>g.code===code)?.sell?.[0]||null, rmc=best("RMC"), cm=best("CMAT");
  const nR=indN(V.rmc)||0, nC=indN(V.cmat)||0, mins=indN(V.mins), cost=(indN(V.cost)||0)+(indN(V.rights)||0);
  const value=(rmc?nR*rmc.price:0)+(cm?nC*cm.price:0), profit=value-cost, perH=mins?profit/(mins/60):null;
  const ship=(V.ships||[]).find(s=>s.uid===V.uid), over=ship?.scu&&nR+nC>ship.scu;
  el.innerHTML=`${V.prices?.error?`<div class="ogx-empty">${esc(V.prices.error)}</div>`:""}
    <div class="ind-cols"><form class="ind-form" data-indrungo="1">
      <div class="ind-two"><label class="obk-fl"><span>Recycled Material Composite (RMC)</span><input class="field" data-indr="rmc" inputmode="decimal" value="${esc(V.rmc)}" placeholder="SCU"></label>
        <label class="obk-fl"><span>Construction Materials (CMAT)</span><input class="field" data-indr="cmat" inputmode="decimal" value="${esc(V.cmat)}" placeholder="SCU"></label></div>
      <div class="ind-three"><label class="obk-fl"><span>Time it took</span><input class="field" data-indr="mins" inputmode="numeric" value="${esc(V.mins)}" placeholder="minutes"></label>
        <label class="obk-fl"><span>Salvage rights</span><select class="field" data-indr="rights"><option value="">None</option>${(V.rightsList||[]).filter(x=>x.buy_in).map(x=>`<option value="${x.buy_in}" ${String(V.rights)===String(x.buy_in)?"selected":""}>${esc(x.size||"")} near ${esc(x.where||"")} · ${Math.round(x.buy_in).toLocaleString()}</option>`).join("")}</select></label>
        <label class="obk-fl"><span>Other costs</span><input class="field" data-indr="cost" inputmode="decimal" value="${esc(V.cost)}" placeholder="fuel, repairs (aUEC)"></label></div>
      ${(V.ships||[]).length?`<label class="obk-fl"><span>Ship</span><select class="field" data-indr="uid">${V.ships.map(s=>`<option value="${esc(s.uid)}" ${s.uid===V.uid?"selected":""}>${esc(s.name)}${s.scu?` · ${s.scu} SCU`:""}</option>`).join("")}</select></label>`:""}
      </form>
      <div class="ind-result"><div class="ind-big"><b>${indMoney(value)}</b><span>your haul's worth at the best prices</span></div>
        <div class="ind-kv">${rmc?`<span>RMC sells best at</span><b>${esc(rmc.where)} · ${Math.round(rmc.price).toLocaleString()}/SCU</b>`:`<span>RMC</span><b>No price reported</b>`}
          ${cm?`<span>CMAT sells best at</span><b>${esc(cm.where)} · ${Math.round(cm.price).toLocaleString()}/SCU</b>`:`<span>CMAT</span><b>No price reported</b>`}
          ${cost?`<span>Costs</span><b>${indMoney(cost)}</b><span>Profit</span><b class="${profit>=0?"ok":"bad"}">${indMoney(profit)}</b>`:""}
          ${perH!=null?`<span>Per hour</span><b>${indMoney(perH)}</b>`:""}</div>
        ${over?`<div class="svp-note">That's more than ${esc(ship.name)} holds (${ship.scu} SCU): it'll take more than one trip.</div>`:""}
        <div class="row" style="gap:6px;margin-top:8px">${rmc?.place?`<button class="btn small primary" data-indrunroute="${esc(rmc.place)}" title="Add ${esc(rmc.place)} to your route">Route to the RMC buyer</button>`:""}${cm?.place&&cm.place!==rmc?.place?`<button class="btn small ghost" data-indrunroute="${esc(cm.place)}" title="Add ${esc(cm.place)} to your route">Route to the CMAT buyer</button>`:""}</div></div></div>`;
  const F=el.querySelector("form"); for(const x of F.querySelectorAll("[data-indr]")) x.oninput=x.onchange=()=>{ V[x.dataset.indr]=x.value; clearTimeout(S.ind.runT); S.ind.runT=setTimeout(()=>{ const a=document.activeElement?.dataset?.indr; indRunPaint(); if(a){ const n=$("ind-run-body")?.querySelector(`[data-indr="${a}"]`); if(n){ n.focus(); try{ n.setSelectionRange(n.value.length,n.value.length); }catch(_){} } } },350); };
  for(const b of el.querySelectorAll("[data-indrunroute]")) b.onclick=async()=>{ const n=b.dataset.indrunroute; const r=await api().add_stops([n],true); if(typeof poll==="function") await poll(); toast(r?.added?.length?`Added ${n} to your route`:`${n} is already your last stop`); }; }
function indSalvShipsPaint(){ const el=$("ind-ships-body"); if(!el) return; const L=S.ind.salv.ships;
  if(!L){ el.innerHTML=qLoader("Reading your salvage ships…"); return; }
  el.innerHTML=L.length?L.map(s=>`<div class="ind-row"><div><b>${esc(s.name)}</b><small>${esc([s.heads?plural(s.heads,"scraper head"):"",s.scu?`${s.scu} SCU`:"",(s.modules||[]).filter(Boolean).join(", ")].filter(Boolean).join(" · "))}</small>
      <small>${esc([s.speed?`speed ×${s.speed}`:"",s.radius?`radius ×${s.radius}`:"",s.efficiency?`efficiency ${s.efficiency}`:""].filter(Boolean).join(" · "))}</small></div>
      <button class="btn small ghost" data-indsrec="${esc(s.uid)}" title="My Fleet › Recommended loadout for salvage">Best loadout</button></div>`).join("")
    :`<div class="ogx-empty">No salvage ships in My Fleet (Vulture, Reclaimer, Fortune, Salvation, MOTH). Add yours there and their scrapers show here.</div>`;
  for(const b of el.querySelectorAll("[data-indsrec]")) b.onclick=()=>indToFleetRec(b.dataset.indsrec,"salv_yield","any",{tab:"ind-salvage",label:"Salvage"}); }
function indWrecksPaint(){ const el=$("ind-wrecks-body"); if(!el) return; const W=S.ind.wrecks, f=S.ind.wreckForm;
  const form=f?`<form class="ind-form" data-indwrgo="1"><label class="obk-fl"><span>Where</span><input class="field" data-indwr="place" data-qlist="places-dl" value="${esc(f.place)}" placeholder="A place on the map, or describe it"></label>
      <div class="ind-three"><label class="obk-fl"><span>Size</span><select class="field" data-indwr="size">${["","Small","Medium","Large","Capital"].map(x=>`<option ${f.size===x?"selected":""} value="${x}">${x||"—"}</option>`).join("")}</select></label>
        <label class="obk-fl"><span>Ship (if you know)</span><input class="field" data-indwr="ship" value="${esc(f.ship)}"></label>
        <label class="obk-fl"><span>Server region</span><select class="field" data-indwr="region">${["US","EU","AUS","ASIA"].map(x=>`<option ${f.region===x?"selected":""}>${x}</option>`).join("")}</select></label></div>
      <label class="obk-fl"><span>Note (optional)</span><input class="field" data-indwr="note" maxlength="200" value="${esc(f.note)}"></label>
      <div class="row" style="gap:6px"><button class="btn small primary" type="submit">Send</button><button type="button" class="btn small ghost" data-indwrx="1">Cancel</button></div></form>`:"";
  const L=W?.wrecks||[];
  // the wreck sites on Quantum's map (the game's own wrecks and ship graveyards), in the system you're in, nearest first
  const sys=S.live?.player?.system||S.system, t=typeof now==="function"?now():Date.now()/1000;
  const sites=Object.values(S.locMap||{}).filter(x=>x.type==="wreck"&&x.system===sys&&x.pos)
    .map(x=>({L:x,d:typeof distFromYou==="function"?distFromYou(globalPos(x,t),x.system):null}))
    .sort((a,b)=>(a.d??9e15)-(b.d??9e15)||String(a.L.body||"").localeCompare(String(b.L.body||""))||a.L.name.localeCompare(b.L.name));
  const known=`<div class="mk-h">Wreck sites in ${esc(sys||"this system")}<span class="muted" style="font-weight:400"> · from the game, on the map</span></div>
    ${sites.length?`<div class="row" style="gap:6px;margin:4px 0 6px"><button class="btn small ghost" data-indwrmap="1">Show them on the map</button><span class="muted" style="font-size:12px">${plural(sites.length,"site")}${sites[0].d!=null?", nearest first":""}</span></div>
      <div class="ind-list">${sites.slice(0,S.ind.wrAll?sites.length:8).map(({L:x,d})=>{ const inR=S.live?.route?.includes(x.name);
        return `<div class="ind-row"><div><b>${esc(x.name)}</b><small>${esc([x.body||"In space",d!=null?`${fmtDist(d)} away`:""].filter(Boolean).join(" · "))}</small></div><button class="iconbtn ${inR?"added":""}" data-indwradd="${esc(x.name)}" title="${inR?"In your route":"Add to your route"}">${inR?"✓":"+"}</button></div>`; }).join("")}</div>
      ${sites.length>8&&!S.ind.wrAll?`<button class="btn small ghost" data-indwrall="1" style="margin-top:6px">Show all ${sites.length}</button>`:""}`
    :`<div class="ogx-empty">No wreck sites on the map in ${esc(sys||"this system")}.</div>`}`;
  const reports=!W?"":W.ok?`<div class="mk-h" style="margin-top:14px">Reported by players<span class="muted" style="font-weight:400"> · fresh wrecks, last ${W.keep_h||6} h</span></div>
      ${L.length?L.map(w=>`<div class="ind-row"><div><b>${esc(w.place)}</b><small>${esc([w.size,w.ship,w.region?`${w.region} servers`:"",w.note].filter(Boolean).join(" · "))}</small><small>${agoTs(w.at)}</small></div>
        <div class="row" style="gap:4px">${S.locMap[w.place]?`<button class="iconbtn" data-indwradd="${esc(w.place)}" title="Add to your route">+</button>`:""}${w.by_me?`<button class="btn small ghost" data-indwrdel="${esc(w.id)}">Withdraw</button>`:""}</div></div>`).join("")
        :`<div class="ogx-empty">None reported lately. Seen a fresh wreck (a ship that just went down)? Report it so salvagers can find it.</div>`}`
    :`<div class="muted" style="font-size:12px;margin-top:12px">Fresh wrecks reported by other players (ships that just went down) will show here once the Quantum server keeps them.</div>`;
  el.innerHTML=form+known+reports;
  const wm=el.querySelector("[data-indwrmap]"); if(wm) wm.onclick=()=>indWhereMap(sites.map(({L:x})=>({place:x.name,methods:["Wreck"]})));
  const wl=el.querySelector("[data-indwrall]"); if(wl) wl.onclick=()=>{ S.ind.wrAll=true; indWrecksPaint(); };
  const F=el.querySelector("[data-indwrgo]"); if(F){ for(const x of F.querySelectorAll("[data-indwr]")) x.oninput=x.onchange=()=>{ f[x.dataset.indwr]=x.value; };
    F.querySelector("[data-indwrx]").onclick=()=>{ S.ind.wreckForm=null; indWrecksPaint(); };
    F.onsubmit=async e=>{ e.preventDefault(); const L0=S.locMap[f.place]; const r=await api().ind_wreck_report(f.place,{...f,system:L0?.system||S.system}); if(!r.ok) return toast(r.error);
      S.ind.wreckForm=null; await indWrecksLoad(); indWrecksPaint(); toast("Thanks: the wreck is on the list"); }; }
  for(const b of el.querySelectorAll("[data-indwradd]")) b.onclick=async()=>{ const n=b.dataset.indwradd; const r=await api().add_stops([n],true); if(typeof poll==="function") await poll(); toast(r?.added?.length?`Added ${n} to your route`:`${n} is already your last stop`); };
  for(const b of el.querySelectorAll("[data-indwrdel]")) b.onclick=async()=>{ const r=await api().ind_wreck_withdraw(b.dataset.indwrdel); if(!r.ok) return toast(r.error||"Couldn't withdraw it"); await indWrecksLoad(); indWrecksPaint(); }; }

// =================================================================== Refinery › Refine or sell? (drawn by refinery.js's rfMain when S.rf.show==="calc")
function indRefineHtml(){ const R=S.ind.refine, r=R.res, q=R.quote, scu=indN(R.scu);
  const rawP=r?.raw?.sell?.[0], refP=r?.refined?.sell?.[0];
  const rawV=rawP&&scu?scu*rawP.price:null;
  const mins=(+q.d||0)*1440+(+q.h||0)*60+(+q.m||0), y=indN(q.yield), cost=indN(q.cost)||0;
  const refV=refP&&y!=null?y*refP.price:null, net=refV!=null?refV-cost:null;
  const breakeven=refP&&scu?((rawV||0)+cost)/refP.price:null;
  const better=net!=null?(rawV==null||net>rawV):null;
  return `<div class="iv-wrap"><div class="wk-hero"><span class="pg-ic big">${typeof RF_SVG!=="undefined"?RF_SVG:""}</span><div><h2>Refine or sell?</h2><div class="muted">Is refining your ore worth it, or should you sell it as it is? Prices from UEX and Quantum datarunners; refinery bonuses from UEX.</div></div></div>
    <div class="ind-grid two"><section class="ogx-card"><div class="ogx-ch"><h3>Your ore</h3></div>
      <form class="ind-form" data-indrfgo="1"><div class="ind-two"><label class="obk-fl"><span>Ore</span><input class="field" data-indrf="ore" data-qlist="ref-ore-dl" value="${esc(R.ore)}" placeholder="e.g. Quantanium" autocomplete="off"></label>
        <label class="obk-fl"><span>How much (raw)</span><input class="field" data-indrf="scu" inputmode="decimal" value="${esc(R.scu)}" placeholder="SCU"></label></div>
        <button class="btn small primary" type="submit">${R.busy?"Looking up…":"Look up prices"}</button></form>
      ${r&&!r.ok?`<div class="ogx-empty">${esc(r.error||"Couldn't look it up")}</div>`:""}
      ${r?.ok?`<div class="ind-kv" style="margin-top:12px"><span>Sold raw (best)</span><b>${rawP?`${Math.round(rawP.price).toLocaleString()}/SCU at ${esc(rawP.where)}`:"Not bought raw anywhere reported"}</b>
        <span>Refined ${esc(r.refined?.name||"")} (best)</span><b>${refP?`${Math.round(refP.price).toLocaleString()}/SCU at ${esc(refP.where)}`:"No sell price reported"}</b>
        ${rawV!=null?`<span>Your ore sold raw</span><b>${indMoney(rawV)}</b>`:""}
        ${breakeven!=null?`<span>Refining pays if the quote gives at least</span><b>${nf(+breakeven.toFixed(2))} SCU refined${cost?` (with ${indMoney(cost)} cost)`:""}</b>`:""}</div>`:""}</section>
    <section class="ogx-card"><div class="ogx-ch"><h3>The terminal's quote</h3></div>
      <p class="muted ind-p">At the refinery terminal, ask for a quote and type what it shows. Quantum works out what you would make.</p>
      <form class="ind-form" data-indqgo="1"><div class="ind-two"><label class="obk-fl"><span>Method</span><select class="field" data-indq="method"><option value="">—</option>${(r?.methods?.length?r.methods.map(m=>m.name):(S.rf?.methods||[])).map(m=>`<option ${q.method===m?"selected":""}>${esc(m)}</option>`).join("")}</select></label>
        <label class="obk-fl"><span>Yield (refined SCU)</span><input class="field" data-indq="yield" inputmode="decimal" value="${esc(q.yield)}"></label></div>
        <div class="ind-two"><label class="obk-fl"><span>Cost</span><input class="field" data-indq="cost" inputmode="decimal" value="${esc(q.cost)}" placeholder="aUEC"></label>
        <div class="obk-fl"><span>Time</span><div class="rf-time"><input class="field" data-indq="d" inputmode="numeric" value="${esc(q.d)}" placeholder="0"><em>d</em><input class="field" data-indq="h" inputmode="numeric" value="${esc(q.h)}" placeholder="0"><em>h</em><input class="field" data-indq="m" inputmode="numeric" value="${esc(q.m)}" placeholder="0"><em>m</em></div></div></div></form>
      ${net!=null?`<div class="ind-verdict ${better?"ok":"bad"}" style="margin-top:10px"><div><b>${better?"Refine it":"Sell it raw"}</b><span>Refined it's worth ${indMoney(refV)}${cost?`, ${indMoney(net)} after the cost`:""}${rawV!=null?`; raw it's ${indMoney(rawV)}`:""}.${mins&&net!=null?` That's ${indMoney((net-(rawV||0))/(mins/60))} an hour more for the wait.`:""}</span></div></div>
        ${better?`<div class="row" style="gap:6px;margin-top:8px"><button class="btn small primary" data-indrfstart="1">Start tracking this order</button></div>`:""}`:""}</section>
    <section class="ogx-card ind-wide"><div class="ogx-ch"><h3>Refineries with a bonus for ${esc(r?.ok?r.ore:R.ore||"this ore")}</h3><span class="muted" style="font-size:12px">UEX: yield bonus at each refinery</span></div>
      ${!r?.ok?`<div class="ogx-empty">Look up an ore to see where it refines best.</div>`:r.bonus.length?`<div class="svp-tw"><table class="svp-table ind-table"><thead><tr><th>Refinery</th><th>Bonus</th><th>Last 30 days</th><th>Distance</th><th></th></tr></thead><tbody>
        ${r.bonus.map(b=>`<tr><td><b>${esc(b.where||b.place||"")}</b><small>${esc(b.system||"")}</small></td><td class="${(b.value||0)>0?"ok":(b.value||0)<0?"bad":""}">${b.value>0?"+":""}${b.value??"—"}%</td><td>${b.month!=null?(b.month>0?"+":"")+b.month+"%":"—"}</td><td>${b.dist!=null?fmtDist(b.dist):"—"}</td>
          <td>${b.place&&S.locMap[b.place]?`<button class="iconbtn" data-indrfroute="${esc(b.place)}" title="Add to your route">+</button>`:""}</td></tr>`).join("")}</tbody></table></div>`:`<div class="ogx-empty">UEX has no refinery bonuses for it.</div>`}
      ${r?.ok&&r.methods?.length?`<div class="mk-h" style="margin-top:14px">Methods</div><div class="svp-tw"><table class="svp-table ind-table"><thead><tr><th>Method</th><th>Yield</th><th>Cost</th><th>Speed</th></tr></thead><tbody>${r.methods.map(m=>`<tr><td><b>${esc(m.name)}</b></td><td>${esc(m.yield||"")}</td><td>${esc(m.cost||"")}</td><td>${esc(m.speed||"")}</td></tr>`).join("")}</tbody></table></div>`:""}</section></div></div>`; }
function indRefineWire(P){ const R=S.ind.refine;
  const F=P.querySelector("[data-indrfgo]"); if(F){ for(const x of F.querySelectorAll("[data-indrf]")) x.oninput=x.onchange=()=>{ R[x.dataset.indrf]=x.value; };
    F.onsubmit=async e=>{ e.preventDefault(); if(!R.ore.trim()) return toast("Which ore?"); R.busy=true; rfMain(); let r; try{ r=await api().ind_refine(R.ore.trim()); }catch(err){ r={ok:false,error:String(err)}; } R.res=r; R.busy=false; rfMain(); }; }
  const Q=P.querySelector("[data-indqgo]"); if(Q){ for(const x of Q.querySelectorAll("[data-indq]")) x.oninput=x.onchange=()=>{ R.quote[x.dataset.indq]=x.value; clearTimeout(S.ind.qT);
      S.ind.qT=setTimeout(()=>{ const a=document.activeElement?.dataset?.indq; rfMain(); if(a){ const n=$("iv-panel")?.querySelector(`[data-indq="${a}"]`); if(n){ n.focus(); try{ n.setSelectionRange(n.value.length,n.value.length); }catch(_){} } } },400); };
    Q.onsubmit=e=>e.preventDefault(); }
  for(const b of P.querySelectorAll("[data-indrfroute]")) b.onclick=async()=>{ const n=b.dataset.indrfroute; const r=await api().add_stops([n],true); if(typeof poll==="function") await poll(); toast(r?.added?.length?`Added ${n} to your route`:`${n} is already your last stop`); };
  const st=P.querySelector("[data-indrfstart]"); if(st) st.onclick=()=>{ const q=R.quote; S.rf.show="active";
    rfOpenForm(null,{location:R.place||S.live?.travel?.place||"",ore:R.ore});
    Object.assign(S.rf.form,{method:q.method||"",d:q.d,h:q.h,m:q.m,cost:q.cost});
    S.rf.form.ores=[{name:R.ore,qty:R.scu,unit:"SCU",yield:q.yield}]; rfMain(); }; }

// =================================================================== Crafting: Can I craft it? (on every blueprint) and the Craft Planner
async function indCraftQueue(){ let r; try{ r=await api().ind_craftq(); }catch(_){ r=null; } S.ind.craft.queue=r?.ok?r.items:[]; S.ind.craft.sync=r?.sync; return S.ind.craft.queue; }
// an ingredient's mark in its row: a resource gets the game's mining marker, an item a crate
const indIngPic=x=>`<span class="obk-pic ind-ingpic">${x.kind==="resource"?gameIcon("mining"):`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 7.5L12 3l8.5 4.5v9L12 21l-8.5-4.5z"/><path d="M3.5 7.5L12 12l8.5-4.5M12 12v9"/></svg>`}</span>`;
// on a blueprint's page (gear.js grBlueprint): what you have toward it, and the ways to get the rest
function indCraftBoxHtml(i){ return `<div class="ogx-card ind-craftbox" id="bp-craft" data-bpuuid="${esc(i.uuid||i.name)}">${qLoader("Checking your inventory…")}</div>`; }
async function indCraftFill(i,times){ const box=$("bp-craft"); if(!box||box.dataset.bpuuid!==(i.uuid||i.name)) return; times=times||+(box.dataset.times||1)||1; box.dataset.times=times;
  let r; try{ r=await api().ind_craft_check(i.ingredients||[],times); }catch(e){ r={ok:false,error:String(e)}; }
  if(!$("bp-craft")||$("bp-craft").dataset.bpuuid!==(i.uuid||i.name)) return;
  const inQ=(S.ind.craft.queue||[]).find(x=>(x.uuid||x.name)===(i.uuid||i.name));
  const cmp=S.ind.craft.compare[(i.uuid||i.name)+"|"+times];
  box.innerHTML=!r.ok?`<div class="ogx-empty">${esc(r.error)}</div>`:`<div class="ogx-ch"><h3>Can I craft it?</h3><span class="ind-pill ${r.ready?"ok":"warn"}">${r.ready?"You have everything":`${r.missing_n} missing`}</span><span class="obk-sp"></span>
      <span class="iv-q"><button data-indt="-1" aria-label="Fewer">−</button><b>× ${times}</b><button data-indt="1" aria-label="More">+</button></span></div>
    ${r.rows.length?`<div class="ind-need">${r.rows.map(x=>{ const pc=x.need?Math.min(100,Math.round(x.have/x.need*100)):100;
      return `<div class="pg-need ${x.missing<=1e-9?"ok":""}">${indIngPic(x)}<div class="t"><b>${esc(x.name)}</b><small>${x.kind==="resource"?"Resource":"Item"}</small></div>
        <div class="m"><div class="obk-meter"><i style="width:${pc}%"></i></div><span>${nf(+x.have.toFixed(3))} / ${nf(+x.need.toFixed(3))}${x.unit?" "+x.unit:""}</span></div>
        <div class="a">${x.missing>1e-9&&x.kind==="resource"?`<button class="btn small ghost" data-indwh="${esc(x.name)}">Where to mine</button>`:""}</div></div>`; }).join("")}</div>`:`<div class="ogx-empty">This blueprint lists no ingredients.</div>`}
    <div class="row ind-acts"><button class="btn small ${inQ?"":"primary"}" data-indq="1">${inQ?`In your craft queue (× ${inQ.qty})`:"Add to craft queue"}</button>
      ${r.missing_n?`<button class="btn small ghost" data-indgoal="1" title="A goal in Inventory › Goals with everything still missing; your inventory counts toward it">Make a goal for what's missing</button><button class="btn small ghost" data-indorgask="1" title="An item goal in your org's bank for each missing material, so org mates can chip in">Ask my org</button>`:""}
      <button class="btn small ghost" data-indcmp="1">${cmp?"Craft or buy: refresh":"Craft or buy?"}</button></div>
    <div id="ind-cmp">${cmp?indCompareHtml(cmp):""}</div>`;
  box.dataset.rows=JSON.stringify(r.rows);
  for(const b of box.querySelectorAll("[data-indt]")) b.onclick=()=>indCraftFill(i,Math.max(1,times+ +b.dataset.indt));
  box.querySelector("[data-indq]").onclick=async()=>{ const q=await api().ind_craftq_set(i.uuid||null,i.name,(inQ?.qty||0)+times); if(!q.ok) return toast(q.error); S.ind.craft.queue=q.items; toast(`${i.name} × ${times} added to your craft queue`); indCraftFill(i,times); };
  const g=box.querySelector("[data-indgoal]"); if(g) g.onclick=()=>indGoalFromMissing(`Craft ${i.name}${times>1?` × ${times}`:""}`,r.rows);
  const o=box.querySelector("[data-indorgask]"); if(o) o.onclick=()=>indOrgAsk(i.name,r.rows);
  for(const b of box.querySelectorAll("[data-indwh]")) b.onclick=()=>{ S.ind.mine.q=b.dataset.indwh; S.ind.mine.res=null; indTab("ind-mining"); setTimeout(async()=>{ S.ind.mine.busy=true; indWherePaint(); S.ind.mine.res=await indWhereFind(S.ind.mine.q); S.ind.mine.busy=false; indWherePaint(); document.getElementById("ind-where")?.scrollIntoView({block:"start"}); },250); };
  box.querySelector("[data-indcmp]").onclick=async()=>{ $("ind-cmp").innerHTML=qLoader("Looking up prices…");
    let c; try{ c=await api().ind_craft_compare(i.out_uuid||null,i.name,i.ingredients||[],times); }catch(e){ c={ok:false,error:String(e)}; }
    S.ind.craft.compare[(i.uuid||i.name)+"|"+times]=c; const el=$("ind-cmp"); if(el) el.innerHTML=indCompareHtml(c); }; }
function indCompareHtml(c){ if(!c?.ok) return `<div class="ogx-empty">${esc(c?.error||"Couldn't look up prices")}</div>`;
  const mt=c.materials_total, bt=c.buy_total;
  const verdict=bt==null?`No shop sells it that Quantum knows of: crafting is the way to get it.`:!c.known_all?`Buying costs ${indMoney(bt)}. Some materials have no price, so the crafting cost (${indMoney(mt)}+) is a floor.`
    :mt<bt?`Crafting saves about ${indMoney(bt-mt)}: the materials are worth ${indMoney(mt)}, buying costs ${indMoney(bt)}.`:`Buying is cheaper by about ${indMoney(mt-bt)} (${indMoney(bt)} to buy, ${indMoney(mt)} in materials).`;
  return `<div class="ind-verdict ${bt==null||mt<bt?"ok":"warn"}" style="margin-top:10px"><div><b>${bt==null?"Craft it":mt<bt&&c.known_all?"Craft it":"Buy it"}</b><span>${esc(verdict)}</span></div></div>
    ${c.buy?`<div class="ind-kv"><span>Cheapest shop</span><b>${esc(c.buy.where||c.buy.place||"")} · ${indMoney(c.buy.price)}</b></div>`:""}
    <div class="ind-list">${c.materials.map(m=>`<div class="ind-row"><div><b>${esc(m.name)}</b><small>${nf(+(+m.amount).toFixed(3))}${m.unit?" "+m.unit:""}${m.how?` · ${esc(m.how)}`:""}</small></div><span>${m.value!=null?indMoney(m.value):"no price"}</span></div>`).join("")}</div>
    <div class="muted" style="font-size:12px;margin-top:6px">Resources at the best price a terminal sells them for (or pays for them, when nobody sells them); items at their cheapest shop price.</div>`; }
async function indGoalFromMissing(title,rows){ const needs=rows.filter(x=>x.missing>1e-9).map(x=>x.kind==="resource"?{name:x.name,qty:+x.need.toFixed(3),unit:"SCU",kind:"commodity"}:{name:x.name,qty:Math.ceil(x.need),kind:"other"});
  if(!needs.length) return toast("Nothing's missing");
  const r=await api().pgoal_save({title:title.slice(0,100),kind:"items",needs,note:"From Industry: what a blueprint still needs. Your inventory counts toward it."});
  if(!r.ok) return toast(r.error); if(typeof pgLoad==="function") pgLoad().catch(()=>{}); toast(`Goal made: ${title}. It's in Inventory › Goals`); }
async function indOrgAsk(what,rows){ const orgs=await indOrgs(); if(!orgs.length) return toast(S.ind.org.signedOut?"Sign in to your Quantum account first":"You're not in an org");
  const miss=rows.filter(x=>x.missing>1e-9); if(!miss.length) return toast("Nothing's missing");
  const pick=orgs.length===1?orgs[0]:await indPickOrg(orgs); if(!pick) return;
  if(!await qConfirm({title:`Ask ${pick.name} for help?`,text:`This makes ${plural(miss.length,"item goal")} in ${pick.name}'s bank (one per missing material, for ${what}), so org mates can contribute. You need the right to make org goals.`,ok:"Make the goals"})) return;
  let made=0, err=null;
  for(const x of miss){ const r=await ogCall("bank/goal/save",{org:pick.id,kind:"item",title:`${x.name} for ${what}`.slice(0,100),item_name:x.name,item_kind:x.kind==="resource"?"commodity":"other",unit:x.kind==="resource"?"SCU":null,target:x.kind==="resource"?+x.missing.toFixed(3):Math.ceil(x.missing),count_stores:true});
    if(r.ok) made++; else { err=r.error; break; } }
  toast(made?`${plural(made,"goal")} made in ${pick.name}'s bank`:(err||"Couldn't make the goals")); }
function indPickOrg(orgs){ return new Promise(res=>{ const box=document.createElement("div"); box.className="pf-modal";
  box.innerHTML=`<div class="pf-box" role="dialog" aria-modal="true"><div class="pf-head"><b>Which org?</b><button class="btn small ghost" data-x="1">✕</button></div>
    <div class="ind-list">${orgs.map(o=>`<button class="ind-row click" data-o="${esc(o.id)}"><div><b>${esc(o.name)}</b><small>${esc(o.tag||"")}</small></div></button>`).join("")}</div></div>`;
  document.body.appendChild(box); const done=v=>{ box.remove(); res(v); };
  box.onclick=e=>{ const o=e.target.closest("[data-o]"); if(o) return done(orgs.find(x=>String(x.id)===o.dataset.o)); if(e.target===box||e.target.closest("[data-x]")) done(null); }; }); }
// ---- the Craft Planner tab
async function indCraft(){ indSide("ind-craft"); const P=indPanel(), K=S.ind.craft;
  if(!K.queue) P.innerHTML=qLoader("Opening your craft queue…");
  const bpData=typeof glData==="function"?glData("blueprints").catch(()=>null):null;
  await Promise.all([indCraftQueue(),bpData,indOrgs().catch(()=>[])]);
  if(S.tab!=="ind-craft") return; await indCraftCheck(); indCraftPaint(); }
function indBlueprints(){ return (typeof grState==="function"?grState("blueprints").data?.items:null)||[]; }
function indQueueBp(x){ const L=indBlueprints(); return L.find(b=>(b.uuid&&b.uuid===x.uuid))||L.find(b=>squash(b.name)===squash(x.name)); }
async function indCraftCheck(){ const K=S.ind.craft, sum={};
  for(const x of K.queue||[]){ const b=indQueueBp(x); if(!b) continue;
    for(const i of b.ingredients||[]){ const res=bpIsRes(i), k=squash(i.name), per=res?(+i.scu||0):(+i.qty||1);
      sum[k]=sum[k]||{name:i.name,kind:res?"resource":"item",scu:0,qty:0,uuid:i.uuid}; if(res) sum[k].scu+=per*x.qty; else sum[k].qty+=per*x.qty; } }
  const ings=Object.values(sum); if(!ings.length){ K.check={ok:true,rows:[],ready:false,missing_n:0}; return; }
  let r; try{ r=await api().ind_craft_check(ings,1); }catch(e){ r={ok:false,error:String(e)}; } K.check=r;
  if(K.org&&!K.orgStores){ const b=await indOrgBank(K.org); K.orgStores=b?.items||[]; } }
function indCraftPaint(){ const P=indPanel(), K=S.ind.craft, q=K.queue||[], c=K.check, bps=indBlueprints();
  const store=n=>{ if(!K.org||!K.orgStores) return null; const k=squash(n); return K.orgStores.filter(x=>squash(x.name)===k||resKey(x.name)===resKey(n)).reduce((a,x)=>a+(+x.qty||0),0); };
  P.innerHTML=`<div class="iv-wrap wide ind-wrap"><div class="wk-hero"><span class="pg-ic big ind-ic">${IND_IC()}</span><div><h2>Craft Planner</h2><div class="muted">Queue the blueprints you want to make. Quantum adds up everything they take, against your inventory${(S.ind.org.orgs||[]).length?" and your org's stores":""}.</div></div></div>
    <div class="ind-grid two"><section class="ogx-card" id="ind-queue"><div class="ogx-ch"><h3>Craft queue</h3><span class="obk-sp"></span>${q.length?`<button class="btn small ghost" data-indqclear="1">Clear</button>`:""}</div>
      <form class="row" style="gap:6px;margin-bottom:10px" data-indqadd="1"><input class="field" list="ind-bp-dl" data-indqq="1" value="${esc(K.q)}" placeholder="Add a blueprint, e.g. a weapon or armor" style="flex:1" autocomplete="off"><button class="btn small primary" type="submit">Add</button></form>
      <datalist id="ind-bp-dl">${bps.slice(0,2000).map(b=>`<option value="${esc(b.name)}">${esc(b.category||"")}</option>`).join("")}</datalist>
      ${q.length?q.map(x=>{ const b=indQueueBp(x); return `<div class="ind-row"><div><b>${b?`<a data-indbp="${esc(b.uuid||b.name)}">${esc(x.name)}</a>`:esc(x.name)}</b><small>${b?esc([b.category,b.time_label].filter(Boolean).join(" · ")):"Blueprint not found in the list"}</small></div>
        <span class="iv-q"><button data-indqn="${esc(x.uuid||x.name)}" data-d="-1" aria-label="Fewer">−</button><b>${x.qty}</b><button data-indqn="${esc(x.uuid||x.name)}" data-d="1" aria-label="More">+</button></span></div>`; }).join("")
        :`<div class="ogx-empty">Nothing queued yet. Add blueprints above, or press Add to craft queue on any blueprint's page.</div>`}
      ${K.sync?.error?`<div class="muted" style="font-size:12px;margin-top:8px">${esc(K.sync.error)}</div>`:""}</section>
    <section class="ogx-card" id="ind-mats"><div class="ogx-ch"><h3>Materials</h3>${c?.rows?.length?`<span class="ind-pill ${c.ready?"ok":"warn"}">${c.ready?"You have everything":`${c.missing_n} missing`}</span>`:""}<span class="obk-sp"></span>
        ${(S.ind.org.orgs||[]).length?`<select class="field ogx-sel" data-indcorg="1" title="Count an org's stores too"><option value="">Just my inventory</option>${S.ind.org.orgs.map(o=>`<option value="${esc(o.id)}" ${String(K.org)===String(o.id)?"selected":""}>+ ${esc(o.name)}'s stores</option>`).join("")}</select>`:""}</div>
      ${!c?qLoader("Adding it up…"):!c.ok?`<div class="ogx-empty">${esc(c.error)}</div>`:!c.rows.length?`<div class="ogx-empty">Queue a blueprint to see what it takes.</div>`
        :`<div class="ind-need">${c.rows.map(x=>{ const os=store(x.name), have=x.have+(os||0), miss=Math.max(0,x.need-have), pc=x.need?Math.min(100,Math.round(have/x.need*100)):100;
          return `<div class="pg-need ${miss<=1e-9?"ok":""}">${indIngPic(x)}<div class="t"><b>${esc(x.name)}</b><small>${x.kind==="resource"?"Resource":"Item"}${os?` · ${nf(+os.toFixed(3))} in org stores`:""}</small></div>
            <div class="m"><div class="obk-meter"><i style="width:${pc}%"></i></div><span>${nf(+have.toFixed(3))} / ${nf(+x.need.toFixed(3))}${x.unit?" "+x.unit:""}</span></div>
            <div class="a">${miss>1e-9&&x.kind==="resource"?`<button class="btn small ghost" data-indwh="${esc(x.name)}">Where to mine</button>`:""}</div></div>`; }).join("")}</div>
        ${c.missing_n?`<div class="row ind-acts"><button class="btn small primary" data-indqgoal="1">Make a goal for what's missing</button><button class="btn small ghost" data-indqorg="1">Ask my org</button></div>`:""}`}</section></div></div>`;
  const add=P.querySelector("[data-indqadd]"); add.querySelector("input").oninput=e=>{ K.q=e.target.value; };
  add.onsubmit=async e=>{ e.preventDefault(); const b=bps.find(x=>x.name.toLowerCase()===K.q.trim().toLowerCase())||bps.find(x=>x.name.toLowerCase().includes(K.q.trim().toLowerCase()));
    if(!b) return toast("No blueprint by that name"); const have=(K.queue||[]).find(x=>(x.uuid||x.name)===(b.uuid||b.name));
    const r=await api().ind_craftq_set(b.uuid||null,b.name,(have?.qty||0)+1); if(!r.ok) return toast(r.error); K.queue=r.items; K.q=""; await indCraftCheck(); indCraftPaint(); };
  for(const b of P.querySelectorAll("[data-indqn]")) b.onclick=async()=>{ const x=(K.queue||[]).find(y=>(y.uuid||y.name)===b.dataset.indqn); if(!x) return;
    const r=await api().ind_craftq_set(x.uuid||null,x.name,x.qty+ +b.dataset.d); if(!r.ok) return toast(r.error); K.queue=r.items; await indCraftCheck(); indCraftPaint(); };
  const cl=P.querySelector("[data-indqclear]"); if(cl) cl.onclick=async()=>{ if(!await qConfirm({title:"Clear the craft queue?",text:"Every blueprint comes off it. Nothing else changes.",ok:"Clear",danger:true})) return;
    const r=await api().ind_craftq_clear(); K.queue=r.items||[]; await indCraftCheck(); indCraftPaint(); };
  const so=P.querySelector("[data-indcorg]"); if(so) so.onchange=async()=>{ K.org=so.value; K.orgStores=null; if(K.org){ const b=await indOrgBank(K.org); K.orgStores=b?.items||[]; if(b?.error) toast(b.error); } indCraftPaint(); };
  for(const b of P.querySelectorAll("[data-indwh]")) b.onclick=()=>{ S.ind.mine.q=b.dataset.indwh; indTab("ind-mining"); setTimeout(async()=>{ S.ind.mine.busy=true; indWherePaint(); S.ind.mine.res=await indWhereFind(S.ind.mine.q); S.ind.mine.busy=false; indWherePaint(); document.getElementById("ind-where")?.scrollIntoView({block:"start"}); },250); };
  for(const a of P.querySelectorAll("[data-indbp]")) a.onclick=()=>{ if(typeof bpOpenBlueprint==="function") bpOpenBlueprint(a.dataset.indbp); };
  const g=P.querySelector("[data-indqgoal]"); if(g) g.onclick=()=>indGoalFromMissing(`Craft queue: ${q.map(x=>x.name).slice(0,3).join(", ")}${q.length>3?"…":""}`,c.rows.map(x=>({...x,missing:Math.max(0,x.need-x.have-(store(x.name)||0))})));
  const o=P.querySelector("[data-indqorg]"); if(o) o.onclick=()=>indOrgAsk("the craft queue",c.rows.map(x=>({...x,missing:Math.max(0,x.need-x.have-(store(x.name)||0))}))); }

// =================================================================== An org op's payout (opened from Org › Calendar › the event)
// The event's pay rules (Org › Calendar › event › Pay) decide who gets what: the org's cut first, then each role's
// share for everyone seated in that role, and what's left split evenly between everyone going. Recorded in the org
// bank (bank/deposit for the org's cut, bank/spend payouts for members) when your rank may. Refined ore goes into the
// org's stores from Org › Bank & Stores (Add from my inventory), as before.
function indSplit(e,d,total,cut){ const pay=e?.pay||{type:"none"}, mem=d?.members||[], idOf=n=>mem.find(m=>m.name===n)?.id||null;
  const going=(e?.going||[]).map(n=>({name:n,id:idOf(n),role:null}));
  for(const s of e?.slots||[]) for(const p of s.people||[]){ const g=going.find(x=>x.id===p.id||x.name===p.name); if(g) g.role=s.role; else going.push({name:p.name,id:p.id,role:s.role}); }
  const out={org:0,people:[],note:""}, n=going.length;
  if(!total||total<=0) return {...out,people:going.map(g=>({...g,amount:0,pct:0}))};
  if(pay.type==="fixed"||pay.type==="hourly"){ const each=pay.type==="fixed"?+pay.amount||0:(+pay.amount||0)*((e.minutes||60)/60);
    out.people=going.map(g=>({...g,amount:Math.round(each),pct:total?each/total*100:0})); out.org=Math.round(total-each*n);
    out.note=out.org<0?`The fixed pay (${indMoney(each*n)}) is more than the earnings: the org covers ${indMoney(-out.org)}.`:`What's left after the fixed pay (${indMoney(out.org)}) goes to the org.`; return out; }
  const orgPct=pay.type==="percent"?(+pay.org_pct||0):(+cut||0), roles=pay.type==="percent"?(pay.roles||[]):[];
  out.org=Math.round(total*orgPct/100); let used=orgPct;
  const people=going.map(g=>({...g,pct:0}));
  for(const r of roles){ const who=people.filter(p=>p.role&&p.role.toLowerCase()===String(r.role||"").toLowerCase()); for(const p of who){ p.pct+=+r.pct||0; used+=+r.pct||0; } }
  const left=Math.max(0,100-used); if(n) for(const p of people) p.pct+=left/n;
  out.people=people.map(p=>({...p,amount:Math.round(total*p.pct/100)}));
  out.note=pay.type==="percent"?`${orgPct}% to the org${roles.length?", shares by role,":""} and the rest split evenly between everyone going.`:"No pay rules on this event: the org's cut you set, and the rest split evenly between everyone going.";
  return out; }
async function indPayoutOpen(eid){ const d=S.og.data, e=(d?.events||[]).find(x=>x.id===+eid); if(!d||!e) return;
  const M={org:d.org?.id, e, d, bank:null, total:"", cut:"10"};
  let box=document.getElementById("ind-payout"); if(!box){ box=Object.assign(document.createElement("div"),{id:"ind-payout",className:"pf-modal"}); document.body.appendChild(box);
    box.addEventListener("mousedown",ev=>{ if(ev.target===box) box.remove(); }); }
  const paint=()=>{ const total=indN(M.total), sp=indSplit(e,d,total,M.cut), bk=M.bank, can=k=>new Set(bk?.can||[]).has(k);
    box.innerHTML=`<div class="pf-box ind-paybox" role="dialog" aria-modal="true" aria-labelledby="ind-pay-t"><div class="pf-head"><b id="ind-pay-t">Split the payout: ${esc(e.title)}</b><button class="btn small ghost" data-px="1" aria-label="Close">✕</button></div>
      <div class="ind-form" style="margin-top:8px"><label class="obk-fl"><span>What the op earned (aUEC)</span><input class="field" data-pi="total" inputmode="decimal" value="${esc(M.total)}" placeholder="e.g. 1250000"></label>
        <div class="row" style="gap:6px;flex-wrap:wrap"><button type="button" class="btn small ghost" data-pe="industry" title="Ore and salvage sales your aUEC balance shows from the op's start to 2 hours after it (Game telemetry)">My ore &amp; salvage sales then</button><button type="button" class="btn small ghost" data-pe="all">All my income then</button></div>
        ${(e.pay?.type||"none")==="none"?`<label class="obk-fl"><span>The org's cut (%)</span><input class="field" data-pi="cut" inputmode="decimal" value="${esc(M.cut)}"></label>`:""}</div>
      <div class="muted" style="font-size:12.5px;margin:10px 0 8px">${esc(sp.note)}${(e.going||[]).length?"":" Nobody is marked going: add people to the event first."}</div>
      <div class="svp-tw"><table class="svp-table ind-table"><thead><tr><th>Who</th><th>Role</th><th>Share</th><th>Gets</th></tr></thead><tbody>
        <tr><td><b>${esc(d.org?.name||"The org")}</b><small>Org bank</small></td><td>—</td><td>${total?Math.round(sp.org/total*100):0}%</td><td><b>${indMoney(sp.org)}</b></td></tr>
        ${sp.people.map(p=>`<tr><td><b>${esc(p.name)}</b></td><td>${esc(p.role||"—")}</td><td>${(Math.round(p.pct*10)/10)||0}%</td><td><b>${indMoney(p.amount)}</b></td></tr>`).join("")}</tbody></table></div>
      ${total?`<div class="row ind-acts">${!bk?`<span class="muted" style="font-size:12px">Checking the org bank…</span>`:bk.error?`<span class="muted" style="font-size:12px">${esc(bk.error)}</span>`
        :`${can("deposit")&&sp.org>0?`<button class="btn small primary" data-pr="org">Record the org's cut in the bank</button>`:""}${can("spend")&&sp.people.some(p=>p.id&&p.amount>0)?`<button class="btn small ${can("deposit")?"ghost":"primary"}" data-pr="people">Record the payouts</button>`:""}${!can("deposit")&&!can("spend")?`<span class="muted" style="font-size:12px">Your rank can't record money in the bank: send the split to the treasurer.</span>`:""}`}
        <button class="btn small ghost" data-pc="1">Copy the split</button></div>`:""}</div>`;
    const keep=document.activeElement?.dataset?.pi;
    if(keep){ const n=box.querySelector(`[data-pi="${keep}"]`); if(n){ n.focus(); try{ n.setSelectionRange(n.value.length,n.value.length); }catch(_){} } }
    box.querySelector("[data-px]").onclick=()=>box.remove();
    for(const x of box.querySelectorAll("[data-pi]")) x.oninput=()=>{ M[x.dataset.pi]=x.value; clearTimeout(M.t); M.t=setTimeout(paint,350); };
    for(const b of box.querySelectorAll("[data-pe]")) b.onclick=async()=>{ const r=await api().ind_earned_between(e.starts,e.starts+(e.minutes||60)*60+7200,b.dataset.pe);
      if(!r?.ok) return toast("Couldn't read your earnings log"); if(!r.total) return toast(`Quantum saw no ${b.dataset.pe==="all"?"income":"ore or salvage sales"} then (it counts them through Game telemetry)`);
      M.total=String(r.total); paint(); toast(`${indMoney(r.total)} from ${plural(r.n,"sale")}`); };
    const cp=box.querySelector("[data-pc]"); if(cp) cp.onclick=()=>{ const t=[`${e.title}: ${indMoney(total)}`,`${d.org?.name||"Org"}: ${indMoney(sp.org)}`,...sp.people.map(p=>`${p.name}${p.role?` (${p.role})`:""}: ${indMoney(p.amount)}`)].join("\n");
      navigator.clipboard?.writeText(t).then(()=>toast("Split copied")).catch(()=>toast("Couldn't copy")); };
    for(const b of box.querySelectorAll("[data-pr]")) b.onclick=async()=>{ const org=b.dataset.pr==="org", list=org?[]:sp.people.filter(p=>p.id&&p.amount>0);
      if(!await qConfirm({title:org?`Record ${indMoney(sp.org)} for ${d.org?.name}?`:`Record ${plural(list.length,"payout")}?`,
        text:org?`A deposit for "${e.title}" goes in ${d.org?.name}'s bank ledger${bk.me===bk.treasurer?"":", waiting for the treasurer to confirm it's arrived"}.`:`${list.map(p=>`${p.name}: ${indMoney(p.amount)}`).join(", ")}. Each is a payout in the ledger, tied to "${e.title}". Pay them in game too.`,ok:"Record it"})) return;
      if(org){ const r=await ogCall("bank/deposit",{org:M.org,amount:Math.round(sp.org),note:`Org's cut: ${e.title}`.slice(0,200),event:+e.id}); if(!r.ok) return toast(r.error); M.bank=r; toast("Recorded in the org bank"); }
      else { let n=0; for(const p of list){ const r=await ogCall("bank/spend",{org:M.org,kind:"payout",amount:Math.round(p.amount),to:p.id,note:`Share of ${e.title}`.slice(0,200),event:+e.id}); if(!r.ok){ toast(r.error); break; } M.bank=r; n++; }
        if(n) toast(`${plural(n,"payout")} recorded`); }
      if(S.og.cur===M.org&&typeof obkLoad==="function") obkLoad(M.org,true); paint(); }; };
  paint(); M.bank=await indOrgBank(M.org); if(document.body.contains(box)) paint(); }
// Org › Calendar › an op that's started: "Split the payout"
document.addEventListener("click",e=>{ const b=e.target.closest("[data-ogpayout]"); if(!b) return; e.preventDefault(); indPayoutOpen(b.dataset.ogpayout); });
// Industry › Overview › an org op: open it on the org's calendar
async function indOpenOrgEvent(org,id,starts){ indTab("orgs"); for(let k=0;k<30&&typeof ogOpen!=="function";k++) await new Promise(r=>setTimeout(r,100));
  const at=new Date(starts*1000); S.og.tab="calendar"; S.og.month=new Date(at.getFullYear(),at.getMonth(),1);
  await ogOpen(org); if(S.og.cur!==org) return; S.og.ev=id; ogRender();
  setTimeout(()=>document.getElementById("og-ev-"+id)?.scrollIntoView({behavior:"smooth",block:"center"}),80); }

// The map's "Back to details" after Where to mine's "Show on map"
document.addEventListener("click",e=>{ if(!e.target.closest("#map-back")||!S.ind.mapBack) return; S.ind.mapBack=false;
  S.mapMarks=null; S.mapMarksBy=null; $("map-back").classList.remove("show");
  if(S.tab?.startsWith("ind-")) indPanel().classList.add("show"); },true);
// The countdowns on the Overview tick too
setInterval(()=>{ if(S.tab!=="ind-overview"||typeof rfLeft!=="function") return;
  for(const el of document.querySelectorAll("#in-panel [data-rfleft]")){ const o=(S.rf?.orders||[]).find(x=>x.id===el.dataset.rfleft); if(o) el.textContent=rfReady(o)?"Ready":rfDur(rfLeft(o)); } },5000);
