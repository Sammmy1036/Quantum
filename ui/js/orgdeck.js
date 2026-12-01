// Quantum UI: the Org page's look (hero, tabs, Overview, Members placards) and Squads (server: orgsquad.py).
// One of several classic scripts sharing one global scope; index.html loads it after orgs.js and orgfleet.js.
"use strict";
// Every org page fills the width it's given. Members show as placards with their ship's photo behind them (their main
// ship, or the one they're flying now); who's online in what and where refreshes every 3 seconds while a page is open.
S.og.live=null; S.og.liveAt=0; S.og.sq=null; S.og.mq=""; S.og.mshow="all"; S.og.mrank=""; S.og.sqInvQ="";

// ---- ship photos: the registered ship's, else the Vehicles page's for that model (name or full name)
function ogxVehPhoto(name){ if(!name) return null; const n=String(name).toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
  const L=S.veh||[]; let v=L.find(x=>(x.full||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim()===n||(x.name||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim()===n);
  if(!v) v=L.find(x=>{ const f=(x.full||x.name||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim(); return f&&(f.endsWith(" "+n)||n.endsWith(" "+f)); });
  return v?.photo||null; }
const ogxBg=url=>url?`<div class="ogx-ph" style="background-image:url('${esc(url)}')"></div>`:`<div class="ogx-ph none"></div>`;
// the ship a member's placard shows: the one they're flying now (live), else their main ship, else their first registered one
function ogxMemberShip(pid){ const fl=S.og.fl&&!S.og.fl.error?S.og.fl:null, v=(S.og.live||{})[pid];
  const mine=fl?fl.ships.filter(s=>s.owner===pid):[], main=mine.find(s=>s.main)||null;
  if(v?.ship){ const reg=mine.find(s=>s.name.toLowerCase()===v.ship.toLowerCase()||(s.full||"").toLowerCase()===v.ship.toLowerCase());
    return {live:true,name:reg?.nickname||v.ship,model:reg?.nickname?(reg.name||v.ship):null,photo:reg?.photo||ogxVehPhoto(v.ship)||ogxVehPhoto(reg?.full),where:oflWhere(v),aboard:v.aboard}; }
  const s=main||mine[0]; if(!s) return null;
  return {live:false,name:s.nickname||s.name,model:s.nickname?s.name:null,photo:s.photo||ogxVehPhoto(s.full)||ogxVehPhoto(s.name),main:!!main,count:mine.length}; }
const ogxCount=pid=>S.og.fl&&!S.og.fl.error?S.og.fl.ships.filter(s=>s.owner===pid).length:0;
function ogxStatus(m){ const v=(S.og.live||{})[m.id]; const on=v?true:m.online;
  return {on, playing:v?.playing??m.playing, status:v?.status||m.status, txt:v?(v.playing?"In Star Citizen":v.status==="away"?"Away":"Online"):soPresence(m)}; }

// ---- one member's placard
function ogxPlacard(d,m,opts={}){ const st=ogxStatus(m), sh=ogxMemberShip(m.id), rk=(d.ranks||[]).find(r=>r.id===m.rank);
  const n=ogxCount(m.id), me=m.id===d.me;
  return `<div class="ogx-plc ${st.on?"":"dim"} ${opts.big?"big":""}" data-ogxm="${esc(m.id)}">${ogxBg(sh?.photo)}
    <div class="ogx-plc-top"><span class="ogx-rk ${m.owner?"own":rk&&rk.position===0?"top":""}">${rk?ogRankIcon(rk,14):""}${esc(m.owner?"Owner":rk?.name||"Member")}</span>${sh?.live?`<span class="ogx-live">● LIVE</span>`:""}</div>
    <div class="ogx-plc-b"><div class="ogx-who">${soAvDot({...m,online:st.on,playing:st.playing,status:st.status})}<div><b class="up-name" data-upid="${esc(m.id)}">${esc(m.name)}</b><small>${esc(st.txt)}</small></div></div>
      <div class="ogx-ship"><span class="k">${sh?.live?(sh.aboard===false?"LAST IN":"FLYING"):sh?"MAIN SHIP":"SHIPS"}</span>
        ${sh?`<b>${esc(sh.name)}${sh.model?` <em>${esc(sh.model)}</em>`:""}</b>${sh.where?`<small>◆ ${esc(sh.where)}</small>`:""}`:`<b class="muted">${me?"No ships added yet":"No ships in the org fleet"}</b>`}</div>
      ${opts.big?`<div class="ogx-plc-f"><span>${n} ship${n===1?"":"s"} in org fleet</span><span>Joined ${new Date(m.joined*1000).toLocaleDateString([], {month:"short",year:"numeric"})}</span></div>`:""}
      ${opts.big?ogxPlacardActs(d,m):""}</div></div>`; }
function ogxPlacardActs(d,m){ const perms=new Set(d.perms), can=perms.has("members"), my=d.my_position, manage=can&&!m.owner&&m.id!==d.me&&(my<0||m.position>my);
  const mine=m.id===d.me, own=S.og.fl&&!S.og.fl.error?S.og.fl.ships.filter(s=>s.owner===d.me):[];
  const pick=mine&&own.length?`<select class="field ogx-sel" data-ogxmain="1" title="The ship behind your placard"><option value="">Main ship: none</option>${own.map(s=>`<option value="${s.id}" ${s.main?"selected":""}>Main ship: ${esc(s.nickname||s.name)}</option>`).join("")}</select>`
    :mine?`<button class="btn small" data-ogxfleet="1">Add your ships</button>`:"";
  const acts=[pick,manage?`<select class="field ogx-sel" data-ogsetrank="${m.id}">${d.ranks.filter(x=>my<0||x.position>my).map(x=>`<option value="${x.id}" ${x.id===m.rank?"selected":""}>${esc(x.name)}</option>`).join("")}</select>`:"",
    m.id!==d.me?`<button class="btn small ghost" data-ogchat="${m.id}">Message</button>`:"",
    manage?`<button class="btn small ghost" data-ogkick="${m.id}">${S.og.arm==="kick"+m.id?"Remove? Click again":"Remove"}</button>`:""].filter(Boolean);
  return acts.length?`<div class="ogx-acts">${acts.join("")}</div>`:""; }

// ---- the top of an org's page
// the Org Page tab (name, logo, description, verification, owner tools) is only for the owner and members whose rank may edit the org
const ogxPageEditor=d=>{ const p=new Set(d?.perms||[]); return p.has("owner")||p.has("org"); };
function ogxHero(d){ const o=d.org, now=Date.now()/1000, fl=S.og.fl&&!S.og.fl.error?S.og.fl:null, live=S.og.live||{};
  const online=d.member?(d.members||[]).filter(m=>ogxStatus(m).on).length:0, ready=fl?fl.ships.filter(s=>s.status==="ready"&&!s.loan).length:null;
  const squads=(S.og.sq?.squads||[]).filter(x=>x.org?.id===o.id).length+(S.og.sq?.squad?.org?.id===o.id?1:0);
  const stat=(n,t,c)=>`<div><b class="${c||""}">${n}</b><span>${t}</span></div>`;
  const upb=typeof upBackBtn==="function"?upBackBtn("orgs",true):"";
  return `<header class="ogx-hero">${o.banner?`<div class="ogx-hero-bg img" style="background-image:url('${esc(o.banner)}')"></div>`:`<div class="ogx-hero-bg"></div>`}
    <div class="ogx-hero-in">${upb?`<div style="margin-right:6px">${upb}</div>`:""}${ogLogo(o)}<div class="ogx-hero-t"><div class="ogx-hero-n"><h1>${esc(o.name)}</h1><span class="ogx-tag">${esc(o.tag)}</span>${ogVer(o)}</div>
      ${o.slogan?`<div class="ogx-slogan">${esc(o.slogan)}</div>`:""}
      ${d.member?`<div class="ogx-sub">Your rank: ${ogRankIcon((d.ranks||[]).find(r=>r.id===d.my_rank),14)} <b>${esc(o.my_rank||"")}</b>${new Set(d.perms||[]).has("owner")?" · Owner":""}</div>`:`<div class="ogx-sub">${o.recruiting?"Recruiting":"Invite only"}</div>`}</div>
      <div class="ogx-hero-stats">${stat(o.members,"Members")}${d.member?stat(online,"Online","g"):""}${fl?stat(fl.ships.length,"Ships")+stat(ready,"Ready","c"):""}${d.member&&S.og.sq?stat(squads,"Squads up"):""}
        ${o.verified&&o.rsi_url?`<button class="btn og-rsi-btn" data-ogurl="${esc(o.rsi_url)}" title="View ${esc(o.tag)} on RSI" aria-label="View ${esc(o.tag)} on RSI">${RSI_ICON}</button>`:""}
        ${d.member&&!ogxPageEditor(d)?`<button class="btn small ghost danger" data-ogleave="1">${S.og.arm==="leave"?"Leave? Click again":"Leave org"}</button>`:""}</div></div></header>`; }
function ogxTabs(d,t){ const reqs=(d.pending||[]).filter(p=>p.kind==="request").length, sqInv=(S.og.sq?.invites||[]).length;
  const tabs=[["overview","Overview"],["members","Members",reqs],["fleet","Fleet"],["squads","Squads",sqInv],["ranks","Ranks"],["calendar","Calendar"],...(ogxPageEditor(d)?[["settings","Org Page"]]:[])];
  const fm=S.og.flShare;
  return `<nav class="ogx-tabs">${tabs.map(([k,n,c])=>`<button data-ogtab="${k}" class="${t===k?"on":""}">${n}${c?`<i>${c}</i>`:""}</button>`).join("")}
    ${fm?`<label class="ogx-share" title="Your orgs' members see the ship you're in and where you are, while Star Citizen and Quantum run. Kept in the server's memory only, never saved."><input type="checkbox" data-oflshare ${fm.org_share!==false?"checked":""}><span class="ogx-sw"></span>Sharing my ship &amp; location</label>`:""}</nav>`; }

// ---- Overview: who's on and in what, the next operation, fleets, your squad
function ogxOverviewHtml(d,up){ const on=(d.members||[]).filter(m=>ogxStatus(m).on), playing=on.filter(m=>ogxStatus(m).playing).length;
  const fl=S.og.fl&&!S.og.fl.error?S.og.fl:null, nx=up[0];
  const onl=on.length?`<div class="ogx-plc-grid">${on.slice(0,9).map(m=>ogxPlacard(d,m)).join("")}</div>${on.length>9?`<a class="ogx-more" data-ogtab="members">+ ${on.length-9} more online</a>`:""}`
    :`<div class="ogx-empty">Nobody's online right now.</div>`;
  const fleets=fl&&fl.groups.length?`<div class="ogx-fl-row">${fl.groups.map(g=>{ const ss=fl.ships.filter(s=>s.group===g.id), r=ss.filter(s=>s.status==="ready"&&!s.loan).length;
      return `<div class="ogx-fl"><div class="ogx-fl-h"><b>${esc(g.name)}</b>${g.purpose?`<span class="ogx-pp">${esc(g.purpose)}</span>`:""}</div>
        <div class="ogx-fl-ships">${ss.slice(0,6).map(s=>{ const p=s.photo||ogxVehPhoto(s.full)||ogxVehPhoto(s.name); return `<span title="${esc(s.nickname||s.name)} · ${esc(oflPerson(fl,s.owner).name)}">${p?`<img src="${esc(p)}" alt="" loading="lazy" onerror="this.remove()">`:oflShipIcon(s.name)}</span>`; }).join("")}${ss.length>6?`<span class="more">+${ss.length-6}</span>`:""}</div>
        <div class="ogx-ready"><div class="ogx-bar"><i style="width:${ss.length?r/ss.length*100:0}%"></i></div><span><b>${r}/${ss.length}</b> ready</span></div></div>`; }).join("")}</div>`
    :`<div class="ogx-empty">${fl?"No fleets yet. Group ships for an operation, a wing or a squad under Fleet.":"Loading the fleet…"}</div>`;
  const coming=up.slice(nx?1:0,5).map(e=>{ const dt=new Date(e.starts*1000); return `<div class="ogx-ev" data-ogxev="${e.id}"><div class="ogx-evd">${dt.toLocaleDateString([], {weekday:"short"})}<b>${dt.getDate()}</b></div>
      <div><b>${esc(e.title)}</b><small>${esc(e.kind||"Other")} · ${dt.toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})} · ${e.going.length} going</small></div></div>`; }).join("");
  return `<div class="ogx-deck"><section class="ogx-col">
      <div class="ogx-card"><div class="ogx-ch"><h3>Online now</h3><span class="ogx-pill">${on.length} online · ${playing} in game</span><a class="ogx-link" data-ogtab="members">Members →</a></div>${onl}</div>
      <div class="ogx-card"><div class="ogx-ch"><h3>Fleets</h3>${fl?`<span class="ogx-pill">${fl.groups.length} fleet${fl.groups.length===1?"":"s"} · ${fl.ships.length} ships</span>`:""}<a class="ogx-link" data-ogtab="fleet">Fleet →</a></div>${fleets}</div></section>
    <section class="ogx-col">${nx?ogxOpCard(d,nx):`<div class="ogx-card"><div class="ogx-ch"><h3>Next operation</h3></div><div class="ogx-empty">Nothing planned yet.${new Set(d.perms).has("events")?` <a class="ogx-link inl" data-ogxnewev="1">Plan one</a>`:""}</div></div>`}
      ${coming?`<div class="ogx-card"><div class="ogx-ch"><h3>Coming up</h3><a class="ogx-link" data-ogtab="calendar">Calendar →</a></div>${coming}</div>`:""}</section>
    <section class="ogx-col side">${ogxSquadMini(d)}
      <div class="ogx-card"><div class="ogx-ch"><h3>About</h3></div><div class="ogx-about ${S.og.aboutOpen?"open":""}">${ogAboutHtml(d.org)}</div><a class="ogx-link inl" data-ogxabout="1">${S.og.aboutOpen?"Show less":"Read more"}</a></div></section></div>`; }

// ---- the next operation: who's going, how many ships and seats, who's on right now
function ogxOpCard(d,e){ const dt=new Date(e.starts*1000), left=e.starts-Date.now()/1000, perms=new Set(d.perms);
  const inH=left<=0?"happening now":left<3600?`in ${Math.max(1,Math.round(left/60))} min`:left<86400?`in ${Math.floor(left/3600)} h ${Math.round(left%3600/60)} min`:`in ${Math.round(left/86400)} days`;
  const sl=e.slots||[], seats=sl.reduce((a,s)=>a+s.seats,0), filled=sl.reduce((a,s)=>a+s.people.length,0);
  const byName={}; for(const s of e.ships||[]) (byName[s.name]=byName[s.name]||[]).push(s.owner);
  const goingOn=e.going.filter(n=>(d.members||[]).some(m=>m.name===n&&ogxStatus(m).on)).length;
  const tile=(n,t,c)=>`<div><b class="${c||""}">${n}</b><span>${t}</span></div>`;
  return `<div class="ogx-card ogx-op"><div class="ogx-ch"><h3>Next operation</h3><span class="ogx-pill warn">${inH}</span></div>
    <span class="ogx-pp">${esc(e.kind||"Other")}</span><h2 class="ogx-op-t">${esc(e.title)}</h2>
    <div class="muted">${dt.toLocaleDateString([], {weekday:"short",day:"numeric",month:"short"})} · ${dt.toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})} · ${ogDur(e.minutes||60)}${e.location?` · ◆ ${esc(e.location)}`:""}</div>
    <div class="ogx-op-n">${tile(e.going.length+(e.max?`<small>/${e.max}</small>`:""),"going")}${tile(e.maybe.length,"maybe")}${tile((e.ships||[]).length,"ships available","c")}${seats?tile(seats-filled,"seats open",seats-filled?"warn":"g"):tile(goingOn,"going & online now","g")}</div>
    ${(e.ships||[]).length?`<div class="ogx-k">Ships included in this event</div><div class="ogx-chips">${Object.entries(byName).map(([n,who])=>`<span class="ogx-chip" title="${esc(who.join(", "))}">${oflPic(n,"ofl-pic xs")}${esc(n)}${who.length>1?`<i>×${who.length}</i>`:""}</span>`).join("")}</div>`
      :`<div class="ogx-k">Ships available</div><div class="muted" style="font-size:12.5px">${e.going.length?"Nobody going has a ready ship in the org fleet yet.":"Ships show here as people say they're going."}</div>`}
    ${sl.length?`<div class="ogx-k">Seats</div><div class="ogx-seats">${sl.map(s=>{ const open=s.seats-s.people.length; return `<div class="ogx-seat ${open>0?"open":""}">${s.ship?oflPic(s.ship,"ofl-pic xs"):""}<span>${esc(s.ship||"Role")}</span><em>${esc(s.role)}</em><b>${s.people.map(p=>esc(p.name)).join(", ")||""}${open>0?`${s.people.length?" · ":""}${open} open`:""}</b></div>`; }).join("")}</div>`:""}
    <div class="ogx-acts">${[["going","Going"],["maybe","Maybe"],["no","Can't make it"]].map(([k,n])=>`<button class="btn small ${e.mine===k?"primary":""}" data-ogrsvp="${e.id}" data-st="${k}">${n}</button>`).join("")}
      <button class="btn small ghost" data-ogxev="${e.id}">Details${sl.length?" & seats":""}</button>${perms.has("events")?`<button class="btn small ghost" data-ogevedit="${e.id}">Edit</button>`:""}</div></div>`; }

// ---- Members: every placard, with search and filters
function ogxMembersHtml(d){ const perms=new Set(d.perms), can=perms.has("members"), q=S.og.mq.trim().toLowerCase();
  const all=d.members||[], on=all.filter(m=>ogxStatus(m).on), game=on.filter(m=>ogxStatus(m).playing);
  const L=all.filter(m=>(!q||m.name.toLowerCase().includes(q)||(m.tag||"").toLowerCase().includes(q))&&(S.og.mshow==="all"||(S.og.mshow==="online"?ogxStatus(m).on:ogxStatus(m).playing))&&(!S.og.mrank||String(m.rank)===S.og.mrank));
  const seg=(k,v,opts)=>`<div class="ogx-seg">${opts.map(([x,t])=>`<button class="${v===x?"on":""}" data-ogxseg="${k}" data-v="${esc(x)}">${t}</button>`).join("")}</div>`;
  const pend=can?(d.pending||[]):[];
  return `<div class="ogx-tools"><input class="search ogx-search" id="ogx-mq" type="search" placeholder="Search members" value="${esc(S.og.mq)}" autocomplete="off">
      ${seg("mshow",S.og.mshow,[["all",`Everyone ${all.length}`],["online",`Online ${on.length}`],["game",`In game ${game.length}`]])}
      ${seg("mrank",S.og.mrank,[["","All ranks"],...(d.ranks||[]).map(r=>[String(r.id),esc(r.name)])])}
      ${can?`<button class="btn primary small ogx-push" data-ogxinv="1">${S.og.invOpen?"Close":"+ Invite"}</button>`:""}</div>
    ${can&&(S.og.invOpen||S.og.inviteQ)?`<div class="ogx-card ogx-inv"><div class="ogx-ch"><h3>Invite people on Quantum</h3></div><input class="field" id="og-inv-q" placeholder="@username or name" value="${esc(S.og.inviteQ)}" autocomplete="off">
      ${S.og.inviteRes?S.og.inviteRes.error?`<div class="muted">${esc(S.og.inviteRes.error)}</div>`:S.og.inviteRes.length?S.og.inviteRes.map(p=>{ const inOrg=all.some(m=>m.id===p.id), sent=pend.some(x=>x.who?.id===p.id&&x.kind==="invite");
        return `<div class="so-row">${soAv(p)}<div class="who"><b>${esc(p.name)}</b><small>${p.uex?"UEX: "+esc(p.uex):"Quantum member"}</small></div><div class="acts">${inOrg?`<span class="muted" style="font-size:12px">Member</span>`:sent?`<span class="muted" style="font-size:12px">Invited</span>`:`<button class="btn small primary" data-oginvite="${p.id}">Invite</button>`}</div></div>`; }).join(""):`<div class="muted" style="font-size:12.5px">Nobody by that name on Quantum.</div>`:""}</div>`:""}
    ${pend.length?`<div class="ogx-pend">${pend.map(p=>`<div class="ogx-pend-r">${soAv(p.who)}<div class="who"><b>${esc(p.who?.name||"")}</b><small>${p.kind==="request"?`Asked to join ${soAgo(p.at)}${p.rsi_handle?` · RSI: <a style="cursor:pointer;text-decoration:underline" data-ogurl="https://robertsspaceindustries.com/citizens/${esc(p.rsi_handle)}">${esc(p.rsi_handle)}</a>`:""}${p.message?`: “${esc(p.message)}”`:""}`:`Invited ${soAgo(p.at)}${p.by?` by ${esc(p.by)}`:""}`}</small></div>
        ${p.kind==="request"?`<button class="btn small primary" data-ogreqok="${p.id}" data-yes="1">Accept</button><button class="btn small ghost" data-ogreqok="${p.id}" data-yes="0">Decline</button>`:`<button class="btn small ghost" data-ogcancel="${p.id}">Cancel</button>`}</div>`).join("")}</div>`:""}
    ${L.length?`<div class="ogx-plc-grid wide">${L.map(m=>ogxPlacard(d,m,{big:true})).join("")}</div>`:`<div class="ogx-empty">Nobody matches.</div>`}`; }

// ---- Squads
const SQ_SHORT={hp:"HP",o2:"O2",shields:"SHIELD",hull:"HULL",h:"H2 FUEL",q:"QT FUEL",food:"FOOD",drink:"WATER"};
const SQ_RING=["hp","o2","shields","hull","h","q","food","drink"];
// the same icons as your own player stats (telemetry.js TL_IC), coloured per stat
const SQ_IC={hp:"hp",o2:"o2",shields:"shield",hull:"hull",h:"h2",q:"qt",food:"food",drink:"drink",speed:"speed"};
const sqIc=(k,c)=>{ const ic=typeof TL_IC!=="undefined"&&SQ_IC[k]?TL_IC[SQ_IC[k]]:""; return ic?`<span class="sq-ic" style="color:${c||sqCol(k,100)}">${ic}</span>`:""; };
const sqCol=(k,v)=>k==="hp"?(v<35?"#ff6b6b":"#3ccf6e"):k==="o2"?"#7fe7ff":k==="shields"?"#4b8dff":k==="hull"?(v<40?"#ffb454":"#c9d6ea"):k==="h"?"#4fd1ff":k==="q"?"#b98cff":"#9dff7a";
async function ogxSqLoad(){ let r; try{ r=await api().squad("",null); }catch(e){ r={ok:false,error:String(e)}; }
  S.og.sq=r.ok?r:(S.og.sq&&r.error&&!/doesn't have/.test(r.error)?S.og.sq:{error:r.error}); return r; }
async function ogxSqDo(path,body,msg){ let r; try{ r=await api().squad(path,body||{}); }catch(e){ r={ok:false,error:String(e)}; }
  if(!r.ok){ toast(r.error); return null; } S.og.sq=r; if(msg) toast(msg); ogRender(); ogPane(); return r; }
function ogxSqMate(p,see,mini){ const st=p.stats||{}, rings=SQ_RING.filter(k=>see.includes(k)&&st[k]!=null);
  const ship=see.includes("ship")&&st.ship?st.ship:null, where=see.includes("place")?[st.place,st.system].filter(Boolean).join(" · "):"";
  const photo=ship?ogxVehPhoto(ship):null, low=st.hp!=null&&st.hp<35&&see.includes("hp");
  const extra=[see.includes("speed")&&st.speed!=null?`Speed <b>${Math.round(st.speed).toLocaleString()} m/s</b>`:"",see.includes("alt")&&st.alt!=null?`Altitude <b>${Math.round(st.alt).toLocaleString()} m</b>`:"",
    see.includes("temp")&&st.temp!=null?`Body <b>${st.temp.toFixed(1)}°C</b>`:"",see.includes("auec")&&st.auec!=null?`<b>${Math.round(st.auec).toLocaleString()}</b> aUEC`:""].filter(Boolean);
  const live=p.stats&&p.age!=null;
  if(mini) return `<div class="ogx-sqm">${soAvDot(p)}<div class="ogx-sqm-b"><div class="ogx-sqm-h"><b>${esc(p.name)}</b>${ship?`<span>${oflPic(ship,"ofl-pic xs")} ${esc(ship)}</span>`:""}</div>
      ${live&&rings.length?`<div class="ogx-sqm-g">${rings.slice(0,4).map(k=>`<div class="ogx-g1" title="${SQ_SHORT[k]}"><span>${sqIc(k,sqCol(k,st[k]))||SQ_SHORT[k]}</span><div class="ogx-bar"><i style="width:${st[k]}%;background:${sqCol(k,st[k])}"></i></div><b>${Math.round(st[k])}%</b></div>`).join("")}</div>`
        :`<small class="muted">${p.playing?"No game data yet":p.online?"Online, not in game":"Offline"}</small>`}
      ${where?`<small class="c">◆ ${esc(where)}</small>`:""}</div></div>`;
  return `<div class="ogx-sqb ${live?"":"dim"}">${ogxBg(photo)}<div class="ogx-sqb-in">
    <div class="ogx-sqb-h">${soAvDot(p)}<div><b>${esc(p.name)}</b><small>${p.lead?"Squad lead · ":""}${p.guest?"Guest · ":""}${p.playing?"In Star Citizen":p.online?"Online":"Offline"}</small></div>${live?`<span class="ogx-live">● LIVE · ${p.age}s</span>`:""}</div>
    ${ship||where?`<div class="ogx-sqb-ship">${ship?oflPic(ship,"ofl-pic md"):""}<div>${ship?`<b>${esc(ship)}</b>`:""}${where?`<small>◆ ${esc(where)}</small>`:""}</div>${see.includes("mode")&&st.mode?`<span class="ogx-mode">${esc(st.mode)}</span>`:""}</div>`:""}
    ${live?(rings.length?`<div class="ogx-rings">${rings.map(k=>`<div class="ogx-ring" style="--v:${st[k]};--c:${sqCol(k,st[k])}" title="${SQ_SHORT[k]}"><div>${sqIc(k,sqCol(k,st[k]))}<b>${Math.round(st[k])}</b><span>${SQ_SHORT[k]}</span></div></div>`).join("")}</div>`:`<div class="muted" style="margin-top:12px;font-size:12.5px">They aren't sharing any of the stats you picked.</div>`)
      :`<div class="muted" style="margin-top:14px;font-size:12.5px">${p.playing?"Waiting for their game data (game telemetry has to be on in their Quantum)…":"Their stats show while they're in Star Citizen."}</div>`}
    ${low?`<div class="ogx-alert">⚠ Health low · Medical needed</div>`:extra.length?`<div class="ogx-sqb-f">${extra.map(x=>`<span>${x}</span>`).join("")}</div>`:""}</div></div>`; }
function ogxSquadMini(d){ const sq=S.og.sq; if(!sq||sq.error) return "";
  const s=sq.squad, inThis=s&&s.org?.id===d.org.id;
  if(!s) return `<div class="ogx-card"><div class="ogx-ch"><h3>Squad up</h3><a class="ogx-link" data-ogtab="squads">Squads →</a></div><div class="ogx-empty">Group up with your org (and friends as guests) to see each other's health, shields, hull and fuel live.</div>
    <div class="ogx-acts"><button class="btn small primary" data-ogxsqnew="${d.org.id}">+ Start a squad</button>${(sq.squads||[]).filter(x=>x.org?.id===d.org.id).length?`<button class="btn small ghost" data-ogtab="squads">See squads</button>`:""}</div></div>`;
  const mates=s.people.filter(p=>p.id!==sq.me);
  return `<div class="ogx-card" data-sqctx="1"><div class="ogx-ch"><h3>Your squad</h3><span class="ogx-pill g">${esc(s.name)} · ${s.people.length}</span><a class="ogx-link" data-ogtab="squads">Squads →</a></div>
    ${inThis?"":`<div class="muted" style="font-size:12px;margin:-6px 0 6px">In ${esc(s.org?.name||"another org")}</div>`}
    ${mates.length?mates.map(p=>ogxSqMate(p,sq.see||[],true)).join(""):`<div class="ogx-empty">Just you so far. Invite people under Squads.</div>`}</div>`; }
function ogxSquadsHtml(d){ const sq=S.og.sq;
  if(!sq) return `<div class="ogx-empty">Loading squads…</div>`; if(sq.error) return `<div class="note">${esc(sq.error)}</div>`;
  const s=sq.squad, see=sq.see||[], share=sq.share||[], names=Object.fromEntries((sq.stats||[]).map(x=>[x[0],x[1]]));
  const oid=d?.org?.id, others=(sq.squads||[]).filter(x=>!oid||x.org?.id===oid), lead=s&&s.lead===sq.me;
  const invites=(sq.invites||[]).map(i=>`<div class="ogx-pend-r">${soAv(i.by||{name:"?"})}<div class="who"><b>${esc(i.name)}${i.org?` <span class="muted" style="font-weight:400">· ${esc(i.org.name)} [${esc(i.org.tag)}]</span>`:""}</b><small>${i.by?`${esc(i.by.name)} invited you`:"Invitation"}${i.guest?" as a guest":""} · ${soAgo(i.at)}</small></div>
      <button class="btn small primary" data-ogxsqyes="${i.id}">Join</button><button class="btn small ghost" data-ogxsqno="${i.id}">Decline</button></div>`).join("");
  let main;
  if(s){ const me=s.people.find(p=>p.id===sq.me), mates=s.people.filter(p=>p.id!==sq.me);
    const orgMem=(S.og.data?.member&&S.og.data.org.id===s.org?.id?S.og.data.members:[]).filter(m=>!s.people.some(p=>p.id===m.id));
    const friends=(S.so?.st?.friends||[]).filter(f=>!s.people.some(p=>p.id===f.id)&&!orgMem.some(m=>m.id===f.id)&&!(S.og.data?.members||[]).some(m=>m.id===f.id));
    main=`<div class="ogx-card" data-sqctx="1"><div class="ogx-ch"><h3>${esc(s.name)}</h3><span class="ogx-pill g">${s.people.length} in squad · ${s.people.filter(p=>p.stats).length} live</span>${s.org&&s.org.id!==oid?`<span class="ogx-pill">${esc(s.org.name)}</span>`:""}
        <div class="ogx-ch-r">${lead?`<button class="btn small ghost" data-ogxsqren="1">Rename</button>`:""}<button class="btn small ghost" data-ogxsqleave="1">${S.og.arm==="sqleave"?"Leave? Click again":"Leave squad"}</button></div></div>
      ${S.og.sqRen?`<div class="ogx-acts" style="margin:-4px 0 12px"><input class="field" id="ogx-sqname" maxlength="30" value="${esc(s.name)}"><button class="btn small primary" data-ogxsqrengo="1">Save</button></div>`:""}
      <div class="ogx-sqb-grid">${mates.map(p=>`<div class="ogx-sqwrap">${ogxSqMate(p,see,false)}${lead&&!p.lead?`<div class="ogx-sq-mgmt">${p.guest?"":`<button class="btn small ghost" data-ogxsqlead="${esc(p.id)}">Make lead</button>`}<button class="btn small ghost" data-ogxsqkick="${esc(p.id)}">Remove</button></div>`:""}</div>`).join("")}
        <div class="ogx-sqb me"><div class="ogx-sqb-in"><div class="ogx-sqb-h">${soAvDot(me||{name:"You"})}<div><b>You</b><small>${s.guest?"Guest · ":""}${sq.game_on?"Sharing with "+esc(s.name):"Your stats show once Star Citizen is running"}</small></div></div>
          <div class="ogx-k">What I share with my squad</div>
          <div class="ogx-chips">${(sq.stats||[]).map(([k,n])=>`<button class="ogx-chip tog ${share.includes(k)?"on":""}" data-ogxshare="${k}">${share.includes(k)?"✓ ":""}${sqIc(k)}${esc(n)}</button>`).join("")}</div>
          <div class="muted" style="font-size:11.5px;margin-top:8px">Sent every 3 seconds while you play, kept in the server's memory for 20 seconds, only for your squad.</div>
          <label class="ogx-share" style="margin-top:12px" title="A small window on the map with your squad's names and stats. Drag it anywhere."><input type="checkbox" data-sqwshow ${sqwPrefs().off?"":"checked"}><span class="ogx-sw"></span>Show my squad on the map</label></div></div></div>
      <div class="ogx-k" style="margin-top:18px">Invite</div>
      <div class="ogx-acts">${orgMem.length?`<select class="field ogx-sel" data-ogxsqinv="1"><option value="">Invite an org member…</option>${orgMem.map(m=>`<option value="${esc(m.id)}">${esc(m.name)}${ogxStatus(m).on?" · online":""}</option>`).join("")}</select>`:""}
        ${s.guest?"":`<select class="field ogx-sel" data-ogxsqinv="1"><option value="">Invite a friend as a guest…</option>${friends.map(f=>`<option value="${esc(f.id)}">${esc(f.name)}${f.online?" · online":""}</option>`).join("")||"<option disabled>No friends outside the org</option>"}</select>`}</div></div>`; }
  else main=`<div class="ogx-card"><div class="ogx-ch"><h3>Squads</h3></div><div class="ogx-empty" style="font-size:13px">You're not in a squad. Start one and invite org members (and friends as guests): you'll see each other's health, shields, hull, fuel, ship and location live, every 3 seconds.</div>
      ${oid?`<div class="ogx-acts"><input class="field" id="ogx-sqnew" maxlength="30" placeholder="Name (optional), like Mining crew"><button class="btn primary small" data-ogxsqnew="${oid}">+ Start a squad</button></div>`:""}</div>`;
  return `<div class="ogx-sqd"><section>${invites?`<div class="ogx-card" style="margin-bottom:18px"><div class="ogx-ch"><h3>Squad invitations</h3></div>${invites}</div>`:""}${main}</section>
    <section class="ogx-col"><div class="ogx-card"><div class="ogx-ch"><h3>What I see</h3></div><div class="muted" style="font-size:12.5px;margin:-6px 0 10px">The stats on your squad mates' cards. Only what they share shows.</div>
        <div class="ogx-toggles">${(sq.stats||[]).map(([k,n])=>`<button class="ogx-tg ${see.includes(k)?"on":""}" data-ogxsee="${k}"><span class="ogx-sw"></span>${sqIc(k)}${esc(n)}</button>`).join("")}</div></div>
      <div class="ogx-card"><div class="ogx-ch"><h3>${s?"Other squads":"Squads in "+esc(d?.org?.name||"your orgs")}</h3></div>
        ${others.length?others.map(x=>`<div class="ogx-osq"><div><b>${esc(x.name)}</b><small>Led by ${esc(x.lead?.name||"?")}${oid?"":` · ${esc(x.org?.name||"")}`}</small></div><span class="ogx-pill">${x.n}</span>${x.org?.id&&(S.og.mine?.orgs||[]).some(o=>o.id===x.org.id)?`<button class="btn small" data-ogxsqjoin="${x.id}">Join</button>`:""}</div>`).join("")
          :`<div class="ogx-empty">No other squads right now.</div>`}
        ${s&&oid?`<button class="btn small ghost ogx-w" data-ogxsqnew="${oid}">+ Start another squad (you'll leave ${esc(s.name)})</button>`:""}</div></section></div>`; }

// ---- planning an event: who's on right now, and the ready ships the org can bring
function ogxEvHelp(d){ const fl=S.og.fl&&!S.og.fl.error?S.og.fl:null, on=(d.members||[]).filter(m=>ogxStatus(m).on);
  const ready=fl?fl.ships.filter(s=>s.status==="ready"&&!s.loan):[], onIds=new Set(on.map(m=>m.id)), readyOn=ready.filter(s=>onIds.has(s.owner));
  const by={}; for(const s of ready) (by[s.name]=by[s.name]||{n:0,on:0}), by[s.name].n++, onIds.has(s.owner)&&by[s.name].on++;
  return `<div class="ogx-evhelp"><div><div class="ogx-k" style="margin-top:0">Online now · ${on.length}</div><div class="ogx-chips">${on.map(m=>`<span class="ogx-chip">${soAvDot({...m,online:true})}${esc(m.name)}</span>`).join("")||`<span class="muted" style="font-size:12px">Nobody right now.</span>`}</div></div>
    <div><div class="ogx-k" style="margin-top:0">Ready ships in the org fleet · ${ready.length}${readyOn.length?` <span class="muted">(${readyOn.length} with someone online)</span>`:""}</div>
      <div class="ogx-chips">${Object.entries(by).sort((a,b)=>b[1].n-a[1].n).map(([n,c])=>`<span class="ogx-chip ${c.on?"live":""}" title="${c.on} of ${c.n} belong to someone online">${oflPic(n,"ofl-pic xs")}${esc(n)}<i>×${c.n}</i></span>`).join("")||`<span class="muted" style="font-size:12px">${fl?"No ready ships registered yet.":"Loading…"}</span>`}</div></div></div>`; }

// ---- clicks for everything above
function ogxWire(P){ const on=(sel,fn)=>{ for(const el of P.querySelectorAll(sel)) el.onclick=e=>fn(el,e); }, d=S.og.data;
  on("[data-ogxabout]",()=>{ S.og.aboutOpen=!S.og.aboutOpen; ogRender(); });
  on("[data-ogxev]",el=>{ const e=(d?.events||[]).find(x=>x.id===+el.dataset.ogxev); if(!e) return; S.og.tab="calendar"; const at=new Date(e.starts*1000); S.og.month=new Date(at.getFullYear(),at.getMonth(),1); S.og.ev=e.id; ogRender(); setTimeout(()=>document.getElementById("og-ev-"+e.id)?.scrollIntoView({behavior:"smooth",block:"center"}),40); });
  on("[data-ogxnewev]",()=>{ S.og.tab="calendar"; S.og.evForm={kind:"Operation",minutes:60}; ogRender(); });
  on("[data-ogxfleet]",()=>{ S.og.tab="fleet"; S.og.fv="ships"; ogRender(); });
  on("[data-ogxinv]",()=>{ S.og.invOpen=!S.og.invOpen; if(!S.og.invOpen){ S.og.inviteQ=""; S.og.inviteRes=null; } ogRender(); P.querySelector("#og-inv-q")?.focus(); });
  on("[data-ogxseg]",el=>{ S.og[el.dataset.ogxseg]=el.dataset.v; ogRender(); });
  const mq=P.querySelector("#ogx-mq"); if(mq) mq.oninput=()=>{ S.og.mq=mq.value; const k=mq.selectionStart; ogRender(); const n=$("ogx-mq"); if(n){ n.focus(); n.setSelectionRange(k,k); } };
  const mm=P.querySelector("[data-ogxmain]"); if(mm) mm.onchange=async()=>{ const fl=S.og.fl; const cur=fl?.ships.find(s=>s.owner===d.me&&s.main);
    const id=+mm.value||cur?.id; if(!id) return; const r=await ogCall("fleet/ship",{org:S.og.cur,ship:id,main:!!+mm.value}); if(!r.ok) return toast(r.error); S.og.fl=r; toast(+mm.value?"Main ship set":"Main ship cleared"); ogRender(); };
  // squads
  on("[data-ogxsqnew]",el=>ogxSqDo("create",{org:+el.dataset.ogxsqnew,name:P.querySelector("#ogx-sqnew")?.value||""},"Squad started: invite people to it"));
  on("[data-ogxsqjoin]",el=>ogxSqDo("join",{squad:+el.dataset.ogxsqjoin},"You joined the squad"));
  for(const el of P.querySelectorAll("[data-sqwshow]")) el.onchange=()=>{ const p=sqwPrefs(); p.off=!el.checked; sqwSave(p); sqwRender(); toast(p.off?"Squad hidden from the map":"Your squad shows on the map. Drag it by its title"); };
  on("[data-ogxsqleave]",()=>ogArm("sqleave",()=>ogxSqDo("leave",{},"You left the squad")));
  on("[data-ogxsqyes]",el=>ogxSqDo("respond",{id:+el.dataset.ogxsqyes,accept:true},"You joined the squad"));
  on("[data-ogxsqno]",el=>ogxSqDo("respond",{id:+el.dataset.ogxsqno,accept:false},"Invitation declined"));
  on("[data-ogxsqkick]",el=>ogxSqDo("kick",{member:el.dataset.ogxsqkick},"Taken out of the squad"));
  on("[data-ogxsqlead]",el=>ogxSqDo("lead",{member:el.dataset.ogxsqlead},"They lead the squad now"));
  on("[data-ogxsqren]",()=>{ S.og.sqRen=!S.og.sqRen; ogRender(); });
  on("[data-ogxsqrengo]",async()=>{ if(await ogxSqDo("rename",{name:P.querySelector("#ogx-sqname").value},"Renamed")){ S.og.sqRen=false; ogRender(); } });
  for(const el of P.querySelectorAll("[data-ogxsqinv]")) el.onchange=()=>{ if(el.value) ogxSqDo("invite",{member:el.value},"Invitation sent"); };
  const pref=async(k,key)=>{ const sq=S.og.sq, cur=new Set(sq[key]||[]); cur.has(k)?cur.delete(k):cur.add(k); const r=await api().squad_prefs(key==="share"?[...cur]:null,key==="see"?[...cur]:null);
    if(r?.ok){ sq.share=r.share; sq.see=r.see; ogRender(); } };
  on("[data-ogxshare]",el=>pref(el.dataset.ogxshare,"share"));
  on("[data-ogxsee]",el=>pref(el.dataset.ogxsee,"see"));
}

// ---- live: who's online in what and where every 3 s, squads every 3 s, the fleet every 30 s (while an org page is open)
let ogxBusy=false;
async function ogxTick(){ if(ogxBusy||S.tab!=="orgs") return; ogxBusy=true;
  try{ const v=S.og.view, d=S.og.data, oid=S.og.cur, inOrg=v==="org"&&d?.member&&oid;
    const t=S.og.tab, typing=document.activeElement?.closest?.("#og-panel input,#og-panel textarea,#og-panel select");
    const jobs=[];
    if(inOrg) jobs.push(ogCall("live?org="+oid).then(r=>{ if(r.ok&&S.og.cur===oid){ S.og.live=r.live; S.og.liveAt=Date.now(); } }));
    if((inOrg&&(t==="overview"||t==="squads"))||v==="squad") jobs.push(ogxSqLoad());
    const flBusy=S.og.flPick||S.og.flGrp||S.og.flEdit||S.og.flLend||S.og.flReq;
    if(inOrg&&(!S.og.fl||S.og.flOrg!==oid||Date.now()-(S.og.flAt||0)>30000)&&!flBusy)
      jobs.push(oflLoad(oid,true).then(()=>{ S.og.flAt=Date.now(); }));
    await Promise.all(jobs);
    if(!S.veh&&!S.og.vehAsked&&typeof trLoadVehicles==="function"){ S.og.vehAsked=true; trLoadVehicles(); }
    if(!typing&&!S.og.evForm&&!S.og.rankEdit&&!(t==="fleet"&&flBusy)&&!S.og.sqRen&&t!=="settings"&&(v==="org"||v==="squad")) ogRender();
  }catch(_){}finally{ ogxBusy=false; } }
setInterval(ogxTick,3000);

// =================================================================== your squad on the map
// A small window on the map (Route and the other map views) with each squad mate's name, ship, health and the
// stats you picked under Squads › What I see. Drag it by its title (double-click the title to put it back),
// fold it to the names, or close it; Squads › "Show my squad on the map" brings it back. It keeps itself up to
// date every 3 seconds while you're on the map and in a squad (the Org pages do their own 3-second update).
const SQW_LS="q-sqw";
function sqwPrefs(){ try{ return {min:false,off:false,...JSON.parse(localStorage.getItem(SQW_LS)||"{}")}; }catch(_){ return {min:false,off:false}; } }
function sqwSave(p){ try{ localStorage.setItem(SQW_LS,JSON.stringify(p)); }catch(_){} }
const sqwOnMap=()=>typeof groupOf==="function"&&groupOf(S.tab||"route")==="navigate";
const SQW_SHORT={hp:"HP",o2:"O2",shields:"SHLD",hull:"HULL",h:"FUEL",q:"QT",food:"FOOD",drink:"H2O"};
function sqwRow(p,see,min){ const sq_names=Object.fromEntries((S.og.sq?.stats||[]).map(x=>[x[0],x[1]])), st=p.stats||{}, live=p.stats&&p.age!=null, ship=see.includes("ship")&&st.ship?st.ship:null;
  const where=see.includes("place")?[st.place,st.system].filter(Boolean).join(" · "):"", low=live&&st.hp!=null&&st.hp<35&&see.includes("hp");
  const bars=live?SQ_RING.filter(k=>see.includes(k)&&st[k]!=null).slice(0,6):[];
  const state=live?"":p.playing?"Waiting for game data":p.online?"Online, not in game":"Offline";
  return `<div class="sqw-row ${live?"":"dim"} ${low?"low":""}">
    <div class="sqw-n">${soAvDot(p)}<b>${esc(p.name)}</b>${p.lead?`<span class="sqw-tag">Lead</span>`:""}${p.guest?`<span class="sqw-tag">Guest</span>`:""}
      ${min&&live&&st.hp!=null&&see.includes("hp")?`<span class="sqw-hp" style="color:${sqCol("hp",st.hp)}">${Math.round(st.hp)}%</span>`:""}</div>
    ${min?"":`${ship?`<div class="sqw-ship">${oflPic(ship,"ofl-pic xs")}<span>${esc(ship)}</span>${see.includes("mode")&&st.mode?`<i>${esc(st.mode)}</i>`:""}</div>`:""}
      ${bars.length?`<div class="sqw-g">${bars.map(k=>`<div class="sqw-b" title="${esc((sq_names[k]||SQ_SHORT[k]))}"><span>${sqIc(k,sqCol(k,st[k]))||SQW_SHORT[k]||SQ_SHORT[k]}</span><div class="ogx-bar"><i style="width:${Math.max(0,Math.min(100,st[k]))}%;background:${sqCol(k,st[k])}"></i></div><b>${Math.round(st[k])}</b></div>`).join("")}</div>`
        :state?`<small class="muted">${state}</small>`:""}
      ${low?`<div class="sqw-alert">Health low · Medical needed</div>`:""}
      ${where?`<small class="sqw-w">${esc(where)}</small>`:""}`}</div>`; }
function sqwRender(){ const wrap=$("mapwrap"); if(!wrap) return; let W=$("sq-map");
  const sq=S.og.sq, s=sq&&!sq.error?sq.squad:null, P=sqwPrefs(), show=!!s&&!P.off&&sqwOnMap();
  if(!show){ if(W) W.hidden=true; return; }
  if(!W){ W=Object.assign(document.createElement("div"),{id:"sq-map",className:"card sqw"}); W.dataset.mv="squad"; wrap.appendChild(W);
    if(typeof mvWire==="function") mvWire(W,".sqw-h",()=>sqwRender());
    W.addEventListener("click",e=>{ if(W.dataset.mvMoved) return; const b=e.target.closest("[data-sqw]"); if(!b) return; const p=sqwPrefs();
      if(b.dataset.sqw==="min"){ p.min=!p.min; sqwSave(p); sqwRender(); }
      else if(b.dataset.sqw==="off"){ p.off=true; sqwSave(p); sqwRender(); toast("Squad window closed. Bring it back under Orgs › Squads"); }
      else if(b.dataset.sqw==="open"&&typeof ogOpen==="function"){ const t=document.querySelector('.tab[data-tab="orgs"]'); S.og.tab="squads"; if(t) t.click(); if(s.org?.id) ogOpen(s.org.id); } }); }
  const mates=s.people.filter(p=>p.id!==sq.me), see=sq.see||[], live=mates.filter(p=>p.stats&&p.age!=null).length;
  const html=`<div class="sqw-h" data-sqctx="1" title="Drag to move · double-click to put it back · right-click for options"><span class="jbp-grip" aria-hidden="true">⋮⋮</span><b>${esc(s.name)}</b>
      <span class="muted">${live}/${mates.length} live</span><span class="spacer"></span>
      <button type="button" class="jbp-b" data-sqw="open" title="Open Squads">Squads</button>
      <button type="button" class="jbp-b" data-sqw="min" aria-label="${P.min?"Show stats":"Names only"}" title="${P.min?"Show stats":"Names only"}">${P.min?"▸":"▾"}</button>
      <button type="button" class="jbp-b" data-sqw="off" aria-label="Close" title="Close">×</button></div>
    <div class="sqw-l">${mates.length?mates.map(p=>sqwRow(p,see,P.min)).join(""):`<div class="muted" style="font-size:12px;padding:4px 2px">Just you so far. Invite people under Orgs › Squads.</div>`}</div>`;
  W.hidden=false; if(S.mvDrag) return;                       // not while you're dragging it: the title you hold would be replaced
  if(W.dataset.k!==html){ W.dataset.k=html; W.innerHTML=html; }
  if(typeof mvPlace==="function") mvPlace(W,"squad"); }
// keep it fresh on the map; a slower check when you're not in a squad (or not in an org)
let sqwBusy=false, sqwNext=0;
async function sqwTick(){ if(sqwBusy) return; const P=sqwPrefs();
  if(!sqwOnMap()||P.off){ sqwRender(); return; }
  if(S.tab!=="orgs"&&Date.now()>=sqwNext){ sqwBusy=true;
    try{ await ogxSqLoad(); }catch(_){}
    sqwBusy=false; sqwNext=Date.now()+(S.og.sq?.squad?0:60000); }
  sqwRender(); }
setInterval(sqwTick,3000); setTimeout(sqwTick,1500);

// ---- right-click your squad (the Orgs sidebar row, the squad cards, the map window): open it, map window, leave
function sqCtxMenu(x,y){ if(typeof soMenuClose==="function") soMenuClose(); const sq=S.og.sq, s=sq?.squad; if(!s) return;
  const P=sqwPrefs(), it=(k,ic,t,o={})=>`<button role="menuitem" class="so-mi ${o.danger?"danger":""}" data-sqmi="${k}"><svg viewBox="0 0 24 24" aria-hidden="true">${(typeof SO_IC!=="undefined"&&SO_IC[ic])||""}</svg><span>${t}</span>${o.sub?`<small>${o.sub}</small>`:""}</button>`;
  const M=Object.assign(document.createElement("div"),{id:"so-menu",className:"so-menu"}); M.setAttribute("role","menu");
  M.innerHTML=`<div class="so-mh"><div><b>${esc(s.name)}</b><small>${s.people.length} in squad${s.org?` · ${esc(s.org.name)}`:""}</small></div></div>`
    +it("open","org","Open squad")+it("map","map",P.off?"Show on the map":"Hide from the map")
    +'<div class="so-msep"></div>'+it("leave","x","Leave squad",{danger:true,sub:s.lead===sq.me&&s.people.length>1?"Someone else becomes lead":""});
  document.body.appendChild(M); const r=M.getBoundingClientRect();
  M.style.left=Math.max(8,Math.min(x,innerWidth-r.width-8))+"px"; M.style.top=Math.max(8,Math.min(y,innerHeight-r.height-8))+"px";
  M.querySelector("button")?.focus();
  M.addEventListener("keydown",e=>{ const B=[...M.querySelectorAll("button")], i=B.indexOf(document.activeElement);
    if(e.key==="ArrowDown"){ e.preventDefault(); B[(i+1)%B.length]?.focus(); } else if(e.key==="ArrowUp"){ e.preventDefault(); B[(i-1+B.length)%B.length]?.focus(); }
    else if(e.key==="Escape"){ e.preventDefault(); M.remove(); } });
  M.onclick=async e=>{ const k=e.target.closest("[data-sqmi]")?.dataset.sqmi; if(!k) return; M.remove();
    if(k==="open"){ const t=document.querySelector('.tab[data-tab="orgs"]'); if(S.tab!=="orgs"&&t) t.click(); S.og.tab="squads"; if(s.org?.id&&typeof ogOpen==="function") ogOpen(s.org.id); else { S.og.view="squad"; ogPane(); ogRender(); } }
    if(k==="map"){ const p=sqwPrefs(); p.off=!p.off; sqwSave(p); sqwRender(); if(S.tab==="orgs") ogRender(); toast(p.off?"Squad hidden from the map":"Squad shows on the map"); }
    if(k==="leave"){ const ok=typeof qConfirm==="function"?await qConfirm({title:`Leave ${s.name}?`,text:"You stop seeing their stats and they stop seeing yours. Someone can invite you back.",ok:"Leave squad",danger:true}):true;
      if(ok&&await ogxSqDo("leave",{},"You left the squad")) sqwRender(); } }; }
document.addEventListener("contextmenu",e=>{ const el=e.target.closest?.("[data-sqctx]"); if(!el||e.target.closest("input,textarea,select")||!S.og.sq?.squad) return; e.preventDefault(); sqCtxMenu(e.clientX,e.clientY); });
