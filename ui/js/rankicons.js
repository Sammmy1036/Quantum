// ---- Default rank insignia for orgs (Ranks › Edit › Default Icons), named after naval ranks to suit a space fleet. Drawn here, in Quantum's own style:
// bronze chevrons and diamonds for the lowest ranks, steel plates and stars in the middle, gold wings and laurels at
// the top. Picking one turns it into the same 128px PNG an uploaded picture becomes (ogIconFile), so the server and
// every place a rank icon shows need nothing new.
// One of several classic scripts sharing one global scope; index.html loads it before orgs.js.

const RK_METAL={
  bronze:[["#ffd2a1",0],["#d28a4c",.45],["#8a4a1e",1]],
  steel:[["#f4f8fd",0],["#a9b6c7",.5],["#55606f",1]],
  gold:[["#fff4b0",0],["#e8bb3c",.5],["#93620e",1]],
};
const RK_EDGE={bronze:"#3a1d08",steel:"#1c2430",gold:"#3d2904"};

// shapes on a 64×64 board
const rkChev=(y,w=40,t=7)=>`M${32-w/2} ${y+w/2}L32 ${y}L${32+w/2} ${y+w/2}L${32+w/2} ${y+w/2+t}L32 ${y+t}L${32-w/2} ${y+w/2+t}Z`;
const rkDia=(cx,cy,r)=>`M${cx} ${cy-r}L${cx+r} ${cy}L${cx} ${cy+r}L${cx-r} ${cy}Z`;
const rkDiaRing=(cx,cy,r,t=6)=>rkDia(cx,cy,r)+" "+rkDia(cx,cy,r-t);
function rkStar(cx,cy,r,ri=r*.42){ let p=""; for(let i=0;i<10;i++){ const a=-Math.PI/2+i*Math.PI/5, k=i%2?ri:r; p+=`${i?"L":"M"}${(cx+k*Math.cos(a)).toFixed(2)} ${(cy+k*Math.sin(a)).toFixed(2)}`; } return p+"Z"; }
const rkPlate=(y=14,h=26)=>`M4 ${y+h}L32 ${y}L60 ${y+h}L55 ${y+h+7}L9 ${y+h+7}Z`;
const rkPent=(cx,cy,r)=>{ let p=""; for(let i=0;i<5;i++){ const a=-Math.PI/2+i*2*Math.PI/5; p+=`${i?"L":"M"}${(cx+r*Math.cos(a)).toFixed(2)} ${(cy+r*Math.sin(a)).toFixed(2)}`; } return p+"Z"; };
const rkWings=(y,span=28)=>[0,1,2].map(i=>{ const yy=y+i*4.2, l=span-i*6; return `M${32-6-l} ${yy}L${32-6} ${yy}L${32-6} ${yy+2.6}L${32-6-l+4} ${yy+2.6}Z M${32+6+l} ${yy}L${32+6} ${yy}L${32+6} ${yy+2.6}L${32+6+l-4} ${yy+2.6}Z`; }).join(" ");
const rkWingV=()=>`M6 14L14 12L32 44L50 12L58 14L32 56Z M12 20L17 19L32 44L47 19L52 20L32 50Z`;
function rkLaurel(){ let p=""; for(let i=0;i<7;i++){ const a=(118+i*19)*Math.PI/180, cx=32+25*Math.cos(a), cy=31+25*Math.sin(a), rot=(118+i*19)-180+90;
    for(const [x,r] of [[cx,rot],[64-cx,-rot]]) p+=`<ellipse cx="${x.toFixed(1)}" cy="${cy.toFixed(1)}" rx="2.8" ry="5.6" transform="rotate(${r.toFixed(0)} ${x.toFixed(1)} ${cy.toFixed(1)})"/>`; }
  return p; }

// [id, name, metal, [paths], extra raw svg]
const RANK_ICONS=[
  ["recruit","Recruit","steel",[rkChev(16,52,11)]],
  ["recruit-1","Spacer Apprentice","bronze",[rkChev(16,52,11)]],
  ["recruit-2","Spacer","bronze",[rkChev(8,52,10),rkChev(26,52,10)]],
  ["apprentice","Able Spacer","bronze",[rkChev(10,44,6),"M14 40L32 22L50 40L44 46L20 46Z"]],
  ["apprentice-1","Leading Spacer","bronze",[rkChev(10,44,6),"M14 40L32 22L50 40L44 46L20 46Z M32 30L36 34L32 38L28 34Z"]],
  ["private","Crewman","bronze",[rkDiaRing(32,32,22,6)]],
  ["private-1","Crewman First Class","bronze",[rkDiaRing(32,32,22,6),rkDia(32,32,5)]],
  ["private-2","Senior Crewman","bronze",[rkDiaRing(32,32,22,6),rkDia(26,32,4.5),rkDia(38,32,4.5)]],
  ["private-first","Master Crewman","bronze",[rkDiaRing(32,32,22,6),rkStar(32,32,7)]],
  ["corporal","Petty Officer 3rd Class","steel",[rkPlate()]],
  ["corporal-1","Petty Officer 2nd Class","steel",[rkPlate(),rkDia(32,34,3.5)]],
  ["specialist","Petty Officer 1st Class","steel",[rkPlate(),rkStar(32,33,6)]],
  ["sergeant","Chief Petty Officer","steel",[rkPlate(18),rkStar(32,36,8)]],
  ["sergeant-1","Senior Chief","steel",[rkChev(4,52,8),rkPlate(20,24),rkStar(32,38,7)]],
  ["sergeant-2","Master Chief","steel",[rkChev(2,48,6),rkChev(12,52,6),rkPlate(26,20),rkStar(32,41,6)]],
  ["master-sergeant","Command Master Chief","steel",[rkDiaRing(32,24,20,6),rkStar(32,24,7),rkChev(38,32,6)]],
  ["warrant-officer","Warrant Officer","gold",[rkStar(32,32,26,11),rkStar(32,32,18,7.6)]],
  ["lieutenant","Ensign","steel",[rkStar(32,32,24,10)]],
  ["lieutenant-1","Lieutenant Junior Grade","steel",[rkStar(32,22,16,7),rkChev(42,28,6)]],
  ["lieutenant-2","Lieutenant","steel",[rkStar(32,18,14,6),rkChev(36,26,5),rkChev(45,26,5)]],
  ["captain","Lieutenant Commander","gold",[rkStar(32,14,10),rkChev(28,44,8)]],
  ["captain-1","Commander","gold",[rkStar(32,13,9),rkChev(24,44,7),rkDia(32,40,4)]],
  ["staff-captain","Captain","gold",[rkDiaRing(32,30,24,5),rkStar(32,32,9)]],
  ["major","Squadron Leader","gold",[rkPent(32,20,12),rkChev(30,44,8)],`<path d="${rkStar(32,21,7)}" fill="#3d2904" opacity=".45"/>`],
  ["major-1","Wing Commander","gold",[rkPent(32,18,11),rkChev(26,40,7),rkWings(46,22)],`<path d="${rkStar(32,19,6.5)}" fill="#3d2904" opacity=".45"/>`],
  ["field-major","Fleet Captain","gold",[rkWings(28,24),rkPent(32,32,11)],`<path d="${rkStar(32,33,6.5)}" fill="#3d2904" opacity=".45"/>`],
  ["colonel","Commodore","gold",[rkWingV(),rkPent(32,28,9)],`<path d="${rkStar(32,29,5.5)}" fill="#3d2904" opacity=".45"/>`],
  ["colonel-1","Rear Admiral","gold",[rkWingV(),rkPent(32,30,8),rkStar(32,10,4)],`<path d="${rkStar(32,31,5)}" fill="#3d2904" opacity=".45"/>`],
  ["commander","Vice Admiral","gold",[rkWingV(),rkDia(32,28,8),rkStar(32,13,5)]],
  ["general","Admiral","gold",[rkStar(32,34,7)],"laurel"],
  ["major-general","Fleet Admiral","gold",[rkStar(25,34,6),rkStar(39,34,6)],"laurel"],
  ["lt-general","High Admiral","gold",[rkStar(32,27,5.5),rkStar(24,39,5.5),rkStar(40,39,5.5)],"laurel"],
  ["fleet-admiral","Grand Admiral","gold",[rkStar(25,28,5.5),rkStar(39,28,5.5),rkStar(25,41,5.5),rkStar(39,41,5.5)],"laurel"],
  ["field-marshal","Supreme Commander","gold",[rkStar(32,34,10),rkStar(20,24,4),rkStar(44,24,4),rkStar(20,44,4),rkStar(44,44,4)],"laurel"],
];
let rkN=0;
function rkSvg(id,size=64){ const ic=RANK_ICONS.find(x=>x[0]===id); if(!ic) return ""; const [,name,metal,paths,extra]=ic, g="rkg"+(++rkN), e=RK_EDGE[metal];
  const grad=`<linearGradient id="${g}" x1="0" y1="0" x2="0.35" y2="1">${RK_METAL[metal].map(([c,o])=>`<stop offset="${o}" stop-color="${c}"/>`).join("")}</linearGradient>`;
  const laurel=extra==="laurel"?`<g fill="url(#${g})" stroke="${e}" stroke-width=".8">${rkLaurel()}</g><path d="M27 54L37 60M37 54L27 60" stroke="url(#${g})" stroke-width="2.4" stroke-linecap="round"/>`:"";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="${size}" height="${size}" role="img" aria-label="${name}"><defs>${grad}</defs>${laurel}
    <path d="${paths.join(" ")}" fill="url(#${g})" fill-rule="evenodd" stroke="${e}" stroke-width="1.1" stroke-linejoin="round"/>${extra&&extra!=="laurel"?extra:""}</svg>`; }
// the 128px PNG a rank icon is saved as
function rkPng(id){ return new Promise((res,rej)=>{ const img=new Image(); img.onload=()=>{ const c=document.createElement("canvas"); c.width=c.height=128;
    c.getContext("2d").drawImage(img,4,4,120,120); res(c.toDataURL("image/png")); }; img.onerror=rej;
  img.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(rkSvg(id,128)); }); }
