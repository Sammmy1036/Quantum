// Quantum UI: Org › Ranks, requirements that track themselves (server: orgranks.py). Loads after orgs.js and jobs.js.
// Leaders add requirements to a rank (contracts of a role, aUEC, days, events, training…); each member sees how far along
// they are toward their next rank, and leaders see everyone below them, sign off training and promote who's ready.
// One of several classic scripts sharing one global scope; index.html loads them in order.
"use strict";
const OGR_TYPES=[["job","Contracts or sales"],["earn","aUEC earned"],["daily","Quantum jobs finished"],["days","Days in the org"],
  ["bank","aUEC given to the org bank"],["event","Org events attended"],["training","Training"],["check","Something a leader signs off"]];
const OGR_IC={days:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',bank:'<path d="M3.5 9.5 12 5l8.5 4.5M5 10v8M9.7 10v8M14.3 10v8M19 10v8M3.5 19.5h17"/>',
  event:'<rect x="4" y="5.5" width="16" height="14.5" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4M9 15l2 2 4-4"/>',training:'<path d="M2.5 9 12 4.5 21.5 9 12 13.5zM6.5 11v5c3.2 2.6 7.8 2.6 11 0v-5"/>',
  check:'<circle cx="12" cy="12" r="8.5"/><path d="M8 12.3l2.8 2.8L16 9.5"/>',earn:'<circle cx="12" cy="12" r="8.5"/><path d="M8.5 15.5 12 7.5l3.5 8M9.7 13h4.6"/>',job:'<rect x="5" y="4" width="14" height="16.5" rx="2"/><path d="M9 9h6M9 13h6M9 17h3"/>'};
function ogrIc(i){ if(i.role&&i.role!=="any"&&typeof jbIc==="function") return jbIc(i.role);
  if(i.type==="daily"&&typeof jbIc==="function") return jbIc("mix");
  return `<span class="jb-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${OGR_IC[i.type]||OGR_IC.check}</svg></span>`; }
const ogrProg=d=>S.og.prog&&S.og.prog.org===d.org.id?S.og.prog:null;
const ogrTracked=d=>(d.ranks||[]).some(r=>Array.isArray(r.criteria));      // (a server from before this: nothing here shows)
async function ogrLoad(d,force){ const p=ogrProg(d); if(S.og.progBusy||(!force&&p&&Date.now()-p.at<60000)) return; S.og.progBusy=true;
  const id=d.org.id, r=await ogCall("rank/progress?org="+id); S.og.progBusy=false;
  S.og.prog={...(r.ok?r:{error:r.error}),org:id,at:Date.now()};
  if(S.tab==="orgs"&&S.og.tab==="ranks"&&S.og.data?.org?.id===id&&!S.og.rankEdit) ogRender(); }

// ---- progress
function ogrItem(i,sign){ const pct=Math.min(100,Math.round(i.have/(i.need||1)*100)), one=i.need===1;
  const parts=i.parts||(i.key?[{key:i.key,name:i.label,done:i.done}]:[]);
  const who=sign?` data-m="${esc(sign)}"`:"";
  return `<li class="jb-step ${i.done?"done":""}">${ogrIc(i)}<div class="jb-step-t"><span>${esc(i.type==="training"?"Complete training":i.label)}</span>
    ${i.parts||(sign&&i.key)?`<div class="ogr-parts">${parts.map(p=>sign?`<button type="button" class="ogr-part ${p.done?"on":""}" data-ogrsign="${esc(p.key)}" data-on="${p.done?0:1}"${who} aria-pressed="${p.done}" title="${p.done?"Signed off. Click to take it back":"Click to sign it off"}">${p.done?"✓ ":""}${esc(i.parts?p.name:p.done?"Signed off":"Sign off")}</button>`
      :`<span class="ogr-part ${p.done?"on":""}">${p.done?"✓ ":""}${esc(p.name)}</span>`).join("")}</div>`:""}
    <div class="jb-step-m"><span class="muted">${i.type==="training"||i.type==="check"?"A leader signs this off":""}</span>${i.done?`<b class="jb-ok">✓</b>`:i.key?"":`<b>${i.have.toLocaleString()} / ${i.need.toLocaleString()}${i.type==="earn"||i.type==="bank"?" aUEC":""}</b>`}</div>
    ${i.done||one?"":`<div class="jb-bar sm"><i style="width:${pct}%"></i></div>`}</div></li>`; }
function ogrFrom(n){ return n.count_from==="rank"?"Counted since the current rank was given.":"Counted since joining the org."; }
function ogrMineHtml(d){ const p=ogrProg(d), n=p?.mine; if(!n) return "";
  if(!n.total) return n.requirements?`<div class="ogx-card ogr-mine"><div class="ogx-ch"><h3>Your next rank: ${esc(n.name)}</h3></div><div class="req" style="white-space:pre-wrap">${esc(n.requirements)}</div></div>`:"";
  return `<div class="ogx-card ogr-mine"><div class="ogx-ch"><h3>Your next rank: ${esc(n.name)}</h3><span class="spacer" style="flex:1"></span><b class="${n.ready?"jb-ok":""}">${n.done} of ${n.total} done</b></div>
    <div class="jb-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${n.total}" aria-valuenow="${n.done}" aria-label="Progress to ${esc(n.name)}"><i style="width:${n.done/n.total*100}%"></i></div>
    ${n.ready?`<div class="ogr-note ok">You've met every requirement. ${n.auto?"You'll be promoted shortly.":"Your leaders have been told and can promote you."}</div>`:""}
    <ul class="jb-steps ogr-items">${n.items.map(i=>ogrItem(i)).join("")}</ul>
    ${n.requirements?`<div class="req" style="white-space:pre-wrap;margin-top:10px">${esc(n.requirements)}</div>`:""}
    <div class="muted ogr-foot">${ogrFrom(n)} Contracts and sales are tracked while Quantum runs. Your leaders see these totals, never your payouts.</div></div>`; }
function ogrTeamHtml(d){ const p=ogrProg(d), T=p?.team; if(!T) return "";
  if(!T.length) return ogrTracked(d)&&d.ranks.some(r=>r.criteria?.length)?`<div class="muted" style="font-size:12.5px;margin:0 2px 16px">Nobody below you is working toward a rank with tracked requirements.</div>`:"";
  const ready=T.filter(t=>t.next.ready).length;
  return `<div class="ogx-card ogr-team"><div class="ogx-ch"><h3>Member progress</h3><span class="spacer" style="flex:1"></span><span class="muted">${ready?`${ready} ready to promote`:`${T.length} working toward a rank`}</span></div>
    ${T.map(t=>{ const n=t.next, open=S.og.progOpen===t.id;
      return `<div class="ogr-row ${n.ready?"ready":""}"><button type="button" class="ogr-rowb" data-ogropen="${esc(t.id)}" aria-expanded="${open}"><span class="ogr-who"><b>${esc(t.name)}</b><small>${esc(t.rank_name||"")} → ${esc(n.name)}</small></span>
        <span class="jb-bar sm"><i style="width:${n.done/n.total*100}%"></i></span><b class="ogr-n">${n.done}/${n.total}</b><span class="ogr-ch" aria-hidden="true">${open?"▾":"▸"}</span></button>
        ${n.ready&&t.can_promote?`<button class="btn small primary" data-ogrprom="${esc(t.id)}" data-r="${n.rank}">Promote to ${esc(n.name)}</button>`:""}
        ${open?`<ul class="jb-steps ogr-items">${n.items.map(i=>ogrItem(i,p.can_sign?t.id:null)).join("")}</ul>`:""}</div>`; }).join("")}</div>`; }
function ogrTopHtml(d){ if(!ogrTracked(d)) return ""; setTimeout(()=>ogrLoad(d),0); return ogrMineHtml(d)+ogrTeamHtml(d); }
function ogrRankHtml(r){ const C=r.criteria||[]; if(!C.length) return "";
  return `<ul class="ogr-list">${C.map(c=>`<li>${ogrIc(c)}<span>${esc(c.label)}</span></li>`).join("")}</ul>
    <div class="muted ogr-foot">${ogrFrom(r)} ${r.auto?"Members are promoted automatically once everything is done.":"A leader promotes members once everything is done."}</div>`; }

// ---- the editor (inside the rank form): r.criteria is edited in place, saved with the rank
function ogrEditHtml(d,r){ if(!ogrTracked(d)||(r.id&&r.position===0)) return "";
  const C=r.criteria=r.criteria||[], roles=ogrProg(d)?.roles||(S.jb?.data?.roles||[]), max=ogrProg(d)?.criteria_max||12;
  const num=(i,c,label,w)=>`<label>${label}<input class="field" type="number" min="1" step="1" data-ogcf="n" data-i="${i}" value="${c.n||""}" style="width:${w||110}px"></label>`;
  const role=(i,c)=>`<label>Role<select class="field" data-ogcf="role" data-i="${i}"><option value="any">Any role</option>${roles.map(x=>`<option value="${esc(x.id)}" ${c.role===x.id?"selected":""}>${esc(x.name)}</option>`).join("")}</select></label>`;
  const f={job:(i,c)=>num(i,c,"How many")+role(i,c)+`<label>Worth at least (aUEC, optional)<input class="field" type="number" min="0" data-ogcf="min" data-i="${i}" value="${c.min||""}" style="width:150px"></label>
      <label class="grow">Only these contracts (optional)<input class="field" data-ogcf="words" data-i="${i}" maxlength="400" value="${esc((c.words||[]).join(", "))}" placeholder="Words from the contract's name or employer, with commas between"></label>`,
    earn:(i,c)=>num(i,c,"aUEC",150)+role(i,c), daily:(i,c)=>num(i,c,"How many")+role(i,c), days:(i,c)=>num(i,c,"Days"), bank:(i,c)=>num(i,c,"aUEC",150),
    event:(i,c)=>num(i,c,"How many")+`<label>Type of event<select class="field" data-ogcf="kind" data-i="${i}"><option value="">Any event</option>${(d.kinds||[]).map(k=>`<option ${c.kind===k?"selected":""}>${esc(k)}</option>`).join("")}</select></label>`,
    training:(i,c)=>`<label class="grow">Trainings, with commas between<input class="field" data-ogcf="names" data-i="${i}" maxlength="900" value="${esc((c.names||[]).join(", "))}" placeholder="Flight basics, Medical, Comms"></label>`,
    check:(i,c)=>`<label class="grow">What a leader signs off<input class="field" data-ogcf="text" data-i="${i}" maxlength="160" value="${esc(c.text||"")}" placeholder="Interview with an officer"></label>`};
  const canAuto=!(r.perms||[]).length;
  return `<div class="wide ogr-ed"><b>Requirements Quantum tracks</b><div class="muted ogr-foot">Members see their progress as they play. Contracts and sales count the same way as in Jobs.</div>
    ${C.map((c,i)=>`<div class="ogr-er"><select class="field" data-ogctype="${i}" aria-label="Type of requirement">${OGR_TYPES.map(([k,l])=>`<option value="${k}" ${c.type===k?"selected":""}>${l}</option>`).join("")}</select>${(f[c.type]||f.check)(i,c)}<button class="btn small ghost" type="button" data-ogcdel="${i}" aria-label="Remove this requirement">Remove</button></div>`).join("")}
    <div class="pm-acts"><button class="btn small" type="button" data-ogcadd="1" ${C.length>=max?"disabled":""}>+ Add a requirement</button></div>
    ${C.length?`<label>What counts<select class="field" data-ogcset="count_from" style="width:auto"><option value="join" ${r.count_from!=="rank"?"selected":""}>Everything since they joined the org</option><option value="rank" ${r.count_from==="rank"?"selected":""}>Only since they got their current rank</option></select></label>
      <label class="og-perm" style="margin-top:8px"><input type="checkbox" data-ogcset="auto" ${r.auto&&canAuto?"checked":""} ${canAuto?"":"disabled"}> Promote members automatically once they've done everything</label>
      ${canAuto?"":`<div class="muted ogr-foot">This rank can manage things, so a leader always gives it by hand.</div>`}`:""}</div>`; }
const ogrSplit=v=>String(v||"").split(",").map(x=>x.trim()).filter(Boolean);
function ogrSaveBody(d,r){ if(!ogrTracked(d)||(r.id&&r.position===0)) return {};
  return {criteria:(r.criteria||[]).map(({label,...c})=>c),auto:!!r.auto&&!(r.perms||[]).length,count_from:r.count_from||"join"}; }
function ogrWire(P,d){ const oid=d?.org?.id, re=S.og.rankEdit, all=(q,fn)=>{ for(const el of P.querySelectorAll(q)) fn(el); };
  const done=(r,msg)=>{ if(!r.ok){ toast(r.error); return; } S.og.prog={...r,org:oid,at:Date.now()}; ogRender(); if(msg) toast(msg); };
  all("[data-ogropen]",el=>el.onclick=()=>{ S.og.progOpen=S.og.progOpen===el.dataset.ogropen?null:el.dataset.ogropen; ogRender(); });
  all("[data-ogrsign]",el=>el.onclick=async()=>{ el.disabled=true; const on=el.dataset.on==="1"; done(await ogCall("rank/signoff",{org:oid,member:el.dataset.m,key:el.dataset.ogrsign,on}),on?"Signed off":"Sign-off taken back"); el.disabled=false; });
  all("[data-ogrprom]",el=>el.onclick=async()=>{ el.disabled=true; const r=await ogCall("rank/promote",{org:oid,member:el.dataset.ogrprom,rank:+el.dataset.r}); el.disabled=false; done(r,"Promoted"); if(r.ok) ogOpen(oid,true); });
  all("[data-ogattend]",el=>el.onclick=async()=>{ el.disabled=true; const r=await ogCall("event/attend",{event:+el.dataset.ogattend,member:el.dataset.m,here:el.dataset.here==="1"}); if(ogApply(r).ok&&S.og.prog) S.og.prog.at=0; });
  if(!re) return; const C=re.criteria||[];
  all("[data-ogcadd]",el=>el.onclick=()=>{ (re.criteria=re.criteria||[]).push({type:"job",role:"any",n:10}); ogRender(); });
  all("[data-ogcdel]",el=>el.onclick=()=>{ C.splice(+el.dataset.ogcdel,1); ogRender(); });
  all("[data-ogctype]",el=>el.onchange=()=>{ const i=+el.dataset.ogctype, t=el.value; C[i]={id:C[i].id,type:t,...(["job","earn","daily"].includes(t)?{role:C[i].role||"any"}:{}),n:({days:14,bank:100000,earn:1000000,event:1,job:10,daily:10})[t]}; ogRender(); });
  all("[data-ogcf]",el=>{ const c=C[+el.dataset.i], k=el.dataset.ogcf; el.oninput=el.onchange=()=>{ c[k]=k==="n"||k==="min"?(+el.value||0):k==="words"||k==="names"?ogrSplit(el.value):el.value; }; });
  all("[data-ogcset]",el=>el.onchange=()=>{ re[el.dataset.ogcset]=el.type==="checkbox"?el.checked:el.value; });
  all("[data-ogrp]",el=>el.addEventListener("change",()=>{ if((re.criteria||[]).length) ogRender(); })); }        // (a rank that manages things can't be automatic)

// ---- who was there: an event that has started, for whoever manages events. Going counts as there until it's changed.
function ogrAttendHtml(e,d){ if(!e.attend||e.starts>Date.now()/1000||!new Set(d.perms).has("events")) return "";
  const going=new Set(e.going_ids||[]), here=m=>e.attend[m.id]??going.has(m.id), M=[...d.members].sort((a,b)=>here(b)-here(a)||a.name.localeCompare(b.name));
  return `<details class="ogr-att" ${S.og.attOpen===e.id?"open":""} ontoggle="if(this.open)S.og.attOpen=${e.id};else if(S.og.attOpen===${e.id})S.og.attOpen=null"><summary>Who was there: ${M.filter(here).length}</summary>
    <div class="muted ogr-foot">Everyone who said they were going counts. Click a name to change it. It counts toward rank requirements.</div>
    <div class="ogr-parts">${M.map(m=>`<button type="button" class="ogr-part ${here(m)?"on":""}" data-ogattend="${e.id}" data-m="${esc(m.id)}" data-here="${here(m)?0:1}" aria-pressed="${!!here(m)}">${here(m)?"✓ ":""}${esc(m.name)}</button>`).join("")}</div></details>`; }
