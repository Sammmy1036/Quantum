// Quantum UI: Org › Fleet (server: orgfleet.py).
// One of several classic scripts sharing one global scope; index.html loads it after orgs.js (and before orgdeck.js).
"use strict";
// The ships an org's members bring. In Star Citizen every ship stays in its owner's hangar, so a member registers the
// ships they want the org to count on and says what the org may do with them (ask to use them, put them in fleets,
// count them for events, let officers lend them). Fleets group ships for an op or a wing; members ask an owner to use
// a ship (when, where to pick it up and drop it off) and the owner says yes or no. The server checks every change.
S.og.fl=null; S.og.flOrg=null; S.og.fv="overview"; S.og.flPick=null; S.og.flF={q:"",who:"",grp:""}; S.og.flEdit=null;
S.og.flLend=null; S.og.flGrp=null; S.og.flBusy=false; S.og.flReq=null; S.og.flAdd=null; S.og.flReply={};
const OFL_STATUS={ready:["Ready","ok"],repair:["In repair / claim","warn"],unavailable:["Not available","bad"]};
const OFL_ROLES=["Flagship","Lead","Escort","Miner","Hauler","Cargo","Salvage","Refuel","Medical","Scout","Support","Reserve"];
const OFL_PERM_SHORT={request:"Requests",events:"Events",lend:"Lending",crew:"Crew"};
// Insurance: who pays to replace the ship if it's lost while the org uses it. The org reimburses it unless the owner says otherwise.
const OFL_INS={org:"Org reimburses the cost of insurance",owner:"I will cover the cost of insurance to replace the vehicle"};
const oflIns=s=>s?.insurance==="owner"?"owner":"org";
const oflInsShort=(d,s)=>oflIns(s)==="owner"?(oflOwn(d,s)?"You cover insurance":`${oflPerson(d,s.owner).name} covers insurance`):"Org reimburses insurance";
const OFL_COVER={org:"The org",borrower:"The borrower",owner:"The owner"};
const oflInsSel=(attr,val)=>`<div class="ofl-ins">${Object.entries(OFL_INS).map(([k,t])=>`<label class="ofl-perm sm ${val===k?"on":""}"><input type="radio" name="ofl-ins-${attr.length}" value="${k}" ${attr} ${val===k?"checked":""}><b>${t}</b></label>`).join("")}</div>`;
const OFL_PURPOSES=["Mining","Salvage","Cargo hauling","Bounty hunting","Escort","Exploration","Medical","Refuelling","Racing","Training","Org event"];

async function oflLoad(oid,quiet){ oid=oid||S.og.cur; if(!oid) return;
  if(!quiet&&S.og.flOrg!==oid){ S.og.fl=null; S.og.flPick=null; S.og.flEdit=null; S.og.flLend=null; S.og.flGrp=null; S.og.flReq=null; S.og.flAdd=null; }
  S.og.flOrg=oid; if(!quiet) ogRender();
  if(!S.og.fl&&quiet!=="fresh"){ const c=qCacheGet("q-ofl-"+oid); if(c){ S.og.fl=c; S.og.flStale=true; } }   // the last one seen, at once
  const r=await ogCall("fleet?org="+oid); if(S.og.cur!==oid) return;
  if(r.ok){ qCachePut("q-ofl-"+oid,r); S.og.flStale=false; S.og.flAt=Date.now(); }
  S.og.fl=r.ok?r:S.og.flStale&&S.og.fl?S.og.fl:{error:r.status==="not_found"||r.status==="http_404"?"The Quantum server doesn't have org fleets yet.":r.error};
  if(S.tab==="orgs"&&(S.og.tab==="fleet"||S.og.tab==="overview")) ogRender(); }
async function oflDo(path,body,msg){ if(S.og.flBusy) return null; S.og.flBusy=true;
  const r=await ogCall("fleet/"+path,{org:S.og.cur,...body}); S.og.flBusy=false;
  if(!r.ok){ toast(r.error); return null; } S.og.fl=r; S.og.flAt=Date.now(); if(msg) toast(msg); ogRender(); return r; }

// ---- small pieces
const oflPerson=(d,id)=>(d.people||[]).find(p=>p.id===id)||{id,name:"A former member"};
const oflCan=(d,cap)=>(d.can||[]).includes(cap);
const oflLead=(d,g)=>!!g&&(d.leads_mine||[]).includes(g);
const oflOwn=(d,s)=>s.owner===d.me;
const oflGroup=(d,id)=>(d.groups||[]).find(g=>g.id===id);
const oflShip=(d,id)=>(d.ships||[]).find(s=>s.id===id);
const oflHas=(s,p)=>(s.perms||[]).includes(p);
const oflLabel=s=>s.nickname?`${esc(s.nickname)} <span class="muted">(${esc(s.name)})</span>`:esc(s.name);
// a ship's picture: the registered one, else the Vehicles page's for that model; an icon only when there's no photo at all
function oflPhoto(s){ if(!s) return null; if(typeof s==="string") return typeof ogxVehPhoto==="function"?ogxVehPhoto(s):null;
  return (typeof ogxThumb==="function"&&s.photo?ogxThumb(s.photo):s.photo)||(typeof ogxVehPhoto==="function"?(ogxVehPhoto(s.full)||ogxVehPhoto(s.name)):null); }
function oflPic(s,cls="ofl-pic"){ const p=oflPhoto(s), n=typeof s==="string"?s:s?.name;
  return p?`<span class="${cls}" style="background-image:url('${esc(p)}')"></span>`:`<span class="${cls} none">${oflShipIcon(n,"ofl-ic")}</span>`; }
function oflShipIcon(name,cls="ofl-ic"){ const k=typeof shipIconKey==="function"?shipIconKey(name):null, g=k&&typeof SHIP_ICONS!=="undefined"?SHIP_ICONS[k]:null;
  return g?`<svg class="${cls}" viewBox="${g[0]}" fill="currentColor" aria-hidden="true">${g[1]}</svg>`:`<span class="${cls} ofl-ic-none">◆</span>`; }
function oflStatus(s){ const [t,c]=OFL_STATUS[s.status]||OFL_STATUS.ready; return `<span class="ofl-st ${c}">${t}</span>`; }
function oflDue(L){ if(!L.due) return "no due date"; const left=L.due-Date.now()/1000, d=Math.abs(left);
  const span=d<3600?`${Math.max(1,Math.round(d/60))} min`:d<172800?`${Math.round(d/3600)} h`:`${Math.round(d/86400)} days`;
  return left<0?`<b class="ofl-late">overdue by ${span}</b>`:`due back in ${span}`; }
const oflWhen=t=>t?new Date(t*1000).toLocaleString([], {weekday:"short",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}):"?";
const oflLocal=t=>{ const x=new Date(t*1000), p=n=>String(n).padStart(2,"0"); return `${x.getFullYear()}-${p(x.getMonth()+1)}-${p(x.getDate())}T${p(x.getHours())}:${p(x.getMinutes())}`; };
// what I may do with a ship (the same rules as the server)
const oflMayOut=(d,s)=>!s.group||oflOwn(d,s)||oflLead(d,s.group)||oflCan(d,"unassign");
const oflMayIn=(d,s,g)=>(oflOwn(d,s)&&oflCan(d,"assign_own"))||(oflLead(d,g)||oflCan(d,"assign"));
const oflMayEdit=(d,s)=>oflOwn(d,s)||oflCan(d,"ships");
const oflMayLend=(d,s)=>oflOwn(d,s)||(oflCan(d,"loans")&&oflHas(s,"lend"));
const oflMayAsk=(d,s)=>!oflOwn(d,s)&&oflHas(s,"request");
function oflWhere(v){ if(!v) return ""; const at=v.place?(v.place.startsWith("Near ")?v.place:`at ${v.place}`):v.body?`near ${v.body}`:"";
  return [at,v.system].filter(Boolean).join(" · "); }
function oflPerms(d,s){ const on=(d.ship_perms||[]).filter(p=>oflHas(s,p.key));
  return on.length?`<span class="ofl-perms">${on.map(p=>`<i class="on" title="${esc(p.label)}">${esc(OFL_PERM_SHORT[p.key]||p.key)}</i>`).join("")}</span>`:""; }

// ---- the tab
function ogFleetHtml(od){ if(!S.og.flShare&&!S.og.flShareAsked){ S.og.flShareAsked=true; setTimeout(oflShareLoad,0); }
  if(S.og.flOrg!==od.org.id||!S.og.fl){ if(!S.og.flLoading){ S.og.flLoading=true; setTimeout(()=>oflLoad(od.org.id).finally(()=>{ S.og.flLoading=false; }),0); } return `<div class="so-empty">Loading the fleet…</div>`; }
  const d=S.og.fl; if(d.error) return `<div class="note">${esc(d.error)}</div>`;
  const v=S.og.fv, lent=(d.loans||[]).filter(l=>!l.returned), inReq=(d.requests||[]).filter(r=>r.owner===d.me&&r.status==="pending").length;
  const views=[["overview","Overview"],["fleets",`Fleets <span class="muted">${d.groups.length}</span>`],["ships",`Ships <span class="muted">${d.ships.length}</span>`],
    ["requests",`Requests${inReq?` <i class="ofl-n">${inReq}</i>`:""}`],["loans",`Loans${lent.length?` <span class="muted">${lent.length}</span>`:""}`],["rules","Permissions"],["history","History"]];
  const nav=`<div class="ofl-nav"><nav class="obk-sub">${views.map(([k,n])=>`<button class="${v===k?"on":""}" data-oflv="${k}">${n}</button>`).join("")}</nav>
    ${oflCan(d,"register")?`<button class="btn small primary ofl-reg-btn" data-oflpick="1">+ Register a ship</button>`:""}
    ${typeof ogxTabs==="function"?"":`<span class="ofl-share">${oflShareHtml()}</span>`}</div>`;
  const body=v==="fleets"?oflFleetsHtml(d):v==="ships"?oflShipsHtml(d):v==="requests"?oflRequestsHtml(d):v==="loans"?oflLoansHtml(d):v==="rules"?oflRulesHtml(d):v==="history"?oflHistoryHtml(d):oflOverviewHtml(d,lent);
  return nav+(S.og.flPick?oflRegisterHtml(d):"")+body; }

function oflShareHtml(){ const fm=S.og.flShare; if(!fm) return "";
  return `<label class="ofl-switch" title="Your orgs' members see the ship you're in and where you are, while Star Citizen and Quantum run. Kept in the server's memory only, never saved.">
    <input type="checkbox" data-oflshare ${fm.org_share!==false?"checked":""}> Share my ship &amp; location</label>`; }

// a ship as a photo tile (fleets, overview, pickers)
function oflTile(d,s,opts={}){ const live=(S.og.live||{})[s.owner], flying=live?.ship&&[s.name,s.full].some(n=>n&&n.toLowerCase()===live.ship.toLowerCase());
  return `<div class="ofl-tile2 ${flying?"live":""} ${opts.sel?"sel":""} ${opts.off?"off":""}" ${opts.attr||""} ${opts.attr||opts.check!=null?"":`data-oflcard="${s.id}"`} title="${esc(s.nickname||s.name)} · ${esc(oflPerson(d,s.owner).name)}${s.home?` · kept at ${esc(s.home)}`:""}">
    ${oflPic(s,"ofl-tile2-ph")}${opts.check!=null?`<span class="ofl-tick">${opts.check?"✓":""}</span>`:""}${opts.x||""}
    <div class="ofl-tile2-b"><b>${esc(s.nickname||s.name)}</b><small>${s.nickname?esc(s.name)+" · ":""}${esc(oflPerson(d,s.owner).name)}${s.role&&!opts.noRole?` · <span class="ofl-rolet">${esc(s.role)}</span>`:""}</small>
      ${opts.sub?`<small class="ofl-tile2-sub">${opts.sub}</small>`:""}</div>
    ${flying?`<span class="ofl-tile2-live">● FLYING</span>`:s.loan?`<span class="ofl-tile2-live warn">LENT</span>`:s.status!=="ready"?`<span class="ofl-tile2-live bad">${esc(OFL_STATUS[s.status]?.[0]||"")}</span>`:""}
</div>`; }

function oflOverviewHtml(d,lent){ const live=S.og.live||d.live||{}, online=Object.entries(live), inFleet=d.ships.filter(s=>s.group).length, mine=d.ships.filter(s=>oflOwn(d,s));
  const owners=new Set(d.ships.map(s=>s.owner)).size, ready=d.ships.filter(s=>s.status==="ready"&&!s.loan).length;
  const tile=(n,t,c)=>`<div class="ofl-tile"><b class="${c||""}">${n}</b><span>${t}</span></div>`;
  const onl=online.sort((a,b)=>(!!b[1].ship-!!a[1].ship)||(!!b[1].playing-!!a[1].playing)).map(([pid,v])=>{ const p=oflPerson(d,pid), reg=v.ship&&d.ships.find(s=>s.owner===pid&&[s.name,s.full].some(n=>n&&n.toLowerCase()===v.ship.toLowerCase()));
    return `<div class="ofl-live">${soAvDot({...p,online:true,playing:v.playing,status:v.status})}<div class="who"><b class="up-name" data-upid="${esc(pid)}">${esc(p.name)}</b>
      <small>${v.ship?`${v.aboard===false?"Last in":"In"} <b>${esc(reg?.nickname||v.ship)}</b>${reg?.nickname?` (${esc(v.ship)})`:""}`:v.playing?"In Star Citizen":"Online"}${oflWhere(v)?` · ${esc(oflWhere(v))}`:""}</small></div>
      ${v.ship?oflPic(reg||v.ship,"ofl-pic sm"):""}</div>`; }).join("");
  const free=d.ships.filter(s=>!s.group);
  return `<div class="ofl-tiles">${tile(d.ships.length,"Ships registered")}${tile(owners,"Members with ships")}${tile(ready,"Ready now","g")}${tile(online.length,"Online now")}${tile(inFleet,"In a fleet")}${tile(lent.length,"Lent out")}</div>
    <div class="og-grid2"><div>
      <div class="ogx-card"><div class="ogx-ch"><h3>Fleets</h3><span class="ogx-pill">${d.groups.length}</span><a class="ogx-link" data-oflv="fleets">Manage fleets →</a></div>
        ${d.groups.length?d.groups.map(g=>{ const ss=d.ships.filter(s=>s.group===g.id); return `<div class="ofl-ovf" data-oflopen="${g.id}" title="Open ${esc(g.name)}"><div class="ofl-ovf-h"><b>${esc(g.name)}</b>${g.purpose?`<span class="ogx-pp">${esc(g.purpose)}</span>`:""}<span class="muted">${ss.length} ship${ss.length===1?"":"s"}${g.leads.length?` · led by ${g.leads.map(x=>esc(oflPerson(d,x).name)).join(", ")}`:""}</span></div>
          <div class="ofl-strip">${ss.map(s=>oflTile(d,s)).join("")||`<span class="muted" style="font-size:12.5px">No ships yet.</span>`}</div></div>`; }).join("")
          :`<div class="ogx-empty">No fleets yet. <a class="ogx-link inl" data-oflv="fleets">Make one</a> to group ships for an operation, a wing or a squad.</div>`}
        ${free.length?`<div class="ogx-k">Not in a fleet · ${free.length}</div><div class="ofl-strip">${free.map(s=>oflTile(d,s)).join("")}</div>`:""}</div>
    </div><div>
      <div class="ogx-card"><div class="ogx-ch"><h3>Online now · ${online.length}</h3></div>${onl||`<div class="muted" style="font-size:12.5px">Nobody's online right now.</div>`}
        <div class="muted" style="font-size:11.5px;margin-top:8px">Ships and locations show for members sharing them (on unless they turn it off). Updates every 3 seconds.</div></div>
      <div class="ogx-card" style="margin-top:16px"><div class="ogx-ch"><h3>Your ships · ${mine.length}</h3></div>
        ${mine.length?`<div class="ofl-strip">${mine.map(s=>oflTile(d,s)).join("")}</div>`:`<div class="muted" style="font-size:12.5px">You haven't registered any ships with the org yet.</div>`}
        ${oflCan(d,"register")?`<button class="btn small primary" data-oflpick="1" style="margin-top:10px">+ Register a ship</button>`:`<div class="muted" style="font-size:12px;margin-top:6px">Your rank can't register ships. See Permissions.</div>`}</div>
    </div></div>`; }

// ---- registering ships: 1. pick them  2. say what the org may do with them, and the facts members need  3. done
function oflRegisterHtml(d){ const P=S.og.flPick;
  if(P.loading) return `<div class="ogx-card ofl-reg"><div class="so-empty">Loading My Fleet…</div></div>`;
  const have=new Set(d.ships.filter(s=>oflOwn(d,s)).map(s=>s.uid)), sel=P.ships.filter(s=>P.sel.has(s.uid));
  const steps=`<div class="ofl-steps">${["Pick your ships","Vehicle/Ship Registration","Check and register"].map((t,i)=>`<span class="${P.step===i+1?"on":P.step>i+1?"done":""}"><b>${P.step>i+1?"✓":i+1}</b>${t}</span>`).join("")}</div>`;
  const head=`<div class="ogx-ch"><h3>Register a ship with ${esc(S.og.data?.org?.name||"the org")}</h3><div class="ogx-ch-r"><button class="btn small ghost" data-oflpickx="1">Cancel</button></div></div>${steps}`;
  if(P.step===1){ if(!P.ships.length) return `<div class="ogx-card ofl-reg">${head}<div class="ogx-empty">My Fleet is empty. Add your ships there first (Ships › My Fleet), then register them here.</div></div>`;
    return `<div class="ogx-card ofl-reg">${head}<div class="muted" style="font-size:12.5px;margin-bottom:10px">Your ships stay in your hangar: the org can't hold them. Pick the ones your org can count on; you'll choose what they may do with each next.</div>
      <div class="ofl-pickgrid">${P.ships.map(s=>{ const on=have.has(s.uid), ck=P.sel.has(s.uid); return `<button class="ofl-pk2 ${ck?"sel":""} ${on?"have":""}" data-oflpk="${esc(s.uid)}" ${on?"disabled":""}>
        ${oflPic(s,"ofl-pk2-ph")}<span class="ofl-tick">${ck||on?"✓":""}</span><span class="ofl-pk2-b"><b>${esc(s.full||s.name)}</b><small>${on?"Already registered":s.scu?`${s.scu} SCU`:esc(s.maker||"")}</small></span></button>`; }).join("")}</div>
      <div class="ogx-acts"><button class="btn primary small" data-oflstep="2" ${P.sel.size?"":"disabled"}>Next: registration (${P.sel.size})</button><button class="btn small ghost" data-oflpickall="1">Pick all</button></div></div>`; }
  const f=P.form; const inp=(k,ph,max)=>`<input class="field" data-oflrf="${k}" maxlength="${max}" placeholder="${ph}" value="${esc(f[k]||"")}">`;
  if(P.step===2) return `<div class="ogx-card ofl-reg">${head}
    <div class="ofl-reg-ships">${sel.map(s=>`<span class="ofl-chip2">${oflPic(s,"ofl-pic sm")}${esc(s.full||s.name)}</span>`).join("")}</div>
    <div class="ofl-reg-grid"><div><div class="ogx-k" style="margin-top:0">Vehicle/Ship Registration</div>
        ${(d.ship_perms||[]).map(p=>`<label class="ofl-perm ${f.perms.includes(p.key)?"on":""}"><input type="checkbox" data-oflrp="${p.key}" ${f.perms.includes(p.key)?"checked":""}><span><b>${esc(p.label)}</b><small>${esc({request:"They send you a request with when, where to pick it up and drop it off. You say yes or no.",events:"It shows as available when you sign up for an event.",lend:"Officers can lend it out for you, without a request. Leave this off to decide every time.",crew:"Members can sign up to crew it with you (gunner, engineer, co-pilot…)."}[p.key]||"")}</small></span></label>`).join("")}
        <div class="ogx-k">Insurance</div>${oflInsSel('data-oflrf="insurance"',f.insurance||"org")}
        <div class="muted" style="font-size:11.5px;margin-top:6px">Registered ships can always be put in the org's fleets. You can change these at any time, and take the ship off the org fleet whenever you like.</div></div>
      <div><div class="ogx-k" style="margin-top:0">For members who'd use or crew it</div>
        <label class="ofl-lab">Your in-game handle (RSI)${inp("handle","So members can find you in game","40")}</label>
        <label class="ofl-lab">Where it's usually kept${inp("home","Like Area 18, New Babbage or Port Tressler","80")}</label>
        <div class="ofl-lab">When it's usually available${oflSchedHtml(f.sched)}${inp("avail","Anything else, like \"ask first on weekdays\"","120")}</div>
        ${sel.length===1?`<label class="ofl-lab">Nickname (optional)${inp("nickname","Like ISS Endeavour","40")}</label>`:""}
        <label class="ofl-lab">Notes (optional)${inp("note","Loadout, crew needed, rules for borrowing…","200")}</label></div></div>
    <div class="ogx-acts"><button class="btn small ghost" data-oflstep="1">← Back</button><button class="btn primary small" data-oflstep="3">Next: check</button></div></div>`;
  const pl=(d.ship_perms||[]).filter(p=>f.perms.includes(p.key));
  return `<div class="ogx-card ofl-reg">${head}
    <div class="ofl-confirm"><div class="ofl-strip">${sel.map(s=>`<div class="ofl-tile2">${oflPic(s,"ofl-tile2-ph")}<div class="ofl-tile2-b"><b>${esc((sel.length===1&&f.nickname)||s.full||s.name)}</b><small>Registered by ${esc(oflPerson(d,d.me).name)}</small></div></div>`).join("")}</div>
      <div><div class="ogx-k" style="margin-top:0">The org may</div>${pl.length?pl.map(p=>`<div class="ofl-ok">✓ ${esc(p.label)}</div>`).join(""):`<div class="muted">Nothing: they'll only see ${sel.length>1?"them":"it"} on the list.</div>`}
        ${[["Handle",f.handle],["Kept at",f.home],["Insurance",OFL_INS[f.insurance||"org"]],["Available",[oflSchedText(f.sched),f.avail].filter(Boolean).join(" · ")],["Notes",f.note]].filter(x=>x[1]).map(([k,v])=>`<div class="ofl-kv"><span>${k}</span><b>${esc(v)}</b></div>`).join("")}</div></div>
    <div class="ogx-acts"><button class="btn small ghost" data-oflstep="2">← Back</button><button class="btn primary small" data-oflpickgo="1">Register ${sel.length} ship${sel.length===1?"":"s"}</button></div></div>`; }

// ---- Fleets: each one a card of ship photos; add ships from a picker, take them out with ×
function oflFleetsHtml(d){ const canNew=oflCan(d,"fleets");
  const card=g=>{ const ss=d.ships.filter(s=>s.group===g.id), canEdit=oflCan(d,"fleets")||oflLead(d,g.id), ready=ss.filter(s=>s.status==="ready"&&!s.loan).length;
    const add=S.og.flAdd===g.id;
    return `<div class="ogx-card ofl-fcard ${add?"open":""} ${S.og.flFocus===g.id?"focus":""}" id="ofl-g-${g.id}"><div class="ofl-fleet-h"><div><div class="ofl-fleet-n"><b>${esc(g.name)}</b>${g.purpose?`<span class="ogx-pp">${esc(g.purpose)}</span>`:""}</div>
        <div class="muted" style="font-size:12.5px">${ss.length} ship${ss.length===1?"":"s"} · ${ready} ready${g.leads.length?` · Commander${g.leads.length>1?"s":""}: ${g.leads.map(x=>esc(oflPerson(d,x).name)).join(", ")}`:""}</div>
        ${g.description?`<div class="og-desc" style="font-size:12.5px;margin-top:4px">${esc(g.description)}</div>`:""}</div>
        <div class="ofl-fleet-acts">${canEdit?`<button class="btn small ghost" data-oflgedit="${g.id}">Edit</button>`:""}<button class="btn small ${add?"":"primary"}" data-ofladd="${g.id}">${add?"Done":"+ Add ships"}</button></div></div>
      ${S.og.flGrp?.id===g.id?oflGroupForm(d):""}
      <div class="ofl-strip big">${ss.map(s=>oflTile(d,s,{x:oflMayOut(d,s)?`<a class="ofl-x" data-oflout="${s.id}" title="Take it out of ${esc(g.name)}">×</a>`:"",
          sub:oflMayIn(d,s,g.id)||oflLead(d,g.id)?`<input class="ofl-role" data-qlist="ofl-roles" data-oflrole="${s.id}" maxlength="30" placeholder="+ role" value="${esc(s.role||"")}">`:"",noRole:oflMayIn(d,s,g.id)||oflLead(d,g.id)})).join("")}
        ${ss.length?"":`<div class="ogx-empty">No ships yet. Press <b>+ Add ships</b>.</div>`}</div>
      ${add?oflAddHtml(d,g):""}</div>`; };
  return `<datalist id="ofl-roles">${OFL_ROLES.map(r=>`<option value="${r}">`).join("")}</datalist>
    <div class="ofl-fleets">${d.groups.map(card).join("")}
      ${S.og.flGrp&&!S.og.flGrp.id?`<div class="ogx-card ofl-fcard">${oflGroupForm(d)}</div>`
        :canNew?`<button class="ofl-newfleet" data-oflgnew="1"><b>+</b><span>New fleet</span><small>A wing, a squad or a group for one op</small></button>`:""}</div>
    ${!d.groups.length&&!canNew?`<div class="ogx-empty">No fleets yet. Your rank can't create them; ask an officer.</div>`:""}`; }
function oflAddHtml(d,g){ const L=d.ships.filter(s=>s.group!==g.id), q=(S.og.flAddQ||"").toLowerCase();
  const show=L.filter(s=>!q||`${s.name} ${s.full||""} ${s.nickname||""} ${oflPerson(d,s.owner).name}`.toLowerCase().includes(q));
  return `<div class="ofl-add"><div class="ofl-add-h"><b>Add ships to ${esc(g.name)}</b><input class="search" id="ofl-addq" type="search" placeholder="Search ships or owners" value="${esc(S.og.flAddQ||"")}" autocomplete="off"></div>
    <div class="ofl-pickgrid">${show.map(s=>{ const ok=oflMayIn(d,s,g.id), other=s.group?oflGroup(d,s.group):null, out=!other||oflMayOut(d,s);
      const why=!ok?"Your rank can't add it":!out?`In ${other.name}: you can't move it`:other?`Moves it from ${other.name}`:"";
      return oflTile(d,s,{off:!(ok&&out),attr:ok&&out?`data-ofladdgo="${s.id}" role="button"`:"",sub:esc(why)}); }).join("")||`<div class="ogx-empty">${L.length?"Nothing matches.":"Every ship is in this fleet already."}</div>`}</div></div>`; }
function oflGroupForm(d){ const f=S.og.flGrp;
  const leads=f.id?(oflGroup(d,f.id)?.leads||[]):[], canLeads=f.id&&oflCan(d,"fleets");
  return `<div class="ofl-form"><div class="ogx-k" style="margin-top:0">${f.id?"Edit fleet":"New fleet"}</div>
    <div class="ofl-reg-grid"><div><label class="ofl-lab">Name<input class="field" data-oflg="name" maxlength="40" placeholder="Like Mining Wing or Escort Group" value="${esc(f.name||"")}"></label>
      <label class="ofl-lab">Purpose<input class="field" data-oflg="purpose" maxlength="30" data-qlist="ofl-purposes" placeholder="Mining, Escort, Cargo…" value="${esc(f.purpose||"")}"></label>
      <datalist id="ofl-purposes">${["Mining","Salvage","Cargo","Escort","Combat","Exploration","Medical","Refuel","Racing","Training"].map(k=>`<option value="${esc(k)}">`).join("")}</datalist>
      <label class="ofl-lab">What it's for (optional)<textarea class="field" data-oflg="description" rows="2" maxlength="500">${esc(f.description||"")}</textarea></label></div>
    <div>${canLeads?`<div class="ogx-k" style="margin-top:0">Commanders <span class="muted" style="text-transform:none;letter-spacing:0">put ships in this fleet, take them out and edit it</span></div>
      <div class="ogx-chips">${leads.map(x=>`<span class="ogx-chip">${esc(oflPerson(d,x).name)} <a data-ofllead="${esc(x)}" title="No longer a commander" style="cursor:pointer">×</a></span>`).join("")||`<span class="muted" style="font-size:12px">None yet.</span>`}</div>
      <select class="field" data-ofllead-add="1" style="margin-top:8px"><option value="">Add a commander…</option>${(S.og.data?.members||[]).filter(m=>!leads.includes(m.id)).map(m=>`<option value="${esc(m.id)}">${esc(m.name)}</option>`).join("")}</select>`
      :f.id?"":`<div class="muted" style="font-size:12.5px">Pick commanders after it's created (Edit).</div>`}</div></div>
    <div class="ogx-acts"><button class="btn small primary" data-oflgsave="1">${f.id?"Save":"Create fleet"}</button><button class="btn small ghost" data-oflgcancel="1">Cancel</button>
      ${f.id&&oflCan(d,"fleets")?`<button class="btn small ghost" data-oflgdel="${f.id}">${S.og.arm==="fg"+f.id?"Delete? Its ships stay in the org fleet. Click again":"Delete fleet"}</button>`:""}</div></div>`; }

// ---- every ship: photo cards with the owner's details, what the org may do, and the actions you have
function oflShipsHtml(d){ const F=S.og.flF, q=F.q.trim().toLowerCase();
  let L=d.ships.filter(s=>(!q||`${s.name} ${s.full||""} ${s.nickname||""} ${s.maker||""} ${s.home||""} ${oflPerson(d,s.owner).name}`.toLowerCase().includes(q))
    &&(!F.who||(F.who==="me"?oflOwn(d,s):s.owner===F.who))&&(!F.grp||(F.grp==="none"?!s.group:F.grp==="ask"?oflMayAsk(d,s)&&!s.loan:String(s.group)===F.grp)));
  const owners=[...new Set(d.ships.map(s=>s.owner))].map(id=>oflPerson(d,id)).sort((a,b)=>a.name.localeCompare(b.name));
  const card=s=>{ const g=oflGroup(d,s.group), ed=S.og.flEdit===s.id, rq=S.og.flReq===s.id, ln=S.og.flLend===s.id;
    const mine=(d.requests||[]).find(r=>r.ship===s.id&&r.from===d.me&&r.status==="pending");
    const facts=[s.home?`<span>Kept at <b>${esc(s.home)}</b></span>`:"",`<span>${esc(oflInsShort(d,s))}</span>`,s.sched?.days?.length||s.avail?`<span>Available <b>${esc([oflSchedText(s.sched),s.avail].filter(Boolean).join(" · "))}</b></span>`:"",s.handle?`<span>Handle <b>${esc(s.handle)}</b></span>`:""].filter(Boolean).join("");
    return `<div class="ofl-sc ${ed||rq||ln?"open":""}"><div class="ofl-sc-ph" data-oflcard="${s.id}" title="See this ship" style="${oflPhoto(s)?`background-image:url('${esc(oflPhoto(s))}')`:""}">${oflPhoto(s)?"":oflShipIcon(s.name,"ofl-ic lg")}
        <div class="ofl-sc-tags">${oflStatus(s)}${s.main?`<span class="ofl-st ok">★ Main</span>`:""}${g?`<span class="ofl-st">${esc(g.name)}${s.role?" · "+esc(s.role):""}</span>`:""}</div></div>
      <div class="ofl-sc-b"><div class="ofl-sc-t"><b class="ofl-sc-name" data-oflcard="${s.id}" title="See this ship">${oflLabel(s)}</b>${oflPerms(d,s)}</div>
        <small>${esc(s.maker||"")}${s.scu?` · ${s.scu} SCU`:""} · registered by <b>${esc(oflPerson(d,s.owner).name)}</b>${oflOwn(d,s)?" (you)":""}</small>
        ${facts?`<div class="ofl-facts">${facts}</div>`:""}
        ${s.loan?`<div class="ofl-st warn" style="margin-top:6px">Lent to ${esc(oflPerson(d,s.loan.to).name)} · ${oflDue(s.loan)}</div>`:""}${s.note?`<div class="muted" style="font-size:12px;margin-top:4px">${esc(s.note)}</div>`:""}
        <div class="ofl-acts">${oflMayAsk(d,s)?(mine?`<span class="ofl-st warn">Requested · waiting for ${esc(oflPerson(d,s.owner).name)}</span><button class="btn small ghost" data-oflrqx="${mine.id}">Cancel request</button>`
            :`<button class="btn small primary" data-oflrq="${s.id}">${rq?"Close":"Request to use"}</button>`):""}
          ${oflOwn(d,s)?`<button class="btn small ${s.main?"primary":"ghost"}" data-oflmain="${s.id}" title="${s.main?"Your main ship: it's behind your member placard":"Show this ship behind your member placard"}">${s.main?"★ Main ship":"☆ Make main"}</button>`:""}
          ${oflMayEdit(d,s)?`<button class="btn small ghost" data-ofledit="${s.id}">${ed?"Close":"Edit"}</button>`:""}
          ${s.loan?(s.loan.to===d.me||oflOwn(d,s)||oflCan(d,"loans")?`<button class="btn small" data-oflret="${s.loan.id}">Mark returned</button>`:""):oflMayLend(d,s)?`<button class="btn small ghost" data-ofllend="${s.id}">Lend</button>`:""}</div></div>
      ${ed?oflEditHtml(d,s):""}${ln?oflLendHtml(d,s):""}${rq?oflReqForm(d,s):""}</div>`; };
  return `<div class="ofl-bar"><input class="search" id="ofl-q" type="search" placeholder="Search ships, makers, owners or where they're kept" value="${esc(F.q)}" autocomplete="off">
      <select class="field" data-oflf="who"><option value="">Everyone's ships</option><option value="me" ${F.who==="me"?"selected":""}>My ships</option>${owners.map(p=>`<option value="${esc(p.id)}" ${F.who===p.id?"selected":""}>${esc(p.name)}</option>`).join("")}</select>
      <select class="field" data-oflf="grp"><option value="">Every fleet</option><option value="ask" ${F.grp==="ask"?"selected":""}>I can ask to use</option><option value="none" ${F.grp==="none"?"selected":""}>Not in a fleet</option>${d.groups.map(g=>`<option value="${g.id}" ${F.grp===String(g.id)?"selected":""}>${esc(g.name)}</option>`).join("")}</select></div>
    <div id="ofl-list" class="ofl-scs">${L.length?L.map(card).join(""):`<div class="ogx-empty">${d.ships.length?"No ships match.":"No ships in the org fleet yet. Members register theirs with + Register a ship."}</div>`}</div>`; }

function oflEditHtml(d,s){ const own=oflOwn(d,s);
  return `<div class="ofl-sub"><div class="ofl-reg-grid"><div>
      ${own?`<div class="ogx-k" style="margin-top:0">Vehicle/Ship Registration</div>${(d.ship_perms||[]).map(p=>`<label class="ofl-perm sm ${oflHas(s,p.key)?"on":""}"><input type="checkbox" data-oflxp="${p.key}" ${oflHas(s,p.key)?"checked":""}><b>${esc(p.label)}</b></label>`).join("")}`:`<div class="muted" style="font-size:12.5px">Only ${esc(oflPerson(d,s.owner).name)} decides what the org may do with it.</div>`}
      <div class="ogx-k">Insurance</div>${own?oflInsSel('data-oflx="insurance"',oflIns(s)):`<div class="muted" style="font-size:12.5px">${esc(oflInsShort(d,s))} (the owner decides)</div>`}</div>
    <div><label class="ofl-lab">Status<select class="field" data-oflx="status">${Object.entries(OFL_STATUS).map(([k,[t]])=>`<option value="${k}" ${s.status===k?"selected":""}>${t}</option>`).join("")}</select></label>
      <label class="ofl-lab">Nickname<input class="field" data-oflx="nickname" maxlength="40" placeholder="Like ISS Endeavour" value="${esc(s.nickname||"")}"></label>
      <label class="ofl-lab">Where it's usually kept<input class="field" data-oflx="home" maxlength="80" value="${esc(s.home||"")}"></label>
      <div class="ofl-lab">Usually available${oflSchedHtml(s.sched)}<input class="field" data-oflx="avail" maxlength="120" placeholder="Anything else about when" value="${esc(s.avail||"")}"></div>
      <label class="ofl-lab">In-game handle<input class="field" data-oflx="handle" maxlength="40" value="${esc(s.handle||"")}"></label>
      <label class="ofl-lab">Notes<input class="field" data-oflx="note" maxlength="200" value="${esc(s.note||"")}"></label></div></div>
    <div class="ogx-acts"><button class="btn small primary" data-oflsave="${s.id}">Save</button>
      <button class="btn small ghost" data-oflunreg="${s.id}">${S.og.arm==="un"+s.id?"Take it off the org fleet? Click again":"Take off the org fleet"}</button></div></div>`; }

function oflLendHtml(d,s){ const ms=(S.og.data?.members||[]).filter(m=>m.id!==s.owner), all=S.og.data?.members||[];
  const now=Date.now()/1000, f=S.og.flLendF&&S.og.flLendF.ship===s.id?S.og.flLendF
    :(S.og.flLendF={ship:s.id,to:"",due:Math.ceil(now/1800)*1800+3*3600,return_at:s.home||"",return_to:s.owner,refuel:true,repair:true,cover:oflIns(s),note:""});
  return `<div class="ofl-sub ofl-lendf"><div class="ogx-k" style="margin-top:0">Loan out ${esc(s.nickname||s.full||s.name)}</div>
    <div class="ofl-grid3">
    <label class="ofl-lab">Lend to<select class="field" data-ofll="to"><option value="">Pick a member…</option>${ms.map(m=>`<option value="${esc(m.id)}" ${f.to===m.id?"selected":""}>${esc(m.name)}</option>`).join("")}</select></label>
    <label class="ofl-lab">Deliver it back by (your time)<input class="field" type="datetime-local" data-ofll="due" value="${f.due?oflLocal(f.due):""}"></label>
    <label class="ofl-lab">Where to drop it back off<input class="field" data-ofll="return_at" maxlength="80" placeholder="Like Area 18, hangar 03" value="${esc(f.return_at||"")}"></label>
    <label class="ofl-lab">Who to drop it off to<select class="field" data-ofll="return_to">${all.filter(m=>m.id!==f.to).map(m=>`<option value="${esc(m.id)}" ${f.return_to===m.id?"selected":""}>${esc(m.name)}${m.id===s.owner?" (owner)":""}</option>`).join("")}</select></label>
    <label class="ofl-lab">If it's destroyed, insurance is covered by<select class="field" data-ofll="cover">${Object.entries(OFL_COVER).map(([k,t])=>`<option value="${k}" ${f.cover===k?"selected":""}>${t}</option>`).join("")}</select></label>
    <div class="ofl-lab">Return it<div class="ofl-checks"><label><input type="checkbox" data-ofll="refuel" ${f.refuel?"checked":""}> Refueled</label><label><input type="checkbox" data-ofll="repair" ${f.repair?"checked":""}> Repaired</label></div></div></div>
    <label class="ofl-lab">Note (optional)<input class="field" data-ofll="note" maxlength="200" placeholder="For the mining op, cargo to bring back…" value="${esc(f.note||"")}"></label>
    <div class="ogx-acts"><button class="btn small primary" data-ofllendgo="${s.id}">Lend it</button><button class="btn small ghost" data-ofllendx="1">Cancel</button>
      <span class="muted" style="font-size:12px">They get a message with these terms.</span></div></div>`; }

// ---- asking to use someone's ship
function oflReqForm(d,s){ const now=Date.now()/1000, f=S.og.flReqF||(S.og.flReqF={from:Math.ceil(now/1800)*1800+1800,hours:3});
  const evs=(S.og.data?.events||[]).filter(e=>e.starts+(e.minutes||60)*60>now);
  return `<div class="ofl-sub ofl-reqf"><div class="ogx-k" style="margin-top:0">Ask ${esc(oflPerson(d,s.owner).name)} to use their ${esc(s.nickname||s.name)}${s.home?` <span class="muted" style="text-transform:none;letter-spacing:0">· usually kept at ${esc(s.home)}</span>`:""}</div>
    <div class="ofl-grid3">
      <label class="ofl-lab">Needed from (your time)<input class="field" type="datetime-local" data-oflq="from" value="${oflLocal(f.from)}"></label>
      <label class="ofl-lab">Until<input class="field" type="datetime-local" data-oflq="until" value="${oflLocal(f.until||f.from+f.hours*3600)}"></label>
      <label class="ofl-lab">For<input class="field" data-oflq="purpose" data-qlist="ofl-purp" maxlength="60" placeholder="Mining, a bounty run…" value="${esc(f.purpose||"")}"></label>
      <label class="ofl-lab">Where to pick it up<input class="field" data-oflq="pickup" maxlength="80" placeholder="${esc(s.home?`Like ${s.home}, hangar 03`:"Like Area 18, hangar 03")}" value="${esc(f.pickup||"")}"></label>
      <label class="ofl-lab">Where to drop it off<input class="field" data-oflq="dropoff" maxlength="80" placeholder="Same place, or where you'll leave it" value="${esc(f.dropoff||"")}"></label>
      <label class="ofl-lab">For an org event (optional)<select class="field" data-oflq="event"><option value="">No event</option>${evs.map(e=>`<option value="${e.id}" ${String(f.event)===String(e.id)?"selected":""}>${esc(e.title)} · ${esc(oflWhen(e.starts))}</option>`).join("")}</select></label></div>
    <datalist id="ofl-purp">${OFL_PURPOSES.map(x=>`<option value="${x}">`).join("")}</datalist>
    <label class="ofl-lab">Message (optional)<textarea class="field" data-oflq="note" rows="2" maxlength="400" placeholder="Anything they should know: crew, cargo, what you'll do with it">${esc(f.note||"")}</textarea></label>
    <div class="ogx-acts"><button class="btn small primary" data-oflrqgo="${s.id}">Send request</button><button class="btn small ghost" data-oflrq="${s.id}">Cancel</button>
      <span class="muted" style="font-size:12px">${esc(oflPerson(d,s.owner).name)} gets a message and answers here; a yes lends it to you until the end time.</span></div></div>`; }
function oflRequestsHtml(d){ const R=d.requests||[], inc=R.filter(r=>r.owner===d.me&&r.status==="pending"), out=R.filter(r=>r.from===d.me&&r.status==="pending"), old=R.filter(r=>r.status!=="pending");
  const st={approved:["Approved","ok"],declined:["Declined","bad"],cancelled:["Withdrawn",""],returned:["Returned","ok"]};
  const row=(r,kind)=>{ const s=oflShip(d,r.ship), who=oflPerson(d,kind==="in"?r.from:r.owner), ev=r.event?(S.og.data?.events||[]).find(e=>e.id===r.event):null;
    return `<div class="ofl-req ${kind}">${oflPic(s||"","ofl-req-ph")}<div class="ofl-req-b">
      <div class="ofl-req-h"><b>${kind==="in"?`${esc(who.name)} wants your ${s?esc(s.nickname||s.name):"ship"}`:kind==="out"?`Your request for ${esc(who.name)}'s ${s?esc(s.nickname||s.name):"ship"}`:`${esc(oflPerson(d,r.from).name)} → ${esc(oflPerson(d,r.owner).name)}'s ${s?esc(s.nickname||s.name):"ship"}`}</b>
        ${kind==="old"?`<span class="ofl-st ${st[r.status]?.[1]||""}">${st[r.status]?.[0]||esc(r.status)}</span>`:`<span class="muted" style="font-size:12px">${soAgo(r.at)}</span>`}</div>
      <div class="ofl-req-g"><span><i>When</i>${esc(oflWhen(r.need_from))} → ${esc(oflWhen(r.need_until))}</span>${r.pickup?`<span><i>Pick up</i>${esc(r.pickup)}</span>`:""}${r.dropoff?`<span><i>Drop off</i>${esc(r.dropoff)}</span>`:""}
        ${r.purpose?`<span><i>For</i>${esc(r.purpose)}</span>`:""}${ev?`<span><i>Event</i>${esc(ev.title)}</span>`:""}</div>
      ${r.note?`<div class="ofl-req-note">“${esc(r.note)}”</div>`:""}${r.reply?`<div class="ofl-req-note reply">${esc(oflPerson(d,r.owner).name)}: “${esc(r.reply)}”</div>`:""}
      ${kind==="in"?`<div class="ogx-acts"><input class="field" data-oflreply="${r.id}" maxlength="300" placeholder="Reply (optional): fuel's full, bring it back by 5…" value="${esc(S.og.flReply[r.id]||"")}" style="flex:1;min-width:220px">
          <button class="btn small primary" data-oflrqok="${r.id}" data-yes="1">Yes, lend it</button><button class="btn small ghost" data-oflrqok="${r.id}" data-yes="0">No</button></div>`
        :kind==="out"?`<div class="ogx-acts"><button class="btn small ghost" data-oflrqx="${r.id}">Cancel request</button></div>`:""}</div></div>`; };
  return `<div class="og-grid2"><div><div class="ogx-card"><div class="ogx-ch"><h3>For your ships</h3><span class="ogx-pill ${inc.length?"warn":""}">${inc.length} waiting</span></div>
        ${inc.length?inc.map(r=>row(r,"in")).join(""):`<div class="ogx-empty">Nobody's asking for your ships right now.</div>`}</div>
      <div class="ogx-card" style="margin-top:16px"><div class="ogx-ch"><h3>Your requests</h3><span class="ogx-pill">${out.length} waiting</span><a class="ogx-link" data-oflv="ships" data-oflask="1">Find a ship to ask for →</a></div>
        ${out.length?out.map(r=>row(r,"out")).join(""):`<div class="ogx-empty">You haven't asked for anyone's ship. Under Ships, press <b>Request to use</b>.</div>`}</div></div>
    <div><div class="ogx-card"><div class="ogx-ch"><h3>Answered</h3></div>${old.length?old.slice(0,30).map(r=>row(r,"old")).join(""):`<div class="ogx-empty">Nothing yet.</div>`}</div></div></div>`; }

// ---- loans
function oflLoansHtml(d){ const act=d.loans.filter(l=>!l.returned).sort((a,b)=>(a.due||9e12)-(b.due||9e12)), done=d.loans.filter(l=>l.returned);
  const card=l=>{ const s=oflShip(d,l.ship), may=l.to===d.me||l.from===d.me||oflCan(d,"loans");
    return `<div class="ofl-loan ${l.due&&l.due<Date.now()/1000&&!l.returned?"late":""}">${oflPic(s||"","ofl-req-ph")}<div class="ofl-main">
      <b>${s?oflLabel(s):"A ship no longer in the org fleet"}</b>
      <small>${esc(oflPerson(d,l.from).name)} → <b>${esc(oflPerson(d,l.to).name)}</b> · since ${new Date(l.start*1000).toLocaleDateString([], {day:"numeric",month:"short"})}${l.returned?` · returned ${soAgo(l.returned)}`:` · ${oflDue(l)}`}</small>
      ${oflTerms(d,l)}${l.note?`<div class="muted" style="font-size:12px">${esc(l.note)}</div>`:""}</div>
      ${!l.returned&&may?`<button class="btn small" data-oflret="${l.id}">Mark returned</button>`:""}</div>`; };
  // ships you may lend now: your own, and ships whose owners let officers lend them (if you manage loans)
  const can=d.ships.filter(s=>oflMayLend(d,s)&&!s.loan&&s.status!=="unavailable"), pick=can.find(s=>s.id===S.og.flLend);
  const lend=`<div class="ogx-card ofl-lendbox"><div class="ogx-ch"><h3>Loan out a vehicle</h3><span class="ogx-pill">${can.length} available</span></div>
    ${can.length?`<div class="ofl-strip">${can.map(s=>`<button class="ofl-tile2 ${pick&&pick.id===s.id?"sel":""}" data-ofllend="${s.id}">${oflPic(s,"ofl-tile2-ph")}<div class="ofl-tile2-b"><b>${oflLabel(s)}</b><small>${oflOwn(d,s)?"Yours":esc(oflPerson(d,s.owner).name)}${s.home?" · "+esc(s.home):""}</small></div></button>`).join("")}</div>
      ${pick?oflLendHtml(d,pick):`<div class="muted" style="font-size:12.5px;margin-top:8px">Pick a ship to set the terms.</div>`}`
      :`<div class="ogx-empty">${d.ships.some(s=>oflOwn(d,s))?"Your ships are all lent out or not available.":"You have no ships you can lend. Register yours with + Register a ship; owners can also let officers lend theirs."}</div>`}</div>`;
  return `${lend}<div class="og-grid2" style="margin-top:16px"><div class="ogx-card"><div class="ogx-ch"><h3>Vehicles/Ships Loaned · ${act.length}</h3></div>${act.length?act.map(card).join(""):`<div class="ogx-empty">No ships are lent out. Loans and approved requests show here.</div>`}</div>
    <div class="ogx-card"><div class="ogx-ch"><h3>Vehicle/Ship Loaner Log</h3><span class="ogx-pill">last 30 days</span></div>${done.length?done.map(card).join(""):`<div class="ogx-empty">None yet.</div>`}</div></div>`; }
function oflTerms(d,l){ const t=[l.return_at?`<span><i>Drop off</i>${esc(l.return_at)}</span>`:"",l.return_to?`<span><i>To</i>${esc(oflPerson(d,l.return_to).name)}</span>`:"",
    l.due?`<span><i>Back by</i>${esc(oflWhen(l.due))}</span>`:"",l.refuel||l.repair?`<span><i>Return</i>${[l.refuel?"refueled":"",l.repair?"repaired":""].filter(Boolean).join(" and ")}</span>`:"",
    `<span><i>Insurance</i>${esc(OFL_COVER[l.cover||"org"])} covers it</span>`].filter(Boolean).join("");
  return `<div class="ofl-req-g">${t}</div>`; }


// ---- permissions: the owner sets each one; everyone sees them
function oflRulesHtml(d){ const own=d.owner===d.me, ranks=d.ranks||[], mem=S.og.data?.members||[];
  const rows=d.caps.map(c=>{ const r=d.rules[c.key], has=oflCan(d,c.key);
    const who=r.mode==="all"?"Everyone":r.mode==="nobody"?"Only the owner":(r.ranks.map(id=>ranks.find(x=>x.id===id)?.name).filter(Boolean).join(", ")||"No rank");
    const extra=r.members.map(id=>oflPerson(d,id).name);
    if(!own) return `<div class="ofl-rule"><div><b>${esc(c.label)}</b><small>${esc(who)}${extra.length?` · plus ${extra.map(esc).join(", ")}`:""}</small></div><span class="ofl-st ${has?"ok":""}">${has?"You can":"You can't"}</span></div>`;
    return `<div class="ofl-rule edit"><div><b>${esc(c.label)}</b>${r.default?`<small>Default</small>`:""}</div>
      <div class="ofl-rule-set"><select class="field" data-oflmode="${c.key}">${[["all","Everyone"],["ranks","Chosen ranks"],["nobody","Only me (the owner)"]].map(([k,t])=>`<option value="${k}" ${r.mode===k?"selected":""}>${t}</option>`).join("")}</select>
        ${r.mode==="ranks"?`<div class="ofl-ranks">${ranks.map(x=>`<label><input type="checkbox" data-oflrank="${c.key}" value="${x.id}" ${r.ranks.includes(x.id)?"checked":""}>${esc(x.name)}</label>`).join("")}
          <a class="lnk" data-oflabove="${c.key}" title="Tick a rank, then this ticks every rank above it">+ ranks above</a></div>`:""}
        <div class="ogx-chips">${r.members.map(id=>`<span class="ogx-chip">${esc(oflPerson(d,id).name)} <a data-oflmemx="${c.key}" data-m="${esc(id)}" title="Remove" style="cursor:pointer">×</a></span>`).join("")}
          ${r.mode==="all"?"":`<select class="field ofl-sel" data-oflmem="${c.key}"><option value="">Also allow a member…</option>${mem.filter(m=>!r.members.includes(m.id)&&m.id!==d.owner).map(m=>`<option value="${esc(m.id)}">${esc(m.name)}</option>`).join("")}</select>`}</div></div></div>`; }).join("");
  return `<div class="ogx-card"><div class="ogx-ch"><h3>${own?"Who can do what in the fleet":"Who can do what (set by the owner)"}</h3></div>
    <div class="muted" style="font-size:12.5px;margin-bottom:8px">Every ship stays in its owner's hangar, so each owner also decides, per ship, what the org may do with it (requests, events, lending by officers, crew). Any registered ship can be put in a fleet. These permissions apply on top of that. A ship's owner can always edit it, lend it, take it out of a fleet and take it off the org fleet; fleet commanders manage their own fleet; the org's owner can do everything.</div>
    ${rows}</div>`; }

function oflHistoryHtml(d){ return `<div class="ogx-card"><div class="ogx-ch"><h3>History</h3><span class="ogx-pill">last ${d.log.length} changes</span></div>
  ${d.log.length?d.log.map(l=>`<div class="ofl-log"><span class="muted">${soAgo(l.at)}</span><span><b>${esc(oflPerson(d,l.who).name)}</b> ${esc(l.text)}</span></div>`).join(""):`<div class="muted" style="font-size:12.5px">Nothing yet.</div>`}</div>`; }

// ---- clicks
function ogFleetWire(P){ if(S.og.tab!=="fleet") return; const d=S.og.fl; const on=(sel,fn)=>{ for(const el of P.querySelectorAll(sel)) el.onclick=e=>fn(el,e); };
  // Fleet › Overview: a fleet (its name or any of its ships) opens it under Fleets
  on("[data-oflopen]",el=>{ const id=+el.dataset.oflopen; S.og.fv="fleets"; S.og.flFocus=id; ogRender();
    setTimeout(()=>document.getElementById("ofl-g-"+id)?.scrollIntoView({behavior:"smooth",block:"start"}),60);
    setTimeout(()=>{ if(S.og.flFocus===id){ S.og.flFocus=null; document.getElementById("ofl-g-"+id)?.classList.remove("focus"); } },4000); });
  on("[data-oflv]",el=>{ S.og.fv=el.dataset.oflv; if(el.dataset.oflask) S.og.flF.grp="ask"; ogRender(); });
  for(const sh of P.querySelectorAll("[data-oflshare]")) sh.onchange=async()=>{ const r=await api().friendmap_set(null,null,sh.checked); if(r?.ok===false) return toast(r.error);
    S.og.flShare=r; toast(sh.checked?"Your orgs' members can see your ship and where you are":"Your orgs no longer see your ship or where you are"); };
  if(!d||d.error) return;
  // fleets
  on("[data-oflgnew]",()=>{ S.og.flGrp={name:"",purpose:"",description:""}; S.og.fv="fleets"; ogRender(); P.ownerDocument.querySelector('#og-panel [data-oflg="name"]')?.focus(); });
  on("[data-oflgedit]",el=>{ const g=oflGroup(d,+el.dataset.oflgedit); S.og.flGrp=S.og.flGrp?.id===g.id?null:{...g}; S.og.fv="fleets"; ogRender(); });
  for(const el of P.querySelectorAll("[data-oflg]")) el.oninput=()=>{ S.og.flGrp[el.dataset.oflg]=el.value; };
  on("[data-oflgcancel]",()=>{ S.og.flGrp=null; ogRender(); });
  on("[data-oflgsave]",async()=>{ const f=S.og.flGrp; if(await oflDo("group/save",{id:f.id||null,name:f.name,purpose:f.purpose,description:f.description},f.id?"Fleet saved":"Fleet created: add ships to it")){ S.og.flGrp=null; if(!f.id){ const g=S.og.fl.groups.find(x=>x.name===f.name); if(g) S.og.flAdd=g.id; } ogRender(); } });
  on("[data-oflgdel]",el=>ogArm("fg"+el.dataset.oflgdel,async()=>{ if(await oflDo("group/delete",{id:+el.dataset.oflgdel},"Fleet deleted: its ships stay in the org fleet")){ S.og.flGrp=null; ogRender(); } }));
  const la=P.querySelector("[data-ofllead-add]"); if(la) la.onchange=()=>{ if(la.value) oflDo("group/lead",{group:S.og.flGrp.id,member:la.value,on:true},"Commander added"); };
  on("[data-ofllead]",el=>oflDo("group/lead",{group:S.og.flGrp.id,member:el.dataset.ofllead,on:false},"No longer a commander"));
  on("[data-ofladd]",el=>{ const g=+el.dataset.ofladd; S.og.flAdd=S.og.flAdd===g?null:g; S.og.flAddQ=""; ogRender(); });
  on("[data-ofladdgo]",el=>oflDo("assign",{ship:+el.dataset.ofladdgo,group:S.og.flAdd},"Added to the fleet"));
  on("[data-oflout]",el=>oflDo("assign",{ship:+el.dataset.oflout,group:0},"Taken out of the fleet"));
  for(const el of P.querySelectorAll("[data-oflrole]")) el.onchange=()=>{ const s=oflShip(d,+el.dataset.oflrole); if(s) oflDo("assign",{ship:s.id,group:s.group,role:el.value},"Role saved"); };
  const aq=P.querySelector("#ofl-addq"); if(aq) aq.oninput=()=>{ S.og.flAddQ=aq.value; const k=aq.selectionStart; ogRender(); const n=$("ofl-addq"); if(n){ n.focus(); n.setSelectionRange(k,k); } };
  // ships
  const q=P.querySelector("#ofl-q"); if(q) q.oninput=()=>{ S.og.flF.q=q.value; const k=q.selectionStart; ogRender(); const n=$("ofl-q"); if(n){ n.focus(); n.setSelectionRange(k,k); } };
  for(const el of P.querySelectorAll("[data-oflf]")) el.onchange=()=>{ S.og.flF[el.dataset.oflf]=el.value; ogRender(); };
  on("[data-ofledit]",el=>{ const id=+el.dataset.ofledit; S.og.flEdit=S.og.flEdit===id?null:id; S.og.flLend=null; S.og.flReq=null; ogRender(); });
  on("[data-oflsave]",async el=>{ const box=el.closest(".ofl-sub"), g=k=>(box.querySelector(`[data-oflx="${k}"]:checked`)||box.querySelector(`[data-oflx="${k}"]:not([type=radio])`))?.value, s=oflShip(d,+el.dataset.oflsave);
    const body={ship:s.id,status:g("status"),nickname:g("nickname"),home:g("home"),insurance:g("insurance"),avail:g("avail"),handle:g("handle"),note:g("note"),sched:oflSchedRead(box.querySelector(".ofl-sched"))};
    if(oflOwn(d,s)) body.perms=[...box.querySelectorAll("[data-oflxp]")].filter(x=>x.checked).map(x=>x.dataset.oflxp);
    if(await oflDo("ship",body,"Saved")){ S.og.flEdit=null; ogRender(); } });
  on("[data-oflunreg]",el=>ogArm("un"+el.dataset.oflunreg,async()=>{ if(await oflDo("unregister",{ship:+el.dataset.oflunreg},"Taken off the org fleet")){ S.og.flEdit=null; ogRender(); } }));
  on("[data-ofllend]",el=>{ const id=+el.dataset.ofllend; S.og.flLend=S.og.flLend===id?null:id; S.og.flLendF=null; S.og.flEdit=null; S.og.flReq=null; ogRender(); });
  on("[data-ofllendx]",()=>{ S.og.flLend=null; S.og.flLendF=null; ogRender(); });
  for(const el of P.querySelectorAll("[data-ofll]")) el.oninput=el.onchange=()=>{ const f=S.og.flLendF, k=el.dataset.ofll; if(!f) return;
    if(el.type==="checkbox") f[k]=el.checked; else if(k==="due"){ const t=Math.floor(new Date(el.value)/1000); f.due=t||null; } else f[k]=el.value;
    if(k==="to"){ if(f.return_to===f.to) f.return_to=oflShip(d,f.ship)?.owner||""; ogRender(); } };
  on("[data-ofllendgo]",async el=>{ const f=S.og.flLendF;
    if(!f?.to) return toast("Pick who you're lending it to");
    if(f.due&&f.due<Date.now()/1000+300) return toast("Pick a time to deliver it back that's later than now");
    if(await oflDo("loan",{ship:+el.dataset.ofllendgo,to:f.to,due:f.due||null,return_at:f.return_at||"",return_to:f.return_to||"",refuel:!!f.refuel,repair:!!f.repair,cover:f.cover,note:f.note||""},"Lent out: they've been told the terms")){ S.og.flLend=null; S.og.flLendF=null; ogRender(); } });
  on("[data-oflret]",el=>oflDo("return",{loan:+el.dataset.oflret},"Marked returned"));
  on("[data-oflmain]",el=>{ const s=oflShip(d,+el.dataset.oflmain); if(s) oflDo("ship",{ship:s.id,main:!s.main},s.main?"Main ship cleared":"Main ship set"); });
  // requests
  on("[data-oflrq]",el=>{ const id=+el.dataset.oflrq; S.og.flReq=S.og.flReq===id?null:id; S.og.flReqF=null; S.og.flEdit=null; S.og.flLend=null; ogRender(); });
  for(const el of P.querySelectorAll("[data-oflq]")) el.oninput=el.onchange=()=>{ const f=S.og.flReqF, k=el.dataset.oflq;
    if(k==="from"||k==="until"){ const t=Math.floor(new Date(el.value)/1000); if(t) f[k]=t; } else f[k]=el.value; };
  on("[data-oflrqgo]",async el=>{ const f=S.og.flReqF, until=f.until||f.from+f.hours*3600;
    if(await oflDo("request",{ship:+el.dataset.oflrqgo,from:f.from,until,pickup:f.pickup||"",dropoff:f.dropoff||"",purpose:f.purpose||"",event:f.event?+f.event:null,note:f.note||""},"Request sent: they'll get a message")){ S.og.flReq=null; S.og.flReqF=null; ogRender(); } });
  on("[data-oflrqx]",el=>oflDo("request/cancel",{id:+el.dataset.oflrqx},"Request withdrawn"));
  for(const el of P.querySelectorAll("[data-oflreply]")) el.oninput=()=>{ S.og.flReply[el.dataset.oflreply]=el.value; };
  on("[data-oflrqok]",async el=>{ const id=+el.dataset.oflrqok, yes=el.dataset.yes==="1";
    if(await oflDo("request/respond",{id,accept:yes,reply:S.og.flReply[id]||""},yes?"Lent out: it's under Loans":"Request declined: they've been told")) delete S.og.flReply[id]; });
  // registering
  on("[data-oflpick]",async()=>{ S.og.flPick={loading:true,ships:[],sel:new Set(),step:1}; ogRender();
    let r; try{ r=await api().fleet_list(); }catch(e){ r={ok:false}; }
    const last=(d.ships.find(s=>oflOwn(d,s)&&s.handle)||{}).handle||"";
    S.og.flPick={ships:r?.ok?r.ships:[],sel:new Set(),step:1,form:{perms:["request","events","crew"],handle:last,insurance:"org"}}; ogRender(); });
  on("[data-oflpickx]",()=>{ S.og.flPick=null; ogRender(); });
  on("[data-oflpk]",el=>{ const s=S.og.flPick.sel, k=el.dataset.oflpk; s.has(k)?s.delete(k):s.add(k); ogRender(); });
  on("[data-oflpickall]",()=>{ const have=new Set(d.ships.filter(s=>oflOwn(d,s)).map(s=>s.uid)); for(const s of S.og.flPick.ships) if(!have.has(s.uid)) S.og.flPick.sel.add(s.uid); ogRender(); });
  const keepForm=()=>{ const f=S.og.flPick?.form; if(!f) return; for(const el of P.querySelectorAll("[data-oflrf]")) if(el.type!=="radio"||el.checked) f[el.dataset.oflrf]=el.value;
    const sb=P.querySelector(".ofl-reg .ofl-sched"); if(sb) f.sched=oflSchedRead(sb); };
  for(const el of P.querySelectorAll("[data-oflrf]")) el.oninput=el.onchange=()=>{ keepForm(); if(el.type==="radio") ogRender(); };
  for(const el of P.querySelectorAll('input[type=radio][data-oflx]')) el.onchange=()=>{ for(const r of el.closest(".ofl-ins").querySelectorAll("label")) r.classList.toggle("on",r.contains(el)); };
  for(const el of P.querySelectorAll("[data-oflrp]")) el.onchange=()=>{ keepForm(); const f=S.og.flPick.form, k=el.dataset.oflrp; f.perms=el.checked?[...new Set([...f.perms,k])]:f.perms.filter(x=>x!==k); ogRender(); };
  on("[data-oflstep]",el=>{ keepForm(); S.og.flPick.step=+el.dataset.oflstep; ogRender(); P.ownerDocument.querySelector("#og-panel .ofl-reg")?.scrollIntoView({block:"nearest"}); });
  on("[data-oflpickgo]",async()=>{ keepForm(); const P_=S.og.flPick, f=P_.form, one=P_.sel.size===1;
    const ships=P_.ships.filter(s=>P_.sel.has(s.uid)).map(s=>({uid:s.uid,name:s.name,full:s.full,maker:s.maker,vehicle_id:s.vehicle_id,photo:s.photo&&/^https:\/\//.test(s.photo)?s.photo:null,scu:s.scu||null,
      perms:f.perms,home:f.home||"",insurance:f.insurance||"org",avail:f.avail||"",handle:f.handle||"",note:f.note||"",sched:f.sched||null,...(one&&f.nickname?{nickname:f.nickname}:{})}));
    if(await oflDo("register",{ships},`${ships.length} ship${ships.length===1?"":"s"} registered with the org`)){ S.og.flPick=null; S.og.fv="ships"; S.og.flF={q:"",who:"me",grp:""}; ogRender(); } });
  // permissions (the owner)
  const rule=k=>({...d.rules[k]});
  const saveRule=(k,r,msg)=>oflDo("rules",{cap:k,mode:r.mode,ranks:r.ranks,members:r.members},msg||"Permission saved");
  for(const el of P.querySelectorAll("[data-oflmode]")) el.onchange=()=>{ const r=rule(el.dataset.oflmode); r.mode=el.value; if(r.mode==="ranks"&&!r.ranks.length) r.ranks=(d.ranks||[]).slice(0,1).map(x=>x.id); saveRule(el.dataset.oflmode,r); };
  for(const el of P.querySelectorAll("[data-oflrank]")) el.onchange=()=>{ const k=el.dataset.oflrank, r=rule(k), id=+el.value; r.ranks=el.checked?[...new Set([...r.ranks,id])]:r.ranks.filter(x=>x!==id); saveRule(k,r); };
  on("[data-oflabove]",el=>{ const k=el.dataset.oflabove, r=rule(k), rk=d.ranks||[], lowest=Math.max(-1,...rk.filter(x=>r.ranks.includes(x.id)).map(x=>x.position));
    if(lowest<0) return toast("Tick the lowest rank that should be allowed first");
    r.ranks=rk.filter(x=>x.position<=lowest).map(x=>x.id); saveRule(k,r,"That rank and every rank above it"); });
  for(const el of P.querySelectorAll("[data-oflmem]")) el.onchange=()=>{ if(!el.value) return; const k=el.dataset.oflmem, r=rule(k); r.members=[...new Set([...r.members,el.value])]; saveRule(k,r,"Member allowed"); };
  on("[data-oflmemx]",el=>{ const k=el.dataset.oflmemx, r=rule(k); r.members=r.members.filter(x=>x!==el.dataset.m); saveRule(k,r,"Member removed"); });
}

// your sharing switch reads the Friend Map's settings (api_friendmap.py)
async function oflShareLoad(){ try{ const r=await api().friendmap_get(false); if(r?.ok){ S.og.flShare=r; if(S.og.tab==="fleet") ogRender(); } }catch(_){} }

// ---- A ship's card (click any ship in the Org Fleet): its photo, what it is, who registered it and how they let
// the org use it, where it's kept, any loan, and its loadouts with the ship's numbers and every part, from its
// owner's profile when they share them there. Opens over the page like a profile card.
S.oflc=null;
function oflCardOpen(id){ const d=S.og.fl; const s=d&&oflShip(d,id); if(!s) return;
  S.oflc={id,lo:0,prof:null}; oflCardRender();
  api().social_profile(s.owner).then(r=>{ if(S.oflc?.id!==id) return; S.oflc.prof=r?.ok?r:{err:r?.error||"Couldn't load their profile."}; oflCardRender(); })
    .catch(()=>{ if(S.oflc?.id===id){ S.oflc.prof={err:"Couldn't load their profile."}; oflCardRender(); } }); }
function oflCardClose(){ S.oflc=null; $("oflc-view")?.remove(); }
function oflCardShip(prof,s){ const L=prof?.ships||[], n=x=>String(x||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
  const want=[s.full,s.name].map(n).filter(Boolean);
  return L.find(x=>want.includes(n(x.name)))||L.find(x=>want.some(w=>n(x.name).endsWith(w)||w.endsWith(n(x.name))))||null; }
function oflCardRender(){ const c=S.oflc, d=S.og.fl, s=c&&d&&oflShip(d,c.id); if(!s) return oflCardClose();
  let V=$("oflc-view"); if(!V){ V=document.createElement("div"); V.id="oflc-view"; V.className="up-back"; document.body.appendChild(V); V.onclick=e=>{ if(e.target===V) oflCardClose(); }; }
  const owner=oflPerson(d,s.owner), g=oflGroup(d,s.group), ph=oflPhoto(s), v=typeof vehOf==="function"?vehOf(s.full||s.name)||vehOf(s.name):null;
  const canVeh=v?.id!=null&&!document.querySelector('.tab[data-tab="vehicles"]')?.hidden;
  const fact=(k,val)=>val?`<div><span>${k}</span><b>${val}</b></div>`:"";
  const facts=[fact("Status",oflStatus(s)),fact("Fleet",g?esc(g.name)+(s.role?` · ${esc(s.role)}`:""):"Not in a fleet"),fact("Kept at",esc(s.home||"")),fact("Available",esc([oflSchedText(s.sched),s.avail].filter(Boolean).join(" · "))),
    fact("Handle",esc(s.handle||"")),fact("Cargo",s.scu?`${s.scu} SCU`:""),fact("Insurance",esc(OFL_INS[oflIns(s)])),fact("Registered",s.added?new Date(s.added*1000).toLocaleDateString([],{day:"numeric",month:"short",year:"numeric"}):"")].join("");
  const perms=(d.ship_perms||[]).map(p=>`<div class="oflc-perm ${oflHas(s,p.key)?"on":""}"><i>${oflHas(s,p.key)?"✓":"✕"}</i>${esc(p.label)}</div>`).join("");
  const L=s.loan, loan=L?`<div class="oflc-loan"><b>Lent to ${esc(oflPerson(d,L.to).name)}</b> · ${oflDue(L)}${L.return_at?` · back to ${esc(L.return_at)}`:""}
      <small>${[L.refuel?"Return refueled":"",L.repair?"Return repaired":"",`${OFL_COVER[L.cover]||"The org"} covers any loss`].filter(Boolean).join(" · ")}${L.note?` · ${esc(L.note)}`:""}</small></div>`:"";
  const pr=c.prof, x=pr&&!pr.err?oflCardShip(pr,s):null;
  const equip=!pr?`<div class="muted" style="font-size:13px;padding:8px 0">Loading ${esc(owner.name)}'s loadouts…</div>`
    :pr.err?`<div class="muted" style="font-size:13px;padding:8px 0">${esc(pr.err)}</div>`
    :pr.private?`<div class="muted" style="font-size:13px;padding:8px 0">${esc(owner.name)}'s profile is ${pr.sees==="friends"?"for friends only":"private"}, so its loadouts don't show here.</div>`
    :x?upShipLoHtml(x,c.lo):`<div class="muted" style="font-size:13px;padding:8px 0">${esc(owner.name)} doesn't show this ship's loadouts on their profile.${oflOwn(d,s)?" Choose what your profile shows under Profile › Fleet.":""}</div>`;
  const ask=oflMayAsk(d,s)&&!L;
  V.innerHTML=`<div class="up-card oflc-card" role="dialog" aria-modal="true" aria-label="${esc(s.nickname||s.name)}"><button class="up-x" data-oflcx="1" aria-label="Close">×</button>
    <div class="oflc-hero">${ph?`<img src="${esc(ph)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">`:`<div class="oflc-noph">${oflShipIcon(s.name,"ofl-ic lg")}</div>`}
      <div class="oflc-tags">${oflStatus(s)}${s.main?`<span class="ofl-st ok">★ Main ship</span>`:""}${g?`<span class="ofl-st">${esc(g.name)}${s.role?" · "+esc(s.role):""}</span>`:""}</div></div>
    <div class="oflc-head"><div><h2>${esc(s.nickname||s.full||s.name)}</h2><div class="muted">${esc([s.nickname?s.full||s.name:"",s.maker,s.scu?`${s.scu} SCU`:""].filter(Boolean).join(" · "))}</div></div>
      <div class="oflc-own">${soAvDot(owner)}<div><small>Registered by</small><b class="up-name" data-upid="${esc(owner.id)}">${esc(owner.name)}${oflOwn(d,s)?" (you)":""}</b></div></div></div>
    <div class="oflc-acts">${canVeh?`<button class="btn small" data-oflcveh="${esc(v.id)}">Open in Vehicles</button>`:""}<button class="btn small ghost" data-oflcprof="1">${esc(owner.name)}'s profile</button>
      ${ask?`<button class="btn small primary" data-oflcask="1">Request to use</button>`:""}</div>
    <div class="vd-flat pf-ov up-body">
      ${loan?`<div class="vd-sec vd-full">${loan}</div>`:""}
      <div class="vd-sec vd-full"><div class="mk-h">About this ship</div><div class="oflc-facts">${facts}</div>${s.note?`<div class="og-desc" style="font-size:13px;margin-top:8px">${esc(s.note)}</div>`:""}</div>
      <div class="vd-sec vd-full"><div class="mk-h">What the org may do with it<span class="mk-note">${esc(owner.name)}'s choice</span></div><div class="oflc-perms">${perms||`<span class="muted">Nothing set.</span>`}</div></div>
      <div class="vd-sec vd-full"><div class="mk-h">Equipment and stats<span class="mk-note">${x?.loadouts?.length?`${x.loadouts.length} loadout${x.loadouts.length===1?"":"s"}`:""}</span></div>${equip}</div></div></div>`;
  const on=(sel,fn)=>{ for(const el of V.querySelectorAll(sel)) el.onclick=e=>{ e.stopPropagation(); fn(el); }; };
  on("[data-oflcx]",oflCardClose);
  on("[data-uplo]",el=>{ S.oflc.lo=+el.dataset.uplo; oflCardRender(); });
  on("[data-oflcprof]",()=>{ oflCardClose(); if(typeof upOpen==="function") upOpen(owner.id); });
  on(".up-name[data-upid]",()=>{ oflCardClose(); if(typeof upOpen==="function") upOpen(owner.id); });
  on("[data-oflcveh]",el=>{ oflCardClose(); S.vehDetail=String(el.dataset.oflcveh); S.vehGalKey=null; document.querySelector('.tab[data-tab="vehicles"]')?.click(); });
  on("[data-oflcask]",()=>{ oflCardClose(); S.og.tab="fleet"; S.og.fv="ships"; S.og.flReq=s.id; ogRender(); setTimeout(()=>document.querySelector(".ofl-sc.open")?.scrollIntoView({behavior:"smooth",block:"center"}),80); });
  if(typeof fillGearPictures==="function") fillGearPictures(V); }
document.addEventListener("keydown",e=>{ if(e.key==="Escape"&&S.oflc) oflCardClose(); });
// Any ship in the Org Fleet opens its card (but a fleet's row on Fleet › Overview opens that fleet, and pickers pick)
document.addEventListener("click",e=>{ const t=e.target.closest?.("[data-oflcard]"); if(!t||e.target.closest("button,a,input,select,[data-oflopen],.ogd-cell.edit")) return;
  e.stopPropagation(); oflCardOpen(+t.dataset.oflcard); },true);

// ---- When a ship is usually available: days and hours in its owner's time zone (server: orgfleet.sched_clean).
// Days are Monday 0 .. Sunday 6. No days ticked: no schedule (the free-text note still shows).
const OFL_DAYS=["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
function oflSchedHtml(sc){ const days=new Set(sc?.days||[]), whole=!!sc&&!sc.from;
  return `<div class="ofl-sched" data-tz="${esc(sc?.tz||Intl.DateTimeFormat().resolvedOptions().timeZone||"UTC")}">
    <div class="ofl-days">${OFL_DAYS.map((n,i)=>`<button type="button" class="${days.has(i)?"on":""}" data-ofsd="${i}">${n}</button>`).join("")}</div>
    <div class="ofl-hours"><label><input type="checkbox" data-ofsall ${whole?"checked":""}> All day</label>
      <input class="field" type="time" data-ofst="from" value="${esc(sc?.from||"18:00")}" ${whole?"disabled":""}><span>to</span><input class="field" type="time" data-ofst="to" value="${esc(sc?.to||"23:00")}" ${whole?"disabled":""}>
      <span class="muted">${esc(sc?.tz&&sc.tz!==Intl.DateTimeFormat().resolvedOptions().timeZone?`(${sc.tz} time)`:"(your time)")}</span></div>
    <div class="muted" style="font-size:11px">Leave every day off for "any time". Events check against this.</div></div>`; }
function oflSchedRead(box){ if(!box) return undefined; const days=[...box.querySelectorAll("[data-ofsd].on")].map(b=>+b.dataset.ofsd);
  if(!days.length) return null; const all=box.querySelector("[data-ofsall]")?.checked, v=k=>box.querySelector(`[data-ofst="${k}"]`)?.value||"";
  return {days,tz:box.dataset.tz||"UTC",...(all?{}:{from:v("from"),to:v("to")})}; }
function oflSchedText(sc){ if(!sc?.days?.length) return ""; const d=sc.days, run=d.length===7?"Every day":d.length===5&&d.every((x,i)=>x===i)?"Weekdays":d.length===2&&d[0]===5&&d[1]===6?"Weekends":d.map(i=>OFL_DAYS[i]).join(", ");
  const here=Intl.DateTimeFormat().resolvedOptions().timeZone; return `${run}${sc.from?` · ${sc.from}–${sc.to}`:""}${sc.tz&&sc.tz!==here?` (${sc.tz.split("/").pop().replace(/_/g," ")} time)`:""}`; }
document.addEventListener("click",e=>{ const b=e.target.closest?.("[data-ofsd]"); if(b){ e.preventDefault(); b.classList.toggle("on"); } },true);
document.addEventListener("change",e=>{ const c=e.target.closest?.("[data-ofsall]"); if(c) for(const t of c.closest(".ofl-sched").querySelectorAll("[data-ofst]")) t.disabled=c.checked; });
// Is it free for an event from `start` (s) lasting `minutes`? Same rules as the server's ship_free_at.
function oflFreeAt(sc,start,minutes){ if(!sc?.days?.length) return true; const tz=sc.tz||"UTC", days=new Set(sc.days);
  const at=ts=>{ let p; try{ p=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{timeZone:tz,weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date(ts*1000)).map(x=>[x.type,x.value])); }catch(_){ return null; }
    return {wd:["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].indexOf(p.weekday),min:+p.hour*60+ +p.minute}; };
  const a=at(start), len=minutes||60; if(!a) return true;
  if(!sc.from){ for(let t=start;t<start+len*60;t+=3600){ const x=at(t); if(x&&!days.has(x.wd)) return false; } const z=at(start+len*60-1); return !z||days.has(z.wd); }
  const hm=s=>{ const [h,m]=String(s).split(":").map(Number); return h*60+m; }, f=hm(sc.from), t=hm(sc.to), t1=t<=f?t+1440:t;
  if(days.has(a.wd)&&f<=a.min&&a.min+len<=t1) return true;
  const prev=(a.wd+6)%7; return t<=f&&days.has(prev)&&a.min+len<=t; }
