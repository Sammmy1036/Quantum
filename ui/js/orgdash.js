// Quantum UI: Org › Dashboard. A layout of widgets you choose (⚙ Customise): any of the Overview's cards plus
// pieces of the other tabs (Members, Fleet, Bank & Stores, Calendar, Squads, Ranks). Drag to move, pick a size
// (1, 2 or 3 columns wide), hide what you don't want. Kept on this PC, one layout per org.
// One of several classic scripts sharing one global scope; index.html loads it after orgbank.js.
"use strict";

S.og.dashEdit=false; S.og.dashAdd=false;
const OGD_GROUPS=["Overview","Members","Fleet","Bank & Stores","Calendar","Squads","Ranks"];
// id: [title, group, default size (1-3), what it needs loaded, a line about it]
const OGD_W={
  online:["Online now","Overview",2,"","Who's online, with their ship"],
  nextop:["Next operation","Overview",1,"","The next event, who's going, seats and pay"],
  squad:["Your squad","Squads",1,"squad","Your squad mates' live stats"],
  fleets:["Fleets","Fleet",2,"fleet","Each fleet, its ships and how many are ready"],
  coming:["Coming up","Calendar",1,"","The next few events"],
  about:["About","Overview",1,"","Your org's About page"],
  roster:["Members","Members",1,"","Everyone, online first, with their rank"],
  requests:["Join requests","Members",1,"","People asking to join (for ranks that can add members)"],
  fleetstats:["Fleet at a glance","Fleet",2,"fleet","Ships, ready, online, in a fleet, lent out"],
  myships:["Your ships","Fleet",1,"fleet","The ships you've put in the Org Fleet"],
  treasury:["Treasury","Bank & Stores",1,"bank","The bank balance, in and out this month"],
  goals:["Org goals","Bank & Stores",2,"bank","Active goals and how close they are"],
  activity:["Bank activity","Bank & Stores",2,"bank","The latest deposits, spending and items"],
  contributors:["Top contributors","Bank & Stores",1,"bank","This month's biggest contributors"],
  stores:["Stores","Bank & Stores",1,"bank","What the org holds, most valuable first"],
  todo:["Needs Review","Bank & Stores",1,"bank","Bank requests waiting for you"],
  week:["This week","Calendar",2,"","Every event in the next 7 days, day by day"],
  squads:["Squads in the org","Squads",1,"squad","Every squad up right now"],
  ranks:["Ranks","Ranks",1,"","Your ranks and how many hold each"]};
// The layout: three columns as the Overview always had them, plus a full-width band above and below. Each zone is a
// list of widget ids; drag a card into any zone, at any place in it.
const OGD_ZONES=["top","c0","c1","c2","bottom"];
const OGD_DEFAULT={top:[],c0:["online","fleets"],c1:["nextop","coming"],c2:["squad","about"],bottom:[]};
function ogDashKey(oid){ return "q-dash2-"+oid; }
function ogDashLayout(oid){ try{ const v=JSON.parse(localStorage.getItem(ogDashKey(oid))||"null");
    if(v&&typeof v==="object"&&!Array.isArray(v)){ const seen=new Set(), out={};
      for(const z of OGD_ZONES) out[z]=(Array.isArray(v[z])?v[z]:[]).filter(k=>OGD_W[k]&&!seen.has(k)&&seen.add(k));
      return out; } }catch(_){}
  return JSON.parse(JSON.stringify(OGD_DEFAULT)); }
function ogDashSave(oid,L){ try{ localStorage.setItem(ogDashKey(oid),JSON.stringify(L)); }catch(_){} }
const ogDashAll=L=>OGD_ZONES.flatMap(z=>L[z]);

// Each widget: its card. Pieces of the Overview come from ogxOverviewParts (orgdeck.js); the rest are drawn here
// from what the other tabs load (the fleet, the bank, squads), which the Dashboard loads too when it shows them.
function ogDashWidget(id,d,up,parts){ const t=OGD_W[id][0], card=(body,link,tab)=>`<div class="ogx-card"><div class="ogx-ch"><h3 ${tab?`class="ogx-hlink" data-ogtab="${tab}"`:""}>${t}</h3>${link||""}</div>${body}</div>`;
  const go=(tab,l)=>`<a class="ogx-link" data-ogtab="${tab}">${l} →</a>`;
  if(parts[id]) return parts[id];
  const fl=S.og.fl&&!S.og.fl.error&&S.og.flOrg===d.org.id?S.og.fl:null, bk=S.og.bk&&S.og.bkOrg===d.org.id?S.og.bk:null;
  const wait=w=>`<div class="ogx-empty">${w}</div>`;
  if(OGD_W[id][3]==="fleet"&&!fl) return card(wait(S.og.fl?.error?esc(S.og.fl.error):"Loading the fleet…"),go("fleet","Fleet"),"fleet");
  if(OGD_W[id][3]==="bank"&&(!bk||bk.error)) return card(wait(bk?.error?esc(bk.error):"Loading the bank…"),go("bank","Bank"),"bank");
  switch(id){
    case "roster":{ const L=[...(d.members||[])].map(m=>({m,st:ogxStatus(m)})).sort((a,b)=>(b.st.playing-a.st.playing)||(b.st.on-a.st.on)||a.m.name.localeCompare(b.m.name));
      return card(`<div class="ogd-list">${L.slice(0,12).map(({m,st})=>{ const rk=(d.ranks||[]).find(r=>r.id===m.rank);
        return `<div class="ogd-row">${soAvDot({...m,online:st.on,playing:st.playing})}<div class="who"><b class="up-name" data-upid="${esc(m.id)}">${esc(m.name)}</b><small>${rk?`${ogRankIcon(rk,12)} ${esc(rk.name)} · `:""}${esc(st.txt||"")}</small></div></div>`; }).join("")}</div>
        ${L.length>12?`<a class="ogx-more" data-ogtab="members">+ ${L.length-12} more</a>`:""}`,go("members",`${(d.members||[]).length} members`),"members"); }
    case "requests":{ const R=(d.pending||[]).filter(p=>p.kind==="request"&&p.who);
      return card(R.length?`<div class="ogd-list">${R.map(p=>`<div class="ogd-row">${soAvDot(p.who)}<div class="who"><b>${esc(p.who.name)}</b><small>${p.message?esc(p.message.slice(0,90)):"Asked to join"}</small></div></div>`).join("")}</div>`
        :wait(new Set(d.perms).has("members")?"Nobody's waiting to join.":"Only ranks that can add members see join requests."),go("members","Members"),"members"); }
    case "fleetstats":{ const lent=(fl.loans||[]).filter(l=>!l.returned).length, ready=fl.ships.filter(s=>s.status==="ready"&&!s.loan).length, online=Object.keys(S.og.live||fl.live||{}).length;
      const tile=(n,l,c)=>`<div class="ofl-tile"><b class="${c||""}">${n}</b><span>${l}</span></div>`;
      return card(`<div class="ofl-tiles">${tile(fl.ships.length,"Ships")}${tile(ready,"Ready now","g")}${tile(online,"Online now")}${tile(fl.ships.filter(s=>s.group).length,"In a fleet")}${tile(lent,"Lent out")}</div>`,go("fleet","Fleet"),"fleet"); }
    case "myships":{ const mine=fl.ships.filter(s=>oflOwn(fl,s));
      return card(mine.length?`<div class="ofl-strip">${mine.map(s=>oflTile(fl,s)).join("")}</div>`:wait("You haven't put any ships in the Org Fleet yet."),go("fleet","Fleet"),"fleet"); }
    case "treasury": return card(`<div class="obk-bal">${Math.round(bk.balance||0).toLocaleString()} <small>aUEC</small></div>
        <div class="obk-meta"><span><b class="in">+${obkFmtN(bk.month_in)}</b> in this month</span><span><b class="out">−${obkFmtN(bk.month_out)}</b> out</span>${bk.treasurer?`<span>Held by <b>${esc(obkName(bk,bk.treasurer))}</b></span>`:""}</div>${obkSpark(bk.series)}`,go("bank","Bank"),"bank");
    case "goals":{ const G=(bk.goals||[]).filter(g=>g.status==="active");
      return card(G.length?`<div class="obk-gstrip">${G.slice(0,6).map(g=>obkGoalMini(bk,g)).join("")}</div>`:wait("No active goals."),go("bank","All goals"),"bank"); }
    case "activity": return card((bk.entries||[]).length?bk.entries.slice(0,6).map(e=>obkEntryRow(bk,e,false)).join(""):wait("Nothing yet."),go("bank","Full history"),"bank");
    case "contributors":{ const tops=[...(bk.contrib||[])].map(c=>({...c,month:(c.auec_month||0)+(c.items_value_month||0)})).filter(c=>c.month>0).sort((a,b)=>b.month-a.month).slice(0,6), mx=Math.max(1,...tops.map(c=>c.month));
      return card(tops.length?tops.map(c=>`<div class="obk-top"><div class="row"><b>${esc(obkName(bk,c.who))}</b><span>${obkFmtN(c.month)}</span></div><div class="obk-meter"><i style="width:${Math.max(3,Math.round(c.month/mx*100))}%"></i></div></div>`).join(""):wait("No contributions this month yet."),go("bank","Bank"),"bank"); }
    case "stores":{ const I=[...(bk.items||[])].sort((a,b)=>(b.value_each||0)*b.qty-(a.value_each||0)*a.qty).slice(0,8);
      return card(I.length?`<div class="ogd-list">${I.map(i=>`<div class="ogd-row">${obkPic(i.pic,"obk-pic")}<div class="who"><b>${esc(i.name)}</b><small>${obkQty(i.qty,i.unit)}${i.location?` · ${esc(i.location)}`:""}</small></div>${i.value_each?`<span class="ogd-v">${obkFmtN(i.value_each*i.qty)}</span>`:""}</div>`).join("")}</div>`:wait("The stores are empty."),go("bank",`${(bk.items||[]).length} items`),"bank"); }
    case "todo":{ const T=bk.todo_entries||[];
      return card(T.length?`<div class="obk-num">${T.length}</div><div class="obk-meta">${obkTodoSummary(T)}</div><button class="btn small primary" data-ogtab="bank" style="margin-top:10px">Review in the bank</button>`:wait("Nothing waiting for you."),"","bank"); }
    case "week":{ const now=Date.now()/1000, end=now+7*86400, E=(up||[]).filter(e=>e.starts<end), days={};
      for(const e of E){ const k=new Date(e.starts*1000).toDateString(); (days[k]=days[k]||[]).push(e); }
      return card(E.length?Object.entries(days).map(([k,L])=>`<div class="ogd-day"><div class="ogx-k">${new Date(k).toLocaleDateString([],{weekday:"long",day:"numeric",month:"short"})}</div>${L.map(e=>`<div class="ogx-ev" data-ogxev="${e.id}"><div class="ogx-evd">${new Date(e.starts*1000).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})}</div><div><b>${esc(e.title)}</b><small>${esc(e.kind||"Other")} · ${e.going.length} going${e.location?` · ◆ ${esc(e.location)}`:""}</small></div></div>`).join("")}</div>`).join("")
        :wait("Nothing in the next 7 days."),go("calendar","Calendar"),"calendar"); }
    case "squads":{ const L=(S.og.sq?.squads||[]).filter(x=>x.org?.id===d.org.id), mine=S.og.sq?.squad;
      return card((mine&&mine.org?.id===d.org.id?`<div class="ogd-row"><span class="og-logo sm ogx-sqic">★</span><div class="who"><b>${esc(mine.name)}</b><small>Yours · ${mine.people.length} in it</small></div></div>`:"")
        +(L.length?L.map(x=>`<div class="ogd-row"><span class="og-logo sm ogx-sqic">◈</span><div class="who"><b>${esc(x.name)}</b><small>Led by ${esc(x.lead?.name||"?")}</small></div><span class="ogx-pill">${x.n}</span></div>`).join(""):(mine?"":wait("No squads up right now."))),go("squads","Squads"),"squads"); }
    case "ranks":{ const n=r=>(d.members||[]).filter(m=>m.rank===r.id).length;
      return card(`<div class="ogd-list">${(d.ranks||[]).map(r=>`<div class="ogd-row">${ogRankIcon(r,22)}<div class="who"><b>${esc(r.name)}</b>${r.requirements?`<small>${esc(r.requirements.slice(0,80))}</small>`:""}</div><span class="ogx-pill">${n(r)}</span></div>`).join("")}</div>`,go("ranks","Ranks"),"ranks"); }
  }
  return card(wait("—")); }

function ogDashHtml(d,up){ const oid=d.org.id, L=ogDashLayout(oid), parts=ogxOverviewParts(d,up), ed=S.og.dashEdit, shown=new Set(ogDashAll(L));
  ogDashNeeds(d,ogDashAll(L));
  const bar=`<div class="ogd-bar">${ed?`<span class="ogd-hint">Drag a card by its bar into any column, or the full-width bands above and below · × hides it</span>
      <button class="btn small ${S.og.dashAdd?"primary":""}" data-ogdadd="1">＋ Add widgets</button><button class="btn small ghost" data-ogdreset="1">Reset to default</button><button class="btn small primary" data-ogdedit="0">Done</button>`
    :`<button class="btn small ghost ogd-gear" data-ogdedit="1" title="Customise your dashboard: choose what shows and lay it out">⚙ Customise</button>`}</div>`;
  const add=ed&&S.og.dashAdd?`<div class="ogx-card ogd-add"><div class="ogx-ch"><h3>Add widgets</h3><span class="muted" style="font-size:12px">From every tab. They go to the top band; drag them where you like. Only you see your layout.</span></div>
      <div class="ogd-addg">${OGD_GROUPS.map(g=>{ const W=Object.entries(OGD_W).filter(([,w])=>w[1]===g); return W.length?`<div><div class="ogx-k">${g}</div>${W.map(([k,w])=>`<div class="ogd-addr ${shown.has(k)?"on":""}"><div><b>${w[0]}</b><small>${w[4]}</small></div>
        ${shown.has(k)?`<button class="btn small ghost" data-ogdrm="${k}">Remove</button>`:`<button class="btn small" data-ogdput="${k}">＋ Add</button>`}</div>`).join("")}</div>`:""; }).join("")}</div></div>`:"";
  const cell=k=>`<div class="ogd-cell ${ed?"edit":""}" data-ogdk="${k}">${ed?`<div class="ogd-tools" draggable="true" title="Drag to move"><span class="ogd-grip">⠿</span><b>${OGD_W[k][0]}</b><button type="button" class="ogd-x" data-ogdhide="${k}" title="Hide">×</button></div>`:""}${ogDashWidget(k,d,up,parts)}</div>`;
  const zone=(z,cls)=>(L[z].length||ed)?`<div class="ogd-zone ${cls}" data-ogdz="${z}">${L[z].map(cell).join("")}${ed?`<div class="ogd-drop">${z==="top"||z==="bottom"?"Full-width band: drop a card here":"Drop a card here"}</div>`:""}</div>`:"";
  return bar+add+(shown.size||ed?`${zone("top","band")}<div class="ogd-cols">${zone("c0","col")}${zone("c1","col")}${zone("c2","col ogd-side")}</div>${zone("bottom","band")}`
    :`<div class="ogx-card"><div class="ogx-empty">Your dashboard is empty. Press <b>⚙ Customise</b>, then <b>＋ Add widgets</b>.</div></div>`); }

// Widgets from other tabs need that tab's data: load it once in the background (then draw again)
function ogDashNeeds(d,ids){ const need=new Set(ids.map(k=>OGD_W[k][3])), oid=d.org.id;
  if(need.has("fleet")&&S.og.flOrg!==oid&&typeof oflLoad==="function") oflLoad(oid,true);
  if(need.has("bank")&&typeof obkLoad==="function"&&!S.og.dashBkBusy&&(S.og.bkOrg!==oid||!S.og.bk||Date.now()-(S.og.dashBkAt||0)>60000)){
    S.og.dashBkBusy=true; S.og.dashBkAt=Date.now();
    obkLoad(oid,true).finally(()=>{ S.og.dashBkBusy=false; if(S.tab==="orgs"&&S.og.tab==="overview"&&!S.og.dashEdit) ogRender(); }); } }

function ogDashWire(P){ if(S.og.tab!=="overview"||!S.og.data?.member) return; const oid=S.og.data.org.id;
  const on=(sel,fn)=>{ for(const el of P.querySelectorAll(sel)) el.onclick=e=>{ e.stopPropagation(); fn(el,e); }; };
  const L=()=>ogDashLayout(oid), put=x=>{ ogDashSave(oid,x); ogRender(); };
  const drop=(x,k)=>{ for(const z of OGD_ZONES) x[z]=x[z].filter(y=>y!==k); return x; };
  on("[data-ogdedit]",el=>{ S.og.dashEdit=el.dataset.ogdedit==="1"; S.og.dashAdd=false; ogRender(); });
  on("[data-ogdadd]",()=>{ S.og.dashAdd=!S.og.dashAdd; ogRender(); });
  on("[data-ogdreset]",()=>{ try{ localStorage.removeItem(ogDashKey(oid)); }catch(_){} ogRender(); toast("Dashboard reset"); });
  on("[data-ogdput]",el=>{ const x=drop(L(),el.dataset.ogdput); x.top.push(el.dataset.ogdput); put(x); });
  on("[data-ogdrm]",el=>put(drop(L(),el.dataset.ogdrm)));
  on("[data-ogdhide]",el=>put(drop(L(),el.dataset.ogdhide)));
  if(typeof obkFillPics==="function"&&P.querySelector(".ogd-zone .obk-pic")) obkFillPics(P);
  if(!S.og.dashEdit) return;
  // Drag by a card's bar. The card itself moves as you go (the others make room), into whichever zone the pointer
  // is over, before the first card whose middle is below the pointer; let go and that's the layout.
  let drag=null;
  const save=()=>{ const x={}; for(const z of OGD_ZONES){ const Z=P.querySelector(`[data-ogdz="${z}"]`); x[z]=Z?[...Z.querySelectorAll(":scope>.ogd-cell")].map(c=>c.dataset.ogdk):[]; } return x; };
  for(const t of P.querySelectorAll(".ogd-tools[draggable]")){ const c=t.closest(".ogd-cell");
    t.ondragstart=e=>{ drag=c; e.dataTransfer.effectAllowed="move"; try{ e.dataTransfer.setData("text/plain",c.dataset.ogdk); e.dataTransfer.setDragImage(c,20,16); }catch(_){}
      requestAnimationFrame(()=>{ c.classList.add("drag"); P.querySelector(".ogd-cols")?.parentElement?.classList.add("ogd-dragging"); }); };
    t.ondragend=()=>{ if(!drag) return; c.classList.remove("drag"); drag=null; for(const z of P.querySelectorAll(".ogd-zone")) z.classList.remove("over"); put(save()); }; }
  for(const Z of P.querySelectorAll(".ogd-zone")){
    Z.ondragover=e=>{ if(!drag) return; e.preventDefault(); e.dataTransfer.dropEffect="move";
      for(const z of P.querySelectorAll(".ogd-zone")) z.classList.toggle("over",z===Z);
      const sibs=[...Z.querySelectorAll(":scope>.ogd-cell")].filter(c=>c!==drag);
      const before=sibs.find(c=>{ const r=c.getBoundingClientRect(); return e.clientY<r.top+r.height/2; }) || Z.querySelector(":scope>.ogd-drop");
      if(drag.nextSibling!==before||drag.parentElement!==Z) Z.insertBefore(drag,before); };
    Z.ondrop=e=>e.preventDefault(); } }
