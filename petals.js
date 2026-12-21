/* Petals — falling blossom + heart layer shared by every page.
   - Depth layers (near petals are bigger, faster, blurrier-looking)
   - Reacts to scroll speed like a gust of wind
   - Tap anywhere for a burst of hearts, sparkles & petals
   - Pauses when the tab is hidden, scales count to the screen
   - Public API: Petals.burst(x, y, count)  (no-op if motion is reduced)
*/
(function(){
  const noop={burst(){}};
  window.Petals=noop;
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;

  const c=document.createElement('canvas');
  c.id='petals';c.setAttribute('aria-hidden','true');
  document.body.appendChild(c);
  const x=c.getContext('2d');
  let W=0,H=0,d=1;
  function size(){
    d=Math.min(devicePixelRatio||1,2);W=innerWidth;H=innerHeight;
    c.width=Math.round(W*d);c.height=Math.round(H*d);
  }
  size();addEventListener('resize',size,{passive:true});

  const rnd=(a,b)=>a+Math.random()*(b-a);
  const COLORS=['#ff9fbc','#ffc2d4','#f27aa0','#ffdbe6','#ffb3c8'];
  const count=Math.round(Math.min(46,Math.max(20,W/11)));

  const make=(top)=>{
    const z=Math.random();                       // 0 far … 1 near
    return{x:rnd(0,W),y:top?rnd(-60,-10):rnd(0,H),z,
      s:4+z*8,v:14+z*40,a:rnd(0,7),spin:rnd(-1.2,1.2),
      heart:Math.random()<.16,c:COLORS[Math.random()*COLORS.length|0],al:.45+z*.45};
  };
  const P=Array.from({length:count},()=>make(false));
  const burst=[];

  /* wind from scroll velocity */
  let lastY=scrollY,wind=0;
  addEventListener('scroll',()=>{const dy=scrollY-lastY;lastY=scrollY;wind=Math.max(-160,Math.min(160,wind+dy*1.4))},{passive:true});

  function heart(s){
    x.beginPath();x.moveTo(0,s*.9);
    x.bezierCurveTo(-s*1.6,-s*.2,-s*.6,-s*1.3,0,-s*.4);
    x.bezierCurveTo(s*.6,-s*1.3,s*1.6,-s*.2,0,s*.9);x.fill();
  }
  function sparkle(s){
    x.beginPath();x.moveTo(0,-s);x.quadraticCurveTo(0,0,s,0);x.quadraticCurveTo(0,0,0,s);
    x.quadraticCurveTo(0,0,-s,0);x.quadraticCurveTo(0,0,0,-s);x.fill();
  }

  window.Petals={burst(px,py,n){
    n=n||9;
    for(let i=0;i<n;i++){
      const k=Math.random(),ang=rnd(-Math.PI*.95,-Math.PI*.05),sp=rnd(70,190);
      burst.push({x:px,y:py,vx:Math.cos(ang)*sp,vy:Math.sin(ang)*sp,life:1,s:rnd(5,10),
        kind:k<.55?0:k<.8?1:2,rot:rnd(-2,2),a:rnd(0,6),c:k<.55?'#e0567f':k<.8?'#ffd7e4':'#ffe08a'});
    }
    if(burst.length>140)burst.splice(0,burst.length-140);
  }};

  addEventListener('click',e=>{
    if(e.target.closest&&e.target.closest('[data-no-burst]'))return;
    window.Petals.burst(e.clientX,e.clientY,8);
  },{passive:true});

  let last=0,run=true;
  document.addEventListener('visibilitychange',()=>{run=!document.hidden;if(run){last=performance.now();requestAnimationFrame(frame)}});

  function frame(t){
    if(!run)return;
    const dt=Math.min((t-last)/1000,.05);last=t;
    wind*=Math.pow(.04,dt);                      // ease the gust away
    x.setTransform(d,0,0,d,0,0);x.clearRect(0,0,W,H);

    for(let i=0;i<P.length;i++){
      const p=P[i];
      p.y+=(p.v+Math.abs(wind)*.15*p.z)*dt;
      p.a+=p.spin*dt;
      p.x+=(Math.sin(p.a)*14+wind*.35*p.z)*dt;
      if(p.y>H+20||p.x<-30||p.x>W+30){P[i]=make(true);continue}
      x.save();x.translate(p.x,p.y);x.rotate(Math.sin(p.a));
      x.fillStyle=p.c;x.globalAlpha=p.al;
      if(p.heart)heart(p.s*.8);
      else{
        x.scale(1,.55+.4*Math.abs(Math.cos(p.a)));
        x.beginPath();x.moveTo(0,-p.s);x.quadraticCurveTo(p.s,-p.s*.3,0,p.s);
        x.quadraticCurveTo(-p.s,-p.s*.3,0,-p.s);x.fill();
      }
      x.restore();
    }
    for(let i=burst.length-1;i>=0;i--){
      const b=burst[i];b.life-=dt*.85;
      if(b.life<=0){burst.splice(i,1);continue}
      b.x+=b.vx*dt;b.y+=b.vy*dt;b.vy+=150*dt;b.vx*=.992;b.a+=b.rot*dt;
      x.save();x.translate(b.x,b.y);x.rotate(b.kind===0?Math.sin(b.a)*.4:b.a);
      x.globalAlpha=Math.min(1,b.life*1.4);x.fillStyle=b.c;
      const s=b.s*(b.kind===2?.9+.3*Math.sin(b.a*6):1);
      if(b.kind===0)heart(s);else if(b.kind===1){x.scale(1,.7);x.beginPath();x.moveTo(0,-s);x.quadraticCurveTo(s,-s*.3,0,s);x.quadraticCurveTo(-s,-s*.3,0,-s);x.fill()}
      else sparkle(s);
      x.restore();
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(t=>{last=t;frame(t)});
})();
