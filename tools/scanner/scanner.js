(()=>{
'use strict';
const $=id=>document.getElementById(id);
const CDN='https://cdn.jsdelivr.net/npm/';
let pages=[],cur=null,queue=[],loading=false,docId=null,dirty=false;
const mk=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c};
const ctx=c=>c.getContext('2d',{willReadFrequently:true});
const say=t=>{$('status').textContent=t};
const full=c=>[[0,0],[c.width-1,0],[c.width-1,c.height-1],[0,c.height-1]];
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const scaled=(src,max)=>{const k=Math.min(1,max/Math.max(src.width,src.height));const c=mk(Math.round(src.width*k),Math.round(src.height*k));ctx(c).drawImage(src,0,0,c.width,c.height);return c};

/* ---------- libraries (loaded when needed) ---------- */
const scripts={};
const script=url=>scripts[url]||(scripts[url]=new Promise((ok,no)=>{
  const s=document.createElement('script');s.src=url;s.onload=ok;
  s.onerror=()=>{delete scripts[url];s.remove();no(new Error('load failed'))};
  document.head.append(s);
}));
let cvReady=null;
function loadCV(){
  return cvReady||(cvReady=script(CDN+'@techstark/opencv-js@4.10.0-release.1/dist/opencv.js').then(()=>new Promise((ok,no)=>{
    const t=setTimeout(()=>no(new Error('timeout')),30000);
    const done=m=>{clearTimeout(t);delete m.then;window.cv=m;ok(true)};
    const m=window.cv;
    if(m.Mat)done(m);
    else if(typeof m.then==='function')m.then(done);
    else m.onRuntimeInitialized=()=>done(m);
  })).catch(()=>{cvReady=null;return false}));
}

/* ---------- edge detection ---------- */
function order(p){
  const cx=(p[0][0]+p[1][0]+p[2][0]+p[3][0])/4,cy=(p[0][1]+p[1][1]+p[2][1]+p[3][1])/4;
  p.sort((a,b)=>Math.atan2(a[1]-cy,a[0]-cx)-Math.atan2(b[1]-cy,b[0]-cx));
  let s=0;for(let i=1;i<4;i++)if(p[i][0]+p[i][1]<p[s][0]+p[s][1])s=i;
  return p.slice(s).concat(p.slice(0,s));
}
/* 0..1: how close the four corners are to right angles */
function squareness(q){
  let worst=0;
  for(let i=0;i<4;i++){
    const a=q[(i+3)%4],b=q[i],c=q[(i+1)%4];
    const cos=((a[0]-b[0])*(c[0]-b[0])+(a[1]-b[1])*(c[1]-b[1]))/(dist(a,b)*dist(c,b)||1);
    worst=Math.max(worst,Math.abs(cos));
  }
  return Math.max(0,1-worst);
}
/* Try several edge maps; keep the best four-sided shape. Returns null if none. */
function detectCV(source,size){
  const small=scaled(source,size),W=small.width,H=small.height,k=source.width/W;
  const keep=[],M=x=>(keep.push(x),x);
  let best=null,bestScore=0;
  try{
    const src=M(cv.imread(small)),rgb=M(new cv.Mat()),gray=M(new cv.Mat()),hsv=M(new cv.Mat()),channels=M(new cv.MatVector());
    cv.cvtColor(src,rgb,cv.COLOR_RGBA2RGB);
    cv.cvtColor(rgb,gray,cv.COLOR_RGB2GRAY);
    cv.cvtColor(rgb,hsv,cv.COLOR_RGB2HSV);
    cv.split(hsv,channels);
    const sat=M(channels.get(1)),kernel=M(cv.getStructuringElement(cv.MORPH_RECT,new cv.Size(5,5)));
    const maps=[];
    for(const input of [gray,sat]){
      const blur=M(new cv.Mat());cv.GaussianBlur(input,blur,new cv.Size(5,5),0);
      for(const [lo,hi] of [[10,40],[40,120]]){
        const e=M(new cv.Mat());cv.Canny(blur,e,lo,hi);cv.morphologyEx(e,e,cv.MORPH_CLOSE,kernel);maps.push(e);
      }
      const t=M(new cv.Mat());
      cv.threshold(blur,t,0,255,(input===sat?cv.THRESH_BINARY_INV:cv.THRESH_BINARY)+cv.THRESH_OTSU);
      cv.morphologyEx(t,t,cv.MORPH_CLOSE,kernel);maps.push(t);
    }
    for(const map of maps){
      const list=new cv.MatVector(),tree=new cv.Mat();
      cv.findContours(map,list,tree,cv.RETR_LIST,cv.CHAIN_APPROX_SIMPLE);
      for(let i=0;i<list.size();i++){
        const c=list.get(i);
        if(cv.contourArea(c)>W*H*.02){
          const hull=new cv.Mat(),poly=new cv.Mat();
          cv.convexHull(c,hull);
          const len=cv.arcLength(hull,true);
          for(const eps of [.02,.035,.05]){
            cv.approxPolyDP(hull,poly,eps*len,true);
            if(poly.rows!==4)continue;
            const q=order([0,1,2,3].map(n=>[poly.data32S[n*2],poly.data32S[n*2+1]]));
            const area=cv.contourArea(poly)/(W*H),sq=squareness(q);
            const onBorder=q.filter(p=>p[0]<3||p[1]<3||p[0]>W-4||p[1]>H-4).length;
            const fill=cv.contourArea(hull)/(cv.contourArea(poly)||1);
            if(area>.15&&area<.98&&sq>.35&&onBorder<3){
              const score=area*sq*Math.max(0,1-Math.abs(1-fill)*3)*(1-onBorder*.15);
              if(score>bestScore){bestScore=score;best=q.map(p=>[p[0]*k,p[1]*k])}
            }
            break;
          }
          hull.delete();poly.delete();
        }
        c.delete();
      }
      list.delete();tree.delete();
    }
  }finally{keep.forEach(m=>m.delete())}
  return best;
}
/* Simple fallback when OpenCV cannot load: largest bright region */
function detectBasic(src){
  const c=scaled(src,400),w=c.width,h=c.height,s=w/src.width;
  const d=ctx(c).getImageData(0,0,w,h).data,n=w*h,g=new Uint8Array(n),hist=new Array(256).fill(0);
  let sum=0;
  for(let i=0;i<n;i++){g[i]=(d[i*4]*3+d[i*4+1]*6+d[i*4+2])/10;hist[g[i]]++;sum+=g[i]}
  let wb=0,sb=0,best=0,t=128;
  for(let i=0;i<256;i++){
    wb+=hist[i];if(!wb||wb===n)continue;sb+=i*hist[i];
    const v=wb*(n-wb)*(sb/wb-(sum-sb)/(n-wb))**2;
    if(v>best){best=v;t=i}
  }
  const seen=new Uint8Array(n),stack=new Int32Array(n);let top=null;
  for(let i=0;i<n;i++){
    if(seen[i]||g[i]<=t)continue;
    let sp=0,size=0;stack[sp++]=i;seen[i]=1;
    const q=[[1e9],[-1e9],[-1e9],[1e9]];
    while(sp){
      const p=stack[--sp],px=p%w,py=(p/w)|0;size++;
      const a=px+py,b=px-py;
      if(a<q[0][0])q[0]=[a,px,py];
      if(a>q[1][0])q[1]=[a,px,py];
      if(b>q[2][0])q[2]=[b,px,py];
      if(b<q[3][0])q[3]=[b,px,py];
      for(const m of [px>0?p-1:-1,px<w-1?p+1:-1,p-w,p+w])
        if(m>=0&&m<n&&!seen[m]&&g[m]>t){seen[m]=1;stack[sp++]=m}
    }
    if(!top||size>top.size)top={size,q};
  }
  if(!top||top.size<n*.15||top.size>n*.97)return null;
  const [tl,br,tr,bl]=top.q;
  return [tl,tr,br,bl].map(p=>[p[1]/s,p[2]/s]);
}
async function detect(src){
  const ok=await loadCV();
  return (ok&&detectCV(src,600))||detectBasic(src)||full(src);
}

/* ---------- perspective correction ---------- */
function solve(A,b){
  const n=b.length;
  for(let i=0;i<n;i++){
    let m=i;for(let r=i+1;r<n;r++)if(Math.abs(A[r][i])>Math.abs(A[m][i]))m=r;
    [A[i],A[m]]=[A[m],A[i]];[b[i],b[m]]=[b[m],b[i]];
    for(let r=i+1;r<n;r++){const f=A[r][i]/A[i][i];for(let k=i;k<n;k++)A[r][k]-=f*A[i][k];b[r]-=f*b[i]}
  }
  const x=new Array(n);
  for(let i=n-1;i>=0;i--){let s=b[i];for(let k=i+1;k<n;k++)s-=A[i][k]*x[k];x[i]=s/A[i][i]}
  return x;
}
function warp(src,q){
  if(q.some((p,i)=>dist(p,full(src)[i])>2)){ // trim a sliver of background at the paper edge
    const cx=(q[0][0]+q[1][0]+q[2][0]+q[3][0])/4,cy=(q[0][1]+q[1][1]+q[2][1]+q[3][1])/4;
    q=q.map(([x,y])=>[x+(cx-x)*.008,y+(cy-y)*.008]);
  }
  let W=Math.max(dist(q[0],q[1]),dist(q[3],q[2])),H=Math.max(dist(q[0],q[3]),dist(q[1],q[2]));
  const k=Math.min(1,3000/Math.max(W,H));
  W=Math.max(20,Math.round(W*k));H=Math.max(20,Math.round(H*k));
  const dst=[[0,0],[W-1,0],[W-1,H-1],[0,H-1]],A=[],b=[];
  dst.forEach(([u,v],i)=>{const [x,y]=q[i];
    A.push([u,v,1,0,0,0,-u*x,-v*x]);b.push(x);
    A.push([0,0,0,u,v,1,-u*y,-v*y]);b.push(y)});
  const h=solve(A,b),sw=src.width,sh=src.height;
  const s=ctx(src).getImageData(0,0,sw,sh).data,out=mk(W,H),o=ctx(out),im=o.createImageData(W,H),d=im.data;
  for(let v=0,i=0;v<H;v++)for(let u=0;u<W;u++,i+=4){
    const z=h[6]*u+h[7]*v+1;
    const x=Math.min(sw-1.001,Math.max(0,(h[0]*u+h[1]*v+h[2])/z));
    const y=Math.min(sh-1.001,Math.max(0,(h[3]*u+h[4]*v+h[5])/z));
    const x0=x|0,y0=y|0,fx=x-x0,fy=y-y0,p=(y0*sw+x0)*4,r=p+sw*4;
    for(let c=0;c<3;c++)
      d[i+c]=(s[p+c]*(1-fx)+s[p+4+c]*fx)*(1-fy)+(s[r+c]*(1-fx)+s[r+4+c]*fx)*fy;
    d[i+3]=255;
  }
  o.putImageData(im,0,0);
  return out;
}

/* ---------- filters: divide by the paper background to remove shadows ---------- */
/* Morphological closing (max then min) erases text but keeps shadow edges where they are */
function background(c){
  const a=scaled(c,400),w=a.width,h=a.height,x=ctx(a),r=6;
  let data=x.getImageData(0,0,w,h).data;
  const pass=(dx,dy,pick)=>{
    const o=new Uint8ClampedArray(data);
    for(let y=0;y<h;y++)for(let i=0;i<w;i++)for(let k=0;k<3;k++){
      let m=data[(y*w+i)*4+k];
      for(let j=-r;j<=r;j++){
        const xx=Math.min(w-1,Math.max(0,i+j*dx)),yy=Math.min(h-1,Math.max(0,y+j*dy));
        m=pick(m,data[(yy*w+xx)*4+k]);
      }
      o[(y*w+i)*4+k]=m;
    }
    data=o;
  };
  pass(1,0,Math.max);pass(0,1,Math.max);pass(1,0,Math.min);pass(0,1,Math.min);
  x.putImageData(new ImageData(data,w,h),0,0);
  const big=mk(c.width,c.height),bx=ctx(big);
  bx.imageSmoothingQuality='high';
  bx.drawImage(a,0,0,c.width,c.height);
  return bx.getImageData(0,0,c.width,c.height).data;
}
const FILTERS=[['magic','Auto'],['natural','No shadow'],['vivid','Vivid colour'],['light','Lighten'],['gray','Grayscale'],
  ['soft','Soft B&W'],['bw','B&W'],['bold','Bold text'],['board','Whiteboard'],['orig','Original']];
/* black point, white point, colour saturation after shadow removal */
const LEVELS={magic:[60,238,1.1],natural:[10,250,1],vivid:[55,235,1.7],gray:[55,238,0],soft:[130,232,0],bw:[40,245,0],bold:[40,245,0],board:[120,235,2]};
const clamp=v=>v<0?0:v>255?255:v;
const NOADJ={b:0,c:0,s:30};
function sharpen(d,W,H,amount){
  if(!amount)return;
  const src=new Uint8ClampedArray(d),row=W*4;
  for(let y=1;y<H-1;y++)for(let x=1;x<W-1;x++){
    const i=y*row+x*4;
    for(let k=0;k<3;k++){
      const p=i+k,avg=(src[p-4]+src[p+4]+src[p-row]+src[p+row])/4;
      const diff=src[p]-avg;
      d[p]=Math.abs(diff)<7?avg+diff*.4:src[p]+diff*amount;
    }
  }
}
function filter(c,mode,adj=NOADJ){
  const W=c.width,H=c.height,out=mk(W,H),o=ctx(out);o.drawImage(c,0,0);
  const im=o.getImageData(0,0,W,H),d=im.data,level=LEVELS[mode];
  if(mode==='light'){
    for(let i=0;i<d.length;i+=4)for(let k=0;k<3;k++)d[i+k]=255*Math.pow(d[i+k]/255,.65);
  }else if(level){
    const [lo,hi,sat]=level,bg=background(c),gain=255/(hi-lo);
    for(let i=0;i<d.length;i+=4){
      const r=(d[i]*255/Math.max(40,bg[i])-lo)*gain,g=(d[i+1]*255/Math.max(40,bg[i+1])-lo)*gain,b=(d[i+2]*255/Math.max(40,bg[i+2])-lo)*gain;
      const l=(clamp(r)*3+clamp(g)*6+clamp(b))/10;
      d[i]=l+(r-l)*sat;d[i+1]=l+(g-l)*sat;d[i+2]=l+(b-l)*sat;
    }
  }
  if(mode==='bw'||mode==='bold'){
    const g=new Uint8Array(W*H),S=new Float64Array((W+1)*(H+1)),r=Math.max(8,Math.round(W/60));
    const t=mode==='bold'?.95:.88,floor=mode==='bold'?150:100;
    for(let i=0;i<g.length;i++)g[i]=d[i*4];
    for(let y=0;y<H;y++){let sum=0;for(let x=0;x<W;x++){sum+=g[y*W+x];S[(y+1)*(W+1)+x+1]=S[y*(W+1)+x+1]+sum}}
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){
      const x0=Math.max(0,x-r),x1=Math.min(W,x+r+1),y0=Math.max(0,y-r),y1=Math.min(H,y+r+1);
      const mean=(S[y1*(W+1)+x1]-S[y0*(W+1)+x1]-S[y1*(W+1)+x0]+S[y0*(W+1)+x0])/((x1-x0)*(y1-y0));
      const i=(y*W+x)*4,v=g[y*W+x];
      d[i]=d[i+1]=d[i+2]=(v<mean*t||v<floor)?0:255;
    }
  }else{
    if(mode!=='orig')sharpen(d,W,H,adj.s/100);
    if(adj.b||adj.c){
      const k=1+adj.c/100;
      for(let i=0;i<d.length;i+=4)for(let n=0;n<3;n++)d[i+n]=(d[i+n]-128)*k+128+adj.b;
    }
  }
  o.putImageData(im,0,0);
  return out;
}

/* ---------- pages ---------- */
function process(p){p.adj=p.adj||{...NOADJ};p.out=filter(warp(p.src,p.q),p.mode,p.adj);p.thumb=scaled(p.out,400).toDataURL('image/jpeg',.75)}
function addPage(src,q){const p={src,q,mode:'magic'};process(p);pages.push(p);dirty=true;render()}
function render(){
  $('work').hidden=!pages.length;
  const box=$('pages');box.textContent='';
  pages.forEach((p,i)=>{
    const f=document.createElement('figure'),img=new Image(),cap=document.createElement('figcaption');
    img.src=p.thumb;img.alt='Page '+(i+1);
    const add=(t,label,fn)=>{const b=document.createElement('button');b.textContent=t;b.setAttribute('aria-label',label);b.onclick=()=>{fn()};cap.append(b)};
    const move=j=>{if(j<0||j>=pages.length)return;pages.splice(j,0,...pages.splice(i,1));dirty=true;render()};
    add('←','Move earlier',()=>move(i-1));
    add('→','Move later',()=>move(i+1));
    add('Edit','Edit page',()=>openEditor(p));
    add('✕','Delete page',()=>{pages.splice(i,1);dirty=true;render()});
    f.append(img,cap);box.append(f);
  });
}

/* ---------- import ---------- */
async function loadImage(file){
  const url=URL.createObjectURL(file),img=new Image();
  img.src=url;
  try{await img.decode()}finally{URL.revokeObjectURL(url)}
  return scaled(img,3400);
}
async function next(){
  if(loading||cur)return;
  const f=queue.shift();if(!f){say('');return}
  loading=true;say('Finding the document edges...');
  try{
    const src=await loadImage(f),q=await detect(src);
    openEditor({src,q,mode:'magic',fresh:true});say('');
  }catch(e){console.error(e);say('Could not open '+f.name+'. Try a JPG or PNG.')}
  loading=false;
  if(!cur&&queue.length)next();
}
$('files').onchange=e=>{queue.push(...e.target.files);e.target.value='';next()};

/* ---------- crop editor ---------- */
const view=$('view');
function draw(){
  const {src,q}=cur,x=ctx(view);
  view.width=src.width;view.height=src.height;x.drawImage(src,0,0);
  const r=src.width/(view.getBoundingClientRect().width||src.width);
  x.strokeStyle=x.fillStyle='#2dd4bf';x.lineWidth=3*r;x.beginPath();
  q.forEach((p,i)=>x[i?'lineTo':'moveTo'](...p));x.closePath();x.stroke();
  q.forEach(p=>{x.beginPath();x.arc(p[0],p[1],11*r,0,7);x.fill()});
  if(cur.drag!=null){ // magnifier
    const p=q[cur.drag],R=60*r,ox=p[0]<src.width/2?src.width-R-8:R+8,oy=R+8;
    x.save();x.beginPath();x.arc(ox,oy,R,0,7);x.clip();
    x.drawImage(src,p[0]-R/2,p[1]-R/2,R,R,ox-R,oy-R,R*2,R*2);
    x.fillRect(ox-R/6,oy-r,R/3,2*r);x.fillRect(ox-r,oy-R/6,2*r,R/3);
    x.restore();
  }
}
const at=e=>{const b=view.getBoundingClientRect();
  return [Math.min(view.width-1,Math.max(0,(e.clientX-b.left)*view.width/b.width)),
          Math.min(view.height-1,Math.max(0,(e.clientY-b.top)*view.height/b.height))]};
view.onpointerdown=e=>{const p=at(e),d=cur.q.map(q=>dist(q,p));cur.drag=d.indexOf(Math.min(...d));view.setPointerCapture(e.pointerId);draw()};
view.onpointermove=e=>{if(cur&&cur.drag!=null){cur.q[cur.drag]=at(e);draw()}};
view.onpointerup=view.onpointercancel=()=>{if(cur){cur.drag=null;draw();previews()}};
function openEditor(page){
  cur={page,src:page.src,q:page.q.map(p=>[...p]),drag:null};
  const adj=page.adj||NOADJ;
  cur.mode=page.mode;$('bright').value=adj.b;$('contrast').value=adj.c;$('sharp').value=adj.s;$('all').checked=false;
  $('editor').hidden=false;tab(page.fresh?'crop':'fx');previews();
}
function tab(name){
  $('editor').dataset.tab=name;
  $('tabCrop').classList.toggle('on',name==='crop');$('tabFx').classList.toggle('on',name==='fx');
  if(name==='crop'){draw();draw()}
}
$('tabCrop').onclick=()=>tab('crop');
$('tabFx').onclick=()=>tab('fx');
let previewTimer=0;
function previews(){
  clearTimeout(previewTimer);
  previewTimer=setTimeout(()=>{
    if(!cur)return;
    cur.flat=warp(cur.src,cur.q);
    const small=scaled(cur.flat,180),box=$('filters');box.textContent='';
    for(const [id,label] of FILTERS){
      const b=document.createElement('button'),img=new Image(),t=document.createElement('span');
      img.src=filter(small,id,{b:0,c:0,s:0}).toDataURL('image/jpeg',.7);img.alt='';t.textContent=label;
      b.className=id===cur.mode?'on':'';b.append(img,t);
      b.onclick=()=>{cur.mode=id;[...box.children].forEach(x=>x.classList.toggle('on',x===b));preview()};
      box.append(b);
    }
    preview();
  },30);
}
/* small live result of the chosen filter and sliders */
function preview(){
  if(!cur)return;
  const out=filter(scaled(cur.flat,1400),cur.mode,adjust()),p=$('result');
  p.width=out.width;p.height=out.height;p.getContext('2d').drawImage(out,0,0);
}
const adjust=()=>({b:+$('bright').value,c:+$('contrast').value,s:+$('sharp').value});
for(const id of ['bright','contrast','sharp'])$(id).oninput=()=>{clearTimeout(previewTimer);previewTimer=setTimeout(preview,120)};
const closeEditor=()=>{cur=null;$('editor').hidden=true;next()};
$('ok').onclick=()=>{
  $('ok').disabled=true;
  setTimeout(()=>{
    const p=cur.page;p.src=cur.src;p.q=cur.q;p.mode=cur.mode;p.adj=adjust();
    const all=$('all').checked;
    try{process(p);if(p.fresh){delete p.fresh;pages.push(p)}if(all)pages.forEach(o=>{if(o!==p){o.mode=p.mode;o.adj={...p.adj};process(o)}});
      dirty=true;render()}
    catch(e){console.error(e);say('Could not process this page. Adjust the corners and try again.')}
    $('ok').disabled=false;closeEditor();
  },30);
};
$('cancel').onclick=closeEditor;
$('full').onclick=()=>{cur.q=full(cur.src);draw();previews()};
$('redetect').onclick=async()=>{const c=cur,q=await detect(c.src);if(cur===c){c.q=q;draw();previews()}};
$('rotate').onclick=()=>{
  const s=cur.src,c=mk(s.height,s.width),x=ctx(c);
  x.translate(c.width,0);x.rotate(Math.PI/2);x.drawImage(s,0,0);
  const q=cur.q.map(([a,b])=>[s.height-1-b,a]);
  cur.q=[q[3],q[0],q[1],q[2]];cur.src=c;draw();draw();previews();
};

/* ---------- full-screen preview ---------- */
let shown=null;
$('previewBtn').onclick=()=>{
  $('previewBtn').disabled=true;say('');
  setTimeout(()=>{
    try{
      cur.flat=warp(cur.src,cur.q);
      const out=filter(cur.flat,cur.mode,adjust());
      shown={out,after:out.toDataURL('image/jpeg',.93),before:cur.flat.toDataURL('image/jpeg',.9)};
      $('big').src=shown.after;$('scroller').classList.remove('zoom');$('viewer').hidden=false;
    }catch(e){console.error(e);say('Preview failed.')}
    $('previewBtn').disabled=false;
  },30);
};
const closeViewer=()=>{$('viewer').hidden=true;shown=null};
$('back').onclick=closeViewer;
$('big').onclick=e=>{
  const box=$('scroller'),r=$('big').getBoundingClientRect(),fx=(e.clientX-r.left)/r.width,fy=(e.clientY-r.top)/r.height;
  if(box.classList.toggle('zoom')){
    const z=$('big');box.scrollLeft=fx*z.clientWidth-box.clientWidth/2;box.scrollTop=fy*z.clientHeight-box.clientHeight/2;
  }
};
const compare=on=>{if(shown)$('big').src=on?shown.before:shown.after};
$('compare').onpointerdown=()=>compare(true);
for(const ev of ['pointerup','pointercancel','pointerleave'])$('compare').addEventListener(ev,()=>compare(false));
$('compare').oncontextmenu=e=>e.preventDefault();
$('oneJpg').onclick=async()=>save(await blobOf(shown.out),fileName()+'.jpg');
$('onePdf').onclick=async()=>{
  try{save(await makePdf([{out:shown.out}]),fileName()+'.pdf')}
  catch(e){console.error(e);$('viewerHint').textContent='PDF failed. Check your connection.'}
};

/* ---------- live camera ---------- */
const video=document.createElement('video');video.muted=true;video.playsInline=true;
const live=$('live');
let stream=null,timer=0,quad=null,stable=0,armed=true,torchOn=false,session=0;
function frame(){const c=mk(video.videoWidth,video.videoHeight);ctx(c).drawImage(video,0,0);return c}
function paint(){
  if(!stream)return;
  if(video.videoWidth){
    if(live.width!==video.videoWidth){live.width=video.videoWidth;live.height=video.videoHeight}
    const x=live.getContext('2d');x.drawImage(video,0,0);
    if(quad){
      x.beginPath();quad.forEach((p,i)=>x[i?'lineTo':'moveTo'](...p));x.closePath();
      x.fillStyle='rgba(45,212,191,.22)';x.fill();
      x.strokeStyle='#2dd4bf';x.lineWidth=live.width/150;x.stroke();
    }
  }
  requestAnimationFrame(paint);
}
function watch(id){
  if(!stream||id!==session)return;
  if(video.videoWidth&&window.cv&&window.cv.Mat){
    const k=Math.min(1,420/Math.max(video.videoWidth,video.videoHeight)),small=mk(Math.round(video.videoWidth*k),Math.round(video.videoHeight*k));
    ctx(small).drawImage(video,0,0,small.width,small.height);
    const found=detectCV(small,420),q=found&&found.map(p=>[p[0]/k,p[1]/k]);
    const same=q&&quad&&q.every((p,i)=>dist(p,quad[i])<video.videoWidth*.02);
    stable=same?stable+1:0;
    if(!q||(quad&&!same))armed=true; // page moved or removed: ready for next
    quad=q;
    $('hint').textContent=!q?'Point the camera at a document':!armed?'Captured. Show the next page':'Hold still...';
    if($('auto').checked&&armed&&stable>=5)capture();
  }
  timer=setTimeout(()=>watch(id),180);
}
let shooting=false;
async function still(){
  if(!window.ImageCapture)return null;
  try{
    const shot=new ImageCapture(stream.getVideoTracks()[0]).takePhoto();
    const blob=await Promise.race([shot,new Promise((_,no)=>setTimeout(()=>no(new Error('timeout')),3000))]);
    return await loadImage(blob);
  }catch(e){return null}
}
async function capture(){
  if(!video.videoWidth||shooting)return;
  shooting=true;armed=false;stable=0;
  const id=session,ready=()=>window.cv&&window.cv.Mat;
  const preview=frame(),seen=quad&&quad.map(p=>[...p]);
  try{
    const photo=await still();
    let src=preview,q=null;
    if(photo&&ready()){const found=detectCV(photo,600);if(found){src=photo;q=found}}
    q=q||(ready()&&detectCV(preview,600))||seen||full(preview);
    addPage(src,q.map(p=>[...p]));
    if(id===session)$('hint').textContent='Page '+pages.length+' captured';
    if(navigator.vibrate)navigator.vibrate(60);
  }catch(e){console.error(e);$('hint').textContent='Capture failed. Try again.'}
  shooting=false;
}
function stopCamera(){
  session++;clearTimeout(timer);
  if(stream)stream.getTracks().forEach(t=>t.stop());
  stream=null;quad=null;torchOn=false;video.srcObject=null;$('camera').hidden=true;
}
$('liveBtn').onclick=async()=>{
  if(stream)return;
  $('liveBtn').disabled=true;say('Starting camera...');
  try{
    stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:2560},height:{ideal:1440}}});
    video.srcObject=stream;await video.play();
    $('camera').hidden=false;armed=true;stable=0;say('');
    const track=stream.getVideoTracks()[0];
    $('torch').hidden=!(track.getCapabilities&&track.getCapabilities().torch);
    const id=++session;paint();
    $('hint').textContent='Loading edge detection...';
    const ok=await loadCV();
    if(!ok)$('hint').textContent='Auto detection unavailable. Tap Capture.';
    watch(id);
  }catch(e){console.error(e);stopCamera();say('Camera not available. Allow camera access (HTTPS needed) or use Import images.')}
  $('liveBtn').disabled=false;
};
$('snap').onclick=capture;
$('camDone').onclick=stopCamera;
$('torch').onclick=()=>{torchOn=!torchOn;stream.getVideoTracks()[0].applyConstraints({advanced:[{torch:torchOn}]}).catch(()=>{})};
document.addEventListener('visibilitychange',()=>{if(document.hidden&&stream)stopCamera()});

/* ---------- export ---------- */
const blobOf=c=>new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(new Error('encode failed')),'image/jpeg',.93));
const fileName=()=>($('docName').value.trim()||'scan').replace(/[\\/:*?"<>|]+/g,' ');
function save(blob,name){
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
async function makePdf(list=pages){
  const doc=await PDFLib.PDFDocument.create(),layout=$('layout').value,A4=[595.28,841.89];
  let pg;
  for(let i=0;i<list.length;i++){
    const img=await doc.embedJpg(await (await blobOf(list[i].out)).arrayBuffer());
    if(layout==='fit'){
      const w=img.width*72/200,h=img.height*72/200;
      doc.addPage([w,h]).drawImage(img,{x:0,y:0,width:w,height:h});
    }else if(layout==='id'){
      if(i%2===0)pg=doc.addPage(A4);
      const k=243/Math.max(img.width,img.height),w=img.width*k,h=img.height*k; // 85.6 mm card
      pg.drawImage(img,{x:(A4[0]-w)/2,y:(i%2?500:700)-h/2,width:w,height:h});
    }else{
      const size=img.width>img.height?[A4[1],A4[0]]:A4;
      const k=Math.min((size[0]-36)/img.width,(size[1]-36)/img.height),w=img.width*k,h=img.height*k;
      doc.addPage(size).drawImage(img,{x:(size[0]-w)/2,y:(size[1]-h)/2,width:w,height:h});
    }
  }
  return new Blob([await doc.save()],{type:'application/pdf'});
}
const actions=['pdfBtn','shareBtn','jpgBtn','saveBtn','newBtn','ocrBtn','spdfBtn'];
async function run(msg,fn){
  actions.forEach(i=>$(i).disabled=true);say(msg);
  try{say((await fn())||'Done.')}
  catch(e){console.error(e);say('Something went wrong. Check your connection and try again.')}
  actions.forEach(i=>$(i).disabled=false);
}
$('pdfBtn').onclick=()=>run('Creating PDF...',async()=>save(await makePdf(),fileName()+'.pdf'));
$('shareBtn').onclick=()=>run('Preparing...',async()=>{
  const file=new File([await makePdf()],fileName()+'.pdf',{type:'application/pdf'});
  if(navigator.canShare&&navigator.canShare({files:[file]})){
    try{await navigator.share({files:[file]})}catch(e){if(e.name==='AbortError')return '';save(file,file.name);return 'Sharing failed, PDF downloaded.'}
  }else{save(file,file.name);return 'Sharing not supported here, PDF downloaded.'}
});
$('jpgBtn').onclick=()=>run('Saving...',async()=>{for(let i=0;i<pages.length;i++)save(await blobOf(pages[i].out),fileName()+'-'+(i+1)+'.jpg')});

/* ---------- text recognition ---------- */
async function ocr(wantPdf){
  await script(CDN+'tesseract.js@5.1.1/dist/tesseract.min.js');
  const worker=await Tesseract.createWorker($('lang').value),res=[];
  try{
    await worker.setParameters({user_defined_dpi:'300'});
    for(let i=0;i<pages.length;i++){
      say('Reading page '+(i+1)+' of '+pages.length+' (first time takes longer)...');
      const p=pages[i];
      let input=wantPdf?p.out:filter(warp(p.src,p.q),'gray'); // clean grayscale reads best
      const k=1800/input.width;
      if(!wantPdf&&k>1){const up=mk(1800,Math.round(input.height*k));ctx(up).drawImage(input,0,0,up.width,up.height);input=up}
      res.push((await worker.recognize(input,wantPdf?{pdfTitle:fileName()}:{},{text:true,pdf:wantPdf})).data);
    }
  }finally{await worker.terminate()}
  return res;
}
$('ocrBtn').onclick=()=>run('Loading text recognition...',async()=>{
  const r=await ocr(false);$('text').value=r.map(d=>d.text).join('\n\n');$('text').hidden=$('copyBtn').hidden=false;
});
$('spdfBtn').onclick=()=>run('Loading text recognition...',async()=>{
  const r=await ocr(true),out=await PDFLib.PDFDocument.create();
  for(const d of r){
    const one=await PDFLib.PDFDocument.load(new Uint8Array(d.pdf));
    (await out.copyPages(one,one.getPageIndices())).forEach(p=>out.addPage(p));
  }
  save(new Blob([await out.save()],{type:'application/pdf'}),fileName()+'-searchable.pdf');
});
$('copyBtn').onclick=()=>navigator.clipboard.writeText($('text').value).then(()=>say('Copied.'),()=>say('Select the text and copy it manually.'));

/* ---------- My documents (saved in this browser with IndexedDB) ---------- */
let dbp=null;
const db=()=>dbp||(dbp=new Promise((ok,no)=>{
  const r=indexedDB.open('toolnest-scanner',1);
  r.onupgradeneeded=()=>r.result.createObjectStore('docs',{keyPath:'id'});
  r.onsuccess=()=>ok(r.result);r.onerror=()=>{dbp=null;no(r.error)};
}));
async function store(mode,fn){
  const d=await db();
  return new Promise((ok,no)=>{
    const t=d.transaction('docs',mode),req=fn(t.objectStore('docs'));
    t.oncomplete=()=>ok(req.result);t.onerror=t.onabort=()=>no(t.error);
  });
}
async function list(){
  let docs=[];try{docs=await store('readonly',s=>s.getAll())}catch(e){return}
  $('library').hidden=!docs.length;
  const ul=$('docs');ul.textContent='';
  docs.sort((a,b)=>b.time-a.time).forEach(d=>{
    const li=document.createElement('li'),name=document.createElement('span');
    name.textContent=d.name+' ('+d.pages.length+' pages, '+new Date(d.time).toLocaleDateString()+')';
    const btn=(t,fn)=>{const b=document.createElement('button');b.textContent=t;b.onclick=fn;return b};
    li.append(name,btn('Open',()=>openDoc(d)),btn('Delete',async()=>{
      if(!confirm('Delete "'+d.name+'"?'))return;
      await store('readwrite',s=>s.delete(d.id));if(docId===d.id){docId=null;dirty=true}list();
    }));
    ul.append(li);
  });
}
async function openDoc(d){
  if(dirty&&pages.length&&!confirm('Discard unsaved changes?'))return;
  say('Opening...');
  try{
    const loaded=[];
    for(const p of d.pages){const page={src:await loadImage(p.src),q:p.q,mode:p.mode,adj:p.adj};process(page);loaded.push(page)}
    pages=loaded;docId=d.id;dirty=false;$('docName').value=d.name;render();say('');scrollTo(0,0);
  }catch(e){console.error(e);say('Could not open this document.')}
}
$('saveBtn').onclick=()=>run('Saving...',async()=>{
  const saved=[];
  for(const p of pages)saved.push({src:await blobOf(p.src),q:p.q,mode:p.mode,adj:p.adj});
  docId=docId||Date.now().toString(36);
  await store('readwrite',s=>s.put({id:docId,name:fileName(),time:Date.now(),pages:saved}));
  dirty=false;list();return 'Saved in this browser. Clearing browser data will remove it.';
});
$('newBtn').onclick=()=>{
  if(dirty&&!confirm('Discard unsaved changes?'))return;
  pages=[];docId=null;dirty=false;$('docName').value='My scan';$('text').hidden=$('copyBtn').hidden=true;render();
};
$('docName').oninput=()=>{dirty=true};
addEventListener('beforeunload',e=>{if(dirty&&pages.length)e.preventDefault()});
list();
})();
