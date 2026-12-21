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
  let W=Math.max(dist(q[0],q[1]),dist(q[3],q[2])),H=Math.max(dist(q[0],q[3]),dist(q[1],q[2]));
  const k=Math.min(1,2200/Math.max(W,H));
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
function background(c){
  const a=scaled(c,300),w=a.width,h=a.height,x=ctx(a);
  const im=x.getImageData(0,0,w,h),d=im.data,r=5;
  let data=d;
  for(const [dx,dy] of [[1,0],[0,1]]){ // separable max filter erases text
    const o=new Uint8ClampedArray(data);
    for(let y=0;y<h;y++)for(let i=0;i<w;i++)for(let k=0;k<3;k++){
      let m=0;
      for(let j=-r;j<=r;j++){
        const xx=Math.min(w-1,Math.max(0,i+j*dx)),yy=Math.min(h-1,Math.max(0,y+j*dy));
        m=Math.max(m,data[(yy*w+xx)*4+k]);
      }
      o[(y*w+i)*4+k]=m;
    }
    data=o;
  }
  x.putImageData(new ImageData(data,w,h),0,0);
  const big=mk(c.width,c.height),bx=ctx(big),pad=30;
  bx.drawImage(a,0,0,c.width,c.height);
  bx.filter='blur('+Math.round(Math.max(c.width,c.height)/120)+'px)';
  bx.drawImage(a,-pad,-pad,c.width+pad*2,c.height+pad*2);
  return bx.getImageData(0,0,c.width,c.height).data;
}
function filter(c,mode){
  if(mode==='orig')return c;
  const W=c.width,H=c.height,out=mk(W,H),o=ctx(out);o.drawImage(c,0,0);
  const im=o.getImageData(0,0,W,H),d=im.data,bg=background(c);
  for(let i=0;i<d.length;i+=4)for(let k=0;k<3;k++){
    const v=d[i+k]*255/Math.max(40,bg[i+k]);
    d[i+k]=(v-60)*255/178; // below 60 becomes black, above 238 white
  }
  if(mode!=='magic'){
    const g=new Uint8Array(W*H);
    for(let i=0;i<g.length;i++)g[i]=(d[i*4]*3+d[i*4+1]*6+d[i*4+2])/10;
    if(mode==='bw'){
      const S=new Float64Array((W+1)*(H+1)),r=Math.max(8,Math.round(W/60));
      for(let y=0;y<H;y++){let row=0;for(let x=0;x<W;x++){row+=g[y*W+x];S[(y+1)*(W+1)+x+1]=S[y*(W+1)+x+1]+row}}
      for(let y=0;y<H;y++)for(let x=0;x<W;x++){
        const x0=Math.max(0,x-r),x1=Math.min(W,x+r+1),y0=Math.max(0,y-r),y1=Math.min(H,y+r+1);
        const mean=(S[y1*(W+1)+x1]-S[y0*(W+1)+x1]-S[y1*(W+1)+x0]+S[y0*(W+1)+x0])/((x1-x0)*(y1-y0));
        const i=(y*W+x)*4,v=g[y*W+x];
        d[i]=d[i+1]=d[i+2]=(v<mean*.88||v<80)?0:255;
      }
    }else for(let i=0;i<g.length;i++)d[i*4]=d[i*4+1]=d[i*4+2]=g[i];
  }
  o.putImageData(im,0,0);
  return out;
}

/* ---------- pages ---------- */
function process(p){p.out=filter(warp(p.src,p.q),p.mode);p.thumb=scaled(p.out,400).toDataURL('image/jpeg',.75)}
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
  return scaled(img,2400);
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
view.onpointerup=view.onpointercancel=()=>{if(cur){cur.drag=null;draw()}};
function openEditor(page){
  cur={page,src:page.src,q:page.q.map(p=>[...p]),drag:null};
  $('filter').value=page.mode;$('editor').hidden=false;draw();draw();
}
const closeEditor=()=>{cur=null;$('editor').hidden=true;next()};
$('ok').onclick=()=>{
  $('ok').disabled=true;
  setTimeout(()=>{
    const p=cur.page;p.src=cur.src;p.q=cur.q;p.mode=$('filter').value;
    try{process(p);if(p.fresh){delete p.fresh;pages.push(p)}dirty=true;render()}
    catch(e){console.error(e);say('Could not process this page. Adjust the corners and try again.')}
    $('ok').disabled=false;closeEditor();
  },30);
};
$('cancel').onclick=closeEditor;
$('full').onclick=()=>{cur.q=full(cur.src);draw()};
$('redetect').onclick=async()=>{const c=cur,q=await detect(c.src);if(cur===c){c.q=q;draw()}};
$('rotate').onclick=()=>{
  const s=cur.src,c=mk(s.height,s.width),x=ctx(c);
  x.translate(c.width,0);x.rotate(Math.PI/2);x.drawImage(s,0,0);
  const q=cur.q.map(([a,b])=>[s.height-1-b,a]);
  cur.q=[q[3],q[0],q[1],q[2]];cur.src=c;draw();draw();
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
function capture(){
  if(!video.videoWidth)return;
  const src=frame(),q=(window.cv&&window.cv.Mat&&detectCV(src,600))||quad||full(src);
  armed=false;stable=0;
  addPage(src,q.map(p=>[...p]));
  $('hint').textContent='Page '+pages.length+' captured';
  if(navigator.vibrate)navigator.vibrate(60);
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
const blobOf=c=>new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(new Error('encode failed')),'image/jpeg',.9));
const fileName=()=>($('docName').value.trim()||'scan').replace(/[\\/:*?"<>|]+/g,' ');
function save(blob,name){
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
async function makePdf(){
  const doc=await PDFLib.PDFDocument.create(),layout=$('layout').value,A4=[595.28,841.89];
  let pg;
  for(let i=0;i<pages.length;i++){
    const img=await doc.embedJpg(await (await blobOf(pages[i].out)).arrayBuffer());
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
    for(const p of d.pages){const page={src:await loadImage(p.src),q:p.q,mode:p.mode};process(page);loaded.push(page)}
    pages=loaded;docId=d.id;dirty=false;$('docName').value=d.name;render();say('');scrollTo(0,0);
  }catch(e){console.error(e);say('Could not open this document.')}
}
$('saveBtn').onclick=()=>run('Saving...',async()=>{
  const saved=[];
  for(const p of pages)saved.push({src:await blobOf(p.src),q:p.q,mode:p.mode});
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
