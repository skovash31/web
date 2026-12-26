/* Idle 3D - a simple 3D modeler for idle-devs.com. Uses three.js (three.js file next to this one). */
{
const T=THREE,{OrbitControls,TransformControls,GLTFExporter}=THREE;
const $=s=>document.querySelector(s), V=(...a)=>new T.Vector3(...a), r4=n=>Math.round(n*1e4)/1e4;

/* ---------- shapes: v = points, f = faces (lists of point numbers, any size) ---------- */
function lathe(prof,n,closed,turn=0){ // spin a [radius,height] outline around the middle
  const v=[],f=[],rings=prof.map(([r,y])=>{
    if(r<1e-6){v.push([0,y,0]);return Array(n).fill(v.length-1)}
    return Array.from({length:n},(_,j)=>{const t=(j/n)*Math.PI*2+turn;v.push([r*Math.cos(t),y,r*Math.sin(t)]);return v.length-1})});
  for(let i=0;i<rings.length-(closed?0:1);i++){const A=rings[i],B=rings[(i+1)%rings.length];
    for(let j=0;j<n;j++){const k=(j+1)%n;f.push([...new Set([A[j],B[j],B[k],A[k]])])}}
  if(!closed){if(prof[0][0]>1e-6)f.push([...rings[0]]);if(prof.at(-1)[0]>1e-6)f.push([...rings.at(-1)].reverse())}
  return{v,f};
}
function prism(pts,d){ // give a flat outline some thickness
  const n=pts.length,v=[...pts.map(p=>[...p,d/2]),...pts.map(p=>[...p,-d/2])],id=pts.map((_,i)=>i);
  return{v,f:[id,id.map(i=>i+n).reverse(),...id.map(i=>[i,i+n,(i+1)%n+n,(i+1)%n])]};
}
const arc=(a,b,n,fn)=>Array.from({length:n+1},(_,i)=>fn(a+(b-a)*i/n)), H=Math.PI/2;
const heart=()=>{const p=[];for(let i=0;i<24;i++){const t=-i/24*Math.PI*2+Math.PI;p.push([16*Math.sin(t)**3/32,(13*Math.cos(t)-5*Math.cos(2*t)-2*Math.cos(3*t)-Math.cos(4*t)+2.5)/32])}return p};
const SHAPES={
  Box:[()=>prism([[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]],1)],
  Ball:[()=>lathe(arc(-H,H,10,a=>[Math.cos(a)*.5,Math.sin(a)*.5]),16)],
  Tube:[()=>lathe([[.5,-.5],[.5,.5]],20)],
  Cone:[()=>lathe([[.5,-.5],[0,.5]],20)],
  Donut:[()=>lathe(arc(0,Math.PI*2*9/10,9,a=>[.4+.16*Math.cos(a),.16*Math.sin(a)]),20,true)],
  Pill:[()=>lathe([...arc(-H,0,4,a=>[Math.cos(a)*.3,Math.sin(a)*.3-.3]),...arc(0,H,4,a=>[Math.cos(a)*.3,Math.sin(a)*.3+.3])],16)],
  Pyramid:[()=>lathe([[.7071,-.5],[0,.5]],4,false,Math.PI/4)],
  Ramp:[()=>prism([[-.5,-.5],[.5,-.5],[-.5,.5]],1)],
  Star:[()=>prism(Array.from({length:10},(_,i)=>{const a=H+i*Math.PI/5,r=i%2?.26:.6;return[r*Math.cos(a),r*Math.sin(a)]}),.3)],
  Heart:[()=>prism(heart(),.3)]
};
$('#shapes').innerHTML=Object.keys(SHAPES).map(k=>`<button data-s="${k}">${k}</button>`).join('');

/* ---------- tools, colors, actions ---------- */
const TOOLS={
  move:['Move','Drag an arrow to move the shape'],
  turn:['Turn','Drag a ring to turn the shape'],
  size:['Size','Drag a handle to stretch, or the middle to grow it all'],
  pull:['Pull','Drag any face out or in to build new parts'],
  dots:['Points','Drag a dot to bend the shape'],
  sculpt:['Sculpt','Rub a shape to sculpt it like clay']
};
$('#tools').innerHTML=Object.entries(TOOLS).map(([k,t],i)=>`<button data-t="${k}" title="Key ${i+1}">${t[0]}</button>`).join('')+
 '<button id="snap" aria-pressed="false" title="Move in neat steps">Snap</button>';
const COLORS=['#ffffff','#b8c0c6','#5f6b73','#1b2329','#e23b2e','#ff8a1f','#fffc00','#3fae4a','#03aefe','#2456d6','#f27fb2','#80522f'];
$('#cols').innerHTML=COLORS.map(c=>`<button data-k="${c}" style="background:${c}" aria-label="Color ${c}"></button>`).join('')+'<label>Any color<input type="color" id="pick" value="#e8432e"></label>';
const ACTS={thin:['Pinch face',()=>face(.75)],wide:['Widen face',()=>face(1/.75)],more:['Pick more',()=>{multi=!multi;refresh()}],smooth:['Smooth',smooth],copy:['Copy',copy],mirror:['Mirror copy',mirror],floor:['Drop to floor',floor],group:['Group',group],del:['Delete',del]};
$('#acts').innerHTML=Object.entries(ACTS).map(([k,a])=>`<button data-a="${k}">${a[0]}</button>`).join('');

const BRUSHES={build:['Build up','Rub a shape to add clay'],carve:['Carve in','Rub a shape to press into it'],soft:['Soften','Rub bumps to smooth them out'],grab:['Grab','Drag to pull the clay like dough']};
$('#side').insertAdjacentHTML('afterbegin','<div id="brush" hidden>'+Object.entries(BRUSHES).map(([k,b])=>`<button data-b="${k}">${b[0]}</button>`).join('')+'<label>Brush size<input type="range" id="bsize" min="6" max="60" value="22"></label></div>');

/* ---------- 3D scene ---------- */
const view=$('#view'), ren=new T.WebGLRenderer({antialias:true});
ren.setPixelRatio(Math.min(devicePixelRatio,2)); ren.shadowMap.enabled=true; ren.shadowMap.type=T.PCFSoftShadowMap;
view.prepend(ren.domElement);
const cv=ren.domElement; cv.setAttribute('aria-label','3D workspace');
const scene=new T.Scene(), cam=new T.PerspectiveCamera(40,1,.05,500);
cam.position.set(3.4,2.8,5);
scene.add(new T.HemisphereLight('#ffffff','#9fb4c0',1.7));
const sun=new T.DirectionalLight('#ffffff',2.3); sun.position.set(6,12,7); sun.castShadow=true; sun.shadow.mapSize.set(2048,2048); sun.shadow.normalBias=.03;
Object.assign(sun.shadow.camera,{left:-12,right:12,top:12,bottom:-12,far:40}); scene.add(sun);
const ground=new T.Mesh(new T.PlaneGeometry(200,200),new T.ShadowMaterial({opacity:.5})); ground.rotation.x=-H; ground.receiveShadow=true; scene.add(ground);
const orbit=new OrbitControls(cam,cv); orbit.target.set(0,.5,0); orbit.minDistance=.6; orbit.maxDistance=120; orbit.update();
const giz=new TransformControls(cam,cv); giz.setSize(.95); scene.add(giz);
const pivot=new T.Object3D(); scene.add(pivot);
let dirty=true, grid; const paint=()=>{dirty=true};
orbit.addEventListener('change',paint); giz.addEventListener('change',paint);
scene.background=new T.Color('#0f1a2b');
grid=new T.GridHelper(20,20,'#5a739c','#2a3a57'); grid.position.y=-.002; scene.add(grid);
// outlines are white on dark shapes and dark on light ones
const INK=['#ffffff','#07293b'].map(color=>({line:new T.LineBasicMaterial({color,transparent:true,opacity:.8}),dot:new T.PointsMaterial({color:color==='#ffffff'?color:'#0a84ff',size:11,sizeAttenuation:false}),face:new T.MeshBasicMaterial({color,transparent:true,opacity:.5,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2})}));
const inkFor=c=>{const n=parseInt(c.slice(1),16);return INK[(n>>16)*.3+(n>>8&255)*.59+(n&255)*.11>135?1:0]};
const sizer=new ResizeObserver(()=>{const w=view.clientWidth,h=view.clientHeight;if(!w||!h)return;ren.setSize(w,h,false);cam.aspect=w/h;cam.fov=w<h?52:40;cam.updateProjectionMatrix();paint()}); sizer.observe(view);

/* ---------- the model ---------- */
let O=[], M=new Map(), sel=new Set(), tool='move', snap=false, color='#ffffff', pickF=-1, nid=1, multi=false, brush='build';
const get=id=>O.find(o=>o.id===id), picked=()=>O.filter(o=>sel.has(o.id));
const mid=(o,f)=>f.reduce((c,i)=>{c.x+=o.v[i][0]/f.length;c.y+=o.v[i][1]/f.length;c.z+=o.v[i][2]/f.length;return c},V());
function normal(o,f){const n=V();for(let i=0;i<f.length;i++){const a=o.v[f[i]],b=o.v[f[(i+1)%f.length]];n.x+=(a[1]-b[1])*(a[2]+b[2]);n.y+=(a[2]-b[2])*(a[0]+b[0]);n.z+=(a[0]-b[0])*(a[1]+b[1])}return n.normalize()}
function geometry(o){
  const fn=o.f.map(f=>normal(o,f)), at=o.v.map(()=>[]), P=[],N=[],map=[];
  o.f.forEach((f,i)=>f.forEach(j=>at[j].push(i)));
  const corner=(j,i)=>{const n=V();for(const k of at[j])if(fn[k].dot(fn[i])>.6)n.add(fn[k]);return n.lengthSq()?n.normalize():fn[i]};
  o.f.forEach((f,i)=>{
    const c=f.length>4?mid(o,f):null, put=(p,n)=>{P.push(...p);N.push(n.x,n.y,n.z)};
    const ns=f.map(j=>corner(j,i));
    if(c)f.forEach((j,k)=>{const l=(k+1)%f.length;put(c.toArray(),fn[i]);put(o.v[j],ns[k]);put(o.v[f[l]],ns[l]);map.push(i)});
    else for(let k=1;k<f.length-1;k++){put(o.v[f[0]],ns[0]);put(o.v[f[k]],ns[k]);put(o.v[f[k+1]],ns[k+1]);map.push(i)}
  });
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('normal',new T.Float32BufferAttribute(N,3));g.userData.map=map;return g;
}
function reshape(o){ // points or faces changed
  const m=M.get(o.id);m.geometry.dispose();m.geometry=geometry(o);marks();
}
function build(o){
  const m=new T.Mesh(geometry(o),new T.MeshStandardMaterial({color:o.c,roughness:.7}));
  m.castShadow=m.receiveShadow=true;m.userData.id=o.id;m.position.fromArray(o.p);m.quaternion.fromArray(o.q);m.scale.fromArray(o.s);
  M.set(o.id,m);scene.add(m);
}
function rebuild(){giz.detach();clearMarks();for(const m of M.values()){scene.remove(m);m.geometry.dispose();m.material.dispose()}M.clear();O.forEach(build);refresh()}
const read=o=>{const m=M.get(o.id);o.p=m.position.toArray().map(r4);o.q=m.quaternion.toArray();o.s=m.scale.toArray().map(r4)};
let markList=[];
function clearMarks(){markList.forEach(x=>{x.parent?.remove(x);x.geometry.dispose()});markList=[]}
function marks(){ // outline, dots and the highlighted face
  clearMarks();
  const add=(o,x)=>{x.raycast=()=>{};x.userData.mark=true;M.get(o.id).add(x);markList.push(x)};
  if(tool!=='sculpt')for(const o of picked()){
    const seen=new Set(),L=[],ink=inkFor(o.c);
    if(o.f.length>700){ // very detailed shapes get a box around them, all their lines would hide the shape
      const b=new T.Box3().setFromPoints(o.v.map(p=>V(...p))),c=i=>[i&1?b.max.x:b.min.x,i&2?b.max.y:b.min.y,i&4?b.max.z:b.min.z];
      for(let i=0;i<8;i++)for(const j of[1,2,4])if(!(i&j))L.push(...c(i),...c(i|j));
    }else for(const f of o.f)f.forEach((a,i)=>{const b=f[(i+1)%f.length],k=a<b?a*1e6+b:b*1e6+a;if(!seen.has(k)){seen.add(k);L.push(...o.v[a],...o.v[b])}});
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(L,3));add(o,new T.LineSegments(g,ink.line));
    if(tool==='dots'){const d=new T.BufferGeometry();d.setAttribute('position',new T.Float32BufferAttribute(o.v.flat(),3));add(o,new T.Points(d,ink.dot))}
    if(tool==='pull'&&sel.size===1&&o.f[pickF]){const f=o.f[pickF],c=mid(o,f).toArray(),q=[];f.forEach((a,i)=>q.push(...c,...o.v[a],...o.v[f[(i+1)%f.length]]));
      const h=new T.BufferGeometry();h.setAttribute('position',new T.Float32BufferAttribute(q,3));add(o,new T.Mesh(h,ink.face))}
  }
  paint();
}
const boxOf=list=>{const b=new T.Box3();for(const o of list){const m=M.get(o.id);m.updateMatrixWorld();for(const p of o.v)b.expandByPoint(V(...p).applyMatrix4(m.matrixWorld))}return b};
function refresh(){
  sel.forEach(id=>get(id)||sel.delete(id));
  const p=picked(),n=p.length,g=['move','turn','size'].includes(tool);
  if(n&&g){
    if(n===1)giz.attach(M.get(p[0].id));
    else{boxOf(p).getCenter(pivot.position);pivot.quaternion.identity();pivot.scale.set(1,1,1);giz.attach(pivot)}
    giz.setMode({move:'translate',turn:'rotate',size:'scale'}[tool]);
  }else giz.detach();
  marks();
  document.querySelectorAll('#tools [data-t]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.t===tool));
  $('#brush').hidden=tool!=='sculpt';ring.visible=false;
  document.querySelectorAll('#brush button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.b===brush));
  $('#side').classList.toggle('off',!n);
  document.querySelectorAll('#cols button,#cols input').forEach(b=>b.disabled=!n);
  document.querySelectorAll('#acts button').forEach(b=>b.disabled=!n);
  for(const k of['thin','wide'])$(`[data-a=${k}]`).hidden=!(tool==='pull'&&n===1&&pickF>=0);
  if(!n)multi=false;$('[data-a=more]').setAttribute('aria-pressed',multi);
  const isG=n>1&&p[0].g&&p.every(o=>o.g===p[0].g),gb=$('[data-a=group]');gb.textContent=isG?'Ungroup':'Group';gb.disabled=n<2;
  $('#undo').disabled=at<1;$('#redo').disabled=at>=hist.length-1;
  say(multi?'Tap more shapes, then move or group them':tool==='sculpt'&&O.length?BRUSHES[brush][1]:n?TOOLS[tool][1]:O.length?'Click a shape to pick it. Drag empty space to look around':'Add a shape to start');
}
let sayT;function say(t,hold){if(!hold&&sayT)return;$('#hint').textContent=t;if(hold){clearTimeout(sayT);sayT=setTimeout(()=>{sayT=0;refresh()},2600)}}

/* ---------- undo and autosave ---------- */
const KEY='idle3d-2'; let hist=[], at=-1;
const pack=()=>JSON.stringify({v:2,name:$('#name').value,O});
function keep(){try{localStorage.setItem(KEY,pack())}catch{}}
function commit(){const s=JSON.stringify(O);if(s!==hist[at]){hist=hist.slice(0,at+1);hist.push(s);if(hist.length>80)hist.shift();at=hist.length-1}keep();refresh()}
function step(d){if(at+d<0||at+d>=hist.length)return;at+=d;O=JSON.parse(hist[at]);pickF=-1;rebuild();keep()}
function clean(d){ // check a saved project before using it
  const num=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(Number.isFinite);
  if(!d||!Array.isArray(d.O))throw 0;
  return d.O.map(o=>{
    if(!Array.isArray(o.v)||!o.v.every(p=>num(p,3))||!Array.isArray(o.f)||!o.f.every(f=>Array.isArray(f)&&f.length>2&&f.every(i=>Number.isInteger(i)&&i>=0&&i<o.v.length))||!num(o.p,3)||!num(o.q,4)||!num(o.s,3))throw 0;
    return{id:nid++,v:o.v,f:o.f,p:o.p,q:o.q,s:o.s,c:/^#[0-9a-f]{6}$/i.test(o.c)?o.c:'#ffffff',g:Number(o.g)||0}});
}
const make=(k,p,s=[1,1,1],c=color,q=[0,0,0,1],g=0)=>{const{v,f}=SHAPES[k][0]();return{id:nid++,v:v.map(a=>a.map(r4)),f,p,q,s,c,g}};

/* ---------- actions ---------- */
function addShape(k){
  const o=make(k,[r4(orbit.target.x),0,r4(orbit.target.z)]);
  const low=-Math.min(...o.v.map(p=>p[1]));o.p[1]=r4(low);
  if(O.length){const b=boxOf(O);const hit=O.some(x=>{const c=boxOf([x]);return c.intersectsBox(new T.Box3(V(o.p[0]-.45,.05,o.p[2]-.45),V(o.p[0]+.45,.95,o.p[2]+.45)))});if(hit)o.p[0]=Math.ceil((b.max.x+.75)*2)/2}
  O.push(o);build(o);sel=new Set([o.id]);pickF=-1;commit();
  const s=V(...o.p).project(cam);if(Math.abs(s.x)>.85||Math.abs(s.y)>.85)look('fit');
}
function clone(list,fn){
  const gs=new Map();const out=list.map(o=>{const n=JSON.parse(JSON.stringify(o));n.id=nid++;if(o.g){if(!gs.has(o.g))gs.set(o.g,nid++);n.g=gs.get(o.g)}fn(n);O.push(n);build(n);return n});
  sel=new Set(out.map(o=>o.id));pickF=-1;commit();
}
function copy(){clone(picked(),n=>{n.p[0]=r4(n.p[0]+.5);n.p[2]=r4(n.p[2]+.5)})}
function mirror(){ // flip across the middle of the grid, left to right
  const b=boxOf(picked()),mx=(b.min.x+b.max.x)/2,by=Math.abs(mx)<.05?b.max.x-b.min.x+.25:0; // already in the middle: put the twin beside it
  clone(picked(),n=>{n.p[0]=r4(by-n.p[0]);n.q=[n.q[0],-n.q[1],-n.q[2],n.q[3]];n.v.forEach(p=>{p[0]=-p[0]});n.f.forEach(f=>f.reverse())});
  say(by?'Made a mirror twin beside it':'Made a mirror twin on the other side',true);
}
function floor(){const p=picked(),y=boxOf(p).min.y;p.forEach(o=>{M.get(o.id).position.y-=y;read(o)});commit()}
function group(){const p=picked(),off=p.length>1&&p[0].g&&p.every(o=>o.g===p[0].g),g=off?0:nid++;p.forEach(o=>{o.g=g});commit();say(off?'Ungrouped':'Grouped: they now move as one',true)}
function del(){for(const o of picked()){const m=M.get(o.id);scene.remove(m);m.geometry.dispose();m.material.dispose();M.delete(o.id)}giz.detach();markList=[];O=O.filter(o=>!sel.has(o.id));sel.clear();pickF=-1;commit()}
function face(k){const o=picked()[0],f=o?.f[pickF];if(!f)return;const c=mid(o,f).toArray();f.forEach(i=>{o.v[i]=o.v[i].map((x,a)=>r4(c[a]+(x-c[a])*k))});reshape(o);commit()}
function smooth(){
  const p=picked();
  if(p.some(o=>o.f.reduce((s,f)=>s+f.length,0)>8000))return say('That shape is as smooth as it gets',true);
  for(const o of p){split(o,true);pickF=-1;reshape(o)}
  commit();
}
function split(o,round){ // Catmull-Clark: split every face. Hard edges stay sharp unless round is on
    const v=o.v.map(a=>V(...a)),F=o.f.map(f=>mid(o,f)),E=new Map(),nf=v.map(()=>[]),ne=v.map(()=>[]);
    o.f.forEach((f,i)=>f.forEach((a,k)=>{const b=f[(k+1)%f.length],key=Math.min(a,b)+'_'+Math.max(a,b);nf[a].push(F[i]);if(!E.has(key)){const e={a,b,fs:[],fi:[],m:v[a].clone().add(v[b]).multiplyScalar(.5)};E.set(key,e);ne[a].push(e.m);ne[b].push(e.m)}const e=E.get(key);e.fs.push(F[i]);e.fi.push(i)}));
    const N=o.f.map(f=>normal(o,f)),hard=v.map(()=>[]),tip=v.map(()=>false);
    if(!round){
      for(const e of E.values())if(e.hard=e.fi.length<2||N[e.fi[0]].dot(N[e.fi[1]])<.6){hard[e.a].push(e.m);hard[e.b].push(e.m)}
      const at=v.map(()=>[]);o.f.forEach((f,i)=>f.forEach(a=>at[a].push(N[i])));
      at.forEach((l,i)=>{tip[i]=hard[i].length>2||hard[i].length<2&&l.some(a=>l.some(b=>a.dot(b)<0))}); // corners and cone tips
    }
    const avg=l=>l.reduce((s,x)=>s.add(x),V()).divideScalar(l.length||1);
    const out=v.map((x,i)=>{const n=nf[i].length;return n<3||tip[i]?x:hard[i].length===2?avg(hard[i]).add(x).multiplyScalar(.5):avg(nf[i]).add(avg(ne[i]).multiplyScalar(2)).add(x.clone().multiplyScalar(n-3)).divideScalar(n)});
    const f0=out.length;F.forEach(c=>out.push(c));
    for(const e of E.values()){e.i=out.length;out.push(!e.hard&&e.fs.length>1?avg([v[e.a],v[e.b],...e.fs]):e.m)}
    const key=(a,b)=>E.get(Math.min(a,b)+'_'+Math.max(a,b)).i;
    o.f=o.f.flatMap((f,i)=>f.map((a,k)=>[a,key(a,f[(k+1)%f.length]),f0+i,key(f[(k+f.length-1)%f.length],a)]));
    o.v=out.map(x=>x.toArray().map(r4));
}
function tint(c,done){color=c;picked().forEach(o=>{o.c=c;M.get(o.id).material.color.set(c)});paint();if(done)commit()}
function look(w){
  const list=w==='fit'&&sel.size?picked():O,b=list.length?boxOf(list):new T.Box3(V(-1,0,-1),V(1,2,1)),c=b.getCenter(V()),r=Math.max(.6,b.getSize(V()).length()/2);
  const d=w==='front'?V(0,.02,1):w==='side'?V(1,.02,0):w==='top'?V(0,1,.001):cam.position.clone().sub(orbit.target).normalize();
  const h=T.MathUtils.degToRad(cam.fov/2);orbit.target.copy(c);cam.position.copy(c).addScaledVector(d.normalize(),r*1.15/Math.sin(Math.min(h,Math.atan(Math.tan(h)*cam.aspect))));orbit.update();paint();
}
function setTool(t){tool=t;refresh()}

/* ---------- gizmo ---------- */
let gizBusy=false,start=null;
giz.addEventListener('dragging-changed',e=>{orbit.enabled=!e.value});
giz.addEventListener('mouseDown',()=>{gizBusy=true;pivot.updateMatrixWorld();start={inv:pivot.matrixWorld.clone().invert(),m:picked().map(o=>{const m=M.get(o.id);m.updateMatrixWorld();return[m,m.matrixWorld.clone()]})}});
giz.addEventListener('objectChange',()=>{
  if(giz.object!==pivot){const s=giz.object.scale;for(const a of'xyz')s[a]=Math.max(.02,Math.abs(s[a]));return}
  if(tool==='size'){let k=1;for(const a of'xyz')if(Math.abs(pivot.scale[a]-1)>Math.abs(k-1))k=pivot.scale[a];pivot.scale.setScalar(Math.max(.05,Math.abs(k)))} // several shapes grow together
  pivot.updateMatrix();const d=pivot.matrix.clone().multiply(start.inv);
  for(const[m,w]of start.m)d.clone().multiply(w).decompose(m.position,m.quaternion,m.scale);
});
giz.addEventListener('mouseUp',()=>{picked().forEach(read);commit()});

/* ---------- clicking, pulling faces, dragging points ---------- */
const ray=new T.Raycaster();let down=null,drag=null;
const aim=e=>{const r=cv.getBoundingClientRect();ray.setFromCamera(new T.Vector2((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2),cam);return r};
const hitAt=e=>{aim(e);return ray.intersectObjects([...M.values()],false)[0]};
function along(p,d){ // where the pointer sits along a line in space
  const w=p.clone().sub(ray.ray.origin),b=d.dot(ray.ray.direction),k=1-b*b;return k<.02?null:(b*w.dot(ray.ray.direction)-w.dot(d))/k}
/* ---------- sculpting ---------- */
const ring=new T.LineLoop(new T.BufferGeometry().setFromPoints(arc(0,Math.PI*2*47/48,47,a=>V(Math.cos(a),Math.sin(a),0))),new T.LineBasicMaterial({color:'#ffd23f',depthTest:false,transparent:true}));
ring.visible=false;ring.renderOrder=9;ring.raycast=()=>{};scene.add(ring);
const brushR=o=>{const s=boxOf([o]).getSize(V());return Math.max(s.x,s.y,s.z)*$('#bsize').value/100};
const fall=d=>d<1?(1-d*d)**2:0; // full strength in the middle, fades to the edge
const faceOut=h=>h.face.normal.clone().applyNormalMatrix(new T.Matrix3().getNormalMatrix(h.object.matrixWorld)).normalize();
function showRing(h,R){ring.visible=!!h;if(h){ring.position.copy(h.point);ring.quaternion.setFromUnitVectors(V(0,0,1),faceOut(h));ring.scale.setScalar(R)}paint()}
function startSculpt(e,h){
  const o=get(h.object.userData.id),m=h.object,R=brushR(o);
  sel=new Set([o.id]);pickF=-1;refresh();
  while(o.f.length<1500&&o.f.reduce((s,f)=>s+f.length,0)<=6000)split(o,false); // enough points to sculpt with
  m.updateMatrixWorld();
  const near=o.v.map(()=>new Set());for(const f of o.f)f.forEach((a,i)=>{const b=f[(i+1)%f.length];near[a].add(b);near[b].add(a)});
  drag={kind:'sculpt',on:true,o,m,R,near:near.map(s=>[...s]),x:e.clientX,y:e.clientY,px:e.clientX,py:e.clientY,time:performance.now()-40,w:o.v.map(p=>V(...p).applyMatrix4(m.matrixWorld)),inv:m.matrixWorld.clone().invert()};
  if(brush==='grab'){drag.p=h.point.clone();drag.base=drag.w.map(p=>p.clone());drag.pl=new T.Plane().setFromNormalAndCoplanarPoint(cam.getWorldDirection(V()),h.point)}
  sculpt();
}
function sculpt(){ // runs once a frame while the brush is down
  const d=drag,{o,m,w,R}=d,now=performance.now(),dt=Math.min(.05,(now-d.time)/1000);d.time=now;
  const moved=new Set();
  if(brush==='grab'){
    if(d.x===d.px&&d.y===d.py)return;
    aim({clientX:d.x,clientY:d.y});const q=ray.ray.intersectPlane(d.pl,V());if(!q)return;q.sub(d.p);
    d.base.forEach((b,i)=>{const k=fall(b.distanceTo(d.p)/R);if(k){w[i].copy(b).addScaledVector(q,k);moved.add(i)}});
  }else{
    const vn=w.map(()=>V()),nm=new T.Matrix3().getNormalMatrix(m.matrixWorld);
    for(const f of o.f){const n=normal(o,f);for(const i of f)vn[i].add(n)}
    vn.forEach(n=>n.applyNormalMatrix(nm));
    const steps=T.MathUtils.clamp(Math.ceil(Math.hypot(d.x-d.px,d.y-d.py)/12),1,8);
    for(let s=1;s<=steps;s++){ // fill the gaps when the pointer moves fast
      aim({clientX:d.px+(d.x-d.px)*s/steps,clientY:d.py+(d.y-d.py)*s/steps});
      const h=ray.intersectObject(m,false)[0];if(!h)continue;
      const out=faceOut(h),hits=[],dir=V();
      w.forEach((p,i)=>{const k=fall(p.distanceTo(h.point)/R)*T.MathUtils.clamp(vn[i].dot(out)*2+.4,0,1);if(k>0){hits.push([i,k]);dir.addScaledVector(vn[i],k)}}); // leaves the far side of thin shapes alone
      dir.normalize();
      if(brush==='soft'){const to=hits.map(([i])=>d.near[i].reduce((a,j)=>a.add(w[j]),V()).divideScalar(d.near[i].length||1));hits.forEach(([i,k],j)=>w[i].lerp(to[j],Math.min(1,k*dt*25)))}
      else hits.forEach(([i,k])=>w[i].addScaledVector(dir,k*R*dt*(brush==='carve'?-1.5:1.5)));
      hits.forEach(([i])=>moved.add(i));
    }
  }
  d.px=d.x;d.py=d.y;
  if(!moved.size)return;
  for(const i of moved)o.v[i]=w[i].clone().applyMatrix4(d.inv).toArray();
  reshape(o);
}
cv.addEventListener('pointermove',e=>{
  if(tool!=='sculpt'||e.pointerType==='touch'||e.buttons&&!drag)return;
  const h=hitAt(e);showRing(h,h&&(drag?.R||brushR(get(h.object.userData.id))));
});
cv.addEventListener('pointerleave',()=>showRing());
cv.addEventListener('pointerdown',e=>{
  gizBusy=false;if(!e.isPrimary){down=null;return}
  down={x:e.clientX,y:e.clientY};if(e.button||e.shiftKey||multi)return;
  if(tool==='pull'){
    const h=hitAt(e);if(!h)return;const o=get(h.object.userData.id);
    sel=new Set([o.id]);pickF=h.object.geometry.userData.map[h.faceIndex];refresh();
    const m=h.object,f=o.f[pickF],n=normal(o,f).applyNormalMatrix(new T.Matrix3().getNormalMatrix(m.matrixWorld)).normalize();
    aim(e);drag={kind:'pull',o,n,p:h.point.clone(),t0:along(h.point,n)??0,y0:e.clientY,inv:new T.Matrix3().setFromMatrix4(m.matrixWorld).invert(),dist:h.distance};
  }else if(tool==='sculpt'){
    const h=hitAt(e);if(!h)return;startSculpt(e,h);
  }else if(tool==='dots'){
    const r=aim(e),lim=e.pointerType==='touch'?26:15;let best=null;
    for(const o of picked()){const m=M.get(o.id);m.updateMatrixWorld();o.v.forEach((p,i)=>{
      const w=V(...p).applyMatrix4(m.matrixWorld),s=w.clone().project(cam),d=Math.hypot((s.x+1)/2*r.width-(e.clientX-r.left),(1-s.y)/2*r.height-(e.clientY-r.top));
      if(d<lim){const z=d/lim*.5+w.distanceTo(cam.position)*2;if(!best||z<best.z)best={z,o,i,w,m}}})}
    if(!best)return;
    const pl=new T.Plane().setFromNormalAndCoplanarPoint(cam.getWorldDirection(V()),best.w),q=ray.ray.intersectPlane(pl,V());
    drag={kind:'dot',o:best.o,i:best.i,w:best.w,m:best.m,pl,q};
  }
  if(drag){orbit.enabled=false;cv.setPointerCapture(e.pointerId);e.stopImmediatePropagation()}
},true);
cv.addEventListener('pointermove',e=>{
  if(!drag||!e.isPrimary)return;
  if(drag.kind==='sculpt'){drag.x=e.clientX;drag.y=e.clientY;return}
  if(!drag.on&&Math.hypot(e.clientX-down.x,e.clientY-down.y)<4)return;
  aim(e);const o=drag.o;
  if(drag.kind==='pull'){
    if(!drag.on){ // first movement: grow a new section out of the face
      const f=o.f[pickF],nw=f.map(i=>o.v.push([...o.v[i]])-1);f.forEach((a,k)=>{const l=(k+1)%f.length;o.f.push([a,f[l],nw[l],nw[k]])});o.f[pickF]=nw;drag.base=nw.map(i=>[...o.v[i]]);
    }
    const a=along(drag.p,drag.n);let t=a===null?(drag.y0-e.clientY)*drag.dist*.0015:a-drag.t0;if(snap)t=Math.round(t*4)/4;
    if(!Number.isFinite(t))return;const d=drag.n.clone().multiplyScalar(T.MathUtils.clamp(t,-50,50)).applyMatrix3(drag.inv).toArray();
    o.f[pickF].forEach((i,k)=>{o.v[i]=drag.base[k].map((x,j)=>r4(x+d[j]))});
  }else{
    const q=ray.ray.intersectPlane(drag.pl,V());if(!q)return;const w=drag.w.clone().add(q.sub(drag.q));
    if(snap)for(const a of'xyz')w[a]=Math.round(w[a]*4)/4;
    o.v[drag.i]=drag.m.worldToLocal(w).toArray().map(r4);
  }
  drag.on=true;reshape(o);
});
function finish(e){
  if(drag&&!e.isPrimary)return;
  if(drag?.kind==='sculpt'){sculpt();drag.o.v=drag.o.v.map(p=>p.map(r4))}
  orbit.enabled=true;const was=drag;drag=null;
  if(was?.on)commit();
  else if(!was&&down&&!gizBusy&&e.type==='pointerup'&&!e.button&&Math.hypot(e.clientX-down.x,e.clientY-down.y)<6){
    const h=hitAt(e),o=h&&get(h.object.userData.id);const add=e.shiftKey||multi;pickF=-1;
    if(!o){if(!add)sel.clear()}
    else{const ids=o.g?O.filter(x=>x.g===o.g).map(x=>x.id):[o.id],had=sel.has(o.id);if(!add)sel.clear();ids.forEach(i=>add&&had?sel.delete(i):sel.add(i))}
    refresh();
  }
  down=null;
}
cv.addEventListener('pointerup',finish);cv.addEventListener('pointercancel',finish);

/* ---------- saving files ---------- */
let dl=null;window.claude?.use?.('downloads').then(d=>{dl=d}).catch(()=>{});
async function give(filename,data){
  if(dl){try{await dl.save({filename,data});say('Saved '+filename,true)}catch(e){if(e?.code!=='declined')say("Couldn't save here. Try again, or open this page in a browser",true)}return}
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data]));a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5e3);
}
function zip(name,u8){ // one file, stored without compression
  let c=~0;for(const b of u8){c^=b;for(let k=0;k<8;k++)c=c>>>1^(c&1?0xEDB88320:0)}c=~c>>>0;
  const n=new TextEncoder().encode(name),head=(sig,mid)=>{const b=new Uint8Array(mid?46:30),d=new DataView(b.buffer),o=mid?2:0;d.setUint32(0,sig,true);if(mid)d.setUint16(4,20,true);d.setUint16(4+o,20,true);d.setUint16(6+o,2048,true);d.setUint16(12+o,33,true);d.setUint32(14+o,c,true);d.setUint32(18+o,u8.length,true);d.setUint32(22+o,u8.length,true);d.setUint16(26+o,n.length,true);return b};
  const end=new Uint8Array(22),d=new DataView(end.buffer);d.setUint32(0,0x06054b50,true);d.setUint16(8,1,true);d.setUint16(10,1,true);d.setUint32(12,46+n.length,true);d.setUint32(16,30+n.length+u8.length,true);
  return new Blob([head(0x04034b50),n,u8,head(0x02014b50,1),n,end]);
}
function stl(){
  const tri=[];for(const o of O){const m=M.get(o.id);m.updateMatrixWorld();const p=m.geometry.attributes.position;for(let i=0;i<p.count;i++)tri.push(V().fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld))}
  const n=tri.length/3,b=new ArrayBuffer(84+n*50),d=new DataView(b);d.setUint32(80,n,true);
  for(let i=0;i<n;i++){const[a,e,c]=[0,1,2].map(k=>tri[i*3+k]),N=e.clone().sub(a).cross(c.clone().sub(a)).normalize();[N,a,e,c].forEach((q,k)=>[q.x,-q.z,q.y].forEach((x,j)=>d.setFloat32(84+i*50+k*12+j*4,k?x*10:x,true)))}
  return b;
}
async function exportAs(x){
  const base=$('#name').value.replace(/[^\p{L}\p{N} _-]/gu,'').trim()||'My model';
  if(x==='json')return give(base+'.json',pack());
  if(!O.length)return say('Add a shape first',true);
  if(x==='stl')return give(base+'.stl',stl());
  if(x==='png'){const s=[grid.visible,sel];giz.detach();sel=new Set();clearMarks();ring.visible=false;grid.visible=false;ren.render(scene,cam);const u=cv.toDataURL('image/png');grid.visible=true;sel=s[1];refresh();return give(base+'.png',new Blob([Uint8Array.from(atob(u.split(',')[1]),c=>c.charCodeAt(0))]))}
  const out=new T.Scene();out.name=base;O.forEach((o,i)=>{const s=M.get(o.id),m=new T.Mesh(s.geometry.clone(),s.material);m.geometry.userData={};m.name='Part '+(i+1);m.position.copy(s.position);m.quaternion.copy(s.quaternion);m.scale.copy(s.scale);out.add(m)});
  const buf=await new GLTFExporter().parseAsync(out,{binary:true});return give(base+'.zip',zip(base+'.glb',new Uint8Array(buf)));
}

/* ---------- buttons and keys ---------- */
const menu=on=>{$('#menu').hidden=!on;$('#save').setAttribute('aria-expanded',on)};
$('#shapes').onclick=e=>{const b=e.target.closest('button');if(b)addShape(b.dataset.s)};
$('#tools').onclick=e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.t)return setTool(b.dataset.t);
  snap=!snap;b.setAttribute('aria-pressed',snap);giz.setTranslationSnap(snap?.25:null);giz.setRotationSnap(snap?Math.PI/12:null);giz.setScaleSnap(snap?.25:null);say(snap?'Snap on: moves in neat steps':'Snap off',true)};
$('#brush').onclick=e=>{const b=e.target.dataset?.b;if(b){brush=b;refresh()}};
$('#cols').onclick=e=>{const c=e.target.dataset?.k;if(c)tint(c,true)};
$('#pick').oninput=e=>tint(e.target.value);$('#pick').onchange=e=>tint(e.target.value,true);
$('#acts').onclick=e=>{const a=e.target.dataset?.a;if(a&&sel.size)ACTS[a][1]()};
$('#cams').onclick=e=>{const c=e.target.dataset?.c;if(c)look(c)};
$('#undo').onclick=()=>step(-1);$('#redo').onclick=()=>step(1);
$('#new').onclick=()=>{O=[];sel.clear();$('#name').value='My model';orbit.target.set(0,.5,0);cam.position.set(3.4,2.8,5);orbit.update();rebuild();commit();say('Fresh start. Undo brings the old one back',true)};
$('#open').onclick=()=>$('#file').click();
$('#file').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;try{const d=JSON.parse(await f.text());O=clean(d);sel.clear();$('#name').value=String(d.name||'My model').slice(0,60);rebuild();commit();look('fit')}catch{say("That isn't an Idle 3D project file",true)}};
$('#save').onclick=()=>menu($('#menu').hidden);
$('#menu').onclick=e=>{const b=e.target.closest('button');if(b){menu(false);exportAs(b.dataset.x)}};
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#menu,#save'))menu(false)},true);
$('#name').oninput=keep;
addEventListener('keydown',e=>{
  if(e.target.matches('input')||drag||giz.dragging)return;const k=e.key.toLowerCase(),c=e.ctrlKey||e.metaKey;
  if(c&&k==='z'){e.preventDefault();step(e.shiftKey?1:-1)}else if(c&&k==='y'){e.preventDefault();step(1)}
  else if(c&&k==='d'){e.preventDefault();if(sel.size)copy()}else if(c&&k==='a'){e.preventDefault();sel=new Set(O.map(o=>o.id));refresh()}
  else if(c)return;
  else if((k==='delete'||k==='backspace')&&sel.size){e.preventDefault();del()}
  else if(k==='escape'){menu(false);sel.clear();pickF=-1;refresh()}
  else if(k==='f')look('fit');
  else if('123456'.includes(k))setTool(Object.keys(TOOLS)[k-1]);
});

if(self!==top)$('h1 a').removeAttribute('href'); // inside IDLE OS the link would open the site in its own window

/* ---------- go ---------- */
function boot(d){
  let saved=d?.v===2?d:null;if(!saved)try{saved=JSON.parse(localStorage.getItem(KEY))}catch{}
  try{O=clean(saved);$('#name').value=String(saved.name||'My model').slice(0,60)}catch{O=[]}
  hist=[JSON.stringify(O)];at=0;nid+=1000; // keeps new ids clear of saved group ids
  O.forEach(o=>{nid=Math.max(nid,o.g+1)});
  rebuild();window.ready3d=true;
}
const hr=window.claude?.hot;hr?.snapshot?.(()=>JSON.parse(pack()));
if(hr?.ready)hr.ready(boot);else boot(hr?.data);
(function loop(){requestAnimationFrame(loop);if(drag?.kind==='sculpt')sculpt();if(dirty&&window.ready3d){dirty=false;ren.render(scene,cam)}})();
}
