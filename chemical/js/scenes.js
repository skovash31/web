// Ready-made scenes, goals, and saving or loading whole worlds.
const XO=(W-232)>>1;
function wipe(){for(const k of['S','Q','L','P','F'])sim[k].fill(0);sim.T.fill(sim.amb);sim.critters=[];sim.plants=[];sim.zones=[];sim.parts=[]}
const rect=(x,y,w,h,k,o={})=>{for(let b=y;b<y+h;b++)for(let a=x;a<x+w;a++){if(a<0||b<0||a>=W||b>=H)continue;const i=b*W+a;if(k=='#')sim.put(i,1,sim.amb,0,1);else{sim.clr(i);sim.place(i,ID[k],o.t||298,o.f||'auto')}}};
const cup=(x,y,w,h)=>{rect(x,y,2,h,'#');rect(x+w-2,y,2,h,'#');rect(x,y+h-2,w,2,'#')};
const ground=(x,w,h)=>{for(let b=H-h;b<H;b++)for(let a=x;a<x+w;a++){const q=b>H-h+2&&b<H-1&&a%2==0&&b%2==0;sim.put(b*W+a,q?WATER:ID.Soil,298,undefined,!q)}};
const seed=(x,h,k)=>sim.put((H-h-1)*W+x,ID[k],298);
const SCENES={
 lab:['Starter lab',()=>{const g=150;ground(g,W-g,20);rect(0,H-20,g,20,'#');cup(16,H-76,54,56);rect(18,H-58,50,36,'H2O');cup(88,H-64,46,44);rect(90,H-46,42,24,'CuSO4',{f:'aq'});rect(108,H-80,7,12,'Fe');[[170,'BSeed'],[192,'Seed'],[214,'BSeed'],[236,'Seed'],[258,'BSeed'],[280,'Seed']].forEach(s=>seed(s[0],20,s[1]));sim.addMonkey(226,H-21)}],
 jungle:['Monkey jungle',()=>{ground(0,W,28);for(let x=14,n=0;x<W-6;x+=22,n++)seed(x,28,n%2?'Seed':'BSeed');for(const x of[60,140,220])sim.addMonkey(x,H-29)}],
 boom:['Demolition yard',()=>{ground(0,W,12);for(const x of[48,90,132]){cup(x,H-48,28,36);rect(x+2,H-30,24,16,'TNT')}for(let n=0;n<6;n++)rect(186,H-24-n*12,50,11,n%2?'Wood':'Fe',{f:'block'});rect(250,H-30,14,18,'TNT');sim.addMonkey(16,H-13)}],
 fireworks:['Flame colors',()=>{rect(0,H-6,W,6,'#');['LiCl','NaCl','KCl','CuCl2','BaCl2','SrCl2'].forEach((k,i)=>{const x=14+i*46;cup(x,H-36,32,30);rect(x+2,H-20,28,12,k);sim.zones.push({x:x-1,y:H-38,w:34,h:34,t:2100})})}],
 forge:['Forge and freezer',()=>{rect(0,H-8,W,8,'#');const c=(x,k,t)=>{cup(x,H-68,70,60);rect(x+2,H-42,66,32,k);sim.zones.push({x:x-2,y:H-72,w:74,h:64,t})};c(16,'Fe2O3',1900);for(let i=0;i<sim.N;i++)if(sim.S[i]==ID.Fe2O3&&Math.random()<.45)sim.put(i,ID.C,298);c(109,'SiO2',2200);c(202,'H2O',200)}],
 volcano:['Baking soda volcano',()=>{rect(0,H-6,W,6,'#');const m=W>>1;for(let y=0;y<80;y++)for(let x=-84+y;x<=84-y;x++){if(Math.abs(x)<9&&y>6)continue;const i=(H-7-y)*W+m+x;if(y<66)sim.put(i,Math.abs(x)<12&&y>4?1:ID.Soil,298,0,1)}rect(m-8,H-54,17,40,'NaHCO3');rect(m-10,24,21,34,'CH3COOH',{f:'aq'})}],
 rain:['Golden rain',()=>{rect(0,H-8,W,8,'#');cup(79,H-112,130,104);rect(81,H-94,63,84,'Pb(NO3)2',{f:'aq'});rect(144,H-94,63,84,'KI',{f:'aq'})}],
 alkali:['Alkali metals vs water',()=>{rect(0,H-8,W,8,'#');['Li','Na','K','Rb','Cs'].forEach((k,i)=>{const x=10+i*55;cup(x,H-60,46,52);rect(x+2,H-38,42,28,'H2O');rect(x+20,H-110-i*9,6,7,k)})}],
 empty:['Empty chamber',()=>rect(0,H-6,W,6,'#')]};
// goals: [id, title, hint, test]
const any=f=>{for(let i=0;i<sim.N;i++)if(sim.S[i]>1&&f(i))return true;return false},isL=(k,p)=>any(i=>sim.S[i]==ID[k]&&sim.P[i]==p);
const GOALS=[
 ['water','Make water','Burn hydrogen with oxygen.',r=>r.has('H2O')],['salt','Make table salt','Sodium and chlorine do it on their own.',r=>r.has('NaCl')],
 ['fizz','Make something fizz','Vinegar meets baking soda.',r=>r.has('CH3COONa')],['split','Split water apart','Use Zap on a pool of water.',(r,f)=>f.split],
 ['rust','Rust some iron','Iron, water, air and patience.',r=>r.has('Fe2O3')],['gold','Make golden rain','Mix lead(II) nitrate and potassium iodide in water.',r=>r.has('PbI2')],
 ['boom','Set off a chemical explosion','Try hydrogen and oxygen with a little heat.',(r,f)=>f.chemBoom],['iron','Pour liquid iron',()=>'Iron melts at '+ft(1811)+'.',()=>isL('Fe',1)],
 ['smelt','Smelt iron ore','Heat iron(III) oxide with carbon.',(r,f)=>f.smelt],['brass','Make brass','Melt copper and zinc together.',r=>r.has('CuZn')],
 ['bronze','Make bronze','Copper again, with tin this time.',r=>r.has('Cu3Sn')],['ln2','Make liquid nitrogen',()=>'Cool nitrogen below '+ft(77)+'.',()=>isL('N2',1)],
 ['dry','Make dry ice','Freeze carbon dioxide.',()=>isL('CO2',0)],['banana','Grow bananas','Plant a banana seed in watered soil.',()=>sim.plants.some(p=>p.fruit)],
 ['feed','Feed the monkey','Bananas, obviously.',()=>sim.critters.some(c=>c.eat>0)],['glass','Make real glass','Sand and sodium carbonate, very hot.',r=>r.has('Na2SiO3')],
 ['acid','Make sulfuric acid','Burn sulfur, oxidize it over platinum, add water.',r=>r.has('H2SO4')],['al','Win aluminium','Use Zap on molten aluminium oxide.',(r,f)=>f.al],
 ['plasma','Make plasma','Place any gas as plasma, or get it really hot.',()=>any(i=>sim.T[i]>9000)],['xenon','Make a noble gas react','Xenon and fluorine, hot.',r=>r.has('XeF2')]];
// worlds
const b64=a=>{const u=new Uint8Array(a.buffer,a.byteOffset,a.byteLength);let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));return btoa(s)},un64=(s,A)=>{const b=atob(s),u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return new A(u.buffer)};
function packWorld(){const pal=[''],ix={'':0},g=i=>{const k=SUB[i].k;if(ix[k]===undefined){ix[k]=pal.length;pal.push(k)}return ix[k]};return{w:W,h:H,pal,S:b64(sim.S.map(g)),Q:b64(sim.Q.map(g)),T:b64(Uint16Array.from(sim.T)),P:b64(sim.P.map((p,i)=>p|sim.F[i]<<2)),c:sim.critters,p:sim.plants,z:sim.zones,amb:sim.amb}}
function loadWorld(d){const S=un64(d.S,Uint16Array),Q=un64(d.Q,Uint16Array),T=un64(d.T,Uint16Array),P=un64(d.P,Uint8Array);if(S.length!=d.w*d.h)throw Error('bad world');wipe();const dx=(W-d.w)>>1,dy=H-d.h;
 for(let i=0;i<S.length;i++){const x=i%d.w+dx,y=(i/d.w|0)+dy;if(x<0||y<0||x>=W||y>=H)continue;const j=y*W+x,id=ID[d.pal[S[i]]]||0;if(id)sim.put(j,id,T[i],P[i]&3,P[i]>>2);else sim.T[j]=T[i];sim.Q[j]=ID[d.pal[Q[i]]]||0}
 const mv=o=>{o.x+=dx;o.y+=dy;return o};sim.critters=d.c.map(c=>{c.held=false;c.tgt=c.kt=undefined;return mv(c)});sim.plants=d.p.map(p=>{mv(p);p.tips.forEach(t=>{mv(t);if(t.fx!==undefined){t.fx+=dx;t.fy+=dy}});return p});sim.zones=d.z.map(mv)}
