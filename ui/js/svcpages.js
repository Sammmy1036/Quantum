// Quantum UI: a place card's service pages. Clicking Landing pad, Hangar, Docking, Freight elevator, Vehicle
// services or Refinery opens the same side window as Clinic, Rent vehicles and Commodities (S.stock, #stk-panel),
// with what that service is and how to use it:
//   Landing pad       the pad sizes (S1 snubs … S6 capitals) with this place's largest marked, and your ship's size
//   Hangar            the hangar sizes and their dimensions, your ship's size and which hangar it needs
//   Docking           what docking is and the steps (most smaller ships are given a hangar instead)
//   Freight elevator  what it does, how to use it and its sizes
//   Vehicle services  repair, refuel, restock and store, how to get them, and the fuel prices here
//   Refinery          how refining works, the methods, and your own refinery orders here with their timers
//   Garage            what a garage is, how to get a ground vehicle out and put it away, and your ground vehicles
//   Loading dock      an outside loading dock on a landing pad: load and unload cargo without a hangar
// The Hangar, Freight elevator and Refinery pages also show the opening text and photo of the Star Citizen Wiki page
// about them (api_catalog.svc_wiki: cached a week). "Your ship" is the one you're in (game telemetry), else your main
// ship in My Fleet (api_catalog.my_ship_size).
// One of several classic scripts sharing one global scope; index.html loads it after refinery.js.
"use strict";

// Which page a service tile opens (none: the tile stays as it is)
function svcTopic(a){ const n=String(a||"").toLowerCase();
  if(/landing pad/.test(n)) return "pad";
  if(/garage/.test(n)) return "garage";
  if(/loading dock/.test(n)) return "loadingdock";
  if(/hangar/.test(n)) return "hangar";
  if(/docking/.test(n)&&!/loading dock/.test(n)) return "dock";
  if(/freight elevator/.test(n)) return "elevator";
  if(/vehicle servic|ship servic|repair|refuel|restock/.test(n)) return "vservice";
  if(/refiner/.test(n)) return "refinery";
  return null; }

const SVP_TITLE={pad:"Landing pads",hangar:"Hangars",dock:"Docking",elevator:"Freight elevator",vservice:"Vehicle services",refinery:"Refinery",garage:"Garage",loadingdock:"Loading dock"};
const SVP_WIKI={hangar:"Hangar",elevator:"Freight elevator",refinery:"Refinery Deck"};
S.svpWiki=S.svpWiki||{};

// ---- sizes. Pads: the size the game shows on the pad (XXS … XL), its ship size and roughly how big it is (metres,
// width × length × height), what fits, and examples. Hangars: the building hangars (Star Citizen Wiki).
const PAD_SIZES=[
  {k:"XXS",name:"Tiny",ship:"S1",dims:"12 × 16 × 6",fits:"Snubs, ground vehicles and very small ships",eg:"P-52 Merlin, 85X, Dragonfly, MPUV, most ground vehicles. Carrack and Galaxy hangars are often XXS."},
  {k:"XS",name:"Extra small",ship:"S2",dims:"24 × 32 × 12",fits:"Small ships",eg:"Most single-seat fighters (Arrow, Gladius, Sabre, Hornet), Prospector, Hull-A, Terrapin, Vulture. Common on stations and carriers."},
  {k:"S",name:"Small",ship:"S3",dims:"48 × 48 × 16",fits:"Medium ships",eg:"Cutlass, Freelancer, Spirit, Vanguard"},
  {k:"M",name:"Medium",ship:"S4",dims:"56 × 88 × 18",fits:"Large ships",eg:"Constellation, Corsair, some Hercules variants"},
  {k:"L",name:"Large",ship:"S5",dims:"72 × 128 × 36",fits:"Large ships",eg:"Caterpillar, Starfarer, Carrack, Hammerhead, Reclaimer"},
  {k:"XL",name:"Extra large",ship:"S6",dims:"160 × 272 × 64",fits:"Capital ships",eg:"Idris, Polaris, 890 Jump and other very large ships"}];
const HANGAR_SIZES=[
  {k:"Small",ship:["S1","S2"],dims:"46 × 46 × 26",elev:"1 small"},
  {k:"Medium",ship:["S3","S4"],dims:"86 × 54 × 35",elev:"2 medium"},
  {k:"Large",ship:["S5"],dims:"158 × 86 × 58",elev:"2 large"},
  {k:"Extra large",ship:["S6"],dims:"302 × 183 × 100",elev:"2 extra large"}];
const ELEV_SIZES=[["Small","6 × 5 × 4","120"],["Medium","8 × 7 × 4","224"],["Large","16 × 14 × 4","896"],["Extra large","20 × 14 × 4","1,120"]];
const REFINE_METHODS_INFO=[["Cormack Method","High","Moderate","Low"],["Dinyx Solventation","Very low","Low","High"],["Electrostarolysis","Moderate","Moderate","Moderate"],
  ["Ferron Exchange","Low","Moderate","High"],["Gaskin Process","High","High","Moderate"],["Kazen Winnowing","Moderate","Low","Low"],
  ["Pyrometric Chromalysis","Low","High","High"],["Thermonatic Deposition","Low","Low","Moderate"],["XCR Reaction","High","High","Low"]];

// A pad or ship size as a step (0 = XXS … 5 = XL), from the many ways it's written (XS, Small, S3, 3, "Extra Large"…)
function padRank(v){ const s=String(v??"").trim().toLowerCase().replace(/[\s_-]+/g," "); if(!s) return null;
  const m=s.match(/^s?(\d)$/); if(m){ const n=+m[1]; return n>=1&&n<=6?n-1:null; }
  return {xxs:0,tiny:0,snub:0,xs:1,"extra small":1,xsmall:1,s:2,small:2,m:3,medium:3,l:4,large:4,xl:5,"extra large":5,capital:5}[s]??null; }
// your ship's size step: its size class (S1–S6) first, its pad type second
function shipRank(sh){ if(!sh) return null; const c=padRank(sh.size_class); return c!=null?c:padRank(sh.pad); }
const fmtM=v=>v?`${Math.round(v*10)/10} m`:"?";

async function toggleSvcPage(place,topic){ if(S.stock?.kind==="svcpage"&&S.stock.place===place&&S.stock.topic===topic){ closeStock(); return renderDetail(); }
  S.stock={kind:"svcpage",place,topic,ship:undefined}; renderDetail(); svcPageRender();
  const st=S.stock, page=SVP_WIKI[topic];
  const jobs=[];
  if(page&&!S.svpWiki[page]) jobs.push(api().svc_wiki(page).then(r=>{ if(r?.ok) S.svpWiki[page]=r; }).catch(()=>{}));
  if(topic==="pad"||topic==="hangar") jobs.push(api().my_ship_size().then(r=>{ st.ship=r?.ok?r:null; }).catch(()=>{ st.ship=null; }));
  if(topic==="refinery"&&typeof rfLoad==="function") jobs.push(rfLoad().catch(()=>{}));
  if(topic==="garage") jobs.push(svpGroundFleet().then(L=>{ st.ground=L; }).catch(()=>{ st.ground=[]; }));
  if(topic==="loadingdock") jobs.push(api().my_ship_size().then(r=>{ st.ship=r?.ok?r:null; }).catch(()=>{ st.ship=null; }));
  if(topic==="vservice"&&!(place in S.svcCache)) jobs.push(Promise.resolve());
  await Promise.all(jobs); if(S.stock===st) svcPageRender(); }

// The Star Citizen Wiki's own words and photo for the page, when it has them
function svpWikiHtml(topic){ const page=SVP_WIKI[topic]; if(!page) return ""; const w=S.svpWiki[page];
  if(!w) return qLoader("Loading from the Star Citizen Wiki…");
  const text=String(w.text||"").split(/\n+/).filter(Boolean).slice(0,2).map(p=>`<p>${esc(p)}</p>`).join("");
  if(!text&&!w.image) return "";
  return `<div class="hosp-hero${w.image?"":" noimg"}">${w.image?`<div class="hosp-ph"><img src="${esc(w.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.remove()"></div>`:""}
    <div class="hosp-bd">${text}${w.page?`<div class="credit">From the <a data-ext="${esc(w.page)}">Star Citizen Wiki</a> (CC BY-SA 4.0)</div>`:""}</div></div>`; }

// Your ship: its picture, size and dimensions, and whether it fits here
function svpShipHtml(st,need){ const sh=st.ship;
  if(sh===undefined) return qLoader("Looking up your ship…");
  if(!sh||sh.none) return `<div class="svp-ship none"><div class="svp-ship-bd"><b>Your ship</b><span class="muted">${sh?.flying?`Quantum couldn't match the ship you're in (${esc(sh.flying)}) to a known ship.`:"Get in a ship with game telemetry on, or set a main ship in My Fleet, to see if it fits."}</span></div></div>`;
  const r=shipRank(sh), pz=r!=null?PAD_SIZES[r]:null;
  return `<div class="svp-ship">${sh.photo?`<div class="svp-ship-ph"><img src="${esc(sh.photo)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.remove()"></div>`:""}
    <div class="svp-ship-bd"><span class="svp-tag">${sh.source==="flying"?"The ship you're in":"Your main ship (My Fleet)"}</span><b>${esc(sh.name||"")}</b>
      <span class="muted">${esc([sh.maker,sh.size_class?`size ${String(sh.size_class).match(/^\d$/)?"S"+sh.size_class:sh.size_class}`:"",sh.pad?`needs a ${String(sh.pad).toUpperCase()} pad`:""].filter(Boolean).join(" · "))}</span>
      ${sh.length||sh.beam||sh.height?`<span class="svp-dims">${fmtM(sh.length)} long · ${fmtM(sh.beam)} wide · ${fmtM(sh.height)} high</span>`:""}
      ${need?need(r,pz):""}</div></div>`; }

function svcPageRender(){ const P=$("stk-panel"), st=S.stock; if(!P||st?.kind!=="svcpage") return;
  P.classList.add("show"); const L=S.locMap[st.place], t=st.topic;
  const head=`<div class="stk-top"><div><h2>${esc(SVP_TITLE[t]||"Service")}</h2><div class="sub">${esc(st.place)}${L?esc(locWhere(L)):""}</div></div>
    <button class="btn small ghost close" data-stkclose="1" aria-label="Close">✕ Close</button></div>`;
  const body={pad:svpPad,hangar:svpHangar,dock:svpDock,elevator:svpElevator,vservice:svpVService,refinery:svpRefinery,garage:svpGarage,loadingdock:svpLoadingDock}[t];
  P.innerHTML=head+(body?body(st,L):"");
  svpWire(P); }

function svpWire(P){
  P.onclick=e=>{ const x=e.target.closest("[data-ext]"); if(x) return api().open_url(x.dataset.ext);
    const a=e.target.closest("[data-svpa]"); if(!a) return; const k=a.dataset.svpa, st=S.stock;
    if(k==="rfnew"&&typeof rfOpenForm==="function") return rfOpenForm(null,{location:st.place});
    if(k==="rfopen") return document.querySelector('.tab[data-tab="refinery"]')?.click();
    if(k==="fleet") return document.querySelector('.tab[data-tab="fleet"]')?.click();
    if(k==="indrefine"&&typeof indOpen==="function") return indOpen("refinery",{calc:true,place:st.place});
    if(k==="route"){ api().add_stops([st.place],true).then(r=>{ if(typeof poll==="function") poll(); toast(r?.added?.length?`Added ${st.place} to your route`:`${st.place} is already your last stop`); }); } };
  P.querySelector("[data-stkclose]")?.addEventListener("click",()=>{ closeStock(); renderDetail(); }); }

const svpSteps=(title,steps)=>`<div class="stk-th"><b>${title}</b></div><ol class="svp-steps">${steps.map(s=>`<li>${s}</li>`).join("")}</ol>`;
const svpNote=t=>`<div class="svp-note">${t}</div>`;

// ---- Landing pad
function svpPad(st){ const here=padRank(padSize(st.place)), herePz=here!=null?PAD_SIZES[here]:null;
  const intro=`<p class="svp-lead">Landing pads are open-air spots to set your ship down. Ask the place's traffic control (ATC) for one as you approach. Your pad is then marked on your HUD. A pad only takes ships up to its size.${herePz?` The largest pad here is <b>${herePz.k} (${herePz.name})</b>.`:""}</p>`;
  const ship=svpShipHtml(st,(r,pz)=>r==null?"":here==null?`<span class="svp-fit">Needs a <b>${pz.k}</b> pad or bigger.</span>`
    :r<=here?`<span class="svp-fit ok">✓ Fits the pads here (needs ${pz.k}, the largest here is ${herePz.k}).</span>`
    :`<span class="svp-fit no">✕ Too big for the pads here. It needs ${pz.k}, and the largest here is ${herePz.k}.</span>`);
  const mine=shipRank(st.ship&&!st.ship.none?st.ship:null);
  const rows=PAD_SIZES.map((p,i)=>`<tr class="${i===here?"here":""}${i===mine?" mine":""}"><td><b>${p.k}</b><small>${p.name}</small></td><td>${p.ship}</td><td>${p.dims} m</td>
      <td>${esc(p.fits)}<small>${esc(p.eg)}</small>${i===here||i===mine?`<span class="svp-flags">${i===here?`<span class="svp-flag here">Largest here</span>`:""}${i===mine?`<span class="svp-flag mine">Your ship</span>`:""}</span>`:""}</td></tr>`).join("");
  return intro+ship+`<div class="stk-th"><b>Pad sizes</b><span>width × length × height, roughly</span></div>
    <div class="svp-tw"><table class="svp-table"><thead><tr><th>Pad</th><th>Ship size</th><th>Room</th><th>What fits</th></tr></thead><tbody>${rows}</tbody></table></div>
    ${svpNote("The sizes are a guide. A ship needs a pad of its size or larger. If you're refused a pad, try a hangar, or a place with bigger pads.")}`; }

// ---- Hangar
function svpHangar(st){ const mine=shipRank(st.ship&&!st.ship.none?st.ship:null), sizeS=mine!=null?"S"+(mine+1):null;
  const hIdx=sizeS?HANGAR_SIZES.findIndex(h=>h.ship.includes(sizeS)||(sizeS==="S1"&&h.k==="Small")):-1;
  const ship=svpShipHtml(st,()=>hIdx<0?"":`<span class="svp-fit ok">Needs a <b>${HANGAR_SIZES[hIdx].k}</b> hangar (${HANGAR_SIZES[hIdx].dims} m)${HANGAR_SIZES[hIdx].k==="Small"?"":" or bigger"}.</span>`);
  const rows=HANGAR_SIZES.map((h,i)=>`<tr class="${i===hIdx?"mine":""}"><td><b>${h.k}</b></td><td>${h.ship.join(", ")}</td><td>${h.dims} m</td><td>${h.elev}${i===hIdx?`<span class="svp-flags"><span class="svp-flag mine">Your ship</span></span>`:""}</td></tr>`).join("");
  return svpWikiHtml("hangar")+ship
    +`<div class="stk-th"><b>Hangar sizes</b><span>Star Citizen Wiki</span></div>
    <div class="svp-tw"><table class="svp-table"><thead><tr><th>Hangar</th><th>Ship sizes</th><th>Size</th><th>Freight elevators</th></tr></thead><tbody>${rows}</tbody></table></div>`
    +svpSteps("Getting a hangar",["Ask the place's traffic control (ATC) for landing as you approach.","You're given a hangar that fits your ship: it's marked on your HUD, and its doors open as you arrive.",
      "Your personal hangar (at the home location you chose) is your own and can be decorated. Ships too big for it are given a public hangar instead.",
      "When you leave, ask ATC again to open the doors."])
    +svpNote("The sizes are from the Star Citizen Wiki; ships carried in other ships' hangars (an Idris's, a Carrack's) have their own sizes."); }

// ---- Docking
function svpDock(){ return `<p class="svp-lead">Docking clamps your ship to a docking port on the outside of a station, instead of landing inside it. It's for ships too big for the station's hangars: most smaller, non-capital ships are given a <b>hangar</b> instead when they ask for landing.</p>`
  +svpSteps("How to dock",["As you approach the station, hail its traffic control (ATC) from your ship's comms or with your keybind, and ask to dock. You're given a docking port, marked on your HUD.",
    "Fly to the marked port and line up with it.",
    "Your HUD shows the docking guide: match your ship's position and angle until its indicators turn green and the axis values read zero (or close to it).",
    "Press or hold <b>N</b> to dock (<b>Alt + N</b> with some setups, or with auto-dock) and your ship is clamped in.",
    "To leave, undock with the same key and fly clear before you boost away."])
  +svpNote("Keybinds can differ with your setup: check Docking in the game's keybinding options if N doesn't work."); }

// ---- Freight elevator
function svpElevator(){ const rows=ELEV_SIZES.map(([k,d,scu])=>`<tr><td><b>${k}</b></td><td>${d}</td><td>${scu} SCU</td></tr>`).join("");
  return svpWikiHtml("elevator")
    +svpSteps("How to use it",["Bring cargo to the elevator's cargo grid and set it down, by hand or with a tractor beam: it snaps into place.",
      "Use the console next to it (the freight manager) to send what's on the grid to your local inventory here.",
      "To take cargo out, pick items from your local inventory on the same console: they come up on the elevator, ready to load onto your ship."])
    +`<div class="stk-th"><b>Elevator sizes</b><span>Star Citizen Wiki</span></div>
    <div class="svp-tw"><table class="svp-table"><thead><tr><th>Size</th><th>Cargo grid</th><th>Holds</th></tr></thead><tbody>${rows}</tbody></table></div>`
    +svpNote("Freight elevators are in hangars, in the wings of distribution centres, around the cargo decks of stations that have one, and at some outposts. Your local inventory stays at this place: it's not shared with other places."); }

// ---- Vehicle services
function svpVService(st){ const r=S.svcCache[st.place];
  return `<p class="svp-lead">Vehicle services let you repair hull damage, refuel hydrogen and quantum fuel, restock ammunition and missiles, and store or swap ships. They're at landing pads, stations, outposts and some large and capital ships.</p>`
  +svpSteps("How to use them",["Land on a pad or in a hangar here.","Stay in the pilot's seat and open your mobiGlas (<b>F1</b>), then the vehicle services option.",
    "Choose what you need: <b>Repair</b>, <b>Refuel</b> (hydrogen for your thrusters, quantum fuel for quantum travel) or <b>Restock</b> (ammunition and missiles).",
    "Confirm: the work takes a short while and the cost comes out of your aUEC."])
  +`<div class="stk-th"><b>Fuel prices here</b><span>UEX</span></div>`
  +(r?.fuel&&typeof fuelHtml==="function"?fuelHtml(r.fuel):`<div class="muted" style="font-size:13px;padding:2px">No fuel prices are reported for ${esc(st.place)} yet.</div>`)
  +svpNote(`Based on the RSI Knowledge Base's <a data-ext="https://support.robertsspaceindustries.com/hc/en-us/articles/360007981814-Vehicle-Maintenance-Services">Vehicle Maintenance Services</a>. Menus can change between game updates.`); }

// ---- Refinery: the wiki's page, how it works, the methods, and your orders here
function svpRefinery(st){ const all=(S.rf?.orders||[]).filter(o=>!o.deleted), sq=x=>String(x||"").toLowerCase().replace(/[^a-z0-9]/g,"");
  const here=all.filter(o=>sq(o.location)===sq(st.place)||sq(st.place).includes(sq(o.location))||sq(o.location).includes(sq(st.place)));
  const active=here.filter(o=>o.status!=="collected"), done=here.filter(o=>o.status==="collected").slice(0,3);
  const elsewhere=all.filter(o=>o.status!=="collected"&&!here.includes(o)).length;
  const row=o=>{ const left=typeof rfLeft==="function"?rfLeft(o):null, ready=typeof rfReady==="function"&&rfReady(o);
    const pct=typeof rfPct==="function"?rfPct(o):0;
    return `<div class="svp-order${ready?" ready":""}"><div class="svp-ord-top"><b>${esc((o.ores||[]).map(r=>r.name).join(", ")||"Ore")}</b>
        <span class="svp-ord-st">${o.status==="collected"?"Collected":ready?"Ready to collect":left!=null?`Ready in <span data-rfleft="${esc(o.id)}">${rfDur(left)}</span>`:"Processing"}</span></div>
      <div class="muted" style="font-size:12px">${esc([o.method,(o.ores||[]).map(r=>typeof rfOreLine==="function"?rfOreLine(r):r.name).join(" · ")].filter(Boolean).join(" · "))}</div>
      ${o.status!=="collected"&&o.ready_at?`<div class="svp-bar"><i style="width:${pct}%"></i></div>`:""}</div>`; };
  const mine=`<div class="stk-th"><b>Your refinery orders here</b><span>${active.length} in progress</span></div>`
    +(S.rf?.orders==null?qLoader("Loading your orders…")
      :active.length||done.length?active.map(row).join("")+done.map(row).join("")
      :`<div class="muted" style="font-size:13px;padding:2px 2px 6px">You have no orders at ${esc(st.place)}.${elsewhere?` You have ${elsewhere} in progress elsewhere.`:""}</div>`)
    +`<div class="row" style="gap:6px;margin:8px 0 4px"><button class="btn small primary" data-svpa="rfnew">+ New order here</button><button class="btn small ghost" data-svpa="rfopen">Open Refinery</button><button class="btn small ghost" data-svpa="indrefine" title="Industry › Refinery: is it worth refining here, or selling the ore as it is?">Refine or sell?</button></div>`;
  const meth=REFINE_METHODS_INFO.map(([n,sp,c,y])=>`<tr><td><b>${n}</b></td><td>${sp}</td><td>${c}</td><td>${y}</td></tr>`).join("");
  return svpWikiHtml("refinery")+mine
    +svpSteps("How refining works",["Land with the ore you mined, and go to a refining terminal on the refinery deck.","Pick the ship holding your ore, the ores to refine and a refining method.",
      "Ask for a quote: it shows the yield, cost and time. Confirm to start the work order.","Log it here (+ New order here) and Quantum counts it down and tells you when it's ready.",
      "When it's done, load the refined material into your ship and sell it at a trade terminal."])
    +`<div class="stk-th"><b>Refining methods</b><span>Star Citizen Wiki</span></div>
    <div class="svp-tw"><table class="svp-table"><thead><tr><th>Method</th><th>Speed</th><th>Cost</th><th>Yield</th></tr></thead><tbody>${meth}</tbody></table></div>`
    +svpNote("Faster methods cost more or give back less; the methods that give back the most are slow. Each refinery may specialise in some minerals."); }

// ---- Garage: the ground-vehicle bays at planet-side spaceports and cities, and at some outposts
// Your ground vehicles: My Fleet's ships that UEX lists as ground vehicles (Cyclone, Ursa, ROC, Nox, Mule…)
async function svpGroundFleet(){ let r; try{ r=await api().fleet_list(); }catch(_){ r=null; } if(!r?.ok) return [];
  const veh=S.veh||[], byId=Object.fromEntries(veh.map(v=>[String(v.id),v]));
  const GROUND=/\b(cyclone|ursa|nova|ballista|centurion|spartan|storm|mule|roc|nox|dragonfly|hoverquad|ptv|greycat|stv|lynx|mtc|ranger|pulse|x1|csv|tumbril|g12|atls|geo)\b/i;
  return (r.ships||[]).filter(f=>{ const v=byId[String(f.vehicle_id)]; return v?!!v.ground:GROUND.test(`${f.full||""} ${f.name||""}`); }); }
function svpGarage(st){ const L=S.locMap[st.place], g=st.ground;
  const lead=`<p class="svp-lead">A garage is a ground-level bay for <b>ground vehicles</b> like rovers, bikes, buggies, tanks and the ROC. You'll find them at most planet-side spaceports and cities, and at some ground outposts. Space stations don't have them, since nothing there can drive.${L?.type==="outpost"?" This outpost has one, so you can take a ground vehicle out here.":""}</p>`;
  const mine=g===undefined?qLoader("Looking for your ground vehicles…")
    :g.length?`<div class="svp-grid">${g.map(f=>`<div class="svp-veh">${f.photo?`<img src="${esc(f.photo)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`:""}<div><b>${esc(f.full||f.name)}</b><span class="muted">${esc(f.maker||"")}</span></div></div>`).join("")}</div>`
    :`<div class="muted" style="font-size:13px;padding:2px 2px 6px">No ground vehicles in My Fleet. Add the ones you own there and they'll show here.</div>`;
  return lead
    +svpSteps("Getting a ground vehicle out",["Go to the garage area. Follow the signs for vehicle retrieval or the garage from the spaceport's concourse or the outpost's terminal.",
      "Use the fleet terminal (ASOP) there and pick the ground vehicle you want. Only vehicles stored at this location, or ones you have delivered here, can be retrieved.",
      "It's brought up in a garage bay, which is marked for you. Get in and drive out."])
    +svpSteps("Putting it away",["Drive back into a garage bay here and get out. A vehicle parked in the bay is stored at this location for next time.",
      "Left out in the open somewhere else, it may be lost or need an insurance claim to get back, so bring it home before you log off."])
    +`<div class="stk-th"><b>Your ground vehicles</b><span>My Fleet</span></div>`+mine
    +`<div class="row" style="gap:6px;margin:8px 0 4px"><button class="btn small ghost" data-svpa="fleet">Open My Fleet</button></div>`
    +svpNote("Ground vehicles that ride in a ship (a ROC in a MOLE, a Cyclone in a Constellation) can also be driven straight out of that ship, without a garage. Menus and terminals can change between game updates."); }

// ---- Loading dock: an outside cargo dock on a landing pad. No hangar needed: land on a free pad that has one,
// and the cargo goes on or off your ship right there
function svpLoadingDock(st){ const sh=st.ship, cap=sh&&!sh.none?(S.veh||[]).find(v=>v.id===sh.id)?.scu:null;
  return `<p class="svp-lead">${esc(st.place)} has an <b>external loading dock</b>. These are landing pads outside, each with its own cargo loading point. You don't need an assigned hangar. If you can get an open landing pad with a loading dock, you can pick up or drop off a cargo haul right there, outside, and be on your way. It's one of the quickest ways to turn a cargo run around.</p>`
    +svpSteps("Loading and unloading at the dock",["As you approach, ask traffic control (ATC) for landing. Pads with a loading dock are first come, first served. If none is free, wait for one to open or use the hangar instead.",
      "Land on the pad you're given, with your ship's cargo grid facing the dock.",
      "Use the loading dock's terminal (or the freight console beside it) to send cargo from your local inventory here onto your ship, or to unload your ship's cargo into it.",
      "Picking up a hauling contract's cargo? Take it from the dock's terminal the same way, then fly off. The pad is free for the next ship."])
    +(sh&&!sh.none||sh===undefined?svpShipHtml(st,()=>cap?`<span class="svp-fit ok">${cap} SCU cargo grid to fill</span>`:""):"")
    +`<div class="row" style="gap:6px;margin:8px 0 4px">${S.locMap[st.place]?`<button class="btn small primary" data-svpa="route">Add ${esc(st.place)} to my route</button>`:""}</div>`
    +svpNote("A loading dock pad still has a size, so your ship needs a pad big enough for it (see Landing pads). Cargo left on the dock goes to your local inventory at this place, not anywhere else."); }

// The refinery page's countdowns tick while it's open
setInterval(()=>{ const st=S.stock; if(st?.kind!=="svcpage"||st.topic!=="refinery"||typeof rfLeft!=="function") return;
  for(const el of document.querySelectorAll("[data-rfleft]")){ const o=(S.rf?.orders||[]).find(x=>x.id===el.dataset.rfleft); if(!o) continue;
    const left=rfLeft(o); if(left<=0){ svcPageRender(); return; } el.textContent=rfDur(left); } },1000);
