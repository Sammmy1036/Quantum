// Quantum UI: Orgs.
// One of several classic scripts sharing one global scope; index.html loads them in order.
"use strict";
// =================================================================== Org: player organisations (server: orgs.py)
S.og={mine:null,cur:null,view:null,tab:"overview",data:null,browse:null,q:"",form:null,month:null,ev:null,evForm:null,rankEdit:null,inviteQ:"",inviteRes:null,arm:null,todo:0};
const OG_PERM={members:"Members: invite, accept, rank and remove members below them",events:"Events: add, change and delete events",ranks:"Ranks: add, edit and reorder ranks below them",org:"Org: change the name, tag, logo, slogan and description"};
async function ogCall(path,body){ let r; try{ r=await api().org(path,body===undefined?null:body); }catch(e){ r={ok:false,error:"Couldn't reach Quantum"}; } return r; }
// An org's About page: the server keeps only a safe subset of HTML (server richtext.py); it's cleaned again here
// before it's drawn, the same way, so nothing but formatting, links and pictures ever reaches the page.
const RICH_TAGS=new Set("b strong i em u s strike del br p div span h1 h2 h3 h4 ul ol li blockquote hr a img center small sub sup code pre table thead tbody tr td th".split(" "));
const RICH_DROP=new Set("script style iframe object embed noscript template svg math textarea select button form head title link meta base".split(" "));
const RICH_IMG_HOSTS=["i.imgur.com","imgur.com","cdn.discordapp.com","media.discordapp.net","robertsspaceindustries.com","media.robertsspaceindustries.com","starcitizen.tools","media.starcitizen.tools","quantumsc.org"];
function richUrl(u,img,verified){ u=String(u||"").trim().replace(/^http:\/\//i,"https://"); if(!/^https:\/\/[A-Za-z0-9.\-]+(:\d+)?([\/?#][^\s"'<>`]*)?$/.test(u)) return null;
  if(img&&!verified){ const h=u.match(/^https:\/\/([^\/:?#]+)/)[1].toLowerCase(); if(!RICH_IMG_HOSTS.some(x=>h===x||h.endsWith("."+x))) return null; } return u; }
function richStyle(v){ return String(v||"").split(";").map(x=>{ const i=x.indexOf(":"); if(i<0) return null; const k=x.slice(0,i).trim().toLowerCase(), val=x.slice(i+1).trim();
    if(!["color","background-color","text-align","font-weight","font-style","text-decoration","font-size"].includes(k)||!val||val.length>40||/url\s*\(|expression|javascript|@import|\\|\/\*|[<>{}]/i.test(val)) return null; return `${k}: ${val}`; }).filter(Boolean).join("; "); }
function richSafe(html,verified,raw){ if(!html) return ""; const doc=new DOMParser().parseFromString(`<div>${html}</div>`,"text/html"), out=document.createElement("div");
  const BLOCK=/^(H[1-4]|P|DIV|UL|OL|LI|BLOCKQUOTE|TABLE|PRE|CENTER|HR)$/;
  const walk=(src,dst,inPre)=>{ for(const n of [...src.childNodes]){
      if(n.nodeType===3){ let t=n.nodeValue;
        // what you typed: a line break is a line break (as the server stores it), except the layout between tags
        if(raw&&!inPre&&t.trim()){ if(BLOCK.test(dst.lastChild?.nodeName||"")) t=t.replace(/^\r?\n/,"");
          t.split(/\r?\n/).forEach((part,i)=>{ if(i) dst.appendChild(document.createElement("br")); if(part) dst.appendChild(document.createTextNode(part)); }); continue; }
        dst.appendChild(document.createTextNode(t)); continue; }
      if(n.nodeType!==1) continue; const t=n.tagName.toLowerCase();
      if(RICH_DROP.has(t)) continue;
      if(!RICH_TAGS.has(t)){ walk(n,dst); continue; }
      let el;
      if(t==="a"){ const u=richUrl(n.getAttribute("href"),false,verified); if(!u||!verified){ el=document.createElement("span"); } else { el=document.createElement("a"); el.dataset.ogurl=u; el.title=u; } }
      else if(t==="img"){ const u=richUrl(n.getAttribute("src"),true,verified); if(!u) continue; el=document.createElement("img"); el.src=u; el.loading="lazy"; el.referrerPolicy="no-referrer"; el.alt=(n.getAttribute("alt")||"").slice(0,200);
        for(const k of ["width","height"]){ const v=n.getAttribute(k); if(/^\d{1,4}$/.test(v||"")) el.setAttribute(k,v); } }
      else el=document.createElement(t);
      const al=(n.getAttribute("align")||"").toLowerCase(); if(["left","right","center","justify"].includes(al)) el.setAttribute("align",al);
      const st=richStyle(n.getAttribute("style")); if(st) el.setAttribute("style",st);
      for(const k of ["colspan","rowspan","start"]){ const v=n.getAttribute(k); if(/^\d{1,3}$/.test(v||"")) el.setAttribute(k,v); }
      if(t!=="img") walk(n,el,inPre||t==="pre"); dst.appendChild(el); } };
  walk(doc.body.firstChild||doc.body,out,false); return out.innerHTML; }
function ogAboutHtml(o){ return o.about_html?`<div class="og-desc og-rich">${richSafe(o.about_html,o.verified)}</div>`
  :`<div class="og-desc">${o.description?ogLinks(o.description,o.verified):"No description yet."}</div>`; }
// Links in a verified org's description open in the browser (only verified orgs, so nobody can pose as a real org with a bad link)
function ogLinks(text,verified){ const t=esc(text||""); if(!verified) return t;
  return t.replace(/(?<![@\w.\/-])((?:https?:\/\/|www\.)[^\s<]+|(?:discord\.gg|discord\.com\/invite)\/[A-Za-z0-9-]+|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|org|net|gg|io|co|us|uk|de|eu|tv|app|dev|space|xyz|info|me)(?:\/[^\s<]*)?)/gi,
    m=>{ const clean=m.replace(/[.,;:!?)\]]+$/,""), rest=m.slice(clean.length), url=/^https?:\/\//i.test(clean)?clean.replace(/^http:/i,"https:"):"https://"+clean;
      return `<a class="og-link" data-ogurl="${url}" title="${url}">${clean}</a>${rest}`; }); }
const ogRankIcon=(r,size=22)=>r?.icon?`<img class="og-ricon" src="${esc(r.icon)}" alt="" style="width:${size}px;height:${size}px" onerror="this.remove()">`:"";
function ogIconFile(file){ return new Promise((res,rej)=>{ const img=new Image(), u=URL.createObjectURL(file);
  img.onload=()=>{ const n=128, c=document.createElement("canvas"); c.width=c.height=n; const k=Math.min(n/img.width,n/img.height), w=img.width*k, h=img.height*k;
    c.getContext("2d").drawImage(img,(n-w)/2,(n-h)/2,w,h); URL.revokeObjectURL(u); res(c.toDataURL("image/png")); };
  img.onerror=()=>{ URL.revokeObjectURL(u); rej(); }; img.src=u; }); }
// RSI's own mark (from the Star Citizen Wiki), in the theme's colour: links an org to its page on RSI
const RSI_ICON='<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M8.64 14.35c-.14 0-.27-.11-.31-.23l-.36-1.5 1.62-.81c.39-.19.72-.58.84-1.06l.56-2.14c.14-.53-.2-.97-.77-.97h-6l-2.23 8.75H4.1l.55-2.12 1.42-.72.52 2.11c.09.39.5.72.91.72h1.69l.52-2.02H8.65Zm-3.33-2.64.02-.06.5-1.98h2.44c.19 0 .31.08.27.22-.03.12-.12.27-.36.38l-2.86 1.45Zm11.61.91-3.39-2.25c-.19-.12-.27-.27-.22-.45.05-.19.19-.27.38-.27h3.17l.52-2.03h-4.89c-.42 0-.83.33-.92.72l-.48 1.92c-.09.39.09.91.44 1.14l3.42 2.28c.19.13.22.25.17.41-.03.13-.17.25-.38.25h-2.55l-.53 2.05h4.27c.42 0 .86-.33.95-.72l.48-1.91c.09-.39-.09-.92-.44-1.14m2.97-4.99h-.01l-2.26 8.75h2.15L22 7.63zm-8.8 6.72h-.34l-.53 2.03h.36zm-.7 0h-.34l-.53 2.03h.36l.53-2.03z"/><path d="M11.47 14.35h-.03l-.52 2.03h.36l.53-2.03zM19 9.66l.52-2.03h-.35l-.51 2.03zm-.7 0 .51-2.03h-.34l-.52 2.03zm-.18-2.03h-.37l-.53 2.03h.37z"/></svg>';
const ogVer=o=>o?.verified?`<span class="og-ver" title="Verified with RSI: the owner proved it's their org on robertsspaceindustries.com">✓ RSI</span>`:"";
const ogLogo=(o,sm)=>`<div class="og-logo${sm?" sm":""}">${o?.logo?`<img src="${esc(o.logo)}" alt="" onerror="this.remove()">`:esc((o?.tag||"?").slice(0,4))}</div>`;
function ogTodo(n){ S.og.todo=n; const b=$("rail-og-n"); if(b){ b.textContent=n; b.hidden=!n; }
  if(S.ogTodoSeen!==undefined&&n>S.ogTodoSeen) toast("Org: you have a new invitation or join request"); S.ogTodoSeen=n; }
const ogTime=t=>new Date(t*1000).toLocaleString([], {weekday:"short",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"});
const ogDur=m=>m>=60?`${Math.floor(m/60)} h${m%60?` ${m%60} min`:""}`:`${m} min`;
async function openOrg(){ ogPane(); ogRender(); await ogLoadMine();
  if(typeof ogxSqLoad==="function") ogxSqLoad().then(()=>{ ogPane(); if(S.og.view==="squad") ogRender(); });
  if(!S.veh&&typeof trLoadVehicles==="function") trLoadVehicles().then(()=>{ if(S.tab==="orgs") ogRender(); });   // ship photos for placards
  if(!S.og.view){ const first=S.og.mine?.orgs?.[0]; if(first){ S.og.view="org"; ogOpen(first.id); } else { S.og.view="home"; ogRender(); } } else if(S.og.view==="org"&&S.og.cur) ogOpen(S.og.cur,true); }
async function ogLoadMine(){ const r=await ogCall("mine"); S.og.mine=r.ok?r:{error:r.error,signed_in:r.signed_in}; if(S.tab==="orgs") ogPane(); return r; }
// The last org page and fleet seen, kept on this PC: opening an org (or the app) shows them at once, then the
// server's answer replaces them a moment later.
function qCacheGet(k){ try{ const v=JSON.parse(localStorage.getItem(k)||"null"); return v&&v.d&&Date.now()-v.t<14*86400e3?v.d:null; }catch(_){ return null; } }
function qCachePut(k,d){ try{ localStorage.setItem(k,JSON.stringify({t:Date.now(),d})); }catch(_){} }
async function ogOpen(id,quiet){ if(!quiet) S.og.asVisitor=null; S.og.cur=id; S.og.view="org"; if(!quiet||S.og.data?.org?.id!==id){ S.og.data=null; S.og.ev=null; S.og.evForm=null; S.og.rankEdit=null; S.og.form=null; }
  const vis=S.og.asVisitor===id;
  if(!S.og.data&&!vis){ const c=qCacheGet("q-og-"+id); if(c?.member){ S.og.data=c; S.og.dataStale=true; } }
  if(!vis&&typeof oflLoad==="function"&&(S.og.flOrg!==id||!S.og.fl)) oflLoad(id,true);      // the fleet alongside, not on the next tick
  ogPane(); ogRender();
  const r=await ogCall(`org?id=${id}${vis?"&visitor=1":""}`); if(S.og.cur!==id) return;
  if(r.ok&&r.member&&!vis) qCachePut("q-og-"+id,r); S.og.dataStale=false;
  if(!r.ok&&S.og.data&&S.og.data.org?.id===id&&/reach|timed out|connect/i.test(r.error||"")) return;   // offline: keep what's showing
  S.og.data=r.ok?r:{error:r.error}; if(!r.ok&&r.error) toast(r.error);
  if(r.ok&&!r.member&&!r.visitor_view) S.og.tab="overview"; ogRender(); }
function ogApply(r){ if(r.ok&&r.org){ S.og.data=r; ogRender(); S.og.allEvAt=0; ogLoadMine(); } else if(!r.ok) toast(r.error); return r; }

// ---- The sidebar's mini calendar: every event of every org you're in, on one month (not tied to the org open
// on the right). A dot per org on each day with events; pick a day for its events (today's, or the next few
// coming up, until you do); click one to open its org's calendar at it.
const OG_DOT=["#7fe7ff","#f2c14e","#ff7ab6","#57e39b","#c99bff","#ffb454","#4b8dff","#ff8a7a"];
async function ogMiniLoad(force){ const orgs=S.og.mine?.orgs||[];
  if(typeof calLoad==="function") await calLoad();          // your own entries (calendar.js), shown with the orgs' events
  if(!force&&S.og.allEv&&Date.now()-(S.og.allEvAt||0)<120000) return;
  if(S.og.allEvBusy) return; S.og.allEvBusy=true; S.og.allEvAt=Date.now();
  try{ const got=await Promise.all(orgs.map(o=>ogCall(`org?id=${o.id}`).then(r=>({o,r})).catch(()=>({o,r:null}))));
    const list=[]; got.forEach(({o,r},i)=>{ for(const e of r?.ok?r.events||[]:[]) list.push({...e,org:{id:o.id,name:o.name,tag:o.tag,dot:OG_DOT[i%OG_DOT.length]}}); });
    S.og.allEv=list; }
  finally{ S.og.allEvBusy=false; }
  const M=$("og-mini"); if(M){ M.innerHTML=ogMiniHtml(); ogMiniWire(); } }
function ogMiniHtml(){ const now=new Date(), key=x=>x.toDateString();
  const m0=S.og.miniMonth||(S.og.miniMonth=new Date(now.getFullYear(),now.getMonth(),1));
  const first=new Date(m0.getFullYear(),m0.getMonth(),1), start=new Date(first); start.setDate(1-((first.getDay()+6)%7));
  // only the weeks the month needs (like the Calendar tab); today's weekday is lit in this month
  const weeks=Math.ceil(((first.getDay()+6)%7+new Date(m0.getFullYear(),m0.getMonth()+1,0).getDate())/7);
  const days=[...Array(weeks*7)].map((_,i)=>{ const x=new Date(start); x.setDate(start.getDate()+i); return x; });
  const todayCol=now.getFullYear()===m0.getFullYear()&&now.getMonth()===m0.getMonth()?(now.getDay()+6)%7:-1;
  const col=e=>e.cal||typeof ogKindCol!=="function"?e.org.dot:ogKindCol(e.kind);
  const evs=[...(S.og.allEv||[]),...(typeof calAsEvents==="function"?calAsEvents():[])].sort((a,b)=>a.starts-b.starts), byDay={}; for(const e of evs){ const k=key(new Date(e.starts*1000)); (byDay[k]=byDay[k]||[]).push(e); }
  const sel=S.og.miniDay, nowS=Date.now()/1000;
  const list=sel?(byDay[sel]||[]):evs.filter(e=>e.starts+(e.minutes||60)*60>nowS).slice(0,3);
  const t=e=>new Date(e.starts*1000), when=e=>sel?t(e).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"}):t(e).toLocaleDateString([], {weekday:"short",day:"numeric",month:"short"})+" "+t(e).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"});
  const orgsN=new Set(evs.map(e=>e.org.id)).size;
  const full=(S.og.mine?.orgs||[]).length?`<button type="button" class="og-mini-full" data-ogmfull="1" title="Open the full calendar">Full calendar →</button>`:"";
  return `<div class="og-mini-top"><span class="og-mini-t">Quick Calendar</span>${full}</div><div class="og-mini-h"><b>${m0.toLocaleDateString([], {month:"long",year:"numeric"})}</b><span class="spacer"></span>
      <button class="iconbtn" data-ogmm="-1" aria-label="Previous month">‹</button><button class="iconbtn" data-ogmm="0" title="This month">•</button><button class="iconbtn" data-ogmm="1" aria-label="Next month">›</button><button class="btn small primary og-mini-add" data-ogmadd="1" title="Add something to your calendar">+ Add</button></div>
    <div class="og-mini-cal">${["M","T","W","T","F","S","S"].map((x,i)=>`<i class="${i>4?"we":""} ${i===todayCol?"tc":""}">${x}</i>`).join("")}${days.map((x,i)=>{ const k=key(x), es=byDay[k]||[], out=x.getMonth()!==m0.getMonth();
        return `<button class="d ${out?"out":""} ${i%7>4?"we":""} ${i%7===todayCol&&!out?"tcol":""} ${k===key(now)?"today":""} ${k===sel?"sel":""} ${es.length?"has":""}" data-ogmd="${esc(k)}" title="${es.length?es.map(e=>`${esc(e.title)} · ${esc(e.org.tag||e.org.name)}`).join("&#10;"):""}">${x.getDate()}<span class="bars">${es.slice(0,3).map(e=>`<s style="background:${col(e)}"></s>`).join("")}</span></button>`; }).join("")}</div>
    <div class="og-mini-l"><div class="og-mini-k">${sel?new Date(sel).toLocaleDateString([], {weekday:"long",day:"numeric",month:"long"}):"Coming up"}${orgsN>1&&!sel?` <span class="muted">· yours and your orgs'</span>`:""}${sel?`<a class="og-mini-addday" data-ogmadd="day">+ Add on this day</a>`:""}</div>
      ${S.og.allEv==null?`<div class="muted" style="font-size:12px">Loading…</div>`:list.length?list.map(e=>`<div class="og-mini-e ${e.cal?"mine":""}" style="--c:${col(e)}" ${e.cal?`data-ogmcal="${esc(e.cal.id)}" title="${esc([e.cal.place,e.cal.notes].filter(Boolean).join(" · ")||"Click to edit")}"`:`data-ogmev="${e.id}" data-ogmorg="${e.org.id}" data-ogmat="${e.starts}" title="Open it in ${esc(e.org.name)}'s calendar"`}>
          <s style="background:${e.org.dot}"></s><span class="tm">${esc(when(e))}</span><span class="ti">${esc(e.title)}</span><span class="tg">${esc(e.org.tag||"")}</span></div>`).join("")
        :`<div class="muted" style="font-size:12px">${sel?"Nothing that day.":"Nothing planned yet. Add a mining run, a meet-up or a reminder."}</div>`}</div>`; }
function ogMiniWire(){ const M=$("og-mini"); if(!M) return;
  M.onclick=async e=>{ const mm=e.target.closest("[data-ogmm]"), d=e.target.closest("[data-ogmd]"), ev=e.target.closest("[data-ogmev]");
    const add=e.target.closest("[data-ogmadd]"); if(add) return calOpen(null,add.dataset.ogmadd==="day"?S.og.miniDay:null);
    if(e.target.closest("[data-ogmfull]")){ const org=S.og.cur||S.og.mine?.orgs?.[0]?.id; if(!org) return; const n=S.og.miniDay?new Date(S.og.miniDay):S.og.miniMonth||new Date();
      S.og.tab="calendar"; S.og.month=new Date(n.getFullYear(),n.getMonth(),1); if(S.og.cur===org&&S.og.view==="org"){ ogRender(); ogPane(); } else await ogOpen(org); return; }
    const mc=e.target.closest("[data-ogmcal]"); if(mc){ const c=(S.cal.items||[]).find(x=>x.id===mc.dataset.ogmcal); if(c) calOpen(c); return; }
    if(mm){ const k=+mm.dataset.ogmm, m=S.og.miniMonth, n=new Date(); S.og.miniMonth=k?new Date(m.getFullYear(),m.getMonth()+k,1):new Date(n.getFullYear(),n.getMonth(),1); if(!k) S.og.miniDay=null; }
    else if(d){ S.og.miniDay=S.og.miniDay===d.dataset.ogmd?null:d.dataset.ogmd; }
    else if(ev){ const id=+ev.dataset.ogmev, org=+ev.dataset.ogmorg, at=new Date(+ev.dataset.ogmat*1000);
      S.og.tab="calendar"; S.og.month=new Date(at.getFullYear(),at.getMonth(),1);
      await ogOpen(org); if(S.og.cur!==org) return; S.og.ev=id; ogRender();
      setTimeout(()=>document.getElementById("og-ev-"+id)?.scrollIntoView({behavior:"smooth",block:"center"}),60); return; }
    else return;
    M.innerHTML=ogMiniHtml(); ogMiniWire(); }; }

// ---- sidebar
function ogPane(){ const P=$("pane-orgs"); if(!P) return; const m=S.og.mine;
  if(m&&(m.signed_in===false||m.error==="Sign in to your Quantum account first.")){ P.innerHTML=`<div class="note"><b>Sign in to use orgs</b><div class="muted" style="font-size:12.5px;margin:6px 0 10px">Orgs go with your Quantum account.</div><button class="btn primary small" onclick="openProfileView('overview')">Sign in</button></div>`; return; }
  if(m?.error){ P.innerHTML=`<div class="note">${esc(m.error)}</div>`; return; }
  const orgs=m?.orgs||[], inv=m?.invites||[], req=m?.requests||[];
  // the one for the page that's open is the blue one (Create an org when neither is: it's the main thing to do here)
  const finding=S.og.view==="browse";
  P.innerHTML=`<div class="row" style="gap:8px;margin-bottom:10px"><button class="btn ${finding?"":"primary"}" style="flex:1" data-ognew="1" aria-pressed="${S.og.view==="create"}">+ Create an org</button><button class="btn ${finding?"primary":""}" style="flex:1" data-ogfind="1" aria-pressed="${finding}">Find orgs</button></div>
    ${inv.length?`<div class="so-h">Invitations <b>${inv.length}</b></div>${inv.map(i=>`<div class="so-row">${ogLogo(i.org,1)}<div class="who"><b>${esc(i.org.name)} <span class="muted" style="font-weight:400">[${esc(i.org.tag)}]</span></b><small>${i.by?`From ${esc(i.by.name)} · `:""}${i.org.members} member${i.org.members===1?"":"s"}</small></div>
      <div class="acts"><button class="btn small primary" data-oginv="${i.id}" data-yes="1">Join</button><button class="btn small ghost" data-oginv="${i.id}" data-yes="0">Decline</button></div></div>`).join("")}`:""}
    ${typeof ogxSqLoad==="function"&&S.og.sq&&!S.og.sq.error&&(S.og.sq.squad||(S.og.sq.invites||[]).length)?`<div class="so-h">Squad${(S.og.sq.invites||[]).length?` <b>${S.og.sq.invites.length} invite${S.og.sq.invites.length>1?"s":""}</b>`:""}</div>
      <div class="so-row click ${S.og.view==="squad"||(S.og.view==="org"&&S.og.tab==="squads")?"on":""}" data-ogsquad="1" data-sqctx="1" title="Right-click for options"><span class="og-logo sm ogx-sqic"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="9" cy="8" r="3.2"/><path d="M3 19c.6-3.3 3-5 6-5s5.4 1.7 6 5"/><circle cx="17" cy="9" r="2.4"/><path d="M16.5 14.2c2.4.2 4 1.7 4.5 4.3"/></svg></span><div class="who"><b>${esc(S.og.sq.squad?.name||"Squad invitation")}</b><small>${S.og.sq.squad?`${S.og.sq.squad.people.length} in squad${S.og.sq.squad.guest?" · you're a guest":""} · ${esc(S.og.sq.squad.org?.name||"")}`:"Someone invited you to their squad"}</small></div></div>`:""}
    <div class="so-h">My orgs <b>${orgs.length}</b></div>
    ${m?orgs.length?orgs.map(o=>`<div class="so-row click ${S.og.view==="org"&&S.og.cur===o.id&&S.og.tab!=="squads"?"on":""}" data-ogopen="${o.id}">${ogLogo(o,1)}<div class="who"><b>${esc(o.name)}${o.verified?` <span style="color:#9fe0b4" title="Verified with RSI">✓</span>`:""}</b><small>[${esc(o.tag)}] · ${esc(o.my_rank||"")}</small></div></div>`).join("")
      :`<div class="so-empty">You're not in an org yet. Create one, or find one to join.</div>`:`<div class="so-empty">Loading…</div>`}
    ${req.length?`<div class="so-h">Waiting to join</div>${req.map(r=>`<div class="so-row click" data-ogopen="${r.org.id}">${ogLogo(r.org,1)}<div class="who"><b>${esc(r.org.name)}</b><small>Request sent ${soAgo(r.at)}</small></div></div>`).join("")}`:""}`;
  if(m){ P.insertAdjacentHTML("beforeend",`<div class="og-mini" id="og-mini">${ogMiniHtml()}</div>`); ogMiniWire(); ogMiniLoad(); }   // your calendar, with or without orgs
  for(const b of P.querySelectorAll("[data-ogopen]")) b.onclick=()=>{ S.og.tab="overview"; ogOpen(+b.dataset.ogopen); };
  for(const b of P.querySelectorAll("[data-ogsquad]")) b.onclick=()=>{ const s=S.og.sq?.squad, mine=s&&(m?.orgs||[]).some(o=>o.id===s.org?.id);
    if(mine){ S.og.tab="squads"; ogOpen(s.org.id); } else { S.og.view="squad"; ogPane(); ogRender(); } };
  for(const b of P.querySelectorAll("[data-ognew]")) b.onclick=()=>{ S.og.view="create"; S.og.form={name:"",tag:"",slogan:"",about:"",recruiting:true}; ogPane(); ogRender(); };
  for(const b of P.querySelectorAll("[data-ogfind]")) b.onclick=()=>{ S.og.view="browse"; ogPane(); ogRender(); ogBrowse(); };
  for(const b of P.querySelectorAll("[data-oginv]")) b.onclick=async()=>{ b.disabled=true; const yes=b.dataset.yes==="1"; const r=await ogCall("invite/respond",{id:+b.dataset.oginv,accept:yes});
    if(!r.ok) return toast(r.error); toast(yes?"Welcome aboard!":"Invitation declined"); await ogLoadMine(); if(yes){ S.og.tab="overview"; ogOpen(r.org); } };
  if(typeof soSuspInto==="function") soSuspInto(P); }
async function ogBrowse(){ const q=S.og.q; const r=await ogCall("browse"+(q.trim()?"?q="+encodeURIComponent(q.trim()):"")); if(S.og.q!==q) return; S.og.browse=r.ok?r.orgs:{error:r.error}; if(S.og.view==="browse") ogRender(); }

// ---- Date & time picker (events, your own calendar, fleet loans and requests), in place of the browser's, whose
// popup has no OK and stayed open in the app. Pick a day, then the time, then OK. The value lives in a hidden input
// with the same attributes the page already reads ("2026-12-04T20:00", or "2026-12-04" for a date), and OK tells
// the page (input, then change) like typing would.
const QDT={};
const QDT_IC=`<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" d="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4"/></svg>`;
function qdtFmt(v,mode){ if(!v) return mode==="date"?"Pick a date":"Pick a date & time"; const d=new Date(mode==="date"?v+"T12:00":v); if(isNaN(d)) return v;
  const day=d.toLocaleDateString([], {weekday:"short",month:"short",day:"numeric",year:"numeric"});
  return mode==="date"?day:`${day} · ${d.toLocaleTimeString([], {hour:"numeric",minute:"2-digit"})}`; }
function qdtHtml(attrs,value,mode="datetime",opt={}){
  return `<span class="qdt"><input type="hidden" ${attrs} value="${esc(value||"")}"><button type="button" class="field qdt-btn ${value?"":"empty"}" data-qdt="${mode}" ${opt.clear?'data-qdtclear="1"':""}>${QDT_IC}<span>${esc(qdtFmt(value,mode))}</span></button></span>`; }
function qdtClose(){ QDT.box?.remove(); QDT.box=null; QDT.btn=null; QDT.inp=null; }
function qdtOpen(btn){ const inp=btn.parentElement?.querySelector("input[type=hidden]"); if(!inp) return;
  if(QDT.btn===btn) return qdtClose(); qdtClose();
  const mode=btn.dataset.qdt, v=inp.value, now=new Date();
  let d=v?new Date(mode==="date"?v+"T12:00":v):null;
  if(!d||isNaN(d)){ d=new Date(now); d.setMinutes(0,0,0); d.setHours(d.getHours()+1); }
  Object.assign(QDT,{btn,inp,mode,clear:!!btn.dataset.qdtclear,day:new Date(d.getFullYear(),d.getMonth(),d.getDate()),month:new Date(d.getFullYear(),d.getMonth(),1),h:d.getHours(),m:d.getMinutes()});
  QDT.box=document.createElement("div"); QDT.box.className="qdt-pop"; QDT.box.setAttribute("role","dialog"); QDT.box.setAttribute("aria-label",mode==="date"?"Pick a date":"Pick a date and time");
  document.body.appendChild(QDT.box); qdtDraw(); qdtPlace(); }
function qdtPlace(){ const b=QDT.box, r=QDT.btn?.getBoundingClientRect(); if(!b||!r) return; const h=b.offsetHeight, w=b.offsetWidth;
  const below=window.innerHeight-r.bottom>h+8||r.top<h+8;
  Object.assign(b.style,{left:Math.max(8,Math.min(r.left,window.innerWidth-w-8))+"px",top:(below?r.bottom+6:r.top-h-6)+"px"}); }
function qdtDraw(){ const b=QDT.box, m0=QDT.month, now=new Date(), key=x=>x.toDateString();
  const first=new Date(m0.getFullYear(),m0.getMonth(),1), start=new Date(first); start.setDate(1-((first.getDay()+6)%7));
  const weeks=Math.ceil(((first.getDay()+6)%7+new Date(m0.getFullYear(),m0.getMonth()+1,0).getDate())/7);
  const days=[...Array(weeks*7)].map((_,i)=>{ const x=new Date(start); x.setDate(start.getDate()+i); return x; });
  const h12=QDT.h%12||12, pm=QDT.h>=12, mins=[...new Set([...Array(12)].map((_,i)=>i*5).concat(QDT.m))].sort((a,c)=>a-c), p2=n=>String(n).padStart(2,"0");
  b.innerHTML=`<div class="qdt-h"><button type="button" class="qdt-nav" data-qm="-1" aria-label="Previous month">‹</button><b>${m0.toLocaleDateString([], {month:"long",year:"numeric"})}</b><button type="button" class="qdt-nav" data-qm="1" aria-label="Next month">›</button></div>
    <div class="qdt-cal">${["M","T","W","T","F","S","S"].map((x,i)=>`<i class="${i>4?"we":""}">${x}</i>`).join("")}${days.map((x,i)=>`<button type="button" class="d ${x.getMonth()!==m0.getMonth()?"out":""} ${i%7>4?"we":""} ${key(x)===key(now)?"today":""} ${key(x)===key(QDT.day)?"sel":""}" data-qd="${x.getFullYear()}-${x.getMonth()}-${x.getDate()}">${x.getDate()}</button>`).join("")}</div>
    ${QDT.mode==="date"?"":`<div class="qdt-time"><span>Time</span><select class="field" data-qh aria-label="Hour">${[...Array(12)].map((_,i)=>`<option value="${i+1}" ${i+1===h12?"selected":""}>${i+1}</option>`).join("")}</select><b>:</b>
      <select class="field" data-qmin aria-label="Minutes">${mins.map(n=>`<option value="${n}" ${n===QDT.m?"selected":""}>${p2(n)}</option>`).join("")}</select>
      <select class="field" data-qap aria-label="AM or PM"><option value="am" ${pm?"":"selected"}>AM</option><option value="pm" ${pm?"selected":""}>PM</option></select></div>`}
    <div class="qdt-sel">${esc(qdtFmt(qdtValue(),QDT.mode))}</div>
    <div class="qdt-acts">${QDT.clear?`<button type="button" class="btn small ghost" data-qclear>Clear</button>`:""}<span class="spacer" style="flex:1"></span><button type="button" class="btn small ghost" data-qx>Cancel</button><button type="button" class="btn small primary" data-qok>OK</button></div>`;
  b.onclick=e=>{ const t=e.target.closest("button"); if(!t) return;
    if(t.dataset.qm){ QDT.month=new Date(QDT.month.getFullYear(),QDT.month.getMonth()+ +t.dataset.qm,1); qdtDraw(); }
    else if(t.dataset.qd){ const [y,mo,dd]=t.dataset.qd.split("-").map(Number); QDT.day=new Date(y,mo,dd); if(mo!==QDT.month.getMonth()) QDT.month=new Date(y,mo,1); qdtDraw(); }
    else if(t.hasAttribute("data-qx")) qdtClose();
    else if(t.hasAttribute("data-qclear")) qdtSet("");
    else if(t.hasAttribute("data-qok")) qdtSet(qdtValue()); };
  b.ondblclick=e=>{ if(QDT.mode==="date"&&e.target.closest("[data-qd]")) qdtSet(qdtValue()); };
  const time=()=>{ const h=+b.querySelector("[data-qh]").value%12, ap=b.querySelector("[data-qap]").value; QDT.h=h+(ap==="pm"?12:0); QDT.m=+b.querySelector("[data-qmin]").value;
    b.querySelector(".qdt-sel").textContent=qdtFmt(qdtValue(),QDT.mode); };
  for(const s of b.querySelectorAll("select")) s.onchange=time; }
function qdtValue(){ const d=QDT.day, p2=n=>String(n).padStart(2,"0"), day=`${d.getFullYear()}-${p2(d.getMonth()+1)}-${p2(d.getDate())}`;
  return QDT.mode==="date"?day:`${day}T${p2(QDT.h)}:${p2(QDT.m)}`; }
function qdtSet(v){ const {inp,btn,mode}=QDT; qdtClose(); if(!inp) return;
  inp.value=v; const sp=btn.querySelector("span"); if(sp) sp.textContent=qdtFmt(v,mode); btn.classList.toggle("empty",!v);
  inp.dispatchEvent(new Event("input",{bubbles:true})); inp.dispatchEvent(new Event("change",{bubbles:true})); btn.focus(); }
document.addEventListener("click",e=>{ const b=e.target.closest?.("[data-qdt]"); if(b){ e.preventDefault(); qdtOpen(b); } });
document.addEventListener("mousedown",e=>{ if(QDT.box&&!QDT.box.contains(e.target)&&!e.target.closest?.("[data-qdt]")) qdtClose(); },true);
document.addEventListener("keydown",e=>{ if(!QDT.box) return; if(e.key==="Escape"){ e.stopPropagation(); qdtClose(); } else if(e.key==="Enter"&&QDT.box.contains(document.activeElement)&&document.activeElement.tagName!=="BUTTON"){ e.preventDefault(); qdtSet(qdtValue()); } },true);
window.addEventListener("resize",qdtClose);
window.addEventListener("scroll",e=>{ if(QDT.box&&!QDT.box.contains(e.target)) qdtPlace(); },true);

// ---- main area
// A suggestion list (a role, a ship…) left open when its box is redrawn away stays on screen over everything
// (WebView2 keeps the popup): close it by letting go of the box first.
function qDropListClose(){ const a=document.activeElement; if(a&&a.tagName==="INPUT"&&(a.getAttribute("list")||a.dataset.qlist)) a.blur(); if(typeof qcbClose==="function") qcbClose(); }
function ogRender(){ if(S.tab==="friends"&&S.so?.sqPage&&typeof soSquadRender==="function") return soSquadRender();   // Social › Friends › squad uses the same page
  const P=$("og-panel"); if(!P||S.tab!=="orgs") return; const v=S.og.view;
  { const where=`${v}|${S.og.cur}|${S.og.tab}`; if(S.og._where!==where){ S.og._where=where; qDropListClose(); } }   // another page or tab
  P.innerHTML=v==="create"?ogFormHtml(true):v==="browse"?ogBrowseHtml():v==="org"?ogOrgHtml()
    :v==="squad"&&typeof ogxSquadsHtml==="function"?`<div class="og-body ogx-body"><div class="ogx-ph-title"><h2>Your squad</h2></div>${ogxSquadsHtml(null)}</div>`:ogHomeHtml(); ogWire(P); }
function ogHomeHtml(){ const m=S.og.mine;
  if(m&&(m.signed_in===false||m.error==="Sign in to your Quantum account first.")) return `<div class="so-land" style="margin-top:12vh"><svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="5" rx="1.2"/><rect x="3" y="16" width="6" height="5" rx="1.2"/><rect x="15" y="16" width="6" height="5" rx="1.2"/><path d="M12 8v4M6 16v-4h12v4"/></svg><h2>Sign in to use orgs</h2><div>Create your org, invite your crew, set ranks and plan events.</div><button class="btn primary" style="margin-top:14px" onclick="openProfileView('overview')">Sign in</button></div>`;
  return `<div class="so-land" style="margin-top:12vh"><svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="5" rx="1.2"/><rect x="3" y="16" width="6" height="5" rx="1.2"/><rect x="15" y="16" width="6" height="5" rx="1.2"/><path d="M12 8v4M6 16v-4h12v4"/></svg><h2>Orgs</h2><div>Create your org with its logo, slogan and ranks, invite people on Quantum, and plan your ops on a shared calendar.</div>
    <div class="row" style="gap:8px;justify-content:center;margin-top:14px"><button class="btn primary" data-ognew2="1">Create an org</button><button class="btn" data-ogfind2="1">Find orgs</button></div></div>`; }
function ogBrowseHtml(){ const b=S.og.browse;
  return `<div class="og-body"><div class="pm-top"><h2>Find orgs</h2><span class="muted">${S.og.q.trim()?"Search results":"Verified orgs recruiting now"}</span></div>
    <div class="muted" style="font-size:12.5px;margin:-6px 0 12px">Only orgs verified with RSI are listed here. Other orgs invite people directly.</div>
    <input class="search" id="og-q" placeholder="Search by name, tag or slogan" value="${esc(S.og.q)}" style="max-width:520px;margin-bottom:14px" autocomplete="off" spellcheck="false">
    ${!b?`<div class="so-empty">Loading…</div>`:b.error?`<div class="note">${esc(b.error)}</div>`:b.length?`<div class="og-cards">${b.map(o=>`<div class="og-card" data-ogopen2="${o.id}">${ogLogo(o)}<div class="who"><b>${esc(o.name)} <span class="og-tag">${esc(o.tag)}</span> ${ogVer(o)}</b>${o.slogan?`<div class="og-slogan" style="font-size:13px">${esc(o.slogan)}</div>`:""}<small>${o.members} member${o.members===1?"":"s"}${o.member?" · You're a member":o.recruiting?" · Recruiting":" · Not recruiting"}</small></div></div>`).join("")}</div>`
      :`<div class="so-empty">${S.og.q.trim()?"No verified orgs match that.":"No verified orgs are recruiting yet."}</div>`}</div>`; }
// Org Page settings: Save changes / Cancel changes only show once something differs from what's saved
// Org Page › Public page: each part of the page visitors see, shown or hidden (server: orgs.PUBLIC_PARTS)
const OG_SHOW=[["Header and overview",[["members","Member count"],["online","Who's online","As numbers: online now and in game. Never names."],["founded","When you joined Quantum"],["verified","RSI verification","The ✓ RSI badge and the link to your RSI page"]]],
  ["Fleet",[["ships","Ship count"],["hangar","Fleet hangar","Your Org Fleet's ships by model, with photos"],["counts","How many of each","×6 on each ship and the size of each fleet"],["fleets","Your fleets","Their names and what they're for"]]],
  ["Ops",[["ops","Public ops","Events you tick \"Show on our public page\""],["going","How many are going","And how many spots there are"]]],
  ["Ranks",[["ranks","Ranks"],["rank_reqs","Rank requirements"]]]];
const OG_SHOW_KEYS=OG_SHOW.flatMap(g=>g[1].map(x=>x[0]));
function ogShowOf(o){ const p=o?.public_show; return Object.fromEntries(OG_SHOW_KEYS.map(k=>[k,p?p[k]!==false:(o?.showcase!==false||!["online","ships","hangar","counts","fleets","ops","going"].includes(k))])); }
function ogShowHtml(f){ const sh=f.show||{}, on=OG_SHOW_KEYS.filter(k=>sh[k]).length;
  return `<div class="wide og-showbox"><div class="og-showh"><div><b style="font-size:12.5px">Public page</b><span class="muted" style="font-size:11.5px"> What people outside the org see. Your About page and the join box are always there. ${on}/${OG_SHOW_KEYS.length} shown.</span></div>
      <div class="og-pubrow"><button class="btn small ghost" type="button" data-ogshowall="1">Show all</button><button class="btn small ghost" type="button" data-ogshowall="0">Hide all</button>
      <button class="btn small" type="button" data-ogasvis="1" title="Open your org's page the way people outside it see it (with your unsaved changes, if you have any)">👁 View as visitor</button></div></div>
    <div class="og-showg">${OG_SHOW.map(([g,L])=>`<div><div class="ogx-k">${g}</div>${L.map(([k,l,t])=>{ const dep=(k==="counts"&&!sh.hangar&&!sh.fleets)||(k==="going"&&!sh.ops)||(k==="rank_reqs"&&!sh.ranks);
      return `<label class="og-showc ${dep?"dep":""}"><input type="checkbox" data-ogshow="${k}" ${sh[k]?"checked":""}><span>${esc(l)}${t?`<small>${esc(t)}</small>`:""}</span></label>`; }).join("")}</div>`).join("")}</div></div>`; }
// About editor › Colour: any colour (the picker), and the last few this org used, one click each
function ogColRecent(id){ try{ return JSON.parse(localStorage.getItem("q-og-colors-"+id)||"[]").filter(c=>/^#[0-9a-f]{6}$/i.test(c)).slice(0,6); }catch(_){ return []; } }
function ogColKeep(id,c){ try{ localStorage.setItem("q-og-colors-"+id,JSON.stringify([c,...ogColRecent(id).filter(x=>x.toLowerCase()!==c.toLowerCase())].slice(0,6))); }catch(_){} }
// The About editor's toolbar: icon groups (text, insert, lists, colour and size, alignment, tidy), Preview on the right.
const OG_RTI={b:'<path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z"/>',i:'<path d="M14 5h-4M14 19h-4M14 5l-4 14"/>',u:'<path d="M7 5v6a5 5 0 0 0 10 0V5M5 20h14"/>',
  s:'<path d="M5 12h14M16 7a4 3 0 0 0-4-2c-2.5 0-4 1.3-4 3 0 3.5 8 2.5 8 7 0 1.8-1.7 3-4 3a4.5 3 0 0 1-4.5-2.5"/>',code:'<path d="M9 8l-4 4 4 4M15 8l4 4-4 4"/>',
  blockquote:'<path d="M5 17h4v-4H6c0-3 1-4 3-5M14 17h4v-4h-3c0-3 1-4 3-5"/>',img:'<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 16l5-5 4 4 2-2 5 5"/><circle cx="15.5" cy="9" r="1.3"/>',
  a:'<path d="M10 14a4 4 0 0 0 5.6 0l3-3a4 4 0 0 0-5.6-5.6l-1 1M14 10a4 4 0 0 0-5.6 0l-3 3a4 4 0 0 0 5.6 5.6l1-1"/>',
  ul:'<path d="M9 7h11M9 12h11M9 17h11"/><circle cx="5" cy="7" r="1"/><circle cx="5" cy="12" r="1"/><circle cx="5" cy="17" r="1"/>',ol:'<path d="M10 7h10M10 12h10M10 17h10M4 5h1.5v4M4 9h3M4 14.5a1.5 1.5 0 0 1 3 0c0 1.2-3 2-3 3.5h3"/>',
  color:'<path d="M5 11l6-6 7 7-6 6a2 2 0 0 1-2.8 0L5 13.8A2 2 0 0 1 5 11zM9 7L7 5M18.5 15.5s1.5 2 1.5 3a1.5 1.5 0 0 1-3 0c0-1 1.5-3 1.5-3z"/>',
  hl:'<path d="M5 19h14M8 15l4-10 4 10M9.5 11.5h5"/>',size:'<path d="M4 7V5h10v2M9 5v14M7 19h4M13 12v-1h7v1M16.5 11v8M15 19h3"/>',
  left:'<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/>',center:'<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>',right:'<path d="M4 6h16M10 10h10M4 14h16M10 18h10"/>',
  hr:'<path d="M4 12h16"/>',clear:'<path d="M6 5h12M12 5l-3 14M4 20L20 4"/>',eye:'<path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>'};
const ogRti=k=>`<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${OG_RTI[k]}</svg>`;
const OG_COLORS=["#ffffff","#cfd8e3","#8a9ab5","#4a5568","#ff5c5c","#ff9628","#ffd27a","#ffe14d","#5fd38a","#28d2b4","#4fc3ff","#2f86ff","#7fe7ff","#965aff","#d77bff","#ff6fb1"];
function ogRtbHtml(f){ const b=(k,t,extra="")=>`<button class="og-rt" type="button" data-ogrt="${k}" title="${t}" aria-label="${t}" ${extra}>${ogRti(k)}</button>`, sep='<span class="og-rtsep"></span>';
  return `<div class="og-rtb">${b("b","Bold")}${b("i","Italic")}${b("u","Underline")}${b("s","Strikethrough")}${b("code","Code")}${b("blockquote","Quote")}${sep}
    ${b("img","Picture from a link")}${b("a","Link")}${sep}${b("ul","Bullet list")}${b("ol","Numbered list")}${sep}
    <span class="og-rtw"><button class="og-rt" type="button" data-ogpop="color" title="Text color" aria-label="Text color">${ogRti("color")}<span class="og-rtbar" style="background:${ogColRecent(f.id||"new")[0]||"#7fe7ff"}"></span></button></span>
    <span class="og-rtw"><button class="og-rt" type="button" data-ogpop="hl" title="Highlight" aria-label="Highlight">${ogRti("hl")}</button></span>
    <span class="og-rtw"><button class="og-rt" type="button" data-ogpop="size" title="Text size" aria-label="Text size">${ogRti("size")}</button>
      <div class="og-pop og-sizepop" data-pop="size">${[["h2","Heading","font-size:17px;font-weight:700"],["h3","Subheading","font-size:14.5px;font-weight:700"],["normal","Normal text",""],["small","Small text","font-size:11.5px"]].map(([k,l,st])=>`<button type="button" data-ogrt="${k}" style="${st}">${l}</button>`).join("")}</div></span>${sep}
    ${b("left","Align left")}${b("center","Centre")}${b("right","Align right")}${sep}${b("hr","Divider")}${b("clear","Clear formatting from the selection")}
    <span style="flex:1"></span><button class="og-rt og-prevbtn" type="button" data-ogpageprev="1" title="See your whole page the way people outside the org do, with these changes">${ogRti("eye")}<span>Preview</span></button>
    <div class="og-pop og-colpop" data-pop="colorbox"></div></div>`; }
// The colour panel (text color or highlight): presets, the org's recent colours, any colour with the picker or a hex code; OK applies it
function ogColPopHtml(mode,cur){ const rec=ogColRecent(S.og.form?.id||"new"), sw=c=>`<button type="button" class="og-colsw ${c.toLowerCase()===cur.toLowerCase()?"on":""}" data-ogcolsw="${c}" style="background:${c}" title="${c}" aria-label="${c}"></button>`;
  return `<div class="og-colh"><b>${mode==="hl"?"Highlight":"Text color"}</b><span class="muted">Select text first, then pick a colour</span></div>
    <div class="og-colgrid">${OG_COLORS.map(sw).join("")}</div>
    ${rec.length?`<div class="ogx-k" style="margin:8px 0 4px">Your org's colours</div><div class="og-colgrid">${rec.map(sw).join("")}</div>`:""}
    <div class="og-colrow"><label class="og-colnat" title="Any colour" style="background:${cur}"><input type="color" data-ogcolnat="1" value="${cur}"></label>
      <input class="field" data-ogcolhex="1" value="${cur}" maxlength="7" spellcheck="false"><span class="og-colprev" style="${mode==="hl"?`background:${cur}`:`color:${cur}`}">Sample</span></div>
    <div class="og-colacts"><button class="btn small ghost" type="button" data-ogcolrm="1">Remove ${mode==="hl"?"highlight":"color"}</button><span style="flex:1"></span>
      <button class="btn small ghost" type="button" data-ogcolx="1">Cancel</button><button class="btn small primary" type="button" data-ogcolok="1">OK</button></div>`; }
function ogFormSnap(f){ return JSON.stringify([f.name||"",f.tag||"",f.slogan||"",f.about||"",f.recruiting!==false,f.listed!==false,OG_SHOW_KEYS.map(k=>!!f.show?.[k]),!!f.logoData,!!f.logoRemove]); }
function ogFormDirty(f){ return !!(f&&f.id&&f._base!=null&&ogFormSnap(f)!==f._base); }
function ogDirtyBar(){ const b=document.querySelector(".og-savebar"); if(b) b.classList.toggle("on",ogFormDirty(S.og.form)||!!S.og.formErr); }
function ogFormHtml(isNew){ const f=S.og.form||{};
  return `<div class="og-body ${isNew?"og-createpg":""}">${isNew?`<button class="btn small ghost" data-ogback="1" style="margin-bottom:14px">← Cancel</button><div class="pm-top"><h2>Create an org</h2></div><div class="og-create">`:""}
    ${isNew?`<div class="pm-box og-howto"><b>Org creations require verification through RSI's website</b>
      <div class="muted" style="font-size:12.5px;margin:4px 0 8px">Only orgs verified with RSI are listed as searchable, valid orgs in Quantum. Until it's verified your org still works, but people can only join by invitation.</div>
      <ol class="og-steps"><li>Your org needs to exist on RSI. Find its <b>SID</b>: the short ID at the end of its RSI address, <span class="og-mono">robertsspaceindustries.com/orgs/<b>SID</b></span>. Enter it below as the <b>Tag</b>.</li>
        <li>Fill in the rest and press <b>Create org</b>. Quantum gives you a code like <span class="og-mono">QUANTUM-ABCD1234</span> under your org's <b>Settings</b>.</li>
        <li>On RSI, edit your org (you need to be an admin there). Paste the code anywhere in the <b>Headline</b> (or the history, manifesto or charter) and save.</li>
        <li>Back in Quantum, press <b>Check now</b> under Org Page. Once it's verified your org gets the ✓ RSI badge, shows up in Find orgs, and its name and tag are locked to your RSI org so nobody else can use them. You can then take the code off RSI.</li></ol></div>`:""}
    <div class="og-form">
      <label class="wide">Name<input class="field" data-ogf="name" maxlength="48" value="${esc(f.name||"")}" placeholder="e.g. Blue Sun Industries" ${f.verified?"disabled":""}></label>
      <label>${isNew?"Tag (your org's SID on RSI)":"Tag"}<input class="field" data-ogf="tag" maxlength="10" value="${esc(f.tag||"")}" placeholder="e.g. BSI" style="text-transform:uppercase" ${f.verified?"disabled":""}></label>
      ${f.verified?`<div class="wide muted" style="font-size:12px;margin-top:-6px">The name and tag come from your verified RSI org.</div>`:""}
      <label>Recruiting<select class="field" data-ogf="recruiting"><option value="1" ${f.recruiting!==false?"selected":""}>Yes: anyone can ask to join</option><option value="0" ${f.recruiting===false?"selected":""}>No: invite only</option></select></label>
      <label class="wide">Visibility<select class="field" data-ogf="listed"><option value="1" ${f.listed!==false?"selected":""}>Listed: people can find it in Find orgs (once it's verified)</option><option value="0" ${f.listed===false?"selected":""}>Private: hidden from Find orgs, join by invitation only</option></select></label>
      ${isNew?"":ogShowHtml(f)}
      <label class="wide">Slogan<input class="field" data-ogf="slogan" maxlength="120" value="${esc(f.slogan||"")}" placeholder="One line people remember"></label>
      <div class="wide og-ed"><b style="font-size:12.5px">About the org</b> <span class="muted" style="font-size:12px">Write it like a normal message, or use the buttons (or HTML) for headings, bold, lists, links and pictures${f.verified?"":" from Imgur, Discord, RSI or the Star Citizen Wiki. Links become clickable once your org is verified with RSI"}.</span>
        ${ogRtbHtml(f)}
        <textarea class="field og-rich-edit" data-ogf="about" maxlength="20000" placeholder="What you do, when you play, what you expect from members…">${esc(f.about||"")}</textarea>
        <div class="og-rich-prev og-rich" id="og-rich-prev"></div></div>
      ${isNew?"":`<div class="wide"><b style="font-size:12.5px">Banner</b> <span class="muted" style="font-size:12px">One wide picture across the top of your org's page. Saved as soon as you pick it.</span>
        ${f.bannerPreview||f.banner?`<div class="og-banner og-banner-prev${S.og.banSaving?" saving":""}" style="background-image:url('${esc(f.bannerPreview||f.banner)}')"></div>`
          :`<div class="og-banner-empty" data-ogbanpick="1">No banner yet: click to choose a picture. Any picture works; it's cropped from the middle to banner shape.</div>`}
        <div class="pm-acts"><button class="btn small" type="button" data-ogbanpick="1" ${S.og.banSaving?"disabled":""}>${S.og.banSaving?`<span class="spin-sm"></span>Uploading…`:f.banner?"Change banner":"Upload a banner"}</button>${f.banner&&!S.og.banSaving?`<button class="btn small ghost" type="button" data-ognoban="1">Remove</button>`:""}
          ${S.og.banMsg?`<span style="font-size:12.5px;color:${S.og.banMsg.ok?"#9fe0b4":"#ffb3b3"}">${esc(S.og.banMsg.text)}</span>`:""}</div>
        <input type="file" accept="image/png,image/jpeg,image/webp" data-ogbanfile="1" hidden></div>`}
      <div class="wide"><div class="pm-photo">${ogLogo({logo:f.logoData||f.logo,tag:f.tag||"?"})}<div style="display:flex;flex-direction:column;gap:6px"><b style="font-size:12.5px">Logo</b><span class="muted" style="font-size:12px">A square picture works best.</span>
        <div class="pm-acts"><button class="btn small" type="button" data-ogpick="1">${f.logoData||f.logo?"Change logo":"Upload a logo"}</button>${f.logoData||f.logo?`<button class="btn small ghost" type="button" data-ognologo="1">Remove</button>`:""}</div>
        <input type="file" accept="image/png,image/jpeg,image/webp" data-ogfile="1" hidden></div></div></div>
      ${isNew?`<div class="wide pm-acts"><button class="btn primary" data-ogsave="1" ${S.og.saving?"disabled":""}>${S.og.saving?"Saving…":"Create org"}</button>${S.og.formErr?`<span style="color:#ffb3b3;font-size:12.5px">${esc(S.og.formErr)}</span>`:""}</div>`
        :`<div class="wide og-savebar ${ogFormDirty(f)||S.og.formErr||S.og.saving?"on":""}"><span>${S.og.formErr?`<span style="color:#ffb3b3">${esc(S.og.formErr)}</span>`:"You have unsaved changes"}</span>
          <button class="btn ghost" type="button" data-ogrevert="1" ${S.og.saving?"disabled":""}>Cancel changes</button><button class="btn primary" data-ogsave="1" ${S.og.saving?"disabled":""}>${S.og.saving?"Saving…":"Save changes"}</button></div>`}</div>${isNew?"</div>":""}</div>`; }
function ogOrgHtml(){ const d=S.og.data; if(!d) return `<div class="og-body"><div class="so-empty">Loading…</div></div>`;
  if(d.error) return `<div class="og-body"><div class="note">${esc(d.error)}</div></div>`;
  const o=d.org, now=Date.now()/1000, x=typeof ogxHero==="function";
  const up=(d.events||[]).filter(e=>e.starts+(e.minutes||60)*60>now);
  const hero=x?ogxHero(d):`<div class="og-hero">${ogLogo(o)}<h2>${esc(o.name)}</h2></div>`;
  if(!d.member) return hero+ogVisitorHtml(d);
  if(S.og.tab==="settings"&&typeof ogxPageEditor==="function"&&!ogxPageEditor(d)) S.og.tab="overview";
  if(S.og.tab!=="settings") S.og.pagePrev=false;
  if(S.og.pagePrev) return ogPagePreviewHtml();
  const t=S.og.tab;
  const body=t==="bank"&&typeof ogBankHtml==="function"?ogBankHtml(d):t==="fleet"&&typeof ogFleetHtml==="function"?ogFleetHtml(d):t==="squads"&&x?ogxSquadsHtml(d):t==="members"?(x?ogxMembersHtml(d):ogMembersHtml(d))
    :t==="ranks"?ogRanksHtml(d):t==="calendar"?ogCalHtml(d):t==="settings"?ogSettingsHtml(d):(x?ogxOverviewHtml(d,up):ogOverviewHtml(d,up));
  return hero+(x?ogxTabs(d,t):"")+`<div class="og-body ogx-body ogx-t-${t}">${body}</div>`; }
// ---- The public page: what someone outside the org sees (and the owner, with Org Page › View as visitor). Beyond the
// About page and ranks, unless the org switched it off (d.public null): its fleet by model, how many are online and in
// game, and the events it made public. No member names.
function ogVisitorHtml(d,opt={}){ const o=d.org, pb=d.public, now=Date.now()/1000;
  const join=`<div class="ogx-card pm-box">${d.pending==="invite"?`<div>You've been invited to join.</div><button class="btn primary" data-ogjoininv="1">Join ${esc(o.name)}</button>`
      :d.pending==="request"?`<div>Your request to join is waiting for an answer.</div>`
      :o.recruiting?`<div class="k">Ask to join</div>
        ${o.verified?`<div style="font-size:12.5px;line-height:1.5"><b>1. Apply on RSI too</b> <span class="muted">(recommended)</span><br><span class="muted">${esc(o.name)} is a verified RSI org. Joining on RSI shows your membership in game. RSI's Join button is on their org page; you'll need to be signed in to RSI.</span></div>
          <button class="btn small" data-ogurl="${esc(o.rsi_url)}">Open ${esc(o.tag)} on RSI</button>
          <div style="font-size:12.5px;margin-top:4px"><b>2. Ask to join on Quantum</b></div>`:""}
        <input class="field" data-ogreqhandle="1" maxlength="60" placeholder="Your RSI handle${o.verified?" (the name you applied with)":" (optional)"}">
        <textarea class="field" rows="4" maxlength="1000" data-ogreqmsg="1" placeholder="Provide details of why you would like to join and if you have already submitted your application through RSI's web page"></textarea><button class="btn primary" data-ogreq="1">Ask to join</button>`
      :`<div class="muted">${esc(o.name)} is invite only right now.</div>`}`;
  const dirty=opt.preview&&ogFormDirty(S.og.form);
  const strip=opt.preview?`<div class="ogv-strip prev"><i>👁</i><span><b>Preview:</b> this is how people outside ${esc(o.name)} see its page${dirty?", with your unsaved changes":""}.</span>
      ${dirty?`<button class="btn small" data-ogrevert="1">Cancel changes</button><button class="btn small primary" data-ogsave="1" ${S.og.saving?"disabled":""}>${S.og.saving?"Saving…":"Save changes"}</button>`:""}<button class="btn small ${dirty?"ghost":"primary"}" data-ogpageprev="0">✎ Back to editing</button></div>`
    :d.visitor_view?`<div class="ogv-strip"><i>👁</i><span>You're seeing <b>${esc(o.name)}</b> the way people outside the org do.${pb?"":" Fleet, online and ops are hidden (Org Page › Public page)."}</span><button class="btn small primary" data-ogasvis="0">Back to my org</button></div>`:"";
  const pic=m=>{ const u=m.photo?(typeof ogxThumb==="function"?ogxThumb(m.photo):m.photo):(typeof ogxVehPhoto==="function"?ogxVehPhoto(m.full||m.name):null); return u; };
  const fleet=pb&&(pb.models?.length||pb.fleets?.length)?`<div class="ogx-card ogv-fleet"><div class="ogx-ch"><h3>The fleet</h3><span class="ogx-pill">${[pb.ships!=null?`${pb.ships} ship${pb.ships===1?"":"s"}`:"",pb.models.length?`${pb.models.length}${pb.models.length>=12?"+":""} model${pb.models.length===1?"":"s"}`:""].filter(Boolean).join(" · ")||"Fleet"}</span></div>
      ${pb.models.length?`
      <div class="ogv-hangar n${Math.min(pb.models.length,4)}">${pb.models.map((m,k)=>{ const u=pic(m); return `<div class="ogv-ship ${k===0?"big":""}">${u?`<div class="ph" style="background-image:url('${esc(u)}')"></div>`:`<div class="ph none">${typeof oflShipIcon==="function"?oflShipIcon(m.name,"ofl-ic"):""}</div>`}
        <div class="cap"><b>${esc(m.name)}</b>${m.maker?`<small>${esc(m.maker)}</small>`:""}</div>${m.n>1?`<span class="n">×${m.n}</span>`:""}</div>`; }).join("")}</div>`:""}
      ${pb.fleets.length?`<div class="ogv-fleets">${pb.fleets.map(f=>`<div><b>${esc(f.name)}</b><small>${[f.purpose,f.ships!=null?`${f.ships} ship${f.ships===1?"":"s"}`:""].filter(Boolean).map(esc).join(" · ")}</small></div>`).join("")}</div>`:""}</div>`:"";
  const ops=pb&&pb.ops?`<div class="ogx-card"><div class="ogx-ch"><h3>Upcoming ops</h3></div>${pb.ops.length?pb.ops.map(e=>{ const dt=new Date(e.starts*1000), live=e.starts<=now;
      return `<div class="ogv-op"><div class="og-date"><span>${dt.toLocaleDateString([],{month:"short"})}</span><b>${dt.getDate()}</b><span style="color:var(--dim)">${dt.toLocaleDateString([],{weekday:"short"})}</span></div>
        <div style="min-width:0"><b>${esc(e.title)}</b> <span class="pm-badge">${esc(e.kind||"Other")}</span>${live?` <span class="pm-badge ogv-live">● Happening now</span>`:""}
          <small>${dt.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})} · ${ogDur(e.minutes||60)}${e.location?` · ◆ ${esc(e.location)}`:""}</small>
          ${e.description?`<div class="ogv-op-d">${esc(e.description)}</div>`:""}${ogPayGoalsHtml(e)}
          ${e.going!=null?`<small class="g">${e.going} going${e.seats?` · ${e.seats} spot${e.seats===1?"":"s"}`:""}</small>`:""}</div></div>`; }).join("")
      :`<div class="ogx-empty">No public ops planned right now.</div>`}</div>`:"";
  const founded=pb?.founded?new Date(pb.founded*1000).toLocaleDateString([],{month:"long",year:"numeric"}):null;
  const glance=`<div class="ogx-card"><div class="ogx-ch"><h3>Org overview</h3></div><div class="ogv-glance">
      ${o.members!=null?`<div><span>Members</span><b>${o.members}</b></div>`:""}
      ${pb&&pb.online!=null?`<div><span>Online now</span><b class="g">${pb.online}${pb.playing?` <small>· ${pb.playing} in game</small>`:""}</b></div>`:""}
      ${founded?`<div><span>On Quantum since</span><b>${esc(founded)}</b></div>`:""}
      <div><span>Joining</span><b class="${o.recruiting?"g":""}">${o.recruiting?"Recruiting":"Invite only"}</b></div>
      ${o.verified?`<div><span>RSI</span><b class="g">✓ Verified org</b></div>`:""}</div></div>`;
  const ranks=d.ranks?.length?`<div class="ogx-card"><div class="ogx-ch"><h3>Ranks</h3></div>${d.ranks.map(r=>`<div class="og-rank"><div class="top">${ogRankIcon(r,28)}<b>${esc(r.name)}</b></div>${r.requirements?`<div class="req">${esc(r.requirements)}</div>`:""}${r.criteria?.length?`<ul class="ogr-list plain">${r.criteria.map(c=>`<li>${esc(c.label||c)}</li>`).join("")}</ul>`:""}</div>`).join("")}</div>`:"";
  return `<div class="og-body ogx-body">${strip}<div class="ogv-grid">
      <section>${fleet}<div class="ogx-card"><div class="ogx-ch"><h3>About</h3></div>${opt.about??ogAboutHtml(o)}</div></section>
      <section>${d.visitor_view&&!opt.preview?`<div class="ogx-card pm-box ogv-join"><div class="k">Ask to join</div><div class="muted" style="font-size:12.5px">Visitors ${o.recruiting?"can ask to join here, with a short hello and their RSI handle.":"see that you're invite only."}</div></div>`:join.replace('class="ogx-card pm-box"','class="ogx-card pm-box ogv-join"')}${glance}${ops}${ranks}</section></div></div>`; }
// ---- Org Page › Preview: the whole page a visitor sees, as it would be with what's in the editor now (saved or not)
function ogPagePreviewHtml(){ const f=S.og.form||{}, pv=S.og.pagePrevData;
  if(!pv) return `<div class="og-body"><div class="so-empty">Loading the preview…</div></div>`;
  if(pv.error) return `<div class="og-body"><div class="note">${esc(pv.error)}</div><button class="btn small" data-ogpageprev="0">✎ Back to editing</button></div>`;
  const base=pv.org_full||pv.org||{}, logo=f.logoData||(f.logoRemove?null:f.logo);
  const o={...base,name:f.name||base.name,tag:f.tag||base.tag,slogan:f.slogan,recruiting:f.recruiting!==false,logo,banner:f.bannerPreview||f.banner||base.banner};
  const sh=f.show||ogShowOf(base), pf=pv.public_full||pv.public;
  if(!sh.members) o.members=null; if(!sh.verified){ o.verified=false; o.rsi_url=null; }
  const pub=pf&&{...pf,online:sh.online?pf.online:null,playing:sh.online?pf.playing:null,founded:sh.founded?pf.founded:null,ships:sh.ships?pf.ships:null,
    models:sh.hangar?(pf.models||[]).map(m=>({...m,n:sh.counts?m.n:null})):[],fleets:sh.fleets?(pf.fleets||[]).map(x=>({...x,ships:sh.counts?x.ships:null})):[],
    ops:sh.ops?(pf.ops||[]).map(e=>sh.going?e:{...e,going:null,seats:null}):null};
  const anyPub=pub&&["online","founded","ships","hangar","fleets","ops"].some(k=>sh[k]);
  const rk=(pv.ranks_full||pv.ranks||[]);
  const d={org:o,member:false,visitor_view:true,pending:null,ranks:sh.ranks?rk.map(r=>sh.rank_reqs?r:{...r,requirements:null,criteria:[]}):[],public:anyPub?pub:null};
  const about=f.about?.trim()?`<div class="og-desc og-rich">${richSafe(f.about,o.verified,true)}</div>`:`<div class="og-desc">No description yet.</div>`;
  return (typeof ogxHero==="function"?ogxHero(d):"")+ogVisitorHtml(d,{preview:true,about}).replace('class="og-body ogx-body"','class="og-body ogx-body ogv-preview"'); }
async function ogPagePreview(on){ S.og.pagePrev=!!on; S.og.pagePrevData=null; ogRender(); $("og-panel")?.scrollTo?.({top:0});
  if(!on) return; const id=S.og.cur; let r; try{ r=await ogCall(`org?id=${id}&visitor=1`); }catch(e){ r={ok:false,error:String(e)}; }
  if(!S.og.pagePrev||S.og.cur!==id) return; S.og.pagePrevData=r.ok?r:{error:r.error||"Couldn't load the preview"}; ogRender(); }
function ogOverviewHtml(d,up){ const on=d.members.filter(m=>m.online);
  return `<div class="og-grid2"><div><div class="pm-sec" style="margin-top:0">About</div>${ogAboutHtml(d.org)}
      <div class="pm-sec">Coming up</div>${up.length?up.slice(0,4).map(e=>ogEvCard(e,d)).join(""):`<div class="so-empty">Nothing planned yet.${new Set(d.perms).has("events")?" Add an event under Calendar.":""}</div>`}</div>
    <div><div class="pm-box"><div class="k">Online now · ${on.length}</div>${on.length?on.map(m=>{ const rk=d.ranks.find(r=>r.id===m.rank); return `<div class="pm-seller">${soAvDot(m)}<div class="who" style="flex:1;min-width:0"><b class="up-name" data-upid="${esc(m.id)}">${esc(m.name)}</b><small class="${m.playing?"playing":""}">${esc(soPresence(m))}</small></div>${rk?`<span class="row" style="gap:6px;font-size:12.5px;color:var(--ink-2);flex:none">${ogRankIcon(rk,22)}${esc(rk.name)}</span>`:""}</div>`; }).join(""):`<div class="muted" style="font-size:12.5px">Nobody's online right now.</div>`}</div></div></div>`; }
function ogEvCard(e,d){ const dt=new Date(e.starts*1000), perms=new Set(d.perms), past=e.starts+(e.minutes||60)*60<Date.now()/1000;
  return `<div class="og-evcard ${S.og.ev===e.id?"sel":""}" id="og-ev-${e.id}"><div class="og-date"><span>${dt.toLocaleDateString([], {month:"short"})}</span><b>${dt.getDate()}</b><span style="color:var(--dim)">${dt.toLocaleDateString([], {weekday:"short"})}</span></div>
    <div style="min-width:0"><h4>${esc(e.title)} <span class="pm-badge">${esc(e.kind||"Other")}</span>${e.public?`<span class="pm-badge" title="Shown on your org's public page">👁 Public</span>`:""}${past?`<span class="pm-badge">Past</span>`:""}</h4>
      <div class="meta">${dt.toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})} · ${ogDur(e.minutes||60)}${e.location?` · ◆ ${esc(e.location)}`:""} · by ${esc(e.by)}</div>
      ${ogEvWhereHtml(e)}
      ${e.description?`<div class="og-desc" style="font-size:13px;margin-bottom:6px">${esc(e.description)}</div>`:""}
      ${ogPayGoalsHtml(e)}
      ${ogSeatsHtml(e,d,past)}
      ${e.ships?.length&&!past?`<div class="og-evships"><span class="muted">Ships included in this event:</span> ${Object.entries(e.ships.reduce((a,s)=>(a[s.name]=(a[s.name]||[]).concat(s.owner),a),{})).map(([n,who])=>`<span class="ofl-chip" title="${esc(who.join(", "))}">${typeof oflPic==="function"?oflPic(n,"ofl-pic xs"):""}${esc(n)}${who.length>1?` <i>×${who.length}</i>`:""}</span>`).join("")}</div>`:""}
      <div class="muted" style="font-size:12.5px;margin-bottom:8px">Going ${e.going.length}${e.max?` of ${e.max}`:""}${e.going.length?`: ${e.going.map(esc).join(", ")}`:""}${e.maybe.length?` · Maybe: ${e.maybe.map(esc).join(", ")}`:""}${e.invited?.length?` · Invited, no answer yet: ${e.invited.map(esc).join(", ")}`:""}</div>
      ${typeof ogrAttendHtml==="function"?ogrAttendHtml(e,d):""}
      <div class="pm-acts">${past?"":`<span class="og-rsvp pm-acts">${[["going","Going"],["maybe","Maybe"],["no","Can't make it"]].map(([k,n])=>`<button class="btn small ${e.mine===k?"on":""}" data-ogrsvp="${e.id}" data-st="${k}">${n}</button>`).join("")}</span>`}
        ${e.starts<=Date.now()/1000&&typeof indPayoutOpen==="function"?`<button class="btn small ${past?"primary":"ghost"}" data-ogpayout="${e.id}" title="Split what the op earned by its pay rules, and record it in the org bank">Split the payout</button>`:""}
        ${perms.has("events")?`<button class="btn small ghost" data-ogevedit="${e.id}">Edit</button><button class="btn small ghost" data-ogevdel="${e.id}">${S.og.arm==="ev"+e.id?"Delete? Click again":"Delete"}</button>`:""}</div></div></div>`; }
function ogSeatsHtml(e,d,past){ const sl=e.slots||[]; if(!sl.length) return "";
  const can=new Set(d.perms).has("events"), seated=new Set(sl.flatMap(s=>s.people.map(p=>p.id))), mineSeat=sl.find(s=>s.people.some(p=>p.id===d.me));
  const free=d.members.filter(m=>!seated.has(m.id));
  let h=`<div class="og-seats">`, last;
  for(const s of sl){ const ship=s.ship||"";
    if(ship!==last){ const fs=s.fleet_ship&&S.og.fl&&!S.og.fl.error?oflShip(S.og.fl,s.fleet_ship):null;
      h+=`<div class="ship" ${fs?`data-oflcard="${fs.id}" title="See this ship"`:""}>${ship?esc(ship):"Other roles"}${fs?` <span class="muted" style="font-weight:400">· ${esc(oflPerson(S.og.fl,fs.owner).name)}'s, from the Org Fleet</span>`:""}</div>`; last=ship; }
    const open=s.seats-s.people.length;
    h+=`<div class="og-seat"><span class="role">${esc(s.role)}</span><span class="ppl">${s.people.map(p=>`<span class="${p.id===d.me?"me":""}">${esc(p.name||"")}${can&&!past?` <a style="cursor:pointer" title="Take them off this seat" data-ogunseat="${s.id}" data-m="${p.id}">×</a>`:""}</span>`).join("")}${open>0?`<i>${open} open</i>`:""}</span>
      ${past?"":`${open>0&&!s.people.some(p=>p.id===d.me)?`<button class="btn small" data-ogseat="${s.id}">${mineSeat?"Switch here":"Take seat"}</button>`:""}${s.people.some(p=>p.id===d.me)?`<button class="btn small ghost" data-ogunseatme="${e.id}">Leave seat</button>`:""}
      ${can&&open>0&&free.length?`<select class="field" data-ogassign="${s.id}"><option value="">Assign…</option>${free.map(m=>`<option value="${m.id}">${esc(m.name)}</option>`).join("")}</select>`:""}`}</div>`; }
  return h+`</div>`; }
function ogMembersHtml(d){ const perms=new Set(d.perms), my=d.my_position, can=perms.has("members"), ranks=d.ranks;
  let h="";
  if(can){ const pend=d.pending||[];
    h+=`<div class="pm-box" style="margin-bottom:16px"><div class="k">Invite people on Quantum</div><div class="row" style="gap:8px"><input class="field" id="og-inv-q" placeholder="@username or name" value="${esc(S.og.inviteQ)}" style="flex:1" autocomplete="off"></div>
      ${S.og.inviteRes?S.og.inviteRes.error?`<div class="muted">${esc(S.og.inviteRes.error)}</div>`:S.og.inviteRes.length?S.og.inviteRes.map(p=>{ const inOrg=d.members.some(m=>m.id===p.id), sent=pend.some(x=>x.who?.id===p.id&&x.kind==="invite");
        return `<div class="so-row">${soAv(p)}<div class="who"><b>${esc(p.name)}</b><small>${p.uex?"UEX: "+esc(p.uex):"Quantum member"}</small></div><div class="acts">${inOrg?`<span class="muted" style="font-size:12px">Member</span>`:sent?`<span class="muted" style="font-size:12px">Invited</span>`:`<button class="btn small primary" data-oginvite="${p.id}">Invite</button>`}</div></div>`; }).join(""):`<div class="muted" style="font-size:12.5px">Nobody by that name on Quantum.</div>`:""}
      ${pend.length?`<div class="k" style="margin-top:6px">Waiting</div>${pend.map(p=>`<div class="so-row">${soAv(p.who)}<div class="who"><b>${esc(p.who?.name||"")}</b><small>${p.kind==="request"?`Asked to join ${soAgo(p.at)}${p.rsi_handle?` · RSI: <a style="cursor:pointer;text-decoration:underline" data-ogurl="https://robertsspaceindustries.com/citizens/${esc(p.rsi_handle)}">${esc(p.rsi_handle)}</a>`:""}${p.message?`: “${esc(p.message)}”`:""}`:`Invited ${soAgo(p.at)}${p.by?` by ${esc(p.by)}`:""}`}</small></div>
        <div class="acts">${p.kind==="request"?`<button class="btn small primary" data-ogreqok="${p.id}" data-yes="1">Accept</button><button class="btn small ghost" data-ogreqok="${p.id}" data-yes="0">Decline</button>`:`<button class="btn small ghost" data-ogcancel="${p.id}">Cancel</button>`}</div></div>`).join("")}`:""}</div>`; }
  for(const r of ranks){ const ms=d.members.filter(m=>m.rank===r.id); if(!ms.length) continue;
    h+=`<div class="og-rank-h">${typeof ogxRankEmblem==="function"?ogxRankEmblem(d,r,16):ogRankIcon(r,18)}${esc(r.name)} <span class="muted">${ms.length}</span></div>`+ms.map(m=>{ const manage=can&&!m.owner&&m.id!==d.me&&(my<0||m.position>my);
      return `<div class="og-mem">${soAvDot(m)}<div class="who"><b><span class="up-name" data-upid="${esc(m.id)}">${esc(m.name)}</span>${m.owner?` <span class="pm-badge esc">Owner</span>`:""}</b><small class="${m.playing?"playing":""}">${esc(soPresence(m))} · joined ${new Date(m.joined*1000).toLocaleDateString([], {day:"numeric",month:"short",year:"numeric"})}</small></div>
        ${manage?`<select class="field" data-ogsetrank="${m.id}">${ranks.filter(x=>my<0||x.position>my).map(x=>`<option value="${x.id}" ${x.id===m.rank?"selected":""}>${esc(x.name)}</option>`).join("")}</select><button class="btn small ghost" data-ogkick="${m.id}">${S.og.arm==="kick"+m.id?"Remove? Click again":"Remove"}</button>`:""}
        ${m.id!==d.me?`<button class="btn small ghost" data-ogchat="${m.id}">Message</button>`:""}</div>`; }).join(""); }
  return h; }
function ogRanksHtml(d){ const perms=new Set(d.perms), can=perms.has("ranks"), my=d.my_position, re=S.og.rankEdit;
  const editor=r=>`<div class="og-rank"><div class="og-form" style="max-width:none"><label class="wide">Rank name<input class="field" data-ogr="name" maxlength="40" value="${esc(r.name||"")}"></label>
      <label class="wide">Requirements to reach this rank<textarea class="field" data-ogr="requirements" maxlength="1000" placeholder="e.g. Own a cargo ship of 96 SCU or more&#10;10 hauling contracts with the org">${esc(r.requirements||"")}</textarea></label>
      ${typeof ogrEditHtml==="function"?ogrEditHtml(d,r):""}
      <div class="wide"><div class="muted" style="font-size:12px;margin-bottom:6px">This rank can manage:</div>${Object.entries(OG_PERM).filter(([k])=>perms.has(k)).map(([k,t])=>`<label class="og-perm"><input type="checkbox" data-ogrp="${k}" ${(r.perms||[]).includes(k)?"checked":""}> ${esc(t)}</label>`).join("")}</div>
      <div class="wide"><div class="pm-photo" style="gap:10px"><div class="og-logo sm" style="width:52px;height:52px">${r.iconData||r.icon?`<img src="${esc(r.iconData||r.icon)}" alt="" style="object-fit:contain">`:"—"}</div>
        <div style="display:flex;flex-direction:column;gap:5px"><b style="font-size:12.5px">Rank picture <span class="muted" style="font-weight:400">(optional: PNG, JPEG or ICO)</span></b>
        <div class="pm-acts"><button class="btn small ${S.og.rankLib?"primary":""}" type="button" data-ogrlibopen="1" aria-expanded="${!!S.og.rankLib}">Default Icons</button><button class="btn small" type="button" data-ogrpick="1">${r.iconData||r.icon?"Upload another":"Upload your own"}</button>${r.iconData||r.icon?`<button class="btn small ghost" type="button" data-ogrnoicon="1">Remove</button>`:""}</div>
        <input type="file" accept=".png,.jpg,.jpeg,.ico,image/png,image/jpeg,image/x-icon,image/vnd.microsoft.icon" data-ogrfile="1" hidden></div></div>
        ${S.og.rankLib&&typeof RANK_ICONS!=="undefined"?`<div class="og-rklib" role="listbox" aria-label="Default rank icons">${[["Enlisted",0,9],["Petty officers",9,16],["Officers",16,26],["Flag officers",26,99]].map(([t,a,z])=>`<div class="og-rklib-k">${t}</div><div class="og-rklib-g">${RANK_ICONS.slice(a,z).map(([id,n])=>`<button type="button" class="og-rklib-i ${r.iconLib===id?"on":""}" role="option" aria-selected="${r.iconLib===id}" data-ogrlib="${id}" title="${esc(n)}">${rkSvg(id,44)}<span>${esc(n)}</span></button>`).join("")}</div>`).join("")}</div>`:""}</div>
      ${S.og.rankErr?`<div class="wide" style="color:#ffb3b3;font-size:12.5px">${esc(S.og.rankErr)}</div>`:""}
      <div class="wide pm-acts"><button class="btn small primary" data-ogrsave="1">Save rank</button><button class="btn small ghost" data-ogrcancel="1">Cancel</button></div></div></div>`;
  const max=d.ranks_max||20, full=d.ranks.length>=max;
  let h=`<div class="pm-top"><h2>Ranks</h2><span class="muted">${d.ranks.length} of ${max} · top to bottom. New members start at the bottom rank.</span>${can?`<span class="spacer" style="flex:1"></span>${full?`<span class="muted" style="font-size:12.5px">The most ranks an org can have is ${max}</span>`:""}<button class="btn small primary" data-ogradd="1" ${full?`disabled title="The most ranks an org can have is ${max}"`:""}>+ Add rank</button>`:""}</div>`;
  if(re&&!re.id) h+=editor(re);
  if(!re&&typeof ogrTopHtml==="function") h+=ogrTopHtml(d);
  h+=`<div class="ogx-ranks">`+d.ranks.map((r,i)=>re&&re.id===r.id?editor(re):`<div class="og-rank ${typeof ogxRankTier==="function"?ogxRankTier(d,r,false):""}"><div class="top">${typeof ogxRankEmblem==="function"?ogxRankEmblem(d,r,28):ogRankIcon(r,30)}<b>${esc(r.name)}</b><span class="muted" style="font-size:12.5px">${r.count} member${r.count===1?"":"s"}</span><span class="spacer" style="flex:1"></span>
      ${can&&(my<0||r.position>my)?`${i>1?`<button class="btn small ghost" data-ogrmove="${r.id}" data-dir="up" title="Move up">↑</button>`:""}${i>0&&i<d.ranks.length-1?`<button class="btn small ghost" data-ogrmove="${r.id}" data-dir="down" title="Move down">↓</button>`:""}<button class="btn small ghost" data-ogredit="${r.id}">Edit</button>${i>0?`<button class="btn small ghost" data-ogrdel="${r.id}">${S.og.arm==="r"+r.id?"Delete? Click again":"Delete"}</button>`:""}`:""}</div>
      ${r.requirements?`<div class="req">${esc(r.requirements)}</div>`:r.criteria?.length?"":`<div class="req muted">No requirements listed.</div>`}
      ${typeof ogrRankHtml==="function"?ogrRankHtml(r):""}
      ${r.perms.length?`<div class="row" style="gap:6px;margin-top:8px;flex-wrap:wrap">${r.perms.map(p=>`<span class="pm-badge esc">Manages ${esc(p)}</span>`).join("")}</div>`:""}</div>`).join("")+`</div>`;
  return h; }
// ---- Calendar: Month (fills the window, five or six weeks as the month needs), Week (a column per day) or Agenda
// (every upcoming event in full). Events are coloured by type; click one and it opens in full at the top of the
// right-hand column, which also has this week's agenda, quick add, which types to show, and who's online.
// Hover a day for + Add, or double-click it. View and filters are kept on this PC.
const OG_KIND_COL={Operation:"#2f8cff",Mining:"#c58bff",Salvage:"#9fb3c8",Trading:"#ff9f5a","Bounty hunting":"#ff6b6b",Racing:"#f2c14e",Training:"#4fd1c5",Social:"#57e39b",Meeting:"#7fd0ff",Other:"#8ea0bf"};
// Each event type's icon: the game's own mobiGlas mission icons (drawn in the type's colour)
const OG_KIND_SVG={
  Operation:['0 0 64 64','<path d="M9.9,7v35.6c0,1.7,0.9,3.2,2.3,4.1l18.6,10.9c0.9,0.5,2,0.5,2.9,0l18.6-10.9c1.4-0.8,2.3-2.4,2.3-4.1V7c0-0.6-0.5-1-1-1H11C10.4,6,9.9,6.5,9.9,7z M35.9,48.9c-1,1-2.2,1.5-3.7,1.5c-1.5,0-2.8-0.5-3.7-1.5c-1-1-1.5-2.2-1.5-3.7c0-1.6,0.5-2.8,1.5-3.8c1-1,2.2-1.4,3.7-1.4c1.5,0,2.8,0.5,3.7,1.4c1,0.9,1.5,2.2,1.5,3.8C37.4,46.7,36.9,47.9,35.9,48.9z M36.8,35.2c0,0.3-0.1,0.4-0.3,0.6C36.4,36,36.1,36,35.9,36h-6.5c-0.3,0-0.4-0.1-0.6-0.2c-0.2-0.2-0.3-0.4-0.3-0.6L27.5,12c0-0.5,0.3-0.8,0.8-0.8H37c0.5,0,0.8,0.3,0.8,0.8L36.8,35.2z"/>'],
  Mining:['0 0 64 64','<polygon points="60.1,63.8 27.3,63.8 35.3,53 48.6,47.8"/><path d="M58.4,43L42.7,20.9l-2.4,2.5l-5-5l2.5-2.5L15.6,0.2l24.1,7.2c5.6,1.7,9.9,6,11.6,11.6L58.4,43z"/><rect x="15.9" y="20.7" transform="matrix(0.7071 0.7071 -0.7071 0.7071 33.3857 -2.2822)" width="7.1" height="36.8"/>'],
  Salvage:['0 0 64 64','<polygon points="37.3,3.9 37.3,13.8 44.3,20.8 39.7,20.8 36.4,24.1 27.5,24.1 24.2,20.8 19.7,20.8 26.7,13.8 26.7,3.9 19.7,3.9 19.7,0 44.3,0 44.3,3.9"/><path d="M16,26.7h5l3.4,3.4L14,40.5v14.2h-2.6L8.5,42.4c-0.7-2.9,0-6,1.8-8.4L16,26.7z"/><path d="M48,26.7h-5l-3.4,3.4L50,40.5v14.2h2.6l2.9-12.2c0.7-2.9,0-6-1.8-8.4L48,26.7z"/><rect x="23.2" y="46.4" width="17.6" height="17.6"/>'],
  Trading:['0 0 16 16','<path d="m8.168 4.354 2.194-1.28c.164-.11.164-.388 0-.5L8.168 1.295a.35.35 0 0 0-.33 0l-2.193 1.28c-.165.11-.165.389 0 .5l2.194 1.279q.165.082.329 0M4.923 6.932l2.229 1.287c.18.09.422-.05.434-.25L7.58 5.405a.36.36 0 0 0-.167-.29L5.185 3.829c-.18-.089-.422.05-.435.25l.006 2.565q.01.186.167.289m6.321-.29.006-2.565c-.013-.2-.254-.339-.435-.25L8.587 5.116a.36.36 0 0 0-.167.289l-.006 2.564c.012.2.254.34.434.25l2.228-1.287a.36.36 0 0 0 .168-.29m-6.826 4.212 2.194-1.28c.164-.11.164-.389 0-.5L4.418 7.795a.35.35 0 0 0-.33 0l-2.193 1.28c-.165.11-.165.389 0 .5l2.194 1.279q.165.083.329 0m-3.245 2.578 2.229 1.287c.18.09.422-.05.434-.25l-.006-2.564a.35.35 0 0 0-.167-.29l-2.228-1.287c-.18-.089-.422.05-.435.25l.006 2.565q.01.186.167.289m6.321-.289.006-2.565c-.013-.2-.254-.339-.435-.25l-2.228 1.288a.35.35 0 0 0-.167.289l-.006 2.564c.012.2.254.34.434.25l2.229-1.287a.35.35 0 0 0 .167-.29m4.424-2.288 2.194-1.28c.164-.11.164-.389 0-.5l-2.194-1.279a.35.35 0 0 0-.33 0l-2.193 1.28c-.165.11-.165.388 0 .5l2.194 1.279q.165.082.329 0m-3.245 2.578 2.229 1.287c.18.09.422-.05.434-.25l-.006-2.564a.36.36 0 0 0-.167-.29l-2.228-1.287c-.18-.089-.422.05-.435.25l.006 2.565q.01.186.167.289m6.321-.289L15 10.578c-.013-.2-.254-.339-.435-.25l-2.228 1.288a.36.36 0 0 0-.167.289l-.006 2.564c.013.2.254.34.434.25l2.228-1.287a.36.36 0 0 0 .168-.29"/>'],
  "Bounty hunting":['0 0 64 64','<path d="M40,41.1c-2.1,0-4.1-0.3-6-0.8v0.1c0,4.7-3.8,8.4-8.4,8.4c-4.7,0-8.4-3.8-8.4-8.4c0-3.4,2-6.3,4.8-7.6C19,29.6,17,25.5,16.3,21H7.7v43h35.7V40.9C42.2,41,41.1,41.1,40,41.1z M40.8,61.6H10.2c0-0.2,0-0.4,0-0.6c0.3-5,4.5-9,9.5-9h11.5c5.1,0,9.2,4,9.5,9C40.8,61.2,40.8,61.4,40.8,61.6z"/><path d="M52.4,15.6c-0.7-5.7-5.3-10.3-11-11V0h-3v4.7c-5.7,0.7-10.3,5.2-11,11h-4.6v3h4.6c0.7,5.7,5.3,10.3,11,11v4.6h3v-4.6c5.7-0.7,10.3-5.3,11-11h4.6v-3H52.4z M41.4,26.6v-3.7h-3v3.7c-4.1-0.6-7.3-3.9-7.9-8h3.7v-3h-3.7c0.6-4.1,3.9-7.3,7.9-7.9v3.6h3V7.7c4.1,0.6,7.3,3.9,8,7.9h-3.6v3h3.6C48.8,22.7,45.6,26,41.4,26.6z"/>'],
  Training:['4 3 60 62','<path d="M21.2,12.1h16.9v2.1H21.2V12.1z M21.2,22.6h8.4v-2.1h-8.4V22.6z M33.8,22.6h12.6v-2.1H33.8V22.6z M21.2,26.8h16.9v-2.1H21.2V26.8z M42.3,26.8h4.2v-2.1h-4.2V26.8z M21.2,31h8.4v-2.1h-8.4V31z M33.8,31h12.6v-2.1H33.8V31z M21.2,35.3h25.2v-2.1H21.2V35.3z M21.2,43.6h4.2v-2.1h-4.2V43.6z M29.6,43.6h16.9v-2.1H29.6V43.6z M21.2,47.9h18.9v-2.1H21.2V47.9z M21.2,52.1h8.4v-2.1h-8.4V52.1z M21.2,56.3h8.4v-2.1h-8.4V56.3z M33.8,56.3H38v-2.1h-4.2V56.3z M60.6,37.8l-1.5-1.6L45.9,49.5l-1.5,4.5l0,0.1l4.5-1.5l13.2-13.2L60.6,37.8z M52.3,54.4v4.7c0,1-0.8,1.9-1.9,1.9H18.1c-1,0-1.9-0.8-1.9-1.9V9.5c0-1,0.8-1.9,1.9-1.9h32.4c1,0,1.9,0.8,1.9,1.9v30.7l2.8-2.9V9.5c0-2.6-2.1-4.7-4.7-4.7H18.1c-2.6,0-4.7,2.1-4.7,4.7v49.6c0,2.6,2.1,4.7,4.7,4.7h32.4c2.6,0,4.7-2.1,4.7-4.7v-7.4L52.3,54.4z"/>'],
  Social:['0 0 22.7 21.3','<path fill-rule="evenodd" d="M19.2,21.3l-2.8-2.8l-7.8,0v-4.3H6.4l-2.8,2.8L0,13.5h0V9.9l0,0V0h17v5v0.7h5.7l0,9.9h0v0h0v2.1h0L19.2,21.3z M15.6,5V1.4H1.4v8.5v1.4v1.4l2.1,2.1l2.1-2.1h2.8V5.7h7.1V5z M15.6,7.1H9.9v5.7h5.7V7.1z M21.3,15.6v-1.4V7.1h-4.3v5.7v1.4h-1.4H9.9V17H17l2.1,2.1l2.1-2.1V15.6z"/>'],
  Meeting:['0 0 64 64','<path d="M49.7,33.7c-7.9,0-14.3,6.4-14.3,14.3c0,7.9,6.4,14.3,14.3,14.3C57.6,62.3,64,55.9,64,48C64,40.1,57.6,33.7,49.7,33.7z M55.9,55.7l-8.1-6.8V36.7h4.3v10.1l6.6,5.5L55.9,55.7z"/><path d="M0,19.3v34.1h28.4c-0.4-1.7-0.6-3.5-0.6-5.3h-6.2v-9.2h8.1c1.7-3.8,4.4-7,7.8-9.3v-5.4h9.2v1.7c1.2-0.2,2.3-0.3,3.5-0.3c0.7,0,1.4,0,2.1,0.1v-6.4H0z M14.8,48H5.6v-9.2h9.2V48z M14.8,33.3H5.6v-9.2h9.2V33.3z M30.7,33.3h-9.2v-9.2h9.2V33.3z"/><polygon points="52.2,5.9 52.2,11.7 0,11.7 0,5.9 7.3,5.9 7.3,1.9 14.6,1.9 14.6,5.9 37.7,5.9 37.7,1.9 45,1.9 45,5.9"/>']};
const ogKindIcon=k=>{ const v=OG_KIND_SVG[k]||OG_KIND_SVG.Operation; return `<svg viewBox="${v[0]}" fill="currentColor" aria-hidden="true">${v[1]}</svg>`; };
const ogKindCol=k=>OG_KIND_COL[k]||OG_KIND_COL.Other;
function ogCalPrefs(oid){ try{ const v=JSON.parse(localStorage.getItem("q-ogcal-"+oid)||"null"); if(v&&typeof v==="object") return {view:["month","week","agenda"].includes(v.view)?v.view:"month",hide:Array.isArray(v.hide)?v.hide:[],mine:!!v.mine}; }catch(_){}
  return {view:"month",hide:[],mine:false}; }
function ogCalPrefsSave(oid,p){ try{ localStorage.setItem("q-ogcal-"+oid,JSON.stringify(p)); }catch(_){} }
const ogDayKey=x=>`${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,"0")}-${String(x.getDate()).padStart(2,"0")}`;
const ogMonday=x=>{ const m=new Date(x.getFullYear(),x.getMonth(),x.getDate()); m.setDate(m.getDate()-((m.getDay()+6)%7)); return m; };
function ogCalHtml(d){ const perms=new Set(d.perms), can=perms.has("events"), now=new Date(), oid=d.org.id, P=ogCalPrefs(oid), view=P.view;
  S.og.month=S.og.month||new Date(now.getFullYear(),now.getMonth(),1); S.og.week=S.og.week||ogMonday(now);
  const hide=new Set(P.hide), all=d.events||[], evs=all.filter(e=>!hide.has(e.kind||"Other")&&(!P.mine||(e.mine&&e.mine!=="no")));
  const byDay={}; for(const e of evs){ const k=ogDayKey(new Date(e.starts*1000)); (byDay[k]=byDay[k]||[]).push(e); }
  for(const k in byDay) byDay[k].sort((a,b)=>a.starts-b.starts);
  const t=x=>new Date(x*1000).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"}), todayK=ogDayKey(now), nowS=now.getTime()/1000;
  const bar=e=>`<div class="og-ev k ${e.mine==="going"?"go":""}" style="--c:${ogKindCol(e.kind)}" data-ogev="${e.id}" title="${esc(e.title)} · ${esc(e.kind||"Other")}${e.location?` · ${esc(e.location)}`:""}"><b>${t(e.starts)}</b>${esc(e.title)}</div>`;
  const addBtn=k=>can?`<button type="button" class="og-dadd" data-ogcaladd="${k}" title="New event on this day">+ Add</button>`:"";
  // the title and the view switch
  const m0=S.og.month, w0=S.og.week, w1=new Date(w0); w1.setDate(w0.getDate()+6);
  const title=view==="week"?`${w0.toLocaleDateString([], {month:"short",day:"numeric"})} – ${w1.toLocaleDateString([], {month:w0.getMonth()===w1.getMonth()?undefined:"short",day:"numeric",year:"numeric"})}`
    :view==="agenda"?"Agenda":m0.toLocaleDateString([], {month:"long",year:"numeric"});
  let h=`<div class="pm-top ogc-top"><h2>${title}</h2>${view==="agenda"?"":`<button class="btn small ghost" data-ogmon="-1" aria-label="Back">←</button><button class="btn small ghost" data-ogmon="0">Today</button><button class="btn small ghost" data-ogmon="1" aria-label="Next">→</button>`}
    <nav class="obk-sub sm ogc-seg" role="tablist" aria-label="Calendar view">${[["month","Month"],["week","Week"],["agenda","Upcoming"]].map(([k,n])=>`<button type="button" role="tab" aria-selected="${view===k}" class="${view===k?"on":""}" data-ogcalv="${k}">${n}</button>`).join("")}</nav>
    <span class="spacer" style="flex:1"></span>${can?`<button class="btn small primary" data-ogevnew="1">+ New event</button>`:""}</div>`;
  if(S.og.evForm) h+=ogEvFormHtml(d);
  let main="";
  if(view==="month"){ const first=new Date(m0.getFullYear(),m0.getMonth(),1), start=ogMonday(first), last=new Date(m0.getFullYear(),m0.getMonth()+1,0);
    const weeks=Math.ceil(((first.getDay()+6)%7+last.getDate())/7), days=[...Array(weeks*7)].map((_,i)=>{ const x=new Date(start); x.setDate(start.getDate()+i); return x; });
    const todayCol=now.getFullYear()===m0.getFullYear()&&now.getMonth()===m0.getMonth()?(now.getDay()+6)%7:-1;
    main=`<div class="ogc-dow">${["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map((x,i)=>`<div class="${i>4?"we":""} ${i===todayCol?"tc":""}">${x}</div>`).join("")}</div>
      <div class="ogc-grid" style="grid-template-rows:repeat(${weeks},minmax(104px,1fr))">${days.map((x,i)=>{ const k=ogDayKey(x), out=x.getMonth()!==m0.getMonth(), E=byDay[k]||[], col=i%7;
        return `<div class="og-day ogc-d ${col>4?"we":""} ${out?"out":""} ${col===todayCol&&!out?"tcol":""} ${k===todayK?"today":""}" data-ogday="${k}"><span class="n">${x.getDate()}</span>${out?"":addBtn(k)}
          ${E.slice(0,3).map(bar).join("")}${E.length>3?`<button type="button" class="ogc-more" data-ogcalday="${k}">+${E.length-3} more</button>`:""}</div>`; }).join("")}</div>`; }
  else if(view==="week"){ const days=[...Array(7)].map((_,i)=>{ const x=new Date(w0); x.setDate(w0.getDate()+i); return x; });
    main=`<div class="ogc-week">${days.map((x,i)=>{ const k=ogDayKey(x), E=byDay[k]||[];
      return `<div class="ogc-wd ${i>4?"we":""} ${k===todayK?"today":""}" data-ogday="${k}"><div class="ogc-wh"><span>${x.toLocaleDateString([], {weekday:"short"})}</span><b>${x.getDate()}</b>${addBtn(k)}</div>
        ${E.map(e=>`<div class="ogc-wev ${e.mine==="going"?"go":""}" style="--c:${ogKindCol(e.kind)}" data-ogev="${e.id}"><div class="tm">${t(e.starts)} – ${t(e.starts+(e.minutes||60)*60)}</div><b>${esc(e.title)}</b>
          <small>${esc(e.kind||"Other")}${e.location?` · ${esc(e.location)}`:""}</small><small>${e.going.length} going${e.max?` of ${e.max}`:""}${e.mine==="going"?" · you're going":""}</small></div>`).join("")||`<div class="ogc-wempty">${can?"Double-click to add":"Nothing planned"}</div>`}</div>`; }).join("")}</div>`; }
  else { const up=evs.filter(e=>e.starts+(e.minutes||60)*60>nowS).sort((a,b)=>a.starts-b.starts), g={};
    for(const e of up){ const k=ogDayKey(new Date(e.starts*1000)); (g[k]=g[k]||[]).push(e); }
    main=up.length?`<div class="ogc-agenda">${Object.entries(g).map(([k,L])=>{ const x=new Date(L[0].starts*1000);
        return `<div class="ogc-ad"><div class="ogc-adh">${k===todayK?"Today · ":""}${x.toLocaleDateString([], {weekday:"long",day:"numeric",month:"long"})}</div>${L.map(e=>ogEvCard(e,d)).join("")}</div>`; }).join("")}</div>`
      :`<div class="ogc-emptybig"><b>Nothing planned yet.</b><span>${can?"Press + New event, pick a Quick add on the right, or double-click a day in Month view.":"When your org plans something, it shows up here."}</span></div>`; }
  // the right-hand column
  const sel=S.og.ev&&all.find(e=>e.id===S.og.ev);
  const wkEnd=nowS+7*86400, wk=evs.filter(e=>e.starts+(e.minutes||60)*60>nowS&&e.starts<wkEnd).sort((a,b)=>a.starts-b.starts), wg={};
  for(const e of wk){ const k=ogDayKey(new Date(e.starts*1000)); (wg[k]=wg[k]||[]).push(e); }
  const kinds=[...new Set([...(d.kinds||[]),...all.map(e=>e.kind||"Other")])];
  const on=(d.members||[]).filter(m=>typeof ogxStatus==="function"?ogxStatus(m).on:m.online);
  const side=`${sel&&view!=="agenda"?`<div class="ogc-sel"><div class="ogc-k">Event<button type="button" class="ogc-x" data-ogevx="1" aria-label="Close">×</button></div>${ogEvCard(sel,d)}</div>`:""}
    <div class="ogc-card"><div class="ogc-k">This week <i>${new Date().toLocaleDateString([], {month:"short",day:"numeric"})} – ${new Date(wkEnd*1000).toLocaleDateString([], {month:"short",day:"numeric"})}</i></div>
      ${wk.length?Object.entries(wg).map(([k,L])=>`<div class="ogc-agd">${k===todayK?"Today":new Date(L[0].starts*1000).toLocaleDateString([], {weekday:"long",day:"numeric"})}</div>${L.map(e=>`<div class="ogc-agi ${S.og.ev===e.id?"sel":""}" style="--c:${ogKindCol(e.kind)}" data-ogev="${e.id}"><div class="tm">${t(e.starts)}</div><div><b>${esc(e.title)}</b><small>${ogDur(e.minutes||60)} · ${e.going.length} going${e.max?` of ${e.max}`:""}${e.mine==="going"?` <span class="ogc-pill">Going</span>`:e.mine==="invited"?` <span class="ogc-pill inv">Invited</span>`:""}</small></div></div>`).join("")}`).join("")
        :`<div class="ogc-none">Nothing in the next 7 days.</div>`}</div>
    ${can?`<div class="ogc-card"><div class="ogc-k">Quick add</div><div class="ogc-qa">${["Operation","Mining","Salvage","Trading","Bounty hunting","Training","Social","Meeting"].filter(k=>kinds.includes(k)).map(k=>`<button type="button" data-ogqa="${esc(k)}"><em style="--c:${ogKindCol(k)}">${ogKindIcon(k)}</em>${esc(k)}</button>`).join("")}</div></div>`:""}
    <div class="ogc-card"><div class="ogc-k">Show</div><div class="ogc-flt">${kinds.map(k=>`<button type="button" class="fchip" data-ogcalk="${esc(k)}" aria-pressed="${!hide.has(k)}"><i style="background:${ogKindCol(k)}"></i>${esc(k)}</button>`).join("")}
      <button type="button" class="fchip" data-ogcalmine="1" aria-pressed="${P.mine}"><i style="background:#57e39b"></i>Only mine</button></div></div>
    <div class="ogc-card"><div class="ogc-k">Online now <i>${on.length}</i></div>${on.length?(typeof ogxOnlineRows==="function"?ogxOnlineRows(d,on):""):`<div class="ogc-none">Nobody's online right now.</div>`}</div>`;
  return h+`<div class="ogc-wrap ${view}"><div class="ogc-main">${main}</div><aside class="ogc-side">${side}</aside></div>`; }
// ---- An op's pay and goals (Calendar › event). Pay: none, a share of the earnings (the org's cut, the rest split
// evenly or by role), a fixed payment each, or a rate per hour each. Goals: what the op is out to do, with a target.
const OG_ROLES_MORE=["Captain","Pilot","Co-pilot","Gunner","Turret","Weapon Operator","Engineer","Systems Operator","Cargo","Tractor & Mining Operator","Medic","Trainer","Crew","Guest","Other"];
const ogAuec=n=>`${Math.round(+n||0).toLocaleString()} aUEC`;
function ogPayFormHtml(f){ const p=f.pay||{type:"none"}, t=p.type||"none", gl=f.goals||[];
  const rp=(p.roles||[]), used=(+p.org_pct||0)+rp.reduce((a,r)=>a+(+r.pct||0),0), left=100-used;
  const hrs=(f.minutes||60)/60;
  return `<div class="wide og-paybox"><div class="og-payh"><b>Pay</b><span class="muted">What people earn for this op (aUEC)</span></div>
    <div class="og-paytypes">${[["none","No pay set"],["percent","Share of Earnings (%)"],["fixed","Fixed payment"],["hourly","Rate per hour"]].map(([k,l])=>`<button type="button" class="btn small ${t===k?"primary":"ghost"}" data-ogpayt="${k}">${l}</button>`).join("")}</div>
    ${t==="percent"?`<div class="og-payrow"><label>The org's cut<span class="og-pin"><input class="field" type="number" min="0" max="100" data-ogpay="org_pct" value="${esc(p.org_pct??10)}"><i>%</i></span></label>
        <div class="muted" style="font-size:12px;align-self:end;padding-bottom:8px">${rp.length?`Shares by role below. ${left>0?`The last ${left}% is split evenly between everyone going.`:left<0?`<span style="color:#ffb3b3">That's ${-left}% over 100%.</span>`:""}`:`The rest (${100-(+p.org_pct||0)}%) is split evenly between everyone going.`}</div></div>
      ${rp.map((r,i)=>`<div class="og-payrole"><input class="field" data-qlist="og-roles" data-ogpayr="${i}" data-k="role" value="${esc(r.role||"")}" placeholder="Role, e.g. Pilot"><span class="og-pin"><input class="field" type="number" min="0" max="100" data-ogpayr="${i}" data-k="pct" value="${esc(r.pct??"")}"><i>%</i></span><span class="muted">each</span><button type="button" class="btn small ghost" data-ogpayrdel="${i}" aria-label="Remove">×</button></div>`).join("")}
      <button type="button" class="btn small ghost" data-ogpayradd="1">+ Share by role</button>`
    :t==="fixed"||t==="hourly"?`<div class="og-payrow"><label>${t==="fixed"?"Each person gets":"Each person gets per hour"}<span class="og-pin"><input class="field" type="number" min="0" step="1000" data-ogpay="amount" value="${esc(p.amount??"")}" placeholder="e.g. ${t==="fixed"?"250000":"50000"}"><i>aUEC</i></span></label>
        ${t==="hourly"&&p.amount?`<div class="muted" style="font-size:12px;align-self:end;padding-bottom:8px">About ${ogAuec(p.amount*hrs)} each for ${ogDur(f.minutes||60)}</div>`:""}</div>`:""}
    ${t!=="none"?`<label style="margin-top:8px">Pay note (optional)<input class="field" data-ogpay="note" maxlength="200" value="${esc(p.note||"")}" placeholder="e.g. Paid out at Area 18 after the run, from the org bank"></label>`:""}</div>
  <div class="wide og-paybox og-goals"><div class="og-payh"><b>Goals</b><span class="muted">What the op is out to do, and how much of it</span></div>
    ${gl.length?`<div class="og-glist">${gl.map((g,i)=>`<div class="og-gcard"><span class="og-gnum" aria-hidden="true">${i+1}</span>
      <input class="field og-gtext" data-ogg="${i}" data-k="text" maxlength="120" value="${esc(g.text||"")}" placeholder="What's the goal? e.g. Fill the Hull C with Agricium" aria-label="Goal ${i+1}">
      <div class="og-gtarget"><input class="field" type="number" min="0" data-ogg="${i}" data-k="target" value="${esc(g.target??"")}" placeholder="Target" aria-label="Target">
        <select class="field" data-ogg="${i}" data-k="unit" aria-label="Unit">${[...new Set(["",...OG_GOAL_UNITS,...(g.unit&&!OG_GOAL_UNITS.includes(g.unit)?[g.unit]:[])])].map(u=>`<option value="${esc(u)}" ${(g.unit||"")===u?"selected":""}>${u?esc(u):"No unit"}</option>`).join("")}</select></div>
      <button type="button" class="og-gx" data-ogggdel="${i}" title="Remove this goal" aria-label="Remove goal ${i+1}">×</button></div>`).join("")}</div>`
      :`<div class="og-gempty">No goals yet. Start from one below, or write your own.</div>`}
    <div class="og-gquick">${OG_GOAL_PRESETS.map(([t],k)=>`<button type="button" class="fchip" data-oggq="${k}">+ ${esc(t)}</button>`).join("")}<button type="button" class="fchip og-gcustom" data-oggadd="1">+ Custom goal</button></div></div>`; }
// Goals: the units to pick from, and quick starts (a goal's words and its unit; you add the target)
const OG_GOAL_UNITS=["aUEC","SCU","Kills","Contracts","Hours"];
const OG_GOAL_PRESETS=[["Haul cargo","SCU"],["Mine ore","SCU"],["Earn aUEC","aUEC"],["Bounty kills","Kills"],["Complete contracts","Contracts"],["Fly together","Hours"]];
// Every role to pick from: the standard ones, the org's own (the server lists every role its events have used), and
// any you've used here yourself, so a role typed once is there to click from after
function ogRoleList(d){ let mine=[]; try{ mine=JSON.parse(localStorage.getItem("q-og-roles-"+d.org?.id)||"[]"); }catch(_){}
  const seen=new Set(), out=[]; for(const r of [...OG_ROLES_MORE,...(d.roles||[]),...mine]){ const k=String(r||"").trim(); if(k&&!seen.has(k.toLowerCase())){ seen.add(k.toLowerCase()); out.push(k); } } return out; }
function ogRoleKeep(oid,roles){ try{ const k="q-og-roles-"+oid, have=JSON.parse(localStorage.getItem(k)||"[]");
  localStorage.setItem(k,JSON.stringify([...new Set([...roles.map(r=>String(r||"").trim()).filter(r=>r&&!OG_ROLES_MORE.some(x=>x.toLowerCase()===r.toLowerCase())),...have])].slice(0,60))); }catch(_){} }
function ogPayText(p,minutes){ if(!p||p.type==="none") return "";
  if(p.type==="percent"){ const rs=p.roles||[], used=(+p.org_pct||0)+rs.reduce((a,r)=>a+(+r.pct||0),0);
    return [p.org_pct?`${p.org_pct}% to the org`:"",...rs.map(r=>`${esc(r.role)} ${r.pct}% each`),rs.length?(used<100?`${100-used}% split evenly`:""):`${100-(+p.org_pct||0)}% split evenly`].filter(Boolean).join(" · "); }
  if(p.type==="fixed") return `${ogAuec(p.amount)} each`;
  if(p.type==="hourly") return `${ogAuec(p.amount)} per hour each${minutes?` (about ${ogAuec(p.amount*minutes/60)})`:""}`; return ""; }
function ogPayGoalsHtml(e){ const pt=ogPayText(e.pay,e.minutes), gl=e.goals||[]; if(!pt&&!gl.length) return "";
  return `<div class="og-paysum">${pt?`<div class="pay"><span class="og-payic">${typeof OBK_ICON!=="undefined"?OBK_ICON.coin:"¤"}</span><b>Pay</b> ${pt}${e.pay?.note?`<small>${esc(e.pay.note)}</small>`:""}</div>`:""}
    ${gl.length?`<div class="goals"><b>Goals</b>${gl.map(g=>`<span class="og-goal">◎ ${esc(g.text)}${g.target?` <i>${(+g.target).toLocaleString()}${g.unit?" "+esc(g.unit):""}</i>`:""}</span>`).join("")}</div>`:""}</div>`; }
// ---- Org Fleet ships for an event's seats: can it be booked then, and if not, why. hard: can't (the owner doesn't
// allow events, or it's on another event at the same time); else a note worth knowing (lent out, not ready, outside
// the hours its owner set). Same checks as the server's _book_check.
function ogShipFit(d,s,start,minutes,eid){ const fl=S.og.fl, end=start+(minutes||60)*60;
  if(!(s.perms||[]).includes("events")&&s.owner!==fl?.me) return {hard:true,why:"its owner doesn't allow events"};
  const clash=(d.events||[]).find(e=>e.id!==eid&&e.starts<end&&e.starts+(e.minutes||60)*60>start&&(e.slots||[]).some(x=>x.fleet_ship===s.id));
  if(clash) return {hard:true,why:`booked for ${clash.title}`};
  if(s.loan&&(!s.loan.due||s.loan.due>start)) return {why:"loaned out then"};
  if((s.status||"ready")!=="ready") return {why:(OFL_STATUS?.[s.status]?.[0]||s.status).toLowerCase()};
  if(typeof oflFreeAt==="function"&&!oflFreeAt(s.sched,start,minutes)) return {why:"outside its owner's hours"};
  return {}; }
function ogEvWhen(){ const f=S.og.evForm, el=document.querySelector('#og-panel [data-oge="when"]'), m=document.querySelector('#og-panel [data-oge="minutes"]');
  const t=el?new Date(el.value).getTime()/1000:f.starts; return {start:isNaN(t)?(f.starts||Date.now()/1000):t,minutes:m?+m.value:(f.minutes||60)}; }
function ogWhoSelHtml(d,x,i){ const M=[...(d.members||[])].sort((a,b)=>(!!b.online-!!a.online)||a.name.localeCompare(b.name)), cur=x.assign?.[0]||"";
  const seated=(x.people||[]).map(p=>p.name).filter(Boolean);
  return `<select class="field" data-ogs="${i}" data-k="assign" title="${seated.length?`In this seat: ${esc(seated.join(", "))}`:"Put someone in this seat now, online or not"}"><option value="">${seated.length?`✓ ${esc(seated.join(", "))}`:"Anyone"}</option>
    ${M.map(m=>`<option value="${esc(m.id)}" ${cur===m.id?"selected":""}>${m.online?"● ":"○ "}${esc(m.name)}</option>`).join("")}</select>`; }
// People on the event from the form, online or not: going, or invited (they answer themselves)
function ogEvPeopleHtml(d){ const f=S.og.evForm, P=f.people||[], have=new Set([...(f.invited_ids||[]),...P.map(p=>p.member),d.me]), q=(S.og.evPQ||"").trim().toLowerCase();
  const name=id=>(d.members||[]).find(m=>m.id===id)?.name||"?";
  const res=q?(d.members||[]).filter(m=>!have.has(m.id)&&m.name.toLowerCase().includes(q)).slice(0,8):[];
  const on=(d.members||[]).filter(m=>m.online&&!have.has(m.id));
  return `<div class="wide og-paybox og-evpeople"><div class="og-payh"><b>People</b><span class="muted">Add anyone in the org, online or not. They get a message and the event shows in their calendar.</span></div>
    ${P.length?`<div class="og-evp-l">${P.map((p,i)=>`<span class="og-evp ${p.status}">${esc(name(p.member))}<select data-ogevps="${i}"><option value="invited" ${p.status==="invited"?"selected":""}>Invited</option><option value="going" ${p.status==="going"?"selected":""}>Going</option></select><a data-ogevpx="${i}" title="Remove">×</a></span>`).join("")}</div>`:""}
    ${(f.invited_ids||[]).length?`<div class="muted" style="font-size:12px">Already on it: ${esc([...(f.going||[]),...(f.maybe||[]),...(f.invited||[])].join(", "))}</div>`:""}
    <div class="og-evp-add"><input class="field" id="og-evp-q" placeholder="Search members to add" value="${esc(S.og.evPQ||"")}" autocomplete="off">
      ${on.length?`<button type="button" class="btn small ghost" data-ogevpon="1">+ Everyone online (${on.length})</button>`:""}<button type="button" class="btn small ghost" data-ogevpall="1">+ Everyone (${(d.members||[]).filter(m=>!have.has(m.id)).length})</button></div>
    ${res.length?`<div class="og-evp-res">${res.map(m=>`<button type="button" class="og-evp-r" data-ogevpadd="${esc(m.id)}">${soAvDot(m)}<b>${esc(m.name)}</b><small>${m.online?"Online":"Offline"}</small></button>`).join("")}</div>`:q?`<div class="muted" style="font-size:12px">Nobody else by that name.</div>`:""}</div>`; }
// ---- Where an event is: a place in the game (members can put it on their route from the event), or your own words.
// Plus an optional custom location (+ Custom location): coordinates that travel with the event (where you are now,
// one of your waypoints, or pasted coordinates), which members save as a waypoint and route to.
const OG_NAV_IC=`<svg class="og-navic" viewBox="0 0 64 64" fill="currentColor" aria-hidden="true"><path d="M45.7,10.5C42.1,6.4,37,4.4,32,4.4s-10.1,2-13.7,6.1C13,16.3,12.2,24.8,16,31.7l16,28.1l16-28.1c1.6-2.8,2.4-5.9,2.4-9.1C50.4,18.4,48.8,13.9,45.7,10.5z M32,34.3c-6.3,0-11.5-5.3-11.5-11.5S25.7,11.3,32,11.3s11.5,5.3,11.5,11.5C43.5,29.3,38.3,34.3,32,34.3z"/></svg>`;
const ogPlaceOf=n=>{ const L=S.locMap?.[String(n||"").trim()]; return L&&(L.pos||L.source==="user")?L:null; };
const ogWpWhere=w=>w?(w.b?`on ${w.b}, ${w.s}`:`in space, ${w.s}`):"";
function ogPlacesList(){ return (S.locs||[]).filter(L=>(L.source==="db"&&L.pos&&L.type!=="om"&&L.type!=="lpoint")||L.source==="user")
  .sort((a,b)=>(b.source==="user")-(a.source==="user")||a.name.localeCompare(b.name)).slice(0,5000)
  .map(L=>`<option value="${esc(L.name)}" label="${esc(L.source==="user"?"Your waypoint":[L.body,L.system].filter(Boolean).join(" · "))}">`).join(""); }
// A note under Where only when it adds something: one of your own waypoints, or words that aren't a place in the game
function ogWhereHint(v){ v=String(v||"").trim(); const L=ogPlaceOf(v), f=S.og.evForm||{};
  if(!v||(L&&L.source!=="user")) return "";
  if(L) return `One of your waypoints: others only get its coordinates if you <button type="button" class="og-lnk" data-ogmeet="waypoint">share it as a custom location</button>.`;
  return f.waypoint?"":`Not a marked place in the game. Add a custom location so members can find it.`; }
function ogMeetHtml(f){ const w=f.waypoint;
  if(w) return `<div class="c4 og-meet-on">${OG_NAV_IC}<div><b>Custom location</b><small>${esc(ogWpWhere(w))} · shared with everyone invited</small></div><button type="button" class="btn small ghost" data-ogmeetx="1">Remove</button></div>`;
  if(!f.meetOpen) return `<div class="c4"><button type="button" class="btn small ghost og-meet-add" data-ogmeetopen="1">+ Custom location</button></div>`;
  const mine=(S.locs||[]).filter(L=>L.source==="user").sort((a,b)=>a.name.localeCompare(b.name));
  return `<div class="c4 og-meet"><div class="og-meet-h"><b>Custom location</b><small>Coordinates everyone invited can save as a waypoint and put on their route.</small><button type="button" class="ogc-x" data-ogmeetopen="0" aria-label="Close">×</button></div>
    <div class="og-meet-acts"><button type="button" class="btn small og-meet-here" data-ogmeet="here" title="Your last /showlocation in game">${OG_NAV_IC}Where I am now</button>
      <select class="field" data-ogmeetwp="1" aria-label="Select a waypoint" ${mine.length?"":"disabled"}><option value="">${mine.length?"Select a waypoint…":"No saved waypoints yet"}</option>${mine.map(L=>`<option value="${esc(L.name)}">${esc(L.name)}${L.body?` · ${esc(L.body)}`:""}</option>`).join("")}</select></div>
    <div class="og-meet-c"><input class="field" data-ogmeetc="1" placeholder="Paste coordinates from a /showlocation, x y z, or Daymar 12.5, -40.2" autocomplete="off" spellcheck="false"><button type="button" class="btn small" data-ogmeet="coords">Use</button></div></div>`; }
// On an event: put the place on your route, and save the custom location as your waypoint (then route to it)
function ogEvWhereHtml(e){ const L=ogPlaceOf(e.location), w=e.waypoint;
  if(!L&&!w) return "";
  return `<div class="og-evwhere">${L?`<button type="button" class="btn small ghost" data-ogroute="${esc(L.name)}" title="Put ${esc(L.name)} on your route">◆ ${esc(L.name)} · Add to route</button>`:""}
    ${w?`<button type="button" class="btn small og-meet-btn" data-ogmeetsave="${e.id}" title="Save the custom location (${esc(ogWpWhere(w))}) to your waypoints and put it on your route">${OG_NAV_IC}Custom location ${esc(ogWpWhere(w))} · Save &amp; route</button>`:""}</div>`; }
// Ships for a seat: one search box. The Org Fleet's ships come first (free then, check first, can't be booked),
// then any ship in the game; or type one that isn't listed.
const ogFleetShipLabel=(fl,s)=>`${s.nickname||s.full||s.name} · ${oflPerson(fl,s.owner).name}'s`;
function ogShipOptsHtml(d){ const fl=S.og.fl&&!S.og.fl.error?S.og.fl:null; let h="";
  if(fl&&fl.ships.length){ const {start,minutes}=ogEvWhen();
    const L=fl.ships.map(s=>({s,fit:ogShipFit(d,s,start,minutes,S.og.evForm?.id)})).sort((a,b)=>(!!a.fit.hard-!!b.fit.hard)||(!!a.fit.why-!!b.fit.why)||(a.s.full||a.s.name).localeCompare(b.s.full||b.s.name));
    h+=L.map(({s,fit})=>`<option value="${esc(ogFleetShipLabel(fl,s))}" data-id="${s.id}" data-g="Org Fleet" data-sub="${esc(fit.hard?`Can't be booked: ${fit.why}`:fit.why?`Check first: ${fit.why}`:"Free then")}" ${fit.hard?'data-off="1"':""}>`).join(""); }
  const names=[...new Set((S.veh||[]).filter(v=>!v.concept).map(v=>v.full||v.name).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
  return h+names.map(n=>`<option value="${esc(n)}" data-g="Any ship">`).join(""); }

// The event form: numbered sections down the left (basics, details, pay & goals, ships & roles, people) and, on the
// right, a summary of the event as it stands, the save buttons and who's online / which ships are ready. The summary
// redraws as you type (ogEvSumRefresh).
function ogEvSumHtml(v){ const f=S.og.evForm||{}, st=new Date(v.start*1000), ok=!isNaN(st), en=new Date((v.start+(v.minutes||60)*60)*1000);
  const t=x=>x.toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"}), pl=(n,w)=>`${n} ${w}${n===1?"":"s"}`;
  const slots=f.slots||[], seats=slots.reduce((a,x)=>a+(+x.seats||1),0), ships=new Set(slots.filter(x=>x.ship||x.fleet_ship).map(x=>x.g||x.fleet_ship||x.ship)).size;
  const pay=ogPayText(f.pay,v.minutes), goals=(f.goals||[]).filter(g=>(g.text||"").trim()).length, ppl=(f.people||[]).length+(f.invited_ids||[]).length;
  const row=(k,val,dim)=>`<div class="r"><span>${k}</span><b class="${dim?"dim":""}">${val}</b></div>`;
  return `<div class="og-evsum-k">${esc(v.kind||"Event")}</div><div class="og-evsum-t">${v.title?esc(v.title):`<i>Untitled event</i>`}</div>
    <div class="og-evsum-when">${ok?`<b>${st.toLocaleDateString([], {weekday:"long",day:"numeric",month:"long"})}</b><span>${t(st)} – ${t(en)} · ${ogDur(v.minutes||60)}</span>`:`<b>Pick when it starts</b>`}</div>
    ${row("Where",v.location?esc(v.location):"Not set",!v.location)}${f.waypoint?row("Custom location",esc(ogWpWhere(f.waypoint))):""}${row("Spots",v.max?esc(v.max):"No limit",!v.max)}
    ${row("Pay",pay||"None set",!pay)}${row("Goals",goals?pl(goals,"goal"):"None",!goals)}
    ${row("Seats",seats?`${pl(seats,"seat")}${ships?` · ${pl(ships,"ship")}`:""}`:"None",!seats)}${row("People",ppl?`${ppl} invited`:"Nobody yet",!ppl)}
    ${row("Shown",v.pub?"Members + public page":"Members only")}`; }
function ogEvSumRefresh(P){ const box=P.querySelector(".og-evsum"); if(!box||!S.og.evForm) return; const g=k=>P.querySelector(`[data-oge="${k}"]`)?.value||"";
  box.innerHTML=ogEvSumHtml({title:g("title").trim(),kind:g("kind"),start:new Date(g("when")).getTime()/1000,minutes:+g("minutes")||60,max:g("max"),location:g("location").trim(),pub:!!P.querySelector("[data-ogepub]")?.checked}); }
function ogShipCellHtml(x,i,sub){ const fl=S.og.fl&&!S.og.fl.error?S.og.fl:null;
  if(sub) return `<div class="og-shipnone same">↳ Same ship</div>`;
  if(!(x.g||x.ship||x.fleet_ship)) return `<div class="og-shipnone">No ship · a role on its own</div>`;
  const fs=x.fleet_ship&&fl?oflShip(fl,x.fleet_ship):null;
  return `<div class="og-shipcell"><input class="field" data-qlist="og-shipsel" data-ogs="${i}" data-k="shipq" value="${esc(fs?ogFleetShipLabel(fl,fs):x.ship||"")}" placeholder="Search the Org Fleet or any ship, or type one" autocomplete="off" spellcheck="false">${fs?`<span class="og-fleettag">Org Fleet</span>`:""}</div>`; }
function ogEvFormHtml(d){ const f=S.og.evForm, pad=n=>String(n).padStart(2,"0"), dt=new Date((f.starts||Date.now()/1000+86400)*1000);
  const local=`${dt.getFullYear()}-${pad(dt.getMonth()+1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
  const sec=(n,t,sub,body)=>`<section class="og-evf-sec"><div class="og-evf-sh"><span class="og-evf-n">${n}</span><div><b>${t}</b><small>${sub}</small></div></div>${body}</section>`;
  const acts=`<button class="btn small ghost" data-ogecancel="1">Cancel</button><button class="btn small primary" data-ogesave="1">${f.id?"Save event":"Add to calendar"}</button>`;
  const slots=`${(f.slots||[]).length?`<div class="og-slotrow og-sloth"><span>Ship</span><span>Role</span><span>Seats</span><span>Who</span><span></span><span></span></div>`:`<div class="og-evf-none">No seats yet. Add a ship to give people seats on it, or a role without a ship.</div>`}
      ${(f.slots||[]).map((x,i,a)=>{ const sub=x.g&&i>0&&a[i-1].g===x.g, last=x.g&&!(a[i+1]&&a[i+1].g===x.g);
        return `<div class="og-slotrow ${sub?"sub":""}">${ogShipCellHtml(x,i,sub)}<input class="field" data-qlist="og-roles" data-ogs="${i}" data-k="role" value="${esc(x.role||"")}" maxlength="30" placeholder="Pick or type a role"><input class="field" type="number" min="1" max="100" data-ogs="${i}" data-k="seats" value="${x.seats||1}">${ogWhoSelHtml(d,x,i)}<button class="btn small ghost og-xbtn" data-ogsdel="${i}" title="Remove" aria-label="Remove">×</button>${last?`<button class="btn small og-xbtn" type="button" data-ogsmore="${i}" title="Add another role on this ship" aria-label="Add another role on this ship">+</button>`:"<span></span>"}</div>`; }).join("")}
      <datalist id="og-roles">${ogRoleList(d).map(r=>`<option value="${esc(r)}">`).join("")}</datalist>
      <datalist id="og-shipsel">${ogShipOptsHtml(d)}</datalist>
      <div class="og-evf-adds"><button class="btn small" type="button" data-ogsship="1">+ Add a ship</button><button class="btn small ghost" type="button" data-ogsadd="1">+ Add a role without a ship</button></div>`;
  return `<div class="pm-box ogx-evform og-evf">
    <div class="og-evf-top"><div><div class="k">${f.id?"Edit event":"New event"}</div><h3>${f.id?esc(f.title||"Edit event"):"Schedule an Event or Operation"}</h3></div><div class="og-evf-acts">${acts}</div></div>
    <div class="og-evf-grid"><div class="og-evf-main">
      ${sec(1,"The basics","What it is, when and where",`<div class="og-evf-f">
        <label class="c4">Title<input class="field" data-oge="title" maxlength="80" value="${esc(f.title||"")}" placeholder="e.g. Pyro convoy run"></label>
        <label>Type<select class="field" data-oge="kind">${(d.kinds||[]).map(k=>`<option ${f.kind===k?"selected":""}>${esc(k)}</option>`).join("")}</select></label>
        <label>Starts (your time)${qdtHtml('data-oge="when"',local)}</label>
        <label>Length<select class="field" data-oge="minutes">${[30,60,90,120,180,240,360,480].map(m=>`<option value="${m}" ${(f.minutes||60)===m?"selected":""}>${ogDur(m)}</option>`).join("")}</select></label>
        <label><span>Spots <span class="og-opt">optional</span></span><input class="field" type="number" min="1" data-oge="max" value="${esc(f.max??"")}" placeholder="No limit"></label>
        <label class="c4">Where<input class="field" data-oge="location" list="og-places" maxlength="80" value="${esc(f.location||"")}" placeholder="Pick a place in the game, or type your own (e.g. Pyro Gateway, Area 18 hangar)" autocomplete="off"></label>
        <datalist id="og-places">${ogPlacesList()}</datalist>
        <div class="c4 og-where">${ogWhereHint(f.location)}</div>
        ${ogMeetHtml(f)}
        <label class="c4 og-pubchk"><input type="checkbox" data-ogepub="1" ${f.public?"checked":""}><span><b>Show on public page</b><small>People outside the org see its title, time, place, details and how many are going (never who).</small></span></label></div>`)}
      ${sec(2,"Details","Provide information relating to the event or operation",`<textarea class="field og-evf-desc" data-oge="description" maxlength="3000" placeholder="Gear, Consumables, Ships, or other pertinent information">${esc(f.description||"")}</textarea>`)}
      ${sec(3,"Pay &amp; goals","Information relating to the pay and goals for this operation or event",`<div class="og-evf-pg">${ogPayFormHtml(f)}</div>`)}
      ${sec(4,"Ships &amp; roles","Optional: seats people take themselves, or that you assign",slots)}
      ${sec(5,"Invitations","Send out an invitation to anyone in the org. They will receive a message about this event and it will show up in their calendar.",ogEvPeopleHtml(d))}
    </div><aside class="og-evf-side"><div class="og-evf-card"><div class="og-evf-ck">Summary</div>
        <div class="og-evsum">${ogEvSumHtml({title:f.title||"",kind:f.kind||"Operation",start:dt.getTime()/1000,minutes:f.minutes||60,max:f.max,location:f.location||"",pub:!!f.public})}</div>
        <button type="button" class="btn small ghost og-evf-prev" data-ogevprev="1">Preview invitation</button>
        <div class="og-evf-acts">${acts}</div></div>${ogxEvHelp(d)}</aside></div></div>`; }
// What each person invited gets in Messages: the notice, with the event as a card (the same card a shared event
// shows), drawn from what's in the form now
function ogEvPreviewOpen(P){ const f=S.og.evForm, d=S.og.data; if(!f||!d) return; const g=k=>P.querySelector(`[data-oge="${k}"]`)?.value??"";
  const start=new Date(g("when")).getTime()/1000||f.starts||Date.now()/1000, title=g("title").trim()||"Untitled event", o=d.org||{};
  // the same words the server sends (orgs.py, event/save)
  const utc=new Date(start*1000), W=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"], M=["January","February","March","April","May","June","July","August","September","October","November","December"], p2=n=>String(n).padStart(2,"0");
  const when=`${W[utc.getUTCDay()]}, ${M[utc.getUTCMonth()]} ${utc.getUTCDate()} at ${p2(utc.getUTCHours())}:${p2(utc.getUTCMinutes())} UTC`;
  const going=(f.people||[]).filter(x=>x.status==="going").length;
  const m={id:0,mine:false,read:false,body:`You're invited to the ${title} on ${when}. Please let us know if you will be in attendance.`,
    card:{kind:"share_event",org:{id:o.id,name:o.name,tag:o.tag,logo:o.logo},member:true,event:0,title,type:g("kind")||f.kind,starts:start,minutes:+g("minutes")||60,
      location:g("location").trim(),description:g("description").trim().slice(0,300),going,max:+g("max")||null,mine:null,pay:f.pay&&f.pay.type!=="none"?f.pay:null,
      goals:(f.goals||[]).filter(x=>(x.text||"").trim()),waypoint:f.waypoint||null}};
  S.so=S.so||{}; const keep=S.so.conv, me=(d.members||[]).find(x=>x.id===d.me)?.name||"you"; S.so.conv={with:{name:me}};
  let card=""; try{ card=typeof soShareHtml==="function"?soShareHtml(m,"just now"):""; } finally { S.so.conv=keep; }
  let box=document.getElementById("og-invprev"); if(!box){ box=Object.assign(document.createElement("div"),{id:"og-invprev",className:"pf-modal"}); document.body.appendChild(box);
    box.addEventListener("mousedown",e=>{ if(e.target===box) box.remove(); }); }
  box.innerHTML=`<div class="pf-box og-invprev" role="dialog" aria-modal="true" aria-labelledby="og-invprev-t"><div class="pf-head"><b id="og-invprev-t">Invitation preview</b><button class="btn small ghost" data-invx="1" aria-label="Close">✕</button></div>
    <div class="og-invprev-sub">This is what the invitation will look like when sent out.</div>
    <div class="og-invprev-chat">${card||`<div class="so-b">${esc(m.body)}</div>`}</div>
    <div class="og-invprev-acts"><button class="btn small ghost" data-invx="1">Back to the form</button></div></div>`;
  for(const b of box.querySelectorAll("[data-invx]")) b.onclick=()=>box.remove();
  for(const b of box.querySelectorAll(".og-invprev-chat button")){ b.disabled=true; b.title="In the real message this answers the invitation"; } }
function ogSettingsHtml(d){ const perms=new Set(d.perms), o=d.org;
  if(!S.og.form||S.og.form.id!==o.id) S.og.form={id:o.id,name:o.name,tag:o.tag,slogan:o.slogan||"",description:o.description||"",about:o.about_src??o.description??"",recruiting:o.recruiting,listed:o.listed!==false,logo:o.logo,banner:o.banner,verified:o.verified,show:ogShowOf(o)}, S.og.form._base=ogFormSnap(S.og.form);
  let h="", side="";
  if(perms.has("owner")){ const c=d.claim;
    h+=`<div class="pm-sec" style="margin-top:0">RSI verification</div><div class="pm-box" style="max-width:760px;margin-bottom:6px">`+(o.verified
      ?`<div class="row" style="gap:8px;flex-wrap:wrap">${ogVer(o)}<span>Verified as <b>${esc(o.rsi_sid)}</b> on RSI. Your name and tag are locked to your RSI org.</span><span class="spacer" style="flex:1"></span><button class="btn small ghost" data-ogurl="${esc(o.rsi_url)}">Open on RSI</button></div>`
      :c?`<div style="font-size:13px">Prove <b>${esc(c.sid)}</b> on RSI is yours: put this code on your RSI org page.</div>
        <input class="og-code" readonly value="${esc(c.code)}" onclick="this.select()" title="Click to select, then Ctrl+C">
        <ol class="og-steps"><li>Open your org on RSI and edit it (you need to be an admin there).</li><li>Paste the code anywhere in the <b>Headline</b> (or the history, manifesto or charter) and save.</li><li>Come back and press <b>Check now</b>. Once it's verified you can take the code off again.</li></ol>
        <div class="pm-acts"><button class="btn small" data-ogurl="${esc(c.rsi_url)}">Open ${esc(c.sid)} on RSI</button><button class="btn small primary" data-ogcheck="1" ${S.og.checking?"disabled":""}>${S.og.checking?"Checking RSI…":"Check now"}</button><button class="btn small ghost" data-ogclaimx="1">Cancel</button>${c.checked?`<span class="muted" style="font-size:12px">Last checked ${soAgo(c.checked)}</span>`:""}</div>`
      :`<div style="font-size:13px">Is this your org on RSI? Verify it to get the ✓ RSI badge, show up in Find orgs, make links in your description clickable, and lock your RSI name and SID to this org so nobody else can use them on Quantum.</div>
        <div class="row" style="gap:8px"><input class="field" id="og-claim-sid" maxlength="10" placeholder="Your org's SID on RSI" style="flex:1;text-transform:uppercase"><button class="btn small primary" data-ogclaim="1">Verify with RSI</button></div>`)+`</div>`; }
  side=h; h="";
  if(perms.has("org")) h+=`<div class="pm-sec" style="margin-top:0">Org details</div>`+ogFormHtml(false).replace('<div class="og-body">','<div>');
  if(perms.has("owner")){ const others=d.members.filter(m=>m.id!==d.me);
    h+=`<div class="pm-sec">Owner</div><div class="pm-box" style="max-width:760px"><div class="k">Transfer org ownership</div><div class="row" style="gap:8px"><select class="field" id="og-xfer" style="flex:1">${others.map(m=>`<option value="${m.id}">${esc(m.name)}</option>`).join("")||"<option value=''>No other members yet</option>"}</select><button class="btn small" data-ogxfer="1" ${others.length?"":"disabled"}>${S.og.arm==="xfer"?"Sure? Click again":"Make owner"}</button></div>
      <div class="k" style="margin-top:8px">Delete the org</div><div class="row" style="gap:8px"><span class="muted" style="font-size:12.5px;flex:1">Removes the org, its ranks and its calendar for everyone. Members are notified.</span><button class="btn small danger" data-ogdel="1">${S.og.arm==="del"?"Delete for good? Click again":"Delete org"}</button></div></div>`; }
  else h+=`<div class="pm-sec">Membership</div><div class="pm-box" style="max-width:760px"><div class="row" style="gap:8px"><span style="flex:1">Leave ${esc(o.name)}</span><button class="btn small danger" data-ogleave="1">${S.og.arm==="leave"?"Leave? Click again":"Leave org"}</button></div></div>`;
  // the owner's part (RSI, hand over, delete) beside the org's details on a wide screen
  const own=h.indexOf('<div class="pm-sec">Owner</div>'); let tail="";
  if(own>=0){ tail=h.slice(own); h=h.slice(0,own); }
  return `<div class="ogx-settings"><div>${h||`<div class="muted">Your rank can't change the org's details.</div>`}</div><div>${side}${tail}</div></div>`.replace(/max-width:760px/g,"max-width:none"); }

// ---- actions
// Something that can't be undone: the app's confirmation pop-up (qConfirm) first. ask: {title, text, ok}; without
// the pop-up (it's in profile.js) it falls back to pressing the button twice.
async function ogArm(key,fn,ask){ if(ask&&typeof qConfirm==="function"){ if(await qConfirm({cancel:"Cancel",danger:true,...ask})) return fn(); return; }
  if(S.og.arm===key){ S.og.arm=null; return fn(); } S.og.arm=key; ogRender(); setTimeout(()=>{ if(S.og.arm===key){ S.og.arm=null; ogRender(); } },3500); }
const ogMemName=id=>(S.og.data?.members||[]).find(m=>m.id===id)?.name||"them";
function ogWire(P){ const on=(sel,fn)=>{ for(const el of P.querySelectorAll(sel)) el.onclick=e=>fn(el,e); }, d=S.og.data, oid=d?.org?.id;
  on("[data-ognew2]",()=>{ S.og.view="create"; S.og.form={name:"",tag:"",slogan:"",about:"",recruiting:true}; ogPane(); ogRender(); });
  on("[data-ogfind2]",()=>{ S.og.view="browse"; ogPane(); ogRender(); ogBrowse(); });
  on("[data-ogback]",()=>{ S.og.view=S.og.cur?"org":"home"; S.og.formErr=null; ogPane(); ogRender(); });
  on("[data-ogopen2]",el=>{ S.og.tab="overview"; ogOpen(+el.dataset.ogopen2); });
  const q=P.querySelector("#og-q"); if(q){ let t; q.oninput=()=>{ S.og.q=q.value; clearTimeout(t); t=setTimeout(ogBrowse,350); }; }
  on("[data-ogtab]",el=>{ S.og.tab=el.dataset.ogtab; ogRender(); ogPane(); if(S.og.cur) ogOpen(S.og.cur,true); if(S.og.tab==="fleet"&&typeof oflLoad==="function"){ oflLoad(S.og.cur,true); oflShareLoad(); } if(S.og.tab==="bank"&&typeof obkLoad==="function") obkLoad(S.og.cur,S.og.bkOrg===S.og.cur); });
  if(typeof ogFleetWire==="function") ogFleetWire(P);
  if(typeof ogBankWire==="function") ogBankWire(P);
  if(typeof ogxWire==="function") ogxWire(P);
  if(typeof ogDashWire==="function") ogDashWire(P);
  on("[data-ogchat]",el=>soOpen(el.dataset.ogchat));
  // org form (create and settings)
  const f=S.og.form;
  for(const el of P.querySelectorAll("[data-ogf]")) el.oninput=el.onchange=()=>{ f[el.dataset.ogf]=["recruiting","listed"].includes(el.dataset.ogf)?el.value==="1":el.value; ogDirtyBar(); };
  on("[data-ogpageprev]",el=>ogPagePreview(el.dataset.ogpageprev==="1"));
  const showRedo=()=>{ const b=P.querySelector(".og-showbox"); if(b&&f){ b.outerHTML=ogShowHtml(f); ogWireShow(); } ogDirtyBar(); };
  const ogWireShow=()=>{ for(const el of P.querySelectorAll("[data-ogshow]")) el.onchange=()=>{ (f.show=f.show||{})[el.dataset.ogshow]=el.checked; showRedo(); };
    for(const el of P.querySelectorAll(".og-showbox [data-ogshowall]")) el.onclick=()=>{ f.show=Object.fromEntries(OG_SHOW_KEYS.map(k=>[k,el.dataset.ogshowall==="1"])); showRedo(); };
    for(const el of P.querySelectorAll(".og-showbox [data-ogasvis]")) el.onclick=()=>visClick(el); };
  const visClick=el=>{ const on_=el.dataset.ogasvis==="1"; if(on_&&ogFormDirty(S.og.form)) return ogPagePreview(true);   // unsaved changes: the preview shows them
    S.og.asVisitor=on_?S.og.cur:null; if(!on_) S.og.tab="settings"; ogOpen(S.og.cur,true); };
  ogWireShow();
  on("[data-ogasvis]",visClick);
  on("[data-ogrevert]",()=>{ const id=f?.id; S.og.form=null; S.og.pagePrev=false; S.og.formErr=null; S.og.aboutPrev=false; ogRender(); if(id) toast("Changes cancelled"); });
  on("[data-ogpick]",()=>P.querySelector("[data-ogfile]").click());
  const fi=P.querySelector("[data-ogfile]"); if(fi) fi.onchange=async()=>{ const file=fi.files[0]; if(!file) return; try{ f.logoData=await pmShrink(file); f.logoRemove=false; ogRender(); }catch(_){ toast("That file isn't a picture Quantum can read"); } };
  on("[data-ognologo]",()=>{ f.logoData=null; f.logo=null; f.logoRemove=true; ogRender(); });
  // About page editor: toolbar wraps the selection in tags; the preview follows as you type
  const ed=P.querySelector('[data-ogf="about"]'), pv=P.querySelector("#og-rich-prev");
  // Preview swaps the box for the page as people will see it (and back); the toolbar waits while it shows
  const box=P.querySelector(".og-ed");
  const prev=()=>{ if(pv&&S.og.aboutPrev) pv.innerHTML=richSafe(f?.about||"",f?.verified,true)||'<span class="muted">Nothing yet.</span>'; ogDirtyBar(); };
  const showPrev=()=>{ if(!box) return; box.classList.toggle("prev",!!S.og.aboutPrev); const b=box.querySelector("[data-ogprev]"); if(b) b.innerHTML=S.og.aboutPrev?"✎ Back to editing":"👁 Preview"; prev(); };
  showPrev(); on("[data-ogprev]",()=>{ S.og.aboutPrev=!S.og.aboutPrev; showPrev(); if(!S.og.aboutPrev) ed?.focus(); });
  if(ed) ed.addEventListener("input",()=>{ f.about=ed.value; prev(); });
  on("[data-ogrt]",el=>{ if(!ed) return; const k=el.dataset.ogrt, a=ed.selectionStart, b=ed.selectionEnd, sel=ed.value.slice(a,b);
    let ins;
    // Links and pictures go in with "https://" selected, ready to paste the address over
    if(k==="a"||k==="img"){ ins=k==="a"?`<a href="https://">${sel||"link text"}</a>`:`<img src="https://" alt="${sel.replace(/"/g,"")}">`;
      ed.setRangeText(ins,a,b,"start"); const at=a+ins.indexOf("https://"); ed.focus(); ed.setSelectionRange(at,at+8); f.about=ed.value; prev(); return; }
    else if(k==="hr"||k==="br") ins=`<${k}>`;
    else if(k==="left"||k==="right"||k==="center") ins=`<p style="text-align:${k}">${(sel||"text").replace(/^<p style="text-align:\w+">([\s\S]*)<\/p>$/,"$1").replace(/^<center>([\s\S]*)<\/center>$/,"$1")}</p>`;
    else if(k==="clear") ins=sel.replace(/<(?!br\b|\/?(?:li|ul|ol)\b)[^>]+>/gi,"");
    else if(k==="normal") ins=sel.replace(/<\/?(?:h[1-4]|small)>/gi,"");
    else if(k==="h2"||k==="h3"||k==="small") ins=`<${k}>${sel.replace(/<\/?(?:h[1-4]|small)>/gi,"")||(k==="small"?"text":"Heading")}</${k}>`;
    else if(k==="ul"||k==="ol") ins=`<${k}>\n${(sel||"Item").split("\n").map(x=>`  <li>${x}</li>`).join("\n")}\n</${k}>`;
    else ins=`<${k}>${sel||""}</${k}>`;
    ed.setRangeText(ins,a,b,"end"); ed.focus(); f.about=ed.value; prev(); popClose(); });
  // Popups on the toolbar: Text size, and the colour panel (paint bucket: text color; the A: highlight)
  const rtb=P.querySelector(".og-rtb"), cbox=P.querySelector('[data-pop="colorbox"]'); let colSel=null, colMode="color", colCur="#7fe7ff";
  const popClose=()=>{ for(const x of P.querySelectorAll(".og-pop.on")) x.classList.remove("on"); for(const x of P.querySelectorAll("[data-ogpop].on")) x.classList.remove("on"); };
  const colPick=c=>{ if(!/^#[0-9a-f]{6}$/i.test(c)) return; colCur=c; if(!cbox) return;
    for(const x of cbox.querySelectorAll("[data-ogcolsw]")) x.classList.toggle("on",x.dataset.ogcolsw.toLowerCase()===c.toLowerCase());
    const nat=cbox.querySelector(".og-colnat"); if(nat) nat.style.background=c; const ni=cbox.querySelector("[data-ogcolnat]"); if(ni&&ni.value!==c) ni.value=c;
    const hx=cbox.querySelector("[data-ogcolhex]"); if(hx&&document.activeElement!==hx) hx.value=c;
    const pv=cbox.querySelector(".og-colprev"); if(pv){ pv.style.color=colMode==="hl"?"":c; pv.style.background=colMode==="hl"?c:""; } };
  const colSet=(c,prop)=>{ if(!ed||!colSel) return; const [a,b]=colSel, sel=ed.value.slice(a,b), re=new RegExp(`^<span style="${prop}:#[0-9a-f]{3,8}">([\\s\\S]*)<\\/span>$`,"i");
    const inner=sel.match(re)?.[1]??sel;
    const ins=c?`<span style="${prop}:${c}">${inner||"text"}</span>`:inner.replace(new RegExp(`<span style="${prop}:#[0-9a-f]{3,8}">([\\s\\S]*?)<\\/span>`,"gi"),"$1");
    ed.setRangeText(ins,a,b,"select"); ed.focus(); f.about=ed.value; prev(); };
  const colOpen=(mode,btn)=>{ if(!cbox||!ed) return; const was=cbox.classList.contains("on")&&colMode===mode; popClose(); if(was) return;
    colMode=mode; colSel=[ed.selectionStart,ed.selectionEnd]; colCur=ogColRecent(f.id||"new")[0]||(mode==="hl"?"#ffe14d":"#7fe7ff");
    cbox.innerHTML=ogColPopHtml(mode,colCur); cbox.style.left=Math.max(0,btn.offsetLeft-10)+"px"; cbox.classList.add("on"); btn.classList.add("on");
    for(const x of cbox.querySelectorAll("[data-ogcolsw]")) x.onclick=()=>colPick(x.dataset.ogcolsw);
    const ni=cbox.querySelector("[data-ogcolnat]"); if(ni) ni.oninput=()=>colPick(ni.value);
    const hx=cbox.querySelector("[data-ogcolhex]"); if(hx) hx.oninput=()=>{ let v=hx.value.trim(); if(!v.startsWith("#")) v="#"+v; if(/^#[0-9a-f]{3}$/i.test(v)) v="#"+[...v.slice(1)].map(x=>x+x).join(""); colPick(v); };
    cbox.querySelector("[data-ogcolok]").onclick=()=>{ colSet(colCur,colMode==="hl"?"background-color":"color"); ogColKeep(f.id||"new",colCur);
      const bar=P.querySelector(".og-rtbar"); if(bar&&colMode!=="hl") bar.style.background=colCur; popClose(); };
    cbox.querySelector("[data-ogcolx]").onclick=()=>{ popClose(); ed.focus(); ed.setSelectionRange(...colSel); };
    cbox.querySelector("[data-ogcolrm]").onclick=()=>{ colSet(null,colMode==="hl"?"background-color":"color"); popClose(); }; };
  for(const el of P.querySelectorAll("[data-ogpop]")){ el.onmousedown=e=>e.preventDefault();
    el.onclick=()=>{ const k=el.dataset.ogpop; if(k==="size"){ const pp=P.querySelector('[data-pop="size"]'), was=pp.classList.contains("on"); popClose(); if(!was){ pp.classList.add("on"); el.classList.add("on"); } } else colOpen(k,el); }; }
  if(rtb&&!S.og._popDoc){ S.og._popDoc=1; document.addEventListener("mousedown",e=>{ if(!e.target.closest?.(".og-rtb")) for(const x of document.querySelectorAll(".og-pop.on,[data-ogpop].on")) x.classList.remove("on"); }); }
  on("[data-ogbanpick]",()=>P.querySelector("[data-ogbanfile]")?.click());
  const bf=P.querySelector("[data-ogbanfile]"); if(bf) bf.onchange=async()=>{ const file=bf.files[0]; bf.value=""; if(!file) return; let data;
    try{ data=await ogShrinkWide(file); }catch(_){ S.og.banMsg={ok:false,text:"That file isn't a picture Quantum can read (PNG, JPEG or WebP)."}; return ogRender(); }
    f.bannerPreview=data; S.og.banSaving=true; S.og.banMsg=null; ogRender();      // shown straight away, saved behind it
    let r; try{ r=await ogCall("banner",{org:f.id,banner:data}); }catch(e){ r={ok:false,error:"Couldn't reach Quantum"}; }
    S.og.banSaving=false;
    if(!r.ok){ f.bannerPreview=null; S.og.banMsg={ok:false,text:`Not saved: ${r.error||"the server didn't take it"}`}; return ogRender(); }
    f.banner=r.org?.banner||null; f.bannerPreview=null; S.og.data=r; S.og.banMsg={ok:true,text:"Banner saved: it's at the top of your org's page."}; ogRender(); };
  on("[data-ognoban]",async()=>{ const r=await ogCall("banner",{org:f.id,remove:true}); if(!r.ok){ S.og.banMsg={ok:false,text:r.error}; return ogRender(); }
    f.banner=null; f.bannerPreview=null; S.og.data=r; S.og.banMsg={ok:true,text:"Banner removed."}; ogRender(); });
  on("[data-ogsave]",async()=>{ S.og.saving=true; S.og.formErr=null; ogRender();
    // One About box: the server keeps what you typed, a cleaned page from it, and a plain-text copy for older apps
    const about=f.about||"", plain=about.replace(/<br\s*\/?>/gi,"\n").replace(/<[^>]+>/g,"").slice(0,4000);
    const body={name:f.name,tag:f.tag,slogan:f.slogan,description:plain,about,recruiting:f.recruiting!==false,listed:f.listed!==false,...(f.id&&f.show?{public_show:f.show}:{}),logo:f.logoData||null,logo_remove:!!f.logoRemove};
    const r=f.id?await ogCall("update",{...body,id:f.id}):await ogCall("create",body); S.og.saving=false; S.og.pagePrev=false;
    if(!r.ok){ S.og.formErr=r.error; return ogRender(); }
    toast(f.id?"Saved":r.claim?`${r.org.name} is created. Put the code on your RSI org page, then press Check now.`:r.rsi==="missing"?`${r.org.name} is created. ${r.org.tag} isn't an org on RSI, so it can't be verified yet: see Settings.`:r.rsi==="unreachable"?`${r.org.name} is created. RSI couldn't be reached to start verifying: try Verify with RSI under Settings.`:`${r.org.name} is created. Invite your crew under Members.`); S.og.form=null; S.og.view="org"; S.og.cur=r.org.id; S.og.data=r; S.og.tab=f.id||r.claim||r.rsi?"settings":"members"; await ogLoadMine(); ogRender(); });
  // joining
  on("[data-ogreq]",async el=>{ el.disabled=true; const r=await ogCall("request",{org:oid,message:P.querySelector("[data-ogreqmsg]").value,rsi_handle:P.querySelector("[data-ogreqhandle]")?.value||""}); if(!r.ok){ el.disabled=false; return toast(r.error); }
    toast(r.org?"Welcome aboard!":"Request sent. You'll get a message when they answer."); await ogLoadMine(); ogOpen(oid); });
  on("[data-ogjoininv]",async()=>{ const inv=(S.og.mine?.invites||[]).find(i=>i.org.id===oid); if(!inv) return; const r=await ogCall("invite/respond",{id:inv.id,accept:true}); if(!r.ok) return toast(r.error); toast("Welcome aboard!"); await ogLoadMine(); ogOpen(oid); });
  // members
  const iq=P.querySelector("#og-inv-q"); if(iq){ let t; iq.oninput=()=>{ S.og.inviteQ=iq.value; clearTimeout(t); t=setTimeout(async()=>{ const v=S.og.inviteQ.trim(); if(v.replace(/^@/,"").length<(v.startsWith("@")?2:3)){ S.og.inviteRes=null; return ogRender(); }
      const r=await api().social_search(v); if(S.og.inviteQ.trim()!==v) return; S.og.inviteRes=r.ok?r.people:{error:r.error}; ogRender(); const x=$("og-inv-q"); if(x){ x.focus(); x.setSelectionRange(x.value.length,x.value.length); } },350); }; }
  on("[data-oginvite]",async el=>{ el.disabled=true; const r=await ogCall("invite",{org:oid,member:el.dataset.oginvite}); if(!r.ok){ el.disabled=false; return toast(r.error); } toast(r.org?"They'd asked to join: they're in now":"Invitation sent"); ogOpen(oid,true); });
  on("[data-ogreqok]",async el=>{ const yes=el.dataset.yes==="1"; const r=await ogCall("request/respond",{id:+el.dataset.ogreqok,accept:yes}); if(!r.ok) return toast(r.error); toast(yes?"Accepted: they're in":"Declined"); ogOpen(oid,true); });
  on("[data-ogcancel]",async el=>{ const r=await ogCall("invite/cancel",{id:+el.dataset.ogcancel}); if(!r.ok) return toast(r.error); toast("Invitation cancelled"); ogOpen(oid,true); });
  for(const el of P.querySelectorAll("[data-ogsetrank]")) el.onchange=async()=>{ const r=await ogCall("member/rank",{org:oid,member:el.dataset.ogsetrank,rank:+el.value}); if(ogApply(r).ok) toast("Rank changed"); };
  on("[data-ogkick]",el=>ogArm("kick"+el.dataset.ogkick,async()=>{ const r=await ogCall("member/remove",{org:oid,member:el.dataset.ogkick}); if(ogApply(r).ok) toast("Removed from the org"); },
    {title:`Remove ${ogMemName(el.dataset.ogkick)} from ${d.org.name}?`,text:"They leave the org, its calendar and its channels. They can ask to join again.",ok:"Remove"}));
  // ranks
  if(d&&typeof ogrWire==="function") ogrWire(P,d);
  const re=S.og.rankEdit;
  const showEditor=()=>setTimeout(()=>P.querySelector('[data-ogr="name"]')?.closest(".og-rank")?.scrollIntoView({behavior:"smooth",block:"center"}),30);
  on("[data-ogradd]",()=>{ S.og.rankErr=null; S.og.rankEdit={name:"",requirements:"",perms:[]}; ogRender(); showEditor(); P.querySelector('[data-ogr="name"]')?.focus(); });
  on("[data-ogredit]",el=>{ S.og.rankErr=null; const r=d.ranks.find(x=>x.id===+el.dataset.ogredit); S.og.rankEdit={...r,perms:[...r.perms],...(r.criteria?{criteria:r.criteria.map(c=>({...c}))}:{})}; ogRender(); showEditor(); });
  on("[data-ogrcancel]",()=>{ S.og.rankErr=null; S.og.rankEdit=null; S.og.rankLib=false; ogRender(); });
  on("[data-ogrpick]",()=>P.querySelector("[data-ogrfile]").click());
  on("[data-ogrlibopen]",()=>{ for(const k of ["name","requirements"]){ const el=P.querySelector(`[data-ogr="${k}"]`); if(el) re[k]=el.value; } S.og.rankLib=!S.og.rankLib; ogRender(); });
  on("[data-ogrlib]",async el=>{ for(const k of ["name","requirements"]){ const f=P.querySelector(`[data-ogr="${k}"]`); if(f) re[k]=f.value; }
    const id=el.dataset.ogrlib, ic=RANK_ICONS.find(x=>x[0]===id);
    try{ re.iconData=await rkPng(id); re.iconLib=id; re.iconRemove=false; if(!(re.name||"").trim()) re.name=ic[1]; ogRender(); }catch(_){ toast("Couldn't use that icon"); } });
  const rf=P.querySelector("[data-ogrfile]"); if(rf) rf.onchange=async()=>{ const file=rf.files[0]; if(!file) return;
    for(const k of ["name","requirements"]){ const el=P.querySelector(`[data-ogr="${k}"]`); if(el) re[k]=el.value; }
    try{ re.iconData=await ogIconFile(file); re.iconLib=null; re.iconRemove=false; ogRender(); }catch(_){ toast("That file isn't a picture Quantum can read"); } };
  on("[data-ogrnoicon]",()=>{ for(const k of ["name","requirements"]){ const el=P.querySelector(`[data-ogr="${k}"]`); if(el) re[k]=el.value; } re.iconData=null; re.icon=null; re.iconLib=null; re.iconRemove=true; ogRender(); });
  for(const el of P.querySelectorAll("[data-ogr]")) el.oninput=()=>{ re[el.dataset.ogr]=el.value; };
  for(const el of P.querySelectorAll("[data-ogrp]")) el.onchange=()=>{ const k=el.dataset.ogrp; re.perms=el.checked?[...new Set([...re.perms,k])]:re.perms.filter(x=>x!==k); };
  on("[data-ogrsave]",async el=>{ el.disabled=true; const r=await ogCall("rank/save",{org:oid,id:re.id||null,name:re.name,requirements:re.requirements,perms:re.perms,icon:re.iconData||null,icon_remove:!!re.iconRemove,...(typeof ogrSaveBody==="function"?ogrSaveBody(d,re):{})});
    if(r.ok){ S.og.rankErr=null; S.og.rankEdit=null; S.og.rankLib=false; if(S.og.prog) S.og.prog.at=0; ogApply(r); toast("Rank saved"); } else { el.disabled=false; S.og.rankErr=r.error; toast(r.error); ogRender(); showEditor(); } });
  on("[data-ogrmove]",async el=>ogApply(await ogCall("rank/move",{org:oid,id:+el.dataset.ogrmove,dir:el.dataset.dir})));
  on("[data-ogrdel]",el=>ogArm("r"+el.dataset.ogrdel,async()=>{ if(ogApply(await ogCall("rank/delete",{org:oid,id:+el.dataset.ogrdel})).ok) toast("Rank deleted: its members moved down one rank"); },
    {title:`Delete the ${(d.ranks||[]).find(r=>r.id===+el.dataset.ogrdel)?.name||"this"} rank?`,text:"Its members move down one rank.",ok:"Delete rank"}));
  // calendar
  on("[data-ogmon]",el=>{ const n=+el.dataset.ogmon, oid2=d.org?.id, v=ogCalPrefs(oid2).view;
    if(v==="week"){ if(!n) S.og.week=null; else { const w=new Date(S.og.week); w.setDate(w.getDate()+7*n); S.og.week=w; } }
    else { const m=S.og.month; S.og.month=n?new Date(m.getFullYear(),m.getMonth()+n,1):null; }
    ogRender(); });
  // calendar views, filters, quick add, a new event on a day
  on("[data-ogcalv]",el=>{ const p=ogCalPrefs(d.org.id), v=el.dataset.ogcalv; p.view=v; ogCalPrefsSave(d.org.id,p);
    if(v==="week"&&S.og.month){ const n=new Date(), sameM=S.og.month.getMonth()===n.getMonth()&&S.og.month.getFullYear()===n.getFullYear(); S.og.week=ogMonday(sameM?n:S.og.month); }
    if(v==="month"&&S.og.week) S.og.month=new Date(S.og.week.getFullYear(),S.og.week.getMonth()+(S.og.week.getDate()>24?1:0),1);
    ogRender(); });
  on("[data-ogcalk]",el=>{ const p=ogCalPrefs(d.org.id), k=el.dataset.ogcalk; p.hide=p.hide.includes(k)?p.hide.filter(x=>x!==k):[...p.hide,k]; ogCalPrefsSave(d.org.id,p); ogRender(); });
  on("[data-ogcalmine]",()=>{ const p=ogCalPrefs(d.org.id); p.mine=!p.mine; ogCalPrefsSave(d.org.id,p); ogRender(); });
  on("[data-ogevx]",()=>{ S.og.ev=null; ogRender(); });
  on("[data-ogcalday]",el=>{ const p=ogCalPrefs(d.org.id); p.view="week"; ogCalPrefsSave(d.org.id,p); S.og.week=ogMonday(new Date(el.dataset.ogcalday+"T12:00")); ogRender(); });
  const newOn=(k,kind)=>{ const now=new Date(), at=k?new Date(k+"T20:00"):new Date(now.getTime()+86400000);
    if(at<now){ at.setTime(now.getTime()); at.setMinutes(0,0,0); at.setHours(at.getHours()+1); }
    S.og.evForm={kind:kind||"Operation",minutes:60,starts:Math.floor(at/1000)}; ogRender();
    P.ownerDocument.querySelector("#og-panel .og-evf")?.scrollIntoView({behavior:"smooth",block:"start"}); setTimeout(()=>P.ownerDocument.querySelector('#og-panel [data-oge="title"]')?.focus(),250); };
  on("[data-ogcaladd]",el=>newOn(el.dataset.ogcaladd));
  on("[data-ogqa]",el=>newOn(null,el.dataset.ogqa));
  if(new Set(d?.perms||[]).has("events")) for(const el of P.querySelectorAll("[data-ogday]")) el.ondblclick=e=>{ if(e.target.closest("[data-ogev],button")) return; newOn(el.dataset.ogday); };
  on("[data-ogev]",el=>{ S.og.ev=+el.dataset.ogev; ogRender(); document.getElementById("og-ev-"+el.dataset.ogev)?.scrollIntoView({behavior:"smooth",block:"nearest"}); });
  on("[data-ogevnew]",()=>{ S.og.evForm={kind:"Operation",minutes:60}; ogRender(); });
  on("[data-ogevedit]",el=>{ S.og.tab="calendar"; const e=d.events.find(x=>x.id===+el.dataset.ogevedit); S.og.evForm={...e,pay:e.pay?JSON.parse(JSON.stringify(e.pay)):null,goals:JSON.parse(JSON.stringify(e.goals||[])),slots:(e.slots||[]).map(x=>({id:x.id,ship:x.ship||"",role:x.role,seats:x.seats,fleet_ship:x.fleet_ship||null,people:x.people||[],g:x.ship?"s:"+x.ship+(x.fleet_ship?"#"+x.fleet_ship:""):null})),people:[]}; ogRender(); $("og-panel").scrollTop=0; });
  on("[data-ogecancel]",()=>{ S.og.evForm=null; ogRender(); });
  // seats builder: keep what's typed in the other fields across re-renders
  // pay and goals: typed straight into the form state; a change of pay type redraws (the rest kept by evKeep)
  for(const el of P.querySelectorAll("[data-ogpay]")) el.oninput=()=>{ const ef=S.og.evForm; ef.pay=ef.pay||{type:"none"}; const k=el.dataset.ogpay; ef.pay[k]=k==="note"?el.value:el.value===""?null:+el.value; };
  for(const el of P.querySelectorAll("[data-ogpayr]")) el.oninput=()=>{ const r=S.og.evForm.pay.roles[+el.dataset.ogpayr]; r[el.dataset.k]=el.dataset.k==="pct"?(el.value===""?null:+el.value):el.value; };
  for(const el of P.querySelectorAll("[data-ogg]")) el.oninput=()=>{ const g=S.og.evForm.goals[+el.dataset.ogg]; g[el.dataset.k]=el.dataset.k==="target"?(el.value===""?null:+el.value):el.value; };
  on("[data-ogpayt]",el=>{ evKeep(); const ef=S.og.evForm, t=el.dataset.ogpayt; ef.pay={...(ef.pay||{}),type:t}; if(t==="percent"&&ef.pay.org_pct==null) ef.pay.org_pct=10; ogRender(); });
  on("[data-ogpayradd]",()=>{ evKeep(); (S.og.evForm.pay.roles=S.og.evForm.pay.roles||[]).push({role:"",pct:null}); ogRender(); });
  on("[data-ogpayrdel]",el=>{ evKeep(); S.og.evForm.pay.roles.splice(+el.dataset.ogpayrdel,1); ogRender(); });
  const goalAdd=(g,focus)=>{ evKeep(); const G=S.og.evForm.goals=S.og.evForm.goals||[]; G.push(g); ogRender();
    setTimeout(()=>P.ownerDocument.querySelector(`#og-panel [data-ogg="${G.length-1}"][data-k="${focus}"]`)?.focus(),20); };
  on("[data-oggadd]",()=>goalAdd({text:"",target:null,unit:""},"text"));
  on("[data-oggq]",el=>{ const [t,u]=OG_GOAL_PRESETS[+el.dataset.oggq]||[]; if(t) goalAdd({text:t,target:null,unit:u},"target"); });
  on("[data-ogggdel]",el=>{ evKeep(); S.og.evForm.goals.splice(+el.dataset.ogggdel,1); ogRender(); });
  const evKeep=()=>{ const ef=S.og.evForm; if(!ef) return; for(const k of ["title","kind","minutes","max","location","description"]){ const el=P.querySelector(`[data-oge="${k}"]`); if(el) ef[k]=k==="minutes"?+el.value:el.value; } const pc=P.querySelector("[data-ogepub]"); if(pc) ef.public=pc.checked;
    const w=P.querySelector('[data-oge="when"]'); if(w&&!isNaN(new Date(w.value))) ef.starts=Math.floor(new Date(w.value)/1000); };
  for(const el of P.querySelectorAll("[data-ogs]")) el.oninput=el.onchange=ev=>{ const i=+el.dataset.ogs, sl=S.og.evForm.slots, x=sl[i], old=x.ship||"";
    if(el.dataset.k==="shipq"){ const o=[...(P.ownerDocument.getElementById("og-shipsel")?.options||[])].find(o=>o.value===el.value&&o.dataset.id&&o.dataset.off!=="1");
      const fs=o?+o.dataset.id:null, sh=fs&&S.og.fl?oflShip(S.og.fl,fs):null, was=x.fleet_ship||null;
      for(const y of x.g?sl.filter(y=>y.g===x.g):[x]){ y.fleet_ship=fs; y.ship=sh?(sh.full||sh.name):el.value.trim(); }
      if(ev?.type==="change"&&was!==fs){ evKeep(); ogRender(); } return; }
    if(el.dataset.k==="assign"){ x.assign=el.value?[el.value]:[]; return; }
    if(el.dataset.k==="fleet_ship"){ const fs=+el.value||null, sh=fs&&oflShip(S.og.fl,fs);
      for(const y of x.g?sl.filter(y=>y.g===x.g):[x]){ y.fleet_ship=fs; if(sh) y.ship=sh.full||sh.name; }
      evKeep(); ogRender(); return; }
    x[el.dataset.k]=el.dataset.k==="seats"?+el.value||1:el.value;
    if(el.dataset.k==="ship"&&x.g){ sl.forEach((y,j)=>{ if(j!==i&&y.g===x.g){ y.ship=x.ship; const o=P.querySelector(`[data-ogs="${j}"][data-k="ship"]`); if(o) o.value=x.ship; } }); } };
  const pq=P.querySelector("#og-evp-q"); if(pq) pq.oninput=()=>{ evKeep(); S.og.evPQ=pq.value; const k=pq.selectionStart; ogRender(); const n=$("og-evp-q"); if(n){ n.focus(); n.setSelectionRange(k,k); } };
  const addP=ids=>{ evKeep(); const ef=S.og.evForm; ef.people=ef.people||[]; for(const id of ids) if(!ef.people.some(p=>p.member===id)) ef.people.push({member:id,status:"invited"}); S.og.evPQ=""; ogRender(); };
  on("[data-ogevpadd]",el=>addP([el.dataset.ogevpadd]));
  on("[data-ogevpon]",()=>{ const have=new Set([...(S.og.evForm.invited_ids||[]),d.me]); addP((d.members||[]).filter(m=>m.online&&!have.has(m.id)).map(m=>m.id)); });
  on("[data-ogevpall]",()=>{ const have=new Set([...(S.og.evForm.invited_ids||[]),d.me]); addP((d.members||[]).filter(m=>!have.has(m.id)).map(m=>m.id)); });
  on("[data-ogevpx]",el=>{ evKeep(); S.og.evForm.people.splice(+el.dataset.ogevpx,1); ogRender(); });
  for(const el of P.querySelectorAll("[data-ogevps]")) el.onchange=()=>{ S.og.evForm.people[+el.dataset.ogevps].status=el.value; el.closest(".og-evp").className="og-evp "+el.value; };
  // a new time or length: the ship lists say again what's free then
  for(const el of P.querySelectorAll('[data-oge="when"],[data-oge="minutes"]')) el.addEventListener("change",()=>{ if(!S.og.evForm) return; evKeep(); const w=ogEvWhen(); S.og.evForm.starts=w.start; ogRender(); });
  if(P.querySelector(".og-evsum")) for(const el of P.querySelectorAll(".og-evf [data-oge],.og-evf [data-ogepub],.og-evf [data-ogpay],.og-evf [data-ogpayr],.og-evf [data-ogg],.og-evf [data-ogs]")){ el.addEventListener("input",()=>ogEvSumRefresh(P)); el.addEventListener("change",()=>ogEvSumRefresh(P)); }
  // Where: the hint follows what's typed; meeting point from where you are, a waypoint, or coordinates
  const loc=P.querySelector('.og-evf [data-oge="location"]'), hint=P.querySelector(".og-evf .og-where");
  if(loc&&hint) loc.addEventListener("input",()=>{ hint.innerHTML=ogWhereHint(loc.value); });
  const meet=async(how,value)=>{ const r=await api().event_meeting_point(how,value||""); if(!r?.ok) return toast(r?.error||"Couldn't set the custom location");
    evKeep(); S.og.evForm.waypoint=r.waypoint; S.og.evForm.meetOpen=false; ogRender(); toast(`Custom location set ${r.label}`); };
  P.querySelector(".og-evf")?.addEventListener("click",e=>{ const b=e.target.closest?.("[data-ogmeet]"); if(!b) return; e.preventDefault();
    const how=b.dataset.ogmeet; meet(how,how==="coords"?P.querySelector("[data-ogmeetc]")?.value:how==="waypoint"?loc?.value:""); });
  const mc=P.querySelector("[data-ogmeetc]"); if(mc) mc.onkeydown=e=>{ if(e.key==="Enter"){ e.preventDefault(); meet("coords",mc.value); } };
  for(const el of P.querySelectorAll("[data-ogmeetwp]")) el.onchange=()=>{ if(el.value) meet("waypoint",el.value); };
  on("[data-ogevprev]",()=>ogEvPreviewOpen(P));
  on("[data-ogmeetx]",()=>{ evKeep(); S.og.evForm.waypoint=null; ogRender(); });
  on("[data-ogmeetopen]",el=>{ evKeep(); S.og.evForm.meetOpen=el.dataset.ogmeetopen==="1"; ogRender(); if(S.og.evForm.meetOpen) setTimeout(()=>P.ownerDocument.querySelector("#og-panel [data-ogmeetc]")?.focus(),30); });
  on("[data-ogroute]",el=>{ if(typeof addStops==="function") addStops([el.dataset.ogroute]); });
  on("[data-ogmeetsave]",async el=>{ const e=(d.events||[]).find(x=>x.id===+el.dataset.ogmeetsave); if(!e?.waypoint) return;
    el.disabled=true; const r=await api().event_meeting_save(e.waypoint,e.title,d.org?.name||""); el.disabled=false;
    if(!r?.ok) return toast(r?.error||"Couldn't save the custom location");
    if(typeof addStops==="function") await addStops([r.name]); else toast(`Saved ${r.name} to your waypoints`); });
  for(const el of P.querySelectorAll(".ogx-chip-ship")) el.onkeydown=e=>{ if(e.key!=="Enter"&&e.key!==" ") return; e.preventDefault(); if(el.dataset.oflcard&&typeof oflCardOpen==="function") oflCardOpen(+el.dataset.oflcard); else if(el.dataset.upid&&typeof upOpen==="function") upOpen(el.dataset.upid); };
  on("[data-ogsadd]",()=>{ evKeep(); (S.og.evForm.slots=S.og.evForm.slots||[]).push({ship:"",role:"",seats:1}); ogRender(); });
  // "+ Add a ship" starts with one Pilot seat; the + at the end of a ship's rows adds another role on that ship
  on("[data-ogsship]",()=>{ evKeep(); const sl=S.og.evForm.slots=S.og.evForm.slots||[]; sl.push({ship:"",role:"Pilot",seats:1,g:"g"+Date.now()}); ogRender();
    const ins=P.ownerDocument.querySelectorAll('#og-panel [data-k="ship"]'); ins[ins.length-1]?.focus(); });
  on("[data-ogsmore]",el=>{ evKeep(); const sl=S.og.evForm.slots, i=+el.dataset.ogsmore; sl.splice(i+1,0,{ship:sl[i].ship,fleet_ship:sl[i].fleet_ship||null,role:"",seats:1,g:sl[i].g}); ogRender();
    P.ownerDocument.querySelector(`#og-panel [data-ogs="${i+1}"][data-k="role"]`)?.focus(); });
  on("[data-ogsdel]",el=>{ evKeep(); S.og.evForm.slots.splice(+el.dataset.ogsdel,1); ogRender(); });
  on("[data-ogesave]",async()=>{ const g=k=>P.querySelector(`[data-oge="${k}"]`).value, when=new Date(g("when"));
    if(isNaN(when)) return toast("Pick when it starts");
    const slots=(S.og.evForm.slots||[]).map(x=>({id:x.id||null,ship:(x.ship||"").trim()||null,role:(x.role||"").trim()||"Crew",seats:+x.seats||1,fleet_ship:x.fleet_ship||null,assign:x.assign||[]}));
    ogRoleKeep(oid,[...slots.map(x=>x.role),...((S.og.evForm.pay?.roles)||[]).map(r=>r.role)]);
    const r=await ogCall("event/save",{org:oid,id:S.og.evForm.id||null,title:g("title"),kind:g("kind"),starts:Math.floor(when/1000),minutes:+g("minutes"),max:g("max")?+g("max"):null,location:g("location"),description:g("description"),public:!!P.querySelector("[data-ogepub]")?.checked,people:S.og.evForm.people||[],waypoint:S.og.evForm.waypoint||null,pay:S.og.evForm.pay&&S.og.evForm.pay.type!=="none"?S.og.evForm.pay:{type:"none"},goals:(S.og.evForm.goals||[]).filter(g=>(g.text||"").trim()),slots});
    if(r.ok&&r.warnings?.length) setTimeout(()=>toast("Heads up: "+r.warnings.join(" "),7000),400);
    if(ogApply(r).ok){ toast(S.og.evForm.id?"Event saved":"Added to the calendar"); S.og.evPQ=""; S.og.evForm=null; S.og.month=new Date(when.getFullYear(),when.getMonth(),1); ogRender(); } });
  on("[data-ogevdel]",el=>ogArm("ev"+el.dataset.ogevdel,async()=>{ if(ogApply(await ogCall("event/delete",{org:oid,id:+el.dataset.ogevdel})).ok){ if(S.og.ev===+el.dataset.ogevdel) S.og.ev=null; toast("Event deleted"); } },
    {title:`Delete ${(d.events||[]).find(e=>e.id===+el.dataset.ogevdel)?.title||"this event"}?`,text:"It comes off the calendar for everyone, with its seats and RSVPs. This can't be undone.",ok:"Delete event"}));
  on("[data-ogrsvp]",async el=>{ const r=await ogCall("rsvp",{event:+el.dataset.ogrsvp,status:el.dataset.st}); ogApply(r); });
  on("[data-ogseat]",async el=>{ const r=await ogCall("slot/take",{slot:+el.dataset.ogseat}); if(ogApply(r).ok) toast("Seat taken: you're down as going"); });
  on("[data-ogunseatme]",async el=>{ if(ogApply(await ogCall("slot/leave",{event:+el.dataset.ogunseatme})).ok) toast("You left your seat"); });
  on("[data-ogunseat]",async el=>{ if(ogApply(await ogCall("slot/unassign",{slot:+el.dataset.ogunseat,member:el.dataset.m})).ok) toast("Taken off the seat"); });
  for(const el of P.querySelectorAll("[data-ogassign]")) el.onchange=async()=>{ if(!el.value) return; const r=await ogCall("slot/assign",{slot:+el.dataset.ogassign,member:el.value}); if(ogApply(r).ok) toast("Assigned: they've been told"); };
  // RSI verification
  on("[data-ogurl]",el=>api().open_url(el.dataset.ogurl));
  on("[data-ogclaim]",async el=>{ const sid=(P.querySelector("#og-claim-sid")?.value||"").trim(); if(!sid) return toast("Enter your org's SID from RSI");
    el.disabled=true; const r=await ogCall("claim",{org:oid,sid}); el.disabled=false; if(ogApply(r).ok) toast("Now put the code on your RSI org page"); });
  on("[data-ogcheck]",async()=>{ S.og.checking=true; ogRender(); const r=await ogCall("claim/check",{org:oid}); S.og.checking=false;
    if(r.ok){ S.og.form=null; ogApply(r); toast(`Verified! ${r.org.name} [${r.org.tag}] is official on Quantum.`); } else { toast(r.error); ogOpen(oid,true); } });
  on("[data-ogclaimx]",async()=>ogApply(await ogCall("claim/cancel",{org:oid})));
  // settings
  on("[data-ogxfer]",()=>{ const to=P.querySelector("#og-xfer").value; if(!to) return; ogArm("xfer",async()=>{ if(ogApply(await ogCall("transfer",{org:oid,member:to})).ok) toast("Ownership handed over"); },
    {title:`Make ${ogMemName(to)} the owner of ${d.org.name}?`,text:"They get full control of the org, and you keep your place as a member. Only they can hand it back.",ok:"Make owner"}); });
  on("[data-ogdel]",()=>ogArm("del",async()=>{ const r=await ogCall("delete",{id:oid}); if(!r.ok) return toast(r.error); toast("Org deleted"); S.og.cur=null; S.og.data=null; S.og.view=null; openOrg(); },
    {title:`Delete ${d.org.name}?`,text:"The org, its ranks, calendar, fleet and bank are removed for everyone. This can't be undone.",ok:"Delete org"}));
  on("[data-ogleave]",()=>ogArm("leave",async()=>{ const r=await ogCall("leave",{org:oid}); if(!r.ok) return toast(r.error); toast("You left the org"); S.og.cur=null; S.og.data=null; S.og.view=null; openOrg(); },
    {title:`Leave ${d.org.name}?`,text:"You come off its members, calendar and squads. You can ask to join again.",ok:"Leave org"}));
}
// The open org refreshes now and then (people come online, RSVP, join)
setInterval(()=>{ if(S.tab==="orgs"&&S.og.view==="org"&&S.og.cur&&!S.og.evForm&&!S.og.rankEdit&&!S.og.dashEdit&&!S.og.flArrange&&S.og.tab!=="settings"&&!document.activeElement?.closest?.("#og-panel input,#og-panel textarea,#og-panel select")) ogOpen(S.og.cur,true); },20000);

// ---- Suggestion lists on the Org pages (roles, ships, units…): the app's own dropdown in place of the browser's.
// The browser's only lists what matches the text already in the box (so "Pilot" showed Pilot and Co-pilot, never
// Gunner or Captain), and its popup could stay on screen after the page changed. This one shows every choice when
// you open it, narrows as you type, and closes with the page.
const QCB={el:null,box:null,list:[],i:-1};
function qcbClose(){ QCB.box?.remove(); QCB.box=null; QCB.el=null; QCB.i=-1; }
function qcbOpts(el){ const id=el.dataset.qlist, dl=id&&document.getElementById(id);
  return dl?[...dl.options].filter(o=>o.value).map(o=>({v:o.value,g:o.dataset.g||"",sub:o.dataset.sub||"",off:o.dataset.off==="1"})):[]; }
// Matching is by words, in any order, against the choice and its small print ("lorv" or "hurston lorville" both find
// Lorville), ignoring case, accents and punctuation ("port tressler", "arc l1"); the best matches come first.
const qcbNorm=s=>String(s||"").normalize("NFD").replace(/[̀-ͯ]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
function qcbRank(all,v){ const q=qcbNorm(v), words=q.split(" ").filter(Boolean), flat=q.replace(/ /g,""); if(!words.length) return all;
  const out=[];
  for(const o of all){ const n=qcbNorm(o.v), t=n+" "+qcbNorm(o.sub)+" "+qcbNorm(o.g), nf=n.replace(/ /g,"");
    let s=-1;
    if(n===q||nf===flat) s=0;
    else if(n.startsWith(q)||nf.startsWith(flat)) s=1;
    else if(words.every(w=>(" "+n).includes(" "+w))) s=2;
    else if(words.every(w=>t.includes(w))) s=3;
    else if(flat.length>2&&(nf.includes(flat)||t.replace(/ /g,"").includes(flat))) s=4;
    if(s>=0) out.push([s,o]); }
  return out.sort((a,b)=>a[0]-b[0]||a[1].v.length-b[1].v.length).map(x=>x[1]); }
function qcbShow(el,typed){ const all=qcbOpts(el); if(!all.length) return qcbClose();
  const v=el.value.trim().toLowerCase(), exact=v&&all.some(o=>o.v.toLowerCase()===v);
  // A short list (roles, purposes) opens whole, with what's typed picked out; a long one (every place in the verse)
  // always narrows to what's typed, so a full name like "Lorville" is found rather than cut off past the first 150.
  const L=(!v||((!typed||exact)&&all.length<=150)?all:qcbRank(all,v)).slice(0,150);
  if(!L.length) return qcbClose();
  if(!QCB.box){ QCB.box=document.createElement("div"); QCB.box.className="qcb-pop"; document.body.appendChild(QCB.box);
    QCB.box.onmousedown=e=>e.preventDefault(); }
  QCB.el=el; QCB.list=L; QCB.i=Math.max(-1,L.findIndex(o=>o.v.toLowerCase()===v));
  const r=el.getBoundingClientRect(), below=window.innerHeight-r.bottom>220||r.top<220;
  Object.assign(QCB.box.style,{left:r.left+"px",width:Math.max(r.width,180)+"px",top:below?r.bottom+4+"px":"",bottom:below?"":(window.innerHeight-r.top+4)+"px"});
  let g=null; QCB.box.innerHTML=L.map((o,i)=>`${o.g&&o.g!==g?(g=o.g,`<div class="qcb-g">${esc(o.g)}</div>`):""}<div class="qcb-o ${i===QCB.i?"on":""} ${o.off?"off":""}" data-i="${i}">${esc(o.v)}${o.sub?`<small>${esc(o.sub)}</small>`:""}</div>`).join("");
  for(const d of QCB.box.querySelectorAll(".qcb-o")) d.onclick=()=>qcbPick(+d.dataset.i);
  QCB.box.querySelector(".qcb-o.on")?.scrollIntoView({block:"nearest"}); }
// Picking: the box takes the value and tells the page (input, then change), without the list opening again
function qcbPick(i){ const el=QCB.el, o=QCB.list[i]; if(!el||!o||o.off) return; el.value=o.v; qcbClose();
  QCB.mute=true; try{ el.dispatchEvent(new Event("input",{bubbles:true})); el.dispatchEvent(new Event("change",{bubbles:true})); } finally { QCB.mute=false; } }
const qcbTake=el=>{ if(el.getAttribute("list")&&el.closest?.("#og-panel")){ el.dataset.qlist=el.getAttribute("list"); el.removeAttribute("list"); el.setAttribute("autocomplete","off"); } return !!el.dataset.qlist; };
document.addEventListener("focusin",e=>{ const el=e.target; if(el?.tagName==="INPUT"&&qcbTake(el)) qcbShow(el,false); });
document.addEventListener("mousedown",e=>{ const el=e.target; if(el?.tagName==="INPUT"&&el.dataset.qlist&&document.activeElement===el&&!QCB.box) qcbShow(el,false); },true);
document.addEventListener("input",e=>{ if(QCB.mute) return; if(e.target===QCB.el||(e.target?.dataset?.qlist&&document.activeElement===e.target)) qcbShow(e.target,true); });
document.addEventListener("focusout",e=>{ if(e.target===QCB.el) setTimeout(()=>{ if(document.activeElement!==QCB.el) qcbClose(); },0); });
document.addEventListener("keydown",e=>{ if(!QCB.box||e.target!==QCB.el) return; const n=QCB.list.length;
  if(e.key==="ArrowDown"||e.key==="ArrowUp"){ e.preventDefault(); QCB.i=(QCB.i+(e.key==="ArrowDown"?1:-1)+n)%n;
    QCB.box.querySelectorAll(".qcb-o").forEach((d,i)=>d.classList.toggle("on",i===QCB.i)); QCB.box.querySelector(".qcb-o.on")?.scrollIntoView({block:"nearest"}); }
  else if(e.key==="Enter"&&QCB.i>=0){ e.preventDefault(); qcbPick(QCB.i); }
  else if(e.key==="Escape"){ e.stopPropagation(); qcbClose(); } },true);
window.addEventListener("scroll",e=>{ if(QCB.box&&!QCB.box.contains(e.target)) qcbClose(); },true);
window.addEventListener("resize",qcbClose);
