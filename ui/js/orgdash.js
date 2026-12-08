// Quantum UI: Org › Dashboard. A layout of widgets you choose (⚙ Customise): any of the Overview's cards plus
// pieces of the other tabs (Members, Fleet, Bank & Stores, Calendar, Squads, Ranks). The layout is rows, each split
// into 1 to 4 columns (or 2:1, 1:2) you choose; drag cards between any of them, hide what you don't want. Widgets
// scale to the room they're given. Kept on this PC, one layout per org. The same engine runs
// the Fleet tab's Overview and the Bank & Stores Dashboard, each with widgets of its own (OGD_SCOPES).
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
  fleetstats:["Fleet Overview","Fleet",2,"fleet","Ships, available, online, in a fleet, loaned out"],
  myships:["Your ships","Fleet",1,"fleet","The ships you've put in the Org Fleet"],
  treasury:["Treasury","Bank & Stores",1,"bank","The bank balance, in and out this month"],
  goals:["Org goals","Bank & Stores",2,"bank","Active goals and how close they are"],
  wikelo:["Wikelo","Bank & Stores",2,"bank","One of Wikelo's orders the org (or you) is gathering for: each item and who holds it"],
  activity:["Bank activity","Bank & Stores",2,"bank","The latest deposits, spending and items"],
  contributors:["Top contributors","Bank & Stores",1,"bank","This month's biggest contributors"],
  stores:["Stores","Bank & Stores",1,"bank","What the org holds, most valuable first"],
  todo:["Needs Review","Bank & Stores",1,"bank","Bank requests waiting for you"],
  week:["This week","Calendar",2,"","Every event in the next 7 days, day by day"],
  squads:["Squads in the org","Squads",1,"squad","Every squad up right now"],
  ranks:["Ranks","Ranks",1,"","Your ranks and how many hold each"]};
// The layout: rows, top to bottom. Each row is split into columns (weights, as grid fractions) and each column holds a
// stack of widget ids. Customise sets a row's split, moves and deletes rows and adds new ones, so any grid you like
// (4 x 1, 2 x 2, 2 x 4…) is just rows of that split. Narrow windows fold rows to two columns, then one (orgdash CSS).
const OGD_SPLITS={"1":[1],"2":[1,1],"3":[1,1,1],"4":[1,1,1,1],"21":[2,1],"12":[1,2]};
const OGD_SPLIT_NAMES={"1":"Full width","2":"Two columns","3":"Three columns","4":"Four columns","21":"Wide + narrow","12":"Narrow + wide"};
const OGD_MAX_ROWS=12;
const OGD_DEFAULT={rows:[{cols:[1.35,1,.75],cells:[["online","fleets"],["nextop","coming"],["squad","about"]]}]};
// Each dashboard: its widgets, their groups (for Add widgets), its default layout, where it's kept, a line for Add
// widgets. fleet and bank come from orgfleet.js / orgbank.js (OFD_*, OBD_*), which load before this file.
const OGD_SCOPES={
  home:{W:OGD_W,groups:OGD_GROUPS,def:OGD_DEFAULT,key:"q-dash3-",add:"From every tab."},
  fleet:{W:OFD_W,groups:OFD_GROUPS,def:OFD_DEFAULT,key:"q-fldash-",add:"Everything about the org fleet."},
  bank:{W:OBD_W,groups:OBD_GROUPS,def:OBD_DEFAULT,key:"q-bkdash-",add:"Everything about the bank and stores."}};
function ogDashKey(oid,sc="home"){ return OGD_SCOPES[sc].key+oid; }
function ogDashClean(v,sc="home"){ const W=OGD_SCOPES[sc].W, seen=new Set(), ok=k=>W[k]&&!seen.has(k)&&seen.add(k);
  const rows=(Array.isArray(v?.rows)?v.rows:[]).slice(0,OGD_MAX_ROWS).map(r=>{
    let cols=(Array.isArray(r?.cols)?r.cols:[1]).map(Number).filter(n=>n>0&&n<10).slice(0,4); if(!cols.length) cols=[1];
    const cells=cols.map((_,i)=>(Array.isArray(r?.cells?.[i])?r.cells[i]:[]).filter(ok));
    return {cols,cells}; });
  return {rows}; }
// The layout before rows (a top band, three columns, a bottom band): carried over as three rows
function ogDashFromZones(v){ const z=k=>Array.isArray(v?.[k])?v[k]:[], rows=[];
  if(z("top").length) rows.push({cols:[1],cells:[z("top")]});
  rows.push({cols:[1.35,1,.75],cells:[z("c0"),z("c1"),z("c2")]});
  if(z("bottom").length) rows.push({cols:[1],cells:[z("bottom")]});
  return {rows}; }
function ogDashLayout(oid,sc="home"){ try{ const v=JSON.parse(localStorage.getItem(ogDashKey(oid,sc))||"null");
    if(v&&Array.isArray(v.rows)) return ogDashClean(v,sc);
    const old=sc==="home"?JSON.parse(localStorage.getItem("q-dash2-"+oid)||"null"):null;
    if(old&&typeof old==="object"&&!Array.isArray(old)) return ogDashClean(ogDashFromZones(old)); }catch(_){}
  return JSON.parse(JSON.stringify(OGD_SCOPES[sc].def)); }
function ogDashSave(oid,L,sc="home"){ try{ localStorage.setItem(ogDashKey(oid,sc),JSON.stringify(ogDashClean(L,sc))); }catch(_){} }
const ogDashAll=L=>L.rows.flatMap(r=>r.cells.flat());
// Which preset a row's split is (the old three columns count as "3")
function ogDashSplitOf(cols){ for(const [k,v] of Object.entries(OGD_SPLITS)) if(v.length===cols.length&&(v.every((x,i)=>x===cols[i])||(cols.length===3&&k==="3"))) return k;
  return cols.length===2?(cols[0]>cols[1]?"21":cols[0]<cols[1]?"12":"2"):String(Math.min(4,cols.length)); }
const OGD_SPLIT_IC={"1":[[0,1]],"2":[[0,.5],[.5,1]],"3":[[0,.333],[.333,.667],[.667,1]],"4":[[0,.25],[.25,.5],[.5,.75],[.75,1]],"21":[[0,.667],[.667,1]],"12":[[0,.333],[.333,1]]};
const ogDashSplitIcon=k=>`<svg viewBox="0 0 26 14" width="26" height="14" aria-hidden="true">${OGD_SPLIT_IC[k].map(([a,b])=>`<rect x="${(a*26+1).toFixed(1)}" y="1" width="${((b-a)*26-2).toFixed(1)}" height="12" rx="2"/>`).join("")}</svg>`;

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
      return card(`<div class="ofl-tiles">${tile(fl.ships.length,"Ships")}${tile(ready,"Available","g")}${tile(online,"Online now")}${tile(fl.ships.filter(s=>s.group).length,"In a fleet")}${tile(lent,"Loaned Out")}</div>`,go("fleet","Fleet"),"fleet"); }
    case "myships":{ const mine=fl.ships.filter(s=>oflOwn(fl,s));
      return card(mine.length?`<div class="ofl-strip">${mine.map(s=>oflTile(fl,s)).join("")}</div>`:wait("You haven't put any ships in the Org Fleet yet."),go("fleet","Fleet"),"fleet"); }
    case "treasury": return card(`<div class="obk-bal">${Math.round(bk.balance||0).toLocaleString()} <small>aUEC</small></div>
        <div class="obk-meta"><span><b class="in">+${obkFmtN(bk.month_in)}</b> in this month</span><span><b class="out">−${obkFmtN(bk.month_out)}</b> out</span>${bk.treasurer?`<span>Held by <b>${esc(obkName(bk,bk.treasurer))}</b></span>`:""}</div>${obkSpark(bk.series)}`,go("bank","Bank"),"bank");
    case "goals":{ const G=(bk.goals||[]).filter(g=>g.status==="active"&&g.kind!=="wikelo");
      return card(G.length?`<div class="obk-gstrip">${G.slice(0,6).map(g=>obkGoalMini(bk,g)).join("")}</div>`:wait("No active goals."),go("bank","All goals"),"bank"); }
    case "wikelo": return typeof wkWidgetHtml==="function"?wkWidgetHtml(bk,d.org.id):card(wait("—"));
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
    case "ranks":{ const M=d.members||[], of=r=>M.filter(m=>m.rank===r.id), most=Math.max(1,...(d.ranks||[]).map(r=>of(r).length));
      return card(`<div class="ogd-ranks">${(d.ranks||[]).map(r=>{ const ms=of(r), tier=ogxRankTier(d,r,false);
        return `<div class="ogd-rank ${tier}" data-ogtab="ranks" role="button" tabindex="0" title="Open Ranks">${ogxRankEmblem(d,r,24)}
          <div class="who"><b>${esc(r.name)}</b><small>${r.requirements?esc(r.requirements.slice(0,80)):plural(ms.length,"member")}</small><div class="ogd-rbar"><i style="width:${ms.length/most*100}%"></i></div></div>
          <div class="ogd-rppl">${ms.slice(0,3).map(m=>soAv(m)).join("")}${ms.length>3?`<span class="more">+${ms.length-3}</span>`:""}</div><span class="ogx-pill">${ms.length}</span></div>`; }).join("")}</div>`,go("ranks","Ranks"),"ranks"); }
  }
  return card(wait("—")); }

function ogDashHtml(d,up){ const oid=d.org.id, parts=ogxOverviewParts(d,up);
  ogDashNeeds(d,ogDashAll(ogDashLayout(oid)));
  return ogDashBoard("home",oid,k=>ogDashWidget(k,d,up,parts)); }

// A dashboard: the ⚙ Customise bar, Add widgets, then its rows. draw(id) gives a widget's card; "" means nothing to
// show right now (Waiting for you, when nothing is), and it still shows while you customise so it can be moved.
function ogDashBoard(sc,oid,draw){ const C=OGD_SCOPES[sc], W=C.W, L=ogDashLayout(oid,sc), ed=S.og.dashEdit===sc, shown=new Set(ogDashAll(L));
  const bar=`<div class="ogd-bar" data-ogdsc="${sc}">${ed?`<span class="ogd-hint">Drag any of the widgets / cards into placement spots. Different row layouts can be modified to your preferred layout.</span>
      <button class="btn small ghost" data-ogdundo="1" ${ogDashHist().undo.length?"":"disabled"} title="Undo (Ctrl+Z)">↶ Undo</button><button class="btn small ghost" data-ogdredo="1" ${ogDashHist().redo.length?"":"disabled"} title="Redo (Ctrl+Y)">↷ Redo</button>
      <button class="btn small ${S.og.dashAdd?"primary":""}" data-ogdadd="1">＋ Add widgets</button><button class="btn small ghost" data-ogdreset="1">Reset to default</button><button class="btn small primary" data-ogdedit="0">Done</button>`
    :`<button class="btn small ghost ogd-gear" data-ogdedit="1" title="Customise this dashboard: choose what shows and lay it out">⚙ Customise</button>`}</div>`;
  const add=ed&&S.og.dashAdd?`<div class="ogx-card ogd-add"><div class="ogx-ch"><h3>Add widgets</h3><span class="muted" style="font-size:12px">${C.add} They go into the first spot of the top row; drag them where you like. Only you see your layout.</span></div>
      <div class="ogd-addg">${C.groups.map(g=>{ const G=Object.entries(W).filter(([,w])=>w[1]===g); return G.length?`<div><div class="ogx-k">${g}</div>${G.map(([k,w])=>`<div class="ogd-addr ${shown.has(k)?"on":""}"><div><b>${w[0]}</b><small>${w[4]}</small></div>
        ${shown.has(k)?`<button class="btn small ghost" data-ogdrm="${k}">Remove</button>`:`<button class="btn small" data-ogdput="${k}">＋ Add</button>`}</div>`).join("")}</div>`:""; }).join("")}</div></div>`:"";
  const cell=k=>{ let body=draw(k);
    if(!body&&ed) body=`<div class="ogx-card"><div class="ogx-ch"><h3>${W[k][0]}</h3></div><div class="ogx-empty">Nothing to show right now. It appears here when there is.</div></div>`;
    return body?`<div class="ogd-cell ${ed?"edit":""}" data-ogdk="${k}">${ed?`<div class="ogd-tools" draggable="true" title="Drag to move"><span class="ogd-grip">⠿</span><b>${W[k][0]}</b><button type="button" class="ogd-x" data-ogdhide="${k}" title="Hide">×</button></div>`:""}${body}</div>`:""; };
  const zone=ids=>{ const c=ids.map(cell).join(""); return {has:!!c,html:`<div class="ogd-zone" data-ogdz="1">${c}${ed?`<div class="ogd-drop">Drop a card here</div>`:""}</div>`}; };
  const rowBar=(r,i)=>{ const cur=ogDashSplitOf(r.cols);
    return `<div class="ogd-rowbar"><b>Row ${i+1}</b><div class="ogd-splits" role="group" aria-label="Columns in row ${i+1}">${Object.keys(OGD_SPLITS).map(k=>
        `<button type="button" class="ogd-split ${k===cur?"on":""}" data-ogdsplit="${i}:${k}" title="${OGD_SPLIT_NAMES[k]}" aria-label="${OGD_SPLIT_NAMES[k]}" aria-pressed="${k===cur}">${ogDashSplitIcon(k)}</button>`).join("")}</div>
      <span class="spacer"></span><button type="button" class="btn small ghost" data-ogdmove="${i}:-1" ${i?"":"disabled"} title="Move this row up">↑</button><button type="button" class="btn small ghost" data-ogdmove="${i}:1" ${i<L.rows.length-1?"":"disabled"} title="Move this row down">↓</button>
      <button type="button" class="btn small ghost" data-ogddel="${i}" ${L.rows.length>1?"":"disabled"} title="Delete this row (its cards move to the row next to it)">Delete row</button></div>`; };
  const rows=L.rows.map((r,i)=>{ const Z=r.cells.map(zone); if(!ed&&!Z.some(z=>z.has)) return "";
    return `<section class="ogd-rowwrap">${ed?rowBar(r,i):""}<div class="ogd-grid n${r.cols.length}" style="grid-template-columns:${r.cols.map(w=>`minmax(0,${w}fr)`).join(" ")}">${Z.map(z=>z.html).join("")}</div></section>`; }).join("");
  const addRow=ed&&L.rows.length<OGD_MAX_ROWS?`<div class="ogd-addrow"><span>＋ Add a row:</span>${Object.keys(OGD_SPLITS).map(k=>`<button type="button" class="ogd-split" data-ogdaddrow="${k}" title="${OGD_SPLIT_NAMES[k]}" aria-label="Add a row: ${OGD_SPLIT_NAMES[k]}">${ogDashSplitIcon(k)}</button>`).join("")}</div>`:"";
  return bar+add+(shown.size||ed?`<div class="ogd-rows">${rows}${addRow}</div>`
    :`<div class="ogx-card"><div class="ogx-empty">This dashboard is empty. Press <b>⚙ Customise</b>, then <b>＋ Add widgets</b>.</div></div>`); }

// Widgets from other tabs need that tab's data: load it once in the background (then draw again)
function ogDashNeeds(d,ids){ const need=new Set(ids.map(k=>OGD_W[k][3])), oid=d.org.id;
  if(need.has("fleet")&&S.og.flOrg!==oid&&typeof oflLoad==="function") oflLoad(oid,true);
  if(need.has("bank")&&typeof obkLoad==="function"&&!S.og.dashBkBusy&&(S.og.bkOrg!==oid||!S.og.bk||Date.now()-(S.og.dashBkAt||0)>60000)){
    S.og.dashBkBusy=true; S.og.dashBkAt=Date.now();
    obkLoad(oid,true).finally(()=>{ S.og.dashBkBusy=false; if(S.tab==="orgs"&&S.og.tab==="overview"&&!S.og.dashEdit) ogRender(); }); } }

// Undo / Redo while you customise: every change keeps the layout before it (up to 50), for the dashboard on screen.
// It starts afresh each time you press ⚙ Customise.
S.og.dashHist={undo:[],redo:[]};
const ogDashHist=()=>S.og.dashHist||(S.og.dashHist={undo:[],redo:[]});
// Which dashboard is on screen: the org's (Overview tab), the Fleet tab's Overview, or the Bank & Stores Dashboard
function ogDashScope(){ if(!S.og.data?.member) return null; const t=S.og.tab;
  return t==="overview"?"home":t==="fleet"&&S.og.fv==="overview"?"fleet":t==="bank"&&S.og.bv==="dash"?"bank":null; }
function ogDashWire(P,ctx){ const sc=ctx?.sc||ogDashScope(), RR=ctx?.render||ogRender; if(S.og.dashEdit&&S.og.dashEdit!==sc){ S.og.dashEdit=false; S.og.dashAdd=false; }
  if(!sc||!P.querySelector(`.ogd-bar[data-ogdsc="${sc}"]`)) return; const oid=ctx?ctx.oid:S.og.data.org.id;
  const on=(sel,fn)=>{ for(const el of P.querySelectorAll(sel)) el.onclick=e=>{ e.stopPropagation(); fn(el,e); }; };
  const H=ogDashHist(), L=()=>ogDashLayout(oid,sc);
  const put=x=>{ const was=JSON.stringify(L()), now=JSON.stringify(ogDashClean(x,sc)); if(was!==now){ H.undo.push(was); if(H.undo.length>50) H.undo.shift(); H.redo=[]; }
    ogDashSave(oid,x,sc); RR(); };
  const step=(from,to,what)=>{ if(!from.length) return; to.push(JSON.stringify(L())); ogDashSave(oid,JSON.parse(from.pop()),sc); RR(); toast(what); };
  S.og.dashKeys=e=>{ if(S.og.dashEdit!==sc||!(e.ctrlKey||e.metaKey)||e.target.closest?.("input,textarea,select,[contenteditable]")) return; const k=e.key.toLowerCase();
    if(k==="z"&&!e.shiftKey){ e.preventDefault(); step(H.undo,H.redo,"Undone"); } else if(k==="y"||(k==="z"&&e.shiftKey)){ e.preventDefault(); step(H.redo,H.undo,"Redone"); } };
  const drop=(x,k)=>{ for(const r of x.rows) r.cells=r.cells.map(c=>c.filter(y=>y!==k)); return x; };
  const two=s=>s.split(":").map(Number);
  on("[data-ogdedit]",el=>{ S.og.dashEdit=el.dataset.ogdedit==="1"?sc:false; S.og.dashAdd=false; if(S.og.dashEdit){ H.undo=[]; H.redo=[]; } RR(); });
  on("[data-ogdundo]",()=>step(H.undo,H.redo,"Undone"));
  on("[data-ogdredo]",()=>step(H.redo,H.undo,"Redone"));
  on("[data-ogdadd]",()=>{ S.og.dashAdd=!S.og.dashAdd; RR(); });
  on("[data-ogdreset]",()=>{ H.undo.push(JSON.stringify(L())); H.redo=[]; try{ localStorage.removeItem(ogDashKey(oid,sc)); }catch(_){} RR(); toast("Dashboard reset: Undo brings yours back"); });
  on("[data-ogdput]",el=>{ const x=drop(L(),el.dataset.ogdput); if(!x.rows.length) x.rows.push({cols:[1],cells:[[]]});
    x.rows[0].cells[0].unshift(el.dataset.ogdput); put(x); });
  // Rows: a row's split (cards in columns that go away move to its last column), move, delete, add
  on("[data-ogdsplit]",el=>{ const [i]=two(el.dataset.ogdsplit), k=el.dataset.ogdsplit.split(":")[1], x=L(), r=x.rows[i]; if(!r||!OGD_SPLITS[k]) return;
    const cols=OGD_SPLITS[k], cells=cols.map((_,j)=>r.cells[j]||[]);
    for(let j=cols.length;j<r.cells.length;j++) cells[cols.length-1].push(...r.cells[j]);
    x.rows[i]={cols:[...cols],cells}; put(x); });
  on("[data-ogdmove]",el=>{ const [i,dir]=two(el.dataset.ogdmove), x=L(), j=i+dir; if(j<0||j>=x.rows.length) return;
    [x.rows[i],x.rows[j]]=[x.rows[j],x.rows[i]]; put(x); });
  on("[data-ogddel]",el=>{ const [i]=two(el.dataset.ogddel), x=L(); if(x.rows.length<2) return;
    const gone=x.rows.splice(i,1)[0], to=x.rows[Math.max(0,i-1)];
    to.cells[0].push(...gone.cells.flat()); put(x); toast(gone.cells.flat().length?"Row deleted: its cards moved to the row next to it":"Row deleted"); });
  on("[data-ogdaddrow]",el=>{ const k=el.dataset.ogdaddrow, x=L(); if(!OGD_SPLITS[k]||x.rows.length>=OGD_MAX_ROWS) return;
    x.rows.push({cols:[...OGD_SPLITS[k]],cells:OGD_SPLITS[k].map(()=>[])}); put(x); });
  on("[data-ogdrm]",el=>put(drop(L(),el.dataset.ogdrm)));
  on("[data-ogdhide]",el=>put(drop(L(),el.dataset.ogdhide)));
  if(typeof obkFillPics==="function"&&P.querySelector(".ogd-zone .obk-pic")) obkFillPics(P);
  if(S.og.dashEdit!==sc) return;
  // Drag by a card's bar. The card itself moves as you go (the others make room), into whichever zone the pointer
  // is over, before the first card whose middle is below the pointer; let go and that's the layout.
  let drag=null;
  // what the page shows now, as a layout: each row's split from the saved one, its cards from where they sit
  const save=()=>{ const cur=L(), rows=[...P.querySelectorAll(".ogd-rows .ogd-grid")];
    return {rows:rows.map((R,i)=>({cols:(cur.rows[i]||{cols:[1]}).cols,
      cells:[...R.querySelectorAll(":scope>.ogd-zone")].map(Z=>[...Z.querySelectorAll(":scope>.ogd-cell")].map(c=>c.dataset.ogdk))}))}; };
  for(const t of P.querySelectorAll(".ogd-tools[draggable]")){ const c=t.closest(".ogd-cell");
    t.ondragstart=e=>{ drag=c; e.dataTransfer.effectAllowed="move"; try{ e.dataTransfer.setData("text/plain",c.dataset.ogdk); e.dataTransfer.setDragImage(c,20,16); }catch(_){}
      requestAnimationFrame(()=>{ c.classList.add("drag"); P.querySelector(".ogd-rows")?.classList.add("ogd-dragging"); }); };
    t.ondragend=()=>{ if(!drag) return; c.classList.remove("drag"); drag=null; for(const z of P.querySelectorAll(".ogd-zone")) z.classList.remove("over"); put(save()); }; }
  for(const Z of P.querySelectorAll(".ogd-zone")){
    Z.ondragover=e=>{ if(!drag) return; e.preventDefault(); e.dataTransfer.dropEffect="move";
      for(const z of P.querySelectorAll(".ogd-zone")) z.classList.toggle("over",z===Z);
      const sibs=[...Z.querySelectorAll(":scope>.ogd-cell")].filter(c=>c!==drag);
      const before=sibs.find(c=>{ const r=c.getBoundingClientRect(); return e.clientY<r.top+r.height/2; }) || Z.querySelector(":scope>.ogd-drop");
      if(drag.nextSibling!==before||drag.parentElement!==Z) Z.insertBefore(drag,before); };
    Z.ondrop=e=>e.preventDefault(); } }

// Ctrl+Z / Ctrl+Y while customising a dashboard (the handler is the one for the dashboard on screen)
document.addEventListener("keydown",e=>{ if(S.og?.dashEdit&&typeof S.og.dashKeys==="function") S.og.dashKeys(e); });
