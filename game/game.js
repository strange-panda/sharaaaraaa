/* ==========================================================================
   DOODLE RUN — a lightweight three-lane runner (vanilla JS + Canvas 2D)

   Sections
     1  Configuration            8  Obstacle spawning (patterns)
     2  Helpers & game state     9  Collision detection
     3  Local storage + scores   10 Collectibles
     4  Audio (Web Audio)        11 Rendering (perspective, sprites)
     5  Player & looks           12 Score management
     6  Input                    13 UI screens
     7  Lane movement & physics  14 Game lifecycle + loop
   ========================================================================== */
(function(){
'use strict';

/* ==================== 1. CONFIGURATION ==================== */
const CFG={
  LOGICAL_W:400,          // the world is laid out for a 400px wide screen, then scaled
  LANE_W:110, ROAD_HALF:165,
  CAM_D:380,              // camera distance: bigger = flatter perspective
  Z_FAR:2600, Z_NEAR:-150,// visible depth range in world units
  HORIZON:.33, FEET:.80,  // horizon / player's feet as a fraction of screen height
  GRAVITY:2700, JUMP_V:1020,            // air time = 2*v/g = 0.76s, max height = v^2/2g = 192
  SLIDE_TIME:.75, PLAYER_H:118, SLIDE_H:44, PLAYER_W:34, SPRITE_H:148,
  START_SPEED:450, SPEED_GAIN:480, SPEED_RAMP:22000,   // world units/s
  DIFF_DIST:60000,        // distance at which difficulty reaches its maximum
  COUNTDOWN:3, STEP:1/120, MAX_DT:.05, NAME_MAX:14,
  STAR_TIME:8, BAKE:2
};
const AIR_TIME=2*CFG.JUMP_V/CFG.GRAVITY;
const LOOKS=[
  ['maroon','That thoughtful look'],['wink','That wink'],['wave','That big smile'],['kurta','Pure sparkle'],
  ['purple','Hands on hips'],['blush','Lost in thought'],['saree','The saree']];
const imgPath=n=>'../img/'+n+'.png';
const INK='#5b2350';

/* ==================== 2. HELPERS & STATE ==================== */
const $=id=>document.getElementById(id);
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const lerp=(a,b,t)=>a+(b-a)*t;
const rand=(a,b)=>a+Math.random()*(b-a);
const pick=a=>a[Math.random()*a.length|0];
const TAU=Math.PI*2;
const cv=$('game'),ctx=cv.getContext('2d');

const G={            // everything that changes while playing
  mode:'menu',       // menu | count | play | paused | dying | over
  trackPos:0, startPos:0, speed:0, coins:0, bonus:0, coinScore:0,
  mult:1, multT:0, spawnAt:0, lastPattern:'', countT:0, countN:0, deadT:0, deadKind:'',
  clock:0, shake:0, name:'', overAt:0, hudKey:''
};
const view={W:400,H:700,scale:1,cx:200,horizon:0,feet:0};
const cam={x:0};
const diff=()=>clamp((G.trackPos-G.startPos)/CFG.DIFF_DIST,0,1);

/* tiny object pool so spawning never allocates during play */
function makePool(factory){
  const live=[],free=[];
  return{live,
    get(){const o=free.pop()||factory();live.push(o);return o},
    release(o){const i=live.indexOf(o);if(i>=0){live[i]=live[live.length-1];live.pop();free.push(o)}},
    clear(){while(live.length)free.push(live.pop())}};
}
const things=makePool(()=>({kind:'',type:'',x:0,wz:0,z:0,y:0,y0:0,w:0,d:0,h:0,phase:0,amp:0,freq:0,got:false,drawZ:0}));
const parts=makePool(()=>({t:'',x:0,y:0,z:0,vx:0,vy:0,vz:0,life:0,max:1,s:1,c:'#fff',rot:0}));

/* ==================== 3. LOCAL STORAGE + SCORES ==================== */
const Storage={
  get(k,def){try{const v=localStorage.getItem(k);return v==null?def:JSON.parse(v)}catch(e){return def}},
  set(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true}catch(e){return false}}
};
const KEY={name:'dr2.name',players:'dr2.players',history:'dr2.history',look:'dr2.look',custom:'dr2.custom'};
const cleanName=s=>String(s||'').replace(/\s+/g,' ').trim().slice(0,CFG.NAME_MAX);

/* ScoreService is the only thing the game talks to for scores. Every method
   returns a Promise, so a future backend (fetch() to a server) can replace
   this object without touching the game engine. This local version is
   per-browser: scores are NOT shared between players or devices. */
const ScoreService={
  async submit(run){            // run: {name, score, distance(m), coins, date}
    const players=Storage.get(KEY.players,{}),id=run.name.toLowerCase();
    const p=players[id]||(players[id]={name:run.name,best:null,totalDistance:0,totalCoins:0,games:0});
    p.name=run.name;p.games++;p.totalDistance+=run.distance;p.totalCoins+=run.coins;
    const prev=p.best?p.best.score:0,isBest=!p.best||run.score>p.best.score;
    if(isBest)p.best={score:run.score,distance:run.distance,coins:run.coins,date:run.date};
    Storage.set(KEY.players,players);
    const hist=Storage.get(KEY.history,[]);hist.unshift(run);Storage.set(KEY.history,hist.slice(0,30));
    const ranked=Object.values(players).filter(q=>q.best).sort((a,b)=>b.best.score-a.best.score);
    return{isBest,prevBest:prev,best:p.best,rank:ranked.findIndex(q=>q===p)+1,total:ranked.length,stats:p};
  },
  async top(n){
    return Object.values(Storage.get(KEY.players,{})).filter(p=>p.best)
      .sort((a,b)=>b.best.score-a.best.score).slice(0,n).map(p=>({name:p.name,...p.best,totalCoins:p.totalCoins,totalDistance:p.totalDistance}));
  },
  async history(n){return Storage.get(KEY.history,[]).slice(0,n)},
  async playerStats(name){return Storage.get(KEY.players,{})[name.toLowerCase()]||null}
};

/* ==================== 4. AUDIO ==================== */
const Sfx={ctx:null,on:false,
  init(){if(!this.ctx){const AC=window.AudioContext||window.webkitAudioContext;if(AC)this.ctx=new AC()}
    if(this.ctx&&this.ctx.state==='suspended')this.ctx.resume()},
  tone(f,t,delay,type,vol,slide){
    if(!this.on||!this.ctx)return;
    const a=this.ctx,s=a.currentTime+(delay||0),o=a.createOscillator(),g=a.createGain();
    o.type=type||'sine';o.frequency.setValueAtTime(f,s);
    if(slide)o.frequency.exponentialRampToValueAtTime(slide,s+t);
    g.gain.setValueAtTime(vol||.09,s);g.gain.exponentialRampToValueAtTime(.001,s+t);
    o.connect(g).connect(a.destination);o.start(s);o.stop(s+t+.02);
  },
  noise(t,vol,f0,f1){
    if(!this.on||!this.ctx)return;
    const a=this.ctx,n=Math.max(1,a.sampleRate*t|0),b=a.createBuffer(1,n,a.sampleRate),d=b.getChannelData(0);
    for(let i=0;i<n;i++)d[i]=(Math.random()*2-1)*(1-i/n);
    const src=a.createBufferSource(),fl=a.createBiquadFilter(),g=a.createGain();
    src.buffer=b;fl.type='bandpass';fl.frequency.setValueAtTime(f0,a.currentTime);fl.frequency.exponentialRampToValueAtTime(f1,a.currentTime+t);
    g.gain.value=vol;src.connect(fl).connect(g).connect(a.destination);src.start();
  },
  click(){this.tone(520,.07,0,'triangle',.07)},
  jump(){this.tone(360,.16,0,'triangle',.09,720)},
  slide(){this.noise(.22,.18,1800,500)},
  lane(){this.tone(300,.06,0,'sine',.04,420)},
  coin(n){const b=880*Math.pow(1.0595,Math.min(n||0,8));this.tone(b,.08,0,'square',.045);this.tone(b*1.5,.12,.06,'square',.045)},
  bonus(){[660,880,1100,1320].forEach((f,i)=>this.tone(f,.14,i*.07,'triangle',.08))},
  hit(){this.noise(.3,.3,900,120);this.tone(160,.25,0,'sawtooth',.1,60)},
  over(){this.tone(330,.22,0,'triangle');this.tone(247,.3,.2,'triangle');this.tone(196,.45,.45,'triangle')},
  set(v){this.on=v;if(v){this.init();this.click()}
    ['soundBtn','pauseSoundBtn'].forEach(id=>{const b=$(id);b.textContent='Sound: '+(v?'on':'off');b.setAttribute('aria-pressed',v)})}
};

/* ==================== 5. PLAYER & LOOKS ==================== */
const P={x:0,lane:0,alt:0,vy:0,air:false,slide:0,land:0,lean:0,runT:0,spin:0,
  sprite:null,w:90,h:CFG.SPRITE_H,jumpBuf:0,slideBuf:false};
const lookState={id:'maroon',src:imgPath('maroon'),cap:LOOKS[0][1]};

/* Load a character picture and bake a smooth, right-sized copy for the canvas.
   Looks come from /img, or from the user's own picture via cutout.js. */
function setLook(id,src,cap,save){
  const im=new Image();
  im.onload=()=>{
    const bh=Math.min(im.height,380),bw=Math.round(im.width*bh/im.height);
    const c=document.createElement('canvas');c.width=bw;c.height=bh;
    const g=c.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(im,0,0,bw,bh);
    P.sprite=c;P.h=CFG.SPRITE_H;P.w=P.h*bw/bh;
    if(P.w>118){P.w=118;P.h=P.w*bh/bw}          // keep very wide pictures inside the lane
    lookState.id=id;lookState.src=src;lookState.cap=cap;
    ['heroImg','lookImg'].forEach(n=>{$(n).src=src});
    $('heroCap').textContent=$('lookCap').textContent=cap;
    document.querySelectorAll('#picker button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.id===id));
    if(save){
      Storage.set(KEY.look,id);
      if(id==='custom'&&!Storage.set(KEY.custom,src))toast('Saved for this visit only (storage is full)');
    }
  };
  im.src=src;
}

function buildPicker(){
  const box=$('picker');box.textContent='';
  const add=(id,src,cap,tag)=>{
    const b=document.createElement('button');b.type='button';b.dataset.id=id;b.setAttribute('aria-label',cap);
    const im=document.createElement('img');im.alt='';im.src=src;b.appendChild(im);
    if(tag){const t=document.createElement('span');t.className='tag';t.textContent=tag;b.appendChild(t)}
    b.onclick=()=>{Sfx.click();setLook(id,src,cap,true)};box.appendChild(b);
  };
  const custom=Storage.get(KEY.custom,null);
  if(custom)add('custom',custom,'Your own picture','Yours');
  LOOKS.forEach(([n,cap])=>add(n,imgPath(n),cap));
}

function resetPlayer(){
  Object.assign(P,{x:0,lane:0,alt:0,vy:0,air:false,slide:0,land:0,lean:0,spin:0,jumpBuf:0,slideBuf:false});
}

/* ==================== 6. INPUT ==================== */
function keyAction(e){
  const c=e.code;
  if(c==='ArrowLeft'||c==='KeyA')return 'L';
  if(c==='ArrowRight'||c==='KeyD')return 'R';
  if(c==='ArrowUp'||c==='KeyW'||c==='Space')return 'U';
  if(c==='ArrowDown'||c==='KeyS')return 'D';
  if(c==='Escape'||c==='KeyP')return 'P';
  return '';
}
function act(a){
  if(a==='P'){if(G.mode==='play'||G.mode==='count')pauseGame();else if(G.mode==='paused')resumeGame();return}
  if(G.mode!=='play')return;
  if(a==='L')changeLane(-1);else if(a==='R')changeLane(1);
  else if(a==='U')jump();else if(a==='D')startSlide();
}
addEventListener('keydown',e=>{
  const a=keyAction(e);if(!a)return;
  const typing=e.target&&e.target.tagName==='INPUT';
  if(typing&&a!=='P')return;
  if(G.mode==='play'||G.mode==='paused'||G.mode==='count'){
    e.preventDefault();if(!e.repeat)act(a);
  }
});
/* Touch: one swipe = one action, triggered as soon as the finger has moved far
   enough (so controls feel instant). A short tap = jump. */
const touch={id:null,x:0,y:0,t:0,done:false};
const stage=$('stage');
stage.addEventListener('pointerdown',e=>{
  if(G.mode!=='play'||e.target.closest('button,a,input'))return;
  touch.id=e.pointerId;touch.x=e.clientX;touch.y=e.clientY;touch.t=performance.now();touch.done=false;
});
stage.addEventListener('pointermove',e=>{
  if(e.pointerId!==touch.id||touch.done||G.mode!=='play')return;
  const dx=e.clientX-touch.x,dy=e.clientY-touch.y,ax=Math.abs(dx),ay=Math.abs(dy);
  if(Math.max(ax,ay)<26)return;
  touch.done=true;
  if(ax>ay)act(dx<0?'L':'R');else act(dy<0?'U':'D');
});
const endTouch=e=>{
  if(e.pointerId!==touch.id)return;
  if(!touch.done&&e.type==='pointerup'&&e.pointerType==='touch'&&performance.now()-touch.t<260)act('U');
  touch.id=null;
};
stage.addEventListener('pointerup',endTouch);stage.addEventListener('pointercancel',endTouch);

/* ==================== 7. LANE MOVEMENT & PHYSICS ==================== */
const laneX=l=>l*CFG.LANE_W;
function changeLane(d){
  const n=clamp(P.lane+d,-1,1);if(n===P.lane)return;      // never leave the 3 lanes
  P.lane=n;Sfx.lane();
  for(let i=0;i<4;i++)spawnPart('dust',P.x,2,0,rand(-40,40),rand(30,90),rand(-60,0),rand(.3,.5),rand(5,9),'#fff1de');
}
function jump(){
  if(P.air){P.jumpBuf=.14;return}                          // pressed just before landing? remember it
  if(P.slide>0)P.slide=0;
  P.air=true;P.vy=CFG.JUMP_V;P.land=0;Sfx.jump();
  for(let i=0;i<5;i++)spawnPart('dust',P.x,2,0,rand(-60,60),rand(20,60),rand(-80,-20),rand(.3,.5),rand(5,9),'#fff1de');
}
function startSlide(){
  if(P.air){P.vy=Math.min(P.vy,-1500);P.slideBuf=true;return}  // swipe down in the air = fast drop, then slide
  if(P.slide>0)return;
  P.slide=CFG.SLIDE_TIME;Sfx.slide();
  for(let i=0;i<6;i++)spawnPart('dust',P.x,2,0,rand(-70,70),rand(10,40),rand(-120,-40),rand(.3,.55),rand(5,10),'#fff1de');
}
function updatePlayer(dt){
  // smooth lane change: exponential approach, no teleporting
  const tx=laneX(P.lane),dx=tx-P.x;
  P.x+=dx*(1-Math.exp(-15*dt));
  P.lean=lerp(P.lean,clamp(dx/CFG.LANE_W,-1,1)*.3,1-Math.exp(-14*dt));
  if(P.air){
    P.vy-=CFG.GRAVITY*dt;P.alt+=P.vy*dt;
    if(P.alt<=0){
      P.alt=0;P.vy=0;P.air=false;P.land=.2;
      for(let i=0;i<6;i++)spawnPart('dust',P.x,2,0,rand(-80,80),rand(15,50),rand(-100,-20),rand(.3,.5),rand(5,9),'#fff1de');
      if(P.slideBuf){P.slideBuf=false;startSlide()}
      else if(P.jumpBuf>0){P.jumpBuf=0;jump()}
    }
  }else if(P.land>0)P.land-=dt;
  if(P.jumpBuf>0)P.jumpBuf-=dt;
  if(P.slide>0)P.slide-=dt;
  P.runT+=dt*(8+G.speed/60);
  // little trail of petals and hearts behind her
  if(G.mode==='play'&&Math.random()<dt*(P.air?7:10))
    spawnPart(Math.random()<.35?'heart':'petal',P.x+rand(-12,12),P.alt+rand(20,60),rand(20,50),rand(-20,20),rand(10,40),0,rand(.7,1.1),rand(4,6),Math.random()<.5?'#ff9fbc':'#ffd0de');
}

/* ==================== 8. OBSTACLE SPAWNING ==================== */
const OBST={
  fence:{w:92,d:30,h:62,y0:0},          // jump over (or change lane)
  rock:{w:70,d:40,h:46,y0:0},
  log:{w:104,d:64,h:38,y0:0},           // fallen tree trunk
  gate:{w:104,d:34,h:400,y0:50},        // low overhead: slide underneath (needs < 50 clearance)
  boulder:{w:56,d:56,h:56,y0:0}         // rolls sideways across lanes: jump it
};
const LOW=['fence','rock','log'];
function addObstacle(type,lane,wz,moving){
  const o=OBST[type],t=things.get();
  t.kind='obs';t.type=type;t.x=laneX(lane);t.wz=wz;t.y0=o.y0;t.w=o.w;t.d=o.d;t.h=o.h;t.got=false;
  t.amp=moving?CFG.LANE_W:0;t.freq=rand(1.4,2.1);t.phase=rand(0,TAU);t.drawZ=0;
  return t;
}
function addGap(lane,wz,len){
  const t=things.get();t.kind='gap';t.type='gap';t.x=laneX(lane);t.wz=wz;t.w=CFG.LANE_W;t.d=len;t.y0=0;t.h=0;t.amp=0;t.got=false;
}
function addCoin(lane,wz,y,type){
  const t=things.get();t.kind=type||'coin';t.type=t.kind;t.x=laneX(lane);t.wz=wz;t.y=y;t.w=30;t.d=30;t.got=false;t.amp=0;t.phase=rand(0,TAU);
}
const coinLine=(lane,z,n,y,step)=>{for(let i=0;i<n;i++)addCoin(lane,z+i*(step||78),y||42)};
const coinArc=(lane,zc,n)=>{               // coins that trace a jump over the obstacle at zc
  const step=70,z0=zc-(n-1)*step/2;
  for(let i=0;i<n;i++)addCoin(lane,z0+i*step,42+Math.sin(Math.PI*i/(n-1))*105);
};
const otherLane=l=>{const a=[-1,0,1].filter(x=>x!==l);return pick(a)};
const rLane=()=>pick([-1,0,1]);

/* Each pattern places things starting at absolute track position z and returns
   how much track it used. Every lane is always passable by ONE action
   (jump, slide or lane change) and rows are spaced by >= air-time + reaction. */
const PATTERNS=[
  {id:'single',min:0,w:5,fn(z){
    const lane=rLane();addObstacle(pick(LOW),lane,z);
    if(Math.random()<.5)coinArc(lane,z,7);else coinLine(otherLane(lane),z-200,7);
    return 360;}},
  {id:'jumpRow',min:0,w:3,fn(z){
    const t=pick(['fence','log']);for(const l of[-1,0,1])addObstacle(t,l,z);
    coinArc(rLane(),z,7);return 360;}},
  {id:'duo',min:.04,w:4,fn(z){
    const free=rLane();for(const l of[-1,0,1])if(l!==free)addObstacle(pick(diff()>.25?LOW.concat('gate'):LOW),l,z);
    coinLine(free,z-220,9);return 460;}},
  {id:'gateRow',min:.1,w:3,fn(z){
    for(const l of[-1,0,1])addObstacle('gate',l,z);
    coinLine(rLane(),z-140,6,26,70);return 320;}},
  {id:'gap',min:.12,w:3,fn(z){
    const len=clamp(G.speed*.27,130,280),n=Math.random()<.4?3:Math.random()<.5?2:1;
    const lanes=[-1,0,1].sort(()=>Math.random()-.5).slice(0,n);
    lanes.forEach(l=>addGap(l,z,len));
    if(n===3)coinArc(rLane(),z,7);else{const free=[-1,0,1].find(l=>!lanes.includes(l));coinLine(free,z-220,9)}
    return len+200;}},
  {id:'slalom',min:.22,w:3,fn(z){
    const n=3+(diff()>.5?1:0),gap=G.speed*.74+80;let lane=rLane(),zz=z;
    for(let i=0;i<n;i++){
      addObstacle(pick(['fence','rock','log']),lane,zz);
      const next=otherLane(lane);coinLine(next,zz-40,3,42,62);   // coins hint at the safe lane
      lane=next;zz+=gap;}
    return gap*n;}},
  {id:'mixed',min:.32,w:4,fn(z){
    const roles=['gate',pick(LOW),Math.random()<.5?'free':'gap'].sort(()=>Math.random()-.5),len=clamp(G.speed*.27,130,280);
    [-1,0,1].forEach((l,i)=>{const r=roles[i];if(r==='gate'||LOW.includes(r))addObstacle(r,l,z);else if(r==='gap')addGap(l,z,len);else coinLine(l,z-200,8)});
    return 420;}},
  {id:'boulder',min:.4,w:2,fn(z){
    addObstacle('boulder',0,z,true);coinLine(rLane(),z-200,8);return 420;}},
  {id:'bonus',min:0,w:1.2,fn(z){
    for(const l of[-1,0,1])coinLine(l,z,6,42,70);
    addCoin(rLane(),z+6*70,60,Math.random()<.45?'star':'heart');return 6*70+80;}}
];
function spawnPattern(){
  const d=diff(),pool=PATTERNS.filter(p=>p.min<=d&&p.id!==G.lastPattern);
  let total=0;pool.forEach(p=>total+=p.w);let r=Math.random()*total,pat=pool[0];
  for(const p of pool){r-=p.w;if(r<=0){pat=p;break}}
  G.lastPattern=pat.id;
  const used=pat.fn(G.spawnAt);
  // difficulty progression: breathing room between rows shrinks as you improve,
  // but never below the time needed to jump and react.
  const react=G.speed*(AIR_TIME+.42);
  G.spawnAt+=used+react+rand(0,560)*(1-d*.85);
}
function spawnAhead(){while(G.spawnAt<G.trackPos+CFG.Z_FAR)spawnPattern()}

/* side scenery: a fixed set of objects recycled forever */
const SCN_TYPES=['treeBlossom','treeBlossom','treeRound','bush','bush','flowers','mushroom'];
const scenery=[];
const SCN_SPAN=CFG.Z_FAR+500;
function initScenery(){
  scenery.length=0;
  for(let i=0;i<26;i++)scenery.push({kind:'scn',z:0,wz:i*SCN_SPAN/26,type:'',x:0,sc:1,drawZ:0,flip:1});
  scenery.forEach(randomizeScenery);
}
function randomizeScenery(s){
  s.type=pick(SCN_TYPES);const side=Math.random()<.5?-1:1;
  const big=s.type.startsWith('tree');
  s.x=side*(CFG.ROAD_HALF+(big?rand(60,300):rand(26,230)));s.sc=big?rand(.95,1.3):rand(.9,1.25);s.flip=Math.random()<.5?-1:1;
}
function updateScenery(){
  for(const s of scenery){
    if(s.wz-G.trackPos<CFG.Z_NEAR-60){s.wz+=SCN_SPAN;randomizeScenery(s)}
    s.z=s.wz-G.trackPos;
  }
}

/* ==================== 9. COLLISION DETECTION ==================== */
/* The player is a box in world space: x (lane axis), y (height), z (depth, 0 = her feet).
   Obstacles are boxes too, shrunk a little so near-misses feel fair.
   - low obstacles occupy y 0..h  -> you must be airborne above h (or in another lane)
   - gates occupy y 50..infinity   -> you must be sliding (box only 44 tall)
   - gaps have no height: if you are on the ground over one, you fall.
   Because the sim runs at a fixed 1/120 s step and objects move < 8 units per
   step (smaller than any box), nothing can tunnel through anything. */
function hitObstacle(t){
  const hw=t.w*.4,hd=t.d*.4;
  const px0=P.x-CFG.PLAYER_W/2,px1=P.x+CFG.PLAYER_W/2;
  if(px1<t.x-hw||px0>t.x+hw)return false;
  const py0=P.alt,py1=P.alt+(P.slide>0?CFG.SLIDE_H:CFG.PLAYER_H);
  if(py1<t.y0+2||py0>t.y0+t.h-4)return false;
  return t.z-hd<14&&t.z+hd>-14;
}
function overGap(t){
  if(P.alt>2)return false;
  if(Math.abs(P.x-t.x)>CFG.LANE_W/2-10)return false;
  return t.z-t.d/2+12<0&&t.z+t.d/2-12>0;
}

/* ==================== 10. COLLECTIBLES ==================== */
function tryCollect(t){
  if(Math.abs(P.x-t.x)>30||Math.abs(t.z)>28)return false;
  const py1=P.alt+(P.slide>0?CFG.SLIDE_H:CFG.PLAYER_H);
  if(t.y+16<P.alt||t.y-16>py1)return false;
  if(t.kind==='coin'){
    G.coins++;G.coinScore+=10*G.mult;Sfx.coin(G.coins%9);bump('hCoinsChip');
    for(let i=0;i<5;i++)spawnPart('spark',t.x,t.y,0,rand(-90,90),rand(30,120),rand(-60,80),rand(.3,.5),rand(3,5),'#ffd24d');
  }else if(t.kind==='heart'){
    G.bonus+=250;Sfx.bonus();toast('+250 love');
    for(let i=0;i<12;i++)spawnPart('heart',t.x,t.y,0,rand(-120,120),rand(50,170),rand(-80,100),rand(.6,1),rand(5,8),'#ff5f8d');
  }else{
    G.mult=2;G.multT=CFG.STAR_TIME;Sfx.bonus();toast('Double coins!');
    for(let i=0;i<14;i++)spawnPart('spark',t.x,t.y,0,rand(-140,140),rand(50,170),rand(-80,100),rand(.6,1),rand(4,7),'#ffe08a');
  }
  return true;
}

/* ==================== particles ==================== */
function spawnPart(type,x,y,z,vx,vy,vz,life,s,c){
  if(parts.live.length>110)return;
  const p=parts.get();p.t=type;p.x=x;p.y=y;p.z=z;p.vx=vx;p.vy=vy;p.vz=vz;p.life=p.max=life;p.s=s;p.c=c;p.rot=rand(0,TAU);
}
function updateParts(dt,flow){
  for(let i=parts.live.length-1;i>=0;i--){
    const p=parts.live[i];p.life-=dt;
    if(p.life<=0){parts.release(p);continue}
    p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=(p.vz-flow)*dt;       // 'flow' = world rushing toward the camera
    if(p.t==='dust'||p.t==='petal')p.vy-=(p.t==='dust'?60:20)*dt;
    else if(p.t==='spark'||p.t==='heart')p.vy-=220*dt;
    if(p.y<0){p.y=0;p.vy*=-.2}
  }
}

/* ==================== 11. RENDERING ==================== */
function resize(){
  const r=cv.getBoundingClientRect(),d=Math.min(devicePixelRatio||1,2);
  cv.width=Math.max(2,Math.round(r.width*d));cv.height=Math.max(2,Math.round(r.height*d));
  view.scale=cv.width/CFG.LOGICAL_W;let H=cv.height/view.scale;
  if(H<520){view.scale=cv.height/520;H=520}               // very wide/short screens: keep the road visible
  view.W=cv.width/view.scale;view.H=H;view.cx=view.W/2;
  view.horizon=H*CFG.HORIZON;view.feet=H*CFG.FEET;
}
addEventListener('resize',resize);

/* Perspective: a point at depth z shrinks by k = D/(D+z). Ground y, lane x and
   sprite size all derive from that single number, so everything agrees. */
const kAt=z=>CFG.CAM_D/(CFG.CAM_D+z);
const yAt=k=>view.horizon+(view.feet-view.horizon)*k;
const xAt=(x,k)=>view.cx+(x-cam.x)*k;

/* ----- sprite factory: draw once to an offscreen canvas, then just blit ----- */
const SPR={};
function bake(name,w,h,fn){
  const c=document.createElement('canvas'),s=CFG.BAKE;c.width=w*s;c.height=h*s;
  const g=c.getContext('2d');g.scale(s,s);g.lineJoin='round';g.lineCap='round';fn(g,w,h);SPR[name]={c,w,h};
}
const shape=(g,fill,path,lw)=>{g.beginPath();path(g);g.fillStyle=fill;g.fill();g.strokeStyle=INK;g.lineWidth=lw||2.2;g.stroke()};
const circ=(g,x,y,r,f)=>{g.beginPath();g.arc(x,y,r,0,TAU);g.fillStyle=f;g.fill()};
const rr=(x,y,w,h,r)=>g=>{g.moveTo(x+r,y);g.arcTo(x+w,y,x+w,y+h,r);g.arcTo(x+w,y+h,x,y+h,r);g.arcTo(x,y+h,x,y,r);g.arcTo(x,y,x+w,y,r);g.closePath()};
const heartP=(x,y,s)=>g=>{g.moveTo(x,y+s*.8);g.bezierCurveTo(x-s*1.5,y-s*.2,x-s*.6,y-s*1.2,x,y-s*.4);g.bezierCurveTo(x+s*.6,y-s*1.2,x+s*1.5,y-s*.2,x,y+s*.8)};
function flowerAt(g,x,y,r,c){for(let i=0;i<5;i++)circ(g,x+Math.cos(i*1.2566)*r,y+Math.sin(i*1.2566)*r,r*.75,c);circ(g,x,y,r*.6,'#ffd66b')}
function seeded(seed){return()=>(seed=(seed*16807)%2147483647)/2147483647}

function bakeSprites(){
  bake('fence',100,72,(g,w,h)=>{
    shape(g,'#e0a56a',rr(9,10,13,h-10,5));shape(g,'#e0a56a',rr(w-22,10,13,h-10,5));
    shape(g,'#f2c28a',rr(3,20,w-6,15,5));shape(g,'#f2c28a',rr(3,42,w-6,15,5));
    shape(g,'#ff7da3',heartP(w/2,27,5),1.6);
  });
  bake('rock',84,58,(g,w,h)=>{
    shape(g,'#b8a9d9',g=>{g.moveTo(5,h-3);g.bezierCurveTo(0,h*.4,14,6,w*.42,6);g.bezierCurveTo(w*.72,2,w+2,h*.4,w-5,h-3);g.closePath()});
    g.fillStyle='rgba(255,255,255,.35)';g.beginPath();g.ellipse(w*.36,h*.3,13,6,-.4,0,TAU);g.fill();
    shape(g,'#9fd6a8',g=>{g.moveTo(w*.5,9);g.bezierCurveTo(w*.62,2,w*.78,10,w*.74,22);g.bezierCurveTo(w*.66,16,w*.56,18,w*.5,9)},1.6);
  });
  bake('log',112,46,(g,w,h)=>{
    shape(g,'#b97a4a',rr(6,12,86,30,15));
    g.strokeStyle='rgba(74,22,54,.35)';g.lineWidth=1.6;
    [[22,20,52,20],[30,28,70,28],[18,34,44,34]].forEach(([a,b,c,d])=>{g.beginPath();g.moveTo(a,b);g.lineTo(c,d);g.stroke()});
    g.beginPath();g.ellipse(92,27,12,15,0,0,TAU);g.fillStyle='#ecc592';g.fill();g.strokeStyle=INK;g.lineWidth=2.2;g.stroke();
    g.beginPath();g.ellipse(92,27,6,8,0,0,TAU);g.strokeStyle='#c68b52';g.lineWidth=1.6;g.stroke();
    shape(g,'#fff1de',rr(33,6,6,9,2),1.6);shape(g,'#f2708f',g=>{g.moveTo(26,8);g.bezierCurveTo(26,-3,46,-3,46,8);g.closePath()},1.6);
    circ(g,32,3,1.6,'#fff');circ(g,40,2,1.4,'#fff');
  });
  bake('gate',112,130,(g,w,h)=>{
    shape(g,'#d9975c',rr(6,34,14,h-34,5));shape(g,'#d9975c',rr(w-20,34,14,h-34,5));
    shape(g,'#f2c28a',rr(0,44,w,34,8));
    g.strokeStyle='rgba(74,22,54,.3)';g.lineWidth=1.5;g.beginPath();g.moveTo(10,56);g.lineTo(w-10,56);g.moveTo(14,67);g.lineTo(w-18,67);g.stroke();
    g.strokeStyle='#6fbf8a';g.lineWidth=3;g.beginPath();g.moveTo(4,44);g.quadraticCurveTo(w*.3,30,w*.5,42);g.quadraticCurveTo(w*.7,30,w-4,44);g.stroke();
    [[18,38],[46,36],[74,38],[96,41]].forEach(([x,y],i)=>flowerAt(g,x,y,4,i%2?'#fff':'#ff9fbc'));
  });
  bake('boulder',64,64,g=>{
    circ(g,32,32,29,'#c9b8e8');g.strokeStyle=INK;g.lineWidth=2.4;g.beginPath();g.arc(32,32,29,0,TAU);g.stroke();
    g.strokeStyle='rgba(74,22,54,.45)';g.lineWidth=2;g.beginPath();g.arc(32,32,18,.3,4.6);g.stroke();g.beginPath();g.arc(32,32,8,2,6);g.stroke();
    circ(g,22,19,5,'rgba(255,255,255,.55)');
  });
  bake('treeBlossom',150,210,(g,w,h)=>{
    shape(g,'#a8683f',g=>{g.moveTo(66,h);g.quadraticCurveTo(70,150,68,104);g.lineTo(84,104);g.quadraticCurveTo(82,150,88,h);g.closePath()});
    const r=seeded(7),cols=['#ffb3c8','#ffc2d4','#ff9fbc','#ffd9e4'];
    for(let i=0;i<46;i++){const a=r()*TAU,d=Math.sqrt(r());circ(g,75+Math.cos(a)*d*56,82+Math.sin(a)*d*58,rand2(r,13,22),cols[i%4])}
    g.fillStyle='rgba(255,255,255,.35)';for(let i=0;i<9;i++){g.beginPath();g.arc(48+r()*50,40+r()*50,3+r()*3,0,TAU);g.fill()}
  });
  bake('treeRound',120,190,(g,w,h)=>{
    shape(g,'#a8683f',rr(52,100,16,h-100,5));
    [[60,80,46,'#7cc596'],[36,96,30,'#8fd1a8'],[86,98,30,'#8fd1a8'],[56,56,30,'#9adbb0']].forEach(([x,y,r,c])=>circ(g,x,y,r,c));
    g.fillStyle='rgba(255,255,255,.28)';g.beginPath();g.ellipse(46,56,16,9,-.5,0,TAU);g.fill();
    flowerAt(g,40,100,3.5,'#ffc2d4');flowerAt(g,78,72,3.5,'#fff');flowerAt(g,70,110,3.5,'#ffc2d4');
  });
  bake('bush',92,56,(g,w,h)=>{
    shape(g,'#8fd1a8',g=>{g.moveTo(3,h-2);g.bezierCurveTo(-4,h*.4,w*.15,h*.2,w*.28,h*.34);g.bezierCurveTo(w*.34,-h*.12,w*.68,-h*.12,w*.72,h*.34);g.bezierCurveTo(w*.9,h*.18,w+5,h*.45,w-3,h-2);g.closePath()});
    flowerAt(g,w*.24,h*.64,4,'#ff9fbc');flowerAt(g,w*.52,h*.38,4,'#fff');flowerAt(g,w*.76,h*.68,4,'#ffc2d4');
  });
  bake('flowers',72,30,(g,w,h)=>{
    g.strokeStyle='#5fa87c';g.lineWidth=2.4;
    [[12,.5],[30,.3],[48,.55],[62,.4]].forEach(([x,t],i)=>{g.beginPath();g.moveTo(x,h);g.lineTo(x+(i%2?3:-3),h*t+4);g.stroke();flowerAt(g,x+(i%2?3:-3),h*t,4.5,['#ff9fbc','#fff','#c9a7f5','#ffc2d4'][i])});
  });
  bake('mushroom',46,46,(g,w,h)=>{
    shape(g,'#fff1de',rr(w*.3,h*.45,w*.4,h*.55,6));
    shape(g,'#f2708f',g=>{g.moveTo(1,h*.55);g.bezierCurveTo(1,-h*.15,w-1,-h*.15,w-1,h*.55);g.closePath()});
    circ(g,w*.3,h*.27,3.5,'#fff');circ(g,w*.62,h*.18,4.5,'#fff');circ(g,w*.78,h*.4,3,'#fff');
  });
  bake('heart',42,40,g=>{shape(g,'#ff5f8d',heartP(21,20,12),2.4);g.fillStyle='rgba(255,255,255,.6)';g.beginPath();g.ellipse(14,12,3.5,2,-.6,0,TAU);g.fill()});
  bake('star',46,46,g=>{shape(g,'#ffd24d',g=>{for(let i=0;i<10;i++){const a=i*.6283-1.5708,r=i%2?9:20;g.lineTo(23+Math.cos(a)*r,24+Math.sin(a)*r)}g.closePath()},2.4);circ(g,19,17,2.4,'rgba(255,255,255,.8)')});
}
const rand2=(r,a,b)=>a+r()*(b-a);

function blit(name,x,y,k,sc,alpha,elev){
  const s=SPR[name],w=s.w*k*sc,h=s.h*k*sc;
  ctx.globalAlpha=alpha;ctx.drawImage(s.c,x-w/2,y-(elev||0)*k-h,w,h);
}

/* ----- sky, hills, ground, road ----- */
function drawSky(){
  const W=view.W,hz=view.horizon;
  const sky=ctx.createLinearGradient(0,0,0,hz+20);
  sky.addColorStop(0,'#7a4a86');sky.addColorStop(.38,'#c97ba4');sky.addColorStop(.75,'#ffb3c0');sky.addColorStop(1,'#ffe4cf');
  ctx.fillStyle=sky;ctx.fillRect(0,0,W,hz+20);
  const sx=view.cx+70-cam.x*.08,sy=hz-46+Math.sin(G.clock*.5)*1.5;
  const gl=ctx.createRadialGradient(sx,sy,6,sx,sy,130);gl.addColorStop(0,'rgba(255,246,232,.95)');gl.addColorStop(.4,'rgba(255,214,200,.45)');gl.addColorStop(1,'rgba(255,190,200,0)');
  ctx.fillStyle=gl;ctx.fillRect(sx-140,sy-140,280,280);
  circ(ctx,sx,sy,40+Math.sin(G.clock*1.1)*1.2,'#fff4e6');
  ctx.fillStyle='rgba(255,255,255,.55)';
  for(let i=0;i<4;i++){
    const x=((i*190+G.clock*7)%(W+200))-100,y=hz*.22+(i*37)%(hz*.45);
    ctx.beginPath();ctx.ellipse(x,y,38,9,0,0,TAU);ctx.ellipse(x+22,y-7,24,9,0,0,TAU);ctx.fill();
  }
  [[.12,70,'#d98fb1',.9,260],[.28,40,'#b86a96',1,190]].forEach(([par,amp,col,ph,len])=>{
    ctx.fillStyle=col;ctx.beginPath();ctx.moveTo(0,hz+2);
    for(let x=0;x<=W+10;x+=10)ctx.lineTo(x,hz-amp*(.45+.4*Math.sin((x-cam.x*par*6)/len+ph)+.15*Math.sin((x-cam.x*par*6)/(len*.37))));
    ctx.lineTo(W+10,hz+2);ctx.fill();
  });
}
function quad(x0,y0,x1,y1,x2,y2,x3,y3){ctx.beginPath();ctx.moveTo(x0,y0);ctx.lineTo(x1,y1);ctx.lineTo(x2,y2);ctx.lineTo(x3,y3);ctx.closePath();ctx.fill()}
function strip(xa,xb,z0,z1){          // flat quad lying on the ground between lane-x xa..xb and depth z0..z1
  const k0=kAt(z0),k1=kAt(z1),y0=yAt(k0),y1=yAt(k1);
  quad(xAt(xa,k0),y0,xAt(xb,k0),y0,xAt(xb,k1),y1,xAt(xa,k1),y1);
}
function drawGround(){
  const W=view.W,H=view.H,hz=view.horizon,RH=CFG.ROAD_HALF,BL=130;
  const gr=ctx.createLinearGradient(0,hz,0,H);gr.addColorStop(0,'#bfe3b8');gr.addColorStop(1,'#8fd1a8');
  ctx.fillStyle=gr;ctx.fillRect(0,hz,W,H-hz);
  const off=G.trackPos%BL,par=Math.floor(G.trackPos/BL);
  for(let i=-2;i<22;i++){
    const z0=Math.max(i*BL-off,-170),z1=i*BL-off+BL;if(z1<=z0)continue;
    const odd=(i+par)&1,k0=kAt(z0),k1=kAt(z1),y0=yAt(k0),y1=yAt(k1);
    if(odd){ctx.fillStyle='rgba(255,255,255,.1)';ctx.fillRect(0,y1,W,y0-y1+1)}
    ctx.fillStyle='#e7b98e';strip(-RH-16,RH+16,z0,z1);          // curb
    ctx.fillStyle=odd?'#fbe3c8':'#f6d6b8';strip(-RH,RH,z0,z1);    // path
    if(odd){ctx.fillStyle='rgba(255,255,255,.75)';strip(-CFG.LANE_W/2-2,-CFG.LANE_W/2+2,z0,z1);strip(CFG.LANE_W/2-2,CFG.LANE_W/2+2,z0,z1)}
  }
  // gaps are holes in the path
  for(const t of things.live){
    if(t.kind!=='gap')continue;
    const z0=Math.max(t.z-t.d/2,-170),z1=Math.min(t.z+t.d/2,CFG.Z_FAR);if(z1<=z0||z0>CFG.Z_FAR)continue;
    const xa=t.x-t.w/2,xb=t.x+t.w/2;
    ctx.fillStyle='#2a0f2c';strip(xa,xb,z0,z1);
    const kf=kAt(z1),yf=yAt(kf);ctx.fillStyle='#7a3866';       // lit far wall of the chasm
    quad(xAt(xa,kf),yf,xAt(xb,kf),yf,xAt(xb,kf),yf+26*kf,xAt(xa,kf),yf+26*kf);
  }
  // haze where the path meets the horizon
  const hy=yAt(kAt(1900)),hg=ctx.createLinearGradient(0,hz-2,0,hy);hg.addColorStop(0,'rgba(255,228,214,.95)');hg.addColorStop(1,'rgba(255,228,214,0)');
  ctx.fillStyle=hg;ctx.fillRect(0,hz-2,W,hy-hz+2);
}

/* ----- things sorted back-to-front ----- */
const DL=[];
const byDepth=(a,b)=>b.drawZ-a.drawZ;
function drawList(){
  DL.length=0;
  for(const t of things.live)if(t.kind!=='gap')t.z>CFG.Z_NEAR&&t.z<CFG.Z_FAR&&(t.drawZ=t.z,DL.push(t));
  for(const s of scenery)if(s.z>CFG.Z_NEAR&&s.z<CFG.Z_FAR){s.drawZ=s.z;DL.push(s)}
  PLAYER_DRAW.drawZ=0;DL.push(PLAYER_DRAW);
  DL.sort(byDepth);
  for(const o of DL){
    if(o===PLAYER_DRAW){drawPlayer();continue}
    const z=o.z,k=kAt(z),y=yAt(k),x=xAt(o.x,k),a=clamp((CFG.Z_FAR-z)/500,0,1);
    switch(o.kind){
      case 'scn':
        blit(o.type,x,y,k,o.sc,a);break;
      case 'obs':{
        ctx.globalAlpha=a*.9;ctx.fillStyle='rgba(74,22,54,.2)';ctx.beginPath();ctx.ellipse(x,y,o.w*.5*k,6*k,0,0,TAU);ctx.fill();
        if(o.type==='boulder'){
          ctx.save();ctx.globalAlpha=a;ctx.translate(x,y-28*k);ctx.rotate(G.clock*5*(o.amp?Math.cos(G.clock*o.freq+o.phase)>0?1:-1:1));
          const s=SPR.boulder;ctx.drawImage(s.c,-s.w*k/2,-s.h*k/2,s.w*k,s.h*k);ctx.restore();
        }else blit(o.type,x,y,k,1,a);
        break;}
      case 'coin':{
        const r=15*k,w=Math.abs(Math.cos(G.clock*5+o.phase)),cy=y-o.y*k;
        ctx.globalAlpha=a;ctx.fillStyle='rgba(74,22,54,.15)';ctx.beginPath();ctx.ellipse(x,y,9*k,3*k,0,0,TAU);ctx.fill();
        ctx.beginPath();ctx.ellipse(x,cy,Math.max(r*w,1.5*k),r,0,0,TAU);ctx.fillStyle='#ffc93c';ctx.fill();
        ctx.lineWidth=Math.max(1.5*k,1);ctx.strokeStyle='#d98a12';ctx.stroke();
        if(w>.25){ctx.beginPath();ctx.ellipse(x,cy,r*w*.55,r*.55,0,0,TAU);ctx.strokeStyle='rgba(217,138,18,.65)';ctx.stroke()}
        break;}
      case 'heart':case 'star':{
        const el=o.y+Math.sin(G.clock*3+o.phase)*7;
        ctx.globalAlpha=a*.2;ctx.fillStyle='#4a1636';ctx.beginPath();ctx.ellipse(x,y,12*k,4*k,0,0,TAU);ctx.fill();
        blit(o.kind,x,y,k,1.25,a,el-4);break;}
    }
  }
  ctx.globalAlpha=1;
}

/* ----- the girl ----- */
const PLAYER_DRAW={kind:'player',drawZ:0};
function drawPlayer(){
  if(!P.sprite)return;
  const x=xAt(P.x,1),baseY=view.feet-P.alt,dying=G.mode==='dying',fall=dying&&G.deadKind==='fall';
  const running=(G.mode==='play'||G.mode==='menu')&&!P.air&&!dying;
  const bob=running?Math.abs(Math.sin(P.runT))*6:0;
  let rot=P.lean+(running?Math.sin(P.runT)*.05:P.air?-.05:0),sx=1,sy=1,drop=0,al=1;
  if(P.air&&!dying){sy=P.vy>0?1.07:.98;sx=2-sy}
  if(P.land>0){const q=Math.sin(P.land/.2*Math.PI);sx=1+.12*q;sy=1-.14*q}
  if(P.slide>0){const q=Math.min(1,(CFG.SLIDE_TIME-P.slide)/.08,P.slide/.1+.0);sy=lerp(1,.5,q);sx=lerp(1,1.14,q);rot=-.45*q+P.lean}
  if(dying){
    if(fall){const q=clamp(G.deadT/.8,0,1);sx=sy=1-q*.55;al=1-q*.8;rot=q*1.2}
    else rot=-clamp(G.deadT*4,0,1)*1.4+Math.sin(G.deadT*9)*.06*clamp(1-G.deadT,0,1);
  }
  // shadow
  if(!fall){ctx.globalAlpha=.9;ctx.fillStyle='rgba(74,22,54,.22)';ctx.beginPath();
    ctx.ellipse(x,view.feet+2,P.w*.34*(1-clamp(P.alt/320,0,.6)),6,0,0,TAU);ctx.fill()}
  ctx.save();ctx.globalAlpha=al;
  ctx.translate(x,baseY-bob+drop);ctx.rotate(rot);ctx.scale(sx,sy);
  ctx.drawImage(P.sprite,-P.w/2,-P.h,P.w,P.h);
  ctx.restore();
  if(G.mult>1&&G.mode==='play'){          // star power glow
    ctx.globalAlpha=.35+.2*Math.sin(G.clock*10);ctx.fillStyle='#ffe08a';
    for(let i=0;i<3;i++){const a=G.clock*4+i*2.09;star(ctx,x+Math.cos(a)*38,baseY-P.h*.55+Math.sin(a)*30,5)}
  }
  if(dying&&!fall){                       // dizzy stars
    ctx.globalAlpha=1;ctx.fillStyle='#ffd24d';
    for(let i=0;i<3;i++){const a=G.deadT*9+i*2.09;star(ctx,x+Math.cos(a)*28,baseY-P.h*.55+Math.sin(a)*8-P.h*.4,6)}
  }
  ctx.globalAlpha=1;
}
function star(g,x,y,r){g.beginPath();for(let i=0;i<10;i++){const a=i*.6283-1.5708,q=i%2?r*.45:r;g.lineTo(x+Math.cos(a)*q,y+Math.sin(a)*q)}g.closePath();g.fill()}

/* ----- particles (perspective-projected) and drifting petals ----- */
const drift=Array.from({length:14},(_,i)=>({x:Math.random(),y:Math.random(),s:rand(3,6),v:rand(14,34),p:rand(0,TAU)}));
function drawParticles(){
  for(const p of parts.live){
    if(p.z<CFG.Z_NEAR||p.z>CFG.Z_FAR)continue;
    const k=kAt(p.z),x=xAt(p.x,k),y=yAt(k)-p.y*k,q=clamp(p.life/p.max,0,1),r=p.s*k;
    ctx.globalAlpha=Math.min(1,q*1.6);ctx.fillStyle=p.c;
    if(p.t==='heart'){ctx.save();ctx.translate(x,y);ctx.scale(r/6,r/6);ctx.beginPath();heartP(0,0,6)(ctx);ctx.fill();ctx.restore()}
    else if(p.t==='spark')star(ctx,x,y,r*1.4);
    else if(p.t==='petal'){ctx.save();ctx.translate(x,y);ctx.rotate(p.rot+G.clock*3);ctx.beginPath();ctx.ellipse(0,0,r*1.2,r*.6,0,0,TAU);ctx.fill();ctx.restore()}
    else{ctx.beginPath();ctx.arc(x,y,r*(1.4-q*.5),0,TAU);ctx.fill()}
  }
  ctx.globalAlpha=.7;ctx.fillStyle='#ffc2d4';
  for(const d of drift){
    const x=((d.x*view.W+Math.sin(G.clock*.8+d.p)*24)%view.W+view.W)%view.W,y=((d.y*view.H+G.clock*d.v)%(view.H+20))-10;
    ctx.beginPath();ctx.ellipse(x,y,d.s,d.s*.55,G.clock+d.p,0,TAU);ctx.fill();
  }
  ctx.globalAlpha=1;
}

function render(){
  ctx.setTransform(view.scale,0,0,view.scale,0,0);
  if(G.shake>0)ctx.translate(rand(-1,1)*G.shake*8,rand(-1,1)*G.shake*8);
  drawSky();drawGround();drawList();drawParticles();
}

/* ==================== 12. SCORE MANAGEMENT ==================== */
const distanceM=()=>Math.floor((G.trackPos-G.startPos)/100);
const score=()=>Math.floor((G.trackPos-G.startPos)/10)+G.coinScore+G.bonus;
function updateHud(){
  const s=score(),d=distanceM(),key=s+'|'+G.coins+'|'+d+'|'+G.mult;
  if(key===G.hudKey)return;G.hudKey=key;
  $('hScore').textContent=s;$('hCoins').textContent=G.coins;$('hDist').textContent=d+' m';
  $('hMult').hidden=G.mult<2;
}
function bump(id){const e=$(id);e.classList.remove('bump');void e.offsetWidth;e.classList.add('bump')}
let toastT=0;
function toast(msg){const t=$('toast');t.textContent=msg;t.classList.add('on');clearTimeout(toastT);toastT=setTimeout(()=>t.classList.remove('on'),1600)}

/* ==================== 14. GAME LIFECYCLE + LOOP ==================== */
function resetWorld(){
  things.clear();parts.clear();resetPlayer();
  G.trackPos=0;G.startPos=0;G.speed=CFG.START_SPEED;G.coins=0;G.bonus=0;G.coinScore=0;
  G.mult=1;G.multT=0;G.lastPattern='';G.shake=0;G.deadT=0;G.hudKey='';cam.x=0;
  initScenery();
}
function newRun(){
  resetWorld();
  G.spawnAt=1500;                       // a calm stretch before the first obstacle
  spawnAhead();updateScenery();updateHud();
  for(const t of things.live)t.z=t.wz-G.trackPos;     // depth is known before the first frame
}

function showScreen(id){
  document.querySelectorAll('.screen').forEach(s=>{s.hidden=s.id!==id});
  $('hud').hidden=!(G.mode==='play'||G.mode==='count'||G.mode==='dying');
}
const hideScreens=()=>showScreen('');

function startGame(){
  Sfx.init();
  newRun();
  beginCountdown();
}
function beginCountdown(){
  G.mode='count';G.countN=CFG.COUNTDOWN;G.countT=0;hideScreens();showCount(G.countN);
}
function showCount(n){
  const c=$('count');c.hidden=false;c.textContent=n>0?n:'Go!';c.classList.remove('pop');void c.offsetWidth;c.classList.add('pop');
  if(n>0)Sfx.tone(440,.1,0,'triangle',.06);else Sfx.tone(880,.18,0,'triangle',.08);
}
function pauseGame(){
  if(G.mode!=='play'&&G.mode!=='count')return;
  G.mode='paused';$('count').hidden=true;
  if(Sfx.ctx&&Sfx.ctx.state==='running')Sfx.ctx.suspend();
  showScreen('pause');
}
function resumeGame(){
  if(G.mode!=='paused')return;
  if(Sfx.on)Sfx.init();
  beginCountdown();
}
function goMenu(){
  G.mode='menu';$('count').hidden=true;resetWorld();G.speed=0;
  refreshMenu();showScreen('menu');
}

function die(kind){
  if(G.mode!=='play')return;
  G.mode='dying';G.deadKind=kind;G.deadT=0;G.shake=kind==='hit'?1:.4;
  if(kind==='hit'){P.vy=520;P.air=true;Sfx.hit();
    for(let i=0;i<14;i++)spawnPart('spark',P.x,P.alt+50,0,rand(-160,160),rand(60,200),rand(-60,100),rand(.4,.8),rand(4,7),'#ffd24d')}
  else{Sfx.tone(520,.6,0,'sine',.1,120)}
}
async function gameOver(){
  G.mode='over';G.overAt=performance.now();
  const run={name:G.name,score:score(),distance:distanceM(),coins:G.coins,date:new Date().toISOString()};
  Sfx.over();
  let res;try{res=await ScoreService.submit(run)}catch(e){res={isBest:false,best:{score:run.score},rank:0,total:0}}
  $('overKicker').textContent=G.deadKind==='fall'?'Whoops':'Oopsie';
  $('overTitle').textContent=G.deadKind==='fall'?'Missed a step!':'You stumbled!';
  $('oScore').textContent=run.score;$('oDist').textContent=run.distance+' m';$('oCoins').textContent=run.coins;
  $('oBest').textContent='Your best: '+res.best.score+(res.rank?'  \u00b7  #'+res.rank+' of '+res.total+' on this device':'');
  $('oBadge').textContent=res.prevBest?'New personal best':'First score saved';
  $('oBadge').hidden=!res.isBest;
  showScreen('over');
}

/* ----- fixed-step simulation ----- */
function stepPlay(dt){
  const d=diff();
  G.speed=CFG.START_SPEED+CFG.SPEED_GAIN*(1-Math.exp(-(G.trackPos-G.startPos)/CFG.SPEED_RAMP));
  G.trackPos+=G.speed*dt;
  if(G.multT>0){G.multT-=dt;if(G.multT<=0)G.mult=1}
  updatePlayer(dt);
  spawnAhead();
  for(let i=things.live.length-1;i>=0;i--){
    const t=things.live[i];
    t.z=t.wz-G.trackPos;
    if(t.amp)t.x=t.amp*Math.sin(G.clock*t.freq+t.phase);       // moving boulder sweeps across lanes
    if(t.z<CFG.Z_NEAR){things.release(t);continue}
    if(t.kind==='obs'){if(hitObstacle(t)){die('hit');return}}
    else if(t.kind==='gap'){if(overGap(t)){die('fall');return}}
    else if(tryCollect(t)){things.release(t)}
  }
  updateScenery();
  cam.x=lerp(cam.x,P.x*.55,1-Math.exp(-6*dt));
  updateParts(dt,G.speed);
  updateHud();
  void d;
}
function stepDying(dt){
  G.deadT+=dt;G.speed=Math.max(0,G.speed*Math.pow(.002,dt));
  G.trackPos+=G.speed*dt;
  if(G.deadKind==='hit'){P.vy-=CFG.GRAVITY*.6*dt;P.alt=Math.max(0,P.alt+P.vy*dt);if(P.alt===0)P.vy=0}
  else{P.vy-=CFG.GRAVITY*dt;P.alt+=P.vy*dt}
  G.shake=Math.max(0,G.shake-dt*2.2);
  for(const t of things.live)t.z=t.wz-G.trackPos;
  updateScenery();updateParts(dt,G.speed);
  if(G.deadT>(G.deadKind==='fall'?.9:1.05))gameOver();
}
function stepMenu(dt){        // gentle idle scroll behind the menu
  G.speed=150;G.trackPos+=G.speed*dt;P.runT+=dt*10;
  cam.x=lerp(cam.x,0,1-Math.exp(-4*dt));
  updateScenery();updateParts(dt,G.speed);
}
function stepCount(dt){
  P.runT+=dt*6;updatePlayer(dt);updateParts(dt,0);
  G.countT+=dt;
  if(G.countT>=.7){
    G.countT=0;G.countN--;
    if(G.countN<=0){showCount(0);G.mode='play';setTimeout(()=>{if(G.mode!=='count')$('count').hidden=true},650)}
    else showCount(G.countN);
  }
}
function update(dt){
  switch(G.mode){
    case 'play':stepPlay(dt);break;
    case 'dying':stepDying(dt);break;
    case 'count':stepCount(dt);break;
    case 'menu':stepMenu(dt);break;
  }
}

let last=null,acc=0;
function frame(t){
  const dt=last===null?0:Math.min((t-last)/1000,CFG.MAX_DT);last=t;
  G.clock+=dt;
  if(G.mode!=='paused'&&G.mode!=='over'){
    acc+=dt;while(acc>=CFG.STEP){update(CFG.STEP);acc-=CFG.STEP}
  }
  render();
  requestAnimationFrame(frame);
}
// Don't let the game run (or play sound) while the tab is hidden.
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){
    if(G.mode==='play'||G.mode==='count')pauseGame();
    if(Sfx.ctx&&Sfx.ctx.state==='running')Sfx.ctx.suspend();
    last=null;
  }else last=null;
});
addEventListener('blur',()=>{if(G.mode==='play'||G.mode==='count')pauseGame()});

/* ==================== 13. UI SCREENS ==================== */
function refreshMenu(){
  $('nameInput').value=G.name;
  ScoreService.playerStats(G.name||'').then(s=>{
    $('menuBest').textContent=s&&s.best?'Your best: '+s.best.score:'No runs yet. Your first one is waiting.';
  });
}
function validName(){
  const n=cleanName($('nameInput').value);
  $('nameField').classList.toggle('bad',!n);
  if(!n){$('nameInput').focus();return''}
  G.name=n;Storage.set(KEY.name,n);return n;
}
$('nameInput').addEventListener('input',()=>$('nameField').classList.remove('bad'));
$('nameInput').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$('playBtn').click()}});
$('playBtn').onclick=()=>{Sfx.init();Sfx.click();if(validName())startGame()};
$('lookBtn').onclick=()=>{Sfx.click();showScreen('looks')};
$('looksDone').onclick=()=>{Sfx.click();showScreen('menu')};
$('soundBtn').onclick=()=>Sfx.set(!Sfx.on);
$('pauseSoundBtn').onclick=()=>Sfx.set(!Sfx.on);
$('pauseBtn').onclick=()=>{Sfx.click();pauseGame()};
$('resumeBtn').onclick=()=>{Sfx.click();resumeGame()};
$('restartBtn').onclick=()=>{Sfx.click();startGame()};
$('pauseMenuBtn').onclick=()=>{Sfx.click();goMenu()};
const canAgain=()=>performance.now()-G.overAt>450;       // ignore the tap that ended the run
$('againBtn').onclick=()=>{if(canAgain()){Sfx.click();startGame()}};
$('overMenuBtn').onclick=()=>{if(canAgain()){Sfx.click();goMenu()}};
$('overBoardBtn').onclick=()=>{if(canAgain()){Sfx.click();openBoard('over')}};
$('boardBtn').onclick=()=>{Sfx.click();openBoard('menu')};

/* leaderboard */
let boardFrom='menu',boardTab='top';
function openBoard(from){boardFrom=from;showScreen('board');renderBoard()}
$('boardBack').onclick=()=>{Sfx.click();if(boardFrom==='over'){showScreen('over')}else{refreshMenu();showScreen('menu')}};
$('changeName').onclick=()=>{Sfx.click();goMenu();$('nameInput').focus();$('nameInput').select()};
$('tabTop').onclick=()=>{boardTab='top';renderBoard()};
$('tabRuns').onclick=()=>{boardTab='runs';renderBoard()};
const fmtDate=iso=>{try{return new Date(iso).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'2-digit'})}catch(e){return''}};
function cell(tr,text,html){const td=document.createElement('td');if(html)td.appendChild(html);else td.textContent=text;tr.appendChild(td);return td}
async function renderBoard(){
  $('tabTop').setAttribute('aria-selected',boardTab==='top');$('tabRuns').setAttribute('aria-selected',boardTab==='runs');
  const [top,mine,hist]=await Promise.all([ScoreService.top(10),ScoreService.playerStats(G.name||''),ScoreService.history(10)]);
  $('sMine').textContent=mine&&mine.best?mine.best.score:'-';$('sMineName').textContent=mine?G.name+' \u00b7 '+mine.games+' runs \u00b7 '+Math.round(mine.totalDistance)+' m total':G.name||'Enter a name to start';
  $('sTop').textContent=top[0]?top[0].score:'-';$('sTopName').textContent=top[0]?top[0].name:'';
  const body=$('boardBody');body.textContent='';
  const rows=boardTab==='top'?top:hist;
  if(!rows.length){const p=document.createElement('p');p.className='empty';p.textContent=boardTab==='top'?'No scores yet. Be the first on the board!':'No runs yet.';body.appendChild(p);return}
  const tb=document.createElement('table'),th=document.createElement('thead'),hr=document.createElement('tr');
  (boardTab==='top'?['Rank','Player','Score','Dist','Coins']:['#','Player','Score','Dist','Coins']).forEach(h=>{const c=document.createElement('th');c.textContent=h;hr.appendChild(c)});
  th.appendChild(hr);tb.appendChild(th);
  const tbody=document.createElement('tbody');
  rows.forEach((r,i)=>{
    const tr=document.createElement('tr');if(G.name&&r.name.toLowerCase()===G.name.toLowerCase())tr.className='me';
    const rank=document.createElement('span');rank.className='medal';rank.textContent=boardTab==='top'?(i<3?['\u2605','\u2726','\u2736'][i]+' ':'')+(i+1):(i+1);
    cell(tr,'',rank);
    const nm=document.createElement('span');nm.textContent=r.name;const sm=document.createElement('small');sm.textContent=fmtDate(r.date);nm.appendChild(sm);cell(tr,'',nm);
    cell(tr,String(r.score));cell(tr,r.distance+' m');cell(tr,String(r.coins));
    tbody.appendChild(tr);
  });
  tb.appendChild(tbody);body.appendChild(tb);
}

/* picture upload: crop box -> cutout.js (unchanged from the old game) */
const cc=$('cropCanvas'),cg=cc.getContext('2d');let photo=null,box=null,from=null;
$('uploadBtn').onclick=()=>{Sfx.click();$('file').click()};
$('file').onchange=e=>{
  const f=e.target.files[0];if(!f)return;
  const url=URL.createObjectURL(f),im=new Image();
  im.onload=()=>{
    photo=im;const k=Math.min(1,290/im.width,innerHeight*.5/im.height);
    cc.width=Math.round(im.width*k);cc.height=Math.round(im.height*k);box={x:0,y:0,w:cc.width,h:cc.height};
    showScreen('crop');paintCrop();URL.revokeObjectURL(url);
  };
  im.onerror=()=>{toast('That file is not a picture I can read');URL.revokeObjectURL(url)};
  im.src=url;e.target.value='';
};
function paintCrop(){
  cg.drawImage(photo,0,0,cc.width,cc.height);
  cg.strokeStyle='#e0567f';cg.lineWidth=3;cg.setLineDash([8,5]);cg.strokeRect(box.x,box.y,box.w,box.h);
}
const cropAt=e=>{const r=cc.getBoundingClientRect();return{x:clamp((e.clientX-r.left)*cc.width/r.width,0,cc.width),y:clamp((e.clientY-r.top)*cc.height/r.height,0,cc.height)}};
cc.onpointerdown=e=>{from=cropAt(e);cc.setPointerCapture(e.pointerId)};
cc.onpointermove=e=>{if(!from)return;const p=cropAt(e);box={x:Math.min(from.x,p.x),y:Math.min(from.y,p.y),w:Math.abs(p.x-from.x),h:Math.abs(p.y-from.y)};paintCrop()};
cc.onpointerup=cc.onpointercancel=()=>{from=null;if(box.w<20||box.h<20){box={x:0,y:0,w:cc.width,h:cc.height};paintCrop()}};
$('cropUse').onclick=()=>{
  Sfx.click();
  const k=photo.width/cc.width,out=cutout(photo,{x:box.x*k,y:box.y*k,w:box.w*k,h:box.h*k});
  if(out){setLook('custom',out,'Your own picture',true);buildPicker()}
  else toast('I could not find her in that crop. Try a tighter box.');
  showScreen('looks');
};
$('cropCancel').onclick=()=>{Sfx.click();showScreen('looks')};

/* ==================== boot ==================== */
function boot(){
  resize();bakeSprites();
  G.name=cleanName(Storage.get(KEY.name,''));
  buildPicker();
  const saved=Storage.get(KEY.look,'maroon'),custom=Storage.get(KEY.custom,null);
  if(saved==='custom'&&custom)setLook('custom',custom,'Your own picture');
  else{const l=LOOKS.find(x=>x[0]===saved)||LOOKS[0];setLook(l[0],imgPath(l[0]),l[1])}
  resetWorld();G.speed=0;refreshMenu();showScreen('menu');
  requestAnimationFrame(frame);
}
boot();

/* small surface for testing from the console */
window.DoodleRun={G,P,CFG,things,update,startGame,newRun,jump,startSlide,changeLane,pauseGame,resumeGame,goMenu,ScoreService,score,
  hitObstacle,overGap,spawnPattern,setMode:m=>{G.mode=m}};
})();
