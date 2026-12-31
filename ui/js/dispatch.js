// Quantum UI: Services (Market › Services): medics, towing, refueling, escorts, taxis and rentals from players on duty now.
// One of several classic scripts sharing one global scope; index.html loads them in order.
"use strict";
// Python (api_dispatch.py) keeps the requests and tells the page through live.dispatch.ver when something changed; who's
// on duty comes with the social check-in (S.so.st.dispatch.avail, by server region). The server is dispatch.py.
//   S.dsp.view: get (the services, your open requests) | form (a request) | desk (what you provide) | listings (Other
//   services: the marketplace's service listings for everything these five don't cover, drawn by social.js as before)
S.dsp=Object.assign({view:"get",svc:null,form:{},prov:null,pick:null,agree:false,ctx:null,st:null,ver:null,edit:null,rate:{},acc:{}},S.dsp||{});
const DSP_IC=d=>`<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
// Quantum's own marker icons: filled shapes, where the drawn ones above are lines
const DSP_ICF=(vb,d)=>`<svg class="f" viewBox="${vb}" aria-hidden="true">${d}</svg>`;
const DSP={
  medical:{n:"Medical",go:"Request a medic",line:"A medic comes to you when you're downed or hurt.",who:"medic",ic:DSP_IC('<path d="M9.5 4h5v5.5H20v5h-5.5V20h-5v-5.5H4v-5h5.5z"/>'),
    units:["flat","quote"],price:"Price per rescue",terms:"e.g. Paid after the revive. I leave after 10 minutes if I can't reach you.",
    f:[["severity","How bad is it?","pick",[["downed","Downed"],["injured","Injured"],["extraction","Need a pickup"]]],["injury","How badly are you injured?","injury"],["hostiles","Are hostiles still there?","danger"],
       ["people","People who need help","num"],["killer","Who did it","text",60],["notes","Anything the medic should know","notes"]]},
  towing:{n:"Towing",go:"Request a tow",line:"Your ship is stuck, dead or out of fuel and needs moving.",who:"tow pilot",ic:DSP_ICF("0 0 16 16",'<path d="M10.397 1.66h3.936L15 1H1l.66.66h4.054v.629l.47.484H2.769l.65.646h3.155l-.003 3.79-.446.443v2.64l.446.455h.691c.038.767.121 1.185.715 1.728a1.1 1.1 0 0 1 .45.767.874.874 0 0 1-1.746.024.166.166 0 0 0-.169-.155.19.19 0 0 0-.176.172v.045a1.655 1.655 0 1 0 2.682-1.281 1.6 1.6 0 0 1-.505-1.286h.93l.446-.456V9.072l-.294-.301.003-5.352h2.959l.67-.66H9.906l.49-.49zM8.9 8.083l-.864-.874h-.764l.004-3.79h1.628z"/>'),
    units:["flat","quote"],price:"Price per tow",terms:"e.g. Up to medium ships. Cargo stays your responsibility.",
    f:[["ship","Your ship","ship"],["problem","What's wrong with it?","pick",[["no_power","No power"],["damaged","Damaged"],["no_fuel","Out of fuel"],["stuck","Stuck"],["other","Other"]]],
       ["to","Where should it go?","place"],["cargo","Cargo on board (SCU)","num"],["hostiles","Are hostiles nearby?","danger"],["notes","Anything else","notes"]]},
  refuel:{n:"Refueling",go:"Request fuel",line:"Fuel brought to you, wherever you ran out.",who:"refueler",ic:DSP_ICF("0 0 32 32",'<path d="M32 11v1.8h-3.6l-4.1 4.1H21v4.8h-6.1v-1.8h4.3v-7.8h-4.3v-1.8H21v4.8h2.6l4-4.1zM4.2 19.2h-.8l-1.7 1.4H0l1.6-2.9h3l.6-.7-1.4-.3v-1.4l1.4-.3-.6-.7h-3L0 11.4h1.7l1.7 1.4h.8l.7-1.1-2-2h2.3l5.4 4.2 5.5 1.3v1.7l-5.5 1.2-5.4 4.2H2.9l2-2z"/>'),
    units:["flat","quote"],price:"Price per refuel, fuel included",terms:"e.g. Small and medium ships. Hold still with your ports open.",
    f:[["ship","Your ship","ship"],["fuel","Which fuel?","pick",[["hydrogen","Hydrogen"],["quantum","Quantum"],["both","Both"]]],["level","Fuel left (%)","num"],["hostiles","Are hostiles nearby?","danger"],["notes","Anything else","notes"]]},
  escort:{n:"Escort",go:"Request an escort",line:"Armed company for a cargo route or a dangerous stop.",who:"escort",ic:DSP_IC('<path d="M12 3l7 3v5.5c0 4.5-3 7.5-7 9.5-4-2-7-5-7-9.5V6z"/><path d="M9 12l2 2 4-4.5"/>'),
    units:["flat","hour","quote"],price:"Price",terms:"e.g. Half before we leave. Price covers two fighters.",
    f:[["from","From","place"],["to","To","place"],["ship","Your ship","ship"],["cargo","What are you carrying?","text",80],["value","Cargo value in aUEC","num"],["hours","How many hours?","num"],
       ["escorts","Ships you want along","num"],["hostiles","Do you expect trouble?","danger"],["notes","Anything else","notes"]]},
  taxi:{n:"Taxi",go:"Request a taxi",line:"A comfortable ride from where you are to where you need to be.",who:"taxi pilot",ic:DSP_ICF("0 0 64 64",'<path d="M44.91,45.51 46.89,56.57 38.63,61.35 38.63,55.75 41.34,50.97 41.34,45.59 33.68,39.31 30.32,39.31 22.65,45.59 22.65,50.97 25.37,55.75 25.37,61.35 17.1,56.57 19.08,45.51 15.34,42.45 25.67,20.54 29.93,2.37 34.06,2.37 38.33,20.54 48.66,42.45zM37.94,46.67 36.95,47.7 33.76,46.37 30.23,46.37 27.05,47.7 26.06,46.67 30.58,42.84 33.42,42.84zM42.14,20.4 42.9,20.4 50.36,28.57 56.93,31.59 59.63,42.78 52.35,40.94zM21.86,20.67 21.1,20.67 13.64,28.83 7.07,31.86 4.37,43.05 11.65,41.21z"/>'),
    units:["flat","quote"],price:"Price per ride",terms:"e.g. Paid when we land. One stop on the way is fine.",
    f:[["from","Pick me up at","place","Where I am now"],["to","Take me to","place"],["people","Passengers","num"],["cargo","Luggage (SCU)","num"],["when","When?","pick",[["now","Now"],["soon","In 15 minutes"],["hour","In an hour"]]],
       ["hostiles","Is the pickup spot dangerous?","danger"],["notes","Anything your pilot should know","notes"]]},
  rental:{n:"Rental",go:"Rent a ship",line:"Borrow another player's ship for a few hours or days.",who:"rental company",ic:DSP_ICF("0 0 64 64",'<path d="M58.2,34.7l-6.8,1.6c-0.9,0.2-1.9,0-2.5-0.7l-6.5-6.5c-0.3-0.3-0.7-0.4-1.2-0.4c-0.7,0.1-1.2,0.7-1.2,1.4c0,0.2,0,0.4,0.1,0.6l1.2,2.8l-2.7,2.6l-2.8-1.2C35,34.5,34,35.1,33.9,36v0c0,0.4,0.1,0.8,0.4,1.1l6.5,6.5c0.7,0.7,1,1.6,0.7,2.5 L39.9,53l-3.4-3.4l-0.6-5.5L34,42.3l-3.2,0.3l-0.1,8.1l-4.5-4.5l-0.8-4.7c2.1-2.4,3.3-5.5,3.3-8.9c0-6.2-4.1-11.4-9.8-13.1 l-2.3-3.9c-0.7-1.2-0.5-2.7,0.5-3.7c0.6-0.6,1.4-0.9,2.2-0.9c0.5,0,1.1,0.2,1.6,0.4l7.6,4.6c2.2,1.3,4.5,2.2,7,2.5l16,2.5l4.5,4.5 l-8.1,0.1l-0.3,3.2l1.8,1.8l5.5,0.7L58.2,34.7z"/><path d="M15.1,23.3c-5.1,0-9.3,4.1-9.3,9.3c0,5.1,4.2,9.3,9.3,9.3c5.1,0,9.3-4.2,9.3-9.3 C24.4,27.5,20.2,23.3,15.1,23.3z M19.1,37.6l-5.3-4.4v-7.9h2.8v6.6l4.3,3.5L19.1,37.6z"/>'),
    units:["flat"],price:"",terms:"e.g. The deposit comes back when the ship does. You pay the claim if it's lost.",
    f:[["ship","Which ship?","rent"],["period","For how long?","period"],["to","Where should they bring it?","place"],["purpose","What is it for?","text",120],["notes","Anything else","notes"]]}};
const DSP_SPOT=["medical","towing","refuel","taxi"];      // the provider comes to you, so your newest position goes to them
const DSP_KEYS=Object.keys(DSP), DSP_REG=["US","EU","AUS","ASIA"];
const DSP_DANGER=[["none","No"],["unknown","Not sure"],["present","Yes"]];
const DSP_STAGE={rental:[["requested","Sent"],["accepted","Accepted"],["onscene","Handed over"],["completed","Returned"]],
  medical:[["requested","Sent"],["accepted","Accepted"],["enroute","On the way"],["onscene","On scene"],["aboard","On board"],["completed","Safe"]],
  towing:[["requested","Sent"],["accepted","Accepted"],["enroute","On the way"],["onscene","Arrived"],["aboard","In tow"],["completed","Delivered"]],
  taxi:[["requested","Sent"],["accepted","Accepted"],["enroute","On the way"],["onscene","Arrived"],["aboard","On board"],["completed","Dropped off"]],
  _:[["requested","Sent"],["accepted","Accepted"],["enroute","On the way"],["onscene","Arrived"],["completed","Done"]]};
// A bill comes between the work and the end, unless it's free or paid up front (rentals)
const dspStages=j=>{ const L=DSP_STAGE[j.service]||DSP_STAGE._; return j.status==="billed"||(j.unit!=="free"&&j.service!=="rental")?[...L.slice(0,-1),["billed","Bill"],["completed","Paid"]]:L; };
const dspLbl=(svc,k,v)=>{ const f=DSP[svc].f.find(x=>x[0]===k), L=f?.[2]==="danger"?DSP_DANGER:f?.[3]; return Array.isArray(L)&&L.find(x=>x[0]===v)?.[1]||v; };
const dspMin=ts=>Math.max(1,Math.round((ts-Date.now()/1000)/60));
const dspDur=s=>s<90?"about a minute":s<5400?`about ${Math.round(s/60)} min`:`about ${Math.round(s/3600)} h`;
const dspClock=s=>{ s=Math.max(0,Math.round(s)); const h=Math.floor(s/3600), m=Math.floor(s%3600/60); return h>=24?`${Math.floor(h/24)} d ${h%24} h`:h?`${h} h ${String(m).padStart(2,"0")} min`:`${m}:${String(s%60).padStart(2,"0")}`; };
const dspStars=r=>r?.stars!=null?`<span class="pm-star" title="${plural(r.count,"rating")}">★ ${r.stars} <span class="muted">(${r.count})</span></span>`:`<span class="muted">No ratings yet</span>`;
const dspNum=v=>{ const m=String(v??"").replace(/[,\s]/g,"").match(/^(\d+(?:\.\d+)?)([km]?)$/i); return m?Math.round(+m[1]*({k:1e3,m:1e6}[m[2].toLowerCase()]||1)):null; };   // 25k and 1.2m work too
const dspLater=()=>{ try{ return JSON.parse(localStorage.getItem("q-dsp-later")||"[]"); }catch(_){ return []; } };      // jobs you chose not to rate now
const dspMine=()=>S.dsp.st?.mine||null, dspJobs=role=>(dspMine()?.jobs||[]).filter(j=>!role||j.role===role);
const dspRegion=()=>S.live?.dispatch?.region||S.dsp.region||null;
// How many are on duty for a service: on your server region, or everywhere while Quantum doesn't know your region
function dspAvail(svc){ const A=S.so?.st?.dispatch?.avail||{}, g=dspRegion(); return g?(A[g]?.[svc]||0):Object.values(A).reduce((n,r)=>n+(r[svc]||0),0); }
// The same sum the server does (dsp_estimate in dispatch.py), so the price is there before anyone agrees to it
const dspEstimate=(d,x)=>{ const L=dspLines(d,x); return L&&dspSum(L); };
const dspAmt=n=>n===0?"Free":pmA(n);
function dspPrice(d){ if(d.unit==="free") return "Free"; if(d.service==="rental"){ const p=d.fleet.map(f=>f.price); return p.length?`From ${pmA(Math.min(...p))}`:""; }
  return d.unit==="quote"?"Ask for a quote":`${pmA(d.price)}${d.unit==="hour"?" <small>per hour</small>":""}`; }
async function dspCall(path,body){ try{ return await api().dispatch(path,body===undefined?null:body); }catch(_){ return {ok:false,error:"Couldn't reach Quantum"}; } }

// ---- in step with the app: called from every poll (main.js)
function dspSync(live){ const v=live.dispatch?.ver;
  if(v!=null&&v!==S.dsp.ver){ S.dsp.ver=v; api().dispatch_state().then(r=>{ S.dsp.st=r; dspBadge(); dspRefresh(); dspMap(); dspDutyMap(); }).catch(()=>{}); }
  dspCallMode(); dspDown(live); dspMap(); dspDutyMap();
  if(S.tab==="pm-services"&&S.dsp.view==="form"&&Date.now()-(S.dsp.provAt||0)>20000&&document.hasFocus()) dspProviders(); }
function dspBadge(){ const n=dspJobs().filter(j=>j.role==="provider"?j.status==="requested":j.status==="quoted"||(j.pay?.state==="due"&&!j.pay.sent)).length, c=$("c-pm-svc"); if(c){ c.textContent=n; c.hidden=!n; } }
// Redrawn when something changed, but never under someone's typing: then as soon as they leave the box
function dspRefresh(){ if(S.tab!=="pm-services"||S.dsp.view==="listings") return; const a=document.activeElement;
  if(a&&$("pm-panel").contains(a)&&a.matches("input:not([type=checkbox]):not([type=radio]),textarea,select")){
    if(S.dsp.view!=="call"){ S.dsp.late=true; return; }
    // a call never waits: it's redrawn, and the box you're typing in gets your text and cursor back
    const q=a.matches(".dsp-mf input")?".dsp-mf input":`[${[...a.attributes].find(x=>x.name.startsWith("data-dsp"))?.name||"data-none"}]`, id=S.dsp.call, at=[a.selectionStart,a.selectionEnd]; pmPane(); pmRender();
    const b=S.dsp.call===id&&$("pm-panel").querySelector(q); if(b){ b.focus({preventScroll:true}); try{ b.setSelectionRange(...at); }catch(_){} } return; }
  S.dsp.late=false; pmPane(); pmRender(); }
document.addEventListener("focusout",()=>setTimeout(()=>{ if(S.dsp.late) dspRefresh(); },150));

// ---- where it sits in Market: social.js asks these two before drawing the Services tab itself
function dspOn(){ if(S.tab!=="pm-services") return false; if(S.pm.view==="listing"||S.pm.view==="form") S.dsp.view="listings"; return S.dsp.view!=="listings"; }
function dspNav(){ const v=S.dsp.view, todo=dspJobs("provider").filter(j=>j.status==="requested").length, mine=dspJobs("client").length;
  return `<div class="fchips dsp-nav" role="group" aria-label="Services">${[...(dspJobs().length?[["call","Active call",dspJobs().length>1?dspJobs().length:0]]:[]),["get","Services",mine],["desk","Provide a service",todo],["listings","Other services",0]].map(([k,t,n])=>
    `<button type="button" class="fchip" data-dspview="${k}" aria-pressed="${v===k||(k==="get"&&v==="form")}">${t}${n?` <small>${n}</small>`:""}</button>`).join("")}</div>`; }
function dspPane(P){ const D=S.dsp.st?.duty, g=dspRegion();
  P.innerHTML=`<div class="fbar dsp-bar">${dspNav()}<span class="spacer"></span>${D?.want?.length&&S.dsp.view!=="desk"?`<span class="dsp-duty ${D.on.length?"on":""}"><i></i>${D.on.length?`On duty on the ${esc(D.region||g||"")} servers`:esc(D.why||"Starting")}</span><button class="btn" data-dspduty="off">Go off duty</button>`
      :g?`<span class="pm-badge" title="From your Game.log">Your server is ${esc(g)}</span>`:""}</div>
    <div class="pm-ruleline"><b>aUEC only.</b> You pay each other in game. Nothing is paid through Quantum.</div>`; }
function dspGo(view,svc){ S.dsp.view=view; S.pm.view="browse"; if(svc) dspOpenForm(svc); if(S.tab!=="pm-services") document.querySelector('.tab[data-tab="pm-services"]')?.click(); else { pmPane(); pmRender(); } $("pm-panel").scrollTop=0; }
document.addEventListener("click",e=>{ const v=e.target.closest("[data-dspview]"); if(v){ S.pm.view="browse"; S.dsp.view=v.dataset.dspview; S.dsp.edit=null; if(S.dsp.view==="call") return dspCallOpen(); pmPane(); pmRender(); if(S.dsp.view==="listings") pmLoad(); return; }
  const o=e.target.closest("[data-dspcall]"); if(o) return dspCallOpen(+o.dataset.dspcall);
  const g=e.target.closest("[data-dspgo]"); if(g) return dspGo(g.dataset.dspsvc?"form":g.dataset.dspgo,g.dataset.dspsvc);
  const d=e.target.closest("[data-dspduty]"); if(d) return dspDuty(d.dataset.dspduty); });
async function dspDuty(k){ const st=S.dsp.st, have=(dspMine()?.desks||[]).map(d=>d.service), want=st?.duty?.want||[];
  const next=k==="off"?[]:k==="all"?have:want.includes(k)?want.filter(x=>x!==k):[...want,k];
  const r=await api().dispatch_duty(next).catch(()=>null); if(!r) return; if(st) st.duty=r.duty; if(!r.ok) toast(r.error);
  else toast(!next.length?"You're off duty":r.duty.on.length?`You're on duty on the ${r.duty.region} servers`:"You go on duty as soon as you join a server"); if(S.tab==="pm-services"){ pmPane(); pmRender(); } dspDutyMap(); tlRender(); }

// ================================================================ the page
function dspRender(){ const P=$("pm-panel"); if(!P) return; const st=S.dsp.st;
  if(!st){ api().dispatch_state().then(r=>{ S.dsp.st=r; if(!r.mine&&r.signed_in) dspCall("mine").then(m=>{ if(m.ok) S.dsp.st.mine=m; else S.dsp.st.error=m.error; dspBadge(); dspRefresh(); }); else dspRefresh(); }).catch(()=>{}); P.innerHTML=qLoader("Loading services"); return; }
  if(!st.signed_in){ P.innerHTML=pmSignIn("request and offer services"); return; }
  if(!st.mine){ P.innerHTML=st.error?`<div class="note">${esc(st.error)}</div>`:qLoader("Loading services"); return; }
  if(S.dsp.view==="call"&&!dspCallJob()){ const was=S.dsp.callRole; S.dsp.view=was==="provider"?"desk":"get"; pmPane(); }          // it ended: rate each other
  dspCallMode(); if(S.dsp.view==="call") return dspCallRender(P);
  P.innerHTML=`<div class="dsp">${S.dsp.view==="desk"?dspDeskHtml():S.dsp.view==="form"&&S.dsp.svc?dspFormHtml():dspGetHtml()}</div>`; dspWire(P); dspFit(); }

// ---- Services: who can help right now
function dspGetHtml(){ const jobs=dspJobs("client"), past=(dspMine().past||[]).filter(j=>j.role==="client"), rate=past.filter(j=>j.can_rate&&!j.my_rating&&!dspLater().includes(j.id)).slice(0,2), g=dspRegion();
  return `${dspPauseHtml()}${jobs.map(dspJobHtml).join("")}${rate.map(dspRateBox).join("")}
    <div class="pm-top"><h2>Who can help right now</h2><span class="muted">${g?`Players on duty on the ${esc(g)} servers`:"Join a server and Quantum shows who is on duty there"}</span></div>
    <div class="dsp-cards dsp-sv get">${DSP_KEYS.map(k=>{ const n=dspAvail(k), open=jobs.some(j=>j.service===k);
      return `<article class="dsp-card ${n?"on":""} ${n&&!open?"go":""}" ${n&&!open?`data-dspgo="form" data-dspsvc="${k}"`:""}><div class="dsp-cp">${dspBackImg(k)}</div><h3>${DSP[k].n}</h3><p>${DSP[k].line}</p>
        <div class="dsp-n">${n?`<i></i>${n} on duty`:"No online providers are offering this service right now"}</div>
        <button class="btn ${n&&!open?"primary":""}" data-dspgo="form" data-dspsvc="${k}" ${!n||open?"disabled":""}>${open?"Request open":DSP[k].go}</button></article>`; }).join("")}</div>
    <button type="button" class="dsp-more" data-dspview="listings"><span><b>Looking for something else?</b> Hauling, mining, salvage, bounty hunting, training and more are listed by players under Other services.</span><span class="muted">See them →</span></button>
    ${past.length?`<div class="pm-sec">Your past requests</div>${dspPastHtml(past)}`:""}`; }
function dspPastHtml(L){ return `<div class="dsp-past">${L.slice(0,15).map(j=>`<div class="dsp-pr"><span class="dsp-ic sm">${DSP[j.service].ic}</span><div><b>${DSP[j.service].n}</b> <span class="muted">with</span> <b class="up-name" data-upid="${esc(j.with.id||"")}">${esc(j.with.name)}</b>
      <small>${esc(dspEnded(j))} · ${esc(agoTs(j.ended))}${j.total!=null&&j.status==="completed"?` · ${dspAmt(j.total)}`:""}</small></div>
      ${j.accepted?`<button class="btn small ghost" data-dsprc="${j.id}" aria-expanded="${S.dsp.rc===j.id}">${j.can_report?.length||["open","contested"].includes(j.case?.state)?"Receipt and help":"Receipt"}</button>`:""}${j.can_rate?j.my_rating&&!S.dsp.rate[j.id]?`<button class="btn small ghost" data-dspre="${j.id}" title="Change your rating">You gave ★ ${j.my_rating.stars}</button>`:S.dsp.rate[j.id]?"":`<button class="btn small" data-dspre="${j.id}">Rate</button>`:""}</div>${S.dsp.rc===j.id||["open","contested"].includes(j.case?.state)&&S.dsp.rc!==-j.id?`<div class="dsp-rcw" data-dspjob="${j.id}">${dspReceipt(j)}<div class="dsp-col">${j.pay?.state==="due"&&j.status!=="voided"?dspPayHtml(j):""}${dspCaseHtml(j)}</div></div>`:""}${S.dsp.rate[j.id]?.open?dspRateBox(j):""}`).join("")}</div>`; }
const dspEnded=j=>({completed:"Done",declined:j.role==="client"?"They couldn't take it":"You turned it down",cancelled:j.ended_by==="me"?"You called it off":"They called it off",expired:"Ran out of time",unpaid:j.role==="client"?"You didn't pay":"They didn't pay",voided:"Nothing owed"})[j.status]||j.status;
function dspRateBox(j){ const r=S.dsp.rate[j.id]||{stars:j.my_rating?.stars||0,note:j.my_rating?.note||""}; S.dsp.rate[j.id]=r; r.open=true;
  return `<div class="pm-box dsp-rate" data-dspjob="${j.id}"><div class="k">Rate ${esc(j.with.name)}</div><div class="muted">${j.role==="client"?`How was the ${DSP[j.service].n.toLowerCase()} service?`:"How were they as a client?"} The rating and note show to other players.</div>
    <div class="dsp-stars" role="radiogroup" aria-label="Stars">${[1,2,3,4,5].map(n=>`<button type="button" role="radio" aria-checked="${r.stars===n}" aria-label="${plural(n,"star")}" class="${n<=r.stars?"on":""}" data-dspstar="${n}">★</button>`).join("")}</div>
    <input class="field" maxlength="200" data-dspnote="1" placeholder="A short note, if you like" value="${esc(r.note)}" aria-label="Note">
    <div class="pm-acts"><button class="btn small primary" data-dsprate="1" ${r.stars?"":"disabled"}>Save rating</button><button class="btn small ghost" data-dsprateno="1">Not now</button></div></div>`; }

// ---- a job, as either side sees it
function dspSteps(j){ const L=dspStages(j), at=j.status==="quoted"?0:Math.max(0,L.findIndex(x=>x[0]===j.status));
  return `<ol class="dsp-steps">${L.map(([,t],i)=>`<li class="${i<at?"done":i===at?"now":""}" ${i===at?'aria-current="step"':""}><i></i>${t}</li>`).join("")}</ol>`; }
function dspWhere(j){ const s=j.spot; if(s){ const at=[s.place||s.b,s.place&&s.b&&!s.place.includes(s.b)?s.b:"",s.s].filter(Boolean).join(", "); return `${esc(at)}${s.approx?` <span class="muted">within ${s.approx>=1000?`${(s.approx/1000).toFixed(1)} km`:`${s.approx} m`}</span>`:""} <span class="muted">${esc(agoTs(s.at))}</span>`; }
  return esc([j.body,j.system].filter(Boolean).join(", "))||`<span class="muted">Not known yet</span>`; }
// Straight-line distance between two places on the map, when both are known and in one system
function dspTrip(a,b){ const A=S.locMap?.[a], B=S.locMap?.[b]; if(!A?.pos||!B?.pos||A.system!==B.system||a===b) return null; try{ const t=now(); return d3(globalPos(A,t),globalPos(B,t)); }catch(_){ return null; } }
function dspFacts(j){ const d=j.details||{}, R=[]; const add=(k,v)=>{ if(v!==undefined&&v!==null&&v!=="") R.push(`<div><span>${k}</span><b>${v}</b></div>`); };
  if(!j.call) add("Where",dspWhere(j)); if(!j.call&&j.client_name&&j.role==="provider") add("In-game name",`${esc(j.client_name)} <button class="btn small ghost dsp-copy" data-dspcopy="${esc(j.client_name)}">Copy</button>`);
  if(j.provider_name&&j.role==="client") add("In-game name",`${esc(j.provider_name)} <button class="btn small ghost dsp-copy" data-dspcopy="${esc(j.provider_name)}">Copy</button>`);
  if(d.down_at&&j.status!=="completed") add("Down for",`<span data-dspsince="${d.down_at}">${dspClock(Date.now()/1000-d.down_at)}</span>`);
  if(d.injury) add("Injury",esc(dspInjTxt(d.injury)));
  if(d.severity) add("Condition",esc(dspLbl(j.service,"severity",d.severity))); if(d.people>1||d.people&&j.service==="taxi") add(j.service==="taxi"?"Passengers":"People",d.people);
  if(d.killer) add("Attacked by",esc(d.killer)); if(d.cause) add("Cause",esc(d.cause)); if(d.ship_destroyed) add("Ship lost",esc(d.ship_lost||"Destroyed"));
  if(d.ship) add("Ship",esc(d.ship)); if(d.problem) add("Problem",esc(dspLbl(j.service,"problem",d.problem))); if(d.fuel) add("Fuel",esc(dspLbl(j.service,"fuel",d.fuel))+(d.level!=null?`, ${d.level}% left`:""));
  if(j.service==="taxi"&&!d.from) add("From","Where they are"); if(d.when&&d.when!=="now") add("When",esc(dspLbl(j.service,"when",d.when)));
  if(d.pickup&&!d.to) add("Pick up at",esc(d.pickup)); if(d.from) add("From",esc(d.from)); if(d.to) add(j.service==="rental"?"Deliver to":"To",esc(d.to)); if(d.dropoff) add("Return to",esc(d.dropoff)); if(d.cargo) add(j.service==="taxi"?"Luggage":"Cargo",j.service!=="escort"?`${d.cargo} SCU`:esc(d.cargo)); if(d.value) add("Cargo value",pmA(d.value));
  { const T=dspTrip(d.from,d.to); if(T&&["taxi","escort"].includes(j.service)) add("Trip",fmtDist(T)); }
  if(d.hours) add("Hours",d.hours); if(d.escorts) add("Escort ships",d.escorts); if(d.period) add("Period",d.period); if(d.purpose) add("For",esc(d.purpose));
  if(d.armistice!==undefined&&j.service==="medical") add("Armistice zone",d.armistice?"Yes":"No");
  const X=j.lines?j.lines.filter(l=>l.k.startsWith("x:")).map(l=>l.t):(d.extras||[]).map(k=>DSP_XN[k]||"An extra of yours"); if(X.length) add("Asked for",X.map(esc).join("<br>"));
  const n=dspInjN(d.injury), bed=j.role==="provider"&&n?dspMine()?.desks.find(x=>x.service==="medical")?.bed:null, bw=bed!=null&&!(bed&&bed<=n)?`<div class="note warn">${bed?`Your tier ${bed} bed can't heal this.`:"You have no medical bed on board."} They need ${n===1?"a hospital in a city":"a station clinic"}.</div>`:"";
  return `<div class="dsp-facts">${R.join("")}</div>${bw}${d.notes?`<div class="dsp-notes">${esc(d.notes)}</div>`:""}`; }
const dspRisk=h=>h?`<span class="pm-badge ${h==="present"?"bad":h==="none"?"ok":"warn"}">${h==="present"?"Hostiles nearby":h==="none"?"No hostiles":"Hostiles not known"}</span>`:"";
function dspJobHtml(j){ const pro=j.role==="provider", w=j.with, A=j.actions, now=Date.now()/1000, x=S.dsp.acc[j.id]=S.dsp.acc[j.id]||{eta:"5",price:j.est??"",total:j.est||""};
  const say=pro?{requested:"wants your help",quoted:"has your price and hasn't answered yet",accepted:j.service==="rental"?"is waiting for the ship":"is waiting for you",enroute:"knows you're on the way",onscene:j.service==="rental"?"has the ship":"has you with them",aboard:j.service==="towing"?"is in tow":"is on board with you",billed:j.pay?.sent?"says it's paid":"has your bill"}[j.status]
    :{requested:"has your request and hasn't answered yet",quoted:`asks ${dspAmt(j.est)}`,accepted:j.service==="rental"?j.details?.to?"is bringing the ship":"is getting the ship ready":"accepted and is getting ready",enroute:"is on the way",onscene:j.service==="rental"?"handed the ship over":"has arrived",aboard:j.service==="towing"?"has your ship in tow":"has you on board",billed:j.pay?.sent?"is confirming your payment":"sent you the bill"}[j.status];
  const clock=j.service==="rental"&&j.due?`<div class="dsp-clock ${j.due<now?"late":""}"><span>${j.due<now?"Overdue by":"Due back in"}</span><b data-dspdue="${j.due}">${dspClock(Math.abs(j.due-now))}</b></div>`
    :j.eta&&["accepted","enroute","quoted"].includes(j.status)?`<div class="dsp-clock"><span>${pro?"They expect you in":"Arrives in about"}</span><b>${j.eta>now?`${dspMin(j.eta)} min`:"any moment"}</b></div>`:"";
  const eta=`<label class="dsp-in">Minutes to get there<input class="field" data-dspeta="1" inputmode="numeric" value="${esc(x.eta)}"></label>`;
  let acts=""; const going=["accepted","enroute","onscene","aboard","billed"].includes(j.status);
  if(going) acts=`<button class="btn primary" data-dspcall="${j.id}">Open the call</button>`;
  else if(pro){ if(A.includes("accept")) acts=`${j.service==="rental"?"":eta}${j.unit==="free"?"":`<label class="dsp-in">Your price in aUEC<input class="field" data-dspprice="1" value="${esc(x.price)}" placeholder="e.g. 40000"></label>`}
        <button class="btn primary" data-dspact="accept">Accept</button><button class="btn ghost" data-dspact="decline">Decline</button>${j.est!=null?`<small class="muted dsp-hint">${j.unit==="free"?"You offer this for free.":`They agreed to ${dspAmt(j.est)}. A higher price goes back to them first.`}</small>`:""}`;
  } else { if(A.includes("agree")) acts=`<button class="btn primary" data-dspact="agree">Agree to ${dspAmt(j.est)}</button>`;
    if(DSP_SPOT.includes(j.service)) acts+=`<button class="btn" data-dspspot="1" title="Quantum sends every new /showlocation by itself while this is open">Update my position</button>`; }
  return `<section class="pm-box dsp-job ${j.status}" data-dspjob="${j.id}"><div class="dsp-jh"><span class="dsp-ic">${DSP[j.service].ic}</span>${soAv(w,true)}<div class="who"><b><span class="up-name" data-upid="${esc(w.id||"")}" title="View profile">${esc(w.name)}</span> ${esc(say||"")}</b>
        <small>${DSP[j.service].n} · ${dspStars(w.rating)}${w.done?` · ${plural(w.done,pro?"request":"job")} finished`:""} · ${esc(agoTs(j.created))}</small>${dspFlags(w)?`<div class="dsp-tags">${dspFlags(w)}</div>`:""}</div>${pro?dspRisk(j.details.hostiles):""}${j.same_shard?`<span class="pm-badge ok">Same server as you</span>`:""}${clock}</div>
    ${dspSteps(j)}${going?"":dspFacts(j)}${!going&&j.lines?.length>1?dspLinesHtml(j.lines):""}${j.note&&j.status!=="requested"?`<div class="dsp-notes">${esc(w.name&&!pro?w.name:"You")} said “${esc(j.note)}”</div>`:""}
    <div class="dsp-acts">${acts}${w.id?`<button class="btn" data-dspmsg="${esc(w.id)}">Message</button>`:""}${A.includes("cancel")?`<button class="btn ghost" data-dspact="cancel">${j.status==="quoted"&&!pro?"Turn it down":"Call it off"}</button>`:""}<span class="spacer"></span><b class="dsp-est">${j.est!=null?dspAmt(j.est):"Quote"}</b></div></section>`; }

// ---- the request form
async function dspOpenForm(svc){ const D=S.dsp; if(D.svc!==svc){ D.form={}; D.pick=null; D.agree=false; D.prov=null; } D.svc=svc; D.err=null; if(!D.form.hostiles&&DSP[svc].f.some(f=>f[2]==="danger")) D.form.hostiles="unknown";
  if(svc!=="rental"&&svc!=="escort") api().dispatch_locate().catch(()=>{});         // a fresh position, typed once you're in the game
  await dspCtx(true); dspProviders(); if(svc==="towing"||svc==="refuel"||svc==="escort"||svc==="rental") dspFleet(); }
async function dspCtx(fill){ const c=await api().dispatch_context().catch(()=>null); if(!c) return; const D=S.dsp, was=JSON.stringify([D.ctx?.at,D.ctx?.region,D.ctx?.name,D.ctx?.has_spot,D.ctx?.locating]); D.ctx=c; const f=D.form, d=c.down;
  if(D.svc==="medical"&&d&&f.down_at!==Math.round(d.at)){ Object.assign(f,{severity:"downed",down_at:Math.round(d.at)}); if(d.by){ f.killer=d.by; f.hostiles="present"; } if(d.cause) f.cause=d.cause; if(d.ship_destroyed){ f.ship_destroyed=true; f.ship_lost=d.ship||""; } }
  if(D.svc==="medical"&&c.armistice!=null) f.armistice=c.armistice;
  if(fill&&!f.ship&&c.ship&&!["medical","rental","taxi"].includes(D.svc)) f.ship=c.ship;
  if(fill&&D.svc==="taxi"){ if(!f.from&&S.locMap?.[c.place]) f.from=c.place; if(!f.when) f.when="now"; if(!f.people) f.people=1; }
  if(fill||was!==JSON.stringify([c.at,c.region,c.name,c.has_spot,c.locating])) dspRefresh(); }
async function dspFleet(){ if(S.fleet) return; try{ S.fleet=(await api().fleet_list()).ships; dspRefresh(); }catch(_){} }
async function dspProviders(){ const D=S.dsp, svc=D.svc, c=D.ctx||{}, g=dspRegion(); D.provAt=Date.now(); const q=new URLSearchParams({service:svc}); if(g) q.set("region",g); if(c.shard) q.set("shard",c.shard); if(c.system) q.set("system",c.system);
  const r=await dspCall("providers?"+q.toString().replace(/[^\w=&%.,+\-]/g,encodeURIComponent)); if(D.svc!==svc) return; const k=JSON.stringify(r.providers||r.error); D.prov=r.ok?r.providers:{error:r.error};
  if(r.ok){ const p=r.providers.find(x=>x.id===D.pick); if(!p){ if(D.pick){ D.agree=false; D.pick=null; } if(r.providers.length===1) D.pick=r.providers[0].id; } else if(D.pickRev!==`${p.id}|${p.desk.rev}`) D.agree=false; const n=r.providers.find(x=>x.id===D.pick); D.pickRev=n?`${n.id}|${n.desk.rev}`:null; }
  if(k!==D.provK){ D.provK=k; dspRefresh(); } }
function dspFieldHtml([k,t,kind,opt],f){ const v=f[k]??"", chips=L=>`<div class="fchips" role="group" aria-label="${esc(t)}">${L.map(([a,b])=>`<button type="button" class="fchip" data-dspset="${k}" data-v="${a}" aria-pressed="${v===a}">${b}</button>`).join("")}</div>`;
  if(kind==="pick"||kind==="danger") return `<div class="wide"><span class="dsp-l">${t}</span>${chips(kind==="danger"?DSP_DANGER:opt)}</div>`;
  if(kind==="injury") return dspInjuryHtml(f);
  if(kind==="notes") return `<label class="wide">${t}<textarea class="field" rows="2" maxlength="400" data-dspf="${k}">${esc(v)}</textarea></label>`;
  if(kind==="num") return `<label>${t}<input class="field" inputmode="numeric" data-dspf="${k}" data-num="1" value="${esc(v)}"></label>`;
  if(kind==="ship") return `<label>${t}<input class="field" maxlength="80" list="dsp-ships" data-dspf="${k}" value="${esc(v)}" placeholder="e.g. Cutlass Black"></label>`;
  if(kind==="place") return `<label>${t}<input class="field" maxlength="80" list="dsp-places" data-dspf="${k}" value="${esc(v)}" placeholder="${opt||"e.g. Port Tressler"}" autocomplete="off"></label>`;
  if(kind==="rent"){ const p=dspPicked(); return p?`<div class="wide"><span class="dsp-l">${t}</span><div class="dsp-ships">${p.desk.fleet.map(s=>`<button type="button" class="dsp-ship" data-dspset="ship" data-v="${esc(s.ship)}" aria-pressed="${v===s.ship}"><b>${esc(s.ship)}</b><span>${p.desk.unit==="free"?"Free":`${pmA(s.price)} per ${s.unit}`}</span>${s.deposit?`<small>${pmA(s.deposit)} deposit</small>`:""}</button>`).join("")}</div></div>`:`<div class="wide muted">Pick a rental company to see its ships.</div>`; }
  if(kind==="period"){ const u=dspPicked()?.desk.fleet.find(s=>s.ship===f.ship)?.unit||"hour"; return `<label>${t} <span class="muted">In ${u}s</span><input class="field" inputmode="numeric" data-dspf="${k}" data-num="1" data-re="1" value="${esc(v||1)}"></label>`; }
  return `<label>${t}<input class="field" maxlength="${opt||80}" data-dspf="${k}" value="${esc(v)}"></label>`; }
const dspPicked=()=>Array.isArray(S.dsp.prov)?S.dsp.prov.find(p=>p.id===S.dsp.pick):null;
function dspKnownHtml(){ const c=S.dsp.ctx, f=S.dsp.form, svc=S.dsp.svc; if(!c) return qLoader("Reading your Game.log"); const g=dspRegion(), row=(k,v)=>`<div><span>${k}</span><b>${v}</b></div>`;
  const where=c.has_spot?`${esc([c.place||c.body,c.system].filter(Boolean).join(", "))}${c.approx?` <span class="muted">roughly</span>`:""} <span class="muted">${esc(agoTs(c.at))}</span>`:`<span class="muted">Not known yet</span>`;
  return `<div class="pm-box"><div class="k">Filled in for you</div><div class="dsp-facts">${row("In-game name",c.name?esc(c.name):`<span class="muted">Not in your Game.log yet</span>`)}
      ${row("Server",g?esc(g):`<select class="field" data-dspreg="1" aria-label="Your server region"><option value="">Pick your server</option>${DSP_REG.map(x=>`<option>${x}</option>`).join("")}</select>`)}
      ${row("Where you are",where)}${svc==="medical"&&f.cause?row("Cause",esc(f.cause)):""}${svc==="medical"&&f.ship_destroyed?row("Ship lost",esc(f.ship_lost||"Destroyed")):""}</div>
    <div class="muted dsp-small">${c.locating?"Quantum types /showlocation as soon as you click back into the game, then this updates. You can send the request now.":`They see your planet and system first. Your exact spot and in-game name go to them only once they accept.`}</div>
    ${svc==="rental"||svc==="escort"?"":`<button class="btn small" data-dsploc="1" ${c.game_on?"":"disabled"}>Read my position again</button>`}</div>`; }
function dspFormHtml(){ const D=S.dsp, svc=D.svc, X=DSP[svc], f=D.form, bring=(f.extras||[]).includes("deliver"), L=D.prov, p=dspPicked(), est=p?dspEstimate(p.desk,f):null, noHost=p&&f.hostiles==="present"&&!p.desk.hostile, need=svc==="rental"&&!f.ship?"Pick a ship":svc==="rental"&&bring&&!String(f.to||"").trim()?"Say where to bring it":svc==="taxi"&&!String(f.to||"").trim()?"Say where you're going":"";
  if(p&&f.extras?.length) f.extras=f.extras.filter(k=>(p.desk.extras||[]).some(e=>e.k===k)); const bill=p?dspLines(p.desk,f):null;
  const list=!L?qLoader("Finding who is on duty"):L.error?`<div class="note">${esc(L.error)}</div>`:!L.length?`<div class="so-empty">No online providers are offering this service right now. This page checks again by itself.</div>`
    :L.map(o=>`<button type="button" class="dsp-pv" role="radio" aria-checked="${o.id===D.pick}" data-dsppick="${esc(o.id)}">${soAv(o,true)}<span class="who"><b>${esc(o.name)}</b><small>${dspStars(o.rating)}${o.done?` · ${plural(o.done,"job")} done`:""}</small>
        <span class="dsp-tags">${o.same_shard?`<span class="pm-badge ok">Same server as you</span>`:`<span class="pm-badge">${esc(o.region)}</span>`}${o.system?`<span class="pm-badge">${esc(o.system)}</span>`:""}${o.busy?`<span class="pm-badge warn">On a job</span>`:""}${f.hostiles==="present"&&!o.desk.hostile?`<span class="pm-badge bad">No hostile areas</span>`:""}${dspFlags(o)}</span>
        ${o.desk.service==="medical"&&o.desk.bed!=null?`<small class="${dspInjN(f.injury)&&!(o.desk.bed&&o.desk.bed<=dspInjN(f.injury))?"dsp-no":""}">${dspBedTxt(o.desk.bed)}</small>`:""}${o.answers_s!=null?`<small>Usually answers in ${dspDur(o.answers_s)}</small>`:""}${o.desk.ship?`<small>Comes with ${esc(o.desk.ship)}</small>`:""}${o.desk.service==="rental"?dspSpots(o.desk):""}${o.desk.about?`<small>${esc(o.desk.about)}</small>`:""}</span><span class="pm-price ${o.desk.unit==="free"?"free":""}">${dspPrice(o.desk)}</span></button>`).join("");
  return `<button class="btn small ghost" data-dspview="get">← Back to services</button><div class="pm-top" style="margin-top:12px"><h2>${X.go}</h2></div>
    <div class="dsp-two"><div class="dsp-col">${dspKnownHtml()}<div class="pm-form dsp-form">${X.f.filter(x=>svc!=="rental"||x[0]!=="to"||bring).map(x=>dspFieldHtml(x,f)).join("")}</div></div>
      <div class="dsp-col"><div class="pm-box"><div class="k">Choose your ${X.who}</div><div role="radiogroup" aria-label="On duty now" class="dsp-pvs">${list}</div></div>
        ${svc==="taxi"&&dspTrip(f.from,f.to)?`<div class="pm-box"><div class="k">Your trip</div><div class="dsp-ex"><span>${esc(f.from)} to ${esc(f.to)}</span><b>${fmtDist(dspTrip(f.from,f.to))}</b></div></div>`:""}${p&&svc==="rental"&&p.desk.pickup?`<div class="pm-box"><div class="k">Pickup and drop-off</div><div class="dsp-facts"><div><span>${bring?"They bring it to":"Pick up at"}</span><b>${bring?esc(f.to||"")||"Fill in where, on the left":esc(p.desk.pickup)}</b></div><div><span>Return to</span><b>${esc(p.desk.dropoff||p.desk.pickup)}</b></div></div></div>`:""}${p?`${dspBedFit(p,f)}${dspExtrasHtml(p,f)}<div class="pm-box"><div class="k">Terms and Conditions</div>${dspTermsHtml(p.desk.terms)}
          ${bill?`<div class="k dsp-bk">Your bill</div>${dspLinesHtml(bill)}${bill.some(l=>l.k==="deposit")?`<div class="muted dsp-small">You pay the deposit up front with the bill. You get it back when you return the ship as agreed.</div>`:""}`:""}
          <div class="pm-total"><span>${est==null&&!need?"Price":"You pay"}</span><b>${need?need:est==null?"They name it first":dspAmt(est)}</b></div>
          ${est==null&&!need?`<div class="muted dsp-small">They answer with a price. Nothing starts until you agree to it.</div>`:""}
          <label class="pm-chk"><input type="checkbox" data-dspagree="1" ${D.agree?"checked":""}><span>I agree to these terms${est!=null?" and this price, and I pay "+(svc==="rental"?"before I get the ship":"when it's done"):""}</span></label>
          ${noHost?`<div class="note">${esc(p.name)} doesn't take jobs with hostiles nearby. Pick someone else.</div>`:""}${D.err?`<div class="dsp-err" role="alert">${esc(D.err)}</div>`:""}
          <button class="btn primary" data-dspsend="1" ${!D.agree||noHost||need||D.sending?"disabled":""}>${D.sending?"Sending…":"Send request"}</button></div>`:""}</div></div>
    <datalist id="dsp-ships">${(S.fleet||[]).map(s=>`<option value="${esc(s.full||s.name)}">`).join("")}</datalist><datalist id="dsp-places">${dspPlaces()}</datalist>`; }
function dspPlaces(){ if(S.dsp.plHtml&&S.dsp.plV===S.staticVersion) return S.dsp.plHtml; S.dsp.plV=S.staticVersion;
  return S.dsp.plHtml=Object.values(S.locMap||{}).filter(l=>["city","station","outpost"].includes(l.type)).slice(0,600).map(l=>`<option value="${esc(l.name)}">`).join(""); }

// ---- Provide a service
const dspShipPic=n=>n&&typeof ogxVehPhotoUrl==="function"?ogxVehPhotoUrl(n):null;
const dspDeskPic=d=>d?dspShipPic(d.service==="rental"?d.fleet[0]?.ship:d.ship):null;
const dspImg=u=>u?`<img src="${esc(u)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`:"";
// A ship photo behind each service's card: a random ship of that kind, from the Vehicles list. Rental takes any ship that
// none of the others could show, so no two cards look alike. Picked once per start: the last start's picks show at once
// (localStorage) while new ones are put aside for the next, so a card never changes its picture while you look at it.
const DSP_BACK={medical:v=>/cutlass red|apollo|pisces.*rescue|c8r|terrapin medic|medivac/i.test(v.full), towing:v=>/\bsrv\b/i.test(v.full), refuel:v=>/starfarer|vulcan/i.test(v.full)||(v.roles||[]).includes("Refuel"),
  taxi:v=>/origin/i.test(`${v.maker||""} ${v.full}`)&&!/\bm50\b|85x|x1\b/i.test(v.full)||/phoenix|e1 spirit/i.test(v.full), escort:v=>(v.roles||[]).includes("Combat")};
function dspBackPick(){ const all=(S.veh||[]).filter(v=>v.photo&&!v.ground&&!v.addon), ready=all.filter(v=>!v.concept), out={}, used=new Set(), any=L=>L[Math.floor(Math.random()*L.length)];
  const kind=v=>["medical","towing","refuel","taxi","escort"].find(k=>DSP_BACK[k](v));           // a ship of two kinds counts as the first
  for(const k of ["medical","towing","refuel","taxi","escort",undefined]){ let L=ready.filter(v=>kind(v)===k); if(!L.length) L=all.filter(v=>kind(v)===k); L=L.filter(v=>!used.has(v.photo)); const v=L.length&&any(L); if(v){ used.add(v.photo); out[k||"rental"]=v.photo; } }
  return out; }
function dspBack(k){ const D=S.dsp; if(!D.back){ try{ D.back=JSON.parse(localStorage.getItem("q-dsp-back")||"null"); }catch(_){} }
  if(S.veh?.length&&!D.backNew){ D.backNew=dspBackPick(); D.back={...D.backNew,...(D.back||{})}; try{ localStorage.setItem("q-dsp-back",JSON.stringify(D.backNew)); }catch(_){} }
  if(!S.veh&&!D.vehAsk&&typeof trLoadVehicles==="function"){ D.vehAsk=true; trLoadVehicles().then(()=>{ if(S.veh) dspRefresh(); }).catch(()=>{}); }
  return D.back?.[k]||null; }
const dspBackImg=(k,own)=>`<span class="dsp-wm">${DSP[k].ic}</span>${dspImg(own||dspBack(k))}<span class="dsp-ic">${DSP[k].ic}</span>`;       // the big icon stays behind it, for when there's no photo
const DSP_PITCH={taxi:"Fly passengers in comfort, from the pad to their door.",medical:"Be the one who shows up. Rescue and revive players who went down.",towing:"Move ships that can't move themselves.",refuel:"Bring fuel to pilots stranded in the dark.",escort:"Fly guard for haulers and visitors.",rental:"Put the ships in your hangar to work."};
// What to have ready before going on duty. Ticks last until Quantum closes.
const DSP_KIT={medical:["Medical supplies packed","Ship fueled, with room for a patient","Party invites switched on"],towing:["Tractor beam working","Room to carry or hold their ship","Fuel for the trip there and back"],refuel:["Fuel on board to give away","Refueling gear working","Fuel for your own way home"],
  escort:["Missiles and ammo topped up","Countermeasures full","Quantum fuel for the whole route"],taxi:["Seats free for your passengers","Fueled for the round trip","Party invites switched on"],rental:["Ship claimed and in your hangar","Fueled and repaired","Nothing of yours left inside"]};
async function dspMarket(){ const D=S.dsp; if(D.mkAt&&Date.now()-D.mkAt<60000) return; D.mkAt=Date.now(); if(!S.veh&&typeof trLoadVehicles==="function") trLoadVehicles().then(dspRefresh).catch(()=>{}); dspFleet(); const r=await dspCall("market"); if(r.ok){ D.mk=r.services; dspRefresh(); } }
const dspAsked=k=>{ const A=S.dsp.mk?.[k]?.asked||{}, g=dspRegion(); return g?A[g]||0:Object.values(A).reduce((x,y)=>x+y,0); };
function dspAskedTxt(k){ if(!S.dsp.mk) return ""; const n=dspAsked(k), g=dspRegion(); return n?`${plural(n,"request")} this week${g?` on ${g}`:""}`:`No requests this week${g?` on ${g}`:""} yet`; }
// The last 14 days, a bar a day. One colour (one thing is measured); the numbers are in the tooltip, and as a table for screen readers
function dspChart(s){ const by=S.dsp.chart==="jobs"?"jobs":"earned", day=t=>{ const d=new Date(t); d.setHours(0,0,0,0); return d; }, t0=day(Date.now()), D=[...Array(14)].map((_,i)=>{ const d=new Date(t0); d.setDate(d.getDate()-13+i); return {d,k:d.toDateString(),jobs:0,earned:0}; }), M=Object.fromEntries(D.map(x=>[x.k,x]));
  for(const j of s.daily||[]){ const x=M[day(j.at*1000).toDateString()]; if(x){ x.jobs++; x.earned+=j.total; } } const max=Math.max(...D.map(x=>x[by])), sum=D.reduce((n,x)=>n+x[by],0), lab=x=>x.d.toLocaleDateString([], {weekday:"short",day:"numeric",month:"short"}), top=D.findIndex(x=>x[by]===max);
  return `<div class="dsp-hb dsp-ch"><div class="dsp-chh"><div><div class="k">Last 14 days</div><b>${by==="jobs"?plural(sum,"job"):pmA(sum)}</b></div><div class="fchips" role="group" aria-label="Show">${[["earned","Earned"],["jobs","Jobs"]].map(([k,t])=>`<button type="button" class="fchip" data-dspch="${k}" aria-pressed="${by===k}">${t}</button>`).join("")}</div></div>
    ${max?`<div class="dsp-bars" aria-hidden="true">${D.map((x,i)=>`<div class="dsp-b" data-tip="${esc(`${lab(x)}|${plural(x.jobs,"job")}|${pmA(x.earned)}`)}">${i===top?`<em>${by==="jobs"?max:pmShort(max)}</em>`:""}<i style="height:${x[by]?Math.max(4,x[by]/max*100):0}%"></i></div>`).join("")}</div><div class="dsp-bx" aria-hidden="true"><span>${lab(D[0])}</span><span>Today</span></div>
      <table class="dsp-sr"><caption>Jobs and earnings by day</caption><tr><th>Day</th><th>Jobs</th><th>Earned</th></tr>${D.map(x=>`<tr><td>${lab(x)}</td><td>${x.jobs}</td><td>${pmA(x.earned)}</td></tr>`).join("")}</table>`
      :`<div class="muted dsp-small">Your finished jobs show here, day by day.</div>`}</div>`; }
const pmShort=n=>n>=1e6?`${+(n/1e6).toFixed(1)}M`:n>=1e3?`${Math.round(n/1e3)}k`:String(n);
function dspDeskHtml(){ const m=dspMine(), D=S.dsp.st.duty||{want:[],on:[]}, jobs=dspJobs("provider"), wait=jobs.filter(j=>j.status==="requested"), run=jobs.filter(j=>j.status!=="requested"), past=(m.past||[]).filter(j=>j.role==="provider"), s=m.stats, rate=past.filter(j=>j.can_rate&&!j.my_rating&&!dspLater().includes(j.id)).slice(0,1);
  dspMarket(); if(S.dsp.edit) return dspEditHtml(); const desk=k=>m.desks.find(d=>d.service===k), fresh=j=>Date.now()/1000-j.ended<900;
  return `${dspPauseHtml()}${dspHero(m,D)}
    ${wait.length?`<div class="pm-top"><h2>New requests</h2><span class="muted">${wait.length}</span></div>${wait.slice().sort((a,b)=>(b.service==="medical")-(a.service==="medical")||a.created-b.created).map(dspJobHtml).join("")}`:""}
    ${run.length?`<div class="pm-top"><h2>On the go</h2><span class="muted">${run.length}</span></div>${run.map(dspJobHtml).join("")}`:""}${rate.filter(fresh).map(dspRateBox).join("")}
    ${wait.length||run.length||rate.some(fresh)?`<div class="pm-top"><h2>Your services</h2></div>`:""}
    <div class="dsp-cards dsp-sv">${DSP_KEYS.map(k=>{ const d=desk(k), on=D.want.includes(k), e=s.by.find(x=>x.service===k), pic=dspDeskPic(d), n=dspAvail(k); return `<article class="dsp-card ${on?"on":""} ${d?"":"new"}"><div class="dsp-cp">${dspBackImg(k,pic)}${on?`<span class="pm-badge ${D.on.includes(k)?"ok":"warn"}">${D.on.includes(k)?"On duty":esc(D.why||"Starting")}</span>`:""}</div>
        <h3>${DSP[k].n}</h3>${d?`<p><b class="dsp-pz ${d.unit==="free"?"free":""}">${dspPrice(d)}</b>${d.hazard&&d.unit!=="quote"?`${d.hazard}% more with hostiles nearby`:d.service==="rental"?`${plural(d.fleet.length,"ship")} to ${d.unit==="free"?"lend":"rent"}`:d.unit==="free"?"Thank you for helping out":""}</p>`:`<p>${DSP_PITCH[k]}</p>`}
        <ul class="dsp-fl">${S.dsp.mk?`<li>${dspAskedTxt(k)}</li>`:""}<li>${n?`${plural(n,"other provider")} on duty now`:"No one else is on duty now"}</li>${e?`<li>You did ${plural(e.jobs,"job")}${e.earned?` for ${pmA(e.earned)}`:""}</li>`:""}${d&&(S.dsp.st.auto||[]).includes(k)?`<li class="dsp-au">Goes on duty when Quantum starts</li>`:""}</ul>
        <div class="pm-acts">${d?`<button class="btn ${on?"":"primary"}" data-dspduty="${k}">${on?"Go off duty":"Go on duty"}</button><button class="btn ghost" data-dspedit="${k}">Edit</button>`:`<button class="btn" data-dspedit="${k}">Offer service</button>`}</div></article>`; }).join("")}</div>
    ${rate.filter(j=>!fresh(j)&&!(S.dsp.rate[j.id]?.open&&S.dsp.rc===j.id)).map(j=>`<div class="dsp-later">${dspRateBox(j)}</div>`).join("")}${past.length?`<div class="pm-sec">Past jobs</div>${dspPastHtml(past)}`:""}`; }
function dspEdit(k){ const d=dspMine().desks.find(x=>x.service===k); S.dsp.auto=(S.dsp.st.auto||[]).includes(k); S.dsp.edit=d?JSON.parse(JSON.stringify(d)):{service:k,price:"",unit:DSP[k].units[0],hazard:k==="rental"?0:25,hostile:true,terms:"",about:"",ship:"",fleet:[],extras:[],bed:null,isNew:true}; dspTermsNow(S.dsp.edit); S.dsp.edit.bedSet=S.dsp.edit.bed!=null; S.dsp.err=null; if(k==="rental"&&!S.dsp.edit.fleet.length) S.dsp.edit.fleet=[{ship:"",price:"",unit:"hour",deposit:""}]; dspFleet(); pmRender(); $("pm-panel").scrollTop=0; }
const DSP_SHIPQ={medical:["Your Medical Vehicle/Ship","e.g. Cutlass Red"],towing:["Your Towing Vehicle/Ship","e.g. SRV"],refuel:["Your Refueling Vehicle/Ship","e.g. Starfarer"],escort:["Your Escort Vehicle/Ship","e.g. Vanguard Sentinel"],taxi:["Your Taxi Vehicle/Ship","e.g. 600i Touring"]};
// The medic's disclaimer, and the shorter lines it took the place of (changed when a set-up saved with them is opened)
const DSP_ABANDON="The medic has the right to abandon the rescue if they come under fire or are at significant risk of injury or death. The patient understands and approves of this.";
const DSP_MULTI="The fee increases if there is more than one patient.", DSP_PAIDT=/^(Paid|Half|The price|The fee)/;       // the second: terms that mean nothing on a free service
// What goes with every rental, whatever its owner writes: no missiles, and how the deposit works when there is one
const DSP_MISSILES="Missiles, torpedoes and bombs are not included with any rental vehicle and should not be expected.";
const DSP_DEPOSIT="The deposit is paid up front, before the ship is handed over. It is returned in full when the ship is returned as agreed. If the ship is not returned, the owner has to claim it on insurance and keeps the deposit toward that cost.";
const DSP_HEAD={[DSP_MISSILES]:"Missiles not included",[DSP_DEPOSIT]:"Deposit"};
const dspFixed=d=>d.service!=="rental"?[]:[...(d.fleet.some(s=>dspNum(s.deposit))?[DSP_DEPOSIT]:[]),DSP_MISSILES];
// The terms as clients get them
const dspTermsOut=d=>[...dspFixed(d),...String(d.terms||"").split("\n").filter(l=>!(d.unit==="free"&&DSP_PAIDT.test(l.trim())&&DSP_TERMS[d.service].includes(l.trim())))].join("\n").trim();
// A set-up saved earlier, opened to edit: today's wording, without what's gone and what is added by itself
function dspTermsNow(d){ const now={medical:{"I leave if I'm shot at.":DSP_ABANDON,"I revive you where you are.":null,"Stay near your marker.":null},rental:{"Bring it back fueled.":"Return fueled, restocked, and repaired.","The deposit comes back when the ship does.":null,[DSP_MISSILES]:null,[DSP_DEPOSIT]:null}}[d.service]||{};
  d.terms=String(d.terms||"").split("\n").map(l=>l.trim() in now?now[l.trim()]:l).filter(l=>l!==null).join("\n"); if(d.service==="medical") d.extras=(d.extras||[]).filter(e=>e.k!=="gear"); }
const DSP_TERMS={medical:["Paid after the revive.",DSP_MULTI,DSP_ABANDON],towing:["Paid on delivery.","Cargo stays your responsibility.","Up to medium ships.","Stay with your ship until I arrive."],
  refuel:["The price includes the fuel.","Hold still with your ports open.","I leave if I'm shot at."],escort:["Half before we leave.","I fly with my own fighter.","Tell me about changes to the route.","No refund if you leave early."],taxi:["Paid when we land.","One stop on the way is fine.","Be ready at the pickup spot.","No weapons drawn on board."],rental:["You pay the claim if it's lost.","Return fueled, restocked, and repaired.","Don't change its parts."]};
// Where a rental starts and ends
const dspSpots=d=>{ const a=String(d.pickup||"").trim(), z=String(d.dropoff||"").trim(); return a?`<small>${!z||z===a?`Pick up and return at ${esc(a)}`:`Pick up at ${esc(a)}. Return to ${esc(z)}`}</small>`:""; };
// How a client will see it, kept up as you type, with the going rate beside it
function dspPreview(){ const d=S.dsp.edit, offer=(d.extras||[]).filter(e=>e.label&&(e.k!=="patient"||d.unit==="flat")), k=d.service, me=S.so?.st?.me||{}, m=dspMine(), x={...d,price:dspNum(d.price)||0,hazard:d.unit==="free"?0:dspNum(d.hazard)||0,fleet:d.fleet.map(s=>({...s,price:dspNum(s.price)||0,deposit:dspNum(s.deposit)||0})).filter(s=>s.ship)}, free=d.unit==="free", pic=dspDeskPic(x), mk=S.dsp.mk?.[k], ref=k==="rental"?x.fleet[0]?.price:d.unit==="flat"?x.price:0;
  const rate=mk?.price, rt=rate&&ref&&!free?ref<rate.low?"Your price is lower than most.":ref>rate.high?"Your price is higher than most.":"Your price is in the usual range.":"";
  return `<div class="pm-box"><div class="k">What players see</div><div class="dsp-pp">${pic?`<div class="dsp-ppi">${dspImg(pic)}</div>`:""}<div class="dsp-pv">${soAv({name:me.name||"",avatar:typeof pfPhoto==="function"?pfPhoto():null},true)}<span class="who"><b>${esc(me.name||"You")}</b><small>${dspStars(m.rating)}${m.stats.jobs?` · ${plural(m.stats.jobs,"job")} done`:""}</small>
        <span class="dsp-tags"><span class="pm-badge">${esc(dspRegion()||"Your server")}</span>${k!=="rental"&&!d.hostile?`<span class="pm-badge">No hostile areas</span>`:""}</span>${x.ship&&k!=="rental"?`<small>Comes with ${esc(x.ship)}</small>`:""}${k==="medical"&&d.bed!=null?`<small>${dspBedTxt(d.bed)}</small>`:""}${k==="rental"?dspSpots(d):""}${d.about?`<small>${esc(d.about)}</small>`:""}</span><span class="pm-price ${free?"free":""}">${k==="rental"&&!x.fleet.length&&!free?"":dspPrice(x)}</span></div></div>
      ${x.hazard&&d.hostile&&d.unit==="flat"&&x.price&&k!=="rental"?`<div class="dsp-ex"><span>With hostiles nearby</span><b>${pmA(Math.round(x.price*(100+x.hazard)/100))}</b></div>`:""}
      ${k==="rental"&&x.fleet[0]&&(x.fleet[0].price||free)?`<div class="dsp-ex"><span>3 ${x.fleet[0].unit}s with the ${esc(x.fleet[0].ship)}${x.fleet[0].deposit?", deposit included":""}</span><b>${dspAmt((free?0:x.fleet[0].price*3)+x.fleet[0].deposit)}</b></div>`:""}
      ${offer.length?`<div class="k dsp-bk">Extras Offered in this Service</div>${dspLinesHtml(offer.map(e=>({k:e.k,t:DSP_KNOWN(k,e.k)?.[1]||e.label,a:free?0:dspNum(e.price)||0})))}`:""}${dspTermsOut(d)?`<div class="k dsp-bk">Terms and Conditions</div>${dspTermsHtml(dspTermsOut(d))}`:""}</div>
    ${mk?`<div class="pm-box"><div class="k">On Quantum right now</div>${rate?`<div class="dsp-ex"><span>Most charge${k==="rental"?" per hour":""}</span><b>${rate.low===rate.high?pmA(rate.mid):`${rate.low.toLocaleString()} to ${pmA(rate.high)}`}</b></div>${rt?`<div class="dsp-small">${rt}</div>`:""}`:`<div class="muted dsp-small">Too few providers have set a price to show a usual range yet.</div>`}<div class="dsp-ex"><span>${dspAskedTxt(k)}</span></div>${mk.free?`<div class="dsp-ex"><span>${mk.free===1?"1 provider does":`${mk.free} providers do`} this for free</span></div>`:""}</div>`:""}`; }
// The set-up form: short cards, each about one thing, with Save always in reach and what players see beside them
function dspEditHtml(){ const d=S.dsp.edit, k=d.service, X=DSP[k], rent=k==="rental", free=d.unit==="free", quote=d.unit==="quote", Q=DSP_SHIPQ[k];
  const U={flat:rent?["Paid","You set a price for each ship"]:["Per job","One price each time"],hour:["Per hour","For as long as they need you"],quote:["I quote each job","You name a price when they ask"],free:["Free",rent?"You can still ask for a deposit":"They can still tip you"]};
  const card=(t,sub,h)=>`<section class="dsp-fc"><header><h3>${t}</h3>${sub?`<p>${sub}</p>`:""}</header>${h}</section>`;
  const tog=(at,on,t,sub)=>`<label class="dsp-tg"><span><b>${t}</b><small>${sub}</small></span><input type="checkbox" role="switch" ${at}="1" ${on?"checked":""}><i aria-hidden="true"></i></label>`;
  const price=card(rent?"Price and ships":"Price","",`<div class="dsp-pt" role="group" aria-label="How do you charge?">${[...X.units,"free"].map(u=>`<button type="button" data-dspunit="${u}" aria-pressed="${d.unit===u}"><b>${U[u][0]}</b><small>${U[u][1]}</small></button>`).join("")}</div>
      ${rent?`<div><span class="dsp-l">Ships you ${free?"lend":"rent"} out</span>${d.fleet.map((s,i)=>`<div class="dsp-rr ${free?"free":""}" data-i="${i}"><input class="field" list="dsp-ships" maxlength="80" data-dspr="ship" placeholder="Ship" aria-label="Ship" value="${esc(s.ship)}">${free?"":`<label class="dsp-rl">Price in aUEC<input class="field" data-dspr="price" placeholder="e.g. 20k" value="${esc(s.price||"")}"></label>`}<label class="dsp-rl">Counted<select class="field" data-dspr="unit">${[["hour","per hour"],["day","per day"]].map(([u,t])=>`<option value="${u}" ${s.unit===u?"selected":""}>${free?t.replace("per ","by the "):t}</option>`).join("")}</select></label><label class="dsp-rl">Deposit in aUEC<input class="field" data-dspr="deposit" placeholder="None" value="${esc(s.deposit||"")}"></label><button class="btn small ghost" data-dsprx="${i}" aria-label="Remove this ship">Remove</button></div>`).join("")}
          <div class="fchips"><button class="btn small" data-dspradd="1">+ Add a ship</button>${(S.fleet||[]).map(f=>f.full||f.name).filter((n,i,L)=>L.indexOf(n)===i&&!d.fleet.some(s=>s.ship===n)).slice(0,6).map(n=>`<button type="button" class="fchip dsp-q" data-dspradd="${esc(n)}">+ ${esc(n)}</button>`).join("")}</div><div class="muted dsp-small dsp-hint">Clients pay the deposit up front, before you hand the ship over. You give it back when the ship is returned as agreed. If it never comes back, you keep it toward your insurance claim.</div></div>`
      :free||quote?"":`<label class="dsp-f">${X.price}<span class="dsp-au1"><input class="field" inputmode="numeric" data-dspd="price" value="${esc(d.price||"")}" placeholder="e.g. 25000 or 25k"><em>aUEC</em></span></label>`}`);
  const place=rent?card("Pickup and drop-off","Where clients get the ship, and where they bring it back.",`<div class="dsp-2f"><label class="dsp-f">Pickup location<input class="field" list="dsp-places" maxlength="80" data-dspd="pickup" value="${esc(d.pickup||"")}" placeholder="e.g. Port Tressler" autocomplete="off"></label><label class="dsp-f">Drop-off location<input class="field" list="dsp-places" maxlength="80" data-dspd="dropoff" value="${esc(d.dropoff||"")}" placeholder="Same as pickup" autocomplete="off"></label></div>`):"";
  const ship=rent?"":card(k==="escort"?"Ship":"Ship and equipment","",`<label class="dsp-f">${Q[0]}<input class="field" list="dsp-ships" maxlength="80" data-dspd="ship" value="${esc(d.ship)}" placeholder="${Q[1]}"></label>${dspBedHtml(d)}`);
  const risk=rent?"":card("Danger","",`${tog("data-dsphost",d.hostile,"I take jobs with hostiles nearby",d.hostile?"Players in a fight can ask for you":"Players with hostiles nearby can't ask for you")}
      ${d.hostile&&!quote&&!free?`<div><span class="dsp-l">Extra charge when hostiles are nearby</span><div class="fchips">${[0,25,50,100].map(n=>`<button type="button" class="fchip" data-dsphz="${n}" aria-pressed="${dspNum(d.hazard)===n}">${n?`${n}%`:"None"}</button>`).join("")}<span class="dsp-au1 pc"><input class="field dsp-hz" inputmode="numeric" data-dspd="hazard" value="${esc(d.hazard)}" aria-label="Extra in percent"><em>%</em></span></div></div>`:""}`);
  const about=card("About your service","",`<textarea class="field" rows="3" maxlength="300" data-dspd="about" aria-label="About your service" placeholder="Describe your service, in a sentence or two">${esc(d.about)}</textarea>`);
  const duty=card("Going on duty","",tog("data-dspauto",S.dsp.auto,"Go on duty automatically","Each time Quantum starts, you go on duty for this service. Players only see you while you're in the game on a server."));
  return `<div class="dsp-eb"><button class="btn small ghost" data-dspcancel="1">← Back</button><span class="dsp-ic sm">${X.ic}</span><h2>${X.n}</h2><span class="muted">${DSP_PITCH[k]}</span><span class="spacer"></span>${S.dsp.err?`<span class="dsp-err" role="alert">${esc(S.dsp.err)}</span>`:""}${d.isNew?"":`<button class="btn ghost" data-dspdel="1">Stop offering this</button>`}<button class="btn primary" data-dspsave="1">Save</button></div>
    <div class="dsp-ed3 dsp-edit"><div class="dsp-ec">${price}${place}${ship}${risk}${about}</div><div class="dsp-ec">${card("Terms and Conditions","Clients agree to these before they send a request.",dspRulesHtml(d))}${card("Extras",free?"All free, like the rest.":quote?"You include them in your quote.":"Clients check what they need, and your fee goes on the bill.",dspOfferHtml(d))}${duty}</div>
      <div class="dsp-col dsp-side" id="dsp-prev">${dspPreview()}</div></div>
    <datalist id="dsp-ships">${(S.fleet||[]).map(s=>`<option value="${esc(s.full||s.name)}">`).join("")}</datalist>${rent?`<datalist id="dsp-places">${dspPlaces()}</datalist>`:""}`; }

// ---- actions
async function dspAct(j,a){ const x=S.dsp.acc[j.id]||{}, b={id:j.id,action:a}, eta=dspNum(x.eta), pro=j.role==="provider";
  if(a==="accept"){ const p=dspNum(x.price); if(j.unit!=="free"&&p==null&&(j.est==null||String(x.price).trim())) return toast("Enter your price in aUEC, for example 40000"); if(p!=null) b.price=p; }
  if((a==="accept"||a==="enroute")&&eta!=null&&j.service!=="rental") b.eta=eta;
  if(a==="complete"&&pro&&j.unit==="free"&&j.service!=="rental"&&dspNum(x.total)) b.total=dspNum(x.total); else if(a==="complete"&&pro) Object.assign(b,{bill:true,skip:x.skip||[],discount:dspNum(x.off)||0});
  if(a==="cancel"||a==="decline"){ const w=j.with.name; if(!await qConfirm({title:a==="decline"?"Turn this request down?":j.status==="quoted"&&!pro?"Turn their price down?":"Call it off?",text:a==="decline"?`${w} is told straight away, so they can ask someone else.`:`${w} is told straight away.${["accepted","enroute","onscene","aboard"].includes(j.status)?" They can still rate you.":""}`,ok:a==="decline"?"Turn it down":"Call it off",cancel:"Keep it"})) return; }
  const r=await dspCall("job",b); if(!r.ok) toast(r.error); else if(a==="complete"){ dspSetJob(r.job); toast(r.job.status==="billed"?`Bill sent to ${j.with.name}`:"Done. You can rate each other now"); pmRender(); } else if(a==="accept"||a==="agree") dspCallOpen(j.id); }
async function dspSend(){ const D=S.dsp, p=dspPicked(); if(!p||D.sending) return; const f={...D.form}, X=DSP[D.svc]; if(!f.extras?.length) delete f.extras; for(const [k,,t] of X.f) if(t==="num"||t==="period"){ const n=dspNum(f[k]); if(n==null) delete f[k]; else f[k]=n; } if(D.svc==="rental"){ f.period=f.period||1; if(!f.extras?.includes("deliver")) delete f.to; }
  if(!dspRegion()){ D.err="Pick your server first."; return pmRender(); }
  D.sending=true; D.err=null; pmRender(); const r=await api().dispatch_request(D.svc,p.id,p.desk.rev,dspEstimate(p.desk,f),f,dspRegion()).catch(()=>({ok:false,error:"Couldn't reach Quantum"})); D.sending=false;
  if(!r.ok){ D.err=r.error; D.agree=false; D.provK=null; await dspProviders(); return pmRender(); }
  const m=dspMine(); if(m&&!m.jobs.some(j=>j.id===r.job.id)) m.jobs.push(r.job); D.keep={svc:D.svc,form:D.form}; D.agree=false; toast(`Request sent to ${p.name}`); dspCallOpen(r.job.id); }
async function dspSaveDesk(){ const d=S.dsp.edit, b={...d,terms:dspTermsOut(d),price:d.unit==="quote"||d.unit==="free"?0:dspNum(d.price),hazard:dspNum(d.hazard)||0,fleet:d.fleet.map(s=>({...s,price:dspNum(s.price),deposit:dspNum(s.deposit)||0})).filter(s=>s.ship&&(s.price||d.unit==="free")),extras:(d.extras||[]).filter(e=>String(e.label||"").trim()&&(e.k!=="patient"||d.unit==="flat")).map(e=>({...e,price:dspNum(e.price)||0}))};
  if(d.service!=="rental"&&b.price==null){ S.dsp.err="Enter a price in aUEC, for example 25000."; return pmRender(); }
  if(d.service==="medical"&&d.unit==="flat"&&dspRules(d).on.includes(DSP_MULTI)&&!dspEach(d)){ S.dsp.err="Enter your price per extra patient under Extras."; return pmRender(); }
  if(d.service==="rental"&&!String(d.pickup||"").trim()){ S.dsp.err="Enter the pickup location."; return pmRender(); }
  const r=await dspCall("desk",b); if(!r.ok){ S.dsp.err=r.error; return pmRender(); } S.dsp.st.mine=r;
  const was=(S.dsp.st.auto||[]).includes(d.service), auto=!!S.dsp.auto; let bad=null; if(auto!==was){ const a=await api().dispatch_auto(d.service,auto).catch(()=>null); if(a?.ok) S.dsp.st.auto=a.auto; else bad=a?.error||"Couldn't save the automatic start"; }
  S.dsp.edit=null; S.dsp.mkAt=0; toast(bad||((S.dsp.st.duty?.want||[]).includes(d.service)?"Saved":auto?"Saved. Go on duty now, or it starts by itself next time":"Saved. Go on duty when you're ready")); pmRender(); dspDutyMap(); }
function dspFly(j){ const s=j.spot; if(!s) return; document.querySelector('.tab[data-tab="route"]')?.click(); if(s.s!==S.system&&S.systems?.includes(s.s)) setSystem(s.s,false); setFollow(false);
  setTimeout(()=>s.b&&S.bodyMap[s.b]?flyTo({kind:"local",body:s.b,pos:s.p},Math.max(20000,S.bodyMap[s.b].radius*0.06),{...TOPDOWN,key:"dsp"}):flyTo({kind:"point",pos:s.p},5e5,{key:"dsp"}),80); }
function dspWire(P){ const D=S.dsp, on=(sel,fn)=>{ for(const el of P.querySelectorAll(sel)) el.onclick=()=>fn(el); }, inp=(sel,fn)=>{ for(const el of P.querySelectorAll(sel)) el.oninput=()=>fn(el); };
  const job=el=>{ const id=+el.closest("[data-dspjob]")?.dataset.dspjob, m=dspMine(); return [...m.jobs,...m.past].find(j=>j.id===id); };
  dspBillWire(P);
  on("[data-dspact]",async el=>{ el.disabled=true; await dspAct(job(el),el.dataset.dspact); if(el.isConnected) el.disabled=false; });
  for(const [k,s] of [["eta","[data-dspeta]"],["price","[data-dspprice]"],["total","[data-dsptotal]"]]) inp(s,el=>{ S.dsp.acc[job(el).id][k]=el.value; });
  on("[data-dspcopy]",el=>{ navigator.clipboard?.writeText(el.dataset.dspcopy).then(()=>toast("Copied"),()=>toast("Couldn't copy it")); }); on("[data-dspmsg]",el=>soOpen(el.dataset.dspmsg)); on("[data-dspfly]",el=>dspFly(job(el)));
  on("[data-dsproute]",async el=>{ const r=await api().dispatch_go(job(el).id); if(!r.ok) return toast(r.error); await poll(); toast(`${r.name} is on your route`); });
  on("[data-dspstops]",async el=>{ const d=job(el).details, L=[d.from,d.to].filter(n=>n&&S.locMap?.[n]); if(!L.length) return toast("Quantum doesn't have those places on its map"); await api().add_stops(L,true); await poll(); toast(`Added ${L.join(" and ")} to your route`); });
  on("[data-dspspot]",async el=>{ const l=await api().dispatch_locate(true); if(!l.ok) return toast(l.error); const r=await api().dispatch_spot(job(el).id); toast(r.ok?"Position sent. A new /showlocation follows by itself":r.error); });
  // the form
  inp("[data-dspf]",el=>{ D.form[el.dataset.dspf]=el.dataset.num?(dspNum(el.value)??el.value):el.value; if(el.dataset.dspf==="hours") D.late=true; if(el.dataset.dspf==="people"&&D.svc==="medical"&&dspPicked()&&dspEach(dspPicked().desk)) D.agree=false; }); if(D.svc==="medical") for(const el of P.querySelectorAll('[data-dspf="people"]')) el.onchange=()=>dspSoon();
  for(const el of P.querySelectorAll('[data-dspf="to"],[data-dspf="from"]')) if(D.svc==="taxi"||D.svc==="rental") el.onchange=()=>dspSoon();
  for(const el of P.querySelectorAll("[data-re]")) el.onchange=()=>dspSoon();
  on("[data-dspset]",el=>{ D.form[el.dataset.dspset]=el.dataset.v; if(["hostiles","ship"].includes(el.dataset.dspset)) D.agree=false; pmRender(); });
  on("[data-dsppick]",el=>{ if(D.pick!==el.dataset.dsppick){ D.pick=el.dataset.dsppick; D.agree=false; if(D.svc==="rental") D.form.ship=""; const p=dspPicked(); D.pickRev=`${p.id}|${p.desk.rev}`; D.err=null; } pmRender(); });
  for(const el of P.querySelectorAll("[data-dspagree]")) el.onchange=()=>{ D.agree=el.checked; pmRender(); }; on("[data-dspsend]",()=>dspSend());
  on("[data-dsploc]",async()=>{ const r=await api().dispatch_locate(true); if(!r.ok) return toast(r.error); toast("Click into Star Citizen. Quantum types /showlocation for you"); dspCtx(); });
  for(const el of P.querySelectorAll("[data-dspreg]")) el.onchange=()=>{ D.region=el.value||null; el.blur(); dspProviders(); pmRender(); };
  // ratings
  on("[data-dspre]",el=>{ const j=[...dspMine().past].find(x=>x.id===+el.dataset.dspre); D.rate[j.id]={stars:j.my_rating?.stars||0,note:j.my_rating?.note||"",open:true}; pmRender(); });
  on("[data-dspstar]",el=>{ D.rate[job(el).id].stars=+el.dataset.dspstar; pmRender(); }); inp("[data-dspnote]",el=>{ D.rate[job(el).id].note=el.value; });
  on("[data-dsprate]",async el=>{ const j=job(el), r=await dspCall("rate",{id:j.id,stars:D.rate[j.id].stars,note:D.rate[j.id].note}); if(!r.ok) return toast(r.error); j.my_rating=r.job.my_rating; delete D.rate[j.id]; toast("Thanks. Your rating is saved"); pmRender(); });
  on("[data-dsprateno]",el=>{ const j=job(el); delete D.rate[j.id]; try{ localStorage.setItem("q-dsp-later",JSON.stringify([...dspLater(),j.id].slice(-50))); }catch(_){} pmRender(); });
  // the desk
  on("[data-dspedit]",el=>dspEdit(el.dataset.dspedit)); on("[data-dspcancel]",()=>{ D.edit=null; pmRender(); }); const prev=()=>{ const b=$("dsp-prev"); if(b) b.innerHTML=dspPreview(); };
  inp("[data-dspd]",el=>{ D.edit[el.dataset.dspd]=el.value; if(el.dataset.dspd==="hazard") for(const b of P.querySelectorAll("[data-dsphz]")) b.setAttribute("aria-pressed",String(dspNum(b.dataset.dsphz)===dspNum(el.value))); prev(); });
  for(const el of P.querySelectorAll("[data-dspauto]")) el.onchange=()=>{ D.auto=el.checked; el.closest("label").classList.toggle("on",el.checked); };
  on("[data-dsphz]",el=>{ D.edit.hazard=el.dataset.dsphz; pmRender(); }); on("[data-dspterm]",el=>{ const d=D.edit; d.terms=(d.terms.trim()?d.terms.replace(/\s+$/,"")+"\n":"")+el.dataset.dspterm; pmRender(); });
  on("[data-dspkt]",el=>{ D.kitAt=el.dataset.dspkt; pmRender(); });
  on("[data-dspch]",el=>{ D.chart=el.dataset.dspch; pmRender(); }); for(const el of P.querySelectorAll("[data-dspkit]")) el.onchange=()=>{ D.kit[el.dataset.dspkit]=el.checked; pmRender(); };
  for(const el of P.querySelectorAll("[data-tip]")){ el.onpointerenter=()=>{ const [a,b,c]=el.dataset.tip.split("|"); let t=$("dsp-tip"); if(!t){ t=Object.assign(document.createElement("div"),{id:"dsp-tip",className:"dsp-tip"}); document.body.appendChild(t); } t.innerHTML=`<b>${esc(c)}</b><span>${esc(b)}</span><small>${esc(a)}</small>`; const r=el.querySelector("i").getBoundingClientRect(); t.style.left=Math.min(innerWidth-170,Math.max(8,r.left+r.width/2-75))+"px"; t.style.top=r.top-88+"px"; t.hidden=false; }; el.onpointerleave=()=>{ const t=$("dsp-tip"); if(t) t.hidden=true; }; }
  on("[data-dspunit]",el=>{ D.edit.unit=el.dataset.dspunit; pmRender(); }); for(const el of P.querySelectorAll("[data-dsphost]")) el.onchange=()=>{ D.edit.hostile=el.checked; pmRender(); };
  for(const el of P.querySelectorAll("[data-dspr]")) el.oninput=el.onchange=()=>{ D.edit.fleet[+el.closest("[data-i]").dataset.i][el.dataset.dspr]=el.value; prev(); }; for(const el of P.querySelectorAll('[data-dspr="deposit"]')){ const was=dspFixed(D.edit).length; el.addEventListener("change",()=>{ if(dspFixed(D.edit).length!==was) dspSoon(); }); }
  on("[data-dspradd]",el=>{ const n=el.dataset.dspradd==="1"?"":el.dataset.dspradd, L=D.edit.fleet; if(n&&L.length&&!L[L.length-1].ship) L[L.length-1].ship=n; else L.push({ship:n,price:"",unit:"hour",deposit:""}); pmRender(); }); on("[data-dsprx]",el=>{ D.edit.fleet.splice(+el.dataset.dsprx,1); pmRender(); }); on("[data-dspsave]",()=>dspSaveDesk());
  on("[data-dspdel]",async()=>{ if(!await qConfirm({title:`Stop offering ${DSP[D.edit.service].n.toLowerCase()}?`,text:"Your price and terms for it are deleted. Your ratings stay.",ok:"Stop offering it"})) return; const r=await dspCall("desk/delete",{service:D.edit.service}); if(!r.ok) return toast(r.error); D.st.mine=r; D.edit=null; pmRender(); }); }
// Running clocks (time since down, rental due back), and the form's own facts while it's open
setInterval(()=>{ const now=Date.now()/1000; for(const e of document.querySelectorAll("[data-dspsince]")) e.textContent=dspClock(now-+e.dataset.dspsince); for(const e of document.querySelectorAll("[data-dspdue]")) e.textContent=dspClock(Math.abs(+e.dataset.dspdue-now));
  if(S.tab==="pm-services"&&S.dsp.view==="form"&&Math.round(now)%3===0) dspCtx(); },1000);

// ================================================================ the call screen
// One job at a time, as both sides use it while it runs: the real map on the left with the two of you on it, and on the
// right who it is, what's wrong, the next step as a big button, and a quick way to talk. The map isn't a copy: the page
// takes only its right-hand column (body.dsp-call), and the map draws in the rest.
function dspCallJob(){ const L=dspJobs(), D=S.dsp; const j=L.find(x=>x.id===D.call)||L.find(x=>["accepted","enroute","onscene","aboard","billed"].includes(x.status))||L[0]||null; if(j){ D.call=j.id; D.callRole=j.role; } return j; }
function dspCallOpen(id){ const D=S.dsp; if(id) D.call=id; if(!dspCallJob()) return dspGo("get"); D.pos=null; D.framed=null; dspGo("call"); }
function dspCallMode(){ const on=S.tab==="pm-services"&&S.dsp.view==="call"&&S.pm.view==="browse"&&!!dspCallJob(); if(on===!!S.dsp.callOn) return; S.dsp.callOn=on;
  document.body.classList.toggle("dsp-call",on); $("pm-panel").classList.toggle("over-map",on); if(!on){ $("dsp-cmap")?.remove(); S.dsp.pos=null; } else { S.dsp.callK=null; setTimeout(()=>{ mapBusy(); dspFrame("both"); },60); } }
document.addEventListener("click",e=>{ if(e.target.closest(".tab,.rail-btn")) setTimeout(dspCallMode,0); });
const DSP_I={go:'<path d="M20 4L4 11l7 2 2 7z"/>',flag:'<path d="M6 21V4M6 5h11l-2.5 4L17 13H6"/>',lift:'<path d="M12 15V4M8 8l4-4 4 4M5 14v5h14v-5"/>',done:'<circle cx="12" cy="12" r="8.5"/><path d="M8 12.3l2.8 2.7L16 9.5"/>',pin:'<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',route:'<circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="6" r="2.2"/><path d="M8 17c6-1 2-9 8-10.5"/>',key:'<circle cx="8" cy="8" r="4"/><path d="M11 11l8.5 8.5M16 16l2-2"/>'};
const DSP_DO={enroute:["On my way","They see you coming on their map","go"],
  onscene:{medical:["On scene","You've reached them","flag"],towing:["Arrived","You're at their ship","flag"],taxi:["Arrived","You're at the pickup spot","flag"],refuel:["Arrived","You're ready to fuel them","flag"],escort:["Linked up","You're with them and ready to leave","flag"],rental:["Handed over","The rental time starts now","key"]},
  aboard:{medical:["On board","You have them and you're leaving","lift"],towing:["In tow","Their ship is moving with you","lift"],taxi:["On board","Your passenger is in and you're leaving","lift"]},
  complete:{medical:["Complete","They're safe","done"],towing:["Delivered","The ship is where it should be","done"],taxi:["Dropped off","They're where they wanted to be","done"],refuel:["Complete","They're fueled","done"],escort:["Complete","They got there safely","done"],rental:["Ship returned","You have it back","done"]}};
const DSP_SAY={medical:{provider:["On my way. Stay put","I'm close, give me a sign","Is the area clear?","Come to my ship","Sending you a party invite"],client:["I'm in cover","Hostiles are still here","The area is clear","I can see you","Please hurry"]},
  _:{provider:["On my way","I'm close, give me a sign","I'm running a few minutes late","Sending you a party invite"],client:["Ready when you are","I can see you","I'm running a few minutes late","Where should we meet?"]}};
function dspDo(a,svc){ const d=DSP_DO[a]; return Array.isArray(d)?d:d[svc]; }
const DSP_ST={enroute:"enroute",onscene:"onscene",aboard:"aboard",complete:"completed"};
function dspTile({a="",t,s,ic,cls="",dis=false,extra=""}){ return `<button type="button" class="dsp-do ${cls}" ${a} ${dis?"disabled":""}>${DSP_IC(DSP_I[ic])}<span><b>${t}</b><small>${s}</small></span>${extra}</button>`; }
function dspEtaHtml(j){ const x=S.dsp.acc[j.id]; return j.service==="rental"?"":`<div class="dsp-eta"><span>Minutes to get there</span><div class="fchips">${[2,5,10,15,25].map(n=>`<button type="button" class="fchip" data-dspetas="${n}" aria-pressed="${dspNum(x.eta)===n}">${n}</button>`).join("")}</div></div>`; }
function dspCallActs(j){ const pro=j.role==="provider", A=j.actions, x=S.dsp.acc[j.id], out=[];
  if(pro&&A.includes("accept")) return `${dspEtaHtml(j)}${j.unit==="free"?"":`<label class="dsp-in wide">Your price in aUEC<input class="field" data-dspprice="1" value="${esc(x.price)}" placeholder="e.g. 40000"></label>`}
      ${dspTile({a:'data-dspact="accept"',t:"Accept",s:j.unit==="free"?"You offer this for free. Thank you for helping out":j.est!=null?`They agreed to ${dspAmt(j.est)}. A higher price goes back to them first`:"They agree to your price before you leave",ic:"done",cls:"now"})}
      ${dspTile({a:'data-dspact="decline"',t:"Decline",s:"They're told straight away and can ask someone else",ic:"flag",cls:"red"})}`;
  if(pro){ const seq=j.service==="rental"?["onscene","complete"]:["medical","towing","taxi"].includes(j.service)?["enroute","onscene","aboard","complete"]:["enroute","onscene","complete"], L=dspStages(j), at=L.findIndex(s=>s[0]===j.status); let next=j.pay?.state!=="due";
    if(j.status==="quoted") return `<div class="muted">They have your price of ${dspAmt(j.est)}. You can go as soon as they agree.</div>`;
    if(j.pay?.state==="due"){ out.push(dspPayHtml(j)); if(j.status==="billed") return out.join(""); }
    if(j.status==="accepted") out.push(dspEtaHtml(j));
    for(const a of seq){ const [t,s,ic]=dspDo(a,j.service), i=L.findIndex(z=>z[0]===DSP_ST[a]), can=A.includes(a), now=next; if(i<=at) continue; next=false;      // done ones: the steps over the map show them
      if(a==="complete"&&now&&can){ out.push(dspFinishHtml(j)); continue; }
      out.push(dspTile({a:`data-dspact="${a}"`,t,s,ic,cls:now?"now":"",dis:!can})); }
    return out.join(""); }
  if(A.includes("agree")) out.push(dspTile({a:'data-dspact="agree"',t:`Agree to ${dspAmt(j.est)}`,s:"They set off once you agree",ic:"done",cls:"now"}));
  if(j.pay?.state==="due"){ out.push(dspPayHtml(j)); if(j.status==="billed") return out.join(""); }
  const f=j.details;
  if(DSP[j.service].f.some(z=>z[0]==="hostiles")&&j.service!=="escort") out.push(`<div class="dsp-eta"><span>Hostiles nearby right now?</span><div class="fchips">${DSP_DANGER.map(([v,t])=>`<button type="button" class="fchip ${v==="present"?"bad":""}" data-dspup="hostiles" data-v="${v}" aria-pressed="${f.hostiles===v}">${t}</button>`).join("")}</div></div>`);
  if(j.service==="medical"&&["requested","quoted","accepted","enroute"].includes(j.status)) out.push(`<div class="dsp-eta"><span>How are you?</span><div class="fchips">${DSP.medical.f[0][3].map(([v,t])=>`<button type="button" class="fchip" data-dspup="severity" data-v="${v}" aria-pressed="${f.severity===v}">${t}</button>`).join("")}</div></div>`);
  if(DSP_SPOT.includes(j.service)&&["requested","quoted","accepted","enroute"].includes(j.status)) out.push(dspTile({a:'data-dspspot="1"',t:"Update my position",s:"New /showlocation readings go to them by themselves",ic:"pin"}));
  out.push(dspMenuHtml(j));
  return out.join(""); }
function dspCallHtml(j){ const pro=j.role==="provider", w=j.with, d=j.details||{}, L=dspJobs(), now=Date.now()/1000; S.dsp.acc[j.id]=S.dsp.acc[j.id]||{eta:"5",price:j.est??"",total:j.est||""};
  const nm=pro?j.client_name:j.provider_name, T=dspStages(j).find(z=>z[0]===j.status)?.[1], cond=d.severity?dspLbl("medical","severity",d.severity):d.problem?dspLbl(j.service,"problem",d.problem):"";
  const F={...j,call:true,details:{...d,severity:null,problem:null,notes:null}}, flags=dspFlags(w);
  return `${L.length>1?`<div class="fchips dsp-sw" role="group" aria-label="Open calls">${L.map(z=>`<button type="button" class="fchip" data-dspcall="${z.id}" aria-pressed="${z.id===j.id}">${DSP[z.service].n} <small>${esc(z.with.name)}</small></button>`).join("")}</div>`:""}
    <section class="pm-box dsp-p"><div class="k">${pro?({medical:"Patient",rental:"Renter",taxi:"Passenger"})[j.service]||"Client":"Your "+DSP[j.service].who}</div>
      <div class="dsp-ph">${soAv(w,true)}<div class="who"><b class="up-name" data-upid="${esc(w.id||"")}" title="View profile">${esc(nm||w.name)}</b>${nm?`<button type="button" class="btn small ghost dsp-copy" data-dspcopy="${esc(nm)}" title="Copy the in-game name, to invite them to your party">Copy</button>`:""}<small>${nm&&nm!==w.name?`${esc(w.name)} · `:""}${dspStars(w.rating)}${w.done?` · ${plural(w.done,pro?"request":"job")} finished`:""}</small></div></div>
      ${pro?`<div class="dsp-tags">${cond?`<span class="pm-badge ${d.severity==="downed"?"bad":"warn"}">${esc(cond)}</span>`:""}${dspRisk(d.hostiles)}${j.same_shard?`<span class="pm-badge ok">Same server as you</span>`:""}${flags}</div>`:flags?`<div class="dsp-tags">${flags}</div>`:""}
      ${pro&&d.notes?`<div class="dsp-say"><span class="k">Situation</span>${esc(d.notes)}</div>`:""}${!pro&&j.note?`<div class="dsp-say"><span class="k">They said</span>${esc(j.note)}</div>`:""}
      ${pro?dspFacts(F):""}</section>
    <section class="pm-box dsp-a"><div class="k">${pro?"What's next":j.actions.includes("agree")?"They named a price":j.pay?.state==="due"?"Your bill":"Keep them up to date"}</div>${dspCallActs(j)}</section>
    ${j.lines&&j.status!=="requested"&&(j.lines.length>1||j.status==="billed")&&!(pro&&["onscene","aboard"].includes(j.status)&&j.service!=="rental")?`<section class="pm-box">${j.status==="billed"?dspReceipt(j):`<div class="k">The bill so far</div>${dspLinesHtml(j.lines)}<div class="pm-total"><span>Total</span><b>${dspAmt(dspSum(j.lines))}</b></div>`}</section>`:""}
    ${j.can_report?.length||j.case||j.report_at?`<section class="pm-box"><div class="k">Is something wrong?</div>${dspCaseHtml(j)}</section>`:""}
    ${w.id?`<section class="pm-box dsp-c"><div class="k">Messages</div><div id="dsp-msgs" class="dsp-msgs" aria-live="polite">${dspMsgsHtml()}</div>
      <div class="fchips">${(DSP_SAY[j.service]||DSP_SAY._)[j.role].map(t=>`<button type="button" class="fchip dsp-q" data-dspsay="${esc(t)}">${esc(t)}</button>`).join("")}</div>
      <form class="dsp-mf"><input class="field" maxlength="500" placeholder="Message ${esc(w.name)}" aria-label="Message" autocomplete="off" value="${esc(S.dsp.txt||"")}"><button class="btn primary">Send</button></form></section>`:""}
    <div class="dsp-foot"><span class="muted">${j.est!=null?`Agreed price <b>${dspAmt(j.est)}</b>`:"No price yet"}</span><span class="spacer"></span>${j.actions.includes("cancel")?`<button class="btn small ghost" data-dspact="cancel">${j.status==="quoted"&&!pro?"Turn it down":"Call it off"}</button>`:""}</div>`; }
function dspCallRender(P){ const j=dspCallJob(), y=P.scrollTop; P.innerHTML=`<div class="dsp-col-call" data-dspjob="${j.id}">${dspCallHtml(j)}</div>`; P.scrollTop=y; dspWire(P); dspCallMap(); dspMsgs();
  const send=async t=>{ t=t.trim(); if(!t) return; const r=await api().social_send(j.with.id,t); if(!r.ok) return toast(r.error); S.dsp.msgs=[...(S.dsp.msgs||[]),r.message]; const b=$("dsp-msgs"); if(b) b.innerHTML=dspMsgsHtml(); };
  for(const b of P.querySelectorAll("[data-dspsay]")) b.onclick=()=>send(b.dataset.dspsay);
  const F=P.querySelector(".dsp-mf"); if(F){ const i=F.querySelector("input"); i.oninput=()=>S.dsp.txt=i.value; F.onsubmit=e=>{ e.preventDefault(); const t=i.value; i.value=S.dsp.txt=""; send(t); }; }
  for(const b of P.querySelectorAll("[data-dspetas]")) b.onclick=()=>{ S.dsp.acc[j.id].eta=b.dataset.dspetas; pmRender(); };
  for(const b of P.querySelectorAll("[data-dspup]")) b.onclick=async()=>{ if(b.getAttribute("aria-pressed")==="true") return; b.disabled=true; const r=await dspCall("update",{id:j.id,[b.dataset.dspup]:b.dataset.v}); if(!r.ok){ b.disabled=false; return toast(r.error); } Object.assign(j,r.job); pmRender(); toast(`${j.with.name} can see that now`); }; }
// ---- its messages: the last few of your chat with them
// Only what was said since this request was sent: "Hostiles are still here" from an earlier job must not show on a new one
const dspMsgsHtml=()=>(S.dsp.msgsOf===S.dsp.call&&S.dsp.msgs||[]).filter(m=>m.sent>=(dspCallJob()?.created||0)-2).slice(-4).map(m=>`<div class="${m.mine?"me":""}"><span>${esc(m.card?.summary||m.body)}</span><small>${soAgo(m.sent)}</small></div>`).join("")||`<div class="muted">Say something, or tap a quick message.</div>`;
async function dspMsgs(force){ const D=S.dsp, j=dspCallJob(); if(!j?.with.id||(!force&&D.msgsOf===j.id&&Date.now()-(D.msgsAt||0)<4000)) return; D.msgsAt=Date.now(); const r=await api().social_messages(j.with.id).catch(()=>null); if(!r?.ok) return; if(D.msgsOf!==j.id) D.msgs=[]; D.msgsOf=j.id; D.msgs=r.messages; const b=$("dsp-msgs"), h=dspMsgsHtml(); if(b&&b.innerHTML!==h) b.innerHTML=h; }
// ---- over the map: where it is, how far, how long, and the views
function dspGap(j){ const t=now(), a=dspNode(j.spot,t), b=j.role==="client"?dspNode(S.dsp.pos?.spot,t):playerNode(); return a&&b?d3(a.g,b.g):null; }
function dspCallMap(){ const j=S.dsp.callOn&&dspCallJob(), wrap=$("mapwrap"); let M=$("dsp-cmap"); if(!j){ M?.remove(); return; } if(!M){ M=Object.assign(document.createElement("div"),{id:"dsp-cmap",className:"dsp-cmap"}); wrap.appendChild(M);
    M.addEventListener("click",e=>{ const b=e.target.closest("button"); if(!b) return; const c=dspCallJob(); if(b.dataset.v) return dspFrame(b.dataset.v);
      if(b.dataset.r) api().dispatch_go(c.id).then(async r=>{ if(!r.ok) return toast(r.error); await poll(); toast("They're on your route, and the guide points to them"); dspCallMap(); });
      if(b.dataset.st) dspStops(c); if(b.dataset.sh) api().dispatch_share(!S.dsp.st.share).then(r=>{ S.dsp.st.share=r.share; toast(r.share?"They see you coming while you're on the way":"They no longer see where you are"); dspCallMap(); }); }); }
  const pro=j.role==="provider", t=Date.now()/1000, gap=dspGap(j), P=S.dsp.pos, sp=pro?S.live?.telemetry?.vehicle?.speed:P?.speed, s=j.spot, going=["accepted","enroute","onscene","aboard"].includes(j.status), done=j.status==="billed", T=dspStages(j).find(z=>z[0]===j.status)?.[1];
  const big=(k,v,c="")=>`<div class="${c}"><span>${k}</span><b>${v}</b></div>`, N=[];
  if(j.expires&&j.expires>t) N.push(big(pro?"Answer within":"They answer within",dspClock(j.expires-t),j.expires-t<60?"late":""));
  if(gap!=null&&j.service!=="rental"&&["accepted","enroute"].includes(j.status)) N.push(big(pro?"Distance":"They are",fmtDist(gap)+(pro?"":" away")));
  if(sp>1&&j.status==="enroute") N.push(big("Speed",`${Math.round(sp).toLocaleString()} m/s`));
  if(j.eta&&["accepted","enroute"].includes(j.status)) N.push(big(pro?"They expect you in":"Arrives in about",j.eta>t?`${dspMin(j.eta)} min`:"Any moment"));
  if(j.due&&j.status==="onscene") N.push(big(j.due<t?"Overdue by":"Due back in",dspClock(Math.abs(j.due-t)),j.due<t?"late":"")); 
  const routed=pro&&S.live?.guide?.name?.startsWith(DSP[j.service].n+":");
  const h=`<div class="dsp-mt"><div class="dsp-mt-h"><span class="dsp-ic sm">${DSP[j.service].ic}</span><div><b>${esc([s?.place||j.body,s?.place&&s?.b&&!s.place.includes(s.b)?s.b:"",j.system].filter(Boolean).join(", ")||"Position not known yet")}</b><small>${j.status==="quoted"?"Waiting on the price":esc(T||"")}${s?` · position from ${esc(agoTs(s.at))}`:pro&&!going&&!done?" · exact spot once you accept":""}</small></div></div>${N.length?`<div class="dsp-mn">${N.join("")}</div>`:""}${dspSteps(j)}</div>
    <div class="dsp-mb">${s||j.body?`<button type="button" class="btn" data-v="spot">${pro?"See them":"See me"}</button>`:""}${pro?S.live?.player?`<button type="button" class="btn" data-v="me">See me</button>`:"":P?`<button type="button" class="btn" data-v="them">See ${esc(j.with.name)}</button>`:""}${gap!=null?`<button type="button" class="btn" data-v="both">See both</button>`:""}
      ${pro&&s&&["accepted","enroute"].includes(j.status)&&!dspPickup(j)?`<button type="button" class="btn ${routed?"":"primary"}" data-r="1">${routed?"Route again":"Route to them"}</button>`:""}${pro&&going&&(j.details.to||j.details.from)?`<button type="button" class="btn ${dspPickup(j)&&["accepted","enroute"].includes(j.status)?"primary":""}" data-st="1">Add ${j.service==="taxi"?j.status!=="aboard"&&dspPickup(j)?"pickup and drop-off":"the drop-off":j.details.from?"their route":"the drop-off"}</button>`:""}
      ${pro&&going&&j.service!=="rental"?`<button type="button" class="btn ghost" data-sh="1" aria-pressed="${!!S.dsp.st?.share}">${S.dsp.st?.share?"They see you coming":"They can't see you"}</button>`:""}</div>`;
  if(S.dsp.cmK!==h||!M.firstChild){ S.dsp.cmK=h; M.innerHTML=h; } }
// A taxi passenger can ask to be picked up somewhere other than where they stand: then that place is where to fly
const dspPickup=j=>j.service==="taxi"&&!!S.locMap?.[j.details.from];
async function dspStops(j){ const d=j.details, L=(j.service==="taxi"&&j.status==="aboard"?[d.to]:[d.from,d.to]).filter(n=>n&&S.locMap?.[n]); if(!L.length) return toast("Quantum doesn't have those places on its map"); await api().add_stops(L,true); await poll(); toast(`Added ${L.join(" and ")} to your route`); }
function dspFrame(v){ const j=dspCallJob(); if(!j) return; const s=j.spot, pro=j.role==="provider", sys=s?.s||j.system; if(sys&&sys!==S.system&&S.systems?.includes(sys)) setSystem(sys,false); setFollow(false); const t=now();
  const a=dspNode(s,t), o=pro?playerNode():dspNode(S.dsp.pos?.spot,t), near=n=>n.body?flyTo({kind:"local",body:n.body,pos:n.local},Math.max(25000,S.bodyMap[n.body].radius*.08),{...TOPDOWN,key:"dspcall:"+v+n.g}):flyTo({kind:"point",pos:n.g},3e5,{key:"dspcall:"+v+n.g});
  if(v==="both"&&a&&o){ const d=d3(a.g,o.g), mid=a.g.map((x,i)=>(x+o.g[i])/2); if(d<2000) return near(a);
    if(a.body&&a.body===o.body){ const B=S.bodyMap[a.body], m=a.local.map((x,i)=>x+o.local[i]), k=Math.hypot(...m); if(k>B.radius*.2) return flyTo({kind:"local",body:a.body,pos:m.map(x=>x/k*B.radius)},Math.max(25000,d*2),{...TOPDOWN,key:"dspcall:both"}); }
    return flyTo({kind:"point",pos:mid},d*1.7,{key:"dspcall:both"}); }
  const n=v==="me"||v==="them"?o:a; if(n) return near(n); if(j.body&&S.bodyMap?.[j.body]) focusBody(j.body); }
// While the call is open: where they are, the numbers over the map, the messages
setInterval(async()=>{ if(!S.dsp.callOn||document.hidden) return; const j=dspCallJob(); if(!j) return; dspCallMap(); const n=S.dsp.tick=(S.dsp.tick||0)+1;
  if(n%5===0) dspMsgs(true);
  if(j.role==="client"&&j.status==="enroute"&&n%4===1){ const r=await api().dispatch_live(j.id).catch(()=>null), was=S.dsp.pos; if(r?.ok&&S.dsp.call===j.id){ S.dsp.pos=r.pos; if(r.pos&&!was) dspFrame("both"); } }
  else if(j.status!=="enroute") S.dsp.pos=null;
  const k=`${j.id}|${!!j.spot}`; if(S.dsp.framed!==k){ S.dsp.framed=k; dspFrame("both"); } },1000);

// ================================================================ on the map
// A small card under Layers: your open request or job, else the services with someone on duty on your server. Not there
// at all when there's nothing to offer.
function dspMap(){ const host=document.querySelector(".ov.topright"); if(!host) return; let W=$("dsp-map"); const L=dspJobs(), av=S.live?.game_off?[]:DSP_KEYS.map(k=>[k,dspAvail(k)]).filter(x=>x[1]&&!L.some(j=>j.role==="client"&&j.service===x[0]));
  const key=JSON.stringify([L.map(j=>[j.id,j.status,j.eta&&dspMin(j.eta)]),av,S.dsp.mapOpen,dspRegion()]); if(S.dsp.mapK===key) return; S.dsp.mapK=key;
  if(!L.length&&!av.length){ W?.remove(); return; }
  if(!W){ W=Object.assign(document.createElement("div"),{id:"dsp-map",className:"card dsp-map"}); host.insertBefore(W,$("dsp-mine")?.parentNode===host?$("dsp-mine"):null); W.addEventListener("click",e=>{ if(e.target.closest("[data-dspmt]")){ S.dsp.mapOpen=!S.dsp.mapOpen; dspMap(); } }); }
  W.innerHTML=`${L.map(j=>{ const T=dspStages(j); return `<button type="button" class="dsp-mj" data-dspcall="${j.id}"><span class="dsp-ic sm">${DSP[j.service].ic}</span><span><b>${esc(j.with.name)}</b><small>${j.status==="quoted"?"Price waiting":j.role==="provider"&&j.status==="requested"?"New request":T.find(x=>x[0]===j.status)?.[1]||""}${j.eta&&j.eta>Date.now()/1000?` · ${dspMin(j.eta)} min`:""}</small></span></button>`; }).join("")}
    ${av.length?`<button type="button" class="dsp-mh" data-dspmt="1" aria-expanded="${!!S.dsp.mapOpen}">Request a service <span>${av.reduce((n,x)=>n+x[1],0)} on duty</span></button>${S.dsp.mapOpen?`<div class="dsp-ml">${av.map(([k,n])=>`<button type="button" data-dspgo="form" data-dspsvc="${k}"><span class="dsp-ic sm">${DSP[k].ic}</span>${DSP[k].n}<b>${n}</b></button>`).join("")}</div>`:""}`:""}`; }
// The clients of jobs you've accepted, where they said they are; on the call screen also the provider coming to you, the
// way between the two of you and how far it is
const dspNode=(s,t)=>{ if(!s||s.s!==S.system) return null; const B=s.b&&S.bodyMap?.[s.b]; return {g:B?toGlobal(B,s.p,t):s.p,body:B?s.b:null,local:B?s.p:null}; };
function dspPin(q,col,sym){ ctx.save(); ctx.translate(q[0],q[1]); const r=20+4*Math.sin(performance.now()/350); ctx.strokeStyle=col; ctx.globalAlpha=.45; ctx.lineWidth=1.5; ctx.beginPath(); ctx.arc(0,0,r,0,7); ctx.stroke(); ctx.globalAlpha=1;
  ctx.fillStyle=col; ctx.strokeStyle="#05080f"; ctx.lineWidth=2; ctx.beginPath(); ctx.arc(0,0,10,0,7); ctx.fill(); ctx.stroke(); ctx.fillStyle="#05080f"; if(sym){ ctx.fillRect(-1.7,-6,3.4,12); ctx.fillRect(-6,-1.7,12,3.4); } else { ctx.beginPath(); ctx.arc(0,0,3.5,0,7); ctx.fill(); } ctx.restore(); }
function drawDispatch(t){ const call=S.dsp.callOn?dspCallJob():null;
  for(const j of dspJobs()){ const mine=j.role==="client"; if(mine&&j!==call) continue; const n=dspNode(j.spot,t); if(!n) continue;
    const other=mine?dspNode(S.dsp.pos?.spot,t):j===call?playerNode():null;
    if(j===call&&other&&(j.status==="enroute"||j.status==="accepted")&&!(!mine&&S.live?.guide&&S.locMap?.[S.live.guide.name]&&S.live.guide.name.startsWith(DSP[j.service].n+":"))) strokePath(legSamples(other,n,t),{color:"#7fe7ff",width:2.4,glow:"rgba(127,231,255,.16)",dash:[7,6],offset:-(performance.now()/40)%13});
    const q=proj(n.g); if(q&&visible(n.g,n.body)){ dspPin(q,"#ff6b6b",j.service==="medical"); labelBoxes.push([q[0]-20,q[1]-20,q[0]+20,q[1]+20]);
      if(!S.locMap?.[`${DSP[j.service].n}: ${j.client_name||j.with.name}`]) label(mine?"You":j.client_name||j.with.name,q[0]+26,q[1]+4,{color:"#ffb3b3",font:"700 13px 'Exo 2',sans-serif",force:true});
      S.picks.push({kind:"dispatch",id:j.id,name:"dispatch"+j.id,x:q[0],y:q[1],r:16,depth:q[2]}); }
    if(mine&&other){ const o=proj(other.g); if(o&&visible(other.g,other.body)){ dspPin(o,"#7fe7ff",false); labelBoxes.push([o[0]-20,o[1]-20,o[0]+20,o[1]+20]); label(j.with.name,o[0]+26,o[1]+4,{color:"#bfeffa",font:"700 13px 'Exo 2',sans-serif",force:true}); } } } }
function dspTip(hit){ const j=dspJobs().find(x=>x.id===hit.id); return j&&{t:j.client_name||j.with.name,s:`${DSP[j.service].n} job. Click to open it`}; }

// ---- You went down: a medic is one click away, when there's one on duty on your server
function dspDown(live){ const d=live.dispatch?.down, n=dspAvail("medical"), open=dspJobs("client").some(j=>j.service==="medical"); let C=$("dsp-down");
  const show=d&&n&&!open&&S.so?.signed&&S.dsp.downNo!==d.at&&S.tab!=="pm-services"&&!(dspMine()?.past||[]).some(j=>j.role==="client"&&j.service==="medical"&&j.status==="completed"&&j.created>=d.at);
  if(!show){ C?.remove(); return; } const key=[d.at,d.dead,d.by,n].join("|"); if(C?.dataset.k===key) return;
  if(!C){ C=Object.assign(document.createElement("div"),{id:"dsp-down",className:"dsp-down"}); C.setAttribute("role","alertdialog"); C.setAttribute("aria-label","You're down"); $("mapwrap").appendChild(C); } C.dataset.k=key;
  C.innerHTML=`<span class="dsp-ic">${DSP.medical.ic}</span><div><b>${d.dead?"You died":"You're down"}</b><span>${d.by?`${esc(d.by)} got you. `:""}${n===1?"1 medic is":`${n} medics are`} on duty${dspRegion()?` on the ${esc(dspRegion())} servers`:""}.</span></div><button class="btn primary" data-y="1">Request a medic</button><button class="btn ghost" data-n="1">Not now</button>`;
  C.querySelector("[data-y]").onclick=()=>{ C.remove(); dspGo("form","medical"); }; C.querySelector("[data-n]").onclick=()=>{ S.dsp.downNo=d.at; C.remove(); }; }
