// Quantum UI: Your profile: account, linked keys, backups, submissions, fleet, privacy.
// One of several classic scripts sharing one global scope; index.html loads them in order.
"use strict";
// =================================================================== Profile
// Behind your picture at the top of the rail: who you are (photo, UEX name, rank, trusted status), your Quantum
// account and UEX keys, backups, what you've sent in, and your fleet. Signed out, it's where you sign in.
const PF_PERSON='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-7 8-7s8 3 8 7"/></svg>';
const PF_VIEWS=[["overview","Overview",'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'],
  ["accounts","Linked accounts",'<path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/>'],
  ["backup","Backup",'<path d="M7 18a5 5 0 010-10 6 6 0 0111 2 4 4 0 010 8z"/><path d="M12 11v6M9 14l3-3 3 3"/>'],
  ["submissions","Submissions",'<path d="M5 4h14v16H5zM9 9h6M9 13h6M9 17h3"/>'],
  ["fleet","My fleet",'<path d="M12 1 14.7 4 14.7 4.6 16.1 4.8 15.9 5.4 14.6 5.6 14.5 6.2 14.7 10.4 15 11.2 17.9 14.2 20.6 13.4 20.8 12.7 21.3 12.7 21.3 16.8 20.8 16.8 20.6 15.6 17.9 19.6 17.9 20.3 15.1 22.8 14.1 22.8 13.9 20.1 12.6 20.1 12.5 21.3 11.5 21.3 11.4 20.1 10.1 20.1 9.9 22.8 8.9 22.8 6.1 20.3 6.1 19.6 3.4 15.6 3.2 16.8 2.7 16.8 2.7 12.7 3.2 12.7 3.4 13.4 6.1 14.2 9 11.2 9.3 10.4 9.5 6.2 9.4 5.6 8.1 5.4 7.9 4.8 9.3 4.6 9.3 4z"/>'],
  ["gearlo","Gear loadouts",'<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/>'],
  ["orgs","My orgs",'<rect x="9" y="3" width="6" height="5" rx="1.2"/><rect x="3" y="16" width="6" height="5" rx="1.2"/><rect x="15" y="16" width="6" height="5" rx="1.2"/><path d="M12 8v4M6 16v-4h12v4"/>'],
  ["listings","My listings",'<path d="M4 7h16l-1.5 12h-13zM8 7V5a4 4 0 018 0v2"/>'],
  ["privacy","Profile privacy",'<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>']];
S.pfView=S.pfView||"overview";
const pfSignedIn=()=>!!(S.acct?.signed_in||S.drProf?.username||S.drHasSecret);
// Your photo, else your UEX avatar; none at all once you've removed your photo (until you pick a new one)
const pfPhoto=()=>pfSignedIn()?(S.pfPhoto||(S.pfPhotoRemoved?null:S.drProf?.avatar||S.drProf?.avatar_url)||null):null;
// Your one name in Quantum: your username (made from your UEX name until you choose your own)
const pfName=()=>S.so?.st?.me?.username||S.acct?.username||S.drProf?.username||S.acct?.uex||"";
function pfAvatar(){ const u=pfPhoto(), n=pfName();
  return u?`<img src="${esc(u)}" alt="" referrerpolicy="no-referrer" onerror="pfPicFail(this)">`:n?`<span>${esc(n[0].toUpperCase())}</span>`:PF_PERSON; }
// a picture that won't load: your initial, not an empty circle
function pfPicFail(im){ const n=pfName(); im.outerHTML=n?`<span>${esc(n[0].toUpperCase())}</span>`:PF_PERSON; }
// Is it known yet which picture is yours? Until it is, the rail keeps the one from last time: Social connecting first
// used to swap it for your initial or a blank until everything else had loaded
const pfPicKnown=()=>!!S.acct&&S.pfPhoto!==undefined&&!!(pfPhoto()||S.pfPhotoRemoved||!S.drHasSecret||S.drProf);
const pfDate=x=>{ if(!x) return null; const d=typeof x==="number"?new Date(x<1e12?x*1000:x):new Date(x); return isNaN(d)?null:d.toLocaleDateString([], {year:"numeric",month:"short",day:"numeric"}); };
function syncRailMe(){ if(typeof drPhotoSync==="function") drPhotoSync(); const b=$("rail-me"); if(!b) return; const wait=!pfPicKnown()&&!!$("rail-av").dataset.h, on=wait?!b.classList.contains("out"):pfSignedIn();
  const html=wait?$("rail-av").dataset.h:pfAvatar(); if($("rail-av").dataset.h!==html){ $("rail-av").innerHTML=html; $("rail-av").dataset.h=html; }
  b.classList.toggle("out",!on); $("rail-dot").hidden=!on;
  // The dot is your status in Social: online, away, appearing offline (or grey while Social isn't connected)
  const my=S.so?.signed===false?"off":S.so?.my||"online", D=$("rail-dot"); D.className=`on-dot ${my}`;
  b.title=on?`${pfName()?`${pfName()}: your profile`:"Your profile"} · ${my==="off"?"Not connected":(typeof SO_PRES!=="undefined"&&SO_PRES[my])||"Online"} · Right-click to set your status`:"Sign in";
  if(S.pfReady&&!wait) try{ localStorage.setItem("q-me",JSON.stringify({on,html})); }catch(_){} }
// Right-click your picture on the rail: set your status (as in Social), open your profile, or sign out
function railMeMenu(x,y){ if(typeof soMenuClose==="function") soMenuClose(); const on=pfSignedIn(), my=S.so?.my||"online";
  const ic=p=>`<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
  const it=(k,icon,t,o={})=>`<button role="menuitem" class="so-mi ${o.danger?"danger":""} ${o.on?"on":""}" data-rmi="${k}" ${o.off?`disabled title="${esc(o.off)}"`:""}>${icon}<span>${t}</span>${o.sub?`<small>${o.sub}</small>`:""}</button>`;
  const dot=c=>`<i class="rm-dot ${c}" aria-hidden="true"></i>`, sep='<div class="so-msep"></div>';
  let h=`<div class="so-mh"><span class="rm-av">${pfAvatar()}</span><div><b>${esc(on?(pfName()||"Your profile"):"Not signed in")}</b><small>${esc(S.acct?.email||"")}</small></div></div>`;
  if(on){ const noSo=!S.so?.signed?"Sign in to your Quantum account to use Social":"";
    h+=Object.entries(SO_PRES).map(([k,t])=>it("st:"+k,dot(k),t,{on:my===k,off:noSo,sub:k==="invisible"?"Friends see you as offline":""})).join("")+sep;
    h+=it("profile",ic('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-7 8-7s8 3 8 7"/>'),"Your profile")+it("preview",ic('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),"Preview your profile card")
      +sep+it("out",ic('<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>'),"Sign out",{danger:true}); }
  else h+=it("profile",ic('<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>'),"Sign in");
  const M=Object.assign(document.createElement("div"),{id:"so-menu",className:"so-menu rm-menu"}); M.setAttribute("role","menu"); M.innerHTML=h; document.body.appendChild(M);
  const r=M.getBoundingClientRect(); M.style.left=Math.max(8,Math.min(x,innerWidth-r.width-8))+"px"; M.style.top=Math.max(8,Math.min(y,innerHeight-r.height-8))+"px";
  M.querySelector("button:not([disabled])")?.focus();
  M.addEventListener("keydown",e=>{ const B=[...M.querySelectorAll("button:not([disabled])")], i=B.indexOf(document.activeElement);
    if(e.key==="ArrowDown"){ e.preventDefault(); B[(i+1)%B.length]?.focus(); } else if(e.key==="ArrowUp"){ e.preventDefault(); B[(i-1+B.length)%B.length]?.focus(); }
    else if(e.key==="Escape"){ e.preventDefault(); M.remove(); $("rail-me")?.focus(); } });
  M.onclick=async e=>{ const b=e.target.closest("[data-rmi]"); if(!b||b.disabled) return; const k=b.dataset.rmi; M.remove();
    if(k.startsWith("st:")){ const v=k.slice(3); if(v===S.so?.my) return; const r=await api().social_set_status(v).catch(()=>null); if(!r?.ok) return toast(r?.error||"Couldn't change your status");
      S.so.my=v; syncRailMe(); if(typeof renderSocialLists==="function"&&$("so-pres")) try{ renderSocialLists(); }catch(_){}
      return toast(v==="invisible"?"You appear offline to your friends":`You're ${SO_PRES[v].toLowerCase()}`); }
    if(k==="profile"){ S.pfView="overview"; return document.querySelector('#rail [data-group="profile"]')?.click(); }
    if(k==="preview"){ const me=S.so?.st?.me?.id; return me?upOpen(me):toast("Sign in to your Quantum account first"); }
    if(k==="out"){ const ok=await qConfirm({title:"Sign out of Quantum?",text:"You'll be signed out of your Quantum account and the Quantum server, and your UEX keys come off this PC, so nothing stays connected. Your ships, waypoints and settings come back when you sign in again.",ok:"Sign out",danger:true});
      if(ok) pfSignOut(); } }; }
$("rail-me")?.addEventListener("contextmenu",e=>{ e.preventDefault(); railMeMenu(e.clientX,e.clientY); });
$("rail-me")?.addEventListener("keydown",e=>{ if(e.key==="ContextMenu"||(e.shiftKey&&e.key==="F10")){ e.preventDefault(); const r=e.currentTarget.getBoundingClientRect(); railMeMenu(r.right+6,r.top); } });
// The picture from last time, drawn before anything's asked of the app, so the rail is never blank at start
try{ const m=JSON.parse(localStorage.getItem("q-me")||"null"); if(m&&typeof m.html==="string"){ $("rail-av").innerHTML=m.html; $("rail-av").dataset.h=m.html;
  $("rail-me").classList.toggle("out",!m.on); $("rail-dot").hidden=!m.on; } }catch(_){}
// Your picture, on its own and first: start-up (main.js) keeps the loading screen up until it's drawn, so it never
// pops in afterwards. Your own photo and sign-in are kept on this PC; only a UEX avatar needs the profile as well.
let pfPicP=null;
function pfPicture(){ return pfPicP=pfPicP||(async()=>{
  const [a,p]=await Promise.all([api().account_status().catch(()=>null),api().profile_photo().catch(()=>null)]);
  if(a){ S.acct=a; S.acctAt=Date.now(); if(a.has_secret) S.drHasSecret=true; }
  if(p){ S.pfPhoto=p.photo||null; S.pfPhotoRemoved=!!p.removed; }
  if(!pfPhoto()&&!S.pfPhotoRemoved&&S.drHasSecret&&!S.drProf) await drProfLoad(false).catch(()=>{});
  syncRailMe(); const im=$("rail-av")?.querySelector("img"); if(im) await im.decode().catch(()=>{}); })().catch(()=>{}); }
// Everything the profile shows: asked for at start, and again when it opens
async function pfPrime(force){ if(pfPicP) await pfPicP; S.pfAt=Date.now(); const jobs=[];
  if(force||S.acct===undefined||S.acct===null) jobs.push(api().account_status().then(x=>{ S.acct=x; S.acctAt=Date.now(); }).catch(()=>{}));
  if(force||S.pfPhoto===undefined) jobs.push(api().profile_photo().then(x=>{ S.pfPhoto=x?.photo||null; S.pfPhotoRemoved=!!x?.removed; }).catch(()=>{ S.pfPhoto=null; }));
  if(S.drHasSecret&&(force||!S.drProf)) jobs.push(drProfLoad(force).catch(()=>{}));
  if(S.drHasSecret) jobs.push(drTrustLoad(force).catch(()=>{}));
  if(force||S.bk===undefined||S.bk===null) jobs.push(api().backup_status().then(x=>{ S.bk=x; }).catch(()=>{}));
  if(S.live?.log?.uex_token&&(force||!S.pfFleet)) jobs.push(api().fleet_list().then(x=>{ if(x?.ok) S.pfFleet=x.ships; }).catch(()=>{}));
  if(force||!S.gl.list) jobs.push(glLoad().catch(()=>{}));
  if(force||!S.pfPrefs) jobs.push(api().profile_prefs().then(x=>{ S.pfPrefs=x?.prefs||{}; }).catch(()=>{ S.pfPrefs=S.pfPrefs||{}; }));
  await Promise.allSettled(jobs); S.pfReady=true; syncRailMe(); if(S.tab==="profile") renderProfile(true); pfPublish(); }
function openProfile(){ renderProfile(true); pfPrime(Date.now()-(S.pfAt||0)>60000); }
function openProfileView(v){ S.pfView=v||"overview"; if(S.tab==="profile") return renderProfile(true); document.querySelector('.tab[data-tab="profile"]').click(); }
function renderProfile(force){ if(S.tab!=="profile") return;
  const a=document.activeElement;
  if(!force&&a&&($("pf-panel").contains(a)||$("pane-profile").contains(a))&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;   // don't redraw under typing
  pfSide(); pfMain(); syncRailMe(); }
// Account overview, under your photo: where your account stands, at a glance
function pfAcctOverview(){ const p=S.drProf, T=drTrustNow?.(), bk=S.bk, A=S.acct, lg=S.live?.log||{};
  const srv=!A||A.on===false?null:A.server, trusted=!!(p?.trust?.trusted||T?.trusted), uex=!!(lg.uex_token&&S.drHasSecret);
  const bad=!!(p?.banned||p?.uex_banned||A?.suspended||A?.banned);
  const when=bk?.at?new Date(bk.at*1000).toLocaleString([], {month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}):null;
  // The server check runs in the background on the app's side: ask again shortly until it has an answer
  if(A&&A.on!==false&&A.server==null&&!S.pfSrvAsk){ S.pfSrvAsk=true;
    setTimeout(()=>api().account_status().then(x=>{ if(x) S.acct={...S.acct,...x}; }).catch(()=>{}).finally(()=>{ S.pfSrvAsk=false; if(S.tab==="profile") renderProfile(true); }),2500); }
  const R=[["Quantum server",A?.on===false?"Off":srv==null?"Checking…":srv?"Connected":"Disconnected",srv?"ok":srv===false||A?.on===false?"bad":"","accounts"],
    ["UEX linked",uex?"Yes":"No",uex?"ok":"bad","accounts"],
    ["Last backup",when||(bk?.on===false||bk?.off?"Off":"Not yet"),when&&!bk.off?"ok":"","backup"],
    ["Account standing",!A?.signed_in&&!p?.username?"–":bad?"Bad":"Good",!A?.signed_in&&!p?.username?"":bad?"bad":"ok","overview"],
    ["Trusted contributor",trusted?"Yes":"No",trusted?"ok":"","overview"]];
  return `<div class="pf-glance"><div class="k">Account overview</div>${R.map(([t,v,c,go])=>`<button data-pfv="${go}"><i class="${c}"></i>${t}<span class="${c}">${esc(v)}</span></button>`).join("")}</div>`; }
function pfSide(){ const on=pfSignedIn(), p=S.drProf, t=S.drTrust, nm=pfName();
  const trusted=!!(p?.trust?.trusted||t?.trusted), rankI=p?.ranks?p.ranks.findIndex(x=>x[1]===p.rank?.name):-1;
  const counts={fleet:S.pfFleet?.length||"",gearlo:S.gl.list?.length||"",orgs:S.og.mine?.orgs?.length||"",listings:(S.pm.mine?.listings||[]).filter(l=>l.status==="active").length||""};
  const jb=on&&typeof jbEarned==="function"?jbEarned(S.jb?.data):[];
  const X=$("sec-extra"); if(X){ X.innerHTML=jb.length?`<div class="pf-badges pf-jbtop" title="Your best job badges">${jb.slice(0,3).map(b=>jbMedal(b,"sm")).join("")}</div>`:""; X.hidden=!jb.length; }
  $("pane-profile").innerHTML=`<div class="pf-me">
      <div class="pf-av-wrap" ${on||S.pfPhoto?'title="Right-click for profile options"':""}><div class="pf-av ${on?"":"out"}" tabindex="0" aria-haspopup="menu">${pfAvatar()}</div>
        <button class="pf-cam" data-pf="photo" aria-label="Change your profile photo" title="Change your profile photo">${IC_CAM}</button></div>
      <b class="pf-name">${esc(on?(nm||"Your profile"):"Not signed in")}</b>
      ${S.acct?.email?`<div class="muted pf-mail">${esc(S.acct.email)}</div>`:""}
      ${on?`<div class="pf-badges">${trusted?`<span class="pf-trust">✓ Trusted datarunner</span>`:p?.username?`<span class="pf-trust no">Not trusted yet</span>`:""}
        ${p?.rank?`<span class="rank-badge r${Math.max(0,rankI)}">${esc(p.rank.name)}</span>`:""}</div>`:""}
    </div>
    ${pfAcctOverview()}
    <input type="file" id="pf-file" accept="image/png,image/jpeg,image/webp" hidden>`; }
// ---- Laid out like an org's page: a banner made from your main ship, your headline numbers, tabs, and cards that
// follow the button style picked in Settings (the same .ogx-card / .ogx-stat / .ogx-plc pieces the Org page uses)
const pfMainShip=()=>{ const f=S.pfFleet||[]; return f.find(x=>x.main)||f[0]||null; };
// The biggest version of a ship picture we can ask for (RSI's "source" size, the wiki's 1600 px thumb); the hero
// lays it over the one we have, so if the bigger one isn't there the original still shows
function pfBigPhoto(u){ if(!u||typeof u!=="string") return null;
  if(/robertsspaceindustries\.com/.test(u)) return u.replace(/\/(store_small|store_large|store_slideshow_small|store_slideshow_large|store_hub_large|slideshow|slideshow_pager|post_section_header|product_thumb_large|subscribers_vault_thumbnail|channel_item_full|heap_infobox|infobox_wide)(\/|\.)/,"/source$2");
  if(/\/thumb\/.*\/\d+px-/.test(u)) return u.replace(/\/(\d+)px-/,"/1600px-");
  return u; }
const pfShipPhotoFull=sh=>sh?(sh.photo||(typeof ogxVehPhotoUrl==="function"?ogxVehPhotoUrl(sh.full)||ogxVehPhotoUrl(sh.name):null)):null;
function pfBanner(ph){ if(!ph) return `<div class="ogx-hero-bg"></div>`; const big=pfBigPhoto(ph);
  return `<div class="ogx-hero-bg"></div><div class="pfx-banner" style="background-image:${big&&big!==ph?`url('${esc(big)}'),`:""}url('${esc(ph)}')"></div><div class="pfx-banner-fade"></div>`; }
const pfShipPhoto=sh=>sh?(sh.photo||(typeof ogxVehPhoto==="function"?ogxVehPhoto(sh.full)||ogxVehPhoto(sh.name):null)):null;
const pfMonth=x=>{ if(!x) return null; const d=typeof x==="number"?new Date(x<1e12?x*1000:x):new Date(x); return isNaN(d)?null:d.toLocaleDateString([], {month:"short",year:"numeric"}); };
const pfLk=(v,t)=>`<a class="pfx-lk" data-pfv="${v}">${t}</a>`;
function pfCard(h,body,o={}){ return `<section class="ogx-card pfx-card ${o.cls||""}"${o.style?` style="${o.style}"`:""}><div class="ogx-ch"><h3>${h}</h3>${o.note!=null&&o.note!==""?`<span class="ogx-pill${o.g?" g":""}">${o.note}</span>`:""}${o.link?`<div class="ogx-ch-r">${o.link}</div>`:""}</div>${body}</section>`; }
function pfTile(label,val,sub,o={}){ const tag=o.v?"button":"div";
  return `<${tag} ${o.v?`type="button" data-pfv="${o.v}" title="Open ${esc(label)}"`:""} class="ogx-stat pfx-tile"><span class="l">${label}</span><b class="${o.cls||""}">${val}</b>${sub?`<small>${sub}</small>`:""}</${tag}>`; }
const pfStars=n=>`<span class="pfx-stars" aria-hidden="true">${"★".repeat(Math.round(n||0))}<i>${"★".repeat(5-Math.round(n||0))}</i></span>`;
// Your top org: the one you own, else the first one your profile shows
// Your card's header (Profile privacy): its numbers, whose org rank, the ship behind it. saved: ignore unsaved changes.
const PF_CSTATS=[["approved","Approved"],["ships","Ships"],["listings","Listings"],["orgs","Orgs"]];
const pfCardPref=saved=>({...(S.pfPrefs?.card||{}),...(saved?{}:S.pfCardDraft||{})});
// Your own Profile's header has its own choices (kept on this PC; set while you ⚙ Customise the Overview)
const pfHeadOwn=()=>{ try{ return JSON.parse(localStorage.getItem("q-pfhead")||"{}")||{}; }catch(_){ return {}; } };
const pfPrefOf=sc=>sc==="own"?pfHeadOwn():pfCardPref(sc);
const pfCardStats=saved=>{ const x=pfPrefOf(saved).stats; return Array.isArray(x)?x:PF_CSTATS.map(([k])=>k); };
function pfTopOrg(saved){ const L=pfOrdered(S.og.mine?.orgs||[],x=>x.id,"orgs",true).all, want=pfPrefOf(saved).org; return (want&&L.find(o=>String(o.id)===String(want)))||L.find(o=>o.owner)||L[0]||null; }
function pfBannerShip(saved){ const b=pfPrefOf(saved).banner, f=S.pfFleet||[]; return (b&&f.find(x=>String(x.uid)===String(b)))||pfMainShip(); }
function pfRankPlate(o){ if(!o) return ""; const R=[{},{},{}], rk=o.owner?R[0]:R[2];
  return `<span class="ogx-rkp ${o.owner?"own":"top"}" title="${esc(`${o.owner?"Owner · ":""}${o.my_rank||"Member"} of ${o.name}`)}">${typeof ogxRankEmblem==="function"?ogxRankEmblem({ranks:R},rk,26):""}<span class="t"><small>${o.owner?"Owner · ":""}${esc(o.tag||o.name)}</small><b>${esc(o.my_rank||"Member")}</b></span></span>`; }
function pfHero(){ const p=S.drProf, T=drTrustNow(), trusted=!!(p?.trust?.trusted||T?.trusted), sh=pfBannerShip("own"), ph=pfShipPhotoFull(sh), org=pfTopOrg("own"), on=new Set(pfCardStats("own"));
  const rt=S.pm.mine?.rating, lg=S.live?.log||{}, ls=(S.pm.mine?.listings||[]).filter(l=>l.status==="active").length;
  const st=!S.acct?.signed_in?"":S.so?.my==="invisible"?"Invisible":S.so?.my==="away"?"Away":"Online now";
  const sub=[org?`${esc(org.my_rank||"Member")} of <b>${esc(org.name)}</b> [${esc(org.tag)}]`:"",pfDate(S.acct?.joined||p?.first_seen)?`Joined ${pfDate(S.acct?.joined||p?.first_seen)}`:"",st?`<span class="${st==="Online now"?"g":""}">${st}</span>`:""].filter(Boolean).join(" · ");
  const stat=(n,t,v,c)=>`<button type="button" class="ogx-stat" data-pfv="${v}" title="Open ${t}"><b class="${c||""}">${n}</b><span>${t}</span></button>`;
  return `<header class="ogx-hero pfx-hero">${pfBanner(ph)}
    <div class="ogx-hero-in"><div class="pfx-avw"><div class="pfx-av">${pfAvatar()}</div><button class="pf-cam" data-pf="photo" aria-label="Change your profile photo" title="Change your profile photo">${IC_CAM}</button></div>
      <div class="ogx-hero-t"><div class="ogx-hero-n"><h1>${esc(pfName()||"Your profile")}</h1>${p?.rank?`<span class="ogx-tag">${esc(p.rank.name)}</span>`:""}${trusted?`<span class="pf-trust">✓ Trusted contributor</span>`:""}</div>
        ${sub?`<div class="ogx-sub">${sub}</div>`:""}
        ${p?.rated||rt?.stars!=null?`<div class="pfx-rates">${p?.rated?`${pfStars(p.stars)}<b>${p.stars.toFixed(1)}</b> datarunner`:""}${p?.rated&&rt?.stars!=null?`<i class="sep"></i>`:""}${rt?.stars!=null?`<span class="pfx-stars">★</span><b>${rt.stars}</b> trades and services · ${plural(rt.count,"review")}`:""}</div>`:""}</div>
      <div class="ogx-hero-stats">${p?.ok&&on.has("approved")?stat((p.accepted||0).toLocaleString(),"Approved","submissions"):""}${lg.uex_token&&on.has("ships")?stat((S.pfFleet||[]).length,"Ships","fleet"):""}${S.pm.mine&&!S.pm.mine.error&&on.has("listings")?stat(ls,"Listings","listings"):""}${S.og.mine&&!S.og.mine.error&&on.has("orgs")?stat((S.og.mine.orgs||[]).length,"Orgs","orgs","g"):""}
        <button class="btn small" data-pfv="preview" title="Your profile as other players see it">Preview profile</button></div></div>
</header>`; }
function pfTabs(v){ const c={fleet:S.pfFleet?.length,gearlo:S.gl.list?.length,orgs:S.og.mine?.orgs?.length,listings:(S.pm.mine?.listings||[]).filter(l=>l.status==="active").length};
  return `<nav class="ogx-tabs pfx-tabs" aria-label="Profile">${PF_VIEWS.map(([k,l])=>`<button data-pfv="${k}" class="${v===k?"on":""}" ${v===k?'aria-current="page"':""}>${l}${c[k]?`<i>${c[k]}</i>`:""}</button>`).join("")}</nav>`; }
// The Overview's widgets, for the org dashboard engine (orgdash.js): [title, group, size, needs, a line about it]
const PFD_W={card:["Your card","You",1,"","Your main ship, your org rank and you, as your org shows you"],
  drrating:["Datarunner rating","Datarunner",1,"","Your star rating and approved reports"],
  traderating:["Trades and services","Community",1,"","Your marketplace rating"],
  trusted:["Contributor status","Datarunner",1,"","Trusted or not, and how many criteria you meet"],
  orgrank:["Org rank","Community",1,"","Your rank in the org your card shows"],
  rank:["Datarunner rank","Datarunner",2,"","Your rank and how far to the next"],
  trust:["Trusted contributor","Datarunner",1,"","The checklist for trusted status"],
  subs:["Recent submissions","Datarunner",1,"","Your latest pictures, stations and alignments"],
  account:["Account and backup","Account",1,"","Your connections and your backup"],
  badges:["Job badges","You",1,"","The job badges you've earned"],
  orgs:["My orgs","Community",1,"","The orgs your profile shows"],
  listings:["My listings","Community",2,"","What you have up on the marketplace"],
  fleet:["My fleet","Ships and gear",3,"","The ships your profile shows"],
  gear:["My personal loadouts","Ships and gear",3,"","Your gear loadouts"]};
const PFD_DEF={rows:[{cols:[1.2,1,1],cells:[["card"],["drrating","trusted"],["traderating","orgrank"]]},{cols:[1],cells:[["rank"]]},{cols:[1,1,1],cells:[["trust"],["subs"],["account"]]},
  {cols:[1,2],cells:[["badges","orgs"],["listings"]]},{cols:[1],cells:[["fleet","gear"]]}]};
// Your profile card, as others see it: its widgets and their layout (Profile › Privacy › Customise; published with it)
const UPC_W={card:["Your card","You",1,"","Your main ship, your org rank and you"],
  drrating:["Datarunner rating","Ratings",1,"","Your star rating and approved reports"],
  traderating:["Trades and services","Ratings",1,"","Your marketplace rating (once you have one)"],
  trusted:["Contributor status","Ratings",1,"","Trusted contributor or not"],
  orgrank:["Org rank","Ratings",1,"","Your rank in the org your card shows"],
  badges:["Job badges","You",1,"","The job badges you've earned (when Jobs shows them)"],
  orgs:["Orgs","Community",1,"","The orgs your profile shows"],
  listings:["Listings","Community",2,"","What you have up on the marketplace"],
  reviews:["Trade reviews","Community",2,"","What players said after trading with you"],
  fleet:["Fleet","Ships and gear",3,"","Your ships, and each one's loadouts"],
  gear:["Gear loadouts","Ships and gear",3,"","Your gear loadouts"]};
const UPC_DEF={rows:[{cols:[1.2,1,1],cells:[["card"],["drrating","trusted"],["traderating","orgrank"]]},{cols:[1,1],cells:[["badges"],["orgs"]]},{cols:[1],cells:[["listings","reviews","fleet","gear"]]}]};
// Layouts from before ratings were split up: "ratings" becomes its four tiles, in its place
function pfMigL(v){ if(!v||!Array.isArray(v.rows)) return v; const x=JSON.parse(JSON.stringify(v));
  for(const r of x.rows) if(Array.isArray(r.cells)) r.cells=r.cells.map(c=>Array.isArray(c)?c.flatMap(k=>k==="ratings"?["drrating","traderating","trusted","orgrank"]:[k]):c); return x; }
function pfDashScope(){ if(typeof OGD_SCOPES==="undefined") return false;
  if(!S.pfMigDone){ S.pfMigDone=true; for(const k of ["q-pfdash-me","q-pubcard-me"]) try{ const raw=localStorage.getItem(k); if(raw&&raw.includes('"ratings"')) localStorage.setItem(k,JSON.stringify(pfMigL(JSON.parse(raw)))); }catch(_){} }
  if(!OGD_SCOPES.profile) OGD_SCOPES.profile={W:PFD_W,groups:["You","Datarunner","Account","Community","Ships and gear"],def:PFD_DEF,key:"q-pfdash-",add:"Every part of your profile."};
  if(!OGD_SCOPES.pubcard) OGD_SCOPES.pubcard={W:UPC_W,groups:["You","Ratings","Community","Ships and gear"],def:UPC_DEF,key:"q-pubcard-",add:"Everything your profile card can show. Others see the layout you save here."};
  return true; }
// A card's layout drawn for viewing (no Customise): rows of columns, each a stack of widgets
function upLayoutHtml(L,parts){ return `<div class="ogd-rows pfx-dash upc-rows">${L.rows.map(r=>{
    // a column with nothing to show (no trade rating yet, not in an org…) is left out and the rest share the row,
    // so a card never has a hole in it
    const Z=r.cells.map((ids,i)=>({w:r.cols[i]||1,c:ids.map(k=>parts[k]).filter(Boolean)})).filter(z=>z.c.length); if(!Z.length) return "";
    return `<div class="ogd-grid n${Z.length}" style="grid-template-columns:${Z.map(z=>`minmax(0,${z.w}fr)`).join(" ")}">${Z.map(z=>`<div class="ogd-zone">${z.c.map(c=>`<div class="ogd-cell">${c}</div>`).join("")}</div>`).join("")}</div>`; }).join("")}</div>`; }
// A player's card, as an org shows its members: their main ship behind it, their rank plate, them, their ship
function pfPlacard(o){ const big=pfBigPhoto(o.photo);
  return `<div class="ogx-card pfx-plc">${o.photo?`<div class="pfx-plc-ph" style="background-image:${big&&big!==o.photo?`url('${esc(big)}'),`:""}url('${esc(o.photo)}')"></div>`:`<div class="pfx-plc-ph none"></div>`}<div class="pfx-plc-sh"></div>
    <div class="pfx-plc-top">${o.plate||""}</div>
    <div class="pfx-plc-b"><div class="pfx-plc-who">${o.av}<div class="w"><b title="${esc(o.name||"")}">${esc(o.name||"")}</b><small class="${o.on?"on":""}">${esc(o.status||"")}</small></div></div>
      <div class="pfx-plc-ship"><span>Main ship</span>${o.ship?`<b>${o.ship}</b>`:`<b class="muted">${esc(o.none||"No ships shared")}</b>`}</div>
      <div class="pfx-plc-f"><span>${o.f1||""}</span><span>${o.f2||""}</span></div></div></div>`; }
function pfIntro(t,sub,tiles){ return `<div class="pfx-intro"><div><h2>${t}</h2>${sub?`<p>${sub}</p>`:""}</div></div>${tiles&&tiles.length?`<div class="pfx-tiles">${tiles.join("")}</div>`:""}`; }

function pfMain(){ const P0=$("pf-panel"), v=S.pfView, on=pfSignedIn(), p=S.drProf, lg=S.live?.log||{};
  P0.classList.toggle("pfx",on);
  if(on){ if(S.acct?.signed_in){ pfLoadOrgs(); if(pfStale(S.pm.mine,S.pfPmAt)&&!S.pfPmBusy){ S.pfPmBusy=true; S.pfPmAt=Date.now(); pmLoadMine().finally(()=>{ S.pfPmBusy=false; renderProfile(true); }); } }
    P0.innerHTML=`${pfHero()}${pfTabs(v)}<div class="pfx-body" id="pf-body"></div>`; }
  const P=on?$("pf-body"):P0;
  const row=(k,val)=>`<div class="vd-row"><span>${k}</span><b>${val}</b></div>`;
  const acct=acctHtml(), muted=t=>`<div class="muted" style="font-size:13px;padding:6px 0">${t}</div>`;
  if(!on){
    const feat=[["Backups","Your fleet, loadouts, waypoints, trade routes and mapped stations, encrypted, back on any PC.",'<path d="M7 18a5 5 0 010-10 6 6 0 0111 2 4 4 0 010 8z"/><path d="M12 11v6M9 14l3-3 3 3"/>'],
        ["Your name on what you find","Price reports, pictures, station positions and planet alignments count toward your rank.",'<path d="M5 4h14v16H5zM9 9h6M9 13h6M9 17h3"/>'],
        ["Trusted status","Once you're trusted, what you send goes live for everyone straight away.",'<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/><path d="M9 12l2 2 4-4"/>'],
        ["A profile and a card","Your photo, your main ship and your org rank, on a card other players see.",'<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-7 8-7s8 3 8 7"/>'],
        ["Orgs and the marketplace","Join or run an org, and buy, sell and offer services with other players.",'<rect x="9" y="3" width="6" height="5" rx="1.2"/><rect x="3" y="16" width="6" height="5" rx="1.2"/><rect x="15" y="16" width="6" height="5" rx="1.2"/><path d="M12 8v4M6 16v-4h12v4"/>']];
    P0.classList.add("pfx");
    P.innerHTML=`<header class="ogx-hero pfx-hero"><div class="ogx-hero-bg"></div><div class="ogx-hero-in"><div class="pfx-avw"><div class="pfx-av out">${pfAvatar()}</div></div>
        <div class="ogx-hero-t"><div class="ogx-hero-n"><h1>Sign in</h1></div><div class="ogx-sub">Everything in Quantum works without an account. Sign in for backups, a profile, orgs and the marketplace.</div></div></div></header>
      <div class="pfx-body"><div class="pfx-g2 pfx-signin">${acct?pfCard("Quantum account",`<div class="pfx-note">${acct}</div>`,{note:"Quantum and quantumsc.org"}):pfCard("Connect with UEX",`<div class="pfx-note">${uexSectionInner()}</div>`)}
        ${pfCard("What you get",feat.map(([t,d,ic])=>`<div class="pfx-feat"><span class="ic"><svg viewBox="0 0 24 24" aria-hidden="true">${ic}</svg></span><div><b>${t}</b><small>${d}</small></div></div>`).join(""))}</div></div>`;
    if(!acct) fillUexStatus(false); return; }
  if(v==="accounts"){
    P.innerHTML=`${pfIntro("Linked accounts","Your Quantum account and your UEX keys",[
        pfTile("Quantum server",S.acct?.on===false?"Off":S.acct?.server==null?"Checking":S.acct.server?"Connected":"Disconnected",S.acct?.signed_in?"Signed in":"Not signed in",{cls:S.acct?.server?"g":S.acct?.server===false?"warn":""}),
        pfTile("UEX token",lg.uex_token?"Saved":"Not set",lg.uex_token?"Prices and trade data":"Add it below",{cls:lg.uex_token?"g":"warn"}),
        pfTile("Datarunner key",S.drHasSecret?"Saved":"Not set",S.drHasSecret?esc(S.drProf?.username||S.acct?.uex||"Connected"):"Add it below",{cls:S.drHasSecret?"g":"warn"})])}
      <div class="pfx-g2">${acct?pfCard("Quantum account",`<div class="pfx-note">${acct}</div>`,{note:"Quantum and quantumsc.org"}):""}${pfCard("UEX keys",`<div class="pfx-note">${uexSectionInner()}</div>`,{note:"Prices, fleet, components, datarunning",cls:acct?"":"pfx-span"})}</div>`;
    fillUexStatus(false); return; }
  if(v==="backup"){ const bk=S.bk, x=backupParts();
    const tiles=[pfTile("Status",!bk?"Checking":!bk.on?"Off":!bk.has_key?"Needs UEX":bk.off?"Off":"On",!bk?"":!bk.on?"Community features are off":!bk.has_key?"Add your UEX Bearer Token":bk.off?"Off for this PC":"Backing up automatically",{cls:bk?.on&&bk?.has_key&&!bk.off?"g":"warn"}),
      pfTile("Last backup",bk?.at?fmtAgo(bk.at):"Not yet","Within a minute of a change"),pfTile("Locked with","UEX token","Encrypted on this PC")];
    P.innerHTML=`${pfIntro("Backup","Encrypted on this PC, kept on the Quantum server",tiles)}
      ${typeof x==="string"?pfCard("Your backup",`<div class="pfx-note">${x||"Checking…"}</div>`)
        :`<div class="pfx-g2">${pfCard("Your backup",`${row("Status",esc(!bk.on?"Off":!bk.has_key?"Needs your UEX Bearer Token":bk.off?"Off for this PC":"On"))}${row("Last backup",esc(bk.at?fmtAgo(bk.at):"Not yet"))}<div class="pfx-note" style="padding-top:10px">${x.state}</div>${x.actions}`)}
          ${pfCard("How it works",x.about.map(([h,t])=>`<div class="pf-about"><b>${h.replace(/\.$/,"")}</b><span>${t}</span></div>`).join(""))}</div>`}`; return; }
  if(v==="submissions"){
    const c=(p?.contrib||[]).slice().sort((x,y)=>(y.at||0)-(x.at||0)), dec=p?.ok&&typeof drDecided==="function"?drDecided(p):null;
    P.innerHTML=`${pfIntro("Submissions","Prices, pictures, station positions and alignments you've sent",p?.ok?[
        pfTile("Approved",(p.accepted||0).toLocaleString(),`of ${(p.reports||0).toLocaleString()} sent`),
        pfTile("Rating",p.rated?`${p.stars.toFixed(1)} <span class="pfx-stars">★</span>`:"–",dec?`${dec.approved} approved · ${dec.rejected} rejected`:""),
        pfTile("Rank",esc(p.rank?.name||"–"),p.rank?.next?`${plural(p.rank.next.at-p.rank.count,"more report")} to ${esc(p.rank.next.name)}`:"Highest rank",{cls:"gold"})]:null)}
      ${p?.ok?pfCard("Your datarunner profile",drProfileCard(p,typeof drMyName==="function"?drMyName():""),{link:S.drHasSecret&&lg.uex_token?`<button class="btn small" data-pf="mine">Open all my price reports</button>`:""})
        :pfCard("Your datarunner profile",muted(S.drHasSecret?"Loading your datarunner profile…":"Add your UEX Secret Key under Linked accounts to see your submissions, rank and rating."))}
      ${c.length?pfCard("Pictures, stations and alignments",`<div class="pfx-contrib">${c.slice(0,40).map(drContribCard).join("")}</div>`,{note:plural(c.length,"item")}):""}`; return; }
  if(v==="fleet"||v==="gearlo"||v==="orgs"||v==="listings") return pfArrangeView(v);
  if(v==="privacy") return pfPrivacyView();
  // ---- Overview
  const bk=S.bk, T=drTrustNow(), trusted=!!(p?.trust?.trusted||T?.trusted), org=pfTopOrg("own"), rt=S.pm.mine?.rating, sh=pfMainShip();
  const c=(p?.contrib||[]).slice().sort((x,y)=>(y.at||0)-(x.at||0)).slice(0,6);
  const what={photo:"Picture",alignment:"Alignment",pad:"Landing pad",missing:"Doesn't exist",place:"Station position"};
  const ships=S.pfFleet||[], los=(S.gl.list||[]).slice().sort((a,b)=>(b.main?1:0)-(a.main?1:0));
  const shipsOn=pfOrdered(ships,x=>x.uid,"ships",true), losOn=pfOrdered(los,x=>x.id,"gearlo",true);
  // Your card, as your org shows it: your main ship behind it, your rank plate, you
  const st=S.so?.my==="invisible"?"Invisible":S.so?.my==="away"?"Away":"Online";
  const placard=pfPlacard({photo:pfShipPhotoFull(sh),plate:pfRankPlate(org),av:`<span class="pfx-av sm">${pfAvatar()}</span>`,name:pfName(),status:st,on:st==="Online",
    ship:sh?esc(sh.full||sh.name):null,none:lg.uex_token?"No ships yet":"Add your UEX Bearer Token",
    f1:sh?[sh.loadouts>1?plural(sh.loadouts,"loadout"):"",sh.scu?`${sh.scu} SCU`:""].filter(Boolean).join(" · ")||plural(ships.length,"ship"):"",
    f2:pfMonth(S.acct?.joined||p?.first_seen)?`Joined ${pfMonth(S.acct?.joined||p?.first_seen)}`:""});
  const tiles=[pfTile("Datarunner rating",p?.rated?`${p.stars.toFixed(1)} <span class="pfx-stars">★</span>`:"–",p?.ok?`${(p.accepted||0).toLocaleString()} approved${p.rated&&typeof drDecided==="function"?` · ${drDecided(p).rejected} rejected`:""}`:S.drHasSecret?"Loading…":"Add your UEX Secret Key",{v:"submissions"}),
    rt?.stars!=null?pfTile("Trades and services",`${rt.stars} <span class="pfx-stars">★</span>`,plural(rt.count,"review"),{v:"listings"}):pfTile("Trades and services","–","No reviews yet",{v:"listings"}),
    pfTile("Contributor status",trusted?"Trusted":T?.info?.revoked?"Off":"Not yet",T?.info?.checks?`Meets ${Object.values(T.info.checks).filter(x=>x.ok).length} of ${Object.keys(T.info.checks).length} criteria`:"",{cls:trusted?"g":""}),
    org?pfTile("Org rank",`<span class="sm">${esc(org.my_rank||"Member")}</span>`,`${org.owner?"Owner of ":""}${esc(org.name)} [${esc(org.tag)}]`,{cls:"gold",v:"orgs"}):pfTile("Org rank","–","Not in an org",{v:"orgs"})];
  const ladder=p?.ok&&p.ranks?pfCard("Datarunner rank",`<div class="pfx-rk"><b>${esc(p.rank.name)}</b><span class="muted">${p.rank.next?`${plural(p.rank.next.at-p.rank.count,"more approved report")} to <b style="color:var(--ink)">${esc(p.rank.next.name)}</b>`:"Highest rank reached"}</span></div>
      <div class="pfx-ladder">${p.ranks.slice(1).map((x,i)=>`<div class="${x[1]===p.rank.name?"on":p.rank.count>=x[0]?"done":""}"><i></i><b>${esc(x[1])}</b><small>${x[0]}${i===p.ranks.length-2?"+":"–"+(p.ranks[i+2][0]-1)}</small></div>`).join("")}</div>`):"";
  const ck=T?.info?.checks, tick=(ok,label,val)=>`<div class="vd-row"><span><i class="pf-ck ${ok?"ok":""}" aria-label="${ok?"Met":"Not met yet"}">${ok?"✓":""}</i>${label}</span><b>${val}</b></div>`;
  const trust=pfCard("Trusted contributor",`<p class="pfx-lead">${T?.info?.revoked?"Trust was turned off for your account by the server owner."
      :trusted?"Your pictures and station positions go live straight away. Keep meeting these to stay trusted."
      :"Meet all of these and you're trusted: your pictures and station positions go live without waiting for review."}</p>
    ${ck?[tick(ck.reports.ok,`${ck.reports.need} approved price reports`,`${ck.reports.have} / ${ck.reports.need}`),
          tick(ck.days.ok,`${ck.days.need} days since your first approved report`,`${ck.days.have} / ${ck.days.need}`),
          tick(ck.clean.ok,`No rejections in the last ${ck.clean.days} days`,ck.clean.have?`${ck.clean.have} rejected`:"None"),
          tick(ck.approval.ok,`${ck.approval.need}% approval or better`,ck.approval.have!=null?`${ck.approval.have}%`:"–")].join("")
      :muted(!S.drHasSecret?"Add your UEX Secret Key to start."
          :!T?"Checking your progress…"
          :!T.ok?(T.sign_in_status==="invalid_secret_key"?"UEX didn't accept your secret key. Copy it again from your UEX profile into Linked accounts."
                 :`Couldn't check your progress with the Quantum server just now. <a data-pf="trust-retry" style="cursor:pointer;color:var(--route-2)">Try again</a>`)
          :T.info?.owner?"You're the server owner, so there's no checklist to meet."
          :trusted?"You meet every criterion.":"The Quantum server didn't send your progress.")}`,{note:trusted?"✓ Trusted":"",g:true});
  const subs=pfCard("Recent submissions",c.length?c.map(x=>{ const [l,col]=CB_ST[x.status]||[x.status||"",var_dim];
      return `<div class="vd-row"><span style="min-width:0"><b class="pfx-rt">${esc(what[x.type]||"Station position")}</b><small class="pfx-rs">${esc(x.name||"")}${x.at?` · ${fmtAgo(x.at)}`:""}</small></span><span style="color:${col};font-size:12px;white-space:nowrap">${esc(l)}</span></div>`; }).join("")
    :muted(S.drHasSecret?"Nothing sent yet. Pictures, station positions and alignments you send show up here.":"Add your UEX Secret Key under Linked accounts to send reports."),{link:pfLk("submissions","See all")});
  const keys=`<div class="vd-row"><span>Quantum account</span>${connPill(S.acct?.signed_in?"ok":"none",S.acct?.signed_in?"Connected":null)}</div>
    <div class="vd-row"><span>UEX Bearer Token</span>${connPill(lg.uex_token?"ok":"none",lg.uex_token?"Connected":null)}</div>
    <div class="vd-row"><span>UEX Secret Key</span>${connPill(S.drHasSecret?"ok":"none",S.drHasSecret?"Connected":null)}</div>
    ${row("Backup",esc(!bk?"Checking…":!bk.on||bk.off?"Off":!bk.has_key?"Needs your UEX token":`On · ${bk.at?fmtAgo(bk.at):"not yet"}`))}
    ${bk?.on&&bk?.has_key&&!bk.off?`<div class="row" style="gap:6px;margin-top:10px"><button class="btn small" data-a="bknow" ${S.bkBusy?"disabled":""}>${S.bkBusy==="save"?"Backing up…":"Back up now"}</button></div>`:""}`;
  const account=pfCard("Account and backup",keys,{link:pfLk("accounts","Manage")});
  // Badges and orgs
  const jd=S.jb?.data, E=typeof jbEarned==="function"&&jd?.ok?jbEarned(jd):[];
  const om=S.og.mine, oO=pfOrdered(om?.orgs||[],x=>x.id,"orgs",true);
  const orgRows=!om?muted("Loading…"):om.error?muted(esc(om.error)):oO.shown.length?oO.shown.map(o=>`<div class="pf-org" data-pforg="${esc(String(o.id))}">${ogLogo(o,1)}<div class="who"><b>${esc(o.name)}${o.verified?` <span style="color:#9fe0b4" title="Verified with RSI">✓</span>`:""}</b><small>[${esc(o.tag)}]${o.my_rank?` · ${esc(o.my_rank)}`:""}${o.owner?" · Owner":""}</small></div></div>`).join("")
    :(om.orgs||[]).length?muted(`No orgs chosen to show. <a data-pfv="orgs" style="cursor:pointer;color:var(--route-2)">Choose some</a>`):muted(`You're not in an org yet. <a data-pftab="orgs" style="cursor:pointer;color:var(--route-2)">Find or create one</a>`);
  const badges=jd?.ok?pfCard("Job badges",E.length?`<div class="pf-jbadges">${E.slice(0,6).map(b=>`<div>${jbMedal(b,"md")}<b>${esc(b.name)}</b><span class="jb-btier t-${b.tier}">${esc(b.tier_name)}</span></div>`).join("")}</div>`
      :muted("None yet. Finish 5 jobs of a role in Jobs for its Bronze badge."),{note:`${E.length} of ${jd.badges?.length||0} roles · ${jd.badges_shown?"on your profile":"hidden"}`,link:`<a data-pfjobs="1" class="pfx-lk">See all</a>`}):"";
  const orgs=oO.off?"":pfCard("My orgs",orgRows,{note:oO.shown.length||"",link:pfLk("orgs","Arrange")});
  // Listings
  const pm=S.pm.mine, oL=pfOrdered((pm?.listings||[]).filter(l=>l.status==="active"),x=>x.id,"listings",true);
  const lcard=l=>`<div class="ogx-card pfx-mini" data-pflisting="${esc(String(l.id))}" data-pfkind="${l.kind==="service"?"pm-services":"pm-items"}">${pmPh(l.photo)}<div class="tx"><b>${esc(l.title)}</b><small>${l.unit==="quote"?"Quote":pmA(l.price)}${l.kind==="item"?` · ${l.qty} left`:" · Service"}</small></div></div>`;
  const listings=oL.off||!S.acct?.signed_in?"":pfCard("My listings",!pm?muted("Loading…"):pm.error?muted(esc(pm.error)):oL.shown.length?`<div class="pfx-cards">${oL.shown.map(lcard).join("")}</div>`
      :oL.all.length?muted(`No listings chosen to show. <a data-pfv="listings" style="cursor:pointer;color:var(--route-2)">Choose some</a>`)
      :muted(`Nothing up for sale. <a data-pftab="pm-items" style="cursor:pointer;color:var(--route-2)">Sell an item</a> or <a data-pftab="pm-services" style="cursor:pointer;color:var(--route-2)">offer a service</a>.`),
    {note:oL.all.length?`${oL.shown.length} of ${oL.all.length} shown`:"",link:pfLk("listings","Arrange")});
  const shipCard=x=>`<div class="ogx-card pfx-ship" data-pfship="${esc(x.uid||"")}"><div class="ph">${pfShipPhoto(x)?`<img src="${esc(pfShipPhoto(x))}" alt="" loading="lazy" referrerpolicy="no-referrer">`:phCard("vehicle")}</div>
      <div class="tx"><b>${x.main?"★ ":""}${esc(x.full||x.name||"")}</b><small>${esc([x.maker,x.scu?`${x.scu} SCU`:"",x.loadouts>1?plural(x.loadouts,"loadout"):""].filter(Boolean).join(" · "))}</small></div></div>`;
  const fleet=shipsOn.off?"":pfCard("My fleet",!lg.uex_token?muted("Add your UEX Bearer Token to keep your fleet here."):ships.length?shipsOn.shown.length?`<div class="pfx-cards">${shipsOn.shown.map(shipCard).join("")}</div>`
      :muted(`No ships chosen to show. <a data-pfv="fleet" style="cursor:pointer;color:var(--route-2)">Choose some</a>`):muted("No ships yet."),
    {note:ships.length?plural(ships.length,"ship"):"",link:ships.length?pfLk("fleet","Arrange"):""});
  const gear=losOn.off?"":pfCard("My personal loadouts",los.length?losOn.shown.length?`<div class="grid pfx-glgrid">${losOn.shown.map(glCard).join("")}</div>`:muted(`No loadouts chosen to show. <a data-pfv="gearlo" style="cursor:pointer;color:var(--route-2)">Choose some</a>`)
      :muted(`No gear loadouts yet. Make one for each kind of job in Gear › Loadouts. <a data-pfv="opengearlo" style="cursor:pointer;color:var(--route-2)">Make one</a>`),
    {note:los.length?plural(los.length,"loadout"):"",link:los.length?pfLk("gearlo","Arrange"):""});
  // Your overview is a dashboard, like an org's: ⚙ Customise moves, adds and hides these (kept on this PC)
  const parts={card:placard,drrating:tiles[0],traderating:tiles[1],trusted:tiles[2],orgrank:tiles[3],rank:ladder,trust,subs,account,badges,orgs,listings,fleet,gear};
  if(typeof ogDashBoard!=="function"){ P.innerHTML=Object.values(parts).join(""); fillGearPictures(P); return; }
  pfDashScope();
  P.innerHTML=`${S.og.dashEdit==="profile"?pfCard("Header",pfCardHeadHtml("own"),{note:"Your Profile only, on this PC. Your card for others is set in Profile privacy.",cls:"pfx-gap"}):""}<div class="pfx-dash">${ogDashBoard("profile","me",k=>parts[k]||"")}</div>`;
  ogDashWire(P,{sc:"profile",oid:"me",render:()=>renderProfile(true)});
  fillGearPictures(P); }
const var_dim="var(--dim)";
// Your job badges (from Jobs): the ones earned, and whether your profile shows them
function pfJobBadgesHtml(link){ const d=S.jb?.data; if(!d?.ok||!d.badges||typeof jbEarned!=="function") return "";
  const E=jbEarned(d);
  return `<div class="vd-sec vd-full"><div class="mk-h">Job badges<span class="mk-note">${E.length} of ${d.badges.length} roles${d.badges_shown?" · shown on your profile":" · hidden from your profile"}</span>
      <a data-pfjobs="1" style="cursor:pointer;color:var(--route-2);font-size:12.5px;margin-left:auto">See all</a></div>
    ${E.length?`<div class="pf-jbadges">${E.map(b=>`<div>${jbMedal(b,"md")}<b>${esc(b.name)}</b><span class="jb-btier t-${b.tier}">${esc(b.tier_name)}</span></div>`).join("")}</div>`
      :`<div class="muted" style="font-size:13px;padding:6px 0">None yet. Finish 5 jobs of a role in Jobs for its Bronze badge.</div>`}</div>`; }
document.addEventListener("click",e=>{ if(e.target.closest?.("[data-pfjobs]")) jbOpenRole("all"); });
// ---- Profile overview: your orgs and what you have up on the marketplace (loaded once, when the overview opens)
// Asked again when the last answer was an error (signed out at the time, the server was busy): the overview
// used to keep that first answer, so your orgs never showed after signing in.
function pfStale(m,at){ return m===null||((m?.error||m?.signed_in===false)&&Date.now()-(at||0)>10000); }
function pfLoadOrgs(){ if(S.pfOgBusy||!pfStale(S.og.mine,S.pfOgAt)) return; S.pfOgBusy=true; S.pfOgAt=Date.now();
  ogLoadMine().finally(()=>{ S.pfOgBusy=false; renderProfile(true); }); }
function pfCommunityHtml(){ if(!S.acct?.signed_in) return "";
  pfLoadOrgs();
  if(pfStale(S.pm.mine,S.pfPmAt)&&!S.pfPmBusy){ S.pfPmBusy=true; S.pfPmAt=Date.now(); pmLoadMine().finally(()=>{ S.pfPmBusy=false; renderProfile(true); }); }
  const go=(attr,t)=>`<a ${attr} style="cursor:pointer;color:var(--route-2);margin-left:auto;text-transform:none;letter-spacing:0;font-weight:500;font-size:12px">${t}</a>`;
  const om=S.og.mine, pm=S.pm.mine, oO=pfOrdered(om?.orgs||[],x=>x.id,"orgs",true), oL=pfOrdered((pm?.listings||[]).filter(l=>l.status==="active"),x=>x.id,"listings",true);
  const orgs=oO.shown, ls=oL.shown;
  const items=ls.filter(l=>l.kind!=="service"), svcs=ls.filter(l=>l.kind==="service");
  const orgBody=!om?`<div class="muted" style="font-size:13px;padding:6px 0">Loading…</div>`:om.error?`<div class="muted" style="font-size:13px;padding:6px 0">${esc(om.error)}</div>`
    :(om.orgs||[]).length&&!orgs.length?`<div class="muted" style="font-size:13px;padding:6px 0">No orgs chosen to show. <a data-pfv="orgs" style="cursor:pointer;color:var(--route-2)">Choose some</a></div>`
    :orgs.length?orgs.map(o=>`<div class="pf-org" data-pforg="${esc(String(o.id))}">${ogLogo(o,1)}<div class="who"><b>${esc(o.name)}${o.verified?` <span style="color:#9fe0b4" title="Verified with RSI">✓</span>`:""}</b><small>[${esc(o.tag)}]${o.my_rank?` · ${esc(o.my_rank)}`:""}${o.owner?" · Owner":""}</small></div></div>`).join("")
    :`<div class="muted" style="font-size:13px;padding:6px 0">You're not in an org yet. <a data-pftab="orgs" style="cursor:pointer;color:var(--route-2)">Find or create one</a></div>`;
  const mini=l=>`<div class="pm-mini" data-pflisting="${esc(String(l.id))}" data-pfkind="${l.kind==="service"?"pm-services":"pm-items"}">${pmPh(l.photo)}<div class="who"><b>${esc(l.title)}</b><small>${l.unit==="quote"?"Quote":pmA(l.price)}${l.kind==="item"?` · ${l.qty} left`:""}</small></div></div>`;
  const grp=(t,list)=>list.length?`<div class="pf-subh">${t} <span class="muted">${list.length}</span></div><div class="pm-mylist">${list.slice(0,6).map(mini).join("")}</div>`:"";
  const lsBody=!pm?`<div class="muted" style="font-size:13px;padding:6px 0">Loading…</div>`:pm.error?`<div class="muted" style="font-size:13px;padding:6px 0">${esc(pm.error)}</div>`
    :oL.all.length&&!ls.length?`<div class="muted" style="font-size:13px;padding:6px 0">No listings chosen to show. <a data-pfv="listings" style="cursor:pointer;color:var(--route-2)">Choose some</a></div>`
    :ls.length?grp("Items for sale",items)+grp("Services",svcs)
    :`<div class="muted" style="font-size:13px;padding:6px 0">Nothing up for sale. <a data-pftab="pm-items" style="cursor:pointer;color:var(--route-2)">Sell an item</a> or <a data-pftab="pm-services" style="cursor:pointer;color:var(--route-2)">offer a service</a>.</div>`;
  return `${oO.off?"":`<div class="vd-sec"${oL.off?' style="grid-column:span 3"':""}><div class="mk-h">My orgs${om&&!om.error?`<span class="mk-note">${orgs.length||""}</span>`:""}${go('data-pfv="orgs"',"Arrange")}</div>${orgBody}</div>`}
    ${oL.off?"":`<div class="vd-sec" style="grid-column:span ${oO.off?3:2}"><div class="mk-h">My listings${ls.length?`<span class="mk-note">${ls.length} shown</span>`:""}${go('data-pfv="listings"',"Arrange")}</div>${lsBody}</div>`}`; }
// ---- What your profile shows of your fleet and gear loadouts: which ones, in what order, and how many.
const PF_COUNTS=[1,2,3,4,5,6,7,8,9,10];
// The saved choices, or the draft being changed on the Arrange page (saved with Save)
const pfPref=key=>S.pfDraft?.[key]||S.pfPrefs?.[key]||{};
function pfOrdered(list,idOf,key,saved){ const dflt=key==="orgs"?10:8; const pr=(saved?S.pfPrefs?.[key]:pfPref(key))||{}, ord=pr.order||[], hid=new Set(pr.hidden||[]), pos=new Map(ord.map((id,i)=>[String(id),i]));
  const all=list.map((x,i)=>[x,i]).sort((a,b)=>(pos.get(String(idOf(a[0])))??1e6+a[1])-(pos.get(String(idOf(b[0])))??1e6+b[1])).map(([x])=>x);
  const count=Math.max(1,Math.min(10,pr.count??dflt)); return {all, shown:all.filter(x=>!hid.has(String(idOf(x)))).slice(0,count), count, hidden:hid, off:!!pr.off}; }
const pfDirty=key=>!!S.pfDraft?.[key]&&JSON.stringify(S.pfDraft[key])!==JSON.stringify(S.pfPrefs?.[key]||{});
// ---- Anti-AFK (Settings > Hotkeys): a harmless input every 1 to 4 minutes, at random, so the game doesn't log you out
function afkHtml(a){ const f=a.afk||{}, keys=["","F5","F6","F7","F8","F9","F10","F11","F12"], used=[a.hotkey,a.loc_hotkey,a.shot_hotkey,a.chat_key].filter(Boolean);
  const nx=f.on&&f.next?Math.max(0,Math.round(f.next-Date.now()/1000)):null;
  return `<div class="afk-box"><div class="row" style="gap:10px"><span class="dot ${f.on?"on":""}"></span><div style="flex:1;min-width:0"><b>Anti-AFK</b>
      <div class="muted" style="font-size:12px">${f.on?`On${nx!=null?` · next in ${nx>=60?Math.round(nx/60)+" min":nx+" s"}`:""}${f.last?` · last ${new Date(f.last*1000).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}`:""}`:"Off. Keeps the game from logging you out"}</div></div>
      <button class="btn small ${f.on?"":"primary"}" id="s-afktoggle">${f.on?"Turn off":"Turn on"}</button></div>
    <div class="setgrid" style="margin-top:8px">
      <span class="k">On / off key</span><select class="field" id="s-afkkey">${keys.map(k=>`<option value="${k}" ${k===(f.hotkey||"")?"selected":""} ${k&&used.includes(k)?"disabled":""}>${k||"Off "}${k&&used.includes(k)?" (used)":""}</option>`).join("")}</select>
      <span class="k" title="What Quantum sends every 1 to 4 minutes">It sends</span><select class="field" id="s-afkact">
        <option value="nudge" ${f.action!=="f13"&&f.action!=="mobiglas"?"selected":""}>Tiny mouse nudge</option>
        <option value="f13" ${f.action==="f13"?"selected":""}>F13 (unused key)</option>
        <option value="mobiglas" ${f.action==="mobiglas"?"selected":""}>mobiGlas open/close</option></select></div>
    <label class="row" style="gap:8px;margin-top:6px;cursor:pointer;font-size:12.5px"><input type="checkbox" id="s-afkfocus" ${f.focus?"checked":""}> Switch to Star Citizen if not in focus.</label>
    <div class="muted" style="font-size:11.5px;margin-top:4px">Use Anti-AFK feature at your own risk.</div></div>`; }
// ---- Location clock: drag it to a custom spot on a picture of the game window (saved as fractions of it)
// Dragging an overlay in its Settings screen box: within SNAP of the middle (across, or down) it snaps there and a
// dotted centre line shows, so it's easy to put it dead centre at the top, say. Hold Alt to place it freely.
const SNAP=0.025;
function snapPos(box,pos,alt){ let gx=null, gy=null;
  if(!alt&&Math.abs(pos.x-0.5)<SNAP){ pos.x=0.5; gx=true; }
  if(!alt&&pos.cy!=null&&Math.abs(pos.cy-0.5)<SNAP){ pos.y+=0.5-pos.cy; gy=true; }
  for(const [cls,on] of [["vx",gx],["hy",gy]]){ let g=box.querySelector(".snap-"+cls);
    if(on&&!g){ g=document.createElement("i"); g.className="snap-line snap-"+cls; box.appendChild(g); }
    if(g) g.hidden=!on; }
  return pos; }
function snapClear(box){ for(const g of box.querySelectorAll(".snap-line")) g.hidden=true; }
async function ccPlacer(){ const box=$("cc-scr"), img=$("cc-drag"), cc=S.live?.city_clock; if(!box||!img||!cc) return;
  const key=`${cc.size}|${cc.h24}|${cc.color}|${cc.style}`;
  if(!S.ccImg||S.ccImg.key!==key){ const r=await api().city_clock_image(cc.in_city||"New Babbage").catch(()=>null); if(!r?.ok) return; S.ccImg={...r,key}; }
  if(!$("cc-drag")||$("cc-drag")!==img) return;
  const im=S.ccImg, W=()=>box.clientWidth, H=()=>box.clientHeight, w=()=>im.w*W()/1920, h=()=>im.h*W()/1920;
  // where it is: what you last dropped it at (kept even if the screen redraws before the save comes back), else what's saved
  // a preset: worked out the same way as the overlay (city_clock.py) does, for a 16:9 window
  const preset=()=>{ const ww=w(), hh=h(), Wd=W(), Hd=H(), m=Hd*0.03, cx=x=>(x+ww/2)/Wd;
    switch(cc.position){
      case "upper": return {x:0.5,y:0.20}; case "bottom": return {x:0.5,y:0.72};
      case "center": return {x:0.5,y:(Hd-hh)/2/Hd};
      case "top-right": return {x:cx(Wd-ww-m),y:0.07};
      case "bottom-right": return {x:cx(Wd-ww-m),y:(Hd-hh-Hd*0.12)/Hd};
      default: return {x:0.5,y:0.07}; } };
  let pos=cc.position==="custom"?(S.ccPos||{x:cc.x??0.5,y:cc.y??0.07}):preset();
  const place=()=>{ const ww=w(), hh=h();
    img.style.width=ww+"px"; img.style.left=Math.max(0,Math.min(W()-ww,pos.x*W()-ww/2))+"px"; img.style.top=Math.max(0,Math.min(H()-hh,pos.y*H()))+"px"; };
  img.src=im.image; img.hidden=false; place();
  img.onpointerdown=e=>{ e.preventDefault(); S.ccDrag=true; box.classList.add("drag");
    const r=box.getBoundingClientRect(), ox=e.clientX-(r.left+parseFloat(img.style.left)+w()/2), oy=e.clientY-(r.top+parseFloat(img.style.top));
    const move=ev=>{ pos={x:Math.min(1,Math.max(0,(ev.clientX-ox-r.left)/r.width)),y:Math.min(1,Math.max(0,(ev.clientY-oy-r.top)/r.height))};
      pos.cy=pos.y+h()/2/H(); pos=snapPos(box,pos,ev.altKey); delete pos.cy; place(); };
    const up=async()=>{ window.removeEventListener("pointermove",move); window.removeEventListener("pointerup",up);
      box.classList.remove("drag"); snapClear(box);
      // keep it to where the whole clock fits, and save that
      pos={x:pos.x===0.5?0.5:(parseFloat(img.style.left)+w()/2)/W(), y:parseFloat(img.style.top)/H()};
      S.ccPos=pos; S.ccDrag=false;
      const wasPreset=cc.position!=="custom";
      await api().set_city_clock(null,"custom",null,null,null,+pos.x.toFixed(4),+pos.y.toFixed(4));
      if(S.live?.city_clock) Object.assign(S.live.city_clock,pos,{position:"custom"});
      toast(wasPreset?"Clock position saved: Position is now Custom":"Clock position saved");
      if(wasPreset){ if($("s-ccpos")) $("s-ccpos").value="custom"; renderDetail(); } };
    window.addEventListener("pointermove",move); window.addEventListener("pointerup",up); };
  img.ondragstart=e=>e.preventDefault(); }
// ---- Settings > Death Notice Overlay: dragged into place like the location clock (its picture from kill_notice.py)
async function knPlacer(){ const box=$("kn-scr"), img=$("kn-drag"), kn=S.live?.kill_notice; if(!box||!img||!kn) return;
  const key=`${kn.size}|${kn.color}|${kn.style}|${kn.detail}|${kn.item}`;
  if(!S.knImg||S.knImg.key!==key){ const r=await api().kill_notice_image().catch(()=>null); if(!r?.ok) return; S.knImg={...r,key}; }
  if($("kn-drag")!==img) return;
  const im=S.knImg, W=()=>box.clientWidth, H=()=>box.clientHeight, w=()=>im.w*W()/1920, h=()=>im.h*W()/1920;
  const preset=()=>{ const ww=w(), hh=h(), Wd=W(), Hd=H(), m=Hd*0.03, cx=x=>(x+ww/2)/Wd;
    switch(kn.position){
      case "top": return {x:0.5,y:0.07}; case "bottom": return {x:0.5,y:0.72};
      case "center": return {x:0.5,y:(Hd-hh)/2/Hd};
      case "top-right": return {x:cx(Wd-ww-m),y:0.07};
      case "bottom-right": return {x:cx(Wd-ww-m),y:(Hd-hh-Hd*0.12)/Hd};
      default: return {x:0.5,y:0.20}; } };
  let pos=kn.position==="custom"?(S.knPos||{x:kn.x??0.5,y:kn.y??0.2}):preset();
  const place=()=>{ const ww=w(), hh=h();
    img.style.width=ww+"px"; img.style.left=Math.max(0,Math.min(W()-ww,pos.x*W()-ww/2))+"px"; img.style.top=Math.max(0,Math.min(H()-hh,pos.y*H()))+"px"; };
  img.src=im.image; img.hidden=false; place();
  img.onpointerdown=e=>{ e.preventDefault(); box.classList.add("drag");
    const r=box.getBoundingClientRect(), ox=e.clientX-(r.left+parseFloat(img.style.left)+w()/2), oy=e.clientY-(r.top+parseFloat(img.style.top));
    const move=ev=>{ pos={x:Math.min(1,Math.max(0,(ev.clientX-ox-r.left)/r.width)),y:Math.min(1,Math.max(0,(ev.clientY-oy-r.top)/r.height))};
      pos.cy=pos.y+h()/2/H(); pos=snapPos(box,pos,ev.altKey); delete pos.cy; place(); };
    const up=async()=>{ window.removeEventListener("pointermove",move); window.removeEventListener("pointerup",up);
      box.classList.remove("drag"); snapClear(box);
      pos={x:pos.x===0.5?0.5:(parseFloat(img.style.left)+w()/2)/W(), y:parseFloat(img.style.top)/H()};
      S.knPos=pos; const wasPreset=kn.position!=="custom";
      await api().set_kill_notice(null,"custom",null,+pos.x.toFixed(4),+pos.y.toFixed(4));
      if(S.live?.kill_notice) Object.assign(S.live.kill_notice,pos,{position:"custom"});
      toast(wasPreset?"Death notice position saved: Position is now Custom":"Death notice position saved");
      if(wasPreset){ if($("s-knpos")) $("s-knpos").value="custom"; renderDetail(); } };
    window.addEventListener("pointermove",move); window.addEventListener("pointerup",up); };
  img.ondragstart=e=>e.preventDefault(); }
// ---- Settings > Navigation Guide Overlay (under Game telemetry): its look, colour, size and where it sits on your
// screen (drag it, as the location clock). The pictures come from the app (nav_overlay.py) and are kept, so saving
// a choice redraws the settings with them already in place (fetching them again each time made them flicker).
const NAV_LOOKS=[["arrow","Arrow"],["compass","Compass ring"],["tape","Heading tape"]];
function navSettingsHtml(){ const nv=S.live?.nav_overlay; if(!nv) return "";
  const img=k=>S.navImg?.imgs[k]?.image||"";     // the last pictures until new ones (another colour) arrive: no blank flash
  const sel=(k,opts,v)=>`<select class="field" data-nav="${k}">${opts.map(([o,l])=>`<option value="${o}" ${String(v)===String(o)?"selected":""}>${l}</option>`).join("")}</select>`;
  return `<div class="sub">Navigation Guide Overlay</div>
    <div class="note" style="margin:4px 0 12px">
      <div class="muted" style="font-size:12px;line-height:1.5;margin-bottom:10px">${nv.available?"Choose the design of your Navigation Overlay that appears in game while navigating within an atmosphere. Utilizes the Game Telemetry to determine estimated Heading, Altitude, and Speed.":"The navigation guide overlay only works on Windows."}</div>
      <div class="setgrid">
        <span class="k">Show guide</span>${sel("on",[["1","On, while flying to a place"],["0","Off"]],nv.on?"1":"0")}
        <span class="k">Look</span>${sel("style",NAV_LOOKS,nv.style)}
        <span class="k">Position</span>${sel("position",[["top","Top"],["upper","Upper third"],["center","Center"],["bottom","Lower third"],["top-right","Upper right"],["bottom-right","Lower right"],["custom","Custom (drag to place)"]],nv.position)}
        <span class="k">Size</span>${sel("size",[["large","Large"],["medium","Medium (3/4)"],["small","Small (1/2)"]],nv.size)}
        <span class="k">Opacity</span>${sel("opacity",[100,85,70,55].map(v=>[v,v+"%"]),nv.opacity)}
      </div>
      <div class="cc-colors" role="radiogroup" aria-label="Guide colour">${[["blue","#50b4ff"],["amber","#ff9628"],["green","#28d278"],["white","#e6ebf2"],["red","#f03c3c"],["purple","#965aff"]].map(([k,c])=>`<button type="button" class="cc-sw${nv.color===k?" on":""}" data-navcolor="${k}" style="--sw:${c}" role="radio" aria-checked="${nv.color===k}" title="${k[0].toUpperCase()+k.slice(1)}"></button>`).join("")}</div>
      <div class="nav-looks">${NAV_LOOKS.map(([k,l])=>`<button type="button" class="nav-look${nv.style===k?" on":""}" data-navlook="${k}" aria-pressed="${nv.style===k}" title="${l}"><img alt="${l}" data-navimg="${k}" ${img(k)?`src="${img(k)}"`:""}></button>`).join("")}</div>
      <div class="cc-place"><div class="muted" style="font-size:12px;margin:8px 0 6px">${nv.position==="custom"?"Drag the guide to where you want it on your screen. It snaps to the centre line (hold Alt to place it freely).":"Where it shows on your screen. Drag it to place it yourself: it snaps to the centre line."}</div>
        <div class="cc-scr" id="nav-scr"><img id="nav-drag" alt="Navigation guide" draggable="false" hidden></div></div>
      <div class="row" style="gap:6px;margin-top:8px"><span class="muted" style="font-size:12px">${nv.on&&nv.available?(nv.showing?`Showing now${nv.target?`: guiding to <b>${esc(nv.target)}</b>`:""}`:`Not showing${nv.why?`: ${esc(nv.why)}`:""}`):""}</span><span class="spacer"></span><button class="btn small ghost" data-a="navpreview" ${nv.available?"":"disabled"}>Preview in game</button></div></div>`; }
function navSettingsWire(d){ const nv=S.live?.nav_overlay; if(!nv) return;
  const save=async(prefs,msg)=>{ Object.assign(S.live.nav_overlay,prefs); renderDetail(); await api().set_nav_overlay(prefs); toast(msg||"Saved"); poll(); };
  for(const el of d.querySelectorAll("[data-nav]")) el.onchange=()=>{ const k=el.dataset.nav; if(k==="position") S.navPos=null;
    save({[k]:k==="on"?el.value==="1":k==="opacity"?+el.value:el.value}); };
  for(const b of d.querySelectorAll("[data-navcolor]")) b.onclick=()=>{ if(nv.color!==b.dataset.navcolor) save({color:b.dataset.navcolor}); };
  for(const b of d.querySelectorAll("[data-navlook]")) b.onclick=()=>{ if(nv.style!==b.dataset.navlook) save({style:b.dataset.navlook}); };
  navPlacer(d); }
async function navPlacer(d){ const nv=S.live?.nav_overlay; if(!nv) return; const key=nv.color+nv.size;
  if(S.navImg?.key!==key){ const imgs={}; for(const [k] of NAV_LOOKS){ const r=await api().nav_overlay_image(k).catch(()=>null); if(r?.ok) imgs[k]=r; }
    S.navImg={key,imgs}; for(const im of document.querySelectorAll("[data-navimg]")){ const r=imgs[im.dataset.navimg]; if(r) im.src=r.image; } }
  const box=$("nav-scr"), img=$("nav-drag"), im=S.navImg.imgs[nv.style]; if(!box||!img||!im) return;
  // the settings pictures are 0.8 of the guide's size at 1080p: back to full size on the 1920-wide screen drawn here
  const W=()=>box.clientWidth, H=()=>box.clientHeight, w=()=>im.w/0.8*W()/1920, h=()=>im.h/0.8*W()/1920;
  const preset=()=>{ const ww=w(), hh=h(), Wd=W(), Hd=H(), m=Hd*0.03, cx=x=>(x+ww/2)/Wd;
    switch(nv.position){ case "upper": return {x:0.5,y:0.20}; case "bottom": return {x:0.5,y:0.72}; case "center": return {x:0.5,y:(Hd-hh)/2/Hd};
      case "top-right": return {x:cx(Wd-ww-m),y:0.07}; case "bottom-right": return {x:cx(Wd-ww-m),y:(Hd-hh-Hd*0.12)/Hd}; default: return {x:0.5,y:0.07}; } };
  let pos=nv.position==="custom"?(S.navPos||{x:nv.x??0.5,y:nv.y??0.62}):preset();
  const place=()=>{ const ww=w(), hh=h(); img.style.width=ww+"px";
    img.style.left=Math.max(0,Math.min(W()-ww,pos.x*W()-ww/2))+"px"; img.style.top=Math.max(0,Math.min(H()-hh,pos.y*H()))+"px"; };
  img.src=im.image; img.hidden=false; place();
  img.onpointerdown=e=>{ e.preventDefault(); box.classList.add("drag");
    const r=box.getBoundingClientRect(), ox=e.clientX-(r.left+parseFloat(img.style.left)+w()/2), oy=e.clientY-(r.top+parseFloat(img.style.top));
    const move=ev=>{ pos={x:Math.min(1,Math.max(0,(ev.clientX-ox-r.left)/r.width)),y:Math.min(1,Math.max(0,(ev.clientY-oy-r.top)/r.height))};
      pos.cy=pos.y+h()/2/H(); pos=snapPos(box,pos,ev.altKey); delete pos.cy; place(); };
    const up=async()=>{ window.removeEventListener("pointermove",move); window.removeEventListener("pointerup",up); box.classList.remove("drag"); snapClear(box);
      pos={x:pos.x===0.5?0.5:(parseFloat(img.style.left)+w()/2)/W(), y:parseFloat(img.style.top)/H()}; S.navPos=pos;
      const was=nv.position!=="custom";
      await api().set_nav_overlay({position:"custom",x:+pos.x.toFixed(4),y:+pos.y.toFixed(4)});
      Object.assign(S.live.nav_overlay,pos,{position:"custom"});
      toast(was?"Guide position saved: Position is now Custom":"Guide position saved"); if(was) renderDetail(); };
    window.addEventListener("pointermove",move); window.addEventListener("pointerup",up); };
  img.ondragstart=e=>e.preventDefault(); }
// ---- Profile privacy: who can open your profile, and whether it shows your datarunner stats
// Your profile card as other players see it, right here: what the Quantum server has for you (it updates when you save)
// Your card's layout is kept on this PC while you edit and published with your profile. The first time, start from
// the one the server has (made on another PC), so editing never throws it away.
// Your card's layout: the draft you edit (q-pubcard-me, which the dashboard engine reads and writes) and the saved
// one that's published (q-pubcard-saved). Nothing goes out until you press Save; Discard puts the saved one back.
const PFC_DRAFT="q-pubcard-me", PFC_SAVED="q-pubcard-saved";
const pfLS=(k,v)=>{ try{ if(v===undefined) return localStorage.getItem(k); if(v===null) localStorage.removeItem(k); else localStorage.setItem(k,v); }catch(_){ return null; } };
function pfPubSeed(d){ if(pfLS(PFC_SAVED)==null&&d?.layout){ const v=JSON.stringify(pfMigL(d.layout)); pfLS(PFC_SAVED,v); if(pfLS(PFC_DRAFT)==null) pfLS(PFC_DRAFT,v); }
  else if(pfLS(PFC_SAVED)==null&&pfLS(PFC_DRAFT)!=null&&!S.pfPubMig){ S.pfPubMig=true; pfLS(PFC_SAVED,pfLS(PFC_DRAFT)); } }   // from the build that published as you went
function pfPubLayout(){ const v=pfLS(PFC_SAVED); if(v==null||!pfDashScope()) return null; try{ return ogDashClean(pfMigL(JSON.parse(v)),"pubcard"); }catch(_){ return null; } }
const pfLayoutJSON=()=>pfDashScope()?JSON.stringify(ogDashLayout("me","pubcard")):"";
// Unsaved changes to your card: its header or its layout
function pfCardDirty(){ const h=!!S.pfCardDraft&&JSON.stringify(pfCardPref())!==JSON.stringify(pfCardPref(true));
  const saved=pfPubLayout(), l=pfDashScope()&&pfLayoutJSON()!==JSON.stringify(saved||ogDashClean(UPC_DEF,"pubcard"));
  return h||l; }
async function pfCardSave(){ const card={...pfCardPref(true),...(S.pfCardDraft||{})};
  const r=await api().profile_prefs_set({...(S.pfPrefs||{}),card}).catch(()=>null); if(!r?.ok) return toast("Couldn't save. Try again");
  S.pfPrefs=r.prefs; S.pfCardDraft=null; if(pfDashScope()){ const v=pfLayoutJSON(); pfLS(PFC_SAVED,v); pfLS(PFC_DRAFT,v); }
  S.og.dashEdit=false; await pfPublish(true); S.pfCardPrev=null; toast("Your profile card is saved"); renderProfile(true); }
function pfCardDiscard(){ S.pfCardDraft=null; const v=pfLS(PFC_SAVED); pfLS(PFC_DRAFT,v==null?null:v); S.og.dashEdit=false; toast("Changes discarded"); renderProfile(true); }
// The header as it goes out with your profile (saved), or as it would with your unsaved changes (for the preview)
function pfCardPublic(saved){ const bs=pfCardPref(saved).banner?pfBannerShip(saved):null, bo=pfTopOrg(saved), ph=bs?pfShipPhotoFull(bs):null;
  return {stats:pfCardStats(saved), org:bo?String(bo.id):null, banner:bs&&ph?{name:bs.full||bs.name||"",photo:ph}:null}; }
function pfCardPreview(){ const me=S.so?.st?.me?.id, c=S.pfCardPrev;
  if(me&&!S.pfCardBusy&&(!c||c.who!==me||Date.now()-c.at>120000)){ S.pfCardBusy=true;
    api().social_profile(me).then(r=>{ S.pfCardPrev={who:me,at:Date.now(),d:r?.ok?r:null,err:r?.ok?null:(r?.error||"Couldn't load your card.")}; })
      .catch(()=>{ S.pfCardPrev={who:me,at:Date.now(),d:null,err:"Couldn't reach the Quantum server."}; })
      .finally(()=>{ S.pfCardBusy=false; if(S.tab==="profile"&&S.pfView==="privacy") renderProfile(true); }); }
  const body=!me?`<div class="muted" style="padding:10px 0">Sign in to your Quantum account to see your card.</div>`
    :!c||c.who!==me?`<div class="muted" style="padding:10px 0">Loading your card…</div>`:c.err?`<div class="muted" style="padding:10px 0">${esc(c.err)}</div>`
    :`<div class="pfx-prev">${(()=>{ pfPubSeed(c.d); return upCardHtml({...c.d,card:pfCardPublic()},{},"edit"); })()}</div>`;
  const dirty=me&&c?.d&&pfCardDirty();
  return pfCard("Your profile card",`<p class="pfx-lead">This is what other players see when they click your name. Press ⚙ Customise to move its parts around, change each row's columns, or remove what you don't want. Change the header or the layout, then press Save at the top of this box. Nothing changes for others until you do. Preview shows your saved card. Which ships, orgs and listings show is set on their Arrange pages.</p>${me?`<div class="pfx-sub">Header</div>${pfCardHeadHtml()}`:""}<div class="pfx-sub">Layout</div>${body}`,
    {note:me&&c?.d?(dirty?"Unsaved changes":"Saved"):"",g:!dirty,cls:`pfx-gap ${dirty?"pfx-dirty":""}`,
     link:`${dirty?`<button class="btn small ghost" data-pf="card-discard">Discard changes</button>`:`<button class="btn small ghost" data-pf="card-refresh">Refresh</button>`}<button class="btn small" data-pfv="preview" title="Your saved card, as other players see it">Preview</button>${me&&c?.d?`<button class="btn small primary" data-pf="card-save" ${dirty?"":"disabled"}>Save</button>`:""}`}); }
// Your card's header: the ship behind it, the org whose rank it shows, and which numbers it shows
// A header's choices: the ship behind it, whose org rank, which numbers. sc: "own" (your Profile) or the card's draft.
function pfCardHeadHtml(sc){ const C=pfPrefOf(sc), f=S.pfFleet||[], main=pfMainShip(), L=pfOrdered(S.og.mine?.orgs||[],x=>x.id,"orgs",true).all, on=new Set(pfCardStats(sc));
  const auto=L.find(o=>o.owner)||L[0], k=sc==="own"?"own":"card", who=sc==="own"?"your Profile":"your card";
  return `<div class="pfx-hdctl">
    <label class="pfx-fld"><span>Ship behind the header</span><select class="field" data-hctl="${k}|banner">
      <option value="">Your main ship${main?` (${esc(main.full||main.name)})`:""}</option>${f.filter(x=>x!==main).map(x=>`<option value="${esc(String(x.uid))}" ${String(C.banner||"")===String(x.uid)?"selected":""}>${esc(x.full||x.name)}</option>`).join("")}</select>
      <small>Your main ship is the ★ one in My Fleet. Pick another just for ${who} here.</small></label>
    <label class="pfx-fld"><span>Org rank it shows</span>${L.length>1?`<select class="field" data-hctl="${k}|org"><option value="">Automatic (${esc(auto?.name||"")})</option>${L.map(o=>`<option value="${esc(String(o.id))}" ${String(C.org||"")===String(o.id)?"selected":""}>${esc(o.name)} · ${esc(o.my_rank||"Member")}</option>`).join("")}</select>
        <small>You are in ${L.length} orgs. Automatic is the one you own, else the first in your My orgs order.</small>`
      :`<b>${L.length?`${esc(L[0].my_rank||"Member")} of ${esc(L[0].name)}`:"Not in an org"}</b><small>${L.length?"Your only org.":"Join or make an org to show a rank."}</small>`}</label>
    <div class="pfx-fld"><span>Numbers in the header</span><div class="pfx-chks">${PF_CSTATS.map(([n,t])=>`<label><input type="checkbox" data-hctl="${k}|stat|${n}" ${on.has(n)?"checked":""}> ${t}</label>`).join("")}</div>
      <small>Untick any number you do not want to show.</small></div></div>`; }
// Changing them: your Profile's straight away (this PC), your card's as unsaved changes until Save
$("pf-panel").addEventListener("change",e=>{ const c=e.target.closest?.("[data-hctl]"); if(!c) return; const [k,f,n]=c.dataset.hctl.split("|");
  const cur=pfPrefOf(k==="own"?"own":undefined), x={};
  if(f==="banner"||f==="org") x[f]=c.value||null;
  if(f==="stat"){ const st=new Set(pfCardStats(k==="own"?"own":undefined)); if(c.checked) st.add(n); else st.delete(n); x.stats=PF_CSTATS.map(([q])=>q).filter(q=>st.has(q)); }
  if(k==="own"){ try{ localStorage.setItem("q-pfhead",JSON.stringify({...cur,...x})); }catch(_){} }
  else S.pfCardDraft={...(S.pfCardDraft||{}),...x};
  renderProfile(true); });
function pfPrivacyView(){ const P=$("pf-body")||$("pf-panel"), saved=S.pfPrefs||{}, dr=S.pfPrivDraft||{}, sees=dr.sees||saved.sees||"everyone";
  const statsOff=dr.stats_off??!!saved.stats_off, online=dr.online||saved.online||"everyone";
  const dirty=(dr.sees&&dr.sees!==(saved.sees||"everyone"))||(dr.stats_off!=null&&dr.stats_off!==!!saved.stats_off)||(dr.online&&dr.online!==(saved.online||"everyone"))
;
  const opt=(v,t,d)=>`<label class="pf-priv ${sees===v?"on":""}"><input type="radio" name="pf-sees" value="${v}" ${sees===v?"checked":""}><span><b>${t}</b><small>${d}</small></span></label>`;
  P.innerHTML=`${pfIntro("Profile privacy","People open your profile by clicking your name in Social, the marketplace and orgs.",[
      pfTile("Who can see it",sees==="everyone"?"Everyone":sees==="friends"?"Friends":"Only me",sees==="everyone"?"Anyone signed in to Quantum":sees==="friends"?"Others see your name and picture":"Others see your name and picture"),
      pfTile("Online status",online==="everyone"?"Shown":"Friends",online==="everyone"?"To everyone who can see your profile":"Friends only"),
      pfTile("Datarunner stats",statsOff?"Hidden":"Shown","Rank, rating and approved reports",{cls:statsOff?"":"g"})])}
    <div class="pfx-g3">${pfCard("Who can see your profile",`<div class="pf-privs">${opt("everyone","Everyone on Quantum","Anyone signed in to Quantum can see what your profile shows.")}
        ${opt("friends","Friends only","Others see your name and picture, and that your profile is for friends.")}
        ${opt("nobody","Only me","Others see your name and picture only.")}</div>
        <div class="row" style="gap:8px;margin-top:12px"><button class="btn small" data-pfv="preview">Preview profile</button></div>`)}
      ${pfCard("What it shows",`<div class="vd-row"><span>When you're online, away or in Star Citizen<small class="muted" style="display:block;font-size:12px">Friends always see it in Social. To hide it from everyone, set your status to Invisible there.</small></span>
          <select class="field" id="pf-online" style="width:auto"><option value="everyone" ${online==="everyone"?"selected":""}>Everyone</option><option value="friends" ${online==="friends"?"selected":""}>Friends only</option></select></div>
        <div class="vd-row"><span>Your datarunner rank, rating and approved reports</span><label class="row" style="gap:6px;cursor:pointer;font-size:13px"><input type="checkbox" id="pf-stats" ${statsOff?"":"checked"}> ${statsOff?"Hidden":"Shown"}</label></div>`)}
      ${pfCard("Sections on your profile",Object.entries(PF_ARR).map(([v,A])=>{ const off=!!saved[A.key]?.off; return `<div class="vd-row"><span>${A.sec}</span><a data-pfv="${v}" style="cursor:pointer;color:var(--route-2);font-size:13px">${off?"Hidden":"Shown"} · Arrange</a></div>`; }).join(""))}</div>
    <div class="pfx-arrbar"><button class="btn primary" id="pf-privsave" ${dirty?"":"disabled"}>Save settings</button>
      ${dirty?`<button class="btn ghost" id="pf-privx">Discard changes</button><span style="font-size:12.5px;color:#ffd38a">Unsaved changes</span>`:`<span class="muted" style="font-size:12.5px">${S.pfPubAt?`Saved · profile updated ${fmtAgo(S.pfPubAt)}`:"No changes"}</span>`}</div>
    ${pfCardPreview()}`;
  if(typeof ogDashWire==="function"&&P.querySelector('.ogd-bar[data-ogdsc="pubcard"]')) ogDashWire(P,{sc:"pubcard",oid:"me",render:()=>renderProfile(true)});
  for(const r of P.querySelectorAll('input[name="pf-sees"]')) r.onchange=()=>{ S.pfPrivDraft={...(S.pfPrivDraft||{}),sees:r.value}; renderProfile(true); };
  $("pf-online").onchange=e=>{ S.pfPrivDraft={...(S.pfPrivDraft||{}),online:e.target.value}; renderProfile(true); };
  $("pf-stats").onchange=e=>{ S.pfPrivDraft={...(S.pfPrivDraft||{}),stats_off:!e.target.checked}; renderProfile(true); };
  if($("pf-privx")) $("pf-privx").onclick=()=>{ S.pfPrivDraft=null; renderProfile(true); };
  $("pf-privsave").onclick=async()=>{ const r=await api().profile_prefs_set({...(S.pfPrefs||{}),...(S.pfPrivDraft||{})}).catch(()=>null); if(!r?.ok) return toast("Couldn't save. Try again");
    S.pfPrefs=r.prefs; S.pfPrivDraft=null; await pfPublish(true); S.pfCardPrev=null; toast("Settings saved"); renderProfile(true); }; }
// ---- What other people see: published to the Quantum server (your ships and loadouts live on this PC).
// Sent when the profile has loaded and whenever you change what it shows; skipped when nothing changed.
async function pfPublish(force){ if(!S.acct?.signed_in||!S.pfPrefs||!S.live?.log) return;
  const lg=S.live.log, pr=S.pfPrefs;
  if(lg.uex_token&&!S.pfFleet) return;                       // not loaded yet: don't publish an empty fleet
  if(!S.gl.list) return;
  const sh=pfOrdered(S.pfFleet||[],x=>x.uid,"ships",true), gl=pfOrdered((S.gl.list||[]).slice().sort((a,b)=>(b.main?1:0)-(a.main?1:0)),x=>x.id,"gearlo",true);
  const body={layout:pfPubLayout(), card:pfCardPublic(true), sees:pr.sees||"everyone", stats_off:!!pr.stats_off, online:pr.online||"everyone", prefs:{orgs:pr.orgs||{}, listings:pr.listings||{}},
    ships:!lg.uex_token||sh.off?null:sh.shown.map(x=>({name:x.full||x.name||"", maker:x.maker||"", scu:x.scu||null, photo:x.photo||null, main:!!x.main,
      uid:x.uid, lo:x.loadouts||0, sw:x.total_swaps||0})),     // uid: the app adds that ship's loadouts (lo, sw: so a change in them republishes)
    gear:gl.off?null:gl.shown.map(lo=>({name:lo.name, scenario:lo.scenario||"", main:!!lo.main, items:glItems(lo).filter(i=>i.name).map(i=>({slot:i.slot, name:i.name, qty:i.qty||1}))}))};
  const key=JSON.stringify(body); let last=null; try{ last=localStorage.getItem("q-pub"); }catch(_){}
  if(!force&&last===key&&S.pfPubAt) return;
  const r=await api().social_profile_publish(body).catch(()=>null);
  if(r?.ok){ S.pfPubAt=Date.now()/1000; try{ localStorage.setItem("q-pub",key); }catch(_){} } }
// ---- Someone's profile, opened from their name anywhere in Social, the marketplace and orgs
async function upOpen(who){ if(!who) return; S.up={who,loading:true}; upRender();
  const r=await api().social_profile(who).catch(()=>null); if(S.up?.who!==who) return;
  S.up=r?.ok?{who,d:r}:{who,err:r?.error||"Couldn't load this profile."}; upRender(); }
function upClose(){ S.up=null; $("up-view")?.remove(); }
// Opened something from someone's card (a listing, an org, a ship)? That page gets a way back to the card.
// Forgotten when you go somewhere yourself (a tab or the rail), like the wish list's.
function upGo(tab){ const p=S.up?.d?.person; S.upFrom=p?{who:S.up.who,name:p.name,tab,ship:S.up.ship??null,lo:S.up.lo||0}:null; }
function upBackBtn(tab,small){ const f=S.upFrom; return f&&f.tab===tab?`<button class="btn ${small?"small ":""}primary" data-upback="1">← Back to ${esc(f.name)}'s profile</button>`:""; }
document.addEventListener("click",e=>{ const b=e.target.closest?.("[data-upback]"); if(!b||!S.upFrom) return; e.stopPropagation(); e.preventDefault();
  const f=S.upFrom; S.upFrom=null; b.remove();
  upOpen(f.who).then(()=>{ if(f.ship!=null&&S.up?.who===f.who&&S.up.d){ S.up.ship=f.ship; S.up.lo=f.lo; upRender(); } }); },true);   // back on the ship you were looking at
document.addEventListener("click",e=>{ if(e.isTrusted&&S.upFrom&&e.target.closest?.("#tabs .tab,#rail [data-group]")) S.upFrom=null; },true);
function upRender(){ let V=$("up-view"); if(!S.up) return upClose();
  if(!V){ V=document.createElement("div"); V.id="up-view"; V.className="up-back"; document.body.appendChild(V);
    V.onclick=e=>{ if(e.target===V) upClose(); }; }
  const u=S.up, d=u.d;
  if(!d){ V.innerHTML=`<div class="up-card"><button class="up-x" data-upx="1" aria-label="Close">×</button><div class="so-empty" style="padding:40px">${u.loading?"Loading…":esc(u.err)}</div></div>`; return upWire(V); }
  V.innerHTML=`<div class="up-card pfx-up"><button class="up-x" data-upx="1" aria-label="Close">×</button>${upCardHtml(d,u)}</div>`;
  fillGearPictures(V); upWire(V); }
// A player's profile card, laid out like your own Profile: their main ship as the banner, their card, their ratings,
// then what they chose to show. Used by the card you open on someone (upRender) and by the preview in Profile privacy.
function upCardHtml(d,u={},embed){ const p=d.person, st=d.private?null:d.stats, lists=d.listings, rt=d.rating, rel=d.relation;
  const since=pfDate(d.joined), vphoto=x=>x.photo||(S.veh||[]).find(v=>(v.full||v.name)===x.name)?.photo||(typeof ogxVehPhotoUrl==="function"?ogxVehPhotoUrl(x.name):null);
  const C=d.card||{}, son=new Set(Array.isArray(C.stats)?C.stats:["approved","ships","listings","orgs"]);
  const ships=d.private?null:d.ships, main=ships?.find(x=>x.main)||ships?.[0]||null, mainPh=main?vphoto(main):null, ph=(!d.private&&C.banner?.photo)||mainPh;   // the header may show another ship; the card is always the main ship
  const orgs=d.private?null:d.orgs, org=(C.org&&orgs?.find(o=>String(o.id)===String(C.org)))||orgs?.find(o=>o.owner)||orgs?.[0]||null;
  const pres=p.online!=null&&rel!=="me"?soPresence(p):d.online_now&&rel!=="me"?"Online now":d.last_online&&rel!=="me"?`Last online ${fmtAgo(d.last_online)}`:rel==="me"?"Online now":"";
  const acts=embed?"":rel==="me"?`<span class="muted" style="font-size:12.5px">This is how others see your profile</span>`
    :`${rel==="friends"?`<span class="pm-badge ok">✓ Friends</span>`:rel==="requested"?`<span class="muted" style="font-size:12.5px">Friend request sent</span>`
      :rel==="incoming"?`<button class="btn small primary" data-upacc="1">Accept friend request</button>`:`<button class="btn small primary" data-upadd="1">Add friend</button>`}
      ${d.can_message?`<button class="btn small" data-upmsg="1">Message</button>`:""}`;
  const stat=(n,t,c)=>`<div class="ogx-stat"><b class="${c||""}">${n}</b><span>${t}</span></div>`;
  const sub=[org?`${esc(org.their_rank||"Member")} of <b>${esc(org.name)}</b> [${esc(org.tag)}]`:"",since?`Member since ${since}`:"",pres?`<span class="${/online|in star/i.test(pres)?"g":""}">${esc(pres)}</span>`:""].filter(Boolean).join(" · ");
  const av=(p.online!=null&&rel!=="me"?soAvDot(p,true):soAv(p,true)).replace('so-av lg','so-av lg xl');
  const hero=`<header class="ogx-hero pfx-hero up-hero">${pfBanner(ph)}
    <div class="ogx-hero-in"><div class="pfx-avw up-av">${av}</div>
      <div class="ogx-hero-t"><div class="ogx-hero-n"><h1>${esc(p.name)}</h1>${st?.rank?`<span class="ogx-tag">${esc(st.rank)}</span>`:""}${st?.trusted?`<span class="pf-trust">✓ Trusted contributor</span>`:""}</div>
        ${sub?`<div class="ogx-sub">${sub}</div>`:""}
        ${st?.rated||rt?.stars!=null?`<div class="pfx-rates">${st?.rated?`${pfStars(+st.stars)}<b>${(+st.stars).toFixed(1)}</b> datarunner`:""}${st?.rated&&rt?.stars!=null?`<i class="sep"></i>`:""}${rt?.stars!=null?`<span class="pfx-stars">★</span><b>${rt.stars}</b> trades and services · ${plural(rt.count,"review")}`:""}</div>`:""}
        ${acts?`<div class="up-acts">${acts}</div>`:""}</div>
      <div class="ogx-hero-stats">${st&&son.has("approved")?stat((st.approved||0).toLocaleString(),"Approved"):""}${ships&&son.has("ships")?stat(ships.length,"Ships"):""}${lists&&son.has("listings")?stat(lists.length,"Listings"):""}${orgs&&son.has("orgs")?stat(orgs.length,"Orgs","g"):""}</div></div></header>`;
  if(d.private) return hero+`<div class="pfx-body"><div class="ogx-card pfx-card"><div class="empty"><strong>${d.sees==="friends"?"This profile is for friends":"This profile is private"}</strong>${d.sees==="friends"?`Only ${esc(p.name)}'s friends can see their fleet, loadouts, orgs and listings.`:`${esc(p.name)} keeps their profile to themselves.`}</div></div></div>`;
  const muted=t=>`<div class="muted" style="font-size:13px;padding:6px 0">${t}</div>`;
  const placard=pfPlacard({photo:mainPh,plate:org?pfRankPlate({...org,my_rank:org.their_rank}):"",av:av.replace("so-av lg xl","so-av lg"),name:p.name,status:pres,on:/online|in star/i.test(pres),
    ship:main?esc(main.name):null,none:"No ships shared",f1:main?[main.scu?`${main.scu} SCU`:"",main.loadouts?.length>1?plural(main.loadouts.length,"loadout"):""].filter(Boolean).join(" · "):"",f2:pfMonth(d.joined)?`Joined ${pfMonth(d.joined)}`:""});
  const tiles0=[st?pfTile("Datarunner rating",st.rated?`${(+st.stars).toFixed(1)} <span class="pfx-stars">★</span>`:"–",`${(st.approved||0).toLocaleString()} approved reports`):"",
    rt?.stars!=null?pfTile("Trades and services",`${rt.stars} <span class="pfx-stars">★</span>`,`${plural(rt.count,"review")}${rt.sold?` · ${rt.sold} sold`:""}`):"",
    st?pfTile("Contributor status",st.trusted?"Trusted":"Not yet",st.rank?`Rank: ${esc(st.rank)}`:"",{cls:st.trusted?"g":""}):"",
    org?pfTile("Org rank",`<span class="sm">${esc(org.their_rank||"Member")}</span>`,`${org.owner?"Owner of ":""}${esc(org.name)} [${esc(org.tag)}]`,{cls:"gold"}):""];
  const P={card:placard,drrating:tiles0[0],traderating:tiles0[1],trusted:tiles0[2],orgrank:tiles0[3]};
  if(d.badges?.length) P.badges=pfCard("Job badges",`<div class="up-badges">${d.badges.map(b=>`<div>${jbMedal(b,"md")}<b>${esc(b.name)}</b><span class="jb-btier t-${b.tier}">${esc(b.tier_name)}</span></div>`).join("")}</div>`,{note:`${d.badges.length} earned`});
  if(orgs) P.orgs=pfCard("Orgs",orgs.length?orgs.map(o=>`<div class="pf-org" data-upog="${o.id}">${ogLogo(o,1)}<div class="who"><b>${esc(o.name)} ${typeof ogVer==="function"?ogVer(o):""}</b><small>[${esc(o.tag)}] · ${esc(o.their_rank||"Member")}${o.owner?" · Owner":""} · ${plural(o.members||0,"member")}</small></div></div>`).join(""):muted("Not in an org."),{note:orgs.length||""});
  if(lists) P.listings=pfCard("Listings",lists.length?`<div class="pfx-cards">${lists.map(l=>`<div class="ogx-card pfx-mini" data-uplist="${l.id}" data-upkind="${l.kind==="service"?"pm-services":"pm-items"}">${pmPh(l.photo)}<div class="tx"><b>${esc(l.title)}</b><small>${l.unit==="quote"?"Quote":pmA(l.price)}${l.kind==="item"?` · ${l.qty} left`:" · Service"}</small></div></div>`).join("")}</div>`:muted("Nothing for sale right now."),{note:lists.length||""});
  if(rt&&(rt.count||d.reviews?.length)) P.reviews=pfCard("Trade reviews",pmReviewsHtml(rt,d.reviews),{note:rt.count?plural(rt.count,"rating"):""});
  if(ships&&u.ship!=null&&ships[u.ship]) P.fleet=pfCard("Fleet",upShipHtml(ships[u.ship],u.lo||0,vphoto),{link:`<a class="pfx-lk" data-upship="">← All ships</a>`});
  else if(ships) P.fleet=pfCard("Fleet",ships.length?`<div class="pfx-cards">${ships.map((x,i)=>{ const f=vphoto(x); return `<div class="ogx-card pfx-ship" data-upship="${i}" title="${x.loadouts?.length?"See its loadouts":"See this ship"}"><div class="ph">${f?`<img src="${esc(f)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`:phCard("vehicle")}</div><div class="tx"><b>${x.main?"★ ":""}${esc(x.name)}</b><small>${esc([x.maker,x.scu?`${x.scu} SCU`:"",x.loadouts?.length>1?`${x.loadouts.length} loadouts`:""].filter(Boolean).join(" · "))}</small></div></div>`; }).join("")}</div>`:muted("No ships to show."),{note:ships.length||""});
  if(d.gear) P.gear=pfCard("Gear loadouts",d.gear.length?`<div class="grid pfx-glgrid">${d.gear.map(lo=>{ const pic=["core","helmet","primary","jacket"].map(k=>lo.items.find(i=>i.slot===k)).find(Boolean)||lo.items[0];
      return `<div class="vg up-lo"><div class="ph" ${pic?`data-gpic="${esc(pic.name)}"`:""}>${pic?"":"Empty loadout"}</div><div class="tx"><b>${lo.main?"★ ":""}${esc(lo.name)}</b><span>${esc([lo.scenario,plural(lo.items.length,"item")].filter(Boolean).join(" · "))}</span>
        ${lo.items.length?`<div class="up-items">${lo.items.slice(0,12).map(i=>`<span>${esc(i.name)}${i.qty>1?` ×${i.qty}`:""}</span>`).join("")}</div>`:""}</div></div>`; }).join("")}</div>`:muted("No loadouts to show."),{note:d.gear.length||""});
  // Laid out as its owner chose (or the default); while you customise your own, the dashboard engine draws it
  const has=pfDashScope(), L=has&&d.layout?ogDashClean(pfMigL(d.layout),"pubcard"):JSON.parse(JSON.stringify(UPC_DEF));
  const html=embed==="edit"&&has?(S.og.dashEdit==="pubcard"?`<div class="pfx-dash">${ogDashBoard("pubcard","me",k=>P[k]||"")}</div>`
      :`<div class="pfx-dash"><div class="ogd-bar" data-ogdsc="pubcard"><button class="btn small ghost ogd-gear" data-ogdedit="1" title="Move, add and remove the parts of your card">⚙ Customise</button></div>${upLayoutHtml(ogDashLayout("me","pubcard"),P)}</div>`)
    :upLayoutHtml(L,P);
  return hero+`<div class="pfx-body">${html}</div>`; }
// One of their ships, opened on their card: its loadouts (a chip each), the ship's numbers with that loadout,
// and what's in every slot, swapped parts marked. "Open in Vehicles" has a way back to the card.
const vehOf=name=>(S.veh||[]).find(v=>(v.full||v.name)===name)||null;
function upShipHtml(x,li,vphoto){ const L=x.loadouts||[], lo=L[Math.min(li,L.length-1)], ph=vphoto(x), v=vehOf(x.name);
  const canVeh=v?.id!=null&&!document.querySelector('.tab[data-tab="vehicles"]')?.hidden;
  const head=`<div class="up-ship"><div class="ph">${ph?`<img src="${esc(ph)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">`:phCard("vehicle")}</div>
    <div class="who"><h3>${x.main?"★ ":""}${esc(x.name)}</h3><div class="muted">${esc([x.maker,x.scu?`${x.scu} SCU`:""].filter(Boolean).join(" · "))}</div>
      ${canVeh?`<button class="btn small" data-upveh="${esc(v.id)}" style="margin-top:8px">Open in Vehicles</button>`:""}</div></div>`;
  return head+upShipLoHtml(x,li); }
// A shared ship's loadouts: a chip each, the ship's numbers with the one picked, and every slot (the profile card's
// ship view, and an Org Fleet ship's card)
function upShipLoHtml(x,li){ const L=x.loadouts||[], lo=L[Math.min(li,L.length-1)];
  if(!lo) return `<div class="muted" style="font-size:13px;padding:8px 0">No loadouts shared for this ship. They show here once its owner's Quantum publishes them.</div>`;
  const chips=L.length>1?`<div class="lo-bar" style="margin:10px 0 4px">${L.map((l,i)=>`<button class="lo-chip ${l===lo?"on":""}" data-uplo="${i}">${l.primary?"★ ":""}${esc(l.name)}</button>`).join("")}</div>`:"";
  const SS=typeof SHIP_STATS!=="undefined"?SHIP_STATS:[], stats=SS.filter(([k])=>lo.stats?.[k]!=null).map(([k,l,f])=>`<div><span>${esc(l)}</span><b>${esc(f(lo.stats[k]))}</b></div>`).join("");
  const groups={}; for(const p of lo.parts||[]){ (groups[p.type||p.slot||"Other"]=groups[p.type||p.slot||"Other"]||[]).push(p); }
  const swaps=(lo.parts||[]).filter(p=>p.swapped).length;
  const rows=Object.entries(groups).map(([g,P])=>`<div class="pf-subh">${esc(g.replace(/([a-z])([A-Z])/g,"$1 $2"))} <span class="muted">${P.length}</span></div>
    ${P.map(p=>`<div class="vd-row up-part"><span>${esc(p.slot||g)}${p.size?` <span class="muted">S${p.size}</span>`:""}</span><b class="${p.swapped?"up-sw":""}">${esc(p.name)}${p.swapped?` <span class="pm-badge ok" title="Swapped in by them">Upgraded</span>`:""}</b></div>`).join("")}`).join("");
  return chips+`${lo.livery?`<div class="muted" style="font-size:12.5px;margin:4px 0">Paint: ${esc(lo.livery)}</div>`:""}
    ${stats?`<div class="up-stats" style="margin:10px 0">${stats}</div>`:""}
    <div class="muted" style="font-size:12.5px;margin:6px 0 2px">${swaps?`${swaps} part${swaps===1?"":"s"} upgraded from stock`:"All stock parts"}</div>${rows}`; }
function upWire(V){ const on=(sel,fn)=>{ for(const el of V.querySelectorAll(sel)) el.onclick=e=>{ e.stopPropagation(); fn(el); }; };
  on("[data-upx]",upClose);
  on("[data-upship]",el=>{ if(!S.up) return; S.up.ship=el.dataset.upship===""?null:+el.dataset.upship; S.up.lo=0; upRender();
    V.querySelector(".up-ship")?.scrollIntoView({block:"nearest"}); });
  on("[data-uplo]",el=>{ if(!S.up) return; S.up.lo=+el.dataset.uplo; upRender(); });
  on("[data-upveh]",el=>{ upGo("vehicles"); upClose(); S.vehDetail=String(el.dataset.upveh); S.vehGalKey=null; document.querySelector('.tab[data-tab="vehicles"]')?.click(); });
  const who=()=>S.up?.d?.person?.id;
  on("[data-upadd]",async el=>{ el.disabled=true; const r=await api().social_request(who()); toast(r.ok?(r.relation==="friends"?"You're friends now":"Friend request sent"):r.error); upOpen(who()); });
  on("[data-upacc]",async el=>{ el.disabled=true; const r=await api().social_respond(who(),true); toast(r.ok?"You're friends now":r.error); upOpen(who()); });
  on("[data-upmsg]",()=>{ const id=who(); upClose(); soOpen(id); });
  on("[data-upog]",el=>{ upGo("orgs"); upClose(); S.og.view="org"; S.og.tab="overview"; S.og.cur=+el.dataset.upog; const t=document.querySelector('.tab[data-tab="orgs"]'); if(S.tab==="orgs") ogOpen(S.og.cur); else t?.click(); });
  on("[data-uplist]",el=>{ upGo("pm-items"); upClose(); document.querySelector(`.tab[data-tab="${el.dataset.upkind}"]`)?.click(); pmOpen(+el.dataset.uplist); }); }
document.addEventListener("click",e=>{ const n=e.target.closest?.("[data-upid]"); if(!n||!n.dataset.upid) return; e.stopPropagation(); e.preventDefault(); upOpen(n.dataset.upid); },true);
document.addEventListener("keydown",e=>{ if(e.key==="Escape"&&S.up) upClose(); });
// The four profile sections you can arrange: what they list, and what they're called
const PF_ARR={fleet:{key:"ships",noun:"ship",sec:"My fleet",title:"My fleet on your profile",open:["openfleet","Open My Fleet"],empty:"No ships in My Fleet yet."},
  gearlo:{key:"gearlo",noun:"loadout",sec:"My personal loadouts",title:"Gear loadouts on your profile",open:["opengearlo","Open Gear › Loadouts"],empty:"No gear loadouts yet."},
  orgs:{key:"orgs",noun:"org",sec:"My orgs",title:"My orgs on your profile",open:["openorgs","Open Org"],empty:"You're not in an org yet."},
  listings:{key:"listings",noun:"listing",sec:"My listings",title:"My listings on your profile",open:["openmarket","Open your listings"],empty:"Nothing up for sale right now."}};
const PF_KEYV={ships:"fleet",gearlo:"gearlo",orgs:"orgs",listings:"listings"};
function pfArrList(key){
  if(key==="ships") return {list:S.pfFleet||[],idOf:x=>x.uid};
  if(key==="gearlo") return {list:(S.gl.list||[]).slice().sort((a,b)=>(b.main?1:0)-(a.main?1:0)),idOf:x=>x.id};
  if(key==="orgs") return {list:S.og.mine?.orgs||[],idOf:x=>x.id};
  return {list:(S.pm.mine?.listings||[]).filter(l=>l.status==="active"),idOf:x=>x.id}; }
function pfArrangeView(v){ const P=$("pf-body")||$("pf-panel"), lg=S.live?.log||{}, A=PF_ARR[v], key=A.key, ships=v==="fleet";
  if(key==="orgs") pfLoadOrgs();
  if(key==="listings"&&S.pm.mine===null&&!S.pfPmAsk){ S.pfPmAsk=true; pmLoadMine().then(()=>renderProfile(true)); }
  const {list,idOf}=pfArrList(key);
  const o=pfOrdered(list,idOf,key), noun=A.noun, dirty=pfDirty(key);
  const intro=pfIntro(A.title,`Drag cards to set the order your profile shows them in. Drag a card down to Hidden, or use its eye button, to keep it off your profile.${ships?" Your ★ ship is your main ship and your banner.":""}`);
  if(ships&&!lg.uex_token){ P.innerHTML=`${intro}${pfCard("My fleet",`<div class="empty">Add your UEX Bearer Token under Linked accounts to keep your fleet here.</div>`)}`; return; }
  if((key==="orgs"||key==="listings")&&!S.acct?.signed_in){ P.innerHTML=`${intro}${pfCard(A.sec,`<div class="empty">Sign in to your Quantum account to use orgs and the marketplace.</div>`)}`; return; }
  if((key==="orgs"&&!S.og.mine)||(key==="listings"&&!S.pm.mine)){ P.innerHTML=`${intro}<div class="empty">Loading…</div>`; return; }
  const shownIds=new Set(o.shown.map(x=>String(idOf(x))));
  const card=(x,i)=>{ const id=String(idOf(x)), hid=o.hidden.has(id), on=shownIds.has(id)&&!o.off;
    const name=ships?(x.full||x.name||""):key==="orgs"?x.name:key==="listings"?x.title:x.name;
    const sub=ships?[x.maker,x.scu?`${x.scu} SCU`:""].filter(Boolean).join(" · ")
      :key==="orgs"?[`[${x.tag}]`,x.verified?"Verified with RSI":"Not verified",x.listed===false?"Private: only its members see it":""].filter(Boolean).join(" · ")
      :key==="listings"?[x.kind==="service"?"Service":"Item",x.unit==="quote"?"Quote":pmA(x.price),x.kind==="item"?`${x.qty} left`:""].filter(Boolean).join(" · ")
      :[x.scenario,plural(glItems(x).length,"item")].filter(Boolean).join(" · ");
    const pic=ships?(pfShipPhoto(x)?`<img src="${esc(pfShipPhoto(x))}" alt="" loading="lazy" referrerpolicy="no-referrer">`:phCard("vehicle"))
      :key==="orgs"?ogLogo(x):key==="listings"?(x.photo?`<img src="${esc(x.photo)}" alt="" loading="lazy">`:(typeof PM_ICON!=="undefined"?PM_ICON:""))
      :(()=>{ const p=x.slots?.core||x.slots?.helmet||x.slots?.primary||Object.values(x.slots||{})[0]; return p?`<span data-gpic="${esc(p.name)}"></span>`:""; })();
    const why=o.off?"":hid?"":on?"":"Over the limit";
    return `<div class="ogx-card pfx-acard ${on?"":"off"} ${key==="orgs"?"org":""}" draggable="true" data-pfdrag="${esc(key)}|${esc(id)}">
      <div class="ph">${pic}<span class="h" aria-hidden="true">⋮⋮</span>
        <button type="button" class="eye" data-pfarr="${key}|eye|${esc(id)}" aria-label="${hid?"Show":"Hide"} ${esc(name)}" title="${hid?"Show on your profile":"Hide from your profile"}">${hid?PF_EYE_OFF:PF_EYE}</button></div>
      <div class="tx"><b>${x.main?"★ ":""}${esc(name)}</b><small>${esc(sub)}</small>${key==="orgs"&&x.my_rank?`<span class="pfx-rkpill ${x.owner?"own":""}">${x.owner?"Owner · ":""}${esc(x.my_rank)}</span>`:""}${why?`<small class="warn">${why}</small>`:""}</div>
      <div class="mv"><button type="button" class="btn small ghost" data-pfarr="${key}|up|${esc(id)}" ${i?"":"disabled"} aria-label="Move ${esc(name)} earlier">←</button><button type="button" class="btn small ghost" data-pfarr="${key}|down|${esc(id)}" ${i<o.all.length-1?"":"disabled"} aria-label="Move ${esc(name)} later">→</button></div></div>`; };
  const all=o.all.map((x,i)=>[x,i]), onL=all.filter(([x])=>!o.hidden.has(String(idOf(x)))), offL=all.filter(([x])=>o.hidden.has(String(idOf(x))));
  const bar=`<div class="pfx-arrbar"><label class="row" style="gap:8px;cursor:pointer;font-size:13px"><input type="checkbox" data-pfarr="${key}|section|" ${o.off?"":"checked"}> Show the “${A.sec}” section</label>
      <label class="row" style="gap:8px;font-size:13px">Show at most <select class="field" data-pfarr="${key}|count|" style="width:auto" ${o.off?"disabled":""}>${PF_COUNTS.map(n=>`<option value="${n}" ${n===o.count?"selected":""}>${n}</option>`).join("")}</select></label>
      <span class="spacer"></span>${dirty?`<span style="font-size:12.5px;color:#ffd38a">Unsaved changes</span>`:`<span class="muted" style="font-size:12.5px">${S.pfSavedAt?.[key]?"Saved":"No changes"}</span>`}
      <button class="btn small ghost" data-pfarr="${key}|reset|">Back to default</button>${dirty?`<button class="btn small ghost" data-pfarr="${key}|discard|">Discard</button>`:""}
      <button class="btn small primary" data-pfarr="${key}|save|" ${dirty?"":"disabled"}>Save</button><button class="btn small" data-pfv="${A.open[0]}">${A.open[1]}</button></div>`;
  P.innerHTML=`${intro}${bar}
    ${list.length?`<div style="${o.off?"opacity:.55":""}">${pfCard(`On your profile`,`<div class="pfx-zone" data-pfzone="${key}|on">${onL.map(([x,i])=>card(x,i)).join("")||`<div class="muted pfx-zempty">Drag a ${noun} here to show it.</div>`}</div>`,{note:o.off?"Section hidden":`${o.shown.length} of ${o.count} shown`})}
      ${pfCard("Hidden",`<div class="pfx-zone" data-pfzone="${key}|off">${offL.map(([x,i])=>card(x,i)).join("")||`<div class="muted pfx-zempty">Nothing hidden. Drag a ${noun} here to keep it off your profile.</div>`}</div>`,{note:offL.length||""})}</div>`
      :pfCard(A.sec,`<div class="empty">${A.empty}</div>`)}`;
  if(key==="gearlo") fillGearPictures(P); }
const PF_EYE='<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
const PF_EYE_OFF='<svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8M9.9 5.1A10 10 0 0112 5c6 0 10 7 10 7a17 17 0 01-3.2 3.9M6.6 6.6C3.9 8.4 2 12 2 12s4 7 10 7a9.7 9.7 0 005.4-1.6"/></svg>';
async function pfArrange(key,act,id,el){ const v=PF_KEYV[key];
  const {list,idOf}=pfArrList(key);
  if(act==="save"){ if(!pfDirty(key)) return; const next={...(S.pfPrefs||{}),[key]:S.pfDraft[key]};
    const r=await api().profile_prefs_set(next).catch(()=>null); if(!r?.ok) return toast("Couldn't save. Try again");
    S.pfPrefs=r.prefs; delete S.pfDraft[key]; S.pfSavedAt={...(S.pfSavedAt||{}),[key]:Date.now()};
    const o=pfOrdered(list,idOf,key,true);
    toast(o.off?`Saved: the ${PF_ARR[v].sec} section is hidden on your profile`:`Saved: your profile shows ${plural(o.shown.length,PF_ARR[v].noun)}`);
    await pfPublish(true); S.pfCardPrev=null; return renderProfile(true); }
  if(act==="discard"){ if(S.pfDraft) delete S.pfDraft[key]; toast("Changes discarded"); return renderProfile(true); }
  const o=pfOrdered(list,idOf,key); let order=o.all.map(x=>String(idOf(x))), hidden=new Set(o.hidden), count=o.count, off=o.off;
  const i=order.indexOf(id);
  if(act==="up"&&i>0) [order[i-1],order[i]]=[order[i],order[i-1]];
  else if(act==="down"&&i>=0&&i<order.length-1) [order[i+1],order[i]]=[order[i],order[i+1]];
  else if(act==="show"){ if(el.checked) hidden.delete(id); else hidden.add(id); }
  else if(act==="eye"){ if(hidden.has(id)) hidden.delete(id); else hidden.add(id); }
  else if(act==="zone"){ const [card,z]=id.split(">"); if(z==="off") hidden.add(card); else hidden.delete(card); }
  else if(act==="section") off=!el.checked;
  else if(act==="count") count=+el.value;
  else if(act==="move"){ const [from,to]=id.split(">"); const a=order.indexOf(from), b=order.indexOf(to); if(a<0||b<0||a===b) return; order.splice(a,1); order.splice(order.indexOf(to)+(a<b?1:0),0,from);
    if(hidden.has(to)) hidden.add(from); else hidden.delete(from); }
  else if(act==="reset"){ order=[]; hidden=new Set(); count=key==="orgs"?10:8; off=false; }
  else return;
  S.pfDraft={...(S.pfDraft||{}),[key]:{order,hidden:[...hidden],count,off}};
  if(S.tab==="profile"&&S.pfView===v) renderProfile(true); }
// Drag a row to its new place
document.addEventListener("dragstart",e=>{ const r=e.target.closest?.("[data-pfdrag]"); if(!r) return; S.pfDrag=r.dataset.pfdrag; e.dataTransfer.effectAllowed="move"; r.classList.add("drag"); });
document.addEventListener("dragend",e=>{ e.target.closest?.("[data-pfdrag]")?.classList.remove("drag"); for(const x of document.querySelectorAll(".pf-arr.over,.pfx-acard.over,.pfx-zone.over")) x.classList.remove("over"); S.pfDrag=null; });
document.addEventListener("dragover",e=>{ if(!S.pfDrag) return; const r=e.target.closest?.("[data-pfdrag]"), z=e.target.closest?.("[data-pfzone]"); const k=S.pfDrag.split("|")[0];
  if(r&&r.dataset.pfdrag.split("|")[0]===k){ e.preventDefault(); for(const x of document.querySelectorAll(".pf-arr.over,.pfx-acard.over,.pfx-zone.over")) if(x!==r) x.classList.remove("over"); r.classList.add("over"); return; }
  if(z&&z.dataset.pfzone.split("|")[0]===k){ e.preventDefault(); for(const x of document.querySelectorAll(".pfx-acard.over,.pfx-zone.over")) if(x!==z) x.classList.remove("over"); z.classList.add("over"); } });
document.addEventListener("drop",e=>{ if(!S.pfDrag) return; const r=e.target.closest?.("[data-pfdrag]"), z=e.target.closest?.("[data-pfzone]"); const [key,from]=S.pfDrag.split("|");
  for(const x of document.querySelectorAll(".pfx-acard.over,.pfx-zone.over")) x.classList.remove("over");
  if(r){ const [k2,to]=r.dataset.pfdrag.split("|"); if(k2!==key) return; e.preventDefault(); S.pfDrag=null; if(from!==to) pfArrange(key,"move",`${from}>${to}`); return; }
  if(z){ const [k2,zn]=z.dataset.pfzone.split("|"); if(k2!==key) return; e.preventDefault(); S.pfDrag=null; pfArrange(key,"zone",`${from}>${zn}`); } });
// Your photo: any picture, cropped to the middle square and shrunk to 256 px here, so it's small to keep and send
function pfShrink(file){ return new Promise((res,rej)=>{ const img=new Image(), u=URL.createObjectURL(file);
  img.onload=()=>{ const sz=Math.min(img.naturalWidth,img.naturalHeight), c=document.createElement("canvas"); c.width=c.height=256;
    const g=c.getContext("2d"); g.imageSmoothingQuality="high"; g.drawImage(img,(img.naturalWidth-sz)/2,(img.naturalHeight-sz)/2,sz,sz,0,0,256,256);
    URL.revokeObjectURL(u); res(c.toDataURL("image/jpeg",0.88)); };
  img.onerror=()=>{ URL.revokeObjectURL(u); rej(new Error("unreadable")); }; img.src=u; }); }
// Another Quantum account signed in on this PC (or signed out): forget the last one's picture, name, friends,
// orgs and listings, and fetch this one's, so nothing of the old account shows until you click around.
// A note left for after a reload (signing out or in starts the page over)
try{ const n=localStorage.getItem("q-note"); if(n){ localStorage.removeItem("q-note"); setTimeout(()=>toast(n,5000),1500); } }catch(_){}
function acctChanged(){
  if(S.acct?.signed_in&&S.acct.restored){ location.reload(); return; }   // your things came back: show them (no note)
  S.pfPhoto=undefined; S.so.st=null; S.so.open=null; S.so.conv=null; S.so.results=null;
  S.og.mine=null; S.og.data=null; S.og.view=null; S.og.cur=null; S.pm.mine=null; S.pm.esc=null; S.pfOgAsk=S.pfPmAsk=false; S.pfPubAt=0;
  try{ localStorage.removeItem("q-pub"); localStorage.removeItem("q-me"); }catch(_){}
  pfPrime(true);
  if(S.acct?.signed_in) api().social_refresh().then(r=>{ if(typeof soApply==="function") soApply(r); renderProfile(true); syncRailMe(); }).catch(()=>{});
  else { syncRailMe(); renderProfile(true); } }
setInterval(()=>{ const who=S.acct===undefined?undefined:(S.acct?.signed_in?(S.acct.email||"?"):null);
  if(who===undefined) return;
  if(S.acctWho!==undefined&&who!==S.acctWho){ S.acctWho=who; acctChanged(); } else S.acctWho=who; },800);
async function pfSignOut(){ S.pfOutAsk=false;
  const r=await api().sign_out_all().catch(()=>null); if(!r?.ok) return toast("Couldn't sign out. Try again");
  qForget(); Object.assign(S,{acct:undefined,drProf:null,drProfAt:0,drTrust:null,pfFleet:null,bk:undefined,keyStat:undefined,uexStat:null,uexDraft:"",drSecretDraft:"",drHasSecret:false,
    mk:null,veh:null,cpCats:null,cpItems:null,owner:false,ownerAsked:false});
  // Everything on screen from that account (waypoints, loadouts, Cart, fleet…) goes with it: the page starts over
  try{ localStorage.setItem("q-note","Signed out. Your things are put away until you sign in again"); localStorage.removeItem("q-trip"); }catch(_){}
  location.reload(); }
async function pfClick(e){
  const u=e.target.closest("[data-url]"); if(u){ openUrl(u.dataset.url); return; }
  if(await tradeClick(e)) return;
  const v=e.target.closest("[data-pfv]"); if(v){ const k=v.dataset.pfv;
    if(k==="openfleet"){ const t=document.querySelector('.tab[data-tab="fleet"]'); if(t&&!t.hidden) return t.click(); toast("Add your UEX Bearer Token first: My Fleet uses it"); S.pfView="accounts"; return renderProfile(true); }
    if(k==="opengearlo"){ S.gl.sel=null; S.gl.pick=null; return document.querySelector('.tab[data-tab="gearlo"]').click(); }
    if(k==="openorgs") return document.querySelector('.tab[data-tab="orgs"]').click();
    if(k==="openmarket"){ S.pm.filter="listings"; S.pm.view="mine"; return document.querySelector('.tab[data-tab="pm-mine"]').click(); }
    if(k==="preview"){ const me=S.so?.st?.me?.id; return me?upOpen(me):toast("Sign in to your Quantum account first"); }
    if(PF_ARR[S.pfView]&&pfDirty(PF_ARR[S.pfView].key)) toast("Your changes aren't saved yet: they're kept until you Save or discard them");
    S.pfView=k; $("pf-panel").scrollTop=0; return renderProfile(true); }
  const pt=e.target.closest("[data-pftab],[data-pforg],[data-pflisting]"); if(pt){ const tab=t=>document.querySelector(`.tab[data-tab="${t}"]`)?.click();
    if(pt.dataset.pforg){ S.og.view="org"; S.og.tab="overview"; S.og.cur=isNaN(+pt.dataset.pforg)?pt.dataset.pforg:+pt.dataset.pforg; return tab("orgs"); }
    if(pt.dataset.pflisting){ tab(pt.dataset.pfkind); return pmOpen(isNaN(+pt.dataset.pflisting)?pt.dataset.pflisting:+pt.dataset.pflisting); }
    if(pt.dataset.pfmine){ S.pm.filter=pt.dataset.pfmine; S.pm.view="mine"; }
    return tab(pt.dataset.pftab); }
  const go=e.target.closest("[data-glopen]"); if(go){ S.gl.sel=go.dataset.glopen; S.gl.pick=null; return document.querySelector('.tab[data-tab="gearlo"]').click(); }
  const fs=e.target.closest("[data-pfship]"); if(fs){ const t=document.querySelector('.tab[data-tab="fleet"]'); if(t&&!t.hidden) t.click(); return; }
  const ar=e.target.closest("[data-pfarr]"); if(ar&&ar.tagName!=="SELECT"){ const [key,act,id]=ar.dataset.pfarr.split("|"); return pfArrange(key,act,id,ar); }
  const pf=e.target.closest("[data-pf]"); if(pf){ const k=pf.dataset.pf;
    if(k==="photo") return $("pf-file")?.click();
    if(k==="card-refresh"){ S.pfCardPrev=null; return renderProfile(true); }
    if(k==="card-save") return pfCardSave();
    if(k==="card-discard") return pfCardDiscard();
    if(k==="photo-remove") return pfPhotoRemove();
    if(k==="signout"){ S.pfOutAsk=true; renderProfile(true); return setTimeout(()=>document.querySelector('[data-pf="signout-yes"]')?.scrollIntoView({block:"nearest",behavior:"smooth"}),30); }
    if(k==="signout-no"){ S.pfOutAsk=false; return renderProfile(true); }
    if(k==="signout-yes") return pfSignOut();
    if(k==="trust-retry"){ S.drTrust=null; renderProfile(true); await Promise.allSettled([drTrustLoad(true).catch(()=>{ S.drTrust={ok:false}; }),drProfLoad(true)]); return renderProfile(true); }
    if(k==="mine"){ S.drNextView="mine"; const t=document.querySelector('.tab[data-tab="datarunner"]'); if(t) t.click(); return; } }
  const a=e.target.dataset?.a||e.target.closest("[data-a]")?.dataset.a; if(!a) return;
  if(a==="acctsignout"){ S.pfOutAsk=true; renderProfile(true); return toast("Confirm signing out under your picture on the left"); }   // signing out means everything
  await settingsAction(a,e);
  if(a==="acctsignout"||a==="drsecret"||a==="drsecretclear"||a==="uexsave"||a==="uexclear"){ S.drProf=a==="drsecretclear"?null:S.drProf; setTimeout(()=>pfPrime(true),800); } }
// Remove your profile photo (asked first)
async function pfPhotoRemove(){ if(!await qConfirm({title:"Remove your profile photo?",text:"It comes off your profile, the rail and your profile card. You can add a new one any time with the camera button.",ok:"Remove photo",danger:true})) return;
  const r=await api().profile_photo_set(null).catch(()=>null); if(!r?.ok) return toast(r?.error||"Couldn't remove your photo. Try again");
  S.pfPhoto=null; S.pfPhotoRemoved=true; renderProfile(true); syncRailMe(); pfPublish(true); toast("Photo removed"); }
// Right-click your picture on the Profile page: preview your profile, change or remove your photo (styled like the rail menu)
function pfAvMenu(x,y,from){ if(typeof soMenuClose==="function") soMenuClose(); document.getElementById("so-menu")?.remove();
  const on=pfSignedIn(); if(!on&&!S.pfPhoto) return;
  const ic=p=>`<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
  const it=(k,icon,t,o={})=>`<button role="menuitem" class="so-mi ${o.danger?"danger":""}" data-pmi="${k}">${icon}<span>${t}</span></button>`;
  let h="";
  if(on) h+=it("preview",ic('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),"Preview profile");
  h+=it("photo",ic('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'),S.pfPhoto?"Change photo":"Add photo");
  if(S.pfPhoto) h+='<div class="so-msep"></div>'+it("remove",ic('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'),"Remove photo",{danger:true});
  const M=Object.assign(document.createElement("div"),{id:"so-menu",className:"so-menu rm-menu"}); M.setAttribute("role","menu"); M.innerHTML=h; document.body.appendChild(M);
  const r=M.getBoundingClientRect(); M.style.left=Math.max(8,Math.min(x,innerWidth-r.width-8))+"px"; M.style.top=Math.max(8,Math.min(y,innerHeight-r.height-8))+"px";
  M.querySelector("button")?.focus();
  const close=()=>{ M.remove(); document.removeEventListener("mousedown",out,true); }, out=e=>{ if(!M.contains(e.target)) close(); };
  setTimeout(()=>document.addEventListener("mousedown",out,true),0);
  M.addEventListener("keydown",e=>{ const B=[...M.querySelectorAll("button")], i=B.indexOf(document.activeElement);
    if(e.key==="ArrowDown"){ e.preventDefault(); B[(i+1)%B.length]?.focus(); } else if(e.key==="ArrowUp"){ e.preventDefault(); B[(i-1+B.length)%B.length]?.focus(); }
    else if(e.key==="Escape"){ e.preventDefault(); close(); from?.focus(); } });
  M.onclick=e=>{ const b=e.target.closest("[data-pmi]"); if(!b) return; const k=b.dataset.pmi; close();
    if(k==="preview"){ const me=S.so?.st?.me?.id; return me?upOpen(me):toast("Sign in to your Quantum account first"); }
    if(k==="photo") return $("pf-file")?.click();
    if(k==="remove") return pfPhotoRemove(); }; }
$("pane-profile").addEventListener("contextmenu",e=>{ const a=e.target.closest(".pf-av-wrap"); if(!a||e.target.closest(".pf-cam")) return; e.preventDefault(); pfAvMenu(e.clientX,e.clientY,a.querySelector(".pf-av")); });
$("pane-profile").addEventListener("keydown",e=>{ const a=e.target.closest?.(".pf-av"); if(!a) return;
  if(e.key==="ContextMenu"||(e.shiftKey&&e.key==="F10")||e.key==="Enter"){ e.preventDefault(); const r=a.getBoundingClientRect(); pfAvMenu(r.left,r.bottom+6,a); } });
$("pf-panel").addEventListener("click",pfClick);
$("pane-profile").addEventListener("click",pfClick);
$("pf-panel").addEventListener("change",e=>{ const ar=e.target.closest("select[data-pfarr]"); if(!ar) return; const [key,act,id]=ar.dataset.pfarr.split("|"); pfArrange(key,act,id,ar); });
document.addEventListener("change",async e=>{ if(e.target.id!=="pf-file") return; const f=e.target.files?.[0]; e.target.value=""; if(!f) return;
  if(f.size>25e6) return toast("That picture is too big (25 MB at most)");
  let url; try{ url=await pfShrink(f); }catch(_){ return toast("Couldn't read that picture"); }
  const r=await api().profile_photo_set(url); if(!r.ok) return toast(r.error);
  S.pfPhoto=r.photo; S.pfPhotoRemoved=false; toast(r.signed_in?"Photo updated, and saved to your Quantum account":"Photo updated on this PC. Sign in to your Quantum account to keep it there too"); renderProfile(true); syncRailMe(); });
// Account and key changes made anywhere redraw the profile too
{ const rd=renderDetail; renderDetail=function(){ rd(); if(S.tab==="profile") renderProfile(); syncRailMe(); }; }

// ---- route
// Adding one place by hand may repeat a stop already in the route (A > B > C > B); a stop straight after
// itself is the same stop, so the server skips that.
async function addStops(names,repeat=true){ const had=new Set(S.live?.route||[]); const r=await api().add_stops(names,repeat); await poll();
  const added=r?.added||names;
  if(!added.length) toast(names.length===1?`${names[0]} is already the last stop`:"Those are already in your route");
  else toast(added.length===1?`Added ${added[0]} to route${had.has(added[0])?" again":""}`:`Added ${added.length} stops to route`); renderDetail(); }
// Contract task -> its position in the route ("cid|oid" -> stop index), from what each stop is for
function routeOrder(live){ const m=new Map(); (live?.stop_roles||[]).forEach((rs,i)=>(rs||[]).forEach(r=>{ if(r.contract&&r.obj&&!m.has(r.contract+"|"+r.obj)) m.set(r.contract+"|"+r.obj,i); })); return m; }
// A contract stop's title: the place, then the contract(s) it's for: "HDPC-Cassillo | Junior Rank - Direct Small Cargo
// Haul". What you pick up and drop off there is in the coloured tags under it. A contract's own map stop is named
// "Drop-off E'tam (Pyro IV)": the place in brackets is where it is. null when the stop isn't a contract's.
const cargoTxt=r=>r.scu?`${r.scu} SCU of ${r.cargo||"cargo"}`:(r.cargo||"");
function stopTitle(n,roles){ const rs=(roles||[]).filter(r=>(r.kind==="pickup"||r.kind==="dropoff")&&r.contract); if(!rs.length) return null;
  const m=/^(?:Pickup|Drop-off)\b.*\(([^)]+)\)$/.exec(n), at=m?m[1]:n;
  const byId=Object.fromEntries((S.live?.contracts||[]).map(c=>[c.id,c]));
  const names=[...new Set(rs.map(r=>byId[r.contract]?.name).filter(Boolean))];
  return {at, contract:names.length?`${names[0]}${names.length>1?` +${names.length-1} more`:""}`:""}; }
// ---- A letter and colour per active contract, shown on its pickups and drop-offs in the route, on the map's
// objectives card and on the contract itself. Several hauls all saying "Mixed Cargo" are told apart by it: load the
// boxes for A at A's pickup, unload them at A's drop-off. Kept for as long as the contract is active (on this PC,
// "q-ctags"), so a letter never moves to another contract mid-run; freed letters are reused.
const CTAG_COLORS=["#4fd1ff","#ffb547","#7ee081","#ff7aa8","#b79bff","#ffe066","#5ce1c6","#ff8a5c"];
function contractTags(){ const live=S.live; if(!live) return {};
  const active=(live.contracts||[]).filter(c=>c.status==="active").map(c=>c.id);
  let m=S.cTags; if(!m){ try{ m=JSON.parse(localStorage.getItem("q-ctags")||"{}")||{}; }catch{ m={}; } }
  const keep={}; for(const id of active) if(m[id]!=null) keep[id]=m[id];
  const used=new Set(Object.values(keep)); let changed=Object.keys(keep).length!==Object.keys(m).length;
  for(const id of active) if(keep[id]==null){ let k=0; while(used.has(k)) k++; keep[id]=k; used.add(k); changed=true; }
  S.cTags=keep; if(changed){ try{ localStorage.setItem("q-ctags",JSON.stringify(keep)); }catch{} }
  return keep; }
function ctagOf(cid){ const k=contractTags()[cid]; if(k==null) return null;
  return {letter:String.fromCharCode(65+k%26)+(k>=26?Math.floor(k/26):""), color:CTAG_COLORS[k%CTAG_COLORS.length]}; }
function ctagHtml(cid,title){ const t=ctagOf(cid); if(!t) return "";
  return `<b class="ctag" style="--ct:${t.color}" title="${esc(title||"Contract "+t.letter)}">${t.letter}</b>`; }
function contractName(cid){ const c=(S.live?.contracts||[]).find(x=>x.id===cid); return c?(c.subtitle?c.subtitle+": ":"")+c.name:""; }
// Click a pickup or drop-off in the route (or on the map's objectives card): the Contracts tab, scrolled to that
// contract with the objective lit up, so you see what you're dropping off and for whom.
function openContractObj(cid,oid){ goTab("contracts"); renderContracts(true);
  setTimeout(()=>{ const card=$("contracts").querySelector(`.contract[data-id="${CSS.escape(cid)}"]`); if(!card) return toast("That contract isn't in your list anymore");
    const ob=oid&&card.querySelector(`.obj[data-oid="${CSS.escape(oid)}"]`), el=ob||card;
    el.scrollIntoView({block:"center",behavior:"smooth"}); el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash");
    // once it's done, take the class off and have the card painted afresh, so nothing of the highlight is left behind
    el.addEventListener("animationend",()=>{ el.classList.remove("flash"); card.style.transform="translateZ(0)";
      requestAnimationFrame(()=>requestAnimationFrame(()=>{ card.style.transform=""; })); },{once:true}); },60); }
document.addEventListener("click",e=>{ const g=e.target.closest("[data-goc]"); if(!g) return;
  e.preventDefault(); e.stopPropagation(); openContractObj(g.dataset.goc,g.dataset.goo||""); },true);
function roleTags(roles){ return (roles||[]).map(r=>r.kind==="gate"?`<span class="role gate">Gateway${r.to?" · jump to "+esc(r.to):""}</span>`
  :r.kind==="gate-in"?`<span class="role gate">Gateway${r.from?" · arrive from "+esc(r.from):""}</span>`
  :r.kind==="buy"||r.kind==="sell"?`<span class="role ${r.kind}" title="Trade route: ${r.kind==="buy"?"buy":"sell"} ${esc(r.cargo||"")}${r.scu?` (${r.scu} SCU)`:""}">${r.kind==="buy"?"Buy":"Sell"}${r.cargo?" · "+esc(r.cargo):""}</span>`
  :`<span class="role ${r.kind}${r.contract?" click":""}"${r.contract?` data-goc="${esc(r.contract)}" data-goo="${esc(r.obj||"")}" title="${esc((r.kind==="pickup"?"Pick up":r.kind==="dropoff"?"Drop off":"Objective")+(cargoTxt(r)?" "+cargoTxt(r):"")+" for "+contractName(r.contract)+". Click to open the contract")}"`:""}>${r.contract?ctagHtml(r.contract):""}${r.kind==="pickup"?"Pickup":r.kind==="dropoff"?"Drop-off":"Objective"}${cargoTxt(r)?" · "+esc(cargoTxt(r)):""}</span>`).join(""); }
const isGateStop=roles=>(roles||[]).some(r=>r.kind==="gate"||r.kind==="gate-in");
// A stop with no quantum marker of its own (an Onyx Facility, a cave, a derelict): how to get there anyway.
// With a contract for it the game gives it a marker; without, quantum to the nearest marker and fly the rest.
function noQtHint(n){ const q=S.live?.no_qt?.[n]; if(!q) return "";
  if(q.contract) return `<div class="qt-hint" style="font-size:11.5px;color:#9fe0b4;margin-top:2px">Your contract gives it a quantum marker</div>`;
  // Over its planet or moon already (dead reckoning from your /showlocation): from where you are, updating as you fly
  const h=q.here; if(h){ const turn=h.turn==null?"":Math.abs(h.turn)<3?" · straight ahead":` · turn ${Math.abs(Math.round(h.turn))}° ${h.turn>0?"right":"left"}`;
    return `<div class="qt-hint" style="font-size:11.5px;color:#9fe0b4;margin-top:2px" title="From your position${h.how==="dr"?`, estimated from your last /showlocation (± ${fmtDist(h.err)})`:" (your last /showlocation)"}">No quantum marker: fly <b>${fmtDist(h.ground)}</b> heading <b>${Math.round(h.heading)}°</b> from here${turn}</div>`; }
  const a=q.approach?.[0]; if(!a) return `<div class="qt-hint" style="font-size:11.5px;color:#ffb46b;margin-top:2px">No quantum marker: fly there</div>`;
  const fly=a.ground!=null?`${a.orbit?"descend and ":""}fly ${fmtDist(a.ground)}${a.heading!=null?` heading ${Math.round(a.heading)}°`:""}`:`fly ${fmtDist(a.straight)}`;
  return `<div class="qt-hint" style="font-size:11.5px;color:#ffb46b;margin-top:2px" title="The game only gives it a quantum marker while you have a contract there">No quantum marker: ${q.closer?"you're closer than any marker, fly straight there":`quantum to <b>${esc(a.name)}</b>, then ${fly}`}</div>`; }
function stopDropClear(el){ for(const o of el.children) o.classList.remove("drop-before","drop-after"); }
// The stop the cursor is over and whether it's in its lower half; below every stop: after the last one
function stopDropTarget(el,e){ const lis=[...el.children]; if(!lis.length) return null;
  for(const li of lis){ const r=li.getBoundingClientRect(); if(e.clientY<r.bottom) return {li, after:e.clientY>r.top+r.height/2}; }
  return {li:lis[lis.length-1], after:true}; }
function renderRoute(){
  const live=S.live, route=live.route, el=$("stops"); $("c-route").textContent=route.length;
  $("route-summary").style.display=route.length?"":"none";      // nothing to total up without stops $("btn-arrived").style.display=route.length?"block":"none";
  $("route-total").textContent=route.length?fmtDist(live.total):"–";
  const jumps=route.filter((n,i)=>i>0&&S.locMap[n]?.system!==S.locMap[route[i-1]]?.system).length;
  const again=route.length-new Set(route).size;
  $("route-sub").textContent=!route.length?"No stops yet":`${route.length} stop${route.length>1?"s":""}${again?`, ${again} return visit${again>1?"s":""}`:""}${jumps?`, ${jumps} jump${jumps>1?"s":""}`:""}${live.player?" from your position":""}`;
  $("route-warn").style.display=live.route_warning?"block":"none"; $("route-warn").textContent=live.route_warning||"";
  el.innerHTML=route.map((n,i)=>{ const L=S.locMap[n]||{}; const leg=live.legs[i]; const jump=i>0&&L.system!==S.locMap[route[i-1]]?.system;
    const back=route.indexOf(n)<i?'<span class="role back">Return visit</span>':"";
    const endTag=live.route_end===n&&i===route.length-1?'<span class="role end" title="Your ending location: Optimize and Plan route keep it last. Right-click to clear" style="background:rgba(255,211,138,.14);color:#ffd38a;border-color:rgba(255,211,138,.35)">⚑ End</span>':"";
    return `<li class="stop" draggable="true" data-i="${i}"><div class="num">${i+1}</div>
      <div style="min-width:0">${(()=>{ const st=stopTitle(n,live.stop_roles?.[i]);
        return st?`<div class="name" title="${esc(st.at+(st.contract?" | "+st.contract:""))}">${esc(st.at)}${st.contract?`<span class="stop-c"> | ${esc(st.contract)}</span>`:""}</div>`
          :`<div class="name" title="${esc(n)}">${esc(n)}</div>`; })()}<div class="meta"><span>${endTag}${back}${roleTags(live.stop_roles?.[i])}${esc(L.body||L.system||"")}</span></div>${noQtHint(n)}</div>
      <div class="row"><div class="leg ${jump?"jump":""}">${jump?"jump to "+esc(L.system)+(leg!=null?" · "+fmtDist(leg):""):leg!=null?fmtDist(leg):""}</div>${isGateStop(live.stop_roles?.[i])?`<span class="x" title="Added by Quantum: the route jumps to another system here" style="opacity:.35;cursor:default">⇄</span>`:`<button class="x" aria-label="Remove stop ${i+1}">×</button>`}</div></li>`; }).join("");
  for(const li of el.children){ const i=+li.dataset.i, n=route[i];
    li.querySelector(".name").onclick=()=>{ select({kind:"loc",name:n}); focusLoc(n); };
    const xb=li.querySelector("button.x"); if(xb) xb.onclick=async()=>{ const r=await api().remove_stop(i); if(r&&r.ok===false) toast(r.error); await poll(); };
    li.oncontextmenu=e=>{ if(isGateStop(live.stop_roles?.[i])) return; routeStopMenu(e,n); };
    li.ondragstart=e=>{ li.classList.add("dragging"); S.stopDrag=i; e.dataTransfer.effectAllowed="move"; e.dataTransfer.setData("text/plain",String(i)); };
    li.ondragend=()=>{ li.classList.remove("dragging"); S.stopDrag=null; stopDropClear(el); }; }
  // Drop before a stop (top half) or after it (bottom half), or anywhere below the last stop to move it to the end.
  // It used to only ever drop *before* the stop under the cursor, so nothing could be dragged into the last place.
  el.ondragover=e=>{ if(S.stopDrag==null) return; e.preventDefault(); e.dataTransfer.dropEffect="move";
    const t=stopDropTarget(el,e); stopDropClear(el); if(!t) return;
    t.li.classList.add(t.after?"drop-after":"drop-before"); };
  el.ondragleave=e=>{ if(!el.contains(e.relatedTarget)) stopDropClear(el); };
  el.ondrop=async e=>{ e.preventDefault(); const t=stopDropTarget(el,e); stopDropClear(el);
    const from=S.stopDrag!=null?S.stopDrag:+e.dataTransfer.getData("text/plain"); S.stopDrag=null;
    if(!t||!Number.isFinite(from)) return;
    let to=+t.li.dataset.i+(t.after?1:0); if(from<to) to--;      // where it lands once it's out of the list
    if(to===from) return;
    const r=await api().move_stop(from,to); if(r&&r.ok===false) toast(r.error); await poll(); };
  if(typeof tripUpdate==="function") tripUpdate();
}

// Right-click a route stop (in the list, or on the map): make it the trip's ending location, so Optimize and
// Plan route plan everything else around it and it always stays the last stop
function routeStopMenu(e,n){ e.preventDefault(); document.querySelector(".wp-ctx")?.remove();
  const isEnd=S.live?.route_end===n, inRoute=(S.live?.route||[]).includes(n), m=document.createElement("div"); m.className="wp-ctx"; m.setAttribute("role","menu");
  m.innerHTML=`<div class="h">${esc(n)}</div>${isEnd?`<button data-m="noend">Clear ending location</button>`:`<button data-m="end">${inRoute?"Set as ending location":"Add as ending location"}</button>`}<button data-m="go">Show on map</button>${inRoute?`<button data-m="remove" class="danger">Remove from route</button>`:""}`;
  document.body.appendChild(m); const r=m.getBoundingClientRect();
  m.style.left=Math.min(e.clientX,innerWidth-r.width-6)+"px"; m.style.top=Math.min(e.clientY,innerHeight-r.height-6)+"px";
  const close=()=>{ m.remove(); removeEventListener("mousedown",away,true); removeEventListener("keydown",esc_,true); };
  const away=ev=>{ if(!m.contains(ev.target)) close(); }, esc_=ev=>{ if(ev.key==="Escape") close(); };
  setTimeout(()=>{ addEventListener("mousedown",away,true); addEventListener("keydown",esc_,true); },0);
  m.onclick=async ev=>{ const b=ev.target.closest("button"); if(!b) return; const k=b.dataset.m; close();
    if(k==="end"&&!inRoute){ await api().add_stops([n],true); }
    if(k==="end"||k==="noend"){ const r=await api().set_route_end(k==="end"?n:null); if(r&&r.ok===false) return toast(r.error);
      toast(k==="end"?`${n} is your ending location: it stays the last stop when you optimize`:"Ending location cleared"); await poll(); }
    if(k==="go"){ select({kind:"loc",name:n}); focusLoc(n); }
    if(k==="remove"){ const i=(S.live?.route||[]).lastIndexOf(n); if(i>=0){ const r=await api().remove_stop(i); if(r&&r.ok===false) toast(r.error); await poll(); } } }; }

$("btn-clear").onclick=async()=>{ S.tripEnding=true; try{ await api().clear_route(); S.overview=null; S.trip=null; tripSave(); await poll(); } finally{ S.tripEnding=false; } };
$("btn-view").onclick=()=>fitRoute();
async function openAlign(){ S.alignStatus=await api().calibration_status(); S.selected={kind:"align"}; renderDetail(); }

$("btn-settings").onclick=()=>{ if(S.selected?.kind==="settings") return select(null);     // a second click closes it
  S.uexStat=null; S.selected={kind:"settings"}; renderDetail(); };
// ---- The RSI Launcher button beside Settings (Windows). Blue "Start Launcher" when it isn't running; greyed,
// unclickable "Launcher Running" when it is. Settings > Window can hide it (kept in localStorage "q-launcher-btn",
// on by default). Asks the app every 5 s while it shows (the app runs tasklist at most once per 4 s).
function launcherBtnOn(){ try{ return localStorage.getItem("q-launcher-btn")!=="0"; }catch{ return true; } }
function setLauncherBtn(on){ try{ localStorage.setItem("q-launcher-btn",on?"1":"0"); }catch{} renderLauncherBtn(); if(on) launcherTick(); }
// Shown the moment the page loads, from the last state Quantum saw (kept in localStorage "q-launcher-last"; before it
// waited for the first check, ~10 s), then kept right by asking the app. On Windows only (WebView2 says so in its
// user agent). Hidden while Star Citizen runs (you're past the launcher), so the rest of the line has the room.
S.launcher=(()=>{ try{ const v=JSON.parse(localStorage.getItem("q-launcher-last")||"null"); if(v&&typeof v.running==="boolean") return {available:v.available!==false,running:v.running}; }catch{}
  return {available:/Windows/i.test(navigator.userAgent),running:false}; })();
const gameRunning=()=>!!S.live?.log?.game_running;
function renderLauncherBtn(){ const b=$("btn-launcher"); if(!b) return; const L=S.launcher;
  const show=launcherBtnOn()&&!!L&&L.available!==false&&!gameRunning(); b.hidden=!show; if(!show) return;
  const starting=!L.running&&S.launcherStarting&&Date.now()-S.launcherStarting<45000;
  const state=L.running?"running":starting?"starting":"stopped";
  if(b.dataset.state===state) return; b.dataset.state=state;
  b.classList.toggle("running",L.running); b.classList.toggle("starting",!!starting); b.disabled=!!starting;
  b.textContent=L.running?"Launcher Running":starting?"Starting…":"Start Launcher";
  b.title=L.running?"The RSI Launcher is running: click to bring it to the front":starting?"Starting the RSI Launcher…":"Start the RSI Launcher"; }
async function launcherTick(){ if(!launcherBtnOn()||S.launcher?.available===false||gameRunning()) return renderLauncherBtn();
  if(S.launcherAsking) return; S.launcherAsking=true;
  try{ const r=await api().launcher_status(); if(r?.ok){ S.launcher={available:r.available,running:r.running};
      try{ localStorage.setItem("q-launcher-last",JSON.stringify(S.launcher)); }catch{} } }catch(e){}
  finally{ S.launcherAsking=false; }
  if(S.launcher.running) S.launcherStarting=null; renderLauncherBtn(); }
renderLauncherBtn();                                                   // straight away, before the app answers
if(window.pywebview?.api) setTimeout(launcherTick,0); else window.addEventListener("pywebviewready",()=>setTimeout(launcherTick,0));
$("btn-launcher").onclick=async()=>{ const b=$("btn-launcher"); if(b.disabled) return;
  const wasRunning=!!S.launcher?.running;
  if(!wasRunning){ S.launcherStarting=Date.now(); renderLauncherBtn(); }
  let r; try{ r=await api().start_launcher(); }catch(e){ r={ok:false,error:String(e)}; }
  if(!r.ok){ S.launcherStarting=null; renderLauncherBtn(); return toast(r.error||"Couldn't start the RSI Launcher"); }
  if(r.already){ S.launcher={...S.launcher,running:true}; S.launcherStarting=null; renderLauncherBtn();
    if(!r.focused) toast("The RSI Launcher is running, but Windows wouldn't bring it to the front"); return; }
  toast("Starting the RSI Launcher…"); setTimeout(launcherTick,2500); };
setInterval(()=>{ if(window.pywebview?.api) launcherTick(); },5000);
$("btn-plan").onclick=()=>planRoute(false); $("btn-plan-all").onclick=()=>planRoute(true);
async function planRoute(withContracts){
  const btns=[...document.querySelectorAll(".btn.plan")]; const labels=btns.map(b=>b.innerHTML);
  S.planning=true; btns.forEach(b=>{ b.disabled=true; b.innerHTML='<span class="spin"></span>Planning route…'; });
  const t0=performance.now(); let r;
  try{ r=await api().plan_route(withContracts); await poll(); } finally {
    await new Promise(res=>setTimeout(res,Math.max(0,900-(performance.now()-t0))));
    S.planning=false; btns.forEach((b,i)=>{ b.disabled=false; b.innerHTML=labels[i]; }); }
  if(await needPlaces(r)) return;
  if(!r.ok){ tripUpdate(); return toast(r.error); }
  tripStart(S.live?.route||[]);
  S.overview=r; renderContracts(true);   // stay on whichever tab you planned from
  fitRoute(); S.reveal=performance.now(); renderHud();
}
// Frame the whole route. The camera pivots on a planet (yours, or the next stop's), so dragging
// afterwards spins that globe instead of swinging around an empty point in space.
// How much of the view a framed route may use, as tan(half-angle): the narrower of height and the free
// width beside the cards on the left (the view's centre is shifted right by half their width).
// How far right the view's centre moves so things aren't hidden: half the cards on the left.
function viewShift(){
  // The place card open on the left: centre what you're looking at in the map that's left beside it
  // (only when the card reaches up past the middle of the map, where it would cover it)
  const d=$("detail"), base=$("gl");
  if(d?.classList.contains("show")&&base){ const a=d.getBoundingClientRect(), b=base.getBoundingClientRect();
    const right=a.right-b.left, top=a.top-b.top;
    if(a.width&&right<W*0.6&&top<H*0.62) return right/2; }
  return 0; }   // the next-stop card only covers the top corner: centre the view in the middle of the map
function fitHalf(){ const half=Math.tan(camera.fov*Math.PI/360);
  const shift=viewShift();
  return Math.min(half, half*(W/H)*Math.max(0.25,(W/2-shift)/(W/2)))*0.88; }
function fitRoute(reveal=true, only=null){
  const route=only||S.live?.route||[]; if(!route.length){ if(!only) toast("The route is empty"); return; }
  if(!only){ S.followMe=false; S.youZoom=null; }         // you asked for the route: Follow me's close-up lets go (map3d.js)
  const ps=S.live.player?.system; const sys=ps&&route.some(n=>S.locMap[n]?.system===ps)?ps:S.locMap[route[0]]?.system;
  if(sys&&sys!==S.system) setSystem(sys,false);
  const t=now(); const nodes=route.map(n=>nodeOf(n,t)).filter(Boolean); const pn=playerNode(); if(pn) nodes.push(pn);
  if(!nodes.length) return;
  const pivotName=(pn&&pn.body)||nodes.find(n=>n.body)?.body;
  const B=pivotName&&S.bodyMap[pivotName];
  const half=Math.tan(camera.fov*Math.PI/360);
  if(B){ const bodies=new Set(nodes.map(n=>n.body));
    let dist, pitch, yaw;
    if(bodies.size===1){ // all on this globe: turn it so the route faces you
      const c=norm3(nodes.reduce((a,n)=>{ const u=norm3(n.local); return [a[0]+u[0],a[1]+u[1],a[2]+u[2]]; },[0,0,0]));
      const spread=Math.max(...nodes.map(n=>{ const u=norm3(n.local); return Math.acos(Math.max(-1,Math.min(1,u[0]*c[0]+u[1]*c[1]+u[2]*c[2]))); }));
      dist=B.radius*(1.45+2.0*Math.min(spread,1.3)); pitch=Math.asin(c[2]); yaw=Math.atan2(c[1],c[0]);
      flyTo({kind:"body",name:B.name}, dist, {pitch, yaw});
      if(reveal) S.reveal=performance.now(); return; }
  }
  // Stops spread over space or several planets: centre on the middle of them all and back off until
  // every one fits beside the cards (it used to stay centred on your planet, pushing stops off screen).
  const lo=[0,1,2].map(i=>Math.min(...nodes.map(n=>n.g[i]))), hi=[0,1,2].map(i=>Math.max(...nodes.map(n=>n.g[i])));
  // (a planet or moon itself counts with its size: one moon alone used to be framed 100 km from its centre, inside it)
  const cen=[0,1,2].map(i=>(lo[i]+hi[i])/2); const rad=Math.max(...nodes.map(n=>d3(n.g,cen)+(n.r||0)*1.6),B?B.radius*1.5:1e5);
  const h=fitHalf(); flyTo({kind:"point",pos:cen}, rad*Math.sqrt(1+h*h)/h, {pitch:0.95, key:"fit:"+(only||[]).join("|")});
  if(reveal) S.reveal=performance.now();
}
// A contract stop the log gave no place for can't be planned around: it's asked for first (in Contracts)
async function needPlaces(r){ if(!r?.missing?.length) return false;
  const list=r.missing.slice(0,4).map(m=>`${m.kind==="pickup"?"Pickup":"Drop-off"}: ${m.label} (${m.contract})`).join("\n")+(r.missing.length>4?`\n+${r.missing.length-4} more`:"");
  S.needPlaces=new Set(r.missing.map(m=>m.cid+"|"+m.oid));
  if(await qConfirm({title:"Set the missing locations first",text:`${r.error}.\n\n${list}`,ok:"Open Contracts",cancel:"Not now"})){
    document.querySelector('.tab[data-tab="contracts"]')?.click(); renderContracts(true);
    setTimeout(()=>$("contracts").querySelector(".obj.need-place")?.scrollIntoView({block:"center",behavior:"smooth"}),80); }
  return true; }
$("btn-optimize").onclick=async()=>{ const r=await api().optimize_route(); await poll(); if(await needPlaces(r)) return; if(!r.ok) return toast(r.error);
  if(S.trip) tripStart(S.live?.route||[]);           // a trip under way carries on in the new order
  toast((r.saved>1?`Shorter by ${fmtDist(r.saved)}`:"Already the shortest order")+(r.kept_end?` · ${r.kept_end} kept as your last stop`:"")); };
$("btn-clear").onclick=async()=>{ S.tripEnding=true; try{ await api().clear_route(); S.overview=null; S.trip=null; tripSave(); await poll(); } finally{ S.tripEnding=false; } };
$("btn-view").onclick=()=>fitRoute();
$("btn-plan").onclick=()=>planRoute(false); $("btn-plan-all").onclick=()=>planRoute(true);
async function planRoute(withContracts){
  const btns=[...document.querySelectorAll(".btn.plan")]; const labels=btns.map(b=>b.innerHTML);
  S.planning=true; btns.forEach(b=>{ b.disabled=true; b.innerHTML='<span class="spin"></span>Planning route…'; });
  const t0=performance.now(); let r;
  try{ r=await api().plan_route(withContracts); await poll(); } finally {
    await new Promise(res=>setTimeout(res,Math.max(0,900-(performance.now()-t0))));
    S.planning=false; btns.forEach((b,i)=>{ b.disabled=false; b.innerHTML=labels[i]; }); }
  if(await needPlaces(r)) return;
  if(!r.ok){ tripUpdate(); return toast(r.error); }
  tripStart(S.live?.route||[]);
  S.overview=r; renderContracts(true);   // stay on whichever tab you planned from
  fitRoute(); S.reveal=performance.now(); renderHud();
}
$("btn-arrived").onclick=async()=>{ await api().arrived(); await poll(); };

// ---- The trip: once a route is planned, "Plan route" gives way to the trip itself. The stops tick off as you
// arrive (the log or a /showlocation says so), and End trip finishes it
// (clearing the stops that are left). Add, remove or reorder stops and the plan's out of date: Re-plan route comes
// back as the main button. Kept on this PC (localStorage "q-trip"), so it survives a restart.
S.trip=(()=>{ try{ const t=JSON.parse(localStorage.getItem("q-trip")||"null"); return t&&Array.isArray(t.stops)?t:null; }catch(_){ return null; } })();
function tripSave(){ try{ if(S.trip) localStorage.setItem("q-trip",JSON.stringify(S.trip)); else localStorage.removeItem("q-trip"); }catch(_){} }
function tripStart(route){ S.trip=route.length?{stops:route.slice(),at:Date.now()}:null; tripSave(); tripUpdate(); }
// "planned": the route is the planned one with some stops ticked off the front; "changed": edited since; null: no trip
function tripState(){ const T=S.trip, route=S.live?.route||[]; if(!T||!route.length) return null;
  const k=T.stops.length-route.length;
  return k>=0&&route.every((n,i)=>n===T.stops[k+i])?"planned":"changed"; }
function tripUpdate(){ if(S.planning) return;
  const route=S.live?.route||[];
  if(S.trip&&!route.length){ const done=S.trip.stops.length; S.trip=null; tripSave();     // every stop reached (or the route was cleared)
    if(done&&!S.tripEnding) toast("Trip complete. Every stop reached"); }
  const st=tripState(), plan=$("btn-plan"), opt=$("btn-optimize"), end=$("btn-endtrip"); if(!plan) return;
  const want=st==="planned"?"planned":st==="changed"?"changed":"none";
  if(plan.dataset.trip!==want){ plan.dataset.trip=want;
    plan.textContent=want==="none"?"Plan route":"Re-plan route";
    plan.classList.toggle("primary",want!=="planned"); plan.classList.toggle("ghost",want==="planned");
    plan.title=want==="planned"?"Start the trip again from where you are now, in this order"
      :want==="changed"?"You've changed the stops since planning: start the trip in the new order"
      :"Starts the trip with the stops in the order shown (drag them to change it). Optimize finds the shortest order. To include contracts, plan from the Contracts tab";
    end.hidden=want==="none"; }
  if(opt) opt.hidden=false;                           // Optimize is the only thing that reorders: always there
}
$("btn-endtrip").onclick=async()=>{ const left=(S.live?.route||[]).length;
  if(left&&!await qConfirm({title:"End this trip?",text:`The ${left===1?"last stop":`${left} stops`} left in your route ${left===1?"is":"are"} cleared. Your contracts stay as they are.`,ok:"End trip",danger:true})) return;
  S.tripEnding=true;
  try{ const g=S.live?.guide?.name; if(g&&(S.live?.route||[]).includes(g)) await api().set_guide(null);   // stop guiding to a stop of this trip
    await api().clear_route(); S.overview=null; S.trip=null; tripSave(); await poll(); }
  finally{ S.tripEnding=false; }
  tripUpdate(); toast("Trip ended"); };

// ---- route search: find anything and add it as a stop (or fly to planets and moons). Under the route there's
// always a list of every place in this system (with type chips) to add from; typing swaps the route and that
// list for search results, and clearing the search or Esc brings them back. The old POI tab's list lives here.
const RS={items:[],on:0,type:null,more:0};
// Roman numerals after a name read as numbers ("nyx iii" -> "nyx 3"), for search only
const ROMAN={i:1,ii:2,iii:3,iv:4,v:5,vi:6,vii:7,viii:8,ix:9,x:10};
const numerals=s=>s.replace(/([a-z]) (viii|vii|iii|ii|iv|vi|ix|i|v|x)(?![a-z0-9])/g,(m,a,r)=>`${a} ${ROMAN[r]}`);
const rsMode=()=>$("rsearch").value.trim()?"search":"browse";
// Lagrange points have no chip of their own: they're listed under Mining & clouds (their asteroid fields)
const rsTypeIs=(L,t)=>L.type===t||(t==="field"&&L.type==="lpoint");
const RS_RANK={city:0,station:1,outpost:2,jump:2,cave:3,wreck:3,poi:4,comm:4,field:5,lpoint:5,om:6};
function rsLocItem(L,sc,{via=null,lp=null,onBody=false}={}){
  return {kind:"loc",name:L.name,via,sc,r:L.source==="user"?-0.5:(RS_RANK[L.type]??4),sys:L.system,
    type:L.source==="user"?"wp":L.source==="mission"?"mission":L.type,
    sub:`${L.unplaced?"Position not known yet · ":""}${lp?"At "+lp+" · ":""}${L.mergedInto?"QT via "+L.mergedInto+" · ":""}${via?"Has "+via+" · ":""}${L.source==="user"?"Your waypoint":L.source==="mission"?"Contract stop":TYPES[L.type]?.one||"Place"} · ${L.body||"Space"}${L.system!==S.system?", "+L.system:""}`}; }
function rsCandidates(q){
  q=q.trim().toLowerCase(); if(!q) return [];
  const score0=(x,q)=>{ if(x===q) return 0; if(x.startsWith(q)) return 1;
    if(x.split(/[^a-z0-9&']+/).some(w=>w.startsWith(q))) return 2; if(x.includes(q)) return 3;
    const z=squash(q); return z.length>=4&&squash(x).includes(z)?3:9; };
  // "Nyx 1" finds Nyx I (and "Nyx I" still finds Nyx II and III as you type): numbered names are matched
  // both as written and with their roman numerals read as numbers
  const qn=numerals(q);
  const score=n=>{ const x=n.toLowerCase(); return Math.min(score0(x,q), qn!==q||/\d/.test(q)?score0(numerals(x),qn):9); };
  const out=[];
  if(!RS.type) for(const b of S.bodies){ if(b.kind==="star") continue; const sc=score(b.name); if(sc<9) out.push({kind:"body",name:b.name,sub:`${kindLabel(b)} · ${b.system}`,sc,r:-1,sys:b.system}); }
  // A Lagrange point folded into its station (L.mergedInto) is still its own result: it's the asteroid field and
  // gas pockets around the station (mining), so "HUR-L2" lists HUR-L2 itself as well as the station there
  for(const L of S.locs){
    if(RS.type&&!rsTypeIs(L,RS.type)) continue; if(L.type==="om"&&!q.startsWith("om")&&RS.type!=="om") continue;
    let sc=score(L.name), lp=null, onBody=false;
    if(L.type==="lpoint"&&/^P\d-L\d$/.test(L.name)) sc=Math.min(sc,score(L.name.replace(/^P/,"PYR")));   // "PYR6-L2" finds P6-L2 (the wiki's name)
    if(L.atLpoint){ const s2=score(L.atLpoint); if(s2<sc){ sc=s2; lp=L.atLpoint; } }
    // "commodity"/"trading" still finds places whose freight elevator or loading dock is their trade point
    let via=null; if(sc>=9&&q.length>=3&&L.amen){ via=L.amen.find(a=>a.toLowerCase().includes(q))
      ||("commodity trading".includes(q)||q.startsWith("commod")?L.amen.find(a=>/freight elevator|loading dock/i.test(a)):null); if(via) sc=4; }
    // Everything on a planet or moon by its name ("hurston" lists Hurston's places after Hurston itself)
    if(sc>=9&&L.body&&L.source==="db"&&score(L.body)<=1){ sc=5; onBody=true; }
    if(sc<9) out.push(rsLocItem(L,sc,{via,lp,onBody})); }
  out.sort((a,b)=>a.sc-b.sc||(a.sys!==S.system)-(b.sys!==S.system)||a.r-b.r||a.name.localeCompare(b.name));
  return out;
}
// Browse: every place in the system you're looking at (orbital markers only under their own chip)
function rsBrowse(){
  return S.locs.filter(L=>L.source==="db"&&L.system===S.system&&(RS.type?rsTypeIs(L,RS.type):L.type!=="om"))
    .map(L=>rsLocItem(L,0)).sort((a,b)=>a.r-b.r||a.name.localeCompare(b.name)); }
// ---- Search by what you need: "refinery", "clinic", "hungry", "rent", "armor", "missiles", "fuel", "hydrogen"…
// lists the places that have it, nearest to you first, above the usual name matches. What a place has comes
// from its services (the wiki) and from UEX: its shops, commodity terminals and fuel.
const amenHas=(L,rx)=>(L.amen||[]).some(a=>rx.test(a));
const shopHas=(L,g)=>!!S.shopPlaces?.[L.name]?.includes(g);
const fuelHas=(L,k)=>!!S.fuelPlaces?.[L.name]?.includes(k);
const RS_NEEDS=[
  {k:"refinery",label:"refinery",words:["refinery","refineries","refine","refining","refine ore"],has:L=>amenHas(L,/refinery/i)},
  {k:"rent",label:"vehicle rental",words:["vehicle rental","vehicle rentals","rental","rentals","rent","rent vehicle","rent vehicles","rent a ship","rent ship","rent a vehicle","hire"],
    has:L=>amenHas(L,/rent/i)||shopHas(L,"rentals")},
  {k:"showroom",label:"vehicle showroom",words:["vehicle showroom","showroom","ship showroom","buy ship","buy ships","buy vehicle","buy vehicles","ship dealer","dealership","ship shop"],
    has:L=>amenHas(L,/buy vehicles|buy and rent vehicles/i)},
  {k:"medical",label:"clinic or hospital",words:["clinic","hospital","medical","health","healthcare","heal","healing","doctor","medic","med bay","medbay","injured","injury","hurt","medpen","medpens"],
    has:L=>amenHas(L,/clinic|hospital/i)||shopHas(L,"medical")},
  {k:"food",label:"food and drink",words:["food","drink","drinks","food and drink","food court","hungry","thirsty","eat","restaurant","snack","water","burrito"],
    has:L=>amenHas(L,/food/i)||shopHas(L,"food")},
  {k:"armor",label:"armor shop",words:["armor","armour","buy armor","armor shop","helmet","undersuit"],has:L=>amenHas(L,/buy armor/i)||shopHas(L,"armor")},
  {k:"clothing",label:"clothing shop",words:["clothing","clothes","outfit","jacket","fashion","apparel","buy clothing"],has:L=>amenHas(L,/buy clothing/i)||shopHas(L,"clothing")},
  {k:"weapons",label:"weapon shop",words:["weapons","weapon","guns","gun","pistol","pistols","rifle","rifles","sniper","shotgun","smg","ammo","fps weapons","personal weapons","buy weapons"],
    has:L=>amenHas(L,/buy weapons/i)||shopHas(L,"weapons")},
  {k:"shipweapons",label:"ship weapons",words:["ship weapons","ship weapon","missiles","missile","torpedo","torpedoes","ship guns","ship gun","guns","gun","cannon","cannons","repeater","repeaters","turret","bombs"],
    has:L=>S.shopPlaces?.[L.name]?shopHas(L,"shipweapons"):amenHas(L,/ship items and weapons/i)},
  {k:"components",label:"ship components",words:["ship components","ship component","components","component","ship parts","ship items","quantum drive","quantum drives","cooler","coolers","power plant","shield generator","shields"],
    has:L=>S.shopPlaces?.[L.name]?shopHas(L,"components"):amenHas(L,/ship items and weapons/i)},
  {k:"hydrogen",label:"hydrogen fuel",words:["hydrogen","hydrogen fuel","h2"],has:L=>S.fuelPlaces&&Object.keys(S.fuelPlaces).length?fuelHas(L,"hydrogen"):amenHas(L,/vehicle services/i)},
  {k:"quantum",label:"quantum fuel",words:["quantum","quantum fuel","qt fuel"],has:L=>S.fuelPlaces&&Object.keys(S.fuelPlaces).length?fuelHas(L,"quantum"):amenHas(L,/vehicle services/i)},
  {k:"fuel",label:"refuelling",words:["fuel","refuel","refueling","refuelling","gas","fuel up","out of fuel"],has:L=>fuelHas(L,"hydrogen")||fuelHas(L,"quantum")||amenHas(L,/vehicle services/i)},
  {k:"repair",label:"repair and rearm",words:["repair","repairs","rearm","restock","fix ship","vehicle services","ship repair"],has:L=>amenHas(L,/vehicle services/i)},
  {k:"trade",label:"commodity trading",words:["commodities","commodity","trade","trading","sell cargo","buy cargo","trade terminal","tdd"],has:L=>!!S.tradePlaces?.has(L.name)||amenHas(L,/commodity trading/i)}];
// The needs a search is about: the whole search is one of their words, a word or phrase in it is
// ("closest refinery", "where to eat"), or it's the start of one while you type ("refin", "hospi")
function rsNeeds(q){ q=q.trim().toLowerCase().replace(/\s+/g," "); if(q.length<3) return [];
  const pad=` ${q.replace(/[^a-z0-9 ]/g," ")} `;
  const hit=RS_NEEDS.filter(n=>n.words.some(w=>w===q||pad.includes(` ${w} `)));
  if(hit.some(n=>n.k==="hydrogen"||n.k==="quantum")) return hit.filter(n=>n.k!=="fuel");   // "hydrogen fuel": just hydrogen
  if(hit.length) return hit;
  return q.length>=4?RS_NEEDS.filter(n=>n.words.some(w=>w.startsWith(q))):[]; }
const RS_NEED_MAX=8;
function rsNeedItems(q){ const needs=rsNeeds(q); if(!needs.length) return [];
  if(S.live?.log?.uex_token){ loadShopPlaces(); loadTradePlaces(); }          // UEX's shops, terminals and fuel, once
  const t=now(), me=playerG(t), mySys=S.live?.player?.system, out=[];
  for(const n of needs){
    const L=S.locs.filter(L=>L.source==="db"&&!L.mergedInto&&!L.unplaced&&n.has(L)).map(L=>{ const g=globalPos(L,t);
      return {L,d:me&&g&&L.system===mySys?d3(g,me):null}; });
    if(!L.length) continue;
    // Nearest first in your system; then the system you're looking at, then the rest
    L.sort((a,b)=>(a.d==null)-(b.d==null)||(a.d??0)-(b.d??0)||(a.L.system!==S.system)-(b.L.system!==S.system)||a.L.name.localeCompare(b.L.name));
    L.slice(0,RS_NEED_MAX).forEach((x,i)=>{ const it=rsLocItem(x.L,-1);
      it.sub=`${i===0&&x.d!=null?"Closest · ":""}${x.d!=null?fmtDist(x.d)+" away · ":""}${TYPES[x.L.type]?.one||"Place"} · ${x.L.body||"Space"}${x.L.system!==S.system?", "+x.L.system:""}`;
      it.need=n.k; it.closest=i===0&&x.d!=null;
      if(i===0) it.head=`${me?"Nearest":"Places with"} ${n.label}${L.length>RS_NEED_MAX?` · ${RS_NEED_MAX} of ${L.length}`:""}${me?"":" · set your position (/showlocation) to sort by distance"}`;
      out.push(it); }); }
  if(out.length) out[out.length-1].tail=true;
  return out; }
const RS_MAX=250;
// ---- Coordinates typed into the search: the game's /showlocation numbers ("x:… y:… z:…", or three numbers)
// or a planet or moon with latitude and longitude ("Daymar 12.5, -40.2"). Looked up by the app (what's there,
// what's nearest) and shown as the first result; picking it puts it on the map as one of your waypoints.
const rsCoordish=q=>(q.match(/-?\d[\d,]*(?:\.\d+)?(?:e[-+]?\d+)?/gi)||[]).length>=2&&!/^\s*(om|cave|p\d)[\s-]/i.test(q);
RS.coord=RS.coord||{q:"",r:null};
function rsCoordItem(q){
  if(!rsCoordish(q)) return null;
  if(RS.coord.q!==q){ RS.coord={q,r:null}; const sys=S.system;
    api().coords_find(q,sys).then(r=>{ if(RS.coord.q!==q) return; RS.coord.r=r||{ok:false}; if(rsMode()==="search") rsRender(); }).catch(()=>{}); return null; }
  const r=RS.coord.r; if(!r?.ok) return null;
  const n=r.nearest?.[0], near=n?`${n.dist<1000?"At":fmtDist(n.dist)+" from"} ${n.name}`:"";
  const where=r.body?`${r.lat!=null?`${r.lat.toFixed(2)}°, ${r.lon.toFixed(2)}° on `:"On "}${r.body}${r.alt!=null&&Math.abs(r.alt)>200?` · ${fmtDist(r.alt)} up`:""}`:`In space · ${r.system}`;
  return {kind:"coords",name:r.label,q,res:r,type:"poi",sc:-2,head:"Coordinates",sub:[where,near,r.system!==S.system&&r.body?r.system:""].filter(Boolean).join(" · ")}; }
async function rsSaveCoords(it,add){
  const r=await api().coords_save(it.q,S.system,it.name); if(!r?.ok){ toast(r?.error||"Couldn't place those coordinates"); return null; }
  await poll(); if(r.system&&r.system!==S.system) setSystem(r.system,false);
  if(add) await addStops([r.name]); else toast(`Put ${r.name} on the map${r.body?" on "+r.body:""} (your waypoints)`);
  select({kind:"loc",name:r.name}); focusLoc(r.name,true); return r; }
function rsRender(){
  const mode=rsMode(), list=$("rs-list"), route=S.live?.route||[], q=$("rsearch").value.trim();
  $("rs-panel").hidden=false; $("route-body").hidden=mode==="search";
  $("rsearch").setAttribute("aria-expanded",String(mode==="search"));
  // While searching, the route is hidden under the results: a bar says it's there and brings it back.
  const rb=$("rs-routebar"); if(rb){ rb.hidden=!(mode==="search"&&route.length);
    if(!rb.hidden) rb.textContent=`Your route · ${route.length} stop${route.length>1?"s":""} · Plan / Optimize ›`; }
  let all=mode==="search"?rsCandidates(q):rsBrowse();
  if(mode==="search"){ const needs=rsNeedItems(q); if(needs.length){ const seen=new Set(needs.map(x=>x.name)), rest=all.filter(x=>!seen.has(x.name));
    if(rest.length) rest[0].head="Names matching your search"; all=[...needs,...rest]; }
    const ci=rsCoordItem(q); if(ci){ if(all.length&&!all[0].head) all[0].head="Names matching your search"; all=[ci,...all]; } }
  RS.items=all.slice(0,RS_MAX); RS.more=all.length-RS.items.length; RS.on=Math.min(RS.on,Math.max(0,RS.items.length-1));
  const hl=n=>{ if(!q) return esc(n); const i=n.toLowerCase().indexOf(q.toLowerCase()); return i<0?esc(n):esc(n.slice(0,i))+"<mark>"+esc(n.slice(i,i+q.length))+"</mark>"+esc(n.slice(i+q.length)); };
  const kb=mode==="search";                       // the keyboard pick is shown while typing
  list.innerHTML=RS.items.length?RS.items.map((it,i)=>`${it.head?`<li class="rs-head" role="presentation">${esc(it.head)}</li>`:""}<li role="option" data-i="${i}" data-name="${esc(it.name)}" class="${kb&&i===RS.on?"on":""}${S.selected?.name===it.name?" sel":""}"><span class="ty ${it.kind==="body"?"body "+(S.bodyMap[it.name]?.kind||""):S.locMap[it.name]?tyClass(S.locMap[it.name]):it.type}"></span>
      <div style="min-width:0"><div class="n">${hl(it.name)}</div><div class="b">${esc(it.sub)}</div></div>
      ${it.closest?`<button class="btn small go" data-act="guide" title="Guide me to ${esc(it.name)}">Go</button>`:""}${it.kind==="body"?`<button class="btn small ghost" data-act="fly">Fly to</button>`:S.locMap[it.name]?.unplaced?`<button class="iconbtn" data-act="fly" title="Position not known yet: open it to set it">?</button>`:route.includes(it.name)?`<button class="iconbtn in" data-act="add" title="In your route: click to add it again">✓</button>`:`<button class="iconbtn" data-act="add" title="Add to route">+</button>`}</li>`).join("")
      +(RS.more>0?`<li class="empty">${RS.more} more. ${mode==="search"?"Type more of the name":"Pick a type above or search"} to narrow it down.</li>`:"")
    :`<li class="empty">${mode==="search"?`No match for “${esc(q)}”${RS.type?` in ${esc(TYPES[RS.type]?.label||"")}`:""}`:`No ${RS.type?esc((TYPES[RS.type]?.label||"places").toLowerCase()):"places"} in ${esc(S.system)}`}</li>`;
}
// Back to the route. The type chip goes back to All too, so the next search isn't quietly filtered.
// showRoute(): the same, used after adding or guiding from a place card or the map, so the stop you just
// added shows in the route list with Plan route / Optimize (the search kept it hidden before).
function showRoute(){ if(rsMode()==="search") rsClose(); else rsRender(); }
function rsClose(){ $("rsearch").value=""; RS.on=0; RS.type=null;
  for(const x of $("filters").children) x.setAttribute("aria-pressed",String(!x.dataset.t)); rsRender(); $("rsearch").blur(); }
async function rsPick(i,act,{fromKeys=false}={}){
  const it=RS.items[i]; if(!it) return;
  if(it.kind==="coords"){ const r=await rsSaveCoords(it,act==="add"); if(r) rsClose(); return; }
  if(it.kind==="body"){ focusBody(it.name); select({kind:"body",name:it.name}); }
  else if(act==="add"){ await addStops([it.name]);
    // From the keyboard: add, show it and go back to the route. A click on + keeps the list, to add more.
    if(fromKeys){ select({kind:"loc",name:it.name}); focusLoc(it.name,true); rsClose(); return; } }
  else if(act==="guide"){ await api().set_guide(it.name); await poll(); select({kind:"loc",name:it.name}); focusLoc(it.name,true); showRoute(); setFollow(true); followNow(); toast(`Guiding you to ${it.name}`); return; }
  else { select({kind:"loc",name:it.name}); focusLoc(it.name,true); }
  rsRender();
}
$("rsearch").oninput=()=>{ RS.on=0; rsRender(); };
$("rs-routebar").onclick=()=>rsClose();
$("rsearch").onkeydown=e=>{
  const move=d=>{ RS.on=Math.max(0,Math.min(RS.on+d,RS.items.length-1)); rsRender(); $("rs-list").querySelector("li.on")?.scrollIntoView({block:"nearest"}); e.preventDefault(); };
  if(e.key==="ArrowDown") move(1); else if(e.key==="ArrowUp") move(-1);
  else if(e.key==="Enter"){ const it=RS.items[RS.on]; if(it&&$("rsearch").value.trim()) rsPick(RS.on, it.kind==="body"?"fly":"add", {fromKeys:true}); e.preventDefault(); }
  else if(e.key==="Escape"){ rsClose(); e.preventDefault(); } };
$("rs-list").onclick=e=>{ const li=e.target.closest("li[data-i]"); if(!li) return;
  const b=e.target.closest("[data-act]"); rsPick(+li.dataset.i, b?b.dataset.act:(RS.items[+li.dataset.i]?.kind==="body"?"fly":"view")); };

// ---- contracts
// A contract you're already on gets a new objective with a place (a patrol's next waypoint, the next leg of a
// mission): the map follows along. If that contract already has stops in your route, or you have no route,
// the new objective becomes a stop and the map shows the way there from you; with someone else's route
// planned it only flies the map to the objective and leaves your route alone. Brand-new contracts aren't
// touched: their stops go in when you press "Add to route".
async function watchNewObjectives(live){
  const keyOf=(c,o)=>`${c.id}|${o.id}|${o.location||(o.marker?.pos||[]).map(v=>Math.round(v)).join(",")}`;
  const act=(live.contracts||[]).filter(c=>c.status==="active");
  const keys=new Set(), fresh=[], known=S.objContracts;
  for(const c of act) for(const o of c.objectives||[]){ if(o.status!=="active"||!(o.location||o.marker)) continue;
    const k=keyOf(c,o); keys.add(k); if(S.objSeen&&!S.objSeen.has(k)&&known?.has(c.id)) fresh.push({c,o}); }
  S.objSeen=keys; S.objContracts=new Set(act.map(c=>c.id));
  if(!fresh.length||S.objBusy) return;
  const {c,o}=fresh.find(x=>!x.o.in_route)||fresh[0]; S.objBusy=true;
  try{
    const ours=(c.objectives||[]).some(x=>x.in_route)||!(live.route||[]).length;
    if(ours&&!o.in_route){ const r=await api().add_contract_stops(c.id,o.id); await poll();
      if(r.ok){ toast(`New objective: ${o.label}. Added to your route`); fitRoute(false); return; } }
    else if(o.in_route){ fitRoute(false); toast(`New objective: ${o.label}`); return; }
    // Not routing it: just show where it is
    if(o.location&&S.locMap[o.location]){ focusLoc(o.location,true); }
    else if(o.marker&&(!o.marker.body||S.bodyMap[o.marker.body])){ if(o.marker.system&&o.marker.system!==S.system) setSystem(o.marker.system,false);
      if(!o.marker.body) flyTo({kind:"point",pos:o.marker.pos},60000); else flyTo({kind:"local",body:o.marker.body,pos:o.marker.pos},Math.max(15000,S.bodyMap[o.marker.body].radius*0.06),TOPDOWN); }
    toast(`New objective: ${o.label}. Add it to your route from the Contracts tab`);
  } finally { S.objBusy=false; } }
// ---- Contracts tab behaviour (the options at the top of the tab, kept in the page's storage):
// open Contracts when you accept one; open Route when stops go in from Contracts; close out delivered jobs by itself.
const C_OPTS={open:["q-c-open",true],toroute:["q-c-toroute",true],autoclose:["q-c-autoclose",false],hudobj:["q-c-hudobj",true]};
function cOpt(k,v){ const [key,def]=C_OPTS[k]; try{ if(v===undefined){ const x=localStorage.getItem(key); return x==null?def:x==="1"; } localStorage.setItem(key,v?"1":"0"); }catch(_){ return def; } }
const goTab=n=>{ if(S.tab===n) return; const t=document.querySelector(`.tab[data-tab="${n}"]`); if(t&&!t.hidden) t.click(); };
const userBusy=()=>{ const a=document.activeElement; return a&&(a.tagName==="INPUT"||a.tagName==="TEXTAREA"||a.isContentEditable); };
function watchContractsNav(live){ const cs=live.contracts||[], act=cs.filter(c=>c.status==="active").map(c=>c.id);
  // a contract accepted since the last update (not the ones already there when Quantum started)
  S.cNavT0=S.cNavT0||Date.now();
  if(S.cNavSeen&&Date.now()-S.cNavT0>15000){ const fresh=act.filter(id=>!S.cNavSeen.has(id));   // not the log's history at start
    if(fresh.length&&cOpt("open")&&!userBusy()&&!S.selected?.kind?.startsWith?.("settings")){ goTab("contracts"); } }
  S.cNavSeen=new Set([...(S.cNavSeen||[]),...act]);
  // stops added to the route while you're on Contracts (Add to route, Plan route for all, a new objective)
  const n=(live.route||[]).length;
  if(S.cNavRoute!=null&&n>S.cNavRoute&&S.tab==="contracts"&&cOpt("toroute")&&!userBusy()) goTab("route");
  S.cNavRoute=n;
  // delivered jobs close out on their own after a short moment (so the Delivered tick is seen)
  if(cOpt("autoclose")){ const now_=Date.now(); S.cAuto=S.cAuto||{};
    for(const c of cs) if(c.status==="complete"&&!c.acked){ const t=S.cAuto[c.id]||(S.cAuto[c.id]=now_);
      if(now_-t>8000&&!S.cAuto[c.id+"!"]){ S.cAuto[c.id+"!"]=1; api().close_out_contract(c.id).then(()=>poll()).catch(()=>{}); } } } }
// The Onyx Facility a contract sends you to ("Go to Onyx Facility S1A8"), or true for a Hockrow facility delve
// that hasn't named it yet, or null
function onyxOf(c){ const txt=[c.name,c.code,...(c.objectives||[]).map(o=>[o.label,o.location].join(" "))].join(" ");
  const m=txt.match(/Onyx Facility S\d[A-Z]\d{1,2}\b/i); if(m) return m[0].replace(/^onyx facility/i,"Onyx Facility").replace(/s(\d)([a-z])/i,(a,b,c)=>"S"+b+c.toUpperCase());
  return /FacilityDelve|Jorrit|Onyx/i.test(txt)?true:null; }
// ---- mining objectives with no marker ("Scan And Mine Asteroids"): what to mine, how many, a counter, and where
// the material is found (api_contracts.mining_objective_where), in place of asking for a place
const ROAM_PICK='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 4.5c2.6-.6 4.6-.2 5.5.7-1.7-.2-3.6.3-5.2 1.3"/><path d="M14.5 4.5c-2.2 1-4 2.6-5 4.5l2 2c1.9-1 3.5-2.8 4.5-5"/><path d="M11.5 11 4 18.5 5.5 20 13 12.5"/></svg>';
function roamKey(c,o){ return `${o.free.what||""}|${c.system||""}|${o.free.on||""}`; }
async function roamFetch(c,o){ S.roamSpots=S.roamSpots||{}; const k=roamKey(c,o); if(S.roamSpots[k]) return;
  S.roamSpots[k]={loading:true}; let r; try{ r=await api().mining_objective_where(c.id,o.id); }catch(e){ r={ok:false,error:"Couldn't look it up"}; }
  S.roamSpots[k]=r.ok?r:{error:r.error||"Couldn't look it up"}; renderContracts(); }
function roamMap(L){ const marks={}; for(const x of L){ const n=x.place||x.body; if(!n||marks[n]||(!S.locMap[n]&&!S.bodyMap[n])) continue;
    marks[n]={name:n,label:`${x.name}${x.quality?` · Q${x.quality[0]}–${x.quality[1]}`:""}`,color:"#ffb454"}; }
  const list=Object.values(marks); if(!list.length) return toast("None of these spots are on Quantum's map yet");
  const sysOf=n=>S.locMap[n]?.system||S.bodyMap[n]?.system, here=list.some(m=>sysOf(m.name)===S.system)?S.system:sysOf(list[0].name);
  if(here&&here!==S.system) setSystem(here,false);
  S.mapMarks=list; S.mapMarksBy="contract"; $("map-back")?.classList.add("show"); fitRoute(true,list.filter(m=>sysOf(m.name)===here).map(m=>m.name)); }
// the map's "Back" clears the spots again
document.addEventListener("click",e=>{ if(!e.target.closest("#map-back")||S.mapMarksBy!=="contract") return;
  S.mapMarks=null; S.mapMarksBy=null; $("map-back").classList.remove("show"); },true);
function roamHtml(c,o,live_){ const F=o.free, done=o.status==="done", need=F.need, have=Math.min(F.have||0,need||999);
  const edit=S.roamEdit?.has(c.id+"|"+o.id)||!F.what||(!need&&!done);
  if(typeof rfOres==="function") rfOres();
  const field=F.on==="asteroid"?"an asteroid field":F.on==="surface"?"the ground of a planet or moon":"any rock";
  const head=`<div class="roam-h"><span class="roam-ic">${ROAM_PICK}</span><span>No marker for this one: mine it in ${field}${c.system?` in ${esc(c.system)}`:""}. The amount is in your mobiGlas.</span></div>`;
  if(done) return `<div class="roam done">${head.replace(/No marker[^<]*/,"Mined. The game has ticked it off.")}</div>`;
  if(!live_) return "";
  const swap=(F.options||[]).filter(w=>w&&w!==F.what);
  const form=edit?`<div class="row roam-form"><input class="field" list="ref-ore-dl" data-roamwhat="${esc(o.id)}" value="${esc(F.what||"")}" placeholder="Material, e.g. Iron" style="flex:1 1 130px">
      <input class="field" data-roamneed="${esc(o.id)}" inputmode="numeric" value="${need||""}" placeholder="How many" title="The number your mobiGlas shows (0/4 means 4)" style="width:92px;flex:0 0 auto">
      <button class="btn small" data-act="roamset" data-oid="${esc(o.id)}">Set</button></div>
      ${F.what&&F.how==="wiki"?`<div class="found">Material from the contract's details. ${swap.length?`Not this one? ${swap.map(w=>`<a class="roam-sw" data-act="roamswap" data-oid="${esc(o.id)}" data-what="${esc(w)}">${esc(w)}</a>`).join(" ")}`:""}</div>`:""}`:"";
  const pc=need?Math.round(have/need*100):0;
  const counter=F.what?`<div class="roam-count"><button class="iconbtn" data-act="roamminus" data-oid="${esc(o.id)}" title="Take one back" ${have?"":"disabled"}>−</button>
      <div class="roam-n"><b>${have}</b><span>/ ${need||"?"}</span><small>${esc(F.what)}${F.on==="asteroid"?" asteroids":" rocks"} mined</small></div>
      <button class="iconbtn" data-act="roamplus" data-oid="${esc(o.id)}" title="Count one you've scanned and mined">+</button>
      ${!edit?`<a class="roam-ed" data-act="roamedit" data-oid="${esc(o.id)}">Edit</a>`:""}</div>
      ${need?`<div class="obk-meter"><i style="width:${pc}%"></i></div>`:""}`:"";
  let spots="";
  if(F.what){ const k=roamKey(c,o), R=S.roamSpots?.[k]; if(!R) setTimeout(()=>roamFetch(c,o),0);
    const L=R?.spots||[];
    spots=!R||R.loading?`<div class="found">Looking up where ${esc(F.what)} is found…</div>`
      :R.error?`<div class="found">${esc(R.error)}</div>`
      :!L.length?`<div class="found">Quantum doesn't know where ${esc(F.what)} is found yet.</div>`
      :`<div class="roam-spots"><div class="roam-sh"><b>Where ${esc(F.what)} is found${R.elsewhere?"":c.system?` in ${esc(c.system)}`:""}</b>${R.elsewhere?`<span class="muted"> · none known in ${esc(c.system)}, these are elsewhere</span>`:""}<span class="spacer"></span><a data-act="roammap" data-key="${esc(k)}">Show on map</a></div>
        ${L.slice(0,5).map(x=>{ const inR=x.place&&S.live?.route?.includes(x.place);
          return `<div class="roam-r"><div><b>${esc(x.name)}</b><small>${esc([x.field?"Asteroids":x.type||"",x.chance?`${x.chance<0.01?"<1":Math.round(x.chance*100)}% of deposits`:"",x.quality?`quality ${x.quality[0]}–${x.quality[1]}`:"",x.dist!=null?`${fmtDist(x.dist)} away`:""].filter(Boolean).join(" · "))}</small></div>
            ${x.place?`<button class="iconbtn ${inR?"added":""}" data-act="roamroute" data-place="${esc(x.place)}" title="${inR?"In your route":`Add ${esc(x.place)} to your route`}">${inR?"✓":"+"}</button>`:""}</div>`; }).join("")}</div>`; }
  return `<div class="roam">${head}${form}${counter}${spots}</div>`; }
function renderContracts(force){
  const typing=$("contracts").contains(document.activeElement)&&document.activeElement.tagName==="INPUT";
  if(typing&&!force) return;
  const live=S.live, cs=live.contracts, delivered=c=>c.status==="complete"&&!c.acked, done=cs.filter(c=>c.status!=="active"&&!delivered(c));
  // In the order you'll complete them: by where each one's last stop is in your (planned) route. Contracts with
  // nothing in the route come after, newest first as before; delivered ones waiting to be closed out go last.
  const order=routeOrder(live);
  const finishAt=c=>{ const ix=(c.objectives||[]).map(o=>order.get(c.id+"|"+o.id)).filter(i=>i!=null); return ix.length?Math.max(...ix):Infinity; };
  const active=cs.filter(c=>c.status==="active"||delivered(c)).map((c,i)=>({c,i})).sort((a,b)=>
    (delivered(a.c)-delivered(b.c))||(finishAt(a.c)-finishAt(b.c))||(a.i-b.i)).map(x=>x.c);
  for(const c of active) c.objectives=[...(c.objectives||[])].map((o,i)=>({o,i})).sort((a,b)=>{
    const x=order.get(c.id+"|"+a.o.id), y=order.get(c.id+"|"+b.o.id);
    return (x==null)-(y==null)||(x!=null&&y!=null?x-y:0)||a.i-b.i; }).map(x=>x.o);
  const cnt=$("c-contracts"); cnt.textContent=active.length; cnt.classList.toggle("hot",active.length>0);
  $("plan-all-bar").style.display=active.length?"flex":"none";
  const lg=live.log, ok=lg.status==="watching";
  $("logbar").style.display = ok ? "none" : "";       // all good: it lives in Settings
  $("logbar").innerHTML = ok
    ? `<div class="row"><span class="dot on"></span><b>Reading Game.log</b><span class="spacer"></span><button class="btn small ghost" id="lb-change">Change</button></div><div class="path">${esc(lg.path)}</div>`
    : `<div class="row"><span class="dot warn"></span><b>${lg.game_running?"Waiting for Game.log":"Looking for Game.log"}</b></div>
       <div class="muted" style="margin:4px 0 8px">${lg.game_running?"Star Citizen is running; its log will be picked up in a moment.":"It's picked up automatically when Star Citizen starts. You can also point Quantum at it: it's usually <span style=\"color:var(--ink-2)\">…\\StarCitizen\\LIVE\\Game.log</span>"}</div>
       <div class="row"><input class="field" id="lb-path" placeholder="Paste the full path" style="flex:1"><button class="btn small" id="lb-set">Use</button><button class="btn small" id="lb-browse">Browse</button></div>`;
  const on=(id,f)=>{ const x=$(id); if(x) x.onclick=f; };
  on("lb-change",async()=>{ const r=await api().browse_log(); if(r.ok) toast("Now reading the selected Game.log"); });
  on("lb-set",async()=>{ const r=await api().set_log_path($("lb-path").value); toast(r.ok?"Now reading Game.log":r.error); });
  on("lb-browse",async()=>{ const r=await api().browse_log(); if(r.ok) toast("Now reading Game.log"); });
  const route=live.route||[];
  const hhmm=x=>{ if(!x) return ""; const d=new Date(x*1000), today=new Date().toDateString()===d.toDateString();
    return (today?"":d.toLocaleDateString([], {day:"numeric",month:"short"})+" ")+d.toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"}); };
  const tracker=c=>{ const tr=c.tracking; if(!tr) return "";
    const st=tr.stage, cancel=tr.cancelled, multi=tr.dropoffs>1;
    // With several drop-offs the last segment fills one delivery at a time.
    const part=st===2&&multi?tr.delivered/tr.dropoffs:0, pct=Math.min(100,(st+part)/3*100);
    const pickupAt=(c.objectives.find(o=>o.kind==="pickup")||{}).location;
    const coll=tr.collection;   // Wikelo: gather items anywhere, hand them in at an emporium
    const heads=coll?["Gathering items","Items in hand","On the way","Turned in"]:["Waiting for pickup","Collected","Out for delivery","Delivered"];
    const head=cancel?(tr.status==="failed"?"Failed":"Abandoned"):heads[st];
    let eta="";
    if(cancel) eta=hhmm(c.updated_at);
    else if(st===0&&coll) eta=c.turn_in?`Hand in at ${esc(c.turn_in.replace("Wikelo Emporium ",""))}`:"";
    else if(st===0) eta=pickupAt?`Collect at ${esc(pickupAt)}`:(tr.pickups?"Pickup location not in the log yet":"");
    else if(st===3) eta=`Delivered ${hhmm(tr.times[3])}`;
    else if(multi&&st>=1){ const next=tr.drops.find(d=>d.status==="active");
      eta=`${tr.delivered} of ${tr.dropoffs} delivered${next?` · next: ${esc(next.where||"a drop-off")}${tr.to_go!=null&&!tr.other_system?` (<b>${fmtDist(tr.to_go)}</b>)`:""}`:""}`; }
    else if(tr.to_go!=null&&!tr.other_system) eta=`<b>${fmtDist(tr.to_go)}</b> to ${esc(tr.dest||"the drop-off")}`;
    else if(tr.dest) eta=`Deliver to ${esc(tr.dest)}`;
    const names=coll?["Accepted",tr.pickups&&st===0&&tr.picked?`Got ${tr.picked}/${tr.pickups}`:"Items in hand","On the way",
      multi&&st<3?`Handed in ${tr.delivered}/${tr.dropoffs}`:"Turned in"]
      :["Accepted",tr.pickups>1&&st===0&&tr.picked?`Collected ${tr.picked}/${tr.pickups}`:"Collected","Out for delivery",
      multi&&st<3?`Delivered ${tr.delivered}/${tr.dropoffs}`:"Delivered"];
    const nodes=[0,1,2,3].map(i=>`<span class="node ${i<st||(i===st&&st===3)?"done":i===st?"cur":""}" style="left:${i/3*100}%"></span>`).join("");
    const labels=names.map((n,i)=>`<div class="${i<=st||(i===3&&tr.delivered)?"on":""}"><b>${n}</b>${i<=st?hhmm(tr.times[i]):i===3&&tr.last_drop?hhmm(tr.last_drop):""}</div>`).join("");
    // What you're hauling: SCU per commodity (from the delivery objectives), delivered so far, and the total.
    const unit=coll?"×":"SCU";
    const left=(tr.cargo||[]).reduce((a,g)=>a+Math.max(0,(g.total||0)-(g.done||0)),0);
    const cargoRow=tr.scu_total&&!coll?`<div class="cargo"><span class="k">Cargo</span>${tr.cargo.map(g=>`<span><b>${g.total} ${unit}</b> ${esc(g.what)}${st>=1&&g.done?` <span class="muted">(${g.done} delivered)</span>`:""}</span>`).join("")}${tr.cargo.length>1?`<span class="muted">${tr.scu_total} SCU total</span>`:""}
      ${c.status==="active"&&!cancel&&left&&typeof crChip==="function"?`<span class="spacer"></span>${crChip("con",c.id,left,()=>renderContracts(true))}`:""}</div>`:"";
    const dropRows=multi?`<div class="drops">${tr.drops.map(d=>`<div class="${d.status}"><span class="ck">${d.status==="done"?"✓":""}</span>${esc(d.where||"Drop-off")}${d.scu?` <span class="muted">${d.scu[0]}/${d.scu[1]} SCU</span>`:""}${d.at?` <span class="muted">· ${hhmm(d.at)}</span>`:""}</div>`).join("")}</div>`:"";
    const outBtn=c.status==="active"&&!cancel&&!coll&&st===1?`<div class="row" style="margin-top:8px"><span class="muted" style="font-size:12px">Goes out for delivery when you set your in-game route to the drop-off.</span><span class="spacer"></span>
      <button class="btn small primary" data-act="outdeliv" title="Mark it out for delivery now">Out for delivery</button></div>`
      :c.status==="active"&&!cancel&&st===2&&tr.departed_how?`<div class="row" style="margin-top:6px"><span class="muted" style="font-size:12px">${tr.departed_how==="route"?"You set your route to the drop-off":"Marked by you"}</span><span class="spacer"></span>
      <button class="btn small ghost" data-act="outundo" title="Back to Collected">Undo</button></div>`:"";
    const openPicks=c.status==="active"&&!cancel&&st===0?c.objectives.filter(o=>o.kind==="pickup"&&o.status==="active").length:0;
    const markBtn=openPicks?`<div class="row" style="margin-top:8px"><span class="muted" style="font-size:12px">Picked up but not showing?</span><span class="spacer"></span>
      <button class="btn small" data-act="collectall" title="Marks ${openPicks>1?"every open pickup":"the pickup"} as collected, then types /showlocation in game for your position">Mark picked up</button></div>`:"";
    return `<div class="track ${cancel?"cancel":""}"><div class="head"><span class="st">${head}</span><span class="eta">${eta}</span></div>
      <div class="bar"><div class="fill" style="width:${pct}%"></div>${nodes}</div><div class="labels">${labels}</div>${cargoRow}${dropRows}${markBtn}${outBtn}</div>`; };
  // Contract details from the Star Citizen Wiki (the mission's template: payout range, rep, cargo, the places it can use).
  S.cw=S.cw||{}; S.cwOpen=S.cwOpen||new Set();
  const n0=x=>Number(x).toLocaleString();
  const rng=(a,b,u="")=>a!=null&&b!=null&&a!==b?`${n0(a)}–${n0(b)}${u}`:`${n0(b??a)}${u}`;
  const cwiki=c=>{ const st=S.cw[c.id], by=typeof cpvLink==="function"?cpvLink(c.id):"", from=by?` From ${by}`:"";     // who gave it: opens your rep with them
    if(!st) return c.status==="active"?`<div class="cwiki-line muted">Looking up contract details…</div>`:"";
    if(st.loading) return `<div class="cwiki-line muted">Looking up contract details…</div>`;
    if(st.error) return `<div class="cwiki-line muted">${esc(st.error)} <a data-cwretry="${esc(c.id)}" style="cursor:pointer;text-decoration:underline">Retry</a>${from}</div>`;
    const w=st.info; if(!w) return `<div class="cwiki-line muted">No details for this contract on the Star Citizen Wiki yet.${from}</div>`;
    const bits=[w.reward?`<b>${rng(w.reward[0],w.reward[1])} ${esc(w.currency)}</b>`:"",
      ...(w.rep||[]).slice(0,1).map(r=>`+${n0(r.amount)} rep`), w.minutes?`~${w.minutes} min`:"", w.illegal?`<span style="color:#ff9b8a">Illegal</span>`:""].filter(Boolean);
    const row=(k,v)=>v?`<div class="cw-row"><span class="k">${k}</span><span>${v}</span></div>`:"";
    const plist=g=>g&&g.names.length?g.names.map(esc).join(", ")+(g.more?` <span class="muted">+${g.more} more</span>`:""):"";
    const cargo=(w.cargo||[]).map(o=>`${esc(o.what)}${o.scu?` <span class="muted">${rng(o.scu[0],o.scu[1]," SCU")}${o.box?`, ≤${o.box} SCU boxes`:""}</span>`:o.amount?` <span class="muted">×${rng(o.amount[0],o.amount[1])}</span>`:""}`).join("<br>");
    return `<details class="cwiki" data-cw="${esc(c.id)}" ${S.cwOpen.has(c.id)?"open":""}><summary>Contract details${bits.length?` <span class="cw-sum">${bits.join(" · ")}</span>`:""}</summary>
      <div class="cw-body">
        ${row("Payout",w.reward?`${rng(w.reward[0],w.reward[1])} ${esc(w.currency)}${w.reward[0]!==w.reward[1]?` <span class="muted">(depends on the contract you got)</span>`:""}`:"")}
        ${row("Reputation",(w.rep||[]).map(r=>`+${n0(r.amount)}${r.faction?" "+esc(r.faction):""}`).join(", "))}
        ${row("Given by",by||esc(w.giver||w.faction||""))}
        ${row("Time",w.minutes?`About ${w.minutes} minutes`:"")}
        ${row("Rank",w.rank!=null&&w.rank>0?`Rank ${w.rank}`:"")}
        ${row("Combat",w.combat?(w.enemies?`Yes, ${rng(w.enemies[0],w.enemies[1])} enemies`:"Yes"):"")}
        ${row("Players",w.max_players>1?`Up to ${w.max_players}${w.shareable?", shareable":""}`:"")}
        ${row("Cargo",cargo)}
        ${row("Pickups at",plist(w.pickups))}
        ${row("Deliver to",plist(w.destinations))}
        ${row("Rewards",(w.reward_items||[]).map(esc).join(", "))}
        ${row("Blueprints",(w.blueprints||[]).map(esc).join(", "))}
        <div class="muted" style="font-size:11.5px;margin-top:6px">Ranges and possible places for this kind of contract, from the game files. Your own pickup and drop-off are the objectives above.
          ${w.url?`<a class="wk-link" data-url="${esc(w.url)}" style="cursor:pointer;text-decoration:underline">Open on api.star-citizen.wiki</a>`:""}</div></div></details>`; };
  const cwFetch=async id=>{ S.cw[id]={loading:true}; let r; try{ r=await api().contract_wiki(id); }catch(e){ r={ok:false,error:"Couldn't look it up"}; }
    S.cw[id]=r.ok?{info:r.info,provider:r.provider}:{error:r.error,provider:r.provider}; renderContracts(); };
  const foundNote={visited:"from where you collected it",station:"from station traffic data",zone:"same building as another contract",manual:"set by you",sibling:"same spot as the other pickup: the game gave this one no marker of its own",coords:"from the coordinates in the contract",learned:"where you set it on a contract like this before",contract:"from the contract's details in the log",wiki:"from the Star Citizen Wiki's list for this contract (the only one in that system)"};
  const card=c=>{ const age=Math.max(0,live.now-c.accepted_at); const ago=age<3600?`${Math.max(1,Math.round(age/60))} min ago`:age<86400?`${(age/3600).toFixed(1)} h ago`:`${Math.round(age/86400)} d ago`;
    const active=c.status==="active", isDelivered=c.status==="complete"&&!c.acked;
    const objs=c.objectives.map(o=>{ const where=o.location||(o.marker?(o.marker.body?(o.marker.near_place?`${o.marker.near_km} km from ${o.marker.near_place} (${o.marker.body}${o.marker.system&&o.marker.system!==S.system?", "+o.marker.system:""})`:`Marker on ${o.marker.body}`):o.marker.from_text?`Contract coordinates${o.marker.near?` near ${o.marker.near}`:""}`:`Marker near ${o.marker.lpoint||o.marker.near||"a Lagrange point"}`):null); const live_=o.status==="active"&&active;
      const inR=o.in_route;
      // Pickups don't state the amount; it's what the delivery objectives add up to for that cargo.
      const cg=c.tracking?.cargo||[], nm=x=>(x||"").toLowerCase().replace("aluminium","aluminum");
      const pick=/^(pick up|collect)\b/i.test(o.label||"") && !/SCU/.test(o.label||"") && cg.length
        ? (cg.length===1 ? cg[0] : cg.find(g=>nm(o.label).includes(nm(g.what)))) : null;
      const need=o.need, getter=need&&c.objectives.find(g=>g.item_for===o.id);
      const unknown = live_ && need ? (getter ? "" : `<div class="unknown">Where will you get it? It can come from any shop, loot or mining. Add the place and it becomes a stop before the hand-in.
          <div class="row"><input class="field" list="places-dl" placeholder="A shop, station or city" data-pick="${esc(o.id)}" style="flex:1;padding:4px 8px">
          <button class="btn small" data-act="setsrc" data-oid="${esc(o.id)}">Set</button></div></div>`)
        : o.free && !where && active ? roamHtml(c,o,live_)
        : live_ && !where && o.found==="beacon" ? `<div class="unknown">A mission area out in space, reached by its own quantum beacon. The log gives its spot only relative to the area itself, not where that is, so it can't go on the map. Select the objective's beacon as your quantum target in the game.</div>`
        : live_ && !where ? `<div class="unknown">The log only says it's inside a station or building${o.suggest?.length?`. The Star Citizen Wiki says this contract uses one of these. Pick the one in your mobiGlas:
          <div class="row" style="flex-wrap:wrap;gap:6px;margin:6px 0">${o.suggest.map(p=>`<button class="btn small" data-act="setsug" data-oid="${esc(o.id)}" data-place="${esc(p)}">${esc(p)}</button>`).join("")}</div>`:"."}
          <div class="row"><input class="field" list="places-dl" placeholder="Type the place from your mobiGlas" data-pick="${esc(o.id)}" style="flex:1;padding:4px 8px">
          <button class="btn small" data-act="setplace" data-oid="${esc(o.id)}">Set</button><button class="btn small ghost" data-act="here" data-oid="${esc(o.id)}" title="Use the nearest place to your last /showlocation">I'm here</button></div></div>` : "";
      const needPl=live_&&!where&&!need&&(o.kind==="pickup"||o.kind==="dropoff")&&S.needPlaces?.has(c.id+"|"+o.id);
      return `<div class="obj ${o.status}${needPl?" need-place":""}" data-oid="${esc(o.id)}"><div class="tick"></div><div><div class="txt">${active&&(o.kind==="pickup"||o.kind==="dropoff")?ctagHtml(c.id,"Contract "+(ctagOf(c.id)?.letter||"")+": its cargo carries this letter in the route"):""}${esc(o.label)}${pick?` <span class="muted">· ${pick.total} SCU</span>`:""}</div>
        ${o.partial&&o.status==="active"?`<div class="found" style="color:#ffd38a">Partly collected ${esc(agoTs(o.partial))}: the game counts some of this cargo as loaded but is waiting for the rest. Check the freight elevator for what's left.</div>`:""}
        ${where&&live_?`<div><span class="where" data-cid="${c.id}" data-oid="${esc(o.id)}">◆ ${esc(where)}</span>${inR?'<span class="tag-in">✓ in route</span>':""}</div>${o.found==="turnin"?`<div class="found">Hand-in: ${c.turn_in_how==="manual"?"chosen by you":"the Wikelo Emporium nearest to you"}</div>`:foundNote[o.found]?`<div class="found">Location ${foundNote[o.found]}</div>`:""}`:""}${need&&live_&&!where?`<div class="found">Hand in at ${esc(c.turn_in||"a Wikelo Emporium")}</div>`:""}${unknown}</div>
        <div class="obj-acts">${live_&&o.item_for?`<button class="btn small ghost" data-act="clearsrc" data-oid="${esc(o.item_for)}" title="Remove this stop">Remove</button>`:""}${live_&&o.kind==="pickup"?`<button class="btn small ghost" data-act="collect" data-oid="${esc(o.id)}" title="The game didn't report this pickup: mark it collected. Quantum also types /showlocation in game for your position">Collected</button>`:""}${where&&live_?`<button class="btn small go" data-act="guide" data-oid="${esc(o.id)}">Guide</button>`:""}</div></div>`; }).join("")
      || `<div class="muted" style="font-size:13px">Objectives appear as the game reports them.</div>`;
    const placeable=c.objectives.filter(o=>o.status==="active"&&(o.location||o.marker));
    const pending=placeable.filter(o=>!o.in_route).length;
    const status={active:"Accepted "+ago, complete:"Completed", failed:"Failed", abandoned:"Abandoned"}[c.status]||c.status;
    const routeBtn = !active||!placeable.length ? "" : pending
      ? `<button class="btn small primary" data-act="route">Add ${pending} stop${pending>1?"s":""} to route</button>`
      : `<span class="inroute" data-act="showroute" title="Open the route"><span class="ck${S.inRouteSeen?.has(c.id)?"":" pop"}">✓</span>In route</span>`;
    if(active&&placeable.length&&!pending) setTimeout(()=>(S.inRouteSeen||(S.inRouteSeen=new Set())).add(c.id),400);   // pops once, when it goes into the route
    const emps=S.locs.filter(L=>L.name.startsWith("Wikelo Emporium")).map(L=>L.name).sort();
    const tin=c.turn_in&&S.locMap[c.turn_in];
    const turnIn = c.collection&&active ? `<div class="turnin"><span class="k">Hand in at</span>
        <select class="field" data-act="turnin">${c.turn_in?"":`<option value="">Nearest (needs your position)</option>`}${emps.map(n=>`<option value="${esc(n)}" ${n===c.turn_in?"selected":""}>${esc(n.replace("Wikelo Emporium ",""))}${n===c.turn_in&&c.turn_in_how==="nearest"?" (nearest)":""}</option>`).join("")}</select>
        ${tin?.unplaced?`<div class="unknown">Quantum doesn't know where ${esc(c.turn_in)} is yet, so it can't be a route stop. Fly there, type /showlocation, and press <b>I'm here: set position</b> on <a data-open="${esc(c.turn_in)}">its card</a>. Once is enough.</div>`:""}</div>` : "";
    return `<div class="contract ${active?"":isDelivered?"delivered":"done"}" data-id="${c.id}"><h3>${active?ctagHtml(c.id,"This contract's letter: its pickups and drop-offs in the route carry it, so its cargo isn't mixed up with another contract's"):""}${esc(c.subtitle?c.subtitle+": ":"")}${esc(c.name)}</h3>
      <div class="sub">${isDelivered?`<span class="dlv-pill">✓ Delivered</span>`:status}${c.system?" · "+esc(c.system):""}</div>
      ${c.tracking_no||c.job_id?`<div class="trackids">${c.tracking_no?`<div class="trackno" title="Click to copy">Tracking <b>${esc(c.tracking_no)}</b></div>`:""}${c.job_id?`<div class="trackno" title="The game's own id for this contract (from Game.log). Click to copy">Job ID <b>${esc(c.job_id)}</b></div>`:""}</div>`:""}${tracker(c)}${cwiki(c)}${turnIn}${objs}
      <div class="row" style="margin-top:10px">${routeBtn}${onyxOf(c)?`<button class="btn small" data-act="onyx" title="The facility's floor plans: the way out, enemy spawns, hazards, loot and mission terminals">Floor plans</button>`:""}<span class="spacer"></span>${isDelivered?`<button class="btn small primary" data-act="closeout" title="Move it to Finished">Close out job</button>`:`<button class="btn small ghost" data-act="dismiss">Dismiss</button>`}</div></div>`; };
  const nDel=cs.filter(delivered).length, nFin=done.length+nDel;
  const opts=`<div class="c-tools"><details class="c-opts" ${S.cOptsOpen?"open":""}><summary title="Contracts tab options">Options</summary>
      <label><input type="checkbox" data-copt="open" ${cOpt("open")?"checked":""}> Open Contracts when I accept a contract</label>
      <label><input type="checkbox" data-copt="toroute" ${cOpt("toroute")?"checked":""}> Open Route when stops are added from here</label>
      <label><input type="checkbox" data-copt="autoclose" ${cOpt("autoclose")?"checked":""}> Close out delivered jobs automatically</label>
      <label><input type="checkbox" data-copt="hudobj" ${cOpt("hudobj")?"checked":""}> Show objectives on the map while I fly a route</label></details>
    <span class="spacer"></span>${nFin?`<button class="btn small ghost" id="btn-clear-all-fin" title="Close out delivered jobs and clear every finished, failed and abandoned one">Clear finished (${nFin})</button>`:""}</div>`;
  // Only redrawn when something changed (before, every card was rebuilt every 30 s, replaying the "In route"
  // tick's pop and sometimes leaving a half-painted band over an objective), keeping where you'd scrolled to
  setHtmlKeepScroll($("contracts"),opts+(active.length?active.map(card).join(""):`<div class="empty"><strong>No active contracts</strong>${ok?"Objectives will show up on the map once a contract has been accepted.":"Point the app at Game.log to track contracts."}</div>`)
    +(done.length?`<details class="finished" ${S.finishedOpen?"open":""}><summary>Finished (${done.length})</summary>${done.map(card).join("")}<button class="btn small ghost" id="btn-clear-finished">Clear finished</button></details>`:""));
  const co=$("contracts").querySelector("details.c-opts"); if(co) co.ontoggle=()=>{ S.cOptsOpen=co.open; };
  for(const cb of $("contracts").querySelectorAll("[data-copt]")) cb.onchange=()=>{ cOpt(cb.dataset.copt,cb.checked);
    toast({open:"Open Contracts on accept",toroute:"Open Route when stops are added",autoclose:"Auto close-out",hudobj:"Objectives on the map"}[cb.dataset.copt]+(cb.checked?": on":": off")); if(cb.checked&&cb.dataset.copt==="autoclose") watchContractsNav(S.live); if(cb.dataset.copt==="hudobj") renderHud(); };
  on("btn-clear-all-fin",async()=>{ for(const c of cs.filter(delivered)) await api().close_out_contract(c.id); await api().clear_finished_contracts(); await poll(); renderContracts(true); toast("Finished contracts cleared"); });
  const fin=$("contracts").querySelector("details.finished"); if(fin) fin.ontoggle=()=>{ S.finishedOpen=fin.open; };
  $("contracts").querySelectorAll("details.cwiki").forEach(d=>d.ontoggle=()=>{ d.open?S.cwOpen.add(d.dataset.cw):S.cwOpen.delete(d.dataset.cw); });
  active.filter(c=>!S.cw[c.id]).forEach(c=>cwFetch(c.id));      // once per contract; cached on disk too
  on("btn-clear-finished",async()=>{ await api().clear_finished_contracts(); await poll(); });
  $("contracts").onchange=async e=>{ if(e.target.dataset?.act!=="turnin") return; const cardEl=e.target.closest(".contract"); const v=e.target.value; if(!v) return;
    const r=await api().set_turn_in(cardEl.dataset.id,v); await poll(); renderContracts(true); toast(r.ok?`Handing in at ${v}`:r.error); };
  $("contracts").onclick=async e=>{
    const w=e.target.closest(".where"); if(w){ const c=cs.find(x=>x.id===w.dataset.cid), o=c.objectives.find(o=>o.id===w.dataset.oid);
      if(o.location){ select({kind:"loc",name:o.location}); focusLoc(o.location,true); } else if(o.marker){ if(o.marker.system!==S.system) setSystem(o.marker.system,false);
        if(!o.marker.body) flyTo({kind:"point",pos:o.marker.pos},60000); else flyTo({kind:"local",body:o.marker.body,pos:o.marker.pos},Math.max(15000,S.bodyMap[o.marker.body].radius*0.06),TOPDOWN); } return; }
    const cu=e.target.closest("[data-url]"); if(cu){ openUrl(cu.dataset.url); return; }
    const pv=e.target.closest("[data-cprov]"); if(pv) return cpvOpen(pv.dataset.cprov,pv);
    const cr=e.target.closest("[data-cwretry]"); if(cr){ cwFetch(cr.dataset.cwretry); return; }
    const tn=e.target.closest(".trackno"); if(tn){ const n=tn.querySelector("b").textContent; try{ await navigator.clipboard.writeText(n); toast(`Copied ${n}`); }catch{ toast(n); } return; }
    const op=e.target.closest("[data-open]"); if(op){ select({kind:"loc",name:op.dataset.open}); focusLoc(op.dataset.open,true); return; }
    const act=e.target.dataset?.act, cardEl=e.target.closest(".contract"); if(!act||!cardEl) return; const c=cs.find(x=>x.id===cardEl.dataset.id);
    if(act==="turnin") return;   // handled on change
    if(act==="setsrc"){ const inp=cardEl.querySelector(`input[data-pick="${CSS.escape(e.target.dataset.oid)}"]`); const v=(inp?.value||"").trim();
      if(!S.locMap[v]||S.locMap[v].unplaced) return toast("Pick a place from the suggestions"); const r=await api().set_item_source(c.id,e.target.dataset.oid,v); await poll(); renderContracts(true); toast(r.ok?`Get it at ${v}`:r.error); return; }
    if(act==="clearsrc"){ const r=await api().set_item_source(c.id,e.target.dataset.oid,null); await poll(); renderContracts(true); if(!r.ok) toast(r.error); return; }
    if(act==="dismiss"){ await api().dismiss_contract(c.id); await poll(); }
    if(act==="closeout"){ await api().close_out_contract(c.id); await poll(); }
    if(act==="outdeliv"||act==="outundo"){ const r=await api().contract_out_for_delivery(c.id,act==="outdeliv"); if(!r.ok) return toast(r.error); await poll(); renderContracts(true);
      return toast(act==="outdeliv"?"Out for delivery":"Back to Collected"); }
    if(act==="collectall"){ const r=await api().mark_collected(c.id,null); if(!r.ok) return toast(r.error); await poll(); renderContracts(true);
      return toast(r.sending?"Marked picked up. Sending /showlocation to Star Citizen":`Marked picked up. ${r.note||""}`); }
    if(act==="collect"){ const r=await api().mark_collected(c.id,e.target.dataset.oid); if(!r.ok) return toast(r.error); await poll(); renderContracts(true);
      toast(r.sending?"Marked collected. Sending /showlocation to Star Citizen":`Marked collected. ${r.note||""}`); }
    // The reply carries how many stops it added ("added"), not their names: r.names threw here, so the toast never
    // showed and nothing moved. Now the map also swings to the route so you can see the way to the new stops.
    if(act==="onyx"){ const f=onyxOf(c); return openOnyx(f===true?null:f); }
    if(act==="route"){ const r=await api().add_contract_stops(c.id,null); await poll(); renderContracts(true); if(!r.ok) return toast(r.error);
      toast(r.added?`Added ${r.added} stop${r.added>1?"s":""} to route`:"Already in your route"); fitRoute(false); }
    if(act==="showroute"){ fitRoute(); }
    if(act==="roamset"){ const oid=e.target.dataset.oid, w=cardEl.querySelector(`input[data-roamwhat="${CSS.escape(oid)}"]`), n=cardEl.querySelector(`input[data-roamneed="${CSS.escape(oid)}"]`);
      const what=(w?.value||"").trim(), need=(n?.value||"").trim();
      if(w&&!what) return toast("Which material does the mobiGlas ask for?");
      if(need&&!(+need>0)) return toast("How many? A number, like 4");
      const r=await api().set_mining_objective(c.id,oid,w?what:null,need||null); if(!r.ok) return toast(r.error);
      S.roamEdit?.delete(c.id+"|"+oid); await poll(); renderContracts(true); return; }
    if(act==="roamswap"){ const r=await api().set_mining_objective(c.id,e.target.dataset.oid,e.target.dataset.what,null); if(!r.ok) return toast(r.error); await poll(); renderContracts(true); return; }
    if(act==="roamedit"){ (S.roamEdit||(S.roamEdit=new Set())).add(c.id+"|"+e.target.dataset.oid); renderContracts(true); return; }
    if(act==="roamplus"||act==="roamminus"){ const r=await api().mining_objective_count(c.id,e.target.dataset.oid,act==="roamplus"?1:-1); if(!r.ok) return toast(r.error);
      await poll(); renderContracts(true); const R=r.roam||{}; if(act==="roamplus"&&R.need&&R.have===R.need) toast(`That's all ${R.need} ${R.what||""}. The contract ticks it off once the game counts it`); return; }
    if(act==="roamroute"){ const n=e.target.dataset.place; const r=await api().add_stops([n],true); await poll(); renderContracts(true); toast(r?.added?.length?`Added ${n} to your route`:`${n} is already your last stop`); return; }
    if(act==="roammap"){ const L=(S.roamSpots?.[e.target.dataset.key]?.spots)||[]; return roamMap(L); }
    if(act==="setplace"){ const inp=cardEl.querySelector(`input[data-pick="${CSS.escape(e.target.dataset.oid)}"]`); const v=(inp?.value||"").trim();
      if(!S.locMap[v]) return toast("Pick a place from the suggestions"); const r=await api().set_objective_place(c.id,e.target.dataset.oid,v); await poll(); renderContracts(true); toast(r.ok?`Set to ${v}`:r.error); }
    if(act==="setsug"){ const v=e.target.dataset.place; const r=await api().set_objective_place(c.id,e.target.dataset.oid,v); await poll(); renderContracts(true); toast(r.ok?`Set to ${v}. Contracts like this one will use it too`:r.error); }
    if(act==="here"){ const r=await api().objective_place_here(c.id,e.target.dataset.oid); await poll(); renderContracts(true); toast(r.ok?`Set to ${r.name}`:r.error); }
    if(act==="guide"){ const r=await api().guide_objective(c.id,e.target.dataset.oid); if(!r.ok) return toast(r.error); await poll(); focusLoc(r.name,true); toast(`Guiding you to ${r.name}`); } };
}

// ---- waypoints
function renderCapture(){ const p=S.live?.player, el=$("cap-pos");
  if(!p){ el.innerHTML="Type <b>/showlocation</b> in game chat, then save."; return; }
  const age=p.age<60?`${Math.round(p.age)} s ago`:`${Math.round(p.age/60)} min ago`;
  el.innerHTML = p.body ? `On <b>${esc(p.body)}</b> at ${p.lat.toFixed(3)}°, ${p.lon.toFixed(3)}°, altitude ${fmtDist(p.alt)} <span class="muted">(${age})</span>`
                        : `In space in <b>${esc(p.system)}</b> <span class="muted">(${age})</span>`; }
// Finding one: a search, where it is and the order, once you have a few. The order is remembered.
const wpWhere=L=>L.body||`Space, ${L.system}`;
function wpFind(){ if(!S.wpF){ let s=""; try{ s=localStorage.getItem("q-wp-sort")||""; }catch(_){} S.wpF={q:"",at:"",sort:["name","near"].includes(s)?s:"new"}; } return S.wpF; }
function wpBar(all,o){ const el=$("wp-bar"); if(!el) return; el.hidden=all.length<3; if(el.hidden){ o.q=o.at=""; return; }
  const n=new Map(); for(const L of all) n.set(wpWhere(L),(n.get(wpWhere(L))||0)+1); if(o.at&&!n.has(o.at)) o.at="";
  const key=JSON.stringify([...n].sort()); if(el.dataset.k===key) return; el.dataset.k=key;       // (typing keeps its box)
  el.innerHTML=`<input class="search" data-wpq="1" placeholder="Search my waypoints" aria-label="Search my waypoints" value="${esc(o.q)}" autocomplete="off" spellcheck="false">
    <select class="field" data-wpat="1" aria-label="Where"><option value="">Everywhere (${all.length})</option>${[...n].sort((a,b)=>a[0].localeCompare(b[0])).map(([k,c])=>`<option value="${esc(k)}" ${o.at===k?"selected":""}>${esc(k)} (${c})</option>`).join("")}</select>
    <select class="field" data-wpsort="1" aria-label="Sort" title="Nearest needs your position: type /showlocation in game chat">${[["new","Pinned, then newest"],["name","Name"],["near","Nearest to you"]].map(([v,l])=>`<option value="${v}" ${o.sort===v?"selected":""}>${l}</option>`).join("")}</select>`; }
$("wp-bar").oninput=e=>{ const o=wpFind(), t=e.target; if(t.dataset.wpq) o.q=t.value; if(t.dataset.wpat) o.at=t.value; if(t.dataset.wpsort){ o.sort=t.value; try{ localStorage.setItem("q-wp-sort",t.value); }catch(_){} } renderWaypoints(true); };
function renderWaypoints(force){
  const t=now(), all=S.locs.filter(L=>L.source==="user"), o=wpFind(); $("c-wp").textContent=all.length; wpBar(all,o);
  const words=o.q.toLowerCase().split(/\s+/).filter(Boolean), far=new Map(), at=L=>{ if(!far.has(L)) far.set(L,distFromYou(globalPos(L,t),L.system)??Infinity); return far.get(L); };
  const wps=all.filter(L=>(!o.at||wpWhere(L)===o.at)&&words.every(w=>`${L.name} ${wpWhere(L)} ${L.system} ${L.notes||""}`.toLowerCase().includes(w)))
    .sort(o.sort==="name"?(a,b)=>a.name.localeCompare(b.name):o.sort==="near"?(a,b)=>at(a)===at(b)?a.name.localeCompare(b.name):at(a)-at(b):(a,b)=>(b.pinned-a.pinned)||(b.created-a.created));
  const key=JSON.stringify([wps.map(w=>[w.name,w.pinned,w.body,w.icon]),S.live?.guide?.name,S.editing,Math.round((S.live?.player?.t||0))]);
  if(!force && key===S.wpKey) return; S.wpKey=key;
  const guide=S.live?.guide?.name;
  $("wp-list").innerHTML = wps.length ? wps.map(L=>{ const from=distFromYou(globalPos(L,t),L.system);
    const where=L.body?`${L.body}${L.system!==S.system?" · "+L.system:""}`:`Space, ${L.system}`;
    const nameHtml = S.editing===L.name ? `<input class="field rename" value="${esc(L.name)}" data-old="${esc(L.name)}">` : `<div class="n" title="${esc(L.name)}">${esc(L.name)}</div>`;
    return `<div class="wp" data-name="${esc(L.name)}"><button class="star ${L.pinned?"on":""}" title="${L.pinned?"Unpin from map":"Pin on map"}" aria-label="Pin">${L.pinned?"★":"☆"}</button>
      <button class="wp-ic" data-a="icon" title="Change its icon" aria-label="Change its icon">${iconImg(L.icon||"game:nav_destination","#9dff7a","")}</button>
      <div style="min-width:0">${nameHtml}<div class="m">${esc(where)}${from!=null?` · ${fmtDist(from)} away`:""}${L.notes?` · ${esc(L.notes)}`:""}</div></div>
      <div class="acts">${guide===L.name?`<button class="btn small" data-a="unguide">Stop</button>`:`<button class="btn small go" data-a="guide">Guide</button>`}
        <button class="iconbtn" data-a="route" title="Add to route">+</button><button class="iconbtn" data-a="share" title="Share with friends" style="color:var(--ink-2)">⇪</button><button class="iconbtn" data-a="rename" title="Rename" style="color:var(--ink-2)">✎</button></div></div>`; }).join("")
    : all.length?`<div class="empty">None of your waypoints match that.</div>`:`<div class="empty"><strong>No waypoints yet</strong>Found something worth coming back to? Type /showlocation in game chat and save it here. The app can then guide you back to it.</div>`;
  const inp=$("wp-list").querySelector("input.rename"); if(inp){ inp.focus(); inp.select();
    const done=async commit=>{ const old=inp.dataset.old; S.editing=null; if(commit&&inp.value.trim()&&inp.value.trim()!==old){ const r=await api().rename_location(old,inp.value); if(!r.ok) toast(r.error); await poll(); } renderWaypoints(true); };
    inp.onkeydown=e=>{ if(e.key==="Enter") done(true); if(e.key==="Escape") done(false); }; inp.onblur=()=>done(true); }
}
$("wp-list").onclick=async e=>{ const row=e.target.closest(".wp"); if(!row) return; const n=row.dataset.name, L=S.locMap[n];
  if(e.target.classList.contains("star")){ await api().set_pinned(n,!L.pinned); await poll(); return; }
  if(e.target.classList.contains("n")){ select({kind:"loc",name:n}); focusLoc(n,true); return; }
  const a=e.target.closest("[data-a]")?.dataset.a; if(!a) return;
  if(a==="guide"){ await api().set_guide(n); await poll(); select({kind:"loc",name:n}); setFollow(true); followNow(); toast(`Guiding you to ${n}`); }
  if(a==="unguide"){ await api().set_guide(null); await poll(); }
  if(a==="route") addStops([n]);
  if(a==="rename"){ S.editing=n; renderWaypoints(true); }
  if(a==="share") wpShareFriends(e.target,n);
  if(a==="icon") wpChangeIcon(n); };
async function wpChangeIcon(n){ const L=S.locMap[n]; if(!L) return; const id=await pickIcon(L.icon||""); if(id===null) return;
  await api().update_location(n,null,null,id); L.icon=id; await poll(); renderWaypoints(true); toast(id?"Icon changed":"Back to the standard pin"); }
// Right-click a waypoint: a small menu with Delete (asks once), Rename and Add to route
function wpMenu(e,n){ e.preventDefault(); document.querySelector(".wp-ctx")?.remove();
  const m=document.createElement("div"); m.className="wp-ctx"; m.setAttribute("role","menu");
  m.innerHTML=`<div class="h">${esc(n)}</div><button data-m="route">Add to route</button><button data-m="share">Share with friends</button><button data-m="rename">Rename</button><button data-m="icon">Change icon</button><button data-m="delete" class="danger">Delete waypoint</button>`;
  document.body.appendChild(m); const r=m.getBoundingClientRect();
  m.style.left=Math.min(e.clientX,innerWidth-r.width-6)+"px"; m.style.top=Math.min(e.clientY,innerHeight-r.height-6)+"px";
  const close=()=>{ m.remove(); removeEventListener("mousedown",away,true); removeEventListener("keydown",esc_,true); };
  const away=ev=>{ if(!m.contains(ev.target)) close(); }, esc_=ev=>{ if(ev.key==="Escape") close(); };
  setTimeout(()=>{ addEventListener("mousedown",away,true); addEventListener("keydown",esc_,true); },0);
  m.onclick=async ev=>{ const b=ev.target.closest("button"); if(!b) return; const k=b.dataset.m;
    if(k==="route"){ close(); addStops([n]); }
    if(k==="rename"){ close(); S.editing=n; renderWaypoints(true); }
    if(k==="icon"){ close(); wpChangeIcon(n); }
    if(k==="share"){ close(); const row=document.querySelector(`.wp[data-name="${CSS.escape(n)}"]`); wpShareFriends(row||document.body,n); }
    if(k==="delete"){ close(); if(!await qConfirm({title:`Delete ${n}?`,text:"The waypoint comes off your map. This can't be undone.",ok:"Delete",danger:true})) return;
      const r=await api().delete_location(n); if(r&&r.ok===false) return toast(r.error||"Couldn't delete it");
      if(S.selected?.kind==="loc"&&S.selected.name===n) select(null); await poll(); renderWaypoints(true); toast(`Deleted ${n}`); } }; }
$("wp-list").addEventListener("contextmenu",e=>{ const row=e.target.closest(".wp"); if(!row||e.target.closest("input")) return; wpMenu(e,row.dataset.name); });
// the icon a new waypoint gets: the standard pin until you pick another (it stays picked for the next one)
// (the pin is in index.html too, so the button is never empty; an icon that can't be drawn leaves the pin)
const wpIconBtn=()=>{ const b=$("wp-icon"), h=iconImg(S.wpIcon||"game:nav_destination","#9dff7a","")||iconImg("game:nav_destination","#9dff7a",""); if(b&&h) b.innerHTML=h; };
if($("wp-icon")){ $("wp-icon").onclick=async()=>{ const id=await pickIcon(S.wpIcon||""); if(id===null) return; S.wpIcon=id; wpIconBtn(); }; }
$("btn-wp-save").onclick=async()=>{ const r=await api().save_waypoint($("wp-name").value,$("wp-notes").value,true,"unknown",S.wpIcon||"");
  if(!r.ok) return toast(r.error); toast(`Saved ${r.name}${r.body?" on "+r.body:""}`); $("wp-name").value=""; $("wp-notes").value=""; await poll(); renderWaypoints(true); };
$("wp-name").onkeydown=e=>{ if(e.key==="Enter") $("btn-wp-save").click(); };

// ---- place type chips (under the route search, while searching or browsing)
function buildFilters(){ const types=["city","station","outpost","cave","wreck","jump","field","comm","poi","om"];
  $("filters").innerHTML=`<button class="fchip" data-t="" aria-pressed="true">All</button>`+types.map(t=>`<button class="fchip" data-t="${t}" aria-pressed="false"><span class="ty ${t}"></span>${TYPES[t].label}</button>`).join("");
  $("filters").onclick=e=>{ const b=e.target.closest(".fchip"); if(!b) return; RS.type=b.dataset.t||null; RS.on=0;
    for(const x of $("filters").children) x.setAttribute("aria-pressed",String(x===b)); rsRender(); }; }
// Kept under their old names: they're called when the route, the system or the selection changes.
function renderResults(){ rsRender(); }
function highlightResult(){ for(const li of $("rs-list").children) li.classList?.toggle("sel",!!li.dataset?.name&&li.dataset.name===S.selected?.name); }

// ---- status & toast
// The system you're in, with where Quantum got it from. Click to correct it: the log says nothing
// when you go through a wormhole, so it can keep naming the system you left.
function sysPick(p){ const src={log:p.sys_from?`Game.log: ${p.sys_from}`:"Game.log",you:"set by you",wormhole:`went through ${p.sys_from}`,planet:"from the planet you're near"}[p.sys_how]||"Game.log";
  return `<select class="sys-pick" title="System from ${esc(src)}. Wrong? Pick the right one">${(S.systems||["Stanton","Pyro","Nyx"]).map(s=>`<option ${s===p.system?"selected":""}>${esc(s)}</option>`).join("")}</select>`; }
// ---- Play time: how long this game session has been running and tracked by Quantum
const fmtSpan=s=>{ s=Math.max(0,Math.floor(s)); const h=Math.floor(s/3600), m=Math.floor(s%3600/60), x=s%60;
  return h?`${h}h ${String(m).padStart(2,"0")}m`:`${m}m ${String(x).padStart(2,"0")}s`; };
function renderPlayTime(){ const pl=S.live?.play||{}, row=$("play-row"); if(!row) return;
  if(!pl.since||S.live.game_off){ row.style.display="none"; return; }
  const now=S.live.now+((performance.now()-(S.liveAt||performance.now()))/1000);
  // Just this session. (A grey "… today" used to follow it: today's total only changes when the app is asked, while
  // this one ticks every second, so it kept flipping on and off.)
  row.style.display="";
  const txt=`Playing <b>${fmtSpan(now-pl.since)}</b>`; if($("play-text").innerHTML!==txt) $("play-text").innerHTML=txt; }
setInterval(()=>{ if(S.live) renderPlayTime(); },1000);
// ---- Ship contacts ("pirate detector"): ships Game.log says streamed in near you while you're out in the open.
// The log gives only the model, never the pilot or where it is, so it's a heads-up: a fighter turning up next
// to you away from any station is worth a look. Red for fighters and interdictors in the last 3 minutes.
const CT_WORD={interdict:"interdiction ship",combat:"combat ship",ship:"ship"};
function contactsNear(){ return (S.live?.contacts||[]).filter(c=>c.level!=="seen"); }
function contactsHtml(L){ return L.slice(0,4).map(c=>`<span style="color:${c.level==="high"?"#ff6b6b":"#ffd38a"}" title="Streamed into your area ${c.age} s ago. Game.log only names the ship, not its pilot or position">${c.level==="high"?"⚠ ":""}${esc(c.name)} nearby <span class="muted">(${esc(CT_WORD[c.threat])}, ${c.age<60?c.age+" s":Math.round(c.age/60)+" min"} ago)</span></span>`).join("<br>"); }
function contactsAlert(){ const L=(S.live?.contacts||[]).filter(c=>c.level==="high"); S.ctSeen=S.ctSeen||new Set();
  for(const c of L){ if(S.ctSeen.has(c.id)) continue; S.ctSeen.add(c.id);
    toast(`⚠ Possible threat: ${/^[AEIOU]/i.test(c.name)?"an":"a"} ${c.name} just showed up near you`); } }
// What killed you, as the log has it: "Killed by PlayerName", or "The game destroyed your 890 Jump due to a
// Boundary Violation" when no player was credited. Nothing when the log doesn't say.
function deathCause(c){ if(!c) return "";
  const by=c.by&&!/^(none|null|unknown|nobody)$/i.test(String(c.by).trim())?c.by:null;   // 'None': no one was credited
  if(by!==c.by) c={...c,by:null};
  const t=c.by?`Killed by <b>${esc(c.by)}</b>`
    :c.how==="ship destroyed"?`The game destroyed your ${esc(c.ship||"ship")}${c.reason?` due to a ${esc(c.reason.replace(/([a-z])([A-Z])/g,"$1 $2"))}`:""}`:"";
  return t?`<div style="font-size:12.5px;margin-top:3px;color:${c.by?"#ff8a8a":"var(--ink-2)"}">${t}</div>`:""; }
// Died, then the game's telemetry says you've spawned again (or sends you alive since): you've respawned, even
// before Game.log gets round to saying so
function aliveAgain(tv){ const t=S.live?.telemetry; if(!t||!tv.at) return false;
  if((t.events||[]).some(e=>(e.type==="spawn"||e.type==="respawn")&&e.at>tv.at)) return true;
  const h=t.actor?.health; return !!(h&&h.cur>0&&t.age!=null&&t.age<5&&(S.live.now-tv.at)>20&&t.actor?.locomotion); }
function renderStatus(){ contactsAlert(); const p=S.live.player, pd=$("pos-dot"), pt=$("pos-text"), tv0=S.live.travel||{};
  const tv=tv0.state==="dead"&&aliveAgain(tv0)?{...tv0,state:"respawned",place:null}:tv0;
  if(!pt.dataset.sysBound){ pt.dataset.sysBound=1; pt.addEventListener("change",async e=>{ if(!e.target.classList.contains("sys-pick")) return;
    const v=e.target.value, r=await api().set_my_system(v); if(!r.ok) return toast(r.error); await poll(); toast(`Got it: you're in ${v}`); }); }
  if(pt.querySelector("select.sys-pick:focus")) return;     // don't redraw under an open picker
  const ago=x=>{ const a=Math.max(0,S.live.now-x); return a<60?`${Math.round(a)} s ago`:a<3600?`${Math.round(a/60)} min ago`:`${(a/3600).toFixed(1)} h ago`; };
  renderPlayTime();
  if(S.live.game_off){ pd.className="dot"; pt.innerHTML=`<b>Star Citizen isn't running</b>`; }
  else if(tv.state==="dead"){ pd.className="dot warn"; pt.innerHTML=`<b>You died</b>${tv.near?` near ${esc(tv.near)}`:""} <span class="muted">(${ago(tv.at)})</span>`
    +deathCause(tv.cause)
    +(tv.threats?.length?`<div class="muted" style="font-size:12px;margin-top:2px">Ships that showed up near you just before: ${tv.threats.map(c=>`<span style="color:${c.threat==="ship"?"#ffd38a":"#ff6b6b"}">${esc(c.name)}</span> (${c.age<60?c.age+" s":Math.round(c.age/60)+" min"} before)`).join(", ")}</div>`:""); }
  else if(tv.state==="respawned"){ pd.className="dot on"; pt.innerHTML=`<b>Respawned</b>${tv.place?` at ${esc(tv.place)}`:""} <span class="muted">(${ago(tv.at)})</span>`; }
  else if(tv.state==="jumping"){ pd.className="dot on"; pt.innerHTML=`<b>Quantum jump</b>${tv.from?` from ${esc(tv.from)}`:""}${tv.to?` to <b>${esc(tv.to)}</b>`:""} <span class="muted">(${ago(tv.at)})</span>`; }
  else if(tv.state==="arrived" && (!p || p.approx || (p.t||0) < tv.at)){ pd.className="dot on";
    pt.innerHTML=tv.place?`Arrived near <b>${esc(tv.place)}</b> <span class="muted">(jump, ${ago(tv.at)})</span>`:tv.body?`Arrived at <b>${esc(tv.body)}</b> <span class="muted">(jump, ${ago(tv.at)})</span>`:`Arrived at an unknown spot <span class="muted">(${ago(tv.at)}). A /showlocation here teaches it to Quantum</span>`; }
  else if(tv.state==="flying" && (!p || (p.t||0) < tv.at)){ pd.className="dot on"; pt.innerHTML=`<b>In flight</b>${tv.left?`, left ${esc(tv.left)}`:""} <span class="muted">(${ago(tv.at)})</span>`; }
  else if(p&&p.approx){ pd.className="dot on"; const how={left:"took off",log:"from the game log",landed:"from the game log",jump:"quantum arrival"}[p.approx_how]||"from the game log";
    pt.innerHTML=`${p.approx_how==="left"||p.approx_how==="log"||p.approx_how==="jump"?"Near":"At"} <b>${esc(p.approx)}</b> <span class="muted">(${how}, ${ago(S.live.now-p.age)})</span>`; }
  else
  if(!p){ pd.className="dot"; pt.innerHTML="Type <b>/showlocation</b> in game chat to share your position"; }
  else { const age=p.age<60?`${Math.round(p.age)} s ago`:`${Math.round(p.age/60)} min ago`; pd.className="dot"+(p.age<120?" on":"");
    pt.innerHTML=p.body?`At <b>${esc(p.body)}</b> <span class="muted">(/showlocation, ${age})</span>`:`<b>In space</b>, ${sysPick(p)} <span class="muted">(${age})</span>`; }
  // What you're up to, from lines that name you: traffic control you hailed, vehicle deliveries, shops,
  // your own ship or vehicle, and the armistice zone.
  const bits=[];
  // The log only says what you last did, not where you are now, so word it as a report.
  if(tv.activity) bits.push(`Last report: ${esc(tv.activity.text.charAt(0).toLowerCase()+tv.activity.text.slice(1))} <span class="muted">(${ago(tv.activity.at)})</span>`);
  const tlx=typeof tlStatusExtra==="function"?tlStatusExtra():"";      // the game's own data, when telemetry is on
  if(tlx) bits.push(tlx); else if(tv.vehicle) bits.push(`Ship: <b>${esc(tv.vehicle.name)}</b>`);
  if(tv.armistice===false) bits.push(`<span style="color:#ffb454">Outside the armistice zone</span>`);
  const ct=contactsNear(); if(ct.length) bits.push(contactsHtml(ct));
  const dth=typeof deathStatusHtml==="function"?deathStatusHtml():""; if(dth) bits.push(dth);
  const pir=typeof pirStatusHtml==="function"?(()=>{ try{ return pirStatusHtml(); }catch(_){ return ""; } })():""; if(pir) bits.push(pir);
  if(bits.length) pt.innerHTML+=`<div class="muted" style="font-size:12px;margin-top:2px;line-height:1.35">${bits.join("<br>")}</div>`;
  renderAcctStatus();
  const lg=S.live.log; $("log-dot").className="dot"+(lg.status==="watching"?" on":lg.status==="idle"?"":" warn");
  // Only worth a line when something's wrong: tracking contracts is the normal state.
  $("log-row").style.display=lg.status==="watching"||lg.status==="idle"?"none":"";
  $("log-text").innerHTML=lg.status==="error"?"Can't read Game.log right now":"Contract tracking off: Game.log not found";
  renderLauncherBtn();                                               // hidden while the game runs
  const al=S.live.autoloc||{}; const parts=[]; if(al.hotkey) parts.push(`<b>${esc(al.hotkey)}</b> shows / hides`); if(al.loc_hotkey) parts.push(`<b>${esc(al.loc_hotkey)}</b> /showlocation`); 
  $("key-dot").className="dot"+(al.available&&parts.length?" on":""); $("key-text").innerHTML=al.available===false?"Hotkey: Windows only":parts.length?parts.join(" · "):"Hotkey off";

  // A body's day length worked out from your readings (Fuego): say so once, and fetch the map's bodies again
  const dm=S.live.day_measured; if(S.dayMeasSeen===undefined) S.dayMeasSeen=dm?.at??null;
  else if(dm&&dm.at!==S.dayMeasSeen){ S.dayMeasSeen=dm.at; toast(dm.still?`${dm.body} doesn't turn: your two readings ten minutes apart put you in the same spot. ${dm.body} can be lined up now: open a place on it and press "I'm here: calibrate"`
    :`${dm.body}'s day length worked out from your readings: ${dm.hours.toFixed(2)} hours. ${dm.body} can be lined up now: open a place on it and press "I'm here: calibrate"`,9000); if(typeof loadStatic==="function") loadStatic(); }
  const cal=S.live.calibration; if(cal&&cal.at!==S.calSeen){ if(S.calSeen!==undefined&&Math.abs(cal.correction)>0.05) toast(`Lined up ${cal.body} using your reading at ${cal.place} (${cal.correction>0?"+":""}${cal.correction.toFixed(1)}°)`); S.calSeen=cal.at; } }
// A line under your position when something's stopping you: suspended or banned by the moderation team, UEX
// suspending your datarunner access, or the Quantum server down for over a minute (a blip doesn't count).
function renderAcctStatus(){ const box=$("acct-rows"); if(!box) return;
  const lines=[], b=S.live.acct_block, sv=S.live.server, pr=S.drProf, now=S.live.now||Date.now()/1000;
  const when=t=>new Date(t*1000).toLocaleString([], {month:"short",day:"numeric",hour:"numeric",minute:"2-digit"});
  const amber="#ffb454", red="#ff6b6b";
  if(b) lines.push(b.until?[amber,`<b style="color:${amber}">Account suspended</b> until ${esc(when(b.until))}`,b.reason]
    :[red,`<b style="color:${red}">Account banned</b> <span class="muted">until the moderation team lifts it</span>`,b.reason]);
  if(pr?.banned||pr?.uex_banned) lines.push([amber,`<b style="color:${amber}">Datarunner access suspended</b>${pr.ban_until?` until ${esc(when(pr.ban_until))}`:""}`,
    pr.ban_reason||(pr.uex_banned?"Suspended by UEX":"")]);
  if(sv&&!sv.ok&&sv.down_since&&now-sv.down_since>=60&&sv.error!=="off"){ const m=Math.round((now-sv.down_since)/60);
    lines.push([red,`<b style="color:${red}">Server is offline</b> <span class="muted">(${m<60?m+" min":(m/60).toFixed(1)+" h"}, reconnecting by itself)</span>`,""]); }
  const html=lines.map(([c,h,why])=>`<div class="row" style="align-items:flex-start"><span class="dot" style="background:${c};margin-top:5px"></span><span>${h}${why?`<div class="muted" style="font-size:12px;margin-top:1px" title="${esc(why)}">Reason: ${esc(why.length>80?why.slice(0,78)+"…":why)}</div>`:""}</span></div>`).join("");
  if(box.dataset.h!==html){ box.dataset.h=html; box.innerHTML=html; } }
// go: where a click on it takes you
let toastT; function toast(msg,ms,go){ const t=$("toast"); t.textContent=msg; t.classList.add("show");
  t.classList.toggle("go",!!go); t.onclick=go?()=>{ clearTimeout(toastT); t.classList.remove("show","go"); go(); }:null;
  clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove("show","go"),ms||2600); }
// A longer note that stays up long enough to read (price alerts)
const toastGo=(msg,go)=>toast(msg,12000,go);          // one you can click, up long enough to get to it
const toastLong=msg=>toast(msg,Math.min(12000,2600+String(msg||"").length*45));
// A question in Quantum's own style, in place of the browser's confirm() (which showed "127.0.0.1:42001 says").
// qConfirm({title, text, ok, danger}) -> Promise<true | false>. Enter confirms, Escape or a click outside cancels.
function qConfirm({title,text="",ok="OK",cancel="Cancel",danger=false}={}){ return new Promise(res=>{
  document.getElementById("qc-modal")?._done?.(false);
  const d=Object.assign(document.createElement("div"),{className:"qc-modal",id:"qc-modal"}), back=document.activeElement;
  d.innerHTML=`<div class="qc-box ${danger?"danger":""}" role="alertdialog" aria-modal="true" aria-labelledby="qc-t" aria-describedby="qc-x">
    <div class="qc-ic">${danger?`<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>`:`<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16.5v.5"/></svg>`}</div>
    <div class="qc-bd"><b id="qc-t">${esc(title||"Are you sure?")}</b>${text?`<div id="qc-x">${esc(text)}</div>`:""}
      <div class="qc-acts"><button class="btn ghost" data-qc="0">${esc(cancel)}</button><button class="btn ${danger?"danger":"primary"}" data-qc="1">${esc(ok)}</button></div></div></div>`;
  const done=v=>{ if(!d.isConnected) return; d.remove(); document.removeEventListener("keydown",key,true); try{ back?.focus?.(); }catch(_){} res(v); };
  const key=e=>{ if(e.key==="Escape"){ e.preventDefault(); e.stopPropagation(); done(false); } else if(e.key==="Enter"){ e.preventDefault(); e.stopPropagation(); done(true); } };
  d._done=done;
  d.addEventListener("click",e=>{ const b=e.target.closest("[data-qc]"); if(b) return done(b.dataset.qc==="1"); if(e.target===d) done(false); });
  document.addEventListener("keydown",key,true); document.body.appendChild(d);
  requestAnimationFrame(()=>d.classList.add("show")); d.querySelector(`[data-qc="${danger?0:1}"]`).focus(); }); }
