(function(){
'use strict';
const $=id=>document.getElementById(id);
const cv=$('game'),ctx=cv.getContext('2d');
const store={get(k){try{return localStorage.getItem(k)}catch(e){return null}},set(k,v){try{localStorage.setItem(k,v)}catch(e){}}};

const W=400, GRAVITY=2200, JUMP=800, STEP=1/120, PX=44;
let H=700, GY=520, scale=1;
let mode='start', player, obstacles, items, sparks, speed, dist, bonus, gap, clock=0, scroll=0, overAt=0;
let best=+store.get('doodleBest')||0;

function resize(){
  const r=cv.getBoundingClientRect(),d=Math.min(devicePixelRatio||1,2);
  cv.width=r.width*d;cv.height=r.height*d;
  H=W*r.height/r.width;
  // wide or short screens: keep enough sky to jump in
  scale=cv.width/W;
  if(H<520){H=520;scale=cv.height/H}
  const oldGY=GY;GY=H*.74;
  if(obstacles){obstacles.forEach(o=>o.y+=GY-oldGY);items.forEach(o=>o.y+=GY-oldGY)}
}
addEventListener('resize',resize);
const viewW=()=>cv.width/scale;

// ---------- her ----------
let sprite=null;
const size={w:70,h:122};
const LOOKS=['maroon','blush','wink','saree','kurta','purple','wave'];
const path=n=>'../img/'+n+'.png';
function setSprite(src,save){
  const im=new Image();
  im.onload=()=>{
    sprite=im;
    let h=122,w=h*im.width/im.height;
    if(w>96){w=96;h=w*im.height/im.width}
    size.w=w;size.h=h;
    $('hero').src=src;
    for(const b of $('picker').children)b.setAttribute('aria-pressed',path(b.dataset.look)===src);
    if(save)store.set('doodleGirl',src);
  };
  im.src=src;
}
function hitbox(){
  return {x:PX+size.w*.17,y:GY-player.alt-size.h*.86,w:size.w*.66,h:size.h*.82};
}

// ---------- sound (off until asked) ----------
let audio=null,soundOn=false;
function tone(f,t,delay,type){
  if(!soundOn||!audio)return;
  const o=audio.createOscillator(),g=audio.createGain(),s=audio.currentTime+(delay||0);
  o.type=type||'sine';o.frequency.setValueAtTime(f,s);
  g.gain.setValueAtTime(.09,s);g.gain.exponentialRampToValueAtTime(.001,s+t);
  o.connect(g).connect(audio.destination);o.start(s);o.stop(s+t);
}
$('sound').onclick=e=>{
  soundOn=!soundOn;
  if(soundOn){audio=audio||new (window.AudioContext||window.webkitAudioContext)();audio.resume();tone(660,.12)}
  e.currentTarget.textContent=soundOn?'Sound on':'Sound off';
  e.currentTarget.setAttribute('aria-pressed',soundOn);
};

// ---------- world ----------
const TYPES={mushroom:[46,46],books:[52,44],pencils:[36,58],pot:[42,54],bush:[60,36],gift:[44,44],cupcake:[40,48]};
const NAMES=Object.keys(TYPES);
function reset(){
  player={alt:0,vy:0,air:false,land:0};
  obstacles=[];items=[];sparks=[];speed=200;dist=0;bonus=0;gap=260;
}
const score=()=>Math.floor(dist/12)+bonus;
function start(){
  reset();mode='play';
  $('start').hidden=$('over').hidden=true;
  if(document.activeElement)document.activeElement.blur();
  hud();
}
function jump(){
  if(mode!=='play'||player.air)return false;
  player.air=true;player.vy=JUMP;tone(420,.14,0,'triangle');tone(620,.12,.06,'triangle');
  return true;
}
function end(){
  mode='over';overAt=performance.now();
  const s=score();if(s>best){best=s;store.set('doodleBest',best)}
  $('final').textContent=s;$('best').textContent=best;$('over').hidden=false;hud();
  tone(330,.2,0,'triangle');tone(247,.3,.18,'triangle');tone(196,.4,.4,'triangle');
}
function hud(){$('hud').innerHTML='&#9733; '+score()+' &nbsp; Best '+Math.max(best,score())}

function spawn(){
  const type=NAMES[Math.random()*NAMES.length|0],[w,h]=TYPES[type];
  const x=viewW()+20;                       // always starts off screen
  obstacles.push({type,x,y:GY-h,w,h});
  // at least a full jump plus reaction time before the next one
  const airtime=2*JUMP/GRAVITY;
  gap=speed*(airtime+.38)+w+Math.random()*190;
  if(Math.random()<.75){
    const r=Math.random(),kind=r<.35?'star':r<.7?'heart':'flower';
    const over=Math.random()<.5;
    items.push({kind,x:over?x+w/2:x+w+gap*.5,y:over?GY-h-80:GY-(Math.random()<.5?40:120),r:14});
  }
}
const overlap=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
const obstacleBox=o=>({x:o.x+o.w*.14,y:o.y+o.h*.14,w:o.w*.72,h:o.h*.86});

function update(dt){
  if(mode!=='play')return;
  speed=Math.min(390,speed+4.5*dt);
  const move=speed*dt;dist+=move;scroll+=move;
  if(player.air){
    player.vy-=GRAVITY*dt;player.alt+=player.vy*dt;
    if(player.alt<=0){player.alt=0;player.vy=0;player.air=false;player.land=.18}
  }else if(player.land>0)player.land-=dt;

  gap-=move;if(gap<=0)spawn();
  const me=hitbox();
  for(const o of obstacles){o.x-=move;if(overlap(me,obstacleBox(o))){end();return}}
  for(let i=items.length-1;i>=0;i--){
    const it=items[i];it.x-=move;
    if(overlap(me,{x:it.x-it.r,y:it.y-it.r,w:it.r*2,h:it.r*2})){
      bonus+=it.kind==='star'?50:it.kind==='heart'?20:10;
      for(let k=0;k<10;k++)sparks.push({x:it.x,y:it.y,a:k/10*6.283,t:0});
      tone(880,.1);tone(1320,.14,.07);items.splice(i,1);
    }else if(it.x<-30)items.splice(i,1);
  }
  obstacles=obstacles.filter(o=>o.x+o.w>-10);
}

// ---------- drawing ----------
const INK='#5b2350';
function shape(fill,path){ctx.beginPath();path();ctx.fillStyle=fill;ctx.fill();ctx.strokeStyle=INK;ctx.lineWidth=2.2;ctx.lineJoin='round';ctx.stroke()}
const circle=(x,y,r,f)=>{ctx.beginPath();ctx.arc(x,y,r,0,6.283);ctx.fillStyle=f;ctx.fill()};
const rr=(x,y,w,h,r)=>()=>{ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath()};
function flower(x,y,r,c){for(let i=0;i<5;i++)circle(x+Math.cos(i*1.256)*r,y+Math.sin(i*1.256)*r,r*.75,c);circle(x,y,r*.6,'#ffd66b')}
function heartPath(x,y,s){ctx.moveTo(x,y+s*.8);ctx.bezierCurveTo(x-s*1.5,y-s*.2,x-s*.6,y-s*1.2,x,y-s*.4);ctx.bezierCurveTo(x+s*.6,y-s*1.2,x+s*1.5,y-s*.2,x,y+s*.8)}

const DRAW={
  mushroom(w,h){shape('#fff1de',rr(w*.3,h*.45,w*.4,h*.55,7));
    shape('#f2708f',()=>{ctx.moveTo(0,h*.55);ctx.bezierCurveTo(0,-h*.18,w,-h*.18,w,h*.55);ctx.closePath()});
    circle(w*.3,h*.27,4,'#fff');circle(w*.62,h*.18,5,'#fff');circle(w*.78,h*.4,3,'#fff')},
  books(w,h){const t=h/3;[['#9ed9c3',0,w],['#c9b3f5',4,w-8],['#f59ab5',1,w-5]].forEach(([c,x,bw],i)=>{
    const y=h-t*(i+1);shape(c,rr(x,y,bw,t,3));ctx.fillStyle='#fff8f3';ctx.fillRect(x+7,y+4,4,t-8)})},
  pencils(w,h){[['#ffd66b',2,8],['#f59ab5',13,0],['#8fc9ef',24,11]].forEach(([c,x,y])=>{
    shape('#ffe4c4',()=>{ctx.moveTo(x,y+12);ctx.lineTo(x+5,y);ctx.lineTo(x+10,y+12)});shape(c,rr(x,y+12,10,h*.6-y,1))});
    shape('#c9b3f5',rr(0,h*.58,w,h*.42,6));circle(w/2,h*.8,4,'#fff')},
  pot(w,h){ctx.strokeStyle='#5fa87c';ctx.lineWidth=3;ctx.beginPath();
    [[.22,.2],[.5,.08],[.78,.22]].forEach(([a,b])=>{ctx.moveTo(w/2,h*.65);ctx.lineTo(w*a,h*b+4)});ctx.stroke();
    flower(w*.22,h*.22,5,'#ff9fbc');flower(w*.5,h*.12,6,'#c9a7f5');flower(w*.78,h*.24,5,'#fff');
    shape('#e8916f',()=>{ctx.moveTo(w*.1,h*.58);ctx.lineTo(w*.9,h*.58);ctx.lineTo(w*.76,h);ctx.lineTo(w*.24,h);ctx.closePath()});
    shape('#f4a886',rr(w*.04,h*.52,w*.92,h*.14,3))},
  bush(w,h){shape('#8fd1a8',()=>{ctx.moveTo(2,h);ctx.bezierCurveTo(-4,h*.4,w*.15,h*.2,w*.28,h*.34);ctx.bezierCurveTo(w*.34,-h*.12,w*.68,-h*.12,w*.72,h*.34);ctx.bezierCurveTo(w*.9,h*.18,w+5,h*.45,w-2,h);ctx.closePath()});
    flower(w*.24,h*.64,4,'#ff9fbc');flower(w*.52,h*.36,4,'#fff');flower(w*.76,h*.68,4,'#ffc2d4')},
  gift(w,h){shape('#8fc9ef',rr(2,h*.3,w-4,h*.7,4));shape('#b6def7',rr(0,h*.22,w,h*.2,3));
    shape('#f2708f',rr(w*.42,h*.22,w*.16,h*.78,1));
    shape('#f59ab5',()=>{ctx.moveTo(w/2,h*.22);ctx.bezierCurveTo(w*.05,h*.12,w*.2,-h*.12,w/2,h*.22);ctx.bezierCurveTo(w*.8,-h*.12,w*.95,h*.12,w/2,h*.22)})},
  cupcake(w,h){shape('#c9b3f5',()=>{ctx.moveTo(w*.08,h*.55);ctx.lineTo(w*.92,h*.55);ctx.lineTo(w*.78,h);ctx.lineTo(w*.22,h);ctx.closePath()});
    shape('#ffc2d4',()=>{ctx.moveTo(0,h*.6);ctx.bezierCurveTo(0,h*.3,w*.2,h*.3,w*.22,h*.36);ctx.bezierCurveTo(w*.2,h*.02,w*.8,h*.02,w*.78,h*.36);ctx.bezierCurveTo(w*.8,h*.3,w,h*.3,w,h*.6);ctx.closePath()});
    shape('#e8476f',()=>ctx.arc(w/2,h*.13,6,0,6.283))}
};

function background(){
  const vw=viewW();
  const sky=ctx.createLinearGradient(0,0,0,GY);sky.addColorStop(0,'#c5e4fb');sky.addColorStop(1,'#ffe0ec');
  ctx.fillStyle=sky;ctx.fillRect(0,0,vw,H);
  const drift=scroll*.08+clock*6;
  for(let i=0;i<4;i++){
    const x=((i*170-drift)%680+680)%680-90,y=90+(i*67)%140;
    circle(x,y,22,'#fff');circle(x+26,y-12,28,'#fff');circle(x+56,y,20,'#fff');ctx.fillStyle='#fff';ctx.fillRect(x,y,56,22);
  }
  [[.18,90,'#e2d4fb',320],[.4,52,'#bfe8d2',250]].forEach(([p,amp,c,len])=>{
    ctx.fillStyle=c;ctx.beginPath();ctx.moveTo(0,H);
    for(let x=0;x<=vw+8;x+=8)ctx.lineTo(x,GY-amp*(.6+.4*Math.sin((x+scroll*p)/len*6.283)));
    ctx.lineTo(vw+8,H);ctx.fill();
  });
  ctx.fillStyle='#a5dcb5';ctx.fillRect(0,GY,vw,16);
  ctx.fillStyle='#fbe3c8';ctx.fillRect(0,GY+16,vw,H-GY-16);
  ctx.fillStyle='#e9c4a3';
  for(let i=0;i<14;i++){const x=((i*47-scroll)%658+658)%658-20;ctx.beginPath();ctx.ellipse(x,GY+34+(i*29)%90,6,3,0,0,6.283);ctx.fill()}
  for(let i=0;i<9;i++){const x=((i*83-scroll)%747+747)%747-20;flower(x,GY+7,3.4,i%2?'#fff':'#ff9fbc')}
}

function drawItem(it){
  const y=it.y+Math.sin(clock*4+it.x*.03)*3;
  if(it.kind==='star')shape('#ffd24d',()=>{for(let i=0;i<10;i++){const a=i*.6283-1.5708,r=i%2?7:15;ctx.lineTo(it.x+Math.cos(a)*r,y+Math.sin(a)*r)}ctx.closePath()});
  else if(it.kind==='heart')shape('#ff7da3',()=>heartPath(it.x,y,12));
  else{flower(it.x,y,7,'#c9a7f5')}
}

function drawPlayer(){
  const running=mode==='play'&&!player.air;
  const t=clock*13;
  const bob=running?Math.abs(Math.sin(t))*5:0;
  let tilt=running?Math.sin(t)*.045:player.air?-.06:0;
  let sx=1,sy=1;
  if(player.land>0){const k=Math.sin(player.land/.18*Math.PI);sx=1+.06*k;sy=1-.07*k}
  ctx.fillStyle='rgba(91,35,80,.16)';ctx.beginPath();
  ctx.ellipse(PX+size.w/2,GY+3,size.w*.34*(1-Math.min(player.alt/260,.6)),5,0,0,6.283);ctx.fill();
  ctx.save();ctx.translate(PX+size.w/2,GY-player.alt-bob);ctx.rotate(tilt);ctx.scale(sx,sy);
  if(sprite)ctx.drawImage(sprite,-size.w/2,-size.h,size.w,size.h);
  ctx.restore();
}

function draw(){
  ctx.setTransform(scale,0,0,scale,0,0);
  background();
  obstacles.forEach(o=>{ctx.save();ctx.translate(o.x,o.y);DRAW[o.type](o.w,o.h);ctx.restore()});
  items.forEach(drawItem);
  drawPlayer();
  sparks.forEach(s=>circle(s.x+Math.cos(s.a)*s.t*80,s.y+Math.sin(s.a)*s.t*80,4*(1-s.t*2),'#ffc93c'));
}

let last=null,acc=0;
function frame(t){
  const dt=last===null?0:Math.min((t-last)/1000,.05);last=t;
  clock+=dt;acc+=dt;
  while(acc>=STEP){update(STEP);acc-=STEP}
  for(let i=sparks.length-1;i>=0;i--){sparks[i].t+=dt;if(sparks[i].t>.45)sparks.splice(i,1)}
  if(mode==='play')hud();
  draw();requestAnimationFrame(frame);
}

// ---------- input ----------
$('stage').addEventListener('pointerdown',e=>{if(!e.target.closest('button,a,.screen,.bar')){e.preventDefault();jump()}});
addEventListener('keydown',e=>{
  if(e.code==='Space'||e.code==='ArrowUp'){
    if(mode==='play'){e.preventDefault();if(!e.repeat)jump()}
  }
});
const canStart=()=>mode!=='over'||performance.now()-overAt>400;
$('play').onclick=start;
$('again').onclick=()=>{if(canStart())start()};

// ---------- adding her picture ----------
const cc=$('cropCanvas'),cg=cc.getContext('2d');let photo,box,from;
$('pick').onclick=()=>$('file').click();
$('file').onchange=e=>{
  const f=e.target.files[0];if(!f)return;
  const url=URL.createObjectURL(f),im=new Image();
  im.onload=()=>{
    photo=im;const k=Math.min(1,280/im.width,(innerHeight*.5)/im.height);
    cc.width=im.width*k;cc.height=im.height*k;box={x:0,y:0,w:cc.width,h:cc.height};
    $('crop').hidden=false;paint();URL.revokeObjectURL(url);
  };
  im.src=url;e.target.value='';
};
function paint(){
  cg.drawImage(photo,0,0,cc.width,cc.height);
  cg.strokeStyle='#e0567f';cg.lineWidth=3;cg.setLineDash([8,5]);cg.strokeRect(box.x,box.y,box.w,box.h);
}
const at=e=>{const r=cc.getBoundingClientRect();return{x:Math.max(0,Math.min(cc.width,(e.clientX-r.left)*cc.width/r.width)),y:Math.max(0,Math.min(cc.height,(e.clientY-r.top)*cc.height/r.height))}};
cc.onpointerdown=e=>{from=at(e);cc.setPointerCapture(e.pointerId)};
cc.onpointermove=e=>{if(!from)return;const p=at(e);box={x:Math.min(from.x,p.x),y:Math.min(from.y,p.y),w:Math.abs(p.x-from.x),h:Math.abs(p.y-from.y)};paint()};
cc.onpointerup=cc.onpointercancel=()=>{from=null;if(box.w<20||box.h<20){box={x:0,y:0,w:cc.width,h:cc.height};paint()}};
$('use').onclick=()=>{
  const k=photo.width/cc.width;
  const out=cutout(photo,{x:box.x*k,y:box.y*k,w:box.w*k,h:box.h*k});
  if(out)setSprite(out,true);
  $('crop').hidden=true;
};
$('cancel').onclick=()=>{$('crop').hidden=true};

// ---------- boot ----------
reset();resize();hud();
for(const n of LOOKS){
  const b=document.createElement('button');b.type='button';b.dataset.look=n;b.setAttribute('aria-label',n+' look');
  b.innerHTML='<img alt="" src="'+path(n)+'">';b.onclick=()=>setSprite(path(n),true);$('picker').appendChild(b);
}
setSprite(store.get('doodleGirl')||path(LOOKS[0]));
requestAnimationFrame(frame);

window.DoodleRun={start,jump,update,setSprite,hitbox,obstacleBox,size,
  state:()=>({mode,player,obstacles,items,speed,score:score(),gap})};
})();
