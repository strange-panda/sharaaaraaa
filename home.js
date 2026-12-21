/* Home page behaviour — menu, scroll effects, parallax, carousel,
   lightbox, the secret envelope. Plain JS, no dependencies. */
(function(){
  'use strict';
  const $=(s,r)=>(r||document).querySelector(s);
  const $$=(s,r)=>Array.from((r||document).querySelectorAll(s));
  const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer=matchMedia('(hover:hover) and (pointer:fine)').matches;
  const burst=(x,y,n)=>{try{window.Petals&&window.Petals.burst(x,y,n)}catch(e){}};

  /* ---------- menu ---------- */
  const burger=$('#burger'),menu=$('#menu'),scrim=$('#scrim');
  function setMenu(open){
    menu.classList.toggle('open',open);
    burger.setAttribute('aria-expanded',open);
    scrim.hidden=!open;
    if(open){const a=$('a',menu);setTimeout(()=>a&&a.focus({preventScroll:true}),60)}
  }
  burger.addEventListener('click',e=>{e.stopPropagation();setMenu(!menu.classList.contains('open'))});
  scrim.addEventListener('click',()=>setMenu(false));
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&menu.classList.contains('open')){setMenu(false);burger.focus()}});
  menu.addEventListener('click',e=>e.stopPropagation());

  /* ---------- scroll: progress bar, nav state, word reveal ---------- */
  const bar=$('#progress'),nav=$('#nav');
  const wordBlocks=$$('.words');
  wordBlocks.forEach(p=>{
    const frag=document.createDocumentFragment();
    p.textContent.trim().split(/\s+/).forEach((w,i,arr)=>{
      const s=document.createElement('span');s.className='wd';s.textContent=w;frag.appendChild(s);
      if(i<arr.length-1)frag.appendChild(document.createTextNode(' '));
    });
    p.textContent='';p.appendChild(frag);
    p._w=$$('.wd',p);
  });
  if(reduce)wordBlocks.forEach(p=>p.classList.add('static'));

  let ticking=false;
  function onScroll(){
    if(ticking)return;ticking=true;
    requestAnimationFrame(()=>{
      ticking=false;
      const y=scrollY,max=document.documentElement.scrollHeight-innerHeight;
      bar.style.transform='scaleX('+(max>0?clamp(y/max,0,1):0)+')';
      nav.classList.toggle('is-solid',y>innerHeight*.45);
      if(!reduce){
        const vh=innerHeight;
        wordBlocks.forEach(p=>{
          const r=p.getBoundingClientRect();
          if(r.bottom<-50||r.top>vh)return;
          const prog=clamp((vh*.92-r.top)/(r.height+vh*.12),0,1);
          const n=Math.round(prog*p._w.length);
          p._w.forEach((w,i)=>w.classList.toggle('on',i<n));
        });
      }
    });
  }
  addEventListener('scroll',onScroll,{passive:true});addEventListener('resize',onScroll,{passive:true});onScroll();

  /* ---------- reveal on scroll ---------- */
  const rv=$$('.rv');
  if('IntersectionObserver' in window&&!reduce){
    const io=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}}),{threshold:.15,rootMargin:'0px 0px -6% 0px'});
    rv.forEach(el=>io.observe(el));
  }else rv.forEach(el=>el.classList.add('in'));

  /* ---------- hero parallax (pointer on desktop, scroll everywhere) ---------- */
  const svg=$('#sceneSvg'),hero=$('#hero');
  const layers=$$('.par',svg);
  layers.forEach(l=>l.style.setProperty('--k',(parseFloat(l.dataset.d)||0)*7));
  if(!reduce){
    let tx=0,ty=0;
    if(finePointer){
      hero.addEventListener('pointermove',e=>{
        const r=hero.getBoundingClientRect();
        tx=((e.clientX-r.left)/r.width-.5)*2;ty=((e.clientY-r.top)/r.height-.5)*2;
        svg.style.setProperty('--px',tx.toFixed(3));svg.style.setProperty('--py',ty.toFixed(3));
      });
      hero.addEventListener('pointerleave',()=>{svg.style.setProperty('--px',0);svg.style.setProperty('--py',0)});
    }else if('DeviceOrientationEvent' in window){
      // gentle tilt parallax on phones where motion needs no permission prompt
      let ok=typeof DeviceOrientationEvent.requestPermission!=='function';
      if(ok)addEventListener('deviceorientation',e=>{
        if(e.gamma==null)return;
        svg.style.setProperty('--px',clamp(e.gamma/25,-1,1).toFixed(3));
        svg.style.setProperty('--py',clamp((e.beta-45)/30,-1,1).toFixed(3));
      },{passive:true});
    }
  }

  /* ---------- her: tap for a hop and a heart burst ---------- */
  const girl=$('#girl');
  function girlTap(){
    girl.classList.remove('hop');void girl.getBoundingClientRect();girl.classList.add('hop');
    const r=girl.getBoundingClientRect();burst(r.left+r.width/2,r.top+r.height*.28,16);
    if(navigator.vibrate)try{navigator.vibrate(12)}catch(e){}
  }
  girl.addEventListener('click',e=>{e.stopPropagation();girlTap()});
  girl.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();girlTap()}});

  /* ---------- carousel ---------- */
  const track=$('#track'),cards=$$('.card',track),dotsEl=$('#dots'),prev=$('#prev'),next=$('#next'),gallery=$('#versions');
  let active=0;
  cards.forEach((c,i)=>{
    const b=document.createElement('button');b.type='button';b.setAttribute('role','tab');
    b.setAttribute('aria-label','Picture '+(i+1)+' of '+cards.length);
    b.addEventListener('click',()=>goTo(i));dotsEl.appendChild(b);
    c.setAttribute('role','group');c.setAttribute('aria-roledescription','slide');c.setAttribute('aria-label',(i+1)+' of '+cards.length);
  });
  const dots=$$('button',dotsEl);
  function goTo(i){
    i=clamp(i,0,cards.length-1);
    const c=cards[i];
    track.scrollTo({left:c.offsetLeft-(track.clientWidth-c.offsetWidth)/2,behavior:reduce?'auto':'smooth'});
  }
  function updateCarousel(){
    const mid=track.scrollLeft+track.clientWidth/2;let best=0,bd=1e9;
    cards.forEach((c,i)=>{
      const cx=c.offsetLeft+c.offsetWidth/2,d=(cx-mid)/(c.offsetWidth+14);
      const ad=Math.min(Math.abs(d),1.4);
      c.style.setProperty('--s',(1-ad*.13).toFixed(3));
      c.style.setProperty('--r',(clamp(d,-1.4,1.4)*4.5).toFixed(2)+'deg');
      c.style.setProperty('--o',(1-Math.min(ad,1.2)*.38).toFixed(2));
      if(ad<bd){bd=ad;best=i}
    });
    if(best!==active||!cards[best].classList.contains('is-active')){
      active=best;
      cards.forEach((c,i)=>c.classList.toggle('is-active',i===best));
      dots.forEach((d,i)=>d.setAttribute('aria-selected',i===best));
      gallery.style.setProperty('--tint',cards[best].dataset.tint);
      prev.disabled=best===0;next.disabled=best===cards.length-1;
    }
  }
  let cTick=false;
  track.addEventListener('scroll',()=>{if(cTick)return;cTick=true;requestAnimationFrame(()=>{cTick=false;updateCarousel()})},{passive:true});
  addEventListener('resize',updateCarousel,{passive:true});
  prev.addEventListener('click',()=>goTo(active-1));
  next.addEventListener('click',()=>goTo(active+1));
  track.addEventListener('keydown',e=>{
    if(e.key==='ArrowRight'){e.preventDefault();goTo(active+1)}
    else if(e.key==='ArrowLeft'){e.preventDefault();goTo(active-1)}
    else if(e.key==='Enter'||e.key===' '){e.preventDefault();openLB(active)}
  });
  // start on the first card, centred
  requestAnimationFrame(()=>{goTo(0);track.scrollLeft=cards[0].offsetLeft-(track.clientWidth-cards[0].offsetWidth)/2;updateCarousel()});

  // mouse drag-to-scroll (touch already scrolls natively)
  let drag=null,moved=false;
  track.addEventListener('pointerdown',e=>{
    if(e.pointerType!=='mouse')return;
    drag={x:e.clientX,l:track.scrollLeft};moved=false;
  });
  addEventListener('pointermove',e=>{
    if(!drag)return;
    const dx=e.clientX-drag.x;
    if(Math.abs(dx)>5&&!moved){moved=true;track.classList.add('dragging')}
    if(moved)track.scrollLeft=drag.l-dx;
  });
  addEventListener('pointerup',()=>{
    if(!drag)return;
    const was=moved;drag=null;
    if(was){track.classList.remove('dragging');goTo(active);setTimeout(()=>{moved=false},0)}
  });

  // 3D tilt on the card under a mouse
  if(finePointer&&!reduce){
    cards.forEach(c=>{
      const inner=$('.card__in',c);
      c.addEventListener('pointermove',e=>{
        if(drag||!c.classList.contains('is-active'))return;
        const r=inner.getBoundingClientRect();
        inner.style.setProperty('--tx',(((e.clientX-r.left)/r.width-.5)*12).toFixed(2)+'deg');
        inner.style.setProperty('--ty',(-((e.clientY-r.top)/r.height-.5)*12).toFixed(2)+'deg');
      });
      c.addEventListener('pointerleave',()=>{inner.style.setProperty('--tx','0deg');inner.style.setProperty('--ty','0deg')});
    });
  }

  // tap: bring side cards to the middle, open the active one
  cards.forEach((c,i)=>c.addEventListener('click',e=>{
    if(moved)return;
    e.stopPropagation();
    if(i!==active){goTo(i);return}
    const r=c.getBoundingClientRect();burst(e.clientX||r.left+r.width/2,e.clientY||r.top+r.height/2,10);
    openLB(i);
  }));

  /* ---------- lightbox ---------- */
  const lb=$('#lb'),lbImg=$('#lbImg'),lbCap=$('#lbCap'),lbFig=$('#lbFig');
  let lbI=0;
  function fillLB(i){
    lbI=(i+cards.length)%cards.length;
    const c=cards[lbI],im=$('img',c);
    lbImg.style.animation='none';void lbImg.offsetWidth;lbImg.style.animation='';
    lbImg.src=im.currentSrc||im.src;lbImg.alt=im.alt;
    lbCap.textContent=$('figcaption',c).textContent;
  }
  function openLB(i){
    fillLB(i);
    if(typeof lb.showModal==='function')lb.showModal();else lb.setAttribute('open','');
    document.documentElement.style.overflow='hidden';
  }
  function closeLB(){
    if(lb.open){typeof lb.close==='function'?lb.close():lb.removeAttribute('open')}
    document.documentElement.style.overflow='';
    goTo(lbI);
  }
  lb.addEventListener('close',()=>{document.documentElement.style.overflow=''});
  $('#lbX').addEventListener('click',closeLB);
  $('#lbP').addEventListener('click',e=>{e.stopPropagation();fillLB(lbI-1)});
  $('#lbN').addEventListener('click',e=>{e.stopPropagation();fillLB(lbI+1)});
  lb.addEventListener('click',e=>{if(e.target===lb)closeLB()});
  lbImg.addEventListener('click',e=>{const r=lbImg.getBoundingClientRect();burst(e.clientX,e.clientY,12)});
  lb.addEventListener('keydown',e=>{
    if(e.key==='ArrowLeft')fillLB(lbI-1);else if(e.key==='ArrowRight')fillLB(lbI+1);
  });
  // swipe inside the lightbox
  let sx=null;
  lbFig.addEventListener('pointerdown',e=>{sx=e.clientX});
  lbFig.addEventListener('pointerup',e=>{
    if(sx==null)return;const dx=e.clientX-sx;sx=null;
    if(Math.abs(dx)>50)fillLB(lbI+(dx<0?1:-1));
  });

  /* ---------- the secret envelope ---------- */
  const reveal=$('#reveal'),env=$('#envx'),secret=$('#secret');
  const SECRET='It has been you for a while now.';
  function openSecret(){
    if(env.classList.contains('open'))return;
    secret.textContent='';
    const frag=document.createDocumentFragment();
    Array.from(SECRET).forEach((ch,i)=>{const s=document.createElement('span');s.className='ch';s.style.setProperty('--c',i);s.textContent=ch;frag.appendChild(s)});
    secret.appendChild(frag);
    secret.setAttribute('aria-label',SECRET);
    env.classList.add('open');
    reveal.setAttribute('aria-expanded','true');reveal.classList.add('done');
    const r=env.getBoundingClientRect();
    burst(r.left+r.width/2,r.top+r.height*.3,22);
    setTimeout(()=>{const r2=env.getBoundingClientRect();burst(r2.left+r2.width*.25,r2.top+r2.height*.1,12);burst(r2.left+r2.width*.75,r2.top+r2.height*.1,12)},650);
    setTimeout(()=>env.scrollIntoView({behavior:reduce?'auto':'smooth',block:'center'}),350);
  }
  reveal.addEventListener('click',e=>{e.stopPropagation();openSecret()});
  env.addEventListener('click',e=>{e.stopPropagation();if(!env.classList.contains('open'))openSecret();else burst(e.clientX,e.clientY,12)});
  env.style.cursor='pointer';

  /* smooth in-page anchors also close the menu */
  $$('a[href^="#"]').forEach(a=>a.addEventListener('click',()=>setMenu(false)));
})();
