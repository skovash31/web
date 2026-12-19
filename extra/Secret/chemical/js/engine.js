// ===== CHEMISTRY DATABASE BUILD =====
const SUB=[{k:'',n:'Empty'},{k:'#',n:'Glass wall',f:'',atoms:{},na:1,M:60,mp:1e5,bp:2e5,d:99,c:[120,136,140]}],ID={'':0,'#':1},EL={},ELK={};
const hex=h=>[1,3,5].map(i=>parseInt(h.substr(i,2),16));
function parseF(f){const st=[{}];let i=0;const num=()=>{let s='';while(/\d/.test(f[i]||''))s+=f[i++];return s?+s:1};
 while(i<f.length){if(f[i]=='('){st.push({});i++}else if(f[i]==')'){i++;const n=num(),t=st.pop(),o=st[st.length-1];for(const e in t)o[e]=(o[e]||0)+t[e]*n}
 else{let e=f[i++];while(/[a-z]/.test(f[i]||''))e+=f[i++];const n=num(),o=st[st.length-1];o[e]=(o[e]||0)+n}}return st[0]}
function add(o){if(ID[o.k]!==undefined)return SUB[ID[o.k]];o.f=o.f||o.k;o.atoms=parseF(o.f);o.M=0;o.na=0;for(const e in o.atoms){if(!EL[e])throw Error('bad element '+e+' in '+o.k);o.M+=EL[e].m*o.atoms[e];o.na+=o.atoms[e]}
 o.sub=o.bp<=o.mp;o.hf=o.k=='H2O'?6010:9*o.mp*Math.min(3,Math.sqrt(o.na));o.hv=o.k=='H2O'?40650:88*Math.min(o.bp,6500);
 o.cs=25*Math.min(o.na,14);o.cg=20.8+8.2*(Math.min(o.na,14)-1);o.ds=o.ds||0;ID[o.k]=SUB.length;o.id=SUB.length;SUB.push(o);return o}
const METAL=new Set('aetplc'.split(''));
ELRAW.split('|').forEach((l,z)=>{const a=l.split(',');EL[a[0]]={s:a[0],n:a[1],m:+a[2],mp:+a[3],bp:+a[4],d:+a[5],x:+a[6],cat:a[7],z:z+1}});
const CATC={t:'#a2a6ad',p:'#b0b2b6',l:'#b4b2a4',c:'#8f9488',u:'#777b84',a:'#c6c6c4',e:'#c0bfb6',m:'#80848a',n:'#cccccc',h:'#886688',g:'#ccccee'};
for(const s in EL){const e=EL[s],k='H N O F Cl Br I At'.split(' ').includes(s)?s+'2':s;ELK[s]=k;e.k=k;add({k,n:e.n,mp:e.mp,bp:e.bp,d:e.d,c:hex(ELCOL[s]||CATC[e.cat]),Hf:0,el:s,cat:'element',metal:METAL.has(e.cat)||s=='Cn'||s=='Fl'})}
CPRAW.split('\n').forEach(l=>{const a=l.split('|');const at=parseF(a[8]||a[0]);const alloy=Object.keys(at).length>1&&Object.keys(at).every(e=>METAL.has(EL[e].cat));
 add({k:a[0],n:a[1],mp:+a[2],bp:+a[3],d:+a[4],c:hex(a[5]),Hf:+a[6],sol:a[7]=='s',f:a[8],cat:alloy?'alloy':at.C&&at.H&&!at.Na?'organic':'compound',metal:alloy})});
const OX={};
for(const l of OXRAW.split('\n')){const a=l.split('|');OX[a[0]]={f:a[1],T:a[6]=='-'?0:+a[6]}; const e=EL[a[0]];const at=parseF(a[1]);const val=at.O*2/at[a[0]];const multi='V Cr Mn Fe Co Ni Cu Sn Pb Tl Hg Nb Mo W Re Ru Rh Pd Ge Sb Te Se Ce U Bi Ti'.split(' ').includes(a[0]);
 add({k:a[1],n:e.n+(multi?'('+['','I','II','III','IV','V','VI','VII'][val]+')':'')+' oxide',mp:+a[3],bp:a[1]=='HgO'?9000:Math.max(+a[3]*1.5,+a[3]+700),d:+a[4],c:hex(a[5]),Hf:+a[2],cat:'oxide'})}
for(const s of 'La Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Ac'.split(' ')){const f=s+'2O3';OX[s]={f,T:650};add({k:f,n:EL[s].n+' oxide',mp:2600,bp:4300,d:7.8,c:hex(s=='Nd'?'#b8b4e0':s=='Er'?'#ecc0cc':'#eeeee8'),Hf:-1830,cat:'oxide',est:1})}
for(const s of 'La Ce Pr Nd Pm Sm Eu Gd Tb Dy Ho Er Tm Yb Lu Ac Np Pu Am Cm Bk Cf'.split(' '))HV[s]=3;
const CAT={},AN={},SALT={};
CATRAW.split('\n').forEach(l=>{const a=l.split('|');CAT[a[0]]={k:a[0],s:a[1],q:+a[2],n:a[3],H:+a[4],E:+a[5],col:a[6]?hex(a[6]):null}});
ANRAW.split('\n').forEach(l=>{const a=l.split('|');AN[a[0]]={k:a[0],q:+a[1],n:a[2],H:+a[3],mp:+a[4],bp:+a[5],d:+a[6]}});
const gcd=(a,b)=>b?gcd(b,a%b):a;
const grp=(s,n)=>n==1?s:(/^([A-Z][a-z]?)$/.test(s)?s+n:'('+s+')'+n);
function sform(c,a){const g=gcd(c.q,a.q),nc=a.q/g,na=c.q/g;return [a.k=='CH3COO'?grp('CH3COO',na)+(nc>1?c.s+nc:c.s):grp(c.s,nc)+grp(a.k,na),nc,na]}
function soluble(c,a){if('H NH4 Li Na K Rb Cs'.split(' ').includes(c)||a=='NO3'||a=='CH3COO')return true;
 if(a=='Cl'||a=='Br')return !['Ag','Pb'].includes(c);if(a=='I')return !['Ag','Pb','Hg'].includes(c);
 if(a=='SO4')return !['Ba','Sr','Pb','Ca'].includes(c);if(a=='F')return !['Ca','Sr','Ba','Mg','Pb','Al'].includes(c);
 if(a=='OH')return ['Ca','Sr','Ba'].includes(c);if(a=='S')return ['Ca','Sr','Ba','Mg'].includes(c);return false}
const NOEX=new Set(['Cu|I','Fe3|I','Ag|OH','Hg|OH','Hg|CO3','Al|CO3','Fe3|CO3','Cr|CO3','Sn|CO3','Al|S','Fe3|S','Cr|S','NH4|OH','NH4|S','Fe3|CH3COO']);
const OVR={};SOVER.split('\n').forEach(l=>{const a=l.split('|');OVR[a[0]]=a});
for(const c in CAT){if(c=='H'){for(const a in ACID){const s=SUB[ID[ACID[a]]];s.cat='acid';s.ion=['H',a];s.ds=AN[a].H-s.Hf;SALT['H|'+a]=s}continue}
 for(const a in AN){if(NOEX.has(c+'|'+a))continue;const C=CAT[c],A=AN[a],[f,nc,na]=sform(C,A),o=OVR[f],ions=nc*C.H+na*A.H;
 let col=C.col?C.col.map(v=>Math.round(v*.75+60)):[240,240,236];if(a=='S'&&!soluble(c,a))col=[50,48,52];
 const s=add({k:f,n:C.n[0].toUpperCase()+C.n.slice(1)+' '+A.n,mp:o?+o[2]:A.mp,bp:o?+o[3]:A.bp,d:o?+o[4]:A.d+(EL[C.s]?Math.min(2.5,EL[C.s].d/5):-.8),c:o&&o[5]?hex(o[5]):col,Hf:o?+o[1]:ions,sol:soluble(c,a),cat:a=='OH'?'base':'salt',est:!o});
 s.ds=ions-s.Hf;s.ion=[c,a];s.nc=nc;s.na_=na;if(C.col)s.sc=C.col;SALT[c+'|'+a]=s}}
SUB[ID.KMnO4].sc=hex('#7a0f78');SUB[ID.K2MnO4].sc=hex('#1f6b46');SUB[ID.NaHCO3].ds=17;SUB[ID.NH3].ds=-34;SUB[ID.C2H5OH].ds=-10;
// other metal halides, estimated with Pauling's electronegativity equation
const HAL={F:['F',1200,2000,4],Cl:['Cl',800,1200,3.8],Br:['Br',700,1100,4.6],I:['I',650,1000,5.2]};
const RX=[],PAIR=new Map(),SOLO=new Map(),EPAIR=new Map(),ESOLO=new Map();let RXBAD=[];
function balance(Rk,Pk){const all=[...Rk,...Pk],n=all.length,els=[...new Set(all.flatMap(k=>Object.keys(SUB[ID[k]].atoms)))];
 const m=els.map(e=>all.map((k,i)=>(SUB[ID[k]].atoms[e]||0)*(i<Rk.length?1:-1)));let r=0;const piv=[];
 for(let c=0;c<n&&r<m.length;c++){let p=r;while(p<m.length&&Math.abs(m[p][c])<1e-9)p++;if(p==m.length)continue;[m[r],m[p]]=[m[p],m[r]];const d=m[r][c];for(let j=0;j<n;j++)m[r][j]/=d;
  for(let i=0;i<m.length;i++)if(i!=r&&Math.abs(m[i][c])>1e-9){const q=m[i][c];for(let j=0;j<n;j++)m[i][j]-=q*m[r][j]}piv.push(c);r++}
 if(piv.length!=n-1)return null;const fr=[...Array(n).keys()].find(c=>!piv.includes(c)),v=Array(n).fill(0);v[fr]=1;piv.forEach((c,i)=>v[c]=-m[i][fr]);
 if(v.some(x=>x<=1e-9))return null;for(let q=1;q<=60;q++)if(v.every(x=>Math.abs(x*q-Math.round(x*q))<1e-6))return v.map(x=>Math.round(x*q));return null}
function rx(Rk,Pk,o={}){for(const k of [...Rk,...Pk])if(ID[k]===undefined){RXBAD.push('missing '+k+': '+Rk+'>'+Pk);return}
 const b=balance(Rk,Pk);if(!b){RXBAD.push('unbalanced '+Rk+'>'+Pk);return}
 const T=o.T||290,R={id:RX.length,R:Rk.map((k,i)=>[ID[k],b[i]]),P:Pk.map((k,i)=>[ID[k],b[i+Rk.length]]),T,max:o.max||1e9,r:o.r||.3,w:o.w||0,cat:o.cat?ID[o.cat]:0,el:o.el,m:o.m,ea:30*T};
 R.dH=R.P.reduce((s,p)=>s+SUB[p[0]].Hf*p[1],0)-R.R.reduce((s,p)=>s+SUB[p[0]].Hf*p[1],0);
 const side=S=>S.map(([i,n])=>(n>1?n+' ':'')+SUB[i].f).join(' + ');R.eq=side(R.R)+' → '+side(R.P);R.key=R.eq+(R.cat?'|'+SUB[R.cat].k:'')+(o.el?'|e':'');
 RX.push(R);const P=o.el?EPAIR:PAIR,S=o.el?ESOLO:SOLO,put=(M,k)=>{M.has(k)?M.get(k).push(R):M.set(k,[R])};
 if(Rk.length==1)put(S,R.R[0][0]);else for(let i=0;i<Rk.length;i++)for(let j=0;j<Rk.length;j++)if(i!=j)put(P,R.R[i][0]*4096+R.R[j][0])}
const uniqP=a=>[...new Set(a)];
RXRAW.split('\n').forEach(l=>{const p=l.split('|'),[a,b]=p[0].split('>'),o={};p.slice(1).forEach(q=>{const[k,v]=q.split('=');o[k]=k=='cat'?v:+v});rx(a.split('+'),b.split('+'),o)});
for(const k in FUELS)rx([k,'O2'],['CO2','H2O'],{T:FUELS[k],r:.6});
ELEC.split('\n').forEach(l=>{const[e,m]=l.split('|'),[a,b]=e.split('>');rx(a.split('+'),b.split('+'),{T:1,r:.5,el:1,m:m?1:0})});
for(const s in OX)if(OX[s].T&&s!='Na')rx([s,'O2'],[OX[s].f],{T:OX[s].T,r:.35});
for(const s in HV)for(const h in HAL){const[H,mp,bp,d]=HAL[h],v=HV[s];let ck=s=='Fe'?(h=='I'?'Fe':'Fe3'):s;if(s=='Cu'&&h=='I')continue;
 let sal=CAT[ck]&&SALT[ck+'|'+h];if(!sal){const x=(EL[h].x-EL[s].x)**2,f=s+h+(v>1?v:''),o=OVR[f];
  sal=add({k:f,n:EL[s].n+' '+AN[h].n,mp:o?+o[2]:v>3?mp*.5:mp,bp:o?+o[3]:v>3?bp*.55:bp,d:o?+o[4]:d,c:o&&o[5]?hex(o[5]):hex(h=='I'?'#c9a458':h=='Br'?'#d8c49c':'#dcdccc'),Hf:o?+o[1]:Math.round(-96.5*x*v/(1+(x/13.5)**1.5)),cat:'salt',est:!o})}
 if(s=='Al'&&h=='Br')continue;const B={F:[290,150],Cl:[300,300],Br:[300,350],I:[330,400]}[h];rx([ELK[s],ELK[h]],[sal.k],{T:B[0]+Math.max(0,EL[s].x-.9)*B[1],r:.5})}
for(const c in CAT){const C=CAT[c],s=C.s;if(c=='H'||c=='NH4'||c=='Fe3')continue;
 if(SALT[c+'|S']&&c!='Hg')rx([s,'S'],[SALT[c+'|S'].k],{T:400+Math.max(0,EL[s].x-.8)*280,r:.4});
 for(const a in ACID){const S=SALT[c+'|'+a];if(!S)continue;if(a=='NO3'){if(C.E>-2&&c!='Al'&&c!='Cr')rx([s,'HNO3'],[S.k,'NO2','H2O'],{T:285,r:.15,w:1})}
  else if(C.E<-.1&&(S.sol))rx([s,ACID[a]],[S.k,'H2'],{T:c=='Pb'?360:C.E<-.5?275:300,r:Math.min(.6,.06+.15*-C.E)*(a=='CH3COO'?.3:1),w:1})}
 for(const d in CAT){const D=CAT[d];if(d=='H'||d=='NH4'||d=='Fe3'||D.E<=C.E+.02||C.E<-2.4)continue;for(const a in AN){if(a=='OH')continue;const x=SALT[d+'|'+a],y=SALT[c+'|'+a];if(x&&y&&x.sol&&y.sol)rx([s,x.k],[y.k,D.s],{T:285,r:.12,w:1})}}}
for(const s in OX){const at=parseF(OX[s].f),v=at.O*2/at[s];const c=s=='Fe'?'Fe3':s;if(CAT[c]&&CAT[c].q==v)for(const a in ACID){const S=SALT[c+'|'+a];if(S&&S.sol)rx([OX[s].f,ACID[a]],[S.k,'H2O'],{T:['Al','Cr'].includes(s)?420:300,r:.15,w:1})}}
// ion exchange: neutralisation, gas release and precipitation, all from solubility rules
const SL=Object.entries(SALT);const prod=(c,a)=>c=='H'&&a=='OH'?['H2O']:c=='H'&&a=='CO3'?['H2O','CO2']:c=='H'&&a=='S'?['H2S']:c=='NH4'&&a=='OH'?['NH3','H2O']:SALT[c+'|'+a]?[SALT[c+'|'+a].k]:null;
for(let i=0;i<SL.length;i++)for(let j=i+1;j<SL.length;j++){const[k1,x]=SL[i],[k2,y]=SL[j],[c1,a1]=k1.split('|'),[c2,a2]=k2.split('|');if(c1==c2||a1==a2)continue;
 const p=prod(c1,a2),q=prod(c2,a1);if(!p||!q)continue;const esc=(c,a)=>(c=='H'&&(a=='OH'||a=='CO3'||a=='S'))||(c=='NH4'&&a=='OH');
 const e=esc(c1,a2)||esc(c2,a1);if(!x.sol&&!y.sol)continue;if((!x.sol||!y.sol)){const ins=x.sol?[c2,a2]:[c1,a1],ac=x.sol?c1:c2;if(ac!='H'||!e||(ins[1]=='S'&&!['Mn','Fe','Zn'].includes(ins[0])))continue}
 if(!e&&SUB[ID[p[0]]].sol&&SUB[ID[q[0]]].sol)continue;rx([x.k,y.k],uniqP([...p,...q]),{T:275,r:.6,w:e?1:2})}
for(const a in ACID)if(SALT['Na|'+a])rx(['NaHCO3',ACID[a]],[SALT['Na|'+a].k,'CO2','H2O'],{T:275,r:.5,w:1});
for(const a of ['F','Cl','Br','I','NO3','SO4','PO4','CH3COO'])rx(['NH3',ACID[a]],[SALT['NH4|'+a].k],{T:260,max:560,r:.5});
for(const c in CAT){if(c=='H'||c=='NH4')continue;for(const[h,l]of[['Cl','Br'],['Cl','I'],['Br','I']]){const x=SALT[c+'|'+l],y=SALT[c+'|'+h];if(x&&y&&x.sol&&y.sol)rx([ELK[h],x.k],[y.k,ELK[l]],{T:275,r:.4,w:2})}}
for(const r of RX){const m={Na:.03,K:.12,Rb:.25,Cs:.4}[SUB[r.R[0][0]].k];if(m&&r.R[1]&&SUB[r.R[1][0]].k=='H2O')r.pop=m}
const WATER=ID.H2O,O2=ID.O2;
const FLAME={Li:[255,40,60],Na:[255,190,40],K:[200,130,255],Cu:[40,230,140],Ba:[150,240,90],Sr:[255,50,40],Ca:[255,120,50],B:[80,240,90],Rb:[190,60,160],Cs:[110,120,255]};
for(const s of SUB){s.fl=null;for(const e in FLAME)if(s.atoms&&s.atoms[e]){s.fl=FLAME[e];break}}
function phaseFor(s,T){return s.sub?(T<s.bp?0:2):T<s.mp?0:T<s.bp?1:2}
// ===== SIMULATION =====
const fa=f=>Float32Array.from(SUB,f),CS=fa(s=>s.cs||60),CG=fa(s=>s.cg||60),MT=fa(s=>s.metal?1:0),MM=fa(s=>s.M||0),DD=fa(s=>s.d||0);
const LIFE={};for(const k of ['Seed','BSeed','Stem','Leaf','Flower','Banana','Dead','TNT','Soil'])LIFE[k]=ID[k];
const LIVE=new Set([LIFE.Stem,LIFE.Leaf,LIFE.Flower]),PLANTY=new Set([...LIVE,LIFE.Banana]);for(const k in LIFE)SUB[LIFE[k]].cat='life';
const ISL=new Uint8Array(SUB.length),SOL0=new Uint8Array(SUB.length);for(const i of LIVE)ISL[i]=1;for(const i of SOLO.keys())SOL0[i]=1;
const TOX=new Set(['CO','NO','NO2','SO2','SO3','H2S','NH3','HF','HCl','HBr','HI','Cl2','F2','Br2','I2','O3','SiF4','Hg'].map(k=>ID[k]));
function penth(id,ph){const s=SUB[id],a=phaseFor(s,298);const h=p=>p==0?0:p==1?s.hf:s.hf+s.hv;return (h(ph)-h(a))/1000}
function Sim(W,H){const N=W*H,S=new Uint16Array(N),Q=new Uint16Array(N),T=new Float32Array(N).fill(298),L=new Float32Array(N),P=new Uint8Array(N),F=new Uint8Array(N),V=new Uint8Array(N),MV=new Uint8Array(N);
 for(let i=0;i<N;i++)V[i]=Math.random()*256;const R=Math.random;
 const z={W,H,N,S,Q,T,L,P,F,V,tick:0,amb:298,air:true,vent:false,zones:[],onReact:null,count:0};
 const sp=(r)=>{const o=[];for(let y=-r;y<=r;y++)for(let x=-r;x<=r;x++)if(x*x+y*y<=r*r+1)o.push([x,y]);return o.sort((a,b)=>a[0]**2+a[1]**2-b[0]**2-b[1]**2)};const SP=sp(3);
 const cp=i=>{const s=S[i];return s==0?29:s==1?60:P[i]==2?CG[s]:CS[s]+(Q[i]?20:0)};z.cp=cp;
 const gk=i=>{const s=S[i];return s==0?.12:s==1?.05:P[i]==2?.12:MT[s]?.24:P[i]==1?.18:.1};
 const rho=i=>{const s=S[i];return s==0?28.97/(82.06*T[i]):P[i]==2?MM[s]/(82.06*T[i]):DD[s]*(P[i]==1?(s==WATER?1:.95):(s==WATER?.917:1))+(Q[i]?.12:0)};z.rho=rho;
 function clr(i){S[i]=0;Q[i]=0;L[i]=0;P[i]=0;F[i]=0}z.clr=clr;
 function put(i,id,t,ph,block){S[i]=id;Q[i]=0;T[i]=t;L[i]=0;P[i]=ph===undefined?phaseFor(SUB[id],t):ph;F[i]=block?1:0}z.put=put;
 function swap(i,j){let a;a=S[i];S[i]=S[j];S[j]=a;a=Q[i];Q[i]=Q[j];Q[j]=a;a=T[i];T[i]=T[j];T[j]=a;a=L[i];L[i]=L[j];L[j]=a;a=P[i];P[i]=P[j];P[j]=a;a=F[i];F[i]=F[j];F[j]=a;a=V[i];V[i]=V[j];V[j]=a;MV[i]=MV[j]=st}
 let st=0;const BW=(W>>3)+1,BE=new Float32Array(BW*((H>>3)+1));let bq=[];z.parts=[];z.critters=[];z.plants=[];z.fx=[];z.breakGlass=true;
 // ===== EXPLOSIONS: a pressure wave throws matter outward as flying debris =====
 z.blast=(x,y,pw,heat)=>{const r=Math.round(Math.max(5,Math.min(60,pw)));z.fx.push({x,y,r,t:0});if(z.onBlast)z.onBlast(x,y,r);
  for(let v=Math.max(0,y-r);v<=Math.min(H-1,y+r);v++)for(let u=Math.max(0,x-r);u<=Math.min(W-1,x+r);u++){const a=u-x,b=v-y,d=Math.sqrt(a*a+b*b);if(d>r)continue;const i=v*W+u,f=1-d/r,s=S[i];T[i]=Math.max(T[i],Math.min(2600,T[i]+(heat||1200)*f*f));
   if(!s)continue;if(s==LIFE.TNT){T[i]=1500;continue}if(s==1){if(z.breakGlass&&r>11&&f>.45&&R()<f){clr(i)}continue}
   const gs=P[i]==2;if(R()<f*(gs?1.1:1.3)&&z.parts.length<6000){const sp=(1+r/9)*(.35+f)*(.6+R()*.7),m=1/(d+.5);z.parts.push({x:u,y:v,vx:a*m*sp+(R()-.5),vy:b*m*sp-.8-R()*.8,s,q:Q[i],t:T[i],p:P[i],f:F[i]&&!PLANTY.has(s),v:V[i],l:gs?6+R()*r*.6:0});clr(i)}}
  for(const c of z.critters){const a=c.x-x,b=c.y-7-y,d=Math.hypot(a,b)+.1,f=1-d/(r*1.8);if(f>0){c.vx+=a/d*f*(2+r/10);c.vy+=b/d*f*(1+r/12)-1.2*f;c.hp-=f*f*70;c.scare=200}}};
 function debris(){const o=[];for(const p of z.parts){if(p.p==2){p.vx*=.95;p.vy*=.95;const j=(p.y|0)*W+(p.x|0);if(--p.l<0&&!S[j]){put(j,p.s,p.t,2,0);V[j]=p.v;continue}if(p.l<-40){const k=near(j,3);if(k>=0){put(k,p.s,p.t,2,0);continue}}}else p.vy+=.09;p.vx*=.99;const n=Math.ceil(Math.max(Math.abs(p.vx),Math.abs(p.vy),1));let hit=false;for(let k=0;k<n&&!hit;k++){let nx=p.x+p.vx/n,ny=p.y+p.vy/n;if(nx<0||nx>=W){p.vx*=-.4;nx=p.x}if(ny<0){p.vy*=-.3;ny=p.y}const iy=ny|0;if(iy>=H)hit=true;else{const j=iy*W+(nx|0);if(S[j]&&!(S[j]>1&&P[j]==2))hit=true;else{p.x=nx;p.y=ny}}}
   if(hit){const i=(p.y|0)*W+(p.x|0);let j=S[i]?near(i,3):i;if(j<0)for(let q=i-W;q>=0;q-=W)if(!S[q]){j=q;break}if(j<0){o.push(p);p.vy=-1;p.vx=R()*2-1;continue}put(j,p.s,p.t,p.p,p.f);Q[j]=p.q;V[j]=p.v}else o.push(p)}z.parts=o}
 // ===== PLANTS: photosynthesis CO2 + H2O -> CH2O + O2, one pixel at a time =====
 function findNear(x,y,r,fn){for(let k=0;k<14;k++){const u=x+((R()*2-1)*r|0),v=y+((R()*2-1)*r|0);if(u>=0&&v>=0&&u<W&&v<H&&fn(v*W+u))return v*W+u}return -1}
 function grow(x,y,id,pl){if(x<0||y<0||x>=W||y>=H)return false;const i=y*W+x;if(S[i]&&!(S[i]>1&&P[i]==2)&&!(S[i]==WATER&&P[i]==1))return false;
  if(pl.w<1)return false;if(!z.air){const c=findNear(x,y,14,j=>S[j]==ID.CO2&&P[j]==2);if(c<0){pl.need='CO2';return false}const t=T[c];put(c,O2,t)}
  if(S[i]==WATER){if(Q[i])return false;clr(i);pl.w++}else if(S[i]){const e=near(i,3);if(e<0)return false;swap(i,e)}pl.w--;put(i,id,Math.min(T[i],310),0,1);pl.n++;pl.need='';return true}
 function flora(){const K=LIFE;if(z.tick%3==0)for(let n=0;n<600;n++){const i=R()*N|0;if((S[i]==K.Seed||S[i]==K.BSeed)&&P[i]==0)sprout(i)}
  z.plants=z.plants.filter(p=>!p.dead);for(const p of z.plants){if((z.tick+p.o)%5)continue;const b=p.y*W+p.x;if(S[b]!=K.Stem){p.dead=1;continue}
   if(p.w<6){const j=findNear(p.x,p.y+5,17,j=>S[j]==WATER&&P[j]==1&&(!Q[j]||!SUB[Q[j]].ion||SUB[Q[j]].ion[1]=='NO3'||SUB[Q[j]].ion[1]=='PO4'));if(j>=0){if(Q[j]){const q=Q[j],t=T[j];put(j,q,t);p.w+=1}else{clr(j);p.w++}}else if(p.w<1){p.need='water';continue}}
   if(!p.tips.length)continue;const t=p.tips[R()*p.tips.length|0],at=t.y*W+t.x;if(!LIVE.has(S[at])){p.tips.splice(p.tips.indexOf(t),1);continue}
   if(t.k=='s'){const nx=t.x+(R()<.22?(R()<.5?-1:1):0),ny=t.y-1;if(!grow(nx,ny,K.Stem,p)){if(p.w>=1&&!p.need)t.f=(t.f||0)+1;if(t.f>30)p.tips.splice(p.tips.indexOf(t),1);continue}
     t.x=nx;t.y=ny;t.l--;if(p.b){if(t.l<=0){p.tips.splice(p.tips.indexOf(t),1);for(let d=-3;d<=3;d++)p.tips.push({x:nx,y:ny,k:'l',dx:d/3,dy:-.9+Math.abs(d)*.12,l:11+R()*4|0,fx:nx,fy:ny});p.tips.push({x:nx,y:ny,k:'n',l:9})}}
     else{if(t.l%4==0)p.tips.push({x:nx,y:ny,k:'l',dx:R()<.5?-1:1,dy:-.5,l:4+R()*4|0,fx:nx,fy:ny});if(t.l<=0){p.tips.splice(p.tips.indexOf(t),1);for(let d=0;d<9;d++)if(d!=4)grow(nx+d%3-1,ny-2+(d/3|0),K.Flower,(p.w=Math.max(1,p.w),p))}}}
   else if(t.k=='l'){t.fx+=t.dx;t.fy+=t.dy;t.dy+=.13;const nx=Math.round(t.fx),ny=Math.round(t.fy);if((nx!=t.x||ny!=t.y)&&!grow(nx,ny,K.Leaf,p)){t.fx-=t.dx;t.fy-=t.dy;t.dy-=.13;t.f=(t.f||0)+1;const nn=nx>=0&&nx<W&&ny>=0&&ny<H&&LIVE.has(S[ny*W+nx]);if(nn){t.fx=t.x=nx;t.fy=t.y=ny}else if(t.f<25){continue}else{p.tips.splice(p.tips.indexOf(t),1);continue}}
     t.x=nx;t.y=ny;if(R()<.5)grow(nx,ny+1,K.Leaf,p);if(--t.l<=0)p.tips.splice(p.tips.indexOf(t),1)}
   else{const s=R()<.5?-1:1;const bx=t.x+s*(1+(t.l%2)),by=t.y+2+(t.l/3|0);if(grow(bx,by,K.Banana,p))t.l--;else{t.f=(t.f||0)+1;if(t.f>40)t.l=0}if(t.l<=0){p.tips.splice(p.tips.indexOf(t),1);p.fruit=z.tick}}}
  }
 function sprout(i){const x=i%W,y=i/W|0;if(y>=H-1)return;const u=S[i+W];if(!u||(P[i+W]!=0&&u!=1)||u==S[i])return;if(T[i]<276||T[i]>318)return;const j=findNear(x,y+2,9,j=>S[j]==WATER&&P[j]==1);if(j<0)return;const b=S[i]==LIFE.BSeed;put(i,LIFE.Stem,T[i],0,1);z.plants.push({x,y,w:2,n:1,b,o:R()*5|0,tips:[{x,y,k:'s',l:b?22+R()*8|0:12+R()*14|0}]})}
 z.sprout=sprout;
 function wilt(i){const t=T[i];let bad=t>333||t<262;if(!bad&&R()<.1){const x=i%W,j=[i-W,i+W,x?i-1:i,x<W-1?i+1:i][R()*4|0];if(j>=0&&j<N&&S[j]>1){const q=Q[j]||S[j];bad=(P[j]==2&&TOX.has(q)&&q!=ID.NH3)||SUB[q].cat=='acid'||SUB[q].cat=='base'}}if(bad&&R()<.05){S[i]=LIFE.Dead;F[i]=R()<.6?0:1}}
 // ===== MONKEY =====
 const hard=(x,y)=>{if(x<0||x>=W||y>=H)return true;if(y<0)return false;const i=(y|0)*W+(x|0);return S[i]==1||(S[i]>1&&P[i]==0&&!PLANTY.has(S[i])&&S[i]!=LIFE.Dead)};
 const wet=(x,y)=>{if(x<0||x>=W||y<0||y>=H)return false;const i=(y|0)*W+(x|0);return S[i]>1&&P[i]==1};
 z.addMonkey=(x,y)=>{z.critters.push({x,y,vx:0,vy:0,dir:1,hp:100,food:60,air:100,mood:'happy',goal:0,wait:0,scare:0,a:0,ko:0});if(z.critters.length>12)z.critters.shift()};
 function fauna(){for(const c of z.critters){if(c.held){c.vx=c.vy=0;c.mood='held';continue}
   const foot=()=>hard(c.x,c.y)||hard(c.x-2,c.y)||hard(c.x+2,c.y);const body=(nx,ny)=>{for(let h=1;h<=11;h+=2)for(const o of[-2,0,2])if(hard(nx+o,ny-h))return true;return false};
   let sT=0,n=0,hot=0,tox=0,o2=0,corr=0,climb=false,ban=-1;for(let v=-12;v<=0;v++)for(let u=-4;u<=4;u++){const X=(c.x|0)+u,Y=(c.y|0)+v;if(X<0||X>=W||Y<0||Y>=H)continue;const i=Y*W+X,s=S[i];n++;sT+=T[i];if(T[i]>340)hot++;if(s>1){const q=Q[i]||s;if(P[i]==2&&TOX.has(s))tox++;if(s==O2)o2+=3;if(P[i]>0&&(SUB[q].cat=='acid'||SUB[q].cat=='base'))corr++;if(s==LIFE.Stem)climb=true;if(s==LIFE.Banana)ban=i}else if(!s&&z.air)o2++}
   sT/=n||1;const swim=wet(c.x,c.y-5),under=wet(c.x,c.y-11);const g=foot();
   c.air+=under||o2<3?-.12:1;c.air=Math.max(0,Math.min(100,c.air));c.food=Math.max(0,c.food-.004);
   let dmg=hot*.02+(sT<255?.15:0)+tox*.03+corr*.03+(c.air<=0?.2:0);c.hp=Math.max(0,Math.min(100,c.hp-dmg+(dmg?0:.06)));
   if(!c.ko&&c.hp<=0){c.ko=1}if(c.ko&&c.hp>45)c.ko=0;
   c.mood=c.ko?'knocked out':corr>2?'ouch!':hot>3||sT>318?'too hot':sT<268?'freezing':tox>1?'coughing':c.air<50?'needs air':c.scare>0?'scared':c.food<25?'hungry':c.eat>0?'eating':'happy';if(c.scare>0)c.scare--;if(c.eat>0)c.eat--;
   let want=0,up=false;if(!c.ko){
    if(ban>=0&&c.food<95){clr(ban);c.food=Math.min(100,c.food+12);c.hp=Math.min(100,c.hp+5);c.eat=60}
    if(z.tick%12==0||c.tgt===undefined){c.tgt=null;let bd=1e9;if(c.food<90)for(let k=0;k<500;k++){const i=R()*N|0;if(S[i]==LIFE.Banana){const d=Math.abs(i%W-c.x)+Math.abs((i/W|0)-c.y);if(d<bd&&d<130){bd=d;c.tgt=i}}}if(c.tgt===null&&c.keep>0&&S[c.kt]==LIFE.Banana){c.tgt=c.kt;c.keep--}else if(c.tgt!==null){c.kt=c.tgt;c.keep=30}
     let L=0,Rr=0;for(let k=0;k<60;k++){const d=4+R()*18,y=c.y-R()*12|0;for(const s of[-1,1]){const X=c.x+s*d|0;if(X<0||X>=W||y<0||y>=H)continue;const i=y*W+X;if(T[i]>345||(S[i]>1&&P[i]==2&&TOX.has(S[i])))s<0?L++:Rr++}}c.flee=L+Rr+hot>2?(L>Rr?1:-1):0}
    if(c.flee&&!c.ko)want=c.flee*1.5;else if(c.tgt!=null){const dx=c.tgt%W-c.x;want=Math.abs(dx)<2?0:Math.sign(dx);up=climb&&(c.tgt/W|0)<c.y-9}else{if(c.wait--<0){c.goal=[-1,0,1,0][R()*4|0];c.wait=40+R()*120}want=c.goal*.6}
    if(under||swim)up=true;if(want)c.dir=want>0?1:-1}
   const ac=want*.42;if(g||climb||swim||!c.ko&&want)c.vx+=(ac-c.vx)*(g?.3:.05);else if(g)c.vx*=.8;
   if(swim){c.vy+=(up?-.35:.1)*.3-c.vy*.1;if(want&&hard(c.x+c.dir*4,c.y-3)&&!c.ko)c.vy=-.9}else if(climb&&up&&!c.ko){c.vy=-.3;c.mood='climbing'}else if(climb&&c.tgt!=null&&!c.ko&&(c.tgt/W|0)>c.y-12&&!g)c.vy=0;else c.vy+=.06;
   if(g&&c.vy>0)c.vy=0;
   if(g&&!c.ko&&want&&Math.abs(c.vx)>.05&&(body(c.x+c.dir*2,c.y)||R()<.003)){c.vy=-1.35}
   c.vx=Math.max(-5,Math.min(5,c.vx));c.vy=Math.max(-5,Math.min(5,c.vy));
   const k=Math.ceil(Math.max(Math.abs(c.vx),Math.abs(c.vy),1));for(let q=0;q<k;q++){const nx=c.x+c.vx/k;if(!body(nx,c.y))c.x=nx;else{let ok=false;for(let s=1;s<=3;s++)if(!body(nx,c.y-s)){c.x=nx;c.y-=s*.6;ok=true;break}if(!ok){c.vx*=-.2;if(!c.ko&&g&&R()<.02)c.goal*=-1}}
     const ny=c.y+c.vy/k;if(c.vy<0){if(!body(c.x,ny)&&ny>12)c.y=ny;else c.vy=0}else if(!(hard(c.x,ny)||hard(c.x-2,ny)||hard(c.x+2,ny)))c.y=ny;else{if(c.vy>2.4)c.hp-=(c.vy-2)*12;c.vy=0;c.y=Math.max(c.y,Math.floor(ny));break}}
   if(body(c.x,c.y)&&c.y>13)c.y-=.5;c.x=Math.max(4,Math.min(W-5,c.x));c.y=Math.min(H,Math.max(12,c.y));c.a+=Math.abs(c.vx)+(climb&&up?.3:0);
   if(!c.ko&&!z.air&&z.tick%240==0){const j=findNear(c.x|0,c.y-9|0,6,j=>S[j]==O2);if(j>=0)put(j,ID.CO2,310)}}}
 const C1=new Float32Array(N),G1=new Float32Array(N);
 function heat(){const a=z.amb;for(let i=0;i<N;i++){C1[i]=cp(i);G1[i]=gk(i)}
  for(let y=0,i=0;y<H;y++)for(let x=0;x<W;x++,i++){let t=T[i];const g=G1[i],c=C1[i];
   if(x<W-1){const j=i+1,d=t-T[j];if(d>.01||d<-.01){const h=G1[j],e=C1[j],q=2*g*h/(g+h)*(c<e?c:e)*d;t-=q/c;T[j]+=q/e}}
   if(y<H-1){const j=i+W,d=t-T[j];if(d>.01||d<-.01){const h=G1[j],e=C1[j],q=2*g*h/(g+h)*(c<e?c:e)*d;t-=q/c;T[j]+=q/e}}
   const s=S[i];if(s==0)t+=(a-t)*.03;else{t+=(a-t)*(s==1?.002:.0002);if(t>800){const q=t/1000;t-=.07*q*q*q*q}}T[i]=t>12000?12000:t<1?1:t}}
 function near(i,r){const x=i%W,y=(i/W)|0;for(const[a,b]of SP){if(a*a+b*b>r*r+1)break;const u=x+a,v=y+b;if(u>=0&&v>=0&&u<W&&v<H&&!S[v*W+u])return v*W+u}return -1}
 function phase(i){const s=SUB[S[i]],p=P[i],t=T[i],C=cp(i);
  if(p==0){const up=s.sub?s.bp:Q[i]?252:s.mp;if(t>up){L[i]+=(t-up)*C;T[i]=up;if(L[i]>=(s.sub?s.hf+s.hv:s.hf)){T[i]=up+.1+(L[i]-(s.sub?s.hf+s.hv:s.hf))/C;P[i]=s.sub?2:1;L[i]=0;F[i]=0}}else if(L[i]>0){const d=Math.min(L[i],(up-t)*C);L[i]-=d;T[i]+=d/C}}
  else if(p==1){const m=Q[i]?252:s.mp;if(t>s.bp){L[i]+=(t-s.bp)*C;T[i]=s.bp;if(L[i]>=s.hv){if(Q[i]){const e=near(i,3);if(e<0){L[i]=s.hv;return}const q=Q[i];Q[i]=0;put(e,q,s.bp)}T[i]=s.bp+.1+(L[i]-s.hv)/C;P[i]=2;L[i]=0}}
   else if(t<m){L[i]-=(m-t)*C;T[i]=m;if(L[i]<=-s.hf){P[i]=0;L[i]=0;F[i]=i+W>=N||S[i+W]==1||(P[i+W]==0&&F[i+W])||(S[i]==WATER&&P[i+W]==1)?1:0;T[i]=m-.1}}
   else if(L[i]>0){const d=Math.min(L[i],(s.bp-t)*C);L[i]-=d;T[i]+=d/C}else if(L[i]<0){const d=Math.min(-L[i],(t-m)*C);L[i]+=d;T[i]-=d/C}}
  else{if(t<s.bp){L[i]-=(s.bp-t)*C;T[i]=s.bp;const h=s.sub?s.hv+s.hf:s.hv;if(L[i]<=-h){P[i]=s.sub?0:1;L[i]=0;F[i]=0;T[i]=s.bp-.1}}else if(L[i]<0){const d=Math.min(-L[i],(t-s.bp)*C);L[i]+=d;T[i]-=d/C}}}
 function move(i,x,y){const s=S[i],p=P[i];if(s<2||MV[i]==st)return;
  if(p==2){for(let n=0;n<2;n++){x=i%W;y=(i/W)|0;if(y==0&&z.vent){clr(i);T[i]=z.amb;return}
    if(y>0&&S[i-W]>1&&P[i-W]==1){swap(i,i-W);i-=W;continue}
    const me=rho(i);let b=Math.log(T[i]/z.amb)*.2+Math.log(28.97/MM[s])*.05;b=b>.35?.35:b<-.35?-.35:b;const r=R();let j;
    if(r<.4+b){if(y==0)continue;j=i-W}else if(r<.8){if(y==H-1)continue;j=i+W}else if(r<.9){if(x==0)continue;j=i-1}else{if(x==W-1)continue;j=i+1}
    if(R()<.35&&Math.abs(b)<.3){const q=R()<.5?-1:1;if(x+q>=0&&x+q<W)j=i+q}
    if(S[j]==0){swap(i,j);i=j}else if(S[j]>1&&P[j]==2&&S[j]!=s){const up=j==i-W,dn=j==i+W,o=rho(j);if(R()<((up&&me<o)||(dn&&me>o)?.55:.42)){swap(i,j);i=j}}}return}
  if(p==0&&F[i]){for(let a=-1;a<2;a++)for(let b=-1;b<2;b++){if(!a&&!b)continue;const u=x+a,v=y+b;if(u<0||u>=W||v>=H)return;if(v<0)continue;const j=v*W+u;if(S[j]&&P[j]==0)return}}
  const d=rho(i),can=j=>S[j]==0||(S[j]>1&&(P[j]==2||(P[j]==1&&rho(j)<d-.01&&R()<.45)));
  if(y<H-1){if(can(i+W)){swap(i,i+W);return}const q=R()<.5?-1:1;for(const e of[q,-q]){if(x+e>=0&&x+e<W&&S[i+e]!=1&&can(i+W+e)){swap(i,i+W+e);return}}
   // light solids float upwards
   }
  if(p==0&&y>0&&S[i-W]>1&&P[i-W]==1&&rho(i-W)>d+.01&&R()<.4){swap(i,i-W);return}
  if(p==1){const q=R()<.5?-1:1;let j=i;for(let n=0;n<4;n++){const u=j%W+q;if(u<0||u>=W)break;const k=j+q;if(S[k]==0||(S[k]>1&&P[k]==2)){swap(j,k);j=k;if(j+W<N&&(S[j+W]==0||(S[j+W]>1&&P[j+W]==2)))break}else break}
   if(j==i&&SUB[s].metal){const u=x+q;if(u>=0&&u<W&&S[i+q]>1&&P[i+q]==1&&S[i+q]!=s&&R()<.3)swap(i,i+q)}
   else if(j==i&&y>0&&S[i-W]>1&&P[i-W]==1&&SUB[S[i-W]].metal&&SUB[s].metal&&R()<.06)swap(i,i-W)}}
 const tok=i=>S[i]==0?(z.air&&R()<.21?O2:0):S[i]==1?0:Q[i]&&R()<.6?Q[i]:S[i];
 const mob=(i,t)=>S[i]==0||Q[i]==t||P[i]>0;
 function rate(r,t){if(t>r.max)return 0;const p=r.r*Math.exp(-r.ea*(1/t-1/r.T));return p>1?1:p}
 function exec(r,i){const need=new Map(r.R),x=i%W,y=(i/W)|0,idx=[],mode=[],who=[],hosts=[];let cat=!r.cat,left=0;for(const[,n]of r.R)left+=n;
  for(const[a,b]of SP){const u=x+a,v=y+b;if(u<0||v<0||u>=W||v>=H)continue;const j=v*W+u,s=S[j];if(s==1)continue;if(!cat&&(s==r.cat||Q[j]==r.cat))cat=true;
   const q=Q[j];let t=0,m=0;if(q&&need.get(q)>0){t=q;m=1}else if(s&&need.get(s)>0&&!(r.m&&P[j]!=1)){t=s}else if(!s&&z.air&&need.get(O2)>0&&R()<.6&&!r.el){t=O2;m=2}
   if(t){need.set(t,need.get(t)-1);left--;idx.push(j);mode.push(m);who.push(t);if(m==1)hosts.push(j)}else if(s==WATER&&P[j]==1&&!q)hosts.push(j);
   if(!left&&cat&&a*a+b*b>=4)break}
  if(left||!cat)return false;
  // plan where the products go
  const pr=[];for(const[p,n]of r.P)for(let k=0;k<n;k++)pr.push(p);const free=[];idx.forEach((j,k)=>{if(mode[k]==2||(mode[k]==0&&!Q[j]))free.push(j)});
  const plan=[],ex=[];let hi=0,fi=0,nx=0;for(const p of pr){if(SUB[p].sol&&hi<hosts.length)plan.push([p,1,hosts[hi++]]);else if(fi<free.length)plan.push([p,0,free[fi++]]);else{plan.push([p,2,nx++])}}
  if(nx){const seen=new Set(idx);if(r.R[0][0]==LIFE.TNT)for(let k=0;k<nx*8&&ex.length<nx;k++){const g=R()*6.283,d=3+R()*16,u=x+Math.cos(g)*d|0,v=y+Math.sin(g)*d|0,j=v*W+u;if(u<0||v<0||u>=W||v>=H||S[j]||seen.has(j))continue;ex.push([j,0]);seen.add(j)}for(const[a,b]of SP){if(ex.length>=nx)break;if(a*a+b*b>5)break;const u=x+a,v=y+b,j=v*W+u;if(u<0||v<0||u>=W||v>=H||S[j]||seen.has(j))continue;ex.push([j,0]);seen.add(j)}
   for(let c=0;c<=8&&ex.length<nx;c++)for(const u of c?[x-c,x+c]:[x]){if(u<0||u>=W)continue;for(let v=y;v>=0&&ex.length<nx;v--){const j=v*W+u;if(S[j]==1)break;if(!S[j]&&!seen.has(j)){ex.push([j,1]);seen.add(j)}}}
   if(ex.length<nx)return false}
  let H0=0,CT=0,CC=0,dil=0,airn=0,gas=0;idx.forEach((j,k)=>{const s=SUB[who[k]];H0-=s.Hf+(mode[k]==1?s.ds:mode[k]==0?penth(who[k],P[j]):0);if(mode[k]==1)dil=1;if(mode[k]==2)airn++;const c=cp(j);CC+=c;CT+=c*T[j]});const T0=CT/CC;
  idx.forEach((j,k)=>{if(mode[k]==1)Q[j]=0;else if(mode[k]==0){if(Q[j]){const q=Q[j];put(j,q,T[j])}else clr(j)}});
  const out=new Set();for(const[p,m,j]of plan){const s=SUB[p];H0+=s.Hf;
   if(m==1&&S[j]==WATER&&!Q[j]){Q[j]=p;H0+=s.ds;out.add(j)}
   else{let c=j;if(m==2){const[e,sh]=ex[j];c=e;if(sh){const u=e%W;let v=(e/W)|0;while(v<y){const b=(v+1)*W+u;if(S[b]==1||(S[b]&&P[b]==0&&F[b]))break;swap(v*W+u,b);v++}c=v*W+u}}
    if(S[c]){c=near(i,3);if(c<0)c=N}if(c<N){put(c,p,T0);H0+=penth(p,P[c]);if(P[c]==2||phaseFor(s,400)==2)gas++;out.add(c)}else z.lost=(z.lost||0)+1}}
  // release reaction heat into products and surroundings
  // solutions are dilute, and nitrogen in air soaks up part of a flame's heat
  let Qh=r.el?0:-H0*1000;if(dil)Qh*=.12;
  // flame front: burning gas passes part of its heat straight to fuel nearby, so thin mixes keep burning
  if(Qh>150000&&!dil&&!r.el&&r.T>320){let bud=Qh*.6;for(let k=0;k<26&&bud>0;k++){const u=x+((R()*15|0)-7),v=y+((R()*15|0)-7);if(u<0||v<0||u>=W||v>=H)continue;const j=v*W+u,s=S[j];if(s<2||P[j]!=2||T[j]>r.T*1.3||!r.R.some(q=>q[0]==s))continue;const e=(r.T*1.4-T[j])*cp(j);T[j]=r.T*1.4;bud-=e;Qh-=e}}
for(let a=-1;a<2;a++)for(let b=-1;b<2;b++){const u=x+a,v=y+b;if(u>=0&&v>=0&&u<W&&v<H&&S[v*W+u]!=1)out.add(v*W+u)}
  let C=airn*3.76*33;for(const j of out)C+=cp(j);const dT=Qh/C;for(const j of out)T[j]=dT>0?Math.max(T[j],Math.min(3600,T[j]+dT)):Math.max(60,T[j]+dT);
  if(r.pop&&R()<r.pop)bq.push([x,y,-1]);
  if(Qh>0&&gas&&!dil){const k=(y>>3)*BW+(x>>3);BE[k]+=Qh/1000*(airn?.06:1);if(BE[k]>2200)bq.push([x,y,k])}
  z.count++;if(z.onReact)z.onReact(r,i);return true}
 function chem(i){const s=S[i];if(s<2)return;if(!Q[i]&&(!SOL0[s]||T[i]<270)){const r=i+(R()<.5?1:W);if(r<N&&S[r]==s&&!Q[r]&&S[i-1]==s&&S[i-W]==s&&!Q[i-1]&&!Q[i-W])return}if(s==WATER&&!Q[i]&&T[i]<1200&&S[i-1]==s&&S[i+1]==s&&S[i-W]==s&&S[i+W]==s&&!Q[i-1]&&!Q[i+1]&&!Q[i-W]&&!Q[i+W])return;const a=tok(i);
  const so=SOLO.get(a);if(so)for(const r of so){if(R()<rate(r,T[i])*.5&&exec(r,i))return}
  const x=i%W,d=(R()*4)|0,j=d==0?i-W:d==1?i+W:d==2?(x?i-1:-1):(x<W-1?i+1:-1);if(j<0||j>=N||S[j]==1)return;
  if(S[j]==WATER&&!Q[j]){const me=SUB[s]; // dissolving
   if(me.sol&&(P[j]==1||(P[j]==0&&T[j]>252&&me.ion))&&R()<(P[i]==2?.5:P[i]==1?.3:.06)){Q[j]=s;const t=T[i];const dT=(-me.ds*1000+(t-T[j])*me.cs)/(cp(j)*6);T[j]=Math.max(200,T[j]+dT);const h=[j-W,j+W,j-1,j+1,i];for(const k of h)if(k>=0&&k<N&&S[k]>1&&k!=i)T[k]=Math.max(200,T[k]+dT);if(P[j]==0){P[j]=1;F[j]=0;L[j]=0;T[j]=Math.max(252.5,T[j]-12)}clr(i);T[i]=z.amb;return}
   if(s==WATER&&Q[i]&&P[i]==1&&P[j]==1&&R()<.5){Q[j]=Q[i];Q[i]=0}}
  else if(s==WATER&&S[j]==WATER&&Q[i]!=Q[j]&&P[i]==1&&P[j]==1&&R()<.4){const q=Q[i];Q[i]=Q[j];Q[j]=q}
  const b=tok(j);if(!b||a==b)return;const l=PAIR.get(a*4096+b);if(!l)return;const t=T[i]>T[j]?T[i]:T[j];
  for(const r of l){if(r.w&&(mob(i,a)?1:0)+(mob(j,b)?1:0)<r.w)continue;if(R()<rate(r,t)&&exec(r,R()<.5||!S[j]?i:j))return}}
 z.electro=(i)=>{if(S[i]<2)return;const a=Q[i]||S[i];let l=ESOLO.get(a)||[];if(Q[i])l=[...l,...(EPAIR.get(a*4096+WATER)||[])];if(!l.length&&Q[i])l=ESOLO.get(WATER);for(const r of l){if(r.m&&P[i]!=1)continue;if(!r.m&&a!=O2&&P[i]!=1)continue;if(R()<.06&&exec(r,i))return}T[i]+=.4};
 z.sparks=[];z.step=()=>{for(const s of z.sparks){s.n--;for(let b=-5;b<=5;b++)for(let a=-5;a<=5;a++){const u=s.x+a,v=s.y+b;if(a*a+b*b>26||u<0||v<0||u>=W||v>=H)continue;const i=v*W+u;if(S[i]!=1&&T[i]<2400)T[i]=2400}}z.sparks=z.sparks.filter(s=>s.n>0);st=st==1?2:1;MV.fill(0);z.tick++;for(const q of z.zones){for(let y=Math.max(0,q.y);y<Math.min(H,q.y+q.h);y++)for(let x=Math.max(0,q.x);x<Math.min(W,q.x+q.w);x++){const i=y*W+x;T[i]+=(q.t-T[i])*.15}}
  heat();for(let y=H-1;y>=0;y--){const d=R()<.5;for(let n=0;n<W;n++){const x=d?n:W-1-n;move(y*W+x,x,y)}}
  for(let i=0;i<N;i++)if(S[i]>1){if(ISL[S[i]])wilt(i);phase(i);chem(i)}
  if(bq.length){let t=bq;bq=[];for(const[x,y,k]of t)if(k<0)z.blast(x,y,6+R()*4,500);else if(BE[k]>2200){z.blast(x,y,6+Math.sqrt(BE[k])/7);for(let a=-2;a<3;a++)for(let b=-2;b<3;b++)if(BE[k+a+b*BW])BE[k+a+b*BW]=0}}
  for(let i=0;i<BE.length;i++)BE[i]*=.75;if(z.parts.length)debris();flora();fauna();for(const f of z.fx)f.t++;z.fx=z.fx.filter(f=>f.t<22)};
 z.atoms=()=>{const o={};const a=id=>{const t=SUB[id].atoms;for(const e in t)o[e]=(o[e]||0)+t[e]};for(let i=0;i<N;i++){if(S[i]>1)a(S[i]);if(Q[i])a(Q[i])}for(const p of z.parts){a(p.s);if(p.q)a(p.q)}return o};
 z.tally=()=>{const o={};for(let i=0;i<N;i++){if(S[i]>1)o[S[i]]=(o[S[i]]||0)+1;if(Q[i])o[Q[i]]=(o[Q[i]]||0)+1}return o};
 // drop a mixture: items [[key,amount,form]]
 z.drop=(cx,cy,items,n,t,form)=>{const tot=items.reduce((a,b)=>a+b[1],0),bag=[];for(const[k,a]of items)for(let q=Math.max(1,Math.round(n*a/tot));q--;)bag.push(ID[k]);for(let i=bag.length-1;i>0;i--){const j=R()*(i+1)|0;[bag[i],bag[j]]=[bag[j],bag[i]]}
  const seen=new Uint8Array(N),q=[cy*W+cx];seen[q[0]]=1;let c=0,h=0;while(h<q.length&&c<bag.length){const i=q[h++];if(S[i]==1&&h>1)continue;if(S[i]==0){place(i,bag[c++],t,form)}const x=i%W;for(const j of[i-W,x<W-1?i+1:-1,i+W,x?i-1:-1])if(j>=0&&j<N&&!seen[j]){seen[j]=1;if(S[j]!=1)q.push(j)}}return c};
 function place(i,id,t,form){const s=SUB[id];let T1=t;
  if(form=='aq'&&s.sol){put(i,WATER,Math.min(368,Math.max(275,t)),1);Q[i]=id;return}
  if(form=='solid'||form=='block')T1=Math.min(t,(s.sub?s.bp:s.mp)-5);else if(form=='liquid'&&!s.sub)T1=Math.max(s.mp+Math.min(25,(s.bp-s.mp)*.3),Math.min(t,s.bp-Math.min(5,(s.bp-s.mp)*.3)));else if(form=='gas')T1=Math.max(t,s.bp+30);else if(form=='plasma')T1=10500;
  put(i,id,Math.max(2,T1),undefined,form=='block')}z.place=place;
 return z}
if(typeof module!='undefined')module.exports={LIFE,SUB,ID,RX,RXBAD,Sim,EL,PAIR};
