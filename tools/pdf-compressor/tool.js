(()=>{
 const app=document.getElementById('toolApp'); if(!app)return;
 const $=id=>document.getElementById(id), fileInput=$('file'), run=$('run'), out=$('output'), info=$('fileInfo'), wrap=$('progressWrap'), bar=$('progressBar'), progressText=$('progressText');
 const levels={low:{dpi:145,quality:.84},medium:{dpi:110,quality:.70},high:{dpi:78,quality:.54}};
 let selected=null;
 const fmt=n=>{if(!Number.isFinite(n))return '—';const u=['B','KB','MB','GB'];let i=0;while(n>=1024&&i<u.length-1){n/=1024;i++}return `${n.toFixed(i?2:0)} ${u[i]}`};
 const show=(html,error=false)=>{out.innerHTML=html;out.className='output show'+(error?' error':' success')};
 const setProgress=(p,msg)=>{wrap.style.display='block';bar.style.width=`${Math.max(0,Math.min(100,p))}%`;progressText.textContent=msg};
 const download=(blob,name)=>{const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)};
 fileInput.addEventListener('change',()=>{selected=fileInput.files&&fileInput.files[0];out.className='output';wrap.style.display='none';if(!selected){info.textContent='Maximum recommended file size: 50 MB.';return}info.textContent=`${selected.name} · ${fmt(selected.size)}`;});
 run.addEventListener('click',async()=>{
  if(!selected){show('Please choose a PDF file first.',true);return}
  if(!/\.pdf$/i.test(selected.name)&&selected.type!=='application/pdf'){show('Please select a valid PDF file.',true);return}
  if(selected.size>50*1024*1024){show('This file is larger than 50 MB. Please try a smaller PDF to avoid browser memory issues.',true);return}
  if(!window.pdfjsLib||!window.PDFLib){show('A required PDF library could not load. Check your internet connection, refresh the page and try again.',true);return}
  run.disabled=true;run.textContent='Compressing…';out.className='output';
  try{
   pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
   const cfg=levels[$('level').value],data=new Uint8Array(await selected.arrayBuffer());
   setProgress(2,'Opening PDF…');
   const source=await pdfjsLib.getDocument({data, useSystemFonts:true}).promise;
   if(source.numPages>80)throw new Error('This PDF has more than 80 pages. Please split it into smaller files first.');
   const result=await PDFLib.PDFDocument.create();
   for(let i=1;i<=source.numPages;i++){
    setProgress(5+((i-1)/source.numPages)*88,`Compressing page ${i} of ${source.numPages}…`);
    const page=await source.getPage(i);let scale=cfg.dpi/72;const base=page.getViewport({scale:1});
    const maxDim=Math.max(base.width*scale,base.height*scale);if(maxDim>3600)scale*=3600/maxDim;
    const viewport=page.getViewport({scale});const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.ceil(viewport.width));canvas.height=Math.max(1,Math.ceil(viewport.height));
    const ctx=canvas.getContext('2d',{alpha:false});if(!ctx)throw new Error('Your browser could not create a canvas for this PDF.');
    ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);
    await page.render({canvasContext:ctx,viewport}).promise;
    const jpeg=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('Could not encode a PDF page.')),'image/jpeg',cfg.quality));
    const bytes=new Uint8Array(await jpeg.arrayBuffer());const embedded=await result.embedJpg(bytes);
    const outputPage=result.addPage([viewport.width/scale,viewport.height/scale]);outputPage.drawImage(embedded,{x:0,y:0,width:viewport.width/scale,height:viewport.height/scale});
    canvas.width=0;canvas.height=0;page.cleanup();
   }
   setProgress(96,'Building compressed PDF…');
   const pdfBytes=await result.save({useObjectStreams:true,addDefaultPage:false});const blob=new Blob([pdfBytes],{type:'application/pdf'});setProgress(100,'Done');
   const reduction=(1-blob.size/selected.size)*100;const reduced=reduction>0;
   const name=selected.name.replace(/\.pdf$/i,'')+'-compressed.pdf';
   show(`<strong>Compression complete!</strong><br>Original size: ${fmt(selected.size)}<br>New size: ${fmt(blob.size)}<br>${reduced?`Size reduced by ${reduction.toFixed(1)}%`:`Output is ${(Math.abs(reduction)).toFixed(1)}% larger than the original.`}<br><br><button class="btn" id="downloadPdf" type="button">Download compressed PDF</button><div style="margin-top:9px;font-size:11px;color:var(--muted)">Note: Pages were converted to images. Text is not selectable or searchable in this output.</div>`);
   $('downloadPdf').addEventListener('click',()=>download(blob,name));
  }catch(err){show((err&&err.message)||'Something went wrong while compressing this PDF. Please try another file.',true)}
  finally{run.disabled=false;run.textContent='Compress PDF'}
 });
})();
