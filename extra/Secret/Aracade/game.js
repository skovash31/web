(function(){
'use strict';
var $=function(s){return document.querySelector(s)},$$=function(s){return [].slice.call(document.querySelectorAll(s))};
var GAMES={spin:{name:'Nerf Spin',rules:"You both get 100 darts and five shots at the wheel. Place your bets, and when you're both ready the gun fires. Most darts after five shots wins."},
           drum:{name:'Nerf Drum',rules:'One dart in a six slot drum. Take turns pulling the trigger at your own cup tower. Lose both your towers and you lose.'},
           cards:{name:'Card Dealing',rules:'Five card draw. You both get 100 darts and play five hands. Bet, swap up to three cards, bet again, and the best hand takes the pot. Most darts at the end wins.'}};
var BETS=[10,25,100],ROUNDS=5,STACK=100,MIN=5;
var BOTS=[{name:'Biscuit',about:'Plays it safe and never bluffs.'},{name:'Mochi',about:'A bit of everything.'},{name:'Beans',about:'Bets big and bluffs a lot.'}];

/* ---------- saved stuff ---------- */
var START=500,st={bal:START,hist:[],mute:false,name:'Player '+(100+rnd(900))};
try{var o=JSON.parse(localStorage.getItem('arcade'));if(o){if(Number.isFinite(o.bal)&&o.bal>=0)st.bal=Math.floor(o.bal);st.mute=!!o.mute;if(o.name)st.name=clean(o.name);if(Array.isArray(o.hist))st.hist=o.hist.filter(isNum37).slice(0,10)}}catch(e){}
function save(){try{localStorage.setItem('arcade',JSON.stringify(st))}catch(e){}}
function isNum37(n){return Number.isInteger(n)&&n>=0&&n<37}
function clean(s){return String(s).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,14)||'Player'}
function rnd(k){var m=Math.floor(4294967296/k)*k,u=new Uint32Array(1);do crypto.getRandomValues(u);while(u[0]>=m);return u[0]%k}
var tt;function toast(m){var t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(tt);tt=setTimeout(function(){t.classList.remove('on')},2600)}
var ac;function beep(f,d,type,v){if(st.mute)return;try{ac=ac||new (window.AudioContext||window.webkitAudioContext)();var o=ac.createOscillator(),g=ac.createGain(),t=ac.currentTime;o.type=type||'triangle';o.frequency.setValueAtTime(f,t);if(type)o.frequency.exponentialRampToValueAtTime(f/4,t+d);g.gain.setValueAtTime(v||.12,t);g.gain.exponentialRampToValueAtTime(.001,t+d);o.connect(g).connect(ac.destination);o.start(t);o.stop(t+d)}catch(e){}}

/* ---------- pages ---------- */
var game='spin',bet=25,M=null,waiting=null;   // M = the match being played, waiting = lobby being waited in
function route(){var h=location.hash.slice(1),page='home';
 if(h==='play'&&M)page=M.game;else if(h==='wait'&&waiting)page='wait';else if(GAMES[h]){game=h;page='lobby'}
 if(page!=='wait'&&!(M&&page===M.game)){if(M)endMatch();netStop();waiting=null}
 $$('section').forEach(function(s){s.hidden=s.id!==page});
 document.title=page==='home'?'Arcade':GAMES[M?M.game:game].name;scrollTo(0,0);
 if(page==='lobby'){$('#lName').textContent=GAMES[game].name;$('#lRules').textContent=GAMES[game].rules;$('#name').value=st.name}
 ui()}
function go(h){if(location.hash.slice(1)!==h)location.hash=h;route()}
addEventListener('hashchange',route);
document.addEventListener('click',function(e){var t=e.target.closest('button');if(!t)return;var d=t.dataset;
 if(d.go!=null)go(d.go);else if(d.soon)toast(d.soon);else if(d.random)findRandom(d.random==='any'?['spin','drum','cards']:[game]);
 else if(d.quit!=null)go(M?M.game:'');else if(d.snd!=null){st.mute=!st.mute;save();ui()}});
$$('[data-join]').forEach(function(f){f.onsubmit=function(e){e.preventDefault();var c=f.querySelector('input').value.toUpperCase().replace(/[^A-Z0-9]/g,'');if(c.length!==5){toast('Codes are 5 characters long.');return}joinCode(c)}});
$('#name').onchange=function(){st.name=clean(this.value);this.value=st.name;save()};
BETS.forEach(function(a){var b=document.createElement('button');b.className='amt';b.textContent=a;b.dataset.a=a;b.onclick=function(){bet=a;ui()};$('#ante').appendChild(b)});
BOTS.forEach(function(x,i){var b=document.createElement('button');b.className='way';b.innerHTML='<b></b><small></small>';b.firstChild.textContent=x.name;b.lastChild.textContent=x.about;b.onclick=function(){playBot(i)};$('#bots').appendChild(b)});
$('#make').onclick=makeLobby;$('#cancel').onclick=function(){go(waiting?waiting.game:'')};
$('#wBot').onclick=function(){var g=waiting.game;netStop();game=g;playBot(rnd(3))};
$('#copy').onclick=function(){var c=$('#code').textContent;(navigator.clipboard?navigator.clipboard.writeText(c):Promise.reject()).then(function(){toast('Code copied.')},function(){toast("Couldn't copy. The code is "+c+'.')})};
function ui(){$$('[data-bal]').forEach(function(e){e.textContent=st.bal.toLocaleString()});
 $$('[data-snd]').forEach(function(b){b.textContent=st.mute?'Sound off':'Sound on'});
 $$('#ante .amt').forEach(function(a){a.setAttribute('aria-pressed',+a.dataset.a===bet)});
 if(waiting){$('#wName').textContent=GAMES[waiting.game].name;$('#codebox').hidden=!waiting.code;$('#code').textContent=waiting.code||'';$('#s0').textContent=st.name;$('#wMsg').textContent=waiting.msg;$('#wBot').hidden=!waiting.bot}
 if(M)drawMatch()}

/* ---------- multiplayer (PeerJS, browser to browser) ----------
   The person who made the lobby runs the game. The other one sends moves and gets told what happened. */
var PRE='idlearcade3-',SLOTS=3,ABC='ABCDEFGHJKMNPQRSTUVWXYZ23456789';
var peer=null,conn=null,hb=null,seen=0,job=0;
function netStop(){job++;clearInterval(hb);hb=null;var c=conn,p=peer;conn=peer=null;
 if(c&&c.open)try{c.send({t:'bye'})}catch(e){}
 if(p)setTimeout(function(){try{p.destroy()}catch(e){}},c?300:0)}
function newPeer(id){if(!window.Peer){toast("peerjs.min.js didn't load, so only bots work.");return null}var o=window.ARCADE_PEER||{};return id?new Peer(id,o):new Peer(o)}
function send(o){if(conn&&conn.open)conn.send(o)}
function wait(g,code,msg,bot){waiting={game:g,code:code,msg:msg,bot:bot};go('wait')}
function status(m,bot){if(!waiting)return;waiting.msg=m;if(bot)waiting.bot=true;ui()}
var NOWIFI="Couldn't reach the lobby server. Check your internet, or play a bot.";
function live(c){conn=c;seen=Date.now();clearInterval(hb);
 c.on('data',function(d){if(c!==conn)return;seen=Date.now();if(d&&typeof d==='object')try{got(d)}catch(e){console.error(e)}});
 c.on('close',function(){if(c===conn)lost()});c.on('error',function(){if(c===conn)lost()});
 hb=setInterval(function(){send({t:'hb'});if(Date.now()-seen>15000)lost()},3000)}
function lost(){clearInterval(hb);var c=conn;conn=null;if(c)try{c.close()}catch(e){}
 if(M){if(peer){var p=peer;peer=null;p.destroy()}rivalLeft()}else if(waiting&&waiting.hosting)status('They left. Waiting for someone else…');else status('That lobby closed.',true)}
function host(id,g,b,onTaken){var me=job,p=peer=newPeer(id);if(!p)return;
 p.on('open',function(){if(me!==job)return;waiting.hosting=true;status(waiting.code?'Waiting for your friend…':'Nobody is waiting right now, so you are first in line…',true)});
 p.on('connection',function(c){if(me!==job||conn||M){c.on('open',function(){c.send({t:'full'});setTimeout(function(){c.close()},500)});return}
  waiting.deal={game:g,bet:b};live(c)});
 p.on('error',function(e){if(me!==job||M)return;if(e.type==='unavailable-id'){p.destroy();onTaken()}else if(!conn)status(NOWIFI,true)});
 p.on('disconnected',function(){if(me===job&&!M&&!p.destroyed)setTimeout(function(){if(me===job&&!M&&!p.destroyed)p.reconnect()},2000)})}
function makeLobby(){netStop();var code='';for(var i=0;i<5;i++)code+=ABC[rnd(ABC.length)];wait(game,code,'Setting up…');host(PRE+code,game,bet,makeLobby)}
function joinCode(code){netStop();wait(game,'','Looking for lobby '+code+'…');var me=job,p=peer=newPeer();if(!p)return;
 p.on('open',function(){if(me!==job)return;dial(p,PRE+code)});
 p.on('error',function(e){if(me!==job||M)return;status(e.type==='peer-unavailable'?'No lobby has the code '+code+'. Check it and try again.':NOWIFI,true)});
 setTimeout(function(){if(me===job&&!M&&!conn)status("Couldn't connect to that lobby.",true)},12000)}
function dial(p,id,bad){var c=p.connect(id,{reliable:true,serialization:'json'});c.on('open',function(){if(conn||M){c.close();return}live(c);send({t:'hi',name:st.name})});return c}
function findRandom(list){netStop();var g=list[Math.floor(Date.now()/60000)%list.length];wait(g,'','Looking for someone…',true);var me=job,p=peer=newPeer(),left=list.length*SLOTS,moved=false;if(!p)return;
 // first see if anyone is already waiting, then wait in a spot ourselves
 function sit(slot){if(me!==job||M||conn)return;if(slot>SLOTS){status('All the random spots are busy. Try again in a bit.',true);return}
  host(PRE+'R'+g+slot,g,25,function(){var q=peer=newPeer(),done=false;function nextSlot(){if(done||me!==job||M)return;done=true;conn=null;q.destroy();sit(slot+1)}
   q.on('open',function(){if(me===job)dial(q,PRE+'R'+g+slot)});q.on('error',nextSlot);setTimeout(function(){if(!M)nextSlot()},7000)})}
 function none(){if(moved||me!==job||M||conn)return;moved=true;p.destroy();sit(1)}
 p.on('open',function(){if(me!==job)return;list.forEach(function(x){for(var i=1;i<=SLOTS;i++)dial(p,PRE+'R'+x+i)});setTimeout(none,6000)});
 p.on('error',function(e){if(me!==job||M)return;if(e.type==='peer-unavailable'){if(--left===0)none()}else if(!conn)status(NOWIFI,true)})}
function got(d){
 if(d.t==='bye'){lost();return}
 if(d.t==='full'){var c=conn;conn=null;clearInterval(hb);c.close();status('That lobby is already full.',true);return}
 if(d.t==='hi'&&waiting&&waiting.hosting&&!M){var k=waiting.deal;begin(k.game,k.bet,0,clean(d.name),null);
  var p=peer;setTimeout(function(){if(p===peer&&p&&!p.destroyed)p.disconnect()},5000)}   // frees the code for someone else
 else if(d.t==='go'&&(waiting&&!waiting.hosting||M&&M.seat===1&&M.over)&&GAMES[d.game]&&BETS.indexOf(d.bet)>=0)begin(d.game,d.bet,1,clean(d.name),null);
 else if(d.t==='ev'&&M&&M.seat===1&&d.e)recv(d.e);
 else if(d.t==='act'&&M&&M.seat===0&&d.a)act(1,d.a);
 else if(d.t==='again'&&M&&M.over){M.want[1]=true;if(M.want[0])again();else $('#oMsg').textContent=M.names[1-M.seat]+' wants a rematch.'}}

/* ---------- match ---------- */
var E=null;  // the real game state. Only the person running the game has it.
function playBot(i){netStop();begin(game,bet,0,BOTS[i].name,i)}
function begin(g,b,seat,rival,bot){
 if(st.bal<b){st.bal=START;toast('Low on darts, so here are '+START+' for free.')}
 st.bal-=b;save();clearInterval(clock);
 M={game:g,bet:b,seat:seat,names:seat?[rival,st.name]:[st.name,rival],bot:bot,q:[],busy:false,over:false,final:false,want:[false,false],
  stack:[STACK,STACK],r:1,ready:[0,0],lives:[2,2],spins:[1,1],turn:0,shot:0};
 $('#over').hidden=true;bets={};log=[];last=null;rival_=null;unwin();cupsL=tower();cupsR=tower();side=1;
 waiting=null;game=g;if(seat===0)send({t:'go',game:g,bet:b,name:st.name});
 go('play');say(GAMES[g].name+' vs '+rival+'. Place your bets!');dsay('');csay('');mineC=[];theirs=[];pick=[];
 if(seat===0){E=g==='spin'?{stack:[STACK,STACK],r:1,put:[null,null]}:{lives:[2,2],spins:[1,1],turn:rnd(2),shot:0};if(g==='cards'){E={stack:[STACK,STACK],hand:0,lead:rnd(2)};dealHand()}else emit({k:'begin',turn:E.turn||0})}}
function endMatch(){clearInterval(clock);M=null;E=null;$('#over').hidden=true}
function emit(e){send({t:'ev',e:e});recv(e)}
function move(a){if(M.seat)send({t:'act',a:a});else act(0,a)}
// the game runner checks every move here
function act(s,a){if(!E||E.done)return;
 if(M.game==='cards'){actCards(s,a);return}
 if(M.game==='spin'){if(a.r!==E.r||E.put[s]||!a.bets||typeof a.bets!=='object')return;var t=0,ok=true,own={};
  Object.keys(a.bets).forEach(function(k){var v=a.bets[k];if(!B.hasOwnProperty(k)||!Number.isInteger(v)||v<1)ok=false;else{t+=v;own[k]=v}});
  if(!ok||t>E.stack[s]||t<Math.min(MIN,E.stack[s]))return;
  E.put[s]=own;emit({k:'ready',s:s,r:E.r});if(!E.put[1-s])return;
  var n=rnd(37),w=null;E.stack=E.stack.map(function(v,i){return v-total(E.put[i])+back(E.put[i],n)});
  if(E.r===ROUNDS||!E.stack[0]||!E.stack[1]){w=E.stack[0]===E.stack[1]?2:E.stack[0]>E.stack[1]?0:1;E.done=true}
  var p=E.put;E.put=[null,null];E.r++;emit({k:'shot',n:n,bets:p,stack:E.stack.slice(),over:w})}
 else{if(s!==E.turn)return;
  if(a.k==='spin'){if(!E.spins[s]||!E.shot)return;E.spins[s]=0;E.shot=0;emit({k:'respin',s:s})}
  else if(a.k==='pull'){var pop=rnd(6-E.shot)===0,x=null;E.turn=1-s;if(pop){E.shot=0;if(!--E.lives[s]){x=1-s;E.done=true}}else E.shot++;
   emit({k:'pull',s:s,pop:pop,lives:E.lives.slice(),turn:E.turn,shot:E.shot,over:x})}}}
// everything that happens gets played back one at a time, the same on both screens
function recv(e){if(e.k==='ready'){if(e.s===0||e.s===1)M.ready[e.s]=e.r;drawMatch();return}
 if(e.over!=null)M.final=true;M.q.push(e);pump()}
function pump(){var m=M;if(m.busy||!m.q.length)return;m.busy=true;stopClock();var e=m.q.shift();drawMatch();
 (m.game==='spin'?playSpin:m.game==='drum'?playDrum:playCards)(e,function(){if(M!==m)return;m.busy=false;if(e.over!=null)finish(e.over);else if(m.q.length)pump();else{drawMatch();idle_()}})}
function idle_(){var m=M;startClock();if(m.bot==null)return;
 if(m.game==='cards'){clearTimeout(botT);if(E.phase==='draw'?!E.swapped[1]:E.turn===1)botT=setTimeout(function(){if(M===m&&!m.over)botCards(m.bot)},1000+rnd(1200));return}
 if(m.game==='spin'){var r=m.r;later(900+rnd(1800),function(){act(1,{r:r,bets:botBets(m.bot)})})}
 else if(m.turn===1)later(1000+rnd(600),function(){var scared=m.shot>=3&&m.spins[1];act(1,{k:scared&&(m.bot===2||m.bot===1&&rnd(2))?'spin':'pull'})})}
function later(ms,f){var m=M;setTimeout(function(){if(M===m&&!m.over)f()},ms)}
function botBets(i){var s=E.stack[1],them=E.stack[0],b={},even=['org','blu','odd','even','low','high'],left=s;
 function put(k,v){v=Math.min(left,Math.max(1,Math.round(v)));if(v>0){b[k]=(b[k]||0)+v;left-=v}}
 if(i===0)put(even[rnd(6)],Math.max(MIN,s*.1));
 else if(i===1){put(even[rnd(6)],Math.max(MIN,s*.15));put('d'+rnd(3),s*.08);if(rnd(2))put('n'+rnd(37),2)}
 else if(E.r===ROUNDS&&them>s)put(even[rnd(6)],Math.max(MIN,them-s+1));
 else{put(['d','c'][rnd(2)]+rnd(3),Math.max(MIN,s*.25));put('n'+rnd(37),s*.04);put('n'+rnd(37),s*.04)}
 return b}
var clock=null,dl=0,botT=0;
function startClock(){stopClock();if(M.bot!=null||M.over)return;if(M.game==='drum'&&M.turn!==M.seat||M.game==='cards'&&!swapping()&&!myBet())return;dl=Date.now()+(M.game==='spin'?45000:M.game==='cards'?40000:20000);
 clock=setInterval(function(){if(!M||M.over||M.ready[M.seat]===M.r&&M.game==='spin'){stopClock();return}
  if(Date.now()>=dl){stopClock();if(M.game==='drum')doPull();else if(M.game==='cards')timeUp();else{if(total(bets)<need())put('org',need()-total(bets));doFire()}}if(M)drawMatch()},500);drawMatch()}
function stopClock(){clearInterval(clock);clock=null}
function secs(){return clock?' '+Math.max(0,Math.ceil((dl-Date.now())/1000))+'s':''}
function finish(w,left){var m=M,won=w===m.seat;m.over=true;stopClock();st.bal+=w===2?m.bet:won?m.bet*2:0;save();ui();
 if(won)[523,659,784,1047].forEach(function(f,i){setTimeout(beep,i*90,f,.14)});else beep(170,.3);
 setTimeout(function(){if(M!==m)return;$('#oTitle').textContent=w===2?'Draw!':won?'You win!':'You lose';
  $('#oMsg').textContent=(left?m.names[1-m.seat]+' left. ':m.game!=='drum'?m.stack[m.seat]+' to '+m.stack[1-m.seat]+'. ':'')+(w===2?'You got your '+m.bet+' darts back.':won?'You won '+m.bet+' darts.':'You lost '+m.bet+' darts.')+(m.gone&&!left?' '+m.names[1-m.seat]+' left.':'')+(m.want[1]?' '+m.names[1-m.seat]+' wants a rematch.':'');
  $('#rematch').disabled=!!m.gone;$('#rematch').textContent='Rematch';$('#over').hidden=false;$('#over [data-quit]').focus()},left?0:1300)}
function rivalLeft(){M.gone=true;if(M.over){$('#rematch').disabled=true;$('#oMsg').textContent=M.names[1-M.seat]+' left.'}else if(!M.final){M.q=[];M.busy=true;finish(M.seat,true)}}
$('#rematch').onclick=function(){if(M.bot!=null){again();return}M.want[0]=true;send({t:'again'});this.disabled=true;this.textContent='Waiting…';if(M.want[1])again()};
function again(){if(M.seat===0)begin(M.game,M.bet,0,M.names[1],M.bot)}
function drawMatch(){var m=M,me=m.seat;
 $$('[data-duo]').forEach(function(d){d.innerHTML='';[me,-1,1-me].forEach(function(s){
  if(s<0){var v=document.createElement('span');v.className='d';v.textContent=m.game==='spin'?'Shot '+Math.min(m.r,ROUNDS)+' of '+ROUNDS:m.game==='cards'?'Hand '+m.r+' of '+HANDS:'vs';d.appendChild(v);return}
  var x=document.createElement('div'),b=document.createElement('b'),t=document.createElement('small');b.textContent=m.names[s];
  t.textContent=(s===me?'You: ':m.bot!=null?'Bot: ':'')+(m.game==='cards'?m.stack[s]+' darts':m.game==='spin'?(m.stack[s]-(s===me?total(bets):0))+' darts'+(m.ready[s]===m.r?', ready':''):m.lives[s]+(m.lives[s]===1?' tower':' towers')+' left');
  if((m.game==='drum'&&m.turn===s||m.game==='cards'&&m.c&&m.c.turn===s)&&!m.over)x.className='now';x.appendChild(b);x.appendChild(t);d.appendChild(x)})});
 (m.game==='spin'?drawSpin:m.game==='drum'?drawDrum:drawCards)()}

/* ---------- nerf spin ---------- */
var ORDER=[0,32,15,19,4,21,2,25,17,34,6,27,13,36,11,30,8,23,10,5,24,16,33,1,20,14,31,9,22,18,29,7,28,12,35,3,26];
var OR=[1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36];
function col(n){return n===0?'g':OR.indexOf(n)>=0?'o':'b'}
var NAME={o:'orange',b:'blue',g:'green'},B={};
function def(id,label,name,pays,hit,c,r,mc,mr,cls){B[id]={pays:pays,hit:hit};
 var b=document.createElement('button');b.className='cell '+(cls||'');b.dataset.id=id;b.dataset.name=name;b.appendChild(document.createTextNode(label));
 b.style.cssText='--c:'+c+';--r:'+r+';--mc:'+mc+';--mr:'+mr;$('#board').appendChild(b);B[id].el=b}
def('n0','0','Number 0',35,function(n){return n===0},'1','1/4','3/6','1','g');
for(var i=1;i<37;i++)(function(i){var s=Math.ceil(i/3),k=(i-1)%3;def('n'+i,i,'Number '+i+' '+NAME[col(i)],35,function(n){return n===i},s+1,3-k,k+3,s+1,col(i))})(i);
[0,1,2].forEach(function(k){def('c'+k,'2:1','Row ending '+(34+k),2,function(n){return n>0&&(n-1)%3===k},'14',3-k,k+3,'14')});
[0,1,2].forEach(function(k){var a=k*12+1,z=a+11;def('d'+k,a+'–'+z,a+' to '+z,2,function(n){return n>=a&&n<=z},(2+k*4)+'/'+(6+k*4),'4','2',(2+k*4)+'/'+(6+k*4))});
[['low','1–18','1 to 18',function(n){return n>0&&n<19}],['even','Even','Even',function(n){return n>0&&n%2===0}],['org','Orange','Orange',function(n){return col(n)==='o'},'o'],['blu','Blue','Blue',function(n){return col(n)==='b'},'b'],['odd','Odd','Odd',function(n){return n%2===1}],['high','19–36','19 to 36',function(n){return n>18}]]
.forEach(function(x,k){def(x[0],x[1],x[2],1,x[3],(2+k*2)+'/'+(4+k*2),'5','1',(2+k*2)+'/'+(4+k*2),x[4])});
var bets={},log=[],last=null,rival_=null,amt=5;
function total(b){return Object.keys(b).reduce(function(a,k){return a+b[k]},0)}
function back(b,n){return Object.keys(b).reduce(function(a,k){return a+(B[k].hit(n)?b[k]*(B[k].pays+1):0)},0)}
function say(m){$('#msg').textContent=m}
function need(){return Math.min(MIN,M.stack[M.seat])}
function locked(){return M.busy||M.over||M.ready[M.seat]===M.r}
function chip(el,v,cls){var c=el.querySelector('.chip'+(cls?'.r':':not(.r)'));if(v){if(!c){c=document.createElement('span');c.className='chip '+cls;el.appendChild(c)}c.textContent=v<1000?v:Math.floor(v/100)/10+'k'}else if(c)c.remove()}
function drawSpin(){var lk=locked(),t=total(bets),rest=M.stack[M.seat]-t,rv=M.names[1-M.seat];
 Object.keys(B).forEach(function(id){var el=B[id].el;chip(el,bets[id],'');chip(el,rival_&&rival_[id],'r');el.setAttribute('aria-label',el.dataset.name+(bets[id]?', '+bets[id]+' darts bet':''));el.disabled=lk});
 $('#fire').textContent=M.busy?'Spinning…':M.ready[M.seat]===M.r&&!M.over?'Waiting for '+rv+'…':(t<need()?'Bet at least '+need():'Fire! ('+t+')')+secs();
 $('#fire').disabled=lk||t<need();$('#undo').disabled=$('#clear').disabled=lk||!t;$('#again').disabled=lk||!last||!!t||total(last)>rest;
 $$('#amts .amt').forEach(function(a){a.setAttribute('aria-pressed',+a.dataset.a===amt)});
 $('#hist').innerHTML=st.hist.map(function(n){return '<span class="'+col(n)+'">'+n+'</span>'}).join('')}
function unwin(){$$('.win').forEach(function(e){e.classList.remove('win')})}
function put(id,a){bets[id]=(bets[id]||0)+a;log.push([id,a])}
$('#board').addEventListener('click',function(e){var c=e.target.closest('.cell');if(!c||locked())return;var a=Math.min(amt,M.stack[M.seat]-total(bets));
 if(!a){toast('All your darts are on the board.');return}unwin();rival_=null;put(c.dataset.id,a);beep(520,.05);drawMatch()});
[1,5,25,100].forEach(function(a){var b=document.createElement('button');b.className='amt';b.dataset.a=a;b.textContent=a;b.onclick=function(){amt=a;drawMatch()};$('#amts').appendChild(b)});
$('#undo').onclick=function(){var l=log.pop();if(!l)return;bets[l[0]]-=l[1];if(!bets[l[0]])delete bets[l[0]];drawMatch()};
$('#clear').onclick=function(){bets={};log=[];drawMatch()};
$('#again').onclick=function(){unwin();rival_=null;Object.keys(last).forEach(function(k){put(k,last[k])});drawMatch()};
$('#fire').onclick=doFire;
function doFire(){if(!M||locked()||total(bets)<need())return;M.ready[M.seat]=M.r;stopClock();say('Locked in.');drawMatch();move({r:M.r,bets:bets})}
function playSpin(e,done){if(e.k!=='shot'||!isNum37(e.n)){done();return}
 var me=M.seat,mine=e.bets[me]||{},th=e.bets[1-me]||{},was=M.stack,m=M;bets=mine;rival_=th;unwin();say('');drawMatch();
 if(cv.getBoundingClientRect().top<0)cv.scrollIntoView({behavior:calm.matches?'auto':'smooth'});
 spin(e.n,function(){if(M!==m)return;M.stack=[e.stack[0]|0,e.stack[1]|0];M.r++;last=mine;bets={};log=[];
  st.hist.unshift(e.n);st.hist.length=Math.min(10,st.hist.length);save();
  Object.keys(B).forEach(function(k){if(B[k].hit(e.n))B[k].el.classList.add('win')});
  function d(s){var v=M.stack[s]-was[s];return (v>0?'+':v<0?'−':'')+Math.abs(v)}
  beep(M.stack[me]>was[me]?784:170,.2);say(e.n+' '+NAME[col(e.n)]+'. You '+d(me)+', '+M.names[1-me]+' '+d(1-me)+'.');done()})}

/* ---------- drawing ---------- */
var TAU=Math.PI*2,STEP=TAU/37,C={o:'#ff7a22',b:'#3c5cf5',g:'#0f8f55'};
function face(){var c=document.createElement('canvas');c.width=c.height=1000;var x=c.getContext('2d');x.scale(2.5,2.5);x.translate(200,200);
 function disc(r,f){x.beginPath();x.arc(0,0,r,0,TAU);x.fillStyle=f;x.fill()}
 disc(198,'#101c5c');disc(189,'#ffd23d');
 ORDER.forEach(function(n,i){var a=i*STEP-Math.PI/2;x.beginPath();x.moveTo(0,0);x.arc(0,0,183,a-STEP/2,a+STEP/2);x.closePath();x.fillStyle=C[col(n)];x.fill();x.strokeStyle='#101c5c';x.lineWidth=1.5;x.stroke();
  x.save();x.rotate(i*STEP);x.fillStyle=col(n)==='o'?'#101c5c':'#fff';x.font='17px Lilita,"Arial Black",sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillText(n,0,-167);x.restore()});
 disc(150,'#101c5c');disc(144,'#fff');disc(108,'#ff7a22');disc(72,'#fff');disc(36,'#ff7a22');disc(10,'#101c5c');
 return c}
function dart(x,s){ // tip at 0,0 pointing up
 x.save();x.scale(s,s);x.lineWidth=2.5;x.strokeStyle='#101c5c';
 x.beginPath();x.roundRect(-8,13,16,62,3);x.fillStyle='#2f7bff';x.fill();x.stroke();
 x.beginPath();x.roundRect(-4,17,3.5,52,2);x.fillStyle='#8fbaff';x.fill();
 x.beginPath();x.roundRect(-9,0,18,17,[9,9,3,3]);x.fillStyle='#ffd23d';x.fill();x.stroke();x.restore()}
function blaster(x,turn,pull){ // side view, muzzle at 0,0, pointing right
 function rr(a,b,w,h,q,f){x.beginPath();x.roundRect(a,b,w,h,q);x.fillStyle=f;x.fill();x.stroke()}
 x.save();x.lineWidth=4;x.lineJoin='round';x.strokeStyle='#101c5c';
 rr(-222,-60,74,20,6,'#ffd23d');                                   // slide
 x.beginPath();x.arc(-158,36,22,0,Math.PI);x.lineWidth=7;x.stroke();x.lineWidth=4;   // guard
 x.save();x.translate(-160,24);x.rotate(pull*.5);rr(-5,0,10,24,4,'#ffd23d');x.restore();
 x.beginPath();x.moveTo(-232,14);x.lineTo(-182,14);x.lineTo(-194,88);x.quadraticCurveTo(-197,100,-210,100);x.lineTo(-240,100);x.quadraticCurveTo(-254,100,-251,86);x.closePath();x.fillStyle='#fff';x.fill();x.stroke(); // grip
 rr(-96,-17,90,34,5,'#fff');rr(-96,-34,80,15,5,'#ff7a22');          // barrel, top rail
 x.beginPath();x.moveTo(-244,-30);x.quadraticCurveTo(-244,-44,-230,-44);x.lineTo(-78,-44);x.lineTo(-62,-24);x.lineTo(-62,22);x.lineTo(-84,32);x.lineTo(-232,32);x.quadraticCurveTo(-248,32,-247,16);x.closePath();x.fillStyle='#ff7a22';x.fill();x.stroke();
 rr(-228,-28,70,14,7,'#fff');                                       // stripe
 rr(-14,-21,14,42,4,'#ffd23d');                                     // muzzle
 x.save();x.translate(-110,4);x.rotate(turn);x.beginPath();x.arc(0,0,42,0,TAU);x.fillStyle='#ffd23d';x.fill();x.stroke();
 for(var i=0;i<6;i++){x.rotate(TAU/6);x.beginPath();x.arc(0,-26,9.5,0,TAU);x.fillStyle='#101c5c';x.fill()}
 x.beginPath();x.arc(0,0,8,0,TAU);x.fillStyle='#ff7a22';x.fill();x.stroke();x.restore();
 x.restore()}
var cv=$('#wheel'),cx=cv.getContext('2d'),mini=$('#tSpin canvas'),disk,rot=0,stuck=null,fly=null,kick=0;
cv.width=800;cv.height=1090;mini.width=mini.height=800;var recoil=0;
function paint(){cx.setTransform(2,0,0,2,400,400);cx.clearRect(-200,-200,400,545);
 cx.save();var k=1-kick*.025;cx.scale(k,k);cx.rotate(rot);cx.drawImage(disk,-200,-200,400,400);
 if(stuck!==null){cx.rotate(stuck*STEP);cx.translate(0,-153);dart(cx,1)}cx.restore();
 if(fly!==null){cx.save();cx.translate(0,205-358*fly);dart(cx,1.5-.5*fly);cx.restore()}
 cx.save();cx.translate(0,207+recoil*9);cx.scale(.5,.5);cx.rotate(-Math.PI/2);blaster(cx,-rot*2,recoil);cx.restore()}
function paintMini(a){var m=mini.getContext('2d');m.setTransform(2,0,0,2,400,400);m.clearRect(-200,-200,400,400);m.rotate(a);m.drawImage(disk,-200,-200,400,400)}
var calm=matchMedia('(prefers-reduced-motion:reduce)');
function spin(n,done){
 var p=ORDER.indexOf(n),r0=rot,need=(((-p*STEP-r0)%TAU)+TAU)%TAU;stuck=null;
 if(calm.matches){rot=(r0+need)%TAU;stuck=p;paint();beep(240,.12,'square',.08);setTimeout(done,500);return}
 // speed up to the hit, then coast with matching speed so there is no jump
 var T1=1500,D1=need+2*TAU,D2=3*TAU,T2=3*D2/(2*D1/T1),FL=300,t0=performance.now(),shot=false,hit=false;
 (function f(now){var t=Math.max(0,now-t0);
  if(t<T1){rot=r0+D1*Math.pow(t/T1,2);if(t>T1-FL){if(!shot){shot=true;beep(700,.12,'square',.06)}fly=(t-T1+FL)/FL;recoil=1-fly}}
  else{if(!hit){hit=true;fly=null;recoil=0;stuck=p;beep(240,.12,'square',.08)}
   var q=Math.min(1,(t-T1)/T2);rot=r0+D1+D2*(1-Math.pow(1-q,3));kick=Math.max(0,1-(t-T1)/220);
   if(q===1){rot%=TAU;kick=0;paint();done();return}}
  paint();requestAnimationFrame(f)})(t0)}

function idle(t){if(!$('#home').hidden)paintMini(t/9000);if(!calm.matches)requestAnimationFrame(idle)}
function ready(){disk=face();paint();paintMini(0);requestAnimationFrame(idle)}

/* ---------- nerf drum ---------- */
var tb=$('#table'),tx=tb.getContext('2d');tb.width=1600;tb.height=740;
var ang=0,dRec=0,dFly=null,cupsL=tower(),cupsR=tower(),side=1;   // side: -1 aims left at you, 1 aims right at them
function tower(){var a=[];[3,2,1].forEach(function(n,row){for(var i=0;i<n;i++)a.push({x:(i-(n-1)/2)*52,y:290-row*52,r:0})});return a}
function paintTable(){var x=tx;x.setTransform(2,0,0,2,0,0);x.clearRect(0,0,800,370);
 x.fillStyle='#3c5cf5';x.fillRect(0,315,800,55);x.fillStyle='#fff';x.fillRect(0,315,800,5);
 [[cupsL,105,'#ffd23d'],[cupsR,695,'#7d95ff']].forEach(function(g){g[0].forEach(function(c){x.save();x.translate(g[1]+c.x,c.y);x.rotate(c.r);x.scale(.84,.84);x.beginPath();x.moveTo(-18,-30);x.lineTo(18,-30);x.lineTo(27,30);x.lineTo(-27,30);x.closePath();x.fillStyle=g[2];x.fill();x.fillStyle='#fff';x.fillRect(-27,23,54,8);x.restore()})});
 x.save();x.translate(400,200);x.scale(side||.01,1);
 if(dFly!==null){x.save();x.translate(115+dFly*130,0);x.rotate(Math.PI/2);dart(x,1);x.restore()}
 x.translate(115-dRec*16,0);x.rotate(-dRec*.07);x.scale(.95,.95);blaster(x,ang,dRec);x.restore()}
function anim(ms,step,done){if(calm.matches){step(1);paintTable();setTimeout(done,250);return}var t0=performance.now();(function f(n){var q=Math.min(1,Math.max(0,(n-t0)/ms));step(q);paintTable();q<1?requestAnimationFrame(f):done()})(t0)}
function dsay(m){$('#dmsg').textContent=m}
function drawDrum(){var mine=M.turn===M.seat&&!M.busy&&!M.over&&!M.sent;$('#pull').disabled=!mine;$('#pull').textContent='Pull the trigger'+(mine?secs():'');
 $('#respin').disabled=!mine||!M.spins[M.seat]||!M.shot;$('#respin').textContent=M.spins[M.seat]?'Spin the drum (1 left)':'Drum spin used'}
function doPull(){if(!M||M.busy||M.over||M.sent||M.turn!==M.seat)return;M.sent=true;stopClock();move({k:'pull'})}
$('#pull').onclick=doPull;
$('#respin').onclick=function(){if(M.busy||M.sent||M.turn!==M.seat||!M.spins[M.seat]||!M.shot)return;M.sent=true;stopClock();move({k:'spin'})};
function whirl(done){var a=ang;for(var i=0;i<6;i++)setTimeout(beep,i*90,900,.03,'square',.03);anim(750,function(q){ang=a+TAU*2*(1-Math.pow(1-q,3))},function(){ang%=TAU;done()})}
function aim(done){var to=M.turn===M.seat?-1:1,fr=side,m=M;function say_(){if(M!==m)return;var k=6-M.shot,o=k===1?'This one is the dart!':'1 in '+k+' it pops.';dsay((M.turn===M.seat?'Your turn. ':M.names[M.turn]+"'s turn. ")+o);done()}
 if(to===fr){paintTable();say_()}else anim(260,function(q){side=fr+(to-fr)*q},say_)}
function playDrum(e,done){var m=M,who=function(s){return s===m.seat?'You':m.names[s]};m.sent=false;
 function ok(f){return function(){if(M===m)f()}}
 if(e.k==='begin'){m.turn=e.turn?1:0;dsay('Loading one dart and spinning the drum…');whirl(ok(function(){drawMatch();aim(done)}));return}
 if(e.k==='respin'){m.spins[e.s]=0;m.shot=0;dsay(who(e.s)+(e.s===m.seat?' spin':' spins')+' the drum…');whirl(ok(function(){aim(done)}));return}
 if(e.k!=='pull'){done();return}
 var a=ang,s=e.s?1:0;
 function after(){m.turn=e.turn?1:0;m.shot=Math.min(5,Math.max(0,e.shot|0))}
 if(!e.pop){beep(1200,.04,'square',.05);anim(260,function(q){ang=a+TAU/6*q},ok(function(){dsay(s===m.seat?"Click. You're safe.":m.names[s]+': click. Safe.');setTimeout(ok(function(){after();drawMatch();aim(done)}),750)}));return}
 beep(700,.14,'square',.09);var cups=s===m.seat?cupsL:cupsR,dir=s===m.seat?-1:1;
 anim(180,function(q){dFly=q;dRec=1-q},ok(function(){dFly=null;dRec=0;beep(180,.3,'square',.08);
  cups.forEach(function(c){c.x0=c.x;c.y0=c.y;c.vx=dir*(10+Math.random()*90);c.vy=-120-Math.random()*200;c.w=(Math.random()-.3)*9*dir});
  anim(900,function(q){var t=q*.9;cups.forEach(function(c){c.x=c.x0+c.vx*t;c.y=Math.min(296,c.y0+c.vy*t+700*t*t);c.r=c.w*t})},ok(function(){
   m.lives=[e.lives[0]|0,e.lives[1]|0];dsay('Pop! '+(s===m.seat?'Your':m.names[s]+"'s")+' tower fell.');drawMatch();
   if(e.over!=null){done();return}
   setTimeout(ok(function(){if(s===m.seat)cupsL=tower();else cupsR=tower();after();dsay('Loading another dart…');whirl(ok(function(){drawMatch();aim(done)}))}),1200)}))}))}
(function(){var c=$('#tDrum canvas'),x=c.getContext('2d');c.width=640;c.height=400;x.translate(590,160);x.scale(2.15,2.15);blaster(x,0,0)})();

/* ---------- card dealing (five card draw) ----------
   A card is 0-51: rank is card%13 (0 is a 2, 12 is an ace), suit is the rest. */
var RN=['2','3','4','5','6','7','8','9','10','J','Q','K','A'],FULL=['Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten','Jack','Queen','King','Ace'];
var SUIT=['♠','♥','♣','♦'],SNAME=['spades','hearts','clubs','diamonds'],HANDS=5,ANTE=5;
function many(r){return FULL[r]+(r===4?'es':'s')}
// turns five cards into a list of numbers where a bigger list is a better hand
function rate(h){var n={},rs=h.map(function(c){return c%13}).sort(function(a,b){return b-a});rs.forEach(function(r){n[r]=(n[r]||0)+1});
 var g=Object.keys(n).map(Number).sort(function(a,b){return n[b]-n[a]||b-a}),f=h.every(function(c){return (c/13|0)===(h[0]/13|0)}),s=-1;
 if(g.length===5){if(rs[0]-rs[4]===4)s=rs[0];else if(rs[0]===12&&rs[1]===3)s=3}
 var k=s>=0&&f?8:n[g[0]]===4?7:n[g[0]]===3&&n[g[1]]===2?6:f?5:s>=0?4:n[g[0]]===3?3:n[g[0]]===2&&n[g[1]]===2?2:n[g[0]]===2?1:0;
 return [k].concat(s>=0?[s]:g)}
function beats(a,b){for(var i=0;i<Math.max(a.length,b.length);i++)if(a[i]!==b[i])return a[i]>b[i]?1:-1;return 0}
function handName(v){var a=v[1],b=v[2];return [FULL[a]+' high','a pair of '+many(a),many(a)+' and '+many(b),'three '+many(a),'a straight to the '+FULL[a],'a flush, '+FULL[a]+' high','a full house, '+many(a)+' over '+many(b),'four '+many(a),a===12?'a royal flush':'a straight flush'][v[0]]}

/* the dealer: runs only on the side that has the real game state */
function table_(){return {stack:E.stack.slice(),put:E.put.slice(),pot:E.pot,turn:E.turn,phase:E.phase,hand:E.hand}}
function tell(e,own){[0,1].forEach(function(s){var c={};for(var k in e)c[k]=e[k];if(own)c.cards=own(s);if(s===0)recv(c);else send({t:'ev',e:c})})}
function dealHand(){E.hand++;var d=[];for(var i=0;i<52;i++)d.push(i);for(i=51;i>0;i--){var j=rnd(i+1),x=d[i];d[i]=d[j];d[j]=x}
 E.deck=d;E.cards=[d.splice(0,5),d.splice(0,5)];E.lead=1-E.lead;E.swapped=[false,false];E.put=[0,0];
 var a=Math.min(ANTE,E.stack[0],E.stack[1]);E.stack[0]-=a;E.stack[1]-=a;E.pot=a*2;street('bet1');
 tell({k:'deal',c:table_()},function(s){return E.cards[s].slice()})}
function street(p){E.put=[0,0];E.acted=[false,false];if(p!=='draw'&&!(E.stack[0]&&E.stack[1]))p=p==='bet1'?'draw':'show';E.phase=p;E.turn=p==='bet1'||p==='bet2'?E.lead:-1}
function endHand(folded){var w,v=[rate(E.cards[0]),rate(E.cards[1])];if(folded!=null)w=1-folded;else{var c=beats(v[0],v[1]);w=c>0?0:c<0?1:2}
 var pot=E.pot;if(w===2){E.stack[0]+=pot/2;E.stack[1]+=pot/2}else E.stack[w]+=pot;
 E.pot=0;E.phase='show';E.turn=-1;var over=null;
 if(E.hand===HANDS||!E.stack[0]||!E.stack[1]){over=E.stack[0]===E.stack[1]?2:E.stack[0]>E.stack[1]?0:1;E.done=true}
 emit({k:'show',c:table_(),won:pot,win:w,fold:folded!=null,both:folded!=null?null:E.cards,over:over});if(over===null&&E)dealHand()}
function actCards(s,a){var o=1-s;
 if(a.k==='swap'){if(E.phase!=='draw'||E.swapped[s]||!Array.isArray(a.i)||a.i.length>3)return;
  var seen={};if(!a.i.every(function(i){var ok=Number.isInteger(i)&&i>=0&&i<5&&!seen[i];seen[i]=1;return ok}))return;
  a.i.forEach(function(i){E.cards[s][i]=E.deck.pop()});E.swapped[s]=true;if(E.swapped[o])street('bet2');
  tell({k:'swap',s:s,n:a.i.length,i:a.i,c:table_()},function(q){return q===s?E.cards[s].slice():null});if(E.phase==='show')endHand();return}
 if(E.turn!==s)return;var owe=E.put[o]-E.put[s],pay=0,n=0;
 if(a.k==='fold'){if(!owe)return;E.turn=-1;tell({k:'bet',s:s,a:'fold',n:0,c:table_()});endHand(s);return}
 if(a.k==='check'){if(owe)return}else if(a.k==='call'){if(!owe)return;pay=owe}
 else if(a.k==='raise'){n=a.n;var top=Math.min(E.stack[s]-owe,E.stack[o]);if(!Number.isInteger(n)||n<1||n>top||n<Math.min(ANTE,top))return;pay=owe+n;E.acted=[false,false]}
 else return;
 E.stack[s]-=pay;E.put[s]+=pay;E.pot+=pay;E.acted[s]=true;E.turn=o;
 if(E.acted[o])street(E.phase==='bet1'?'draw':'show');
 tell({k:'bet',s:s,a:a.k,n:a.k==='raise'?n:pay,first:a.k==='raise'&&!owe,c:table_()});if(E.phase==='show')endHand()}

/* bots only look at their own cards */
function botSwap(h){var v=rate(h),n={},su={};h.forEach(function(c){n[c%13]=(n[c%13]||0)+1;su[c/13|0]=(su[c/13|0]||0)+1});
 if(v[0]>=4)return [];var out=[],i;
 if(v[0]>=1){for(i=0;i<5;i++)if(n[h[i]%13]===1)out.push(i);return out}
 for(i=0;i<5;i++)if(su[h[i]/13|0]===1&&Object.keys(su).length===2)return [i];
 for(i=0;i<5;i++){var r=h.filter(function(_,j){return j!==i}).map(function(c){return c%13}).sort(function(a,b){return a-b});if(r[3]-r[0]===3)return [i]}
 return [0,1,2,3,4].sort(function(a,b){return h[a]%13-h[b]%13}).slice(0,3)}
function botCards(b){if(E.phase==='draw'){actCards(1,{k:'swap',i:botSwap(E.cards[1])});return}if(E.turn!==1)return;
 var v=rate(E.cards[1]),s=[v[1]*.02,.42+v[1]*.02,.78,.86,.93,.95,.98,1,1][v[0]],owe=E.put[0]-E.put[1],top=Math.min(E.stack[1]-owe,E.stack[0]),luck=rnd(100)/100;
 var bluff=[0,.08,.25][b],shy=[.1,0,-.1][b],raise=s>.62+shy&&luck<.75||luck<bluff;
 if(E.phase==='bet1'&&s<.4)s+=.15;
 if(raise&&top>0&&E.put[1]<40){var n=Math.round((s>.75?.8:.5)*E.pot*[.6,1,1.4][b]/5)*5;actCards(1,{k:'raise',n:Math.min(top,Math.max(ANTE,n))});return}
 if(!owe)actCards(1,{k:'check'});else actCards(1,{k:s>=owe/(E.pot+owe)+.08+shy||luck<bluff?'call':'fold'})}

/* what you see */
var mineC=[],theirs=[],pick=[],fresh=[];
function okCards(a){return Array.isArray(a)&&a.length===5&&a.every(function(c){return Number.isInteger(c)&&c>=0&&c<52})}
function csay(m){$('#cmsg').textContent=m}
function cardEl(c,tag){var b=document.createElement(tag);b.className='card';if(c==null){b.classList.add('down');return b}
 var r=document.createElement('b'),s=document.createElement('i'),u=c/13|0;r.textContent=RN[c%13];s.textContent=SUIT[u]+'\uFE0E';if(u%2)b.classList.add('red');b.appendChild(r);b.appendChild(s);b.setAttribute('aria-label',FULL[c%13]+' of '+SNAME[u]);return b}
function swapping(){return M.c&&M.c.phase==='draw'&&!M.busy&&!M.over&&!M.sent&&!M.didSwap}
function myBet(){return M.c&&M.c.turn===M.seat&&!M.busy&&!M.over&&!M.sent}
function drawCards(){var c=M.c;if(!c)return;var me=M.seat,sw=swapping(),bt=myBet(),owe=c.put[1-me]-c.put[me],top=Math.max(0,Math.min(c.stack[me]-owe,c.stack[1-me]));
 var A=document.activeElement,fi=A&&A.dataset&&A.parentNode===$('#mine')?A.dataset.i:null;
 $('#theirs').innerHTML='';for(var i=0;i<5;i++)$('#theirs').appendChild(cardEl(theirs[i],'div'));
 $('#mine').innerHTML='';mineC.forEach(function(x,i){var b=cardEl(x,'button');b.dataset.i=i;b.disabled=!sw;b.setAttribute('aria-pressed',pick.indexOf(i)>=0);if(fresh.indexOf(i)>=0)b.classList.add('new');$('#mine').appendChild(b);if(fi==i&&sw)b.focus()});fresh=[];
 $('#pot').textContent=c.pot;$('#have').textContent=mineC.length?'You have '+handName(rate(mineC))+'.':'';
 $('#betrow').hidden=c.phase==='draw'&&!M.busy;$('#swaprow').hidden=!$('#betrow').hidden;
 $('#fold').disabled=!bt||!owe;$('#call').disabled=!bt;$('#call').textContent=(owe>0?'Call '+owe:'Check')+(bt?secs():'');
 $$('#betrow [data-r]').forEach(function(b){var n=b.dataset.r==='all'?top:+b.dataset.r;b.disabled=!bt||!top||n>top;b.textContent=b.dataset.r==='all'?'All in':(owe>0?'Raise ':'Bet ')+n});
 $('#swap').disabled=!sw;$('#swap').textContent=M.didSwap||M.sent?'Waiting for '+M.names[1-me]+'…':(pick.length?'Swap '+pick.length+(pick.length===1?' card':' cards'):'Keep all five')+secs()}
$('#mine').addEventListener('click',function(e){var b=e.target.closest('.card');if(!b||!M||!swapping())return;var i=+b.dataset.i,k=pick.indexOf(i);
 if(k>=0)pick.splice(k,1);else if(pick.length===3){toast('You can swap up to 3 cards.');return}else pick.push(i);beep(520,.05);drawMatch()});
function play_(a){if(!M||!(a.k==='swap'?swapping():myBet()))return;M.sent=true;stopClock();move(a);if(M&&M.sent)drawMatch()}
function callOrCheck(){var c=M.c;play_({k:c.put[1-M.seat]>c.put[M.seat]?'call':'check'})}
$('#fold').onclick=function(){play_({k:'fold'})};$('#call').onclick=callOrCheck;$('#swap').onclick=function(){play_({k:'swap',i:pick.slice()})};
$$('#betrow [data-r]').forEach(function(b){b.onclick=function(){var c=M.c,me=M.seat,owe=c.put[1-me]-c.put[me];play_({k:'raise',n:b.dataset.r==='all'?Math.min(c.stack[me]-owe,c.stack[1-me]):+b.dataset.r})}});
function timeUp(){if(swapping())play_({k:'swap',i:[]});else if(myBet())play_({k:M.c.put[1-M.seat]>M.c.put[M.seat]?'fold':'check'})}
function int2(a){return [a[0]|0,a[1]|0]}
function playCards(e,done){var m=M,me=m.seat,x=e.c,him=m.names[1-me],mine=e.s===me;m.sent=false;if(!x){done();return}
 var pot=m.c?m.c.pot:0;m.c={stack:int2(x.stack),put:int2(x.put),pot:x.pot|0,turn:x.turn,phase:x.phase};m.stack=m.c.stack;m.r=x.hand|0;
 function then(ms){setTimeout(function(){if(M===m)done()},ms)}
 function ask(){if(m.c.phase==='draw')return 'Pick up to 3 cards to swap.';if(m.c.turn===me)return 'Your move.';return m.c.turn===1-me?him+' is thinking…':''}
 if(e.k==='deal'){if(okCards(e.cards))mineC=e.cards;theirs=[];pick=[];m.didSwap=false;fresh=[0,1,2,3,4];for(var i=0;i<5;i++)setTimeout(beep,i*80,600,.04);
  drawMatch();csay('Hand '+m.r+'. You both put in '+ANTE+'. '+ask());then(500);return}
 if(e.k==='bet'){var w={check:mine?'check':'checks',call:mine?'call':'calls',fold:mine?'fold':'folds',raise:(e.first?'bet':'raise')+(mine?' ':'s ')+(e.n|0)}[e.a]||'';
  beep(e.a==='fold'?220:500,.08);drawMatch();csay((mine?'You ':him+' ')+w+'. '+(m.c.phase==='show'?'':ask()));then(e.a==='fold'||m.c.phase==='show'?900:450);return}
 if(e.k==='swap'){if(mine){if(okCards(e.cards)){mineC=e.cards;fresh=Array.isArray(e.i)?e.i:[]}pick=[];m.didSwap=true}beep(600,.06);drawMatch();var n=e.n|0;
  csay((mine?'You ':him+' ')+(n?(mine?'swap ':'swaps ')+n+(n===1?' card. ':' cards. '):(mine?'keep':'keeps')+' all five. ')+(m.c.phase==='draw'?(m.didSwap?'':ask()):ask()));then(700);return}
 if(e.k==='show'){if(e.both&&okCards(e.both[0])&&okCards(e.both[1])){mineC=e.both[me];theirs=e.both[1-me]}drawMatch();var won=e.won|0;
  csay((e.win===2?'Split pot. ':e.win===me?'You win '+won+'! ':him+' wins '+won+'. ')+(e.fold?'':him+' had '+(theirs.length?handName(rate(theirs)):'nothing')+'.'));beep(e.win===me?784:e.win===2?500:170,.25);then(e.over!=null?900:e.fold?1600:4200);return}
 done()}

paintTable();disk=face();
(document.fonts&&document.fonts.load?document.fonts.load('17px Lilita'):Promise.resolve()).then(ready,ready);
addEventListener('pagehide',function(){send({t:'bye'})});
if(location.hash==='#play'||location.hash==='#wait')history.replaceState(null,'','#');
route();
})();
