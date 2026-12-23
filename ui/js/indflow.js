// Quantum UI: Industry's look (the Org page's: header, one row of tabs, full width) and its Overview.
//   Header + tabs    on every Industry page, Blueprints and Refinery included (indTop). They replace the sidebar's tabs
//                    for this section, so each page is listed once. A page with several tools shows one at a time,
//                    picked in the row under the tabs (indSeg)
//   Sidebar          In progress: what's ready, what's running, and your goals (indSide), the same on every page
//   Overview         what to do next, the production line, a quick rock check, what pays, the craft queue, sales, org ops
//   Production line  Find > Extract > Refine > Craft > Sell: every material you have or need, and how much of it is at
//                    each stage. Nothing to fill in: it's worked out from the craft queue, goals, refinery orders and
//                    inventory (indFlow). Find opens a list of everything that can be mined (indFinder): pick one, see
//                    where it is, and it goes in the line's Find slot. That makes a goal, so it's kept with your account.
//                    Sell opens what you have to sell, what it's worth and where (indSeller). The Craft step can be
//                    hidden (kept in "q-ind-nocraft"): the craft queue is then left out of the line
// One of several classic scripts sharing one global scope; index.html loads it after indprofit.js.
"use strict";
S.ind.sub=S.ind.sub||{mining:"crack",salvage:"run",craft:"planner"};
S.ind.flow=S.ind.flow||{stage:null,find:null,ores:null};
const IND_NOTE="Tracked from Industry";                   // on a goal made here, so its row can stop it
const IND_LN=d=>`<svg class="ln" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const IND_SVG={find:IND_LN('<circle cx="11" cy="11" r="6"/><path d="M15.5 15.5L20 20"/>'),
  sig:IND_LN('<circle cx="12" cy="12" r="2"/><path d="M7.5 7.5a6.4 6.4 0 0 0 0 9M16.5 7.5a6.4 6.4 0 0 1 0 9M4.5 4.5a10.6 10.6 0 0 0 0 15M19.5 4.5a10.6 10.6 0 0 1 0 15"/>'),
  log:IND_LN('<path d="M6 3h12v18H6zM9 8h6M9 12h6M9 16h4"/>'),plan:IND_LN('<path d="M4 6h16M4 12h10M4 18h7"/>'),
  scale:IND_LN('<path d="M12 4v16M7 20h10M5 8h14M5 8l-2.5 6h5zM19 8l-2.5 6h5z"/>'),done:IND_LN('<path d="M5 12.5l4.5 4.5L19 7.5"/>')};
const indIc=k=>({mining:()=>gameIcon("mining"),salvage:()=>gameIcon("salvageable"),wreck:()=>gameIcon("vehicle_medium"),refine:()=>RF_SVG,
  craft:()=>BP_SVG,sell:()=>ipIc(),industry:()=>IND_IC()}[k]?.()||IND_SVG[k]||"");
// The seven pages. Blueprints has its own tab (it was a tool under Crafting, and people used to it on the rail couldn't
// find it) and a section in the sidebar
const IND_NAV=[["overview","Overview","ind-overview"],["mining","Mining","ind-mining"],["salvage","Salvage","ind-salvage"],
  ["refinery","Refinery","refinery"],["blueprints","Blueprints","blueprints"],["crafting","Crafting","ind-craft"],["earnings","Earnings","ind-profit"]];
const indSec=tab=>IND_NAV.find(x=>x[2]===tab)?.[0]||"overview";
const IND_SEG={mining:[["crack","Will it crack?","mining"],["sig","Signature","sig"],["where","Where to mine","find"],["best","Best mining","sell"],["log","Rock log","log"]],
  salvage:[["run","Salvage run","salvage"],["ships","Your ships","industry"],["wrecks","Wrecks","wreck"]],
  refinery:[["active","Orders","refine"],["calc","Refine or sell?","scale"],["done","Collected","done"]],
  crafting:[["planner","Craft planner","plan"],["profit","Craft for profit","sell"]]};
const indSubOf=sec=>sec==="refinery"?S.rf.show||"active":sec==="crafting"?S.ind.sub.craft:S.ind.sub[sec];

// ---- going places: a page, and the tool on it
function indGo(sec,sub){
  if(sec==="refinery"){ if(sub) S.rf.show=sub; return S.tab==="refinery"?renderRefinery():indTab("refinery"); }
  if(sec==="blueprints"){ if(S.tab!=="blueprints") return indTab("blueprints");
      const st=grState("blueprints"); st.sel=null; st.mission=null; if(st.data) grRender("blueprints"); return; }
  if(sec==="crafting"){ if(sub) S.ind.sub.craft=sub; return S.tab==="ind-craft"&&S.ind.craft.queue?indCraftPaint():indTab("ind-craft"); }
  if(sub&&IND_SEG[sec]) S.ind.sub[sec]=sub;
  const tab=IND_NAV.find(x=>x[0]===sec)?.[2]; if(!tab) return;
  if(S.tab===tab&&sec==="mining"&&S.ind.rocks) return indMiningPaint();
  if(S.tab===tab&&sec==="salvage"&&S.ind.salv.prices) return indSalvagePaint();
  indTab(tab); }
async function indWhereOpen(name){ const M=S.ind.mine; M.q=name; M.res=null; M.busy=true; indGo("mining","where");
  const r=await indWhereFind(name); if(M.q!==name) return; M.res=r; M.busy=false; indWherePaint(); }

// =================================================================== the header and tabs
// The ship you mine with: the one your last ore sale came from, else the first mining ship in My Fleet
function indMainShip(){ const L=(S.ind.ships||[]).filter(s=>s.kind==="mining");
  for(const x of S.ind.stats?.recent||[]){ if(x.kind!=="mining"||!x.ship) continue; const k=squash(String(x.ship).replace(/^[A-Z]{3,4}_/,"")), s=k&&L.find(y=>squash(y.full).includes(k)); if(s) return s; }
  return L[0]||null; }
function indHero(){ const st=S.ind.stats, sh=indMainShip(), ready=(S.rf.orders||[]).filter(rfReady).length, last=(st?.sessions||[]).find(s=>s.per_hour);
  const ph=sh&&typeof ogxVehPhotoUrl==="function"?ogxVehPhotoUrl(sh.full):null;
  const stat=(v,t,c,go)=>`<button type="button" class="ogx-stat" data-indgo="${go}"><b class="${c||""}">${v}</b><span>${t}</span></button>`;
  return `<header class="ogx-hero ind-hero" data-indhead="1"><div class="ogx-hero-bg${ph?" img":""}"${ph?` style="background-image:url('${esc(ph)}')"`:""}></div>
    <div class="ogx-hero-in"><span class="ind-hero-ic">${IND_IC()}</span><div class="ogx-hero-t"><div class="ogx-hero-n"><h1>Industry</h1></div>
      <div class="ogx-sub">${sh?`Mining with your <b>${esc(sh.full)}</b>${sh.loadout?` · ${esc(sh.loadout)}`:""}`:"Mining, salvage, refining and crafting"}</div></div>
      <div class="ogx-hero-stats">${st&&st.telemetry!==false?stat(indShort(st.today||0),"aUEC today",st.today?"g":"","earnings")+stat(indShort(st.week||0),"This week","","earnings"):""}
        ${stat(ready,"Ready to collect",ready?"g":"","refinery:active")}${last?stat(indShort(last.per_hour),"aUEC an hour, last run","","earnings"):""}</div></div></header>`; }
function indTabsHtml(tab){ const sec=indSec(tab), n={refinery:(S.rf.orders||[]).filter(rfReady).length};
  return `<nav class="ogx-tabs ind-tabs" data-indtabs="${esc(tab)}" aria-label="Industry">${IND_NAV.map(([k,t])=>`<button type="button" data-indgo="${k}" class="${k===sec?"on":""}" ${k===sec?'aria-current="page"':""}>${t}${n[k]?`<i>${n[k]}</i>`:""}</button>`).join("")}</nav>`; }
function indSeg(sec,right){ const L=IND_SEG[sec]; if(!L) return ""; const cur=indSubOf(sec);
  const n={active:(S.rf.orders||[]).filter(o=>o.status!=="collected").length,planner:(S.ind.craft.queue||[]).length};
  return `<div class="ind-segrow"><div class="ogx-seg ind-seg" role="group" aria-label="Tools">${L.map(([k,t,ic])=>`<button type="button" data-indgo="${sec}:${k}" class="${k===cur?"on":""}" aria-pressed="${k===cur}">${indIc(ic)}<span>${t}</span>${n[k]?`<em>${n[k]}</em>`:""}</button>`).join("")}</div><span class="obk-sp"></span>${right||""}</div>`; }
const indTop=(tab,right)=>indHero()+indTabsHtml(tab)+indSeg(indSec(tab),right);
// The numbers in the header arrive after the page does (and move while it's open): only the header is redrawn
function indHeadSync(){ const P=document.querySelector(".pic-panel.show>[data-indhead]")?.parentNode; if(!P) return;     // the one on screen: a page left behind keeps its old one, hidden
  const put=(sel,h)=>{ const el=P.querySelector(sel); if(el&&el.outerHTML!==h) el.outerHTML=h; };
  put(":scope>[data-indhead]",indHero()); put(":scope>[data-indtabs]",indTabsHtml(S.tab)); }
// Blueprints draws its own pages in Gear's panel (a blueprint, the mission that unlocks it, loading, errors): every one
// gets the header, so Industry's tabs are never out of reach there
new MutationObserver(()=>{ const P=$("gr-panel"); if(S.tab==="blueprints"&&!P.querySelector(":scope>[data-indhead]")) P.insertAdjacentHTML("afterbegin",indTop("blueprints")); })
  .observe($("gr-panel"),{childList:true});

// ---- what every page shows, loaded once and looked at again after a minute
let indCoreAt=0, indCoreP=null;
function indCore(force){ if(indCoreP) return indCoreP; if(!force&&Date.now()-indCoreAt<60000) return Promise.resolve();
  const q=p=>Promise.resolve(p).catch(()=>null);
  indCoreP=Promise.all([q(rfLoad()),q(pgLoad()),q(ivLoad()),q(indStats()),q(indCraftQueue()),q(indShips()),q(ipLoadOps()),q(indOres())])
    .then(async()=>{ if((S.ind.craft.queue||[]).length){ await q(glData("blueprints")); await q(indCraftCheck()); } else S.ind.craft.check=null; })
    .finally(()=>{ indCoreAt=Date.now(); indCoreP=null; });
  return indCoreP; }
function indCoreSync(force){
  // the sidebar's Blueprints count, once and on its own so the page never waits for the list
  if(!S.ind.bpAsked){ S.ind.bpAsked=true; Promise.all([bpOwnLoad(),glData("blueprints")]).catch(()=>{}).then(()=>{ if(groupOf(S.tab)==="crafting"&&S.tab!=="blueprints") indSide(S.tab); }); }
  return indCore(force).then(()=>{ if(groupOf(S.tab)!=="crafting") return; indHeadSync(); if(S.tab!=="blueprints") indSide(S.tab); }); }
// something moved (an order collected, a run started): read it again and redraw what's on screen
async function indRefresh(){ indCoreAt=0; await indCoreSync(true); if(S.ind.flow.sell) await indSellLoad(); if(S.tab==="ind-overview") indOverviewPaint(); }

// =================================================================== the sidebar: In progress
function indSide(tab){ const P=$("pane-"+tab); if(!P||tab==="blueprints") return;
  const {ready,proc}=rfLists(), run=(S.ip.ops?.ops||[]).find(o=>o.running);
  const goals=(S.pg.goals||[]).filter(g=>g.status!=="done"&&g.kind!=="wikelo"&&(g.needs||[]).some(n=>n.kind==="commodity")).slice(0,5);
  const row=(ic,t,s,r,c)=>`<div class="ind-pr ${c||""}"><span class="ind-pic">${ic}</span><div><b>${t}</b><small>${s}</small></div>${r||""}</div>`;
  const ores=o=>esc(o.ores.map(r=>r.name).join(", "));
  const starts=`<button class="btn small" data-indrun="mining">Start a mining run</button><button class="btn small ghost" data-indrun="salvage">Salvage run</button>`;
  // Blueprints: where they went when their rail button became Industry, and how many you have
  const bps=grState("blueprints").data?.items||[], have=S.bpOwn?bps.filter(bpHas).length:null, pc=have!=null&&bps.length?Math.round(have/bps.length*100):null;
  P.innerHTML=`<div class="wl-side ind-side"><button type="button" class="ind-goal ind-bps" data-indgo="blueprints" title="Every blueprint, what it takes and where to get it"><span>${BP_SVG}<b>Blueprints</b><em>${pc==null?"Browse":`${have.toLocaleString()} of ${bps.length.toLocaleString()}`}</em></span>
      ${pc==null?"":`<span class="obk-meter"><i style="width:${pc}%"></i></span>`}</button><h3>In progress</h3>
    ${ready.length?`<div class="ogx-k">Ready to collect</div>${ready.map(o=>row(RF_SVG,esc(o.location),ores(o),`<button class="btn small primary" data-indcollect="${esc(o.id)}">Collect</button>`,"ok")).join("")}`:""}
    ${proc.length||run?`<div class="ogx-k">Running</div>${run?row(ipIc(),esc(run.name),`${ipDur(run.hours)} so far · ${ipSigned(run.profit)} aUEC`,`<button class="btn small ghost" data-indrunend="${esc(run.id)}">Finish</button>`):""}
      ${proc.map(o=>row(RF_SVG,esc(o.location),ores(o),`<b class="t" data-rfleft="${esc(o.id)}">${o.ready_at?rfDur(rfLeft(o)):"–"}</b>`)).join("")}`:""}
    ${goals.length?`<div class="ogx-k">Goals</div>${goals.map(g=>{ const pc=g.target?Math.round(Math.min(1,g.have/g.target)*100):0;
      return `<button class="ind-goal" data-indtab="pgoals" title="Open Goals"><span><b>${esc(g.title)}</b><em>${pc}%</em></span><span class="obk-meter"><i style="width:${pc}%"></i></span></button>`; }).join("")}`:""}
    ${!ready.length&&!proc.length&&!run&&!goals.length?`<p class="muted ind-p">Nothing is running. Refinery timers, mining runs and goals show here once you start one.</p>`:""}
    <div class="ind-side-acts">${run?"":starts}<button class="btn small ghost" data-indneworder="1">Log a refinery order</button></div>
    <div style="margin-top:14px">${ivSyncLine(S.rf.sync)}</div></div>`; }

// =================================================================== the production line
const IND_STAGES=[["find","Find","find"],["extract","Extract","mining"],["refine","Refine","refine"],["craft","Craft","craft"],["sell","Sell","sell"]];
// what counts as an industrial material: what's mined or gathered, and what salvage gives. Cargo from a trade run isn't
async function indOres(){ const F=S.ind.flow; if(F.ores) return F.ores; const cat=await resCatalog(), s=new Set();
  for(const k of ["ship","roc","hand"]) for(const n of Object.keys(cat[k]||{})) s.add(resKey(n));
  for(const c of S.mk||[]) if(c.raw||c.mineral) s.add(resKey(c.name));
  const some=s.size>0; for(const n of ["Recycled Material Composite","RMC","Construction Materials","CMAT"]) s.add(resKey(n));
  return some?F.ores=s:s; }
const IND_NOCRAFT="q-ind-nocraft";
const indNoCraft=()=>{ try{ return localStorage.getItem(IND_NOCRAFT)==="1"; }catch(_){ return false; } };
const indStages=()=>indNoCraft()?IND_STAGES.filter(x=>x[0]!=="craft"):IND_STAGES;
const indScu=(q,u)=>ivInScu(q,u||"SCU");                 // no unit on a commodity is SCU; pieces aren't counted here
const indQ=n=>(+n.toFixed(n<1?3:2)).toLocaleString();
// Every material and how many SCU of it are at each stage: {name, find, extract, refine, craft, sell, orders, forWhat}
function indFlow(){ const M=new Map(), ores=S.ind.flow.ores;
  const row=n=>{ const k=resKey(n); if(!M.has(k)) M.set(k,{key:k,name:String(n).replace(/\s*\((ore|raw|gem|refined)\)\s*$/i,""),need:0,extract:0,refine:0,held:0,cargo:0,orders:[],forWhat:[],goal:null}); return M.get(k); };
  const nc=indNoCraft();
  for(const x of nc?[]:S.ind.craft.check?.rows||[]) if(x.kind==="resource"&&x.need>0){ const r=row(x.name); r.need+=x.need; r.forWhat.push("your craft queue"); }
  for(const g of S.pg.goals||[]){ if(g.status==="done"||g.kind==="wikelo") continue;
    for(const n of g.needs||[]){ if(n.kind!=="commodity") continue; const q=indScu(Math.max(0,(n.qty||0)-(n.got||0)),n.unit); if(!(q>0)) continue;
      const r=row(n.name); r.need+=q; r.forWhat.push(g.title); if(g.note===IND_NOTE) r.goal=g.id; } }
  for(const o of S.rf.orders||[]){ if(o.status==="collected") continue;
    for(const x of o.ores){ const q=indScu(+(x.yield||x.qty)||0,x.unit); if(!(q>0)) continue; const r=row(x.name); r.refine+=q; if(!r.orders.includes(o)) r.orders.push(o); } }
  for(const x of S.iv.items||[]){ if(x.kind!=="commodity") continue; const k=resKey(x.name), q=indScu(x.qty,x.unit);
    if(!(q>0)||(!M.has(k)&&(x.source==="trade"||!(x.source==="refinery"||ores?.has(k))))) continue;
    const r=row(x.name); if(/\((ore|raw)\)\s*$/i.test(x.name)) r.extract+=q; else{ r.held+=q; if(x.source==="trade") r.cargo+=q; } }
  return [...M.values()].map(r=>{ const z=v=>v<1e-6?0:v; r.kept=Math.min(r.held,r.need); r.craft=nc?0:r.kept; r.sell=z(r.held-(nc?0:r.need)-r.cargo);      // a trade run's cargo is sold in Trade
     
      r.find=z(r.need-r.held-r.extract-r.refine); r.ready=r.orders.find(rfReady)||null; r.forWhat=[...new Set(r.forWhat)]; return r; })
    .sort((a,b)=>!!b.ready-!!a.ready||(b.refine>0)-(a.refine>0)||(b.find>0)-(a.find>0)||(b.extract>0)-(a.extract>0)||a.name.localeCompare(b.name)); }
function indFlowCell(r,k){ const q=r[k]; if(!q) return `<div class="ind-fc" role="cell"><i aria-hidden="true"></i></div>`;
  const next=r.orders.filter(o=>o.ready_at&&!rfReady(o)).sort((a,b)=>a.ready_at-b.ready_at)[0];
  const sub={find:"still to find",extract:"raw ore",refine:r.ready?"Ready":next?`<span data-rfleft="${esc(next.id)}">${rfDur(rfLeft(next))}</span>`:"refining",craft:"set aside",sell:!r.craft&&r.kept?`to sell, ${indQ(r.kept)} is for a goal`:"to sell"}[k];
  const why=k==="find"||k==="craft"?` title="For ${esc(r.forWhat.join(", "))}"`:"";
  if(k==="find") return `<div role="cell"><button type="button" class="ind-fc on find" data-indfind="${esc(r.name)}"${why.replace('title="','title="Change it, or see where to find it. ')}><b>${indQ(q)} <small>SCU</small></b><span>${sub}</span></button></div>`;
  return `<div class="ind-fc on ${k} ${k==="refine"&&r.ready?"ready":""}" role="cell"${why}><b>${indQ(q)} <small>SCU</small></b><span>${sub}</span></div>`; }
function indFlowAct(r){ const b=(t,a,p)=>`<button class="btn small ${p||""}" ${a}>${t}</button>`;
  if(r.ready) return b("Collect",`data-indcollect="${esc(r.ready.id)}" title="${esc(r.ready.location)}"`,"primary");
  if(r.extract) return b("Refine or sell?",`data-indrefine="${esc(r.name)}"`);
  if(r.find) return b("Where to mine",`data-indwhere="${esc(r.name)}"`);
  if(r.sell) return b("Where to sell",`data-indsell="1"`);
  if(r.craft&&r.forWhat.includes("your craft queue")) return b("Craft planner",'data-indgo="crafting:planner"',"ghost");
  return ""; }
// ---- Find: everything that can be mined, where it is, and how much of it you want
const IND_FK=[["ship","Ship mining"],["roc","Vehicle mining"],["hand","Hand mining"]];
function indFindOpen(name){ S.ind.flow.find={q:"",kind:"",where:"",name:name||"",qty:"",unit:"SCU"}; rfOres(); resCatalog().then(()=>{ if(name) return indFindPick(name); indFindPaint(); }); }
function indFindPick(name){ const f=S.ind.flow.find; if(!f) return; const row=indFlow().find(r=>r.key===resKey(name)), cat=S.resCat||{};
  const small=!(cat.ship&&Object.keys(cat.ship).some(n=>resKey(n)===resKey(name)))&&["roc","hand"].some(k=>Object.keys(cat[k]||{}).some(n=>resKey(n)===resKey(name)));
  Object.assign(f,{name,unit:small?"cSCU":"SCU"}); f.qty=String(row?.find?+(row.find/IV_SCU[f.unit]).toFixed(3):1); indLinePaint();
  const q=$("ind-line")?.querySelector('[data-indfd="qty"]'); if(q){ q.focus(); q.select(); }
  if(!S.mineSrc?.[name]) mineSpots(name).then(()=>{ if(S.ind.flow.find?.name===name) indSpotsPaint(); }).catch(()=>{ S.mineSrc=S.mineSrc||{}; S.mineSrc[name]={list:[]}; indSpotsPaint(); }); }
// what the filters leave: [{name, kind, worth}]
function indFindList(f){ const cat=S.resCat||{}, q=squash(f.q), pay={}; for(const x of S.ip.mining?.rows||[]) if(x.value) pay[resKey(x.name)]=x.value;
  const [wt,wn]=String(f.where).split("|"), at=b=>!f.where||(wt==="s"?b.system===wn:(typeof wikiBodyName==="function"?wikiBodyName(b.body):b.body)===wn);
  return IND_FK.filter(([k])=>!f.kind||f.kind===k).flatMap(([k])=>Object.entries(cat[k]||{}).filter(([n,L])=>squash(n).includes(q)&&(!f.where||L.some(at))).map(([n])=>({name:n,kind:k,worth:pay[resKey(n)]||null}))); }
function indFindListHtml(f){ if(!S.resCat) return qLoader("Listing everything you can mine…"); const L=indFindList(f), on=new Set(indFlow().filter(r=>r.find>0).map(r=>r.key));
  const own=f.q.trim()&&!L.length;
  return IND_FK.map(([k,t])=>{ const M=L.filter(x=>x.kind===k).sort((a,b)=>a.name.localeCompare(b.name)); return M.length?`<div class="ogx-k">${t}</div><div class="ind-ores">${M.map(x=>`<button type="button" class="ind-ore ${resKey(f.name)===resKey(x.name)?"on":""}" data-indore="${esc(x.name)}" aria-pressed="${resKey(f.name)===resKey(x.name)}"><b>${on.has(resKey(x.name))?"✓ ":""}${esc(x.name)}</b>${x.worth?`<small>${Math.round(x.worth).toLocaleString()}</small>`:""}</button>`).join("")}</div>`:""; }).join("")
    +(own?`<div class="ogx-empty">Nothing you can mine matches that here. <button type="button" class="btn small ghost" data-indore="${esc(f.q.trim())}">Track “${esc(f.q.trim())}” anyway</button></div>`:!L.length?`<div class="ogx-empty">Nothing to mine there that Quantum knows of.</div>`:""); }
function indSpotsHtml(name){ const res=S.mineSrc?.[name]; if(!res) return qLoader("Looking up where it's found…"); const L=res.list.slice(0,6);
  if(!L.length) return `<div class="ogx-empty">Quantum doesn't know where ${esc(name)} is found yet. You can still track it.</div>`;
  return `<div class="ogx-k">Where to find it <span class="muted">${res.near?"nearest first":"best odds first"}</span></div>${L.map(x=>{ const inR=x.place&&S.live?.route?.includes(x.place);
    return `<div class="ind-row"><div><b>${esc(x.name)}</b><small>${esc([x.system,(x.methods||[]).join(", "),x.chance?`${x.chance<0.01?"<1":Math.round(x.chance*100)}% of deposits`:"",x.dist!=null?`${fmtDist(x.dist)} away`:""].filter(Boolean).join(" · "))}</small></div>
      ${x.place?`<button type="button" class="iconbtn ${inR?"added":""}" data-indroute="${esc(x.place)}" title="${inR?"In your route":`Add ${esc(x.place)} to your route`}">${inR?"✓":"+"}</button>`:""}</div>`; }).join("")}`; }
function indFinder(){ const f=S.ind.flow.find; if(!f) return ""; const cat=S.resCat||{}, here=S.live?.player?.body;
  const sys=[...new Set(IND_FK.flatMap(([k])=>Object.values(cat[k]||{}).flat().map(b=>b.system)).filter(Boolean))].sort();
  const row=f.name&&indFlow().find(r=>r.key===resKey(f.name)), have=row?row.held+row.extract+row.refine:0, was=row?.find>0;
  const chip=(k,t)=>`<button type="button" class="${f.kind===k?"on":""}" data-indfk="${k}" aria-pressed="${f.kind===k}">${t}</button>`;
  return `<div class="ind-find"><div class="ind-find-l"><div class="ind-find-f"><input class="field" data-indfd="q" value="${esc(f.q)}" placeholder="Search ores and gems" aria-label="Search ores and gems" autocomplete="off">
        <select class="field ogx-sel" data-indfd="where" aria-label="Where"><option value="">Anywhere</option>${here?`<option value="b|${esc(here)}" ${f.where==="b|"+here?"selected":""}>Where I am (${esc(here)})</option>`:""}${sys.map(x=>`<option value="s|${esc(x)}" ${f.where==="s|"+x?"selected":""}>${esc(x)}</option>`).join("")}</select>
        <div class="ogx-seg" role="group" aria-label="How it's mined">${chip("","All")}${IND_FK.map(([k,t])=>chip(k,t.replace(" mining",""))).join("")}</div></div>
      <div id="ind-ores">${indFindListHtml(f)}</div></div>
    <div class="ind-find-r">${f.name?`<form data-indfindgo="1"><h4>${esc(f.name)}</h4><div class="ind-find-q"><label class="obk-fl"><span>How much to find</span><input class="field" data-indfd="qty" inputmode="decimal" value="${esc(f.qty)}"></label>
          <label class="obk-fl"><span>Unit</span><select class="field" data-indfd="unit">${["SCU","cSCU"].map(u=>`<option ${f.unit===u?"selected":""}>${u}</option>`).join("")}</select></label>
          <button class="btn small primary" type="submit">${was?"Update":"Add to Find"}</button></div>${have>0?`<small class="muted">On top of the ${indQ(have)} SCU you already have.</small>`:""}</form><div id="ind-spots">${indSpotsHtml(f.name)}</div>`
      :`<div class="ogx-empty">Pick what you want to mine. Its places show here, and it goes in the Find slot.</div>`}</div></div>`; }
function indFindPaint(){ const el=$("ind-line"); if(!el||!S.ind.flow.find) return; const a=document.activeElement, k=el.contains(a)&&a.dataset.indfd, at=k==="q"?a.selectionStart:null; indLinePaint();
  if(k){ const n=el.querySelector(`[data-indfd="${k}"]`); n?.focus(); if(at!=null) try{ n.setSelectionRange(at,at); }catch(_){} } }
function indSpotsPaint(){ const el=$("ind-spots"), f=S.ind.flow.find; if(el&&f) el.innerHTML=indSpotsHtml(f.name); }
// Into the Find slot. The amount is what's still to find, so the goal is that on top of what you have and don't need elsewhere
async function indFindSave(){ const f=S.ind.flow.find, name=f?.name, q=indN(f?.qty); if(!name) return; if(!(q>0)) return toast("How much do you want to find?");
  const row=indFlow().find(r=>r.key===resKey(name)), scu=q*IV_SCU[f.unit], g=(S.pg.goals||[]).find(x=>x.id===row?.goal), mine=g?(g.needs||[]).reduce((a,n)=>a+(indScu(Math.max(0,(n.qty||0)-(n.got||0)),n.unit)||0),0):0;
  const other=(row?.need||0)-mine, have=(row?.held||0)+(row?.extract||0)+(row?.refine||0), qty=+(scu+have-other).toFixed(6);
  if(!(qty>0)) return toast(`${row.forWhat[0]?.[0]?.toUpperCase()+row.forWhat[0]?.slice(1)} already needs more ${name} than that`);
  const r=await api().pgoal_save({id:g?.id,title:`Mine ${name}`,kind:"items",note:IND_NOTE,needs:[{name,qty,unit:"SCU",kind:"commodity"}]}); if(!r?.ok) return toast(r?.error||"Couldn't save it");
  toast(g?`${name}: ${indQ(scu)} SCU to find`:`${name} is in your Find slot`); S.ind.flow.find=null; S.ind.flow.stage=null; document.activeElement?.blur(); indRefresh(); }

// ---- Sell: what you have, what it's worth at the best price, and the one stop that takes the most of it
async function indSellLoad(){ let r; try{ r=await api().ind_sellable(); }catch(e){ r={ok:false,error:String(e)}; } S.ind.flow.sellD=r; if(S.ind.flow.sell) indSellPaint(); }
// materials on the line (what isn't kept for something you're making), then everything else in your inventory
function indSellRows(){ const D=S.ind.flow.sellD?.rows||[], flow=Object.fromEntries(indFlow().map(r=>[r.key,r])), M=new Map(), rest=new Map();
  const put=(map,k,x,o)=>{ if(!map.has(k)) map.set(k,{key:k,name:x.name,kind:x.kind,qty:0,unit:x.unit,sell:x.sell,ids:[],at:new Set(),pic:x.pic,ref:x.ref,...o}); const e=map.get(k); e.ids.push(x.id); if(x.location) e.at.add(x.location); return e; };
  for(const x of D){ const k=resKey(x.name), raw=/\((ore|raw)\)\s*$/i.test(x.name), f=x.kind==="commodity"&&x.scu!=null&&x.source!=="trade"?flow[k]:null;
    if(f&&(raw||f.sell>0||f.craft>0)){ const e=put(M,k+(raw?"|raw":""),x,{scu:true,raw,kept:raw?0:f.craft,why:f.forWhat}); e.qty+=x.scu; continue; }
    const e=put(rest,`${x.kind}|${k}|${raw}|${x.scu!=null}|${x.source==="trade"}`,x,{scu:x.scu!=null,cargo:x.source==="trade"}); e.qty+=x.scu!=null?x.scu:+x.qty||0; }
  const fin=e=>{ e.free=Math.max(0,+(e.qty-(e.kept||0)).toFixed(6)); e.best=e.sell?.[0]||null; e.worth=e.best&&(e.scu||e.kind!=="commodity")?e.best.price*e.free:null; return e; };
  const by=(a,b)=>(b.worth||0)-(a.worth||0)||a.name.localeCompare(b.name);
  return {line:[...M.values()].map(fin).sort(by),rest:[...rest.values()].map(fin).sort(by)}; }
// the places that pay the most for all of it in one stop
function indSellStops(L){ const P=new Map();
  for(const e of L){ if(e.worth==null||!e.free) continue; const seen=new Set();
    for(const s of e.sell){ const k=s.place||s.where; if(seen.has(k)) continue; seen.add(k);
      const o=P.get(k)||{where:s.where,place:s.place,system:s.system,dist:s.dist,total:0,names:[]}; o.total+=s.price*e.free; o.names.push(e.name); P.set(k,o); } }
  return [...P.values()].sort((a,b)=>b.total-a.total).slice(0,3); }
function indSellRow(e){ const u=e.scu?`${indQ(e.free)} SCU`:e.kind==="commodity"?`${indQ(e.free)} pieces`:`× ${indQ(e.free)}`, b=e.best, inR=b?.place&&S.live?.route?.includes(b.place), at=[...e.at];
  const allKept=e.kept&&!e.free, note=[allKept?`All ${indQ(e.qty)} SCU kept for ${e.why.includes("your craft queue")?"crafting":"a goal"}`:u,at.length?`at ${at.slice(0,2).join(", ")}${at.length>2?` and ${at.length-2} more`:""}`:"",e.kept&&!allKept?`${indQ(e.kept)} more kept for ${e.why.includes("your craft queue")?"crafting":"a goal"}`:"",e.cargo?"trade run cargo":""].filter(Boolean).join(" · ");
  return `<div class="ind-sr"><div><b>${e.kind==="commodity"?`<a data-mkopen="${esc(e.name)}" title="Every price for it">${esc(e.name)}</a>`:esc(e.name)}</b><small>${esc(note)}</small></div>
    <div>${b?`<b>${esc(b.where)}</b><small>${[`${Math.round(b.price).toLocaleString()} ${e.kind==="commodity"?"an SCU":"each"}`,b.system,b.dist!=null?`${fmtDist(b.dist)} away`:""].filter(Boolean).map(esc).join(" · ")}</small>`:`<small>${S.ind.flow.sellD?.priced===false?"No prices without UEX":"No shop buys it that Quantum knows of"}</small>`}</div>
    <div class="w"><b>${e.worth!=null&&e.free?Math.round(e.worth).toLocaleString():"–"}</b>${e.worth!=null&&e.free?"<small>aUEC</small>":""}</div>
    <div class="a">${b?.place&&S.locMap?.[b.place]?`<button class="iconbtn ${inR?"added":""}" data-indroute="${esc(b.place)}" title="${inR?"In your route":`Add ${esc(b.place)} to your route`}">${inR?"✓":"+"}</button>`:""}
      <button class="btn small ghost" data-indsellpm="${esc(e.ids[0])}" title="List it on the Quantum Marketplace">Sell to a player</button><button class="btn small ghost" data-indsold="${esc(e.ids.join(","))}" data-n="${e.free}" title="Take it off your inventory" ${e.free?"":"disabled"}>Sold</button></div></div>`; }
function indSeller(){ const F=S.ind.flow, D=F.sellD; if(!F.sell) return "";
  if(!D) return `<div class="ind-sell">${qLoader("Looking up what your things sell for…")}</div>`;
  if(!D.ok) return `<div class="ind-sell"><div class="ogx-empty">${esc(D.error||"Couldn't look up your inventory")}</div></div>`;
  const {line,rest}=indSellRows(), all=[...line,...rest], total=all.reduce((a,e)=>a+(e.worth||0),0), stops=indSellStops(all), proc=(S.rf.orders||[]).filter(o=>o.status!=="collected");
  const sec=(t,s,L,k)=>L.length?`<div class="ogx-k">${t}<span class="muted">${s}</span></div>${(F["sall_"+k]?L:L.slice(0,6)).map(indSellRow).join("")}${L.length>6&&!F["sall_"+k]?`<button class="btn small ghost" data-indsellall="${k}" style="margin-top:8px">Show all ${L.length}</button>`:""}`:"";
  return `<div class="ind-sell"><div class="ind-sell-top"><div class="ind-big"><b>${Math.round(total).toLocaleString()} aUEC</b><span>what you can sell now, each at its best price</span></div>
      ${stops.length?`<div class="ind-stops"><small>Sell the most in one stop</small>${stops.map(x=>{ const inR=x.place&&S.live?.route?.includes(x.place); return `<div class="ind-stop"><div><b>${esc(x.where)}</b><small>${esc([x.system,`takes ${x.names.length===all.filter(e=>e.free).length?"all of it":plural(x.names.length,"thing")}`,x.dist!=null?`${fmtDist(x.dist)} away`:""].filter(Boolean).join(" · "))}</small></div><b>${Math.round(x.total).toLocaleString()}</b>${x.place&&S.locMap?.[x.place]?`<button class="iconbtn ${inR?"added":""}" data-indroute="${esc(x.place)}" title="${inR?"In your route":"Add to your route"}">${inR?"✓":"+"}</button>`:""}</div>`; }).join("")}</div>`:""}</div>
    ${D.error?`<div class="ogx-empty">Prices need UEX: ${esc(D.error)}</div>`:""}
    ${sec("From your production line","mined, refined and salvaged",line,"line")}${sec("Also in your inventory","everything else you've saved there",rest,"rest")}
    ${proc.length?`<div class="ogx-empty" style="margin-top:10px">${plural(proc.length,"refinery order")} still to collect. What comes out shows here once you do.</div>`:""}
    ${!all.length?`<div class="ogx-empty">Nothing to sell yet. Collected refinery orders and anything you add to your Inventory show here with the best price. <button class="btn small ghost" data-indtab="inventory">Open Inventory</button></div>`:""}</div>`; }
function indSellPaint(){ indLinePaint(); }
// Sold: comes off your inventory, line by line (what's kept for something you're making stays)
async function indSold(ids,n){ const L=(S.ind.flow.sellD?.rows||[]).filter(x=>ids.includes(x.id)); if(!L.length) return; let left=n;
  const com=L[0].scu!=null, what=`${indQ(n)}${com?" SCU of":" ×"} ${L[0].name}`;
  if(!await qConfirm({title:`Sold ${what}?`,text:"It comes off your inventory.",ok:"Yes, sold"})) return;
  for(const x of L){ if(left<=1e-9) break; const has=com?x.scu:+x.qty, take=Math.min(has,left); left-=take;
    const r=take>=has-1e-9?await api().inv_remove(x.id):await api().inv_set(x.id,+((has-take)/(com?IV_SCU[x.unit||"SCU"]:1)).toFixed(6)); if(!r?.ok){ toast(r?.error||"Couldn't change your inventory"); break; } }
  await indRefresh(); await indSellLoad(); }
// A Marketplace listing, filled in from an inventory line
const IND_PMCAT={commodity:"Commodities and cargo",component:"Ship components",weapons:"Weapons",attachments:"Weapons",armor:"Armor",gadgets:"Gadgets and tools",clothing:"Clothing",consumables:"Medical"};
function indSellPm(id){ const x=(S.ind.flow.sellD?.rows||[]).find(r=>r.id===id); if(!x) return; const com=x.scu!=null, b=x.sell?.[0];
  indTab("pm-items"); pmNew(); Object.assign(S.pm.form,{title:com?`${x.name}, ${indQ(x.scu)} SCU`:x.name,category:IND_PMCAT[x.kind]||"Other",location:x.location||"",qty:com?1:Math.max(1,Math.floor(+x.qty||1)),price:b?String(Math.round(b.price*(com?x.scu:1))):""}); pmRender(); }

function indLineHtml(){ const F=S.ind.flow, L=indFlow(), rd=(S.rf.orders||[]).filter(rfReady).length, act=(S.rf.orders||[]).filter(o=>o.status!=="collected").length-rd;
  const n=k=>L.filter(r=>r[k]>0).length, find=F.find, mats=(c,t)=>c?`${plural(c,"material")} ${t}`:"";
  const say={find:mats(n("find"),"to find")||"Pick something to mine",extract:mats(n("extract"),"to refine")||"No raw ore",
    refine:[rd?`<span class="ok">${rd} ready</span>`:"",act?`${act} running`:""].filter(Boolean).join(", ")||"Nothing refining",
    craft:mats(n("craft"),"set aside")||"Nothing set aside",sell:mats(n("sell"),"to sell")||"See what you have"};
  if(F.stage&&(!n(F.stage)||F.stage==="craft"&&indNoCraft())) F.stage=null;
  const show=F.stage?L.filter(r=>r[F.stage]>0):L, ST=indStages(), nc=ST.length<5;
  return `<div class="ogx-ch"><h3>Production line</h3><span class="muted ind-sub">Every material you have or need, and where it is</span><div class="ogx-ch-r">${nc?`<button class="btn small ghost" data-indcraftstep="1" title="Put the Craft step back in the production line">+ Craft step</button>`:""}${F.stage?`<button class="btn small ghost" data-indstage="">Show all</button>`:""}<button class="btn small" data-indfind="${find?"":"1"}">${find?"Close":"+ Track a material"}</button></div></div>
    <div class="ind-flow${nc?" four":""}" role="table" aria-label="Materials by stage"><div class="ind-fr head" role="row"><div role="columnheader" class="ind-fn">Material</div>
      ${ST.map(([k,t,ic])=>{ const open=k==="find"?find:k==="sell"?F.sell:null, tool=k==="find"||k==="sell";
        const at=tool?`data-ind${k}="${open?"":"1"}" aria-expanded="${!!open}" title="${k==="find"?"Find anything you can mine":"What you can sell, and where it pays the most"}"`:`data-indstage="${k}" aria-pressed="${F.stage===k}" ${n(k)?`title="Only show materials at this stage"`:"disabled"}`;
        return `<div role="columnheader"><button type="button" class="ind-stage ${tool?"go":""} ${open||F.stage===k?"on":""}" ${at}><span class="ind-pic">${indIc(ic)}</span><span><b>${t}</b><small>${say[k]}</small></span></button>${k==="craft"?`<button type="button" class="ind-stage-x" data-indcraftstep="" title="Hide the Craft step" aria-label="Hide the Craft step">×</button>`:""}</div>`; }).join("")}<div role="columnheader" class="ind-fa"></div></div></div>
    ${indFinder()}${indSeller()}<div class="ind-flow${nc?" four":""}" role="table" aria-label="Your materials">      ${show.slice(0,F.all?200:8).map(r=>`<div class="ind-fr" role="row"><div role="rowheader" class="ind-fn"><b>${indResA(r.name)}</b>${r.forWhat.length?`<small>For ${esc(r.forWhat.filter(x=>x!==`Mine ${r.name}`).join(", ")||"your goal")}</small>`:""}</div>
        ${ST.map(([k])=>indFlowCell(r,k)).join("")}<div role="cell" class="ind-fa">${indFlowAct(r)}${r.goal?`<button class="obk-x" data-induntrack="${esc(r.goal)}" title="Stop tracking it" aria-label="Stop tracking ${esc(r.name)}">×</button>`:""}</div></div>`).join("")}</div>
    ${!L.length?`<div class="ogx-empty ind-line0">Nothing on the line yet. Press Find to pick something to mine, log a refinery order or queue a blueprint, and it shows here from the rock to the sale.</div>`
      :show.length>8&&!F.all?`<button class="btn small ghost" data-indflowall="1" style="margin-top:10px">Show all ${show.length}</button>`:""}`; }
function indLinePaint(){ const el=$("ind-line"); if(el) el.innerHTML=indLineHtml(); }

// =================================================================== the Overview
async function indOverview(){ indSide("ind-overview"); if(S.ind.ovLoaded) indOverviewPaint(); else indPanel().innerHTML=indTop("ind-overview")+qLoader("Gathering your industry…");
  await indCoreSync(true); S.ind.ovLoaded=true; if(S.tab==="ind-overview") indOverviewPaint();
  if(S.ip.sys==null) S.ip.sys=S.system||""; if(!S.ip.mining&&!S.ip.mBusy) ipMining(); rfOres();
  // your orgs' mining and salvage ops coming up (or still going)
  if(!S.ind.ovOps||Date.now()-S.ind.ovOpsAt>120000){ const orgs=await indOrgs().catch(()=>[])||[], t=Date.now()/1000;
    const all=await Promise.all(orgs.slice(0,6).map(o=>indOrgData(o.id).then(d=>(d?.events||[]).map(e=>({...e,org:o}))).catch(()=>[])));
    S.ind.ovOps=all.flat().filter(e=>/mining|salvage/i.test(e.kind||"")&&e.starts+(e.minutes||60)*60>t-6*3600).sort((a,b)=>a.starts-b.starts).slice(0,4); S.ind.ovOpsAt=Date.now(); }
  indOpsPaint(); }
// The one thing worth doing next, if there is one
function indNext(L){ const o=(S.rf.orders||[]).find(rfReady), K=S.ind.craft, more=(S.rf.orders||[]).filter(rfReady).length-1;
  const card=(ic,k,t,s,a)=>`<section class="ogx-card ind-next"><span class="ind-pic big">${ic}</span><div class="ind-next-t"><small>${k}</small><b>${t}</b><span>${s}</span></div><div class="row">${a}</div></section>`;
  if(o){ const inR=S.live?.route?.includes(o.location);
    return card(RF_SVG,"Next up",`Collect your ${esc(o.ores.slice(0,2).map(r=>r.name).join(" and "))} at ${esc(o.location)}`,`Ready ${agoTs(o.ready_at)}.${more>0?` ${plural(more,"more order")} ready too.`:""}`,
      `${S.locMap?.[o.location]?`<button class="btn ${inR?"ghost":"primary"}" data-indroute="${esc(o.location)}" ${inR?"disabled":""}>${inR?"✓ In your route":"Add to route"}</button>`:""}<button class="btn ${S.locMap?.[o.location]&&!inR?"ghost":"primary"}" data-indcollect="${esc(o.id)}">Mark collected</button>`); }
  if((K.queue||[]).length&&K.check?.ready&&!indNoCraft()) return card(BP_SVG,"Next up",`You have everything for ${esc(K.queue[0].name)}${K.queue.length>1?` and ${K.queue.length-1} more`:""}`,"Every material in your craft queue is in your inventory.",`<button class="btn primary" data-indgo="crafting:planner">Craft planner</button>`);
  const raw=L.find(r=>r.extract>0); if(raw) return card(gameIcon("mining"),"Next up",`Decide what to do with your ${esc(raw.name)}`,`You have ${indQ(raw.extract)} SCU of raw ore. Check if refining it pays more than selling it now.`,`<button class="btn primary" data-indrefine="${esc(raw.name)}">Refine or sell?</button>`);
  const f=L.find(r=>r.find>0); if(f) return card(IND_SVG.find,"Next up",`Find ${indQ(f.find)} SCU of ${esc(f.name)}`,`You need it for ${esc(f.forWhat.filter(x=>x!==`Mine ${f.name}`).join(", ")||"your goal")}.`,`<button class="btn primary" data-indwhere="${esc(f.name)}">Where to mine</button>`);
  return ""; }
function indStartHtml(){ const c=(ic,t,s,b,go)=>`<section class="ogx-card ind-startc"><span class="ind-pic big">${ic}</span><h3>${t}</h3><p>${s}</p><button class="btn small" data-indgo="${go}">${b}</button></section>`;
  return `<div class="ind-start"><h2>What do you want to do?</h2><div>${c(gameIcon("mining"),"Mine","Check a rock against your ship before you fire.","Will it crack?","mining:crack")}
    ${c(gameIcon("salvageable"),"Salvage","See what a haul is worth and find wrecks near you.","Plan a run","salvage:run")}
    ${c(RF_SVG,"Refine","See if refining your ore pays more than selling it raw.","Refine or sell?","refinery:calc")}
    ${c(BP_SVG,"Craft","Pick a blueprint and see every material it takes.","Open blueprints","blueprints")}</div></div>`; }
function indOverviewPaint(){ const P=indPanel(), a=document.activeElement; if(S.tab!=="ind-overview") return;
  if(a&&P.contains(a)&&a.matches("input,select")&&P.querySelector("#ind-line")){ if(!a.closest("#ind-line")) indLinePaint(); return indHeadSync(); }   // you're typing: leave the form alone
  const L=indFlow(), quiet=!L.length&&!(S.ind.craft.queue||[]).length&&!(S.ip.ops?.ops||[]).some(o=>o.running), top=P.scrollTop;
  const card=(id,t,r)=>`<section class="ogx-card"><div class="ogx-ch"><h3>${t}</h3>${r?`<div class="ogx-ch-r">${r}</div>`:""}</div><div id="${id}"></div></section>`;
  P.innerHTML=`${indTop("ind-overview")}${quiet?indStartHtml():indNext(L)}
    <section class="ogx-card ind-linec" id="ind-line">${indLineHtml()}</section>
    <div class="ind-deck"><div>${card("ind-ov-crack","Will it crack?")}${card("ind-ov-craft","Craft queue",`<button class="btn small ghost" data-indgo="crafting:planner">Plan</button>`)}</div>
      <div>${card("ind-ov-best","Best mining right now",`<button class="btn small ghost" data-indgo="mining:best">See all</button>`)}</div>
      <div>${card("ind-ov-sales","Recent sales",`<button class="btn small ghost" data-indgo="earnings">Earnings</button>`)}${card("ind-ov-ops","Org ops",`<button class="btn small ghost" data-indtab="orgs">Org</button>`)}</div></div>`;
  P.scrollTop=top; indQuickPaint(); indBestPaint(); indQueuePaint(); indSalesPaint($("ind-ov-sales"),4); indOpsPaint(); }
// a rock's mass and resistance, answered right here; Mining has the rest
function indQuickPaint(){ const el=$("ind-ov-crack"); if(!el) return; const C=S.ind.crack, r=C.result, sh=(S.ind.ships||[]).find(s=>s.uid===C.uid)||indMainShip();
  if(!sh){ el.innerHTML=`<div class="ogx-empty">Add your mining ship to My Fleet and Quantum tests rocks against its lasers.</div><button class="btn small ghost" data-indtab="fleet" style="margin-top:8px">Open My Fleet</button>`; return; }
  C.uid=sh.uid; const [vt,vc]=r?.ok?IND_VERDICT[r.verdict]||["",""]:["",""];
  el.innerHTML=`<form class="ind-form" data-indquick="1"><div class="ind-two"><label class="obk-fl"><span>Mass (kg)</span><input class="field" data-indqk="mass" inputmode="decimal" value="${esc(C.mass)}" placeholder="e.g. 18400"></label>
      <label class="obk-fl"><span>Resistance %</span><input class="field" data-indqk="res" inputmode="decimal" value="${esc(C.res)}" placeholder="e.g. 32"></label></div>
      <div class="row ind-quick"><button class="btn small primary" type="submit" ${C.busy?"disabled":""}>${C.busy?"Checking…":"Check"}</button><span class="muted">${esc(sh.full)}</span></div></form>
    ${r?r.ok?`<div class="ind-verdict ${vc}"><div><b>${esc(vt)}</b><span>${r.throttle!=null&&vc==="ok"?`About ${Math.ceil(r.throttle)}% laser power.`:`${Math.round(r.ratio*100)}% of the power it takes.`}</span></div><button class="btn small ghost" data-indgo="mining:crack">Details</button></div>`:`<div class="ogx-empty">${esc(r.error||"Couldn't check it")}</div>`:""}`; }
function indBestPaint(){ const el=$("ind-ov-best"); if(!el) return; const r=S.ip.mining;
  if(!r){ el.innerHTML=qLoader("Weighing up prices and deposits…"); return; }
  const L=r.ok?r.rows.filter(x=>x.value).slice(0,5):[]; if(!L.length){ el.innerHTML=`<div class="ogx-empty">${esc(r.error||"No prices yet.")}</div>`; return; }
  el.innerHTML=L.map(x=>{ const p=x.best?.place, inR=S.live?.route?.includes(p);
    return `<div class="ind-row"><div><b>${indResA(x.name)}</b><small>${esc([x.best?.name||x.bodies?.[0],x.best?.chance?`up to ${x.best.chance<0.01?"<1":Math.round(x.best.chance*100)}% of a deposit`:""].filter(Boolean).join(" · "))}</small></div>
      <div class="row ind-best"><span><b>${Math.round(x.value).toLocaleString()}</b><small>aUEC/SCU</small></span>${p&&S.locMap[p]?`<button class="iconbtn ${inR?"added":""}" data-indroute="${esc(p)}" title="${inR?"In your route":indRouteTip(p,x.best)}">${inR?"✓":"+"}</button>`:""}</div></div>`; }).join(""); }
function indQueuePaint(){ const el=$("ind-ov-craft"); if(!el) return; const q=S.ind.craft.queue||[], c=S.ind.craft.check;
  el.innerHTML=q.length?q.slice(0,4).map(x=>`<div class="ind-row"><div><b>${esc(x.name)}</b></div><span>× ${x.qty}</span></div>`).join("")+(c?.ok&&c.rows.length?`<div class="ind-qnote ${c.ready?"ok":""}">${c.ready?"You have everything":`${plural(c.missing_n,"material")} missing`}</div>`:"")
    :`<div class="ogx-empty">Nothing queued. Pick a blueprint and add it to your queue.</div><button class="btn small ghost" data-indgo="blueprints" style="margin-top:8px">Open blueprints</button>`; }
function indSalesPaint(el,n){ if(!el) return; const st=S.ind.stats, L=(st?.recent||[]).slice(0,n);
  el.innerHTML=L.length?L.map(x=>`<div class="ind-row"><div class="row ind-sale"><span class="ind-pic">${gameIcon(x.kind==="mining"?"mining":"salvageable")}</span><div><b>+${Math.round(x.delta).toLocaleString()} aUEC</b><small>${x.kind==="mining"?"Ore":"Salvage"}${x.ship?` · ${esc(String(x.ship).replace(/^[A-Z]{3,4}_/,"").replace(/_/g," "))}`:""}</small></div></div><span class="muted">${agoTs(x.t)}</span></div>`).join("")
    :`<div class="ogx-empty">${st?.telemetry===false?"Turn on Game telemetry in Settings and Quantum counts your ore and salvage sales.":"No ore or salvage sales yet."}</div>`; }
function indOpsPaint(){ const el=$("ind-ov-ops"); if(!el) return; const L=S.ind.ovOps;
  if(!L){ el.innerHTML=`<div class="ogx-empty">Looking at your orgs' calendars…</div>`; return; }
  el.innerHTML=L.length?L.map(e=>`<button class="ind-row" data-indev="${esc(e.org.id)}|${esc(e.id)}|${e.starts}" title="Open it on ${esc(e.org.name)}'s calendar"><div><b>${esc(e.title)}</b><small>${esc(e.org.name)} · ${new Date(e.starts*1000).toLocaleString([], {weekday:"short",hour:"2-digit",minute:"2-digit"})}</small></div><span class="muted">${e.starts<Date.now()/1000?"On now":esc(e.kind||"")}</span></button>`).join("")
    :`<div class="ogx-empty">${S.ind.org.signedOut?"Sign in to your Quantum account to see your orgs' ops.":(S.ind.org.orgs||[]).length?"No mining or salvage ops coming up.":"You're not in an org yet."}</div>`; }

// =================================================================== a resource's window: click its name on any Industry page
// What it's worth (raw and refined), where it's found with a + for each place, what you have of it and the blueprints
// that use it. It opens over the page you're on; Esc or a click outside closes it.
const indResA=n=>`<button type="button" class="ind-resa" data-indres="${esc(n)}" title="See ${esc(n)}">${esc(n)}</button>`;
const indRouteTip=(p,b)=>{ const m=String(p).match(/^OM-\d \((.+)\)$/), to=m?m[1]:p;
  return b?.instead?`${esc(b.name)} isn't on the map. Add ${esc(to)} to your route, where it's found too`:`Add ${esc(to)} to your route`; };
function indResClose(){ S.ind.res=null; $("ind-res")?.remove(); }
async function indResOpen(name){ const R=S.ind.res={name,spots:null,all:false}, from=document.activeElement;
  let V=$("ind-res"); if(!V){ V=document.createElement("div"); V.id="ind-res"; V.className="up-back"; document.body.appendChild(V);
    V.onclick=e=>{ if(e.target===V||e.target.closest("[data-indresx]")){ indResClose(); if(from?.isConnected) from.focus(); return; }
      if(e.target.closest("[data-indresall]")){ S.ind.res.all=true; return indResPaint(); }
      const go=e.target.closest("[data-indresgo]"); if(go){ const r=S.ind.res, k=go.dataset.indresgo; indResClose();
        if(k==="map") return indWhereMap(r.spots.list); if(k==="mk") return mkOpen(r.name); if(k==="track"){ indFindOpen(r.name); return $("ind-line")?.scrollIntoView({block:"nearest",behavior:"smooth"}); }
        if(k.startsWith("bp:")) return bpOpenBlueprint(k.slice(3)); } }; }
  indResPaint(); V.querySelector(".up-x")?.focus();
  const p=indWhereFind(name).catch(()=>({error:"Couldn't look up where it's found."}));
  if(!grState("blueprints").data) glData("blueprints").then(()=>{ if(S.ind.res===R) indResPaint(); }).catch(()=>{});
  const r=await p; if(S.ind.res===R){ R.spots=r; indResPaint(); } }
function indResPaint(){ const V=$("ind-res"), R=S.ind.res; if(!V||!R) return; const k=resKey(R.name), x=(S.ip.mining?.rows||[]).find(y=>resKey(y.name)===k), h=indFlow().find(y=>y.key===k);
  const top=V.scrollTop, bps=(grState("blueprints").data?.items||[]).filter(b=>(b.ingredients||[]).some(i=>resKey(i.name)===k));
  const how=[...new Set((R.spots?.list||[]).flatMap(s=>s.methods||[]))], L=R.spots?.list||[], show=R.all?L:L.slice(0,8);
  const pr=(t,p)=>`<div class="ind-stat"><b>${p?Math.round(p.price).toLocaleString():"–"}</b><span>${t}</span><small>${p?esc(p.where||""):"No price yet"}</small></div>`;
  const have=h?[h.extract?`${indQ(h.extract)} SCU raw`:"",h.refine?`${indQ(h.refine)} SCU refining`:"",h.held?`${indQ(h.held)} SCU in your inventory`:"",h.find?`${indQ(h.find)} SCU still to find`:""].filter(Boolean):[];
  V.innerHTML=`<div class="up-card ind-rescard" role="dialog" aria-modal="true" aria-label="${esc(R.name)}"><button class="up-x" data-indresx="1" aria-label="Close">×</button>
    <h2>${esc(R.name)}</h2><div class="muted">${esc([how.join(", "),x?.systems?.join(", ")].filter(Boolean).join(" · ")||"Mined resource")}</div>
    <div class="ind-stats" style="margin-top:16px">${x?.value?`<div class="ind-stat"><b>${Math.round(x.value).toLocaleString()}</b><span>aUEC an SCU</span><small>${esc(x.how||"")}</small></div>`:""}${pr("Best price refined",x?.refined)}${pr("Best price raw",x?.raw)}</div>
    ${have.length?`<div class="ind-kv" style="margin-top:12px"><span>What you have</span><b>${esc(have.join(" · "))}</b></div>`:""}
    <div class="mk-h" style="margin-top:18px">Where to find it${R.spots?.near?` <span class="mk-note">nearest first</span>`:""}</div>
    ${!R.spots?qLoader("Looking up where it's found…"):!L.length?`<div class="ogx-empty">${esc(R.spots.error||"Quantum doesn't know where it's found yet.")}</div>`:`<div class="ind-list">${show.map(s=>{ const inR=s.place&&S.live?.route?.includes(s.place);
      return `<div class="ind-row"><div><b>${esc(s.name)}</b><small>${esc([s.system,(s.methods||[]).join(", "),s.chance?`up to ${s.chance<0.01?"<1":Math.round(s.chance*100)}% of a deposit`:"",s.quality?`quality ${s.quality[0]}–${s.quality[1]}`:"",s.dist!=null?`${fmtDist(s.dist)} away`:""].filter(Boolean).join(" · "))}</small></div>
        ${s.place?`<button type="button" class="iconbtn ${inR?"added":""}" data-indroute="${esc(s.place)}" title="${inR?"In your route":indRouteTip(s.place)}">${inR?"✓":"+"}</button>`:`<span class="muted" style="font-size:12px">Not on the map yet</span>`}</div>`; }).join("")}</div>
      ${L.length>show.length?`<button class="btn small ghost" data-indresall="1" style="margin-top:8px">Show all ${L.length} places</button>`:""}`}
    ${bps.length?`<div class="mk-h" style="margin-top:18px">Used in ${plural(bps.length,"blueprint")}</div><div class="ind-resbp">${bps.slice(0,8).map(b=>`<button type="button" class="btn small ghost" data-indresgo="bp:${esc(b.uuid||b.name)}">${esc(b.name)}</button>`).join("")}${bps.length>8?`<span class="muted">and ${(bps.length-8).toLocaleString()} more</span>`:""}</div>`:""}
    <div class="row ind-resf">${L.length?`<button class="btn small" data-indresgo="map">Show on the map</button>`:""}${S.tab==="ind-overview"?`<button class="btn small ghost" data-indresgo="track">Track it</button>`:""}<button class="btn small ghost" data-indresgo="mk">Open in Commodities</button></div></div>`;
  V.scrollTop=top; }
document.addEventListener("keydown",e=>{ if(e.key==="Escape"&&$("ind-res")){ e.stopPropagation(); indResClose(); } },true);

// =================================================================== clicks, on every Industry page
document.addEventListener("click",async e=>{ const T=s=>e.target.closest(s); let b;
  if((b=T("[data-indgo]"))){ e.preventDefault(); const [sec,sub]=b.dataset.indgo.split(":"); return indGo(sec,sub); }
  if((b=T("[data-indres]"))) return indResOpen(b.dataset.indres);
  if((b=T("[data-indwhere]"))) return indWhereOpen(b.dataset.indwhere);
  if((b=T("[data-indcollect]"))){ b.disabled=true; return rfCollect(b.dataset.indcollect); }
  if((b=T("[data-indroute]"))){ await rfRoute(b.dataset.indroute); indResPaint(); if(S.tab==="ind-overview") indBestPaint(); if(S.ind.flow.sell) indLinePaint(); return indSpotsPaint(); }
  if(T("[data-indneworder]")) return rfOpenForm(null);
  if((b=T("[data-indstage]"))){ const F=S.ind.flow; F.stage=F.stage===b.dataset.indstage?null:b.dataset.indstage||null; return indLinePaint(); }
  if(T("[data-indflowall]")){ S.ind.flow.all=true; return indLinePaint(); }
  if((b=T("[data-indsell]"))){ const F=S.ind.flow; F.sell=!!b.dataset.indsell; F.find=null; F.stage=null; indLinePaint(); if(F.sell){ $("ind-line")?.scrollIntoView({block:"nearest",behavior:"smooth"}); indSellLoad(); } return; }
  if((b=T("[data-indsellall]"))){ S.ind.flow["sall_"+b.dataset.indsellall]=true; return indLinePaint(); }
  if((b=T("[data-indsellpm]"))) return indSellPm(b.dataset.indsellpm);
  if((b=T("[data-indsold]"))) return indSold(b.dataset.indsold.split(","),+b.dataset.n);
  if((b=T("[data-indcraftstep]"))){ const on=!!b.dataset.indcraftstep; try{ on?localStorage.removeItem(IND_NOCRAFT):localStorage.setItem(IND_NOCRAFT,"1"); }catch(_){}
    toast(on?"The Craft step is back":"Craft step hidden. Bring it back with + Craft step"); return indOverviewPaint(); }
  if((b=T("[data-indfind]"))){ const v=b.dataset.indfind; if(v) S.ind.flow.sell=false; if(!v) S.ind.flow.find=null; else indFindOpen(v==="1"?"":v); indLinePaint();
    if(v==="1") $("ind-line")?.querySelector('[data-indfd="q"]')?.focus(); return; }
  if((b=T("[data-indore]"))) return indFindPick(b.dataset.indore);
  if((b=T("[data-indfk]"))){ S.ind.flow.find.kind=b.dataset.indfk; return indLinePaint(); }
  if((b=T("[data-induntrack]"))){ const r=await api().pgoal_delete(b.dataset.induntrack); if(!r?.ok) return toast(r?.error||"Couldn't remove it"); toast("Stopped tracking it"); return indRefresh(); }
  if((b=T("[data-indrun]"))){ const r=await api().ind_op_start(b.dataset.indrun,"",1); if(!r?.ok) return toast(r?.error||"Couldn't start it"); S.ip.ops=r; toast("Run started. Finish it once you've sold"); if(S.tab==="ind-profit") ipOpsPaint(); return indRefresh(); }
  if((b=T("[data-indrunend]"))){ const id=b.dataset.indrunend, r=await api().ind_op_finish(id); if(!r?.ok) return toast(r?.error||"Couldn't finish it"); S.ip.ops=r; const o=r.ops.find(x=>x.id===id); toast(o?`Finished: ${ipSigned(o.profit)} aUEC profit`:"Finished"); if(S.tab==="ind-profit") ipOpsPaint(); return indRefresh(); } });
document.addEventListener("input",e=>{ const f=e.target.closest?.("[data-indfd]"), F=S.ind.flow.find; if(f&&F){ F[f.dataset.indfd]=f.value; if(["q","where"].includes(f.dataset.indfd)&&$("ind-ores")) $("ind-ores").innerHTML=indFindListHtml(F); }
  const q=e.target.closest?.("[data-indqk]"); if(q) S.ind.crack[q.dataset.indqk]=q.value; });
document.addEventListener("submit",async e=>{ if(e.target.matches("[data-indquick]")){ e.preventDefault(); return indCrackRun(); }
  if(e.target.matches("[data-indfindgo]")){ e.preventDefault(); return indFindSave(); } });
document.addEventListener("keydown",e=>{ if(e.key!=="Enter"||!e.target.matches?.('[data-indfd="q"]')) return; e.preventDefault(); const x=indFindList(S.ind.flow.find)[0]; if(x) indFindPick(x.name); });
// the header, the sidebar and the Overview keep up while Industry is open
setInterval(()=>{ if(groupOf(S.tab)!=="crafting"||document.hidden) return; const n=(S.rf.orders||[]).filter(rfReady).length;
  if(n!==S.ind.readyN){ S.ind.readyN=n; indHeadSync(); if(S.tab!=="blueprints") indSide(S.tab); if(S.tab==="ind-overview") indOverviewPaint(); } },5000);
