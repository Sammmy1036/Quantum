// Quantum UI: Services, the provider's side (dispatch.js has the rest): the header placard (on duty, earnings, checklist,
// ratings), the window it opens, cards that fit the window, and the on duty switches on the map or in the player stats.

// ---- the header placard
function dspKitHtml(m,D){ const L=m.desks.map(d=>d.service); if(!L.length) return ""; const K=S.dsp.kit=S.dsp.kit||{}, at=L.includes(S.dsp.kitAt)?S.dsp.kitAt:D.want.find(k=>L.includes(k))||L[0], T=DSP_KIT[at], n=T.filter((t,i)=>K[at+i]).length;
  return `<div class="dsp-hb dsp-kit"><div class="dsp-hbh"><span class="k">Before you head out</span><span class="muted">${n} of ${T.length}</span></div>
    ${L.length>1?`<div class="dsp-kt" role="group" aria-label="Checklist for">${L.map(k=>`<button type="button" data-dspkt="${k}" aria-pressed="${k===at}" title="${DSP[k].n}" aria-label="${DSP[k].n}"><span class="dsp-ic sm">${DSP[k].ic}</span></button>`).join("")}</div>`:""}
    <div class="dsp-kk">${T.map((t,i)=>`<label class="pm-chk"><input type="checkbox" data-dspkit="${at+i}" ${K[at+i]?"checked":""}><span>${t}</span></label>`).join("")}</div></div>`; }
const DSP_ATS=[["map","On the map"],["bar","With player stats"],["off","Hidden"]];
function dspHero(m,D){ const s=m.stats, main=(S.fleet||[]).find(f=>f.main)||(S.fleet||[])[0], want=D.want.map(k=>m.desks.find(d=>d.service===k)).filter(Boolean), pic=dspDeskPic(want[0])||dspDeskPic(m.desks[0])||main?.photo||dspShipPic(main?.full), me=S.so?.st?.me||{}, on=D.on.length>0, ready=m.desks.length>0, st=s.stars||[], sn=st.reduce((a,b)=>a+b,0), more=ready||s.jobs||sn, at=dspAt();
  const stat=(v,t,k)=>`<button type="button" data-dsphist="${k}"><b>${v}</b><span>${t}</span></button>`;
  return `<section class="dsp-hero ${on?"on":""}">${dspImg(pic)}<div class="dsp-hg ${more?"":"one"}">
      <div class="dsp-hl">${soAv({name:me.name||"",avatar:typeof pfPhoto==="function"?pfPhoto():null},true)}<div><h2>${on?"You're on duty":D.want.length?"Almost there":ready?"You're off duty":"Offer your services"}</h2>
        <p>${on?`Players on the ${esc(D.region||"")} servers can find you${D.since?`. On for <b data-dspsince="${D.since}">${dspClock(Date.now()/1000-D.since)}</b>`:""}`:D.want.length?esc(D.why||"Starting"):ready?"Go on duty and players on your server can ask for you.":"Offer a service below, then go on duty whenever you play."}</p>
        ${ready?`<div class="dsp-hd"><button class="btn ${D.want.length?"":"primary"} dsp-big" data-dspduty="${D.want.length?"off":"all"}">${D.want.length?"Go off duty":"Go on duty"}</button>${m.desks.length>1?`<div class="fchips">${m.desks.map(d=>`<button type="button" class="fchip" data-dspduty="${d.service}" aria-pressed="${D.want.includes(d.service)}">${DSP[d.service].n}</button>`).join("")}</div>`:""}</div>`:""}</div></div>
      ${more?`${dspChart(s)}${dspKitHtml(m,D)}
      <button type="button" class="dsp-hb dsp-rv" data-dsphist="reviews"><span class="dsp-hbh"><span class="k">What players say about you</span>${sn?`<span class="muted">Read them</span>`:""}</span>${sn?`<span class="dsp-rs"><span class="dsp-rb"><b>${m.rating.stars}</b><span class="pm-star">${"★".repeat(Math.round(m.rating.stars))}</span><small>${plural(m.rating.count,"rating")}</small></span><span class="dsp-rl">${st.map((n,i)=>`<span><span>${5-i} ★</span><i><u style="width:${n/sn*100}%"></u></i><span>${n}</span></span>`).join("")}</span></span>`:`<span class="muted dsp-small">Your first ratings show here after a job.</span>`}</button>`:""}</div>
    ${more?`<div class="dsp-hs">${stat(s.jobs.toLocaleString(),"Jobs done","jobs")}${stat(pmA(s.earned),"Earned","earned")}${s.free_jobs?stat(s.free_jobs.toLocaleString(),"Helped for free","jobs"):""}<div><b>${s.answers_s!=null?dspDur(s.answers_s):"–"}</b><span>To answer</span></div>
      ${ready?`<span class="spacer"></span><div class="dsp-at"><span id="dsp-at-l">On duty switches</span><div class="fchips" role="group" aria-labelledby="dsp-at-l">${DSP_ATS.map(([k,t])=>`<button type="button" class="fchip" data-dspat="${k}" aria-pressed="${k===at}">${t}</button>`).join("")}</div></div>`:""}</div>`:""}</section>`; }

// ---- reviews, earnings and jobs, in a window of their own
function dspHistHtml(){ const H=S.dsp.hist, m=dspMine(), s=m.stats, R=m.reviews.filter(r=>r.side!=="client"), st=s.stars||[], past=(m.past||[]).filter(j=>j.role==="provider"); let h="";
  if(H.tab==="reviews"){ const L=R.filter(r=>!H.star||r.stars===H.star);
    h=`${st.some(Boolean)?`<div class="fchips" role="group" aria-label="Stars"><button type="button" class="fchip" data-hstar="0" aria-pressed="${!H.star}">All</button>${st.map((n,i)=>n?`<button type="button" class="fchip" data-hstar="${5-i}" aria-pressed="${H.star===5-i}">${5-i} ★ <small>${n}</small></button>`:"").join("")}</div>`:""}
      <div class="dsp-hls">${L.map(r=>`<div class="pm-rev"><div class="dsp-rvh">${soAv(r.by)}<b>${esc(r.by.name)}</b><span class="pm-star" aria-label="${plural(r.stars,"star")}">${"★".repeat(r.stars)}</span><span class="muted">${DSP[r.service]?.n||""} · ${esc(agoTs(r.at))}</span></div>${r.note?`<p>“${esc(r.note)}”</p>`:""}</div>`).join("")||`<div class="so-empty">${st.some(Boolean)?"None of your latest reviews has this many stars.":"No ratings yet. They show here after a job."}</div>`}</div>`; }
  else if(H.tab==="earned"){ const D={}; for(const j of s.daily||[]){ const k=new Date(j.at*1000).toDateString(); (D[k]=D[k]||{at:j.at,n:0,a:0}).n++; D[k].a+=j.total; } const L=Object.values(D).sort((a,b)=>b.at-a.at), row=(t,n,a)=>`<div class="dsp-hr"><span>${t}</span><small>${plural(n,"job")}</small><b>${a?pmA(a):"Free"}</b></div>`;
    h=`<div class="dsp-tt first"><span>All time</span><b>${pmA(s.earned)}</b></div>${s.by.length?`<div class="k">By service</div>${s.by.map(x=>row(DSP[x.service]?.n||x.service,x.jobs,x.earned)).join("")}`:""}<div class="k">Last 14 days</div>${L.map(x=>row(new Date(x.at*1000).toLocaleDateString([], {weekday:"long",day:"numeric",month:"long"}),x.n,x.a)).join("")||`<div class="so-empty">No finished jobs in the last 14 days.</div>`}`; }
  else h=past.map(j=>`<button type="button" class="dsp-hr" data-hjob="${j.id}"><span class="dsp-ic sm">${DSP[j.service].ic}</span><span>${DSP[j.service].n} for ${esc(j.with.name)}</span><small>${esc(dspEnded(j))} · ${esc(agoTs(j.ended))}</small><b>${j.status==="completed"?j.total?pmA(j.total):"Free":""}</b></button>`).join("")||`<div class="so-empty">Your finished jobs show here.</div>`;
  return `<div class="pf-box dsp-hist" role="dialog" aria-modal="true" aria-labelledby="dsp-ht"><div class="pf-head"><b id="dsp-ht">Your work as a provider</b><button type="button" class="btn small ghost" data-hx="1" aria-label="Close">✕</button></div>
    <div class="fchips" role="group" aria-label="Show">${[["reviews","Reviews"],["earned","Earnings"],["jobs","Jobs"]].map(([k,t])=>`<button type="button" class="fchip" data-htab="${k}" aria-pressed="${H.tab===k}">${t}</button>`).join("")}</div>${h}</div>`; }
function dspHistClose(){ const d=$("dsp-histm"); if(!d) return; d.remove(); document.querySelector(`[data-dsphist="${S.dsp.hist.from}"]`)?.focus({preventScroll:true}); }
function dspHistOpen(tab){ S.dsp.hist={tab,star:0,from:tab}; const d=Object.assign(document.createElement("div"),{id:"dsp-histm",className:"pf-modal"}); document.body.appendChild(d); const draw=sel=>{ d.innerHTML=dspHistHtml(); d.querySelector(sel||`[data-htab="${S.dsp.hist.tab}"]`)?.focus(); }; draw();
  d.addEventListener("click",e=>{ const t=e.target.closest("button"); if(e.target===d||t?.dataset.hx) return dspHistClose(); if(!t) return;
    if(t.dataset.htab){ S.dsp.hist.tab=t.dataset.htab; draw(); } else if(t.dataset.hstar){ S.dsp.hist.star=+t.dataset.hstar; draw(`[data-hstar="${t.dataset.hstar}"]`); }
    else if(t.dataset.hjob){ dspHistClose(); S.dsp.rc=+t.dataset.hjob; pmRender(); $("pm-panel").querySelector(`[data-dsprc="${t.dataset.hjob}"]`)?.scrollIntoView({block:"start"}); } }); }
document.addEventListener("keydown",e=>{ if(e.key==="Escape"&&$("dsp-histm")){ e.stopPropagation(); dspHistClose(); } },true);

// ---- the six service cards share the height that's left, so they all show at once. In a low window the photo becomes the
// card's background; below that they keep a readable size and the page scrolls
function dspFit(){ const P=$("pm-panel"), G=P?.querySelector(".dsp-sv"); if(!G||!P.clientHeight) return; G.style.gridTemplateColumns=""; const cs=getComputedStyle(G); let cols=cs.gridTemplateColumns.split(" ").length; const gap=parseFloat(cs.rowGap)||0, more=G.nextElementSibling?.classList.contains("dsp-more")?G.nextElementSibling.offsetHeight+16:0;
  const n=G.children.length, top=G.getBoundingClientRect().top-P.getBoundingClientRect().top+P.scrollTop, room=P.clientHeight-top-more-parseFloat(getComputedStyle(P).paddingBottom), fit=c=>{ const r=Math.ceil(n/c); return Math.floor((room-gap*(r-1))/r); };
  if(fit(cols)<160&&cols<n&&G.clientWidth>=1080){ cols=n; G.style.gridTemplateColumns=`repeat(${n},minmax(0,1fr))`; }          // too low for two rows: one row of six
  const row=Math.min(640,Math.max(cols===n?196:160,fit(cols)));
  G.style.gridAutoRows=row+"px"; G.classList.toggle("tight",row<330); }
new ResizeObserver(()=>{ if(S.tab==="pm-services") dspFit(); }).observe($("pm-panel"));

// ---- the on duty switches: a card on the map you can drag anywhere, or part of the player stats, or hidden.
// "With player stats" is the item "My services" of the stats bar (telemetry.js), so it's in that bar's own settings too
const dspLS=(k,v)=>{ try{ if(v===undefined) return localStorage.getItem(k); localStorage.setItem(k,v); }catch(_){} return null; };
const dspHave=()=>{ const st=S.dsp.st, L=st?.signed_in&&st.mine?.desks||[]; return DSP_KEYS.filter(k=>L.some(d=>d.service===k)); };
const dspAt=()=>tlOn("svc")?"bar":dspLS("q-dsp-mine")==="0"?"off":"map";
function dspSetAt(v){ const was=dspAt(); if(v===was) return; if(v==="off") dspLS("q-dsp-mine-was",was); dspLS("q-dsp-mine",v==="off"?"0":"1");
  if((v==="bar")!==(was==="bar")){ const it=tlItems(), off={...it.off}; if(v==="bar") delete off.svc; else off.svc=true; tlItemsSave({order:[...it.order],off}); } else tlRender();
  dspDutyMap(); buildLayers(); if(S.tab==="pm-services"&&S.dsp.view==="desk"&&!S.dsp.edit) pmRender(); }
const dspShowAgain=()=>dspSetAt(dspLS("q-dsp-mine-was")==="bar"?"bar":"map");
const dspDutyTxt=D=>D.on.length?"On duty":D.want.length?"Waiting":"Off duty";
// in the stats bar (or its card): one button per service
function dspBarHtml(small,card){ const L=dspHave(), D=S.dsp.st?.duty||{want:[],on:[]}; if(!L.length) return ""; const names=!small&&(card||L.length<3);
  return `<div class="tl-dk-g tl-svc ${card?"incard":""}" data-it="svc"${D.want.length&&!D.on.length&&D.why?` title="${esc(D.why)}"`:""}>${small?"":`<span class="tl-svc-t ${D.on.length?"on":D.want.length?"wait":""}">${dspDutyTxt(D)}</span>`}<div class="tl-svc-l">${L.map(k=>{ const on=D.want.includes(k); return `<button type="button" data-dspbar="${k}" aria-pressed="${on}" title="${DSP[k].n}. Click to go ${on?"off":"on"} duty" aria-label="On duty for ${DSP[k].n}">${DSP[k].ic}${names?`<span>${DSP[k].n}</span>`:""}</button>`; }).join("")}<button type="button" class="un" data-dspunpin="1" title="Put it back on the map" aria-label="Put it back on the map">${DSP_PIN}</button></div></div>`; }
const DSP_PIN='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6l-1 6 4 4v2H6v-2l4-4z"/><path d="M12 15v6"/></svg>';
document.addEventListener("click",e=>{ const b=e.target.closest("[data-dspbar]"); if(b){ b.disabled=true; dspDuty(b.dataset.dspbar); return; } if(e.target.closest("[data-dspunpin]")){ dspSetAt("map"); toast("My services is back on the map"); return; }
  const a=e.target.closest("[data-dspat]"); if(a){ dspSetAt(a.dataset.dspat); return toast({map:"It's on the map on Home. Drag it anywhere by its title",bar:"It's with your player stats now",off:"Hidden. Bring it back here or under Layers on the map"}[a.dataset.dspat]); }
  const h=e.target.closest("[data-dsphist]"); if(h&&dspMine()) dspHistOpen(h.dataset.dsphist); });
function dspDutyMap(){ if(S.mvDrag) return; clearTimeout(S.dsp.foldT); const home=document.querySelector(".ov.topright"); if(!home) return; let W=$("dsp-mine"); const D=S.dsp.st?.duty||{want:[],on:[]}, have=dspHave(), shut=S.dsp.mineShut??(S.dsp.mineShut=dspLS("q-dsp-mine-shut")==="1"), at=dspAt();
  // pinned to player stats that aren't showing (they float on the map and the game isn't running): it stays on the map meanwhile
  if(!have.length||at==="off"||(at==="bar"&&S.tl.svcIn)){ W?.remove(); S.dsp.dutyK=null; return; }
  const place=()=>{ const host=mvAll().services?$("mapwrap"):home; if(W.parentNode!==host) host.appendChild(W); mvPlace(W,"services"); };
  const key=JSON.stringify([have,D.want,D.on,D.why,D.region,shut,at]); if(W&&S.dsp.dutyK===key) return; S.dsp.dutyK=key;
  if(!W){ W=Object.assign(document.createElement("div"),{id:"dsp-mine",className:"card dsp-map dsp-mine"}); W.dataset.mv="services"; mvWire(W,".dsp-mh",place);
    W.addEventListener("click",e=>{ if(W.dataset.mvMoved) return; if(e.target.closest("[data-dspmx]")){ dspSetAt("off"); toast("Hidden. Turn on My services under Layers to bring it back"); }
      else if(e.target.closest("[data-dsppin]")){ dspSetAt("bar"); toast("It's with your player stats now"); }
      else if(e.target.closest("[data-dspms]")){ S.dsp.mineShut=!S.dsp.mineShut; dspLS("q-dsp-mine-shut",S.dsp.mineShut?"1":"0"); clearTimeout(S.dsp.foldT); S.dsp.foldT=setTimeout(dspDutyMap,240); } });
    W.addEventListener("dblclick",e=>{ if(e.target.closest("[data-dspms]")) clearTimeout(S.dsp.foldT); });      // the two clicks fold and unfold: nothing to redraw
    W.addEventListener("change",async e=>{ const k=e.target.dataset?.dspsw; if(!k) return; e.target.disabled=true; await dspDuty(k); S.dsp.dutyK=null; dspDutyMap(); W.querySelector(`[data-dspsw="${k}"]`)?.focus({preventScroll:true}); }); }
  W.innerHTML=`<div class="dsp-mmh"><button type="button" class="dsp-mh" data-dspms="1" aria-expanded="${!shut}" title="Click to fold · drag to move · double-click to put back">My services <span class="${D.on.length?"on":""}">${dspDutyTxt(D)}</span></button>${at==="bar"?"":`<button type="button" class="dsp-mx" data-dsppin="1" aria-label="Show with player stats" title="Show it with your player stats">${DSP_PIN}</button>`}<button type="button" class="dsp-mx" data-dspmx="1" aria-label="Hide my services" title="Hide. Layers brings it back">×</button></div>
    ${shut?"":`${have.map(k=>`<label class="switch dsp-sw"><span class="dsp-ic sm">${DSP[k].ic}</span><em>${DSP[k].n}</em><input type="checkbox" role="switch" data-dspsw="${k}" aria-label="On duty for ${DSP[k].n}" ${D.want.includes(k)?"checked":""}><span class="dsp-st"></span></label>`).join("")}${D.want.length&&!D.on.length?`<div class="dsp-mw">${esc(D.why||"Starting")}</div>`:""}`}`; place(); }
