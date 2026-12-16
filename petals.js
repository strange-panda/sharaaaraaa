(function(){
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const c=document.createElement('canvas');c.id='petals';document.body.appendChild(c);
  const x=c.getContext('2d');let W,H,d;
  function size(){d=Math.min(devicePixelRatio||1,2);W=innerWidth;H=innerHeight;c.width=W*d;c.height=H*d}
  size();addEventListener('resize',size);
  const rnd=(a,b)=>a+Math.random()*(b-a);
  const make=(top)=>({x:rnd(0,W),y:top?rnd(-H,0):rnd(0,H),s:rnd(5,11),v:rnd(18,45),a:rnd(0,7),spin:rnd(-1.2,1.2),heart:Math.random()<.22,c:['#ff9fbc','#ffc2d4','#f27aa0','#ffdbe6'][Math.random()*4|0]});
  const P=Array.from({length:34},()=>make(false));const burst=[];
  addEventListener('pointerdown',e=>{for(let i=0;i<7;i++)burst.push({x:e.clientX,y:e.clientY,vx:rnd(-60,60),vy:rnd(-130,-30),life:1,s:rnd(5,10)})});
  function heart(s){x.beginPath();x.moveTo(0,s*.9);x.bezierCurveTo(-s*1.6,-s*.2,-s*.6,-s*1.3,0,-s*.4);x.bezierCurveTo(s*.6,-s*1.3,s*1.6,-s*.2,0,s*.9);x.fill()}
  let last=0;
  requestAnimationFrame(function f(t){
    const dt=Math.min((t-last)/1000,.05);last=t;
    x.setTransform(d,0,0,d,0,0);x.clearRect(0,0,W,H);
    P.forEach((p,i)=>{p.y+=p.v*dt;p.a+=p.spin*dt;p.x+=Math.sin(p.a)*14*dt;
      if(p.y>H+20){P[i]=make(true);P[i].y=-20}
      x.save();x.translate(p.x,p.y);x.rotate(Math.sin(p.a));x.fillStyle=p.c;x.globalAlpha=.85;
      if(p.heart)heart(p.s*.8);else{x.scale(1,.55+.4*Math.abs(Math.cos(p.a)));x.beginPath();x.moveTo(0,-p.s);x.quadraticCurveTo(p.s,-p.s*.3,0,p.s);x.quadraticCurveTo(-p.s,-p.s*.3,0,-p.s);x.fill()}
      x.restore()});
    for(let i=burst.length-1;i>=0;i--){const b=burst[i];b.life-=dt*.9;if(b.life<=0){burst.splice(i,1);continue}
      b.x+=b.vx*dt;b.y+=b.vy*dt;b.vy+=60*dt;x.save();x.translate(b.x,b.y);x.globalAlpha=b.life;x.fillStyle='#e0567f';heart(b.s);x.restore()}
    requestAnimationFrame(f)});
})();
