import {documentFields} from "./receiptParser.js?v=25";
import {parseReceipt} from "./receiptParser.js?v=25";

// Sólo se solicitan estos recursos públicos e inmutables. Nunca se envía un archivo o su texto.
// Tesseract.js Core y PDF.js (Apache 2.0), @tesseract.js-data/spa (MIT).
const assets={
  simd:["tesseract.js-core@7.0.0/tesseract-core-simd-lstm.wasm.js","xYtGpMeWwLivzPd1kdW4dbaJa0XUArvOjKpvU2JEezg="],
  basic:["tesseract.js-core@7.0.0/tesseract-core-lstm.wasm.js","7vX4svjiDhUGgLIK2uxKYLq6/uOtvoqUWDyB/uRuhoA="],
  spanish:["@tesseract.js-data/spa@1.0.0/4.0.0_best_int/spa.traineddata.gz","QL5S+XtdTrdGAHPcH5TNVGsnFQMzwL+FTtfnEy22vOs="],
  pdf:["pdfjs-dist@5.6.205/legacy/build/pdf.min.mjs","DSnEhx7/C3LziWgl8mc93337zPgVpwlaXRT1qmj6sOU="],
  pdfworker:["pdfjs-dist@5.6.205/legacy/build/pdf.worker.min.mjs","f8RCwmjRB9ZWdVJSzzjEIqiOglt/DKqsal9YNk3/QXk="]
};
export class ReadError extends Error {}
function active(signal){if(signal.aborted)throw new DOMException("Cancelado","AbortError");}

async function asset(id,signal){
  const [path,checksum]=assets[id];
  const key="https://cdn.jsdelivr.net/npm/"+path;
  let cache;
  try{cache=await caches.open("fd-reader-v1");}catch{}
  for(const url of [null,key,"https://unpkg.com/"+path]){
    active(signal);
    const request=new AbortController(),stop=()=>request.abort();
    signal.addEventListener("abort",stop,{once:true});
    const timer=setTimeout(stop,25000);
    try{
      const res=url?await fetch(url,{signal:request.signal,credentials:"omit",referrerPolicy:"no-referrer"}):await cache?.match(key);
      if(!res?.ok)continue;
      const bytes=await res.arrayBuffer();
      const hash=await crypto.subtle.digest("SHA-256",bytes);
      if(btoa(String.fromCharCode(...new Uint8Array(hash)))!==checksum)continue;
      if(url&&cache)try{await cache.put(key,new Response(bytes));}catch{}
      return bytes;
    }catch{active(signal);}
    finally{clearTimeout(timer);signal.removeEventListener("abort",stop);}
  }
  throw new ReadError("No pude cargar el lector. Revisá la conexión y reintentá.");
}

const scriptURL=parts=>URL.createObjectURL(new Blob(parts,{type:"text/javascript"}));
function canvas(w,h){
  const c=document.createElement("canvas");
  c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h));return c;
}
function scale(w,h){
  if(!(w>0&&h>0&&Number.isFinite(w*h)))throw new ReadError("No pude abrir la imagen.");
  return Math.min(3100/Math.max(w,h),Math.sqrt(2350000/(w*h)),1600/Math.min(w,h),3);
}
const dispose=c=>{if(c)c.width=c.height=1;};
function preview(c){
  const ratio=Math.min(1,1100/Math.max(c.width,c.height));
  const small=canvas(c.width*ratio,c.height*ratio);
  small.getContext("2d").drawImage(c,0,0,small.width,small.height);
  const src=small.toDataURL("image/jpeg",.86);
  dispose(small);
  return src;
}

async function imageCanvas(file,turn,signal){
  const img=new Image(),src=URL.createObjectURL(file);
  try{
    img.src=src;
    try{await img.decode();}catch{
      throw new ReadError("No pude abrir esa foto. Probá con JPG, PNG o una captura.");
    }
    active(signal);
    const w=img.naturalWidth,h=img.naturalHeight;
    if(w*h>55000000)throw new ReadError("Recortá la foto para que se vea solo el comprobante.");
    const k=scale(w,h),c=turn%2?canvas(h*k,w*k):canvas(w*k,h*k);
    const ctx=c.getContext("2d",{willReadFrequently:true});
    ctx.fillStyle="#fff";ctx.fillRect(0,0,c.width,c.height);
    ctx.translate(c.width/2,c.height/2);ctx.rotate(turn*Math.PI/2);
    ctx.drawImage(img,-w*k/2,-h*k/2,w*k,h*k);
    return c;
  }finally{URL.revokeObjectURL(src);img.removeAttribute("src");}
}

// Normalizar sombras con el promedio local, sin reservar una segunda imagen RGBA.
function enhance(c){
  const w=c.width,h=c.height,ctx=c.getContext("2d",{willReadFrequently:true});
  const pixels=ctx.getImageData(0,0,w,h),p=pixels.data;
  const stride=w+1,integral=new Uint32Array((h+1)*stride);
  let dark=0;
  for(let i=0;i<p.length;i+=4){
    p[i]=(p[i]*77+p[i+1]*150+p[i+2]*29)>>8;
    if(p[i]<100)dark++;
  }
  const inverse=dark>w*h*.64;
  for(let y=0;y<h;y++){
    let sum=0;
    for(let x=0;x<w;x++){
      const i=y*w+x;
      if(inverse)p[i*4]=255-p[i*4];
      sum+=p[i*4];
      integral[(y+1)*stride+x+1]=sum+integral[y*stride+x+1];
    }
  }
  const r=Math.max(22,Math.round(w/22));
  for(let y=0;y<h;y++){
    const top=Math.max(0,y-r),bottom=Math.min(h,y+r+1);
    for(let x=0;x<w;x++){
      const i=(y*w+x)*4,left=Math.max(0,x-r),right=Math.min(w,x+r+1);
      const mean=(integral[bottom*stride+right]-integral[bottom*stride+left]-
        integral[top*stride+right]+integral[top*stride+left])/((right-left)*(bottom-top));
      p[i]=p[i+1]=p[i+2]=Math.min(255,Math.max(0,255+(p[i]-mean+5)*2.15));
    }
  }
  ctx.putImageData(pixels,0,0);
}

// Se ejecuta en un worker descartable, sin acceso al DOM ni al estado de la cuenta.
function ocrWorker(){
  self.onmessage=async({data:{language,picture}})=>{
    try{
      const mod=await TesseractCore({TesseractProgress:n=>self.postMessage({progress:n})});
      mod.FS.writeFile("/spa.traineddata",new Uint8Array(language));
      const api=new mod.TessBaseAPI();
      if(api.Init(null,"spa",1)!==0)throw Error();
      mod.FS.writeFile("/input",new Uint8Array(picture));
      api.SetVariable("user_defined_dpi","250");
      api.SetVariable("tessedit_pageseg_mode","3");
      if(api.SetImageFile(1,0)===1)throw Error();
      api.FindLines();
      const angle=api.GetGradient();
      api.SetVariable("tessedit_pageseg_mode","6");
      const tilt=Math.abs(angle)>.005&&Math.abs(angle)<.32?angle:0;
      if(api.SetImageFile(1,tilt)===1)throw Error();
      api.Recognize(null);
      const words=api.GetTSVText();
      self.postMessage({words});
    }catch{self.postMessage({failed:true});}
  };
}

function linesFromWords(words){
  const lines=new Map();
  for(const row of words.split("\n")){
    const cells=row.split("\t");
    if(cells[0]!=="5"||!cells[11]?.trim())continue;
    const key=cells.slice(1,5).join("/");
    if(!lines.has(key))lines.set(key,{text:"",quality:100});
    const line=lines.get(key);
    line.text+=" "+cells[11];
    if(/\d/.test(cells[11]))line.quality=Math.min(line.quality,Number(cells[10])||0);
  }
  return [...lines.values()];
}

async function ocr(c,signal,report){
  if(!self.DecompressionStream||!self.WebAssembly)throw new ReadError("Actualizá el navegador para leer fotos.");
  report("Preparando el lector…");
  const simd=WebAssembly.validate(new Uint8Array([0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,10,1,8,0,65,0,253,15,253,98,11]));
  const [engine,compressed]=await Promise.all([asset(simd?"simd":"basic",signal),asset("spanish",signal)]);
  active(signal);
  report("Leyendo el comprobante…");
  const language=await new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  enhance(c);
  const blob=await new Promise(resolve=>c.toBlob(resolve,"image/png"));
  const picture=await blob.arrayBuffer();
  active(signal);
  const url=scriptURL([engine,"\n;(",ocrWorker.toString(),")();"]);
  let worker,stop;
  try{
    worker=new Worker(url);
    return await new Promise((resolve,reject)=>{
      stop=()=>reject(new DOMException("Cancelado","AbortError"));
      signal.addEventListener("abort",stop,{once:true});
      worker.onerror=()=>reject(new Error("lector"));
      worker.onmessage=({data})=>{
        if(data.failed)return reject(new Error("ocr"));
        if(typeof data.words==="string")return resolve(linesFromWords(data.words));
        if(data.progress>30)report("Leyendo… "+Math.min(99,Math.round((data.progress-30)/.7))+" %");
      };
      worker.postMessage({language,picture},[language,picture]);
    });
  }finally{
    if(stop)signal.removeEventListener("abort",stop);
    worker?.terminate();URL.revokeObjectURL(url);
  }
}

let pdfLibrary;
async function loadPDF(signal){
  if(pdfLibrary)return pdfLibrary;
  const [src,worker]=await Promise.all([asset("pdf",signal),asset("pdfworker",signal)]);
  active(signal);
  const url=scriptURL([src]);
  try{
    const pdf=await import(url);
    pdf.GlobalWorkerOptions.workerSrc=scriptURL([worker]);
    pdfLibrary=pdf;
    return pdf;
  }finally{URL.revokeObjectURL(url);}
}

// Reunir las columnas de una misma línea visual, incluso si el PDF dibujó primero todos los precios.
function pdfRows(items,pdf,view){
  const words=items.filter(t=>t.str?.trim()).map(t=>{
    const m=pdf.Util.transform(view.transform,t.transform);
    return {x:m[4],y:m[5],height:Math.hypot(m[2],m[3]),text:t.str};
  }).sort((a,b)=>a.y-b.y);
  const groups=[];
  for(const word of words){
    const prev=groups[groups.length-1];
    if(prev&&Math.abs(prev.y-word.y)<Math.max(2,Math.min(word.height,prev.height)*.48))
      prev.items.push(word);
    else groups.push({...word,items:[word]});
  }
  return groups.map(g=>g.items.sort((a,b)=>a.x-b.x).map(i=>i.text).join(" ")).join("\n");
}

async function pdfPage(file,page,signal,card){
  const pdf=await loadPDF(signal);
  const data=new Uint8Array(await file.arrayBuffer());
  active(signal);
  const task=pdf.getDocument({data,isEvalSupported:false,useWorkerFetch:false,useWasm:false,
    enableXfa:false,disableFontFace:false,maxImageSize:24000000,verbosity:0});
  const stop=()=>task.destroy().catch(()=>{});
  signal.addEventListener("abort",stop,{once:true});
  try{
    const doc=await task.promise;
    const sheet=await doc.getPage(page);
    const normal=sheet.getViewport({scale:1});
    const text=pdfRows((await sheet.getTextContent()).items,pdf,normal);
    const extra=[];
    // Acotar memoria y trabajo en el celular. Para otras páginas queda el selector.
    if(card&&page===1){
      for(const n of new Set([2,3,doc.numPages])){
        if(n<=1||n>doc.numPages)continue;
        active(signal);
        const other=await doc.getPage(n);
        extra.push(pdfRows((await other.getTextContent()).items,pdf,other.getViewport({scale:1})).slice(0,60000));
        other.cleanup();
      }
    }
    const viewport=sheet.getViewport({scale:scale(normal.width,normal.height)});
    const c=canvas(viewport.width,viewport.height);
    await sheet.render({canvasContext:c.getContext("2d",{willReadFrequently:true}),viewport,annotationMode:0}).promise;
    return {c,text,extra,pages:doc.numPages};
  }catch(err){
    if(err.name==="PasswordException")throw new ReadError("El PDF tiene contraseña. Probá con una captura.");
    throw new ReadError("No pude leer el PDF. Probá con una captura.");
  }finally{
    signal.removeEventListener("abort",stop);
    if(!signal.aborted)await task.destroy().catch(()=>{});
  }
}

export async function readReceipt(file,{signal,report,today,currency,page=1,turn=0,mode=""}){
  if(!file.size||file.size>20*1024*1024)throw new ReadError("Elegí una foto o PDF de hasta 20 MB.");
  const start=new Uint8Array(await file.slice(0,16).arrayBuffer());
  const pdf=new TextDecoder().decode(start).startsWith("%PDF-");
  const image=(start[0]===255&&start[1]===216)||(start[0]===137&&start[1]===80)||
    ["RIFF","GIF8"].includes(String.fromCharCode(...start.slice(0,4)))||String.fromCharCode(...start.slice(4,8))==="ftyp";
  if(!pdf&&!image)throw new ReadError("Elegí una foto o un PDF.");
  active(signal);
  let c,text="",extra=[],pages=1;
  try{
    if(pdf){
      report("Abriendo PDF…");
      ({c,text,extra,pages}=await pdfPage(file,page,signal,mode==="card"));
    }else c=await imageCanvas(file,turn,signal);
    active(signal);
    const thumb=mode?"":preview(c);
    if(mode==="card"){
      const parse=source=>documentFields(source,"card",today,currency);
      const first=text.trim().length>=24?text:await ocr(c,signal,report);
      const base=parse(first);
      const sources=typeof first==="string"?first.split("\n"):first;
      const combined=extra.length?parse([...sources,...extra.flatMap(t=>["---",...t.split("\n")])]):base;
      if(!base.cents&&!combined.cents&&!combined.ambiguous&&!combined.foreign&&typeof first==="string"&&text.length<180){
        try{
          const image=parse(await ocr(c,signal,report));
          if(image.cents)return {fields:{...combined,...image,due:image.due||base.due,closing:image.closing||base.closing,name:base.name||image.name},pages};
        }catch{active(signal);}
      }
      return {fields:{...combined,name:base.name||combined.name,last4:base.last4||combined.last4},pages};
    }
    if(mode){
      const source=text.trim().length>=24?text:await ocr(c,signal,report);
      return {fields:documentFields(source,mode,today,currency),pages};
    }
    let result=text.trim()?parseReceipt(text,today,currency):null;
    if(!result){
      text=await ocr(c,signal,report);result=parseReceipt(text,today,currency);
    }else if(!result.cents&&!result.options.length&&!result.blocked&&!result.foreign){
      // Un PDF puede tener un encabezado de texto y un ticket como imagen.
      // Conservar la revisión manual cuando las dos capas no concuerdan.
      try{
        const layer=await ocr(c,signal,report);const read=parseReceipt(layer,today,currency);
        if(read.cents||read.options.length){
          if(read.cents&&text.trim().length>=60){
            read.options=[read.cents];read.cents=null;read.reason="¿Este es el monto que pagaste?";
          }
          result=read;text=layer;
        }
      }catch{active(signal);}
    }
    const fields=documentFields(text,"expense",today,currency);
    if(fields.transfer&&fields.name)result.description=fields.name;
    return {result,thumb,pdf,pages,fields};
  }finally{dispose(c);}
}
