// Quantum UI: Industry › Profit. What pays, and what your work actually made (api_industry.py ProfitMixin):
//   Best mining      materials ranked by what an SCU is worth (refined at your own yield once you've logged refinery
//                    orders) times how common they are, and the planets and moons where the best ones are found
//   Refine or sell   your own refinery orders (yield, fee, time per method) against selling the ore raw, and whether
//                    the gain is worth the trip back to collect it at your usual aUEC an hour
//   Craft for profit a blueprint's materials (bought, or what yours would sell for) against what the item fetches
//                    from a shop or a player on the Quantum Marketplace
//   Operations       start one, finish it, add costs: income comes from your aUEC balance (Game telemetry), less
//                    what you spent and refinery fees. Kept in settings.json and in your backup.
// One of several classic scripts sharing one global scope; index.html loads it after industry.js.
"use strict";
S.ip=S.ip||{method:"ship",sys:null,mining:null,mBusy:false,mTries:0,
  refine:{ore:"",scu:"",res:null,busy:false},craft:{q:"",times:1,have:false,res:null,busy:false},
  ops:null,form:{kind:"mining",name:"",crew:1},edit:null,sessions:null};
const IP_KINDS=[["mining","Mining"],["salvage","Salvage"],["crafting","Crafting"],["hauling","Hauling"],["other","Other"]];
const ipMoney=n=>n==null?"–":`${Math.round(n).toLocaleString()} aUEC`;
const ipSigned=n=>n==null?"–":`${n>=0?"+":"−"}${Math.abs(Math.round(n)).toLocaleString()}`;
const ipDur=h=>h==null?"–":h<1?`${Math.round(h*60)} min`:`${h.toFixed(1)} h`;
const ipDate=t=>t?new Date(t*1000).toLocaleString([], {day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}):"";

async function indProfit(){ indSide("ind-profit"); const P=indPanel(), I=S.ip;
  if(I.sys==null) I.sys=S.system||"";
  if(!I.ops) P.innerHTML=qLoader("Adding up your operations…");
  const bpData=typeof glData==="function"?glData("blueprints").catch(()=>null):null;
  await Promise.all([ipLoadOps(),bpData,indStats()]);
  if(S.tab!=="ind-profit") return;
  ipPaint(); if(!I.mining) ipMining(); if(typeof rfOres==="function") rfOres(); }
function ipPaint(){ const P=indPanel();
  P.innerHTML=`<div class="iv-wrap wide ind-wrap"><div class="wk-hero"><span class="pg-ic big ind-ic">${ipIc()}</span><div><h2>Profit</h2><div class="muted">What pays right now, and what your operations actually made.</div></div></div>
    <div class="ind-grid two">
      <section class="ogx-card ind-wide" id="ind-best"><div class="ogx-ch"><h3>Best mining right now</h3><span class="muted" style="font-size:12px">What an SCU is worth, times how common it is</span></div><div id="ip-mining"></div></section>
      <section class="ogx-card" id="ind-refine"><div class="ogx-ch"><h3>Is refining worth it?</h3></div><div id="ip-refine"></div></section>
      <section class="ogx-card" id="ind-craftp"><div class="ogx-ch"><h3>Craft for profit</h3></div><div id="ip-craft"></div></section>
      <section class="ogx-card ind-wide" id="ind-ops"><div class="ogx-ch"><h3>Operations</h3><span class="muted" style="font-size:12px">What your runs actually made</span></div><div id="ip-ops"></div></section>
    </div></div>`;
  ipMiningPaint(); ipRefinePaint(); ipCraftPaint(); ipOpsPaint(); }
function ipIc(){ return `<svg class="ln" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 19h16"/><path d="M6 16l4-5 3 3 5-7"/><path d="M15 7h3v3"/></svg>`; }

// ---------------------------------------------------------------- Best mining
async function ipMining(){ const I=S.ip; I.mBusy=true; ipMiningPaint();
  let r; try{ r=await api().ind_profit_mining(I.method,I.sys||null); }catch(e){ r={ok:false,error:String(e)}; }
  I.mining=r; I.mBusy=false; if(S.tab==="ind-profit") ipMiningPaint();
  // the wiki's odds come in the background the first time: look again in a moment
  if(r?.ok&&r.loading&&I.mTries<4){ I.mTries++; setTimeout(()=>{ if(S.tab==="ind-profit") ipMining(); },8000); } }
function ipMiningPaint(){ const el=$("ip-mining"); if(!el) return; const I=S.ip, r=I.mining;
  const ctl=`<div class="row" style="gap:6px;flex-wrap:wrap;margin-bottom:10px">
      <select class="field ogx-sel" data-ipm="method">${[["ship","Ship mining"],["roc","Vehicle mining (ROC)"],["hand","Hand mining"]].map(([k,l])=>`<option value="${k}" ${I.method===k?"selected":""}>${l}</option>`).join("")}</select>
      <select class="field ogx-sel" data-ipm="sys"><option value="">Every system</option>${["Stanton","Pyro","Nyx"].map(s=>`<option ${I.sys===s?"selected":""}>${s}</option>`).join("")}</select>
      <span class="spacer"></span>${r?.ok&&r.loading?`<span class="muted" style="font-size:12px">Fetching deposit odds from the Star Citizen Wiki…</span>`:""}</div>`;
  if(I.mBusy&&!r){ el.innerHTML=ctl+qLoader("Weighing up prices and deposits…"); return ipMiningWire(el); }
  if(!r) { el.innerHTML=ctl; return ipMiningWire(el); }
  if(!r.ok){ el.innerHTML=ctl+`<div class="ogx-empty">${esc(r.error||"Couldn't look it up")}</div>`; return ipMiningWire(el); }
  const rows=r.rows.filter(x=>x.value), top=rows[0], max=Math.max(1,...rows.map(x=>x.score||0));
  const avail=x=>`${x.places} place${x.places===1?"":"s"}${x.best?.chance?` · up to ${x.best.chance<0.01?"<1":Math.round(x.best.chance*100)}% of a deposit`:""}`;
  const routeBtn=p=>p&&S.locMap[p]?`<button class="iconbtn ${S.live?.route?.includes(p)?"added":""}" data-iproute="${esc(p)}" title="Add ${esc(p)} to your route">${S.live?.route?.includes(p)?"✓":"+"}</button>`:"";
  el.innerHTML=ctl+(!rows.length?`<div class="ogx-empty">No prices for ${esc(r.method_label.toLowerCase())} materials${r.system?` in ${esc(r.system)}`:""} yet.</div>`:`
    <div class="ind-verdict ok"><div><b>Most profitable: ${esc(top.name)}</b><span>About ${ipMoney(top.value)} an SCU (${esc(top.how)}), found in ${avail(top)}. Best spot: ${esc(top.best?.name||top.bodies[0]||"")}${top.best?.quality?`, quality ${top.best.quality[0]}–${top.best.quality[1]}`:""}.</span></div>
      <div class="row" style="gap:6px">${top.best?.place&&S.locMap[top.best.place]?`<button class="btn small primary" data-iproute="${esc(top.best.place)}">Add to route</button>`:""}<button class="btn small ghost" data-ipwhere="${esc(top.name)}">Where to mine</button></div></div>
    <div class="svp-tw" style="margin-top:10px"><table class="svp-table ind-table"><thead><tr><th>Material</th><th>Worth</th><th>How common</th><th>Score</th><th>Best spot</th><th></th></tr></thead><tbody>
      ${rows.slice(0,14).map(x=>`<tr><td><b>${esc(x.name)}</b><small>${esc(x.systems.join(", "))}</small></td>
        <td>${Math.round(x.value).toLocaleString()}<small>/SCU · ${esc(x.how)}</small></td>
        <td>${esc(avail(x))}</td>
        <td style="min-width:90px"><div class="obk-meter"><i style="width:${Math.round((x.score||0)/max*100)}%"></i></div></td>
        <td>${esc(x.best?.name||"")}${x.best?.quality?`<small>Q${x.best.quality[0]}–${x.best.quality[1]}</small>`:""}</td>
        <td>${routeBtn(x.best?.place)}</td></tr>`).join("")}</tbody></table></div>
    ${r.spots?.length?`<div class="mk-h" style="margin-top:14px">Best places to go</div><div class="ind-list">${r.spots.slice(0,6).map(sp=>`<div class="ind-row"><div><b>${esc(sp.body)}</b><small>${esc([sp.system,`${sp.ores.length} paying material${sp.ores.length===1?"":"s"}: ${sp.ores.slice(0,4).join(", ")}${sp.ores.length>4?"…":""}`,sp.dist!=null?`${fmtDist(sp.dist)} away`:""].filter(Boolean).join(" · "))}</small></div>${routeBtn(sp.place)}</div>`).join("")}</div>`:""}
    <div class="muted" style="font-size:12px;margin-top:8px">${r.method==="ship"?(r.ratio?`Refined values use your own yield: ${Math.round(r.ratio*100)}% from ${r.refine_n} refinery order${r.refine_n===1?"":"s"}${r.cost_scu?`, less ${Math.round(r.cost_scu)} aUEC an SCU in fees`:""}. `:`Refined prices are before refining losses. Log refinery orders with their yield (Refinery) and Quantum uses your own yield. `):""}How common: the share of a deposit's rocks at its best place (Star Citizen Wiki), else how many planets and moons list it. Prices from UEX and Quantum datarunners.</div>`);
  ipMiningWire(el); }
function ipMiningWire(el){ const I=S.ip;
  for(const s of el.querySelectorAll("[data-ipm]")) s.onchange=()=>{ I[s.dataset.ipm]=s.value; I.mining=null; I.mTries=0; ipMining(); };
  for(const b of el.querySelectorAll("[data-iproute]")) b.onclick=async()=>{ const n=b.dataset.iproute; const r=await api().add_stops([n],true); if(typeof poll==="function") await poll();
    toast(r?.added?.length?`Added ${n} to your route`:`${n} is already your last stop`); ipMiningPaint(); };
  for(const b of el.querySelectorAll("[data-ipwhere]")) b.onclick=()=>{ S.ind.mine.q=b.dataset.ipwhere; S.ind.mine.res=null; indTab("ind-mining");
    setTimeout(async()=>{ S.ind.mine.busy=true; indWherePaint(); S.ind.mine.res=await indWhereFind(S.ind.mine.q); S.ind.mine.busy=false; indWherePaint(); document.getElementById("ind-where")?.scrollIntoView({block:"start"}); },250); }; }

// ---------------------------------------------------------------- Refine or sell
function ipRefinePaint(){ const el=$("ip-refine"); if(!el) return; const R=S.ip.refine, r=R.res;
  let out="";
  if(R.busy) out=qLoader("Looking it up…");
  else if(r&&!r.ok) out=`<div class="ogx-empty">${esc(r.error||"Couldn't look it up")}</div>`;
  else if(r){ const best=r.options[0];
    const prices=`<div class="ind-kv" style="margin-top:10px"><span>Raw, best</span><b>${r.raw?`${Math.round(r.raw.price).toLocaleString()}/SCU at ${esc(r.raw.where)}`:"Nobody buys it raw (that's reported)"}</b>
      <span>Refined, best</span><b>${r.refined?`${Math.round(r.refined.price).toLocaleString()}/SCU at ${esc(r.refined.where)}`:"No price reported"}</b>
      ${r.breakeven_ratio?`<span>Refining pays above</span><b>${Math.round(r.breakeven_ratio*100)}% yield</b>`:""}
      ${r.hourly?`<span>You usually make</span><b>${ipMoney(r.hourly)} an hour</b>`:""}</div>`;
    if(!r.options.length) out=prices+`<div class="ogx-empty" style="margin-top:8px">No refinery orders with their yield logged yet, so there's nothing of yours to go by. Ask the terminal for a quote and use Refine or sell? with it, or log your orders in Refinery (with what came out) and this fills in.</div>
      <div class="row" style="margin-top:8px"><button class="btn small" data-iprfcalc="1">Refine or sell? with a quote</button></div>`;
    else { const g=best.gain, good=g!=null&&g>0;
      out=(g!=null?`<div class="ind-verdict ${good?"ok":"bad"}" style="margin-top:10px"><div><b>${good?"Refine it":"Sell it raw"}</b><span>${good
          ?`${esc(best.method)} makes about ${ipMoney(g)} more than selling raw${best.minutes?`, after about ${ipDur(best.minutes/60)}`:""}.${best.trip_min!=null?` The wait is free; it's worth it if getting back to collect it takes under ${best.trip_min} minutes at your usual rate.`:""}`
          :`Refining comes out ${ipMoney(-g)} behind selling it raw, going by your own orders.`}</span></div></div>`:"")
        +prices+`<div class="svp-tw" style="margin-top:10px"><table class="svp-table ind-table"><thead><tr><th>Your method</th><th>Yield</th><th>Fee</th><th>Time</th>${r.scu?"<th>Gain</th>":""}</tr></thead><tbody>
          ${r.options.map(o=>`<tr><td><b>${esc(o.method)}</b><small>${o.n} order${o.n===1?"":"s"}${r.own_ore?"":" (any ore)"}</small></td><td>${Math.round(o.ratio*100)}%</td><td>${o.cost_scu!=null?`${Math.round(o.cost_scu)}/SCU`:"–"}</td><td>${o.minutes?ipDur(o.minutes/60):"–"}</td>${r.scu?`<td class="${(o.gain||0)>0?"ok":"bad"}">${o.gain!=null?ipSigned(o.gain):"–"}</td>`:""}</tr>`).join("")}</tbody></table></div>
        ${r.bonus?.length?`<div class="muted" style="font-size:12px;margin-top:6px">Best refinery bonus for it: ${r.bonus.slice(0,3).map(b=>`${esc(b.where||b.place||"")} ${b.value>0?"+":""}${b.value}%`).join(", ")}.</div>`:""}`; } }
  else out=`<p class="muted ind-p">How much refining adds, going by your own refinery orders (their yield, fee and time per method), against selling the ore raw now.</p>`;
  el.innerHTML=`<form class="ind-form" data-iprf="1"><div class="ind-two"><label class="obk-fl"><span>Ore</span><input class="field" data-iprfk="ore" data-qlist="ref-ore-dl" list="ref-ore-dl" value="${esc(R.ore)}" placeholder="e.g. Quantanium" autocomplete="off"></label>
      <label class="obk-fl"><span>How much (raw)</span><input class="field" data-iprfk="scu" inputmode="decimal" value="${esc(R.scu)}" placeholder="SCU"></label></div>
      <button class="btn small primary" type="submit">Work it out</button></form>${out}`;
  const F=el.querySelector("form"); for(const x of F.querySelectorAll("[data-iprfk]")) x.oninput=()=>{ R[x.dataset.iprfk]=x.value; };
  F.onsubmit=async e=>{ e.preventDefault(); if(!R.ore.trim()) return toast("Which ore?"); R.busy=true; ipRefinePaint();
    let res; try{ res=await api().ind_profit_refine(R.ore.trim(),indN(R.scu)); }catch(err){ res={ok:false,error:String(err)}; } R.res=res; R.busy=false; ipRefinePaint(); };
  const c=el.querySelector("[data-iprfcalc]"); if(c) c.onclick=()=>indOpen("refinery",{calc:true,ore:R.ore.trim()}); }

// ---------------------------------------------------------------- Craft for profit
function ipCraftPaint(){ const el=$("ip-craft"); if(!el) return; const K=S.ip.craft, r=K.res, bps=indBlueprints();
  let out="";
  if(K.busy) out=qLoader("Looking up prices and the Marketplace…");
  else if(r&&!r.ok) out=`<div class="ogx-empty">${esc(r.error||"Couldn't look it up")}</div>`;
  else if(r){ const good=r.profit!=null&&r.profit>0;
    out=`<div class="ind-verdict ${good?"ok":r.best?"bad":"warn"}" style="margin-top:10px"><div><b>${good?"Craft it to sell":r.best?"Not for profit":"For your own use"}</b><span>${esc(r.verdict)}</span></div></div>
      <div class="ind-kv" style="margin-top:10px"><span>Materials ${K.have?"(what yours would sell for)":"(to buy)"}</span><b>${ipMoney(r.cost.used)}${(K.have?r.cost.known_sell:r.cost.known_buy)===false?" or more":""}</b>
        ${r.shop_buy?`<span>Shops sell it for</span><b>${ipMoney(r.shop_buy.price*r.times)}${r.times>1?` (${r.times})`:""} at ${esc(r.shop_buy.where||"")}</b>`:""}
        <span>Marketplace</span><b>${r.market?.error?esc(r.market.error):r.market?.n?`${r.market.n} listing${r.market.n===1?"":"s"}${r.market.low?`, from ${ipMoney(r.market.low)}`:""}`:"Nobody's selling it"}</b></div>
      ${r.channels.length?`<div class="mk-h" style="margin-top:12px">Where to sell${r.times>1?` ${r.times}`:""}</div><div class="ind-list">${r.channels.map(ch=>{ const p=ch.key==="mats"?null:ch.price-(r.cost.used||0);
        return `<div class="ind-row ${ch.key===r.best?"best":""}"><div><b>${esc(ch.label)}${ch.key===r.best?` <span class="ind-pill ok">Best</span>`:""}</b><small>${esc(ch.note)}</small></div><span><b>${ipMoney(ch.price)}</b>${p!=null&&r.cost.used!=null?`<small class="${p>0?"ok":"bad"}">${ipSigned(p)} profit</small>`:""}</span></div>`; }).join("")}</div>`:""}
      ${r.mats_better?`<div class="muted" style="font-size:12px;margin-top:6px">Your materials fetch more sold as they are than the crafted item does.</div>`:""}
      ${r.best==="player"?`<div class="row" style="margin-top:8px"><button class="btn small" data-ipmarket="1">Open the Marketplace</button></div>`:""}`; }
  else out=`<p class="muted ind-p">Pick a blueprint. Quantum prices its materials, then what the item fetches from a shop and from players on the Quantum Marketplace, and says which way makes money.</p>`;
  el.innerHTML=`<form class="ind-form" data-ipcr="1"><label class="obk-fl"><span>Blueprint</span><input class="field" list="ip-bp-dl" data-ipck="q" value="${esc(K.q)}" placeholder="e.g. a weapon, armor or component" autocomplete="off"></label>
      <datalist id="ip-bp-dl">${bps.slice(0,2000).map(b=>`<option value="${esc(b.name)}">${esc(b.category||"")}</option>`).join("")}</datalist>
      <div class="row" style="gap:10px;flex-wrap:wrap;align-items:center"><span class="iv-q"><button type="button" data-ipct="-1" aria-label="Fewer">−</button><b>× ${K.times}</b><button type="button" data-ipct="1" aria-label="More">+</button></span>
        <label class="row" style="gap:6px;font-size:13px"><input type="checkbox" data-ipck="have" ${K.have?"checked":""}> I already have the materials</label><span class="spacer"></span>
        <button class="btn small primary" type="submit">Work it out</button></div></form>${out}`;
  const F=el.querySelector("form"); F.querySelector('[data-ipck="q"]').oninput=e=>{ K.q=e.target.value; };
  F.querySelector('[data-ipck="have"]').onchange=e=>{ K.have=e.target.checked; if(K.res) ipCraftRun(); };
  for(const b of F.querySelectorAll("[data-ipct]")) b.onclick=()=>{ K.times=Math.max(1,K.times+ +b.dataset.ipct); if(K.res) ipCraftRun(); else ipCraftPaint(); };
  F.onsubmit=e=>{ e.preventDefault(); ipCraftRun(); };
  const m=el.querySelector("[data-ipmarket]"); if(m) m.onclick=()=>indTab("pm-items"); }
async function ipCraftRun(){ const K=S.ip.craft, bps=indBlueprints(), q=K.q.trim().toLowerCase(); if(!q) return toast("Which blueprint?");
  const b=bps.find(x=>x.name.toLowerCase()===q)||bps.find(x=>x.name.toLowerCase().includes(q)); if(!b) return toast("No blueprint by that name");
  K.q=b.name; K.busy=true; ipCraftPaint();
  let r; try{ r=await api().ind_profit_craft(b.out_uuid||null,b.name,b.ingredients||[],K.times,K.have); }catch(e){ r={ok:false,error:String(e)}; }
  K.res=r; K.busy=false; ipCraftPaint(); }

// ---------------------------------------------------------------- Operations
async function ipLoadOps(){ let r; try{ r=await api().ind_ops(); }catch(_){ r=null; } if(r?.ok) S.ip.ops=r; return r; }
function ipOpsPaint(){ const el=$("ip-ops"); if(!el) return; const I=S.ip, d=I.ops, st=S.ind.stats;
  if(!d){ el.innerHTML=`<div class="ogx-empty">Couldn't load your operations.</div>`; return; }
  const run=d.ops.find(o=>o.running), done=d.ops.filter(o=>!o.running);
  const tile=(v,k,sub)=>`<div class="ind-stat"><b>${v}</b><span>${esc(k)}</span>${sub?`<small>${esc(sub)}</small>`:""}</div>`;
  const kinds=Object.entries(d.totals.by_kind||{});
  const opLine=o=>`<b class="${o.profit>=0?"ok":"bad"}">${ipSigned(o.profit)}</b>`;
  const edit=o=>I.edit!==o.id?"":`<div class="ip-edit" data-ipedit="${esc(o.id)}">
      <div class="ind-two"><label class="obk-fl"><span>Name</span><input class="field" data-ipe="name" value="${esc(o.name)}"></label>
        <label class="obk-fl"><span>Crew</span><input class="field" data-ipe="crew" inputmode="numeric" value="${o.crew||1}"></label></div>
      <div class="ind-two"><label class="obk-fl"><span>Kind</span><select class="field" data-ipe="kind">${IP_KINDS.map(([k,l])=>`<option value="${k}" ${o.kind===k?"selected":""}>${l}</option>`).join("")}</select></label>
        <label class="row" style="gap:6px;font-size:13px;align-self:end"><input type="checkbox" data-ipe="count_spend" ${o.count_spend!==false?"checked":""}> Count what I spent during it as costs</label></div>
      <div class="mk-h">Other costs <small class="muted">fuel, repairs, rights, ammo…</small></div>
      ${(o.costs_list||[]).map((x,i)=>`<div class="row ip-li"><span>${esc(x.label)}</span><span class="spacer"></span><b>${ipMoney(x.amount)}</b><button class="iconbtn" data-ipdel="costs|${i}" title="Remove">×</button></div>`).join("")}
      <div class="row" style="gap:6px"><input class="field" data-ipnew="costs-l" placeholder="What" style="flex:1"><input class="field" data-ipnew="costs-a" inputmode="numeric" placeholder="aUEC" style="width:110px"><button class="btn small" data-ipadd="costs">Add</button></div>
      <div class="mk-h">Other income <small class="muted">paid outside the game's balance, a share from a crew mate…</small></div>
      ${(o.income_list||[]).map((x,i)=>`<div class="row ip-li"><span>${esc(x.label)}</span><span class="spacer"></span><b>${ipMoney(x.amount)}</b><button class="iconbtn" data-ipdel="income|${i}" title="Remove">×</button></div>`).join("")}
      <div class="row" style="gap:6px"><input class="field" data-ipnew="income-l" placeholder="What" style="flex:1"><input class="field" data-ipnew="income-a" inputmode="numeric" placeholder="aUEC" style="width:110px"><button class="btn small" data-ipadd="income">Add</button></div>
      <div class="row" style="gap:6px;margin-top:10px"><button class="btn small primary" data-ipsave="1">Save</button><button class="btn small ghost" data-ipclose="1">Close</button><span class="spacer"></span><button class="btn small ghost danger" data-ipremove="1">Delete</button></div></div>`;
  const row=o=>`<div class="ip-op ${o.running?"running":""}"><button class="ip-oph" data-ipopen="${esc(o.id)}"><div><b>${esc(o.name)}</b><small>${esc(IP_KINDS.find(k=>k[0]===o.kind)?.[1]||o.kind)} · ${ipDate(o.started)} · ${ipDur(o.hours)}${o.crew>1?` · crew of ${o.crew}`:""}</small></div>
      <div class="ip-nums"><span><small>Income</small>${ipMoney(o.income)}</span><span><small>Costs</small>${ipMoney(o.costs)}</span><span><small>Profit</small>${opLine(o)}</span><span><small>An hour</small>${o.per_hour!=null?ipMoney(o.per_hour):"–"}</span>${o.crew>1?`<span><small>Each</small>${ipMoney(o.per_crew)}</span>`:""}</div></button>${edit(o)}</div>`;
  const sess=(st?.sessions||[]).filter(s=>!d.ops.some(o=>o.from_session===s.started));
  el.innerHTML=`<div class="ind-stats">${tile(ipSigned(d.totals.all),"aUEC profit, all operations",`${d.totals.n} finished`)}${tile(ipSigned(d.totals.week),"this week")}
      ${kinds.slice(0,3).map(([k,b])=>tile(b.per_hour!=null?ipMoney(b.per_hour):ipSigned(b.profit),`${IP_KINDS.find(x=>x[0]===k)?.[1]||k}${b.per_hour!=null?" an hour":""}`,`${b.n} run${b.n===1?"":"s"}`)).join("")}</div>
    ${run?`<div class="ip-live"><div class="row"><span class="dot on"></span><b>Running: ${esc(run.name)}</b><span class="muted" style="margin-left:6px">since ${ipDate(run.started)}</span><span class="spacer"></span><button class="btn small primary" data-ipfinish="${esc(run.id)}">Finish</button></div>${row(run)}</div>`
      :`<form class="row ip-start" data-ipstart="1"><select class="field" data-ipf="kind">${IP_KINDS.map(([k,l])=>`<option value="${k}" ${I.form.kind===k?"selected":""}>${l}</option>`).join("")}</select>
        <input class="field" data-ipf="name" value="${esc(I.form.name)}" placeholder="Name it, e.g. Quantanium at Aberdeen" style="flex:1 1 200px">
        <label class="row" style="gap:4px;font-size:13px">Crew <input class="field" data-ipf="crew" inputmode="numeric" value="${I.form.crew}" style="width:52px"></label>
        <button class="btn small primary" type="submit">Start operation</button></form>`}
    ${d.telemetry===false?`<div class="muted" style="font-size:12px;margin:6px 0">Income is counted from your aUEC balance through the game's telemetry (Settings › Game telemetry). Without it, add income by hand.</div>`:""}
    ${done.length?`<div class="ip-list">${done.slice(0,25).map(row).join("")}</div>`:`<div class="ogx-empty">No finished operations yet. Start one before you head out and finish it once you've sold: Quantum adds up what came in and what went out in between.</div>`}
    ${sess.filter(s=>s.earned>0).length?`<div class="mk-h" style="margin-top:14px">Your recent game sessions</div><div class="ind-list">${sess.filter(s=>s.earned>0).slice(0,4).map(s=>`<div class="ind-row"><div><b>${ipMoney(s.earned)} from ore &amp; salvage</b><small>${new Date(s.started*1000).toLocaleString([], {weekday:"short",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})} · ${s.hours} h${s.per_hour?` · ${ipMoney(s.per_hour)} an hour`:""}</small></div><button class="btn small ghost" data-ipsess="${s.started}" title="Keep it as an operation, to add its costs">Keep as operation</button></div>`).join("")}</div>`:""}`;
  ipOpsWire(el); }
function ipOpsWire(el){ const I=S.ip;
  const after=r=>{ if(!r?.ok) return toast(r?.error||"Couldn't save it"); I.ops=r; ipOpsPaint(); return true; };
  const F=el.querySelector("[data-ipstart]"); if(F){ for(const x of F.querySelectorAll("[data-ipf]")) x.oninput=x.onchange=()=>{ I.form[x.dataset.ipf]=x.value; };
    F.onsubmit=async e=>{ e.preventDefault(); const r=await api().ind_op_start(I.form.kind,I.form.name.trim(),+I.form.crew||1); if(after(r)){ I.form.name=""; toast("Operation started. Finish it once you've sold"); } }; }
  const fin=el.querySelector("[data-ipfinish]"); if(fin) fin.onclick=async()=>{ const r=await api().ind_op_finish(fin.dataset.ipfinish); if(after(r)){ const o=r.ops.find(x=>x.id===fin.dataset.ipfinish); toast(o?`Finished: ${ipSigned(o.profit)} aUEC profit`:"Finished"); } };
  for(const b of el.querySelectorAll("[data-ipopen]")) b.onclick=()=>{ I.edit=I.edit===b.dataset.ipopen?null:b.dataset.ipopen; ipOpsPaint(); };
  for(const b of el.querySelectorAll("[data-ipsess]")) b.onclick=async()=>{ const r=await api().ind_op_from_session(+b.dataset.ipsess); if(after(r)) toast("Kept as an operation. Open it to add costs"); };
  const E=el.querySelector("[data-ipedit]"); if(!E) return; const oid=E.dataset.ipedit, o=I.ops.ops.find(x=>x.id===oid); if(!o) return;
  const val=k=>E.querySelector(`[data-ipe="${k}"]`);
  const save=async(extra)=>after(await api().ind_op_update(oid,{name:val("name").value,crew:+val("crew").value||1,kind:val("kind").value,count_spend:val("count_spend").checked,...(extra||{})}));
  for(const b of E.querySelectorAll("[data-ipadd]")){ b.onclick=async()=>{ const k=b.dataset.ipadd, l=E.querySelector(`[data-ipnew="${k}-l"]`).value.trim(), a=E.querySelector(`[data-ipnew="${k}-a"]`).value.replace(/[, ]/g,"");
    if(!(+a>0)) return toast("How much? A number of aUEC"); await save({[k]:[...(o[k+"_list"]||[]),{label:l,amount:+a}]}); }; }
  for(const b of E.querySelectorAll("[data-ipdel]")) b.onclick=async()=>{ const [k,i]=b.dataset.ipdel.split("|"); await save({[k]:(o[k+"_list"]||[]).filter((_,j)=>j!==+i)}); };
  E.querySelector("[data-ipsave]").onclick=async()=>{ if(await save()){ I.edit=null; ipOpsPaint(); toast("Saved"); } };
  E.querySelector("[data-ipclose]").onclick=()=>{ I.edit=null; ipOpsPaint(); };
  E.querySelector("[data-ipremove]").onclick=async()=>{ if(!await qConfirm({title:`Delete ${o.name}?`,text:"The operation and its costs go. Your earnings log isn't touched.",ok:"Delete",danger:true})) return;
    I.edit=null; after(await api().ind_op_delete(oid)); }; }
// a running operation's numbers move as you sell: redrawn every 30 s while Profit is open (not while you type)
setInterval(async()=>{ if(S.tab!=="ind-profit"||!S.ip.ops?.ops?.some(o=>o.running)||S.ip.edit) return;
  const a=document.activeElement; if(a&&$("ip-ops")?.contains(a)&&(a.tagName==="INPUT"||a.tagName==="SELECT")) return;
  await ipLoadOps(); ipOpsPaint(); },30000);
