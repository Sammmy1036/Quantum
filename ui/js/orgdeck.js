// Quantum UI: the Org page's look (hero, tabs, Overview, Members placards) and Squads (server: orgsquad.py).
// One of several classic scripts sharing one global scope; index.html loads it after orgs.js and orgfleet.js.
"use strict";
// Every org page fills the width it's given. Members show as placards with their ship's photo behind them (their main
// ship, or the one they're flying now); who's online in what and where refreshes every 3 seconds while a page is open.
S.og.live=null; S.og.liveAt=0; S.og.sq=null; S.og.mq=""; S.og.mshow="all"; S.og.mrank=""; S.og.sqInvQ="";

// ---- ship photos: the registered ship's, else the Vehicles page's for that model (name or full name)
// Ship photos come from the Vehicles list (UEX), which takes a while to arrive after Quantum starts: the photos were
// blank until it did. The last list's photos are kept on this PC (localStorage "q-veh-photos", name -> picture), so
// the Org pages have them the moment they open; WebView2 keeps the pictures themselves in its cache between launches.
const OGX_VP_LS="q-veh-photos", ogxVKey=n=>String(n||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
let ogxVP=null, ogxVPFrom=null, ogxVPAt=0;
function ogxVPCache(){ if(!ogxVP){ try{ ogxVP=JSON.parse(localStorage.getItem(OGX_VP_LS)||"{}")||{}; }catch(_){ ogxVP={}; } } return ogxVP; }
// Adds to what's kept, never replaces it: the vehicle list can arrive before its photos do, and an empty map saved
// then meant every launch started with no photos at all.
function ogxVPSave(){ const L=S.veh; if(!L?.length) return; const m=ogxVPCache(); let n=0;
  for(const v of L) if(typeof v.photo==="string"&&v.photo.startsWith("https://")){ for(const k of [ogxVKey(v.full),ogxVKey(v.name)]) if(k&&m[k]!==v.photo){ m[k]=v.photo; n++; } }
  if(n){ ogxVP=m; try{ localStorage.setItem(OGX_VP_LS,JSON.stringify(m)); }catch(_){} } }
// The photos themselves: small copies kept on this PC (api photo_thumbs), handed over as data: URLs, so they show at
// once instead of each downloading at full size from UEX on every launch. A photo not kept yet shows from the web
// meanwhile and is swapped for the kept copy when it's ready.
S.ogThumbs=S.ogThumbs||{}; const ogxThumbWant=new Set(); let ogxThumbT=null, ogxThumbTries=0;
// ...and kept in the app's own storage (IndexedDB) too, read in as the app starts: on launch they're there before
// the Org page is even opened, with no trip to Python or the web.
const ogxIDB=new Promise(res=>{ try{ const q=indexedDB.open("q-thumbs",1); q.onupgradeneeded=()=>q.result.createObjectStore("t");
  q.onsuccess=()=>res(q.result); q.onerror=()=>res(null); }catch(_){ res(null); } });
ogxIDB.then(db=>{ if(!db) return; try{ const tx=db.transaction("t","readonly"), st=tx.objectStore("t"), rq=st.openCursor(); let n=0;
  rq.onsuccess=()=>{ const c=rq.result; if(c){ if(!S.ogThumbs[c.key]) S.ogThumbs[c.key]=c.value; n++; c.continue(); }
    else if(n&&S.tab==="orgs"&&typeof ogRender==="function") ogRender(); }; }catch(_){} });
function ogxThumbSave(u,d){ ogxIDB.then(db=>{ if(!db) return; try{ db.transaction("t","readwrite").objectStore("t").put(d,u); }catch(_){} }); }
function ogxThumb(url){ if(!url||typeof url!=="string"||!url.startsWith("https://")) return url||null;
  const t=S.ogThumbs[url]; if(t) return t; if(t===undefined){ ogxThumbWant.add(url); if(!ogxThumbT) ogxThumbT=setTimeout(ogxThumbLoad,30); } return url; }
async function ogxThumbLoad(){ ogxThumbT=null; const L=[...ogxThumbWant]; ogxThumbWant.clear(); if(!L.length) return;
  let r=null; try{ r=await api().photo_thumbs(L); }catch(_){ return; } if(!r?.ok) return;
  let got=0; for(const u of L){ if(r.thumbs?.[u]){ S.ogThumbs[u]=r.thumbs[u]; ogxThumbSave(u,r.thumbs[u]); got++; } }
  if(got&&S.tab==="orgs"&&typeof ogRender==="function"&&!document.activeElement?.closest?.("#og-panel input,#og-panel textarea,#og-panel select")) ogRender();
  if(r.pending&&ogxThumbTries++<30){ for(const u of L) if(!S.ogThumbs[u]) ogxThumbWant.add(u); ogxThumbT=setTimeout(ogxThumbLoad,2000); } }
function ogxVehPhoto(name){ return ogxThumb(ogxVehPhotoUrl(name)); }
function ogxVehPhotoUrl(name){ if(!name) return null; const n=String(name).toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
  const kept=()=>{ const c=ogxVPCache(); if(c[n]) return c[n]; const k=Object.keys(c).find(f=>f.endsWith(" "+n)||n.endsWith(" "+f)); return k?c[k]:null; };
  if(!S.veh?.length) return kept();                                           // not loaded yet: the photos kept from before
  if(ogxVPFrom!==S.veh||Date.now()-(ogxVPAt||0)>5000){ ogxVPFrom=S.veh; ogxVPAt=Date.now(); ogxVPSave(); }
  const L=S.veh||[]; let v=L.find(x=>(x.full||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim()===n||(x.name||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim()===n);
  if(!v) v=L.find(x=>{ const f=(x.full||x.name||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim(); return f&&(f.endsWith(" "+n)||n.endsWith(" "+f)); });
  // the game names some ships by their base model ("Origin 600i") where the list has variants ("Origin 600i Explorer")
  if(!v?.photo) v=L.find(x=>{ const f=(x.full||x.name||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim(); return x.photo&&f&&(f.startsWith(n+" ")||f.includes(" "+n+" ")); })||v;
  return v?.photo||kept(); }
const ogxBg=url=>url?`<div class="ogx-ph" style="background-image:url('${esc(url)}')"></div>`:`<div class="ogx-ph none"></div>`;
// the ship a member's placard shows: the one they're flying now (live), else their main ship, else their first registered one
function ogxMemberShip(pid){ const fl=S.og.fl&&!S.og.fl.error?S.og.fl:null, v=(S.og.live||{})[pid];
  const mine=fl?fl.ships.filter(s=>s.owner===pid):[], main=mine.find(s=>s.main)||null;
  if(v?.ship){ const nm=x=>String(x||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim(), live=nm(v.ship);
    // their own ship by that name; the game may give only the base model ("Origin 600i" for a "600i Explorer")
    const reg=mine.find(s=>nm(s.name)===live||nm(s.full)===live)
      ||mine.find(s=>[nm(s.full),nm(s.name)].some(f=>f&&(f.startsWith(live+" ")||live.endsWith(" "+f)||(" "+f+" ").includes(" "+live.split(" ").slice(-1)[0]+" ")&&live.split(" ").length>1&&f.startsWith(live.split(" ").slice(1).join(" ")))));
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
    ${rk?.icon?`<img class="ogx-plc-wm" src="${esc(rk.icon)}" alt="" aria-hidden="true" onerror="this.remove()">`:""}
    <div class="ogx-plc-top">${ogxRankPlate(d,m,rk)}</div>${sh?.live?`<span class="ogx-live ogx-plc-live">● LIVE</span>`:""}
    <div class="ogx-plc-b"><div class="ogx-who">${soAvDot({...m,online:st.on,playing:st.playing,status:st.status})}<div class="ogx-whot"><b class="up-name ${m.name.length>16?"long":""}" data-upid="${esc(m.id)}" title="${esc(m.name)}">${esc(m.name)}</b><small>${esc(st.txt)}</small></div></div>
      <div class="ogx-ship"><span class="k">${sh?.live?(sh.aboard===false?"LAST IN":"FLYING"):sh?"MAIN SHIP":"SHIPS"}</span>
        ${sh?`<b>${esc(sh.name)}${sh.model?` <em>${esc(sh.model)}</em>`:""}</b>${sh.where?`<small>◆ ${esc(sh.where)}</small>`:""}`:`<b class="muted">${me?"No ships added yet":"No ships in the org fleet"}</b>`}</div>
      <div class="ogx-plc-f ${opts.big?"":"x"}"><span>${n} ship${n===1?"":"s"} in org fleet</span><span>Joined ${new Date(m.joined*1000).toLocaleDateString([], {month:"short",year:"numeric"})}</span></div>
      ${opts.big?ogxPlacardActs(d,m):""}</div></div>`; }
// The rank on a member's placard: the org's own rank icon in a framed emblem (chevrons when the rank has none), the
// rank's name, and Owner above it for the owner. The icon also sits faintly behind the top of the card.
// A rank's emblem: its icon in a framed square, or chevrons (more for higher ranks) when it has no icon.
// Used on placards, the Ranks widget and the Ranks tab, so a rank looks the same everywhere.
function ogxRankTier(d,rk,owner){ const i=rk?(d.ranks||[]).indexOf(rk):-1; return owner||i===0?"own":i===1?"top":""; }
function ogxRankEmblem(d,rk,size=26){ const R=(d.ranks||[]), i=rk?R.indexOf(rk):-1;
  const lv=i<0?1:Math.max(1,Math.min(3,R.length-i>2?3:R.length-i)), px=Math.round(size*.78);
  return `<span class="ogx-rke" style="--s:${size+8}px">${rk?.icon?ogRankIcon(rk,size):""}<svg class="ogx-rkchev" viewBox="0 0 24 24" width="${px}" height="${px}" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${[0,1,2].slice(0,lv).map(k=>`<path d="M5 ${15-k*5}l7-4 7 4"/>`).join("")}</svg></span>`; }
function ogxRankPlate(d,m,rk){ const name=rk?.name||"Member";
  return `<span class="ogx-rkp ${ogxRankTier(d,rk,m.owner)}" title="${esc(m.owner?`Owner · ${name}`:name)}">${ogxRankEmblem(d,rk,26)}<span class="t">${m.owner?`<small>Owner</small>`:""}<b>${esc(name)}</b></span></span>`; }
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
  const stat=(n,t,c,tab)=>tab&&d.member?`<button type="button" class="ogx-stat" data-ogtab="${tab}" title="Open ${tab[0].toUpperCase()+tab.slice(1)}"><b class="${c||""}">${n}</b><span>${t}</span></button>`:`<div class="ogx-stat"><b class="${c||""}">${n}</b><span>${t}</span></div>`;
  const upb=typeof upBackBtn==="function"?upBackBtn("orgs",true):"";
  return `<header class="ogx-hero">${o.banner?`<div class="ogx-hero-bg img" style="background-image:url('${esc(o.banner)}')"></div>`:`<div class="ogx-hero-bg"></div>`}
    <div class="ogx-hero-in">${upb?`<div style="margin-right:6px">${upb}</div>`:""}${ogLogo(o)}<div class="ogx-hero-t"><div class="ogx-hero-n"><h1 ${o.verified&&o.rsi_url?`class="ogx-hlink" data-ogurl="${esc(o.rsi_url)}" title="Open ${esc(o.tag)} on RSI"`:""}>${esc(o.name)}</h1><span class="ogx-tag">${esc(o.tag)}</span>${ogVer(o)}</div>
      ${o.slogan?`<div class="ogx-slogan">${esc(o.slogan)}</div>`:""}
      ${d.member?`<div class="ogx-sub">Your rank: ${ogRankIcon((d.ranks||[]).find(r=>r.id===d.my_rank),14)} <b>${esc(o.my_rank||"")}</b>${new Set(d.perms||[]).has("owner")?" · Owner":""}</div>`:`<div class="ogx-sub">${o.recruiting?"Recruiting":"Invite only"}</div>`}</div>
      <div class="ogx-hero-stats">${o.members!=null?stat(o.members,"Members","","members"):""}${d.member?stat(online,"Online","g","members"):d.public?(d.public.online!=null?stat(d.public.online,"Online","g"):"")+(d.public.playing?stat(d.public.playing,"In game","c"):"")+(d.public.ships?stat(d.public.ships,"Ships"):""):""}${fl?stat(fl.ships.length,"Ships","","fleet"):""}${d.member&&S.og.sq?stat(squads,"Squads up","","squads"):""}
        ${o.verified&&o.rsi_url?`<button class="btn og-rsi-btn" data-ogurl="${esc(o.rsi_url)}" title="View ${esc(o.tag)} on RSI" aria-label="View ${esc(o.tag)} on RSI">${RSI_ICON}</button>`:""}
        ${d.member&&!ogxPageEditor(d)?`<button class="btn small ghost danger" data-ogleave="1">${S.og.arm==="leave"?"Leave? Click again":"Leave org"}</button>`:""}</div></div></header>`; }
function ogxTabs(d,t){ const reqs=(d.pending||[]).filter(p=>p.kind==="request").length, sqInv=(S.og.sq?.invites||[]).length;
  const tabs=[["overview","Dashboard"],["members","Members",reqs],["fleet","Fleet"],["bank","Bank &amp; Stores",S.og.bkOrg===d.org?.id?(S.og.bk?.todo||[]).length:0],["squads","Squads",sqInv],["ranks","Ranks"],["calendar","Calendar"],...(ogxPageEditor(d)?[["settings","Org Page"]]:[])];
  const fm=S.og.flShare;
  return `<nav class="ogx-tabs">${tabs.map(([k,n,c])=>`<button data-ogtab="${k}" class="${t===k?"on":""}">${n}${c?`<i>${c}</i>`:""}</button>`).join("")}
    ${fm?`<label class="ogx-share" title="Your orgs' members see the ship you're in and where you are, while Star Citizen and Quantum run. Kept in the server's memory only, never saved."><input type="checkbox" data-oflshare ${fm.org_share!==false?"checked":""}><span class="ogx-sw"></span>Sharing my ship &amp; location</label>`:""}</nav>`; }

// ---- Overview: who's on and in what, the next operation, fleets, your squad
function ogxOverviewParts(d,up){ const on=(d.members||[]).filter(m=>ogxStatus(m).on), playing=on.filter(m=>ogxStatus(m).playing).length;
  const fl=S.og.fl&&!S.og.fl.error?S.og.fl:null, nx=up[0];
  const onl=on.length?`<div class="ogx-plc-grid">${on.slice(0,9).map(m=>ogxPlacard(d,m)).join("")}</div>${on.length>9?`<a class="ogx-more" data-ogtab="members">+ ${on.length-9} more online</a>`:""}`
    :`<div class="ogx-empty">Nobody's online right now.</div>`;
  const fleets=fl&&fl.groups.length?`<div class="ogx-fl-row">${fl.groups.map(g=>{ const ss=fl.ships.filter(s=>s.group===g.id), r=ss.filter(s=>s.status==="ready"&&!s.loan).length;
      return `<div class="ogx-fl" data-ogxfleet="${g.id}" title="Open ${esc(g.name)}" role="button" tabindex="0"><div class="ogx-fl-in"><div class="ogx-fl-h"><b>${esc(g.name)}</b>${g.purpose?`<span class="ogx-pp">${esc(g.purpose)}</span>`:""}</div>
        <div class="ogx-fl-ships" style="--n:${Math.min(ss.length,3)+(ss.length>3?1:0)}">${ss.slice(0,6).map((s,i)=>{ const p=s.photo||ogxVehPhoto(s.full)||ogxVehPhoto(s.name); return `<span class="${i>2?"nw":""}" title="${esc(s.nickname||s.name)} · ${esc(oflPerson(fl,s.owner).name)}">${p?`<img src="${esc(p)}" alt="" loading="lazy" onerror="this.remove()">`:oflShipIcon(s.name)}<em>${esc(s.nickname||s.name)}<small>${esc(oflPerson(fl,s.owner).name)}</small></em></span>`; }).join("")}${ss.length>6?`<span class="more nmore">+${ss.length-6}</span>`:""}${ss.length>3?`<span class="more wmore">+${ss.length-3}</span>`:""}</div>
        <div class="ogx-ready"><div class="ogx-bar"><i style="width:${ss.length?r/ss.length*100:0}%"></i></div><span><b>${r}/${ss.length}</b> ready</span></div>
        <div class="ogx-fl-x"><span><small>Ships</small><b>${ss.length}</b></span><span><small>Available</small><b>${r}</b></span><span><small>Loaned Out</small><b>${ss.filter(s=>s.loan).length}</b></span></div></div></div>`; }).join("")}</div>`
    :`<div class="ogx-empty">${fl?"No fleets yet. Group ships for an operation, a wing or a squad under Fleet.":"Loading the fleet…"}</div>`;
  const coming=up.slice(nx?1:0,5).map(e=>{ const dt=new Date(e.starts*1000); return `<div class="ogx-ev" data-ogxev="${e.id}"><div class="ogx-evd">${dt.toLocaleDateString([], {weekday:"short"})}<b>${dt.getDate()}</b></div>
      <div><b>${esc(e.title)}</b><small>${esc(e.kind||"Other")} · ${dt.toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})} · ${e.going.length} going</small></div></div>`; }).join("");
  return {
    online:`<div class="ogx-card"><div class="ogx-ch"><h3 class="ogx-hlink" data-ogtab="members" title="Open Members">Online now</h3><span class="ogx-pill">${on.length} online · ${playing} in game</span><a class="ogx-link" data-ogtab="members">Members →</a></div>${onl}</div>`,
    fleets:`<div class="ogx-card"><div class="ogx-ch"><h3 class="ogx-hlink" data-ogxfleet="" title="Open Fleets">Fleets</h3>${fl?`<span class="ogx-pill">${fl.groups.length} fleet${fl.groups.length===1?"":"s"} · ${fl.ships.length} ships</span>`:""}<a class="ogx-link" data-ogtab="fleet">Fleet →</a></div>${fleets}</div>`,
    nextop:nx?ogxOpCard(d,nx):`<div class="ogx-card"><div class="ogx-ch"><h3 class="ogx-hlink" data-ogtab="calendar" title="Open Calendar">Next operation</h3><a class="ogx-link" data-ogtab="calendar">Calendar →</a></div><div class="ogx-empty">Nothing planned yet.${new Set(d.perms).has("events")?` <a class="ogx-link inl" data-ogxnewev="1">Plan one</a>`:""}</div></div>`,
    coming:`<div class="ogx-card"><div class="ogx-ch"><h3 class="ogx-hlink" data-ogtab="calendar">Coming up</h3><a class="ogx-link" data-ogtab="calendar">Calendar →</a></div>${coming||`<div class="ogx-empty">Nothing else planned.</div>`}</div>`,
    squad:ogxSquadMini(d)||`<div class="ogx-card"><div class="ogx-ch"><h3 class="ogx-hlink" data-ogtab="squads" title="Open Squads">Your squad</h3></div><div class="ogx-empty">Loading…</div></div>`,
    about:`<div class="ogx-card"><div class="ogx-ch">${ogxPageEditor(d)?`<h3 class="ogx-hlink" data-ogtab="settings" title="Edit it under Org Page">About</h3><a class="ogx-link" data-ogtab="settings">Edit →</a>`:`<h3>About</h3>`}</div><div class="ogx-about ${S.og.aboutOpen?"open":""}">${ogAboutHtml(d.org)}</div><a class="ogx-link inl" data-ogxabout="1">${S.og.aboutOpen?"Show less":"Read more"}</a></div>` }; }
function ogxOverviewHtml(d,up){ if(typeof ogDashHtml==="function") return ogDashHtml(d,up);
  const x=ogxOverviewParts(d,up);
  return `<div class="ogx-deck"><section class="ogx-col">${x.online}${x.fleets}</section><section class="ogx-col">${x.nextop}${x.coming}</section><section class="ogx-col ogx-side">${x.squad}${x.about}</section></div>`; }

// ---- the next operation: who's going, how many ships and seats, who's on right now
function ogxOpCard(d,e){ const dt=new Date(e.starts*1000), left=e.starts-Date.now()/1000, perms=new Set(d.perms);
  const inH=left<=0?"happening now":left<3600?`in ${Math.max(1,Math.round(left/60))} min`:left<86400?`in ${Math.floor(left/3600)} h ${Math.round(left%3600/60)} min`:`in ${Math.round(left/86400)} days`;
  const sl=e.slots||[], seats=sl.reduce((a,s)=>a+s.seats,0), filled=sl.reduce((a,s)=>a+s.people.length,0);
  const byName={}; for(const s of e.ships||[]) (byName[s.name]=byName[s.name]||[]).push(s.owner);
  const goingOn=e.going.filter(n=>(d.members||[]).some(m=>m.name===n&&ogxStatus(m).on)).length;
  const tile=(n,t,c)=>`<div><b class="${c||""}">${n}</b><span>${t}</span></div>`;
  return `<div class="ogx-card ogx-op"><div class="ogx-ch"><h3 class="ogx-hlink" data-ogxev="${e.id}" title="Open it in the Calendar">Next operation</h3><span class="ogx-pill warn">${inH}</span></div>
    <span class="ogx-pp">${esc(e.kind||"Other")}</span><h2 class="ogx-op-t">${esc(e.title)}</h2>
    <div class="muted">${dt.toLocaleDateString([], {weekday:"short",day:"numeric",month:"short"})} · ${dt.toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})} · ${ogDur(e.minutes||60)}${e.location?` · ◆ ${esc(e.location)}`:""}</div>
    <div class="ogx-op-n">${tile(e.going.length+(e.max?`<small>/${e.max}</small>`:""),"going")}${tile(e.maybe.length,"maybe")}${tile((e.ships||[]).length,"ships available","c")}${seats?tile(seats-filled,"seats open",seats-filled?"warn":"g"):tile(goingOn,"going & online now","g")}</div>
    ${typeof ogPayGoalsHtml==="function"?ogPayGoalsHtml(e):""}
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
const SQ_SHORT={hp:"HP",o2:"O2",shields:"SHIELD",hull:"HULL",h:"H2 FUEL",q:"QT FUEL",food:"FOOD",drink:"WATER",boost:"BOOST"};
const SQ_RING=["hp","o2","shields","hull","h","q","boost","food","drink"];
// the same icons as your own player stats (telemetry.js TL_IC), coloured per stat
const SQ_IC={hp:"hp",o2:"o2",shields:"shield",hull:"hull",h:"h2",q:"qt",food:"food",drink:"drink",speed:"speed",boost:"boost"};
// Squad stat icons, from the game's own UI icons (inline; fill is currentColor so each takes its stat's colour).
// The ship's own picture still shows on mates' cards and the map; this one is only for the stat's name.
const SQ_SVG={
  heading:'<svg class="tl-ic sqi" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 5l3 8h-6z" fill="currentColor"/></svg>',
  flight:'<svg class="tl-ic sqi" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M3 18h18"/><path d="M5 14l5-1 6-6 2 1-3 6 4 1-1 2-13-1z" fill="currentColor" stroke="none"/></svg>',
  warn:'<svg class="tl-ic sqi" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h3M7 14h3M14 10h3M14 14h3"/></svg>',
  cm:'<svg class="tl-ic sqi" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="6" cy="17" r="2.4"/><circle cx="12" cy="12" r="2.4"/><circle cx="18" cy="7" r="2.4"/><path d="M3 21l3-4M9 15l3-3M15 10l3-3" stroke="currentColor" stroke-width="1.4" fill="none" opacity=".6"/></svg>',
  mode:'<svg class="tl-ic sqi" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><rect x="2.5" y="4" width="19" height="7" rx="3.5"/><circle cx="17.5" cy="7.5" r="2" fill="currentColor" stroke="none"/><rect x="2.5" y="13" width="19" height="7" rx="3.5"/><circle cx="6.5" cy="16.5" r="2" fill="currentColor" stroke="none"/></svg>',
  o2:'<svg class="tl-ic sqi" viewBox="0 0 49.7 40.3" fill="currentColor" aria-hidden="true"><path d="M24.6,2c0.5,0,0.9,0.1,1.4,0.2c0.3,0.1,0.5,0.8,0.5,1.3c0,3.6,0.1,7.3,0,10.9c0,1,0.3,1.7,1.2,2.2 c0.5,0.3,1,0.6,1.7,1.1c0-0.9,0-1.7,0-2.5c0-0.8,0-1.6,0.1-2.4c0.3-1.9,1.4-3.1,3.2-3.7c0.7-0.2,1.4-0.4,2.1-0.4 c1.2,0,2.3,0.4,3.1,1.5c1.7,2.3,3.3,4.7,4.7,7.2c2.3,4.1,4,8.5,5,13.1c0,0.1,0.5,2-0.5,3.8c-1.1,2.4-3.7,3.9-6.3,3.9 c-0.5,0-0.9,0-1.4-0.1c-1.7-0.4-3.4-0.8-5.1-1.4c-2.8-0.9-4.6-2.9-4.8-5.9c-0.1-2.1,0-6.4,0-6.4l0-2.8c-1.6-1.1-3-2-4.6-3 c-1.5,1-3,2-4.6,3l0,2.9c0,0,0.1,4.8-0.2,7.2c-0.3,2.7-2.2,4.3-4.8,5.1c-1.6,0.5-3.2,0.9-4.8,1.3c-0.5,0.1-1,0.1-1.5,0.1 c-4.2,0-8.1-3.5-6.7-8.7C4,23,6.9,17,10.7,11.4c1.3-1.9,2.9-2.7,4.5-2.7c0.9,0,1.7,0.2,2.5,0.6c1.8,0.9,2.5,2.5,2.6,4.4 c0,1.2,0,2.4,0,3.9c0.9-0.7,1.8-1.2,2.5-1.8c0.3-0.2,0.3-0.8,0.3-1.2c0-3.7,0-7.4,0-11.1c0-0.6,0-1.3,0.6-1.4C24,2,24.3,2,24.6,2 M24.6,0c-0.5,0-0.9,0-1.3,0.1c-1,0.2-2.2,1-2.2,3.3l0,0.1l0,1.6c0,1.5,0,3.1,0,4.6c-0.6-0.9-1.4-1.6-2.5-2.2 c-1.1-0.6-2.3-0.9-3.4-0.9c-2.4,0-4.6,1.3-6.1,3.6C4.9,16.4,2.1,22.6,0.4,29c-0.8,2.8-0.3,5.6,1.4,7.7c1.7,2.2,4.4,3.5,7.3,3.5 c0.6,0,1.3-0.1,1.9-0.2c1.5-0.3,3.1-0.7,5-1.3c3.6-1.1,5.8-3.5,6.2-6.8c0.3-2.5,0.2-7.2,0.2-7.4l0-1.8l0.7-0.4l1.9-1.3l1.6,1.1 l0.9,0.6l0,1.7c0,0.4-0.1,4.5,0,6.6c0.2,3.7,2.4,6.4,6.1,7.7c1.9,0.6,3.7,1.1,5.4,1.4c0.6,0.1,1.2,0.2,1.8,0.2c3.5,0,6.7-2,8.1-5 c1.2-2.2,0.8-4.5,0.7-5.2c-1.2-5-2.9-9.6-5.2-13.6c-1.6-2.9-3.2-5.3-4.8-7.5c-1.1-1.5-2.8-2.3-4.7-2.3c-0.9,0-1.8,0.2-2.7,0.5 c-1.5,0.5-2.7,1.4-3.5,2.5c0-1.9,0-3.9,0-6.3c0-0.1,0-2.7-2-3.2C25.9,0.1,25.3,0,24.6,0L24.6,0z"/></svg>',
  food:'<svg class="tl-ic sqi" viewBox="0 0 128 128" fill="currentColor" aria-hidden="true"><path d="M42.5,76.2c-0.3-0.4-0.9-0.9-1.3-1.1c0,0-0.1,0-0.1,0H37c-0.3,0-1,0.6-1.4,1.1v1.7h6.9L42.5,76.2 C42.5,76.2,42.5,76.2,42.5,76.2z M45.8,18.9h-5.7V23h5.7c0.1,0,0.7-0.5,0.9-0.9v-2.4C46.5,19.4,46,18.9,45.8,18.9z M45.9,26.9h-5.7 v4.1h5.7c0.1,0,0.7-0.4,0.9-0.9c0,0,0,0,0-0.1v-2.3C46.5,27.4,46,27,45.9,26.9z M45.9,26.9h-5.7v4.1h5.7c0.1,0,0.7-0.4,0.9-0.9 c0,0,0,0,0-0.1v-2.3C46.5,27.4,46,27,45.9,26.9z M45.8,18.9h-5.7V23h5.7c0.1,0,0.7-0.5,0.9-0.9v-2.4C46.5,19.4,46,18.9,45.8,18.9z M42.5,76.2c-0.3-0.4-0.9-0.9-1.3-1.1c0,0-0.1,0-0.1,0H37c-0.3,0-1,0.6-1.4,1.1v1.7h6.9L42.5,76.2C42.5,76.2,42.5,76.2,42.5,76.2z M42.5,76.2c-0.3-0.4-0.9-0.9-1.3-1.1c0,0-0.1,0-0.1,0H37c-0.3,0-1,0.6-1.4,1.1v1.7h6.9L42.5,76.2C42.5,76.2,42.5,76.2,42.5,76.2z M45.8,18.9h-5.7V23h5.7c0.1,0,0.7-0.5,0.9-0.9v-2.4C46.5,19.4,46,18.9,45.8,18.9z M45.9,26.9h-5.7v4.1h5.7c0.1,0,0.7-0.4,0.9-0.9 c0,0,0,0,0-0.1v-2.3C46.5,27.4,46,27,45.9,26.9z M45.9,26.9h-5.7v4.1h5.7c0.1,0,0.7-0.4,0.9-0.9c0,0,0,0,0-0.1v-2.3 C46.5,27.4,46,27,45.9,26.9z M45.8,18.9h-5.7V23h5.7c0.1,0,0.7-0.5,0.9-0.9v-2.4C46.5,19.4,46,18.9,45.8,18.9z M42.5,76.2 c-0.3-0.4-0.9-0.9-1.3-1.1c0,0-0.1,0-0.1,0H37c-0.3,0-1,0.6-1.4,1.1v1.7h6.9L42.5,76.2C42.5,76.2,42.5,76.2,42.5,76.2z M48.9,49.7 l21.5-12.4V12.4L48.9,0L27.4,12.4v24.9l10.6,6.1l-3.6,7.3l-6-3.5L2.1,62.4v30.4L28.4,108l15.1-8.7l5.8,6.2l-3.1,1.8v13.8l12,6.9 l12-6.9v-13.8l-12-6.9l-4.8,2.8L47.5,97l7.2-4.2V62.4L38.3,53l3.6-7.3L48.9,49.7z M53.4,14.9h8.5V35h-4.4V18.9h-4.1V14.9z M28.4,68.6H16.4v5.6h11.3V79H16.4v10.3h-5.4V63.6h17.5V68.6z M41.1,70.4c1.2,0,2.5,0.4,3.5,1c0.7,0.5,1.9,1.6,2.3,2.1 c0.6,0.7,0.9,1.7,0.9,2.8v6.1H35.6v1.3c0.4,0.6,1.2,1.2,1.4,1.2h4.3c0.2,0,1-0.6,1.4-1c0.1-0.1,0.1-0.1,0.1-0.1l0.1-0.2l0.3,0.1 l4.6,1.3l-0.2,0.4c-0.5,1.1-2.2,2.8-3,3.3c-1,0.6-2.3,1-3.4,1H37c-1.3,0-2.6-0.3-3.5-0.9c-0.7-0.5-1.9-1.6-2.2-2.1 c-0.6-0.8-0.9-1.8-0.9-2.8v-7.5c0-1,0.3-2,0.9-2.8c0.4-0.5,1.5-1.6,2.2-2.1c0.9-0.6,2.3-1,3.5-1H41.1z M35.8,35V14.9h10.1 c0.9,0,1.9,0.3,2.7,0.8c0.5,0.4,1.6,1.4,1.9,1.8c0.6,0.7,0.7,1.6,0.7,2.2v2.4c0,1.4-0.6,2.2-1.2,2.8c0.7,0.7,1.2,1.4,1.2,2.8v2.5 c0,0.8-0.2,1.6-0.7,2.2l0,0c-0.3,0.4-1.4,1.5-1.9,1.8c-0.7,0.5-1.8,0.8-2.7,0.8H35.8z M46.8,30.2C46.8,30.2,46.8,30.2,46.8,30.2 l0-2.4c-0.3-0.4-0.8-0.9-1-0.9h-5.7v4.1h5.7C46,31,46.6,30.6,46.8,30.2z M46.8,22.2v-2.4c-0.3-0.5-0.8-0.9-1-0.9h-5.7V23h5.7 C46,23,46.6,22.6,46.8,22.2z M35.6,76.2v1.7h6.9v-1.6c0,0,0-0.1,0-0.1c-0.3-0.4-0.9-0.9-1.3-1.1c0,0-0.1,0-0.1,0H37 C36.7,75.1,36,75.6,35.6,76.2z M42.5,76.2c-0.3-0.4-0.9-0.9-1.3-1.1c0,0-0.1,0-0.1,0H37c-0.3,0-1,0.6-1.4,1.1v1.7h6.9L42.5,76.2 C42.5,76.2,42.5,76.2,42.5,76.2z M45.8,18.9h-5.7V23h5.7c0.1,0,0.7-0.5,0.9-0.9v-2.4C46.5,19.4,46,18.9,45.8,18.9z M45.9,26.9h-5.7 v4.1h5.7c0.1,0,0.7-0.4,0.9-0.9c0,0,0,0,0-0.1v-2.3C46.5,27.4,46,27,45.9,26.9z M45.9,26.9h-5.7v4.1h5.7c0.1,0,0.7-0.4,0.9-0.9 c0,0,0,0,0-0.1v-2.3C46.5,27.4,46,27,45.9,26.9z M45.8,18.9h-5.7V23h5.7c0.1,0,0.7-0.5,0.9-0.9v-2.4C46.5,19.4,46,18.9,45.8,18.9z M42.5,76.2c-0.3-0.4-0.9-0.9-1.3-1.1c0,0-0.1,0-0.1,0H37c-0.3,0-1,0.6-1.4,1.1v1.7h6.9L42.5,76.2C42.5,76.2,42.5,76.2,42.5,76.2z M42.5,76.2c-0.3-0.4-0.9-0.9-1.3-1.1c0,0-0.1,0-0.1,0H37c-0.3,0-1,0.6-1.4,1.1v1.7h6.9L42.5,76.2C42.5,76.2,42.5,76.2,42.5,76.2z M42.5,76.2c-0.3-0.4-0.9-0.9-1.3-1.1c0,0-0.1,0-0.1,0H37c-0.3,0-1,0.6-1.4,1.1v1.7h6.9L42.5,76.2C42.5,76.2,42.5,76.2,42.5,76.2z M91.6,120.6C91.6,120.6,91.5,120.6,91.6,120.6c2.9-3.5,8-10,12.2-18.5c4.6-3.3,17.6-14.1,19.5-29.4C120.4,84.5,110.6,93.4,106,97 c3.1-7.6,5.3-16.4,5-25.8c1.5-2.5,7.2-13,4-23.2c1.7,8.8-3,16.5-4.4,18.6c-1.4-11.4-6.8-23.7-18.8-35.8 c9.4,12.6,13.6,24.5,14.6,35.4c-9-17.1-25.7-20.6-26.4-20.8c0.6,0.2,21.4,8.1,26.6,28.2c-0.4,8.5-2.6,16.3-5.7,23 c-4.4-27.1-28-33.2-28-33.2s25,12,25,39c-3.4,6-7.2,10.9-10.5,14.6c-6.2-5.9-17.4-19-17.4-37.5c0-29.7,13.6-37.8,6.7-61.4 c4.1,2.4,41.1,13.8,47.2,52.2S91.6,120.6,91.6,120.6z"/></svg>',
  place:'<svg class="tl-ic sqi" viewBox="0 0 64 64" fill="currentColor" aria-hidden="true"><path d="M45.7,10.5C42.1,6.4,37,4.4,32,4.4s-10.1,2-13.7,6.1 C13,16.3,12.2,24.8,16,31.7l16,28.1l16-28.1c1.6-2.8,2.4-5.9,2.4-9.1C50.4,18.4,48.8,13.9,45.7,10.5z M32,34.3 c-6.3,0-11.5-5.3-11.5-11.5S25.7,11.3,32,11.3s11.5,5.3,11.5,11.5C43.5,29.3,38.3,34.3,32,34.3z"/></svg>',
  shields:'<svg class="tl-ic sqi" viewBox="0 0 800 800" fill="currentColor" aria-hidden="true"><path d="M629.3,169.2L423.6,84l-24-9.8L376.4,84l-205.6,85.2l-37.6,15.9v195.8c0,104.4,51.4,200.7,137.4,259 l95.4,63.6l34,23.3l34.3-23.2l95-63.2c86-58.3,137.4-154.6,137.4-259V185.6L629.3,169.2z M605.5,380.9c0,83.6-41.2,161.5-110.6,208 l-94.6,62.8V140.3l205.1,85.2V380.9z"/></svg>',
  hp:'<svg class="tl-ic sqi" viewBox="0 0 64 64" fill="currentColor" aria-hidden="true"><path d="M56,31.2h-9.2l-5-6.3l-4.6,8.6l-6.5-13.7l-6.3,11.9l-4.3-6.1l-5.4,5.6H8C3.3,26,3.5,17.8,8.5,12.8 c2.6-2.6,6-3.9,9.5-3.9c3.4,0,6.8,1.3,9.5,3.9l4.6,4.6l4.6-4.6c5.3-5.2,13.7-5.2,18.9,0C60.5,17.8,60.7,26,56,31.2z"/><polygon points="44.8,35.3 51.9,35.3 32,55.2 12.1,35.3 16.6,35.3 19.8,31.9 25,39.4 30.6,28.8 37.1,42.5 42.5,32.3"/></svg>',
  q:'<svg class="tl-ic sqi" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M1.926 4.506c.53-.923 1.707-1.2 3.575-.83.254-.808.6-1.454 1.015-1.915C6.954 1.254 7.44 1 7.992 1c1.084 0 1.915.9 2.514 2.675 1.845-.369 3.045-.092 3.575.83.53.923.162 2.1-1.084 3.507.577.645.969 1.268 1.153 1.845.208.622.185 1.176-.069 1.637-.392.646-1.107.992-2.19.992a6.2 6.2 0 0 1-1.362-.162C9.93 14.102 9.1 15 8.015 15c-.53 0-1.038-.254-1.476-.761-.415-.461-.76-1.107-1.015-1.937-.507.092-.968.16-1.383.16-1.084 0-1.822-.322-2.168-.99-.277-.462-.323-1.016-.093-1.638.185-.577.577-1.2 1.154-1.846-1.292-1.406-1.638-2.56-1.108-3.482m10.38 6.804c.391-.07.645-.185.76-.392q.174-.278-.069-.83c-.161-.393-.438-.808-.83-1.27-.277.278-.669.577-1.13.946-.046.508-.139.992-.23 1.454.576.115 1.083.138 1.498.092m-5.698.738c.185.576.416 1.015.67 1.36.253.3.484.462.691.462.23 0 .462-.162.715-.461.254-.323.485-.785.67-1.361l-1.385-.53zm-.392-1.43.07.3.3-.093zm3.46.3.07-.3-.185.115-.185.092zM6.424 5.29l.184-.115-.3-.093-.069.3zm2.952-.115.37.207-.07-.3zm.554 3.967v-2.26l-.946-.577c-.07-.046-.415-.208-.992-.53-.53.3-.876.484-.991.53l-.946.576a9 9 0 0 0-.07 1.13q0 .59.07 1.108c.438.3.761.484.946.6l.991.53zm1.2-1.338v.415l.253-.207zm1.867-1.868c.162-.37.185-.646.07-.854-.093-.184-.347-.323-.762-.369-.415-.069-.922-.046-1.499.07.092.46.162.945.23 1.476.439.3.808.622 1.131.922q.588-.657.83-1.245M8.684 2.638c-.253-.323-.484-.485-.715-.485-.207 0-.461.162-.692.485-.253.322-.484.76-.669 1.337l1.361.53 1.384-.53C9.17 3.4 8.938 2.96 8.684 2.638M3.68 11.31c.415.046.923.023 1.5-.093a9 9 0 0 1-.231-1.453c-.461-.346-.83-.668-1.153-.945-.392.461-.646.876-.808 1.268q-.242.554-.069.83c.116.208.37.324.761.393m.923-3.298.254.207-.023-.207.023-.208zm.576-3.206a6.4 6.4 0 0 0-1.06-.116c-.646 0-1.061.139-1.2.415-.115.185-.092.485.07.854.16.392.415.807.807 1.245.369-.323.76-.622 1.153-.922.023-.392.115-.877.23-1.476"/></svg>',
  h:'<svg class="tl-ic sqi" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M12.899 1H6.765L4.94 2.825h-.403l-.149-.133V2.47l-.568-.572h-.209L2 3.51v.226l.572.552h.234l.132.132v.403l-.306.306v8.793L3.712 15h9.187L14 13.906V2.156zM8.305 13.38a2.988 2.988 0 0 1-2.303-4.9c1.284-1.475 1.361-3.094 2.71-4.028-.403 1.57.842 2.819 1.865 4.027a2.989 2.989 0 0 1-2.288 4.906zM13.25 2.854H5.995L7.127 1.72h5.567l.556.532zM8.14 7.356A5.9 5.9 0 0 0 9.232 8.89c.117.133.233.262.346.403a1.667 1.667 0 1 1-2.55 0 6.5 6.5 0 0 0 1.056-1.809zm.165-1.12c-.56.656-.696 1.776-1.582 2.795a2.066 2.066 0 1 0 3.166 0c-.71-.842-1.584-1.587-1.584-2.795"/></svg>',
  auec:'<svg class="tl-ic sqi" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4.325 14.205c.034-.162.065-.325.103-.486.046-.19.052-.374.017-.57a7 7 0 0 1-.092-1.81c.01-.124.012-.25.018-.375-.153.17-.274.343-.39.52a.3.3 0 0 0-.03.131c-.034.886.084 1.75.374 2.59m15.383.011c.016-.05.035-.099.049-.15.2-.708.276-1.43.313-2.165.02-.41-.223-.65-.421-.937a1 1 0 0 0-.004.255c.059.613.05 1.227-.074 1.829-.085.413.047.782.137 1.168M5.733 16.9c-.036-.197-.071-.352-.09-.51a1.6 1.6 0 0 0-.214-.591 14 14 0 0 1-.552-1.124c-.122-.278-.206-.572-.32-.896l-.162.744c.308.87.87 1.88 1.338 2.377m12.578-.03q.028-.027.052-.057c.479-.619.847-1.3 1.157-2.018.156-.362-.036-.658-.08-.984-.191.653-.422 1.285-.787 1.85-.243.377-.295.787-.341 1.21ZM16.922 5.926l-.014.027.072.062a7.2 7.2 0 0 1 1.416 1.614c.197.314.519.447.802.644a7.4 7.4 0 0 0-1.569-2.192zM4.792 8.263l.03.03c.132-.093.261-.194.4-.279.174-.107.299-.253.41-.423a7.4 7.4 0 0 1 1.367-1.554l.133-.12-.756.162A7.9 7.9 0 0 0 4.79 8.263Zm-1.253 2.392c-.016.013-.031.018-.035.029q-.01.027-.012.057c-.093.857-.094 1.712.054 2.564.045.26.328.654.569.798 0-.013.005-.027.002-.038A8.2 8.2 0 0 1 3.82 11.5a.4.4 0 0 0-.018-.135q-.128-.354-.263-.71M4.581 7.59a8 8 0 0 0-1.02 2.716l.265.72c.112-.8.289-1.57.616-2.293.171-.376.134-.756.14-1.143Zm14.835.002c0 .151.004.302 0 .453-.008.23.058.439.135.655q.255.714.452 1.444c.078.286.107.585.166.916l.274-.755a7.9 7.9 0 0 0-1.027-2.713M5.05 12.79c.35 3.305 3.188 5.778 6.029 6.023v-.268c-3.205-.647-5.113-2.555-5.75-5.754zm7.766-7.486c3.207.639 5.12 2.55 5.758 5.752h.278c-.36-3.411-3.355-5.84-6.036-6.01zm-1.734-.277c-3.26.347-5.777 3.144-6.023 6.03h.268c.646-3.204 2.555-5.112 5.755-5.752zm7.493 7.769c-.65 3.208-2.56 5.112-5.755 5.748v.277c3.044-.306 5.7-2.886 6.032-6.025zm-6.62 5.397a6.27 6.27 0 0 0 6.263-6.276 6.265 6.265 0 0 0-6.26-6.258 6.27 6.27 0 0 0-6.276 6.264c-.001 3.457 2.816 6.274 6.272 6.27Zm-4.015.185-.08-.039.054.065c.08.139.166.273.235.416a.57.57 0 0 0 .328.3l1.475.554q.107.041.215.085l-.012.06c-.078-.007-.162.001-.233-.025-.494-.178-.984-.368-1.478-.545a2.7 2.7 0 0 0-.495-.128c-.175-.028-.355-.03-.533-.042.537.436 1.939 1.04 2.588 1.145.026.004.054.01.078.005.459-.101.816.148 1.227.341l-.782.467.014.041c.256.011.525.075.767.02.248-.057.47-.23.742-.37.39.42.885.462 1.44.313l-.805-.477c.252-.111.457-.22.675-.293.141-.047.3-.043.45-.058.118-.013.24-.003.352-.032a8.5 8.5 0 0 0 2.307-.983q.07-.047.14-.096c-.163-.015-.314.01-.465.01-.239-.001-.449.077-.668.167-.46.191-.933.351-1.403.518-.068.024-.148.013-.223.018l-.008-.058q.099-.041.198-.08c.468-.172.933-.355 1.405-.513.378-.126.46-.475.659-.76-.043-.005-.056-.01-.065-.007a3 3 0 0 0-.14.079 8.2 8.2 0 0 1-1.827.793c-.148.044-.293.12-.423.207a5.2 5.2 0 0 1-1.377.67.93.93 0 0 1-.568-.01 5 5 0 0 1-1.404-.705.8.8 0 0 0-.243-.131 8 8 0 0 1-2.117-.922m9.406-13.244L17.3 5.1l-.018.018.035.047c.045.117.094.233.135.352.082.243.226.439.41.622.53.528.964 1.131 1.326 1.786.02.036.046.067.081.119v-.758a8.6 8.6 0 0 0-1.922-2.15Zm2.587 8.958c.121-.133.251-.259.359-.401a.8.8 0 0 0 .15-.312c.147-.744.164-1.495.111-2.25-.01-.157-.037-.313-.056-.47a5 5 0 0 0-.285.674.5.5 0 0 0-.027.175 8.4 8.4 0 0 1-.291 2.55l-.013.092zm-1.02 2.78c-.114.053-.227.11-.343.158-.244.1-.44.255-.62.452a7.7 7.7 0 0 1-1.662 1.364l-.145.092c.173.019.336-.009.498-.008.206.002.365-.082.524-.204a8.8 8.8 0 0 0 1.814-1.87l-.018-.017zM6.66 5.135a8.5 8.5 0 0 0-1.924 2.156v.776c.047-.078.08-.132.111-.187.338-.616.736-1.192 1.242-1.677.309-.296.462-.655.6-1.035l.045-.08zM5.497 16.908l.045.014.03-.034-.05-.01c-.49-.666-.912-1.372-1.188-2.153-.124-.35-.417-.545-.638-.808a.2.2 0 0 0 .002.105c.177.678.445 1.318.761 1.943.207.407.466.734.913.881.044.015.084.041.125.062m-.409-.036-.065-.042c.02.041.026.056.034.07a8.6 8.6 0 0 0 1.746 1.795c.276.21.69.308 1.063.245l-.07-.047a8.2 8.2 0 0 1-1.924-1.602.4.4 0 0 0-.12-.102c-.22-.109-.442-.212-.664-.317m15.237-2.95c-.164.166-.331.328-.49.5a.6.6 0 0 0-.12.201 8.4 8.4 0 0 1-1.262 2.284l.019.019.056-.038c.443-.153.799-.402.98-.859.066-.165.168-.316.243-.48.242-.524.46-1.058.568-1.63l.004-.005zm-1.57-5.72-.001-.01c-.007-.007 0 0 .006.008.033.072.062.146.097.216a7 7 0 0 1 .651 1.878c.07.375.336.618.512.922a7.6 7.6 0 0 0-.655-2.643c-.12-.079-.222-.152-.33-.217-.09-.056-.186-.103-.28-.153ZM5.227 8.189l-.586.382a7.5 7.5 0 0 0-.654 2.65c.173-.314.447-.561.517-.944.069-.37.187-.733.314-1.089.12-.336.282-.657.425-.984l.028-.025-.01-.013zm2.711 10.64.08.041-.053-.074q-.088-.155-.176-.312a1.8 1.8 0 0 0-.506-.578 7 7 0 0 1-1.375-1.387q-.045-.056-.093-.109.007.294.07.563a.66.66 0 0 0 .13.28 7.8 7.8 0 0 0 1.923 1.576m10.25-2.445-.002.038c-.014.338-.02.67-.288.946-.559.575-1.17 1.08-1.88 1.47.2-.285.304-.629.603-.851a7 7 0 0 0 1.569-1.605zM11.99 6.275c3.104.01 5.628 2.558 5.617 5.674a5.655 5.655 0 0 1-5.663 5.628c-3.124-.006-5.66-2.548-5.651-5.664.009-3.126 2.557-5.647 5.697-5.638M12.68 2c.037.011.073.03.11.033 1.583.123 3.06.583 4.405 1.425 2.607 1.631 4.175 3.97 4.69 7.007l.115.655v1.8c-.015.032-.037.062-.043.096-.107.555-.174 1.12-.322 1.664-1.052 3.879-4.445 6.79-8.419 7.25-.113.013-.48.046-.591.07h-1c-.033-.014-.569-.037-.602-.042-.231-.033-.464-.055-.693-.095-2.17-.38-4.026-1.357-5.55-2.947-1.457-1.52-2.343-3.329-2.665-5.411-.042-.275-.077-.55-.115-.825v-1.36c.012-.043.028-.086.034-.13.063-.427.1-.86.19-1.282a9.77 9.77 0 0 1 2.693-4.96c1.554-1.556 3.424-2.502 5.6-2.835.267-.04.535-.075.803-.113zm-.712 4.097c-3.21-.012-5.84 2.608-5.848 5.827-.008 3.188 2.613 5.82 5.805 5.83a5.84 5.84 0 0 0 5.855-5.817c.008-3.206-2.6-5.828-5.812-5.84m1.38.856v3.782h-.973V7.734h-.777v3.66h1.74v.967h-1.741v3.752h.767v-2.88h.981v3.665c-.904.278-1.812.228-2.73.01v-9.97a5.2 5.2 0 0 1 2.732.015Zm-3.246.136v9.633c-.834-.333-1.532-.824-2.08-1.506a6 6 0 0 1-.455-.67l-.14-.23-.072-.116a.53.53 0 0 1-.063-.264 777 777 0 0 1 0-4.04.6.6 0 0 1 .052-.248 5.2 5.2 0 0 1 .844-1.231c.016-.018.037-.031.08-.067v.218q-.002 2.61.005 5.22c0 .118.041.25.102.352.192.326.431.617.75.896V7.604zm3.763.052c1.36.452 2.804 1.882 3.12 3.596q-.048.008-.096.011h-.79c-.252-.747-.638-1.405-1.25-1.953v2.61h2.271v.956h-2.274v2.65a4.6 4.6 0 0 0 1.176-1.775h.923c-.048 1.177-1.72 3.066-3.08 3.47z" fill-rule="evenodd"/></svg>',
  hull:'<svg class="tl-ic sqi" viewBox="0 0 64 64" fill="currentColor" aria-hidden="true"><polygon points="24.32,50.02 24.32,56.28 31.13,58.11 31.13,46.56 33.42,45.4 34.34,48.75 36.93,49.87 39.52,48.75 40.44,45.4 42.73,46.56 42.73,58.11 49.54,56.28 49.54,50.02 47.1,46.87 47.1,41.68 46.29,40.01 47.51,39.14 49.18,40.26 61.13,41.94 61.13,30.5 59.3,29.07 57.93,33.45 43.79,23.58 40.39,2.89 33.47,2.89 30.06,23.53 34.84,26.94 36.93,28.41 40.74,31.11 36.93,33.75 34.84,35.23 27.32,40.51 27.22,40.62 26.71,41.68 26.71,46.87"/><polygon points="2.45,26.99 2.45,35.23 16.39,35.23 16.39,42.04 17.45,41.28 31.89,31.06 25.69,26.63 16.39,20.07 16.39,26.99"/></svg>',
  ship:'<svg class="tl-ic sqi" viewBox="0 0 64 64" fill="currentColor" aria-hidden="true"><path d="M32,0C14.3,0,0,14.3,0,32c0,17.7,14.3,32,32,32c17.7,0,32-14.3,32-32C64,14.3,49.7,0,32,0z M32,62.1 C15.4,62.1,1.9,48.6,1.9,32C1.9,15.4,15.4,1.9,32,1.9c16.6,0,30.1,13.5,30.1,30.1C62.1,48.6,48.6,62.1,32,62.1z"/><polygon points="52.7,31.2 52.7,40.6 42.4,39.1 40.9,38.2 39.9,38.9 40.6,40.4 40.6,44.7 42.7,47.4 42.7,52.7 36.9,54.3 36.9,44.5 34.9,43.5 34.2,46.3 32,47.3 29.8,46.3 29,43.5 27.1,44.5 27.1,54.3 21.3,52.7 21.3,47.4 23.4,44.7 23.4,40.4 24.1,38.9 23.1,38.2 21.6,39.1 11.3,40.6 11.3,31.2 12.9,30.2 13.9,33.6 26.2,25.4 29.1,8.3 34.9,8.3 37.8,25.4 50.1,33.6 51.1,30.2"/></svg>',
  temp:'<svg class="tl-ic sqi" viewBox="0 0 128 128" fill="currentColor" aria-hidden="true"><path d="M91.1,69.5l0.3,3.7L90,74.2l-3-1.5c-0.4-0.2-0.7-0.6-0.8-1l-1.4-5.6c0-0.1,0-0.1,0-0.2l-0.6-4.5 c0-0.1-0.1-0.3-0.1-0.4l-5.9-13.7c-0.1-0.2-0.2-0.5-0.2-0.8l-0.1-1.9c0-0.1,0-0.2-0.1-0.4l-1-4.5l-1.2,6.3c0,0.1,0,0.2,0,0.3 l0.5,10.3c0,0.2-0.1,0.3-0.1,0.5L77.6,76c0.1,0.4,0.1,0.9,0,1.3l-1,9.6c-0.1,0.7,0,1.4,0.2,2.1l1.2,4.9c0.1,0.5,0.2,0.9,0.2,1.4 l0.2,11.1c0,0.4,0,0.8-0.1,1.2l-1.2,6.6c0,0.1,0,0.2,0,0.3l1.1,7.1c0,0.5,0.2,0.9,0.5,1.2l3,2.9l-0.7,2.2h-7.5 c-0.5,0-0.9-0.2-1.2-0.5l-1.1-1.1l0.8-3.7c0-0.1,0-0.3,0-0.4l-1.2-10.8c0-0.4-0.1-0.8-0.2-1.3l-2.7-11.9c-0.1-0.4-0.1-0.8-0.2-1.3 l-0.1-8.6c0-0.3,0-0.6-0.1-0.9l-3.2-22.9h-1l-3.2,22.4C60,87.4,60,87.7,60,88l-0.1,8.6c0,0.4-0.1,0.8-0.2,1.3L57,109.7 c-0.1,0.4-0.1,0.8-0.2,1.3l-1.2,11.4c0,0.1,0,0.3,0,0.4l0.8,3.7l-1.1,1.1c-0.3,0.3-0.8,0.5-1.2,0.5h-7.5l-0.7-2.2l3-2.9 c0.3-0.3,0.5-0.8,0.5-1.2l1.1-7.7c0-0.1,0-0.2,0-0.3l-1.2-6.6c-0.1-0.4-0.1-0.8-0.1-1.2l0.2-11.1c0-0.5,0.1-0.9,0.2-1.4l1.2-4.9 c0.2-0.7,0.2-1.4,0.2-2.1l-1-9.6c0-0.4,0-0.9,0-1.3L51.8,57c0-0.1-0.1-0.2-0.1-0.4l0.5-10.3c0-0.1,0-0.2,0-0.3l-1-5.3l-0.8,3.5 c0,0.1,0,0.2-0.1,0.4l-0.1,1.9c0,0.3-0.1,0.5-0.2,0.8L44,61.1c-0.1,0.1-0.1,0.3-0.1,0.4L43.3,66c0,0.1,0,0.1,0,0.2l-1.4,5.6 c-0.1,0.4-0.4,0.8-0.8,1l-3,1.5l-1.5-0.9l0.3-3.7l-0.4-1l0.5-3.6c0.1-0.3,0.2-0.7,0.5-0.9l1.9-1.9c0.3-0.2,0.4-0.6,0.5-0.9l1.9-14.1 c0-0.3,0.2-0.7,0.3-0.9l1.6-2.5c0.1-0.2,0.2-0.4,0.3-0.6L48.8,26c0.1-0.2,0.2-0.4,0.4-0.5l1.6-0.9c0.2-0.2,0.4-0.4,0.7-0.6l7-2.5 c0.2-0.1,0.4-0.1,0.6-0.1h9.2c0.2,0,0.4,0,0.6,0.1l7,2.5c0.1,0,0.2,0.2,0.3,0.3c0.2,0,0.4,0,0.6,0.1l1.9,1c0.2,0.1,0.4,0.3,0.4,0.5 L84,43c0.1,0.2,0.2,0.4,0.3,0.6l1.6,2.5c0.2,0.3,0.3,0.6,0.3,0.9l1.9,14.1c0,0.4,0.2,0.7,0.5,0.9l1.9,1.9c0.2,0.2,0.4,0.6,0.5,0.9 l0.5,3.6L91.1,69.5z M57.5,14.1l0.7,0.2l0.8,2l2,2.2c0.2,0.3,0.6,0.4,1,0.4h3.6c0.4,0,0.7-0.2,1-0.4l2-2.2l0.7-2l0.8-0.2l0.7-2.2 l0.3-3.1l-0.7-0.7l-0.3-4.6c0-0.5-0.3-0.9-0.7-1.2l-2.4-1.7c-0.6-0.4-1.3-0.6-2-0.6h-2.6c-0.7,0-1.4,0.2-2,0.6l-2.4,1.7 c-0.4,0.3-0.6,0.7-0.7,1.2l-0.3,4.5l-0.6,0.8l0.3,3.1L57.5,14.1z"/></svg>',
  alt:'<svg class="tl-ic sqi" viewBox="0 0 64 64" fill="currentColor" aria-hidden="true"><path d="M6.8,32.1c0-6.8,2.6-13.1,7.5-17.9 c0.7-0.7,1-1.5,1-2.4c0-1.4-0.8-2.6-2.1-3.1s-2.7-0.3-3.6,0.7C3.4,15.4,0,23.5,0,32.1s3.4,16.7,9.5,22.7c0.6,0.6,1.5,0.9,2.3,0.9 c0.4,0,0.9-0.1,1.3-0.3c1.3-0.5,2.1-1.8,2.1-3.2c0-0.9-0.4-1.8-1-2.4C9.4,45.1,6.8,38.8,6.8,32.1z M12.4,53.7 c-0.2,0.1-0.9,0.3-1.5-0.3c-5.8-5.7-9-13.2-9-21.3s3.2-15.7,9-21.4c0.3-0.3,0.7-0.4,0.9-0.4c0.3,0,0.5,0.1,0.6,0.1 c0.4,0.2,0.9,0.6,0.9,1.4c0,0.4-0.2,0.7-0.5,1c-5.2,5.1-8,12-8,19.2s2.8,14,8,19.2c0.3,0.3,0.5,0.7,0.5,1.1 C13.3,53.1,12.8,53.5,12.4,53.7z"/><path d="M54.5,9.4c-1-1-2.4-1.2-3.6-0.7c-1.3,0.5-2.1,1.8-2.1,3.1c0,0.9,0.4,1.8,1,2.4 c4.8,4.7,7.4,11.1,7.4,17.9c0,6.7-2.6,13.1-7.4,17.8c-0.7,0.6-1,1.5-1,2.4c0,1.4,0.8,2.6,2.1,3.1c0.4,0.2,0.9,0.3,1.3,0.3 c0.8,0,1.7-0.3,2.3-1c6.1-6,9.5-14.1,9.5-22.7C64,23.5,60.6,15.4,54.5,9.4z M53.2,53.4c-0.6,0.6-1.3,0.4-1.5,0.3 c-0.4-0.2-0.9-0.6-0.9-1.4c0-0.4,0.2-0.7,0.5-1c5.2-5.1,8-11.9,8-19.2s-2.8-14.2-8-19.2c-0.3-0.3-0.5-0.6-0.5-1 c0-0.7,0.5-1.2,0.9-1.3c0.1,0,0.3-0.1,0.6-0.1s0.6,0.1,0.9,0.4C58.9,16.5,62,24,62,32.1S58.9,47.7,53.2,53.4z"/><path d="M38.6,34v1.8l2.5,3.1v3.4l-4.2-2.6c-0.5-0.3-0.9-1-0.9-1.6v-6.4c0-0.3-0.1-0.5-0.3-0.7l0,0 c-0.5-0.4-1.3-0.2-1.5,0.4l-0.7,1.9h-2.7l-0.7-2c-0.2-0.6-1-0.9-1.5-0.4l0,0c-0.2,0.2-0.3,0.4-0.3,0.7V38c0,0.6-0.3,1.3-0.9,1.6 l-4.2,2.6v-3.4l2.5-3.1v-1.8L24,32.5l-4.1,4V32l6.6-9.2c1.1-1.4,1.8-3,2.2-4.7l1.5-6c0.2-1,1.1-1.6,2-1.6l0,0c1,0,1.8,0.6,2,1.6 l1.5,6c0.4,1.7,1.2,3.3,2.2,4.7l6.6,9.2v4.5l-4.1-4L38.6,34z"/><path d="M31.7,55.7l-4.1-4.5c-0.2-0.2,0-0.4,0.2-0.4h8.5c0.2,0,0.3,0.3,0.2,0.4l-4.1,4.5 C32.2,55.9,31.8,55.9,31.7,55.7z"/><path d="M44.4,45.3H19.6c-0.8,0-1.4,0.6-1.4,1.4v0c0,0.8,0.6,1.4,1.4,1.4h24.9c0.8,0,1.4-0.6,1.4-1.4v0 C45.8,46,45.2,45.3,44.4,45.3z"/></svg>'
};
const sqIc=(k,c)=>{ const ic=SQ_SVG[k]||(typeof TL_IC!=="undefined"&&SQ_IC[k]?TL_IC[SQ_IC[k]]:""); return ic?`<span class="sq-ic" style="color:${c||sqCol(k,100)}">${ic}</span>`:""; };
const sqCol=(k,v)=>k==="hp"?(v<35?"#ff6b6b":"#3ccf6e"):k==="o2"?"#7fe7ff":k==="shields"?"#4b8dff":k==="hull"?(v<40?"#ffb454":"#c9d6ea"):k==="h"?"#4fd1ff":k==="q"?"#b98cff":k==="boost"?"#c79bff"
  :k==="place"?"#7fd3ff":k==="heading"?"#8cc4ff":k==="flight"?"#9fe0b4":k==="warn"?"#f6cf6d":k==="cm"?"#ff9b6b":k==="mode"?"#8cc4ff":k==="ship"||k==="alt"?"#c9d6ea":k==="temp"?"#ffb454":k==="auec"?"#f5c542":"#9dff7a";
// One fetch shared by everything that shows the squad (the map window, Social, the Org pages, the live stats): a
// request already on its way is reused, and an answer younger than maxAge ms is used as it is. Each part used to
// ask on its own timer, so two open at once doubled the server calls.
let sqLoading=null;
async function ogxSqLoad(maxAge=2500){ if(sqLoading) return sqLoading;
  if(S.og.sqAt&&Date.now()-S.og.sqAt<maxAge&&S.og.sq&&!S.og.sq.error) return S.og.sq;
  sqLoading=(async()=>{ let r; try{ r=await api().squad("",null); }catch(e){ r={ok:false,error:String(e)}; }
    S.og.sq=r.ok?r:(S.og.sq&&r.error&&!/doesn't have/.test(r.error)?S.og.sq:{error:r.error}); if(r.ok) S.og.sqAt=Date.now(); return r; })();
  try{ return await sqLoading; } finally{ sqLoading=null; } }
async function ogxSqDo(path,body,msg){ let r; try{ r=await api().squad(path,body||{}); }catch(e){ r={ok:false,error:String(e)}; }
  if(!r.ok){ toast(r.error); return null; } S.og.sq=r; S.og.sqAt=Date.now(); if(msg) toast(msg); ogRender(); ogPane(); return r; }
function ogxSqMate(p,see,mini){ const st=p.stats||{}, rings=SQ_RING.filter(k=>see.includes(k)&&st[k]!=null);
  const ship=see.includes("ship")&&st.ship?st.ship:null, where=see.includes("place")?[st.place,st.system].filter(Boolean).join(" · "):"";
  const photo=ship?ogxVehPhoto(ship):null, low=st.hp!=null&&st.hp<35&&see.includes("hp");
  const extra=[see.includes("speed")&&st.speed!=null?`Speed <b>${Math.round(st.speed).toLocaleString()} m/s</b>`:"",see.includes("alt")&&st.alt!=null?`Altitude <b>${Math.round(st.alt).toLocaleString()} m</b>`:"",
    see.includes("heading")&&st.heading!=null?`Heading <b>${Math.round(st.heading)}°</b>`:"",see.includes("cm")&&(st.decoys!=null||st.noise!=null)?`<b>${st.decoys??0}</b> decoys · <b>${st.noise??0}</b> noise`:"",
    see.includes("temp")&&st.temp!=null?`Body <b>${st.temp.toFixed(1)}°C</b>`:"",see.includes("auec")&&st.auec!=null?`<b>${Math.round(st.auec).toLocaleString()}</b> aUEC`:""].filter(Boolean);
  const live=p.stats&&p.age!=null;
  if(mini) return `<div class="ogx-sqm" data-sqmate="${esc(p.id)}">${soAvDot(p)}<div class="ogx-sqm-b"><div class="ogx-sqm-h"><b>${esc(p.name)}</b>${ship?`<span>${oflPic(ship,"ofl-pic xs")} ${esc(ship)}</span>`:""}</div>
      ${live&&rings.length?`<div class="ogx-sqm-g">${rings.slice(0,4).map(k=>`<div class="ogx-g1" title="${SQ_SHORT[k]}"><span>${sqIc(k,sqCol(k,st[k]))||SQ_SHORT[k]}</span><div class="ogx-bar"><i style="width:${st[k]}%;background:${sqCol(k,st[k])}"></i></div><b>${Math.round(st[k])}%</b></div>`).join("")}</div>`
        :`<small class="muted">${p.playing?"No game data yet":p.online?"Online, not in game":"Offline"}</small>`}
      ${where?`<small class="c">◆ ${esc(where)}</small>`:""}</div></div>`;
  return `<div class="ogx-sqb ${live?"":"dim"}" data-sqmate="${esc(p.id)}">${ogxBg(photo)}<div class="ogx-sqb-in">
    <div class="ogx-sqb-h">${soAvDot(p)}<div><b>${p.id===S.og.sq?.me?"You":esc(p.name)}</b><small>${p.lead?"Squad lead · ":""}${p.guest?"Guest · ":""}${p.playing?"In Star Citizen":p.online?"Online":"Offline"}</small></div>${live?`<span class="ogx-live">● LIVE</span>`:""}</div>
    ${ship||where?`<div class="ogx-sqb-ship">${ship?oflPic(ship,"ofl-pic md"):""}<div>${ship?`<b>${esc(ship)}</b>`:""}${where?`<small>◆ ${esc(where)}</small>`:""}</div>${see.includes("flight")&&st.flight?`<span class="ogx-mode fl">${esc(st.flight)}</span>`:""}${see.includes("mode")&&st.mode?`<span class="ogx-mode">${esc(st.mode)}</span>`:""}</div>`:""}
    ${see.includes("warn")&&st.warn?`<div class="tl-warn sqx-warn">${String(st.warn).split(",").map(x=>{ const [n,l]=x.split(":"); return `<span class="${(l||"").replace("!"," blink")}">${esc(n)}</span>`; }).join("")}</div>`:""}
    ${live?(rings.length?sqLookHtml(st,rings):`<div class="muted" style="margin-top:12px;font-size:12.5px">${p.id===S.og.sq?.me?"Turn on a stat under I share to show it here.":"They aren't sharing any of the stats you picked."}</div>`)
      :`<div class="muted" style="margin-top:14px;font-size:12.5px">${p.id===S.og.sq?.me?(p.playing?"Waiting for your game data (Settings › Game telemetry)…":"Your stats show here once Star Citizen is running."):p.playing?"Waiting for their game data (game telemetry has to be on in their Quantum)…":"Their stats show while they're in Star Citizen."}</div>`}
    ${low?`<div class="ogx-alert">⚠ Health low · Medical needed</div>`:extra.length?`<div class="ogx-sqb-f">${extra.map(x=>`<span>${x}</span>`).join("")}</div>`:""}</div></div>`; }
// ---- How mates' stats look on their cards (Squads › Card look), like the Look picker for your own stats on the map
const SQ_LOOKS=[["rings","Rings","Round gauges"],["bars","Bars","Icon, name and a bar"],["tiles","Tiles","Like the in-game HUD"],["compact","Compact","Icon and number only"]];
const SQ_NAME={hp:"Health",o2:"Oxygen",shields:"Shields",hull:"Hull",h:"H2 fuel",q:"QT fuel",food:"Satiety",drink:"Hydration",boost:"Boost"};
function sqLook(){ const v=sqwPrefs().card; return SQ_LOOKS.some(x=>x[0]===v)?v:"rings"; }
function sqLookHtml(st,ks,look){ look=look||sqLook(); const v=k=>Math.max(0,Math.min(100,Math.round(st[k]))), c=k=>sqCol(k,st[k]);
  if(look==="bars") return `<div class="sqx-bars">${ks.map(k=>`<div class="sqx-bar" title="${SQ_NAME[k]||k}">${sqIc(k,c(k))}<span>${SQ_NAME[k]||k}</span><div class="ogx-bar"><i style="width:${v(k)}%;background:${c(k)}"></i></div><b>${v(k)}%</b></div>`).join("")}</div>`;
  if(look==="tiles") return `<div class="sqx-tiles">${ks.map(k=>`<div class="sqx-tile" style="--c:${c(k)}"><div class="h">${sqIc(k,c(k))}<span>${(SQ_NAME[k]||k).toUpperCase()}</span></div><b>${v(k)}<small>%</small></b></div>`).join("")}</div>`;
  if(look==="compact") return `<div class="sqx-compact">${ks.map(k=>`<span class="sqx-cp" title="${SQ_NAME[k]||k}">${sqIc(k,c(k))}${v(k)}%</span>`).join("")}</div>`;
  return `<div class="ogx-rings">${ks.map(k=>`<div class="ogx-ring" style="--v:${st[k]};--c:${c(k)}" title="${SQ_NAME[k]||k}"><div>${sqIc(k,c(k))}<b>${v(k)}</b><span>${SQ_SHORT[k]}</span></div></div>`).join("")}</div>`; }
// a small drawing of each look for the picker
function sqLookPv(k){ const C=["#3ccf6e","#4b8dff","#c9d6ea","#4fd1ff"], V=[85,60,100,40];
  if(k==="bars") return `<span class="sqx-pv bars">${C.map((c,i)=>`<i style="background:linear-gradient(90deg,${c} ${V[i]}%,#233758 0)"></i>`).join("")}</span>`;
  if(k==="tiles") return `<span class="sqx-pv tiles">${C.map(c=>`<i style="box-shadow:inset 0 -3px 0 ${c}"></i>`).join("")}</span>`;
  if(k==="compact") return `<span class="sqx-pv compact">${C.map(c=>`<i style="box-shadow:inset 4px 0 0 ${c}"></i>`).join("")}</span>`;
  return `<span class="sqx-pv rings">${C.map((c,i)=>`<i style="background:conic-gradient(${c} ${V[i]}%,#233758 0)"></i>`).join("")}</span>`; }
// the stats grouped for the I share / I see table
const SQ_GROUPS=[["Vitals",["hp","o2","food","drink","temp"]],["Ship",["shields","hull","h","q","boost","ship","speed","heading","flight","mode","warn","cm"]],["Position & wallet",["place","alt","auec"]]];
function sqMatrixHtml(sq){ const share=sq.share||[], see=sq.see||[], all=(sq.stats||[]), names=Object.fromEntries(all.map(x=>[x[0],x[1]])), miss=new Set(sq.tel?.missing||[]);
  const known=new Set(SQ_GROUPS.flatMap(g=>g[1])), G=[...SQ_GROUPS.map(([n,ks])=>[n,ks.filter(k=>names[k])]),["Other",all.map(x=>x[0]).filter(k=>!known.has(k))]].filter(g=>g[1].length);
  const sw=(on,attr,k,label)=>`<button type="button" class="sqx-sw ${on?"on":""}" role="switch" aria-checked="${on}" aria-label="${esc(label)}" ${attr}="${k}"><i></i></button>`;
  return `<div class="sqx-mx sqx-mxh"><span></span><span>I share</span><span>I see</span></div>
    ${G.map(([g,ks])=>`<div class="sqx-g">${esc(g)}</div>${ks.map(k=>`<div class="sqx-mx"><div class="n">${sqIc(k)||`<span class="sq-ic sqx-noic"></span>`}<span>${esc(names[k])}${miss.has(k)?`<small class="sqx-na" title="Star Citizen 4.10.3 sends no reading for this. It's readable from 5.0, and this note goes away as soon as a reading arrives.">No readings in 4.10.3 · readable from 5.0</small>`:""}</span></div>
      ${sw(share.includes(k),"data-ogxshare",k,"Share "+names[k])}${sw(see.includes(k),"data-ogxsee",k,"See "+names[k]+" on mates' cards")}</div>`).join("")}`).join("")}`; }
function sqSideHtml(sq){ const t=S.og.sqTab||"stats", p=sqwPrefs(), look=sqLook();
  const tabs=[["stats","Stats"],["cards","Card look"],["map","Map window"]];
  const opt=(attr,k,n,sub,pv,on)=>`<button type="button" class="sqx-opt ${on?"on":""}" role="radio" aria-checked="${on}" ${attr}="${k}">${pv}<b>${n}</b><small>${esc(sub)}</small></button>`;
  const body=t==="cards"?`<p class="sqx-p">How your squad mates' stats look on their cards here. The roster changes as you pick.</p>
      <div class="sqx-k">Card look</div><div class="sqx-opts" role="radiogroup" aria-label="Card look">${SQ_LOOKS.map(([k,n,sub])=>opt("data-sqlook",k,n,sub,sqLookPv(k),k===look)).join("")}</div>`
    :t==="map"?`<p class="sqx-p">The small window with your squad on the map. Drag it by its title; double-click the title to put it back.</p>
      <label class="sqx-row"><span>Show my squad on the map</span><input type="checkbox" class="sqx-cb" data-sqwshow ${p.off?"":"checked"}><span class="ogx-sw"></span></label>
      ${p.off?"":`<div class="sqx-k">Map window style</div><div class="sqx-opts" role="radiogroup" aria-label="Map window style">${SQW_STYLES.map(([k,n,sub])=>opt("data-sqwstyle",k,n,sub,`<span class="sqx-pv"><span class="sqw-pv pv-${k}"><i></i><i></i><i></i></span></span>`,sqwStyle()===k)).join("")}</div>`}`
    :`<p class="sqx-p">Pick what you send to your squad and what you see on their cards. A stat shows on a card when they share it and you see it.</p>
      ${sqMatrixHtml(sq)}<p class="sqx-foot">Sent every second while you play, kept in the server's memory for 20 seconds, only for your squad.</p>`;
  return `<section class="ogx-card sqx-side"><div class="sqx-tabs" role="tablist" aria-label="Squad settings">${tabs.map(([k,n])=>`<button type="button" role="tab" aria-selected="${k===t}" class="${k===t?"on":""}" data-sqtab="${k}">${n}</button>`).join("")}</div>${body}</section>`; }
function ogxSquadMini(d){ const sq=S.og.sq; if(!sq||sq.error) return "";
  const s=sq.squad, inThis=s&&s.org?.id===d.org.id;
  if(!s) return `<div class="ogx-card"><div class="ogx-ch"><h3 class="ogx-hlink" data-ogtab="squads" title="Open Squads">Squad up</h3><a class="ogx-link" data-ogtab="squads">Squads →</a></div><div class="ogx-empty">Group up with your org to see each other's health, shields, hull, fuel information and more in real time.</div>
    <div class="ogx-acts"><button class="btn small primary" data-ogxsqnew="${d.org.id}">+ Start a squad</button>${(sq.squads||[]).filter(x=>x.org?.id===d.org.id).length?`<button class="btn small ghost" data-ogtab="squads">See squads</button>`:""}</div></div>`;
  const mates=s.people.filter(p=>p.id!==sq.me);
  return `<div class="ogx-card" data-sqctx="1"><div class="ogx-ch"><h3 class="ogx-hlink" data-ogtab="squads" title="Open Squads">Your squad</h3><span class="ogx-pill g">${esc(s.name)} · ${s.people.length}</span><a class="ogx-link" data-ogtab="squads">Squads →</a></div>
    ${inThis?"":`<div class="muted" style="font-size:12px;margin:-6px 0 6px">In ${esc(s.org?.name||"another org")}</div>`}
    ${mates.length?mates.map(p=>ogxSqMate(p,sq.see||[],true)).join(""):`<div class="ogx-empty">Just you so far. Invite people under Squads.</div>`}</div>`; }
// ---- Squads › Invite: two buttons. "Invite org member" opens a search of the squad's org (online people first);
// "Invite a guest" searches everyone on Quantum by @username or name, with your friends listed below it.
function ogxSqInvRow(p,sub,sent){ return `<div class="ogx-sqi-r">${soAvDot(p)}<div class="who"><b>${esc(p.name)}</b><small>${sub}</small></div>
    ${sent?`<span class="ogx-sqi-sent">✓ Invited</span>`:`<button class="btn small primary" data-ogxsqinvid="${esc(p.id)}">Invite</button>`}</div>`; }
function ogxSqInvHtml(s,sq,orgMem,friends){ const v=S.og.sqInv, q=(S.og.sqQ||"").trim().toLowerCase(), sent=S.og.sqSent||{};
  const btns=`<div class="ogx-acts ogx-sqi-btns"><button class="btn small ${v==="org"?"primary":""}" data-ogxsqiv="org">＋ Invite org member</button>
      ${s.guest?"":`<button class="btn small ${v==="guest"?"primary":""}" data-ogxsqiv="guest">＋ Invite a guest</button>`}</div>`;
  if(!v) return btns;
  const head=(t,ph)=>`<div class="ogx-sqi"><div class="ogx-sqi-h"><b>${t}</b><button class="btn small ghost" data-ogxsqiv="">Close</button></div>
      <input class="field" id="ogx-sqi-q" placeholder="${ph}" value="${esc(S.og.sqQ||"")}" autocomplete="off">`;
  if(v==="org"){ const org=s.org?.name||"your org";
    if(!(S.og.data?.member&&S.og.data.org.id===s.org?.id)) return btns+head(`Members of ${esc(org)}`,"Search members")+`<div class="ogx-empty">Open ${esc(org)} to see its members.</div></div>`;
    const L=orgMem.filter(m=>!q||m.name.toLowerCase().includes(q)||(m.username||"").toLowerCase().includes(q.replace(/^@/,"")))
      .map(m=>({m,st:ogxStatus(m)})).sort((a,b)=>(b.st.playing-a.st.playing)||(b.st.on-a.st.on)||a.m.name.localeCompare(b.m.name));
    const on=L.filter(x=>x.st.on), off=L.filter(x=>!x.st.on), show=off.slice(0,q?40:12);
    const row=x=>ogxSqInvRow({...x.m,online:x.st.on,playing:x.st.playing,status:x.st.status},[(S.og.data.ranks||[]).find(r=>r.id===x.m.rank)?.name,x.st.txt].filter(Boolean).map(esc).join(" · "),sent[x.m.id]);
    return btns+head(`Members of ${esc(org)} · ${orgMem.length}`,`Search ${orgMem.length} members by name`)+`<div class="ogx-sqi-l">
      ${on.length?`<div class="ogx-k">Online now · ${on.length}</div>${on.map(row).join("")}`:""}
      ${show.length?`<div class="ogx-k">${on.length?"Offline":"Members"}</div>${show.map(row).join("")}${off.length>show.length?`<div class="muted ogx-sqi-more">${off.length-show.length} more: search by name</div>`:""}`:""}
      ${L.length?"":`<div class="ogx-empty">${orgMem.length?"Nobody by that name in the org.":"Everyone in the org is already in your squad."}</div>`}</div></div>`; }
  const F=friends.filter(f=>!q||f.name.toLowerCase().includes(q)||(f.username||"").toLowerCase().includes(q.replace(/^@/,""))).sort((a,b)=>(!!b.online-!!a.online)||a.name.localeCompare(b.name));
  const res=S.og.sqRes, inSq=id=>s.people.some(p=>p.id===id);
  return btns+head("Invite a guest","@username or name on Quantum")+`<div class="muted" style="font-size:11.5px;margin:6px 0 2px">Guests see the squad's stats while they're in it, not your org.</div><div class="ogx-sqi-l">
    ${res?.error?`<div class="note">${esc(res.error)}</div>`:res?.length?`<div class="ogx-k">On Quantum</div>${res.map(p=>inSq(p.id)?ogxSqInvRow(p,"Already in the squad",true):ogxSqInvRow(p,[esc(p.tag||""),p.relation==="friends"?"Friend":""].filter(Boolean).join(" · "),sent[p.id])).join("")}`
      :res&&q?`<div class="muted ogx-sqi-more">Nobody by that name on Quantum.</div>`:""}
    <div class="ogx-k">Your friends${F.length?` · ${F.length}`:""}</div>${F.map(f=>ogxSqInvRow(f,f.online?"Online":"Offline",sent[f.id])).join("")||`<div class="muted ogx-sqi-more">${friends.length?"No friend by that name.":"No friends outside the org yet."}</div>`}</div></div>`; }
function ogxSquadsHtml(d){ const sq=S.og.sq;
  if(!sq) return `<div class="ogx-empty">Loading squads…</div>`; if(sq.error) return `<div class="note">${esc(sq.error)}</div>`;
  const s=sq.squad, see=sq.see||[], share=sq.share||[];
  const oid=d?.org?.id, others=(sq.squads||[]).filter(x=>(!oid||x.org?.id===oid)&&x.id!==s?.id), lead=s&&s.lead===sq.me;
  const invites=(sq.invites||[]).map(i=>`<div class="ogx-pend-r">${soAv(i.by||{name:"?"})}<div class="who"><b>${esc(i.name)}${i.org?` <span class="muted" style="font-weight:400">· ${esc(i.org.name)} [${esc(i.org.tag)}]</span>`:""}</b><small>${i.by?`${esc(i.by.name)} invited you`:"Invitation"}${i.guest?" as a guest":""} · ${soAgo(i.at)}</small></div>
      <button class="btn small primary" data-ogxsqyes="${i.id}">Join</button><button class="btn small ghost" data-ogxsqno="${i.id}">Decline</button></div>`).join("");
  const otherBar=`<div class="ogx-card sqx-others"><span class="sqx-k0">${s?"Other squads":"Squads in "+esc(d?.org?.name||"your orgs")}</span>
      ${others.length?`<div class="sqx-osl">${others.map(x=>`<div class="ogx-osq"><div><b>${esc(x.name)}</b><small>Led by ${esc(x.lead?.name||"?")}${oid?"":` · ${esc(x.org?.name||"")}`}</small></div><span class="ogx-pill">${x.n}</span>${x.org?.id&&(S.og.mine?.orgs||[]).some(o=>o.id===x.org.id)?`<button class="btn small" data-ogxsqjoin="${x.id}">Join</button>`:""}</div>`).join("")}</div>`
        :`<span class="sqx-none">None ${oid?"in your org ":""}right now.</span>`}
      ${s&&oid?`<button class="btn small ghost" data-ogxsqnew="${oid}" title="You'll leave ${esc(s.name)}">Start a new squad</button>`:""}</div>`;
  let main;
  if(s){ const me=s.people.find(p=>p.id===sq.me), mates=s.people.filter(p=>p.id!==sq.me), live=s.people.filter(p=>p.stats).length;
    const orgMem=(S.og.data?.member&&S.og.data.org.id===s.org?.id?S.og.data.members:[]).filter(m=>!s.people.some(p=>p.id===m.id));
    const friends=(S.so?.st?.friends||[]).filter(f=>!s.people.some(p=>p.id===f.id)&&!orgMem.some(m=>m.id===f.id)&&!(S.og.data?.members||[]).some(m=>m.id===f.id));
    const call=(s.name.match(/^Squad\s+(\S)/i)||s.name.match(/(\S)/)||[,"?"])[1].toUpperCase();
    const leader=s.people.find(p=>p.lead);
    const head=`<div class="ogx-card sqx-head" data-sqctx="1"><div class="sqx-badge" aria-hidden="true">${esc(call)}</div>
        <div class="sqx-ht"><div class="sqx-hl"><h2>${esc(s.name)}</h2><span class="ogx-pill g">${plural(s.people.length,"member")} · ${live} live</span>${s.org&&s.org.id!==oid?`<span class="ogx-pill">${esc(s.org.name)}</span>`:""}
          <span class="sqx-sub">${lead?"You lead this squad":leader?`Led by ${esc(leader.name)}`:""}${s.guest?" · You're a guest":""}</span></div>
          <div class="sqx-hs">${sq.game_on?`Sharing with ${esc(s.name)} now.`:"Your stats show on your squad mates' screens while Star Citizen is running."}</div></div>
        <div class="sqx-ha"><button class="btn small primary" data-ogxsqiv="org">＋ Invite</button>${lead?`<button class="btn small" data-ogxsqren="1">Rename</button>`:""}<button class="btn small ghost sqx-leave" data-ogxsqleave="1">${S.og.arm==="sqleave"?"Leave? Click again":"Leave squad"}</button></div>
        ${S.og.sqRen?`<div class="ogx-acts sqx-ren"><input class="field" id="ogx-sqname" maxlength="30" value="${esc(s.name)}" aria-label="Squad name"><button class="btn small primary" data-ogxsqrengo="1">Save</button><button class="btn small ghost" data-ogxsqren="1">Cancel</button></div>`:""}
        ${S.og.sqInv?`<div class="sqx-inv">${ogxSqInvHtml(s,sq,orgMem,friends)}</div>`:""}</div>`;
    const card=p=>`<div class="ogx-sqwrap">${ogxSqMate(p,p.id===sq.me?share:see,false)}${lead&&!p.lead&&p.id!==sq.me?`<div class="ogx-sq-mgmt">${p.guest?"":`<button class="btn small ghost" data-ogxsqlead="${esc(p.id)}">Make lead</button>`}<button class="btn small ghost" data-ogxsqkick="${esc(p.id)}">Remove</button></div>`:""}</div>`;
    main=`${head}<div class="sqx-body"><section class="sqx-main">
        <div class="sqx-rh"><h3>Roster</h3><span>${live?"Live cards update every second":"Cards go live while people play"}</span></div>
        <div class="ogx-sqb-grid sqx-grid">${me?card(me):""}${mates.map(card).join("")}
          <button type="button" class="ogx-sqb sqx-add" data-ogxsqiv="org"><span class="sqx-addi" aria-hidden="true">＋</span><b>Invite an org member${s.guest?"":" or a guest"}</b><small>They get a message and choose whether to join.</small></button></div>
        ${otherBar}</section>${sqSideHtml(sq)}</div>`; }
  else main=`<div class="sqx-body"><section class="sqx-main"><div class="ogx-card sqx-start"><div class="sqx-badge" aria-hidden="true">＋</div><div class="sqx-ht"><h2>Squad up</h2>
        <div class="sqx-hs">Form a squad with your org mates and you will see each other's live stats (health, shields, hull, fuel, ship, speed, altitude, location and more).</div>
        ${oid?`<div class="ogx-acts"><input class="field" id="ogx-sqnew" maxlength="30" placeholder="Name (optional), like Mining crew" aria-label="Squad name"><button class="btn primary small" data-ogxsqnew="${oid}">+ Start a squad</button></div>`:""}</div></div>
      ${otherBar}</section>${sqSideHtml(sq)}</div>`;
  return `<div class="ogx-sqd sqx">${invites?`<div class="ogx-card"><div class="ogx-ch"><h3>Squad invitations</h3></div>${invites}</div>`:""}${main}</div>`; }

// ---- planning an event: who's on right now, and the ready ships the org can bring
// Online now, the same everywhere on the org pages: picture, name (opens their profile), rank · what they're doing
function ogxOnlineRows(d,on){ return `<div class="ogd-list ogx-onl">${on.map(m=>{ const rk=(d.ranks||[]).find(r=>r.id===m.rank), st=typeof ogxStatus==="function"?ogxStatus(m):{txt:"Online"};
    return `<div class="ogd-row" data-upid="${esc(m.id)}" title="See ${esc(m.name)}'s profile">${soAvDot({...m,online:true,playing:st.playing})}<div class="who"><b class="up-name">${esc(m.name)}</b><small>${rk?`${typeof ogRankIcon==="function"?ogRankIcon(rk,12):""} ${esc(rk.name)} · `:""}${esc(st.txt||"Online")}</small></div></div>`; }).join("")}</div>`; }
function ogxEvHelp(d){ const fl=S.og.fl&&!S.og.fl.error?S.og.fl:null, on=(d.members||[]).filter(m=>ogxStatus(m).on);
  const ready=fl?fl.ships.filter(s=>s.status==="ready"&&!s.loan):[], onIds=new Set(on.map(m=>m.id)), readyOn=ready.filter(s=>onIds.has(s.owner));
  return `<div class="ogx-evhelp"><div><div class="ogx-k" style="margin-top:0">Online now · ${on.length}</div>${on.length?ogxOnlineRows(d,on):`<span class="muted" style="font-size:12px">Nobody right now.</span>`}</div>
    <div><div class="ogx-k" style="margin-top:0">Ships</div>
      <div class="ogx-chips">${[...ready].sort((a,b)=>(onIds.has(b.owner)-onIds.has(a.owner))||(a.nickname||a.name).localeCompare(b.nickname||b.name)).map(sh=>{ const who=oflPerson(fl,sh.owner).name;
        return `<span class="ogx-chip ogx-chip-ship ${onIds.has(sh.owner)?"live":""}" data-oflcard="${sh.id}" role="button" tabindex="0" title="See this ship: ${esc(sh.nickname||sh.name)}, ${esc(who)}'s${onIds.has(sh.owner)?" (online now)":""}">${oflPic(sh,"ofl-pic xs")}${esc(sh.nickname||sh.name)}<i>${esc(who)}</i></span>`; }).join("")||`<span class="muted" style="font-size:12px">${fl?"No ready ships registered yet.":"Loading…"}</span>`}</div></div></div>`; }

// ---- clicks for everything above
function ogxWire(P){ const on=(sel,fn)=>{ for(const el of P.querySelectorAll(sel)) el.onclick=e=>fn(el,e); }, d=S.og.data;
  on("[data-sqwstyle]",el=>{ const p=sqwPrefs(); p.style=el.dataset.sqwstyle; p.min=false; sqwSave(p); if(typeof sqwRender==="function") sqwRender(); ogRender(); toast(`Squad map window: ${SQW_STYLES.find(x=>x[0]===p.style)[1]}`); });
  on("[data-ogxabout]",()=>{ S.og.aboutOpen=!S.og.aboutOpen; ogRender(); });
  // Overview › Fleets: the title opens Fleet › Fleets, a fleet opens it there (scrolled to and lit up)
  on("[data-ogxfleet]",el=>{ const id=+el.dataset.ogxfleet||null; S.og.tab="fleet"; S.og.fv="fleets"; S.og.flFocus=id; ogRender();
    if(typeof oflLoad==="function"){ oflLoad(S.og.cur,true); if(typeof oflShareLoad==="function") oflShareLoad(); }
    if(id){ let n=0; const go=()=>{ const c=document.getElementById("ofl-g-"+id); if(c){ c.scrollIntoView({behavior:"smooth",block:"start"}); } else if(n++<20) setTimeout(go,150); }; setTimeout(go,60);
      setTimeout(()=>{ if(S.og.flFocus===id){ S.og.flFocus=null; document.getElementById("ofl-g-"+id)?.classList.remove("focus"); } },4000); } });
  for(const el of P.querySelectorAll(".ogx-fl[data-ogxfleet]")) el.onkeydown=e=>{ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); el.click(); } };
  on("[data-ogxev]",el=>{ const e=(d?.events||[]).find(x=>x.id===+el.dataset.ogxev); if(!e) return; S.og.tab="calendar"; const at=new Date(e.starts*1000); S.og.month=new Date(at.getFullYear(),at.getMonth(),1); S.og.ev=e.id; ogRender(); setTimeout(()=>document.getElementById("og-ev-"+e.id)?.scrollIntoView({behavior:"smooth",block:"center"}),40); });
  on("[data-ogxnewev]",()=>{ S.og.tab="calendar"; S.og.evForm={kind:"Operation",minutes:60}; ogRender(); });
  on("[data-ogxfleet]",()=>{ S.og.tab="fleet"; S.og.fv="ships"; ogRender(); });
  on("[data-ogxinv]",()=>{ S.og.invOpen=!S.og.invOpen; if(!S.og.invOpen){ S.og.inviteQ=""; S.og.inviteRes=null; } ogRender(); P.querySelector("#og-inv-q")?.focus(); });
  on("[data-ogxseg]",el=>{ S.og[el.dataset.ogxseg]=el.dataset.v; ogRender(); });
  const mq=P.querySelector("#ogx-mq"); if(mq) mq.oninput=()=>{ S.og.mq=mq.value; const k=mq.selectionStart; ogRender(); const n=$("ogx-mq"); if(n){ n.focus(); n.setSelectionRange(k,k); } };
  const mm=P.querySelector("[data-ogxmain]"); if(mm) mm.onchange=async()=>{ const fl=S.og.fl; const cur=fl?.ships.find(s=>s.owner===d.me&&s.main);
    const id=+mm.value||cur?.id; if(!id) return; const r=await ogCall("fleet/ship",{org:S.og.cur,ship:id,main:!!+mm.value}); if(!r.ok) return toast(r.error); S.og.fl=r; toast(+mm.value?"Main ship set":"Main ship cleared"); ogRender(); };
  // squads
  on("[data-ogxsqnew]",async el=>{ const r=await ogxSqDo("create",{org:+el.dataset.ogxsqnew,name:P.querySelector("#ogx-sqnew")?.value||""}); if(r) toast(`Squad "${r.squad?.name||"new"}" has been formed`); });
  on("[data-ogxsqjoin]",el=>ogxSqDo("join",{squad:+el.dataset.ogxsqjoin},"You joined the squad"));
  for(const el of P.querySelectorAll("[data-sqwshow]")) el.onchange=()=>{ const p=sqwPrefs(); p.off=!el.checked; sqwSave(p); sqwRender(); ogRender(); toast(p.off?"Squad hidden from the map":"Your squad shows on the map. Drag it by its title"); };
  on("[data-ogxsqleave]",()=>ogArm("sqleave",()=>ogxSqDo("leave",{},"You left the squad"),{title:"Leave your squad?",text:"You can join it again while it's up.",ok:"Leave squad",danger:false}));
  on("[data-ogxsqyes]",el=>ogxSqDo("respond",{id:+el.dataset.ogxsqyes,accept:true},"You joined the squad"));
  on("[data-ogxsqno]",el=>ogxSqDo("respond",{id:+el.dataset.ogxsqno,accept:false},"Invitation declined"));
  on("[data-ogxsqkick]",el=>ogxSqDo("kick",{member:el.dataset.ogxsqkick},"Taken out of the squad"));
  on("[data-ogxsqlead]",el=>ogxSqDo("lead",{member:el.dataset.ogxsqlead},"They lead the squad now"));
  on("[data-ogxsqren]",()=>{ S.og.sqRen=!S.og.sqRen; ogRender(); });
  on("[data-ogxsqrengo]",async()=>{ if(await ogxSqDo("rename",{name:P.querySelector("#ogx-sqname").value},"Renamed")){ S.og.sqRen=false; ogRender(); } });
  on("[data-ogxsqiv]",el=>{ const v=el.dataset.ogxsqiv||null; S.og.sqInv=S.og.sqInv===v?null:v; S.og.sqQ=""; S.og.sqRes=null; ogRender(); P.querySelector("#ogx-sqi-q")?.focus(); });
  on("[data-ogxsqinvid]",async el=>{ el.disabled=true; const id=el.dataset.ogxsqinvid; S.og.sqSent=S.og.sqSent||{};
    if(await ogxSqDo("invite",{member:id},"Invitation sent")){ S.og.sqSent[id]=1; ogRender(); } else el.disabled=false; });
  const sqq=P.querySelector("#ogx-sqi-q"); if(sqq) sqq.oninput=()=>{ S.og.sqQ=sqq.value; const k=sqq.selectionStart, keep=()=>{ const n=$("ogx-sqi-q"); if(n){ n.focus(); n.setSelectionRange(k,k); } };
    ogRender(); keep(); if(S.og.sqInv!=="guest") return; clearTimeout(S.og.sqT);
    S.og.sqT=setTimeout(async()=>{ const v=S.og.sqQ.trim(); if(v.replace(/^@/,"").length<(v.startsWith("@")?2:3)){ S.og.sqRes=null; ogRender(); keep(); return; }
      let r; try{ r=await api().social_search(v); }catch(e){ r={ok:false,error:String(e)}; } if(S.og.sqQ.trim()!==v) return;
      S.og.sqRes=r.ok?(r.people||[]):{error:r.error}; ogRender(); const n=$("ogx-sqi-q"); if(n){ n.focus(); n.setSelectionRange(n.value.length,n.value.length); } },300); };
  const pref=async(k,key)=>{ const sq=S.og.sq, cur=new Set(sq[key]||[]); cur.has(k)?cur.delete(k):cur.add(k); const r=await api().squad_prefs(key==="share"?[...cur]:null,key==="see"?[...cur]:null);
    if(r?.ok){ sq.share=r.share; sq.see=r.see; ogRender(); } };
  on("[data-ogxshare]",el=>pref(el.dataset.ogxshare,"share"));
  on("[data-ogxsee]",el=>pref(el.dataset.ogxsee,"see"));
  on("[data-sqtab]",el=>{ S.og.sqTab=el.dataset.sqtab; ogRender(); });
  on("[data-sqlook]",el=>{ const p=sqwPrefs(); if(p.card===el.dataset.sqlook) return; p.card=el.dataset.sqlook; sqwSave(p); ogRender(); toast(`Squad cards: ${SQ_LOOKS.find(x=>x[0]===p.card)[1]}`); });
}

// ---- live: who's online in what and where every 3 s, squads every 3 s, the fleet every 30 s (while an org page is open)
let ogxBusy=false;
async function ogxTick(){ if(ogxBusy||S.tab!=="orgs") return; ogxBusy=true;
  try{ const v=S.og.view, d=S.og.data, oid=S.og.cur, inOrg=v==="org"&&d?.member&&oid;
    const t=S.og.tab, typing=document.activeElement?.closest?.("#og-panel input,#og-panel textarea,#og-panel select");
    const jobs=[];
    if(inOrg) jobs.push(ogCall("live?org="+oid).then(r=>{ if(r.ok&&S.og.cur===oid){ S.og.live=r.live; S.og.liveAt=Date.now(); } }));
    if((inOrg&&(t==="overview"||t==="squads"))||v==="squad") jobs.push(ogxSqLoad());
    const flBusy=S.og.flPick||S.og.flGrp||S.og.flEdit||S.og.flLend||S.og.flReq||S.og.flArrange;
    if(inOrg&&(!S.og.fl||S.og.flOrg!==oid||Date.now()-(S.og.flAt||0)>30000)&&!flBusy)
      jobs.push(oflLoad(oid,true).then(()=>{ S.og.flAt=Date.now(); }));
    await Promise.all(jobs);
    if(!S.veh&&!S.og.vehAsked&&typeof trLoadVehicles==="function"){ S.og.vehAsked=true; trLoadVehicles(); }
    if(!typing&&!S.og.evForm&&!S.og.rankEdit&&!S.og.dashEdit&&!(t==="fleet"&&flBusy)&&!S.og.sqRen&&t!=="settings"&&(v==="org"||v==="squad")) ogRender();
  }catch(_){}finally{ ogxBusy=false; } }
setInterval(ogxTick,3000);
// ---- Squad mates' stats once a second while you're looking at them (Squads, the Overview, the map window) and
// someone else in the squad is live: only their cards are redrawn, so nothing you're clicking moves.
let sqLiveBusy=false;
async function sqLiveTick(){ const sq=S.og.sq, s=sq&&!sq.error?sq.squad:null; if(sqLiveBusy||!s) return;
  if(!s.people.some(p=>p.id!==sq.me&&p.stats)) return;
  const v=S.og.view, t=S.og.tab, soPage=S.tab==="friends"&&S.so?.sqPage, onPage=soPage||S.tab==="orgs"&&(v==="squad"||(v==="org"&&(t==="squads"||t==="overview")));
  const onMap=typeof sqwOnMap==="function"&&sqwOnMap()&&!sqwPrefs().off;
  if(!onPage&&!onMap||document.hidden) return;
  sqLiveBusy=true; try{ await ogxSqLoad(900); }catch(_){} finally{ sqLiveBusy=false; }   // once a second, and only while a mate is live
  const n=S.og.sq?.squad; if(!n) return;
  if(onPage){ const P=$(soPage?"so-panel":"og-panel"); if(P) for(const el of P.querySelectorAll("[data-sqmate]")){ const p=n.people.find(x=>x.id===el.dataset.sqmate); if(!p) continue;
      const h=ogxSqMate(p,S.og.sq.see||[],el.classList.contains("ogx-sqm")); if(el.outerHTML!==h) el.outerHTML=h; } }
  if(onMap&&typeof sqwRender==="function") sqwRender(); }
setInterval(sqLiveTick,1000);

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
// ---- The squad window on the map comes in several looks (Orgs › Squads › Map window): List (bars, the default),
// Rings, Ship tiles, HUD strip, and Names only. Kept with the window's other choices (sqwPrefs().style).
const SQW_STYLES=[["list","List","Bars for each stat, ship and location"],["rings","Rings","Small gauges, compact"],["tiles","Ship tiles","Each mate on their ship's photo"],["hud","HUD strip","Side by side across the map"],["names","Names only","Name, health and where they are"]];
function sqwStyle(){ const v=sqwPrefs().style; return SQW_STYLES.some(x=>x[0]===v)?v:"list"; }
function sqwRowAlt(p,see,style){ const st=p.stats||{}, live=p.stats&&p.age!=null, ship=see.includes("ship")&&st.ship?st.ship:null;
  const where=see.includes("place")?[st.place,st.system].filter(Boolean).join(" · "):"", low=live&&st.hp!=null&&st.hp<35&&see.includes("hp");
  const ks=live?SQ_RING.filter(k=>see.includes(k)&&st[k]!=null):[], state=live?"":p.playing?"Waiting for game data":p.online?"Online, not in game":"Offline";
  const tags=`${p.lead?`<span class="sqw-tag">Lead</span>`:""}${p.guest?`<span class="sqw-tag">Guest</span>`:""}`;
  const bar=k=>`<div class="sqw-b" title="${esc(SQ_SHORT[k]||k)}"><span>${sqIc(k,sqCol(k,st[k]))||SQ_SHORT[k]}</span><div class="ogx-bar"><i style="width:${Math.max(0,Math.min(100,st[k]))}%;background:${sqCol(k,st[k])}"></i></div><b>${Math.round(st[k])}</b></div>`;
  if(style==="names") return `<div class="sqw-row nm ${live?"":"dim"} ${low?"low":""}"><div class="sqw-n">${soAvDot(p)}<b>${esc(p.name)}</b>${tags}
      ${live&&st.hp!=null&&see.includes("hp")?`<span class="sqw-hp" style="color:${sqCol("hp",st.hp)}">${Math.round(st.hp)}%</span>`:""}</div>${where?`<small class="sqw-w">${esc(where)}</small>`:state?`<small class="muted">${state}</small>`:""}</div>`;
  if(style==="rings") return `<div class="sqw-row rg ${live?"":"dim"} ${low?"low":""}"><div class="sqw-n">${soAvDot(p)}<b>${esc(p.name)}</b>${tags}${ship?`<small class="sqw-sn">${esc(ship)}</small>`:""}</div>
      ${ks.length?`<div class="sqw-rings">${ks.slice(0,6).map(k=>`<div class="sqw-ring" style="--v:${Math.max(0,Math.min(100,st[k]))};--c:${sqCol(k,st[k])}" title="${esc(SQ_SHORT[k]||k)}"><b>${Math.round(st[k])}</b><span>${esc(SQ_SHORT[k]||k)}</span></div>`).join("")}</div>`:`<small class="muted">${state}</small>`}
      ${low?`<div class="sqw-alert">Health low · Medical needed</div>`:""}${where?`<small class="sqw-w">${esc(where)}</small>`:""}</div>`;
  if(style==="tiles"){ const ph=ship&&typeof ogxVehPhoto==="function"?ogxVehPhoto(ship):null;
    return `<div class="sqw-row tl ${live?"":"dim"} ${low?"low":""}">${ph?`<div class="sqw-tph" style="background-image:url('${esc(ph)}')"></div>`:""}<div class="sqw-tin">
      <div class="sqw-n">${soAvDot(p)}<b>${esc(p.name)}</b>${tags}${see.includes("mode")&&st.mode?`<i class="sqw-mode">${esc(st.mode)}</i>`:""}</div>
      ${ship?`<div class="sqw-tship">${esc(ship)}</div>`:""}${ks.length?`<div class="sqw-g">${ks.slice(0,4).map(bar).join("")}</div>`:`<small class="muted">${state}</small>`}
      ${low?`<div class="sqw-alert">Health low · Medical needed</div>`:""}${where?`<small class="sqw-w">${esc(where)}</small>`:""}</div></div>`; }
  // hud: a column each, side by side
  return `<div class="sqw-row hd ${live?"":"dim"} ${low?"low":""}"><div class="sqw-n">${soAvDot(p)}<b>${esc(p.name)}</b></div>${ship?`<small class="sqw-sn">${esc(ship)}</small>`:""}
    ${ks.length?`<div class="sqw-g">${ks.slice(0,4).map(bar).join("")}</div>`:`<small class="muted">${state}</small>`}${low?`<div class="sqw-alert">Medical needed</div>`:""}${where?`<small class="sqw-w">${esc(where)}</small>`:""}</div>`; }
function sqwRow(p,see,min){ const sty=sqwStyle(); if(!min&&sty!=="list") return sqwRowAlt(p,see,sty); const sq_names=Object.fromEntries((S.og.sq?.stats||[]).map(x=>[x[0],x[1]])), st=p.stats||{}, live=p.stats&&p.age!=null, ship=see.includes("ship")&&st.ship?st.ship:null;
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
  W.classList.toggle("st-hud",!P.min&&sqwStyle()==="hud"); W.classList.toggle("st-tiles",!P.min&&sqwStyle()==="tiles"); W.classList.toggle("st-rings",!P.min&&sqwStyle()==="rings");
  W.hidden=false; if(S.mvDrag) return;                       // not while you're dragging it: the title you hold would be replaced
  if(W.dataset.k!==html){ W.dataset.k=html; W.innerHTML=html; }
  if(typeof mvPlace==="function") mvPlace(W,"squad"); }
// keep it fresh on the map; a slower check when you're not in a squad (or not in an org)
let sqwBusy=false, sqwNext=0;
async function sqwTick(){ if(sqwBusy) return; const P=sqwPrefs();
  if(!sqwOnMap()||P.off){ sqwRender(); return; }
  // Not in a squad: nothing to show, so no polling at all. Joining goes through Quantum (accepting an invite in Social,
  // creating or joining one), which stores the squad straight away; invites arrive as Social messages.
  // In one: every 15 s (mates who are in game update every second anyway: sqLiveTick).
  // Only while you're in a squad (the app finds that out itself: live.squad_in), game running or not: your squad
  // mates may be online. Joins, leaves and invites arrive the moment they happen (the server's instant updates), so
  // this is only a safety net: every 60 s, or every 15 s with a server that doesn't have instant updates.
  const inSq=!!(S.live?.squad_in||S.og.sq?.squad);
  if(S.tab!=="orgs"&&Date.now()>=sqwNext&&inSq){ sqwBusy=true;
    try{ await ogxSqLoad(); }catch(_){}
    sqwBusy=false; sqwNext=Date.now()+(S.so?.live?60000:15000); }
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
