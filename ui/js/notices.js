// Quantum UI: Notifications: the bell, the list it opens, and their switches in Settings.
// One of several classic scripts sharing one global scope; index.html loads them in order.
//
// The app keeps the list (api_notices.py) and says in every live update how many are new. A click opens what a
// notification is about.
"use strict";
S.nt=S.nt||{items:[],kinds:null,unread:0,last:null};
// The bell: only there when something's new. In Quantum's title bar, left of the window buttons; with the normal Windows
// bar it floats at the bottom right. It stays while its list is open, and goes once you've looked.
const NT_SVG='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 21h4"/></svg>';
(()=>{ const b=Object.assign(document.createElement("button"),{type:"button",id:"nt-btn",className:"nt-btn",hidden:true,innerHTML:NT_SVG+'<b id="nt-n"></b>'}); b.setAttribute("aria-haspopup","dialog"); b.setAttribute("aria-expanded","false"); b.onclick=()=>ntOpen(); document.body.appendChild(b); })();
function ntBell(){ const b=$("nt-btn"), n=S.nt.unread, wc=document.querySelector("#tbar .tb-wc"), bar=document.body.classList.contains("tb-on")&&wc;
  if(bar&&b.parentNode!==wc.parentNode) wc.before(b); else if(!bar&&b.parentNode!==document.body) document.body.appendChild(b);
  $("nt-n").textContent=n>99?"99+":n||""; b.title=n?`${plural(n,"new notification")}`:"Notifications"; b.setAttribute("aria-label",b.title); const was=!b.hidden; b.hidden=!n&&!$("nt-pop");
  // Windows' web view could leave a faint line of the bell behind on the bar: the whole bar is drawn again when it goes
  if(was&&b.hidden&&bar){ const t=$("tbar"); t.classList.add("tb-redraw"); requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(()=>t.classList.remove("tb-redraw"),60))); } }
function ntSync(n){ const k=`${n.unread}|${n.last}|${n.len}`; if(S.nt.k!==k){ S.nt.k=k; S.nt.unread=n.unread; if($("nt-pop")) ntLoad(true); } ntBell(); }
async function ntLoad(seen){ let r; try{ r=await api().notices_get(); }catch(_){ return; } if(!r?.ok) return; S.nt.items=r.items; S.nt.kinds=r.kinds; ntPaint(); if(seen&&$("nt-pop")){ S.nt.unread=0; api().notices_seen().catch(()=>{}); } }
function ntPaint(){ const el=$("nt-list"); if(!el) return; const L=S.nt.items;
  el.innerHTML=L.length?L.map(x=>`<button type="button" class="nt-r${x.new?" new":""}" data-nt="${x.id}"><i aria-hidden="true"></i><span><b>${esc(x.text)}${x.n>1?` (${x.n})`:""}</b><small>${esc(agoTs(x.at))}</small></span></button>`).join(""):`<div class="nt-none">Nothing yet. Price alerts, messages, trades, refinery orders and more are kept here.</div>`;
  $("nt-clear").hidden=!L.length; }
function ntGo(g){ if(!g) return; const tab=t=>document.querySelector(`.tab[data-tab="${t}"]`)?.click();
  if(g.dsp) return g.dsp==="call"?dspCallOpen(g.job):dspGo(g.dsp); if(g.chat) return soOpen(g.chat); if(g.listing) return maOpenListing(g.listing);
  if(g.filter){ S.pm.filter=g.filter; S.pm.view="mine"; } if(g.tab) tab(g.tab); }
function ntClose(){ $("nt-pop")?.remove(); $("nt-btn").setAttribute("aria-expanded","false"); ntBell(); }
function ntOpen(){ if($("nt-pop")) return ntClose(); const b=$("nt-btn"), d=Object.assign(document.createElement("div"),{id:"nt-pop",className:"nt-pop"});
  d.setAttribute("role","dialog"); d.setAttribute("aria-label","Notifications"); b.setAttribute("aria-expanded","true");
  d.innerHTML=`<div class="nt-h"><b>Notifications</b><button type="button" class="btn small ghost" id="nt-clear" hidden>Clear</button><button type="button" class="btn small ghost" id="nt-opts">Settings</button></div><div class="nt-l" id="nt-list">${qLoader("Loading…")}</div>`;
  document.body.appendChild(d); ntBell(); const bar=document.body.classList.contains("tb-on"), r=b.getBoundingClientRect();
  d.style.right=Math.max(12,innerWidth-r.right)+"px"; if(bar) d.style.top=r.bottom+8+"px"; else d.style.bottom=innerHeight-r.top+8+"px"; d.style.maxHeight=Math.min(560,innerHeight-120)+"px";
  d.addEventListener("click",async e=>{ const t=e.target.closest("[data-nt]"); if(t){ const x=S.nt.items.find(i=>i.id===+t.dataset.nt); ntClose(); return ntGo(x?.go); }
    if(e.target.id==="nt-clear"){ await api().notices_clear().catch(()=>{}); return ntLoad(); }
    if(e.target.id==="nt-opts"){ ntClose(); select({kind:"settings"}); setTimeout(()=>$("nt-set")?.scrollIntoView({block:"center"}),150); } });
  ntLoad(true); }
function ntChatRead(id){ if(S.nt.unread) api().notices_clear("chat:"+id).catch(()=>{}); }
document.addEventListener("mousedown",e=>{ if($("nt-pop")&&!e.target.closest("#nt-pop,#nt-btn")) ntClose(); });
document.addEventListener("keydown",e=>{ if(e.key==="Escape"&&$("nt-pop")){ ntClose(); } });
// Settings > Notifications: which kinds Windows shows
function ntSettingsHtml(){ if(!S.nt.kinds){ api().notices_get().then(r=>{ if(!r?.ok) return; S.nt.kinds=r.kinds; const el=$("nt-set"); if(el) el.innerHTML=ntSettingsHtml(); }).catch(()=>{}); return `<div class="muted" style="font-size:12px">Loading…</div>`; }
  return `<div class="muted" style="font-size:12px;margin-bottom:8px">Show these as Windows notifications, so you see them in game</div>${S.nt.kinds.map(k=>`<label class="row" style="gap:8px;cursor:pointer;margin-top:4px"><input type="checkbox" data-ntkind="${k.key}" ${k.on?"checked":""}> ${esc(k.label)}</label>`).join("")}
    <div class="muted" style="font-size:12px;margin-top:8px">A bell shows at the top right of Quantum when there's something new, on or off. If nothing shows in game, check that Windows' Do not disturb is off.</div>
    <button class="btn small" type="button" data-ntshow="1" style="margin-top:10px">Show recent notifications</button>`; }
document.addEventListener("click",e=>{ if(e.target.closest("[data-ntshow]")) ntOpen(); });
document.addEventListener("change",async e=>{ const c=e.target.closest?.("[data-ntkind]"); if(!c) return; const r=await api().notices_set(c.dataset.ntkind,c.checked).catch(()=>null); if(!r?.ok){ c.checked=!c.checked; return toast("Couldn't save that"); }
  const k=S.nt.kinds?.find(x=>x.key===c.dataset.ntkind); if(k) k.on=c.checked; toast("Saved"); });

// The app is told who you've muted, so they stay quiet in Windows too
setTimeout(()=>{ try{ api().notices_muted(JSON.parse(localStorage.getItem("q-so-mute")||"[]")).catch(()=>{}); }catch(_){} },4000);
