/* Falling petals + hearts + sparkles. Exposes window.Petals.burst(x,y,n) and .shower(n). */
(function(){
  const api={burst(){},shower(){}};window.Petals=api;
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;

  const c=document.createElement('canvas');c.id='petals';c.setAttribute('aria-hidden','true');document.body.appendChild(c);
  const x=c.getContext('2d');
  let W=0,H=0,d=1;
  function size(){
    const w=innerWidth,h=innerHeight;
    if(W&&w===W&&Math.abs(h-H)<140)return;          // ignore mobile URL-bar jitter
    d=Math.min(devicePixelRatio||1,2);W=w;H=h;c.width=W*d;c.height=H*d;
  }
  size();
  let rt;addEventListener('resize',()=>{clearTimeout(rt);rt=setTimeout(size,120)});

  const rnd=(a,b)=>a+Math.random()*(b-a);
  const PET=['#ff9fbc','#ffc2d4','#f27aa0','#ffdbe6','#ffb3c8'];
  const low=(navigator.hardwareConcurrency||8)<=4;
  const N=Math.round((innerWidth<600?22:36)*(low?.7:1));

  function make(top){
    const z=rnd(.45,1),r=Math.random();
    return {x:rnd(0,W),y:top?-20:rnd(0,H),z,s:rnd(5,10)*z+1,v:rnd(20,44)*z,a:rnd(0,7),spin:rnd(-1.2,1.2),
      kind:r<.7?'petal':r<.88?'heart':'spark',c:PET[Math.random()*PET.length|0],tw:rnd(0,6)};
  }
  const P=Array.from({length:N},()=>make(false));
  const B=[];                                        // burst / shower particles
  let wind=0,lastY=scrollY;
  addEventListener('scroll',()=>{const dy=scrollY-lastY;lastY=scrollY;wind=Math.max(-260,Math.min(260,wind-dy*5))},{passive:true});

  function heart(s){x.beginPath();x.moveTo(0,s*.9);x.bezierCurveTo(-s*1.6,-s*.2,-s*.6,-s*1.3,0,-s*.4);x.bezierCurveTo(s*.6,-s*1.3,s*1.6,-s*.2,0,s*.9);x.fill()}
  function petal(s){x.beginPath();x.moveTo(0,-s);x.quadraticCurveTo(s,-s*.3,0,s);x.quadraticCurveTo(-s,-s*.3,0,-s);x.fill()}
  function spark(s){x.beginPath();x.moveTo(0,-s);x.quadraticCurveTo(s*.12,-s*.12,s,0);x.quadraticCurveTo(s*.12,s*.12,0,s);x.quadraticCurveTo(-s*.12,s*.12,-s,0);x.quadraticCurveTo(-s*.12,-s*.12,0,-s);x.fill()}
  function shape(k,s){k==='heart'?heart(s):k==='spark'?spark(s):petal(s)}

  api.burst=function(px,py,n){
    n=n||8;
    for(let i=0;i<n;i++){
      const r=Math.random(),k=r<.55?'heart':r<.8?'petal':'spark';
      B.push({x:px,y:py,vx:rnd(-90,90),vy:rnd(-190,-40),g:140,life:1,decay:rnd(.7,1.1),s:rnd(4,9),kind:k,
        c:k==='spark'?'#fff2c2':k==='heart'?(Math.random()<.5?'#e0567f':'#ff7aa2'):PET[Math.random()*PET.length|0],a:rnd(0,6),spin:rnd(-5,5)});
    }
  };
  api.shower=function(n){
    n=n||30;
    for(let i=0;i<n;i++)B.push({x:rnd(W*.35,W*1.05),y:rnd(-60,-10),vx:rnd(-50,-10),vy:rnd(40,110),g:6,life:1.4,decay:rnd(.18,.3),s:rnd(5,10),kind:'petal',c:PET[Math.random()*PET.length|0],a:rnd(0,6),spin:rnd(-3,3),delay:rnd(0,.9)});
  };

  addEventListener('pointerdown',e=>api.burst(e.clientX,e.clientY,7),{passive:true});
  let trail=0;
  addEventListener('pointermove',e=>{
    if(e.pointerType!=='mouse')return;
    const t=performance.now();if(t-trail<45)return;trail=t;
    B.push({x:e.clientX+rnd(-4,4),y:e.clientY+rnd(-4,4),vx:rnd(-14,14),vy:rnd(-22,-6),g:30,life:.8,decay:1.6,s:rnd(2.5,5),kind:'spark',c:'#fff0c4',a:0,spin:rnd(-3,3)});
  },{passive:true});

  let last=0,running=false;
  function frame(t){
    if(document.hidden){running=false;return}
    const dt=Math.min((t-last)/1000||.016,.05);last=t;
    x.setTransform(d,0,0,d,0,0);x.clearRect(0,0,W,H);
    wind*=Math.pow(.05,dt);                          // ease wind back to calm

    for(let i=0;i<P.length;i++){
      const p=P[i];
      p.y+=p.v*dt;p.a+=p.spin*dt;p.tw+=dt;
      p.x+=(Math.sin(p.a)*14*p.z+wind*.25*p.z)*dt*(p.kind==='spark'?.5:1);
      if(p.y>H+20||p.x<-40||p.x>W+40){P[i]=make(true);if(Math.abs(wind)>40)P[i].x=wind>0?-20:W+20;continue}
      x.save();x.translate(p.x,p.y);x.fillStyle=p.c;
      if(p.kind==='spark'){x.globalAlpha=.25+.6*Math.abs(Math.sin(p.tw*2));x.fillStyle='#fff';x.rotate(p.a*.3);spark(p.s*1.1)}
      else{x.globalAlpha=.5+.4*p.z;x.rotate(Math.sin(p.a));
        if(p.kind==='heart')heart(p.s*.8);else{x.scale(1,.55+.4*Math.abs(Math.cos(p.a)));petal(p.s)}}
      x.restore();
    }
    for(let i=B.length-1;i>=0;i--){
      const b=B[i];
      if(b.delay>0){b.delay-=dt;continue}
      b.life-=dt*b.decay;if(b.life<=0||b.y>H+30){B.splice(i,1);continue}
      b.x+=b.vx*dt;b.y+=b.vy*dt;b.vy+=b.g*dt;b.a+=b.spin*dt;
      x.save();x.translate(b.x,b.y);x.globalAlpha=Math.min(1,b.life);x.fillStyle=b.c;
      if(b.kind==='petal'){x.rotate(b.a);x.scale(1,.55+.4*Math.abs(Math.cos(b.a)))}else if(b.kind==='spark')x.rotate(b.a*.4);
      shape(b.kind,b.s*(b.kind==='heart'?1:.9));x.restore();
    }
    requestAnimationFrame(frame);
  }
  function start(){if(running)return;running=true;last=performance.now();requestAnimationFrame(frame)}
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)start()});
  start();
})();
