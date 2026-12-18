// Draws the chamber: solid pixels, soft gas clouds, glow, blasts, the monkey.
const byId=q=>document.getElementById(q),cv=byId('cv'),cx=cv.getContext('2d');
const W=288,_b=byId('stage').getBoundingClientRect(),H=Math.round(Math.max(150,Math.min(300,W*_b.height/Math.max(1,_b.width)))),sim=Sim(W,H);
const layer=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');return{c,x}};
const L0=layer(W,H),LG=layer(W,H),LE=layer(W,H),G2=layer(W>>1,H>>1),E2=layer(W>>1,H>>1),E4=layer(W>>3,H>>3);
const I0=L0.x.createImageData(W,H),IG=LG.x.createImageData(W,H),IE=LE.x.createImageData(W,H),px=I0.data,gp=IG.data,ep=IE.data;
const CR=SUB.map(s=>s.c||[0,0,0]),VIV=SUB.map(s=>s.c?Math.max(...s.c)-Math.min(...s.c)>45||Math.max(...s.c)<150:false);
const BG=new Float32Array(H*3);for(let y=0;y<H;y++){const f=y/H;BG[y*3]=23+f*26;BG[y*3+1]=19+f*17;BG[y*3+2]=37+f*27}
let shake=0,shakeOn=true;
const TH=[[0,40,20,90],[200,40,70,190],[273,60,150,220],[298,30,60,60],[330,90,140,60],[400,220,200,50],[700,235,110,30],[1300,225,40,40],[2500,250,170,190],[5000,255,255,255]];
function tcol(t){let i=1;while(i<TH.length-1&&t>TH[i][0])i++;const a=TH[i-1],b=TH[i],f=Math.max(0,Math.min(1,(t-a[0])/(b[0]-a[0])));return[a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f,a[3]+(b[3]-a[3])*f]}

function draw(therm,ui){const{S,Q,T,P,F,V}=sim,N=sim.N,t0=performance.now()/350;
 for(let i=0,o=0,y=0,x=0;i<N;i++,o+=4){const s=S[i],t=T[i],b3=y*3;let r=BG[b3],g=BG[b3+1],b=BG[b3+2],ga=0,er=0,eg=0,eb=0;
  if(therm){const c=tcol(t),k=s==1?.6:s?1.12:.8;r=c[0]*k;g=c[1]*k;b=c[2]*k}
  else{const up=i>=W?S[i-W]:1,SO=LIFE.Soil,pk=(s==0||s==WATER)&&S[i-1]==SO&&S[i+1]==SO,upE=(up==0||(up>1&&P[i-W]==2))&&!(s==SO&&i>=2*W&&S[i-2*W]==SO);
   if(pk){const n=(V[i]&15)-7;r=(s?58:74)+n;g=(s?50:53)+n;b=(s?60:40)+n}else
   if(s==1){const l=x==0||S[i-1]!=1,rr=x==W-1||S[i+1]!=1,e=upE&&up!=1;const k=e?.85:l?.75:rr?.35:.48;r+=(196-r)*k;g+=(222-g)*k;b+=(232-b)*k}
   else if(s){const c=CR[s],p=P[i],v=V[i];
    if(p==2){if(t<750){gp[o]=c[0];gp[o+1]=c[1];gp[o+2]=c[2];ga=VIV[s]?235:s==WATER?120:78}}
    else if(p==1){let a=c[0],d=c[1],f=c[2];if(s==WATER&&Q[i]){const q=SUB[Q[i]].sc;if(q){a=q[0]*.85+a*.15;d=q[1]*.85+d*.15;f=q[2]*.85+f*.15}else{a+=16;d+=14;f-=4}}
      const m=s==WATER?.82:.95,w=Math.sin(x*.21+t0+y*.13)*Math.sin(y*.19-t0*.7)*7;r+=(a+w-r)*m;g+=(d+w-g)*m;b+=(f+w-b)*m;if(upE){r+=(255-r)*.42;g+=(255-g)*.42;b+=(255-b)*.42}else{const u2=i>=2*W?S[i-2*W]:1;if(u2==0){r+=(255-r)*.13;g+=(255-g)*.13;b+=(255-b)*.13}}}
    else{let n=F[i]?(v&15)-7:(v&31)-15;if(SUB[s].metal)n+=((x+y*2+(v&3))%17<3?20:0);r=c[0]+n;g=c[1]+n;b=c[2]+n;if(s==WATER){r=186+n;g=222+n;b=240+n}
      if(upE){r+=24;g+=24;b+=24}else if(y<H-1&&(S[i+W]==0||(S[i+W]>1&&P[i+W]>0))){r*=.74;g*=.74;b*=.74}}}
   if(t>750){const f=Math.min(1,(t-750)/1500),fl=s>1&&SUB[s].fl;let R=255*Math.min(1,f*1.7),G=170*f+60*f*f,B=Math.max(0,t-1900)/1600*190;if(fl&&t<4200){R=R*.3+fl[0]*.7;G=G*.3+fl[1]*.7;B=B*.3+fl[2]*.7}if(t>8000){R=195+(V[i]&31);G=160;B=255}
     const solid=s&&P[i]!=2,k=s?Math.min(1,f*2+.2):.35*f;if(solid||s==1){r+=(R-r)*k;g+=(G-g)*k;b+=(B-b)*k}er=R*k;eg=G*k;eb=B*k;if(s>1&&P[i]==2){const z=.55+(V[i]&63)/140;r+=(R-r)*k*z;g+=(G-g)*k*z;b+=(B-b)*k*z}}}
  px[o]=r;px[o+1]=g;px[o+2]=b;px[o+3]=255;gp[o+3]=ga;ep[o]=er;ep[o+1]=eg;ep[o+2]=eb;ep[o+3]=255;if(++x==W){x=0;y++}}
 if(!therm)for(const p of sim.parts){const X=p.x|0,Y=p.y|0;if(X<0||Y<0||X>=W||Y>=H)continue;const o=(Y*W+X)*4,c=CR[p.s],h=p.t>800;px[o]=h?255:c[0];px[o+1]=h?185:c[1];px[o+2]=h?80:c[2];if(h){ep[o]=255;ep[o+1]=130;ep[o+2]=40}}
 L0.x.putImageData(I0,0,0);const k=cv.width/W,cw=cv.width,ch=cv.height;cx.setTransform(1,0,0,1,0,0);cx.globalCompositeOperation='source-over';cx.imageSmoothingEnabled=false;
 if(shake>.3){cx.fillStyle='#171325';cx.fillRect(0,0,cw,ch);if(shakeOn)cx.translate((Math.random()-.5)*shake*k*.6,(Math.random()-.5)*shake*k*.6);shake*=.87}
 cx.drawImage(L0.c,0,0,cw,ch);
 if(!therm){LG.x.putImageData(IG,0,0);G2.x.clearRect(0,0,W,H);G2.x.drawImage(LG.c,0,0,W>>1,H>>1);cx.imageSmoothingEnabled=true;cx.drawImage(G2.c,0,0,cw,ch);
  LE.x.putImageData(IE,0,0);E2.x.drawImage(LE.c,0,0,W>>1,H>>1);E4.x.drawImage(E2.c,0,0,W>>3,H>>3);cx.globalCompositeOperation='lighter';cx.globalAlpha=.55;cx.drawImage(E2.c,0,0,cw,ch);cx.globalAlpha=.75;cx.drawImage(E4.c,0,0,cw,ch);cx.globalAlpha=1;cx.globalCompositeOperation='source-over'}
 for(const f of sim.fx){const q=f.t/22,R=f.r*(.3+q*1.5)*k,X=f.x*k,Y=f.y*k;if(f.t<6){const g=cx.createRadialGradient(X,Y,0,X,Y,f.r*k*1.3);g.addColorStop(0,`rgba(255,250,225,${.9-f.t*.15})`);g.addColorStop(1,'rgba(255,170,60,0)');cx.fillStyle=g;cx.beginPath();cx.arc(X,Y,f.r*k*1.3,0,7);cx.fill()}cx.strokeStyle=`rgba(255,232,200,${.55*(1-q)})`;cx.lineWidth=(1-q)*2.5*k+1;cx.beginPath();cx.arc(X,Y,R,0,7);cx.stroke()}
 for(const c of sim.critters)monkey(c,k);ui(k)}
function monkey(c,k){cx.save();cx.translate(c.x*k,(c.y+.2)*k);const ko=c.ko;if(ko){cx.translate(0,-2.4*k);cx.rotate(-Math.PI/2*c.dir);cx.translate(0,4.5*k)}cx.scale(c.dir*k,k);const b=c.mood=='too hot'?'#9a4a30':c.mood=='freezing'?'#6c6a7c':'#80522f',f='#e0b48a',s=Math.sin(c.a*1.1),up=c.mood=='climbing'||c.mood=='held'||c.mood=='scared';
 cx.lineCap='round';cx.strokeStyle=b;cx.lineWidth=1;cx.beginPath();cx.moveTo(-2,-3.2);cx.bezierCurveTo(-6,-2,-6.5,-6,-4.6,-7.6+Math.sin(performance.now()/400)*.5);cx.stroke();
 cx.lineWidth=1.5;const L=(x,y,u,v)=>{cx.beginPath();cx.moveTo(x,y);cx.lineTo(u,v);cx.stroke()};L(-1,-3,-1.2+s*1.3,-.7);L(1,-3,1.2-s*1.3,-.7);cx.lineWidth=1.2;if(up){L(-1.6,-6.2,-3,-9.5+s*.6);L(1.6,-6.2,3.4,-9.8-s*.6)}else{L(-1.6,-6.2,-2.8-s,-3.4);L(1.6,-6.2,3-(-s),-3.6)}
 const E=(x,y,a,q,h)=>{cx.fillStyle=h;cx.beginPath();cx.ellipse(x,y,a,q,0,0,7);cx.fill()};E(0,-4.9,2.2,2.6,b);E(.3,-4.6,1.3,1.8,f);E(-2.5,-9.8,1,1.1,b);E(2.9,-9.8,1,1.1,b);E(-2.5,-9.8,.5,.6,f);E(2.9,-9.8,.5,.6,f);E(.2,-9.8,2.6,2.4,b);E(.6,-9.1,1.9,1.5,f);E(-.1,-10.1,.9,.8,f);E(1.3,-10.1,.9,.8,f);
 if(ko){cx.strokeStyle='#20140c';cx.lineWidth=.3;for(const x of[0,1.4]){L(x-.35,-10.4,x+.35,-9.8);L(x+.35,-10.4,x-.35,-9.8)}}else{E(0,-10.1,.35,c.mood=='happy'?.42:.5,'#20140c');E(1.4,-10.1,.35,c.mood=='happy'?.42:.5,'#20140c')}
 cx.strokeStyle='#5a3018';cx.lineWidth=.35;cx.beginPath();if(c.mood=='happy'||c.mood=='eating'||c.mood=='climbing')cx.arc(.7,-9,.75,.2,2.9);else if(up||c.mood=='ouch!')cx.arc(.7,-8.4,.45,0,7);else cx.arc(.7,-7.9,.7,3.5,5.9);cx.stroke();cx.restore();
 if(c.mood!='happy'){cx.font=`600 ${Math.max(10,3.2*k)}px Bahnschrift,"Segoe UI",sans-serif`;cx.textAlign='center';cx.textBaseline='bottom';const y=(c.y-13.5)*k;cx.fillStyle='#000a';cx.fillText(c.mood,c.x*k+1,y+1);cx.fillStyle='#fff';cx.fillText(c.mood,c.x*k,y);cx.textAlign='start'}}
