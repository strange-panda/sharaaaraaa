/* Home page behaviour: menu, scroll progress, parallax, reveals, gallery lightbox, secret. */
(function(){
  'use strict';
  const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>Array.from(r.querySelectorAll(s));
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine=matchMedia('(hover:hover) and (pointer:fine)').matches;
  const pet=()=>window.Petals||{burst(){},shower(){}};
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

  /* ---------- menu ---------- */
  const burger=$('#burger'),menu=$('#menu');
  const setMenu=o=>{menu.classList.toggle('open',o);burger.setAttribute('aria-expanded',o)};
  burger.addEventListener('click',e=>{e.stopPropagation();setMenu(!menu.classList.contains('open'))});
  document.addEventListener('click',e=>{if(!menu.contains(e.target))setMenu(false)});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&menu.classList.contains('open')){setMenu(false);burger.focus()}});

  /* ---------- title: split into words ---------- */
  const title=$('#title');
  if(title){
    const txt=title.textContent.trim();
    title.setAttribute('aria-label',txt);
    title.innerHTML=txt.split(/\s+/).map((w,i)=>'<span class="w" aria-hidden="true"><span style="--i:'+i+'">'+w+'</span></span>').join(' ');
    const go=()=>requestAnimationFrame(()=>title.classList.add('in'));
    let fired=false;const once=()=>{if(!fired){fired=true;go()}};
    (document.fonts&&document.fonts.ready?document.fonts.ready:Promise.resolve()).then(once);
    setTimeout(once,1400);
  }

  /* ---------- scroll reveal ---------- */
  const rv=$$('.rv');
  if(reduce||!('IntersectionObserver' in window)){rv.forEach(el=>el.classList.add('in'))}
  else{
    const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}}),{threshold:.12,rootMargin:'0px 0px -6% 0px'});
    rv.forEach(el=>io.observe(el));
  }

  /* ---------- progress, header state, parallax ---------- */
  const bar=$('#progress'),top=$('.topbar'),scene=$('#scene'),svg=$('.scene');
  let ticking=false,sceneVisible=true,mx=0,my=0,tx=0,ty=0;
  function onScroll(){
    ticking=false;
    const max=document.documentElement.scrollHeight-innerHeight;
    bar.style.setProperty('--p',max>0?clamp(scrollY/max,0,1).toFixed(4):0);
    top.classList.toggle('is-scrolled',scrollY>30);
    if(scene&&sceneVisible&&!reduce)svg.style.setProperty('--sy',clamp(scrollY/scene.offsetHeight,0,1).toFixed(3));
  }
  addEventListener('scroll',()=>{if(!ticking){ticking=true;requestAnimationFrame(onScroll)}},{passive:true});
  addEventListener('resize',onScroll);onScroll();

  if(scene&&!reduce){
    if('IntersectionObserver' in window)new IntersectionObserver(es=>{sceneVisible=es[0].isIntersecting;if(sceneVisible)loop()}).observe(scene);
    if(fine){
      scene.addEventListener('pointermove',e=>{const r=scene.getBoundingClientRect();tx=((e.clientX-r.left)/r.width-.5)*2;ty=((e.clientY-r.top)/r.height-.5)*2});
      scene.addEventListener('pointerleave',()=>{tx=ty=0});
    }
    let looping=false;
    function loop(){
      if(looping)return;looping=true;
      (function f(){
        if(!sceneVisible){looping=false;return}
        mx+=(tx-mx)*.08;my+=(ty-my)*.08;
        svg.style.setProperty('--mx',mx.toFixed(3));svg.style.setProperty('--my',my.toFixed(3));
        requestAnimationFrame(f);
      })();
    }
    loop();
    // tap the scene: blossoms fall + hearts
    scene.addEventListener('click',e=>{pet().shower(26)});
  }else if(scene&&svg.pauseAnimations){svg.pauseAnimations()}

  /* ---------- gallery: tilt + lightbox ---------- */
  const cards=$$('.card');
  if(fine){
    cards.forEach(c=>{
      const inn=$('.card__in',c);
      c.addEventListener('pointermove',e=>{
        const r=c.getBoundingClientRect(),px=(e.clientX-r.left)/r.width-.5,py=(e.clientY-r.top)/r.height-.5;
        inn.style.setProperty('--ry',(px*12).toFixed(1)+'deg');inn.style.setProperty('--rx',(-py*10).toFixed(1)+'deg');
      });
      c.addEventListener('pointerleave',()=>{inn.style.setProperty('--ry','0deg');inn.style.setProperty('--rx','0deg')});
    });
  }
  // pause idle bobbing for off-screen cards
  if('IntersectionObserver' in window&&!reduce){
    const vis=new IntersectionObserver(es=>es.forEach(e=>{$('img',e.target).style.animationPlayState=e.isIntersecting?'running':'paused'}));
    cards.forEach(c=>vis.observe(c));
  }

  const lb=$('#lb'),fig=$('#lbFig'),img=$('#lbImg'),cap=$('#lbCap'),count=$('#lbCount');
  const data=cards.map(c=>({src:c.dataset.src,alt:c.dataset.alt,cap:c.dataset.cap}));
  let cur=0,opener=null;
  function show(dir){
    const it=data[cur];
    img.src=it.src;img.alt=it.alt;cap.textContent=it.cap;
    count.textContent=String(cur+1).padStart(2,'0')+'  /  '+String(data.length).padStart(2,'0');
    [1,-1].forEach(o=>{const n=data[(cur+o+data.length)%data.length];const im=new Image();im.src=n.src});
    if(!reduce&&dir&&fig.animate)fig.animate([{opacity:0,transform:'translateX('+dir*46+'px) rotate('+dir*3+'deg) scale(.96)'},{opacity:1,transform:'none'}],{duration:420,easing:'cubic-bezier(.22,1,.36,1)'});
  }
  function open(i,btn){
    cur=i;opener=btn;show(0);
    if(typeof lb.showModal==='function')lb.showModal();else lb.setAttribute('open','');
    document.documentElement.classList.add('lock');
    if(!reduce&&fig.animate)fig.animate([{opacity:0,transform:'translateY(30px) scale(.9)'},{opacity:1,transform:'none'}],{duration:500,easing:'cubic-bezier(.22,1,.36,1)'});
    const r=btn.getBoundingClientRect();pet().burst(r.left+r.width/2,r.top+r.height/2,6);
  }
  const go=d=>{cur=(cur+d+data.length)%data.length;show(d)};
  cards.forEach((c,i)=>c.addEventListener('click',()=>open(i,c)));
  $('#lbPrev').addEventListener('click',()=>go(-1));
  $('#lbNext').addEventListener('click',()=>go(1));
  $('#lbClose').addEventListener('click',()=>lb.close());
  lb.addEventListener('click',e=>{if(e.target===lb||e.target.classList.contains('lb__stage'))lb.close()});
  lb.addEventListener('close',()=>{document.documentElement.classList.remove('lock');if(opener)opener.focus({preventScroll:true})});
  lb.addEventListener('keydown',e=>{if(e.key==='ArrowRight')go(1);else if(e.key==='ArrowLeft')go(-1)});
  // swipe / drag
  let sx=0,sy=0,dx=0,drag=false,t0=0,axis='';
  fig.addEventListener('pointerdown',e=>{drag=true;sx=e.clientX;sy=e.clientY;dx=0;t0=performance.now();axis='';fig.classList.add('drag');fig.setPointerCapture(e.pointerId)});
  fig.addEventListener('pointermove',e=>{
    if(!drag)return;
    const mx_=e.clientX-sx,my_=e.clientY-sy;
    if(!axis&&(Math.abs(mx_)>6||Math.abs(my_)>6))axis=Math.abs(mx_)>Math.abs(my_)?'x':'y';
    if(axis!=='x')return;
    dx=mx_;fig.style.transition='none';fig.style.transform='translateX('+dx+'px) rotate('+dx/28+'deg)';fig.style.opacity=String(1-Math.min(Math.abs(dx)/420,.5));
  });
  function end(){
    if(!drag)return;drag=false;fig.classList.remove('drag');
    const v=Math.abs(dx)/Math.max(performance.now()-t0,1);
    fig.style.transition='transform .4s cubic-bezier(.22,1,.36,1),opacity .4s';fig.style.transform='';fig.style.opacity='';
    if(axis==='x'&&(Math.abs(dx)>70||v>.5))go(dx<0?1:-1);
  }
  fig.addEventListener('pointerup',end);fig.addEventListener('pointercancel',end);

  /* ---------- the little secret ---------- */
  const btn=$('#reveal'),box=$('#secret'),out=$('#secretText'),again=$('#again');
  let timer;
  function type(){
    clearInterval(timer);
    const text=out.dataset.text;again.hidden=true;
    if(reduce){out.textContent=text;again.hidden=false;return}
    out.textContent='';out.classList.add('typing');let k=0;
    timer=setInterval(()=>{
      out.textContent=text.slice(0,++k);
      if(k%6===0){const r=out.getBoundingClientRect();pet().burst(r.left+r.width*(k/text.length),r.top+r.height*.5,2)}
      if(k>=text.length){clearInterval(timer);out.classList.remove('typing');again.hidden=false;const r=out.getBoundingClientRect();pet().burst(r.left+r.width/2,r.top+r.height/2,18)}
    },80);
  }
  btn.addEventListener('click',()=>{
    const r=btn.getBoundingClientRect();pet().burst(r.left+r.width/2,r.top+r.height/2,26);
    btn.classList.add('gone');
    setTimeout(()=>{btn.hidden=true;box.hidden=false;box.scrollIntoView({behavior:reduce?'auto':'smooth',block:'center'});setTimeout(type,450)},reduce?0:380);
  });
  again.addEventListener('click',type);
})();
