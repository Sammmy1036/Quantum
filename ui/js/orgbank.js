// Quantum UI: Org › Bank & Stores (server: orgbank.py).
// One of several classic scripts sharing one global scope; index.html loads it after orgfleet.js (and before orgdeck.js).
"use strict";
// Star Citizen has no shared org wallet or hangar, so this is the org's record of it: the treasury is aUEC the
// treasurer holds for the org, stores are items members hold for it (who, how many, where), goals are what the org is
// saving or gathering for, and every change is an entry in one ledger (the history, everyone's contributions, the
// balance). A member's deposit counts once the treasurer confirms it; asking for money waits for an approver; items
// count as soon as the member holding them adds them. The server checks every change and who may make it.
S.og.bk=null; S.og.bkOrg=null; S.og.bv="dash"; S.og.bkForm=null; S.og.bkQ=""; S.og.bkF={kind:"",who:"",where:"",sort:"name"};
S.og.bkHist="all"; S.og.bkGoals="active"; S.og.bkBusy=false; S.og.bkPick=null;
const OBK_VIEWS=[["dash","Dashboard"],["goals","Goals"],["wikelo","Wikelo"],["stores","Stores"],["contrib","Contributions"],["history","History"],["perms","Permissions"]];
const OBK_KIND={commodity:"Commodity",component:"Ship component",weapons:"Weapon",attachments:"Attachment",armor:"Armor",gadgets:"Gadget",
  clothing:"Clothing",consumables:"Medical & food",utility:"Key",vehicle:"Vehicle",other:"Other"};
const OBK_ICON={in:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',out:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>',
  move:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h13l-3-3M20 16H7l3 3"/></svg>',ask:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 9a3 3 0 1 1 4 2.8c-.7.3-1 .9-1 1.7M12 17h.01"/></svg>',
  search:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  box:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7l9-4 9 4-9 4-9-4zM3 7v10l9 4 9-4V7M12 11v10"/></svg>',
  coin:'<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" clip-rule="evenodd" d="M4.325 14.205c.034-.162.065-.325.103-.486.046-.19.052-.374.017-.57a7 7 0 0 1-.092-1.81c.01-.124.012-.25.018-.375-.153.17-.274.343-.39.52a.3.3 0 0 0-.03.131c-.034.886.084 1.75.374 2.59m15.383.011c.016-.05.035-.099.049-.15.2-.708.276-1.43.313-2.165.02-.41-.223-.65-.421-.937a1 1 0 0 0-.004.255c.059.613.05 1.227-.074 1.829-.085.413.047.782.137 1.168M5.733 16.9c-.036-.197-.071-.352-.09-.51a1.6 1.6 0 0 0-.214-.591 14 14 0 0 1-.552-1.124c-.122-.278-.206-.572-.32-.896l-.162.744c.308.87.87 1.88 1.338 2.377m12.578-.03q.028-.027.052-.057c.479-.619.847-1.3 1.157-2.018.156-.362-.036-.658-.08-.984-.191.653-.422 1.285-.787 1.85-.243.377-.295.787-.341 1.21ZM16.922 5.926l-.014.027.072.062a7.2 7.2 0 0 1 1.416 1.614c.197.314.519.447.802.644a7.4 7.4 0 0 0-1.569-2.192zM4.792 8.263l.03.03c.132-.093.261-.194.4-.279.174-.107.299-.253.41-.423a7.4 7.4 0 0 1 1.367-1.554l.133-.12-.756.162A7.9 7.9 0 0 0 4.79 8.263Zm-1.253 2.392c-.016.013-.031.018-.035.029q-.01.027-.012.057c-.093.857-.094 1.712.054 2.564.045.26.328.654.569.798 0-.013.005-.027.002-.038A8.2 8.2 0 0 1 3.82 11.5a.4.4 0 0 0-.018-.135q-.128-.354-.263-.71M4.581 7.59a8 8 0 0 0-1.02 2.716l.265.72c.112-.8.289-1.57.616-2.293.171-.376.134-.756.14-1.143Zm14.835.002c0 .151.004.302 0 .453-.008.23.058.439.135.655q.255.714.452 1.444c.078.286.107.585.166.916l.274-.755a7.9 7.9 0 0 0-1.027-2.713M5.05 12.79c.35 3.305 3.188 5.778 6.029 6.023v-.268c-3.205-.647-5.113-2.555-5.75-5.754zm7.766-7.486c3.207.639 5.12 2.55 5.758 5.752h.278c-.36-3.411-3.355-5.84-6.036-6.01zm-1.734-.277c-3.26.347-5.777 3.144-6.023 6.03h.268c.646-3.204 2.555-5.112 5.755-5.752zm7.493 7.769c-.65 3.208-2.56 5.112-5.755 5.748v.277c3.044-.306 5.7-2.886 6.032-6.025zm-6.62 5.397a6.27 6.27 0 0 0 6.263-6.276 6.265 6.265 0 0 0-6.26-6.258 6.27 6.27 0 0 0-6.276 6.264c-.001 3.457 2.816 6.274 6.272 6.27Zm-4.015.185-.08-.039.054.065c.08.139.166.273.235.416a.57.57 0 0 0 .328.3l1.475.554q.107.041.215.085l-.012.06c-.078-.007-.162.001-.233-.025-.494-.178-.984-.368-1.478-.545a2.7 2.7 0 0 0-.495-.128c-.175-.028-.355-.03-.533-.042.537.436 1.939 1.04 2.588 1.145.026.004.054.01.078.005.459-.101.816.148 1.227.341l-.782.467.014.041c.256.011.525.075.767.02.248-.057.47-.23.742-.37.39.42.885.462 1.44.313l-.805-.477c.252-.111.457-.22.675-.293.141-.047.3-.043.45-.058.118-.013.24-.003.352-.032a8.5 8.5 0 0 0 2.307-.983q.07-.047.14-.096c-.163-.015-.314.01-.465.01-.239-.001-.449.077-.668.167-.46.191-.933.351-1.403.518-.068.024-.148.013-.223.018l-.008-.058q.099-.041.198-.08c.468-.172.933-.355 1.405-.513.378-.126.46-.475.659-.76-.043-.005-.056-.01-.065-.007a3 3 0 0 0-.14.079 8.2 8.2 0 0 1-1.827.793c-.148.044-.293.12-.423.207a5.2 5.2 0 0 1-1.377.67.93.93 0 0 1-.568-.01 5 5 0 0 1-1.404-.705.8.8 0 0 0-.243-.131 8 8 0 0 1-2.117-.922m9.406-13.244L17.3 5.1l-.018.018.035.047c.045.117.094.233.135.352.082.243.226.439.41.622.53.528.964 1.131 1.326 1.786.02.036.046.067.081.119v-.758a8.6 8.6 0 0 0-1.922-2.15Zm2.587 8.958c.121-.133.251-.259.359-.401a.8.8 0 0 0 .15-.312c.147-.744.164-1.495.111-2.25-.01-.157-.037-.313-.056-.47a5 5 0 0 0-.285.674.5.5 0 0 0-.027.175 8.4 8.4 0 0 1-.291 2.55l-.013.092zm-1.02 2.78c-.114.053-.227.11-.343.158-.244.1-.44.255-.62.452a7.7 7.7 0 0 1-1.662 1.364l-.145.092c.173.019.336-.009.498-.008.206.002.365-.082.524-.204a8.8 8.8 0 0 0 1.814-1.87l-.018-.017zM6.66 5.135a8.5 8.5 0 0 0-1.924 2.156v.776c.047-.078.08-.132.111-.187.338-.616.736-1.192 1.242-1.677.309-.296.462-.655.6-1.035l.045-.08zM5.497 16.908l.045.014.03-.034-.05-.01c-.49-.666-.912-1.372-1.188-2.153-.124-.35-.417-.545-.638-.808a.2.2 0 0 0 .002.105c.177.678.445 1.318.761 1.943.207.407.466.734.913.881.044.015.084.041.125.062m-.409-.036-.065-.042c.02.041.026.056.034.07a8.6 8.6 0 0 0 1.746 1.795c.276.21.69.308 1.063.245l-.07-.047a8.2 8.2 0 0 1-1.924-1.602.4.4 0 0 0-.12-.102c-.22-.109-.442-.212-.664-.317m15.237-2.95c-.164.166-.331.328-.49.5a.6.6 0 0 0-.12.201 8.4 8.4 0 0 1-1.262 2.284l.019.019.056-.038c.443-.153.799-.402.98-.859.066-.165.168-.316.243-.48.242-.524.46-1.058.568-1.63l.004-.005zm-1.57-5.72-.001-.01c-.007-.007 0 0 .006.008.033.072.062.146.097.216a7 7 0 0 1 .651 1.878c.07.375.336.618.512.922a7.6 7.6 0 0 0-.655-2.643c-.12-.079-.222-.152-.33-.217-.09-.056-.186-.103-.28-.153ZM5.227 8.189l-.586.382a7.5 7.5 0 0 0-.654 2.65c.173-.314.447-.561.517-.944.069-.37.187-.733.314-1.089.12-.336.282-.657.425-.984l.028-.025-.01-.013zm2.711 10.64.08.041-.053-.074q-.088-.155-.176-.312a1.8 1.8 0 0 0-.506-.578 7 7 0 0 1-1.375-1.387q-.045-.056-.093-.109.007.294.07.563a.66.66 0 0 0 .13.28 7.8 7.8 0 0 0 1.923 1.576m10.25-2.445-.002.038c-.014.338-.02.67-.288.946-.559.575-1.17 1.08-1.88 1.47.2-.285.304-.629.603-.851a7 7 0 0 0 1.569-1.605zM11.99 6.275c3.104.01 5.628 2.558 5.617 5.674a5.655 5.655 0 0 1-5.663 5.628c-3.124-.006-5.66-2.548-5.651-5.664.009-3.126 2.557-5.647 5.697-5.638M12.68 2c.037.011.073.03.11.033 1.583.123 3.06.583 4.405 1.425 2.607 1.631 4.175 3.97 4.69 7.007l.115.655v1.8c-.015.032-.037.062-.043.096-.107.555-.174 1.12-.322 1.664-1.052 3.879-4.445 6.79-8.419 7.25-.113.013-.48.046-.591.07h-1c-.033-.014-.569-.037-.602-.042-.231-.033-.464-.055-.693-.095-2.17-.38-4.026-1.357-5.55-2.947-1.457-1.52-2.343-3.329-2.665-5.411-.042-.275-.077-.55-.115-.825v-1.36c.012-.043.028-.086.034-.13.063-.427.1-.86.19-1.282a9.77 9.77 0 0 1 2.693-4.96c1.554-1.556 3.424-2.502 5.6-2.835.267-.04.535-.075.803-.113zm-.712 4.097c-3.21-.012-5.84 2.608-5.848 5.827-.008 3.188 2.613 5.82 5.805 5.83a5.84 5.84 0 0 0 5.855-5.817c.008-3.206-2.6-5.828-5.812-5.84m1.38.856v3.782h-.973V7.734h-.777v3.66h1.74v.967h-1.741v3.752h.767v-2.88h.981v3.665c-.904.278-1.812.228-2.73.01v-9.97a5.2 5.2 0 0 1 2.732.015Zm-3.246.136v9.633c-.834-.333-1.532-.824-2.08-1.506a6 6 0 0 1-.455-.67l-.14-.23-.072-.116a.53.53 0 0 1-.063-.264 777 777 0 0 1 0-4.04.6.6 0 0 1 .052-.248 5.2 5.2 0 0 1 .844-1.231c.016-.018.037-.031.08-.067v.218q-.002 2.61.005 5.22c0 .118.041.25.102.352.192.326.431.617.75.896V7.604zm3.763.052c1.36.452 2.804 1.882 3.12 3.596q-.048.008-.096.011h-.79c-.252-.747-.638-1.405-1.25-1.953v2.61h2.271v.956h-2.274v2.65a4.6 4.6 0 0 0 1.176-1.775h.923c-.048 1.177-1.72 3.066-3.08 3.47z"/></svg>'};

// ---- small helpers
const obkCan=k=>new Set(S.og.bk?.can||[]).has(k);
const obkPerson=(d,id)=>(d?.people||[]).find(p=>p.id===id)||{id,name:id?"a former member":"—"};
const obkName=(d,id)=>id&&id===d?.me?"You":obkPerson(d,id).name;
const obkFmtN=n=>{ n=+n||0; return Math.abs(n)>=1e6?`${(n/1e6).toFixed(n%1e6?2:0).replace(/\.?0+$/,"")}M`:Math.abs(n)>=1e4?`${Math.round(n/1e3)}k`:Math.round(n).toLocaleString(); };
// (the unit is what someone typed, maybe another org member: nothing that could be markup is let through)
const obkUnit=u=>String(u??"").replace(/[<>&"'`=]/g,"").slice(0,16);
const obkQty=(q,u)=>{ q=+q||0; u=obkUnit(u); const s=q===Math.round(q)?Math.round(q).toLocaleString():q.toLocaleString(undefined,{maximumFractionDigits:2}); return u?`${s} ${u}`:`×${s}`; };
const obkAgo=t=>{ const a=Math.max(0,Date.now()/1000-t); return a<90?"just now":a<3600?`${Math.round(a/60)} min ago`:a<86400?`${Math.round(a/3600)} h ago`:a<172800?"yesterday":`${Math.round(a/86400)} days ago`; };
// "750k", "1.2m", "4,812,500" -> a number (aUEC or a quantity)
function obkNum(s){ s=String(s??"").trim().toLowerCase().replace(/[, _]/g,"").replace(/auec$/,""); const m=s.match(/^(\d*\.?\d+)([kmb])?$/); if(!m) return NaN;
  return +m[1]*({k:1e3,m:1e6,b:1e9}[m[2]]||1); }
// An item's picture: "g:<name>" is a Gear picture (weapons, armor, gadgets, medical, keys…), "w:<wiki name>" a commodity's
// or component's (the same pictures as their own pages); none: a box
function obkPic(pic,cls="obk-pic"){ const p=String(pic||"");
  if(p.startsWith("g:")) return `<span class="${cls}" data-gpic="${esc(p.slice(2))}">${OBK_ICON.box}</span>`;
  if(p.startsWith("w:")) return `<span class="${cls}" data-pic="${esc(p.slice(2))}">${OBK_ICON.box}</span>`;
  if(p.startsWith("u:https://")) return `<span class="${cls}"><img src="${esc(p.slice(2))}" alt="" loading="lazy" referrerpolicy="no-referrer"></span>`;
  return `<span class="${cls}">${OBK_ICON.box}</span>`; }
function obkFillPics(P){ try{ if(typeof fillGearPictures==="function") fillGearPictures(P); }catch(_){} try{ if(typeof fillPictures==="function") fillPictures(P); }catch(_){} }
const obkStoreValue=d=>(d.items||[]).reduce((a,i)=>a+(i.value_each?i.value_each*i.qty:0),0);

async function obkLoad(oid,quiet){ oid=oid||S.og.cur; if(!oid) return;
  if(!quiet&&S.og.bkOrg!==oid){ S.og.bk=null; S.og.bkForm=null; S.og.bkQ=""; S.og.bv="dash"; }
  S.og.bkOrg=oid; if(!quiet) ogRender();
  const r=await ogCall("bank?org="+oid); if(S.og.cur!==oid) return;
  S.og.bk=r.ok?r:{error:r.status==="unavailable"||r.status==="not_found"||r.status==="http_404"?"The Quantum server doesn't have the org bank yet.":r.error};
  if(S.tab==="orgs"&&S.og.tab==="bank"&&!obkTyping()) ogRender(); }
const obkTyping=()=>!!document.activeElement?.closest?.("#og-panel .obk-form input,#og-panel .obk-form textarea,#og-panel .obk-form select,#og-panel .obk-search input");
async function obkDo(path,body,msg){ if(S.og.bkBusy) return null; S.og.bkBusy=true;
  const r=await ogCall("bank/"+path,{org:S.og.cur,...body}); S.og.bkBusy=false;
  if(!r.ok){ toast(r.error); return null; } S.og.bk=r; if(msg) toast(msg); ogRender(); return r; }

// =================================================================== the page
function ogBankHtml(od){ const d=S.og.bk;
  if(!d) return `<div class="ogx-empty">Loading the org bank…</div>`;
  if(d.error) return `<div class="ogx-card"><div class="ogx-empty">${esc(d.error)}</div></div>`;
  if(d.hidden) return `<div class="ogx-card"><div class="ogx-empty">${esc(d.message||"Your rank can't see the org bank.")}</div></div>`;
  const v=S.og.bv, todo=(d.todo_entries||[]).length;
  const bar=`<div class="obk-bar"><nav class="obk-sub">${OBK_VIEWS.map(([k,n])=>`<button data-obkv="${k}" class="${v===k?"on":""}">${n}${k==="dash"&&todo?`<i>${todo}</i>`:""}</button>`).join("")}</nav>
    <span class="obk-sp"></span>
    <label class="obk-search">${OBK_ICON.search}<input data-obkq="1" placeholder="Find an item in org stores" value="${esc(S.og.bkQ)}" autocomplete="off" spellcheck="false" aria-label="Search org stores"></label>
    ${obkCan("spend")?`<button class="btn small" data-obkform="expense">Log expense</button>`:""}
    ${obkCan("deposit")?`<button class="btn small primary" data-obkform="deposit">+ Deposit aUEC</button>`:""}</div>`;
  const body=v==="goals"?obkGoalsHtml(d):v==="wikelo"?obkWikeloHtml(d):v==="stores"?obkStoresHtml(d):v==="contrib"?obkContribHtml(d):v==="history"?obkHistoryHtml(d):v==="perms"?obkPermsHtml(d,od):ogDashBoard("bank",od.org.id,k=>obkDashWidget(k,d));
  return bar+body+(S.og.bkForm?obkFormHtml(d,S.og.bkForm):""); }

function obkSpark(series){ const s=(series||[]).filter(x=>x!=null); if(s.length<2) return "";
  const lo=Math.min(...s), hi=Math.max(...s), span=hi-lo||1, W=400, H=60;
  const pts=s.map((v,i)=>`${(i/(s.length-1)*W).toFixed(1)},${(H-6-(v-lo)/span*(H-14)).toFixed(1)}`).join(" ");
  return `<svg class="obk-spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><polyline class="f" points="${pts} ${W},${H} 0,${H}"/><polyline class="l" points="${pts}"/></svg>`; }
// ---- Dashboard: bank and stores widgets you lay out yourself (⚙ Customise). The engine is ogDashBoard (orgdash.js);
// these are its widgets: [title, group, default size, (unused), a line about it], the groups, and the first layout.
const OBD_GROUPS=["Money","Stores","Goals","People"];
const OBD_W={
  treasury:["Treasury balance","Money",2,"","The balance, in and out this month, who holds it and its trend"],
  review:["Needs Review","Money",1,"","How many bank requests are waiting for you"],
  waiting:["Waiting for you","Money",2,"","Deposits to confirm and requests to answer, right here (shows when there are any)"],
  activity:["Recent activity","Money",2,"","The latest deposits, spending and items"],
  stores:["Stores","Stores",1,"","How many items, their value, holders and locations"],
  valuable:["Most valuable items","Stores",1,"","What the org holds, most valuable first"],
  holding:["Held by you","Stores",1,"","Org items you're holding"],
  goals:["Org goals","Goals",2,"","Active goals and how close they are"],
  wikelo:["Wikelo","Goals",2,"","One of Wikelo's orders the org (or you) is gathering for: each item and who holds it"],
  contributors:["Top contributors","People",1,"","This month's biggest contributors"]};
const OBD_DEFAULT={rows:[{cols:[2,1,1],cells:[["treasury"],["stores"],["review"]]},{cols:[1],cells:[["waiting","goals"]]},{cols:[1.6,1],cells:[["activity"],["contributors"]]}]};

function obkDashWidget(k,d){ const items=d.items||[], todo=d.todo_entries||[];
  const card=(t,body,right="")=>`<div class="ogx-card"><div class="ogx-ch"><h3>${t}</h3>${right}</div>${body}</div>`;
  const empty=t=>`<div class="ogx-empty">${t}</div>`, go=(v,t)=>`<div class="ogx-ch-r"><button class="obk-lnk" data-obkv="${v}">${t}</button></div>`;
  const itemRows=L=>`<div class="ogd-list">${L.map(i=>`<div class="ogd-row">${obkPic(i.pic,"obk-pic")}<div class="who"><b>${esc(i.name)}</b><small>${obkQty(i.qty,i.unit)}${i.location?` · ${esc(i.location)}`:""}</small></div>${i.value_each?`<span class="ogd-v">${obkFmtN(i.value_each*i.qty)}</span>`:""}</div>`).join("")}</div>`;
  switch(k){
    case "treasury": return `<div class="obk-kpi big"><div class="obk-k">Treasury balance</div><div class="obk-bal">${Math.round(d.balance||0).toLocaleString()} <small>aUEC</small></div>
        <div class="obk-meta"><span><b class="in">+${obkFmtN(d.month_in)}</b> in this month</span><span><b class="out">−${obkFmtN(d.month_out)}</b> out this month</span>
          ${d.treasurer?`<span>Held by <b>${esc(obkName(d,d.treasurer))}</b> (Treasurer)</span>`:""}</div>${obkSpark(d.series)}</div>`;
    case "stores":{ const holders=new Set(items.map(i=>i.holder)), places=new Set(items.map(i=>(i.location||"").toLowerCase()).filter(Boolean)), val=obkStoreValue(d);
      return `<div class="obk-kpi"><div class="obk-k">Stores</div><div class="obk-num">${items.length} <small>${items.length===1?"item":"items"}</small></div>
        <div class="obk-meta">${val?`≈ ${obkFmtN(val)} aUEC · `:""}${plural(holders.size,"holder")} · ${plural(places.size,"location")}</div>
        <button class="obk-lnk" data-obkv="stores">Browse stores</button></div>`; }
    case "review": return `<div class="obk-kpi ${todo.length?"warn":""}"><div class="obk-k">Needs Review</div><div class="obk-num">${todo.length}</div>
        <div class="obk-meta">${todo.length?obkTodoSummary(todo):"Nothing waiting for you"}</div></div>`;
    case "waiting": return todo.length?`<div class="ogx-card obk-todo"><div class="ogx-ch"><h3>Waiting for you</h3><span class="ogx-pill warn">${todo.length}</span></div>${todo.map(e=>obkTodoRow(d,e)).join("")}</div>`:"";
    case "goals":{ const G=(d.goals||[]).filter(g=>g.status==="active"&&g.kind!=="wikelo");
      return card("Org goals",G.length?`<div class="obk-gstrip">${G.slice(0,6).map(g=>obkGoalMini(d,g)).join("")}</div>`:empty(`No goals yet.${obkCan("goals")?" Set one: aUEC, a vehicle to buy for the org, or items for an op.":""}`),
        `<span class="ogx-pill">${G.length} active</span><div class="ogx-ch-r"><button class="obk-lnk" data-obkv="goals">All goals</button>${obkCan("goals")?`<button class="btn small" data-obkform="goal">+ New goal</button>`:""}</div>`); }
    case "activity": return card("Recent activity",(d.entries||[]).length?d.entries.slice(0,8).map(e=>obkEntryRow(d,e,true)).join(""):empty("Nothing yet. Deposits, spending and items show up here."),go("history","Full history"));
    case "contributors":{ const tops=[...(d.contrib||[])].map(c=>({...c,month:(c.auec_month||0)+(c.items_value_month||0)})).filter(c=>c.month>0).sort((a,b)=>b.month-a.month).slice(0,6), mx=Math.max(1,...tops.map(c=>c.month));
      return card(`Top contributors · ${esc(new Date().toLocaleDateString([], {month:"long"}))}`,(tops.length?tops.map(c=>`<div class="obk-top"><div class="row"><b>${esc(obkName(d,c.who))}</b><span>${obkFmtN(c.month)}</span></div><div class="obk-meter"><i style="width:${Math.max(3,Math.round(c.month/mx*100))}%"></i></div></div>`).join(""):empty("No contributions this month yet."))
        +`<div class="obk-note">Counts confirmed aUEC deposits plus items at their store value.</div>`); }
    case "valuable":{ const L=[...items].sort((a,b)=>(b.value_each||0)*b.qty-(a.value_each||0)*a.qty).slice(0,8);
      return card("Most valuable items",L.length?itemRows(L):empty("The stores are empty."),go("stores",`${items.length} items`)); }
    case "wikelo": return typeof wkWidgetHtml==="function"?wkWidgetHtml(d,S.og.cur):"";
    case "holding":{ const L=items.filter(i=>i.holder===d.me);
      return card(`Held by you · ${L.length}`,L.length?itemRows(L.slice(0,10))+(L.length>10?`<a class="ogx-more" data-obkv="stores">+ ${L.length-10} more</a>`:""):empty("You aren't holding any org items."),go("stores","Stores")); }
  }
  return ""; }
function obkTodoSummary(todo){ const n=k=>todo.filter(e=>e.kind===k).length, p=[];
  if(n("deposit")) p.push(plural(n("deposit"),"deposit")+" to confirm"); if(n("withdrawal")) p.push(plural(n("withdrawal"),"money request"));
  if(n("item_request")) p.push(plural(n("item_request"),"item request")); return p.join(" · "); }
function obkTodoRow(d,e){ const who=esc(obkName(d,e.member));
  const what=e.kind==="deposit"?`<b>${who}</b> says they sent you <b class="in">${Math.round(e.amount).toLocaleString()} aUEC</b>`
    :e.kind==="withdrawal"?`<b>${who}</b> asks for <b class="out">${Math.round(e.amount).toLocaleString()} aUEC</b>`
    :`<b>${who}</b> asks for <b>${esc(obkQty(e.qty,e.unit))} ${esc(e.item_name)}</b>${e.location?` <span class="muted">(at ${esc(e.location)})</span>`:""}`;
  const [no,yes]=e.kind==="deposit"?["Not received","Confirm"]:e.kind==="withdrawal"?["Decline","Approve & pay"]:["Decline","Handed over"];
  return `<div class="obk-todorow"><div class="t">${what}<div class="s">${e.note?`“${esc(e.note)}” · `:""}${obkAgo(e.at)}</div></div>
    <button class="btn small ghost" data-obkdecide="${e.id}" data-yes="0">${no}</button><button class="btn small primary" data-obkdecide="${e.id}" data-yes="1">${yes}</button></div>`; }
// One ledger entry as a line: icon, what happened, the amount and its state
function obkEntry(d,e){ const who=obkName(d,e.member), by=obkName(d,e.by), oth=obkName(d,e.other), it=`${obkQty(e.qty,e.unit)} ${e.item_name||""}`;
  const k=e.kind; let ic="in", title="", amt="", cls="in";
  if(k==="deposit"){ title=`Deposit from ${who}`; amt="+"+Math.round(e.amount).toLocaleString(); }
  else if(k==="expense"){ ic="out"; cls="out"; title=`Expense${e.note?`: ${e.note}`:""}`; amt="−"+Math.round(e.amount).toLocaleString(); }
  else if(k==="payout"){ ic="out"; cls="out"; title=`Paid ${who}`; amt="−"+Math.round(e.amount).toLocaleString(); }
  else if(k==="withdrawal"){ ic="out"; cls="out"; title=`${e.status==="pending"?"Money request":"Withdrawal"}: ${who}`; amt="−"+Math.round(e.amount).toLocaleString(); }
  else if(k==="item_in"){ title=`Items in: ${it}`; amt="items"; }
  else if(k==="item_out"){ ic="out"; cls="out"; title=`Items out: ${it}`; amt="items"; }
  else if(k==="item_move"){ ic="move"; cls="mv"; title=`Handed over: ${it}`; amt="items"; }
  else if(k==="item_request"){ ic="ask"; cls="mv"; title=`${who} asked for ${it}`; amt="items"; }
  const sub=k==="item_in"?`Held by ${who}${e.location?` at ${e.location}`:""}`:k==="item_move"?`${who} → ${oth}${e.location?` · ${e.location}`:""}`
    :k==="item_request"?`From ${oth}`:k==="expense"?`Logged by ${by}`:k==="payout"?`By ${by}`:"";
  const goal=e.goal?(d.goals||[]).find(g=>g.id===e.goal):null;
  const st=e.status==="pending"?(k==="deposit"?`Waiting for ${obkName(d,d.treasurer)==="You"?"you":"the treasurer"}`:k==="item_request"?`Waiting for ${oth==="You"?"you":oth}`:"Waiting for an officer")
    :e.status==="voided"?"Taken back":e.status==="declined"?(k==="deposit"?"Not received":"Turned down"):e.status==="cancelled"?"Withdrawn":e.status==="confirmed"&&k==="deposit"&&e.decided_by&&e.decided_by!==e.member?"Confirmed":"Recorded";
  const fix=e.status==="voided"?`Taken back by ${obkName(d,e.void_by)}${e.void_reason?`: ${e.void_reason}`:""}`:"";
  return {ic,cls,title,fix,sub:[sub,(k==="item_out"&&e.note)?`“${e.note}”`:(k!=="expense"&&e.note?`“${e.note}”`:""),goal?`Goal: ${goal.title}`:"",obkAgo(e.decided_at||e.at)].filter(Boolean).join(" · "),
    amt,st,wait:e.status==="pending",dim:e.status==="declined"||e.status==="cancelled"||e.status==="voided",voided:e.status==="voided"}; }
function obkEntryRow(d,e,acts){ const x=obkEntry(d,e);
  return `<div class="obk-row ${x.dim?"dim":""} ${x.voided?"void":""}"><span class="obk-ic ${x.cls}">${OBK_ICON[x.ic]}</span><div class="t"><b>${esc(x.title)}</b><div class="s">${esc(x.sub)}</div>${x.fix?`<div class="fix">${esc(x.fix)}</div>`:""}</div>
    <div class="a"><b class="${x.cls}">${esc(x.amt)}</b><div class="${x.wait?"wait":"s"}">${esc(x.st)}</div>${acts&&e.mine&&e.status==="pending"?`<button class="obk-lnk" data-obkcancel="${e.id}">Withdraw</button>`:""}
      ${acts&&(e.can_edit||e.can_void)?`<button class="obk-lnk" data-obkedit="${e.id}">Edit</button>`:""}</div></div>`; }

// ---- Goals (aUEC, an item, or a vehicle to buy: an aUEC fund with the vehicle's picture)
const obkMoney=g=>g.kind==="auec"||g.kind==="vehicle";
function obkGoalPct(g){ return g.target>0?Math.min(100,Math.round(g.have/g.target*100)):0; }
function obkGoalLeft(g){ const left=Math.max(0,g.target-g.have), u=obkMoney(g)?"":g.unit?` ${obkUnit(g.unit)}`:"";
  const days=g.due?Math.ceil((g.due-Date.now()/1000)/86400):null;
  return [left?`${obkMoney(g)?obkFmtN(left)+" aUEC":obkQty(left,"").replace("×","")}${u} to go`:"Reached",days!=null?(days>1?`${days} days left`:days===1?"1 day left":days===0?"due today":"overdue"):""].filter(Boolean).join(" · "); }
function obkGoalHave(g){ if(g.kind==="wikelo") return `${obkQty(g.have,"").replace("×","")} of ${obkQty(g.target,"").replace("×","")} items`; return obkMoney(g)?`${obkFmtN(g.have)} of ${obkFmtN(g.target)} aUEC`:`${obkQty(g.have,"").replace("×","")} of ${obkQty(g.target,g.unit).replace("×","")}`; }
function obkGoalPic(g,cls){ if(g.kind==="wikelo"&&typeof WIKELO_SVG!=="undefined") return `<span class="${cls} wk-gpic">${String(g.pic||"").startsWith("u:https://")?`<img src="${esc(g.pic.slice(2))}" alt="" loading="lazy" referrerpolicy="no-referrer">`:""}<span class="wk-badge">${WIKELO_SVG}</span></span>`;
  return g.kind==="auec"?`<span class="${cls} coin">${OBK_ICON.coin}</span>`:obkPic(g.pic,cls+(g.kind==="vehicle"?" veh":"")); }
const obkGoalTone=g=>g.status!=="active"?"done":obkMoney(g)?"auec":g.kind==="wikelo"||/wikelo/i.test(g.title||"")?"wikelo":g.event?"event":"item";
// A Wikelo goal: each item he wants, how many the org has (never more than needed) and who holds them
function obkWikeloNeeds(d,g){ if(g.kind!=="wikelo"||!g.needs?.length) return "";
  const inv=n=>typeof ivHave==="function"?ivHave(n):0;
  return `<div class="obk-wkneeds">${g.needs.map(n=>{ const have=Math.min(n.have,n.qty), pc=n.qty?Math.round(have/n.qty*100):0, mine=inv(n.name);
    return `<div class="obk-wkn ${pc>=100?"ok":""}"><div class="t"><b>${esc(n.name)}</b><small>${(n.holders||[]).length?n.holders.map(h=>`${esc(obkName(d,h.who))} ${obkQty(h.qty,"").replace("×","")}`).join(" · "):"Nobody has added any yet"}</small></div>
      <div class="m"><div class="obk-meter wikelo"><i style="width:${pc}%"></i></div><span>${obkQty(have,"").replace("×","")} / ${obkQty(n.qty,n.unit).replace("×","")}</span></div>
      ${g.status==="active"&&pc<100?`<div class="a">${mine?`<button class="btn small" data-obkwkinv="${g.id}" data-need="${esc(n.name)}" title="Move yours from your inventory into the stores, towards this goal">From my inventory (${obkQty(mine,"").replace("×","")})</button>`:""}<button class="btn small ghost" data-obkwkadd="${g.id}" data-need="${esc(n.name)}" data-unit="${esc(n.unit||"")}">+ Add</button></div>`:""}</div>`; }).join("")}</div>`; }
function obkGoalMini(d,g){ const p=obkGoalPct(g);
  return `<div class="obk-gmini" data-obkgoal="${g.id}">${obkGoalPic(g,"obk-gpic")}<div class="b"><b>${esc(g.title)}</b><div class="s">${esc(g.kind==="auec"?"aUEC":g.kind==="vehicle"?"Vehicle fund":g.kind==="wikelo"?"Wikelo order":OBK_KIND[g.item_kind]||"Item")}${g.due?` · by ${new Date(g.due*1000).toLocaleDateString([], {month:"short",day:"numeric"})}`:""}</div>
    <div class="obk-meter ${obkGoalTone(g)}"><i style="width:${p}%"></i></div><div class="row"><b>${esc(obkGoalHave(g))}</b><span>${p}% · ${esc(obkGoalLeft(g).split(" · ")[0])}</span></div>
    ${obkGoalFacts(g,p)}</div></div>`; }
// The goal's numbers as tiles: shown only when the card is given room (a wide dashboard spot), so one goal fills it
function obkGoalFacts(g,p){ const [have,target]=obkGoalHave(g).split(" of "), left=obkGoalLeft(g).split(" · "), days=left[1]||"";
  const f=(k,v,c)=>`<span class="${c||""}"><small>${k}</small><b>${esc(v)}</b></span>`;
  return `<div class="x">${f("Raised",have)}${f("Target",target)}${f("Progress",p+"%","pct")}${f(left[0]==="Reached"?"Status":"To go",left[0].replace(/ to go$/,""))}`
    +`${g.pledged&&g.status==="active"?f("Pledged",obkMoney(g)?obkFmtN(g.pledged):String(g.pledged)):""}${g.due?f("Due",new Date(g.due*1000).toLocaleDateString([], {month:"short",day:"numeric"})+(days?` · ${days}`:"")):""}</div>`; }
function obkGoalsHtml(d){ const all=(d.goals||[]).filter(g=>g.kind!=="wikelo"), show=S.og.bkGoals==="active"?all.filter(g=>g.status==="active"):all.filter(g=>g.status!=="active");
  const nA=all.filter(g=>g.status==="active").length, ev=id=>(d.events||[]).find(e=>e.id===id);
  const card=g=>{ const p=obkGoalPct(g), tone=obkGoalTone(g), e=g.event?ev(g.event):null;
    const tag=g.status!=="active"?(g.status==="reached"?"Reached":"Closed"):g.kind==="auec"?"aUEC":g.kind==="vehicle"?"Vehicle":g.kind==="wikelo"?"Wikelo":e?"Event":OBK_KIND[g.item_kind]||"Item";
    return `<article class="obk-goal ${S.og.bkPick===g.id?"sel":""}" id="obk-g-${g.id}">${obkGoalPic(g,"obk-gpic lg")}
      <div class="b"><div class="row h"><b>${esc(g.title)}</b><span class="obk-tag ${tone}">${esc(tag)}</span></div>
        <div class="s">Set by ${esc(obkName(d,g.created_by))}${g.due?` · due ${new Date(g.due*1000).toLocaleDateString([], {weekday:"short",month:"short",day:"numeric"})}`:""}${e?` · for ${esc(e.title)}`:""}${g.count_stores?` · counts ${obkMoney(g)?"the treasury":"your org's storage"}`:""}</div>
        <div class="obk-meter lg ${tone}"><i style="width:${p}%"></i>${g.pledged&&g.status==="active"?`<i class="pl" style="width:${Math.min(100-p,Math.round(g.pledged/g.target*100))}%"></i>`:""}</div>
        <div class="row"><span><b class="big">${esc(obkGoalHave(g).split(" of ")[0])}</b> <span class="muted">of ${esc(obkGoalHave(g).split(" of ")[1])}</span></span><span class="muted"><b>${p}%</b> · ${esc(obkGoalLeft(g))}</span></div>
        ${g.kind==="wikelo"&&g.item_name&&g.item_name!==g.title?`<div class="s">Wikelo gives <b>${esc(g.item_name)}</b></div>`:""}${obkWikeloNeeds(d,g)}
        <div class="s">${g.pledges?.length?`Pledged: ${g.pledges.map(x=>`${esc(obkName(d,x.who))} ${obkMoney(g)?obkFmtN(x.qty):obkQty(x.qty,g.unit).replace("×","")}`).join(", ")}`:"No pledges yet"}</div></div>
      <div class="acts">${g.status==="active"&&g.kind!=="wikelo"?`<button class="btn small primary" data-obkcontrib="${g.id}">Contribute</button><button class="btn small" data-obkpledge="${g.id}">${g.my_pledge?"Change pledge":"Pledge"}</button>`:""}
        ${obkCan("goals")?`${g.status==="active"?`<button class="btn small ghost" data-obkgedit="${g.id}">Edit</button><button class="btn small ghost" data-obkgclose="${g.id}">Close</button>`:`<button class="btn small ghost" data-obkgopen="${g.id}">Reopen</button>`}
          <button class="btn small ghost" data-obkgdel="${g.id}">Delete</button>`:""}</div></article>`; };
  return `<div class="obk-gtop"><nav class="obk-sub sm"><button data-obkgv="active" class="${S.og.bkGoals==="active"?"on":""}">Active · ${nA}</button><button data-obkgv="done" class="${S.og.bkGoals!=="active"?"on":""}">Reached &amp; closed · ${all.length-nA}</button></nav>
      <span class="obk-sp"></span>${obkCan("goals")?`<button class="btn small primary" data-obkform="goal">+ New goal</button>`:""}</div>
    ${show.length?show.map(card).join(""):`<div class="ogx-card"><div class="ogx-empty">${S.og.bkGoals==="active"?`No active goals.${obkCan("goals")?" Create one: aUEC, a vehicle to buy for the org, or items for an op.":""}`:"No reached or closed goals yet."}</div></div>`}`; }

// ---- Wikelo: the orders the org is gathering for, apart from its other goals. Each one: every item he wants, how many
// the stores hold and who holds them, and who has put what towards it (Contributions)
function obkWikeloHtml(d){ const all=(d.goals||[]).filter(g=>g.kind==="wikelo"), done=S.og.bkWkView==="done";
  const show=all.filter(g=>done?g.status!=="active":g.status==="active"), nA=all.filter(g=>g.status==="active").length;
  const svg=typeof WIKELO_SVG!=="undefined"?WIKELO_SVG:"";
  const card=g=>{ const p=obkGoalPct(g), C=[...(g.contrib||[])], sel=S.og.bkWk===g.id;
    return `<article class="obk-goal obk-wk ${sel?"sel":""}" id="obk-wk-${g.id}">${obkGoalPic(g,"obk-gpic lg")}
      <div class="b"><div class="row h"><b>${esc(g.title)}</b><span class="obk-tag wikelo">Wikelo</span>${g.status!=="active"?`<span class="obk-tag done">${g.status==="reached"?"Ready":"Closed"}</span>`:""}</div>
        <div class="s">Tracked by ${esc(obkName(d,g.created_by))}${g.item_name&&g.item_name!==g.title?` · reward: <a class="wk-thing" data-obkwkthing="${esc(g.item_name)}">${esc(g.item_name)}</a>`:""}${g.due?` · due ${new Date(g.due*1000).toLocaleDateString([], {weekday:"short",month:"short",day:"numeric"})}`:""}</div>
        <div class="obk-meter lg wikelo"><i style="width:${p}%"></i></div>
        <div class="row"><span><b class="big">${p}%</b> <span class="muted">${obkGoalHave(g)}</span></span><span class="muted">${p>=100?"Ready to hand in":`${plural((g.needs||[]).filter(n=>n.have<n.qty).length,"item")} still needed`}</span></div>
        ${obkWikeloNeeds(d,g).replace(/<div class="t"><b>([^<]*)<\/b>/g,(m,n)=>`<div class="t"><b><a class="wk-thing" data-obkwkthing="${n}">${n}</a></b>`)}
        <div class="obk-wkc"><div class="k">Contributions</div>${C.length?C.sort((a,b)=>b.last-a.last).map(c=>`<div class="obk-wkc-r"><b>${esc(obkName(d,c.who))}</b><span>${c.items.map(i=>`${esc(obkQty(i.qty,"").replace("×",""))}× ${esc(i.name)}`).join(" · ")}</span><small>${obkAgo(c.last)}</small></div>`).join("")
          :`<div class="muted" style="font-size:12.5px">Nobody has added anything for this order yet. Members use From my inventory or + Add on each item above.</div>`}</div></div>
      ${obkCan("goals")?`<div class="acts">${g.status==="active"?`<button class="btn small ghost" data-obkgedit="${g.id}">Edit</button><button class="btn small ghost" data-obkgclose="${g.id}">Close</button>`:`<button class="btn small ghost" data-obkgopen="${g.id}">Reopen</button>`}<button class="btn small ghost" data-obkgdel="${g.id}">Delete</button></div>`:""}</article>`; };
  return `<div class="obk-gtop"><span class="wk-ic big obk-wk-ic">${svg}</span><div class="obk-wk-intro"><b>Wikelo's orders</b><span>What the org is gathering for Wikelo: each item, who holds it and who has chipped in. Your own orders are under Inventory › Wikelo.</span></div>
      <span class="obk-sp"></span><nav class="obk-sub sm"><button data-obkwkv="active" class="${!done?"on":""}">Active · ${nA}</button><button data-obkwkv="done" class="${done?"on":""}">Ready &amp; closed · ${all.length-nA}</button></nav>
      ${obkCan("goals")?`<button class="btn small primary" data-obkwknew="1">+ Track an order</button>`:""}</div>
    ${show.length?show.map(card).join(""):`<div class="ogx-card"><div class="ogx-empty">${done?"Nothing ready or closed yet.":`The org isn't tracking any of Wikelo's orders.${obkCan("goals")?" Press + Track an order to pick one.":" Someone whose rank can set goals can pick one."}`}</div></div>`}`; }

// ---- Stores: search everything the org holds, by item, holder, place or note
function obkStoreRows(d){ const q=S.og.bkQ.trim().toLowerCase(), words=q.split(/\s+/).filter(Boolean), F=S.og.bkF;
  let L=(d.items||[]).filter(i=>{ if(F.kind&&i.kind!==F.kind) return false; if(F.who&&i.holder!==F.who) return false; if(F.where&&(i.location||"")!==F.where) return false;
    if(!words.length) return true; const t=`${i.name} ${OBK_KIND[i.kind]||""} ${obkName(d,i.holder)} ${i.location||""} ${i.note||""}`.toLowerCase(); return words.every(w=>t.includes(w)); });
  const t=now(), dist=i=>{ const L0=i.location&&S.locMap?.[i.location]; if(!L0?.pos) return null; try{ return distFromYou(globalPos(L0,t),L0.system); }catch(_){ return null; } };
  for(const i of L) i._d=dist(i);
  const s=F.sort; L.sort(s==="qty"?(a,b)=>b.qty-a.qty:s==="near"?(a,b)=>(a._d??9e15)-(b._d??9e15)||a.name.localeCompare(b.name):s==="value"?(a,b)=>(b.value_each||0)*b.qty-(a.value_each||0)*a.qty:(a,b)=>a.name.localeCompare(b.name));
  return L; }
function obkStoresHtml(d){ const L=obkStoreRows(d), F=S.og.bkF, on=new Set(d.online||[]), all=d.items||[];
  const kinds=[...new Set(all.map(i=>i.kind))].sort(), holders=[...new Set(all.map(i=>i.holder))], places=[...new Set(all.map(i=>i.location).filter(Boolean))].sort();
  const opt=(v,t,cur)=>`<option value="${esc(v)}" ${v===cur?"selected":""}>${esc(t)}</option>`;
  const row=i=>{ const mine=i.mine, mng=obkCan("stores");
    return `<tr><td><div class="obk-item">${obkPic(i.pic)}<span><b>${esc(i.name)}</b><small>${esc(OBK_KIND[i.kind]||"Other")}${i.note?` · ${esc(i.note)}`:""}</small></span></div></td>
      <td><b class="obk-q">${esc(obkQty(i.qty,i.unit))}</b></td>
      <td>${esc(obkName(d,i.holder))}<small class="${on.has(i.holder)?"on":""}">${mine?"":on.has(i.holder)?"Online now":"Offline"}</small></td>
      <td>${esc(i.location||"—")}</td><td class="muted">${i._d!=null?fmtDist(i._d):"—"}</td><td class="muted">${i.value_each?`≈ ${obkFmtN(i.value_each*i.qty)}`:"—"}</td>
      <td class="acts">${mine||mng?`<button class="btn small ghost" data-obkinto="${i.id}" title="Take it out of the org's stores and into your own inventory">To my inventory</button><button class="btn small ghost" data-obkitem="move" data-id="${i.id}">Move</button><button class="btn small ghost" data-obkitem="out" data-id="${i.id}">Take out</button><button class="btn small ghost" data-obkitem="edit" data-id="${i.id}">Edit</button>`:""}
        ${!mine&&obkCan("request")?`<button class="btn small" data-obkitem="ask" data-id="${i.id}">Ask for it</button>`:""}</td></tr>`; };
  return `<div class="obk-stop"><label class="obk-search big">${OBK_ICON.search}<input data-obkq="1" placeholder="Search item names, categories, holders, places and notes" value="${esc(S.og.bkQ)}" autocomplete="off" spellcheck="false" aria-label="Search org stores"><span class="muted">${L.length===all.length?plural(all.length,"line"):`${L.length} of ${all.length}`}</span></label>
      <select class="field ogx-sel" data-obkf="kind" aria-label="Category">${opt("","All categories",F.kind)}${kinds.map(k=>opt(k,OBK_KIND[k]||k,F.kind)).join("")}</select>
      <select class="field ogx-sel" data-obkf="who" aria-label="Holder">${opt("","Any holder",F.who)}${holders.map(h=>opt(h,obkName(d,h),F.who)).join("")}</select>
      <select class="field ogx-sel" data-obkf="where" aria-label="Location">${opt("","Any location",F.where)}${places.map(p=>opt(p,p,F.where)).join("")}</select>
      <select class="field ogx-sel" data-obkf="sort" aria-label="Sort">${[["name","Name"],["near","Nearest to me"],["qty","Most in stock"],["value","Most valuable"]].map(([v,t])=>opt(v,t,F.sort)).join("")}</select>
      ${obkCan("deposit")?`<button class="btn small primary" data-obkform="item">+ Add items</button>`:""}</div>
    ${F.sort==="near"&&!S.live?.player?`<div class="obk-note">Type /showlocation in game to sort by distance from you.</div>`:""}
    <div class="ogx-card obk-tablebox">${L.length?`<table class="obk-table"><thead><tr><th>Item</th><th>Qty</th><th>Held by</th><th>Where</th><th>Distance</th><th>Value</th><th></th></tr></thead><tbody>${L.slice(0,400).map(row).join("")}</tbody></table>`
      :`<div class="ogx-empty">${all.length?"Nothing in the stores matches that.":`The org's stores are empty.${obkCan("deposit")?" Holding gear, cargo or materials for the org? Add them.":""}`}</div>`}</div>`; }

// ---- Contributions
function obkContribHtml(d){ const L=[...(d.contrib||[])].map(c=>({...c,total:(c.auec||0)+(c.items_value||0),month:(c.auec_month||0)+(c.items_value_month||0)})).sort((a,b)=>b.total-a.total);
  const max=Math.max(1,...L.map(c=>c.total));
  return `<div class="ogx-card"><div class="ogx-ch"><h3>Member contributions</h3><span class="ogx-pill">${L.length}</span></div>
    ${L.length?`<table class="obk-table"><thead><tr><th>Member</th><th>aUEC</th><th>Items</th><th>Item value</th><th>This month</th><th style="width:30%">Share</th></tr></thead><tbody>
      ${L.map(c=>`<tr><td><b>${esc(obkName(d,c.who))}</b></td><td>${Math.round(c.auec).toLocaleString()}</td><td>${c.items}</td><td>${c.items_value?`≈ ${obkFmtN(c.items_value)}`:"—"}</td><td>${c.month?obkFmtN(c.month):"—"}</td>
        <td><div class="obk-meter"><i style="width:${Math.max(2,Math.round(c.total/max*100))}%"></i></div></td></tr>`).join("")}</tbody></table>`:`<div class="ogx-empty">No contributions yet.</div>`}
    <div class="obk-note">Confirmed aUEC deposits, and items members added to the stores at the value given when they were added. Fix a mistake with Edit in History.</div></div>`; }

// ---- History: every entry, newest first
function obkHistoryHtml(d){ const f=S.og.bkHist, L=(d.entries||[]).filter(e=>f==="money"?e.amount!=null:f==="items"?e.amount==null:f==="wait"?e.status==="pending":f==="mine"?(e.member===d.me||e.by===d.me||e.other===d.me):true);
  return `<div class="ogx-card"><div class="ogx-ch"><h3>History</h3><div class="ogx-chips">${[["all","All"],["money","Money"],["items","Items"],["wait","Waiting"],["mine","Mine"]].map(([k,n])=>`<button class="ogx-chip tog ${f===k?"on":""}" data-obkhist="${k}">${n}</button>`).join("")}</div></div>
    ${L.length?L.map(e=>obkEntryRow(d,e,true)).join(""):`<div class="ogx-empty">Nothing here.</div>`}
    <div class="obk-note">Made a mistake? Press <b>Edit</b> on the entry to change the amount or remove it: the balance, the stores, goals and contributions all update. You can edit your own entries for a day; after that it takes an officer.${(d.entries||[]).length>=300?" Showing the newest 300 entries.":""}</div></div>`; }

// ---- Permissions: who's the treasurer, and who may do what (the owner changes them)
function obkPermsHtml(d,od){ const own=d.me===d.owner, ranks=d.ranks||[], members=(d.people||[]).filter(p=>p.member);
  const rule=k=>d.rules?.[k]||{mode:"all",ranks:[],members:[]};
  const who=r=>r.mode==="all"?"All members":r.mode==="nobody"?"Only the owner":(r.ranks.map(id=>ranks.find(x=>x.id===id)?.name).filter(Boolean).join(", ")||"No ranks");
  return `<div class="ogx-card"><div class="ogx-ch"><h3>Treasurer</h3></div>
      <div class="obk-perm"><div><b>${esc(obkName(d,d.treasurer))}</b><div class="s">Holds the org's aUEC in game. Deposits go to them to confirm, and they can always record what's spent.</div></div>
        ${own?`<select class="field ogx-sel" data-obktreas="1" aria-label="Treasurer">${members.map(p=>`<option value="${esc(p.id)}" ${p.id===d.treasurer?"selected":""}>${esc(p.id===d.me?`${p.name} (you)`:p.name)}</option>`).join("")}</select>`:""}</div></div>
    <div class="ogx-card"><div class="ogx-ch"><h3>Who can do what</h3>${own?"":`<span class="ogx-pill">Set by the owner</span>`}</div>
      ${(d.caps||[]).map(c=>{ const r=rule(c.key);
        return `<div class="obk-perm"><div><b>${esc(c.label)}</b><div class="s">${esc(who(r))}${r.members?.length?` + ${r.members.map(id=>obkName(d,id)).join(", ")}`:""}${r.default?" · default":""}</div></div>
          ${own?`<select class="field ogx-sel" data-obkmode="${c.key}" aria-label="${esc(c.label)}">${[["all","All members"],["ranks","Chosen ranks"],["nobody","Only me"]].map(([v,t])=>`<option value="${v}" ${r.mode===v?"selected":""}>${t}</option>`).join("")}</select>`:""}
          ${own&&r.mode==="ranks"?`<div class="ogx-chips wide">${ranks.map(k=>`<button class="ogx-chip tog ${r.ranks.includes(k.id)?"on":""}" data-obkrank="${c.key}" data-rank="${k.id}">${esc(k.name)}</button>`).join("")}</div>`:""}</div>`; }).join("")}
      <div class="obk-note">You (the owner) can always do everything; the treasurer can always confirm deposits and record spending.</div></div>`; }

// =================================================================== forms (one at a time, over the page)
function obkFormHtml(d,f){ const t=f.type, members=(d.people||[]).filter(p=>p.member&&p.id!==d.me);
  const goalOpts=kind=>`<option value="">None</option>${(d.goals||[]).filter(g=>g.status==="active"&&(!kind||(kind==="money"?obkMoney(g):kind==="item"?(g.kind==="item"||g.kind==="wikelo"):g.kind===kind))).map(g=>`<option value="${g.id}" ${+f.goal===g.id?"selected":""}>${esc(g.title)}</option>`).join("")}`;
  const evOpts=`<option value="">None</option>${(d.events||[]).map(e=>`<option value="${e.id}" ${+f.event===e.id?"selected":""}>${esc(e.title)} · ${new Date(e.starts*1000).toLocaleDateString([], {month:"short",day:"numeric"})}</option>`).join("")}`;
  const it=f.id?(d.items||[]).find(i=>i.id===+f.id):null;
  const fld=(k,label,attrs="")=>`<label class="obk-fl"><span>${label}</span><input class="field" data-obkf2="${k}" value="${esc(f[k]??"")}" ${attrs}></label>`;
  const sel=(k,label,opts)=>`<label class="obk-fl"><span>${label}</span><select class="field" data-obkf2="${k}">${opts}</select></label>`;
  let title="", body="", go="", note="";
  if(t==="deposit"){ title="I put money in"; go="Log deposit";
    note=d.me===d.treasurer?"You're the treasurer, so it counts straight away.":`Send the aUEC to ${esc(obkName(d,d.treasurer))} in game first. It counts once they confirm it.`;
    body=fld("amount","How much (aUEC)",'placeholder="e.g. 750k" inputmode="decimal"')+fld("note","Note (optional)",'maxlength="200" placeholder="Monthly dues, a cut from an op…"')+`<div class="obk-two sm">${sel("goal","Towards a goal",goalOpts("money"))}${sel("event","For an event",evOpts)}</div>`; }
  else if(t==="expense"){ title="Spent from the treasury"; go="Record it";
    body=`<div class="obk-seg">${[["expense","Expense"],["payout","Pay a member"]].map(([k,n])=>`<button type="button" class="${(f.kind||"expense")===k?"on":""}" data-obkkind="${k}">${n}</button>`).join("")}</div>`
      +fld("amount","How much (aUEC)",'placeholder="e.g. 182k" inputmode="decimal"')
      +((f.kind||"expense")==="payout"?sel("to","Paid to",`<option value="">Pick a member</option>${(d.people||[]).filter(p=>p.member).map(p=>`<option value="${esc(p.id)}" ${f.to===p.id?"selected":""}>${esc(p.name)}</option>`).join("")}`):"")
      +fld("note",(f.kind||"expense")==="payout"?"What for (optional)":"What for",'maxlength="200" placeholder="Refuel &amp; rearm for Op Black Ice"')+sel("event","For an event",evOpts); }
  else if(t==="withdraw"){ title="Ask for money"; go="Send request"; note="An officer or the treasurer approves it and pays you in game.";
    body=fld("amount","How much (aUEC)",'placeholder="e.g. 1.2m" inputmode="decimal"')+`<label class="obk-fl"><span>What it's for</span><textarea class="field" rows="3" data-obkf2="note" maxlength="300" placeholder="Buy a Prospector for the mining wing">${esc(f.note||"")}</textarea></label>`; }
  else if(t==="item"){ title=f.goalTitle?`Add items for ${esc(f.goalTitle)}`:"I'm holding items for the org"; go="Add to stores"; note=f.item_name?`Record an entry for storing &quot;${esc(f.item_name)}&quot;.`:"Record an entry for storing an item.";
    body=obkPickerHtml(f)+`<div class="obk-two sm">${fld("qty",f.unit?`How many (${esc(f.unit)})`:"How many",'inputmode="decimal" placeholder="1"')}${fld("location","Where you keep them",'maxlength="80" data-qlist="places-dl" placeholder="New Babbage hangar"')}</div>`
      +fld("note","Note (optional)",'maxlength="200"')+`<div class="obk-two sm">${sel("goal","Towards a goal",goalOpts("item"))}${sel("event","For an event",evOpts)}</div>`; }
  else if(t==="goal"){ title=f.id?"Edit goal":"New goal"; go=f.id?"Save goal":"Create goal";
    const auec=(f.kind||"item")==="auec", wk=f.kind==="wikelo", veh=!auec&&!wk&&f.item_kind==="vehicle", money=auec||veh;
    if(wk){ title=f.id?"Edit Wikelo order":"Track one of Wikelo's orders"; go=f.id?"Save":"Track it for the org";
      body=obkWikeloPicker(f)+fld("title","Name",`maxlength="80" placeholder="${esc(f.wk?.name||"Wikelo order")}"`)+fld("due","Due by (optional)",'type="date"')+sel("event","For an event (optional)",evOpts)
        +`<label class="obk-chk"><input type="checkbox" data-obkf2c="count_stores" ${f.count_stores!==false?"checked":""}> Count what's already in your org's storage</label>`;
      return obkModal(title,body,go,f.wk?"Each item Wikelo wants counts from the org's stores (or what's added for this order). Members add theirs from their inventory in one click, under Wikelo here.":""); }
    body=`<div class="obk-seg">${[["auec","aUEC"],["item","Item or vehicle"]].map(([k,n])=>`<button type="button" class="${(auec?"auec":"item")===k?"on":""}" data-obkgkind="${k}">${n}</button>`).join("")}</div>`
      +(auec?"":obkPickerHtml(f))
      +`<div class="obk-two sm">${fld("target",money?(veh?"Fund target (aUEC)":"Target (aUEC)"):f.unit?`How many (${esc(f.unit)})`:"How many",'inputmode="decimal" placeholder="'+(money?"36m":"10")+'"')}${fld("due","Due by (optional)",'type="date"')}</div>`
      +fld("title","Goal name",`maxlength="80" placeholder="${auec?"Org Polaris fund":veh?esc(`${f.item_name} fund`):esc(f.item_name?`${f.item_name} for the org`:"MedPens for Op Black Ice")}"`)
      +sel("event","For an event (optional)",evOpts)
      +`<label class="obk-chk"><input type="checkbox" data-obkf2c="count_stores" ${f.count_stores!==false?"checked":""}> ${money?"Count what's already in the treasury":"Count what's already in your org's storage"}</label>`
      +(f.count_stores!==false?(money?`<div class="obk-hint">The treasury holds <b>${Math.round(d.balance).toLocaleString()} aUEC</b> now.</div>`:(f.item_name?`<div class="obk-hint">${obkStoresHold(d,f)}</div>`:""))
        :`<div class="obk-hint">Only what's put towards this goal counts.</div>`); }
  else if(t==="move"&&it){ title=`Hand over ${esc(it.name)}`; go="Hand over";
    body=fld("qty",`How many (up to ${esc(obkQty(it.qty,it.unit).replace("×",""))})`,'inputmode="decimal"')+sel("to","To",`<option value="">Keep them myself (a new place)</option>${members.map(p=>`<option value="${esc(p.id)}" ${f.to===p.id?"selected":""}>${esc(p.name)}</option>`).join("")}`)
      +fld("location","Where they'll be",'maxlength="80" data-qlist="places-dl"'); note="Hand them over in game too: this only records it."; }
  else if(t==="out"&&it){ title=`Take out ${esc(it.name)}`; go="Take out";
    body=fld("qty",`How many (up to ${esc(obkQty(it.qty,it.unit).replace("×",""))})`,'inputmode="decimal"')+fld("note","What happened to them",'maxlength="200" placeholder="Used on Op Black Ice, sold, lost…"')+sel("event","For an event",evOpts); }
  else if(t==="edit"&&it){ title=`Edit ${esc(it.name)}`; go="Save";
    body=`<div class="obk-two sm">${fld("qty",it.unit?`How many (${esc(it.unit)})`:"How many",'inputmode="decimal"')}${fld("value","Value each (aUEC, optional)",'inputmode="decimal"')}</div>`
      +fld("location","Where they are",'maxlength="80" data-qlist="places-dl"')+fld("note","Note",'maxlength="200"')
      +`<div class="obk-danger"><div><b>Remove from stores</b><div class="s">Added in error? It comes off the stores and out of goals and contributions. (Items really used, sold or lost: use Take out instead, so the history shows it.)</div></div>
        <button type="button" class="btn small danger" data-obkrmitem="${it.id}">Remove</button></div>`;
    note="Fixing how many there are updates the history, goals and contributions to match."; }
  else if(t==="ask"&&it){ title=`Ask for ${esc(it.name)}`; go="Send request"; note=`${esc(obkName(d,it.holder))} gets a message and says yes once they've handed it over.`;
    body=fld("qty",`How many (up to ${esc(obkQty(it.qty,it.unit).replace("×",""))})`,'inputmode="decimal"')+`<label class="obk-fl"><span>Note (optional)</span><textarea class="field" rows="2" data-obkf2="note" maxlength="300" placeholder="What you need it for, where to meet">${esc(f.note||"")}</textarea></label>`; }
  else if(t==="entry"){ const e=(d.entries||[]).find(x=>x.id===+f.id); if(!e) return ""; const x=obkEntry(d,e), money=e.amount!=null, live=e.status==="confirmed";
    title="Edit entry"; go=live?"Save":"";
    const qtyOk=!money&&live&&!["item_move","item_request"].includes(e.kind);
    body=`<div class="obk-picked"><span class="obk-ic ${x.cls}">${OBK_ICON[x.ic]}</span><div><b>${esc(x.title)}</b><div class="s">${esc(x.sub)}</div></div></div>`
      +(!live?`<div class="obk-hint">This entry was already taken back. You can remove it from the history.</div>`
        :(money?fld("amount","Amount (aUEC)",'inputmode="decimal"')
          :qtyOk?`<div class="obk-two sm">${fld("qty",e.unit?`How many (${esc(e.unit)})`:"How many",'inputmode="decimal"')}${e.kind==="item_in"?fld("value","Value each (aUEC, optional)",'inputmode="decimal"'):"<span></span>"}</div>`
          :`<div class="obk-hint">To change how many were handed over, remove this entry and record it again.</div>`)
        +`<label class="obk-fl"><span>Note</span><input class="field" data-obkf2="note" maxlength="300" value="${esc(f.note||"")}"></label>`)
      +`<div class="obk-danger"><div><b>Remove this entry</b><div class="s">${money?(e.kind==="deposit"?"It comes off the balance and out of the contributions.":"The money goes back on the balance."):"The stores are put back as they were before it."} Goals and contributions update too.</div></div>
        <button type="button" class="btn small danger" data-obkdel="${e.id}">Remove entry</button></div>`;
    note="The balance, stores, goals and contributions all update to match."; }
  else if(t==="frominv"){ const line=(S.iv?.items||[]).find(x=>x.id===f.line); if(!line) return "";
    title=`From your inventory: ${esc(line.name)}`; go="Move to the stores"; note=`It comes off your inventory and counts towards ${esc(f.goalTitle||"the goal")} straight away, as items you hold for the org.`;
    body=`<div class="obk-picked">${obkPic(line.pic,"obk-pic lg")}<div><b>${esc(line.name)}</b><div class="s">You have ${esc(obkQty(line.qty,line.unit).replace("×",""))}${line.location?` at ${esc(line.location)}`:""}</div></div></div>`
      +`<div class="obk-two sm">${fld("qty","How many",'inputmode="decimal"')}${fld("location","Where they'll be",'maxlength="80" data-qlist="places-dl"')}</div>`; }
  else if(t==="into"&&it){ title=`Take ${esc(it.name)} into your inventory`; go="Take it";
    body=fld("qty",`How many (up to ${esc(obkQty(it.qty,it.unit).replace("×",""))})`,'inputmode="decimal"');
    note="It comes off the org's stores (the history shows it) and into your own inventory under Inventory."; }
  else if(t==="pledge"){ const g=(d.goals||[]).find(x=>x.id===+f.goal); title=`Pledge to ${esc(g?.title||"this goal")}`; go=g?.my_pledge?"Save pledge":"Pledge";
    note="A pledge is a promise, shown on the goal: it counts once you deposit or add the items.";
    body=fld("qty",g&&obkMoney(g)?"How much (aUEC)":g?.unit?`How many (${esc(g.unit)})`:"How many",'inputmode="decimal"')+(g?.my_pledge?`<button type="button" class="obk-lnk" data-obkunpledge="1">Take my pledge back</button>`:""); }
  return obkModal(title,body,go,note); }
function obkModal(title,body,go,note){
  return `<div class="obk-modal" data-obkbg="1"><form class="ogx-card obk-form" data-obkgo="1" novalidate><div class="ogx-ch"><h3>${title}</h3><div class="ogx-ch-r"><button type="button" class="obk-x" data-obkclose="1" aria-label="Close">×</button></div></div>
    ${body}${note?`<div class="obk-note">${note}</div>`:""}
    <div class="ogx-acts"><span class="obk-sp"></span><button type="button" class="btn small ghost" data-obkclose="1">Cancel</button>${go?`<button type="submit" class="btn small primary" ${S.og.bkBusy?"disabled":""}>${go}</button>`:""}</div></form></div>`; }
// A Wikelo goal: pick one of his orders (inventory.js loads them); the goal is every item it needs
function obkWikeloPicker(f){ const W=S.pg?.wk;
  if(f.wk) return `<div class="obk-picked">${obkGoalPic({kind:"wikelo",pic:f.wk.image?"u:"+f.wk.image:null},"obk-pic lg")}<div><b>${esc(f.wk.name)}</b><div class="s">${esc(f.wk.category||"Wikelo")}${f.wk.rewards?.[0]?` · gives ${esc(f.wk.rewards[0].name)}`:""}</div>
      <div class="s">${f.wk.needs.map(n=>`${obkQty(n.qty,n.unit).replace("×","")}× ${esc(n.name)}`.replace(/(\d) SCU×/,"$1 SCU")).join(" · ")}</div></div>${f.id?"":`<button type="button" class="obk-lnk" data-obkwkun="1">Change</button>`}</div>`;
  if(!W){ if(typeof wkLoad==="function") wkLoad().then(()=>{ if(S.og.bkForm===f) ogRender(); }); return `<div class="obk-note">Fetching Wikelo's orders…</div>`; }
  const words=String(f.wkQ||"").toLowerCase().split(/\s+/).filter(Boolean);
  const L=(W.orders||[]).filter(o=>!words.length||words.every(w=>`${o.name} ${o.category} ${o.rewards.map(r=>r.name).join(" ")}`.toLowerCase().includes(w))).slice(0,30);
  return `<label class="obk-fl"><span>Wikelo's order</span><input class="field" data-obkwkq="1" value="${esc(f.wkQ||"")}" placeholder="Search his orders or what they give" autocomplete="off" spellcheck="false"></label>
    <div class="obk-res">${L.map(o=>`<button type="button" class="obk-hit" data-obkwkpick="${esc(o.id)}">${obkGoalPic({kind:"wikelo",pic:o.image?"u:"+o.image:null},"obk-pic")}<span><b>${esc(o.name)}</b><small>${esc(o.category)} · ${plural(o.needs.length,"item")}${o.rewards[0]?` · gives ${esc(o.rewards[0].name)}`:""}</small></span></button>`).join("")||`<div class="obk-note">${(W.orders||[]).length?"Nothing matches.":esc(W.error||"No orders yet.")}</div>`}</div>`; }
function obkStoresHold(d,f){ const k=(f.item_name||"").trim().toLowerCase(); if(!k) return "";
  const n=(d.items||[]).filter(i=>i.name.trim().toLowerCase()===k).reduce((a,i)=>a+i.qty,0), tg=obkNum(f.target);
  return n?`Stores already hold <b>${esc(obkQty(n,f.unit))} ${esc(f.item_name)}</b>${tg>0?`: the goal starts at <b class="in">${Math.min(100,Math.round(n/tg*100))}%</b>`:""}.`:`Nothing in the stores is ${esc(f.item_name)} yet.`; }

// ---- The item picker: every item section in Quantum (Gear's Weapons, Attachments, Armor, Gadgets, Clothing,
// Consumables (medical, food) and Keys; Commodities; Components), each with that page's picture. Anything not listed: its name.
function obkPickerHtml(f){ if(f.item_name) return `<div class="obk-picked">${obkPic(f.pic,"obk-pic lg"+(f.item_kind==="vehicle"?" veh":""))}<div><b>${esc(f.item_name)}</b><div class="s">${esc(OBK_KIND[f.item_kind]||"Item")}${f.value?` · ${f.item_kind==="vehicle"?"":"≈ "}${obkFmtN(f.value)} aUEC${f.item_kind==="vehicle"?" in game":" each"}`:""}</div></div>
    <button type="button" class="obk-lnk" data-obkunpick="1">Change</button></div>`;
  return `<label class="obk-fl"><span>Item</span><input class="field" data-obkpick="1" value="${esc(f.pickQ||"")}" placeholder="${f.type==="goal"?"Search for an item or vehicle/ship you would like the goal linked to":"Search for an item"}" autocomplete="off" spellcheck="false"></label>
    <div class="obk-res" data-obkres="1"></div>
    <div class="obk-note">Not listed? <button type="button" class="obk-lnk inl" data-obkfree="1">Use “${esc(f.pickQ||"what I typed")}” as it is</button></div>`; }
const OBK_GEAR_TABS=["weapons","attachments","armor","gadgets","clothing","consumables","utility"];
async function obkCatalog(){ if(S.og.bkCat) return S.og.bkCat; if(S.og.bkCatP) return S.og.bkCatP;
  S.og.bkCatP=(async()=>{ const out=[];
    try{ await Promise.all(OBK_GEAR_TABS.map(t=>glData(t).catch(()=>[]))); }catch(_){}
    for(const tab of OBK_GEAR_TABS) for(const i of (typeof grState==="function"?grState(tab).data?.items:null)||[]){
      let sub=""; try{ sub=GEAR[tab].cat(i)||""; }catch(_){}
      out.push({kind:tab,name:i.name,ref:i.uuid||null,pic:"g:"+i.name,img:i.image||null,unit:null,value:i.buy?.[0]?.price||null,sub:[GEAR[tab]?.title,i.maker,sub].filter(Boolean).join(" · "),base:!!i.base}); }
    try{ let mk=S.mk; if(!mk){ const r=await api().uex_commodities(); if(r?.ok){ mk=S.mk=r.items; S.mkByName=Object.fromEntries(r.items.map(c=>[c.name.toLowerCase(),c])); } }
      for(const c of mk||[]) out.push({kind:"commodity",name:c.name,ref:String(c.id),pic:"w:"+(c.wiki||c.name),unit:"SCU",value:c.sell||c.buy||null,sub:`Commodity${c.kind?` · ${c.kind}`:""}`}); }catch(_){}
    try{ const ix=typeof cpLoadIndex==="function"?await cpLoadIndex():null;
      for(const i of ix?.items||[]) out.push({kind:"component",name:i.name,ref:String(i.id),pic:"w:"+(i.wiki||i.name),unit:null,value:null,sub:["Ship component",i.maker,i.size!=null?`S${i.size}`:"",i.grade?`grade ${i.grade}`:""].filter(Boolean).join(" · ")}); }catch(_){}
    try{ if(typeof trLoadVehicles==="function") await trLoadVehicles();
      for(const v of S.veh||[]){ const ph=typeof v.photo==="string"&&v.photo.startsWith("https://")?v.photo:null;
        out.push({kind:"vehicle",name:v.full||v.name,ref:String(v.id),pic:ph?"u:"+ph:null,img:ph,unit:null,value:v.buy?.[0]?.price||null,
          sub:["Vehicle",v.maker,v.concept?"concept":v.buy?.[0]?`${obkFmtN(v.buy[0].price)} aUEC in game`:"not sold in game"].filter(Boolean).join(" · ")}); } }catch(_){}
    S.og.bkCat=out; S.og.bkCatP=null; return out; })();
  return S.og.bkCatP; }
async function obkPickResults(P){ const box=P.querySelector("[data-obkres]"), f=S.og.bkForm; if(!box||!f) return; const q=(f.pickQ||"").trim();
  if(q.length<2){ box.innerHTML=""; return; }
  if(!S.og.bkCat) box.innerHTML=`<div class="obk-note">Loading every item…</div>`;
  const cat=await obkCatalog(); if(!box.isConnected||(S.og.bkForm?.pickQ||"").trim()!==q) return;
  const words=q.toLowerCase().split(/\s+/), ql=q.toLowerCase();
  const hits=cat.filter(x=>{ if(f.type!=="goal"&&x.kind==="vehicle") return false;     // vehicles: goals only (the org's ships are in Fleet)
      const t=`${x.name} ${x.sub}`.toLowerCase(); return words.every(w=>t.includes(w)); })
    .sort((a,b)=>(b.name.toLowerCase().startsWith(ql))-(a.name.toLowerCase().startsWith(ql))||(b.base?1:0)-(a.base?1:0)||a.name.length-b.name.length||a.name.localeCompare(b.name)).slice(0,12);
  S.og.bkHits=hits;
  box.innerHTML=hits.length?hits.map((x,k)=>`<button type="button" class="obk-hit" data-obkhit="${k}">${x.img?`<span class="obk-pic"><img src="${esc(x.img)}" alt="" loading="lazy" referrerpolicy="no-referrer"></span>`:obkPic(x.pic)}<span><b>${esc(x.name)}</b><small>${esc(x.sub)}</small></span></button>`).join("")
    :`<div class="obk-note">Nothing in Quantum matches “${esc(q)}”.</div>`;
  for(const b of box.querySelectorAll("[data-obkhit]")) b.onclick=()=>obkPick(S.og.bkHits[+b.dataset.obkhit]);
  obkFillPics(box); }
function obkPick(x){ const f=S.og.bkForm; if(!f||!x) return;
  Object.assign(f,{item_name:x.name,item_kind:x.kind,ref:x.ref,pic:x.pic,unit:x.unit,value:x.value,pickQ:""});
  if(f.type==="goal"&&x.kind==="vehicle"&&x.value&&!(obkNum(f.target)>0)) f.target=String(Math.round(x.value));   // its price in game
  ogRender(); }

// =================================================================== wiring (called by orgs.js after every render)
function ogBankWire(P){ if(S.og.tab!=="bank") return; const d=S.og.bk;
  const on=(sel,fn)=>{ for(const el of P.querySelectorAll(sel)) el.onclick=e=>fn(el,e); };
  on("[data-obkv]",el=>{ S.og.bv=el.dataset.obkv; S.og.bkForm=null; ogRender(); });
  if(!d||d.error||d.hidden) return;
  // the search box: on the dashboard it takes you to Stores with what you typed; in Stores it filters as you type
  for(const el of P.querySelectorAll("[data-obkq]")){ el.oninput=()=>{ S.og.bkQ=el.value;
      if(S.og.bv!=="stores"){ S.og.bv="stores"; ogRender(); const n=P.ownerDocument.querySelector("#og-panel .obk-stop [data-obkq]"); if(n){ n.focus(); n.setSelectionRange(n.value.length,n.value.length); } return; }
      const tb=P.querySelector(".obk-tablebox"); if(tb){ const tmp=document.createElement("div"); tmp.innerHTML=obkStoresHtml(d); const nb=tmp.querySelector(".obk-tablebox"); if(nb){ tb.replaceWith(nb); obkWireRows(P); obkFillPics(nb); } } }; }
  for(const el of P.querySelectorAll("[data-obkf]")) el.onchange=()=>{ S.og.bkF[el.dataset.obkf]=el.value; ogRender(); };
  on("[data-obkform]",el=>obkOpen({type:el.dataset.obkform}));
  on("[data-obkdecide]",async el=>{ const yes=el.dataset.yes==="1", e=(d.todo_entries||[]).find(x=>x.id===+el.dataset.obkdecide); if(!e) return;
    if(!yes&&!await qConfirm({title:e.kind==="deposit"?"Not received?":"Turn it down?",text:e.kind==="deposit"?`${obkName(d,e.member)} is told it hasn't arrived, and it isn't counted.`:`${obkName(d,e.member)} is told it was turned down.`,ok:e.kind==="deposit"?"Not received":"Turn down",danger:true})) return;
    obkDo("decide",{id:e.id,accept:yes},yes?(e.kind==="deposit"?"Confirmed: it's in the treasury":e.kind==="withdrawal"?"Approved. Pay it to them in game":"Marked handed over"):"Answered"); });
  on("[data-obkcancel]",el=>obkDo("cancel",{id:+el.dataset.obkcancel},"Withdrawn"));
  on("[data-obkedit]",el=>{ const e=d.entries.find(x=>x.id===+el.dataset.obkedit); if(!e) return;
    obkOpen({type:"entry",id:e.id,amount:e.amount!=null?String(e.amount):"",qty:e.qty!=null?String(e.qty):"",value:e.value_each??"",note:e.note||""}); });
  on("[data-obkhist]",el=>{ S.og.bkHist=el.dataset.obkhist; ogRender(); });
  on("[data-obkgv]",el=>{ S.og.bkGoals=el.dataset.obkgv; ogRender(); });
  on("[data-obkgoal]",el=>{ S.og.bv="goals"; S.og.bkGoals="active"; S.og.bkPick=+el.dataset.obkgoal; ogRender(); setTimeout(()=>P.ownerDocument.querySelector(`#obk-g-${el.dataset.obkgoal}`)?.scrollIntoView({block:"center",behavior:"smooth"}),60); });
  on("[data-obkcontrib]",el=>{ const g=d.goals.find(x=>x.id===+el.dataset.obkcontrib); if(!g) return;
    obkOpen(obkMoney(g)?{type:"deposit",goal:g.id}:{type:"item",goal:g.id,goalTitle:g.title,item_name:g.item_name,item_kind:g.item_kind,pic:g.pic,unit:g.unit,ref:g.item_ref}); });
  on("[data-obkpledge]",el=>{ const g=d.goals.find(x=>x.id===+el.dataset.obkpledge); obkOpen({type:"pledge",goal:g.id,qty:g.my_pledge||""}); });
  on("[data-obkwkadd]",el=>{ const g=d.goals.find(x=>x.id===+el.dataset.obkwkadd); if(!g) return;
    obkOpen({type:"item",goal:g.id,goalTitle:g.title,item_name:el.dataset.need,item_kind:"other",unit:el.dataset.unit||null}); });
  on("[data-obkwkinv]",el=>{ const n=el.dataset.need, line=(S.iv?.items||[]).filter(x=>ivKey(x.name)===ivKey(n)).sort((a,b)=>b.qty-a.qty)[0];
    const g=d.goals.find(x=>x.id===+el.dataset.obkwkinv), need=g?.needs?.find(x=>x.name===n);
    if(!line) return toast("It isn't in your inventory any more");
    obkOpen({type:"frominv",line:line.id,goal:g.id,goalTitle:g.title,qty:String(Math.min(line.qty,Math.max(1,(need?.qty||0)-(need?.have||0)))),location:line.location||""}); });
  on("[data-obkinto]",el=>{ const it=d.items.find(i=>i.id===+el.dataset.obkinto); if(it) obkOpen({type:"into",id:it.id,qty:String(it.qty)}); });
  on("[data-obkgedit]",el=>{ const g=d.goals.find(x=>x.id===+el.dataset.obkgedit); if(!g) return;
    if(g.kind==="wikelo"){ obkOpen({type:"goal",id:g.id,kind:"wikelo",title:g.title,wk:{id:g.item_ref,name:g.title,image:g.pic?.startsWith("u:")?g.pic.slice(2):null,needs:g.needs.map(n=>({name:n.name,qty:n.qty,unit:n.unit})),rewards:g.item_name?[{name:g.item_name,qty:1}]:[]},
      due:g.due?new Date(g.due*1000).toISOString().slice(0,10):"",event:g.event||"",count_stores:g.count_stores}); return; }
    obkOpen({type:"goal",id:g.id,kind:g.kind==="vehicle"?"item":g.kind,title:g.title,item_name:g.item_name,item_kind:g.item_kind,ref:g.item_ref,pic:g.pic,unit:g.unit,target:String(g.target),
      due:g.due?new Date(g.due*1000).toISOString().slice(0,10):"",event:g.event||"",count_stores:g.count_stores}); });
  on("[data-obkgclose]",el=>obkDo("goal/close",{id:+el.dataset.obkgclose},"Goal closed"));
  on("[data-obkgopen]",el=>obkDo("goal/close",{id:+el.dataset.obkgopen,reopen:true},"Goal reopened"));
  on("[data-obkgdel]",async el=>{ const g=d.goals.find(x=>x.id===+el.dataset.obkgdel);
    if(!await qConfirm({title:`Delete ${g?.title||"this goal"}?`,text:g?.kind==="wikelo"?"The org stops tracking this order. Items in the stores stay where they are.":"Pledges go with it; deposits and items stay in the history. This can't be undone.",ok:"Delete",danger:true})) return;
    obkDo("goal/delete",{id:+el.dataset.obkgdel},g?.kind==="wikelo"?`${g.title} is no longer tracked`:"Goal deleted"); });
  on("[data-obkwknew]",()=>obkOpen({type:"goal",kind:"wikelo"}));
  on("[data-obkwkv]",el=>{ S.og.bkWkView=el.dataset.obkwkv; ogRender(); });
  on("[data-obkwkthing]",el=>{ if(typeof ivOpenThing==="function") ivOpenThing(el.dataset.obkwkthing,["orgs","the org's Wikelo orders",()=>{ S.og.bv="wikelo"; ogRender(); }]); });
  obkWireRows(P);
  // permissions (the owner)
  for(const el of P.querySelectorAll("[data-obktreas]")) el.onchange=()=>obkDo("treasurer",{member:el.value},"Treasurer changed");
  for(const el of P.querySelectorAll("[data-obkmode]")) el.onchange=()=>{ const r={...d.rules[el.dataset.obkmode]}; r.mode=el.value; if(r.mode==="ranks"&&!r.ranks.length) r.ranks=(d.ranks||[]).slice(0,1).map(x=>x.id);
    obkDo("rules",{cap:el.dataset.obkmode,mode:r.mode,ranks:r.ranks,members:r.members},"Permission saved"); };
  on("[data-obkrank]",el=>{ const k=el.dataset.obkrank, r={...d.rules[k]}, id=+el.dataset.rank; r.ranks=r.ranks.includes(id)?r.ranks.filter(x=>x!==id):[...r.ranks,id];
    obkDo("rules",{cap:k,mode:"ranks",ranks:r.ranks,members:r.members},"Permission saved"); });
  obkWireForm(P);
  obkFillPics(P); }
function obkWireRows(P){ const d=S.og.bk; for(const el of P.querySelectorAll("[data-obkitem]")) el.onclick=()=>{ const it=d.items.find(i=>i.id===+el.dataset.id); if(!it) return; const t=el.dataset.obkitem;
  obkOpen(t==="edit"?{type:"edit",id:it.id,qty:String(it.qty),location:it.location||"",note:it.note||"",value:it.value_each??""}:{type:t,id:it.id,qty:t==="ask"?"":String(it.qty),location:t==="move"?(it.location||""):""}); }; }
function obkOpen(f){ S.og.bkForm={count_stores:true,...f}; ogRender(); setTimeout(()=>{ const el=document.querySelector("#og-panel .obk-form [data-obkpick],#og-panel .obk-form input.field"); el?.focus(); },30); }
function obkWireForm(P){ const f=S.og.bkForm, d=S.og.bk; if(!f) return; const F=P.querySelector(".obk-form"); if(!F) return;
  const close=()=>{ S.og.bkForm=null; ogRender(); };
  for(const el of P.querySelectorAll("[data-obkclose]")) el.onclick=close;
  const bg=P.querySelector("[data-obkbg]"); if(bg) bg.onclick=e=>{ if(e.target===bg) close(); };
  for(const el of F.querySelectorAll("[data-obkf2]")){ const k=el.dataset.obkf2; el.oninput=el.onchange=()=>{ f[k]=el.value;
      if((k==="target")&&f.type==="goal"){ const h=F.querySelector(".obk-hint"); if(h&&f.kind!=="auec") h.innerHTML=obkStoresHold(d,f); } }; }
  for(const el of F.querySelectorAll("[data-obkf2c]")) el.onchange=()=>{ f[el.dataset.obkf2c]=el.checked; ogRender(); };
  for(const el of F.querySelectorAll("[data-obkkind]")) el.onclick=()=>{ f.kind=el.dataset.obkkind; ogRender(); };
  for(const el of F.querySelectorAll("[data-obkgkind]")) el.onclick=()=>{ f.kind=el.dataset.obkgkind; ogRender(); };
  const wq=F.querySelector("[data-obkwkq]"); if(wq) wq.oninput=()=>{ f.wkQ=wq.value; const pos=wq.selectionStart; ogRender(); const n=document.querySelector("#og-panel [data-obkwkq]"); if(n){ n.focus(); n.setSelectionRange(pos,pos); } };
  for(const el of F.querySelectorAll("[data-obkwkpick]")) el.onclick=()=>{ f.wk=(S.pg?.wk?.orders||[]).find(o=>o.id===el.dataset.obkwkpick)||null; ogRender(); };
  for(const el of F.querySelectorAll("[data-obkwkun]")) el.onclick=()=>{ f.wk=null; ogRender(); };
  const pq=F.querySelector("[data-obkpick]"); if(pq){ let tm=null; pq.oninput=()=>{ f.pickQ=pq.value; const fr=F.querySelector("[data-obkfree]"); if(fr) fr.textContent=`Use “${pq.value||"what I typed"}” as it is`;
      clearTimeout(tm); tm=setTimeout(()=>obkPickResults(P),180); }; if(f.pickQ) obkPickResults(P); }
  for(const el of F.querySelectorAll("[data-obkunpick]")) el.onclick=()=>{ Object.assign(f,{item_name:null,item_kind:null,ref:null,pic:null,unit:null,value:null}); ogRender(); };
  for(const el of F.querySelectorAll("[data-obkfree]")) el.onclick=()=>{ const n=(f.pickQ||"").trim(); if(!n) return toast("Type the item's name first");
    Object.assign(f,{item_name:n,item_kind:"other",ref:null,pic:null,unit:null,value:null}); ogRender(); };
  for(const el of F.querySelectorAll("[data-obkrmitem]")) el.onclick=async()=>{ const it=(d.items||[]).find(i=>i.id===+el.dataset.obkrmitem);
    if(!await qConfirm({title:`Remove ${it?.name||"this item"} from the stores?`,text:"Use this when it was added in error: it comes off the stores, and out of goals and contributions.",ok:"Remove",danger:true})) return;
    if(await obkDo("item/remove",{id:+el.dataset.obkrmitem},"Removed from the stores")) close(); };
  for(const el of F.querySelectorAll("[data-obkdel]")) el.onclick=async()=>{
    if(!await qConfirm({title:"Remove this entry?",text:"It's removed from the history, and the balance, stores, goals and contributions update to match. This can't be undone.",ok:"Remove entry",danger:true})) return;
    if(await obkDo("entry/delete",{id:+el.dataset.obkdel},"Entry removed")) close(); };
  for(const el of F.querySelectorAll("[data-obkunpledge]")) el.onclick=async()=>{ if(await obkDo("pledge",{goal:+f.goal,qty:0},"Pledge taken back")) close(); };
  F.onsubmit=async e=>{ e.preventDefault(); const r=await obkSubmit(f); if(r){ S.og.bkForm=null; ogRender(); } }; }
async function obkSubmit(f){ const n=k=>obkNum(f[k]), t=f.type;
  const need=(v,msg)=>{ if(!(v>0)){ toast(msg); return false; } return true; };
  if(t==="deposit"){ if(!need(n("amount"),"How much did you put in?")) return null;
    return obkDo("deposit",{amount:Math.round(n("amount")),note:f.note||"",goal:+f.goal||null,event:+f.event||null},S.og.bk.me===S.og.bk.treasurer?"Deposit recorded":"Logged. It counts once the treasurer confirms it"); }
  if(t==="expense"){ if(!need(n("amount"),"How much was spent?")) return null;
    return obkDo("spend",{kind:f.kind||"expense",amount:Math.round(n("amount")),note:f.note||"",to:f.to||null,event:+f.event||null},"Recorded"); }
  if(t==="withdraw"){ if(!need(n("amount"),"How much do you need?")) return null; return obkDo("withdraw",{amount:Math.round(n("amount")),note:f.note||""},"Request sent"); }
  if(t==="item"){ if(!f.item_name){ toast("Pick the item first"); return null; } const q=f.qty===undefined||f.qty===""?1:n("qty"); if(!need(q,"How many?")) return null;
    return obkDo("item/add",{kind:f.item_kind||"other",name:f.item_name,ref:f.ref||null,pic:f.pic||null,unit:f.unit||null,qty:q,location:f.location||"",note:f.note||"",
      value:f.value!=null&&f.value!==""?Math.round(+f.value):null,goal:+f.goal||null,event:+f.event||null},`${f.item_name} added to the stores`); }
  if(t==="goal"&&f.kind==="wikelo"){ if(!f.wk){ toast("Pick one of Wikelo's orders"); return null; }
    const due=f.due?Math.round(new Date(f.due+"T23:59:00").getTime()/1000):null;
    return obkDo("goal/save",{id:f.id||null,kind:"wikelo",title:f.title||f.wk.name,item_name:f.wk.rewards?.[0]?.name||f.wk.name,item_ref:f.wk.id,pic:f.wk.image?"u:"+f.wk.image:null,
      needs:f.wk.needs,due,event:+f.event||null,count_stores:f.count_stores!==false},f.id?"Saved":`${f.title||f.wk.name} is being tracked by the org`); }
  if(t==="frominv"){ const q=n("qty"); if(!need(q,"How many?")) return null; S.og.bkBusy=true;
    const r=await api().inv_to_org(f.line,S.og.cur,q,f.location||"",+f.goal||null); S.og.bkBusy=false; if(!r.ok){ toast(r.error); return null; }
    if(r.bank?.items){ S.og.bk=r.bank; } if(r.items&&S.iv) S.iv.items=r.items; toast("Moved from your inventory into the stores"); ogRender(); return r; }
  if(t==="into"){ const q=n("qty"); if(!need(q,"How many?")) return null; S.og.bkBusy=true;
    const r=await api().inv_from_org(S.og.cur,+f.id,q); S.og.bkBusy=false; if(!r.ok){ toast(r.error); return null; }
    if(r.bank?.items){ S.og.bk=r.bank; } if(r.items&&S.iv) S.iv.items=r.items; toast("Taken into your inventory"); ogRender(); return r; }
  if(t==="goal"){ const auec=(f.kind||"item")==="auec", veh=!auec&&f.item_kind==="vehicle"; if(!auec&&!f.item_name){ toast("Pick the item or vehicle the goal is for"); return null; } if(!need(n("target"),"Set how much the goal is for")) return null;
    const due=f.due?Math.round(new Date(f.due+"T23:59:00").getTime()/1000):null;
    return obkDo("goal/save",{id:f.id||null,kind:auec?"auec":veh?"vehicle":"item",title:f.title||"",item_name:f.item_name,item_kind:f.item_kind,item_ref:f.ref,pic:f.pic,unit:f.unit,
      target:auec||veh?Math.round(n("target")):n("target"),due,event:+f.event||null,count_stores:f.count_stores!==false},f.id?"Goal saved":"Goal created"); }
  if(t==="move"){ if(!need(n("qty"),"How many?")) return null; return obkDo("item/move",{id:+f.id,qty:n("qty"),to:f.to||null,location:f.location||""},"Handed over"); }
  if(t==="out"){ if(!need(n("qty"),"How many?")) return null; if(!f.note){ toast("Say what happened to them"); return null; } return obkDo("item/out",{id:+f.id,qty:n("qty"),note:f.note,event:+f.event||null},"Taken out of the stores"); }
  if(t==="edit"){ const it=(S.og.bk.items||[]).find(i=>i.id===+f.id); const body={id:+f.id,location:f.location||"",note:f.note||"",value:f.value===""||f.value==null?null:Math.round(obkNum(f.value))};
    if(it&&String(f.qty)!==String(it.qty)){ if(!need(n("qty"),"Set how many there are, or remove it")) return null; body.qty=n("qty"); }
    return obkDo("item/edit",body,"Saved"); }
  if(t==="ask"){ if(!need(n("qty"),"How many do you need?")) return null; return obkDo("item/request",{id:+f.id,qty:n("qty"),note:f.note||""},"Request sent"); }
  if(t==="entry"){ const e=(S.og.bk.entries||[]).find(x=>x.id===+f.id); if(!e) return null; const body={id:e.id,note:f.note||""};
    if(e.amount!=null){ if(!need(n("amount"),"Set the right amount, or remove the entry")) return null; body.amount=Math.round(n("amount")); }
    else if(!["item_move","item_request"].includes(e.kind)){ if(!need(n("qty"),"Set the right quantity, or remove the entry")) return null; body.qty=n("qty");
      if(e.kind==="item_in") body.value=f.value===""||f.value==null?null:Math.round(obkNum(f.value)); }
    return obkDo("entry/edit",body,"Entry updated"); }
  if(t==="pledge"){ if(!need(n("qty"),"How much are you pledging?")) return null; return obkDo("pledge",{goal:+f.goal,qty:n("qty")},"Pledged"); }
  return null; }

// Kept fresh while an org is open: every 20 s on the Bank tab (not while a form is open or you're typing), and once in
// the background on another tab so the tab's count of what's waiting for you shows
setInterval(()=>{ if(S.tab!=="orgs"||S.og.view!=="org"||!S.og.cur||!S.og.data?.member) return;
  if(S.og.tab==="bank"){ if(!S.og.bkForm&&!obkTyping()) obkLoad(S.og.cur,true); }
  else if(S.og.bkOrg!==S.og.cur||Date.now()-(S.og.bkAt||0)>60000){ S.og.bkAt=Date.now(); obkLoad(S.og.cur,true).then(()=>{ if(S.og.tab!=="bank") ogRender(); }); } },20000);
