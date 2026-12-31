// Quantum UI: Friends and messages, and the player Market.
// One of several classic scripts sharing one global scope; index.html loads them in order.
"use strict";
// =================================================================== social: friends and messages
// The list lives in the sidebar (Friends tab), the conversation in the map area. Python checks in with the
// Quantum server in the background (every 4 s while this is open, 20 s otherwise); this reads what it has.
S.so={st:null,signed:null,open:null,conv:null,q:"",results:null,draft:{},ask:null,blocked:null,showBlocked:false,my:"online",err:null};
const SO_PRES={online:"Online",away:"Away",invisible:"Appear offline"};
function soAgo(t){ const d=Math.max(0,Date.now()/1000-t); return d<90?"just now":d<3600?`${Math.round(d/60)} min ago`:d<86400?`${Math.round(d/3600)} h ago`:`${Math.round(d/86400)} d ago`; }
function soInit(n){ return ((n||"?").match(/[A-Za-z0-9]+/g)||["?"]).slice(0,2).map(w=>w[0]).join("").toUpperCase(); }
function soAv(p,lg){ return `<span class="so-av${lg?" lg":""}">${esc(soInit(p?.name))}${p?.avatar?`<img src="${esc(p.avatar)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">`:""}</span>`; }
function soDotCls(f){ return f.playing?"playing":f.online?(f.status==="away"?"away":"online"):""; }
function soAvDot(f,lg){ return `<span class="so-wrap">${soAv(f,lg)}<i class="so-dot ${soDotCls(f)}"></i></span>`; }
function soPresence(f){ return f.playing?"In Star Citizen":f.online?(f.status==="away"?"Away":"Online"):f.seen?`Last seen ${soAgo(f.seen)}`:"Offline"; }
function soBadge(b){ const n=b?(b.unread||0)+(b.requests||0):0;
  const r=$("rail-so-n"); if(r){ r.textContent=n>99?"99+":n; r.hidden=!n; }
  const c=$("c-friends"); if(c){ c.textContent=b?b.online:0; c.hidden=!b||!b.online; c.title="Friends online"; }
}
// Every second (a local call: only a changed state comes over). New messages, invites and requests reach the app
// within a second or two of being sent (the server's instant updates), so they show here right after.
let soTicking=false, soConvAt=0;
async function soTick(){ if(soTicking) return; soTicking=true; const focus=S.tab==="friends"; let r;
  try{ r=await api().social_get(focus,S.so.ver??null,document.hasFocus()?(focus&&S.so.open)||true:false); }catch(_){ soTicking=false; return; }
  soTicking=false;
  const changed=!r?.same; if(changed){ if(r?.ver!=null) S.so.ver=r.ver; S.so.live=!!r?.live; soApply(r); }
  // your squad changed (someone joined or left, an invite, a new lead): the server says so at once, reload it now
  if(changed&&r?.sq_ver!=null&&r.sq_ver!==S.so.sqv){ const first=S.so.sqv==null; S.so.sqv=r.sq_ver;
    if(!first&&typeof ogxSqLoad==="function") ogxSqLoad(0).then(()=>{ try{ if(S.tab==="friends"){ renderSocialLists(); if(S.so.sqPage) soSquadRender(); }
      if(typeof sqwRender==="function") sqwRender(); if(S.tab==="orgs"&&typeof ogRender==="function"&&!document.activeElement?.closest?.("#og-panel input,#og-panel textarea")) ogRender(); }catch(_){} }); }
  // an open chat: reloaded when something new came in, and every 4 s anyway (read receipts)
  if(focus&&S.so.open&&(changed||Date.now()-soConvAt>4000)){ soConvAt=Date.now(); soLoadConv(false); } }
function soApply(r){ if(!r) return; const was=JSON.stringify([S.so.signed,S.so.st]);
  S.so.signed=!!r.signed_in; S.so.st=r.signed_in?(r.state||S.so.st):null; S.so.err=r.error||null; if(r.my_status) S.so.my=r.my_status;
  if(typeof syncRailMe==="function") syncRailMe();
  const st=S.so.st; soBadge(st?.status==="ok"?{unread:st.unread||0,requests:(st.incoming||[]).length,online:(st.friends||[]).filter(f=>f.online).length}:null);
  if(typeof pmTodo==="function") pmTodo(st?.status==="ok"?(st.market_todo||0):0);
  if(typeof ogTodo==="function") ogTodo(st?.status==="ok"?(st.org_todo||0)+(st.fleet_todo||0)+(st.squad_todo||0):0);
  if(typeof maSync==="function") maSync(st);
  soListingNotes((r.notes||[]).filter(n=>n.malert||n.wish));
  // your own listings running out: after anything else that came with it, since a new note takes the last one's place
  const ends=(r.notes||[]).filter(n=>n.expiring); if(ends.length) setTimeout(()=>soExpiryNote(ends),ends.length<r.notes.length?12500:0);
  const inv=(r.notes||[]).filter(n=>n.inv); if(inv.length) setTimeout(()=>soInvNote(inv),inv.length<r.notes.length?6000:0);
  for(const n of r.notes||[]){ if(n.malert||n.wish||n.expiring||n.inv) continue;
    if(n.request) soNotify("req",n);
    else if(!(S.tab==="friends"&&S.so.open===n.from)&&!soMuted(n.from)){ if(n.summary) toast(n.summary,6000); else soNotify("msg",n); } }
  if(S.tab==="friends"&&JSON.stringify([S.so.signed,S.so.st])!==was){ renderSocialLists(); if(!S.so.open||!S.so.conv) renderSocialPanel(); else soHead(); } }
// Players listing something you have an alert for, or that's on your wish list. A click opens the listing. Several at once
// make one note (each new note takes the last one's place), and a click opens the page that lists them.
function soListingNotes(L){ if(!L.length) return; const m=L.filter(n=>n.malert), w=L.filter(n=>n.wish);
  if(w.length&&typeof wlLoad==="function") wlLoad(); if(m.length&&typeof maChanged==="function") maChanged();
  if(L.length>1) return toastGo(`${L.length} new listings match ${!w.length?"your price alerts":!m.length?"your wish list":"your price alerts and wish list"}. Click to see them`,
    ()=>document.querySelector(`.tab[data-tab="${m.length?"alerts":"wishlist"}"]`)?.click());
  const n=L[0]; toastGo(`${n.wish?"On your wish list. A":"Market alert. A"} player is selling ${n.title}${n.price?` for ${money(n.price)}`:""}. Click to open it`,
    ()=>n.wish?wlOpenListing(n.listing):maOpenListing(n.listing)); }
// Finished trades put what you bought in your inventory, and took what you sold off it
function soInvNote(L){ const n=L[0], q=n.n>1?` (${n.n.toLocaleString()})`:"";
  if(S.tab==="inventory"&&typeof renderInventory==="function") renderInventory();
  toastGo(L.length>1?`Your inventory is up to date with your ${L.length} finished trades. Click to see it`:n.sold?`You sold ${n.title}${q}, so it came off your inventory. Click to see it`:`${n.title}${q} is in your inventory now. Click to see it`,()=>document.querySelector('.tab[data-tab="inventory"]')?.click()); }
function soExpiryNote(L){ const n=L[0], all=L.reduce((a,x)=>a+(x.n||1),0);
  if(all>1) return toastGo(`${all} of your listings have run out or are about to. Click to renew them`,()=>{ S.pm.filter="listings"; document.querySelector('.tab[data-tab="pm-mine"]')?.click(); });
  toastGo(n.gone?`Your listing ${n.title} has run out. Click to put it back up`:`Your listing ${n.title} ${n.days<1?"runs out today":`runs out in ${plural(n.days,"day")}`}. Click to renew it`,()=>maOpenListing(n.listing)); }
// How long a listing of yours has left, once that's 3 days or less
function pmEnds(l){ if(l.status!=="active"||!l.expires) return ""; const d=(l.expires*1000-Date.now())/86400000; return d>3?"":d<1?"Runs out today":`Runs out in ${plural(Math.floor(d),"day")}`; }
// How many players want what you're listing (the server only gives the number)
const pmWatchTxt=n=>n===1?"1 player is watching for this":`${n} players are watching for this`;
// Opening Social starts with no conversation open: one opens when you click a friend (or Message on someone's
// card, which asks for it: S.so.want). Before, the last one reopened with its message box taking the cursor.
async function openSocial(){ if(S.so.wantSq){ S.so.sqPage=true; S.so.open=null; S.so.conv=null; S.so.ask=null; } else { S.so.sqPage=false;
    if(S.so.want){ S.so.open=S.so.want; S.so.focus=true; } else if(S.so.open){ S.so.open=null; S.so.conv=null; S.so.ask=null; } }
  S.so.wantSq=false; if(typeof ogxSqLoad==="function") ogxSqLoad().then(()=>{ if(S.tab==="friends"){ renderSocialLists(); if(S.so.sqPage) soSquadRender(); } });
  S.so.want=null; renderSocialPane(); renderSocialPanel(); soApply(await api().social_get(true));
  renderSocialPane(); if(S.so.open) soLoadConv(true); }
// Checks for new messages and requests every 4 s, whichever section is open (cheap: Python already has them)
if(!S.soWatch) S.soWatch=setInterval(soTick,1000);
function soFriend(id){ return (S.so.st?.friends||[]).find(f=>f.id===id); }
function soChat(id){ return (S.so.st?.chats||[]).find(f=>f.id===id); }

// ---- sidebar: you, search, requests, friends
function renderSocialPane(){ const P=$("pane-friends"); if(!P) return;
  if(S.so.signed===false){ P.innerHTML=`<div class="note" style="margin-top:4px"><b>Sign in to use friends and messages</b>
      <div class="muted" style="font-size:12.5px;margin:6px 0 10px">Friends and messages go with your Quantum account, so they follow you to any PC.</div>
      <button class="btn primary small" onclick="openProfileView('overview')">Sign in</button></div>`; P.dataset.built=""; return; }
  if(S.so.st?.status==="unavailable"){ P.innerHTML=`<div class="note">The Quantum server doesn't have friends and messages yet.</div>`; P.dataset.built=""; return; }
  if(!P.dataset.built){ P.dataset.built="1";
    // Add friend and New message both open the same search (the people it finds can be added or messaged); the
    // search box is always there too. Adding a friend used to be found only behind New message.
    P.innerHTML=`<div class="so-inbox-h"><h3>Messages</h3>
        <button class="btn small" id="so-addf" title="Find someone by @username or name and send them a friend request">Add friend</button>
        <button class="btn small primary" id="so-new" title="Find someone by @username or name to message">New message</button></div>
      <div class="so-me" id="so-me"></div>
      <input class="search" id="so-q" placeholder="Find people to add or message: @username or name" autocomplete="off" spellcheck="false">
      <div id="so-results"></div><div id="so-lists"></div>`;
    const find=hint=>{ const q=$("so-q"); q.placeholder=hint; q.focus(); q.select(); };
    $("so-new").onclick=()=>find("Who to message: @username or name");
    $("so-addf").onclick=()=>find("Add a friend: their @username or name");
    let t; $("so-q").oninput=e=>{ S.so.q=e.target.value; clearTimeout(t); t=setTimeout(soSearch,350); };
    $("so-q").value=S.so.q||""; }
  renderSocialLists(); renderSocialResults(); }
function renderSocialLists(){ const L=$("so-lists"), M=$("so-me"); if(!L||!M) return; const st=S.so.st;
  if(!st||st.status!=="ok"){ L.innerHTML=`<div class="so-empty">${S.so.err?esc(S.so.err):"Loading…"}</div>`; return; }
  const me=st.me||{};
  // Your picture and name are drawn again with every check (every 4 s when something changed); the status
  // menu is made once and kept, so an open menu isn't closed under you by the next check
  const meHead=`${soAvDot({name:me.name,avatar:(typeof pfPhoto==="function"?pfPhoto():null),online:S.so.my!=="invisible",status:S.so.my})}<span class="nm" title="${esc(me.name||"You")}">${esc(me.name||"You")}${me.username_auto?`<small class="so-tag" title="Your username: people find you by it"><span>Your username</span><a style="cursor:pointer;text-decoration:underline" data-souname="1">Choose</a></small>`:""}</span>`;
  const pres=$("so-pres"), hd=$("so-me-h");
  if(pres&&hd&&M.contains(pres)){ hd.innerHTML=meHead; for(const b of pres.querySelectorAll("[data-sopres]")) b.classList.toggle("on",b.dataset.sopres===(S.so.my||"online")); }
  else M.innerHTML=`<span id="so-me-h" style="display:contents">${meHead}</span>
    <div class="so-pres" id="so-pres" role="radiogroup" aria-label="What your friends see">${Object.entries(SO_PRES).map(([k,v])=>`<button type="button" role="radio" class="${(S.so.my||"online")===k?"on":""}" data-sopres="${k}" aria-checked="${(S.so.my||"online")===k}" title="${k==="invisible"?"Friends see you as offline":v}"><i class="p-${k}"></i>${k==="invisible"?"Offline":v}</button>`).join("")}</div>`;
  // Your username: offered once to people who got one made for them, and any time from "Change"
  const un=$("so-uname"), showUn=me.username_auto&&(S.so.unameEdit||!S.so.unameDismissed);
  if(showUn&&!un) M.insertAdjacentHTML("afterend",`<div class="note" id="so-uname" style="margin:-4px 0 10px;font-size:12.5px">Your username is <b>${esc(me.tag)}</b>. We made it for you. It's your name everywhere in Quantum: how people find you, message you and see you in orgs and the marketplace. You can choose your own once. <b>After that it's permanent.</b>
    <div class="row" style="gap:6px;margin-top:8px"><span class="muted">@</span><input class="field" id="so-uname-in" maxlength="20" value="${esc(me.username||"")}" style="flex:1" autocomplete="off" spellcheck="false"><button class="btn small primary" id="so-uname-save">Save</button><button class="btn small ghost" id="so-uname-x">Keep it</button></div>
    <div class="muted" id="so-uname-err" style="font-size:12px;margin-top:6px">3 to 20 characters: letters, numbers, _ and .</div></div>`);
  else if(!showUn&&un) un.remove();
  if($("so-uname")){ const save=async keep=>{ const v=keep?me.username:$("so-uname-in").value.trim().replace(/^@/,""); const r=await api().social_username(v);
      if(!r.ok){ $("so-uname-err").textContent=r.error; $("so-uname-err").style.color="#ffb3b3"; return; }
      S.so.unameEdit=false; S.so.unameDismissed=true; $("so-uname")?.remove(); toast(keep?"Username kept":`You're @${r.username} now`); soApply(await api().social_refresh()); if(typeof pfRefreshAcct==="function") pfRefreshAcct(); };
    $("so-uname-save").onclick=()=>save(false); $("so-uname-x").onclick=()=>save(true);
    $("so-uname-in").onkeydown=e=>{ if(e.key==="Enter") save(false); }; }
  for(const a of M.querySelectorAll("[data-souname]")) a.onclick=()=>{ S.so.unameEdit=true; S.so.unameDismissed=false; $("so-uname")?.remove(); renderSocialLists(); setTimeout(()=>$("so-uname-in")?.select(),30); };
  if(me.findable===false&&!$("so-hint")) M.insertAdjacentHTML("afterend",`<div class="note" id="so-hint" style="margin:-4px 0 10px;font-size:12.5px">You have no display name yet, so people can only find you by your ID <b>${esc(me.tag)}</b>.
    <a data-url="${esc("https://quantumsc.org/account?tab=profile")}" style="cursor:pointer;text-decoration:underline">Set a display name</a> on your account page, or link your UEX name in your profile.</div>`);
  if(me.findable!==false) $("so-hint")?.remove();
  for(const u of document.querySelectorAll("#pane-friends [data-url]")) u.onclick=()=>openUrl(u.dataset.url);
  for(const b of $("so-pres").querySelectorAll("[data-sopres]")) b.onclick=async()=>{ const v=b.dataset.sopres; if(v===S.so.my) return; const r=await api().social_set_status(v); if(!r.ok) return toast(r.error);
    S.so.my=v; if(typeof syncRailMe==="function") syncRailMe(); for(const x of $("so-pres").querySelectorAll("[data-sopres]")){ x.classList.toggle("on",x===b); x.setAttribute("aria-checked",x===b); }
    toast(v==="invisible"?"You appear offline to your friends":`You're ${SO_PRES[v].toLowerCase()}`); };
  const inc=st.incoming||[], out=st.outgoing||[], fr=st.friends||[], ch=st.chats||[], on=fr.filter(f=>f.online);
  // The inbox (design C): who's online now along the top, filters, then every conversation newest first with
  // its last message. Right-click anyone (or their ⋯) for their profile, ships, the Friend Map, an org invite…
  const flt=S.so.filter||"all", unreadN=fr.concat(ch).filter(x=>x.unread).length;
  const strip=on.slice().sort((a,b)=>(b.playing?1:0)-(a.playing?1:0)).slice(0,8);
  let h=strip.length?`<div class="so-strip" aria-label="Online now">${strip.map(f=>`<button class="so-sav" data-soopen="${f.id}" data-soctx="${f.id}" title="${esc(f.name)} · ${esc(soPresence(f))}">${soAvDot(f)}<span>${esc(String(f.name).split(/\s+/)[0])}</span></button>`).join("")}</div>`:"";
  const chip=(k,t,n)=>`<button class="so-chip ${flt===k?"on":""}" data-soflt="${k}">${t}${n?` <b>${n}</b>`:""}</button>`;
  h+=soSqRow();
  h+=`<div class="so-chips">${chip("all","All")}${chip("unread","Unread",unreadN)}${chip("requests","Requests",inc.length)}${chip("friends","Friends",fr.length)}</div>`;
  const when=t=>{ if(!t) return ""; const d=new Date(t*1000), now=new Date(), days=(now-d)/864e5;
    return d.toDateString()===now.toDateString()?d.toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"}):days<6?d.toLocaleDateString([], {weekday:"short"}):d.toLocaleDateString([], {day:"numeric",month:"short"}); };
  const thread=(x,chat)=>{ const pv=x.preview?`${x.preview_mine?"You: ":""}${x.preview}`:chat?(x.why||"Marketplace"):soPresence(x);
    return `<div class="so-row so-th click ${S.so.open===x.id?"on":""} ${x.unread?"unread":""}" data-soopen="${x.id}" data-soctx="${x.id}">${chat?soAv(x):soAvDot(x)}
      <div class="who"><div class="so-th-top"><b>${esc(x.name)}</b><time>${esc(when(x.last))}</time></div>
        <div class="so-th-bot"><small class="${!x.preview&&x.playing?"playing":""}">${esc(pv)}</small>${x.unread?`<span class="so-n">${x.unread}</span>`:""}</div></div>
      <button class="so-more" data-somenu="${x.id}" aria-label="More for ${esc(x.name)}" title="More">⋯</button></div>`; };
  const reqRow=(p,mine)=>!mine?soReqCard(p):`<div class="so-row" data-soctx="${p.id}">${soAv(p)}<div class="who"><b class="up-name" data-upid="${esc(p.id)}">${esc(p.name)}</b><small>${mine?`Waiting · ${soAgo(p.at)}`:p.uex?"UEX: "+esc(p.uex):"Wants to be friends"}</small></div>
      <div class="acts">${mine?`<button class="btn small ghost" data-sorm="${p.id}">Cancel</button>`:`<button class="btn small primary" data-soacc="${p.id}">Accept</button><button class="btn small ghost" data-sodec="${p.id}">Decline</button>`}</div></div>`;
  if(flt==="requests"){
    h+=inc.length?`<div class="so-h">Asking to be friends <b>${inc.length}</b></div>${inc.map(p=>reqRow(p,false)).join("")}`:"";
    h+=out.length?`<div class="so-h">You asked <b>${out.length}</b></div>${out.map(p=>reqRow(p,true)).join("")}`:"";
    if(!inc.length&&!out.length) h+=`<div class="so-empty">No friend requests.</div>`;
  } else if(flt==="friends"){
    const L2=fr.slice().sort((a,b)=>(b.online?1:0)-(a.online?1:0)||a.name.localeCompare(b.name));
    h+=L2.length?L2.map(f=>thread({...f,preview:null},false)).join(""):`<div class="so-empty">No friends yet. Use Add friend to find people by their @username.</div>`;
  } else {
    if(flt==="all"&&inc.length) h+=`<button class="so-reqbar" data-soflt="requests"><b>${plural(inc.length,"friend request")}</b><span>Review</span></button>`;
    let T=[...fr.map(f=>[f,false]),...ch.map(c=>[c,true])];
    if(flt==="unread") T=T.filter(([x])=>x.unread);
    T.sort((a,b)=>(b[0].last||0)-(a[0].last||0)||(b[0].online?1:0)-(a[0].online?1:0)||a[0].name.localeCompare(b[0].name));
    h+=T.length?T.map(([x,c])=>thread(x,c)).join(""):flt==="unread"?`<div class="so-empty">You're all caught up.</div>`
      :`<div class="so-empty">No conversations yet. Use Add friend or New message to find people by their @username.</div>`;
  }
  h+=`<div style="margin:16px 2px 4px"><a class="muted" style="font-size:12px;cursor:pointer;text-decoration:underline" data-soblk="1">${S.so.showBlocked?"Hide blocked people":"Blocked people"}</a></div>`;
  if(S.so.showBlocked) h+=S.so.blocked==null?`<div class="so-empty">Loading…</div>`:S.so.blocked.length?S.so.blocked.map(p=>`<div class="so-row">${soAv(p)}<div class="who"><b>${esc(p.name)}</b></div>
      <div class="acts"><button class="btn small ghost" data-sounb="${p.id}">Unblock</button></div></div>`).join(""):`<div class="so-empty">Nobody blocked.</div>`;
  L.innerHTML=h; soWire(L);
  for(const b of L.querySelectorAll("[data-sosqpage]")) b.onclick=()=>soSquadPage();
  for(const b of L.querySelectorAll("[data-soflt]")) b.onclick=()=>{ S.so.filter=b.dataset.soflt; renderSocialLists(); };
  for(const b of L.querySelectorAll("[data-somenu]")) b.onclick=e=>{ e.stopPropagation(); const r=b.getBoundingClientRect(); soMenu(b.dataset.somenu,r.left,r.bottom+4); }; }
async function soSearch(){ const q=(S.so.q||"").trim(); if(q.replace(/^@/,"").length<(q.startsWith("@")?2:3)){ S.so.results=null; return renderSocialResults(); }
  const r=await api().social_search(q); if((S.so.q||"").trim()!==q) return;
  S.so.results=r.ok?r.people:{error:r.error}; renderSocialResults(); }
function renderSocialResults(){ const R=$("so-results"); if(!R) return; const res=S.so.results;
  if(!res){ const v=(S.so.q||"").trim(); R.innerHTML=v.length&&v.replace(/^@/,"").length<(v.startsWith("@")?2:3)?`<div class="so-empty">Type at least 3 letters of a name, or @ and 2 letters of a username.</div>`:""; return; }
  if(res.error){ R.innerHTML=`<div class="so-empty">${esc(res.error)}</div>`; return; }
  R.innerHTML=`<div class="so-h">People</div>`+(res.length?res.map(p=>`<div class="so-row">${soAv(p)}<div class="who"><b class="up-name" data-upid="${esc(p.id)}">${esc(p.name)}</b><small>${[p.uex?"UEX: "+esc(p.uex):"",p.org?esc(p.org):""].filter(Boolean).join(" · ")||"Quantum member"}</small></div>
      <div class="acts">${p.relation==="friends"?`<button class="btn small" data-soopen="${p.id}">Message</button>`:p.relation==="sent"?`<span class="muted" style="font-size:12px">Requested</span>`
        :p.relation==="received"?`<button class="btn small primary" data-soacc="${p.id}">Accept</button>`:`<button class="btn small primary" data-soadd="${p.id}">Add friend</button>`}</div></div>`).join("")
    :`<div class="so-empty">Nobody by that name or username. They need a Quantum account. Ask them for their @username (it's under their name in Social).</div>`);
  soWire(R); }
function soWire(root){
  for(const b of root.querySelectorAll("[data-soopen]")) b.onclick=()=>soOpen(b.dataset.soopen);
  const act=(sel,fn,msg)=>{ for(const b of root.querySelectorAll(sel)) b.onclick=async e=>{ e.stopPropagation(); b.disabled=true;
    const r=await fn(Object.values(b.dataset)[0]); if(!r.ok){ b.disabled=false; return toast(r.error); } if(msg) toast(msg(r));
    if(S.so.results&&!S.so.results.error) soSearch(); soApply(await api().social_refresh()); }; };
  act("[data-soadd]",id=>api().social_request(id),r=>r.relation==="friends"?"You're friends now":"Friend request sent");
  act("[data-soacc]",id=>api().social_respond(id,true),()=>"You're friends now");
  act("[data-sodec]",id=>api().social_respond(id,false),()=>"Request declined");
  act("[data-sorm]",id=>api().social_remove(id),()=>"Request cancelled");
  act("[data-sounb]",async id=>{ const r=await api().social_block(id,false); if(r.ok) S.so.blocked=(S.so.blocked||[]).filter(p=>p.id!==id); return r; },()=>"Unblocked");
  for(const b of root.querySelectorAll("[data-soblk]")) b.onclick=async()=>{ S.so.showBlocked=!S.so.showBlocked; S.so.blocked=null; renderSocialLists();
    if(S.so.showBlocked){ const r=await api().social_blocked(); S.so.blocked=r.ok?r.people:[]; renderSocialLists(); } }; }

// ---- right-click (or ⋯) on anyone in Social: everything you can do with them in one menu
function soPerson(id){ const st=S.so.st||{}; return soFriend(id)||soChat(id)||(st.incoming||[]).find(p=>p.id===id)||(st.outgoing||[]).find(p=>p.id===id)||(S.so.conv?.with?.id===id?S.so.conv.with:null); }
function soMuted(id){ try{ return (JSON.parse(localStorage.getItem("q-so-mute")||"[]")).includes(id); }catch(_){ return false; } }
function soSetMuted(id,on){ try{ const L=new Set(JSON.parse(localStorage.getItem("q-so-mute")||"[]")); on?L.add(id):L.delete(id); localStorage.setItem("q-so-mute",JSON.stringify([...L])); api().notices_muted([...L]).catch(()=>{}); }catch(_){} }
function soOnMap(id){ try{ return (typeof fmAll==="function"?fmAll():[]).some(x=>x.id===id); }catch(_){ return false; } }
const SO_IC={msg:'<path d="M4 5h16v10H9l-5 4z"/>',user:'<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',ship:'<path d="M12 1 14.7 4 14.7 4.6 16.1 4.8 15.9 5.4 14.6 5.6 14.5 6.2 14.7 10.4 15 11.2 17.9 14.2 20.6 13.4 20.8 12.7 21.3 12.7 21.3 16.8 20.8 16.8 20.6 15.6 17.9 19.6 17.9 20.3 15.1 22.8 14.1 22.8 13.9 20.1 12.6 20.1 12.5 21.3 11.5 21.3 11.4 20.1 10.1 20.1 9.9 22.8 8.9 22.8 6.1 20.3 6.1 19.6 3.4 15.6 3.2 16.8 2.7 16.8 2.7 12.7 3.2 12.7 3.4 13.4 6.1 14.2 9 11.2 9.3 10.4 9.5 6.2 9.4 5.6 8.1 5.4 7.9 4.8 9.3 4.6 9.3 4z"/>',
  map:'<path d="M12 21s-7-6.5-7-12a7 7 0 0114 0c0 5.5-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/>',pin:'<path d="M6 3h12v18l-6-4-6 4z"/>',org:'<rect x="9" y="3" width="6" height="5" rx="1"/><rect x="3" y="16" width="6" height="5" rx="1"/><rect x="15" y="16" width="6" height="5" rx="1"/><path d="M12 8v4M6 16v-2h12v2"/>',
  copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 00-1-1H5a1 1 0 00-1 1v10a1 1 0 001 1h3"/>',bell:'<path d="M6 8a6 6 0 0112 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 003.4 0"/>',
  add:'<circle cx="10" cy="8" r="4"/><path d="M2 21c1.5-4 4.5-6 8-6 1.5 0 2.9.3 4 1M19 14v6M16 17h6"/>',rm:'<circle cx="10" cy="8" r="4"/><path d="M2 21c1.5-4 4.5-6 8-6 1.5 0 2.9.3 4 1M16 17h6"/>',block:'<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>',ok:'<path d="M5 12l5 5 9-10"/>',x:'<path d="M6 6l12 12M18 6L6 18"/>'};
function soMenuClose(){ document.getElementById("so-menu")?.remove(); }
async function soMenu(id,x,y){ soMenuClose(); const p=soPerson(id); if(!p) return; const st=S.so.st||{};
  const friend=!!soFriend(id), incoming=(st.incoming||[]).some(q=>q.id===id), outgoing=(st.outgoing||[]).some(q=>q.id===id);
  const canMsg=friend||!!soChat(id), muted=soMuted(id), onMap=friend&&soOnMap(id);
  const it=(k,ic,t,opts={})=>`<button role="menuitem" class="so-mi ${opts.danger?"danger":""}" data-mi="${k}" ${opts.off?`disabled title="${esc(opts.off)}"`:""}><svg viewBox="0 0 24 24" aria-hidden="true">${SO_IC[ic]}</svg><span>${t}</span>${opts.sub?`<small>${opts.sub}</small>`:""}</button>`;
  const sep='<div class="so-msep"></div>';
  let h=`<div class="so-mh">${soAv(p)}<div><b>${esc(p.name)}</b><small>${esc(p.tag||(p.username?"@"+p.username:""))}</small></div></div>`;
  if(incoming) h+=it("accept","ok","Accept friend request")+it("decline","x","Decline")+sep;
  if(canMsg) h+=it("msg","msg","Send message");
  h+=it("profile","user","View profile")+it("ships","ship","See their ships",{sub:"Fleet and loadouts on their profile"});
  if(friend) h+=it("map","map","Show on Friend Map",onMap?{}:{off:`${p.name} isn't sharing their location right now`})
    +it("wp","pin","Share a waypoint…")+it("org","org","Invite to your org…");
  h+=it("copy","copy","Copy username");
  if(canMsg) h+=it("mute","bell",muted?"Turn notifications back on":"Mute notifications",{sub:muted?"You don't get a pop-up when they message":""});
  h+=sep;
  if(!friend&&!incoming&&!outgoing) h+=it("add","add","Add friend");
  if(outgoing) h+=it("cancel","x","Cancel friend request");
  if(friend) h+=it("remove","rm","Remove friend",{danger:true});
  h+=it("block","block","Block",{danger:true});
  const M=Object.assign(document.createElement("div"),{id:"so-menu",className:"so-menu"}); M.setAttribute("role","menu"); M.innerHTML=h; document.body.appendChild(M);
  const r=M.getBoundingClientRect(); M.style.left=Math.max(8,Math.min(x,innerWidth-r.width-8))+"px"; M.style.top=Math.max(8,Math.min(y,innerHeight-r.height-8))+"px";
  M.querySelector("button:not([disabled])")?.focus();
  M.addEventListener("keydown",e=>{ const B=[...M.querySelectorAll("button:not([disabled])")], i=B.indexOf(document.activeElement);
    if(e.key==="ArrowDown"){ e.preventDefault(); B[(i+1)%B.length]?.focus(); } else if(e.key==="ArrowUp"){ e.preventDefault(); B[(i-1+B.length)%B.length]?.focus(); }
    else if(e.key==="Escape"){ e.preventDefault(); soMenuClose(); } });
  M.onclick=async e=>{ const b=e.target.closest("[data-mi]"); if(!b||b.disabled) return; const k=b.dataset.mi, br=b.getBoundingClientRect();
    if(k==="org") return soOrgMenu(id,p,br);
    soMenuClose(); await soMenuDo(k,id,p,br); }; }
async function soMenuDo(k,id,p,br){ const refresh=async()=>{ soApply(await api().social_refresh()); renderSocialLists(); };
  if(k==="msg") return soOpen(id);
  if(k==="profile") return upOpen(id);
  if(k==="ships"){ await upOpen(id); const sec=[...document.querySelectorAll("#up-view .mk-h")].find(x=>/^Fleet/.test(x.textContent)); sec?sec.scrollIntoView({block:"start",behavior:"smooth"}):toast(`${p.name} doesn't show their ships on their profile`); return; }
  if(k==="map") return fmPickFriend(id);
  if(k==="wp"){ const a=Object.assign(document.createElement("span"),{style:`position:fixed;left:${br.left}px;top:${br.top}px;width:${br.width}px;height:${br.height}px`}); document.body.appendChild(a); wpSharePick(a,id); setTimeout(()=>a.remove(),0); return; }
  if(k==="copy"){ const u=p.tag||(p.username?"@"+p.username:p.name); try{ await navigator.clipboard.writeText(u); toast(`Copied ${u}`); }catch(_){ toast(u); } return; }
  if(k==="mute"){ const m=!soMuted(id); soSetMuted(id,m); return toast(m?`You won't get pop-ups for messages from ${p.name}`:`Pop-ups for ${p.name} are back on`); }
  const run=async(fn,msg)=>{ const r=await fn(); if(!r?.ok) return toast(r?.error||"That didn't work"); toast(msg); await refresh(); };
  if(k==="accept") return run(()=>api().social_respond(id,true),"You're friends now");
  if(k==="decline") return run(()=>api().social_respond(id,false),"Request declined");
  if(k==="add") return run(()=>api().social_request(id),"Friend request sent");
  if(k==="cancel") return run(()=>api().social_remove(id),"Request cancelled");
  if(k==="remove"||k==="block"){ const blk=k==="block";
    if(!await qConfirm({title:blk?`Block ${p.name}?`:`Remove ${p.name}?`,danger:true,ok:blk?"Block":"Remove",
      text:blk?"You won't be friends any more, they can't find you or send you requests, and neither of you can message the other."
        :"You won't be able to message each other until one of you sends a new friend request."})) return;
    const r=blk?await api().social_block(id,true):await api().social_remove(id); if(!r?.ok) return toast(r?.error||"That didn't work");
    toast(blk?`${p.name} is blocked`:`${p.name} removed from your friends`);
    if(S.so.open===id){ S.so.open=null; S.so.conv=null; S.so.ask=null; renderSocialPanel(); } return refresh(); } }
// Invite to your org: the orgs you're in, a click sends the invite (the server checks you may invite)
async function soOrgMenu(id,p,br){ const M=$("so-menu"); if(!M) return;
  if(!S.og.mine) await ogLoadMine().catch(()=>{});
  const orgs=S.og.mine?.orgs||[];
  M.innerHTML=`<button class="so-mi" data-back="1"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg><span>Invite ${esc(p.name)} to…</span></button><div class="so-msep"></div>`
    +(orgs.length?orgs.map(o=>`<button class="so-mi" data-org="${o.id}">${typeof ogLogo==="function"?ogLogo(o).replace(/class="/,'class="so-ol '):""}<span>${esc(o.name)}</span><small>${esc(o.tag||"")}</small></button>`).join("")
      :`<div class="so-empty" style="padding:8px 12px">You're not in an org yet.</div>`);
  M.querySelector("button")?.focus();
  M.onclick=async e=>{ const b=e.target.closest("button"); if(!b) return;
    if(b.dataset.back){ const r=M.getBoundingClientRect(); return soMenu(id,r.left,r.top); }
    soMenuClose(); const r=await ogCall("invite",{org:+b.dataset.org,member:id}); toast(r.ok?(r.org?`${p.name} had asked to join: they're in now`:`Invited ${p.name}`):r.error); }; }
document.addEventListener("contextmenu",e=>{ const n=e.target.closest?.("[data-soctx]"); if(!n) return; e.preventDefault(); soMenu(n.dataset.soctx,e.clientX,e.clientY); });
document.addEventListener("mousedown",e=>{ const M=$("so-menu"); if(M&&!M.contains(e.target)) soMenuClose(); },true);
window.addEventListener("blur",soMenuClose); window.addEventListener("resize",soMenuClose);

// ---- the conversation
function soOpen(id){ if(typeof ntChatRead==="function") ntChatRead(id); S.so.sqPage=false; if(S.tab!=="friends"){ S.so.want=id; S.so.conv=null; S.so.ask=null; return document.querySelector('.tab[data-tab="friends"]').click(); }
  if(S.so.open!==id){ S.so.open=id; S.so.conv=null; S.so.ask=null; }
  S.so.focus=false;                                 // picking someone just opens the conversation: the box takes the cursor when you click it
  renderSocialLists(); renderSocialPanel(); soLoadConv(true); }
async function soLoadConv(scroll){ const id=S.so.open; if(!id) return; const r=await api().social_messages(id); if(S.so.open!==id) return;
  if(!r.ok){ if(!S.so.conv){ S.so.conv={error:r.error}; renderSocialPanel(); } return; }
  const old=S.so.conv&&!S.so.conv.error?S.so.conv:null, byId=new Map((old?.messages||[]).map(m=>[m.id,m]));
  for(const m of r.messages) byId.set(m.id,m);
  S.so.conv={with:r.with,friends:r.friends,messages:[...byId.values()].sort((a,b)=>a.id-b.id),more:old?old.more:r.more};
  const f=soFriend(id)||soChat(id); if(f&&f.unread){ f.unread=0; renderSocialLists(); }
  if(!old) renderSocialPanel(); else { soHead(); soRenderMsgs(scroll); } }
function renderSocialPanel(){ const P=$("so-panel"); if(!P) return;
  const land=(t,x,btn)=>`<div class="so-land"><svg viewBox="0 0 24 24"><path d="M4 5h16v10H9l-5 4z"/><path d="M8 9h8M8 12h5"/></svg><h2>${t}</h2><div>${x}</div>${btn||""}</div>`;
  if(S.so.signed===false){ P.innerHTML=land("Friends and messages","Sign in to your Quantum account to add friends, see who's online and in game, and message them.",`<button class="btn primary" style="margin-top:14px" onclick="openProfileView('overview')">Sign in</button>`); return; }
  if(S.so.sqPage) return soSquadRender();
  const id=S.so.open, c=S.so.conv;
  if(!id){ const fr=S.so.st?.friends||[], on=fr.filter(f=>f.online).length, play=fr.filter(f=>f.playing).length;
    P.innerHTML=land("Friends and messages",fr.length?`${on} of ${fr.length} friend${fr.length>1?"s":""} online${play?`, ${play} in Star Citizen`:""}. Pick someone on the left to message them.`
      :"Find people by @username on the left and send them a friend request. Once they accept, you can message each other."); return; }
  if(!c){ P.innerHTML=`<div class="so-chat-h" id="so-head"></div><div class="so-msgs"><div class="so-empty" style="margin:auto">Loading…</div></div>`; soHead(); return; }
  if(c.error){ P.innerHTML=land("Couldn't open this conversation",esc(c.error)); return; }
  P.innerHTML=`<div class="so-chat-h" id="so-head"></div><div id="so-askbox"></div><div class="so-msgs" id="so-msgs"></div>
    <div id="so-ctx">${soAskCtxHtml(id)}</div><div class="so-typing" id="so-typing" hidden><span class="so-dots"><i></i><i></i><i></i></span>${esc(c.with.name)} is typing</div>
    <div class="so-compose">${c.can_message??c.friends?`<button class="iconbtn so-wpbtn" id="so-attach" title="Share a waypoint, loadout, event or listing, invite to your org or squad up" aria-label="Share">＋</button><textarea class="field" id="so-text" rows="1" maxlength="2000" placeholder="Message ${esc(c.with.name)}"></textarea><button class="btn primary" id="so-send">Send</button>`
      :`<div class="muted" style="font-size:12.5px">You can't message ${esc(c.with.name)}: you're not friends and have no marketplace trade together.</div>`}</div>`;
  soHead(); soRenderMsgs(true);
  const T=$("so-text"); if(T){ T.value=S.so.draft[id]||""; const fit=()=>{ T.style.height="auto"; T.style.height=Math.min(140,T.scrollHeight)+"px"; }; fit();
    T.oninput=()=>{ S.so.draft[id]=T.value; fit(); if(T.value.trim()&&Date.now()-(S.so.typedAt||0)>2500){ S.so.typedAt=Date.now(); api().social_typing(id); } };
    T.onkeydown=e=>{ if(e.key==="Enter"&&!e.shiftKey){ e.preventDefault(); soSend(); } };
    $("so-send").onclick=soSend; $("so-attach").onclick=e=>soAttachMenu(e.currentTarget,id); soCtxWire(id); if(S.so.focus){ S.so.focus=false; setTimeout(()=>T.focus(),30); } } }
function soHead(){ const H=$("so-head"); if(!H) return; const id=S.so.open, w=soFriend(id)||S.so.conv?.with; if(!w) return;
  const k=JSON.stringify([w,S.so.ask,S.so.conv?.friends]); if(H.dataset.k===k) return; H.dataset.k=k;
  const isF=!!soFriend(id);
  H.innerHTML=`${soAvDot(w,true)}<div class="who"><b class="up-name" data-upid="${esc(w.id)}" title="View profile">${esc(w.name)}</b><small class="${w.playing?"playing":""}">${isF?esc(soPresence(w)):esc(soChat(id)?.why||"Not friends")}${w.uex?` · UEX: ${esc(w.uex)}`:""}${w.org?` · ${esc(w.org)}`:""}</small></div>
    <span class="spacer" style="flex:1"></span>${isF&&soOnMap(id)?`<button class="btn small ghost" data-sohmap="1">Find on map</button>`:""}${isF?`<button class="btn small ghost" data-sosquad="1" title="${S.og?.sq?.squad?`Invite ${esc(w.name)} to ${esc(S.og.sq.squad.name)}`:`Start a squad with ${esc(w.name)}: see each other's stats live in game`}">⚑ Squad up</button>`:`<button class="btn small ghost" data-soadd="${id}">Add friend</button>`}<button class="btn small ghost" data-upid="${esc(w.id)}">Profile</button><button class="btn small ghost" data-sohmore="1" aria-label="More options" title="More">⋯</button>`;
  H.dataset.soctx=id;
  for(const b of H.querySelectorAll("[data-sohmore]")) b.onclick=e=>{ e.stopPropagation(); const r=b.getBoundingClientRect(); soMenu(id,r.right-240,r.bottom+4); };
  for(const b of H.querySelectorAll("[data-sohmap]")) b.onclick=()=>fmPickFriend(id);
  for(const b of H.querySelectorAll("[data-sosquad]")) b.onclick=async()=>{ b.disabled=true; await soSquadUp(id); b.disabled=false; };
  for(const b of H.querySelectorAll("[data-soadd]")) b.onclick=async()=>{ b.disabled=true; const r=await api().social_request(b.dataset.soadd); toast(r.ok?(r.relation==="friends"?"You're friends now":"Friend request sent"):r.error); };
  soAsk(); }
function soAsk(){ const A=$("so-askbox"); if(!A) return; const w=S.so.conv?.with||soFriend(S.so.open); const a=S.so.ask;
  if(!a||!w){ A.innerHTML=""; return; }
  A.innerHTML=`<div class="so-ask"><span>${a==="block"?`Block <b>${esc(w.name)}</b>? You won't be friends any more, they can't find you or send you requests, and neither of you can message the other.`
      :`Remove <b>${esc(w.name)}</b> from your friends? You won't be able to message each other until one of you sends a new request.`}</span>
    <span class="spacer" style="flex:1"></span><button class="btn small" id="so-ask-no">Cancel</button><button class="btn small danger" id="so-ask-yes">${a==="block"?"Block":"Remove"}</button></div>`;
  $("so-ask-no").onclick=()=>{ S.so.ask=null; soAsk(); };
  $("so-ask-yes").onclick=async()=>{ const id=S.so.open; const r=a==="block"?await api().social_block(id,true):await api().social_remove(id);
    if(!r.ok) return toast(r.error); toast(a==="block"?`${w.name} is blocked`:`${w.name} removed from your friends`);
    S.so.ask=null; S.so.open=null; S.so.conv=null; soApply(await api().social_refresh()); renderSocialLists(); renderSocialPanel(); }; }
function soRenderMsgs(toBottom){ const M=$("so-msgs"); const c=S.so.conv; if(!M||!c||c.error) return;
  const k=JSON.stringify([c.messages.length,c.messages.at(-1)?.id,c.messages.at(-1)?.read,c.more,c.messages.map(m=>m.card?.state||"").join("")]); if(M.dataset.k===k&&!toBottom) return; M.dataset.k=k;
  const near=M.scrollHeight-M.scrollTop-M.clientHeight<80;
  const day=t=>new Date(t*1000).toLocaleDateString([], {weekday:"short",day:"numeric",month:"short"});
  const tm=t=>new Date(t*1000).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"});
  let h=c.more?`<button class="btn small ghost" style="align-self:center;margin-bottom:8px" id="so-older">Older messages</button>`:"", last="";
  if(!c.messages.length) h+=`<div class="so-empty" style="margin:auto">No messages yet. Say hi to ${esc(c.with.name)}.</div>`;
  for(const m of c.messages){ const d=day(m.sent); if(d!==last){ h+=`<div class="so-day">${d===day(Date.now()/1000)?"Today":d}</div>`; last=d; }
    const tick=m.mine?`<span class="so-tick ${m.read?"seen":""}" title="${m.read?`Seen ${tm(m.read)}`:"Sent"}">${m.read?"✓✓":"✓"}</span>`:"";
    h+=m.card&&soCardOk(m.card)?soCardHtml(m,tm(m.sent)):`<div class="so-b ${m.mine?"mine":""}">${soBodyHtml(m)}<time>${tm(m.sent)}${tick}</time></div>`; }
  const lm=[...c.messages].reverse().find(m=>m.mine); if(lm&&lm===c.messages.at(-1)) h+=`<div class="so-seen">${lm.read?`<b>✓✓</b> Seen ${new Date(lm.read*1000).toDateString()===new Date().toDateString()?tm(lm.read):soAgo(lm.read)}`:"✓ Sent"}</div>`;
  const prevH=M.scrollHeight, prevTop=M.scrollTop; M.innerHTML=h; soWpWire(M); soCardWire(M);
  if(toBottom||near) M.scrollTop=M.scrollHeight; else M.scrollTop=prevTop+(M.scrollHeight-prevH)*0;
  const o=$("so-older"); if(o) o.onclick=async()=>{ o.disabled=true; const id=S.so.open, first=c.messages[0]?.id; const r=await api().social_messages(id,first);
    if(S.so.open!==id||!r.ok) return; const h0=M.scrollHeight; c.messages=[...r.messages,...c.messages]; c.more=r.more; soRenderMsgs(false); M.scrollTop=M.scrollHeight-h0; }; }
// ---- Org cards in messages (server: social.CARD_HOOKS): an org or squad invite, or a request to join, shown as a
// card with the org's banner and logo, a plain headline, and the answer buttons right there. The server fills in its
// state each time (waiting, joined, declined, expired), so an answered one shrinks to a one-line summary.
const SO_CARD_KINDS=new Set(["org_invite","squad_invite","join_request","org_notice","share_loadout","share_event","share_listing","listing_ask"]);
const SO_SHARE_KINDS=new Set(["share_loadout","share_event","share_listing","listing_ask"]);
const SO_NOTICE_TONE={joined:"ok",welcome:"ok",declined:"bad",gone:"bad",rank:"info",crown:"gold"};
const soCardOk=c=>SO_CARD_KINDS.has(c?.kind)&&(!!c.org||SO_SHARE_KINDS.has(c.kind)||c.kind==="squad_invite");
function soCardLogo(o,cls="so-card-logo"){ if(!o||(!o.logo&&!o.name&&!o.tag)) return `<span class="${cls} sq">⚑</span>`; return `<span class="${cls}">${o?.logo?`<img src="${esc(o.logo)}" alt="" referrerpolicy="no-referrer">`:esc((o?.tag||o?.name||"?").slice(0,1))}</span>`; }
function soCardHtml(m,time){ if(SO_SHARE_KINDS.has(m.card?.kind)) return soShareHtml(m,time);
  const c=m.card, o=c.org||{}, live=c.state==="pending", sq=c.kind==="squad_invite", rq=c.kind==="join_request";
  if(c.kind==="org_notice") return `<div class="so-card done note ${SO_NOTICE_TONE[c.icon]||"info"} ${m.mine?"mine":""}">${soCardLogo(o,"so-card-logo sm")}
    <div class="b"><b class="t">${esc(c.title||o.name)}</b>${c.text?`<span class="tx">${esc(c.text)}</span>`:""}<span class="st">${esc(o.name||"")}${o.tag?` · ${esc(o.tag)}`:""} · ${time}</span></div>
    ${o.id&&c.member?`<button class="btn small" data-socard="open" data-org="${o.id}">Open org</button>`:""}</div>`;
  const tags=`${o.tag?`<span class="so-card-tag">${esc(o.tag)}</span>`:""}${o.verified?`<span class="so-card-tag ok">✓ RSI verified</span>`:""}`;
  // Your own side: an invite you sent, or your own request to join. A one-line status, no answer buttons.
  const sent=(!rq&&c.for_me===false)||(rq&&c.for_me);
  if(sent){ const who=rq?"":esc(c.to||"They");
    const st=c.state==="pending"?(rq?"Your request is waiting for an answer":sq?`Invitation to ${esc(c.squad?.name||"the squad")} sent`:`Invitation to ${esc(o.name||"the org")} sent`)
      :c.state==="accepted"?(rq?"You're in!":`${who} joined`):c.state==="declined"?(rq?"Your request wasn't accepted":`${who} declined`):(rq?"Request closed":"Invite cancelled");
    return `<div class="so-card done ${m.mine?"mine":""}">${soCardLogo(o,"so-card-logo sm")}<div class="b"><b>${esc(sq?[c.squad?.name||"Squad",o.name].filter(Boolean).join(" · "):o.name||"Org")}</b>
      <span class="st ${c.state}">${c.state==="accepted"?"✓ ":""}${st} · ${time}</span></div></div>`; }
  if(!live){                                        // answered (or gone): one line
    const st=c.state==="accepted"?(rq?`${esc(c.who)} joined`:c.for_me===false?"Accepted":"You joined")
      :c.state==="declined"?(rq?"Turned down":"Declined"):"Invite expired";
    return `<div class="so-card done ${m.mine?"mine":""}">${soCardLogo(o,"so-card-logo sm")}<div class="b"><b>${esc(sq?[c.squad?.name||"Squad",o.name].filter(Boolean).join(" · "):rq?`${c.who}'s request · ${o.name}`:o.name||"Org")}</b>
      <span class="st ${c.state}">${c.state==="accepted"?"✓ ":""}${st} · ${time}</span></div>
      ${(o.id||sq)&&c.state==="accepted"&&!rq?`<button class="btn small" data-socard="open" data-org="${o.id||0}" data-sq="${sq?1:""}">${sq?"Open squad":"Open org"}</button>`:""}</div>`; }
  const head=sq?`You're invited to join ${esc(c.squad?.name||"a squad")}`:rq?`${esc(c.who)} wants to join ${esc(o.name)}`:`You've been invited to join ${esc(o.name)}!`;
  const kick=sq?`Squad invite${c.by?` · from ${esc(c.by)}`:""}`:rq?"Join request":`Org invite${c.by?` · from ${esc(c.by)}`:""}`;
  const facts=sq?[`<span>${OG_SVG_PEOPLE}${plural(c.squad?.size||0,"pilot")} in squad</span>`,c.guest?`<span>${OG_SVG_GUEST}You join as a guest</span>`:""]
    :rq?[c.rsi_handle?`<span>RSI handle: <b>${esc(c.rsi_handle)}</b></span>`:"",`<span>${OG_SVG_PEOPLE}${plural(o.members||0,"member")}</span>`]
    :[`<span>${OG_SVG_PEOPLE}${plural(o.members||0,"member")}</span>`,o.recruiting?`<span>Recruiting</span>`:""];
  const acts=rq?(c.can_answer?`<button class="btn small primary" data-socard="yes" data-kind="${c.kind}" data-id="${c.request}">Accept</button><button class="btn small ghost" data-socard="no" data-kind="${c.kind}" data-id="${c.request}">Decline</button>`:"")
    :c.for_me!==false?`<button class="btn small primary" data-socard="yes" data-kind="${c.kind}" data-id="${c.invite}">${sq?"Join squad":"Join org"}</button><button class="btn small ghost" data-socard="no" data-kind="${c.kind}" data-id="${c.invite}">Decline</button>`:"";
  return `<div class="so-card ${m.mine?"mine":""}"><div class="so-card-ban" ${o.banner?`style="background-image:url('${esc(o.banner)}')"`:""}></div>
    <div class="so-card-in">${soCardLogo(o)}<div class="k">${kick}</div><div class="h">${head}</div>
      <div class="o">${sq?(o.name?`A squad in <b>${esc(o.name)}</b> `:"A friends squad: see each other's live stats in game "):""}${tags}</div>
      ${!sq&&!rq&&o.slogan?`<div class="sl">“${esc(o.slogan)}”</div>`:""}${rq&&c.message?`<div class="sl">“${esc(c.message)}”</div>`:""}
      <div class="f">${facts.filter(Boolean).join("")}</div>
      <div class="a">${acts}${o.id?`<button class="btn small ghost so-card-view" data-socard="view" data-org="${o.id}" title="View ${esc(o.name)}'s page" aria-label="View ${esc(o.name)}'s page">View org</button>`:""}</div>
      <time>${time}</time></div></div>`; }
const OG_SVG_PEOPLE='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.2"/><path d="M3 19c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5M16 5.2a3 3 0 0 1 0 5.6M18 13.8c1.8.6 3 2.4 3 4.7"/></svg>';
const OG_SVG_GUEST='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-3.6 3.1-6 7-6s7 2.4 7 6"/><path d="M17 4l2-2M19 6h2"/></svg>';
function soCardWire(M){ soShareWire(M); for(const b of M.querySelectorAll("[data-socard]")) b.onclick=async()=>{ const k=b.dataset.socard;
    if((k==="view"||k==="open")&&!+b.dataset.org) return soSquadPage();   // a friends squad: Social › Friends has its own page
    if(k==="view"||k==="open"){ const id=+b.dataset.org, t=document.querySelector('.tab[data-tab="orgs"]');
      if(typeof S.og==="object"){ S.og.tab=b.dataset.sq?"squads":"overview"; }
      if(S.tab!=="orgs"&&t) t.click(); if(typeof ogOpen==="function") ogOpen(id); return; }
    const yes=k==="yes", kind=b.dataset.kind, id=+b.dataset.id; for(const x of b.parentElement.querySelectorAll("button")) x.disabled=true;
    let r;
    try{ r=kind==="squad_invite"?await api().squad("respond",{id,accept:yes}):kind==="join_request"?await ogCall("request/respond",{id,accept:yes}):await ogCall("invite/respond",{id,accept:yes}); }
    catch(e){ r={ok:false,error:String(e)}; }
    if(!r?.ok){ toast(r?.error||"That didn't go through"); for(const x of b.parentElement.querySelectorAll("button")) x.disabled=false; await soLoadConv(false); return; }
    toast(kind==="join_request"?(yes?"Accepted: they're in":"Request declined"):yes?(kind==="squad_invite"?"You joined the squad":"Welcome aboard!"):"Invitation declined");
    if(kind==="squad_invite"&&typeof S.og==="object"){ S.og.sq=r; S.og.sqAt=Date.now(); renderSocialLists(); }
    if(typeof ogLoadMine==="function") ogLoadMine();
    await soLoadConv(false); }; }
// ---- waypoints in messages: a readable line (what the website shows) plus a [qwp1:...] tag holding the waypoint.
// Quantum shows the tag as a card you can save, guide to or add to your route.
const WP_TAG=/\[qwp1:([A-Za-z0-9_-]{8,1800})\]/;
function wpDecode(raw){ try{ const b=raw.replace(/-/g,"+").replace(/_/g,"/"); const s=atob(b+"=".repeat((4-b.length%4)%4));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(s,c=>c.charCodeAt(0)))); }catch{ return null; } }
// One of your waypoints at the same spot (already saved, or it's yours to begin with)
function wpSavedAs(d){ return (S.locs||[]).find(L=>L.source==="user"&&L.system===d.s&&(L.body||null)===(d.b||null)&&L.pos
  &&Math.hypot(L.pos[0]-d.p[0],L.pos[1]-d.p[1],L.pos[2]-d.p[2])<5)?.name||null; }
function soBodyHtml(m){ const g=String(m.body||"").match(WP_TAG), d=g&&wpDecode(g[1]);
  if(!d||!Array.isArray(d.p)) return esc(m.body);
  const note=m.body.replace(WP_TAG,"").replace(/^📍 Shared a waypoint:[^\n]*\n?/,"").trim();
  const where=d.b?`${d.b}${d.s&&d.s!==S.system?" · "+d.s:""}`:`In space · ${d.s}`, saved=wpSavedAs(d);
  return `${note?`<div style="margin-bottom:6px">${esc(note)}</div>`:""}<div class="so-wp" data-wptag="${esc(g[0])}" data-wpfrom="${esc(m.mine?"":(S.so.conv?.with?.name||""))}">
    <div class="h"><span class="pin">${soWpIc()}</span><div style="min-width:0"><b>${esc(d.n)}</b><small>${esc(where)}${d.no?` · ${esc(d.no)}`:""}</small></div></div>
    <div class="acts">${saved?`<span class="ok">✓ ${m.mine&&saved===d.n?"Your waypoint":"In your waypoints"}</span><button class="btn small" data-wpgo="${esc(saved)}">Show on map</button><button class="btn small ghost" data-wpguide="${esc(saved)}">Guide</button>`
      :`<button class="btn small primary" data-wpsave="1">Save waypoint</button>`}</div></div>`; }
function soWpWire(M){
  for(const b of M.querySelectorAll("[data-wpsave]")) b.onclick=async()=>{ const c=b.closest(".so-wp"); b.disabled=true;
    const r=await api().save_shared_waypoint(c.dataset.wptag,c.dataset.wpfrom); if(!r.ok){ b.disabled=false; return toast(r.error); }
    toast(r.already?`You already have it: ${r.name}`:`Saved ${r.name} to your waypoints`); await poll(); renderWaypoints(true); M.dataset.k=""; soRenderMsgs(false); };
  for(const b of M.querySelectorAll("[data-wpgo]")) b.onclick=()=>{ const n=b.dataset.wpgo; if(!S.locMap[n]) return; select({kind:"loc",name:n}); focusLoc(n,true); };
  for(const b of M.querySelectorAll("[data-wpguide]")) b.onclick=async()=>{ const n=b.dataset.wpguide; await api().set_guide(n); await poll();
    select({kind:"loc",name:n}); setFollow(true); followNow(); toast(`Guiding you to ${n}`); }; }
// Pick what to share. From a chat (to=a friend's id): one of your waypoints, sent straight into that conversation.
// From the waypoints list (name=a waypoint): which friends get it, with an optional note.
function wpPop(anchor,html){ document.querySelector(".wp-share")?.remove();
  const m=document.createElement("div"); m.className="wp-share"; m.innerHTML=html; document.body.appendChild(m);
  const a=anchor.getBoundingClientRect(), r=m.getBoundingClientRect();
  m.style.left=Math.max(6,Math.min(a.left,innerWidth-r.width-6))+"px";
  m.style.top=(a.top-r.height-6>6?a.top-r.height-6:Math.min(a.bottom+6,innerHeight-r.height-6))+"px";
  const close=()=>{ m.remove(); removeEventListener("mousedown",away,true); removeEventListener("keydown",k,true); };
  const away=e=>{ if(!m.contains(e.target)&&e.target!==anchor) close(); }, k=e=>{ if(e.key==="Escape") close(); };
  setTimeout(()=>{ addEventListener("mousedown",away,true); addEventListener("keydown",k,true); },0); m.close=close; return m; }
function wpSharePick(anchor,to){ const wps=(S.locs||[]).filter(L=>L.source==="user").sort((a,b)=>(b.pinned-a.pinned)||(b.created-a.created));
  const m=wpPop(anchor,`<div class="h">Share a waypoint</div>${wps.length?`<input class="field" placeholder="Find a waypoint" data-q>
    <div class="list">${wps.map(L=>`<button data-n="${esc(L.name)}"><b>${esc(L.name)}</b><small>${esc(L.body||"Space, "+L.system)}</small></button>`).join("")}</div>`
    :`<div class="muted" style="font-size:12.5px">You have no waypoints yet. Save one from a /showlocation first.</div>`}`);
  const q=m.querySelector("[data-q]"); if(q){ q.focus(); q.oninput=()=>{ const t=q.value.toLowerCase(); for(const b of m.querySelectorAll("[data-n]")) b.hidden=!b.textContent.toLowerCase().includes(t); }; }
  for(const b of m.querySelectorAll("[data-n]")) b.onclick=async()=>{ b.disabled=true; const T=$("so-text"), note=T?.value.trim()||"";
    const r=await api().share_waypoint(b.dataset.n,[to],note); if(!r.ok){ b.disabled=false; return toast(r.error); } m.close();
    if(note&&T){ S.so.draft[to]=""; T.value=""; T.style.height="auto"; }
    const msg=r.messages?.[to]; if(msg&&S.so.conv&&!S.so.conv.error&&S.so.open===to){ S.so.conv.messages.push(msg); soRenderMsgs(true); } else soLoadConv(true);
    toast(`Shared ${b.dataset.n}`); }; }
async function wpShareFriends(anchor,name){
  if(!S.so.st){ try{ const r=await api().social_get(false); if(r.signed_in===false) return toast("Sign in to your Quantum account to share waypoints with friends"); soApply?.(r); }catch{} }
  if(S.so.signed===false) return toast("Sign in to your Quantum account to share waypoints with friends");
  const fr=[...(S.so.st?.friends||[])].sort((a,b)=>(b.online-a.online)||a.name.localeCompare(b.name));
  const m=wpPop(anchor,`<div class="h">Share <b>${esc(name)}</b></div>${fr.length?`<div class="list">${fr.map(f=>`<label><input type="checkbox" value="${esc(f.id)}"><span>${esc(f.name)}</span>${f.online?`<i class="on"></i>`:""}</label>`).join("")}</div>
    <textarea class="field" rows="2" maxlength="500" placeholder="Add a note (optional)" data-note></textarea>
    <div class="row" style="justify-content:flex-end;gap:6px"><button class="btn small" data-x>Cancel</button><button class="btn small primary" data-go disabled>Send</button></div>`
    :`<div class="muted" style="font-size:12.5px">No friends yet. Add people in Social, then you can share waypoints with them.</div>`}`);
  const go=m.querySelector("[data-go]"); if(!go) return;
  const picked=()=>[...m.querySelectorAll("input:checked")].map(i=>i.value);
  m.onchange=()=>{ const n=picked().length; go.disabled=!n; go.textContent=n>1?`Send to ${n}`:"Send"; };
  m.querySelector("[data-x]").onclick=()=>m.close();
  go.onclick=async()=>{ go.disabled=true; const r=await api().share_waypoint(name,picked(),m.querySelector("[data-note]").value);
    if(!r.ok){ go.disabled=false; return toast(r.error); } m.close();
    toast(r.failed?`Shared with ${r.sent}, ${r.failed} didn't go through: ${r.error}`:`Shared ${name} with ${r.sent>1?r.sent+" friends":"your friend"}`); }; }

async function soSend(){ const T=$("so-text"), id=S.so.open; if(!T||!id) return; const body=T.value.trim(); if(!body) return;
  const ask=S.so.askCtx?.[id];             // asking a seller about a listing: the listing goes with the first message
  $("so-send").disabled=true; const r=await api().social_send(id,body,ask?{kind:"listing_ask",listing:ask.id}:null); const b=$("so-send"); if(b) b.disabled=false;
  if(!r.ok) return toast(r.error);
  if(ask){ delete S.so.askCtx[id]; const C=$("so-ctx"); if(C) C.innerHTML=""; }
  S.so.draft[id]=""; if(S.so.open===id&&$("so-text")){ $("so-text").value=""; $("so-text").style.height="auto"; }
  if(S.so.conv&&!S.so.conv.error&&S.so.open===id){ S.so.conv.messages.push(r.message); soRenderMsgs(true); } }

// =================================================================== Market: players' items and services (aUEC only)
// Browsing works signed out; selling, buying, trades and escrow need a Quantum account. The server is market.py.
S.pm={kind:"item",q:"",cat:"",sort:"new",page:0,data:null,view:"browse",listing:null,form:null,mine:null,esc:null,todo:0,filter:"todo",arm:null};
const PM_TAB={"pm-items":"item","pm-services":"service"};
// The same lists as the server (market.py), so the form and filters never come up empty
const PM_CATS={item:["Armor","Clothing","Commodities and cargo","Crafting","Food and drink","Gadgets and tools","Medical","Mining and salvage","Ship components","Vehicle weapons","Weapons","Other"],
  service:["Bounty hunting","Escort","Hauling and delivery","Medical","Mining","Protection","Refuelling","Salvage","Towing and repair","Training","Transport","Other"]};
// The kinds of service players offer on duty (dispatch.js) instead of as a listing. A listing already up keeps its category.
const PM_ONDUTY=["Medical","Towing and repair","Refuelling","Escort","Protection","Transport"];
const pmA=n=>`${Number(n||0).toLocaleString()} aUEC`;
const pmPrice=l=>l.unit==="quote"?`<span class="pm-price">Ask for a quote</span>`:`<span class="pm-price">${pmA(l.price)}${l.unit&&l.unit!=="each"?` <small>${esc(l.unit)}</small>`:""}</span>`;
const pmStars=r=>r&&r.stars!=null?`<span class="pm-star" title="${r.count} rating${r.count>1?"s":""}">★ ${r.stars} <span class="muted">(${r.count})</span></span>`:`<span class="muted">New seller</span>`;
const PM_ICON=`<svg viewBox="0 0 24 24"><path d="M4 9l2-5h12l2 5M4 9h16v11H4zM9 13h6"/></svg>`;
const pmPh=(url,cat)=>`<div class="pm-ph">${url?`<img src="${esc(url)}" alt="" loading="lazy" onerror="this.remove()">`:PM_ICON}${cat?`<span class="cat">${esc(cat)}</span>`:""}</div>`;
async function pmCall(path,body){ let r; try{ r=await api().pm(path,body===undefined?null:body); }catch(e){ r={ok:false,error:"Couldn't reach Quantum"}; } return r; }
function pmTodo(n){ S.pm.todo=n; const b=$("rail-pm-n"); if(b){ b.textContent=n; b.hidden=!n; } const c=$("c-pm-mine"); if(c){ c.textContent=n; c.hidden=!n; }
  if(S.pmTodoSeen!==undefined&&n>S.pmTodoSeen) toast("Marketplace: new request (Market › Listings › Requests)"); S.pmTodoSeen=n; }
function openPm(tab){ if(PM_TAB[tab]){ if(S.pm.kind!==PM_TAB[tab]){ S.pm.kind=PM_TAB[tab]; S.pm.cat=""; S.pm.page=0; S.pm.data=null; } if(!["listing","form"].includes(S.pm.view)||S.pm.listing?.kind!==S.pm.kind) S.pm.view="browse"; pmPane(); pmLoad(); }
  else if(tab==="pm-mine"){ if(S.pm.filter==="standing") S.pm.filter="todo"; S.pm.view="mine"; pmPane(); pmLoadMine(); pmLoadEsc(); }
  else if(tab==="pm-standing"){ S.pm.filter="standing"; S.pm.view="mine"; pmPane(); pmLoadMine(); }
  pmRender(); }

// ---- sidebar
function pmPane(){ const tab=S.tab, P=$("pane-"+tab); if(!P) return;
  if(dspOn()) return dspPane(P);                      // services on duty (dispatch.js); its Listings view is drawn here
  if(PM_TAB[tab]){ const svc=S.pm.kind==="service", cats=S.pm.data?.categories||PM_CATS[S.pm.kind].map(name=>({name,count:0}));
    const was=document.activeElement?.closest?.(".pm-q")&&P.contains(document.activeElement)?document.activeElement.selectionStart:null;      // typing: the box keeps the cursor when the results come in
    P.innerHTML=`${svc?`<div class="fbar">${dspNav()}</div>`:""}<div class="fbar"><input class="search pm-q" placeholder="${svc?"Search other services, e.g. hauling":"Search items, e.g. Arclight"}" value="${esc(S.pm.q)}" autocomplete="off" spellcheck="false" aria-label="Search ${svc?"services":"items"}">
        <div class="fchips" role="group" aria-label="Category">${[["","All",cats.reduce((a,c)=>a+c.count,0)],...cats.filter(c=>c.count||S.pm.cat===c.name).map(c=>[c.name,c.name,c.count])].map(([k,t,n])=>`<button type="button" class="fchip" data-pmcat="${esc(k)}" aria-pressed="${S.pm.cat===k}">${esc(t)}${n?` <small>${n}</small>`:""}</button>`).join("")}</div>
        <label class="fl"><span>Sort</span><select class="field pm-sort">${[["new","Newest"],["cheap","Lowest price"],["dear","Highest price"]].map(([v,t])=>`<option value="${v}" ${S.pm.sort===v?"selected":""}>${t}</option>`).join("")}</select></label>
        <button class="btn primary pm-new" data-pmnew="1">${svc?"+ Offer a service":"+ Sell an item"}</button></div>
      <div class="pm-ruleline"><b>aUEC only.</b> Real money (dollars, PayPal, gift cards) breaks Star Citizen's Terms of Service. Listings that ask for it are taken down.</div>
      ${S.pm.data?.error?`<div class="note" style="margin-top:10px;font-size:12.5px">${esc(S.pm.data.error)}</div>`:""}`;
    if(was!=null){ const q=P.querySelector(".pm-q"); q.focus(); try{ q.setSelectionRange(was,was); }catch(_){} }
    let t; P.querySelector(".pm-q").oninput=e=>{ S.pm.q=e.target.value; clearTimeout(t); t=setTimeout(()=>{ S.pm.page=0; S.pm.view="browse"; pmLoad(); },350); };
    P.querySelector(".pm-sort").onchange=e=>{ S.pm.sort=e.target.value; S.pm.page=0; S.pm.view="browse"; pmLoad(); };
    for(const r of P.querySelectorAll("[data-pmcat]")) r.onclick=()=>{ S.pm.cat=r.dataset.pmcat; S.pm.page=0; S.pm.view="browse"; pmPane(); pmLoad(); };
  } else if(tab==="pm-standing"){ const m=S.pm.mine, rt=m?.rating||{};
    P.innerHTML=m&&!m.error?`<div class="fbar pm-line"><b>${esc(m.me?.name||"You")}</b>${pmStars(m.rating)}${m.agent?`<span class="pm-badge esc">Escrow agent</span>`:m.me?.trusted?`<span class="pm-badge ok">Trusted</span>`:""}
        <span><b>${rt.sold||0}</b> sold</span><span><b>${rt.bought||0}</b> bought</span><span class="muted">After a trade, each side rates the other. Your rating shows on your listings and your profile.</span></div>`
      :m?.error?`<div class="note" style="font-size:12.5px">${esc(m.error)}</div>`:`<div class="muted">Loading…</div>`;
  } else if(tab==="pm-mine"){ const m=S.pm.mine, ts=m?.trades||[];
    const n={todo:ts.filter(pmNeedsMe).length,open:ts.filter(t=>["requested","accepted","escrow"].includes(t.status)).length,done:ts.filter(t=>!["requested","accepted","escrow"].includes(t.status)).length,listings:(m?.listings||[]).length};
    P.innerHTML=`<div class="fbar"><div class="fchips" role="group" aria-label="Show">${[["todo","Requests"],["open","Open trades"],["done","Finished trades"],["listings","My listings"],
        ...(S.pm.esc&&(S.pm.esc.is_agent||S.pm.esc.owner||S.pm.esc.trusted)?[["escrow",S.pm.esc.owner?"Escrow admin":S.pm.esc.is_agent?"Escrow agent":"Become an escrow agent"]]:[])].map(([k,t])=>`<button type="button" class="fchip" data-pmf="${k}" aria-pressed="${S.pm.filter===k}">${t}${n[k]?` <small>${n[k]}</small>`:""}</button>`).join("")}</div>
        <span class="spacer"></span><button class="btn primary" data-pmnewin="pm-items">+ Sell an item</button><button class="btn" data-pmnewin="pm-services">+ Offer a service</button></div>`;
    for(const r of P.querySelectorAll("[data-pmf]")) r.onclick=()=>{ S.pm.filter=r.dataset.pmf; S.pm.view="mine"; pmPane(); pmRender(); pmLoadMine(); };
  }
  for(const b of P.querySelectorAll("[data-pmnew]")) b.onclick=()=>pmNew();
  // From My Listings: open the right tab first, so an item is always listed under Items and a service under Services
  for(const b of P.querySelectorAll("[data-pmnewin]")) b.onclick=()=>{ document.querySelector(`.tab[data-tab="${b.dataset.pmnewin}"]`).click(); pmNew(); }; }
// ---- the header's numbers (the header across the top itself: SEC_TOP in panels.js)
function pmHeadSync(){ if(groupOf(S.tab)!=="exchange") return; const T=S.pm.tot||{}, rt=S.pm.mine?.rating, X=$("sec-extra");
  const stat=(v,t,go,c)=>`<button type="button" class="sec-stat" data-pmgo="${go}"><b class="${c||""}">${v}</b><span>${t}</span></button>`;
  const h=`${T.item!=null?stat(T.item.toLocaleString(),"Items for sale","pm-items"):""}${T.service!=null?stat(T.service.toLocaleString(),"Services","pm-services"):""}${stat(S.pm.todo||0,"Requests for you","pm-mine",S.pm.todo?"g":"")}${rt?.stars!=null?stat(`★ ${rt.stars}`,"Your rating","pm-standing"):""}`;
  if(X.innerHTML!==h) X.innerHTML=h; X.hidden=false; }
document.addEventListener("click",e=>{ const b=e.target.closest("[data-pmgo]"); if(!b) return; if(PM_TAB[b.dataset.pmgo]) S.pm.view="browse"; document.querySelector(`.tab[data-tab="${b.dataset.pmgo}"]`)?.click(); });
const pmNeedsMe=t=>["requested","accepted","escrow"].includes(t.status)&&t.actions.some(a=>a!=="cancel");

// ---- loading
async function pmLoad(){ const k=S.pm.kind, q=`browse?kind=${k}&sort=${S.pm.sort}&page=${S.pm.page}${S.pm.cat?"&cat="+encodeURIComponent(S.pm.cat):""}${S.pm.q.trim()?"&q="+encodeURIComponent(S.pm.q.trim()):""}`;
  S.pm.loading=true; if(S.pm.view==="browse") pmRender(); const r=await pmCall(q); S.pm.loading=false; if(S.pm.kind!==k) return;
  S.pm.data=r.ok?r:{error:r.error}; if(PM_TAB[S.tab]) pmPane();
  if(r.ok&&!S.pm.cat&&!S.pm.q.trim()){ S.pm.tot={...(S.pm.tot||{}),[k]:r.total}; 
    const o=k==="item"?"service":"item"; if(S.pm.tot[o]==null) pmCall(`browse?kind=${o}&sort=new&page=0`).then(x=>{ if(x.ok){ S.pm.tot[o]=x.total; if(S.pm.view==="browse") pmRender(); } }); }
 if(S.pm.view==="browse") pmRender(); }
async function pmLoadMine(){ const r=await pmCall("mine"); S.pm.mine=r.ok?r:{error:r.error,signed_in:r.signed_in}; if(r.ok) pmTodo(r.todo);
  if(S.tab==="pm-mine"||S.tab==="pm-standing"){ pmPane(); if(S.pm.view==="mine") pmRender(); } return r; }
async function pmLoadEsc(){ const r=await pmCall("escrow"); S.pm.esc=r.ok?r:{error:r.error,signed_in:r.signed_in}; if(S.tab==="pm-mine"){ pmPane(); if(S.pm.filter==="escrow") pmRender(); } }
async function pmOpen(id){ S.pm.view="listing"; S.pm.listing={loading:true,id}; pmRender(); const r=await pmCall(`listing?id=${id}`);
  S.pm.listing=r.ok?{...r.listing,_min:r.escrow_min,_fee:r.escrow_fee}:{error:r.error}; S.pm.buy={qty:1,escrow:false,agent:"",note:""};
  S.pm.reporting=!!S.pmReportNext&&r.ok&&!r.listing.mine; S.pmReportNext=false;
  if(r.ok&&r.listing.escrow_ok&&!S.pm.esc) pmCall("escrow").then(x=>{ if(x.ok){ S.pm.esc=x; if(S.pm.view==="listing") pmRender(); } });
  pmRender(); }

// ---- main area
function pmRender(){ const P=$("pm-panel"); if(!P||!S.tab?.startsWith("pm-")) return;
  if(dspOn()){ pmHeadSync(); colsSync(); return dspRender(); }
  const v=S.pm.view; pmHeadSync(); colsSync(); P.innerHTML=(v==="listing"?pmListingHtml():v==="form"?pmFormHtml():v==="mine"?pmMineHtml():v==="escrow"?pmEscHtml():pmBrowseHtml());
  pmWire(P);
  if(v==="listing"&&S.pm.listing&&!S.pm.listing.loading&&!S.pm.listing.error){ pmFillSpecs(S.pm.listing); if(S.pm.listing.mine) pmDoingFill(S.pm.listing); }
  if(v==="listing"||v==="browse") pmSharpen(P,v==="listing"?[S.pm.listing]:S.pm.data?.listings||[]); }
// ---- Sharper listing pictures. A listing made from a Gear item used to be sent with Gear's small copy of its picture, which
// blurs when it's shown large. When a small photo turns out to be that same picture (same item, same shape), the wiki's
// large one is shown instead. A seller's own photo is never swapped; on the listing's page it's just not blown up.
const pmSize=u=>new Promise(res=>{ const im=new Image(); im.referrerPolicy="no-referrer"; im.onload=()=>res({url:u,w:im.naturalWidth,h:im.naturalHeight}); im.onerror=()=>res(null); im.src=u; });
S.pmHi=S.pmHi||{};
function pmGearBig(i){ return S.pmHi[i.name]=S.pmHi[i.name]||(async()=>{ const web=u=>typeof u==="string"&&u.startsWith("https://");
  let u=i.image||S.gpics?.[i.name]; if(!web(u)) u=await api().gear_image(i.name).catch(()=>null);
  let best=web(u)?await pmSize(u):null; const small=best;
  if(best&&best.w<1280){ const r=await hiFind(u,best.w,1280).catch(()=>null); if(r?.url) best=await pmSize(r.url)||best; }
  if(!best||best.w<1000){ const v=(await api().gear_images([i.name],1600).catch(()=>null))?.[i.name], x=web(v)?await pmSize(v):null; if(x&&(!best||x.w>best.w*1.15)) best=x; }
  return best?{...best,ar:(small||best).w/(small||best).h}:null; })(); }
function pmSharpen(P,L){ const wide=S.pm.view==="listing";
  for(const l of L){ if(!l?.photo||l.loading||l.error) continue; const im=wide?P.querySelector(".pm-detail .pm-ph img"):P.querySelector(`[data-pmopen="${l.id}"] .qc-ph img`); if(!im) continue;
    const go=async()=>{ const w=im.naturalWidth, h=im.naturalHeight, box=im.parentElement; if(!w||!im.isConnected||im.dataset.big) return;
      if(wide){ box.style.setProperty("--ph",`url("${l.photo.replace(/["\\\n]/g,encodeURIComponent)}")`); box.style.setProperty("--phw",Math.round(w*1.25/(window.devicePixelRatio||1))+"px"); }
      if(l.kind!=="item"||w>=1000||(!wide&&im.clientWidth*(window.devicePixelRatio||1)<=w*1.1)) return;
      if(l._big===undefined) l._big=(async()=>{ const g=await pmGearFor(l).catch(()=>null); if(!g||!g.linked&&!String(l.title).toLowerCase().includes(g.i.name.toLowerCase())) return null;
        const b=await pmGearBig(g.i).catch(()=>null); return b&&b.w>w*1.15&&Math.min(Math.abs(b.ar/(w/h)-1),Math.abs(b.w/b.h/(w/h)-1))<.02?b:null; })();
      const b=await l._big; if(!b||!im.isConnected) return; im.dataset.big="1"; im.referrerPolicy="no-referrer"; im.src=b.url;
      if(wide){ box.style.setProperty("--ph",`url("${b.url.replace(/["\\\n]/g,encodeURIComponent)}")`); box.style.setProperty("--phw",Math.round(b.w*1.25/(window.devicePixelRatio||1))+"px"); } };
    if(im.complete) go(); else im.addEventListener("load",go,{once:true}); } }
const pmSignIn=what=>`<div class="so-land"><svg viewBox="0 0 24 24"><path d="M4 9l2-5h12l2 5M4 9h16v11H4zM9 13h6"/></svg><h2>Sign in to ${what}</h2><div>The marketplace goes with your Quantum account.</div><button class="btn primary" style="margin-top:14px" onclick="openProfileView('overview')">Sign in</button></div>`;
function pmBrowseHtml(){ const d=S.pm.data, svc=S.pm.kind==="service";
  const head=`<div class="pm-top"><h2>${S.pm.cat?esc(S.pm.cat):svc?"Other services":"Items for sale"}</h2><span class="muted">${d&&!d.error?`${d.total} listing${d.total===1?"":"s"}`:""}${S.pm.q.trim()?` matching “${esc(S.pm.q.trim())}”`:""}</span></div>`;
  if(!d) return head+`<div class="so-empty">Loading…</div>`;
  if(d.error) return head+`<div class="note">${esc(d.error)}</div>`;
  if(!d.listings.length) return head+`<div class="so-land"><svg viewBox="0 0 24 24"><path d="M4 9l2-5h12l2 5M4 9h16v11H4zM9 13h6"/></svg><h2>Nothing here yet</h2><div>${svc?"Offer hauling, mining, salvage, bounty hunting, training and more.":"Be the first to list something for sale."}</div><button class="btn primary" style="margin-top:14px" data-pmnew="1">${svc?"Offer a service":"Sell an item"}</button></div>`;
  return head+`<div class="qgrid">${d.listings.map(l=>`<article class="ogx-card qc" data-pmopen="${l.id}"><div class="qc-ph ph-g">${l.photo?`<img src="${esc(l.photo)}" alt="" loading="lazy" onerror="this.remove()">`:`<span class="pm-noph">${PM_ICON}</span>`}</div>
      ${l.mine?"":`<div class="qc-bt"><button class="wish-btn pm-flag2" data-pmflag="${l.id}" title="Report this ${l.kind==="service"?"service":"listing"}" aria-label="Report">⚑</button></div>`}
      <div class="qc-tx"><div class="qc-t"><div><h4><button type="button" class="pt-a">${esc(l.title)}</button></h4><small>${esc(l.category||"")}</small></div></div>
        <div class="pm-cp">${pmPrice(l)}${(l.kind==="item"&&l.qty>1)||l.location?`<span class="muted">${[l.location?esc(l.location):"",l.kind==="item"&&l.qty>1?`${l.qty.toLocaleString()} available`:""].filter(Boolean).join(", ")}</span>`:""}</div>
        <div class="pm-meta">${soAv(l.seller)}<span>${esc(l.seller.name)}</span>${pmStars(l.seller.rating)}</div></div></article>`).join("")}</div>
    ${d.pages>1?`<div class="row" style="justify-content:center;gap:8px;margin-top:16px"><button class="btn small" data-pmpage="-1" ${d.page<1?"disabled":""}>Previous</button><span class="muted">Page ${d.page+1} of ${d.pages}</span><button class="btn small" data-pmpage="1" ${d.page+1>=d.pages?"disabled":""}>Next</button></div>`:""}`; }
function pmListingHtml(){ const l=S.pm.listing, back=`<div class="row" style="gap:8px;margin-bottom:14px">${wlBackBtn("pm-items",true)}<button class="btn small ghost" data-pmback="1">← Back to ${!PM_TAB[S.tab]?S.pm.filter==="listings"?"my listings":"my trades":l?.kind==="service"?"services":"items"}</button></div>`;
  if(!l||l.loading) return back+`<div class="so-empty">Loading…</div>`; if(l.error) return back+`<div class="note">${esc(l.error)}</div>`;
  const s=l.seller, b=S.pm.buy||{}, qty=Math.max(1,Math.min(l.qty||1,+b.qty||1)), total=l.price*(l.kind==="item"?qty:1), escOk=l.unit!=="quote"&&total>=l._min;
  const agents=(S.pm.esc?.agents||[]).filter(a=>a.id!==s.id);
  let side;
  if(l.mine) side=`<div class="pm-box"><div class="k">Your listing</div><div>${l.status==="active"?`Up until ${new Date(l.expires*1000).toLocaleDateString([], {day:"numeric",month:"short"})}`:`<span class="pm-badge warn">${esc(l.status)}</span>`}${pmEnds(l)?` · <span class="pm-badge warn">${pmEnds(l)}</span>`:""}${l.open_trades?` · <a data-pmgo="pm-mine" style="cursor:pointer;text-decoration:underline">${l.open_trades} open trade${l.open_trades>1?"s":""}</a>`:""}</div>
      <div class="pm-acts"><button class="btn small" data-pmedit="1">Edit</button>${pmEnds(l)?`<button class="btn small primary" data-pmrenew="1">Renew for 30 days</button>`:""}${l.status==="active"?`<button class="btn small ghost" data-pmclose="1">Close listing</button>`:`<button class="btn small primary" data-pmrenew="1">Re-list</button>`}
        <button class="btn small danger" data-pmdel="1" ${l.open_trades?`disabled title="Finish or cancel its open trades first"`:""}>Delete</button></div>
        ${l.delErr?`<div style="color:#ffb3b3;font-size:12.5px">Couldn't delete it: ${esc(l.delErr)}</div>`:""}</div>`;
  else if(l.status!=="active") side=`<div class="pm-box"><span class="pm-badge warn">This listing is ${esc(l.status)}</span></div>`;
  else side=`<div class="pm-box"><div class="k">${l.kind==="service"?"Request this service":"Buy"}</div>
      ${l.kind==="item"?`<label class="row" style="gap:8px;font-size:13px">Amount <input class="field" type="number" min="1" max="${l.qty}" value="${qty}" data-pmqty="1" style="width:110px"> <span class="muted">of ${l.qty.toLocaleString()}</span></label>`:""}
      ${l.unit!=="quote"?`<div class="pm-total"><span>Total</span><b>${pmA(total+(b.escrow&&escOk?l._fee:0))}</b></div>`:`<div class="muted" style="font-size:12.5px">The seller quotes a price for your job. Say what you need below.</div>`}
      ${escOk?`<label class="pm-chk"><input type="checkbox" data-pmesc="1" ${b.escrow?"checked":""}><span>Add escrow <span class="muted">(optional, +${pmA(l._fee)} paid by you)</span><br><span class="muted" style="font-size:12px">The agent holds the item and your aUEC until both of you have what you agreed.</span></span></label>
        ${b.escrow?`<select class="field" data-pmagent="1"><option value="">Any available agent</option>${agents.map(a=>`<option value="${a.id}" ${String(b.agent)===String(a.id)?"selected":""}>${esc(a.name)} · ${a.completed} completed</option>`).join("")}</select>`:""}`:""}
      <textarea class="field" rows="3" maxlength="500" data-pmnote="1" placeholder="${l.kind==="service"?"What you need, where and when":"Message to the seller (optional): where to meet, when…"}">${esc(b.note||"")}</textarea>
      <button class="btn primary" data-pmbuy="1">${l.kind==="service"?"Send request":"Ask to buy"}</button>
      <button class="btn" data-pmmsg="1">Message ${esc(s.name)}</button>
      <div class="muted" style="font-size:11.5px;line-height:1.45">Nothing is paid through Quantum: you meet in game and trade there. The seller accepts or declines first.</div></div>`;
  return back+`<div class="pm-detail"><div class="pm-dm"><div class="pm-dp">${pmPh(l.photo,l.category)}</div><div class="pm-dt"><h2>${esc(l.title)}</h2><div>${pmPrice(l)}${l.kind==="item"?` <span class="muted" style="font-size:13px">· ${l.qty.toLocaleString()} available</span>`:""}</div>
      <div class="row" style="gap:6px;margin-top:8px;flex-wrap:wrap">${l.location?`<span class="pm-badge">◆ ${esc(l.location)}</span>`:""}<span class="pm-badge">${esc(l.category)}</span>${l.escrow_ok&&l.unit!=="quote"?`<span class="pm-badge esc">Escrow available</span>`:""}<span class="pm-badge">Listed ${soAgo(l.created)}</span></div>
      <div class="pm-desc">${esc(l.description||"No description.")}</div>
      ${l.kind==="item"?`<div id="pm-specs"></div>`:""}
      ${!l.mine?`<button class="btn small ghost" data-pmreport="1">⚑ Report this ${l.kind==="service"?"service":"listing"}</button>`:""}
      ${S.pm.reporting?`<div class="pm-box" style="margin-top:10px"><div class="k">Report</div><select class="field" data-pmrr="1">${[["real_money","Real-money trade"],["scam","Scam or fraud"],["offensive","Offensive"],["wrong_category","Wrong category"],["other","Something else"]].map(([v,t])=>`<option value="${v}">${t}</option>`).join("")}</select>
        <textarea class="field" rows="2" maxlength="500" data-pmrn="1" placeholder="Anything we should know (optional)"></textarea><div class="pm-acts"><button class="btn small danger" data-pmrsend="1">Send report</button><button class="btn small ghost" data-pmreport="1">Cancel</button></div></div>`:""}
      ${S.pm.esc?.owner&&!l.mine?`<div style="margin-top:10px"><button class="btn small danger" data-pmtake="1">Take down (owner)</button></div>`:""}</div></div>
    <div style="display:flex;flex-direction:column;gap:12px">${side}
      ${l.mine?pmDoingHtml(l):`<div class="pm-box"><div class="k">${l.kind==="service"?"Provider":"Seller"}</div><div class="pm-seller">${soAv(s,true)}<div class="who"><b class="up-name" data-upid="${esc(s.id||"")}" title="View profile">${esc(s.name)}</b><small>${pmStars(s.rating)} · ${s.rating?.sold||0} sold</small></div></div>
        <div class="row" style="gap:6px;flex-wrap:wrap">${s.trusted?`<span class="pm-badge ok">Trusted datarunner</span>`:""}${s.agent?`<span class="pm-badge esc">Escrow agent</span>`:""}${s.uex?`<span class="pm-badge">UEX: ${esc(s.uex)}</span>`:""}${s.org?`<span class="pm-badge">${esc(s.org)}</span>`:""}</div></div>`}</div></div>`; }
function pmFormHtml(){ const f=S.pm.form, svc=f.kind==="service", cats=((svc?S.pm.mine?.service_cats:S.pm.mine?.item_cats)||PM_CATS[f.kind]).filter(c=>!svc||!PM_ONDUTY.includes(c)||c===f.category);
  if(S.pm.mine&&S.pm.mine.signed_in===false) return pmSignIn("sell on the marketplace");
  const units=svc?[["per job","Per job"],["per hour","Per hour"],["per SCU","Per SCU"],["per trip","Per trip"],["quote","Ask for a quote"]]:[];
  return `<button class="btn small ghost" data-pmback="1" style="margin-bottom:14px">← Cancel</button><div class="pm-top"><h2>${f.id?"Edit listing":svc?"Offer a service":"Sell an item"}</h2></div>
    <div class="pm-form">
      ${svc?`<div class="wide note">Medics, towing, refueling, escorts, taxis and rentals have their own page now. <a data-dspview="desk" style="cursor:pointer;text-decoration:underline">Offer one of those on duty</a> instead.</div>`:pmLinkHtml(f)}
      <label class="wide">Title<input class="field" data-pmf="title" maxlength="80" value="${esc(f.title||"")}" placeholder="${svc?"e.g. Hauling up to 700 SCU":"e.g. Arclight pistol, Grade A quantum drive"}"></label>
      ${svc?"":`<div class="wide pm-demand" id="pm-demand" hidden></div>`}
      <label>Category<select class="field" data-pmf="category">${cats.map(c=>`<option ${f.category===c?"selected":""}>${esc(c)}</option>`).join("")}</select></label>
      <label>Location<input class="field" data-pmf="location" maxlength="80" value="${esc(f.location||"")}" placeholder="${svc?"e.g. Stanton, Pyro":"e.g. Area 18"}"></label>
      <label>Price in aUEC<input class="field" data-pmf="price" inputmode="numeric" value="${f.unit==="quote"?"":esc(f.price??"")}" ${f.unit==="quote"?"disabled placeholder='Quoted per job'":"placeholder='e.g. 45000'"}></label>
      ${svc?`<label>Priced<select class="field" data-pmf="unit">${units.map(([v,t])=>`<option value="${v}" ${f.unit===v?"selected":""}>${t}</option>`).join("")}</select></label>`
        :`<label>Amount for sale<input class="field" data-pmf="qty" type="number" min="1" value="${esc(f.qty??1)}"></label>`}
      ${svc?"":`<div class="wide pm-price-help" id="pm-price-help" hidden></div>`}
      <label class="wide">Description<textarea class="field" data-pmf="description" maxlength="3000" placeholder="${svc?"What you offer, your ships and crew, when you're available…":"Condition, grade, where to pick it up…"}">${esc(f.description||"")}</textarea></label>
      <div class="wide"><div class="pm-photo">${pmPh(f.photoData||f.photo)}<div style="display:flex;flex-direction:column;gap:6px"><b style="font-size:12.5px">Photo</b><span class="muted" style="font-size:12px">One picture. A screenshot from the game works best.</span>
        <div class="pm-acts"><button class="btn small" type="button" data-pmpick="1">${f.photoData||f.photo?"Change photo":"Add a photo"}</button>${f.photoData||f.photo?`<button class="btn small ghost" type="button" data-pmnophoto="1">Remove</button>`:""}</div>
        <input type="file" accept="image/png,image/jpeg,image/webp" data-pmfile="1" hidden></div></div></div>
      <div class="wide pm-rule" style="margin:0"><b>aUEC only.</b> Real money transactions are prohibited (dollars, PayPal, gift cards). These types of transactions break Star Citizen's Terms of Service. Listings which request this type of transaction will be taken down.</div>
      <div class="wide pm-acts"><button class="btn primary" data-pmsave="1" ${S.pm.saving?"disabled":""}>${S.pm.saving?"Saving…":f.id?"Save changes":"Publish listing"}</button>${S.pm.formErr?`<span style="color:#ffb3b3;font-size:12.5px">${esc(S.pm.formErr)}</span>`:""}</div></div>`; }
const PM_ACT={accept:["Accept","primary"],decline:["Decline","ghost"],cancel:["Cancel trade","ghost"],done:["Mark as done","primary"],
  item_in:["Item received from seller","primary"],pay_in:["Payment received from buyer","primary"],release:["Hand over and complete","primary"],refund:["Cancel and return everything","danger"]};
function pmReviewForm(t,other){ const r=S.pm.rev?.[t.id]||{tags:[...(t.my_review?.tags||[])],note:t.my_review?.note||"",open:!(t.my_review?.note||t.my_review?.tags?.length)};
  (S.pm.rev=S.pm.rev||{})[t.id]=r;
  if(!r.open) return `<div class="pm-review-done"><span class="muted" style="font-size:12px">Your review${r.tags.length?`: ${r.tags.map(esc).join(" · ")}`:""}${r.note?` · “${esc(r.note)}”`:""}</span> <a data-pmrevedit="${t.id}" style="cursor:pointer;font-size:12px;text-decoration:underline">Change</a></div>`;
  return `<div class="pm-review"><div class="pm-tags">${(t.review_tags||[]).map(x=>`<button type="button" class="chip ${r.tags.includes(x)?"on":""}" data-pmrevtag="${esc(x)}" data-pmt="${t.id}">${esc(x)}</button>`).join("")}</div>
    <textarea class="field" rows="2" maxlength="300" data-pmrevnote="${t.id}" placeholder="A few words about trading with ${esc(other?.name||"them")} (optional)">${esc(r.note)}</textarea>
    <div class="pm-acts"><button class="btn small primary" data-pmrevsave="${t.id}">Post review</button><span class="muted" style="font-size:11.5px">Shown on ${esc(other?.name||"their")}'s profile with your name.</span></div></div>`; }
function pmStarsLine(rt){ if(!rt||rt.stars==null) return `<span class="muted">No ratings yet</span>`;
  return `${pmStars(rt)}${rt.as_seller?` <span class="muted" style="font-size:12px">· as seller ★ ${rt.as_seller.stars} (${rt.as_seller.count})</span>`:""}${rt.as_buyer?` <span class="muted" style="font-size:12px">· as buyer ★ ${rt.as_buyer.stars} (${rt.as_buyer.count})</span>`:""}`; }
function pmReviewsHtml(rt,list){ return `<div style="margin-bottom:8px">${pmStarsLine(rt)}${rt?.sold||rt?.bought?` <span class="muted" style="font-size:12px">· ${rt.sold||0} sold, ${rt.bought||0} bought</span>`:""}</div>
  ${rt?.tags?.length?`<div class="pm-tags" style="margin-bottom:8px">${rt.tags.map(([x,n])=>`<span class="chip">${esc(x)} <b>${n}</b></span>`).join("")}</div>`:""}
  ${(list||[]).map(v=>`<div class="pm-rev"><div class="row" style="gap:8px;align-items:center">${soAv(v.by)}<b class="up-name" data-upid="${esc(v.by?.id||"")}">${esc(v.by?.name||"")}</b><span style="color:#f2c14e">${"★".repeat(v.stars)}<span style="color:var(--line-2)">${"★".repeat(5-v.stars)}</span></span><span class="muted" style="font-size:12px;margin-left:auto">${v.as==="seller"?"Sold":"Bought"}: ${esc(v.title||"")} · ${soAgo(v.at)}</span></div>
    ${v.tags.length?`<div class="pm-tags" style="margin:4px 0 0 34px">${v.tags.map(x=>`<span class="chip">${esc(x)}</span>`).join("")}</div>`:""}${v.note?`<div style="margin:4px 0 0 34px;font-size:13px">“${esc(v.note)}”</div>`:""}</div>`).join("")||`<div class="muted" style="font-size:13px">No reviews yet.</div>`}`; }
function pmTradeHtml(t){ const other=t.role==="buyer"?t.seller:t.role==="seller"?t.buyer:null;
  const who=t.role==="buyer"?`Buying from <b>${esc(t.seller.name)}</b>`:t.role==="seller"?`Selling to <b>${esc(t.buyer.name)}</b>`:`Escrow for <b>${esc(t.seller.name)}</b> → <b>${esc(t.buyer.name)}</b>`;
  const stLabel={requested:["Waiting for the seller",""],accepted:["Meet in game","esc"],escrow:["In escrow","esc"],completed:["Complete","ok"],declined:["Declined","bad"],cancelled:["Cancelled","bad"],expired:["Expired","warn"]}[t.status]||[t.status,""];
  const steps=t.escrow?[["Requested",1],["Accepted",t.status!=="requested"],[`Item with ${t.agent?.name||"agent"}`,t.item_in],[`aUEC with ${t.agent?.name||"agent"}`,t.pay_in],["Complete",t.status==="completed"]]
    :[["Requested",1],["Accepted",t.status!=="requested"],["Buyer done",t.buyer_done],["Seller done",t.seller_done],["Complete",t.status==="completed"]];
  const live=["requested","accepted","escrow"].includes(t.status), cur=live?steps.findIndex(s=>!s[1]):-1;
  const msg=[other,...(t.role!=="agent"&&t.agent?[t.agent]:[]),...(t.role==="agent"?[t.buyer,t.seller]:[])].filter(Boolean);
  const hint=t.status==="requested"&&t.role==="seller"?"They're asking to buy. Accept to arrange the trade in game.":
    t.status==="accepted"?"Meet in game and trade. Each of you marks it done afterwards.":
    t.status==="escrow"&&t.role==="seller"&&!t.item_in?`Hand the item to ${esc(t.agent?.name)} in game.`:
    t.status==="escrow"&&t.role==="buyer"&&!t.pay_in?`Pay ${esc(t.agent?.name)} ${pmA(t.total+t.fee)} in game (price + escrow fee).`:
    t.status==="escrow"&&t.role==="agent"?(t.item_in&&t.pay_in?`Give the item to ${esc(t.buyer.name)} and ${pmA(t.total)} to ${esc(t.seller.name)}, then complete it.`:"Collect the item from the seller and the payment from the buyer."):"";
  return `<div class="pm-trade ${pmNeedsMe(t)?"todo":""}">${pmPh(t.photo)}<div style="min-width:0">
    <h3>${esc(t.title)}<span class="pm-badge ${stLabel[1]}">${stLabel[0]}</span>${t.escrow?`<span class="pm-badge esc">Escrow</span>`:""}</h3>
    <div class="sub">${who} · ${t.kind==="item"?`${t.qty} × `:""}${t.total?pmA(t.total):"Price to agree"}${t.fee?` + ${pmA(t.fee)} escrow fee`:""} · ${soAgo(t.updated)}</div>
    ${t.note?`<div class="muted" style="font-size:12.5px;margin-bottom:6px">“${esc(t.note)}”</div>`:""}
    ${live||t.status==="completed"?`<div class="pm-steps">${steps.map((s,i)=>`<span class="${s[1]?"on":i===cur?"cur":""}">${s[1]?"✓ ":""}${esc(s[0])}</span>`).join("")}</div>`:""}
    ${hint?`<div style="font-size:12.5px;margin-bottom:8px">${hint}</div>`:""}
    <div class="pm-acts">${t.actions.filter(a=>a!=="rate").map(a=>`<button class="btn small ${PM_ACT[a][1]}" data-pmact="${a}" data-pmt="${t.id}">${PM_ACT[a][0]}</button>`).join("")}
      ${msg.map(p=>`<button class="btn small ghost" data-pmchat="${p.id}">Message ${esc(p.name)}</button>`).join("")}
      ${t.actions.includes("rate")?`<span class="pm-rate" title="Rate ${esc(other?.name||"")}">${[1,2,3,4,5].map(n=>`<button data-pmrate="${n}" data-pmt="${t.id}" class="${(t.my_rating||0)>=n?"on":""}">★</button>`).join("")}</span><span class="muted" style="font-size:12px">${t.my_rating?(t.my_review?.note||t.my_review?.tags?.length?"Thanks for your review":"Thanks for rating"):"Rate "+esc(other?.name||"them")}</span>`:""}</div>
    ${t.actions.includes("rate")&&t.my_rating?pmReviewForm(t,other):t.actions.includes("rate")&&t.status==="completed"?`<div class="pm-review-ask">How did it go with <b>${esc(other?.name||"them")}</b>? Your stars and a few words help other players know who to trade with.</div>`:""}
    <details class="pm-log"><summary>History</summary>${t.log.map(x=>`<div>${new Date(x.at*1000).toLocaleString([], {day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})} · ${esc([t.buyer,t.seller,t.agent].find(p=>p&&p.id===x.who)?.name||"")}: ${esc(x.text)}</div>`).join("")}</details></div></div>`; }
function pmMineHtml(){ const m=S.pm.mine; if(!m) return `<div class="so-empty">Loading…</div>`;
  if(m.signed_in===false||m.error==="Sign in to your Quantum account first.") return pmSignIn("trade on the marketplace");
  if(m.error) return `<div class="note">${esc(m.error)}</div>`;
  const f=S.pm.filter, open=t=>["requested","accepted","escrow"].includes(t.status);
  if(f==="escrow") return pmEscHtml();
  if(f==="standing") return pmStandingHtml(m);
  if(f==="listings") return pmMyListHtml(m.listings);
  const ts=m.trades.filter(f==="todo"?pmNeedsMe:f==="open"?open:t=>!open(t));
  const title={todo:"Requests",open:"Open trades",done:"Finished trades"}[f];
  return `<div class="pm-top"><h2>${title}</h2><span class="muted">${ts.length}</span></div>`+(ts.length?ts.map(pmTradeHtml).join(""):`<div class="so-empty">${f==="todo"?"No requests right now. Trades waiting on you (to accept, confirm or hand over) show up here.":"No trades here yet."}</div>`); }
// Your listings: found by name, sorted, by where they stand, and all renewed at once
const PM_ST={active:"Up",expired:"Ran out",sold:"Sold",closed:"Closed"};
const PM_MLS={recent:["Recently changed",()=>0],soon:["Runs out soonest",(a,b)=>(b.status==="active")-(a.status==="active")||a.expires-b.expires],dear:["Highest price",(a,b)=>b.price-a.price],cheap:["Lowest price",(a,b)=>a.price-b.price],views:["Most looked at",(a,b)=>(b.views||0)-(a.views||0)],name:["Name",(a,b)=>a.title.localeCompare(b.title)]};
const pmRenewable=()=>(S.pm.mine?.listings||[]).filter(l=>l.status==="active"||l.status==="expired");
function pmMyListHtml(L){ const o=S.pm.ml=S.pm.ml||{q:"",sort:"recent",st:""}, n=k=>L.filter(l=>l.status===k).length; if(o.st&&!n(o.st)) o.st="";
  if(!L.length) return `<div class="pm-top"><h2>My listings</h2></div><div class="so-empty">You haven't listed anything yet.</div>`;
  return `<div class="pm-top"><h2>My listings</h2><span class="muted">${L.length}</span>${pmRenewable().length>1?`<button class="btn small primary" style="margin-left:auto" data-pmrenewall="1" title="30 more days for every listing that's up or has run out">Renew all</button>`:""}</div>
    ${L.length>1?`<div class="fbar pm-mlbar"><input class="search" data-pmlq="1" placeholder="Search my listings" value="${esc(o.q)}" aria-label="Search my listings" autocomplete="off" spellcheck="false">
      <div class="fchips" role="group" aria-label="Show">${[["","All",L.length],...Object.entries(PM_ST).map(([k,t])=>[k,t,n(k)]).filter(x=>x[2])].map(([k,t,c])=>`<button type="button" class="fchip" data-pmlst="${k}" aria-pressed="${o.st===k}">${t} <small>${c}</small></button>`).join("")}</div>
      <label class="fl"><span>Sort</span><select class="field" data-pmlsort="1">${Object.entries(PM_MLS).map(([k,[t]])=>`<option value="${k}" ${o.sort===k?"selected":""}>${t}</option>`).join("")}</select></label></div>`:""}
    <div id="pm-mygrid">${pmMyGridHtml(L)}</div>`; }
function pmMyGridHtml(L){ const o=S.pm.ml, words=o.q.toLowerCase().split(/\s+/).filter(Boolean);
  const R=L.filter(l=>(!o.st||l.status===o.st)&&words.every(w=>`${l.title} ${l.category} ${l.location||""}`.toLowerCase().includes(w))).sort(PM_MLS[o.sort][1]);
  return R.length?`<div class="pm-mylist">${R.map(l=>`<div class="pm-mini" data-pmopen="${l.id}">${pmPh(l.photo)}<div class="who"><b>${esc(l.title)}</b><small>${l.unit==="quote"?"Quote":pmA(l.price)} · ${l.status==="active"?`${l.kind==="item"?l.qty+" left":"up"}`:esc((PM_ST[l.status]||l.status).toLowerCase())}${l.views?` · ${plural(l.views,"view")}`:""}</small>${pmEnds(l)?`<span class="pm-badge warn">${pmEnds(l)}</span>`:""}</div>${pmEnds(l)||l.status==="expired"?`<button class="btn small primary" data-pmrenewid="${l.id}">Renew</button>`:""}</div>`).join("")}</div>`:`<div class="so-empty">None of your listings match that.</div>`; }
function pmMyWire(P){ const o=S.pm.ml, grid=()=>{ const g=$("pm-mygrid"); if(g){ g.innerHTML=pmMyGridHtml(S.pm.mine?.listings||[]); pmWire(g); } };
  const q=P.querySelector("[data-pmlq]"); if(q) q.oninput=()=>{ o.q=q.value; grid(); };
  const so=P.querySelector("[data-pmlsort]"); if(so) so.onchange=()=>{ o.sort=so.value; grid(); };
  for(const b of P.querySelectorAll("[data-pmlst]")) b.onclick=()=>{ o.st=b.dataset.pmlst; for(const x of P.querySelectorAll("[data-pmlst]")) x.setAttribute("aria-pressed",String(x===b)); grid(); };
  const all=P.querySelector("[data-pmrenewall]"); if(all) all.onclick=async()=>{ const L=pmRenewable(), out=L.filter(l=>l.status==="expired").length;
    if(!await qConfirm({title:`Renew all ${L.length} listings?`,text:`They stay up for 30 days from today.${out?` That puts ${out===1?"the one":`the ${out}`} that ran out back up too.`:""}`,ok:"Renew all"})) return;
    all.disabled=true; const r=await pmCall("renew",{ids:L.map(l=>l.id)}); all.disabled=false;
    if(r.renewed==null) return toast(r.status==="not_found"?"The Quantum server needs its update before it can renew them all":r.error);
    toast(`${plural(r.renewed,"listing")} renewed. They're up for 30 days from today${r.skipped?`. ${r.skipped} couldn't be renewed`:""}`); S.pm.data=null; pmLoadMine(); }; }
// Your standing as a trader: what other players see when they decide whether to trade with you
function pmStandingHtml(m){ const rt=m.rating||{}, me=m.me||{};
  const badge=(ok,label,why)=>`<div class="pm-trust ${ok?"on":""}"><span>${ok?"✓":"·"}</span><div><b>${label}</b><small>${why}</small></div></div>`;
  const done=(m.trades||[]).filter(t=>t.status==="completed"&&t.actions.includes("rate")&&!t.my_rating).length;
  // Your own picture and name at the top of the Rating box, as other players see it
  const sm=S.so?.st?.me||{}, nm=me.name||sm.name||(typeof pfName==="function"?pfName():"")||"",
    av=me.avatar||sm.avatar||(typeof pfPhoto==="function"?pfPhoto():null)||null;
  return `<div class="pm-top"><h2>Your standing</h2><span class="muted">What other players see on your listings and profile</span></div>
    <div class="pm-standing">
      <div class="pm-box"><div class="pm-rhead">${soAv({name:nm,avatar:av},true)}<div><div class="k">Rating</div>${nm?`<b>${esc(nm)}</b>`:""}</div></div><div class="pm-big">${rt.stars!=null?`<b>${rt.stars}</b><span style="color:#f2c14e">★</span><span class="muted">from ${plural(rt.count,"rating")}</span>`:`<span class="muted">No ratings yet: finish a trade and ask them to rate you.</span>`}</div>
        <div class="pm-split"><div><span>As a seller</span><b>${rt.as_seller?`★ ${rt.as_seller.stars} <small class="muted">(${rt.as_seller.count})</small>`:"–"}</b></div><div><span>As a buyer</span><b>${rt.as_buyer?`★ ${rt.as_buyer.stars} <small class="muted">(${rt.as_buyer.count})</small>`:"–"}</b></div>
          <div><span>Sold</span><b>${rt.sold||0}</b></div><div><span>Bought</span><b>${rt.bought||0}</b></div></div>
        ${rt.tags?.length?`<div class="pm-tags" style="margin-top:10px">${rt.tags.map(([x,n])=>`<span class="chip">${esc(x)} <b>${n}</b></span>`).join("")}</div>`:""}</div>
      <div class="pm-box"><div class="k">Trust</div>
        ${badge(true,"Quantum account","Signed in: every trade and review is tied to your account")}
        ${badge(!!me.trusted,"Trusted datarunner",me.trusted?"Earned by accurate price reports through Quantum":"Earned by sending accurate prices to UEX through Quantum")}
        ${badge(!!m.agent,"Escrow agent",m.agent?"You can hold items and aUEC for big trades":"Trusted datarunners can apply under Escrow")}
        ${badge((rt.count||0)>=5&&(rt.stars||0)>=4.5,"Well rated","5 or more ratings averaging 4.5 stars or better")}</div>
    </div>
    ${done?`<div class="note" style="margin:12px 0">You have ${plural(done,"finished trade")} to rate. <a data-pmf2="done" style="cursor:pointer;text-decoration:underline">Rate them</a></div>`:""}
    <div class="pm-sec">Latest reviews</div><div class="pm-box">${pmReviewsHtml(null,m.reviews).replace(/^<div style="margin-bottom:8px">[\s\S]*?<\/div>/,"")}</div>
    ${me.id?`<div style="margin-top:10px"><button class="btn small ghost" data-upid="${esc(me.id)}">See your profile as others do</button></div>`:""}`; }
function pmEscHtml(){ const e=S.pm.esc; if(!e) return `<div class="so-empty">Loading…</div>`;
  if(e.signed_in===false||e.error==="Sign in to your Quantum account first.") return pmSignIn("use escrow");
  if(e.error) return `<div class="note">${esc(e.error)}</div>`;
  let h=`<div class="pm-top"><h2>Escrow</h2><span class="muted">An optional add-on for trades of ${pmA(e.min)} or more</span></div>
    <div class="pm-esc-how"><div><b><i>1</i>Ask with escrow</b>Tick “Add escrow” when you ask to buy. The fee is ${pmA(e.fee)}, paid by the buyer.</div>
      <div><b><i>2</i>Seller → agent</b>Once the seller accepts, they hand the item to the agent in game.</div>
      <div><b><i>3</i>Buyer → agent</b>The buyer pays the agent the price plus the fee.</div>
      <div><b><i>4</i>Agent hands over</b>The agent gives the buyer the item and the seller the aUEC, and completes the trade.</div></div>`;
  const mine=(S.pm.mine?.trades||[]).filter(t=>t.role==="agent");
  if(e.is_agent){ h+=`<div class="pm-sec">Trades you're handling<span class="pm-badge esc">You're an escrow agent</span></div>`+(mine.filter(t=>["requested","accepted","escrow"].includes(t.status)).map(pmTradeHtml).join("")||`<div class="so-empty">No escrow trades right now.</div>`); }
  else { const a=e.application;
    h+=`<div class="pm-sec">Become an escrow agent</div><div class="pm-box" style="max-width:640px">`+(a&&a.status==="pending"?`<div>Your application is <span class="pm-badge warn">waiting for review</span> (sent ${soAgo(a.at)}).</div>`
      :e.trusted?`${a&&a.status==="declined"?`<div class="muted" style="font-size:12.5px">Your last application was declined. You can apply again.</div>`:""}<div style="font-size:13px">Trusted datarunners can apply. Tell us about yourself: your experience trading, when you play, your org.</div>
        <textarea class="field" rows="4" maxlength="1000" data-pmapply="1" placeholder="Why you would make a good escrow agent"></textarea><div><button class="btn primary small" data-pmapplysend="1">Apply</button></div>`
      :`<div style="font-size:13px">Escrow agents are trusted datarunners. ${e.linked?"Keep sending accurate prices to UEX through Quantum to earn trusted status, then apply here.":"Link your UEX name in your profile and earn trusted status by datarunning through Quantum, then apply here."}</div>`)+`</div>`; }
  if(e.owner){ h+=`<div class="pm-sec">Owner: applications <span class="muted">${e.queue.length}</span></div>`+(e.queue.length?e.queue.map(q=>`<div class="pm-box" style="max-width:760px;margin-bottom:10px"><div class="pm-seller">${soAv(q.who)}<div class="who"><b>${esc(q.who.name)}</b><small>${pmStars(q.who.rating)} · applied ${soAgo(q.at)}${q.who.uex?` · UEX: ${esc(q.who.uex)}`:""}</small></div></div>
        ${q.message?`<div style="white-space:pre-wrap;font-size:13px">${esc(q.message)}</div>`:""}<div class="pm-acts"><button class="btn small primary" data-pmdecide="1" data-id="${q.id}">Approve</button><button class="btn small ghost" data-pmdecide="0" data-id="${q.id}">Decline</button><button class="btn small ghost" data-pmchat="${q.who.id}">Message</button></div></div>`).join(""):`<div class="so-empty">No applications waiting.</div>`);
    h+=`<div class="pm-sec">Owner: agents</div><div class="pm-box" style="max-width:760px">${e.agents.map(a=>`<div class="pm-seller">${soAv(a)}<div class="who" style="flex:1"><b>${esc(a.name)}</b><small>${a.completed} completed · ${a.open} open</small></div>${a.id!==S.so.st?.me?.id?`<button class="btn small ghost" data-pmunagent="${a.id}">Remove</button>`:`<span class="muted" style="font-size:12px">You</span>`}</div>`).join("")}
      <div class="row" style="gap:8px"><input class="field" data-pmappoint="1" placeholder="@username of someone to appoint" style="flex:1"><button class="btn small primary" data-pmappointgo="1">Appoint</button></div></div>`;
    h+=`<div class="pm-sec">Owner: reported listings <span class="muted">${e.reports.length}</span></div>`+(e.reports.length?`<div class="pm-box" style="max-width:760px">${e.reports.map(r=>`<div class="row" style="gap:8px;flex-wrap:wrap"><span class="pm-badge ${r.reason==="real_money"||r.reason==="scam"?"bad":"warn"}">${esc(r.reason.replace("_"," "))}</span><a style="cursor:pointer;text-decoration:underline" data-pmopen="${r.listing}">${esc(r.title)}</a><span class="muted" style="font-size:12px">${esc(r.status)} · ${soAgo(r.at)}${r.note?` · “${esc(r.note)}”`:""}</span></div>`).join("")}</div>`:`<div class="so-empty">No reports.</div>`); }
  return h; }

// ---- Items linked to Gear: a seller picks what they're selling from the Gear tabs, and its picture and stats
// go on the listing (their title, price, description and meeting place stay their own). The link is sent as
// item_ref {tab, uuid, name}; listings without one (older ones) are matched by the Gear name in their title.
const PM_GEAR_TABS=["weapons","attachments","armor","gadgets","clothing","consumables","utility"];
// The marketplace category a Gear tab's items go under
const pmGearCat=(tab,i)=>tab==="consumables"?(i?.kind==="Medical"?"Medical":"Food and drink")
  :({weapons:"Weapons",attachments:"Weapons",armor:"Armor",clothing:"Clothing",gadgets:"Gadgets and tools",utility:"Other"})[tab]||"Other";
// And back: the Gear tabs to look in for a listing of a category that has no link
const PM_CAT_GEAR={Weapons:["weapons","attachments"],Armor:["armor"],Clothing:["clothing"],"Gadgets and tools":["gadgets"],Medical:["consumables"],"Food and drink":["consumables"]};
const pmGearImg=(i,name)=>i?.image?`<img src="${esc(i.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">`:PM_ICON;
function pmGearSearch(q){ const words=q.toLowerCase().split(/\s+/).filter(Boolean), ql=q.trim().toLowerCase(); if(!words.length) return [];
  const out=[];
  for(const tab of PM_GEAR_TABS) for(const i of grState(tab).data?.items||[]){
    const t=`${i.name} ${i.maker||""} ${i.maker_code||""} ${GEAR[tab].cat(i)}`.toLowerCase(); if(words.every(w=>t.includes(w))) out.push({tab,i}); }
  const n=x=>x.i.name.toLowerCase();
  out.sort((a,b)=>(n(b).startsWith(ql))-(n(a).startsWith(ql))||(b.i.base?1:0)-(a.i.base?1:0)||n(a).length-n(b).length||n(a).localeCompare(n(b)));
  return out.slice(0,14); }
function pmLinkHtml(f){ const r=f.item_ref;
  if(r&&GEAR[r.tab]){ const g=glFind(r.tab,r), G=GEAR[r.tab], own=(f.photoData||f.photo)&&!f.photoFromGear;
    return `<div class="wide pm-link on"><div class="pm-link-ph" data-gpic="${esc(r.name)}">${pmGearImg(g)}</div>
      <div class="who"><span class="k">Linked from Gear</span><b>${esc(r.name)}</b><small>${esc([g?.maker,g?G.cat(g):G.title,g&&G.key(g)].filter(Boolean).join(" · "))}</small>
        <small style="display:block;margin-top:2px">Its picture and stats show on your listing. Selling a custom or modified one? Say how in the description.</small></div>
      <div class="pm-acts">${own?`<button class="btn small" type="button" data-pmgearpic="1">Use its picture</button>`:""}<button class="btn small ghost" type="button" data-pmunlink="1">Unlink</button></div></div>`; }
  if(r?.name) return `<div class="wide pm-link on"><div class="who"><span class="k">From your inventory</span><b>${esc(itemNm(r.name))}</b><small style="display:block;margin-top:2px">When a trade is finished, it comes off your inventory and goes into the buyer's.</small></div>
      <div class="pm-acts">${r.unit==="SCU"||r.kind==="commodity"?`<label class="pm-per">SCU in each <input class="field" type="number" min="0.01" step="any" data-pmper="1" value="${esc(r.per||"")}"></label>`:""}<button class="btn small ghost" type="button" data-pmunlink="1">Unlink</button></div></div>`;
  return `<div class="wide pm-link"><label>What are you selling? <span class="muted" style="font-weight:400;font-size:12px">Optional. Pick it from Gear and its picture and stats go on your listing; the title, price, description and where to meet stay yours.</span>
      <input class="field" data-pmlinkq="1" placeholder="Search Gear, e.g. Arclight, ADP core, MedPen" value="${esc(S.pm.linkQ||"")}" autocomplete="off" spellcheck="false"></label>
    <div class="pm-link-res" data-pmlinkres="1"></div></div>`; }
async function pmLinkResults(P){ const box=P.querySelector("[data-pmlinkres]"); if(!box) return; const q=(S.pm.linkQ||"").trim();
  if(q.length<2){ box.innerHTML=""; return; }
  if(PM_GEAR_TABS.some(t=>!grState(t).data)){ box.innerHTML=`<div class="muted" style="font-size:12.5px;padding:6px 2px">Loading Gear…</div>`;
    await Promise.all(PM_GEAR_TABS.map(t=>glData(t).catch(()=>[]))); if(!box.isConnected||(S.pm.linkQ||"").trim()!==q) return; }
  const hits=pmGearSearch(q);
  box.innerHTML=hits.length?hits.map(({tab,i})=>`<div class="pm-link-row" data-pmlinktab="${esc(tab)}" data-pmlinkid="${esc(i.uuid||i.name)}"><div class="pm-link-ph" data-gpic="${esc(i.name)}">${pmGearImg(i)}</div>
      <div class="who"><b>${esc(itemNm(i.name))}</b><small>${esc([GEAR[tab].title,i.maker,GEAR[tab].cat(i),GEAR[tab].key(i)].filter(Boolean).join(" · "))}</small></div></div>`).join("")
    :`<div class="muted" style="font-size:12.5px;padding:6px 2px">Nothing in Gear matches “${esc(q)}”. You can still list it without linking.</div>`;
  for(const r of box.querySelectorAll("[data-pmlinktab]")) r.onclick=()=>pmLinkPick(r.dataset.pmlinktab,r.dataset.pmlinkid);
  fillGearPictures(box); }
function pmLinkPick(tab,id){ const f=S.pm.form; if(!f) return; const i=(grState(tab).data?.items||[]).find(x=>(x.uuid||x.name)===id); if(!i) return;
  f.item_ref={tab,uuid:i.uuid||null,name:i.name}; S.pm.linkQ="";
  if(!String(f.title||"").trim()) f.title=itemNm(i.name);
  const cat=pmGearCat(tab,i), cats=S.pm.mine?.item_cats||PM_CATS.item; if(cats.includes(cat)) f.category=cat;
  pmRender();
  if(!f.photoData&&!f.photo) pmGearPic(f,i); }
// The item's Gear picture as the listing's photo (downloaded by the app and sent like an uploaded one)
async function pmGearPic(f,i){ const url=(await pmGearBig(i).catch(()=>null))?.url||i.image||S.gpics?.[i.name]||null; let r; try{ r=await api().gear_photo(i.name,url); }catch(e){ r=null; }
  if(S.pm.form!==f||f.item_ref?.name!==i.name) return;
  if(!r?.ok) return toast(r?.error?`No picture added: ${r.error}. You can add your own.`:"Couldn't get its picture. You can add your own.");
  try{ f.photoData=await pmShrink(r.data); f.photoFromGear=true; f.photoRemove=false; if(S.pm.view==="form"&&S.pm.form===f) pmRender(); }catch(_){} }
// The Gear item a listing is about: the one its seller linked, else the longest Gear name in its title
async function pmGearFor(l){ const ref=l.item_ref;
  if(ref?.tab&&GEAR[ref.tab]){ await glData(ref.tab); const i=glFind(ref.tab,ref); return i?{tab:ref.tab,i,linked:true}:null; }
  const tabs=l.kind==="item"?PM_CAT_GEAR[l.category]:null; if(!tabs) return null;
  await Promise.all(tabs.map(glData));
  const t=` ${String(l.title||"").toLowerCase().replace(/[^a-z0-9"'-]+/g," ")} `; let best=null;
  for(const tab of tabs) for(const i of grState(tab).data?.items||[]){
    // "Arclight Pistol" is found in "Custom Arclight" too: the kind word at the end is optional
    const full=i.name.toLowerCase(), core=full.replace(/\s+(pistol|rifle|sniper rifle|smg|shotgun|lmg|launcher|railgun|helmet|core|arms|legs|backpack)$/,"");
    const hit=[full,core].find(n=>n.length>=4&&t.includes(` ${n} `)); if(!hit) continue;
    if(!best||hit.length>best.len||(hit.length===best.len&&i.base&&!best.i.base)) best={tab,i,linked:false,len:hit.length}; }
  return best; }
async function pmFillSpecs(l){ if(l.kind!=="item") return;
  if(l._gear===undefined){ l._gear=false; let g=null; try{ g=await pmGearFor(l); }catch(e){} l._gear=g; if(S.pm.listing!==l) return; }
  else if(l._gear===false) return;                     // still looking: painted when it's found
  const box=$("pm-specs"), g=l._gear; if(!box) return; if(!g){ box.innerHTML=""; return; }
  const rows=grSpecPairs(g.tab,g.i), price=grPrice(g.i);
  box.innerHTML=`<div class="pm-box pm-specs"><div class="row" style="gap:8px;align-items:center"><span class="k">${g.linked?"Specs":"Specs (matched by title)"}</span><span class="spacer"></span><button class="btn small ghost" data-pmgear="1">Open in Gear</button></div>
    <div class="pm-spec-name"><b>${esc(g.i.name)}</b><small>${esc([g.i.maker,GEAR[g.tab].cat(g.i)].filter(Boolean).join(" · "))}</small></div>
    ${rows.length?`<div class="pm-spec-grid">${rows.map(([a,b])=>`<div><span>${esc(a)}</span><b>${esc(String(b))}</b></div>`).join("")}</div>`:`<div class="muted" style="font-size:12.5px">No numbers on the wiki for this one.</div>`}
    <div class="muted" style="font-size:11.5px;line-height:1.45">${price!=null?`Sold in shops from ${money(price)}. `:"Not sold in shops. "}Stock stats from the Star Citizen Wiki${g.linked?"":`, for the item named in the title`}: a custom or modified one can differ, so ask the seller.</div></div>`;
  box.querySelector("[data-pmgear]").onclick=()=>{ const t=document.querySelector(`.tab[data-tab="${g.tab}"]`); if(!t) return; t.click();
    setTimeout(()=>{ const st=grState(g.tab); if(g.tab==="armor") st.view="items"; if(st.data) grOpenItem(g.tab,g.i.uuid||g.i.name,null); },250); };
  // No photo of the seller's own: the item's picture
  const ph=document.querySelector("#pm-panel .pm-detail .pm-ph");
  if(!l.photo&&ph&&!ph.querySelector("img")){ let u=g.i.image||S.gpics?.[g.i.name]; if(!u){ try{ u=await api().gear_image(g.i.name); }catch(e){} }
    if(u&&S.pm.listing===l&&ph.isConnected&&!ph.querySelector("img")){ ph.querySelector("svg")?.remove(); ph.insertAdjacentHTML("afterbegin",`<img src="${esc(u)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">`); } } }

// ---- actions
function pmNew(){ const kind=S.tab==="pm-services"?"service":"item";
  S.pm.form={kind,title:"",category:"",description:"",price:"",unit:kind==="service"?"per job":"each",qty:1,location:"",item_ref:null}; S.pm.formErr=null; S.pm.view="form"; S.pm.linkQ="";
  if(!S.pm.mine) pmLoadMine().then(()=>{ if(S.pm.view==="form") pmRender(); }); pmRender(); }
// What the popup says before a trade is turned down, called off or finished by its escrow agent
const PM_ASK={decline:t=>({title:"Decline this request?",text:`${t.buyer.name} is told you turned down ${t.title}.`,ok:"Decline"}),
  cancel:t=>({title:"Cancel this trade?",text:`It's called off for ${t.title}, and the other side is told.`,ok:"Cancel trade",cancel:"Keep it"}),
  release:t=>({title:"Hand over and complete?",text:`Only do this once ${t.buyer.name} has the item and ${t.seller.name} has the aUEC. It can't be undone.`,ok:"Complete trade",danger:false}),
  refund:t=>({title:"Cancel and return everything?",text:`Give ${t.seller.name} the item back and ${t.buyer.name} their aUEC. The trade is called off.`,ok:"Cancel trade",cancel:"Keep it"})};
// ---- What helps with a price: what shops charge, what other players ask, and how many want one
const pmUrl=s=>encodeURIComponent(s).replace(/[!'()*~]/g,c=>"%"+c.charCodeAt(0).toString(16).toUpperCase());
function pmHelpGet(o){ const ref=o.item_ref, title=String(o.title||"").trim(), key=JSON.stringify([title.toLowerCase(),o.category,ref?.name]); S.pm.help=S.pm.help||{};
  const have=S.pm.help[key]; if(have&&Date.now()-have.at<60000) return have.p;
  const p=(async()=>{ let g=null, shop=null, scu=null; try{ g=await pmGearFor({...o,title,kind:"item"}); }catch(_){}
    const name=ref?.name||g?.i.name||title;
    if(g) shop=grPrice(g.i);
    else { const c=(await ivCat()).find(x=>x.kind!=="vehicle"&&squash(x.name)===squash(name));
      if(c?.kind==="commodity") scu=c.value||null;
      else if(c?.kind==="component"){ const r=await api().shop_check([{name:c.name,kind:"component",uex_id:+c.ref}]).catch(()=>null); shop=r?.items?.[0]?.price??null; } }
    const r=await pmCall(`demand?title=${pmUrl(title)}&item=${pmUrl(name)}`);
    return {shop,scu,known:!!r?.ok&&r.asking!==undefined,watching:r?.ok&&r.watching||0,asking:r?.ok&&r.asking||null}; })();
  S.pm.help[key]={at:Date.now(),p}; return p; }
const pmAskTxt=a=>a.low===a.high?money(a.low):`${Math.round(a.low).toLocaleString()} to ${money(a.high)}`;
function pmHelpHtml(h,per){ const L=[];
  if(h.scu) L.push(`Terminals pay about <b>${money(h.scu)}</b> per SCU${per?`, so <b>${money(Math.round(h.scu*per))}</b> for this lot`:""}.`);
  if(h.shop!=null) L.push(`Shops sell it from <b>${money(h.shop)}</b>.`);
  if(!per&&h.asking) L.push(`${h.asking.n===1?"1 other player asks":`${h.asking.n} other players ask`} <b>${pmAskTxt(h.asking)}</b>.`);
  else if(!per&&h.known&&(h.shop!=null||h.scu)) L.push("No other player is selling one right now.");
  return L.join(" "); }
function pmHelp(f){ if(f.kind!=="item"||!$("pm-demand")) return; const t=String(f.title||"").trim(), same=()=>S.pm.view==="form"&&S.pm.form===f&&String(f.title||"").trim()===t;
  const put=(id,html)=>{ const el=$(id); if(el){ el.innerHTML=html; el.hidden=!html; } };
  clearTimeout(S.pm.helpT); if(t.length<3){ put("pm-demand",""); return put("pm-price-help",""); }
  S.pm.helpT=setTimeout(async()=>{ const cat=f.category||document.querySelector('#pm-panel [data-pmf="category"]')?.value; let h; try{ h=await pmHelpGet({title:t,category:cat,item_ref:f.item_ref}); }catch(_){ return; } if(!same()) return;
    put("pm-demand",h.watching?esc(pmWatchTxt(h.watching)):""); put("pm-price-help",pmHelpHtml(h,f.item_ref?.per)); },S.pm.helpFor===t?0:600); S.pm.helpFor=t; }
// Your own listing: how it's doing, in the place where a buyer sees who the seller is
function pmDoingHtml(l){ return `<div class="pm-box pm-doing"><div class="k">How it's doing</div>${l.views!=null?`<div><span>Players who looked</span><b>${l.views.toLocaleString()}</b></div>`:""}${l.kind==="item"&&l.watching!=null?`<div><span>Players watching for one</span><b>${l.watching.toLocaleString()}</b></div>`:""}<div id="pm-doing-p" class="full" hidden></div></div>`; }
async function pmDoingFill(l){ if(l.kind!=="item") return; let h; try{ h=await pmHelpGet(l); }catch(_){ return; } const el=$("pm-doing-p"); if(!el||S.pm.listing!==l) return; const t=pmHelpHtml(h,l.item_ref?.per); el.innerHTML=t; el.hidden=!t; }
// ---- Sell something from your inventory: the form filled in (name, picture, category, amount and place). What it is goes
// with the listing, so a finished trade takes it off your inventory and puts it in the buyer's.
const PM_KIND_CAT={commodity:"Commodities and cargo",component:"Ship components",weapons:"Weapons",attachments:"Weapons",armor:"Armor",gadgets:"Gadgets and tools",clothing:"Clothing",consumables:"Medical"};
async function pmSellItem(x){ document.querySelector('.tab[data-tab="pm-items"]')?.click(); pmNew(); const f=S.pm.form, scu=x.unit?ivInScu(x.qty,x.unit):null, name=itemNm(x.name);
  Object.assign(f,{title:scu!=null?`${name}, ${+scu.toFixed(2)} SCU`:name,category:PM_KIND_CAT[x.kind]||"Other",location:x.location||"",qty:scu!=null?1:Math.max(1,Math.floor(+x.qty||1)),price:x.price?String(x.price):"",
    item_ref:{tab:GEAR[x.kind]?x.kind:null,kind:x.kind||"other",name:x.name,uuid:x.ref||null,...(scu!=null?{unit:"SCU",per:+scu.toFixed(2)}:{})}});
  pmRender();
  if(GEAR[x.kind]){ await glData(x.kind).catch(()=>{}); const i=glFind(x.kind,f.item_ref); if(S.pm.form!==f) return;
    if(i){ Object.assign(f.item_ref,{name:i.name,uuid:i.uuid||null}); f.category=pmGearCat(x.kind,i); pmRender(); return pmGearPic(f,i); } f.item_ref.tab=null; return pmRender(); }
  if(x.kind==="commodity"||x.kind==="component"){ const u=await api().wiki_image(x.name).catch(()=>null); if(S.pm.form===f&&typeof u==="string"&&u.startsWith("https://")) pmGearPic(f,{name:x.name,image:u}); } }
// A banner: any picture, cropped from its middle to the banner's shape (15:4, like 1500 × 400) and sized 600 to
// 1800 pixels across, so the server never turns one down for its shape
const OG_BANNER_RATIO=3.75;
function ogShrinkWide(file){ return new Promise((res,rej)=>{ const img=new Image(), u=URL.createObjectURL(file);
  img.onload=()=>{ let sw=img.width, sh=Math.round(img.width/OG_BANNER_RATIO);
    if(sh>img.height){ sh=img.height; sw=Math.round(img.height*OG_BANNER_RATIO); }
    const sx=Math.round((img.width-sw)/2), sy=Math.round((img.height-sh)/2);
    const W=Math.max(600,Math.min(1800,sw)), c=document.createElement("canvas"); c.width=W; c.height=Math.round(W/OG_BANNER_RATIO);
    c.getContext("2d").drawImage(img,sx,sy,sw,sh,0,0,c.width,c.height); URL.revokeObjectURL(u); res(c.toDataURL("image/jpeg",0.88)); };
  img.onerror=()=>{ URL.revokeObjectURL(u); rej(); }; img.src=u; }); }
// A picture for a listing, sized down to 1280 pixels at most. file: a picked file, or a data: URL (a Gear picture)
function pmShrink(file){ return new Promise((res,rej)=>{ const img=new Image(), own=typeof file!=="string", u=own?URL.createObjectURL(file):file;
  img.onload=()=>{ const k=Math.min(1,1280/Math.max(img.width,img.height)), c=document.createElement("canvas"); c.width=Math.round(img.width*k); c.height=Math.round(img.height*k);
    const g=c.getContext("2d"); if(!own){ g.fillStyle="#0c1629"; g.fillRect(0,0,c.width,c.height); }      // see-through wiki pictures: no black background
    g.drawImage(img,0,0,c.width,c.height); if(own) URL.revokeObjectURL(u); res(c.toDataURL("image/jpeg",0.86)); };
  img.onerror=()=>{ if(own) URL.revokeObjectURL(u); rej(); }; img.src=u; }); }
function pmWire(P){
  const on=(sel,fn)=>{ for(const el of P.querySelectorAll(sel)) el.onclick=e=>fn(el,e); };
  on("[data-pmopen]",el=>pmOpen(+el.dataset.pmopen));
  on("[data-pmflag]",(el,e)=>{ e.stopPropagation(); S.pmReportNext=true; pmOpen(+el.dataset.pmflag); }); on("[data-pmnew]",()=>pmNew());
  on("[data-pmback]",()=>{ S.pm.view=PM_TAB[S.tab]?"browse":"mine"; S.pm.reporting=false; pmRender(); });
  on("[data-pmpage]",el=>{ S.pm.page=Math.max(0,S.pm.page+ +el.dataset.pmpage); pmLoad(); $("pm-panel").scrollTop=0; });
  on("[data-pmgo]",el=>document.querySelector(`.tab[data-tab="${el.dataset.pmgo}"]`)?.click());
  on("[data-pmchat]",el=>soOpen(el.dataset.pmchat));
  // listing page
  const qtyIn=P.querySelector("[data-pmqty]"); if(qtyIn) qtyIn.onchange=()=>{ S.pm.buy.qty=+qtyIn.value||1; pmRender(); };
  const escIn=P.querySelector("[data-pmesc]"); if(escIn) escIn.onchange=()=>{ S.pm.buy.escrow=escIn.checked; pmRender(); };
  const agIn=P.querySelector("[data-pmagent]"); if(agIn) agIn.onchange=()=>{ S.pm.buy.agent=agIn.value; };
  const noteIn=P.querySelector("[data-pmnote]"); if(noteIn) noteIn.oninput=()=>{ S.pm.buy.note=noteIn.value; };
  on("[data-pmbuy]",async el=>{ const l=S.pm.listing, b=S.pm.buy; el.disabled=true;
    const r=await pmCall("buy",{listing:l.id,qty:+b.qty||1,escrow:!!b.escrow,agent:b.agent||null,note:b.note||""}); el.disabled=false;
    if(!r.ok) return toast(r.signed_in===false?"Sign in to your Quantum account to buy":r.error);
    toast(r.trade.escrow?`Request sent. ${r.trade.agent.name} will handle the escrow once ${r.trade.seller.name} accepts.`:`Request sent to ${r.trade.seller.name}`);
    S.pm.filter="open"; await pmLoadMine(); document.querySelector('.tab[data-tab="pm-mine"]').click(); });
  on("[data-pmmsg]",async el=>{ el.disabled=true; const r=await pmCall("contact",{listing:S.pm.listing.id}); el.disabled=false;
    if(!r.ok) return toast(r.signed_in===false?"Sign in to your Quantum account to message sellers":r.error);
    const L=S.pm.listing; S.so.askCtx[r.with]={id:L.id,title:L.title,photo:L.photo,price:L.price,unit:L.unit,qty:L.qty,kind:L.kind}; soOpen(r.with); });
  on("[data-pmreport]",()=>{ S.pm.reporting=!S.pm.reporting; pmRender(); });
  on("[data-pmrsend]",async()=>{ const r=await pmCall("report",{listing:S.pm.listing.id,reason:P.querySelector("[data-pmrr]").value,note:P.querySelector("[data-pmrn]").value});
    toast(r.ok?"Thanks. The Quantum team will take a look.":r.error); if(r.ok){ S.pm.reporting=false; pmRender(); } });
  on("[data-pmtake]",async()=>{ const l=S.pm.listing; if(!await qConfirm({title:`Take ${l.title} down?`,text:"It comes off the Market, and its seller can't put it back up.",ok:"Take it down",danger:true})) return; const r=await pmCall("remove",{id:l.id,reason:"Taken down by Quantum"}); toast(r.ok?"Listing taken down":r.error); if(r.ok){ S.pm.view="browse"; pmLoad(); pmLoadEsc(); } });
  on("[data-pmedit]",()=>{ const l=S.pm.listing; S.pm.form={...l,photoData:null,_gear:undefined}; S.pm.linkQ=""; S.pm.formErr=null; S.pm.view="form"; if(!S.pm.mine) pmLoadMine().then(()=>pmRender()); pmRender(); });
  on("[data-pmclose]",async()=>{ const l=S.pm.listing; if(!await qConfirm({title:`Close ${l.title}?`,text:"It comes off the Market. You can re-list it whenever you like.",ok:"Close listing"})) return;
    const r=await pmCall("close",{id:l.id}); toast(r.ok?"Listing closed":r.error); if(r.ok){ pmOpen(l.id); pmLoad(); pmLoadMine(); } });
  on("[data-pmdel]",async()=>{ const l=S.pm.listing; if(!await qConfirm({title:`Delete ${l.title}?`,text:"The listing and its photo are gone for good. This can't be undone.",ok:"Delete",danger:true})) return;
    const r=await pmCall("delete",{id:l.id});
    if(!r.ok){ l.delErr=r.error==="Unknown request"?"This copy of Quantum can't delete listings yet: update app.py too (or rebuild the exe).":r.error; toast(l.delErr); return pmRender(); }
    toast("Listing deleted"); S.pm.data=null; pmLoad(); await pmLoadMine(); if(S.tab==="pm-mine"){ S.pm.filter="listings"; S.pm.view="mine"; pmPane(); pmRender(); } else { S.pm.view="browse"; pmRender(); } });
  on("[data-pmrenewid]",async(el,e)=>{ e.stopPropagation(); el.disabled=true; const r=await pmCall("renew",{id:+el.dataset.pmrenewid}); toast(r.ok?"Your listing is up for 30 days from today":r.error); if(r.ok){ S.pm.data=null; await pmLoadMine(); } else el.disabled=false; });
  on("[data-pmrenew]",async()=>{ const r=await pmCall("renew",{id:S.pm.listing.id}); toast(r.ok?"Your listing is up for 30 days from today":r.error); if(r.ok){ pmOpen(S.pm.listing.id); pmLoad(); } });
  if(S.pm.ml) pmMyWire(P);
  // form
  const f=S.pm.form;
  for(const el of P.querySelectorAll("[data-pmf]")) el.oninput=el.onchange=()=>{ f[el.dataset.pmf]=el.value; if(el.dataset.pmf==="unit") pmRender(); if(["title","category"].includes(el.dataset.pmf)) pmHelp(f); };
  if(S.pm.view==="form"&&f) pmHelp(f);
  const per=P.querySelector("[data-pmper]"); if(per) per.oninput=()=>{ const n=+per.value; f.item_ref.per=n>0?n:null; f.item_ref.unit=n>0?"SCU":null; const t=P.querySelector('[data-pmf="title"]'); if(n>0&&t&&/, [\d.,]+ SCU$/.test(t.value)) t.value=f.title=t.value.replace(/, [\d.,]+ SCU$/,`, ${n} SCU`); pmHelp(f); };
  on("[data-pmpick]",()=>P.querySelector("[data-pmfile]").click());
  const fileIn=P.querySelector("[data-pmfile]"); if(fileIn) fileIn.onchange=async()=>{ const file=fileIn.files[0]; if(!file) return;
    try{ f.photoData=await pmShrink(file); f.photoFromGear=false; f.photoRemove=false; pmRender(); }catch(_){ toast("That file isn't a picture Quantum can read"); } };
  on("[data-pmnophoto]",()=>{ f.photoData=null; f.photo=null; f.photoFromGear=false; f.photoRemove=true; pmRender(); });
  // Linking the item from Gear
  const lq=P.querySelector("[data-pmlinkq]"); if(lq){ let t; lq.oninput=()=>{ S.pm.linkQ=lq.value; clearTimeout(t); t=setTimeout(()=>pmLinkResults(P),200); }; if(S.pm.linkQ) pmLinkResults(P); }
  on("[data-pmunlink]",()=>{ f.item_ref=null; if(f.photoFromGear){ f.photoData=null; f.photoFromGear=false; } pmRender(); });
  on("[data-pmgearpic]",()=>{ const r=f.item_ref, i=r&&glFind(r.tab,r); if(i) pmGearPic(f,i); });
  if(f?.item_ref&&GEAR[f.item_ref.tab]&&!grState(f.item_ref.tab).data&&!f._refLoad){ f._refLoad=1; glData(f.item_ref.tab).then(()=>{ if(S.pm.view==="form"&&S.pm.form===f) pmRender(); }); }
  on("[data-pmsave]",async()=>{ const cat=f.category||P.querySelector('[data-pmf="category"]')?.value;
    const body={kind:f.kind,title:f.title,category:cat,description:f.description,price:f.unit==="quote"?0:String(f.price||"").replace(/[^\d]/g,""),unit:f.kind==="service"?f.unit:"each",qty:f.qty,location:f.location,photo:f.photoData||null,photo_remove:!!f.photoRemove,
      item_ref:f.kind==="item"&&f.item_ref?{tab:f.item_ref.tab||null,kind:f.item_ref.kind||null,uuid:f.item_ref.uuid||null,name:f.item_ref.name,unit:f.item_ref.unit||null,per:f.item_ref.per||null}:null};
    if(f.id) body.id=f.id; S.pm.saving=true; S.pm.formErr=null; pmRender();
    const r=await pmCall(f.id?"update":"create",body); S.pm.saving=false;
    if(!r.ok){ S.pm.formErr=r.signed_in===false?"Sign in to your Quantum account first.":r.error; return pmRender(); }
    toast(f.id?"Listing saved":"Your listing is up"); S.pm.kind=r.listing.kind; S.pm.data=null; pmLoad(); pmLoadMine(); pmOpen(r.listing.id); });
  // trades
  on("[data-pmact]",async el=>{ const a=el.dataset.pmact, id=+el.dataset.pmt;
    const go=async()=>{ el.disabled=true; const r=await pmCall("trade",{id,action:a}); if(!r.ok){ el.disabled=false; return toast(r.error); }
      toast({accept:"Accepted",decline:"Declined",cancel:"Trade cancelled",done:"Marked as done",item_in:"Noted: item received",pay_in:"Noted: payment received",release:"Trade complete",refund:"Trade cancelled and returned"}[a]);
      await pmLoadMine(); };
    const t=(S.pm.mine?.trades||[]).find(x=>x.id===id)||(S.pm.esc?.trades||[]).find(x=>x.id===id), ask=t&&PM_ASK[a]?.(t);
    if(ask&&!await qConfirm({danger:true,...ask})) return; go(); });
  on("[data-pmf2]",el=>{ S.pm.filter=el.dataset.pmf2; S.pm.view="mine"; if(S.tab!=="pm-mine") return document.querySelector('.tab[data-tab="pm-mine"]').click(); pmPane(); pmRender(); });
  on("[data-pmrate]",async el=>{ const r=await pmCall("rate",{trade:+el.dataset.pmt,stars:+el.dataset.pmrate}); if(!r.ok) return toast(r.error); toast("Thanks for rating. Add a few words if you like"); const rv=S.pm.rev?.[+el.dataset.pmt]; if(rv) rv.open=true; pmLoadMine(); });
  on("[data-pmrevtag]",el=>{ const r=S.pm.rev?.[+el.dataset.pmt]; if(!r) return; const x=el.dataset.pmrevtag; r.tags=r.tags.includes(x)?r.tags.filter(y=>y!==x):[...r.tags,x].slice(0,4); el.classList.toggle("on",r.tags.includes(x)); });
  for(const ta of P.querySelectorAll("[data-pmrevnote]")) ta.oninput=()=>{ const r=S.pm.rev?.[+ta.dataset.pmrevnote]; if(r) r.note=ta.value; };
  on("[data-pmrevedit]",el=>{ const r=S.pm.rev?.[+el.dataset.pmrevedit]; if(r){ r.open=true; pmRender(); } });
  on("[data-pmrevsave]",async el=>{ const id=+el.dataset.pmrevsave, r=S.pm.rev?.[id], t=(S.pm.mine?.trades||[]).find(x=>x.id===id); if(!r||!t) return;
    const res=await pmCall("rate",{trade:id,stars:t.my_rating||5,note:r.note.trim(),tags:r.tags}); if(!res.ok) return toast(res.error); r.open=false; toast("Review posted"); pmLoadMine(); });
  // escrow
  on("[data-pmapplysend]",async el=>{ el.disabled=true; const r=await pmCall("escrow/apply",{message:P.querySelector("[data-pmapply]").value}); el.disabled=false; toast(r.ok?"Application sent":r.error); if(r.ok) pmLoadEsc(); });
  on("[data-pmdecide]",async el=>{ const r=await pmCall("escrow/decide",{id:+el.dataset.id,approve:el.dataset.pmdecide==="1"}); toast(r.ok?(el.dataset.pmdecide==="1"?"Approved: they're an escrow agent now":"Declined"):r.error); pmLoadEsc(); });
  on("[data-pmappointgo]",async()=>{ const v=P.querySelector("[data-pmappoint]").value.trim(); if(!v) return; const r=await pmCall("escrow/appoint",{member:v}); toast(r.ok?"Appointed":r.error); if(r.ok) pmLoadEsc(); });
  on("[data-pmunagent]",async el=>{ const a=(S.pm.esc?.agents||[]).find(x=>String(x.id)===el.dataset.pmunagent); if(!await qConfirm({title:`Remove ${a?.name||"this player"} as an escrow agent?`,text:"They can't take on new escrow trades. You can appoint them again later.",ok:"Remove",danger:true})) return; const r=await pmCall("escrow/remove",{member:el.dataset.pmunagent}); toast(r.ok?"No longer an escrow agent":r.error); pmLoadEsc(); });
}
// The open trades refresh while Mine or Escrow is open (the other side may have moved them on)
setInterval(()=>{ if((S.tab==="pm-mine"||S.tab==="pm-standing")&&S.pm.view==="mine") pmLoadMine(); },10000);


// ---- A friend request, like an org invite: a placard with their main ship behind them (when their profile shows it),
// their picture and name, their orgs and how many friends you share. In Social › Requests, and as a notification.
function soReqCard(p,pop){ const sh=p.ship, ph=sh?.photo?(typeof ogxThumb==="function"?ogxThumb(sh.photo):sh.photo):(sh&&typeof ogxVehPhoto==="function"?ogxVehPhoto(sh.name):null);
  const since=p.joined?new Date(p.joined*1000).toLocaleDateString([],{month:"short",year:"numeric"}):"";
  const facts=[p.mutual?`${p.mutual} mutual friend${p.mutual===1?"":"s"}`:"",since?`On Quantum since ${since}`:""].filter(Boolean);
  return `<div class="so-req ${pop?"pop":""}" data-soctx="${esc(p.id)}">${ph?`<div class="so-req-ph" style="background-image:url('${esc(ph)}')"></div>`:`<div class="so-req-ph none"></div>`}
    <div class="so-req-in"><div class="so-req-k">Friend request${p.at&&!pop?` · ${esc(soAgo(p.at))}`:""}</div>
      <div class="so-req-who">${soAv(p,true)}<div><b class="up-name" data-upid="${esc(p.id)}">${esc(p.name)}</b><small>${esc(p.tag||"")}${p.uex?` · UEX ${esc(p.uex)}`:""}</small></div></div>
      ${sh?`<div class="so-req-ship"><span>Main ship</span><b>${esc(sh.name)}</b></div>`:""}
      ${(p.orgs||[]).length?`<div class="so-req-orgs">${p.orgs.map(o=>`<span>${esc(o.name)} <i>${esc(o.tag)}</i>${o.verified?" ✓":""}</span>`).join("")}</div>`:""}
      ${facts.length?`<div class="so-req-f">${facts.map(esc).join(" · ")}</div>`:""}
      <div class="so-req-acts"><button class="btn small primary" data-soacc="${esc(p.id)}">Accept</button><button class="btn small ghost" data-sodec="${esc(p.id)}">Decline</button><button class="btn small ghost" data-soprof="${esc(p.id)}">View profile</button></div></div></div>`; }
// Notifications in the corner (over the map too): a friend request as its placard; a new message as who it's from
// and what they said, on its own line (no "Name: text"). Click a message to open the chat.
function soNotify(kind,n){ let box=$("so-ntf"); if(!box){ box=document.createElement("div"); box.id="so-ntf"; document.body.appendChild(box); }
  const el=document.createElement("div"); el.className="so-ntf "+kind;
  el.innerHTML=kind==="req"?soReqCard(n,true)+`<button class="so-ntf-x" aria-label="Dismiss">×</button>`
    :`<div class="so-ntf-msg">${soAv(n)}<div class="t"><b>${esc(n.name)}</b><span>${esc(String(n.body||"").slice(0,180))}</span></div><button class="so-ntf-x" aria-label="Dismiss">×</button></div>`;
  box.appendChild(el); while(box.children.length>4) box.firstChild.remove();
  const gone=()=>{ el.classList.add("out"); setTimeout(()=>el.remove(),250); };
  let t=setTimeout(gone,kind==="req"?15000:7000); el.onmouseenter=()=>clearTimeout(t); el.onmouseleave=()=>{ t=setTimeout(gone,4000); };
  el.querySelector(".so-ntf-x").onclick=e=>{ e.stopPropagation(); gone(); };
  const go=async(f,msg)=>{ const r=await f(); toast(r?.ok?msg:(r?.error||"Couldn't do that")); gone(); if(typeof soApply==="function") soApply(await api().social_get(false)); };
  el.querySelector("[data-soacc]")?.addEventListener("click",e=>{ e.stopPropagation(); go(()=>api().social_respond(n.from||n.id,true),"You're friends now"); });
  el.querySelector("[data-sodec]")?.addEventListener("click",e=>{ e.stopPropagation(); go(()=>api().social_respond(n.from||n.id,false),"Request declined"); });
  el.querySelector("[data-soprof]")?.addEventListener("click",e=>{ e.stopPropagation(); gone(); if(typeof upOpen==="function") upOpen(n.from||n.id); });
  el.querySelector(".up-name")?.addEventListener("click",e=>{ e.stopPropagation(); gone(); if(typeof upOpen==="function") upOpen(n.from||n.id); });
  if(kind==="msg") el.onclick=()=>{ gone(); S.so.want=n.from; document.querySelector('.tab[data-tab="friends"]')?.click(); }; }
document.addEventListener("click",e=>{ const b=e.target.closest?.("#pane-friends [data-soprof],#so-panel [data-soprof]"); if(b&&typeof upOpen==="function"){ e.stopPropagation(); upOpen(b.dataset.soprof); } },true);


// =================================================================== sharing in chats
// The ＋ beside the message box: a waypoint, a gear or ship loadout, an org event, one of your listings, an invite to
// your org, or squad up. Each arrives as a card (server: social.SHARE_CHECKS / CARD_HOOKS) the friend can act on.
// The app's own icons for share menus and cards: the rail's section icons, and the waypoint icon from the icon library.
function soRailIc(g){ const v=document.querySelector(`.rail-btn[data-group="${g}"] svg`); if(!v) return ""; const c=v.cloneNode(true); c.removeAttribute("aria-hidden"); c.setAttribute("aria-hidden","true"); return c.outerHTML; }
function soWpIc(){ return (typeof iconImg==="function"&&iconImg("game:nav_destination","#9dff7a",""))||soRailIc("navigate"); }
function soAttachMenu(anchor,to){ const w=S.so.conv?.with||soFriend(to)||{}, orgs=(S.og?.mine?.orgs||[]);
  const it=(k,ic,t,sub)=>`<button data-att="${k}"><span class="so-att-ic">${ic}</span><span><b>${t}</b><small>${sub}</small></span></button>`;
  const m=wpPop(anchor,`<div class="h">Share with ${esc(w.name||"them")}</div><div class="so-att">
    ${it("wp",soWpIc(),"Waypoint","One of your saved waypoints")}
    ${it("gear",soRailIc("gear"),"Gear loadout","They can add it to their loadouts")}
    ${it("ship",soRailIc("ships"),"Ship loadout","They can add it to their own ship")}
    ${it("event",soRailIc("org"),"Event or op","From one of your orgs' calendars")}
    ${it("listing",soRailIc("exchange"),"My listing","Something you're selling")}
    ${orgs.length?it("org",soRailIc("org"),orgs.length===1?`Invite to ${esc(orgs[0].name)}`:"Invite to an org","They get an invite card to accept"):""}
    ${it("squad",soRailIc("social"),S.og?.sq?.squad?`Invite to ${esc(S.og.sq.squad.name)}`:"Squad up","See each other's live stats in game")}</div>`);
  for(const b of m.querySelectorAll("[data-att]")) b.onclick=()=>{ m.close(); const k=b.dataset.att;
    if(k==="wp") return wpSharePick(anchor,to);
    if(k==="gear") return soPickGear(anchor,to); if(k==="ship") return soPickShip(anchor,to);
    if(k==="event") return soPickEvent(anchor,to); if(k==="listing") return soPickListing(anchor,to);
    if(k==="org") return soPickOrg(anchor,to); if(k==="squad") return soSquadUp(to); }; }
function soPickList(anchor,title,rows,empty,onPick){ const m=wpPop(anchor,`<div class="h">${title}</div>${rows.length?`${rows.length>6?`<input class="field" placeholder="Find" data-q>`:""}<div class="list">${rows.map((r,i)=>`<button data-i="${i}">${r.pic||""}<span><b>${esc(r.t)}</b><small>${esc(r.s||"")}</small></span></button>`).join("")}</div>`:`<div class="muted" style="font-size:12.5px">${empty}</div>`}`);
  const q=m.querySelector("[data-q]"); if(q){ q.focus(); q.oninput=()=>{ const t=q.value.toLowerCase(); for(const b of m.querySelectorAll("[data-i]")) b.hidden=!b.textContent.toLowerCase().includes(t); }; }
  for(const b of m.querySelectorAll("[data-i]")) b.onclick=async()=>{ b.disabled=true; await onPick(rows[+b.dataset.i]); m.close(); }; return m; }
async function soShareSend(to,body,card){ const T=$("so-text"), note=T?.value.trim()||"";
  const r=await api().social_send(to,note||body,card); if(!r.ok) return toast(r.error||"Couldn't share that");
  if(note&&T){ S.so.draft[to]=""; T.value=""; T.style.height="auto"; }
  if(S.so.conv&&!S.so.conv.error&&S.so.open===to){ S.so.conv.messages.push(r.message); soRenderMsgs(true); } }
async function soPickGear(anchor,to){ const L=(typeof glLoad==="function"?await glLoad():S.gl?.list)||[];
  soPickList(anchor,"Share a gear loadout",L.map(lo=>({id:lo.id,t:lo.name,s:[lo.scenario,`${(typeof glItems==="function"?glItems(lo):[]).length} items`].filter(Boolean).join(" · ")})),
    "You have no gear loadouts yet. Make one in Gear › Loadouts.",async r=>{ const p=await api().share_gear_payload(r.id); if(!p.ok) return toast(p.error);
      await soShareSend(to,`Shared a gear loadout: ${r.t}`,{kind:"share_loadout",type:"gear",data:p.data}); }); }
async function soPickShip(anchor,to){ const F=await api().fleet_list(); const ships=(F?.ships||[]).filter(x=>x&&x.uid);
  const m=soPickList(anchor,"Share a ship loadout: pick the ship",ships.map(x=>({id:x.uid,t:x.full||x.name,s:x.nickname||x.maker||""})),"My Fleet is empty. Add your ships first.",
    async r=>{ const L=await api().fleet_loadouts(r.id); if(!L.ok) return toast(L.error); const one=L.loadouts.length===1;
      const go=async lid=>{ const p=await api().share_ship_payload(r.id,lid); if(!p.ok) return toast(p.error);
        await soShareSend(to,`Shared a ship loadout: ${p.data.ship} · ${p.data.name}`,{kind:"share_loadout",type:"ship",data:p.data}); };
      if(one) return go(L.loadouts[0].id);
      setTimeout(()=>soPickList(anchor,`${esc(r.t)}: which loadout?`,L.loadouts.map(x=>({id:x.id,t:x.name,s:[x.id===L.primary?"Primary":"",x.swaps?`${x.swaps} parts changed`:"Stock",x.livery].filter(Boolean).join(" · ")})),"",y=>go(y.id)),0); }); }
async function soPickEvent(anchor,to){ if(typeof ogMiniLoad==="function") await ogMiniLoad(); const now=Date.now()/1000;
  const L=(S.og?.allEv||[]).filter(e=>e.starts+(e.minutes||60)*60>now).sort((a,b)=>a.starts-b.starts);
  soPickList(anchor,"Share an event",L.map(e=>({id:e.id,t:e.title,s:`${e.org?.name||""} · ${new Date(e.starts*1000).toLocaleString([],{weekday:"short",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"})}`})),
    "No upcoming events in your orgs.",r=>soShareSend(to,`Shared an event: ${r.t}`,{kind:"share_event",event:r.id})); }
async function soPickListing(anchor,to){ const r0=await pmCall("mine"); const L=(r0?.listings||[]).filter(l=>l.status==="active");
  soPickList(anchor,"Share one of your listings",L.map(l=>({id:l.id,t:l.title,s:`${l.unit==="quote"?"Quote":pmA(l.price)}${l.kind==="item"&&l.qty?` · ${l.qty} left`:""}`,pic:l.photo?`<img class="so-att-ph" src="${esc(l.photo)}" alt="" onerror="this.remove()">`:""})),
    "You have no active listings. List something under Market.",r=>soShareSend(to,`Shared a listing: ${r.t}`,{kind:"share_listing",listing:r.id})); }
function soPickOrg(anchor,to){ const orgs=S.og?.mine?.orgs||[];
  const send=async o=>{ const r=await ogCall("invite",{org:o.id,member:to}); toast(r.ok?`Invitation to ${o.name} sent`:r.error); if(r.ok) soLoadConv(true); };
  if(orgs.length===1) return send(orgs[0]);
  soPickList(anchor,"Invite to which org?",orgs.map(o=>({id:o.id,name:o.name,t:o.name,s:`[${o.tag}] · ${o.my_rank||""}`})),"",send); }
// Squad up with a friend: invite them to your squad, or start a friends' squad (no org needed) with them in it
async function soSquadUp(to){ let sq=S.og?.sq; if(!sq||sq.error){ await ogxSqLoad(); sq=S.og.sq; }
  if(!sq?.squad){ const r=await api().squad("create",{friends:true}); if(!r.ok) return toast(r.error); S.og.sq=r; }
  const r=await api().squad("invite",{member:to}); if(!r.ok) return toast(r.error); S.og.sq=r; if(S.tab==="friends") renderSocialLists();
  toast(`Invited to ${r.squad?.name||"your squad"}. You'll see each other's stats once they join`); soLoadConv(true); if(typeof ogPane==="function") ogPane(); }

// A shared card in the chat: a loadout (with Add to mine), an event (with Going / Maybe for org members), a listing
function soShareHtml(m,time){ const c=m.card, from=m.mine?"":esc(S.so.conv?.with?.name||"");
  const box=(cls,inner)=>`<div class="so-share ${cls} ${m.mine?"mine":""}">${inner}<span class="st">${m.mine?(c.kind==="listing_ask"?"You asked":"You shared"):`From ${from}`} · ${time}${m.mine?`<span class="so-tick ${m.read?"seen":""}">${m.read?" ✓✓":" ✓"}</span>`:""}</span></div>`;
  const note=m.body&&!/^Shared (a|an) /.test(m.body)&&!(c.kind==="listing_ask")?`<div class="so-share-note">${esc(m.body)}</div>`:"";
  if(c.kind==="share_loadout"){ const d=c.data||{};
    if(c.type==="ship"){ const ph=d.photo||(typeof ogxVehPhoto==="function"?ogxVehPhoto(d.ship):null), sw=(d.parts||[]).filter(p=>p.swapped);
      const stats=(typeof SHIP_STATS!=="undefined"?SHIP_STATS:[]).filter(([k])=>d.stats?.[k]!=null).slice(0,6).map(([k,l,f])=>`<div><span>${esc(l)}</span><b>${esc(f(d.stats[k]))}</b></div>`).join("");
      return box("lo ship",`${note}<div class="so-share-hero" ${ph?`style="background-image:url('${esc(ph)}')"`:""}><span class="k">Ship loadout</span><b>${esc(d.name)}</b><small>${esc(d.ship||"")}${d.livery?` · ${esc(d.livery)}`:""}</small></div>
        ${stats?`<div class="so-share-stats">${stats}</div>`:""}
        ${sw.length?`<div class="so-share-parts">${sw.slice(0,8).map(p=>`<span title="${esc(p.slot)}">${esc(p.name)}</span>`).join("")}${sw.length>8?`<span class="muted">+${sw.length-8} more</span>`:""}</div>`:`<div class="muted" style="font-size:12px">All stock parts</div>`}
        ${m.mine?"":`<div class="so-share-acts"><button class="btn small primary" data-soshare="ship" data-mid="${m.id}">Add to my ${esc(d.short||"ship")}</button></div>`}`); }
    const items=typeof glItems==="function"?glItems(d).filter(i=>i.name):[];
    return box("lo gear",`${note}<div class="so-share-h"><span class="so-share-ic">${soRailIc("gear")}</span><div><span class="k">Gear loadout</span><b>${esc(d.name)}</b>${d.scenario?`<small>${esc(d.scenario)}</small>`:""}</div></div>
      <div class="so-share-items">${items.slice(0,10).map(i=>`<div class="it"><span class="pic" data-gpic="${esc(i.name)}"></span><span>${esc(i.name)}${i.qty>1?` ×${i.qty}`:""}</span></div>`).join("")}${items.length>10?`<div class="muted">+${items.length-10} more</div>`:""}</div>
      ${m.mine?"":`<div class="so-share-acts"><button class="btn small primary" data-soshare="gear" data-mid="${m.id}">Add to my loadouts</button></div>`}`); }
  if(c.kind==="share_event"){ const o=c.org||{};
    if(c.gone) return box("ev",`${note}<div class="muted">That event isn't on the calendar any more.</div>`);
    const dt=c.starts?new Date(c.starts*1000):null, date=dt?`<div class="so-ev-date"><span>${dt.toLocaleDateString([],{month:"short"})}</span><b>${dt.getDate()}</b><span>${dt.toLocaleDateString([],{weekday:"short"})}</span></div>`:"";
    if(c.private) return box("ev",`${note}<div class="so-share-h">${date}<div><span class="k">${esc(o.name||"Org")} event</span><b>${esc(c.title)}</b><small>Only ${esc(o.name||"the org")}'s members can see the details.</small></div></div>`);
    const pay=typeof ogPayText==="function"?ogPayText(c.pay,c.minutes):"";
    return box("ev",`${note}<div class="so-share-h">${date}<div><span class="k">${soCardLogo(o,"so-card-logo xs")} ${esc(o.name||"")} · ${esc(c.type||"Event")}</span><b>${esc(c.title)}</b>
        <small>${dt?dt.toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}):""}${c.minutes?` · ${typeof ogDur==="function"?ogDur(c.minutes):c.minutes+" min"}`:""}${c.location?` · ◆ ${esc(c.location)}`:""}</small></div></div>
      ${c.waypoint&&typeof ogWpWhere==="function"?`<div class="so-ev-meet">${typeof OG_NAV_IC!=="undefined"?OG_NAV_IC:""}Custom location ${esc(ogWpWhere(c.waypoint))}</div>`:""}
      ${c.description?`<div class="so-share-note">${esc(c.description)}</div>`:""}${pay?`<div class="so-ev-pay">💰 ${pay}</div>`:""}
      ${(c.goals||[]).length?`<div class="so-share-parts">${c.goals.map(g=>`<span>◎ ${esc(g.text)}</span>`).join("")}</div>`:""}
      <div class="so-share-acts"><span class="muted">${c.going} going${c.max?` of ${c.max}`:""}</span>${c.member?`<button type="button" class="so-ev-view" data-soevopen="${c.event}" data-org="${o.id}" title="See everything about it in the org's calendar">View event →</button>`:""}<span class="spacer" style="flex:1"></span>${c.member?`<button class="btn small ${c.mine==="going"?"primary":""}" data-soev="going" data-ev="${c.event}">${c.mine==="going"?"✓ Going":"Going"}</button><button class="btn small ${c.mine==="maybe"?"primary":"ghost"}" data-soev="maybe" data-ev="${c.event}">${c.mine==="maybe"?"✓ Maybe":"Maybe"}</button><button class="btn small ${c.mine==="no"?"primary":"ghost"}" data-soev="no" data-ev="${c.event}">${c.mine==="no"?"✓ Declined":"Decline"}</button>`:""}</div>`); }
  // a listing, shared or asked about
  if(c.gone) return box("ls",`${note}<div class="muted">That listing has been taken down.</div>`);
  const ask=c.kind==="listing_ask", sold=c.status!=="active";
  return box("ls"+(ask?" ask":""),`<div class="so-ls">${c.photo?`<img src="${esc(c.photo)}" alt="" onerror="this.remove()">`:`<span class="so-ls-noph">${PM_ICON}</span>`}
      <div><span class="k">${ask?(m.mine?"You asked about":"Asking about your listing"):"Listing"}</span><b>${esc(c.title)}</b>
        <small>${c.unit==="quote"?"Price on request":pmA(c.price)}${c.unit&&c.unit!=="quote"&&c.unit!=="each"?` / ${esc(c.unit)}`:""}${c.type==="item"&&c.qty!=null?` · ${c.qty} left`:""}${c.location?` · ${esc(c.location)}`:""}${sold?` · <i class="bad">${esc(c.status)}</i>`:""}</small>
        ${c.seller&&!c.mine?`<small>Sold by ${esc(c.seller)}</small>`:""}</div></div>
    ${ask&&m.body?`<div class="so-share-q">${esc(m.body)}</div>`:note}
    <div class="so-share-acts"><button class="btn small ghost" data-solisting="${c.listing}">Open listing</button></div>`); }
function soShareWire(M){ const msg=id=>(S.so.conv?.messages||[]).find(x=>x.id===+id);
  for(const b of M.querySelectorAll("[data-soshare]")) b.onclick=async()=>{ const m=msg(b.dataset.mid); if(!m) return; b.disabled=true; const who=S.so.conv?.with?.name||"";
    const r=b.dataset.soshare==="ship"?await api().share_ship_import(m.card.data,who):await api().share_gear_import(m.card.data,who); b.disabled=false;
    if(!r.ok) return toast(r.error); toast(b.dataset.soshare==="ship"?`Added "${r.name}" to your ${r.ship} in My Fleet`:`Added "${r.name}" to your gear loadouts`);
    b.textContent="✓ Added"; b.disabled=true; if(b.dataset.soshare==="gear"&&typeof glLoad==="function") glLoad(); };
  for(const b of M.querySelectorAll("[data-soev]")) b.onclick=async()=>{ b.disabled=true; const r=await ogCall("rsvp",{event:+b.dataset.ev,status:b.dataset.soev}); b.disabled=false;
    if(!r.ok) return toast(r.error); toast(b.dataset.soev==="going"?"You're going":"Marked as maybe"); M.dataset.k=""; soLoadConv(false); };
  for(const b of M.querySelectorAll("[data-soevopen]")) b.onclick=()=>{ const t=document.querySelector('.tab[data-tab="orgs"]'); S.og.tab="calendar"; S.og.ev=+b.dataset.soevopen; if(S.tab!=="orgs"&&t) t.click(); ogOpen(+b.dataset.org); };
  for(const b of M.querySelectorAll("[data-solisting]")) b.onclick=()=>{ document.querySelector('.tab[data-tab="pm-items"]')?.click(); pmOpen(+b.dataset.solisting); };
  if(typeof fillGearPictures==="function") fillGearPictures(M); }

// Asking a seller about a listing (Market › Message seller): the listing sits above the message box until you send
S.so.askCtx=S.so.askCtx||{};
function soAskCtxHtml(id){ const l=S.so.askCtx?.[id]; if(!l) return "";
  return `<div class="so-askctx">${l.photo?`<img src="${esc(l.photo)}" alt="" onerror="this.remove()">`:`<span class="so-ls-noph">${PM_ICON}</span>`}<div><span class="k">Asking about</span><b>${esc(l.title)}</b><small>${l.unit==="quote"?"Price on request":pmA(l.price)}${l.qty!=null&&l.kind==="item"?` · ${l.qty} left`:""}</small></div><button class="so-ntf-x" data-soctxx="1" title="Not about this listing">×</button></div>`; }
function soCtxWire(id){ const x=document.querySelector("[data-soctxx]"); if(x) x.onclick=()=>{ delete S.so.askCtx[id]; $("so-ctx").innerHTML=""; }; }

// The open chat, every 1.5 s while you're looking at it: are they typing, anything new, have they read yours
setInterval(async()=>{ const id=S.so.open; if(S.tab!=="friends"||!id||document.hidden||!S.so.conv||S.so.conv.error) return;
  let r; try{ r=await api().social_peek(id); }catch(_){ return; } if(!r?.ok||S.so.open!==id) return;
  const T=$("so-typing"); if(T) T.hidden=!r.typing;
  const c=S.so.conv, last=c.messages.at(-1)?.id||0;
  if(r.last&&r.last>last) return soLoadConv(false);
  if(r.seen){ let ch=false; for(const m of c.messages) if(m.mine&&!m.read&&m.sent<=r.seen){ m.read=r.seen; ch=true; } if(ch) soRenderMsgs(false); } },1500);

// =================================================================== Social › Friends › your squad
// A friends squad (one made without an org, from Squad up) has its own page right here in Social, the same page
// Org › Squads shows: your squad mates' live stats, what you share and see, invites, the map window. An org squad
// you're in shows here too. The row sits at the top of the list while you're in a squad or have an invitation.
const SO_SQ_SVG=`<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="9" cy="8" r="3.2"/><path d="M3 19c.6-3.3 3-5 6-5s5.4 1.7 6 5"/><circle cx="17" cy="9" r="2.4"/><path d="M16.5 14.2c2.4.2 4 1.7 4.5 4.3"/></svg>`;
function soSqRow(){ const sq=S.og?.sq; if(!sq||sq.error) return ""; const s=sq.squad, inv=sq.invites||[];
  if(!s&&!inv.length) return "";
  const live=s?s.people.filter(p=>p.id!==sq.me&&p.stats).length:0;
  const sub=s?`${plural(s.people.length,"pilot")}${live?` · ${live} in game`:""} · ${s.org?.name?esc(s.org.name):"Friends squad"}`:`${plural(inv.length,"squad invitation")} waiting`;
  return `<div class="so-row so-th so-sqrow click ${S.so.sqPage?"on":""}" data-sosqpage="1" title="Your squad: live stats, invites and the map window">
    <span class="og-logo sm ogx-sqic">${SO_SQ_SVG}</span><div class="who"><div class="so-th-top"><b>${esc(s?.name||"Squad invitation")}</b>${live?`<i class="so-sq-live">LIVE</i>`:""}</div>
    <div class="so-th-bot"><small>${sub}</small>${inv.length?`<span class="so-n">${inv.length}</span>`:""}</div></div></div>`; }
function soSquadPage(){ if(S.tab!=="friends"){ S.so.wantSq=true; return document.querySelector('.tab[data-tab="friends"]')?.click(); }
  S.so.sqPage=true; S.so.open=null; S.so.conv=null; S.so.ask=null; renderSocialLists(); soSquadRender();
  if(typeof ogxSqLoad==="function") ogxSqLoad().then(()=>{ if(S.so.sqPage&&S.tab==="friends"){ renderSocialLists(); soSquadRender(); } }); }
function soSquadRender(){ const P=$("so-panel"); if(!P||S.tab!=="friends"||!S.so.sqPage) return;
  const sq=S.og?.sq, s=sq&&!sq.error?sq.squad:null, inv=sq&&!sq.error?sq.invites||[]:[];
  const top=P.querySelector(".so-sqpage")?.scrollTop||0;
  const start=`<div class="ogx-card"><div class="ogx-ch"><h3>Friends squad</h3></div><div class="ogx-empty" style="font-size:13px">Squad up with your friends, no org needed. You see each other's live stats in game: health, shields, hull, fuel, ship, speed, altitude, location and more. Up to 12 people.</div>
    <div class="ogx-acts"><input class="field" id="so-sqnew" maxlength="30" placeholder="Name (optional), like Friday night crew"><button class="btn primary small" data-sosqnew="1">+ Start a friends squad</button></div></div>`;
  const invH=inv.map(i=>`<div class="ogx-pend-r">${soAv(i.by||{name:"?"})}<div class="who"><b>${esc(i.name)}${i.org?` <span class="muted" style="font-weight:400">· ${esc(i.org.name)} [${esc(i.org.tag)}]</span>`:` <span class="muted" style="font-weight:400">· Friends squad</span>`}</b><small>${i.by?`${esc(i.by.name)} invited you`:"Invitation"}${i.guest?" as a guest":""} · ${soAgo(i.at)}</small></div>
      <button class="btn small primary" data-ogxsqyes="${i.id}">Join</button><button class="btn small ghost" data-ogxsqno="${i.id}">Decline</button></div>`).join("");
  const body=!sq?`<div class="ogx-empty">Loading your squad…</div>`:sq.error?`<div class="note">${esc(sq.error)}</div>`
    :s?ogxSquadsHtml(null):`<div class="so-sqstart">${invH?`<div class="ogx-card" style="margin-bottom:18px"><div class="ogx-ch"><h3>Squad invitations</h3></div>${invH}</div>`:""}${start}</div>`;
  P.innerHTML=`<div class="so-sqpage og-body ogx-body"><div class="ogx-ph-title"><h2>${s?(s.org?esc(s.org.name)+" squad":"Friends squad"):"Squad"}</h2></div>${body}</div>`;
  const B=P.querySelector(".so-sqpage"); B.scrollTop=top; if(typeof ogWire==="function") ogWire(B);
  const go=B.querySelector("[data-sosqnew]"); if(go) go.onclick=async()=>{ go.disabled=true; let r; try{ r=await api().squad("create",{friends:true,name:B.querySelector("#so-sqnew")?.value||""}); }catch(e){ r={ok:false,error:String(e)}; }
    go.disabled=false; if(!r.ok) return toast(r.error); S.og.sq=r; toast(`Squad "${r.squad?.name||"new"}" has been formed`); renderSocialLists(); soSquadRender(); };
  const row=$("so-lists")?.querySelector(".so-sqrow"); if(row) row.outerHTML=soSqRow()||""; else if(soSqRow()) renderSocialLists();
  for(const b of $("so-lists")?.querySelectorAll("[data-sosqpage]")||[]) b.onclick=()=>soSquadPage(); }
// keeps the row and the page up to date: every 3 s on the page (the cards of mates in game update every second,
// orgdeck.js sqLiveTick), every 15 s elsewhere in Social
let soSqBusy=false, soSqAt=0;
setInterval(async()=>{ if(S.tab!=="friends"||document.hidden||soSqBusy||typeof ogxSqLoad!=="function"||S.so.signed===false) return;
  if(!S.so.sqPage&&Date.now()-soSqAt<15000) return; soSqBusy=true; soSqAt=Date.now();
  const was=JSON.stringify(S.og.sq||null); try{ await ogxSqLoad(); }catch(_){} finally{ soSqBusy=false; }
  if(JSON.stringify(S.og.sq||null)===was) return;
  if(!S.so.sqPage){ renderSocialLists(); return; }
  const typing=document.activeElement?.closest?.("#so-panel input,#so-panel textarea");
  if(!typing&&!S.og.sqRen) soSquadRender(); else { const row=$("so-lists")?.querySelector(".so-sqrow"); if(row) row.outerHTML=soSqRow(); } },3000);
