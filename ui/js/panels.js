// Quantum UI: Systems and layers, the detail card, the HUD (guidance and next stop) and the sidebar.
// One of several classic scripts sharing one global scope; index.html loads them in order.
"use strict";
// =================================================================== systems & layers
// Places in the shown system that aren't on the map yet (no position): gateways first, one click to their card.
function renderOffmap(){ const L=S.locs.filter(x=>x.system===S.system&&!x.pos).sort((a,b)=>(b.type==="jump")-(a.type==="jump")||a.name.localeCompare(b.name));
  const el=$("offmap"); el.classList.toggle("show",L.length>0);
  el.innerHTML=L.length?`<div class="t">Not on the map yet (${L.length})</div>${L.slice(0,8).map(x=>`<a class="${x.type==="jump"?"gw":""}" data-om="${esc(x.name)}">${x.type==="jump"?"◎ ":""}${esc(x.name)}${x.to?` <span class="muted">→ ${esc(x.to)}</span>`:""}</a>`).join("")}${L.length>8?`<div class="muted">+${L.length-8} more in search</div>`:""}`:""; }
$("offmap").onclick=e=>{ const a=e.target.closest("[data-om]"); if(a) select({kind:"loc",name:a.dataset.om}); };
function setSystem(sys,fit=true){ if(!S.systems.includes(sys)) return; const changed=sys!==S.system; S.system=sys; renderSysSeg(); renderOffmap(); if(changed&&S.preview) setTimeout(journeyChip);
  if(changed){ setLock(null); S.anim=null; buildSystem(); setSky(sys);
    // Start the new system from well outside it, then glide in. The view's centre jumps to the new star, and
    // keeping the old zoom (a few metres over a moon) put the camera inside the star: a white flash.
    S.focus={kind:"system"}; S.cam.target=systemCenter(); S.cam.dist=Math.max(S.cam.dist,systemExtent()*3.5); }
  if(fit){ S.cam.target=systemCenter(); fitSystem(); } renderResults(); renderWaypoints(true); }
function renderSysSeg(){ const here=S.live?.game_off?null:(S.live?.player?.system||S.live?.where?.system);
  $("sysSeg").innerHTML=S.systems.map(s=>{ const w=wikiSystem(s); const tip=w?`${w.affiliation} · ${w.star_type||""}`:"";
    return `<button data-s="${s}" aria-pressed="${s===S.system}" title="${esc(tip)}">${s}</button>`; }).join("");  const tb=$("tb-sys"); if(tb) tb.innerHTML=S.systems.map(s=>`<button data-s="${s}" aria-pressed="${s===S.system}">${s.toUpperCase()}</button>`).join(""); }
$("sysSeg").onclick=e=>{ const b=e.target.closest("button"); if(b){ S.autoSystem=false; setSystem(b.dataset.s); } };
$("tb-sys").onclick=e=>{ const b=e.target.closest("button"); if(b){ S.autoSystem=false; setSystem(b.dataset.s); } };   // the same, in the title bar
function buildLayers(){
  const el=$("layer-list"); el.innerHTML="";
  const mk=(lbl,checked,cls,on)=>{ const l=document.createElement("label"); l.innerHTML=`<input type="checkbox" ${checked?"checked":""}><span class="ty ${cls}"></span>${esc(lbl)}`;
    l.querySelector("input").onchange=e=>on(e.target.checked); el.appendChild(l); };
  mk("Contract objectives",S.show.missions,"mission",v=>S.show.missions=v);
  mk("My waypoints (pinned)",S.show.waypoints,"wp",v=>S.show.waypoints=v);
  if(S.dsp?.st?.mine?.desks?.length) mk("My services",dspAt()!=="off","",v=>v?dspShowAgain():dspSetAt("off"));      // the on duty switches (dispatchdesk.js)
  for(const [k,v] of Object.entries(TYPES)){ mk(v.label,S.layers[k],k,val=>S.layers[k]=val);
    if(k==="station") mk("Wikelo emporiums",S.layers.wikelo!==false,"wikelo",val=>S.layers.wikelo=val); }
  el.appendChild(document.createElement("hr"));
  // Names only: the planets, moons, stations and places themselves stay on the map
  const sub=document.createElement("div"); sub.className="muted"; sub.style.cssText="font-size:11px;margin:2px 0 4px"; sub.textContent="Names & icons (the objects themselves stay)"; el.appendChild(sub);
  // Each change redraws the list (left open) so "All names & icons" and the single switches always agree
  const keep=()=>{ try{ localStorage.setItem("q-labels",JSON.stringify(S.labels)); }catch{} mapBusy(); buildLayers(); el.hidden=false; $("layers-caret").textContent="▾"; };
  const lab=(k,v)=>{ S.labels[k]=v; keep(); };
  const ALL=["bodies","places","icons","waypoints"];
  // All at once: a clean map, the 3D cities, stations, planets and moons with nothing drawn over them
  mk("All names & icons",ALL.some(k=>S.labels[k]!==false),"",v=>{ for(const k of ALL) S.labels[k]=v; keep(); });
  mk("Planet & moon names",S.labels.bodies,"",v=>lab("bodies",v));
  mk("Station & place names",S.labels.places,"",v=>lab("places",v));
  mk("Icons (planets, moons, stations, places)",S.labels.icons,"",v=>lab("icons",v));
  mk("Waypoint names",S.labels.waypoints,"",v=>lab("waypoints",v));
  el.appendChild(document.createElement("hr"));
  mk("Orbits",S.show.orbits,"",v=>S.show.orbits=v); mk("Lat/lon grid",S.show.grid,"",v=>{ S.show.grid=v; try{ localStorage.setItem("q-grid",v?"1":"0"); }catch{} });
  mk("Distance rings",S.show.rings,"",v=>{ S.show.rings=v; try{ localStorage.setItem("q-rings",v?"1":"0"); }catch{} });
  mk("Galaxy background",S.show.sky,"",v=>{ S.show.sky=v; try{ localStorage.setItem("q-sky",v?"1":"0"); }catch{} scene.background=v?sky.texture:null; });
  $("layers-hdr").onclick=()=>{ if(el.hidden) buildLayers(); el.hidden=!el.hidden; $("layers-caret").textContent=el.hidden?"▸":"▾"; };
  el.hidden=true; $("layers-caret").textContent="▸";
}

// =================================================================== detail card
function select(sel){ S.selected=sel; renderDetail(); highlightResult(); }
// ---- location services (Star Citizen Wiki API)
const SVC_ICONS={
  pad:'<path d="M12 3l3 7h-6z"/><path d="M9 10l-4 4h14l-4-4"/><path d="M4 20h16"/>',
  hangar:'<path d="M3 20V10l9-6 9 6v10"/><path d="M7 20v-7h10v7"/><path d="M7 16h10"/>',
  wrench:'<path d="M14.5 5.5a4 4 0 0 0-5 5L4 16l4 4 5.5-5.5a4 4 0 0 0 5-5l-2.5 2.5-2.5-.5-.5-2.5z"/>',
  dock:'<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  cargo:'<path d="M4 9h7v11H4zM13 13h7v7h-7z"/><path d="M16.5 3v7M14 5.5l2.5-2.5 2.5 2.5"/>',
  refine:'<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3"/><path d="M7.5 15h9"/>',
  med:'<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>',
  shop:'<path d="M5 8h14l-1 12H6z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  food:'<path d="M7 3v8M5 3v4a2 2 0 0 0 4 0V3M7 11v10"/><path d="M16 3c-2 2-2 6 0 8v10"/>',
  ship:'<path d="M12 1 14.7 4 14.7 4.6 16.1 4.8 15.9 5.4 14.6 5.6 14.5 6.2 14.7 10.4 15 11.2 17.9 14.2 20.6 13.4 20.8 12.7 21.3 12.7 21.3 16.8 20.8 16.8 20.6 15.6 17.9 19.6 17.9 20.3 15.1 22.8 14.1 22.8 13.9 20.1 12.6 20.1 12.5 21.3 11.5 21.3 11.4 20.1 10.1 20.1 9.9 22.8 8.9 22.8 6.1 20.3 6.1 19.6 3.4 15.6 3.2 16.8 2.7 16.8 2.7 12.7 3.2 12.7 3.4 13.4 6.1 14.2 9 11.2 9.3 10.4 9.5 6.2 9.4 5.6 8.1 5.4 7.9 4.8 9.3 4.6 9.3 4z"/>',                // the rail's Ships icon
  dot:'<circle cx="12" cy="12" r="4"/>',
  component:'<rect x="6" y="6" width="12" height="12" rx="1.5"/><rect x="9.5" y="9.5" width="5" height="5"/><path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3"/>'};
// solid game-style icons (the Star Citizen UI's own glyphs), drawn filled on their own grid
const SVC_SOLID={
  pistol:['0 0 50 50','M50 9.5v-.9l-1.7-1.1h-2.2c0 .2-.2.4-.4.4h-2.5c-.2 0-.4-.2-.4-.4H31.1l.1.5h-8.5l-.6-.5H4.5L1.7 9.1c-.3.2-.5.4-.7.7l-.7 1.5V14l.7.8v1.1l5 2.3s1.2 2.5-.8 6-3.4 4.6-5 12.5c0 0-.8 3 1 3.7 0 0-.1.5.3.8l-.3.9s0 .3 1.5.4 7.8 0 7.8 0 2.7-.1 2.7-2.1l.5-2.2s-.7-.5-.2-2.5c.5-2 1.4-4.8 1.4-4.8s.2-1.2 1.3-1.7.4-1.1.4-1.1-.4-1.5.6-3.6l.4-.8s2.1-1.5 4.2.1h6.6l4.4-4.8 2.3-.7h11.4l.3-.4h.2l.5-.5h.7s.8-.1.8-1.1l-.1-2.3h.2l.5-1.3-.2-.2V12l-.2-.3s.5-.6.5-1.4l.3-.8zm-22.3 6.4 2.5 2.1-.2 2.4-1.8 2.1h-3.6l.1-.4-.1-.4s-2.5-1.1-1.9-5.8h5z'],
  utility:['0 0 50 50','M24.8 16.2c-1.2.4-2.3 1-3.2 1.9-.8.8-1.4 1.7-1.8 2.7s-.5 2-.5 3.1c.1 1.2-.3 2.3-1.1 3.1L1 44.3c-.6.6-1 1.4-1 2.4 0 .9.3 1.7 1 2.3.6.6 1.4 1 2.4 1 .9 0 1.7-.3 2.3-1l16.6-16.6c1.2-1.2 2.3-1.6 3.4-1.5 1.2.2 2.4.1 3.5-.2 1.2-.4 2.2-1 3.1-1.9 1-1 1.6-2.1 2-3.5.3-1.3.3-2.6 0-3.9 0-.2-.1-.3-.2-.3-.1-.1-.3 0-.5.1L30.8 24c-.5.5-1.1.7-1.8.7s-1.3-.2-1.8-.7L26 23c-.5-.5-.7-1.1-.7-1.8s.2-1.3.7-1.8l2.7-2.7c.4-.4.3-.6-.3-.7-1.3-.2-2.5-.2-3.6.2m-4.5 12.3c.2-.2.5-.3.8-.3s.6.1.8.3c.2.2.3.5.3.8s-.1.6-.3.8L4.7 47.2c-.2.2-.5.3-.8.3s-.6-.1-.8-.3-.3-.5-.3-.8.1-.6.3-.8l17.2-17.1M45.4 9.2c0-.2-.1-.4-.2-.6l-3.8-3.8c-.1-.1-.3-.2-.5-.2s-.4.1-.6.2l-3 3c-2.1-1.4-4.4-2.3-6.9-2.8V.8c0-.2-.1-.4-.2-.5-.2-.2-.3-.2-.6-.2h-5.4c-.2 0-.4.1-.5.2-.2.1-.2.3-.2.5v4.3c-2.5.6-4.7 1.5-6.8 2.9l-3.1-3.1c-.1-.1-.3-.2-.5-.2s-.4.1-.6.2L8.7 8.7c-.1.1-.2.3-.2.5s.1.4.2.6l3.1 3.1C10.4 15 9.5 17.2 9 19.6H4.6c-.2 0-.4.1-.5.2-.1.2-.2.4-.2.6v5.4c0 .2.1.4.2.6.1.1.3.2.5.2h4.5c.3 1.5.8 3 1.4 4.3l3.9-3.9c-.7-2.3-.8-4.6-.2-7s1.7-4.5 3.5-6.2c2.6-2.6 5.7-3.8 9.3-3.8s6.7 1.3 9.3 3.8c2.6 2.6 3.9 5.7 3.9 9.3s-1.3 6.7-3.9 9.3c-1.8 1.8-3.9 2.9-6.3 3.5s-4.7.5-7-.3l-3.9 3.9c1.4.7 2.9 1.2 4.4 1.5v4.4c0 .2.1.4.2.6.2.1.3.2.5.2h5.4c.2 0 .4-.1.6-.2.1-.2.2-.3.2-.6V41c2.5-.5 4.8-1.4 6.8-2.8l3.1 3c.2.2.3.2.6.2s.4-.1.5-.2l3.8-3.8c.2-.2.2-.3.2-.6s-.1-.4-.2-.6l-3-3c1.4-2.1 2.4-4.3 2.9-6.9h4.2c.2 0 .4-.1.6-.2.2-.2.2-.3.2-.6v-5.4c0-.2-.1-.4-.2-.5-.2-.2-.3-.2-.6-.2H45c-.5-2.4-1.4-4.7-2.9-6.9l3-3c.2.1.3 0 .3-.3z'],
  turret:['0 0 16 16','M9.617 14.31h2.195v.44H2.891v-.66l2.994-.634-.715-2.234-2.059.523c-.658-.385-1.015-.607-1.674-.992L1 9.046 7.646 7.31l.22.882 6.647-1.737.331 1.267-6.646 1.737.22.882-1.784.523.826 2.62 1.868.248.3.58zM8.464 4.281l.22.882-5.299 1.379c-.658-.386-1.015-.607-1.674-.993l-.44-1.71 6.645-1.734.221.855 6.532-1.71L15 2.518 8.464 4.224z']};
// The game's own marker for a service, when it has one. Pads and hangars come in sizes (the number is part of
// the icon); without a size, or for an XL pad (the game has none), the drawn icon and its size badge stay.
function svcGameKey(name,size){ const n=name.toLowerCase(), z={S:"s",M:"m",L:"l",XL:"xl"}[String(size||"").toUpperCase()];
  if(/landing pad/.test(n)) return "landing_pad";              // the game's landing-pad service icon; its size (XS…XL) is the badge
  if(/docking/.test(n)&&!/loading dock/.test(n)) return "docking_refuel";
  if(/hangar/.test(n)) return z?"hangar_"+z:null;
  if(/garage/.test(n)) return "garage";
  if(/freight elevator/.test(n)) return "freight_elevator";
  if(/refiner/.test(n)) return "refinery";
  if(/vehicle servic|ship servic|repair|refuel|restock/.test(n)) return "vehicle_servicing";
  if(/rent|rental/.test(n)&&/vehicle|ship|rent a|rental/.test(n)) return "rent_vehicle";
  if(/(ship|vehicle) weapon/.test(n)) return "shop_vehicle_items";          // ship guns, missiles and their mounts
  if(/(ship|vehicle) (component|item|part)s?/.test(n)) return "player_vehicle";
  if(/\b(buy|purchase|sell)\w* (ships?|vehicles?)\b|\b(ship|vehicle) (sales|dealer)/.test(n)) return "shop_vehicles";   // a vehicle dealer
  if(/weapon|gun ?shop|firearm|ammo/.test(n)) return "shop_weapons";
  if(/armou?r/.test(n)) return "shop_armor";
  if(/cloth|apparel|fashion|outfit/.test(n)) return "shop_clothes";
  if(/food|restaurant|\bbar\b|caf[eé]|diner|noodle|burrito|pizza/.test(n)) return "shop_food_court";
  return null; }
function svcIcon(name){ const n=name.toLowerCase();
  if(/ship component|ship items?\b(?! and)/.test(n)) return `<svg viewBox="0 0 24 24" aria-hidden="true">${SVC_ICONS.component}</svg>`;
  const s=n.includes("weapon")&&(n.includes("ship")||n.includes("vehicle"))?"turret":n.includes("weapon")?"pistol":n.includes("vehicle services")?"utility":null;
  if(s) return `<svg class="solid" viewBox="${SVC_SOLID[s][0]}" aria-hidden="true"><path d="${SVC_SOLID[s][1]}"/></svg>`;
  const k=n.includes("landing pad")?"pad":n.includes("hangar")||n.includes("garage")?"hangar":n.includes("vehicle services")||n.includes("repair")?"wrench":n.includes("docking")?"dock"
    :n.includes("loading dock")||n.includes("freight elevator")||n.includes("commodity")||n.includes("cargo")?"cargo":n.includes("refinery")?"refine":n.includes("clinic")||n.includes("hospital")||n.includes("medical")?"med"
    :n.includes("food")?"food":n.includes("vehicle")||n.includes("ship")&&n.includes("rent")?"ship":n.includes("buy")||n.includes("rent")||n.includes("shop")?"shop":"dot";
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${SVC_ICONS[k]}</svg>`; }
const SVC_ORDER=["landing pad","hangar","docking","loading dock","freight elevator","vehicle services","commodity","refinery","clinic","hospital","rent","buy","food"];
function svcRank(n){ n=n.toLowerCase(); const i=SVC_ORDER.findIndex(k=>n.includes(k)); return i<0?99:i; }
// A crate with a price tag: the Commodities tile (opens what the place's terminals buy and sell)
const SVC_COMMODITY='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8.5 11 4.5l8 4v9l-8 4-8-4z"/><path d="M3 8.5l8 4 8-4M11 12.5v9"/><path d="M15.5 13.5l5-2.5v3.2l-5 2.5z"/></svg>';
// The largest pad at a place as the tile shows it (XS/S/M/L/XL): your report, then Quantum users', then the game's data
const padSize=place=>{ const L=place&&S.locMap[place]; if(!L) return null;
  const p=L.pad&&L.pad!=="unknown"?L.pad:L.pad_shared||L.pad_auto; return {xs:"XS",xsmall:"XS","extra small":"XS",tiny:"XS",small:"S",medium:"M",large:"L",xl:"XL"}[String(p||"").toLowerCase()]||null; };
// ---- Fuel prices on a place's card, drawn like a gas station's price sign. Nine looks to pick from in
// Settings > Placards (stored in localStorage "q-fuel-style"); "7b", the pylon sign in glass, is the default.
// The game's refuel icons: a pump with an atom on it for quantum fuel, with a ring round a nucleus for hydrogen
const FUEL_ICON={q:'<svg viewBox="1.5 2.5 125 125" aria-hidden="true"><path fill="currentColor" d="M110.62,37.2l-5.2-8.55h-4c-1.67-2.47-2.95-4.48-3.85-6.05c-1.3-2.3-3.5-3.55-6.6-3.75V7.9c0-1.47-0.52-2.73-1.55-3.8c-1.07-1.07-2.35-1.6-3.85-1.6h-46c-1.47,0-2.73,0.53-3.8,1.6c-1.07,1.07-1.6,2.33-1.6,3.8V119H18.72c-0.73,0-1.37,0.27-1.9,0.8c-0.53,0.5-0.8,1.12-0.8,1.85v3.15c0,0.77,0.27,1.4,0.8,1.9c0.53,0.53,1.17,0.8,1.9,0.8h87.75c0.73,0,1.37-0.27,1.9-0.8c0.53-0.53,0.8-1.17,0.8-1.9v-3.15c0-0.73-0.27-1.35-0.8-1.85c-0.53-0.53-1.17-0.8-1.9-0.8h-15.5V60.1c1.07,0.13,1.82,0.58,2.25,1.35c0.47,0.77,0.7,2,0.7,3.7v37.45c0,5.4,1.28,9,3.85,10.8c2.2,1.53,4.6,1.48,7.2-0.15c2.27-1.47,4.45-2.97,6.55-4.5c1.57-1.13,2.38-2.93,2.45-5.4c0.07-2.33-0.57-5.02-1.9-8.05c-1-2.27-1.8-4.25-2.4-5.95c-0.67-1.8-1.1-2.95-1.3-3.45c-0.57-1.3-0.9-2.2-1-2.7c-0.1-0.47-0.15-1.52-0.15-3.15V52l0.9-1.15v-10.3L110.62,37.2M102.62,85.75c0.3,1.43,0.83,2.93,1.6,4.5c1.17,2.33,2.4,5.03,3.7,8.1c1.33,3.13,1.07,5.37-0.8,6.7c-0.83,0.67-1.73,1.35-2.7,2.05c-1.37,0.93-2.6,1.27-3.7,1c-1.4-0.33-2.1-1.75-2.1-4.25V67.8c0-4.1-0.62-7.13-1.85-9.1c-1.07-1.73-3-3.13-5.8-4.2V22.05c1.83,0.2,3.22,1.05,4.15,2.55c0.73,1.2,1.63,2.77,2.7,4.7l-2.5,4.75l3.4,4.7L96.67,50.2h5.4v28.95C102.07,81.85,102.26,84.05,102.62,85.75M81.07,10.45c0.73,0,1.37,0.27,1.9,0.8s0.8,1.17,0.8,1.9v26.7c0,0.77-0.27,1.4-0.8,1.9c-0.5,0.53-1.13,0.8-1.9,0.8H43.62c-0.73,0-1.37-0.27-1.9-0.8c-0.53-0.5-0.8-1.13-0.8-1.9v-26.7c0-0.73,0.27-1.37,0.8-1.9c0.53-0.53,1.17-0.8,1.9-0.8H81.07M41.69,73.96c1.76-3.08,5.72-4.01,11.89-2.76c0.9-2.74,2.03-4.88,3.41-6.43c1.46-1.67,3.08-2.51,4.88-2.51c3.6,0,6.38,2.98,8.35,8.93c6.17-1.24,10.13-0.32,11.89,2.76s0.56,6.98-3.6,11.69c1.93,2.14,3.21,4.2,3.86,6.17c0.73,2.1,0.64,3.92-0.26,5.46c-1.29,2.18-3.73,3.28-7.32,3.28c-1.33,0-2.85-0.17-4.56-0.51c-1.97,5.95-4.75,8.93-8.35,8.93c-1.8,0-3.43-0.84-4.88-2.51c-1.37-1.54-2.51-3.68-3.41-6.43c-1.71,0.34-3.26,0.51-4.63,0.51c-3.64,0-6.06-1.09-7.26-3.28c-0.94-1.54-1.05-3.36-0.32-5.46c0.64-1.93,1.93-3.98,3.86-6.17C41.07,80.9,39.89,77,41.69,73.96M76.26,96.64c1.33-0.21,2.16-0.64,2.51-1.29c0.39-0.64,0.32-1.56-0.19-2.76c-0.51-1.29-1.43-2.7-2.76-4.24c-0.94,0.9-2.21,1.95-3.79,3.15c-0.17,1.67-0.43,3.28-0.77,4.82C73.22,96.71,74.89,96.82,76.26,96.64M57.31,99.09c0.64,1.88,1.39,3.38,2.25,4.5c0.81,1.03,1.58,1.54,2.31,1.54c0.77,0,1.56-0.51,2.38-1.54c0.86-1.11,1.61-2.61,2.25-4.5l-4.63-1.73L57.31,99.09M56.02,94.33l0.26,1.03l0.96-0.32L56.02,94.33M67.52,95.36l0.19-1.03l-0.58,0.39l-0.64,0.32L67.52,95.36M56.66,76.6l0.58-0.39l-0.96-0.32l-0.26,1.03L56.66,76.6M66.5,76.21l1.22,0.71l-0.19-1.03L66.5,76.21M68.36,89.38v-7.52l-3.15-1.93c-0.26-0.13-1.37-0.73-3.34-1.8c-1.8,0.99-2.89,1.58-3.28,1.8l-3.15,1.93c-0.13,1.24-0.19,2.51-0.19,3.79s0.06,2.53,0.19,3.73c1.46,0.99,2.51,1.65,3.15,1.99l3.28,1.73L68.36,89.38M72.34,84.95v1.41l0.84-0.71L72.34,84.95M78.58,78.72c0.51-1.24,0.58-2.18,0.19-2.83c-0.34-0.64-1.18-1.05-2.51-1.22c-1.37-0.21-3.04-0.13-5.01,0.26c0.3,1.5,0.56,3.13,0.77,4.88c1.46,1.03,2.72,2.06,3.79,3.08C77.14,81.39,78.06,80,78.58,78.72M64.25,67.73c-0.81-1.07-1.61-1.61-2.38-1.61c-0.73,0-1.5,0.54-2.31,1.61c-0.86,1.07-1.61,2.55-2.25,4.43l4.56,1.73l4.63-1.73C65.85,70.28,65.1,68.8,64.25,67.73M47.54,96.64c1.37,0.17,3.04,0.06,5.01-0.32c-0.43-2.01-0.69-3.62-0.77-4.82c-1.5-1.16-2.78-2.21-3.86-3.15c-1.29,1.54-2.18,2.96-2.7,4.24c-0.51,1.24-0.58,2.16-0.19,2.76C45.38,96,46.21,96.43,47.54,96.64M50.62,85.66l0.84,0.71l-0.06-0.71l0.06-0.71L50.62,85.66M52.55,74.93c-1.33-0.26-2.51-0.39-3.53-0.39c-2.18,0-3.51,0.45-3.98,1.35c-0.39,0.64-0.32,1.58,0.19,2.83c0.51,1.29,1.41,2.68,2.7,4.18c1.24-1.07,2.53-2.1,3.86-3.08C51.87,78.57,52.12,76.94,52.55,74.93M50.17,16.75h-2.1c-0.2,0-0.3,0.1-0.3,0.3v6.1c0,0.23,0.1,0.35,0.3,0.35h2.1c0.2,0,0.3-0.12,0.3-0.35v-6.1C50.47,16.85,50.37,16.75,50.17,16.75M54.97,17.05c0-0.2-0.12-0.3-0.35-0.3h-2.05c-0.2,0-0.3,0.1-0.3,0.3v6.1c0,0.23,0.1,0.35,0.3,0.35h2.05c0.23,0,0.35-0.12,0.35-0.35V17.05M72.92,17.05c0-0.2-0.12-0.3-0.35-0.3h-2.05c-0.2,0-0.3,0.1-0.3,0.3v6.1c0,0.23,0.1,0.35,0.3,0.35h2.05c0.23,0,0.35-0.12,0.35-0.35V17.05M59.12,16.75h-2.05c-0.2,0-0.3,0.1-0.3,0.3v6.1c0,0.23,0.1,0.35,0.3,0.35h2.05c0.2,0,0.3-0.12,0.3-0.35v-6.1C59.42,16.85,59.32,16.75,59.12,16.75M63.92,17.05c0-0.2-0.1-0.3-0.3-0.3h-2.05c-0.23,0-0.35,0.1-0.35,0.3v6.1c0,0.23,0.12,0.35,0.35,0.35h2.05c0.2,0,0.3-0.12,0.3-0.35V17.05M66.02,16.75c-0.2,0-0.3,0.1-0.3,0.3v6.1c0,0.23,0.1,0.35,0.3,0.35h2.1c0.2,0,0.3-0.12,0.3-0.35v-6.1c0-0.2-0.1-0.3-0.3-0.3H66.02M77.37,17.05c0-0.2-0.1-0.3-0.3-0.3h-2.05c-0.2,0-0.3,0.1-0.3,0.3v6.1c0,0.23,0.1,0.35,0.3,0.35h2.05c0.2,0,0.3-0.12,0.3-0.35V17.05z"/></svg>',
  h:'<svg viewBox="3 2.5 125 125" aria-hidden="true"><path fill="currentColor" d="M110.2,50.85v-10.3l2.5-3.4l-5.15-8.5h-4.05c-1.67-2.47-2.95-4.48-3.85-6.05c-1.23-2.27-3.43-3.52-6.6-3.75V7.9c0-1.47-0.52-2.73-1.55-3.8c-1.07-1.07-2.35-1.6-3.85-1.6h-46c-1.47,0-2.73,0.53-3.8,1.6c-1.07,1.07-1.6,2.33-1.6,3.8v111.05H20.8c-0.73,0-1.37,0.27-1.9,0.8s-0.8,1.17-0.8,1.9v3.15c0,0.77,0.27,1.4,0.8,1.9c0.53,0.53,1.17,0.8,1.9,0.8h87.75c0.73,0,1.37-0.27,1.9-0.8c0.53-0.53,0.8-1.17,0.8-1.9v-3.15c0-0.73-0.27-1.37-0.8-1.9c-0.53-0.53-1.17-0.8-1.9-0.8h-15.5V60.1c1.07,0.13,1.82,0.58,2.25,1.35c0.47,0.77,0.7,2,0.7,3.7v37.45c0,5.4,1.28,9,3.85,10.8c2.23,1.53,4.65,1.48,7.25-0.15c2.2-1.43,4.37-2.93,6.5-4.5c1.6-1.13,2.42-2.93,2.45-5.4c0.07-2.37-0.57-5.05-1.9-8.05c-1-2.27-1.8-4.25-2.4-5.95c-0.67-1.9-1.1-3.07-1.3-3.5c-0.57-1.27-0.9-2.15-1-2.65c-0.1-0.47-0.15-1.52-0.15-3.15V52L110.2,50.85M106.3,90.25c1.17,2.33,2.4,5.03,3.7,8.1c1.33,3.13,1.07,5.37-0.8,6.7c-0.8,0.67-1.7,1.35-2.7,2.05c-1.37,0.93-2.6,1.27-3.7,1c-1.4-0.33-2.1-1.75-2.1-4.25V67.8c0-4.1-0.62-7.13-1.85-9.1c-1.07-1.73-3-3.13-5.8-4.2V22.05c1.83,0.2,3.22,1.05,4.15,2.55c0.77,1.2,1.67,2.77,2.7,4.7l-2.45,4.75l3.35,4.7L98.75,50.2h5.4v28.95c0,2.7,0.18,4.9,0.55,6.6C105,87.18,105.53,88.68,106.3,90.25M83.2,10.45c0.73,0,1.35,0.27,1.85,0.8c0.53,0.53,0.8,1.17,0.8,1.9v26.7c0,0.73-0.27,1.37-0.8,1.9c-0.5,0.53-1.12,0.8-1.85,0.8H45.7c-0.73,0-1.37-0.27-1.9-0.8c-0.53-0.5-0.8-1.13-0.8-1.9v-26.7c0-0.73,0.27-1.37,0.8-1.9s1.17-0.8,1.9-0.8H83.2M49.35,101.28c-4.26-4.26-6.38-9.37-6.38-15.35c0-4.72,1.42-8.99,4.26-12.82c2.76-3.72,6.33-6.29,10.7-7.71c0.38-1.53,1.19-2.8,2.42-3.8c1.27-1.04,2.7-1.55,4.31-1.55c1.61,0,3.05,0.52,4.31,1.55c1.23,1,2.01,2.26,2.36,3.8c4.41,1.42,7.99,3.99,10.75,7.71c2.84,3.8,4.26,8.07,4.26,12.82c0,5.98-2.11,11.1-6.33,15.35c-4.26,4.22-9.37,6.33-15.35,6.33S53.57,105.49,49.35,101.28M46.42,85.92c0,5.02,1.78,9.32,5.35,12.88c3.57,3.57,7.86,5.35,12.88,5.35s9.32-1.78,12.88-5.35c3.57-3.57,5.35-7.86,5.35-12.88c0-3.8-1.09-7.25-3.28-10.35c-2.11-3.03-4.89-5.21-8.34-6.56c-0.42,1.42-1.25,2.57-2.47,3.45c-1.23,0.92-2.61,1.38-4.14,1.38c-1.53,0-2.91-0.46-4.14-1.38c-1.23-0.88-2.05-2.03-2.47-3.45c-3.45,1.34-6.23,3.53-8.34,6.56C47.51,78.68,46.42,82.13,46.42,85.92M64.65,79.02c1.92,0,3.55,0.67,4.89,2.01c1.34,1.38,2.01,3.01,2.01,4.89c0,1.92-0.67,3.55-2.01,4.89c-1.34,1.34-2.97,2.01-4.89,2.01c-1.92,0-3.55-0.67-4.89-2.01c-1.34-1.34-2.01-2.97-2.01-4.89c0-1.88,0.67-3.51,2.01-4.89C61.14,79.69,62.77,79.02,64.65,79.02M52.55,17.05c0-0.2-0.1-0.3-0.3-0.3h-2.1c-0.2,0-0.3,0.1-0.3,0.3v6.1c0,0.23,0.1,0.35,0.3,0.35h2.1c0.2,0,0.3-0.12,0.3-0.35V17.05M56.7,16.75h-2.05c-0.2,0-0.3,0.1-0.3,0.3v6.1c0,0.23,0.1,0.35,0.3,0.35h2.05c0.23,0,0.35-0.12,0.35-0.35v-6.1C57.05,16.85,56.93,16.75,56.7,16.75M75,17.05c0-0.2-0.12-0.3-0.35-0.3H72.6c-0.2,0-0.3,0.1-0.3,0.3v6.1c0,0.23,0.1,0.35,0.3,0.35h2.05c0.23,0,0.35-0.12,0.35-0.35V17.05M61.5,17.05c0-0.2-0.1-0.3-0.3-0.3h-2.05c-0.2,0-0.3,0.1-0.3,0.3v6.1c0,0.23,0.1,0.35,0.3,0.35h2.05c0.2,0,0.3-0.12,0.3-0.35V17.05M66,17.05c0-0.2-0.1-0.3-0.3-0.3h-2.05c-0.23,0-0.35,0.1-0.35,0.3v6.1c0,0.23,0.12,0.35,0.35,0.35h2.05c0.2,0,0.3-0.12,0.3-0.35V17.05M68.1,16.75c-0.2,0-0.3,0.1-0.3,0.3v6.1c0,0.23,0.1,0.35,0.3,0.35h2.1c0.2,0,0.3-0.12,0.3-0.35v-6.1c0-0.2-0.1-0.3-0.3-0.3H68.1M79.45,17.05c0-0.2-0.1-0.3-0.3-0.3H77.1c-0.2,0-0.3,0.1-0.3,0.3v6.1c0,0.23,0.1,0.35,0.3,0.35h2.05c0.2,0,0.3-0.12,0.3-0.35V17.05z"/></svg>'};
const FUEL_STYLES=[["7","Pylon sign"],["8","Digit board"],["9","Pump grades"],["7a","Pylon · Tonal"],["7b","Pylon · Glass"],["7c","Pylon · Raised"],
  ["8a","Digit board · Tonal"],["8b","Digit board · Glass"],["8c","Digit board · Raised"]];
const FUEL_DEFAULT="7b";
S.fuelStyle=(()=>{ try{ const v=localStorage.getItem("q-fuel-style"); return FUEL_STYLES.some(([k])=>k===v)?v:FUEL_DEFAULT; }catch{ return FUEL_DEFAULT; } })();
// Settings > Placards: when a location's placard opens and closes by itself. One choice each, from a drop-down
// (kept on this PC, "q-card-open-on" and "q-card-close-on"). The card opens once per arrival: not again for the same
// arrival, not while Settings is open, and not over the card you're already reading for that place.
const CARD_OPEN=[["off","Never (I'll open it myself)",""],
  ["near","When I get close to it","Within about 3 km of a place on the ground, 10 km of a station (from your /showlocation or the live telemetry estimate)"],
  ["gear","When I lower my landing gear","The nearest place within 15 km (game telemetry)"],
  ["hangar","When I'm given a hangar","The game assigns you a hangar (Game.log): that city's spaceport"],
  ["land","When I've landed","Once your ship is down on the pad (game telemetry; without it, when Game.log says you landed). At a city, its spaceport"],
  ["parked","When I power down or leave my seat after landing","Down on the pad, then the engines off or you out of the seat (game telemetry; without it, only leaving the seat). At a city, its spaceport"],
  ["qt","When a quantum jump arrives at it",""],
  ["route","When I reach a stop on my route",""]];
const CARD_CLOSE=[["off","Never (I'll close it myself)",""],
  ["takeoff","When I take off or start flying","Leaving the pad (Game.log or game telemetry)"],
  ["gearup","When I raise my landing gear","Game telemetry"],
  ["either","When I take off or raise my landing gear",""]];
function cardPrefs(){ let open="off", close="either";
  try{ const o=localStorage.getItem("q-card-open-on"), c=localStorage.getItem("q-card-close-on");
    if(CARD_OPEN.some(([k])=>k===o)) open=o;
    else { const v=JSON.parse(localStorage.getItem("q-card-open")||"null");               // the earlier tick boxes
      if(v){ open=["land","hangar","gear","qt","route","near"].find(k=>v[k])||"off"; }
      else if(localStorage.getItem("q-auto-card")==="1") open="land"; }
    if(CARD_CLOSE.some(([k])=>k===c)) close=c;
    else { const w=JSON.parse(localStorage.getItem("q-card-close")||"null");
      if(w) close=w.takeoff&&w.gearup?"either":w.takeoff?"takeoff":w.gearup?"gearup":"off";
      else if(localStorage.getItem("q-auto-card-close")==="0") close="off"; } }catch{}
  return {open, close}; }
function setCardPref(which,v){ try{ localStorage.setItem(which==="close"?"q-card-close-on":"q-card-open-on",v); }catch{} }
function autoCardOn(){ return cardPrefs().open!=="off"; }
function autoCloseOn(){ return cardPrefs().close!=="off"; }
// A city's landing is at its spaceport (Teasa for Lorville): the spaceport's card, when Quantum has one
function portOf(name,live=S.live){ return (live?.spaceports||{})[name]||name; }
// The nearest charted place to where you are now (your fix or the live estimate), within maxG metres for places on a
// planet or moon's ground and maxS for stations and anything in space: its name, or null.
function nearestPlace(maxG,maxS){ if(typeof playerNode!=="function") return null; const pn=playerNode(); if(!pn||pn.stale) return null;
  const t=now(); let best=null, bd=Infinity;
  for(const L of S.locs){ if(L.system!==S.system||!L.pos||L.source==="user"||L.source==="mission") continue;
    const g=globalPos(L,t); if(!g) continue; const d=d3(g,pn.g), lim=L.kind==="surface"&&!isOrbital(L)?maxG:maxS;
    if(d<lim&&d<bd){ bd=d; best=L.name; } }
  return best; }
// The place a "near" or "gear" trigger opens: your next route stop when it's in range too, otherwise the nearest
// place. Before, in Lorville the nearest charted spot (often Teasa Spaceport) opened even when your next stop was a
// shop or the hospital a few hundred metres away.
function nearestOrStop(live,maxG,maxS){ const n=nearestPlace(maxG,maxS); if(!n) return null;
  const stop=(live.route||[])[0]; const nm=stop&&(stop.name||stop); const L=nm&&S.locMap?.[nm];
  if(!L||!L.pos||typeof playerNode!=="function") return n; const pn=playerNode(); if(!pn||pn.stale) return n;
  const g=globalPos(L,now()); if(!g) return n;
  return d3(g,pn.g)<(L.kind==="surface"&&!isOrbital(L)?maxG:maxS)*1.5?nm:n; }
function cardOpenFor(name){ if(!name||!S.locMap?.[name]) return;
  const k=S.selected?.kind; if(k==="settings"||k==="align") return;
  if(k==="loc"&&S.selected.name===name) return;
  select({kind:"loc",name}); }
// Whether you're really down: {key, name} of the place, or null. Coming in to a city, Game.log says "landed" as you
// enter its landing area, 10-15 km before you touch the pad, so while telemetry has your ship flying that's not
// believed. Docked at a station the ship may never count as landed: the log is believed there once the engines are off
// or you're out of the seat. Without telemetry there's only the log.
//   A.down  the place you set down at, kept while you're on foot there     A.flew  you've flown since you last spawned
//   A.airAt when telemetry last had you flying: a menu or a gap in it on the way down isn't a landing
const engOff=v=>v.power?.engines===false||v.power?.power_plants===false;
function onFoot(live){ const T=live.telemetry; if(T?.status!=="connected"||!T.actor?.locomotion) return null; return T.actor.locomotion!=="seated"; }
function cardLanded(live,v,tv,A){ const foot=onFoot(live), log=tv.state==="landed"&&tv.place?tv.port||tv.place:null;
  if(tv.state==="jumping"||tv.state==="dead"||tv.state==="respawned"){ A.down=null; A.airAt=0; if(tv.state!=="jumping") A.flew=false; return null; }
  const ship=foot!==true&&live.telemetry?.status==="connected"&&v.landed!=null&&v.flight_data!==false;
  if(ship&&v.landed===false&&!(log&&engOff(v))){ A.flew=true; A.airAt=Date.now(); A.down=null; return null; }
  if(ship||foot===true||engOff(v)) A.airAt=0;
  if(A.airAt&&Date.now()-A.airAt<120000) return null;
  if(log) return A.down={key:log+"|"+Math.round(tv.at||0),name:log};
  if(ship&&v.landed===true&&A.flew&&!A.down){ const n=nearestOrStop(live,2000,3000); if(n){ const p=portOf(n,live); A.down={key:"tel|"+p,name:p}; } }
  return A.down||null; }
function autoOpenCard(live){ if(live.game_off) return;
  const want=cardPrefs().open, tv=live.travel||{}, ar=live.arrived, v=live.telemetry?.vehicle||{}, A=S.acOpen||(S.acOpen={});
  const first=A.init===undefined; A.init=true;
  if(cardArrivalOver(live,v,tv)) S.cardArr=null;
  // the chosen trigger: [key that changes once per event, place]; it opens when its key changes (not at start-up)
  let e=null; const down=cardLanded(live,v,tv,A);
  if(want==="land"){ if(down) e=[down.key,down.name]; }
  else if(want==="parked"){ const foot=onFoot(live), lv=tv.vehicle;     // no telemetry: the log says when you leave the seat
    const out=foot===null?lv?.seat===false&&lv.at>=(tv.at||0):foot&&A.flew;
    if(down&&(out||(A.flew&&engOff(v)))) e=[down.key,down.name]; }
  else if(want==="qt"){ if(tv.state==="arrived"&&tv.place) e=[tv.place+"|"+Math.round(tv.at||0),tv.place]; }
  else if(want==="route"){ if(ar?.place) e=[ar.place+"|"+Math.round(ar.at||0),ar.place]; }
  else if(want==="hangar"){ const h=live.hangar; if(h?.at){ const n=h.place||nearestPlace(30000,30000); if(n) e=[Math.round(h.at)+"|"+n,portOf(n,live)]; } }
  else if(want==="gear"){ const gd=v.gear==="deployed"||v.gear==="deploying";         // counted when it goes down, not if it already was
    if(gd&&A.gearWas===false) A.gearN=(A.gearN||0)+1; if(v.gear!=null) A.gearWas=gd;
    if(gd&&A.gearN){ const n=nearestOrStop(live,15000,15000); if(n) e=[A.gearN+"|"+n,n]; } }
  else if(want==="near"){ const n=nearestOrStop(live,3000,10000); if(n) e=["near|"+n,n]; }
  // Nothing in range: keep the last key. Clearing it made the same place open again (and redraw its card) whenever
  // a fresh /showlocation came in after a moment with no position, even though you hadn't moved.
  if(!e) return;
  if(A.key===e[0]&&A.want===want) return;
  const changed=A.want!==undefined&&A.want!==want; A.key=e[0]; A.want=want;
  if(first||changed||want==="off") return;                          // what's already so at start-up (or when you change the setting) isn't an arrival
  // Once per arrival: getting close to a city, the nearest place keeps changing (a shop, the spaceport, the city);
  // only the first opens. A new arrival starts after you take off, quantum jump or fly away (cardArrivalOver).
  if(S.cardArr) return;
  if(S.cardLast&&!cardLeft(S.cardLast,live,v,tv)) return;           // same place, same visit: leave the card alone
  S.cardArr={name:e[1]}; S.cardLast={name:e[1]}; cardOpenFor(e[1]); }
// The place auto-opened last: you've left it once you take off or jump, or are well away from it. Until then it isn't
// opened (or redrawn) again, whatever the trigger says: a new /showlocation at the same spot changes nothing.
function cardLeft(last,live,v,tv){ if(tv.state==="jumping"||S.acLeft){ S.acLeft=false; return true; }
  const L=S.locMap?.[last.name], pn=typeof playerNode==="function"?playerNode():null;
  if(!L) return true; const g=L.pos?globalPos(L,now()):null;
  return !!(g&&pn&&!pn.stale&&d3(g,pn.g)>(L.kind==="surface"&&!isOrbital(L)?20000:40000)); }
// An arrival ends when you take off from the ground, start a quantum jump, or are more than 20 km from the place
// (40 km for a station). Raising and lowering the gear while hovering at the same pad doesn't end it.
function cardArrivalOver(live,v,tv){ const arr=S.cardArr; if(!arr) return false;
  if(tv.state==="jumping") return true;
  if(S.acTookOff){ S.acTookOff=false; return true; }
  const L=S.locMap?.[arr.name], pn=typeof playerNode==="function"?playerNode():null;
  if(!L) return true;
  const g=L.pos?globalPos(L,now()):null;
  if(g&&pn&&!pn.stale&&d3(g,pn.g)>(L.kind==="surface"&&!isOrbital(L)?20000:40000)) return true;
  return false; }
function autoCloseCard(live){ const v=live.telemetry?.vehicle||{}, tv=live.travel||{};
  const cur={landed:v.flight_data===false?null:(v.landed??null), gear:v.gear??null, tv:tv.state||null, tvAt:tv.at||0};
  const p=S.acPrev; S.acPrev=cur; if(!p||live.game_off) return;
  const c=cardPrefs().close;
  const tookOff=(p.landed===true&&cur.landed===false) || (p.tv==="landed"&&cur.tv==="flying"&&cur.tvAt!==p.tvAt);
  const gearUp=p.gear==="deployed"&&(cur.gear==="retracting"||cur.gear==="retracted");
  if(tookOff){ S.acTookOff=true; S.acLeft=true; }                                     // a new flight: the next arrival can open its card
  if(!((tookOff&&(c==="takeoff"||c==="either"))||(gearUp&&(c==="gearup"||c==="either")))) return;
  if(S.selected?.kind==="loc") select(null); }
// Settings > Death Notice Overlay: the designs (pictures drawn by the app with your colour, size and details) and
// what each says about how you died. The pictures are kept until the colour, size or details change.
const KN_LOOKS=[["full","Big","Provides the name of the person who killed you, and your ship if it was destroyed"],
  ["compact","Big: name only","Provides the name of the person who killed you"],
  ["line","Simple","Provides the name of the person who killed you: \"Name killed you\""],
  ["feed","Kill feed","Provides the name of the person who killed you, as a kill feed line"],
  ["banner","Banner","A game-style bar: \"Killed by\" and the name of the person who killed you"],
  ["card","Card","A small corner card with the name of the person who killed you"]];
// Weapons aren't shown for now (they'll come back as icons). The log names the ship you lost, not the killer's ship.
const KN_DETAILS=[["name","Name only"],["ship","Name, and your ship when it's destroyed"]];
async function knTiles(){ const kn=S.live?.kill_notice; if(!kn) return; const key=[kn.color,kn.size,kn.detail,kn.item].join("|");
  if(S.knTiles?.key!==key){ const imgs={}; for(const [k] of KN_LOOKS){ const r=await api().kill_notice_image(k).catch(()=>null); if(r?.ok) imgs[k]=r.image; }
    S.knTiles={key,imgs}; }
  for(const im of document.querySelectorAll("[data-knimg]")){ const src=S.knTiles.imgs[im.dataset.knimg]; if(src&&im.getAttribute("src")!==src) im.src=src; } }
function setFuelStyle(k){ if(!FUEL_STYLES.some(([x])=>x===k)) return; S.fuelStyle=k; try{ localStorage.setItem("q-fuel-style",k); }catch{}
  for(const b of document.querySelectorAll("[data-fuelstyle]")) { b.classList.toggle("on",b.dataset.fuelstyle===k); b.setAttribute("aria-pressed",b.dataset.fuelstyle===k); } }
function fuelHtml(fuel,style=S.fuelStyle){
  const rows=[...fuel].map(f=>{ const q=/quantum/i.test(f.what); return {k:q?"q":"h",name:q?"QUANTUM":"HYDROGEN",price:Number(f.price).toLocaleString("en-US")}; })
    .sort((a,b)=>(a.k==="q"?0:1)-(b.k==="q"?0:1));
  const kind=style[0], pal=style[1]||"k", unit=`<span class="fu-u">aUEC<br>/SCU</span>`;
  if(kind==="9") return `<div class="fu fu-9"><div class="fu-grades">${rows.map(r=>`<div class="fu-g fu-${r.k}"><div class="fu-band">${FUEL_ICON[r.k]}${r.name}</div><div class="fu-p">${r.price}</div><div class="fu-cap">aUEC PER SCU</div></div>`).join("")}</div><div class="fu-src">FUEL PRICES · UEX</div></div>`;
  if(kind==="8") return `<div class="fu fu-8 pal-${pal}"><div class="fu-title">· FUEL ·</div>${rows.map(r=>`<div class="fu-row fu-${r.k}"><span class="fu-n">${FUEL_ICON[r.k]}<b>${r.name}</b></span>
      <span class="fu-digits">${[...r.price.padStart(5," ")].map(c=>c===","?`<i class="c">,</i>`:`<i>${c===" "?"":c}</i>`).join("")}</span>${unit}</div>`).join("")}<div class="fu-src">PRICES FROM UEX</div></div>`;
  return `<div class="fu fu-7 pal-${pal}"><div class="fu-head"><b>REFUEL</b><span>PRICES · UEX</span></div>${rows.map(r=>`<div class="fu-row fu-${r.k}"><span class="fu-i">${FUEL_ICON[r.k]}</span><b class="fu-n">${r.name}</b><span class="fu-pp"><b>${r.price}</b>${unit}</span></div>`).join("")}</div>`; }
const commodityTile=on=>`<div class="svc-tile click ${on?"on":""}" data-stock="1" title="What the commodity terminals here buy and sell, with prices and how recent they are">${SVC_COMMODITY}<div class="bar"></div><div class="l">Commodities</div></div>`;
// Still being fetched for this place: its services (wiki/UEX), which places have commodity terminals, or which
// have shops. The card waits for all of them and then shows every tile at once (before, Commodities showed up
// alone first and the rest popped in after it).
function servicesLoading(place){ const L=place&&S.locMap[place]; if(!L) return false;
  // Only the place's own services are waited for (they're on this PC): the icons show at once, and UEX's shop and
  // commodity lists light up the shop tiles and add Commodities when they arrive (the card is redrawn then)
  return !!(L.amen&&!(place in S.svcCache)); }
const SVC_LOADING=`<div class="svc"><div class="none svc-loading"><span class="svc-spin"></span>Loading services offered…</div></div>`;
function servicesHtml(r,place){
  if(servicesLoading(place)) return SVC_LOADING;
  const trade=place&&S.tradePlaces?.has(place), on=trade&&S.stock?.place===place&&S.stock.kind==="commodity";
  if(!r&&place&&isWikelo(S.locMap[place])) r={amenities:[]};      // an emporium always has Wikelo's shop
  // no services (yet, or none listed for the place): a place with a commodity terminal still gets its Commodities
  // tile, so that's where it always is; the card has no Commodities button of its own
  if(!r) return trade?`<div class="svc"><div class="svc-grid">${commodityTile(on)}</div></div>`:"";
  // A terminal amenity the wiki lists ("Commodity Terminal", "Trade") becomes the Commodities tile itself
  const isTrade=a=>/commodit|trade|trading/i.test(a)&&!/loading dock|freight/i.test(a);
  const tiles=placeAmenities(r.amenities,place).filter(a=>!(trade&&isTrade(a))).sort((a,b)=>svcRank(a)-svcRank(b)||a.localeCompare(b)).map(a=>{
    const m=a.match(/^(Landing Pad|Hangar) *[(]?(XL|XS|S|M|L)?[)]?$/i); const label=m?m[1]:a;
    if(m&&/^landing/i.test(m[1])){ const pz=padSize(place); if(pz) m[2]=pz; }
    const g=place&&shopGroupFor(a,place), gon=g&&S.stock?.kind==="shop"&&S.stock.place===place&&S.stock.group===g;
    const gk=svcGameKey(a,m?.[2]), sized=!!gk&&/^(pad|hangar)_/.test(gk);   // the game's pad / hangar icons carry their size
    // Hospital / Clinic: always opens its own window (the hospital itself, your check-ins there, the pharmacy)
    if(place&&HOSP_RX.test(a)){ const hon=S.stock?.kind==="hospital"&&S.stock.place===place;
      return `<div class="svc-tile click${hon?" on":""}" data-hosp="1" title="${esc(a)}: the ${/clinic/i.test(a)?"clinic":"hospital"} here and what its pharmacy sells">${gk?gameIcon(gk):svcIcon(a)}<div class="bar"></div><div class="l">${esc(label)}</div></div>`; }
    // Wikelo's shop: what he trades and what he wants for it (inventory.js)
    if(place&&/wikelo/i.test(a)){ const won=S.stock?.kind==="wikelo"&&S.stock.place===place;
      return `<div class="svc-tile click${won?" on":""}" data-wkshop="1" title="${esc(a)}: what Wikelo gives, and the items he wants for it">${svcIcon(a)}<div class="bar"></div><div class="l">${esc(label)}</div></div>`; }
    // Landing pad, Hangar, Docking, Freight elevator, Vehicle services, Refinery: their own page (svcpages.js)
    const tp=!g&&place&&typeof svcTopic==="function"?svcTopic(a):null, ton=tp&&S.stock?.kind==="svcpage"&&S.stock.place===place&&S.stock.topic===tp;
    if(tp) return `<div class="svc-tile click${ton?" on":""}" data-svcp="${tp}" title="${esc(a)}: what it is and how to use it">${m?.[2]&&!sized?`<span class="sz">${esc(m[2].toUpperCase())}</span>`:""}${gk?gameIcon(gk):svcIcon(a)}<div class="bar"></div><div class="l">${esc(label)}</div></div>`;
    return `<div class="svc-tile${g?" click":""}${gon?" on":""}" ${g?`data-shop="${g}" title="${esc(a)}: see what's sold here"`:`title="${esc(a)}"`}>${m?.[2]&&!sized?`<span class="sz">${esc(m[2].toUpperCase())}</span>`:""}${gk?gameIcon(gk):svcIcon(a)}<div class="bar"></div><div class="l">${esc(label)}</div></div>`; }).join("")
    +(trade?commodityTile(on):"");
  // A long description is cut short with "More" to read it all ("Less" folds it again); which places you've
  // opened is kept, so the card can redraw every tick without folding it back up
  // A Lagrange point's wiki text also tells of the R&R stop built in it ("…a convenient R&R rest stop is available
  // for refueling and repairs"): that's the station's, which has its own card (Station here), so it's left off
  const isLp=S.locMap[place]?.type==="lpoint";
  const full=(isLp?String(r.description||"").replace(/\s*Beside being home to a collection of asteroids, a convenient R&R rest stop[^.]*\./i," It's home to a collection of asteroids.")
      .replace(/[^.]*\bR&R\b[^.]*\.\s*/g,"").trim():r.description)||"", long=full.length>260, open=long&&(S.descOpen?.has(place)||S.descFit===place&&!S.descShut?.has(place));
  const desc=!full?"":!long||open?esc(full)+(long?` <a class="desc-more" data-desc="less">Less</a>`:"")
    :esc(full.slice(0,full.lastIndexOf(" ",250)>180?full.lastIndexOf(" ",250):250).replace(/[\s,;:.]+$/,""))+`… <a class="desc-more" data-desc="more">More</a>`;
  return `<div class="svc">${r.jurisdiction?`<div class="jur">Jurisdiction <b>${esc(r.jurisdiction)}</b></div>`:""}
    ${tiles?`<div class="svc-grid">${tiles}</div>`:`<div class="none">No services listed for this location.</div>`}
    ${desc?`<div class="desc">${desc}</div>`:""}
    ${r.fuel?fuelHtml(r.fuel):""}
    ${r.uex?`<div class="credit">Services: UEX (community data)</div>`:""}
    ${r.url||r.reported?`<div class="credit">Services: ${r.reported?"reported by players (the game data lists none here)":wikiLink(r.url,"Star Citizen Wiki API")}${r.version?` · game ${esc(r.version.split("-")[0])}`:""}</div>`:""}</div>`; }
S.svcCache={};
// A photo of the place from its Star Citizen Wiki page, across the top of its card. Asked for once per
// place (S.picCache), so the card can be redrawn every tick without the picture flickering.
S.picCache={};
const PIC_TYPES=new Set(["city","station","outpost","jump","lpoint"]);
// Can you breathe there, as the game itself says: your own reading there (telemetry, on foot outside), the
// Quantum server's (enough players' readings agree), or a body confirmed by hand. Shown as a Breathability
// Index chip: Good (green), OK (orange: breathable, the HUD warns), Bad (red: you can't breathe it). Nothing is
// shown on any card (planet, moon or place) until it's confirmed; place cards show the outdoor conditions (inside
// an outpost or city the air is the building's). Atmosphere Properties (gas mix, pressure, temperature) too.
const AIR_INDEX={yes:["Good","#57e39b"],high:["Good","#57e39b"],harmful:["OK","#ffb347"],low:["Low Oxygen","#ffb347"],thin:["Bad","#ff6b6b"],no:["Bad","#ff6b6b"]};
function airChip(a){ const [t,c]=(a?.confirmed&&AIR_INDEX[a.status])||["?","#9aa7bd"];
  return `<span style="display:inline-block;min-width:38px;text-align:center;padding:1px 7px;border-radius:9px;font:700 11px 'Orbitron','Exo 2',sans-serif;letter-spacing:.04em;color:#05080f;background:${c};margin-right:6px">${t}</span>`; }
function atmoLine(b, place){ const a=b?.atmo; if(!a||!(a.label||a.status==="low")) return "";      // Low Oxygen: the chip is the label
  if(!a.confirmed) return "";                                         // shown only once it is confirmed
  const sub=[a.note,!place?a.mix:""].filter(Boolean).map(x=>`<span class="muted" style="display:block;font-size:11.5px">${esc(x)}</span>`).join("");
  return `<span class="k">Atmospheric Conditions</span><span>${airChip(a)}<b style="font-weight:600">${esc(a.label)}</b>${sub}</span>${atmoProps(a)}`; }
// Atmosphere Properties: the gas mix with percentages, pressure and temperature. Only with a confirmed answer.
function atmoProps(a){ const p=a?.confirmed&&a.props; if(!p) return "";
  const pct=v=>v<0.1?"<0.1":(v>=10?Math.round(v):v.toFixed(1).replace(/\.0$/,""));
  const rows=(p.gases||[]).map(([n,v])=>`<span style="display:flex;justify-content:space-between;gap:12px"><span>${esc(n)}</span><span class="muted">${pct(v)}%</span></span>`).join("");
  const extra=[p.pressure_atm!=null?`${p.pressure_atm.toFixed(2)} atm`:"",p.temp_c!=null?`${p.temp_c} °C`:""].filter(Boolean).join(" · ");
  return `<span class="k">Atmosphere Properties</span><span>${rows}${extra?`<span class="muted" style="display:block;font-size:11.5px;margin-top:2px">${esc(extra)}</span>`:""}</span>`; }
function placePicKey(sel){ if(sel.kind==="body"){ const w=wikiFor(sel.name); return w?.url?"body:"+sel.name:null; }
  const L=S.locMap[sel.name]; if(!L||L.source==="user"||L.source==="mission"||!PIC_TYPES.has(L.type)) return null;
  // An L-point with a station: the wiki sends its name to the station's page ("HUR-L1" -> HUR-L1 Green Glade
  // Station), so the photo would be the station's. No photo rather than the wrong one
  if(L.type==="lpoint"&&L.mergedInto) return null;
  return "loc:"+L.name; }
function placePicHtml(key){ const p=key&&S.picCache[key]; if(!p?.url) return "";
  return `<div class="dpic"><img src="${esc(p.url)}" alt="" referrerpolicy="no-referrer" class="in">${p.page?`<a class="dpic-cr" data-url="${esc(p.page)}" title="Photo from the Star Citizen Wiki (CC BY-SA 4.0)">Star Citizen Wiki</a>`:""}</div>`; }
async function fillPlacePic(sel){ const key=placePicKey(sel); if(!key||key in S.picCache) return;
  S.picCache[key]=null;                                              // asked: don't ask again while it loads
  let r=null; try{ r=sel.kind==="body"?await api().place_image(sel.name,wikiFor(sel.name).url):await api().place_image(sel.name,null); }catch(_){}
  if(!r?.ok){ delete S.picCache[key]; return; }                     // offline: try again next time it's opened
  S.picCache[key]=r.url?{url:r.url,page:r.page}:{url:null}; if(!r.url) return;
  const d=$("detail"); if(!d||placePicKey(S.selected||{})!==key||d.querySelector(".dpic")) return;
  d.insertAdjacentHTML("afterbegin",placePicHtml(key)); const img=d.querySelector(".dpic img"); img.classList.remove("in");
  if(S.descFit===sel.name&&d.scrollHeight>d.clientHeight+1){ S.descFit=null; holdRedraw("svc",()=>{ const el=$("d-svc"); if(el) el.innerHTML=servicesHtml(S.svcCache[sel.name],sel.name); }); }   // the picture took the room
  const show=()=>img.classList.add("in"); img.complete?show():(img.onload=show); img.onerror=()=>img.closest(".dpic")?.remove(); }
function pirFuelLater(name,r,tries=0){ if(tries>=12) return;
  setTimeout(async()=>{ if(S.svcCache[name]!==r) return; let n=null; try{ n=await api().get_services(name); }catch(_){}
    if(S.svcCache[name]!==r) return;
    if(n&&!n.fuel_pending){ S.svcCache[name]=n; holdRedraw("svc",()=>{ const el=$("d-svc"); if(el&&S.selected?.name===name){ el.innerHTML=servicesHtml(n,name); fitDesc(name); } }); }
    else pirFuelLater(name,r,tries+1); },5000); }
async function fillServices(name){
  if(!(name in S.svcCache)){ let r=null; try{ r=await api().get_services(name); }catch(_){}     // failed: no services, not "loading" forever
    S.svcCache[name]=r;
    // fuel prices still coming from UEX: the services show now, and the card asks again once they're in
    // fuel prices still coming from UEX: asked again quietly, keeping what's shown (the services stay up meanwhile)
    if(r?.fuel_pending) pirFuelLater(name,r); }
  holdRedraw("svc",()=>{ const el=$("d-svc"); if(el&&S.selected?.name===name){ el.innerHTML=servicesHtml(S.svcCache[name],name); fitDesc(name); } }); }
// Show the whole description when the card still fits the map without scrolling; keep "More" when it wouldn't.
// (Less still folds it, and it then stays folded for that place.)
function fitDesc(name){ const d=$("detail"), el=$("d-svc"); if(!d||!el||!el.querySelector('[data-desc="more"]')||S.descShut?.has(name)) return;
  const was=S.descFit; S.descFit=name; el.innerHTML=servicesHtml(S.svcCache[name],name);
  if(d.scrollHeight>d.clientHeight+1){ S.descFit=was===name?null:was; el.innerHTML=servicesHtml(S.svcCache[name],name); } }
// Your own pick, else what Quantum users agree on, else what the game data suggests.
function padOf(L){ return L.pad&&L.pad!=="unknown"?L.pad:(L.pad_shared||L.pad_auto||"unknown"); }
const PAD_LABEL={unknown:"Unknown",none:"None",vehicle:"Vehicle",small:"Small",medium:"Medium",large:"Large",xl:"XL",hangar:"Hangar"};
const padLabel=p=>PAD_LABEL[String(p||"unknown").toLowerCase()]||String(p).replace(/^./,c=>c.toUpperCase());
function wikiFor(name){ return S.wiki?.bodies?.[name]||null; }
function wikiSystem(name){ return S.wiki?.systems?.[name]||null; }
function wikiLink(url,label="Star Citizen Wiki"){ return url?`<a data-url="${esc(url)}">${esc(label)}</a>`:""; }
const CREDIT=url=>`<div class="credit">Info: ${wikiLink(url)} (CC BY-SA 4.0)</div>`;
function systemBlurb(sw){ if(!sw) return "";
  return `${sw.affiliation?`<span class="k">Affiliation</span><span>${esc(sw.affiliation)}</span>`:""}
    ${sw.star_type?`<span class="k">Star</span><span>${esc(sw.star||"")} · ${esc(sw.star_type)}</span>`:""}
    <span class="k">Bodies</span><span>${sw.planets.length} planet${sw.planets.length===1?"":"s"}${sw.moons?`, ${sw.moons} moon${sw.moons===1?"":"s"}`:""}${sw.belts.length?`, ${sw.belts.length} belt${sw.belts.length===1?"":"s"}`:""}${sw.asteroids?.length?`, ${sw.asteroids.length} large asteroid${sw.asteroids.length===1?"":"s"} (${sw.asteroids.map(esc).join(", ")})`:""}</span>`; }
function distFromYou(g,sys){ const p=S.live?.player; return g&&p&&p.system===sys?d3(g,playerG(now())):null; }
// The actions behind Settings' and the Profile page's buttons (account, UEX keys, backup, bug report, updates…)
async function settingsAction(a,e){
    if(a==="openalign"){ await openAlign(); return; }
    if(a==="logchange"){ const r=await api().browse_log(); if(r.ok){ toast("Now reading the selected Game.log"); await poll(); renderDetail(); } return; }
    if(a==="bugopen"){ S.bugOpen=true; S.bugSent=false; renderDetail(); $("s-bugmsg")?.focus(); return; }
    if(a==="bugcancel"){ S.bugOpen=false; renderDetail(); return; }
    if(a==="bugsend"){ const msg=($("s-bugmsg")?.value||"").trim(), contact=($("s-bugcontact")?.value||"").trim();
      if(msg.length<5) return toast("Describe the bug first");
      S.bugMsg=msg; S.bugContact=contact; S.bugBusy=true; renderDetail();
      const r=await api().send_bug_report(msg, contact, !!$("s-buglog")?.checked); S.bugBusy=false;
      if(r.ok){ S.bugOpen=false; S.bugSent=true; S.bugMsg=""; S.bugContact=""; S.bugLog=false; toast(r.log?"Bug report sent with your Game.log. Thank you!":"Bug report sent. Thank you!"); } else toast(r.error);
      renderDetail(); return; }
    if(a==="uexsave"){ const v=$("s-uex").value.trim(); if(!v) return toast("Paste the token first"); toast("Checking the token…");
      const r=await api().set_uex_token(v); if(!r.ok){ toast(r.error); return; } S.bk=undefined;
      S.uexDraft=""; S.mk=null; S.veh=null; S.cpCats=null; S.cpItems=null; toast("UEX connected"); await poll(); await loadStatic(); renderDetail(); fillUexStatus(true); return; }
    if(a==="acctsignin"){ S.acctErr=""; S.acct=await api().account_sign_in(); renderDetail(); acctWatch(); return; }
    if(a==="acctlogin"){ const em=($("acct-email")?.value||"").trim(), pw=$("acct-pw")?.value||"";
      if(!em||!pw){ S.acctErr="Enter your email and password."; renderDetail(); (em?$("acct-pw"):$("acct-email"))?.focus(); return; }
      // Pressing Enter leaves the focus in the password box, and the profile doesn't redraw under typing:
      // let go of the box first so "Signing in…" shows the same as clicking the button
      if(document.activeElement?.closest?.("input,textarea")) document.activeElement.blur();
      S.acctEmail=em; S.acctBusy=true; S.acctErr=""; renderDetail();
      const r=await api().account_sign_in_password(em,pw); S.acctBusy=false; S.acct=r;
      if(r.ok){ S.acctErr=""; S.acctUnconfirmed=false; S.og.mine=null; S.pm.mine=null; toast(`Signed in as ${r.email}`); await acctKeysArrived(r); }
      else { S.acctErr=r.error; S.acctUnconfirmed=!!r.unconfirmed; }
      renderDetail(); if(!r.ok) $("acct-pw")?.focus(); return; }
    if(a==="acctkeys"){ const on=e.target.checked; S.acctKeysBusy=true; renderDetail();
      const r=await api().account_set_key_sync(on); S.acctKeysBusy=false; S.acct=r;
      if(r.ok){ toast(on?"Your UEX keys are kept in your Quantum account":"Removed from your Quantum account. They stay on this PC"); if(on) await acctKeysArrived(r); }
      else toast(r.error||"Couldn't change it. Try again");
      renderDetail(); return; }
    if(a==="acctfleetweb"){ const on=e.target.checked; S.acctFleetBusy=true; renderDetail();
      const r=await api().account_set_fleet_web(on); S.acctFleetBusy=false; S.acct=r;
      if(r.ok) toast(on?"Your fleet and gear loadouts are on the website":"Removed from the website. They stay on this PC");
      else toast(r.error||"Couldn't change it. Try again");
      renderDetail(); return; }
    if(a==="acctopen"){ S.acct=await api().account_open_page(); return; }
    if(a==="acctcancel"){ S.acct=await api().account_cancel(); renderDetail(); return; }
    if(a==="acctlink"){ toast("Linking your UEX name…"); S.acct=await api().account_link_now(); renderDetail();
      toast(S.acct.uex?`Linked to ${S.acct.uex}`:"Couldn't link it: check your UEX Secret Key above"); return; }
    if(a==="acctsignout"){ S.acct=await api().account_sign_out(); renderDetail(); toast("Signed out of your Quantum account on this PC"); return; }
    if(a==="commask"){ S.commAsk=true; renderDetail(); return; }
    if(a==="commcancel"){ S.commAsk=false; renderDetail(); return; }
    if(a==="commoff"||a==="common"){ S.commAsk=false; S.communityStatus=null; renderDetail();
      const r=await api().set_community_enabled(a==="common"); S.communityStatus=r; S.bk=undefined; S.ownerAsked=false;
      toast(a==="commoff"?"Community features are off. Quantum uses UEX's data alone":r.ok?"Community features are on and connected":"Community features are on, but the server didn't answer yet");
      renderDetail(); if(a==="common") setTimeout(()=>ownerCheck().catch(()=>{}),3000); return; }
    if(a==="communitysave"){ const r=await api().set_community_url($("s-community").value); S.communityStatus=r; S.communityDraft=undefined;
      toast(!r.url?"Community prices off":r.ok?"Community prices connected":"Saved, but the server didn't answer"); renderDetail(); return; }
    if(a==="updcheck"){ if(S.updChecking) return; S.updChecking=true; S.updNote=""; renderDetail();
      const [st]=await Promise.all([api().update_status(true), new Promise(r=>setTimeout(r,700))]);   // long enough to see
      S.updChecking=false; S.qVersion=st.current;
      if(st.latest?.available){ S.updNote=`Quantum ${st.latest.version} is available`; await api().update_skip(""); renderUpdateBar(true); toast(S.updNote); }
      else { S.updNote=st.latest?.error?"Couldn't reach GitHub just now":`Up to date · checked ${new Date().toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})}`;
        toast(st.latest?.error?"Couldn't reach GitHub just now":`You have the latest version (${st.current})`); }
      renderDetail(); return; }
    if(a==="drsecret"){ if(!S.live?.log?.uex_token){ toast("Enter your UEX Bearer Token first, then your Secret Key"); $("s-uex")?.focus(); return; }
      const v=$("s-drsecret").value.trim(); if(!v) return toast("Paste the secret key first");
      const r=await api().dr_set_secret(v); if(r.ok===false){ toast(r.error); if(r.need==="token") $("s-uex")?.focus(); return; } S.drHasSecret=r.has_secret; S.drSecretDraft=""; S.bk=undefined; S.keyStat=undefined; S.ownerAsked=false; setTimeout(()=>ownerCheck().catch(()=>{}),3000); toast("Datarunner secret key saved"); renderDetail(); drRefreshAfterKey(); return; }
    if(a==="bkdel"){ if(!await qConfirm({title:"Delete your backup?",text:"It's removed from the Quantum server, and this PC stops backing up. What's on this PC stays.",ok:"Delete backup",danger:true})) return;
      S.bkBusy="del"; renderDetail(); const r=await api().backup_delete(); S.bkBusy=null;
      toast(r.ok?"Backup deleted from the server. Backups are off for this PC":r.error); S.bk=await api().backup_status(); renderDetail(); return; }
    if(a==="bkon"){ S.bk=await api().backup_enable(); toast("Backups are on again"); renderDetail(); return; }
    if(a==="bknow"||a==="bkrestore"){ S.bkBusy=a==="bknow"?"save":"restore"; renderDetail();
      const r=a==="bknow"?await api().backup_now(true):await api().backup_restore(); S.bkBusy=null;
      if(a==="bknow") toast(r.ok?"Backed up":"Backup failed: "+(r.error||r.status));
      else { toast(r.ok?(r.added?`Restored ${r.summary}`:"Nothing was missing: you're up to date"):r.error); if(r.ok&&r.added) await afterRestore(); }
      S.bk=await api().backup_status(); renderDetail(); return; }
    if(a==="drsecretclear"){ const r=await api().dr_set_secret(""); S.drHasSecret=r.has_secret; S.drSecretDraft=""; toast("Datarunner secret key removed"); renderDetail(); drRefreshAfterKey(); return; }
    if(a==="uexclear"){ await api().set_uex_token(""); S.bk=undefined; S.uexDraft=""; S.uexStat=null; toast("UEX token removed"); await poll(); renderDetail(); return; }
    if(a==="navpreview"){ const r=await api().preview_nav_overlay(); toast(r.ok?"Click into Star Citizen: the guide shows for 15 seconds, turning":"Couldn't show it"); return; }
    if(a==="knpreview"){ const r=await api().preview_kill_notice(); toast(r.ok?"Click into Star Citizen now: the death notice shows for 10 seconds":r.error); return; }
    if(a==="ccpreview"){ const r=await api().preview_city_clock(S.live?.city_clock?.in_city||"New Babbage"); toast(r.ok?"Click into Star Citizen now: the clock shows for 15 seconds":r.error); return; }
    if(a==="testkey"){ await api().test_autoloc(5); toast("Click into Star Citizen now. Sending in 5 seconds"); setTimeout(()=>{ poll().then(renderDetail); },7000); }
}
// ---- A place's commodity stock: the Commodities button on the card of a place with a commodity terminal shows
// what each terminal there buys and sells, with stock and how long ago each price was reported (UEX, with newer
// Quantum datarunner reports laid over it)
async function loadTradePlaces(){ if(S.tradePlaces!==undefined||!S.live?.log?.uex_token||Date.now()-(S.tradePlacesTry||0)<60000) return;
  S.tradePlaces=null; S.tradePlacesTry=Date.now();
  let r; try{ r=await api().uex_trade_places(); }catch(e){ r=null; }
  if(!r?.ok){ S.tradePlaces=undefined; if(S.selected?.kind==="loc") renderDetail(); return; }   // tried again next time a card opens
  S.tradePlaces=new Set(r.places); if(rsMode()==="search") rsRender(); if(S.selected?.kind==="loc") renderDetail(); }   // (any card: it may be showing "Loading services")
async function toggleStock(place){ if(S.stock?.place===place&&S.stock.kind==="commodity"){ closeStock(); return renderDetail(); }
  S.stock={kind:"commodity",place,data:null,side:S.stockSide||"all",q:"",sort:S.stockSort||"name"}; renderDetail(); stockRender();
  const [r]=await Promise.all([api().uex_place_stock(place).catch(e=>({ok:false,error:String(e)})),stockCommodities()]);
  if(S.stock?.place!==place) return; S.stock.data=r; stockRender(); }
function closeStock(){ S.stock=null; const P=$("stk-panel"); if(P){ P.classList.remove("show"); P.innerHTML=""; } }
// UEX's commodity list (kind and picture name for each), as the Commodities tab has it
async function stockCommodities(){ if(S.mk) return; try{ const c=await api().uex_commodities(); if(c.ok&&!S.mk){ S.mk=c.items; S.mkByName=Object.fromEntries(c.items.map(x=>[x.name.toLowerCase(),x])); } }catch(e){} }
function stockPrice(x,side){ if(!x) return `<div><span class="lab">${side==="buy"?"Buy":"Sell"}</span><span class="none">—</span></div>`; const a=drAge(x.at);
  return `<div class="${side}" title="${esc([x.status_name&&`Stock: ${x.status_name}`,x.community?"Reported by a Quantum datarunner, newer than UEX's":"",x.at?`Reported ${agoTs(x.at)}`:"No report time"].filter(Boolean).join(" · "))}">
    <span class="lab">${side==="buy"?"Buy":"Sell"}</span><b>${Math.round(x.price).toLocaleString()}<small>aUEC</small></b>
    <i>${x.scu!=null?`${Number(x.scu).toLocaleString()} SCU`:esc(x.status_name||"")}</i><i class="${a.c}">${x.community?"⚡ ":""}${x.at?agoTs(x.at):"age unknown"}</i></div>`; }
function stockRender(){ const P=$("stk-panel"), st=S.stock; if(!P) return; if(!st){ return closeStock(); }
  if(st.kind==="shop") return shopRender();
  if(st.kind==="hospital") return hospitalRender();
  if(st.kind==="wikelo") return wkShopRender();
  if(st.kind==="svcpage"&&typeof svcPageRender==="function") return svcPageRender();
  P.classList.add("show"); const L=S.locMap[st.place], r=st.data;
  const head=`<div class="stk-top"><div><h2>Commodities at ${esc(st.place)}</h2><div class="sub">${esc(L?`${TYPES[L.type]?.one||"Place"}${locWhere(L)}`:"")}${r?.ok&&r.terminals.length>1?` · ${r.terminals.length} terminals`:""}</div></div>
    <button class="btn small ghost close" data-stkclose="1" aria-label="Close">✕ Close</button></div>`;
  if(!r){ P.innerHTML=head+qLoader("Loading prices…"); return stockWire(P); }
  if(!r.ok){ P.innerHTML=head+`<div class="note">${esc(r.error||"Couldn't load the prices")}</div>`; return stockWire(P); }
  if(!r.terminals.length){ P.innerHTML=head+`<div class="empty">UEX has no commodity terminal here.</div>`; return stockWire(P); }
  const all=r.terminals.flatMap(t=>t.rows), nBuy=all.filter(i=>i.buy).length, nSell=all.filter(i=>i.sell).length;
  const newest=Math.max(0,...r.terminals.map(t=>t.updated||0))||null, oldest=Math.min(...r.terminals.map(t=>t.oldest||Infinity));
  const q=st.q.trim().toLowerCase(), info=i=>S.mk?.find(c=>c.id===i.id_commodity)||S.mkByName?.[i.name.toLowerCase()]||null;
  const keep=i=>(st.side==="all"||(st.side==="buy"?i.buy:i.sell))&&(!q||`${i.name} ${info(i)?.kind||""}`.toLowerCase().includes(q));
  const at=i=>Math.max(i.buy?.at||0,i.sell?.at||0);
  const by={name:(a,b)=>a.name.localeCompare(b.name),buy:(a,b)=>(a.buy?.price??9e12)-(b.buy?.price??9e12)||a.name.localeCompare(b.name),
    sell:(a,b)=>(b.sell?.price??-1)-(a.sell?.price??-1)||a.name.localeCompare(b.name),fresh:(a,b)=>at(b)-at(a)||a.name.localeCompare(b.name)}[st.sort]||((a,b)=>a.name.localeCompare(b.name));
  const card=i=>{ const c=info(i);
    return `<div class="stk-card" data-mkopen="${esc(i.name)}" title="Open ${esc(i.name)} in Commodities: every place that trades it"><div class="ph" data-pic="${esc(c?.wiki||i.name)}">${phCard("commodity")}</div>
      <div class="bd"><div class="nm"><b>${esc(i.name)}</b>${c?.kind?`<span>${esc(c.kind)}</span>`:""}${c?.illegal?`<span style="color:#ffb454">illegal</span>`:""}</div>
        <div class="stk-px${st.side==="all"?"":" one"}">${st.side!=="sell"?stockPrice(i.buy,"buy"):""}${st.side!=="buy"?stockPrice(i.sell,"sell"):""}</div></div></div>`; };
  P.innerHTML=head+statBlock([{label:"For sale here",value:String(nBuy)},{label:"Bought here",value:String(nSell)},{label:"Newest report",value:newest?agoTs(newest):"None"}],
      oldest<Infinity&&newest&&newest-oldest>86400?[{label:"Oldest price here",value:agoTs(oldest)}]:[])
    +`<div class="stk-tools"><input class="search" data-stkq="1" placeholder="Search commodities here" value="${esc(st.q)}" autocomplete="off" spellcheck="false">
      <div class="stk-seg">${[["all","All"],["buy","Buy"],["sell","Sell"]].map(([k,t])=>`<button data-stkside="${k}" class="${st.side===k?"on":""}">${t}</button>`).join("")}</div>
      <select class="field" data-stksort="1">${[["name","A–Z"],["buy","Cheapest to buy"],["sell","Best to sell"],["fresh","Most recently reported"]].map(([v,t])=>`<option value="${v}" ${st.sort===v?"selected":""}>${t}</option>`).join("")}</select></div>`
    +r.terminals.map(t=>{ const rows=t.rows.filter(keep).sort(by), a=drAge(t.updated);
      return `<div class="stk-th"><b>${esc(t.name)}</b>${t.updated?`<span class="${a.c}" style="${a.c==="a0"?"color:#57e39b":a.c==="a2"?"color:#f2c14e":a.c==="a3"?"color:#ff8a5c":""}">updated ${esc(agoTs(t.updated))}</span>`:`<span>no reports yet</span>`}
          ${t.autoload?`<span>auto-load</span>`:""}${t.max_box?`<span>boxes up to ${t.max_box} SCU</span>`:""}<span>${rows.length} ${rows.length===1?"commodity":"commodities"}</span></div>
        ${rows.length?`<div class="stk-grid">${rows.map(card).join("")}</div>`:`<div class="muted" style="font-size:13px;padding:2px">${q?"Nothing here matches.":st.side==="buy"?"Nothing for sale at this terminal.":st.side==="sell"?"This terminal doesn't buy anything.":"No prices on UEX for this terminal yet."}</div>`}`; }).join("")
    +`<div class="uex-credit" style="margin-top:18px">Prices are reported by players at <a data-ext="https://uexcorp.space">UEX</a>${all.some(i=>i.buy?.community||i.sell?.community)?" (⚡ newer reports from Quantum datarunners)":""} and can be off; check the terminal before you buy. Age colours: green under a day, yellow up to 3 days, orange older. Click a commodity for every place that trades it.</div>`;
  stockWire(P); fillPictures(P); }
// A price too wide for its column (big prices side by side in All, big ship prices) shrinks until it fits, "aUEC"
// included. On shop cards the report age moves under the price when there isn't room beside it.
function fitPrices(P){ for(const b of P.querySelectorAll(".stk-px b, .stk-card .pr b")){ b.style.fontSize="";
    let px=parseFloat(getComputedStyle(b).fontSize)||15; while(b.scrollWidth>b.clientWidth+0.5&&px>9){ px-=0.5; b.style.fontSize=px+"px"; } } }
window.addEventListener("resize",()=>{ const P=$("stk-panel"); if(P?.classList.contains("show")) fitPrices(P); });
// ---- Place cards scale with the window: below full height, the whole card (and the Piracy Reports window) is zoomed
// down by one factor, so a smaller window shows more of the card before it scrolls. The factor comes from the map's
// height alone, never from what's in the card, so every place's card is the same size at the same window size.
const DETAIL_REF_H=1040, DETAIL_MIN_Z=0.7;
function detailFit(){ const d=$("detail"), w=$("mapwrap"); if(!d||!w) return; const H=w.clientHeight; if(!H) return;
  const z=Math.max(DETAIL_MIN_Z,Math.min(1,H/DETAIL_REF_H)), k=z.toFixed(3);
  if(d.dataset.z!==k){ d.dataset.z=k; d.style.zoom=k; document.documentElement.style.setProperty("--dz",k); }
  d.style.maxHeight=Math.floor((H-32)/z)+"px"; }         // (zoom scales px too: this keeps it inside the map)
window.addEventListener("resize",detailFit);
if(window.ResizeObserver&&$("mapwrap")) new ResizeObserver(detailFit).observe($("mapwrap"));
detailFit();
function stockWire(P){
  requestAnimationFrame(()=>fitPrices(P));
  P.onclick=e=>{ const x=e.target.closest("[data-ext]"); if(x) openUrl(x.dataset.ext); };
  P.querySelector("[data-stkclose]")?.addEventListener("click",()=>{ closeStock(); renderDetail(); });
  for(const b of P.querySelectorAll("[data-stkside]")) b.onclick=()=>{ S.stock.side=S.stockSide=b.dataset.stkside; stockRender(); };
  const so=P.querySelector("[data-stksort]"); if(so) so.onchange=()=>{ S.stock.sort=S.stockSort=so.value; stockRender(); };
  const q=P.querySelector("[data-stkq]"); if(q){ let t; q.oninput=()=>{ S.stock.q=q.value; clearTimeout(t); t=setTimeout(()=>{ const pos=q.selectionStart; stockRender(); const n=$("stk-panel").querySelector("[data-stkq]"); if(n){ n.focus(); n.setSelectionRange(pos,pos); } },220); }; } }
// ---- A place's shops: the service tiles (Buy Armor, Buy Clothing, Buy Weapons, ship weapons, Food Court,
// Clinic, Vehicle Services…) open the same kind of window as Commodities, with what the shops there sell
// (UEX's item prices: app.uex_place_shop), on the group that tile is about. The other groups are a click away.
// A service's tile -> the groups of things it's about (the first one the place has opens)
// Ship components and ship weapons come before the vehicle dealers: "Buy Ship Components" and "Buy Ship Weapons" start
// with "Buy Ship" too, and were taken for dealers (their tiles lit up with Buy Vehicles, and opened the vehicles)
const SVC_SHOP=[[/rent|rental/i,["rentals"]],[/ship component/i,["components"]],[/ship weapon|vehicle weapon/i,["shipweapons"]],[/(buy|purchase|sell)\w* (ships?|vehicles?)\b(?! *(components?|weapons?|items?|parts?))|vehicle (sales|dealer)|ship (sales|dealer|showroom)|showroom/i,["vehicles"]],[/armou?r/i,["armor"]],[/cloth|apparel|fashion/i,["clothing"]],
  [/weapon|gun ?shop|armory/i,["weapons"]],[/food|restaurant|bar\b|drink|cafe|diner/i,["food"]],[/clinic|hospital|medical|pharmacy/i,["medical"]],
  [/gadget|tool|mining equipment/i,["gadgets"]]];
// The wiki's one "Buy Ship Items and Weapons" is shown as two tiles, ship weapons and ship components (only the
// ones UEX lists there, once that's known). A shop UEX lists that no amenity covers gets its tile too.
const SHOP_TILE={armor:"Buy Armor",clothing:"Buy Clothing",weapons:"Buy Weapons",shipweapons:"Buy Ship Weapons",components:"Buy Ship Components",vehicles:"Buy Vehicles",rentals:"Rent Vehicles"};
function placeAmenities(list,place){ const have=place&&S.shopPlaces?.[place], out=[];
  // a place built into an asteroid (Levski, in Delamar) has no garage: nothing drives there
  const rock=S.bodyMap?.[S.locMap?.[place]?.body]?.kind==="asteroid";
  for(const a of list){ if(rock&&/^garage\b/i.test(a)) continue;
    if(/^habitations?\b|^habs?\b/i.test(a)) continue;      // every station has habs now, so the tile said nothing

    if(/ship items and weapons/i.test(a)){ const both=["shipweapons","components"], keep=have&&both.some(g=>have.includes(g))?both.filter(g=>have.includes(g)):both;
      for(const g of keep) out.push(SHOP_TILE[g]); }
    // "Buy and Rent Vehicles" (Area18, Lorville, Orison, Levski…) is two counters: a Rent Vehicles tile and a
    // Buy Vehicles tile, each with its own icon and window (before, it showed as one tile next to a Buy Vehicles)
    else if(/\b(buy|purchase)\b.*\brent|\brent\b.*\b(buy|purchase)\b/i.test(a)&&/vehicle|ship/i.test(a)) out.push(SHOP_TILE.rentals,SHOP_TILE.vehicles);
    else out.push(a); }
  if(have){ const covered=new Set(out.flatMap(a=>{ const h=SVC_SHOP.find(([rx])=>rx.test(a)); return h?h[1]:[]; }));
    for(const g of Object.keys(SHOP_TILE)) if(have.includes(g)&&!covered.has(g)) out.push(SHOP_TILE[g]); }
  // Wikelo's emporiums: his shop is always there, whether or not a player has reported it (a plain "Shops" is his too)
  if(isWikelo(S.locMap?.[place])&&!out.some(a=>/wikelo/i.test(a))){ const k=out.findIndex(a=>/^\s*(shops?|shopping|stores?)\s*$/i.test(a));
    if(k>=0) out[k]="Wikelo's Shop"; else out.push("Wikelo's Shop"); }
  return [...new Set(out)]; }
function shopGroupFor(service,place){ const have=S.shopPlaces?.[place];
  // A plain "Shops" (the wiki's word at People's Service Stations and other small stops): every shop UEX lists
  // here, each under its own name, with what it sells. With nothing listed yet, the window says so.
  if(/^\s*(shops?|shopping|stores?|shopping area|shopping centre|shopping center)\s*$/i.test(service)) return "all";
  const hit=SVC_SHOP.find(([rx])=>rx.test(service));
  // Buy Vehicles opens its window even when UEX hasn't matched a dealer to this place yet (Ashland): it then says
  // what UEX does or doesn't list, rather than the tile doing nothing
  if(hit?.[1][0]==="vehicles"&&S.shopPlaces) return "vehicles";
  // UEX's list of which shops each place has isn't in yet (the icons show before it now): the tile opens its own kind
  // of shop all the same, and the shop window says what UEX has there once it answers
  if(!S.shopPlaces) return hit?hit[1][0]:null;
  if(!have) return null; return hit?hit[1].find(g=>have.includes(g))||null:null; }
async function loadShopPlaces(){ if(S.shopPlaces!==undefined||!S.live?.log?.uex_token||Date.now()-(S.shopPlacesTry||0)<60000) return;
  S.shopPlaces=null; S.shopPlacesTry=Date.now();
  let r; try{ r=await api().uex_shop_places(); }catch(e){ r=null; }
  if(!r?.ok){ S.shopPlaces=undefined; if(S.selected?.kind==="loc") renderDetail(); return; }
  S.shopPlaces=r.places; S.shopGroups=r.groups; S.fuelPlaces=r.fuel||{}; if(rsMode()==="search") rsRender(); if(S.selected?.kind==="loc") renderDetail(); }
async function toggleShop(place,group){ const st=S.stock;
  if(st?.kind==="shop"&&st.place===place){ if(st.group===group){ closeStock(); return renderDetail(); } st.group=group; st.q=""; renderDetail(); return shopRender(); }
  S.stock={kind:"shop",place,group,data:null,q:"",sort:S.shopSort||"name"}; renderDetail(); shopRender();
  let r; try{ r=await api().uex_place_shop(place); }catch(e){ r={ok:false,error:String(e)}; }
  if(S.stock?.place!==place||S.stock.kind!=="shop") return; S.stock.data=r; shopRender();
  // The Gear tabs these shops' things are in, for their stats and a link to their page (loaded quietly)
  const tabs=[...new Set((r.shops||[]).flatMap(s=>s.items.flatMap(i=>SHOP_GEAR_TABS[i.group]||[])))];
  await Promise.all(tabs.map(t=>glData(t).catch(()=>[]))); if(S.stock?.data===r) shopRender(); }
// A group's Gear tab (stats and the item's page), when it has one
const SHOP_GEAR_TAB={armor:"armor",clothing:"clothing",weapons:"weapons",gadgets:"gadgets",food:"consumables",medical:"consumables"};
// Every Gear tab a shop group's things can be in: UEX's "weapons" are guns but also their magazines, optics and
// barrels (Gear › Attachments), grenades and knives (Utility, Gadgets). Looking only in Weapons, and only for the
// exact name or the one uuid kept for an item, left most of a Buy Weapons shop without a link to its page.
const SHOP_GEAR_TABS={armor:["armor"],clothing:["clothing"],weapons:["weapons","attachments","utility","gadgets"],gadgets:["gadgets","utility"],food:["consumables"],medical:["consumables"]};
const SHOP_GEAR_KIND=new Set(["armor","clothing","weapons","gadgets","food","medical"]);
// names compared without case, quotes, dashes or spaces ("P4-AR Rifle" = "p4ar rifle"), and loosely without the
// kind of thing at the end ("Arclight Pistol" = "Arclight", "Karna Rifle Magazine" = "Karna Magazine" isn't)
const gearKey=n=>String(n||"").toLowerCase().replace(/[^a-z0-9]+/g,"");
const GEAR_NOUN=/\s+(rifle|pistol|smg|shotgun|lmg|sniper(\s+rifle)?|assault\s+rifle|launcher|knife|grenade|scattergun|repeater)$/i;
const gearLoose=n=>gearKey(String(n||"").replace(/[“”"'‘’]/g,"").trim().replace(GEAR_NOUN,""));
const SHOP_IDX=new WeakMap();
function shopIndex(L){ let ix=SHOP_IDX.get(L); if(ix) return ix; ix={uuid:new Map(),name:new Map(),loose:new Map()};
  for(const g of L){ for(const u of [g.uuid,...(g.alias_uuids||[])]) if(u) ix.uuid.set(String(u).toLowerCase(),g);
    const k=gearKey(g.name); if(k&&!ix.name.has(k)) ix.name.set(k,g);
    const l=gearLoose(g.name); if(l) ix.loose.set(l,ix.loose.has(l)&&ix.loose.get(l)!==g?null:g); }     // null: two share it
  SHOP_IDX.set(L,ix); return ix; }
function shopGear(i){ const tabs=SHOP_GEAR_TABS[i.group]; if(!tabs) return null;
  const u=i.uuid?String(i.uuid).toLowerCase():"", k=gearKey(i.name), l=gearLoose(i.name);
  for(const pass of ["uuid","name","loose"]) for(const tab of tabs){ const L=grState(tab).data?.items; if(!L) continue; const ix=shopIndex(L);
    const g=pass==="uuid"?(u&&ix.uuid.get(u)):pass==="name"?ix.name.get(k):(l&&ix.loose.get(l));
    if(g) return {tab,g}; }
  return null; }
function shopRender(){ const P=$("stk-panel"), st=S.stock; if(!P||st?.kind!=="shop") return;
  P.classList.add("show"); const L=S.locMap[st.place], r=st.data, gname=Object.fromEntries(S.shopGroups||r?.groups||[]);
  const head=`<div class="stk-top"><div><h2>${esc(gname[st.group]||"Shops")} at ${esc(st.place)}</h2><div class="sub">${esc(L?`${TYPES[L.type]?.one||"Place"}${locWhere(L)}`:"")}${r?.ok&&r.shops.length?` · ${r.shops.length} shop${r.shops.length===1?"":"s"}`:""}</div></div>
    <button class="btn small ghost close" data-stkclose="1" aria-label="Close">✕ Close</button></div>`;
  if(!r){ P.innerHTML=head+qLoader("Loading what's sold here…"); return shopWire(P); }
  if(!r.ok){ P.innerHTML=head+`<div class="note">${esc(r.error||"Couldn't load the shops")}</div>`; return shopWire(P); }
  const all=r.shops.flatMap(s=>s.items), count={}; for(const i of all) count[i.group]=(count[i.group]||0)+1;
  const groups=(r.groups||[]).filter(([k])=>count[k]);
  const q=st.q.trim().toLowerCase(), keep=i=>(st.group==="all"||i.group===st.group)&&(!q||`${i.name} ${i.category} ${i.section}`.toLowerCase().includes(q));
  const shown=all.filter(keep), dates=shown.map(i=>i.at).filter(Boolean), newest=dates.length?Math.max(...dates):null, oldest=dates.length?Math.min(...dates):null;
  const prices=shown.map(i=>i.price);
  const by={name:(a,b)=>a.name.localeCompare(b.name),cheap:(a,b)=>a.price-b.price||a.name.localeCompare(b.name),dear:(a,b)=>b.price-a.price||a.name.localeCompare(b.name),
    fresh:(a,b)=>(b.at||0)-(a.at||0)||a.name.localeCompare(b.name)}[st.sort]||((a,b)=>a.name.localeCompare(b.name));
  // A vehicle for rent: its picture, maker, cargo and crew, the price per day, and its page in Vehicles
  const rentCard=i=>{ const a=drAge(i.at), facts=[i.scu?`${Number(i.scu).toLocaleString()} SCU`:"",i.crew?`crew ${(typeof crewText==="function"&&crewText(i.crew))||i.crew}`:"",i.pad?`${padLabel(i.pad)} pad`:""].filter(Boolean).join(" · ");
    return `<div class="stk-card shop rent" data-vhopen="${esc(i.vid)}" title="Open the ${esc(i.name)} in Vehicles"><div class="ph">${i.photo?`<img src="${esc(i.photo)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">`:phCard("vehicle")}</div>
      <div class="bd"><div class="nm"><b>${esc(i.name)}</b></div><div class="cat">${esc([i.maker,i.category].filter(Boolean).join(" · "))}</div>${facts?`<div class="key">${esc(facts)}</div>`:""}
        <div class="pr"><b>${Math.round(i.price).toLocaleString()}<small>${i.per==="day"?"aUEC / day":"aUEC"}</small></b><i class="${a.c}" title="${i.at?`Price reported ${agoTs(i.at)}`:"No report time"}">${i.at?agoTs(i.at):"age unknown"}</i></div></div></div>`; };
  const card=i=>{ if(i.group==="rentals"||i.group==="vehicles") return rentCard(i); const m=shopGear(i), G=m&&GEAR[m.tab], a=drAge(i.at), ship=i.group==="components"||i.group==="shipweapons";
    const link=m?`data-shopgear="${esc(m.tab)}|${esc(m.g.uuid||m.g.name)}" title="Open ${esc(i.name)} in Gear"`:ship&&i.cat?`data-shopcp="${esc(i.cat)}|${esc(i.id)}" title="Open ${esc(i.name)} in Components"`:"";
    const img=m?.g?.image;
    return `<div class="stk-card shop${link?"":" nolink"}" ${link}><div class="ph" ${img?"":SHOP_GEAR_KIND.has(i.group)?`data-gpic="${esc(i.name)}"`:`data-pic="${esc(i.name)}"`}>${img?`<img src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer">`:phCard(ship?"component":"commodity")}</div>
      <div class="bd"><div class="nm"><b>${esc(i.name)}</b></div><div class="cat">${esc([m?.g?.maker,i.category||gname[i.group]].filter(Boolean).join(" · "))}</div>
        ${G&&G.key(m.g)?`<div class="key">${esc(G.key(m.g))}</div>`:""}
        <div class="pr"><b>${Math.round(i.price).toLocaleString()}<small>aUEC</small></b><i class="${a.c}" title="${i.at?`Price reported ${agoTs(i.at)}`:"No report time"}">${i.at?agoTs(i.at):"age unknown"}</i></div></div></div>`; };
  P.innerHTML=head+statBlock([{label:st.group==="rentals"?"For rent":"For sale",value:String(shown.length)},{label:"Prices",value:prices.length?(Math.min(...prices)===Math.max(...prices)?`${Math.round(prices[0]).toLocaleString()} aUEC`:`${shortMoney(Math.min(...prices))} to ${shortMoney(Math.max(...prices))}`):"—"},{label:"Newest report",value:newest?agoTs(newest):"None"}],
      oldest&&newest&&newest-oldest>86400?[{label:"Oldest price here",value:agoTs(oldest)}]:[])
    +(groups.length>1||st.group==="all"?`<div class="stk-chips">${[["all","Everything"],...groups].map(([k,t])=>`<button data-shopg="${k}" class="${st.group===k?"on":""}">${esc(t)}<b>${k==="all"?all.length:count[k]}</b></button>`).join("")}</div>`:"")
    +`<div class="stk-tools"><input class="search" data-stkq="1" placeholder="${st.group==="rentals"?"Search vehicles for rent here":st.group==="vehicles"?"Search vehicles for sale here":"Search what's sold here"}" value="${esc(st.q)}" autocomplete="off" spellcheck="false">
      <select class="field" data-stksort="1">${[["name","A–Z"],["cheap","Price: low to high"],["dear","Price: high to low"],["fresh","Most recently reported"]].map(([v,t])=>`<option value="${v}" ${st.sort===v?"selected":""}>${t}</option>`).join("")}</select></div>`
    +(!all.length?`<div class="empty">${st.group==="vehicles"?`UEX has no vehicle sales listed at ${esc(st.place)} yet. The Vehicles tab shows where each ship is sold.`:"UEX has nothing listed for sale here yet."}</div>`
      :r.shops.map(s=>{ const rows=s.items.filter(keep).sort(by); if(!rows.length) return ""; const a=drAge(s.updated);
        return `<div class="stk-th"><b>${esc(s.name)}</b>${s.updated?`<span style="${a.c==="a0"?"color:#57e39b":a.c==="a2"?"color:#f2c14e":a.c==="a3"?"color:#ff8a5c":""}">updated ${esc(agoTs(s.updated))}</span>`:""}<span>${rows.length} ${st.group==="rentals"||st.group==="vehicles"?"vehicle":"item"}${rows.length===1?"":"s"}</span></div>
          <div class="stk-grid">${rows.map(card).join("")}</div>`; }).join("")||`<div class="muted" style="font-size:13px;padding:6px 2px">${q?"Nothing here matches.":`No ${esc((gname[st.group]||"items").toLowerCase())} for sale here on UEX.`}</div>`)
    +`<div class="uex-credit" style="margin-top:18px">Prices are reported by players at <a data-ext="https://uexcorp.space">UEX</a> and can be off; check the shop before you buy. Age colours: green under a day, yellow up to 3 days, orange older. ${st.group==="rentals"?" Rental prices are for one day.":""} Click an item for its full page.</div>`;
  shopWire(P); fillGearPictures(P); fillPictures(P); }
function shopWire(P){
  requestAnimationFrame(()=>fitPrices(P));
  P.onclick=e=>{ const x=e.target.closest("[data-ext]"); if(x) return openUrl(x.dataset.ext);
    const gg=e.target.closest("[data-shopgear]"); if(gg){ const [tab,id]=gg.dataset.shopgear.split("|"); const t=document.querySelector(`.tab[data-tab="${tab}"]`); if(!t) return; t.click();
      setTimeout(()=>{ const st=grState(tab); if(tab==="armor") st.view="items"; if(st.data) grOpenItem(tab,id,null); },250); return; }
    const cp=e.target.closest("[data-shopcp]"); if(cp){ const ref=cp.dataset.shopcp; document.querySelector('.tab[data-tab="components"]')?.click();
      (async()=>{ for(let k=0;k<40&&!S.cpCats;k++) await new Promise(r=>setTimeout(r,250)); if(S.cpCats) openCpPart(ref); })(); return; } };
  P.querySelector("[data-stkclose]")?.addEventListener("click",()=>{ closeStock(); renderDetail(); });
  for(const b of P.querySelectorAll("[data-shopg]")) b.onclick=()=>{ S.stock.group=b.dataset.shopg; shopRender(); renderDetail(); };
  const so=P.querySelector("[data-stksort]"); if(so) so.onchange=()=>{ S.stock.sort=S.shopSort=so.value; shopRender(); };
  const q=P.querySelector("[data-stkq]"); if(q){ let t; q.oninput=()=>{ S.stock.q=q.value; clearTimeout(t); t=setTimeout(()=>{ const pos=q.selectionStart; shopRender(); const n=$("stk-panel").querySelector("[data-stkq]"); if(n){ n.focus(); n.setSelectionRange(pos,pos); } },220); }; } }
// ---- A place's Hospital / Clinic tile: the hospital itself (its name, picture and description from the Star Citizen
// Wiki data: Empire Health Services at Area18, Orison General, Maria Pure of Heart…), what your Game.log said while
// you were there (checking in at the Patient Check-In console, the room or bed you were given, an imprint set) and
// what its pharmacy sells (UEX's Medical items at the place). Same window as Commodities and the shops.
const HOSP_RX=/hospital|clinic|medical cent|medbay/i;
async function toggleHospital(place){ if(S.stock?.kind==="hospital"&&S.stock.place===place){ closeStock(); return renderDetail(); }
  S.stock={kind:"hospital",place,info:null,shop:null}; renderDetail(); hospitalRender();
  const st=S.stock, hasUex=!!S.live?.log?.uex_token;
  const [info,shop]=await Promise.all([api().hospital_info(place).catch(e=>({ok:false,error:String(e)})),
    hasUex?api().uex_place_shop(place).catch(e=>({ok:false,error:String(e)})):Promise.resolve({ok:false,nouex:true})]);
  if(S.stock!==st) return; st.info=info; st.shop=shop; hospitalRender();
  if(shop?.ok&&(shop.shops||[]).some(s=>s.items.some(i=>i.group==="medical"))){ await glData("consumables").catch(()=>[]); if(S.stock===st) hospitalRender(); } }
function hospitalRender(){ const P=$("stk-panel"), st=S.stock; if(!P||st?.kind!=="hospital") return;
  P.classList.add("show"); const L=S.locMap[st.place], info=st.info, f=info?.facilities?.[0];
  const amen=(S.svcCache[st.place]?.amenities||[]).find(a=>HOSP_RX.test(a))||"Hospital", what=/clinic/i.test(amen)?"Clinic":"Hospital";
  const head=`<div class="stk-top"><div><h2>${esc(f?.name||`${what} at ${st.place}`)}</h2><div class="sub">${esc(what)} · ${esc(st.place)}${L?esc(locWhere(L)):""}</div></div>
    <button class="btn small ghost close" data-stkclose="1" aria-label="Close">✕ Close</button></div>`;
  if(!info){ P.innerHTML=head+qLoader(`Loading the ${what.toLowerCase()}…`); return shopWire(P); }
  // the hospital: picture, description, its page on the wiki (a second one at the place, if there is, below it)
  const fac=(info.facilities||[]).map((x,k)=>`<div class="hosp-hero${x.image?"":" noimg"}">${x.image?`<div class="hosp-ph"><img src="${esc(x.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.remove()"></div>`:""}
      <div class="hosp-bd">${k?`<b class="hosp-nm">${esc(x.name)}</b>`:""}${x.description?`<p>${esc(x.description.replace(/^(?:LOCATION:)?[^\n]*(?:Stanton|Pyro|Nyx) System\s*\n+/,"")).replace(/\n+/g,"<br>")}</p>`:""}
        <div class="hosp-svc">${["Patient check-in","Medical beds and treatment","Regeneration (set your imprint here)","Pharmacy"].map(t=>`<span>${t}</span>`).join("")}</div>
        ${x.url?`<div class="credit">Info: <a data-ext="${esc(x.url)}">Star Citizen Wiki API</a> (CC BY-SA 4.0)</div>`:""}</div></div>`).join("")
    ||`<div class="muted" style="font-size:13px;padding:2px">The game data doesn't name the ${what.toLowerCase()} here.</div>`;
  // your check-ins here, from Game.log
  const V=info.visits||[];
  // Only shown once there's something: the current game build writes nothing to Game.log for checking in, the room
  // or bed you're given, or setting your imprint (no notification, no location change), so for now it's empty for
  // everyone. The log reader still looks for those lines (gamelog.RE_MEDICAL) in case a patch starts logging them.
  const visits=V.length?`<div class="stk-th"><b>Your visits here</b><span>from your Game.log</span></div><div class="hosp-log">${V.map(v=>`<div class="hosp-v">${v.room?`<span class="hosp-room">${esc(v.room)}</span>`:""}<span class="hosp-t">${esc(v.text)}</span><i>${esc(agoTs(v.at))}</i></div>`).join("")}</div>`:"";
  // the pharmacy
  const sh=st.shop, meds=sh?.ok?(sh.shops||[]).map(s=>({...s,items:s.items.filter(i=>i.group==="medical")})).filter(s=>s.items.length):[];
  const medCard=i=>{ const m=shopGear(i), a=drAge(i.at), img=m?.g?.image, link=m?`data-shopgear="${esc(m.tab)}|${esc(m.g.uuid||m.g.name)}" title="Open ${esc(i.name)} in Consumables"`:"";
    return `<div class="stk-card shop${link?"":" nolink"}" ${link}><div class="ph" ${img?"":`data-gpic="${esc(i.name)}"`}>${img?`<img src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer">`:phCard("commodity")}</div>
      <div class="bd"><div class="nm"><b>${esc(i.name)}</b></div><div class="cat">${esc([m?.g?.maker,i.category||"Medical"].filter(Boolean).join(" · "))}</div>
        <div class="pr"><b>${Math.round(i.price).toLocaleString()}<small>aUEC</small></b><i class="${a.c}" title="${i.at?`Price reported ${agoTs(i.at)}`:"No report time"}">${i.at?agoTs(i.at):"age unknown"}</i></div></div></div>`; };
  const n=meds.reduce((k,s)=>k+s.items.length,0);
  const pharm=`<div class="stk-th"><b>Pharmacy</b><span>${sh?.ok?`${n} item${n===1?"":"s"} · prices from UEX`:"prices from UEX"}</span></div>`
    +(!sh?qLoader("Loading the pharmacy…"):sh.nouex?`<div class="note">Connect UEX in Settings to see what the pharmacy here sells and for how much.</div>`
      :!sh.ok?`<div class="note">${esc(sh.error||"Couldn't load the pharmacy")}</div>`
      :!meds.length?`<div class="muted" style="font-size:13px;padding:2px">UEX has no medical items listed for sale at ${esc(st.place)} yet.</div>`
      :meds.map(s=>`<div class="hosp-shop"><span>${esc(s.name)}</span></div><div class="stk-grid">${[...s.items].sort((a,b)=>a.name.localeCompare(b.name)).map(medCard).join("")}</div>`).join(""));
  P.innerHTML=head+fac+visits+pharm+(meds.length?`<div class="uex-credit" style="margin-top:18px">Prices are reported by players at <a data-ext="https://uexcorp.space">UEX</a> and can be off; check the shop before you buy. Click an item for its page in Consumables.</div>`:"");
  shopWire(P); fillGearPictures(P); }
// "Is something inaccurate?" at the foot of a place's card: the position (sent with a /showlocation), its
// services (which listed ones aren't there, what's missing) or anything else. Services and the rest go to the
// team as a report (the same inbox as Report a bug), tagged with the place. Kept in S.fix so the card can redraw.
function fixHtml(L,readingHere){
  const F=S.fix?.name===L.name?S.fix:(S.fix={name:L.name,open:false,tab:L.fixable?"pos":"svc",not:new Set(),text:"",sent:null});
  const tabs=[L.fixable?["pos","Position"]:null,["svc","Services"],["else","Something else"]].filter(Boolean);
  const svc=placeAmenities(S.svcCache[L.name]?.amenities||[],L.name).map(a=>a.replace(/ *[(]?(XL|S|M|L)[)]?$/i,""));
  if(S.tradePlaces?.has(L.name)) svc.push("Commodities");
  const body=F.sent===F.tab?`<div class="fix-ok">Thanks, it's with the team. They check reports and fix the data for everyone.</div>`
    :F.tab==="pos"?`<div class="muted fix-p">Go to ${esc(L.name)} (${L.kind==="surface"?"land or stand right at it":"dock there"}), type <b>/showlocation</b> in game chat and press <b>Send the right position</b>.
        It moves on your map straight away, and for every Quantum user once another datarunner's reading agrees. Trusted datarunners' corrections count at once.</div>
      <button class="btn small primary" data-a="fixpos" ${readingHere?"":`disabled title="Needs a /showlocation taken here in the last 15 minutes"`}>Send the right position</button>`
    :F.tab==="svc"?`${svc.length?`<div class="muted fix-p">Tap any listed here that this place doesn't have:</div>
        <div class="fix-chips">${[...new Set(svc)].map(a=>`<button type="button" class="fix-chip${F.not.has(a)?" on":""}" data-fixnot="${esc(a)}" aria-pressed="${F.not.has(a)}">${esc(a)}</button>`).join("")}</div>`:""}
      <textarea class="field" id="fix-text" rows="2" maxlength="1000" placeholder="${svc.length?"Anything missing or wrong? (optional)":"What services does it have, or what's wrong?"}">${esc(F.text)}</textarea>
      <button class="btn small primary" data-a="fixsend" ${F.not.size||F.text.trim().length>=5?"":"disabled"}>Send report</button>`
    :`<textarea class="field" id="fix-text" rows="3" maxlength="1000" placeholder="What's wrong? The name, the description, the picture, prices…">${esc(F.text)}</textarea>
      <button class="btn small primary" data-a="fixsend" ${F.text.trim().length>=5?"":"disabled"}>Send report</button>`;
  return `<details class="fixpos" ${F.open?"open":""}><summary>${L.fixed?`<span style="color:#9fe0b4">Position corrected by ${L.fixed==="mine"?"you":"Quantum datarunners"}</span> · `:""}Is something inaccurate?</summary>
    <div class="seg-mini fix-tabs" role="tablist">${tabs.map(([k,t])=>`<button type="button" role="tab" class="${F.tab===k?"on":""}" aria-selected="${F.tab===k}" data-fixtab="${k}">${t}</button>`).join("")}</div>
    <div class="fix-body">${body}</div></details>`; }
async function fixSend(){ const F=S.fix, L=S.locMap[F.name]; if(!F||!L) return;
  const where=`${L.name} (${L.type||L.kind}${L.body?", "+L.body:""}, ${L.system||S.system})`;
  const msg=F.tab==="svc"?`[Place report: services] ${where}\n${F.not.size?`Not there: ${[...F.not].join(", ")}\n`:""}${F.text.trim()?`Note: ${F.text.trim()}`:""}`
    :`[Place report] ${where}\n${F.text.trim()}`;
  const r=await api().send_bug_report(msg.trim()); if(!r.ok) return toast(r.error);
  F.sent=F.tab; F.not=new Set(); F.text=""; renderDetail(); }
function renderDetail(){ holdRedraw("detail",renderDetailNow); }
function renderDetailNow(){
  const d=$("detail"), sel=S.selected;
  if(S.stock&&(sel?.kind!=="loc"||sel.name!==S.stock.place)) closeStock();
  if(sel?.kind!=="settings"){ S.bugSent=false; S.bugOpen=false; }      // Settings closed: back to "Report a bug" next time
  if(!sel){ d.classList.remove("show"); return; }
  const live=S.live, t=now();
  d.classList.toggle("set-view",sel.kind==="settings");
  if(sel.kind==="settings"){ const a=S.live?.autoloc||{};
    const keys=["","F5","F6","F7","F8","F9","F10","F11","F12"];
    const when=a.last_sent?new Date(a.last_sent*1000).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit",second:"2-digit"}):"never";
    const lg=S.live?.log||{}, cl=lg.cleared;
    const inSys=S.bodies.filter(b=>b.system===S.system&&b.alignable), done=inSys.filter(b=>b.aligned_now??b.calibrated).length;
    const keyOpts=(cur,other)=>keys.map(k=>`<option value="${k}" ${k===cur?"selected":""} ${k&&k===other?"disabled":""}>${k||"Off"}${k&&k===other?" (used)":""}</option>`).join("");
    d.innerHTML=`<button class="close" aria-label="Close">×</button><h2>Settings</h2>
      <div class="set-ver"><div class="v"><b title="${S.qBuild?`Build ${esc(S.qBuild)}`:""}">Quantum ${esc(S.qVersion||"")}</b><span class="muted">${esc(S.updNote||"")}</span></div>
        <button class="btn small ghost upd-btn" data-a="updcheck" ${S.updChecking?"disabled":""}>${S.updChecking?`<span class="spin-sm"></span>Checking…`:"Check for updates"}</button></div>
      <div class="sub" style="margin-top:6px">Help</div>
      <div class="note" style="margin:4px 0 12px">${S.bugSent?`<span style="color:#9fe0b4">Thanks! Your bug report was sent.</span> <a data-a="bugopen" style="cursor:pointer;text-decoration:underline">Send another</a>`
        :!S.bugOpen?`<div class="row"><span>Something to report?</span><span class="spacer"></span><button class="btn small" data-a="bugopen">Send a report</button></div>`
        :`<label class="k" for="s-bugmsg" style="display:block;font-weight:600;font-size:12.5px;margin:0 2px 5px">What happened?</label>
          <textarea class="field" id="s-bugmsg" rows="5" maxlength="5000" style="width:100%;resize:vertical" placeholder="What you did, what you expected, and what happened instead" oninput="S.bugMsg=this.value">${esc(S.bugMsg||"")}</textarea>
          <label class="k" for="s-bugcontact" style="display:block;font-weight:600;font-size:12.5px;margin:10px 2px 5px">How can we reach you? <span class="muted" style="font-weight:400">(optional: Discord, email…)</span></label>
          <input class="field" id="s-bugcontact" maxlength="200" style="width:100%" value="${esc(S.bugContact||"")}" oninput="S.bugContact=this.value" autocomplete="off">
          <label class="row" style="gap:8px;cursor:pointer;margin-top:10px"><input type="checkbox" id="s-buglog" ${S.bugLog?"checked":""} onchange="S.bugLog=this.checked"> Attach my latest Game.log</label>
          <div class="muted" style="font-size:12px;margin:3px 0 0 24px">Helps us see what the game was doing. Only the newest part of the log is sent (up to about 3.5 MB of text). Your Windows user name and any IP addresses or email addresses in it are hidden first. It's only seen by the Quantum team and deleted after 60 days.</div>
          <div class="row" style="gap:6px;margin-top:8px"><button class="btn small primary" data-a="bugsend" ${S.bugBusy?"disabled":""}>${S.bugBusy?"Sending…":"Send"}</button><button class="btn small ghost" data-a="bugcancel">Cancel</button></div>`}</div>
      <div class="sub">Game.log</div>
      <div class="note" style="margin:4px 0 12px"><div class="row"><span class="dot ${lg.status==="watching"?"on":"warn"}"></span><b>${lg.status==="watching"?"Reading Game.log":"Looking for Game.log (found automatically when the game starts)"}</b><span class="spacer"></span><button class="btn small ghost" data-a="logchange">Change</button></div>
        <div class="path" style="word-break:break-all;color:var(--dim);font-size:12px;margin-top:4px">${esc(lg.path||"Browse to …\\StarCitizen\\LIVE\\Game.log")}</div>
        <label class="row" style="gap:8px;margin-top:8px;cursor:pointer"><input type="checkbox" id="s-clearlog" ${lg.clear_on_start?"checked":""}> Clear Game.log when Quantum starts</label>
        ${cl?`<div class="muted" style="font-size:12px;margin-top:4px">${cl.ok?`Cleared at startup (${(cl.bytes/1048576).toFixed(1)} MB).`:`Not cleared at startup: ${esc(cl.reason)}.`}</div>`:""}</div>
      ${typeof tlSettingsHtml==="function"?tlSettingsHtml():""}
      ${navSettingsHtml()}
      ${inSys.length&&done<inSys.length?`<div class="sub">Alignment</div>
      <div class="note row" style="margin:4px 0 12px"><span class="dot ${done?"on":""}"></span><span><b>${done}</b> of ${inSys.length} aligned in ${esc(S.system)}${done<inSys.length&&inSys.some(b=>b.calibrated&&b.aligned_now===false)?` <span class="muted">· the rest are from before the last game update</span>`:""}</span><span class="spacer"></span><button class="btn small ghost" data-a="openalign">Open</button></div>`:""}
      <div class="sub">Quantum API</div>
      <div class="note" style="margin:4px 0 12px">
        ${(()=>{ if(S.communityStatus&&S.live?.server&&S.live.server.ok!==S.communityStatus.ok) S.communityStatus={...S.communityStatus,ok:!!S.live.server.ok,error:S.live.server.error};
          const c=S.communityStatus; if(c===undefined){ S.communityStatus=null; api().community_status().then(x=>{ S.communityStatus=x; renderDetail(); }); }
          const on=c?c.enabled!==false&&!!c.url:true, st=!c?"checking":!on?"off":c.ok?"ok":"offline";
          return `<div class="st-label"><b>Quantum server</b>${connPill(st,st==="offline"?"Offline":null,c?.error)}</div>
          <div class="muted" style="font-size:12px;margin-top:6px;line-height:1.5">Community prices, photos, backups, planet alignment, station location alignment.
            ${on?`Community pricing updates will reflect within seconds when submitted from verified users, marked with ${IC_BOLT}.${st==="offline"?" The server can't be reached right now, so UEX's data is used alone until it's back.":""}`
              :"Community features are off: Quantum uses UEX's data alone."}</div>
          ${S.commAsk?`<div class="comm-warn"><b>Turn off community features?</b>
              <div>Quantum will use UEX's data alone. Without them you won't have:</div>
              <ul><li><b>Backups</b> of your fleet, loadouts, waypoints, planned routes and mapped stations</li>
                <li>The <b>most up-to-date prices</b>: reports from verified Quantum datarunners show within seconds, long before UEX's review</li>
                <li><b>Community pictures</b> of ships, components and commodities, and sending your own</li>
                <li><b>Datarunning through Quantum</b>: your reports still go to UEX, but they won't reach other Quantum users, count toward your profile, rank or leaderboard spot, or unlock Quantum's datarunner jobs</li>
                <li><b>Shared planet alignments</b> and <b>station positions</b> other datarunners found</li></ul>
              <div class="row" style="gap:6px;justify-content:flex-end;flex-wrap:wrap"><button class="btn small" data-a="commcancel">Keep them on</button><button class="btn small danger" data-a="commoff">Turn off community features</button></div></div>`
            :`<div class="row" style="gap:6px;margin-top:8px">${on?`<button class="btn small ghost" data-a="commask">Disable community features</button>`
              :`<button class="btn small primary" data-a="common">Enable community features</button>`}</div>`}`; })()}</div>
      <div class="sub">Map look</div>
      <div class="note" style="margin:4px 0 12px"><div class="row" style="gap:8px;flex-wrap:wrap"><span>Orbit line colour</span><span class="spacer"></span>
        <span class="orbit-sw">${ORBIT_PRESETS.map(([c,n])=>`<button type="button" data-orbitc="${c}" class="${c===S.orbitColor?"on":""}" title="${n}" style="background:${c}" onclick="setOrbitColor('${c}')"></button>`).join("")}</span>
        <input type="color" id="s-orbitc" value="${S.orbitColor}" title="Any colour" oninput="setOrbitColor(this.value,false)" onchange="setOrbitColor(this.value)">
        ${S.orbitColor!==ORBIT_DEFAULT?`<button class="btn small ghost" type="button" onclick="setOrbitColor(ORBIT_DEFAULT);renderDetail()">Reset</button>`:""}</div>
        ${WX_KEYS.map(([k,l])=>`<label class="row" style="gap:8px;margin-top:8px;cursor:pointer"><input type="checkbox" ${wxDefault(k)?"checked":""} onchange="setWxDefault('${k}',this.checked)"> ${l} in 3D cities</label>`).join("")}
        <div class="muted" style="font-size:12px;margin-top:4px">Off by default. Turn one on to have it showing every time you fly down to a city; the 3D city panel can still switch it for that visit.</div></div>
      <div class="sub">Placards</div>
      <div class="note" style="margin:4px 0 12px">${(()=>{ const cp=cardPrefs(), sel=(w,list,cur)=>`<select class="field" style="width:auto" onchange="setCardPref('${w}',this.value);this.title=this.selectedOptions[0].dataset.tip||''">${list.map(([k,l,tip])=>`<option value="${k}" data-tip="${esc(tip)}" ${k===cur?"selected":""}>${esc(l)}</option>`).join("")}</select>`;
          return `<div class="muted" style="font-size:12px;margin:0 0 10px;line-height:1.5">A location's placard is the info card for that place (services, prices, fuel and more). Quantum can open it for you when you arrive somewhere and close it when you leave. It opens just once each time you arrive, so it won't keep popping back up while you're still there. At a city, it opens the spaceport's card.</div>
          <div class="setgrid">
          <span class="k">Open the placard</span>${sel("open",CARD_OPEN,cp.open)}
          <span class="k">Close the placard</span>${sel("close",CARD_CLOSE,cp.close)}</div>
          <div style="margin-bottom:12px"></div>`; })()}
        <div style="margin-bottom:8px">Fuel prices look</div>
        <div class="fu-pick">${FUEL_STYLES.map(([k,n])=>`<button type="button" data-fuelstyle="${k}" class="${k===S.fuelStyle?"on":""}" aria-pressed="${k===S.fuelStyle}" onclick="setFuelStyle('${k}')">
          <div class="fu-prev">${fuelHtml([{what:"Quantum Fuel",price:1800},{what:"Hydrogen Fuel",price:800}],k)}</div><span>${n}${k===FUEL_DEFAULT?` <span class="muted">(default)</span>`:""}</span></button>`).join("")}</div></div>
      <div class="sub">Map controls</div>
      <div class="note" style="margin:4px 0 12px">${(()=>{ const P=S.camPrefs;
        const act=(k)=>`<select class="field" onchange="setCamPref('${k}',this.value);this.title=CAM_ACTIONS.find(x=>x[0]===this.value)?.[2]||''" title="${esc(CAM_ACTIONS.find(x=>x[0]===P[k])?.[2]||"")}">${CAM_ACTIONS.map(([a,l,d])=>`<option value="${a}" title="${esc(d)}" ${P[k]===a?"selected":""}>${l}</option>`).join("")}</select>`;
        const rng=(k,min,max,step,fmt)=>`<span class="row" style="gap:8px"><input type="range" min="${min}" max="${max}" step="${step}" value="${P[k]}" style="flex:1"
            oninput="setCamPref('${k}',this.value);this.nextElementSibling.textContent=(${fmt})(+this.value)"><span class="muted" style="min-width:44px;text-align:right">${({orbitSpeed:v=>Math.round(v*100)+"%",panSpeed:v=>Math.round(v*100)+"%",zoomStep:v=>"×"+v.toFixed(2),heightStep:v=>"×"+v.toFixed(2)})[k](P[k])}</span></span>`;
        const chk=(k,l)=>`<label class="row" style="gap:8px;cursor:pointer;margin-top:4px"><input type="checkbox" ${P[k]?"checked":""} onchange="setCamPref('${k}',this.checked)"> ${l}</label>`;
        return `<div class="muted" style="font-size:12px;margin:0 0 10px">Choose what each mouse button does on the map, how fast it moves and which way. The controls work the same in space, round a station and on the ground; on the ground the view always stays upright. Scroll to zoom.</div>
        <div class="setgrid"><span class="k">Orbit in space</span><select class="field" onchange="setCamPref('spaceOrbit',this.value)">
            <option value="free" ${P.spaceOrbit!=="turntable"?"selected":""}>Free (trackball)</option>
            <option value="turntable" ${P.spaceOrbit==="turntable"?"selected":""}>Turntable</option></select>
          ${CAM_INPUTS.map(([k,l])=>`<span class="k">${l}</span>${act(k)}`).join("")}
          <div class="muted" style="grid-column:1/-1;font-size:12px;line-height:1.5;margin:2px 0 6px"><b style="color:var(--ink)">Orbit in space</b>: Free turns the view the way you drag on screen, in any direction; Turntable spins round the system's up axis and keeps the picture level (from above, like a steering wheel). On the ground, orbit always stays level.<br>${CAM_ACTIONS.filter(x=>x[2]).map(([,l,d])=>`<b style="color:var(--ink)">${l}</b>: ${d}.`).join("<br>")}</div>
          <span class="k">Orbit speed</span>${rng("orbitSpeed",0.25,3,0.05,"v=>Math.round(v*100)+'%'")}
          <span class="k">Pan speed</span>${rng("panSpeed",0.25,3,0.05,"v=>Math.round(v*100)+'%'")}
          <span class="k">Scroll to zoom in on</span><select class="field" onchange="setCamPref('zoomTo',this.value)">
            <option value="cursor" ${P.zoomTo!=="you"?"selected":""}>The mouse cursor</option>
            <option value="you" ${P.zoomTo==="you"?"selected":""}>Your location</option></select>
          <span class="k">Scroll zoom step</span>${rng("zoomStep",1.05,2,0.01,"v=>'×'+v.toFixed(2)")}
          <span class="k">Raise / lower step (Q / E)</span>${rng("heightStep",1.02,1.5,0.01,"v=>'×'+v.toFixed(2)")}</div>
        ${chk("invertX","Invert orbit left / right")}${chk("invertY","Invert orbit up / down")}${chk("invertZoom","Invert scroll zoom")}
        <div class="row" style="gap:6px;margin-top:8px"><span class="muted" style="font-size:12px">Keys: Q / E (Page Down / Up) raise and lower, hold Shift for bigger steps · F fits the system · R the route · Y zooms to you and follows.</span><span class="spacer"></span>
          <button class="btn small ghost" type="button" onclick="resetCamPrefs();renderDetail()">Reset to defaults</button></div>`; })()}</div>
      <div class="sub">Map performance</div>
      <div class="note" style="margin:4px 0 12px"><div class="row" style="gap:8px"><span>Map frame rate</span><span class="spacer"></span>
        <select class="field" id="s-fps" onchange="setMapFps(this.value)" style="width:auto">${[[30,"30 fps"],[60,"60 fps"],[0,"Monitor refresh rate"]].map(([v,l])=>`<option value="${v}" ${S.fpsMax===v?"selected":""}>${l}</option>`).join("")}</select></div>
        <div class="muted" style="font-size:12px;margin-top:6px">When there is no movement on the map frames are 30 fps, 10 fps when Quantum isn't in focus, and 0 fps when hidden under the game or under a full-page tab. This is to reduce load on your system.</div></div>
      ${(()=>{ const cc=S.live?.city_clock; if(!cc) return "";
        return `<div class="sub">Location Clock Overlay</div>
      <div class="note" style="margin:4px 0 12px">
        <div class="muted" style="font-size:12px;margin:0 0 10px">${cc.available?"The location clock overlay displays the name of the location and local time at the location when you land or spawn at certain locations. Space stations and gateways have no local time, so they show just their name.":"The location clock overlay only works on Windows."}</div>
        <div class="setgrid">
          <span class="k">Show local time</span><select class="field" id="s-ccmode">${[["off","Off"],["5","On arrival, 5 seconds"],["10","On arrival, 10 seconds"],["15","On arrival, 15 seconds"],["city","On, while at location"]].map(([v,l])=>`<option value="${v}" ${cc.mode===v?"selected":""}>${l}</option>`).join("")}</select>
          <span class="k">Position</span><select class="field" id="s-ccpos">${[["top","Top"],["upper","Upper third"],["center","Center"],["bottom","Lower third"],["top-right","Upper right"],["bottom-right","Lower right"],["custom","Custom (drag to place)"]].map(([v,l])=>`<option value="${v}" ${cc.position===v?"selected":""}>${l}</option>`).join("")}</select>
          <span class="k">Size</span><select class="field" id="s-ccsize">${[["large","Large"],["medium","Medium (3/4)"],["small","Small (1/2)"]].map(([v,l])=>`<option value="${v}" ${(cc.size||"large")===v?"selected":""}>${l}</option>`).join("")}</select>
          <span class="k">Show again</span><select class="field" id="s-ccagain" title="The city is known as you fly in. Show the clock again when you get there">${[["seat","When I leave the pilot seat"],["hangar","When my hangar is assigned"],["both","Both"],["none","Never"]].map(([v,l])=>`<option value="${v}" ${(cc.again||"seat")===v?"selected":""}>${l}</option>`).join("")}</select>
          <span class="k">Clock</span><select class="field" id="s-cch24"><option value="1" ${cc.h24?"selected":""}>24-hour</option><option value="0" ${cc.h24?"":"selected"}>12-hour</option></select>
          <span class="k">Show at</span><select class="field" id="s-ccwhere" data-cclook="where">${[["cities","Main Cities"],["all","All Major Locations"]].map(([v,l])=>`<option value="${v}" ${(cc.where||"cities")===v?"selected":""}>${l}</option>`).join("")}</select>
          <span class="k">Layout</span><select class="field" id="s-ccstyle" data-cclook="style">${[["full","Name, time and planet line"],["compact","Name and time"],["time","Time only"]].map(([v,l])=>`<option value="${v}" ${(cc.style||"full")===v?"selected":""}>${l}</option>`).join("")}</select>
          <span class="k">Opacity</span><select class="field" id="s-ccop" data-cclook="opacity">${[100,85,70,55].map(v=>`<option value="${v}" ${(cc.opacity||100)===v?"selected":""}>${v}%</option>`).join("")}</select>
        </div>
        <div class="cc-colors" role="radiogroup" aria-label="Clock color">${[["blue","#50b4ff"],["amber","#ff9628"],["green","#28d278"],["white","#e6ebf2"],["red","#f03c3c"],["purple","#965aff"]].map(([k,c])=>`<button type="button" class="cc-sw${(cc.color||"blue")===k?" on":""}" data-cccolor="${k}" style="--sw:${c}" role="radio" aria-checked="${(cc.color||"blue")===k}" title="${k[0].toUpperCase()+k.slice(1)}"></button>`).join("")}<span class="muted" style="font-size:12px;margin-left:6px">Colour</span></div>
        <div class="cc-place"><div class="muted" style="font-size:12px;margin:2px 0 6px">${cc.position==="custom"?"Drag the clock to where you want it on your screen. It snaps to the centre line (hold Alt to place it freely).":"Where it shows on your screen. Drag it to place it yourself: it snaps to the centre line."}</div>
          <div class="cc-scr" id="cc-scr"><img id="cc-drag" alt="Location clock" draggable="false" hidden></div></div>
        <div class="row" style="gap:6px;margin-top:8px"><span class="spacer"></span><button class="btn small ghost" data-a="ccpreview" ${cc.available?"":"disabled"}>Preview in game</button></div></div>`; })()}
      ${(()=>{ const kn=S.live?.kill_notice; if(!kn) return "";
        return `<div class="sub">Death Notice Overlay</div>
      <div class="note" style="margin:4px 0 12px">
        <div class="muted" style="font-size:12px;margin:0 0 10px">${kn.available?"Shows who killed you (or that your ship was destroyed) over the game when you die, from your Game.log. When the game doesn't say who, it shows You died.":"The death notice overlay only works on Windows."}</div>
        <div class="setgrid">
          <span class="k">Show "You were killed by"</span><select class="field" id="s-knmode">${[["off","Off"],["5","When I die, 5 seconds"],["10","When I die, 10 seconds"],["15","When I die, 15 seconds"],["30","When I die, 30 seconds"]].map(([v,l])=>`<option value="${v}" ${kn.mode===v?"selected":""}>${l}</option>`).join("")}</select>
          <span class="k">Position</span><select class="field" id="s-knpos">${[["top","Top"],["upper","Upper third"],["center","Center"],["bottom","Lower third"],["top-right","Upper right"],["bottom-right","Lower right"],["custom","Custom (drag to place)"]].map(([v,l])=>`<option value="${v}" ${kn.position===v?"selected":""}>${l}</option>`).join("")}</select>
          <span class="k">Size</span><select class="field" id="s-knsize">${[["large","Large"],["medium","Medium (3/4)"],["small","Small (1/2)"]].map(([v,l])=>`<option value="${v}" ${(kn.size||"medium")===v?"selected":""}>${l}</option>`).join("")}</select>
          <span class="k">Details</span><select class="field" data-knlook="detail" ${kn.style==="compact"?'disabled title="This design shows the name only"':""}>${KN_DETAILS.map(([v,l])=>`<option value="${v}" ${(kn.detail||"name")===v?"selected":""}>${l}</option>`).join("")}</select>
          <span class="k">Opacity</span><select class="field" data-knlook="opacity">${[100,85,70,55].map(v=>`<option value="${v}" ${(kn.opacity||100)===v?"selected":""}>${v}%</option>`).join("")}</select>
        </div>
        <div class="muted" style="font-size:12px;margin:10px 0 0">Design: click one to use it</div>
        <div class="nav-looks kn-looks">${KN_LOOKS.map(([k,t,dsc])=>`<button type="button" class="nav-look kn-look${(kn.style||"full")===k?" on":""}" data-knstyle="${k}" aria-pressed="${(kn.style||"full")===k}" title="${esc(t)}: ${esc(dsc)}"><img alt="${esc(t)}" data-knimg="${k}" ${S.knTiles?.imgs?.[k]?`src="${S.knTiles.imgs[k]}"`:""}><span class="kn-cap"><b>${t}</b><small>${dsc}</small></span></button>`).join("")}</div>
        <div class="cc-colors" role="radiogroup" aria-label="Death notice color">${[["red","#f03c3c"],["amber","#ff9628"],["white","#e6ebf2"],["blue","#50b4ff"],["green","#28d278"],["purple","#965aff"]].map(([k,c])=>`<button type="button" class="cc-sw${(kn.color||"red")===k?" on":""}" data-kncolor="${k}" style="--sw:${c}" role="radio" aria-checked="${(kn.color||"red")===k}" title="${k[0].toUpperCase()+k.slice(1)}"></button>`).join("")}<span class="muted" style="font-size:12px;margin-left:6px">Colour</span></div>
        <div class="cc-place"><div class="muted" style="font-size:12px;margin:2px 0 6px">Where it shows on your screen. Drag it to place it yourself: it snaps to the centre line (hold Alt to place it freely).</div>
          <div class="cc-scr" id="kn-scr"><img id="kn-drag" alt="Death notice" draggable="false" hidden></div></div>
        <div class="row" style="gap:6px;margin-top:8px"><span class="spacer"></span><button class="btn small ghost" data-a="knpreview" ${kn.available?"":"disabled"}>Preview in game</button></div>
</div>`; })()}
      <div class="sub">Hotkeys</div>
      <div class="note set-box" style="margin:4px 0 12px">
      ${a.available===false?`<div class="muted" style="margin-bottom:8px">Hotkeys only work on Windows.</div>`:""}
      <div class="setgrid">
        <span class="k">Show / hide Quantum</span><select class="field" id="s-hotkey">${keyOpts(a.hotkey,a.loc_hotkey)}</select>
        <span class="k">Type /showlocation</span><select class="field" id="s-lochotkey">${keyOpts(a.loc_hotkey,a.hotkey)}</select>
        <span class="k">Terminal screenshot</span><select class="field" id="s-shothotkey">${keys.map(k=>`<option value="${k}" ${k===(a.shot_hotkey||"")?"selected":""} ${k&&(k===a.hotkey||k===a.loc_hotkey)?"disabled":""}>${k||"Off"}${k&&(k===a.hotkey||k===a.loc_hotkey)?" (used)":""}</option>`).join("")}</select>
        <span class="k">Open chat with</span><select class="field" id="s-chat"><option value="enter" ${a.open_chat!=="none"?"selected":""}>Enter (default)</option><option value="none" ${a.open_chat==="none"?"selected":""}>Nothing, chat is already open</option></select>
        <span class="k" title="Your game key that shows / hides the chat window. Quantum won't type /showlocation while you've hidden chat">Game's chat show/hide key</span><select class="field" id="s-chatkey">${keys.map(k=>`<option value="${k}" ${k===(a.chat_key??"F12")?"selected":""} ${k&&(k===a.hotkey||k===a.loc_hotkey||k===a.shot_hotkey)?"disabled":""}>${k?k+(k==="F12"?" (game default)":""):"Off, don't check"}${k&&(k===a.hotkey||k===a.loc_hotkey||k===a.shot_hotkey)?" (used)":""}</option>`).join("")}</select>
        <span class="k" title="Your game key that switches between first- and third-person (F4 by default). Automatic /showlocations wait a little while you're in third-person">Game's camera view key</span><select class="field" id="s-viewkey">${["","F4",...keys.filter(Boolean)].map(k=>`<option value="${k}" ${k===(a.view_key??"F4")?"selected":""} ${k&&(k===a.hotkey||k===a.loc_hotkey||k===a.shot_hotkey||k===a.chat_key)?"disabled":""}>${k?k+(k==="F4"?" (game default)":""):"Off, don't check"}</option>`).join("")}</select>
      </div>
      <div class="muted" style="font-size:12px;margin:12px 0 6px">Automatic /showlocation</div>
      <label class="row" style="gap:8px;cursor:pointer"><input type="checkbox" id="s-autoqt" ${a.auto?.after_qt?"checked":""}> After a quantum jump ends</label>
      <label class="row" style="gap:8px;cursor:pointer;margin-top:4px"><input type="checkbox" id="s-autoatmo" ${a.auto?.atmo?"checked":""}> When I enter a planet's or moon's atmosphere</label>
      <label class="row" style="gap:8px;cursor:pointer;margin-top:4px" title="The reading is pinned on the map with a skull, so you can find your body and gear. Clear it from the status line when you're not going back. A /showlocation you type yourself while downed marks it too"><input type="checkbox" id="s-autodeath" ${a.auto?.death!==false?"checked":""}> When I'm downed or killed (marks where on the map)</label>
      <div class="muted" style="font-size:12px;margin-top:4px">Quantum types /showlocation for you when the above settings are checked. Please see the safeguards below, which can be disabled if you run into problems.</div>
      ${a.pending?`<div class="muted" style="font-size:12px;margin-top:6px">Waiting to type /showlocation: <b>${esc(a.pending.why||"checking")}</b></div>`:""}
      ${checksHtml(a)}
      <div class="muted" style="font-size:12px;margin-top:8px">The game still sees your hotkeys, so pick keys that aren't bound in game.</div>
      ${afkHtml(a)}</div>
      <div class="sub">Notifications</div>
      <div class="note set-box" id="nt-set" style="margin:4px 0 12px">${typeof ntSettingsHtml==="function"?ntSettingsHtml():""}</div>
      <div class="sub">Window</div>
      <div class="note set-box" style="margin:4px 0 12px"><div class="muted" style="font-size:12px;margin-bottom:8px">Title bar</div>
        <div class="win-pick">${[["quantum","Quantum Theme",`<div class="wp-bar wp-q"><span class="wp-logo"></span><b>QUANTUM</b><span class="wp-sp"></span><i></i><i></i><i class="x"></i></div>`],
          ["windows","Windows",`<div class="wp-bar wp-w"><span class="wp-ico"></span><b>Quantum</b><span class="wp-sp"></span><i>&#8211;</i><i>&#9633;</i><i>&#10005;</i></div>`]]
          .map(([k,label,bar])=>`<button type="button" class="wp-opt${(S.winStyle?.style||"quantum")===k?" on":""}" data-winstyle="${k}" ${S.winStyle?.available===false?"disabled":""} aria-pressed="${(S.winStyle?.style||"quantum")===k}">
            <div class="wp-prev">${bar}<div class="wp-body"><span class="wp-rail"></span><span class="wp-side"></span><span class="wp-map"></span></div></div><span class="wp-l">${label}</span></button>`).join("")}</div>
        ${S.winStyle&&(S.winStyle.style==="quantum")!==S.winStyle.active?`<div class="wp-note">Please restart Quantum for the changes to take effect.</div>`:""}</div>
      <div class="note set-box" style="margin:4px 0 12px"><div class="muted" style="font-size:12px;margin-bottom:8px">Button style</div>
        <div class="bs-pick" role="radiogroup" aria-label="Button style">${BTN_STYLES.map(([k,label,sub])=>{ const on=btnStyle()===k;
          return `<div class="bs-opt${on?" on":""}" data-bspick="${k}" role="radio" aria-checked="${on}" tabindex="0"><div class="bs-l"><b>${esc(label)}</b><span>${esc(sub)}</span></div>
            <div class="bs-pv" ${k?`data-bs="${k}"`:""} aria-hidden="true"><span class="btn small primary">Plan route</span><span class="btn small">Map</span><span class="btn small ghost">Swap</span>
              <span class="tab" aria-selected="true">Route</span><span class="tab" aria-selected="false">Waypoints</span><span class="fchip" aria-pressed="true">All</span><span class="fchip" aria-pressed="false">Cities</span></div></div>`; }).join("")}</div></div>
      ${S.launcher?.available===false?"":`<div class="note set-box" style="margin:4px 0 12px"><label class="row" style="gap:8px;cursor:pointer"><input type="checkbox" id="s-launchbtn" ${launcherBtnOn()?"checked":""} onchange="setLauncherBtn(this.checked)"> Show the RSI Launcher button</label>
        <div class="muted" style="font-size:12px;margin-top:6px">Beside Settings at the foot of the sidebar: <b>Start Launcher</b> opens the RSI Launcher, and it shows <b>Launcher Running</b> while it's open.</div></div>`}
      <div class="sub">Sidebar</div>
      <div class="note set-box" id="rail-set" style="margin:4px 0 12px">${railSetHtml()}</div>
      <div class="sub">Log</div>
      <div class="note set-box" style="margin:4px 0 12px"><div class="align-list" style="max-height:150px">${(a.events||[]).slice().reverse().map(e=>`<div class="a" style="grid-template-columns:62px 1fr"><span class="s">${new Date(e.t*1000).toLocaleTimeString([], {hour:"2-digit",minute:"2-digit",second:"2-digit"})}</span><span>${esc(e.text)}</span></div>`).join("")||'<div class="muted">Nothing yet. Press a hotkey in game, then look here.</div>'}</div></div>`;
    const save=async()=>{
      await api().set_autoloc($("s-hotkey").value, 0, $("s-chat").value, $("s-lochotkey").value, $("s-chatkey").value, $("s-viewkey").value);
      await poll(); renderStatus(); renderDetail(); toast("Saved"); };
    for(const id of ["s-hotkey","s-lochotkey","s-chat","s-chatkey","s-viewkey"]) $(id).onchange=save;
    const autoSave=async()=>{ await api().set_auto_showloc($("s-autoqt").checked,$("s-autoatmo").checked,$("s-autodeath")?.checked); await poll(); toast("Saved"); };
    for(const id of ["s-autoqt","s-autoatmo","s-autodeath"]) if($(id)) $(id).onchange=autoSave;
    const afkSave=async(on)=>{ const st=await api().set_antiafk($("s-afkkey").value,$("s-afkact").value,$("s-afkfocus").checked,on); await poll(); renderDetail();
      if(on!==undefined) toast(st.afk.on?"Anti-AFK on: a harmless input every 1 to 4 minutes while Star Citizen is open":"Anti-AFK off"); };
    for(const id of ["s-afkkey","s-afkact","s-afkfocus"]) if($(id)) $(id).onchange=()=>afkSave();
    if($("s-cammin")) $("s-cammin").onchange=async e=>{ const r=await api().set_cam_min_hold(+e.target.value); await poll(); renderDetail(); toast(r?.ok?"Saved":(r?.error||"Couldn't save")); };
    for(const b of d.querySelectorAll("[data-resetstate]")) b.onclick=async()=>{ b.disabled=true;
      const r=await api().reset_typing_state(b.dataset.resetstate); await poll(); renderDetail();
      toast(r?.ok?`Reset: ${r.done||"back to the defaults"}`:(r?.error||"Couldn't reset")); };
    if($("s-chatrelearn")) $("s-chatrelearn").onclick=async()=>{ await api().forget_chat_box(); await poll(); renderDetail();
      toast("Chat window forgotten: Quantum learns it again from the next /showlocations"); };
    for(const el of document.querySelectorAll("[data-guard]")) el.onchange=async()=>{
      await api().set_typing_guards({[el.dataset.guard]:el.checked}); await poll(); renderDetail(); toast("Saved"); };
    if($("s-afktoggle")) $("s-afktoggle").onclick=()=>afkSave(!(S.live?.autoloc?.afk?.on));
    $("s-shothotkey").onchange=async e=>{ const r=await api().dr_set_hotkey(e.target.value); await poll(); renderDetail();
      toast(r.shot_hotkey?`${r.shot_hotkey} takes a terminal screenshot for your UEX report`:"Screenshot key off"); };
    const ccSave=async()=>{ if(!$("s-ccmode")) return; S.ccImg=null; S.ccPos=null; await api().set_city_clock($("s-ccmode").value,$("s-ccpos").value,$("s-cch24").value==="1",$("s-ccsize").value,$("s-ccagain").value); await poll(); renderDetail(); toast("Saved"); };
    for(const id of ["s-ccmode","s-ccpos","s-cch24","s-ccsize","s-ccagain"]) if($(id)) $(id).onchange=ccSave;
    const ccLook=async prefs=>{ S.ccImg=null; await api().set_city_clock_look(prefs); await poll(); renderDetail(); toast("Saved"); };
    for(const el of d.querySelectorAll("[data-cclook]")) el.onchange=()=>ccLook({[el.dataset.cclook]:el.dataset.cclook==="opacity"?+el.value:el.value});
    for(const b of d.querySelectorAll("[data-cccolor]")) b.onclick=()=>ccLook({color:b.dataset.cccolor});
    ccPlacer();
    const knSave=async()=>{ if(!$("s-knmode")) return; S.knImg=null; S.knPos=null; await api().set_kill_notice($("s-knmode").value,$("s-knpos").value,$("s-knsize").value); await poll(); renderDetail(); toast("Saved"); };
    for(const id of ["s-knmode","s-knpos","s-knsize"]) if($(id)) $(id).onchange=knSave;
    const knLook=async prefs=>{ S.knImg=null; await api().set_kill_notice_look(prefs); await poll(); renderDetail(); toast("Saved"); };
    for(const el of d.querySelectorAll("[data-knlook]")) el.onchange=()=>knLook({[el.dataset.knlook]:el.dataset.knlook==="opacity"?+el.value:el.value});
    for(const b of d.querySelectorAll("[data-kncolor]")) b.onclick=()=>knLook({color:b.dataset.kncolor});
    for(const b of d.querySelectorAll("[data-knstyle]")) b.onclick=()=>{ if((S.live?.kill_notice?.style||"full")!==b.dataset.knstyle) knLook({style:b.dataset.knstyle}); };
    knPlacer(); knTiles();
    navSettingsWire(d);
    for(const b of d.querySelectorAll("[data-bspick]")){ const pick=()=>{ if(btnStyle()===b.dataset.bspick) return; setBtnStyle(b.dataset.bspick); renderDetail(); };
      b.onclick=pick; b.onkeydown=e=>{ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); pick(); } }; }
    for(const b of d.querySelectorAll("[data-winstyle]")) b.onclick=async()=>{ if(S.winStyle?.style===b.dataset.winstyle) return;
      S.winStyle=await api().set_window_style(b.dataset.winstyle); renderDetail();
      toast(S.winStyle.style===(S.winStyle.active?"quantum":"windows")?"Saved":"Please restart Quantum for the changes to take effect"); };
    if(typeof tlSettingsWire==="function") tlSettingsWire(d);
    $("s-clearlog").onchange=async e=>{ await api().set_option("clear_log_on_start", e.target.checked); await poll();
      toast(e.target.checked?"Game.log will be cleared when Quantum starts (unless the game is running)":"Game.log will be left as is"); };
  } else if(sel.kind==="align"){ const st=S.alignStatus; if(!st) return d.classList.remove("show");
    const day=x=>x?new Date(x*1000).toLocaleDateString([], {day:"numeric",month:"short"}):"";
    const rows=st.bodies.filter(b=>b.system===S.system).map(b=>{
      let mark="no", text="Community values";
      const q={hangar:"from a hangar, within a few km",station:"from the station, within ~1 km",place:"exact",estimate:"estimated, will be replaced by your first reading",community:"agreed by Quantum datarunners for this game version"}[b.quality]||"older calibration, accuracy unknown";
      if(b.calibrated&&b.aligned_now===false){ mark="warn"; text=`Aligned before the last game update${b.at?" ("+day(b.at)+")":""}: line it up again for this version`; }
      else if(b.calibrated){ mark=b.quality?"ok":"warn"; text=`Aligned at ${esc(b.place||"a known place")} (${q})${b.at?" · "+day(b.at):""}`;
        if(b.checks){ const drift=b.worst_check; mark=drift<0.2?"ok":"warn";
          text+=` · ${b.checks} check${b.checks>1?"s":""} over ${b.sessions} session${b.sessions>1?"s":""}, ${drift<0.2?"stable":"drift up to "+drift.toFixed(2)+"°"}`; } }
      return `<div class="a"><span class="${mark}">${mark==="ok"?"✓":mark==="warn"?"!":"○"}</span><div><b>${esc(b.name)}</b> <span class="s">${b.kind}</span><div class="s">${text}</div></div>
        ${b.calibrated?`<button class="btn small ghost" data-a="resetcal" data-body="${esc(b.name)}" title="Go back to the community value">Reset</button>`:"<span></span>"}</div>`; }).join("");
    d.innerHTML=`<button class="close" aria-label="Close">×</button><h2>Alignment</h2>
      <div class="sub">${esc(S.system)}${st.build?` · ${gameVerTxt(st)}`:""}</div>
      <div class="hint" style="font-size:13px;color:var(--ink-2)">Each planet is lined up once, from a /showlocation at a known place. Later readings at known places are logged as checks: if they stay near 0°, the alignment holds across sessions and can be shared.</div>

      <div class="align-list">${rows||`<div class="muted">${S.system==="Nyx"?"Nothing to line up in Nyx yet: its planets can't be landed on in this version of the game, and Delamar is an asteroid (Levski is a station built into it), so there's no planet surface to take a /showlocation on.":"No landable planets or moons in this system."}</div>`}</div>
      <div class="acts"><button class="btn primary" data-a="export">Export alignments</button><button class="btn" data-a="import">Import</button></div>
      <div class="muted" style="font-size:12px;margin-top:8px">Saved automatically to ${esc(st.file)}. A calibrations.json placed in the app folder is applied on start.</div>`;
  } else if(sel.kind==="body"){ const b=S.bodyMap[sel.name]; if(!b) return d.classList.remove("show");
    const n=S.locs.filter(L=>L.body===b.name).length;
    d.innerHTML=`${placePicHtml(placePicKey(sel))}<button class="close" aria-label="Close">×</button><h2>${esc(b.name)}</h2>
      <div class="sub">${b.kind!=="star"?`<span class="ty body ${esc(b.kind||"")}"></span>`:""}${wikiFor(b.name)?.designation?esc(wikiFor(b.name).designation)+" · ":""}${kindLabel(b)} in ${esc(b.system)}${b.parent&&b.kind==="moon"?", orbiting "+esc(b.parent):""}</div>
      <div class="kv">${wikiFor(b.name)?.type?`<span class="k">Type</span><span>${esc(wikiFor(b.name).type)}</span>`:""}
      ${b.kind==="star"?systemBlurb(wikiSystem(b.system)):""}
      ${wikiFor(b.name)?.moons?.length?`<span class="k">Moons</span><span>${wikiFor(b.name).moons.map(esc).join(", ")}</span>`:""}
      <span class="k">Radius</span><span>${fmtDist(b.radius)}</span>
      ${b.period?`<span class="k">Day length</span><span>${b.period.toFixed(2)} h</span>`:""}
      <span class="k">POI</span><span>${n}</span>
      ${atmoLine(b)}
      ${b.alignable?`<span class="k">Rotation</span><span>${b.calibrated?"Calibrated by you":"Community offset"}</span>`:""}
      ${b.kind==="asteroid"?`<span class="k">Landing</span><span>${S.locs.some(L=>L.body===b.name&&L.type==="station")?`At ${S.locs.filter(L=>L.body===b.name&&L.type==="station").map(L=>esc(L.name)).join(", ")} (station)`:"No landing zones"}</span>`:""}
      ${b.align_note?`<span class="k">Rotation</span><span>${esc(b.align_note)}</span>`:b.kind==="planet"&&!b.alignable?`<span class="k">Landing</span><span>Not accessible in game yet</span>`:""}
      ${distFromYou(b.center,b.system)!=null?`<span class="k">From you</span><span>${fmtDist(distFromYou(b.center,b.system)-b.radius)} to surface</span>`:""}</div>
      <div class="acts"><button class="btn primary" data-a="zoom">Fly to</button></div>${wikiFor(b.name)?CREDIT(wikiFor(b.name).url):""}`;
  } else if(sel.kind==="mission"){ const m=sel.m;
    d.innerHTML=`<button class="close" aria-label="Close">×</button><h2>${esc(m.o.label)}</h2><div class="sub"><span class="ty mission"></span>${esc(m.c.subtitle||"")} contract on ${esc(m.body||"")}</div>
      <div class="kv"><span class="k">Contract</span><span>${esc(m.c.name)}</span>${distFromYou(m.g,S.system)!=null?`<span class="k">From you</span><span>${fmtDist(distFromYou(m.g,S.system))}</span>`:""}</div>
      <div class="acts"><button class="btn go" data-a="mguide">Guide me</button><button class="btn" data-a="mroute">Add to route</button></div>`;
  } else { const L=S.locMap[sel.name]; if(!L) return d.classList.remove("show");
    loadTradePlaces(); loadShopPlaces();          // started before the card is drawn, so it can say it's loading
    const g=globalPos(L,t), from=distFromYou(g,L.system), inRoute=live?.route.includes(L.name), guiding=live?.guide?.name===L.name;
    let ll=""; if(L.kind==="surface"){ const q=latLon(L.pos); ll=`${q.lat.toFixed(3)}°, ${q.lon.toFixed(3)}°`; }
    const user=L.source==="user"||L.source==="mission";
    const canCal = L.kind==="surface" && L.source==="db" && S.bodyMap[L.body]?.alignable && live?.player?.body===L.body && live.player.age<600;
    const pl=live?.player, readingHere = pl && !pl.approx && pl.age<900 && pl.system===L.system && (L.kind==="surface" ? pl.body===L.body : (L.type!=="jump" || !pl.body));
    const unplacedBox = L.unplaced ? `<div class="unknown" style="margin:8px 0">Quantum doesn't know where this station is yet: no published data has its position${L.near?` (it's near ${esc(L.near)})`:""}.
      Dock here, type /showlocation in game chat, then press <b>I'm here: set position</b>. It goes on the map and into your routes from then on.</div>` : "";
    d.innerHTML=`${placePicHtml(placePicKey(sel))}<button class="close" aria-label="Close">×</button>${(()=>{ try{ return typeof pirAlertHtml==="function"?pirAlertHtml(L):""; }catch(e){ return ""; } })()}<h2>${esc(L.name)}</h2>
      <div class="sub"><span class="ty ${tyClass(L)}"></span>${L.source==="user"?"Your waypoint":L.source==="mission"?"Contract stop":esc(TYPES[L.type]?.one||"Place")}${esc(locWhere(L))}${(()=>{ const lt=localTime(L,t); return lt?`<span class="lt-chip" data-lt-chip title="Local time there">${ltChip(lt)}</span>`:""; })()}</div>
      ${unplacedBox}<div id="d-svc">${L.amen||S.tradePlaces?.has(L.name)||isWikelo(L)||servicesLoading(L.name)?servicesHtml(L.amen?S.svcCache[L.name]||null:null,L.name):""}</div>
      ${jumpTarget(L)?(()=>{ const to=jumpTarget(L), sw=wikiSystem(to), mapped=S.systems.includes(to);
        return `<div class="kv"><span class="k">Leads to</span><span><b>${esc(to)}</b>${mapped?"":" (not charted yet)"}</span>${systemBlurb(sw)}</div>
          <div class="acts" style="margin-bottom:10px">${mapped?`<button class="btn primary" data-a="jump">Jump to ${esc(to)} ▸</button>`:""}${sw?`<button class="btn ghost" data-url="${esc(sw.url)}">${esc(to)} on the wiki</button>`:""}</div>`; })():""}
      ${L.gate_to||L.station?(()=>{ const other=L.jump_point||L.station, O=S.locMap[other], dk=O?.pos&&L.pos?fmtDist(d3(globalPos(O,t),g)):null;
        return `<div class="kv">${L.gate_to?`<span class="k">For the jump to</span><span><b>${esc(L.gate_to)}</b></span>`:""}
          ${other?`<span class="k">${L.station?"Station":"Gateway"}</span><span><a class="lnk" data-golink="${esc(other)}">${esc(other)}</a>${dk?` <span class="muted">· ${dk} away</span>`:""}</span>`:""}</div>`; })():""}
      <div class="kv">${from!=null?`<span class="k">From you</span><span>${fmtDist(from)}</span>`:""}
        ${(()=>{ try{ return typeof riskRow==="function"?riskRow(L):""; }catch(e){ console.error(e); return ""; } })()}
        ${L.kind==="surface"&&L.body&&!isOrbital(L)?atmoLine(S.bodyMap[L.body],true):""}
        ${L.atLpoint?`<span class="k">Lagrange point</span><span>${S.locMap[L.atLpoint]?`<a class="lnk" data-golink="${esc(L.atLpoint)}">${esc(L.atLpoint)}</a>`:esc(L.atLpoint)} <span class="muted">· the QT marker for this L-point</span></span>`:""}
        ${L.mergedInto&&S.locMap[L.mergedInto]?(()=>{ const O=S.locMap[L.mergedInto], dk=O.pos&&L.pos?fmtDist(d3(globalPos(O,t),g)):null;
          return `<span class="k">Station here</span><span><a class="lnk" data-golink="${esc(O.name)}">${esc(O.name)}</a>${dk?` <span class="muted">· ${dk} from the centre</span>`:""}<br><span class="muted">The L-point has no QT marker of its own: quantum to the station, then fly out to its asteroids and gas pockets.</span></span>`; })():""}
        ${(()=>{ const lt=localTime(L,t); if(!lt) return "";
          return `<span class="k">Local time</span><span title="Worked out from ${esc(L.body)}'s rotation (one day = ${lt.period.toFixed(2)} real hours)${lt.calibrated?"":", using the community alignment"}"><span data-lt-row>${ltRow(lt)}</span></span>`; })()}
        ${ll?`<span class="k">Lat, lon</span><span>${ll}</span>`:""}
        ${L.verify?`<span class="k">Position</span><span style="color:#f2c14e">Not confirmed in game yet${L.placeable?`: ${L.type==="jump"?"stop at the jump point":"dock here"}, type /showlocation and press <b>I'm here: set position</b>, or take the job in Datarunner &gt; Jobs`:""}</span>`:""}
        ${L.source==="user"?`<span class="k">Notes</span><textarea id="d-notes" rows="1" placeholder="Add a note">${esc(L.notes)}</textarea>`:""}</div>
      ${L.unplaced?`<div class="acts"><button class="btn primary" data-a="placehere" ${readingHere?"":`disabled title="Needs a /showlocation taken at this station in the last 15 minutes"`}>I'm here: set position</button></div>`:
      `<div class="acts">${guiding?`<button class="btn" data-a="unguide">Stop guiding</button>`:`<button class="btn go" data-a="guide">Guide me</button>`}
        ${inRoute?`<button class="btn" data-a="route" title="Visit it again later in the trip">Add again</button><button class="btn" data-a="unroute">Remove from route</button>`:`<button class="btn primary" data-a="route">Add to route</button>`}
        <button class="btn" data-a="focus">Fly to</button>
        
        ${isOnyxPlace(L.name)?`<button class="btn" data-a="onyx" title="The facility's floor plans: every wing and storey, the way out, and where enemies spawn">Floor plans</button>`:""}
        ${city3dFor(L.name)?`<button class="btn" data-a="city3d" title="Fly down into ${esc(city3dFor(L.name).titleFor?.(L.name)||L.name)} in 3D">3D city</button>`:""}
        ${canCal?`<button class="btn ghost" data-a="calibrate" title="Use this if the map puts you in the wrong spot while you're standing here">I'm here: calibrate</button>`:""}
        ${L.placeable&&readingHere?`<button class="btn ghost" data-a="placehere" title="Use your last /showlocation as this station's position">I'm here: set position</button>`:""}
        ${user?`<button class="btn ghost" data-a="delete" style="color:var(--danger)">Delete</button>`:""}</div>`}
      ${!user&&!L.unplaced?fixHtml(L,readingHere):""}`;
    if(L.amen&&!(L.name in S.svcCache)) fillServices(L.name);
    loadTradePlaces(); loadShopPlaces();
    if(!L.unplaced){
      if($("d-pad")) $("d-pad").onchange=e=>{ api().update_location(L.name,e.target.value,null); L.pad=e.target.value;
        toast(e.target.value==="unknown"?`Pad size for ${L.name} cleared`:`Pad size ${padLabel(e.target.value)} saved. It shows for everyone once another datarunner agrees`); };
      if($("d-notes")) $("d-notes").onchange=e=>{ api().update_location(L.name,null,e.target.value); L.notes=e.target.value; }; }
  }
  // A place's buttons (Guide me, Add to route, Fly to, 3D city…) go last and stick to the bottom of the card,
  // so they're always in view; the rest scrolls behind them when the card is taller than the window
  if(sel.kind==="body"||sel.kind==="loc"||sel.kind==="mission"){ const A=[...d.children].filter(x=>x.classList.contains("acts"));
    if(A.length===1){ d.appendChild(A[0]); A[0].classList.add("stick"); } }
  d.classList.add("show");
  const fx=d.querySelector("details.fixpos");
  if(fx&&S.fix){ fx.ontoggle=()=>{ S.fix.open=fx.open; };
    const ta=$("fix-text"); if(ta) ta.oninput=()=>{ S.fix.text=ta.value; S.fix.sent=null;
      const b=d.querySelector('[data-a="fixsend"]'); if(b) b.disabled=!(S.fix.not.size&&S.fix.tab==="svc"||ta.value.trim().length>=5); }; }
  if(sel.kind==="loc"&&S.svcCache[sel.name]) fitDesc(sel.name);
  if(sel.kind==="body"||sel.kind==="loc") fillPlacePic(sel);
  if(sel.kind==="settings") fillUexStatus(false);
  d.onclick=async e=>{ const u=e.target.closest("[data-url]"); if(u){ openUrl(u.dataset.url); return; }
    const ft=e.target.closest("[data-fixtab]"); if(ft&&S.fix){ S.fix.tab=ft.dataset.fixtab; return renderDetail(); }
    const fn=e.target.closest("[data-fixnot]"); if(fn&&S.fix){ const k=fn.dataset.fixnot; S.fix.not.has(k)?S.fix.not.delete(k):S.fix.not.add(k); S.fix.sent=null; return renderDetail(); }
    const dm=e.target.closest("[data-desc]"); if(dm){ S.descOpen=S.descOpen||new Set();
      S.descShut=S.descShut||new Set();
      if(dm.dataset.desc==="more"){ S.descOpen.add(sel.name); S.descShut.delete(sel.name); } else { S.descOpen.delete(sel.name); S.descShut.add(sel.name); if(S.descFit===sel.name) S.descFit=null; }
      const el=$("d-svc"); if(el) el.innerHTML=servicesHtml(S.svcCache[sel.name],sel.name); return; }
    const rk=e.target.closest("[data-risk]"); if(rk&&sel.kind==="loc") return riskAction(rk.dataset.risk,sel.name);
    if(e.target.closest("[data-stock]")) return toggleStock(sel.name);
    if(e.target.closest("[data-hosp]")) return toggleHospital(sel.name);
    if(e.target.closest("[data-wkshop]")) return toggleWkShop(sel.name);
    const sp=e.target.closest("[data-svcp]"); if(sp&&typeof toggleSvcPage==="function") return toggleSvcPage(sel.name,sp.dataset.svcp);
    const sh=e.target.closest("[data-shop]"); if(sh) return toggleShop(sel.name,sh.dataset.shop);
    const gl=e.target.closest("[data-golink]"); if(gl){ const n=gl.dataset.golink; select({kind:"loc",name:n}); if(S.locMap[n]?.pos) focusLoc(n,true); return; }
    const a=e.target.dataset?.a; if(e.target.classList.contains("close")) return select(null); if(!a) return;
    if(a==="zoom") focusBody(sel.name);
    if(a==="openprofile"){ select(null); return openProfileView("accounts"); }
    await settingsAction(a,e);
    if(a==="jump") jumpThrough(sel.name);
    if(a==="resetcal"){ const n=e.target.dataset.body; const r=await api().reset_calibration(n); if(!r.ok) return toast(r.error);
      await poll(); await openAlign(); toast(`${n} is back on community values`); return; }
    if(a==="export"){ const r=await api().export_calibrations(); if(r.ok) toast(`Exported ${r.count} planet alignment${r.count>1?"s":""}`); else if(r.error!=="cancelled") toast(r.error); }
    if(a==="import"){ const r=await api().import_calibrations(null); if(!r.ok){ if(r.error!=="cancelled") toast(r.error); return; }
      await poll(); await openAlign(); toast(r.applied.length?`Applied: ${r.applied.join(", ")}`:`Nothing new${r.skipped.length?": "+r.skipped.join(", "):""}`); }
    if(a==="route"){ await addStops([sel.name]); showRoute(); }
    if(a==="unroute"){ await api().remove_place(sel.name); await poll(); renderDetail(); }
    if(a==="focus") focusLoc(sel.name,true);
    if(a==="padfix"){ S.padFix=sel.name; renderDetail(); $("d-pad")?.focus(); }
    if(a==="city3d") city3dFor(sel.name)?.open(sel.name);
    if(a==="onyx") return openOnyx(sel.name);
    if(a==="stock") return toggleStock(sel.name);
    if(a==="guide"){ await api().set_guide(sel.name); await poll(); renderDetail(); showRoute(); setFollow(true); followNow(); toast(`Guiding you to ${sel.name}`); }
    if(a==="unguide"){ await api().set_guide(null); await poll(); renderDetail(); }
    if(a==="placehere"){ const r=await api().set_place_here(sel.name); if(!r.ok) return toast(r.error); await loadStatic(); await poll();
      select({kind:"loc",name:sel.name}); focusLoc(sel.name,true); toast(`${sel.name} is on the map now`); return; }
    if(a==="fixsend"){ e.target.disabled=true; e.target.textContent="Sending…"; return fixSend(); }
    if(a==="fixpos"){ e.target.disabled=true; e.target.textContent="Sending…"; const n=sel.name; let r=await api().report_position(n,false);
      // Further out than a fix normally goes (a derelict outpost hundreds of km off in the data): ask first, since
      // a reading somewhere else would move it to the wrong spot. On a body that isn't lined up yet, calibrating
      // fixes everything on it at once, so that's offered first.
      if(!r.ok&&r.far){ const cal=!r.aligned&&S.bodyMap[r.body]?.alignable;
        const ok=await qConfirm({title:`Move ${n} ${r.km.toLocaleString()} km?`,
          text:`Your /showlocation is ${r.km.toLocaleString()} km from where the map has ${n}. Only send it if you're standing right at ${n}.`
            +(cal?` ${r.body} isn't lined up yet, which puts everything on it out of place: if the map shows you far from where you are, press "I'm here: calibrate" first and see if ${n} lands in the right spot.`:""),
          ok:"I'm at it: move it"});
        if(ok) r=await api().report_position(n,true); else { e.target.disabled=false; e.target.textContent="Send the right position"; return; } }
      if(!r.ok){ e.target.disabled=false; e.target.textContent="Send the right position"; return toast(r.error,8000); }
      await loadStatic(); await poll(); select({kind:"loc",name:n}); focusLoc(n,true);
      toast(`${n} moved ${r.moved_km<1?Math.round(r.moved_km*1000)+" m":r.moved_km.toFixed(1)+" km"} on your map. Sending it to Quantum…`);
      for(let k=0;k<40;k++){ await new Promise(res=>setTimeout(res,750)); const pr=await api().place_result(n);
        if(pr.state==="done"){ toast(pr.shared?`${n}: live for every Quantum user now`:`${n}: sent. It goes live for everyone once another datarunner's reading agrees`); break; }
        if(pr.state==="queued"||pr.state==="error"){ toast(`${n}: the Quantum server couldn't take it yet. Quantum sends it again later`); break; } }
      return; }
    if(a==="calibrate"){ const r=await api().calibrate_at(sel.name); if(!r.ok) return toast(r.error); await poll(); toast(`${S.locMap[sel.name].body} calibrated (${r.correction.toFixed(2)}° correction)`); }
    if(a==="delete"){ const n=sel.name, L=S.locMap?.[n];
      if(!await qConfirm({title:`Delete ${n}?`,text:`This removes the waypoint${L?.body?` on ${L.body}`:""} from your map${S.live?.route?.includes(n)?" and from your route":""}. This can't be undone.`,ok:"Delete",danger:true})) return;
      await api().delete_location(n); select(null); await poll(); toast(`${n} deleted`); }
    if(a==="mguide"){ const r=await api().guide_objective(sel.m.c.id,sel.m.o.id); if(!r.ok) return toast(r.error); await poll(); select({kind:"loc",name:r.name}); showRoute(); toast(`Guiding you to ${r.name}`); }
    if(a==="mroute"){ const r=await api().add_contract_stops(sel.m.c.id,sel.m.o.id); if(!r.ok) return toast(r.error); await poll(); showRoute(); toast("Added to route"); fitRoute(false); } };
}

// =================================================================== typing checks (Settings > Hotkeys)
// What Quantum checks before it types /showlocation, how each stands right now, and a switch to turn each one off
// if it gets in the way (all on by default).
function checksHtml(a){ const g=a.guards||{caps:true,chat:true,camera:true};
  // Each row's Reset puts that one back to the game's default (Caps Lock disabled, chat showing, first-person)
  const dflt={caps:!a.caps_lock,chat:!a.console_open&&!a.chat_hidden&&!a.chat_open,camera:!a.third_person&&!a.camera_unsure};
  const row=(k,label,val,tip)=>`<div class="chk-line"><label class="chk-row" title="${tip}"><input type="checkbox" data-guard="${k}" ${g[k]!==false?"checked":""}><span class="k">${label}</span><b class="${g[k]===false?"off":dflt[k]?"":"warn"}">${g[k]===false?"Not checked":val}</b></label>`
    +`<button type="button" class="btn small ghost chk-reset" data-resetstate="${k}" title="Set back to the default: ${{caps:"Caps Lock disabled (switches the key off if it's on)",chat:"chat showing (and not open)",camera:"first-person"}[k]}" ${dflt[k]&&!a.auto_paused?"disabled":""}>Reset</button></div>`;
  return `<div class="chk-box"><div class="row" style="gap:6px;margin-bottom:4px"><span class="muted" style="font-size:12px">Auto /showlocation safe guards</span><span class="spacer"></span>
      <button type="button" class="btn small ghost" data-resetstate="all" title="Caps Lock disabled, chat showing, first-person" ${dflt.caps&&dflt.chat&&dflt.camera&&!a.auto_paused?"disabled":""}>Reset all</button></div>
    ${a.auto_paused?`<div class="chk-paused">Automatic /showlocations are paused: the last one Quantum typed got no reading back, so one of these may be out of step with the game. Check them, then press Reset (or type a /showlocation yourself).</div>`:""}
    ${row("caps","Caps Lock",a.caps_lock?"Enabled":"Disabled","With Caps Lock on, /showlocation is typed in capitals and the game ignores it: Quantum waits until it's off")}
    ${row("chat","Chat in game",a.console_open?"Console Open":a.chat_hidden?"Not Showing":a.chat_open?"Showing · Open":"Showing",`Quantum won't type while chat is hidden (${esc(a.chat_key||"F12")}), already open (Enter), or the developer console is open (~): your letters would land on key bindings or in the console`)}
    ${a.chatbox?`<div class="muted" style="font-size:11.5px;margin:2px 0 6px">Chat window learned: Quantum types /showlocation only once it sees chat open, and sets these rows from what it sees. <a id="s-chatrelearn" style="cursor:pointer;text-decoration:underline" title="Forget the learned chat window and learn it again from the next two /showlocations">Relearn</a></div>`:""}
    ${row("camera","Camera view",a.camera_unsure?"Not sure":a.third_person?"Third Person":"First Person","Automatic /showlocations wait while you're in third-person (up to 45 seconds)")}
    <div class="row" style="gap:8px;margin:4px 0 2px;font-size:12.5px" title="A stick or gamepad camera button is counted when you let go of it, and only if it was held this long: a light tap that the game ignores isn't counted. Settings > Log shows how long each press was"><span class="muted">Stick / pad camera press counts after</span><span class="spacer"></span>
      <select class="field" id="s-cammin" style="width:auto">${[0,40,60,80,100,150,200].map(v=>`<option value="${v}" ${(a.cam_min_ms??60)===v?"selected":""}>${v?v+" ms":"Any press"}${v===60?" (default)":""}</option>`).join("")}</select></div>
    <div class="muted" style="font-size:11.5px;margin-top:4px">If auto /showlocation is not working, click the Reset All button above.</div></div>`; }

// =================================================================== movable map windows
// Route planned, Guiding to, Next stop, Objectives (and the ship stats card, telemetry.js) can be dragged anywhere on
// the map by their title line. Where each one sits is kept on this PC as a fraction of the map, so it stays put
// through resizes; double-click the title line to put it back in its usual place.
const MV_LS="q-map-pos";
function mvAll(){ try{ return JSON.parse(localStorage.getItem(MV_LS)||"{}")||{}; }catch(_){ return {}; } }
function mvSave(k,v){ const a=mvAll(); if(v) a[k]=v; else delete a[k]; try{ localStorage.setItem(MV_LS,JSON.stringify(a)); }catch(_){} }
// put el where it was left (relative to the map), or back in its own spot: true when it has a saved place
function mvPlace(el,k){ const wrap=$("mapwrap"), p=mvAll()[k];
  if(!p||!wrap){ el.classList.remove("mv-free"); for(const x of ["left","top","right","bottom","width"]) el.style.removeProperty(x); return false; }
  const par=el.offsetParent||wrap, wr=wrap.getBoundingClientRect(), pr=par.getBoundingClientRect();
  if(!el.classList.contains("mv-free")){ el.style.width=el.offsetWidth+"px"; el.classList.add("mv-free"); }
  const w=el.offsetWidth, h=el.offsetHeight;
  const x=Math.max(8,Math.min(wr.width-w-8,p.x*wr.width)), y=Math.max(8,Math.min(wr.height-Math.min(h,60)-8,p.y*wr.height));
  // "important": a window's own stylesheet can pin it to one side with !important (the ship stats card's right:16px
  // did, so it only moved up and down)
  el.style.setProperty("left",(x-(pr.left-wr.left))+"px","important"); el.style.setProperty("top",(y-(pr.top-wr.top))+"px","important");
  el.style.setProperty("right","auto","important"); el.style.setProperty("bottom","auto","important"); return true; }
// drag: pointer down on a handle inside root picks up the [data-mv] window it belongs to
function mvWire(root,handleSel,after){ if(!root||root._mv) return; root._mv=true;
  root.addEventListener("dblclick",e=>{ const h=e.target.closest(handleSel), b=e.target.closest("button,select,input,a"); if(!h||(b&&b!==h)) return;
    const W=h.closest("[data-mv]"); if(!W) return; mvSave(W.dataset.mv,null); mvPlace(W,W.dataset.mv); after?.(); });
  root.addEventListener("pointerdown",e=>{ const h=e.target.closest(handleSel), b=e.target.closest("button,select,input,a,summary"); if(!h||e.button!==0||(b&&b!==h)) return;
    const W=h.closest("[data-mv]"); if(!W) return;
    e.preventDefault(); const wrap=$("mapwrap"), r0=W.getBoundingClientRect(), wr=wrap.getBoundingClientRect(), dx=e.clientX-r0.left, dy=e.clientY-r0.top;
    const sx=e.clientX, sy=e.clientY; let moved=false;
    S.mvDrag=true; h.setPointerCapture(e.pointerId);
    const mv=ev=>{ if(!moved&&Math.hypot(ev.clientX-sx,ev.clientY-sy)<4) return; moved=true; W.classList.add("mv-drag");
      const x=(ev.clientX-wr.left-dx)/wr.width, y=(ev.clientY-wr.top-dy)/wr.height;
      mvSave(W.dataset.mv,{x:Math.max(0,Math.min(1,x)),y:Math.max(0,Math.min(1,y))}); mvPlace(W,W.dataset.mv); };
    const up=()=>{ h.removeEventListener("pointermove",mv); h.removeEventListener("pointerup",up); h.removeEventListener("pointercancel",up);
      W.classList.remove("mv-drag"); S.mvDrag=false; if(moved){ W.dataset.mvMoved="1"; setTimeout(()=>delete W.dataset.mvMoved,0); after?.(); } };
    h.addEventListener("pointermove",mv); h.addEventListener("pointerup",up); h.addEventListener("pointercancel",up); }); }
window.addEventListener("resize",()=>{ for(const W of document.querySelectorAll("#mapwrap [data-mv]")) mvPlace(W,W.dataset.mv); mvSpread(); });
// Keep the map windows in #hud from covering each other. A window you've dragged leaves the column, the rest close up
// behind it and can end up underneath (Route planned over Guiding to), and a window can grow after you placed it. The
// ones you placed stay put and the column goes round them; with no room below, the placed one moves down instead.
// Only where they're drawn changes: the spot you chose is still the one that's saved.
function mvSpread(){ const hud=$("hud"), wrap=$("mapwrap"); if(!hud||!wrap||S.mvDrag) return;
  const all=[...hud.children].filter(e=>e.offsetHeight), GAP=8; if(!all.length) return;
  for(const e of all){ e.style.removeProperty("margin-top"); if(e.classList.contains("mv-free")) mvPlace(e,e.dataset.mv); }
  const free=all.filter(e=>e.classList.contains("mv-free")); if(!free.length) return;
  const box=e=>e.getBoundingClientRect(), end=box(wrap).bottom-GAP;
  const hits=(a,b)=>a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom;
  const down=(e,to)=>e.style.setProperty("top",(parseFloat(e.style.top)+to-box(e).top)+"px","important");
  // below everything in `others` that it covers; false (and left alone) when it would run off the map
  const clear=(r,others)=>{ let top=r.top; for(let i=0;i<=others.length;i++){ const at={left:r.left,right:r.right,top,bottom:top+r.height}, h=others.find(o=>hits(at,o)); if(!h) break; top=h.bottom+GAP; }
    return top+r.height<=end?top:null; };
  free.sort((a,b)=>box(a).top-box(b).top);
  free.forEach((e,i)=>{ const r=box(e), t=clear(r,free.slice(0,i).map(box)); if(t!=null&&t>r.top) down(e,t); });
  const placed=[];
  for(const e of all){ if(free.includes(e)) continue; const r=box(e), t=clear(r,free.map(box));
    if(t!=null&&t>r.top) e.style.marginTop=(t-r.top)+"px";
    else if(t==null) for(const f of free){ const fr=box(f); if(!hits(fr,r)) continue;
      const u=clear(fr,[...placed.map(box),r,...free.filter(x=>x!==f).map(box)]); if(u!=null) down(f,u); }
    placed.push(e); }
  // Still no room (a short window): the placed ones over the column go back into it, until the window's taller
  const col=all.filter(e=>!free.includes(e)); if(!col.some(e=>box(e).bottom>end||free.some(f=>hits(box(f),box(e))))) return;
  const c=box(hud); let back=false;
  for(const f of free){ const r=box(f); if(r.left>=c.right||r.right<=c.left) continue; back=true;
    f.classList.remove("mv-free"); for(const x of ["left","top","right","bottom","width"]) f.style.removeProperty(x); }
  if(back) for(const e of col) e.style.removeProperty("margin-top"); }

// =================================================================== HUD (guidance + next stop)
function compass(deg){ return `<svg class="compass" viewBox="-22 -22 44 44" aria-label="heading ${Math.round(deg)} degrees"><circle r="20" fill="none" stroke="#2c3f63" stroke-width="1.5"/>
  <text y="-12" text-anchor="middle" font-size="7" fill="#7684a0" font-family="Exo 2">N</text>
  <g transform="rotate(${deg})"><path d="M0,-15 L6,6 L0,2 L-6,6 Z" fill="#7fe7ff"/></g></svg>`; }
// ---- Contract objectives over the map while you fly a route (Deliver 0/4, Collect 1/2…), like the game's own
// tracker. Only contracts with a stop in your route; hidden with Contracts › Options › "Objectives on the map".
function objTrackerHtml(live){ if(typeof cOpt==="function"&&!cOpt("hudobj")) return "";
  const route=live.route||[]; if(!route.length) return "";
  const cs=(live.contracts||[]).filter(c=>c.status==="active"&&(c.objectives||[]).some(o=>o.in_route)); if(!cs.length) return "";
  const row=(txt,a,b,done)=>`<div class="ot-r ${done?"done":""}"><span class="ot-d" aria-hidden="true"></span><span class="ot-t">${txt}</span>${a!=null?`<b>${a}/${b}</b>`:""}</div>`;
  const body=c=>{ const tr=c.tracking, out=[];
    if(tr&&!tr.collection){
      if(tr.pickups) out.push(row(tr.pickups>1?"Collect cargo":"Collect the cargo",Math.min(tr.picked||(tr.stage>=1?tr.pickups:0),tr.pickups),tr.pickups,tr.stage>=1));
      const cg=tr.cargo||[];
      if(cg.length) for(const g of cg) out.push(row(`Deliver ${esc(g.what)}${tr.dest&&!(tr.dropoffs>1)?` to ${esc(tr.dest)}`:""} <span class="u">SCU</span>`,g.done||0,g.total,(g.done||0)>=g.total));
      if(tr.dropoffs>1||!cg.length) out.push(row(tr.dropoffs>1?"Drop-offs":`Deliver${tr.dest?` to ${esc(tr.dest)}`:""}`,tr.delivered||0,tr.dropoffs||1,(tr.delivered||0)>=(tr.dropoffs||1)));
      return out.join(""); }
    const obs=c.objectives||[], done=obs.filter(o=>o.status==="complete").length;
    return obs.filter(o=>o.status!=="failed").slice(0,5).map(o=>row(esc(o.label),null,null,o.status==="complete")).join("")+(obs.length>1?`<div class="ot-n">${done}/${obs.length} done</div>`:""); };
  const open=!S.otShut;
  // The next three things to do, in the order of your (planned) route: they move up as you tick stops off
  const byId=Object.fromEntries(cs.map(c=>[c.id,c])), next=[], seen=new Set();
  (live.stop_roles||[]).forEach((rs,i)=>(rs||[]).forEach(r=>{ const c=byId[r.contract], o=c&&(c.objectives||[]).find(x=>x.id===r.obj);
    if(!o||o.status!=="active"||seen.has(r.contract+"|"+r.obj)) return; seen.add(r.contract+"|"+r.obj); next.push({r,c,o,i}); }));
  const stopAt=i=>{ const n=route[i]||"", m=/^(?:Pickup|Drop-off)\b.*\(([^)]+)\)$/.exec(n); return m?m[1]:n; };
  const nextRow=({r,c,o,i},k)=>`<div class="ot-r ot-next${k===0?" now":""} click" data-goc="${esc(c.id)}" data-goo="${esc(o.id)}" title="Open this contract"><span class="ot-i">${i+1}</span><span class="ot-t">${typeof ctagHtml==="function"?ctagHtml(c.id):""}${r.kind==="pickup"||r.kind==="dropoff"
      ?`${r.kind==="pickup"?"Pick up":"Drop off"} ${r.scu?`<b>${r.scu} SCU</b> of `:""}${esc(r.cargo||"cargo")} at ${esc(stopAt(i))}`:esc(o.label)}<span class="ot-sub">${esc(c.subtitle||c.name)}</span></span></div>`;
  const nextHtml=next.length?`<div class="ot-c1">${next.slice(0,3).map(nextRow).join("")}${next.length>3?`<div class="ot-n">+${next.length-3} more after these</div>`:""}</div>`:"";
  return `<div class="card objtrk" data-mv="objectives"><button class="ot-h" id="ot-toggle" aria-expanded="${open}" title="Click to show or hide · drag to move · double-click to put back"><span>Objectives</span><b>${cs.length}</b><span class="spacer"></span><span class="ot-c">${open?"▾":"▸"}</span></button>
    ${open?nextHtml+cs.slice(0,3).map(c=>`<div class="ot-c1"><div class="ot-nm click" data-goc="${esc(c.id)}" title="Open this contract">${typeof ctagHtml==="function"?ctagHtml(c.id):""}${esc(c.subtitle?c.subtitle+": ":"")}${esc(c.name)}</div>${body(c)}</div>`).join("")+(cs.length>3?`<div class="ot-n">+${cs.length-3} more in Contracts</div>`:""):""}</div>`; }
// The trip in one line: the system you start in, then each stop. The gateway you come out of is left out (it's the
// other side of the one before), and a long route keeps its first three and last two stops.
function routeLine(live,fromYou){ const p=[], add=x=>{ if(x&&p[p.length-1]!==x) p.push(x); };
  if(fromYou) add(live.player?.system);
  (live.route||[]).forEach((n,i)=>{ if(!(live.stop_roles?.[i]||[]).some(r=>r.kind==="gate-in")) add(n); });
  const s=fromYou&&live.player?.system?1:0;
  if(p.length-s>6) p.splice(s+3,p.length-s-5,`${p.length-s-5} more stops`);
  return p.join(" → "); }
function renderHud(){
  if(S.mvDrag) return;                     // a window's being dragged: its element must stay put till it's dropped
  const live=S.live, g=live.guide, n=live.next; let html="";
  if(g){ const pl=live.player, approxPos=pl?.approx, ageMin=pl&&!approxPos?Math.round(pl.age/60):0;
    const arrived=g.heading!=null&&!approxPos&&g.ground<150&&Math.abs(g.climb||0)<150;
    const nums = approxPos
      ? `<div class="hint">Your position is only known from the game log (at ${esc(approxPos)}), so there's no exact distance yet. Press your /showlocation hotkey or type /showlocation for one.</div>`
      : arrived ? `<div class="hint" style="color:var(--ok)">You're there.</div>`
      : g.distance!=null ? (ageMin>=2?`<div class="muted" style="font-size:12px;margin:2px 0 -4px">From your /showlocation ${ageMin} min ago</div>`:"")+`<div class="nums"><div><div class="v">${fmtDist(g.distance)}</div><div class="k">straight line</div></div></div>`
      : g.other_system ? `<div class="hint">It's in ${esc(g.system)}. Jump there first.</div>` : `<div class="hint">Type /showlocation in game chat to see the distance.</div>`;
    const ap=(g.approach||[]).slice(0,2).map((a,i)=>`<div class="a"><span class="i">${i+1}</span><span>Quantum to <b>${esc(a.name)}</b>${a.ground!=null?`, then ${a.orbit?"descend and ":""}fly <b>${fmtDist(a.ground)}</b>`:`, then fly <b>${fmtDist(a.straight)}</b>`}</span></div>`).join("");
    const direct = g.target_is_qt ? `<div class="a"><span class="i">★</span><span>It has its own quantum marker. Pick it in your starmap.</span></div>` : "";
    const faster = !approxPos && g.ground!=null && g.approach?.[0] && g.ground < g.approach[0].ground ? `<div class="a"><span class="i">★</span><span>You're closer than any QT marker: fly there directly.</span></div>` : "";
    html+=`<div class="card guide" data-mv="guide"><div class="lbl" title="Drag to move · double-click to put back">Guiding to<span class="spacer"></span><button class="btn small ghost" id="hud-stop">Stop</button></div>
      <div class="nm">${esc(g.name)}</div>${nums}<div id="hud-steer"></div>${(ap||direct)?`<div class="approach"><div class="muted" style="font-size:12px">Fastest way there</div>${faster||direct}${ap}</div>`:""}</div>`; }
  const here=live.travel?.state==="landed"&&live.travel?.place===n?.name;
  const gate=(live.stop_roles?.[0]||[]).find(r=>r.kind==="gate");
  if(n){ html+=`<div class="card next" data-mv="next"><div class="lbl" title="Drag to move · double-click to put back">Next stop${live.route.length>1?` · 1 of ${live.route.length}`:""}${here?' <span style="color:var(--ok);font-weight:600">· You\'re here</span>':""}</div><div class="nm">${esc(n.name)}</div>
    ${gate?`<div class="hint">Quantum to the gateway, then fly into the jump point to reach ${esc(gate.to||"the next system")}.</div>`:""}
    ${n.other_system?`<div class="hint">It's in ${esc(n.system)}. Jump there first.</div>`:n.distance!=null?`<div class="nums"><div><div class="v">${fmtDist(n.distance)}</div><div class="k">straight line</div></div>
      ${n.pad&&n.pad!=="unknown"?`<div><div class="v" style="color:var(--ink)">${esc(padLabel(n.pad))}</div><div class="k">pad</div></div>`:""}</div>`
      :`<div class="hint">Type /showlocation in game chat to see the distance.</div>`}
    ${(live.stop_roles?.[0]||[]).some(r=>r.kind==="buy"||r.kind==="sell")?`<div style="margin-top:6px">${roleTags((live.stop_roles[0]||[]).filter(r=>r.kind==="buy"||r.kind==="sell"))}</div>`:""}</div>`; }
  html+=objTrackerHtml(live);                                       // contract objectives, like the game's tracker
  if(typeof runsHudHtml==="function") html+=runsHudHtml();         // your trade runs (trade.js)
  // Offer to line the planet up when your reading clearly matches a place the map has elsewhere.
  const cs=live.calib_suggest;
  if(cs && S.calDismissed!==cs.reading_t){ const top=cs.places[0];
    html=`<div class="card calib"><div class="lbl">Map out of line with ${esc(cs.body)}<span class="spacer"></span><button class="btn small ghost" id="cal-x">Not now</button></div>
      ${cs.city?`<div class="note" style="margin:6px 0">In a city? Only confirm if you're standing <b>at</b> this place. From a hangar, open your inventory and type /showlocation instead: Quantum lines the planet up to the city's spaceport by itself.</div>`:""}
      <div class="hint" style="margin:4px 0 8px">Your /showlocation matches <b>${esc(top.name)}</b>${cs.log_area&&top.near_log?` (near ${esc(cs.log_area)}, where the log last placed you)`:""}, but the map has you ${fmtDist(top.off)} away. Are you there?</div>
      <div class="row" style="flex-wrap:wrap;gap:6px">${cs.places.map((p,i)=>`<button class="btn small ${i?"":"go"}" data-cal="${esc(p.name)}">${i?"":"Yes, "}I'm at ${esc(p.name)}</button>`).join("")}</div></div>`+html; }
  // The route the card describes is gone (finished, cleared, or the game closed and its contract stops went
  // with it): close the card instead of leaving "0 stops" with the old path showing.
  if(S.overview&&!live.route.length) S.overview=null;
  const ov=S.overview;
  if(ov){ const route=live.route; const roleTxt=(n,i)=>roleTags(live.stop_roles?.[i]);
    const jumps=route.filter((n,i)=>i>0&&S.locMap[n]?.system!==S.locMap[route[i-1]]?.system).length;
    html=`<div class="card overview" data-mv="overview"><div class="lbl" title="Drag to move · double-click to put back">Route planned<span class="spacer"></span><button class="btn small ghost" id="hud-ov-close">Close</button></div>
      <div class="nums" style="margin-top:4px"><div><div class="v">${route.length}</div><div class="k">stop${route.length===1?"":"s"}</div></div><div><div class="v">${fmtDist(live.total)}</div><div class="k">${ov.from_ship?"from your position":"total"}</div></div>
      ${jumps?`<div><div class="v">${jumps}</div><div class="k">jump${jumps===1?"":"s"}</div></div>`:""}</div>
      <div class="hint" style="margin-top:8px">${esc(routeLine(live,ov.from_ship))}${ov.added?` · ${ov.added} contract task${ov.added>1?"s":""} added`:""}${ov.revisits?` · ${ov.revisits} return visit${ov.revisits>1?"s":""}`:""}</div>
      <div class="ovlist">${route.map((n,i)=>`<div class="i"><span class="n">${i+1}</span><span>${roleTxt(n,i)}${esc(n)}</span></div>`).join("")}</div></div>`+html; }
  // Redrawn on every poll: unchanged, it's left alone; changed, any list you'd scrolled (the Route planned stops)
  // stays where you left it instead of jumping back to the top
  if(!setHtmlKeepScroll($("hud"),html)) return mvSpread();
  for(const W of $("hud").querySelectorAll("[data-mv]")) mvPlace(W,W.dataset.mv);
  mvWire($("hud"),".lbl,.ot-h",()=>renderHud()); if(typeof tlHudSteer==="function") tlHudSteer(); mvSpread(); const st=$("hud-stop"); if(st) st.onclick=async()=>{ await api().set_guide(null); await poll(); };
  const oc=$("hud-ov-close"); if(oc) oc.onclick=()=>{ S.overview=null; renderHud(); };
  const ot=$("ot-toggle"); if(ot) ot.onclick=()=>{ if(ot.closest("[data-mv]")?.dataset.mvMoved) return; S.otShut=!S.otShut; renderHud(); };
  if(typeof runsHudWire==="function") runsHudWire($("hud"));
  const cx=$("cal-x"); if(cx) cx.onclick=()=>{ S.calDismissed=cs.reading_t; renderHud(); };
  for(const b of $("hud").querySelectorAll("[data-cal]")) b.onclick=async()=>{ const r=await api().calibrate_at(b.dataset.cal);
    if(!r.ok) return toast(r.error); await poll(); toast(`${cs.body} lined up at ${b.dataset.cal} (${r.correction>0?"+":""}${r.correction.toFixed(1)}°)`); };
}

// =================================================================== sidebar
for(const t of document.querySelectorAll(".tab")) t.onclick=()=>{ if(typeof qDropListClose==="function") qDropListClose(); S.tab=t.dataset.tab;
  if(S.selected){ S.selected=null; renderDetail(); }      // the card for what you clicked on the map belongs to that view
  for(const x of document.querySelectorAll(".tab")) x.setAttribute("aria-selected",String(x===t));
  for(const p of document.querySelectorAll(".pane")) p.classList.toggle("active",p.id==="pane-"+S.tab);
  if(S.tab==="waypoints") renderWaypoints(true);
  $("vh-gallery").classList.toggle("show",S.tab==="vehicles"); S.trMap=false; if(S.tab!=="trade") setPreview(null);
  if(S.tab!=="market"){ S.mkMap=false; S.mapMarks=null; } syncMarketPanel();
  if(!["trade","truns","route","contracts"].includes(S.tab)&&S.cr?.open) closeCargo();   // the load plan: Planned Routes, the map's run card and Contracts
  $("cp-panel").classList.toggle("show",S.tab==="components"); $("fl-panel").classList.toggle("show",S.tab==="fleet");
  $("cc-panel").classList.toggle("show",S.tab==="ccu"); if(S.tab==="ccu") openCcu();
  if(S.tab==="components") openComponents(); if(S.tab==="fleet") openFleet();
  $("gr-panel").classList.toggle("show",!!GEAR[S.tab]); if(GEAR[S.tab]) openGear(S.tab);
  $("sh-panel").classList.toggle("show",S.tab==="shopping"); if(S.tab==="shopping") openShopping();
  $("pf-panel").classList.toggle("show",S.tab==="profile"); if(S.tab==="profile") openProfile();
  $("gl-panel").classList.toggle("show",S.tab==="gearlo"); if(S.tab==="gearlo") openGearLoadouts();
  $("wi-panel").classList.toggle("show",S.tab==="wishlist"); if(S.tab==="wishlist") openWishlist();
  $("iv-panel").classList.toggle("show",["inventory","pgoals","refinery","wikelo","mybp"].includes(S.tab)); if(S.tab==="inventory") openInventory(); if(S.tab==="pgoals") openPGoals();
  if(S.tab==="refinery") openRefinery(); if(typeof rfCard==="function") rfCard();
  if(S.tab==="wikelo") openWikelo();
  if(S.tab==="blueprints"&&typeof bpOwnLoad==="function"&&!S.bpOwn) bpOwnLoad().then(()=>{ if(S.tab==="blueprints"&&typeof grRender==="function") grRender("blueprints"); });
  $("so-panel").classList.toggle("show",S.tab==="friends"); if(S.tab==="friends") openSocial();
  if(S.tab==="friendmap") openFriendMap();                     // no panel over the map: the map is the Friend Map
  $("pm-panel").classList.toggle("show",S.tab.startsWith("pm-")); if(S.tab.startsWith("pm-")) openPm(S.tab);
  { const pa=S.tab==="alerts"||S.tab==="calerts"; $("pa-panel").classList.toggle("show",pa); if(pa) openAlerts(); }
  $("og-panel").classList.toggle("show",S.tab==="orgs"); if(S.tab==="orgs") openOrg();
  $("ph-panel").classList.toggle("show",S.tab==="patchhub"); if(S.tab==="patchhub") openPatchHub();
  $("mi-panel").classList.toggle("show",S.tab==="missions"); if(S.tab==="missions") openMissions();
  $("jb-panel").classList.toggle("show",S.tab==="jobs"); if(S.tab==="jobs") openJobs();
  $("in-panel").classList.toggle("show",S.tab.startsWith("ind-")); if(S.tab.startsWith("ind-")&&typeof openIndustry==="function") openIndustry(S.tab);   // Industry (industry.js)
  $("dr-panel").classList.toggle("show",S.tab==="datarunner"); $("dr-view").classList.remove("show"); if(S.tab==="datarunner") openDatarunner();
  if(S.tab==="market") openMarket(); if(S.tab==="trade") openTrade(); if(S.tab==="truns") renderRuns(); if(S.tab==="vehicles") openVehicles(); };

// ---- the rail: one button per section; each section's own tabs show as pills under its title
const GROUPS={navigate:{t:"Home",tabs:["route","waypoints","contracts"]},trade:{t:"Trade",tabs:["market","trade","truns","calerts"]},data:{t:"Datarunner",tabs:["datarunner"]},
  ships:{t:"Ships",tabs:["fleet","components","vehicles","ccu"]},gear:{t:"Gear",tabs:["weapons","attachments","armor","clothing","gadgets","gearlo"]},
  consumables:{t:"Consumables",tabs:["consumables","utility"]},crafting:{t:"Industry",tabs:["ind-overview","ind-mining","ind-salvage","refinery","blueprints","ind-craft","ind-profit"]},cart:{t:"Cart",tabs:["shopping","wishlist"]},inventory:{t:"Inventory",tabs:["inventory","pgoals","wikelo"]},exchange:{t:"Market",tabs:["pm-items","pm-services","pm-mine","pm-standing","alerts"]},org:{t:"Org",tabs:["orgs"]},social:{t:"Social",tabs:["friends","friendmap"]},patch:{t:"Patch Hub",tabs:["patchhub"]},missions:{t:"Missions",tabs:["missions","jobs"]},profile:{t:"Profile",tabs:["profile"]}};
const groupOf=tab=>Object.keys(GROUPS).find(g=>GROUPS[g].tabs.includes(tab))||"navigate";
S.lastTab=S.lastTab||{};
// Sections laid out across the full width: their sidebar becomes a header over the page (the title, the tabs and the
// filters), so the page gets the room the sidebar took. The same controls either way: only the styling moves them
// (quantum.css, "Sections with their header on top"). The line is what shows beside the title.
const SEC_TOP={trade:"Prices from UEX and Quantum's datarunners",ships:"Your fleet, and every ship and part in the game",
  gear:"Weapons, armor and everything you carry",consumables:"Food, drink, medical items and keys",
  crafting:"Mining, salvage, refining and crafting",exchange:"Buy and sell with other players, for aUEC",
  missions:"Who's hiring, what they pay and where you stand with them"};
// ---- cards per row: 3 to 6, one choice for every page of cards (kept as "q-cols", so it's in your backup). It's the
// most a row holds: a narrower window shows fewer, and the choices there's no room for right now are dimmed
const GRID_TABS=new Set(["weapons","attachments","armor","clothing","gadgets","consumables","utility","vehicles","components","blueprints"]);
const COL_MIN=212, COL_GAP=16;                          // the narrowest a card gets (.qgrid in quantum.css has the same numbers)
function colsNow(){ let n=4; try{ n=+localStorage.getItem("q-cols")||4; }catch(_){} return Math.min(6,Math.max(3,n)); }
function colsSync(){ const box=$("cols-pick"); if(!box) return; const n=colsNow(), w=$("mapwrap").clientWidth-60, min=S.tab==="missions"?370:COL_MIN, fit=Math.max(1,Math.floor((w+COL_GAP)/(min+COL_GAP)));
  box.hidden=!(GRID_TABS.has(S.tab)||(S.tab==="market"&&!S.mkSel&&typeof mkView==="function"&&mkView()==="cards")||(S.tab==="missions"&&!S.mi?.sel&&!S.mi?.listing)||(["pm-items","pm-services"].includes(S.tab)&&S.pm?.view==="browse"&&!(typeof dspOn==="function"&&dspOn())))||(S.tab==="components"&&S.cpCat&&(cpView()!=="cards"||!!S.cpDetail)); document.body.style.setProperty("--cols",n);
  for(const b of box.querySelectorAll("[data-cols]")){ const c=+b.dataset.cols; b.setAttribute("aria-pressed",String(c===n)); b.classList.toggle("nofit",c>fit);
    b.title=c>fit?`There's room for ${fit} in a row at this window size. Make the window wider to see ${c}.`:`Show ${c} cards in a row`; } }
$("cols-pick").onclick=e=>{ const b=e.target.closest("[data-cols]"); if(!b) return; try{ localStorage.setItem("q-cols",b.dataset.cols); }catch(_){} colsSync(); };
if(window.ResizeObserver) new ResizeObserver(()=>colsSync()).observe($("mapwrap"));
// ---- the picture behind the header: one from the page you're on. My Fleet and Components show your primary ship; the
// other pages pick one at random each time Quantum starts (a ship, a gun, some armor, a place, a listing); Trade's is always Hadanite. The pick is kept
// (localStorage "q-secph"), so the next start shows a picture at once and lines up a new one for the time after.
// Shown whole-ish on the right, with a blurred copy filling the rest (quantum.css), so only ones too small for that are skipped. Industry has its own: the ship you mine with.
S.secPh=S.secPh||{};
const secKept=()=>{ try{ return JSON.parse(localStorage.getItem("q-secph")||"{}")||{}; }catch(_){ return {}; } };
const secMix=L=>L.map(x=>[Math.random(),x]).sort((a,b)=>a[0]-b[0]).map(x=>x[1]);
const SEC_HADANITE="https://media.starcitizen.tools/a/a7/Hadanite-chunk-in-space-3.10.jpg";      // Trade's picture, if the wiki can't be asked
const SEC_PLACES=["Port Tressler","Everus Harbor","Grim HEX","Lorville","Area18","Orison","New Babbage","Levski","Baijini Point","Seraphim Station"];
const SEC_SELL=["Pyro RYT Multi-Tool","Arclight Pistol","P4-AR Rifle","Arrowhead Sniper Rifle","Custodian SMG"];
function secPut(u){ document.querySelector(".side").style.setProperty("--sec-ph",`url("${String(u).replace(/["\\\n]/g,encodeURIComponent)}")`); }
async function secPool(g,tab){                                                        // addresses to try, best first
  if(g==="ships"){ const F=S.fleet||(await api().fleet_list().catch(()=>null))?.ships||[], main=F.find(x=>x.main)||F[0], own=[main,...secMix(F)].map(x=>x?.photo);
    return tab==="fleet"||tab==="components"?own.slice(0,1):[...secMix((S.veh||[]).filter(v=>v.photo&&!v.concept)).slice(0,6).map(v=>v.photo),...own]; }
  if(g==="trade"){ const r=await api().place_image("Hadanite","Hadanite").catch(()=>null); return [r?.url,SEC_HADANITE]; }                 // always Hadanite
  if(g==="missions"){ const N=secMix(SEC_PLACES).slice(0,4); return (await Promise.all(N.map(n=>api().place_image(n,null).catch(()=>null)))).map(r=>r?.url); }      // where the work is
  if(g==="exchange"){ const L=S.pm.data?.listings, own=secMix((L||[]).map(l=>l.photo).filter(Boolean)); if(!L&&!S.pm.data?.error&&tab.startsWith("pm-")&&PM_TAB[tab]) return null;       // what players are selling
    const got=await api().gear_images(SEC_SELL).catch(()=>({})); return [...own.slice(0,4),...secMix(SEC_SELL).map(n=>got?.[n])]; }
  const L=grState(tab==="gearlo"?"weapons":tab)?.data?.items; if(!L?.length) return null;            // still loading: asked again in a moment
  const pick=secMix(L).slice(0,8), got=await api().gear_images(pick.filter(i=>!i.image).map(i=>i.name)).catch(()=>({})); return pick.map(i=>i.image||got?.[i.name]); }
async function secPhoto(tries=0){ const tab=S.tab, g=groupOf(tab); if(!SEC_TOP[g]||g==="crafting") return;
  const key=g==="trade"?"trade-hadanite":g==="exchange"||g==="missions"?g:tab, here=()=>S.tab===tab||key!==tab&&groupOf(S.tab)===g;      // Trade, Market and Missions keep one picture across their tabs
  const own=tab==="fleet"||tab==="components", mine=()=>own?(S.fleet?.find(x=>x.main)||S.fleet?.[0])?.photo||null:null, want=mine();
  const had=S.secPh[key]; if(had?.url&&(!want||had.of===want)){ secPut(had.url); if(!own||want) return; }
  if(had?.busy&&(!want||had.of===want)) return;
  const kept=!had&&secKept()[key]; if(kept) secPut(kept);
  // a newer ask (you made another ship your primary) wins over one still loading: only the last one may paint
  const me=S.secPh[key]={busy:true,of:want,url:kept||null}, on=()=>S.secPh[key]===me, show=u=>{ me.url=u; if(here()) secPut(u); };
  try{ const L=await secPool(g,tab); if(!on()) return; if(!L){ if(tries<6) setTimeout(()=>{ if(here()) secPhoto(tries+1); },1500); return; }
    for(const u of [...new Set(L.filter(u=>typeof u==="string"&&/^https:/.test(u)))].slice(0,6)){
      const w=await hiLoad(u); if(!on()) return; if(!w) continue;
      if(own){ me.of=want||u; show(S.hiBest.has(S.hiOf?.[u])?S.hiOf[u]:u); }                            // your ship: at once, then its sharper copy
      const r=await hiFind(u,w,1100); if(!on()) return; const best=r?.url||u; if(!own&&Math.max(w,r?.w||0)<640) continue;
      if(r?.url) (S.hiOf=S.hiOf||{})[u]=r.url;
      try{ localStorage.setItem("q-secph",JSON.stringify({...secKept(),[key]:best})); }catch(_){}
      if(own||!me.url) show(best); return; }
    if(own){ me.url=null; if(S.tab===tab) document.querySelector(".side").style.removeProperty("--sec-ph"); } }      // your primary has no picture: the plain header, not another ship
  catch(e){} finally{ me.busy=false; } }
function syncRail(){ const g=groupOf(S.tab||"route"); S.lastTab[g]=S.tab||"route";
  for(const b of document.querySelectorAll("#rail [data-group]")){ if(b.dataset.group===g) b.setAttribute("aria-current","page"); else b.removeAttribute("aria-current"); }
  let n=0; for(const t of document.querySelectorAll("#tabs .tab")){ const on=t.dataset.group===g; t.classList.toggle("off-group",!on); if(on&&!t.hidden) n++; }
  $("tabs").classList.toggle("solo",n<=1); document.body.dataset.sec=g; $("sec-title").textContent=GROUPS[g].t;
  document.body.classList.toggle("sec-top",!!SEC_TOP[g]); $("sec-sub").hidden=!SEC_TOP[g]; $("sec-sub").textContent=SEC_TOP[g]||""; colsSync();
  if(g!=="profile"&&$("sec-extra")){ $("sec-extra").innerHTML=""; $("sec-extra").hidden=true; }
  document.querySelector(".side").style.removeProperty("--sec-ph"); if(S.tab==="jobs"&&typeof jbHeadSync==="function") jbHeadSync(); if(g==="exchange"&&typeof pmHeadSync==="function") pmHeadSync(); if(g==="crafting"&&typeof indHeadSync==="function") indHeadSync(); else if(window.pywebview?.api&&typeof hiFind==="function") secPhoto(); }
for(const b of document.querySelectorAll("#rail [data-group]")) b.onclick=()=>{ const g=b.dataset.group, G=GROUPS[g];
  const ok=n=>{ const t=document.querySelector(`.tab[data-tab="${n}"]`); return t&&!t.hidden?t:null; };
  const t=ok(S.lastTab[g])||G.tabs.map(ok).find(Boolean);
  if(!t){ toast(`${G.t} needs your UEX Bearer Token: add it under Linked accounts`); return openProfileView("accounts"); }
  t.click(); };
$("rail-settings").onclick=()=>{ if(S.selected?.kind==="settings") return select(null); select({kind:"settings"}); };
for(const t of document.querySelectorAll(".tab")) t.addEventListener("click",syncRail);
// The Consumables tabs are one list, filtered by kind
for(const t of document.querySelectorAll(".tab[data-ckind]")) t.addEventListener("click",()=>{ const st=grState("consumables");
  if(st.ckind===t.dataset.ckind&&!st.sel) return; st.ckind=t.dataset.ckind; st.sel=null; st.mission=null; st.gridKey=null;
  for(const id of ["cat","mk"]){ const sel=$(`gr-${id}-consumables`); if(sel) sel.value=""; }
  grCkFilters(); if(st.data){ grFillFilters("consumables"); grRender("consumables"); } });
syncRail();

// ---- the rail in a short window: everything stays in view. It packs tighter step by step (less padding, smaller
// icons), and in the shortest windows keeps only the icons (each still says what it is on hover). Taller again: back
// to the full rail. Scrolling still works as a last resort.
const RAIL_FIT=[[1,1],[.8,.95],[.62,.9],[.48,.84],[.36,.8]];
function railFit(){ const r=$("rail"); if(!r) return; r.classList.remove("rail-icons");
  for(const [k,k2] of RAIL_FIT){ r.style.setProperty("--rk",k); r.style.setProperty("--rk2",k2); if(r.scrollHeight<=r.clientHeight+1) return; }
  r.classList.add("rail-icons"); }
addEventListener("resize",()=>{ clearTimeout(S.railFitT); S.railFitT=setTimeout(railFit,60); });
requestAnimationFrame(railFit); setTimeout(railFit,800);

// ---- your own rail: drag a button up or down (or Alt+↑/↓ on a focused one), right-click one to take it off or put
// another back, or tick them in Settings > Sidebar. Your picture and Home stay at the top and Settings at the foot;
// everything else goes where you like, on either side of the space in the middle ("|" in the saved order). A button
// that's off sits in #rail-off, so its page, count and shortcuts keep working. Saved in Quantum's settings.
const railKey=b=>b?.classList?.contains("rail-gap")?"|":b?.dataset?.group||b?.dataset?.rail||"";
const RAIL_FIXED=new Set(["profile","navigate"]);
const railMovable=b=>!!b&&b.matches?.("#rail>.rail-btn[data-group],#rail>.rail-btn[data-rail]")&&!RAIL_FIXED.has(railKey(b));
const railSlot=b=>railMovable(b)||!!b?.matches?.("#rail>.rail-gap");             // what a button can trade places with
const railOrder=()=>[...$("rail").children].filter(railSlot).map(railKey);
const railOffList=()=>[...$("rail-off").children].map(railKey);
const railDefault=railOrder();
const railBtn=k=>k==="|"?$("rail").querySelector(".rail-gap"):[...document.querySelectorAll("#rail .rail-btn")].find(b=>railKey(b)===k);
const railName=k=>[...(railBtn(k)?.childNodes||[])].filter(n=>n.nodeType===3).map(n=>n.textContent).join("").trim();
function railCustomSync(){ S.railCustom=railOffList().length>0||railOrder().join()!==railDefault.join(); railSetPaint(); }
function railApply(order,off){ const known=k=>railDefault.includes(k), gone=[...new Set(off||[])].filter(k=>known(k)&&k!=="|");
  const want=[...new Set(order||[])].filter(k=>known(k)&&!gone.includes(k));
  // one that isn't in the saved order (new in an update, or just put back) goes after the button it usually follows
  railDefault.forEach((k,i)=>{ if(want.includes(k)||gone.includes(k)) return; let at=0; for(let j=i-1;j>=0;j--){ const n=want.indexOf(railDefault[j]); if(n>=0){ at=n+1; break; } } want.splice(at,0,k); });
  for(const k of want) $("rail").insertBefore(railBtn(k),$("rail-settings"));
  for(const k of gone) $("rail-off").appendChild(railBtn(k));
  railCustomSync(); }
async function railSave(){ railCustomSync(); try{ await api().rail_order_set(S.railCustom?railOrder():[],railOffList()); }catch(_){ toast("Couldn't save the sidebar"); } }
const RAIL_AT={};                                     // where one was when you took it off: putting it back uses that spot
function railToggle(k,on){ const off=railOffList(), o=railOrder(); if(!on) RAIL_AT[k]=o.indexOf(k); else if(RAIL_AT[k]>=0&&!o.includes(k)) o.splice(RAIL_AT[k],0,k);
  railApply(o,on?off.filter(x=>x!==k):[...off,k]); return railSave(); }
async function railReset(){ railApply(railDefault,[]); await railSave(); toast("Sidebar back to its default"); }
// Settings > Sidebar: every button that can go, ticked when it's on the bar
function railSetHtml(){ const off=new Set(railOffList());
  return `<div class="muted" style="font-size:12px">Tick the buttons you want. Drag them up or down in the bar to put them where you like, or right-click one to take it off. Your picture, Home and Settings always stay.</div>
    <div class="rail-set">${railDefault.filter(k=>k!=="|").map(k=>`<label class="${off.has(k)?"off":""}"><input type="checkbox" data-railon="${k}" ${off.has(k)?"":"checked"}>${railBtn(k)?.querySelector("svg")?.outerHTML||""}<span>${esc(railName(k))}</span></label>`).join("")}</div>
    <div class="row" style="gap:8px;align-items:center"><div class="muted" style="font-size:12px;flex:1">${off.size?"You can still open what's off the bar with <b>Ctrl+K</b>.":""}</div><button class="btn small ghost" data-railreset="1" ${S.railCustom?"":"disabled"}>Reset to default</button></div>`; }
function railSetPaint(){ const el=$("rail-set"); if(!el) return; const f=document.activeElement?.dataset?.railon; el.innerHTML=railSetHtml(); if(f) el.querySelector(`[data-railon="${f}"]`)?.focus(); }
document.addEventListener("change",e=>{ const c=e.target.closest?.("[data-railon]"); if(c) railToggle(c.dataset.railon,c.checked); });
document.addEventListener("click",e=>{ if(e.target.closest("[data-railreset]")) railReset(); });
// Right-click the bar: take this button off, put another back, or see them all in Settings
function railMenu(b,x,y){ document.querySelector(".wp-ctx")?.remove(); const k=railMovable(b)?railKey(b):null, off=railOffList();
  const m=Object.assign(document.createElement("div"),{className:"wp-ctx rail-ctx"}); m.setAttribute("role","menu");
  m.innerHTML=`<div class="h">${k?esc(railName(k)):"Sidebar"}</div>${k?`<button role="menuitem" data-m="off">Remove from sidebar</button>`:""}${off.length?`<div class="h">Add to sidebar</div>${off.map(o=>`<button role="menuitem" data-m="on" data-k="${o}">${esc(railName(o))}</button>`).join("")}`:""}<button role="menuitem" data-m="set">Customize sidebar</button>`;
  document.body.appendChild(m); const r=m.getBoundingClientRect(); m.style.left=Math.max(6,Math.min(x,innerWidth-r.width-6))+"px"; m.style.top=Math.max(6,Math.min(y,innerHeight-r.height-6))+"px"; m.querySelector("button").focus();
  const close=()=>{ m.remove(); removeEventListener("mousedown",away,true); removeEventListener("keydown",key,true); };
  const away=e=>{ if(!m.contains(e.target)) close(); }, key=e=>{ const L=[...m.querySelectorAll("button")], i=L.indexOf(document.activeElement);
    if(e.key==="Escape"){ e.preventDefault(); e.stopPropagation(); close(); b?.focus?.(); } else if(e.key==="ArrowDown"||e.key==="ArrowUp"){ e.preventDefault(); L[(i+(e.key==="ArrowDown"?1:L.length-1))%L.length].focus(); } };
  addEventListener("mousedown",away,true); addEventListener("keydown",key,true);
  m.onclick=e=>{ const t=e.target.closest("[data-m]"); if(!t) return; close();
    if(t.dataset.m==="set"){ select({kind:"settings"}); return setTimeout(()=>$("rail-set")?.scrollIntoView({block:"center"}),150); }
    const on=t.dataset.m==="on", w=on?t.dataset.k:k; railToggle(w,on); if(on) toast(`${railName(w)} is back in the sidebar`); else toastGo(`${railName(w)} is off the sidebar. Click to put it back`,()=>railToggle(w,true)); }; }
$("rail").addEventListener("contextmenu",e=>{ if(e.target.closest("#rail-me")) return; e.preventDefault(); const b=e.target.closest(".rail-btn"), r=b?.getBoundingClientRect(), key=!e.clientX&&!e.clientY; railMenu(b,key&&r?r.right-10:e.clientX,key&&r?r.top+10:e.clientY); });
const railLoad=()=>api().rail_order?.().then(r=>{ const o=r?.order||[]; if(!o.length&&!r?.off?.length) return;
  railApply(o.length&&!o.includes("|")?[...o,"|"]:o,r.off); }).catch(()=>{});        // (an order from before the lower buttons could move ends at the space)
if(window.pywebview?.api?.rail_order) railLoad(); else window.addEventListener("pywebviewready",railLoad,{once:true});
(()=>{ const rail=$("rail"); let rd=null, eat=false;
  const mid=el=>{ const r=el.getBoundingClientRect(); return r.top+r.height/2; };
  const end=()=>{ if(!rd) return; const {b,on,from}=rd; rd=null; if(!on) return;
    b.style.transform=""; b.classList.remove("rail-drag"); rail.classList.remove("rail-sorting");
    eat=true; setTimeout(()=>{ eat=false; },0);                  // the click that ends a drag doesn't open the section
    const o=railOrder(); if(o.join()!==from) railSave(); };
  rail.addEventListener("pointerdown",e=>{ const b=e.target.closest(".rail-btn"); if(e.button!==0||!railMovable(b)) return;
    rd={b,id:e.pointerId,y0:e.clientY,on:false,from:railOrder().join()}; });
  window.addEventListener("pointermove",e=>{ if(!rd||e.pointerId!==rd.id) return; const b=rd.b;
    if(!rd.on){ if(Math.abs(e.clientY-rd.y0)<6) return;          // a plain click stays a click
      rd.on=true; try{ b.setPointerCapture(e.pointerId); }catch(_){}
      b.classList.add("rail-drag"); rail.classList.add("rail-sorting"); rd.grab=e.clientY-b.getBoundingClientRect().top; }
    const rr=rail.getBoundingClientRect();                       // near the top or foot of a short window: scroll the rail
    if(e.clientY<rr.top+28) rail.scrollTop-=10; else if(e.clientY>rr.bottom-28) rail.scrollTop+=10;
    b.style.transform=""; const h=b.offsetHeight, c=e.clientY-rd.grab+h/2;
    for(let k=0;k<40;k++){ const p=b.previousElementSibling, n=b.nextElementSibling;
      if(railSlot(p)&&c<mid(p)) b.parentNode.insertBefore(b,p);
      else if(railSlot(n)&&c>mid(n)) b.parentNode.insertBefore(n,b);
      else break; }
    const first=railBtn("navigate").getBoundingClientRect().bottom, last=$("rail-settings").getBoundingClientRect().top-h;
    const y=Math.max(first,Math.min(last,e.clientY-rd.grab));      // the button stays between Home and Settings
    b.style.transform=`translateY(${y-b.getBoundingClientRect().top}px)`; });
  window.addEventListener("pointerup",end); window.addEventListener("pointercancel",end);
  rail.addEventListener("click",e=>{ if(eat){ e.stopPropagation(); e.preventDefault(); eat=false; } },true);
  rail.addEventListener("keydown",e=>{ const b=e.target.closest(".rail-btn"); if(!e.altKey||!railMovable(b)||(e.key!=="ArrowUp"&&e.key!=="ArrowDown")) return;
    e.preventDefault(); const p=b.previousElementSibling, n=b.nextElementSibling;
    if(e.key==="ArrowUp"&&railSlot(p)) b.parentNode.insertBefore(b,p);
    else if(e.key==="ArrowDown"&&railSlot(n)) b.parentNode.insertBefore(n,b);
    else return;
    b.focus(); railSave(); }); })();

// =================================================================== styled suggestions for every list box
// Text boxes with a list of suggestions (Add a ship in My Fleet, the commodity search, places, org ships,
// loadout kinds…) used the browser's own plain dropdown. They now show Quantum's suggestion box instead:
// the same options, best matches first, with ↑/↓, Enter and Esc. Picking one fills the box and tells the page
// as typing would (input and change), so each box's own handling is unchanged.
const DL_MAX=8;
const DL={inp:null,box:null,items:[],i:-1};
function dlBox(){ if(DL.box) return DL.box; const b=document.createElement("div"); b.className="gr-sugg dl-sugg"; b.hidden=true;
  b.addEventListener("mousedown",e=>e.preventDefault());                    // keep the text box's focus
  b.addEventListener("click",e=>{ const o=e.target.closest("[data-dli]"); if(o) dlPick(+o.dataset.dli); });
  document.body.appendChild(b); return DL.box=b; }
function dlHide(){ if(DL.box) DL.box.hidden=true; DL.items=[]; DL.i=-1; }
function dlOptions(inp){ const dl=document.getElementById(inp.dataset.dl||""); if(!dl) return [];
  return [...dl.options].map(o=>({v:o.value,l:(o.label&&o.label!==o.value?o.label:o.textContent||"").trim()})).filter(o=>o.v); }
function dlShow(inp){ const q=inp.value.trim().toLowerCase(), words=q.split(/\s+/).filter(Boolean);
  if(!words.length||document.activeElement!==inp) return dlHide();
  const hits=[];
  for(const o of dlOptions(inp)){ const v=o.v.toLowerCase(), t=`${v} ${o.l.toLowerCase()}`;
    if(!words.every(w=>t.includes(w))) continue;
    const sc=v.startsWith(q)?4:new RegExp(`(^|[^a-z0-9])${q.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")}`).test(v)?3:v.includes(q)?2:1;
    hits.push({...o,sc}); }
  hits.sort((a,b)=>b.sc-a.sc||a.v.length-b.v.length||a.v.localeCompare(b.v));
  if(!hits.length||(hits.length===1&&hits[0].v.toLowerCase()===q)) return dlHide();   // nothing, or it's already picked
  DL.inp=inp; DL.items=hits.slice(0,DL_MAX); DL.i=Math.min(DL.i,DL.items.length-1);
  const b=dlBox(), r=inp.getBoundingClientRect(), more=hits.length-DL.items.length;
  b.innerHTML=DL.items.map((o,k)=>`<button type="button" class="gr-sg ${k===DL.i?"on":""}" data-dli="${k}"><span class="nm">${esc(o.v)}</span>${o.l?`<small>${esc(o.l)}</small>`:""}</button>`).join("")
    +(more>0?`<div class="gr-sg-h" style="text-transform:none;letter-spacing:0;font-weight:500">${more} more: keep typing</div>`:"");
  b.style.left=`${Math.round(r.left)}px`; b.style.width=`${Math.max(240,Math.round(r.width))}px`;
  const below=innerHeight-r.bottom;
  b.hidden=false;
  if(below<b.offsetHeight+12&&r.top>below){ b.style.top=""; b.style.bottom=`${Math.round(innerHeight-r.top+4)}px`; }
  else { b.style.bottom=""; b.style.top=`${Math.round(r.bottom+4)}px`; } }
function dlPick(k){ const o=DL.items[k], inp=DL.inp; if(!o||!inp) return; dlHide();
  inp.value=o.v; inp.dispatchEvent(new Event("input",{bubbles:true})); inp.dispatchEvent(new Event("change",{bubbles:true}));
  inp.focus(); try{ inp.setSelectionRange(o.v.length,o.v.length); }catch(_){} dlHide(); }
// Take over any box with a list as soon as it's used: the browser's dropdown is turned off for it
document.addEventListener("focusin",e=>{ const t=e.target; if(t?.tagName!=="INPUT") return;
  if(t.hasAttribute("list")){ t.dataset.dl=t.getAttribute("list"); t.removeAttribute("list"); }
  if(t.dataset.dl&&t.value.trim()) dlShow(t); });
document.addEventListener("input",e=>{ const t=e.target; if(t?.dataset?.dl&&e.isTrusted){ DL.i=-1; dlShow(t); } });
document.addEventListener("focusout",e=>{ if(e.target===DL.inp) setTimeout(()=>{ if(document.activeElement!==DL.inp) dlHide(); },120); });
// Before the box's own keys (Enter adds the ship, runs the search…): ↑/↓ move, Enter on a highlighted one picks it
document.addEventListener("keydown",e=>{ if(!DL.box||DL.box.hidden||e.target!==DL.inp) return;
  if(e.key==="Escape"){ e.stopImmediatePropagation(); return dlHide(); }
  if(e.key==="ArrowDown"||e.key==="ArrowUp"){ e.preventDefault(); e.stopImmediatePropagation();
    DL.i=Math.max(-1,Math.min(DL.items.length-1,DL.i+(e.key==="ArrowDown"?1:-1)));
    DL.box.querySelectorAll(".gr-sg").forEach((b,k)=>{ b.classList.toggle("on",k===DL.i); if(k===DL.i) b.scrollIntoView({block:"nearest"}); }); return; }
  if(e.key==="Enter"&&DL.i>=0){ e.preventDefault(); e.stopImmediatePropagation(); dlPick(DL.i); } },true);
// The box floats over the page: it closes when what's under it moves
addEventListener("scroll",e=>{ if(DL.box&&!DL.box.hidden&&!DL.box.contains(e.target)) dlHide(); },true);
addEventListener("resize",dlHide);
