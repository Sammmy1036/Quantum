// Quantum UI: Services, the money side (dispatch.js has the rest): the extras a provider offers, the itemized bill, paying it,
// the receipt, injury tiers, and saying that something went wrong. The server works bills out the same way (dsp_lines).

// ---- extras: [what the provider ticks, what the client ticks]. The words on the bill are the server's (DSP_EXTRAS)
const DSP_X={medical:{heal:["Heal them in my ship's medical bed","Heal me in your medical bed"],station:["Take them to the nearest station","Take me to the nearest station"],hospital:["Take them to a hospital in a city","Take me to a hospital in a city"],patient:["Price per extra patient","Price per extra patient"]},
  towing:{cargo:["Collect their cargo","Collect my cargo"],repair:["Repair their ship","Repair my ship"],lift:["Give them a lift too","Give me a lift too"]},
  refuel:{repair:["Repair their ship","Repair my ship"],escort:["Escort them to the next station","Escort me to the next station"]},
  escort:{load:["Help with loading","Help me load"],gunner:["Crew a gun on their ship","Crew a gun on my ship"]},
  taxi:{wait:["Wait and fly them back","Wait for me and fly me back"],stop:["Make an extra stop","Make an extra stop"],load:["Help with luggage","Help with my luggage"]},
  rental:{deliver:["Bring ship to specified location","Bring ship to specified location"],fuel:["Full Fuel","Full Fuel"]}};
const DSP_XN={heal:"Healing in the ship's medical bed",station:"Transport to the nearest station",hospital:"Transport to a hospital",gear:"Collecting your gear",patient:"Price per extra patient",cargo:"Collecting your cargo",repair:"Repairs",lift:"A lift for you",escort:"Escort to the next station",
  load:"Help with loading",gunner:"A gunner for your ship",wait:"Waiting and the ride back",stop:"An extra stop",deliver:"Delivery to specified location",fuel:"Full Fuel"};
const DSP_BASE={medical:"Medical call",towing:"Towing",refuel:"Refueling",escort:"Escort",taxi:"Taxi ride",rental:"Rental"};
const DSP_KNOWN=(svc,k)=>DSP_X[svc]?.[k];
// What a medic charges for each patient after the first. Not ticked by the client: it follows how many need help
const dspEach=d=>d.service==="medical"&&d.unit==="flat"&&dspNum((d.extras||[]).find(e=>e.k==="patient")?.price)||0;
const dspFee=n=>n?`+${pmA(n)}`:"Included";
// The bill for what's filled in so far, line by line, or null while the price is a quote. The same sums as the server's dsp_lines
function dspLines(d,x){ const free=d.unit==="free", out=[]; let dep=0; if(d.unit==="quote") return null;
  if(d.service==="rental"){ const s=d.fleet.find(f=>f.ship===x.ship); if(!s) return null; const n=Math.max(1,x.period||1); dep=s.deposit||0; out.push({k:"base",t:`${s.ship} for ${plural(n,s.unit)}`,a:free?0:s.price*n}); }
  else { const n=d.unit==="hour"?Math.max(1,x.hours||1):1; out.push({k:"base",t:DSP_BASE[d.service]+(n>1?`, ${n} hours`:""),a:free?0:(d.price||0)*n}); }
  if(x.hostiles==="present"&&d.hazard&&!free){ const b=out[0].a; out.push({k:"hazard",t:`Hostiles nearby, ${d.hazard}% more`,a:Math.floor((b*(100+d.hazard)+50)/100)-b}); }
  const each=dspEach(d), more=Math.min(50,dspNum(x.people)||1)-1; if(each&&more>0) out.push({k:"x:patient",t:plural(more,"extra patient"),a:more*each});
  for(const e of d.extras||[]) if(e.k!=="patient"&&(x.extras||[]).includes(e.k)) out.push({k:"x:"+e.k,t:e.label,a:free?0:e.price});
  if(dep) out.push({k:"deposit",t:"Deposit, given back with the ship",a:dep}); return out; }
const dspSum=L=>L.reduce((n,x)=>n+x.a,0);
const dspLinesHtml=(L,o={})=>`<div class="dsp-li">${L.map(x=>`<div class="${o.pick&&x.k.startsWith("x:")?"pick":""} ${o.skip?.includes(x.k.slice(2))&&x.k.startsWith("x:")?"off":""}">${o.pick&&x.k.startsWith("x:")?`<label><input type="checkbox" data-dspdone="${esc(x.k.slice(2))}" ${o.skip?.includes(x.k.slice(2))?"":"checked"}><span>${esc(x.t)}</span></label>`:`<span>${esc(x.t)}</span>`}<b>${x.a<0?`−${pmA(-x.a)}`:x.a?pmA(x.a):"Included"}</b></div>`).join("")}</div>`;

// ---- injuries and medical beds. Tier 1 is the worst injury and also the best bed: a bed heals its own tier and everything milder
const DSP_INJ=[["t3","Minor","Tier 3","You're a bit slower and your aim sways.","Any medical bed heals it."],["t2","Moderate","Tier 2","You limp, your vision blurs or you run out of breath.","Needs a tier 2 or tier 1 bed. Station clinics have one."],
  ["t1","Severe","Tier 1","You can't stand up, or can't hold a weapon.","Needs a tier 1 bed. Hospitals in the big cities have one."],["unknown","Not sure","","","Your medic can scan you when they arrive."]];
const dspInj=v=>DSP_INJ.find(x=>x[0]===v), dspInjN=v=>({t1:1,t2:2,t3:3})[v]||0;
const dspInjTxt=v=>{ const x=dspInj(v); return x?x[2]?`${x[1]} (${x[2].toLowerCase()})`:"Not sure how bad":""; };
// The best bed a ship comes with (Star Citizen Wiki). An Apollo's depends on the modules in it, so its owner checks
const DSP_BEDS=[[/apollo/i,1],[/galaxy/i,1],[/carrack|890\s*jump|terrapin\s*med|polaris|idris/i,2],[/cutlass\s*red|c8r|pisces\s*rescue|clipper|starlancer\s*tac|ursa\s*med|nursa/i,3]];
const dspBedOf=n=>DSP_BEDS.find(([r])=>r.test(n||""))?.[1]??null;
const dspBedTxt=b=>b===0?"No medical bed":b===3?"Tier 3 bed. Heals minor injuries":b===2?"Tier 2 bed. Heals minor and moderate injuries":b===1?"Tier 1 bed. Heals every injury":"";
function dspInjuryHtml(f){ const v=f.injury||"", x=dspInj(v);
  return `<div class="wide"><span class="dsp-l">How badly are you injured?</span><div class="dsp-inj" role="group" aria-label="How badly are you injured?">${DSP_INJ.map(([k,n,t,s])=>`<button type="button" class="dsp-ship ${k}" data-dspset="injury" data-v="${k}" aria-pressed="${v===k}"><b>${n}</b>${t?`<span>${t}</span>`:""}<small>${s||"Pick this if you can't tell."}</small></button>`).join("")}</div>
    <div class="muted dsp-small">${x?x[4]:"Your helmet display shows your injuries at the lower left. Tier 1 is the worst, tier 3 the mildest."}</div></div>`; }
// Can this medic's own bed heal you? If not, where you need to go, and what they charge to take you there
function dspBedFit(p,f){ const n=dspInjN(f.injury), b=p.desk.bed; if(p.desk.service!=="medical"||!n||b==null) return ""; if(b&&b<=n) return `<div class="note ok">${esc(p.name)} has a tier ${b} bed, so they can heal this on their ship.</div>`;
  const k=n===1?"hospital":"station", X=(p.desk.extras||[]).find(e=>e.k===k)||(n===2?(p.desk.extras||[]).find(e=>e.k==="hospital"):null), on=X&&(f.extras||[]).includes(X.k), to=n===1?"a hospital in a city":n===2?"a station clinic":"any station clinic";
  return `<div class="note warn"><b>${b?`Their tier ${b} bed can't heal a ${n===1?"severe":"moderate"} injury.`:"Their ship has no medical bed."}</b> They can still revive and stabilize you. To heal it you need ${to}. ${X?on?"You've added that to your request.":`<button type="button" class="btn small" data-dspx="${X.k}">Add it for ${X.price&&p.desk.unit!=="free"?pmA(X.price):"no extra"}</button>`:`${esc(p.name)} doesn't list a trip there, so ask them first or pick someone else.`}</div>`; }

// ---- the request form: the extras to tick and the bill so far
function dspExtrasHtml(p,f){ const L=(p.desk.extras||[]).filter(e=>e.k!=="patient"), each=dspEach(p.desk), one=each?`<div class="pm-box"><div class="k">More than one patient?</div><div class="dsp-ex"><span>Price per extra patient</span><b>+${pmA(each)}</b></div><div class="muted dsp-small">It's added to your bill when you enter more than one under "People who need help".</div></div>`:"", svc=p.desk.service, free=p.desk.unit==="free", q=p.desk.unit==="quote"; if(!L.length) return one;
  return `${one}<div class="pm-box"><div class="k">What else do you need?</div><div class="dsp-xs">${L.map(e=>`<label class="dsp-x"><input type="checkbox" data-dspx="${esc(e.k)}" ${(f.extras||[]).includes(e.k)?"checked":""}><span>${esc(DSP_KNOWN(svc,e.k)?.[1]||e.label)}</span><b>${q?"In the quote":free?"Free":dspFee(e.price)}</b></label>`).join("")}</div></div>`; }
const dspTermsHtml=t=>{ const L=String(t||"").split("\n").map(x=>x.trim()).filter(Boolean); return L.length?`<ul class="dsp-ul">${L.map(x=>`<li>${esc(x)}</li>`).join("")}</ul>`:`<div class="muted">No special terms.</div>`; };
const dspFlags=w=>{ const f=w?.flags||{}, o=[]; if(f.unpaid) o.push(`${plural(f.unpaid,"unpaid bill")} in 90 days`); if(f.noshow) o.push(`${plural(f.noshow,"service")} not provided in 90 days`); return o.map(t=>`<span class="pm-badge bad">${t}</span>`).join(""); };
function dspPauseHtml(){ const p=dspMine()?.pause; return p?`<div class="note bad dsp-pause" role="alert"><b>Services are paused for you.</b> ${esc(p.message)} You can still pay open bills, answer reports and use the rest of Quantum.</div>`:""; }

// ---- the provider's set-up: rules and extras to tick
const dspRules=d=>{ const L=String(d.terms||"").split("\n").map(x=>x.trim()).filter(Boolean), K=DSP_TERMS[d.service]; return {on:K.filter(t=>L.includes(t)),own:String(d.terms||"").split("\n").filter(x=>!K.includes(x.trim())).join("\n")}; };
function dspSetRules(d,on,own){ d.terms=[...DSP_TERMS[d.service].filter(t=>on.includes(t)),...(own?[own]:[])].join("\n"); }
function dspRulesHtml(d){ const R=dspRules(d), free=d.unit==="free", K=DSP_TERMS[d.service].filter(t=>!(free&&DSP_PAIDT.test(t)));
  return `<div class="dsp-xs">${dspFixed(d).map(t=>`<div class="dsp-x dsp-dis dsp-fix"><i aria-hidden="true">✓</i><span><b>${DSP_HEAD[t]} <em>Always included</em></b>${esc(t)}</span></div>`).join("")}${K.map(t=>`<label class="dsp-x ${t===DSP_ABANDON?"dsp-dis":""}"><input type="checkbox" data-dsprule="${esc(t)}" ${R.on.includes(t)?"checked":""}><span>${t===DSP_ABANDON?"<b>Right to abandon the rescue</b>":""}${esc(t)}</span></label>`).join("")}</div>
    <label class="dsp-f">Your own terms<textarea class="field" rows="2" maxlength="600" data-dspown="1" placeholder="Anything else they should agree to, one per line">${esc(R.own)}</textarea></label>`; }
function dspOfferHtml(d){ const free=d.unit==="free", q=d.unit==="quote", X=d.extras=d.extras||[], own=X.filter(e=>!DSP_KNOWN(d.service,e.k)), fee=(k,e)=>free||q||!e?"":`<input class="field" data-dspxp="${k}" inputmode="numeric" placeholder="${k==="patient"?"Price in aUEC":"Fee, empty if included"}" aria-label="Fee in aUEC" value="${esc(e?.price||"")}">`;
  return `<div class="dsp-xs fee">
      ${Object.entries(DSP_X[d.service]).filter(([k])=>k!=="patient"||d.unit==="flat").map(([k,[t]])=>{ const e=X.find(x=>x.k===k); return `<div class="dsp-x"><label><input type="checkbox" data-dspxo="${k}" ${e?"checked":""}><span>${esc(t)}</span></label>${fee(k,e)}</div>`; }).join("")}
      ${own.map(e=>`<div class="dsp-x own"><input class="field" maxlength="60" data-dspxl="${esc(e.k)}" placeholder="Your own extra" aria-label="Your own extra" value="${esc(e.label)}">${fee(e.k,e)}<button type="button" class="btn small ghost" data-dspxx="${esc(e.k)}" aria-label="Remove this extra">Remove</button></div>`).join("")}
      ${own.length<4?`<div class="dsp-xadd"><button type="button" class="btn small" data-dspxadd="1">+ Add your own</button></div>`:""}</div>`; }
function dspBedHtml(d){ if(d.service!=="medical") return ""; const b=d.bed; return `<div><span class="dsp-l">Best medical bed on your ship</span><div class="fchips">${[[1,"Tier 1"],[2,"Tier 2"],[3,"Tier 3"],[0,"No bed"]].map(([v,t])=>`<button type="button" class="fchip" data-dspbed="${v}" aria-pressed="${b===v}">${t}</button>`).join("")}</div><div class="muted dsp-small dsp-hint">${b==null?"Filled in from your ship when Quantum knows it. Patients see what you can heal on board.":`${dspBedTxt(b)}.${/apollo/i.test(d.ship||"")?" On an Apollo it depends on the modules you fly with.":""}`}</div></div>`; }

// ---- the bill on a running job
const dspNo=j=>`Q-${String(j.id).padStart(5,"0")}`, dspDue=j=>j.pay?.state==="due"?j.pay.due:null;
const dspDate=t=>new Date(t*1000).toLocaleString([], {day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"});
function dspReceipt(j){ const pro=j.role==="provider", L=j.lines||[{k:"base",t:DSP_BASE[j.service],a:j.total??j.est??0}], P=j.pay||{}, me=S.so?.st?.me?.name||"You", from=pro?j.provider_name||me:j.provider_name||j.with.name, to=pro?j.client_name||j.with.name:j.client_name||me;
  const st=j.status==="voided"?["Nothing owed","void"]:j.status==="unpaid"?["Not paid","bad"]:P.state==="due"?[P.sent?"Payment sent":"To pay","due"]:P.how==="auto"?["Not confirmed","void"]:["cancelled","expired","declined"].includes(j.status)&&P.state!=="paid"?["Called off","void"]:dspSum(L)?["Paid","paid"]:["Free","paid"];
  const how={seen:"Quantum saw the exact amount arrive.",said:`${pro?"You":esc(j.with.name)} confirmed the payment.`,client:`${pro?esc(j.with.name)+" says":"You said"} it's paid.`,auto:"Nobody confirmed a payment in 3 days.",mod:"Closed by the moderation team."}[P.how]||"";
  return `<div class="dsp-rc"><div class="dsp-rh"><span class="dsp-ic sm">${DSP[j.service].ic}</span><div><b>${P.state==="due"?"Invoice":"Receipt"}</b><small>${dspNo(j)} · ${dspDate(j.ended||P.at||j.created)}</small></div><span class="dsp-stamp ${st[1]}">${st[0]}</span></div>
    <div class="dsp-ft"><div><span>From</span><b>${esc(from)}</b></div><div><span>To</span><b>${esc(to)}</b></div></div>${dspLinesHtml(L)}
    <div class="dsp-tt"><span>Total</span><b>${dspSum(L)?pmA(dspSum(L)):"Free"}</b></div>${how?`<small class="muted">${how}</small>`:""}<small class="muted">For fun, between players. Paid in game in aUEC.</small></div>`; }
const dspWatchHtml=(j,pro)=>S.dsp.st?.watch?`<div class="dsp-wt"><i></i>${pro?"Quantum is watching your balance. This closes by itself when the exact amount arrives.":"Quantum is watching your balance and tells them when the amount leaves."}</div>`:`<div class="muted dsp-small">${pro?"Quantum can't see your aUEC balance right now, so confirm the payment yourself. Game telemetry has to be on in Settings for it to close by itself.":"Quantum can't see your balance right now. Press the button once you've paid."}</div>`;
function dspPayHtml(j){ const P=j.pay; if(!P||P.state!=="due") return ""; const pro=j.role==="provider", nm=pro?j.client_name:j.provider_name||j.with.name, base=dspSum((j.lines||[]).filter(x=>x.k!=="tip")), billed=j.status==="billed";
  if(pro) return `<div class="dsp-pay"><div class="dsp-amt"><span>${P.sent?`${esc(j.with.name)} says it's paid`:"Waiting for"}</span><b>${pmA(P.due)}</b></div>${P.sent?`<div class="muted dsp-small">${P.sent_seen?"Their Quantum saw the amount leave. Accept the transfer in game if it asks you to.":"Check your balance in mobiGlas. Accept the transfer if the game asks you to."}</div>`:""}${dspWatchHtml(j,true)}
      ${dspTile({a:'data-dsppay="got"',t:"I've been paid",s:billed?"Closes the job for both of you":"You can hand over the ship",ic:"done",cls:P.sent||!S.dsp.st?.watch?"now":""})}</div>`;
  const tips=billed&&!P.sent&&base?`<div class="dsp-eta"><span>Add a tip?</span><div class="fchips">${[0,5,10,20].map(p=>{ const v=Math.round(base*p/100); return `<button type="button" class="fchip" data-dsptip="${v}" aria-pressed="${(P.tip||0)===v}">${p?`${p}%`:"No tip"}</button>`; }).join("")}</div></div>`:"";
  return `<div class="dsp-pay"><div class="dsp-amt"><span>${P.sent?"You've paid":"To pay"}</span><b>${pmA(P.due)}</b>${P.sent?"":`<button type="button" class="btn small" data-dspcopy="${P.due}">Copy amount</button>`}</div>${tips}
    ${P.sent?`<div class="muted dsp-small">Waiting for ${esc(j.with.name)} to receive it. It closes by itself after 48 hours if they say nothing.</div>`:`<ol class="dsp-how"><li>Open mo.TRADER in your mobiGlas.</li><li>Send exactly <b>${pmA(P.due)}</b> to <b>${esc(nm)}</b> <button type="button" class="btn small ghost dsp-copy" data-dspcopy="${esc(nm)}">Copy name</button></li><li>They accept it in game.</li></ol>${P.due>1e6?`<div class="muted dsp-small">The game may cap a single transfer at about 1 million aUEC. Send it in parts if so. Quantum adds them up.</div>`:""}${dspWatchHtml(j,false)}
    ${dspTile({a:'data-dsppay="sent"',t:"I've paid",s:`${esc(j.with.name)} is asked to confirm it`,ic:"done",cls:"now"})}`}</div>`; }
// Provider, when the work is done: what's on the bill, untick what you didn't do
function dspFinishHtml(j){ const x=S.dsp.acc[j.id], L=j.lines||[], skip=x.skip=x.skip||[], free=j.unit==="free", paid=j.pay?.state==="paid", keep=L.filter(l=>!(l.k.startsWith("x:")&&skip.includes(l.k.slice(2)))), off=Math.min(dspNum(x.off)||0,dspSum(keep)), sum=dspSum(keep)-off, [t,s,ic]=dspDo("complete",j.service), dep=L.find(l=>l.k==="deposit")?.a;
  if(paid||j.service==="rental"&&j.pay) return dspTile({a:'data-dspact="complete"',t,s:paid?dep?`Give back their ${pmA(dep)} deposit if it came back as agreed`:s:"They haven't paid yet. The bill stays open",ic,cls:"now"});
  return `<div class="dsp-fin">${dspLinesHtml(L,{pick:true,skip})}${free?`<label class="dsp-in wide">Tip in aUEC, if they gave you one<input class="field" data-dsptotal="1" inputmode="numeric" value="${esc(x.total||"")}"></label>`:""}${free||!dspSum(keep)?"":`<label class="dsp-in wide">Take something off, in aUEC<input class="field" data-dspoff="1" inputmode="numeric" placeholder="No discount" value="${esc(x.off||"")}"></label>`}
    ${dspTile({a:'data-dspact="complete"',t:sum?`${t}. Send the bill`:t,s:sum?`${esc(j.with.name)} pays you ${pmA(sum)}`:"Nothing to pay",ic,cls:"now"})}${L.some(l=>l.k.startsWith("x:"))?`<div class="muted dsp-small">Untick anything you didn't do.</div>`:""}</div>`; }
// Client, on the way: add one of their extras at their price
const dspMenuHtml=j=>j.menu?.length?`<div class="dsp-eta"><span>Need something else?</span><div class="fchips">${j.menu.map(e=>`<button type="button" class="fchip dsp-q" data-dspadd="${esc(e.k)}" data-p="${e.price}">+ ${e.k==="patient"?"Another patient":esc(DSP_KNOWN(j.service,e.k)?.[1]||e.label)}${e.price?` <small>${pmShort(e.price)}</small>`:""}</button>`).join("")}</div></div>`:"";

// ---- something went wrong
const DSP_RP={unpaid:["They didn't pay","They have 48 hours to pay or answer. If they do neither, their Services are paused."],not_returned:["They didn't return the ship","They have 48 hours to bring it back or answer. If they do neither, their Services are paused."],
  not_provided:["I didn't get this service","They have 48 hours to answer. You don't pay while it's open. If they agree or don't answer, you owe nothing."],not_provided_paid:["I didn't get this service","They have 48 hours to pay you back or answer. Quantum can't take the aUEC back for you, but if they do neither, their Services are paused."],deposit:["I didn't get my deposit back","They have 48 hours to answer. If they don't, their Services are paused."]};
function dspCaseHtml(j){ const c=j.case, R=S.dsp.rep=S.dsp.rep||{}, r=R[j.id]=R[j.id]||{kind:null,note:""}, now=Date.now()/1000, w=esc(j.with.name), paid=j.pay?.state==="paid", back=c&&(c.kind==="deposit"||c.kind==="not_provided"&&paid);
  if(c&&["open","contested"].includes(c.state)){ const left=c.until?`<b data-dspdue="${c.until}">${dspClock(Math.max(0,c.until-now))}</b>`:"";
    return `<div class="dsp-case"><b>${esc(c.what)}</b>${c.state==="contested"?`<p>You and ${w} disagree. The moderation team looks at it and decides. Neither of you is paused meanwhile.</p>`:c.mine?`<p>${w} has ${left} left to answer. If they don't, it counts against them.</p>`:`<p>${w} says: “${esc(c.note)}”</p><p>You have ${left} left to answer. If you don't, it counts and pauses Services for you.</p>`}
      ${c.mine?`<div class="pm-acts"><button class="btn small ghost" data-dspcase="withdraw">${back?"They paid me back. Close it":"Take the report back"}</button></div>`:c.state==="open"?`${c.kind==="unpaid"?`<div class="muted dsp-small">To settle it, pay the bill and ask ${w} to confirm.</div>`:back?`<div class="muted dsp-small">If they're right, pay them back and ask them to close the report.</div>`:""}<textarea class="field" rows="2" maxlength="500" data-dsprn="1" placeholder="If it isn't right, say what happened" aria-label="Your answer">${esc(r.note)}</textarea>
        <div class="pm-acts"><button class="btn small primary" data-dspcase="contest">That isn't right</button>${c.kind==="not_provided"&&!paid?`<button class="btn small" data-dspcase="agree">They're right. Drop the bill</button>`:""}</div>`:""}</div>`; }
  const done=c?`<div class="dsp-case done"><b>${esc(c.what)}</b><p>${{upheld:c.mine?"It counted against them.":"It counted against you.",agreed:"Settled. Nothing was owed.",settled:"Settled.",dismissed:"Closed by the moderation team without a strike."}[c.state]||""}${c.reason?` ${esc(c.reason)}.`:""}</p></div>`:"";
  if(done||!j.can_report?.length) return done+(j.report_at&&j.report_at>now?`<div class="muted dsp-small">Not paid? You can report it in <span data-dspdue="${j.report_at}">${dspClock(j.report_at-now)}</span>.</div>`:"");
  if(!r.kind) return `<div class="pm-acts dsp-rpb">${j.can_report.map(k=>`<button type="button" class="btn small ghost" data-dsprep="${k}">${DSP_RP[k][0]}</button>`).join("")}</div>`;
  return `<div class="dsp-case"><b>${DSP_RP[r.kind][0]}</b><p>${(paid&&DSP_RP[r.kind+"_paid"]||DSP_RP[r.kind])[1]}</p><textarea class="field" rows="3" maxlength="500" data-dsprn="1" placeholder="What happened?" aria-label="What happened">${esc(r.note)}</textarea><div class="muted dsp-small">${w} can read this. A made-up report can pause your own Services.</div>
    <div class="pm-acts"><button class="btn small primary" data-dspcase="open">Send the report</button><button class="btn small ghost" data-dsprep="">Back</button></div></div>`; }
const dspSetJob=j=>{ const m=dspMine(); if(!m||!j) return; for(const L of [m.jobs,m.past]){ const i=L.findIndex(x=>x.id===j.id); if(i>=0) L[i]=j; } };

// Redraw after a box was changed. Leaving a box is also the moment something else is clicked, so it waits for that click, and the
// box you're in by then keeps its cursor
function dspSoon(){ clearTimeout(S.dsp.soon); S.dsp.soon=setTimeout(()=>{ if(S.tab!=="pm-services") return; const P=$("pm-panel"), a=P.contains(document.activeElement)&&document.activeElement.matches("input,textarea,select")?document.activeElement:null, k=a&&[...a.attributes].find(x=>x.name.startsWith("data-dsp")), at=a&&!["checkbox","radio"].includes(a.type)?[a.selectionStart,a.selectionEnd]:null, y=P.scrollTop;
    pmRender(); P.scrollTop=y; const e=k&&P.querySelector(`[${k.name}="${CSS.escape(k.value)}"]`); if(e){ e.focus({preventScroll:true}); if(at) try{ e.setSelectionRange(...at); }catch(_){} } },220); }

// ---- what the buttons do (dspWire in dispatch.js calls this after each redraw)
function dspBillWire(P){ const D=S.dsp, on=(sel,fn)=>{ for(const el of P.querySelectorAll(sel)) el.onclick=e=>{ e.preventDefault(); fn(el); }; }, chg=(sel,fn)=>{ for(const el of P.querySelectorAll(sel)) el.onchange=()=>fn(el); }, inp=(sel,fn)=>{ for(const el of P.querySelectorAll(sel)) el.oninput=()=>fn(el); };
  const job=el=>{ const id=+el.closest("[data-dspjob]")?.dataset.dspjob, m=dspMine(); return [...m.jobs,...m.past].find(j=>j.id===id); }, prev=()=>{ const b=$("dsp-prev"); if(b) b.innerHTML=dspPreview(); };
  const flip=k=>{ const L=D.form.extras=D.form.extras||[]; D.form.extras=L.includes(k)?L.filter(x=>x!==k):[...L,k]; D.agree=false; pmRender(); };
  on("button[data-dspx]",el=>flip(el.dataset.dspx)); chg("input[data-dspx]",el=>flip(el.dataset.dspx));
  // set-up
  chg("[data-dsprule]",el=>{ const R=dspRules(D.edit), t=el.dataset.dsprule; dspSetRules(D.edit,el.checked?[...R.on,t]:R.on.filter(x=>x!==t),R.own); if(t===DSP_MULTI&&D.edit.unit==="flat"){ dspPatient(el.checked); pmRender(); if(el.checked) P.querySelector('[data-dspxp="patient"]')?.focus(); return; } prev(); });
  inp("[data-dspown]",el=>{ dspSetRules(D.edit,dspRules(D.edit).on,el.value); prev(); });
  const dspPatient=yes=>{ const X=D.edit.extras.filter(e=>e.k!=="patient"); D.edit.extras=yes?[{k:"patient",label:DSP_XN.patient,price:""},...X]:X; };      // its term and its price go together
  chg("[data-dspxo]",el=>{ const k=el.dataset.dspxo, X=D.edit.extras; if(k==="patient"){ const R=dspRules(D.edit); dspSetRules(D.edit,el.checked?[...R.on,DSP_MULTI]:R.on.filter(t=>t!==DSP_MULTI),R.own); dspPatient(el.checked); return pmRender(); } if(el.checked) X.push({k,label:DSP_XN[k],price:""}); else D.edit.extras=X.filter(e=>e.k!==k); pmRender(); });
  inp("[data-dspxp]",el=>{ D.edit.extras.find(e=>e.k===el.dataset.dspxp).price=el.value; prev(); }); inp("[data-dspxl]",el=>{ D.edit.extras.find(e=>e.k===el.dataset.dspxl).label=el.value; prev(); });
  on("[data-dspxadd]",()=>{ D.edit.extras.push({k:"new"+Date.now(),label:"",price:""}); pmRender(); const a=P.querySelectorAll("[data-dspxl]"); a[a.length-1]?.focus(); }); on("[data-dspxx]",el=>{ D.edit.extras=D.edit.extras.filter(e=>e.k!==el.dataset.dspxx); pmRender(); });
  on("[data-dspbed]",el=>{ D.edit.bed=+el.dataset.dspbed; D.edit.bedSet=true; pmRender(); });
  for(const el of P.querySelectorAll('.dsp-edit [data-dspd="ship"]')) el.onchange=()=>{ if(D.edit?.service!=="medical"||D.edit.bedSet) return; const b=dspBedOf(el.value); if(b!=null&&b!==D.edit.bed){ D.edit.bed=b; dspSoon(); } };
  // the bill
  chg("[data-dspdone]",el=>{ const x=D.acc[job(el).id], k=el.dataset.dspdone; x.skip=el.checked?x.skip.filter(z=>z!==k):[...x.skip,k]; pmRender(); });
  inp("[data-dspoff]",el=>{ D.acc[job(el).id].off=el.value; }); chg("[data-dspoff]",()=>dspSoon());
  const pay=async(el,b)=>{ const j=job(el); el.disabled=true; const r=await dspCall("pay",{id:j.id,...b}); if(!r.ok){ el.disabled=false; return toast(r.error); } dspSetJob(r.job); pmRender(); return r.job; };
  on("[data-dsptip]",el=>pay(el,{do:"tip",tip:+el.dataset.dsptip}));
  on("[data-dsppay]",async el=>{ const w=job(el).with.name, k=el.dataset.dsppay; if(await pay(el,{do:k})) toast(k==="got"?"Payment confirmed":`${w} is asked to confirm it`); });
  on("[data-dspadd]",async el=>{ const j=job(el), n=+el.dataset.p; if(n&&!await qConfirm({title:"Add this to your bill?",text:`${el.textContent.replace(/^\+\s*/,"").replace(/\s*[\d.]+[kM]?$/,"")} costs ${pmA(n)} more. ${j.with.name} sees it straight away.`,ok:"Add it",cancel:"Not now"})) return; const r=await dspCall("update",{id:j.id,extra:el.dataset.dspadd,price:n}); if(!r.ok) return toast(r.error); dspSetJob(r.job); pmRender(); toast("Added"); });
  on("[data-dsprc]",el=>{ const id=+el.dataset.dsprc; D.rc=D.rc===id?null:id; pmRender(); });
  // reports
  inp("[data-dsprn]",el=>{ D.rep[job(el).id].note=el.value; }); on("[data-dsprep]",el=>{ D.rep[job(el).id].kind=el.dataset.dsprep||null; pmRender(); P.querySelector("[data-dsprn]")?.focus(); });
  on("[data-dspcase]",async el=>{ const j=job(el), r0=D.rep[j.id], a=el.dataset.dspcase; if(a==="agree"&&!await qConfirm({title:"Drop the bill?",text:`${j.with.name} owes you nothing for this job, and it closes. It doesn't count against you.`,ok:"Drop it",cancel:"Keep it"})) return;
    const r=await dspCall("case",{id:j.id,do:a,kind:r0.kind,note:r0.note}); if(!r.ok) return toast(r.error); D.rep[j.id]=null; dspSetJob(r.job); pmRender(); toast({open:"Report sent",contest:"Sent to the moderation team",agree:"Bill dropped",withdraw:"Report taken back"}[a]); }); }
