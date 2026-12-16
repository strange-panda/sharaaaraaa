// Turns a screenshot or photo of the illustration into a transparent sprite.
// Removes near-white pixels connected to the crop edges, keeps the largest shape,
// trims, then adds a white sticker outline. Proportions are never changed.
function cutout(img, r){
  const k=Math.min(1,600/Math.max(r.w,r.h)), w=Math.max(1,Math.round(r.w*k)), h=Math.max(1,Math.round(r.h*k));
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const g=c.getContext('2d');g.drawImage(img,r.x,r.y,r.w,r.h,0,0,w,h);
  const d=g.getImageData(0,0,w,h), p=d.data, n=w*h;
  const bg=i=>p[i*4+3]<20||(p[i*4]>236&&p[i*4+1]>236&&p[i*4+2]>236);
  const seen=new Uint8Array(n), stack=[];
  const push=i=>{if(!seen[i]&&bg(i)){seen[i]=1;stack.push(i)}};
  for(let x=0;x<w;x++){push(x);push((h-1)*w+x)}
  for(let y=0;y<h;y++){push(y*w);push(y*w+w-1)}
  const near=(i,f)=>{const x=i%w;if(x>0)f(i-1);if(x<w-1)f(i+1);if(i>=w)f(i-w);if(i<n-w)f(i+w)};
  while(stack.length)near(stack.pop(),push);
  // keep only the largest connected shape (drops buttons, text and other UI)
  const label=new Int32Array(n);let bestL=0,bestN=0,L=0;
  for(let s=0;s<n;s++){if(seen[s]||label[s])continue;L++;let count=0;label[s]=L;const q=[s];
    while(q.length){const i=q.pop();count++;near(i,j=>{if(!seen[j]&&!label[j]){label[j]=L;q.push(j)}})}
    if(count>bestN){bestN=count;bestL=L}}
  if(!bestN)return null;
  let x0=w,y0=h,x1=0,y1=0;
  for(let i=0;i<n;i++){if(label[i]!==bestL){p[i*4+3]=0;continue}
    const x=i%w,y=i/w|0;x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y)}
  g.putImageData(d,0,0);
  const cw=x1-x0+1,ch=y1-y0+1,o=Math.max(3,Math.round(ch*.018));
  const white=document.createElement('canvas');white.width=cw;white.height=ch;
  const wg=white.getContext('2d');wg.drawImage(c,x0,y0,cw,ch,0,0,cw,ch);
  wg.globalCompositeOperation='source-in';wg.fillStyle='#fff';wg.fillRect(0,0,cw,ch);
  const out=document.createElement('canvas');out.width=cw+o*2;out.height=ch+o*2;
  const og=out.getContext('2d');
  for(let a=0;a<24;a++)og.drawImage(white,o+Math.cos(a/24*6.283)*o,o+Math.sin(a/24*6.283)*o);
  og.drawImage(c,x0,y0,cw,ch,o,o,cw,ch);
  return out.toDataURL('image/png');
}
