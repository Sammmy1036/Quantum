// =================================================================== Risk assessment on place cards  (ui/js/risk.js)
// Every place card says how safe the place is:
//   High      a known piracy spot: one of KNOWN_PIRACY below, or a place enough players have reported pirates at
//             (the Quantum server: piracy.py, PIRACY_CONFIRM different players within PIRACY_WINDOW_DAYS)
//   Moderate  no armistice zone: player killing is allowed there
//   Low       inside an armistice zone: weapons are locked
// Where killing is allowed (and at the known spots), a signed-in player can report pirates there. The server's list
// is read every few minutes (api_map.piracy_status) and kept in S.piracy.

// Known piracy spots: the Quantum server's list (set on its admin page, Review > Piracy spots), or, with a server that
// doesn't keep one (or none reached yet), these three the app knows itself. {place: why, shown on the card}
const pirSpot=name=>{ const sp=S.piracy?.spots; return sp&&typeof sp==="object"?(name in sp?(sp[name]||"Known piracy location."):null):KNOWN_PIRACY[name]||null; };
const KNOWN_PIRACY={
  "Ashland":"Pirate-run outpost on Ignis: armed players camp the area and the approach.",
  "Chawla's Beach":"Lawless outpost on Pyro IV, a regular pirate hangout.",
  "Ruin Station":"Pirates camp Ruin Station's approach and quantum exits. The armistice only covers the station itself.",
};
// Which places have an armistice zone. Cities, stations (orbital stations, rest stops, Grim HEX, Levski, Pyro's
// stations) and gateways do; outposts, caves, wrecks, mining areas, comm arrays, orbital markers and Lagrange
// points without a station don't. The lists below are the exceptions to that, either way.
const ARMISTICE_TYPES=new Set(["city","station","jump"]);
const ARMISTICE_YES=[/distribution cent(er|re)/i,/^Rayari (?:Deltana|Anvik) Research Outpost\b/i];   // ground sites with an armistice zone
const ARMISTICE_NO=[/^PYAM-/i];                                           // "stations" that are ground outposts (Pyro's FARSTAT/SUPVISR sites)
function hasArmistice(L){ if(!L) return false; const n=L.name||"";
  // set on the Quantum server's admin page, or the game said so as players arrived there ("Entering Armistice Zone"
  // in Game.log: api_map._armistice_learn), yours or enough other players'
  const A=S.live?.armistice_places;
  if(A?.no?.includes(n)) return false;
  if(A?.yes?.includes(n)) return true;
  if(ARMISTICE_NO.some(r=>r.test(n))) return false;
  if(ARMISTICE_YES.some(r=>r.test(n))) return true;
  if(L.type==="lpoint") return !!(L.mergedInto&&S.locMap[L.mergedInto]&&hasArmistice(S.locMap[L.mergedInto]));
  return ARMISTICE_TYPES.has(L.type); }
// -> {level:"high"|"moderate"|"low", why, armistice, rep:{reporters,flagged,last}|null, canReport}
// Pirates reported at a place within the last hour (from the server's list): minutes ago, or null
const PIR_RECENT_S=3600;
function pirRecent(name){ const last=S.piracy?.places?.[name]?.last; if(!last) return null; const a=Date.now()/1000-last;
  return a>=0&&a<PIR_RECENT_S?Math.max(1,Math.round(a/60)):null; }
function placeRisk(L){ const P=S.piracy, rep=P?.places?.[L.name]||null, arm=hasArmistice(L), known=pirSpot(L.name);
  const canReport=!arm||!!known, recent=pirRecent(L.name);
  if(recent!=null) return {level:"high",why:`Pirates reported here ${recent} min ago.`,armistice:arm,rep,canReport:true,known:!!known,recent};
  if(known) return {level:"high",why:known,armistice:arm,rep,canReport,known:true};
  if(rep?.flagged&&!arm) return {level:"high",why:`${rep.reporters} players reported pirates here in the last ${P.window_days||14} days.`,armistice:arm,rep,canReport};
  if(!arm) return {level:"moderate",why:"No armistice zone: player killing is allowed here. Watch your back.",armistice:arm,rep,canReport};
  return {level:"low",why:"Armistice zone: weapons are locked and attacking other players is a crime here.",armistice:arm,rep,canReport};
}
// The card's Risk Assessment row, laid out like Atmospheric Conditions: a coloured chip (High red, Moderate orange,
// Low green), what it means in bold, and a line under it
const RISK_LOOK={high:["High","#ff6b6b"],moderate:["Moderate","#ffb347"],low:["Low","#57e39b"]};
function riskChip(level){ const [t,c]=RISK_LOOK[level];
  return `<span style="display:inline-block;min-width:38px;text-align:center;padding:1px 7px;border-radius:9px;font:700 11px 'Orbitron','Exo 2',sans-serif;letter-spacing:.04em;color:#05080f;background:${c};margin-right:6px">${t}</span>`; }
function riskRow(L){ if(!L||L.source==="user"||L.source==="mission") return "";
  try{ piracyLoad(); }catch(_){}
  const R=placeRisk(L), P=S.piracy, rep=R.rep, need=P?.confirm||5, st=S.pirRep?.name===L.name?S.pirRep:null;
  const sub=t=>t?`<span class="muted" style="display:block;font-size:11.5px">${t}</span>`:"";
  const recent=rep&&rep.reporters?`${rep.reporters} piracy report${rep.reporters===1?"":"s"} · last ${esc(agoTs(rep.last))}`:"";
  let head, lines;
  if(R.recent!=null){ head="Piracy Reported"; const g=rep?.last_region;
    lines=[`Pirates reported here ${R.recent} min ago${g?` ${regionWords(g)}`:""}`,R.armistice?"In an armistice zone: watch the approach":"In a non-armistice zone"]; }
  else if(R.level==="high"){ head="Known Piracy Location";
    lines=[R.armistice?"Armistice inside the station only":"In a non-armistice zone",recent||"Check Piracy Reports"]; }
  else if(R.level==="moderate"){ head="Non-Armistice Zone";
    lines=["Player killing is allowed",recent?`${recent} (${need} mark it a piracy spot)`:"No current piracy reports"]; }
  else { head="Armistice Zone"; lines=["Weapons locked, attacking players is a crime"]; }
  // the place's Piracy Reports window (record + report form): only where the server keeps them
  const open=S.stock?.kind==="piracy"&&S.stock.place===L.name;
  const act=P?.available&&P.detailed&&(R.canReport||rep)?`<a class="lnk risk-ask${open?" on":""}" data-risk="open" title="This place's piracy record, and report an encounter">${open?"Piracy Reports (Reviewing)":R.canReport?"Piracy Reports · report an encounter":"Piracy Reports"}</a>`:"";
  return `<span class="k">Risk Assessment</span><span>${riskChip(R.level)}<b style="font-weight:600">${head}</b>${lines.map(sub).join("")}${act}</span>`; }
// Over the top of the place's card (on its picture): pirates reported there within the last hour
function pirAlertHtml(L){ if(!L||L.source==="user"||L.source==="mission") return ""; const m=pirRecent(L.name); if(m==null) return "";
  const g=S.piracy?.places?.[L.name]?.last_region;
  return `<div class="pir-alert" role="alert">${RISK_TRI}<span><b>High risk · Piracy reported</b>${m} min ago${g?` ${regionWords(g)}`:""}</span></div>`; }
const RISK_TRI=`<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 2 1.5 20.5h21L12 2Zm0 5.2 7 12.3H5l7-12.3ZM11 10v5h2v-5h-2Zm0 6.2v2h2v-2h-2Z"/></svg>`;
// Where you're heading: the places in your route, the one you're being guided to and your active contracts' stops. When
// pirates are reported at one of them within the last hour, you're told once per sighting (a note in the app and a
// Windows notification), and again for a newer sighting.
function pirHeading(){ const live=S.live||{}, out=new Map(), add=(n,why)=>{ if(n&&S.locMap[n]&&!out.has(n)) out.set(n,why); };
  if(live.guide?.name) add(live.guide.name,"you're heading there");
  for(const n of live.route||[]) add(n,"it's in your route");
  for(const c of live.contracts||[]) if(c.status==="active") for(const o of c.objectives||[]) if(o.status==="active") add(o.location,`your contract “${c.name||"contract"}” goes there`);
  return out; }
// The warnings for where you're heading, shown in the app (no Windows notification: most players have them off):
//   - a card on the map, "Piracy on your route", with each place, how long ago and why it concerns you; View reports
//     opens the place's Piracy Reports, ✕ dismisses that sighting (a newer one shows again)
//   - a line in the travel status box (under your position, where ship threats near you show)
//   - a note the first time a sighting comes in
// They go once the sighting is over an hour old or the place is no longer in your route, guide or contracts.
function pirWarnings(){ if(!S.piracy?.available) return []; const out=[], gone=S.pirGone||{};
  for(const [name,why] of pirHeading()){ const m=pirRecent(name), last=S.piracy.places?.[name]?.last; if(m==null) continue;
    out.push({name,why,m,last,region:S.piracy.places?.[name]?.last_region||null,dismissed:gone[name]===last}); }
  return out; }
function pirWatch(){ const told=S.pirTold||(S.pirTold={}), W=pirWarnings();
  for(const w of W) if(told[w.name]!==w.last){ told[w.name]=w.last; toast(`⚠ Piracy reported at ${w.name} · ${w.m} min ago${w.region?` ${regionWords(w.region)}`:""} (${w.why})`); }
  pirWarnCard(W.filter(w=>!w.dismissed)); }
function pirWarnCard(W){ let el=$("pir-warn");
  if(!W.length){ if(el) el.hidden=true; return; }
  if(!el){ el=document.createElement("div"); el.id="pir-warn"; el.className="pir-warn"; el.setAttribute("role","alert");
    ($("mapwrap")||document.body).appendChild(el);
    el.addEventListener("click",e=>{ const v=e.target.closest("[data-pwview]"), x=e.target.closest("[data-pwx]");
      if(v){ const n=v.dataset.pwview; if(!S.locMap[n]) return; select({kind:"loc",name:n}); if(S.locMap[n].pos) focusLoc(n,true); if(!(S.stock?.kind==="piracy"&&S.stock.place===n)) togglePiracy(n); }
      if(x){ (S.pirGone||(S.pirGone={}))[x.dataset.pwx]=+x.dataset.last; pirWatch(); } }); }
  el.hidden=false;
  el.innerHTML=`<div class="pir-warn-h">${RISK_TRI}<b>Piracy on your route</b></div>${W.map(w=>`<div class="pir-warn-r">
      <div><b>${esc(w.name)}</b><span>Pirates reported ${w.m} min ago${w.region?` ${regionWords(w.region)}`:""} · ${esc(w.why)}</span></div>
      <button class="btn small" data-pwview="${esc(w.name)}">View reports</button><button class="pir-warn-x" data-pwx="${esc(w.name)}" data-last="${w.last}" aria-label="Dismiss the warning for ${esc(w.name)}">✕</button></div>`).join("")}`; }
// the travel status box's line (profile.js renderStatus)
function pirStatusHtml(){ const W=pirWarnings(); if(!W.length) return "";
  return W.slice(0,3).map(w=>`<span style="color:#ff6b6b">⚠ Pirates reported at ${esc(w.name)}</span> <span class="muted">(${w.m} min ago${w.region?` ${regionWords(w.region)}`:""}, ${esc(w.why)})</span>`).join("<br>"); }
setInterval(()=>{ try{ pirWatch(); }catch(_){} },30000);             // minutes kept current, route changes picked up
setInterval(()=>{ try{ piracyLoad(); }catch(_){} },120000);           // kept fresh for the route warnings, card or no card
// The server's list, every few minutes while cards are opened (and straight after a report)
function piracyLoad(force){ const now=Date.now(); if(!force&&(S.piracyAt&&now-S.piracyAt<120000||S.piracyBusy)) return; S.piracyAt=now; S.piracyBusy=true;
  api().piracy_status(!!force).then(r=>{ const was=JSON.stringify(S.piracy||null); if(r?.ok) S.piracy=r; try{ pirWatch(); }catch(_){}
      if(JSON.stringify(S.piracy||null)!==was&&S.selected?.kind==="loc") renderDetail(); })
    .catch(()=>{}).finally(()=>{ S.piracyBusy=false; }); }
async function riskAction(what,name){ if(what==="open") return togglePiracy(name); }

// =================================================================== Piracy Reports window (design B: threat dossier)
// Opened from the card's Risk Assessment row, in the same big window as Commodities and the shops: the place's record
// on the left (totals over the last 14 days or all time, sightings per day, latest reports, pirates several players
// named), the report form on the right. The date and time are filled in when the window opens.
// When it happened: picked with drop-downs (day, hour, minute, AM/PM), which close as soon as you pick. The browser's own
// date-and-time picker has no OK button, so it stayed open until you clicked somewhere else. Filled in with the moment the
// window opened; the server takes encounters up to 3 days back.
const pirDay=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
const pirWhen=d=>{ const h=d.getHours(); return {date:pirDay(d),hh:String(h%12||12),mm:String(d.getMinutes()),ap:h<12?"AM":"PM"}; };
const PIR_FORM=()=>({...pirWhen(new Date()),region:myRegion(),pirate:"",pirate_ship:"",pirates:"",hidden:null,killed:null,destroyed:null,insurance:"",toll:null,demands:"",toll_amount:"",paid:null,cargo:null,cargo_value:"",notes:""});
function pirSel(k,label,opts,v){ return `<select class="field" data-pf="${k}" aria-label="${label}">${opts.map(([val,t])=>`<option value="${val}"${String(v)===val?" selected":""}>${esc(t)}</option>`).join("")}</select>`; }
function pirLocal(d){ const z=n=>String(n).padStart(2,"0"); return `${d.getFullYear()}-${z(d.getMonth()+1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`; }
async function togglePiracy(place){ if(S.stock?.kind==="piracy"&&S.stock.place===place){ closeStock(); return renderDetail(); }
  S.stock={kind:"piracy",place,rng:"14",data:null,form:PIR_FORM(),sent:null,err:null,busy:false}; renderDetail(); piracyRender(); pirLoad();
  if(typeof trLoadVehicles==="function"&&!S.veh) trLoadVehicles().then(()=>{ if(S.stock?.kind==="piracy"&&!S.stock.busy) pirShips(); }); }
// "What were they flying?" suggests every ship and vehicle (UEX's list, once loaded)
function pirShips(){ const dl=$("pir-ships"); if(!dl) return; const names=[...new Set((S.veh||[]).map(v=>v.full||v.name).filter(Boolean))].sort();
  dl.innerHTML=names.map(n=>`<option value="${esc(n)}">`).join(""); }
async function pirLoad(){ const st=S.stock; if(st?.kind!=="piracy") return; st.data=null; piracyRender();
  let r; try{ r=await api().piracy_place(st.place,st.rng); }catch(e){ r={ok:false,error:String(e)}; }
  if(S.stock!==st) return; st.data=r; piracyRender(); }
const pirN=n=>n==null?"–":Number(n).toLocaleString();
const pirMoney=n=>!n?"0":shortMoney(n);
// The game's server regions. A report says which one it happened on (pirates on EU don't threaten someone on US); the
// form fills it in from Game.log (the shard you joined) or the last one you picked.
const PIR_REGIONS=[["US","US"],["EU","EU"],["AUS","Australia"],["ASIA","Asia"]];
const myRegion=()=>S.live?.travel?.region||(()=>{ try{ return localStorage.getItem("q-pir-region")||""; }catch(_){ return ""; } })();
const regionTag=g=>g?`<span class="pir-reg${g===S.live?.travel?.region?" mine":""}" title="${g===S.live?.travel?.region?"Your server region":"Server region"}">${esc(g)}</span>`:"";
const regionWords=g=>g?(g===S.live?.travel?.region?`on your server (${g})`:`on the ${g} servers`):"";
const pirFull=n=>`${Math.round(n).toLocaleString()} aUEC`;
const pirAn=w=>/^[aeiou]/i.test(w||"")?"an":"a";
// A pirate's name: a link to their page in the pirate database once several players have named them, else marked unconfirmed
function pirName(name,known){ return known?`<a class="lnk pir-pname" data-ppirate="${esc(name)}" title="${esc(name)} in the pirate database">${esc(name)}</a>`
  :`<b class="pir-pname">${esc(name)}</b> <small class="pir-unconf" title="Only one player has named this pirate so far">unconfirmed</small>`; }
// One report, written out: who and in what, then what happened, one plain sentence each
function pirReportLine(x,{place=false}={}){ const st=S.stock, mine=x.id&&(st?.data?.mine||[]).includes(x.id), ask=mine&&st.wdAsk===x.id;
  const n=x.pirates||0, others=n>1?` and ${n-1} other${n>2?"s":""}`:"";
  const who=x.pirate?`${pirName(x.pirate,x.pirate_known!==false&&(x.pirate_known||place))}${others}`:n>1?`<b>${n} pirates</b>`:`<b>A pirate</b>`;
  const head=`${who}${x.pirate_ship?` in ${pirAn(x.pirate_ship)} <b>${esc(x.pirate_ship)}</b>`:""}${x.hidden?`, <span class="pir-tag">hiding</span>`:""}${place&&x.place?` at <a class="lnk" data-pplace="${esc(x.place)}">${esc(x.place)}</a>`:""}`;
  const said=[];
  if(x.killed) said.push(`<li class="bad">Killed the player.</li>`);
  if(x.destroyed) said.push(`<li class="bad">Destroyed the player's ship${x.insurance?` (insurance claim: ${pirFull(x.insurance)})`:""}.</li>`);
  if(x.cargo) said.push(`<li class="bad">Stole or destroyed cargo${x.cargo_value?` worth ${pirFull(x.cargo_value)}`:""}.</li>`);
  if(x.toll) said.push(`<li class="warn">Demanded a toll${x.toll_amount?` of ${pirFull(x.toll_amount)}`:""}${x.demands?`: “${esc(x.demands)}”`:""}. ${x.paid?"It was paid.":"It was refused."}</li>`);
  if(!said.length) said.push(`<li class="ok">Seen here, no losses.</li>`);
  // your own reports: Withdraw (a sighting sent by mistake), with a second press to confirm
  const wd=!mine?"":ask?`<span class="pir-wd">Withdraw it? <a class="lnk" data-pwd="${x.id}" data-ok="1">Yes</a> · <a class="lnk" data-pwd="0">No</a></span>`
    :`<a class="lnk pir-wd" data-pwd="${x.id}" title="Withdraw your report (sent by mistake)">Withdraw</a>`;
  return `<div class="pir-rep${mine?" mine":""}"><span class="muted">${esc(agoTs(x.seen_at||x.at))}${regionTag(x.region)}${mine?`<em>Yours</em>`:""}</span>
    <div class="pir-rep-b"><div class="pir-rep-h">${head}.</div><ul>${said.join("")}</ul>${x.notes?`<i>“${esc(x.notes)}”</i>`:""}</div><span class="pir-rep-r">${wd}</span></div>`; }
// ---- the pirate database: every known pirate, and one pirate's page
// A pirate Quantum's moderators added to the database with no player reports yet (older servers don't send "listed")
const pirDbOnly=p=>p?.listed==="moderators"&&!p.reports;
const PIR_QDB_TAG=`<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M8 1.5 2.5 3.6v4.1c0 3.2 2.3 5.9 5.5 6.8 3.2-.9 5.5-3.6 5.5-6.8V3.6z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="m5.6 8 1.7 1.7 3.2-3.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>Quantum database`;
async function pirDbOpen(name){ const st=S.stock; if(st?.kind!=="piracy") return; st.view=name?"pirate":"pirates"; st.pname=name||null; st.db=null; st.rsi=null; piracyRender();
  if(name) pirRsiLoad(st,name);                       // their RSI profile, alongside (RSI can take a few seconds)
  let r; try{ r=await api().piracy_pirates(name||null); }catch(e){ r={ok:false,error:String(e)}; }
  if(S.stock!==st||st.pname!==(name||null)) return; st.db=r; piracyRender();
  if(!name&&st.dbq){ st.dbHits=null; pirDbSearch(st,st.dbq); } }
async function pirRsiLoad(st,name){ let r; try{ r=await api().piracy_rsi(name); }catch(e){ r={ok:false,error:String(e)}; }
  if(S.stock!==st||st.pname!==name) return; st.rsi=r; if(st.db) piracyRender(); }
// The database list, filtered by the search box: names in the loaded list straight away, then the server's matches
// across the whole database (the plain list is only the most reported 300)
function pirDbRows(st){ const r=st.db||{}, q=(st.dbq||"").trim().toLowerCase(), all=r.pirates||[];
  let L=all;
  if(q){ const srv=st.dbHits?.q===q?st.dbHits.pirates:null, seen=new Set(), rank=p=>{ const n=p.name.toLowerCase(); return n===q?0:n.startsWith(q)?1:2; };
    L=[...(srv||[]),...all].filter(p=>p.name.toLowerCase().includes(q)&&!seen.has(p.name.toLowerCase())&&seen.add(p.name.toLowerCase()))
      .sort((a,b)=>rank(a)-rank(b)); }
  if(!all.length&&!q) return `<div class="muted" style="font-size:13px">No known pirates yet. A name joins once ${r.confirm||2} different players have reported it.</div>`;
  if(!L.length) return `<div class="muted" style="font-size:13px">${st.dbHits?.q===q||q.length<2?`No pirate in the database is named like “${esc(st.dbq.trim())}”.`:"Searching…"}</div>`;
  return `<div class="pir-db">${L.map(p=>`<a class="pir-dbrow" data-ppirate="${esc(p.name)}" data-fromlist="1"><b>${pirMark(p.name,q)}</b>
          ${pirDbOnly(p)?`<span class="pir-qdb">${PIR_QDB_TAG}</span><span class="muted">Identified from Quantum's known pirate database</span>`
          :`<span>${p.reports} report${p.reports===1?"":"s"} · last seen ${esc(agoTs(p.last))}</span>
          <span class="muted">${esc([(p.places||[]).map(x=>x.name).join(", "),(p.ships||[]).map(x=>x.name).join(", ")].filter(Boolean).join(" · "))}</span>`}</a>`).join("")}</div>`; }
// a name with the searched part highlighted
function pirMark(name,q){ const i=q?name.toLowerCase().indexOf(q):-1;
  return i<0?esc(name):`${esc(name.slice(0,i))}<mark class="pir-hit">${esc(name.slice(i,i+q.length))}</mark>${esc(name.slice(i+q.length))}`; }
let pirDbqT=null;
function pirDbSearch(st,val){ st.dbq=val; const q=val.trim().toLowerCase(), box=$("pir-dbl");
  if(box) box.innerHTML=pirDbRows(st);              // only the rows: the search box keeps its focus and caret
  clearTimeout(pirDbqT); if(q.length<2) return;
  pirDbqT=setTimeout(async()=>{ let r; try{ r=await api().piracy_pirates(null,q); }catch(e){ r=null; }
    if(S.stock!==st||st.view!=="pirates"||(st.dbq||"").trim().toLowerCase()!==q) return;
    st.dbHits={q,pirates:r?.ok?(r.q===q?r.pirates:[]):[]};   // an older server ignores q: the loaded list is all there is
    const b=$("pir-dbl"); if(b) b.innerHTML=pirDbRows(st); },300); }
// Who they are on RSI: profile photo, name and handle, main organization (logo, name, SID, rank). Read by the Quantum
// server from their public RSI page; nothing else from it (no location) is shown.
function pirRsiCard(st,name){ const r=st.rsi, rsiUrl=`https://robertsspaceindustries.com/citizens/${encodeURIComponent(name)}`;
  const view=u=>`<button class="btn small" data-ext="${esc(u)}" title="Open their page on robertsspaceindustries.com">View on RSI</button>`;
  if(r?.gone) return "";                              // an older server, or not in the database: just leave it out
  if(!r) return `<div class="pir-rsi loading"><div class="pir-rsi-av"></div><div class="pir-rsi-b"><span class="muted">Looking ${esc(name)} up on RSI…</span></div></div>`;
  if(!r.ok) return `<div class="pir-rsi"><div class="pir-rsi-b"><span class="muted">${esc(r.error||"RSI couldn't be reached just now.")}</span></div>${view(rsiUrl)}</div>`;
  if(!r.found) return `<div class="pir-rsi"><div class="pir-rsi-b"><b>No RSI citizen by this name</b><span class="muted">The name may be misspelt, or the player changed their handle.</span></div></div>`;
  const o=r.org, stars=n=>n==null?"":`<span class="pir-rsi-stars" title="Rank ${n} of 5">${"★".repeat(n)}${"☆".repeat(Math.max(0,5-n))}</span>`;
  const org=o?`<div class="pir-rsi-org">${o.logo?`<img src="${esc(o.logo)}" alt="" loading="lazy" onerror="this.remove()">`:""}<div><a class="lnk" data-ext="${esc(o.url)}" title="${esc(o.name)} on RSI"><b>${esc(o.name||o.sid)}</b></a> <span class="muted">[${esc(o.sid)}]</span>
      ${o.rank?`<small>${esc(o.rank)} ${stars(o.stars)}</small>`:""}</div></div>`
    :`<div class="pir-rsi-org"><span class="muted">${r.org_hidden?"Main organization hidden on RSI":"No main organization"}</span></div>`;
  return `<div class="pir-rsi"><div class="pir-rsi-av">${r.avatar?`<img src="${esc(r.avatar)}" alt="" loading="lazy" onerror="this.remove()">`:""}</div>
    <div class="pir-rsi-b"><div class="pir-rsi-n"><b>${esc(r.name||r.handle)}</b>${r.name&&r.name!==r.handle?`<span class="muted">@${esc(r.handle)}</span>`:""}</div>${org}</div>${view(r.url||rsiUrl)}</div>`; }
function pirDbHtml(st){ const r=st.db, back=`<button class="btn small" data-pir="${st.view==="pirate"&&st.fromList?"dblist":"back"}">← ${st.view==="pirate"&&st.fromList?"All known pirates":`Back to ${esc(st.place)}`}</button>`;
  if(!r) return back+qLoader(st.view==="pirate"?`Loading ${st.pname}…`:"Loading the pirate database…");
  if(!r.ok) return back+`<div class="note" style="margin-top:12px">${esc(r.error)}</div>`;
  const tile=(label,v,c)=>`<div class="pir-hero"><span>${label}</span><b${c?` style="color:${c}"`:""}>${v}</b></div>`, au=n=>n?`${pirMoney(n)}<small> aUEC</small>`:"None";
  if(st.view==="pirates"){ const L=r.pirates||[], n=r.total??L.length;
    return `${back}<div class="pir-rec" style="margin-top:12px"><div class="pir-h"><span>Known pirates · named by ${r.confirm||2} or more players, or held in Quantum's pirate database</span>${n?`<span class="muted">${pirN(n)} in the database</span>`:""}</div>
      ${n?`<input class="search pir-dbq" id="pir-dbq" type="search" placeholder="Search pirates by name" value="${esc(st.dbq||"")}" maxlength="40" autocomplete="off" spellcheck="false">`:""}
      <div id="pir-dbl">${pirDbRows(st)}</div></div>`; }
  const P=r.pirate, qdb=P.listed==="moderators", players=P.reporters?`${P.reporters} player${P.reporters===1?" has":"s have"} reported them`:"";
  const sub=qdb?["Known pirate · Quantum pirate database",players].filter(Boolean).join(" · "):`Known pirate · ${players}`;
  // added by Quantum's moderators and never reported yet: say where they come from, not a row of empty numbers
  if(pirDbOnly(P)) return `${back}<div class="pir-main" style="margin-top:12px"><div class="pir-rec"><div class="pir-h"><span>${sub}</span></div>
      <h3 class="pir-ptitle">${esc(P.name)}</h3>${pirRsiCard(st,P.name)}
      <div class="pir-dbnote"><span class="pir-qdb">${PIR_QDB_TAG}</span><p>This player was identified from a known pirate database held by Quantum.</p></div></div>
    <div class="pir-rec pir-side"><div class="pir-h"><span>Their latest encounters</span></div>
      <div class="muted" style="font-size:13px">No encounters reported yet. Met them? Report an encounter from the place you saw them.</div></div></div>`;
  return `${back}<div class="pir-main" style="margin-top:12px"><div class="pir-rec"><div class="pir-h"><span>${sub}</span></div>
      <h3 class="pir-ptitle">${esc(P.name)}</h3>${pirRsiCard(st,P.name)}
      <div class="pir-heroes">${tile("Reports",pirN(P.reports))}${tile("Last seen",esc(agoTs(P.last)))}${tile("Players killed",pirN(P.killed),"#ff9b9b")}
        ${tile("Ships destroyed",pirN(P.destroyed),"#ff9b9b")}${tile("Extorted",au(P.extorted),"#ffb347")}${tile("Cargo lost to them",au(P.cargo_value))}</div>
      ${P.places?.length?`<div class="pir-h"><span>Where they've been seen</span></div><div class="pir-ships">${P.places.map(x=>`<a class="lnk" data-pplace="${esc(x.name)}"><span><b>${esc(x.name)}</b> ${x.reports}×</span></a>`).join("")}</div>`:""}
      ${P.ships?.length?`<div class="pir-h"><span>Ships they fly</span></div><div class="pir-ships">${P.ships.map(x=>`<span><b>${esc(x.name)}</b> ${x.reports}×</span>`).join("")}</div>`:""}</div>
    <div class="pir-rec pir-side"><div class="pir-h"><span>Their latest encounters</span></div><div class="pir-reps">${(r.latest||[]).map(x=>pirReportLine({...x,pirate:null,pirates:x.pirates},{place:true})).join("")}</div></div></div>`; }
function piracyRender(){ const P=$("stk-panel"), st=S.stock; if(!P||st?.kind!=="piracy") return;
  P.classList.add("show"); const L=S.locMap[st.place], R=L?placeRisk(L):null, r=st.data, f=st.form;
  const chip=R?`${riskChip(R.level)}${R.level==="high"?"Known Piracy Location":R.level==="moderate"?"Non-Armistice Zone":"Armistice Zone"}`:"";
  const head=`<div class="stk-top"><div><h2>Piracy at ${esc(st.place)}</h2><div class="sub">${esc(L?`${TYPES[L.type]?.one||"Place"}${locWhere(L)}`:"")} · ${chip}</div></div>
    <div class="row" style="gap:8px;margin-left:auto"><button class="btn small" data-pir="dblist" title="Every pirate several players have named">Pirate database</button><button class="btn small ghost" data-pir="close" aria-label="Close">✕ Close</button></div></div>`;
  if(st.view==="pirates"||st.view==="pirate"){ P.innerHTML=`<div class="pir-wrap">${head}${pirDbHtml(st)}</div>`; piracyWire(P); return; }
  // ---- the record
  let rec, reps="";
  if(!r) rec=qLoader("Loading this place's piracy record…");
  else if(!r.ok) rec=`<div class="note">${esc(r.error||"Couldn't load the piracy record.")}</div>`;
  else { const T=r.totals||{}, days=r.window_days||14, pd=r.per_day||[], top=Math.max(1,...pd);
    const tile=(label,v,c)=>`<div class="pir-hero"><span>${label}</span><b${c?` style="color:${c}"`:""}>${v}</b></div>`, au=n=>n?`${pirMoney(n)}<small> aUEC</small>`:"None";
    rec=`<div class="pir-h"><span>Overall reported · ${r.range==="all"?"all time":`last ${days} days`} · ${pirN(T.reporters||0)} player${T.reporters===1?"":"s"} reporting</span>
        <div class="seg-mini"><button data-pir="rng14" class="${r.range!=="all"?"on":""}">${days} days</button><button data-pir="rngall" class="${r.range==="all"?"on":""}">All time</button></div></div>
      ${T.regions&&Object.values(T.regions).some(Boolean)?`<div class="pir-byreg"><span>By server</span>${PIR_REGIONS.map(([k,t])=>`<span class="pir-reg${k===S.live?.travel?.region?" mine":""}">${t} <b>${T.regions[k]||0}</b></span>`).join("")}</div>`:""}
      <div class="pir-heroes">${tile("Pirate sightings",pirN(T.sightings))}${tile("Last sighting",T.last?esc(agoTs(T.last)):"None")}
        ${tile("Total extorted",au(T.extorted),"#ffb347")}${tile("Players killed",pirN(T.killed),"#ff9b9b")}
        ${tile("Tolls demanded",pirN(T.tolls))}${tile("Tolls paid",pirN(T.tolls_paid))}
        ${tile("Ships destroyed",pirN(T.destroyed),"#ff9b9b")}${tile("Insurance claims",au(T.insurance))}
        ${tile("Cargo lost",pirN(T.cargo_thefts))}${tile("Cargo value lost",au(T.cargo_value))}
        ${tile("Avg. pirates",T.avg_pirates??"–")}${tile("Hidden ambushes",pirN(T.hidden))}</div>
      ${r.ships?.length?`<div class="pir-h"><span>Pirate ships to look out for</span></div><div class="pir-ships">${r.ships.map(x=>`<span><b>${esc(x.name)}</b> ${x.reports}×</span>`).join("")}</div>`:""}
      <div class="pir-h"><span>Sightings per day · last ${days} days</span></div>
      <div class="pir-bars" aria-label="Sightings per day">${pd.map((n,i)=>`<i class="${n?"":"z"}" title="${n} sighting${n===1?"":"s"}, ${pd.length-1-i===0?"today":`${pd.length-1-i} day${pd.length-1-i===1?"":"s"} ago`}" style="height:${n?Math.max(8,Math.round(n/top*100)):4}%"></i>`).join("")}</div>
      <div class="pir-axis"><span>${pd.length} days ago</span><span>Today</span></div>
      ${r.named?.length?`<div class="pir-h"><span>Known pirates seen here</span></div><div class="pir-named">${r.named.map(x=>`<a data-ppirate="${esc(x.name)}" title="${esc(x.name)} in the pirate database"><b>${esc(x.name)}</b> ${x.reports} report${x.reports===1?"":"s"} here</a>`).join("")}</div>`:""}
`;
    reps=`${(r.latest||[]).length?`<div class="pir-reps">${r.latest.map(pirReportLine).join("")}</div>`:`<div class="muted" style="font-size:13px">No reports here ${r.range==="all"?"yet":`in the last ${days} days`}. Seen pirates here? Press Report an encounter.</div>`}`; }
  // ---- the form
  const yn=(k,label)=>`<div class="pir-yn"><span>${label}</span><div class="seg-mini"><button type="button" data-pyn="${k}" data-v="1" class="${f[k]===true?"on yes":""}" aria-pressed="${f[k]===true}">Yes</button><button type="button" data-pyn="${k}" data-v="0" class="${f[k]===false?"on":""}" aria-pressed="${f[k]===false}">No</button></div></div>`;
  const fld=(k,label,attrs="")=>`<label class="pir-f"><span>${label}</span><input class="field" data-pf="${k}" value="${esc(f[k])}" ${attrs}></label>`;
  const signed=r?.ok?r.signed_in:S.piracy?.signed_in;
  const form=!signed?`<div class="note">Sign in to your Quantum account to report pirates.</div><button class="btn small primary" data-pir="signin">Sign in</button>`
    :`<div class="pir-grid">${fld("pirate","Pirate name",`placeholder="If you saw it" maxlength="40" spellcheck="false" autocomplete="off"`)}${fld("pirates","How many pirates",`inputmode="numeric" placeholder="1"`)}
        <div class="pir-f wide"><span id="pir-when-l">When did it happen?</span><div class="pir-when" role="group" aria-labelledby="pir-when-l">
          <input class="field" type="date" data-pf="date" value="${esc(f.date)}" min="${pirDay(new Date(Date.now()-3*86400000))}" max="${pirDay(new Date())}" aria-label="Date">
          <span class="pir-at">at</span>${pirSel("hh","Hour",Array.from({length:12},(_,i)=>[String(i+1),String(i+1)]),f.hh)}<b>:</b>${pirSel("mm","Minute",Array.from({length:60},(_,i)=>[String(i),String(i).padStart(2,"0")]),f.mm)}
          ${pirSel("ap","AM or PM",[["AM","AM"],["PM","PM"]],f.ap)}</div></div>
        <div class="pir-f wide"><span id="pir-reg-l">Which server?${S.live?.travel?.region?` <small class="muted" style="text-transform:none;letter-spacing:0;font-family:var(--text)">(from your Game.log)</small>`:""}</span>
          <div class="seg-mini pir-regs" role="group" aria-labelledby="pir-reg-l">${PIR_REGIONS.map(([k,t])=>`<button type="button" data-preg="${k}" class="${f.region===k?"on":""}" aria-pressed="${f.region===k}">${t}</button>`).join("")}</div></div>
        ${fld("pirate_ship","What were they flying?",`list="pir-ships" placeholder="Their ship" maxlength="60" autocomplete="off"`)}<datalist id="pir-ships"></datalist></div>
      <div class="pir-yns">${yn("hidden","Were they hidden?")}${yn("killed","Did they kill you?")}${yn("destroyed","Did they destroy your ship?")}${yn("toll","Did they demand a toll?")}${yn("cargo","Did they steal or destroy your cargo?")}</div>
      ${f.destroyed||f.toll||f.cargo?`<div class="pir-grid">${f.destroyed?fld("insurance","Insurance claim (aUEC)",`inputmode="numeric" placeholder="0"`):""}
        ${f.cargo?fld("cargo_value","Cargo value (aUEC)",`inputmode="numeric" placeholder="0"`):""}
        ${f.toll?`${fld("toll_amount","Toll asked (aUEC)",`inputmode="numeric" placeholder="0"`)}${yn("paid","Did you pay it?")}<label class="pir-f wide"><span>Their demands</span><input class="field" data-pf="demands" value="${esc(f.demands)}" maxlength="200" placeholder="What they wanted"></label>`:""}</div>`:""}
      <label class="pir-f wide"><span>Additional notes</span><textarea class="field" data-pf="notes" rows="3" maxlength="600" placeholder="Any other information to share">${esc(f.notes)}</textarea></label>
      ${st.err?`<div class="risk-err">${esc(st.err)}</div>`:""}
      <button class="btn primary pir-send" data-pir="send" ${st.busy?"disabled":""}>${st.busy?"Sending…":"Send report"}</button>
      <div class="muted" style="font-size:11.5px">Your name isn't shown with your report. A pirate's name is marked unconfirmed until another player names them too.</div>`;
  const thanks=st.sent!=null?`<div class="pir-ok">${st.sentOk?`<b>Thanks, your report is listed!</b>`:`<span>${esc(st.sent)}</span>`}<button class="btn small" data-pir="again">Report another encounter</button></div>`:"";
  const reports=`<div class="pir-rec pir-side"><div class="pir-h"><span>Latest reports</span>${r?.ok&&st.sent==null&&!st.formOpen?`<button class="btn small pir-new" data-pir="new">Report an encounter</button>`:""}</div>${thanks}${r?.ok?reps:""}</div>`;
  const formCard=st.formOpen?`<div class="pir-form"><div class="pir-h"><span style="color:#ff9b9b">Report an encounter</span><button class="btn small ghost" data-pir="cancel">Cancel</button></div>${form}</div>`:"";
  // the overview, and the latest reports in their own card under it; the form opens beside them while you file one
  P.innerHTML=`<div class="pir-wrap">${head}<div class="pir-cols${st.formOpen?" with-form":""}"><div class="pir-main"><div class="pir-rec">${rec}</div>${reports}</div>${formCard}</div></div>`;
  piracyWire(P); pirShips(); }
function piracyWire(P){
  P.oninput=e=>{ if(e.target.id==="pir-dbq"&&S.stock) return pirDbSearch(S.stock,e.target.value);
    const k=e.target.dataset?.pf; if(k&&S.stock?.form) S.stock.form[k]=e.target.value; };
  // the calendar closes as soon as a day is picked (it has no OK button)
  P.onchange=e=>{ const k=e.target.dataset?.pf; if(k&&S.stock?.form) S.stock.form[k]=e.target.value; if(e.target.type==="date") e.target.blur(); };
  P.onclick=async e=>{ const st=S.stock; if(st?.kind!=="piracy") return;
    const w=e.target.closest("[data-pwd]"); if(w){ const id=+w.dataset.pwd;
      if(!id){ st.wdAsk=null; return piracyRender(); }
      if(!w.dataset.ok){ st.wdAsk=id; return piracyRender(); }
      st.wdAsk=null; let r; try{ r=await api().piracy_withdraw(id); }catch(err){ r={ok:false,error:String(err)}; }
      if(!r.ok) return toast(r.error||"Couldn't withdraw that report.");
      toast("Report withdrawn"); const Ps=await api().piracy_status(false).catch(()=>null); if(Ps?.ok) S.piracy=Ps; renderDetail(); return pirLoad(); }
    const rg=e.target.closest("[data-preg]"); if(rg){ st.form.region=st.form.region===rg.dataset.preg?"":rg.dataset.preg; return piracyRender(); }
    const y=e.target.closest("[data-pyn]"); if(y){ const k=y.dataset.pyn, v=y.dataset.v==="1"; st.form[k]=st.form[k]===v?null:v; return piracyRender(); }
    const x=e.target.closest("[data-ext]"); if(x) return api().open_url(x.dataset.ext);
    const pp=e.target.closest("[data-ppirate]"); if(pp){ st.fromList=!!pp.dataset.fromlist||st.view==="pirates"; return pirDbOpen(pp.dataset.ppirate); }
    const pl=e.target.closest("[data-pplace]"); if(pl){ const n=pl.dataset.pplace; if(!S.locMap[n]) return toast(`${n} isn't on the map`);
      closeStock(); select({kind:"loc",name:n}); if(S.locMap[n].pos) focusLoc(n,true); return togglePiracy(n); }
    const b=e.target.closest("[data-pir]"); if(!b) return; const a=b.dataset.pir;
    if(a==="dblist"){ st.fromList=false; return pirDbOpen(null); }
    if(a==="back"){ st.view=null; st.db=null; return piracyRender(); }
    if(a==="close"){ closeStock(); return renderDetail(); }
    if(a==="rng14"||a==="rngall"){ st.rng=a==="rngall"?"all":"14"; return pirLoad(); }
    if(a==="signin"){ closeStock(); select(null); return openProfileView("accounts"); }
    if(a==="again"||a==="new"){ st.sent=null; st.sentOk=false; st.err=null; st.form=PIR_FORM(); st.formOpen=true; piracyRender(); $("stk-panel")?.querySelector(".pir-form")?.scrollIntoView({block:"nearest",behavior:"smooth"}); return; }
    if(a==="cancel"){ st.formOpen=false; st.err=null; return piracyRender(); }
    if(a==="send") return pirSend(); }; }
async function pirSend(){ const st=S.stock, f=st.form, num=v=>{ const n=parseInt(String(v||"").replace(/[^\d]/g,""),10); return Number.isFinite(n)?n:null; };
  const [Y,M,D]=String(f.date||pirDay(new Date())).split("-").map(Number), when=new Date(Y,(M||1)-1,D||1,(+f.hh%12)+(f.ap==="PM"?12:0),+f.mm||0,0,0);
  const t=Math.min(when.getTime(),Date.now());
  if(f.region){ try{ localStorage.setItem("q-pir-region",f.region); }catch(_){} }
  const d={region:f.region||null,seen_at:Math.round((Number.isFinite(t)?t:Date.now())/1000),pirate:f.pirate.trim()||null,pirate_ship:f.pirate_ship.trim()||null,pirates:num(f.pirates),
    hidden:!!f.hidden,killed:!!f.killed,destroyed:!!f.destroyed,insurance:f.destroyed?num(f.insurance):null,toll:!!f.toll,demands:f.toll?f.demands.trim()||null:null,
    toll_amount:f.toll?num(f.toll_amount):null,paid:f.toll?!!f.paid:false,cargo:!!f.cargo,cargo_value:f.cargo?num(f.cargo_value):null,notes:f.notes.trim()||null};
  if(d.pirate&&!/^[A-Za-z0-9_\-.]{2,40}$/.test(d.pirate)){ st.err="A pirate's name is their Star Citizen handle: letters, digits, - _ ."; return piracyRender(); }
  st.busy=true; st.err=null; piracyRender();
  let r; try{ r=await api().piracy_report(st.place,d); }catch(e){ r={ok:false,error:String(e)}; }
  if(S.stock!==st) return; st.busy=false;
  if(!r.ok){ st.err=r.error||"The report didn't go through."; return piracyRender(); }
  // one report per player per place every 10 minutes (the server's PIRACY_COOLDOWN_MIN): say how long is left
  const left=r.again_at?Math.max(1,Math.ceil((r.again_at*1000-Date.now())/60000)):null;
  st.sent=r.counted?"":`You reported this place less than 10 minutes ago, so this one wasn't added. You can send another ${left?`in ${left} minute${left===1?"":"s"}`:"in a few minutes"}. Sent the first one by mistake? Withdraw it below and send this one now.`;
  st.sentOk=!!r.counted; st.formOpen=false;
  const Ps=await api().piracy_status(false).catch(()=>null); if(Ps?.ok) S.piracy=Ps;
  toast(r.counted?"Piracy report sent":"Already reported here a few minutes ago"); renderDetail(); pirLoad(); }
