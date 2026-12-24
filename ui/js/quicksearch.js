// Quantum UI: Search everything (Ctrl+K, or Search on the left): any page, place, ship, part, item or commodity.
// One of several classic scripts sharing one global scope; index.html loads them in order.
//
// Pages come from the tabs themselves and places from the map, so both are there at once. Items come from the lists the
// org bank's item picker uses (obkCatalog), fetched the first time and kept. Nothing is asked of the server.
"use strict";
const QS={on:0,items:[],cat:null,loading:false};
const QS_MAX=40, QS_SVG='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/></svg>';
const QS_KIND={commodity:"Commodity",component:"Ship component",vehicle:"Ship",weapons:"Weapon",attachments:"Attachment",armor:"Armor",gadgets:"Gadget",clothing:"Clothing",consumables:"Consumable",utility:"Key"};
const qsText=el=>[...el.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join(" ").trim();
function qsPages(){ const group={}; for(const b of document.querySelectorAll("#rail .rail-btn[data-group]")) group[b.dataset.group]=qsText(b);
  const L=[...document.querySelectorAll(".tab[data-tab]")].filter(t=>!t.hidden).map(t=>({type:"page",name:qsText(t),sub:group[t.dataset.group]||"",key:`${t.dataset.tab}|${t.dataset.ckind||""}`,more:(t.title||"").toLowerCase(),el:t})).filter(x=>x.name);
  if($("nt-btn")) L.push({type:"page",name:"Notifications",sub:"",key:"notices|",more:"alerts bell",el:$("nt-btn")});
  if($("rail-settings")) L.push({type:"page",name:"Settings",sub:"",key:"settings|",more:"options preferences keys overlay",el:$("rail-settings")});
  return L; }
const qsPlaces=()=>Object.values(S.locMap||{}).map(l=>({type:"place",name:l.name,sub:`${TYPES[l.type]?.one||"Place"}${locWhere(l)}`,key:l.name}));
// 0 = not a match; higher is better: the whole name, then its start, then a word's start, then anywhere
function qsScore(x,q,words){ const n=itemNm(x.name).toLowerCase(), all=`${n} ${String(x.sub||"").toLowerCase()} ${x.more||""}`;
  if(!words.every(w=>all.includes(w))) return 0;
  let s=n===q?100:n.startsWith(q)?80:words.every(w=>(" "+n.replace(/[^a-z0-9]+/g," ")).includes(" "+w))?60:words.every(w=>n.includes(w))?40:10;
  if(x.type==="page") s+=s>10?12:0; else if(x.type==="place") s+=3; return s-Math.min(9,n.length/12); }
function qsFind(q){ q=q.trim().toLowerCase(); const words=q.split(/\s+/).filter(Boolean), pages=qsPages();
  if(!words.length){ const all=[...pages,...qsPlaces(),...(QS.cat||[])], last=qsLast().map(k=>all.find(x=>x.type+":"+x.key===k)).filter(Boolean); return last.length?last:pages.slice(0,12); }
  return [...pages,...qsPlaces(),...(QS.cat||[])].map(x=>[qsScore(x,q,words),x]).filter(x=>x[0]>0).sort((a,b)=>b[0]-a[0]||a[1].name.localeCompare(b[1].name)).slice(0,QS_MAX).map(x=>x[1]); }
function qsLast(){ try{ const L=JSON.parse(localStorage.getItem("q-qs-last")||"[]"); return Array.isArray(L)?L:[]; }catch(_){ return []; } }
function qsKeep(x){ try{ const k=x.type+":"+x.key; localStorage.setItem("q-qs-last",JSON.stringify([k,...qsLast().filter(y=>y!==k)].slice(0,8))); }catch(_){} }
async function qsCatalog(){ if(QS.cat||QS.loading) return; QS.loading=true; let L=[]; try{ L=await ivCat(); }catch(_){}
  QS.cat=L.map(c=>({type:"item",name:c.name,sub:c.sub||QS_KIND[c.kind]||"",kind:c.kind,key:`${c.kind}|${c.ref||c.name}`}));
  if(!QS.cat.length) QS.cat=null; QS.loading=false; qsList(); }
function qsClose(){ $("qs")?.remove(); QS.back?.focus?.(); QS.back=null; }
function qsOpen(){ if($("qs")) return $("qs-q").select(); QS.back=document.activeElement; QS.on=0;
  const d=Object.assign(document.createElement("div"),{className:"pf-modal qs",id:"qs"});
  d.innerHTML=`<div class="qs-box" role="dialog" aria-modal="true" aria-label="Search everything"><label class="qs-in">${QS_SVG}<input id="qs-q" type="text" role="combobox" aria-expanded="true" aria-controls="qs-list" aria-label="Search everything" placeholder="Search places, ships, items, commodities and pages" autocomplete="off" spellcheck="false"><kbd>Esc</kbd></label>
    <div class="qs-list" id="qs-list" role="listbox"></div><div class="qs-foot" id="qs-foot"></div></div>`;
  document.body.appendChild(d); const q=$("qs-q");
  d.addEventListener("mousedown",e=>{ if(e.target===d) qsClose(); });
  q.addEventListener("input",()=>{ QS.on=0; qsList(); });
  d.addEventListener("keydown",e=>{ e.stopPropagation(); if(e.key==="Escape"){ e.preventDefault(); return qsClose(); }
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){ e.preventDefault(); return qsClose(); }
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){ e.preventDefault(); const n=QS.items.length; if(n){ QS.on=(QS.on+(e.key==="ArrowDown"?1:n-1))%n; qsMark(); } }
    else if(e.key==="Enter"){ e.preventDefault(); qsPick(QS.items[QS.on]); } else if(e.key==="Tab") e.preventDefault(); });
  $("qs-list").addEventListener("click",e=>{ const b=e.target.closest("[data-qs]"); if(b) qsPick(QS.items[+b.dataset.qs]); });
  qsList(); q.focus(); qsCatalog(); }
function qsMark(){ const L=$("qs-list"); if(!L) return; for(const b of L.querySelectorAll("[data-qs]")){ const on=+b.dataset.qs===QS.on; b.classList.toggle("on",on); b.setAttribute("aria-selected",on); if(on){ b.scrollIntoView({block:"nearest"}); $("qs-q").setAttribute("aria-activedescendant",b.id); } } }
function qsList(){ const L=$("qs-list"); if(!L) return; const q=$("qs-q").value, typed=!!q.trim(); QS.items=qsFind(q); QS.on=Math.min(QS.on,Math.max(0,QS.items.length-1));
  const tag=x=>x.type==="page"?"Page":x.type==="place"?"Place":QS_KIND[x.kind]||"Item";
  L.innerHTML=QS.items.map((x,i)=>`<button type="button" role="option" class="qs-r" id="qs-o${i}" data-qs="${i}" tabindex="-1"><span class="n"><b>${esc(itemNm(x.name))}</b>${x.sub?`<small>${esc(x.sub)}</small>`:""}</span><span class="t">${esc(tag(x))}</span></button>`).join("")
    ||`<div class="qs-none">${QS.loading?"Still loading ships and items…":"Nothing matches that."}</div>`;
  $("qs-foot").textContent=QS.loading?"Loading ships and items…":typed?"Up and Down to choose. Enter to open.":qsLast().length?"What you opened last. Type to search everything.":"Type to search everything.";
  qsMark(); }
function qsPick(x){ if(!x) return; qsKeep(x); QS.back=null; qsClose();
  if(x.type==="page") return x.el.click();
  if(x.type==="place"){ document.querySelector('.tab[data-tab="route"]')?.click(); return setTimeout(()=>{ select({kind:"loc",name:x.name}); focusLoc(x.name,true); },60); }
  ivOpenThing(x.name); }
document.addEventListener("keydown",e=>{ if((e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&e.key.toLowerCase()==="k"){ e.preventDefault(); qsOpen(); } },true);
if($("rail-search")) $("rail-search").onclick=()=>qsOpen();

