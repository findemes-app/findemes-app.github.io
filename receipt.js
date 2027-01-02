import {amountValue,setAmount} from "./amounts.js?v=1";
import {todayISO} from "./dateUtils.js?v=15";

const controls=()=>
  '<style>'+
  '.fd-scan{display:grid;gap:8px;color:var(--text);font-size:.91rem;min-width:0}'+
  '.fd-scan [hidden],.fd-scan :is([data-message],[data-possible],[data-options]):empty,.fd-scan input[type=file],'+
  '[data-scan-state=busy]>:not(.fd-scan),[data-scan-state=review]>label,[data-scan-state=review]>[data-fields]>summary{display:none!important}'+
  '.fd-scan button.ghost-btn{color:var(--primary);background:var(--surface-soft);padding:5px 7px;min-height:45px;font-size:.91rem}'+
  '.fd-scan .fd-pickers{display:grid;gap:9px;grid-template-columns:repeat(3,minmax(0,1fr))}'+
  '.fd-scan .fd-row{display:flex;align-items:center;gap:9px;flex-wrap:wrap;justify-content:flex-start}'+
  '.fd-scan .fd-link{color:var(--primary);background:none;padding:6px 2px;font-size:.88rem;font-weight:700;min-height:40px}'+
  '.fd-scan .fd-preview{display:block;max-width:100%;max-height:55vh;object-fit:contain;margin:auto}'+
  '.fd-scan [data-message]{color:var(--muted-strong);line-height:1.4}'+
  '.fd-scan [data-possible]{color:var(--danger);line-height:1.4}'+
  '.fd-scan [data-progress]{display:flex;align-items:center;gap:10px;justify-content:space-between}'+
  '.fd-scan [data-progress]>span{overflow-wrap:anywhere}'+
  '[data-scan-state=review] [data-fields]>.form-stack{gap:9px}'+
  '.fd-app .modal-card:has([data-scan-state=review]) .modal-head{margin-bottom:0}'+
  '@media (min-width:375px){[data-scan-state=review] .two-col{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}[data-scan-state=review] .two-col label{min-width:0}}'+
  '[data-scan-state=review] .two-col :is(input,select){width:100%;min-width:0;padding-inline:5px!important}'+
  '[data-scan-state=review] .two-col input[type=date]{appearance:none}'+
  '[data-scan-state=review] :is([data-options] button,[data-pages] button){min-width:44px}'+
  '[data-scan-state=review] [data-pages]{justify-content:space-between}'+
  '[data-scan-state=review] label{gap:5px}'+
  '[data-scan-state=review] :is(input:not([type=checkbox]),select){min-height:46px;padding:10px}'+
  '[data-scan-state=review] input[name=amount]{font-size:1.4rem;font-weight:700;letter-spacing:-.02em}'+
  '</style>'+
  '<div class="fd-pickers">'+
  '<button type="button" class="ghost-btn" data-camera>Foto</button>'+
  '<button type="button" class="ghost-btn" data-file>Imagen</button><button type="button" class="ghost-btn" data-pdf>PDF</button></div>'+
  '<input type="file" hidden data-lens accept="image/*" capture="environment" aria-label="Sacar foto del comprobante">'+
  '<input type="file" hidden data-upload accept="image/*,.heic,.heif" aria-label="Elegir imagen"><input type="file" hidden data-doc accept="application/pdf,.pdf" aria-label="Importar PDF">'+
  '<div data-progress role="status" hidden><span></span><button type="button" class="fd-link" data-cancel>Cancelar</button></div>'+
  '<div data-review hidden><div class="fd-row">'+
  '<button type="button" class="fd-link" data-view aria-expanded="false">Ver original</button>'+
  '<button type="button" class="fd-link" data-turn>Girar</button>'+
  '<button type="button" class="fd-link" data-reset style="margin-left:auto">Volver</button></div>'+
  '<div data-pages class="fd-row" hidden><button type="button" class="ghost-btn" data-prev aria-label="Página anterior">‹</button>'+
  '<span></span><button type="button" class="ghost-btn" data-next aria-label="Página siguiente">›</button></div>'+
  '<img class="fd-preview" hidden alt="Comprobante elegido"></div>'+
  '<button type="button" class="ghost-btn" data-action="seed-bill" hidden>Agendar factura sin pagar</button>'+
  '<div data-message role="status"></div><div data-options class="fd-row"></div><div data-possible role="alert"></div>';

export function setupReceipt(root,state){
  const form=root.querySelector('form[data-form="expense"][data-id=""]');
  if(!form)return;
  const f=form.elements,fields=form.querySelector("[data-fields]"),card=form.closest(".modal-card");
  const title=card.querySelector("h2"),initial=title.textContent;
  const panel=document.createElement("div");
  panel.className="fd-scan";panel.innerHTML=controls();
  form.prepend(panel);
  const el=selector=>panel.querySelector(selector);
  const message=el("[data-message]"),options=el("[data-options]"),possible=el("[data-possible]");
  const image=el("img"),view=el("[data-view]"),progress=el("[data-progress]");
  const submit=form.querySelector("button[type=submit]");
  const format=c=>"$ "+(c/100).toLocaleString("es-AR",{minimumFractionDigits:c%100?2:0,maximumFractionDigits:2});
  let controller,draft,source,page=1,turn=0;
  const reviewing=()=>form.dataset.scanState==="review";
  const refresh=()=>f.amount.dispatchEvent(new Event("input",{bubbles:true}));
  const stop=()=>{controller?.abort();controller=null;};
  const duplicate=()=>{
    const cents=Math.round(Number(amountValue(f.amount))*100);
    return reviewing()&&cents>0&&state.movements.some(m=>m.type==="expense"&&m.date===f.date.value&&Math.round(m.amount*100)===cents);
  };
  function warning(){
    possible.textContent=duplicate()?"Ya hay un gasto por ese monto en esa fecha.":"";
  }
  function mode(name){
    form.dataset.scanState=name;
    const busy=name==="busy",review=name==="review";
    submit.disabled=busy;
    el(".fd-pickers").hidden=busy||review;
    progress.hidden=!busy;
    el("[data-review]").hidden=!review;
    title.textContent=review?"Revisá el gasto":initial;
    image.hidden=true;view.setAttribute("aria-expanded","false");
    view.textContent="Ver original";
    card.scrollTop=0;
  }
  function restore(){
    stop();source=null;page=1;turn=0;
    image.removeAttribute("src");
    options.replaceChildren();message.textContent=possible.textContent="";
    mode("idle");el('[data-action=seed-bill]').hidden=true;
    if(draft){
      for(const [key,value] of Object.entries(draft.values))f[key].value=value;
      f.paymentMethod.options[0].textContent=draft.prompt;
      f.recurringEnabled.checked=draft.recurring;
      f.category.required=!f.newCategory.value.trim();
      fields.open=draft.open;
      fields.querySelector("details").open=draft.more;
      f.amount.setCustomValidity(draft.error);
      form.querySelector("[data-quick-status]").textContent=draft.hint;
      draft=null;refresh();
    }
  }
  function remember(){
    const keys=["amount","category","description","date","paymentMethod","quick","note","frequency","newCategory"];
    draft={prompt:f.paymentMethod.options[0].textContent,values:Object.fromEntries(keys.map(key=>[key,f[key].value])),recurring:f.recurringEnabled.checked,
      open:fields.open,more:fields.querySelector("details").open,error:f.amount.validity.customError?f.amount.validationMessage:"",
      hint:form.querySelector("[data-quick-status]").textContent};
  }
  function review({result,thumb,pdf,pages,fields:metadata}){
    if(result.blocked){restore();message.textContent=result.reason;return;}
    if(!draft)remember();
    mode("review");
    image.src=thumb;
    view.textContent="Ver "+result.kind.toLowerCase();
    el("[data-turn]").hidden=pdf;
    el("[data-pages]").hidden=pages<=1;
    el("[data-pages] span").textContent="Página "+page+" de "+pages;
    el("[data-prev]").disabled=page<=1;el("[data-next]").disabled=page>=pages;
    f.quick.value=f.newCategory.value=f.note.value="";
    f.recurringEnabled.checked=false;f.frequency.value="monthly";
    f.category.required=true;
    f.category.value=result.category;f.description.value=result.description;
    const seed=el("[data-action=seed-bill]");
    seed.hidden=!(metadata?.service||metadata?.due||result.category==="Servicios"||result.category==="Impuestos");
    seed.dataset.due=metadata?.due||"";
    if(metadata?.service)f.description.value=metadata.name;
    f.paymentMethod.options[0].textContent="Elegí medio";
    f.paymentMethod.value=result.method;f.date.value=result.date;
    fields.open=true;fields.querySelector("details").open=false;
    message.textContent=!result.date?"Confirmá la fecha del gasto. "+(result.reason||""):result.reason;
    setAmount(f.amount,result.cents?result.cents/100:"");
    refresh();
    for(const cents of result.options){
      const choice=document.createElement("button");
      choice.type="button";choice.className="ghost-btn";choice.textContent=format(cents);
      choice.onclick=()=>{setAmount(f.amount,cents/100);refresh();};
      options.append(choice);
    }
    warning();
  }
  async function read(file,selectedPage=1,rotation=0){
    stop();source=file;page=selectedPage;turn=rotation;
    const ac=controller=new AbortController();
    const valid=()=>controller===ac&&form.isConnected;
    const report=text=>{if(valid())progress.querySelector("span").textContent=text;};
    const fail=text=>{if(valid()){restore();message.textContent=text;}};
    const timer=setTimeout(()=>fail("La lectura tardó demasiado. Probá con una foto más cerca."),85000);
    message.textContent=possible.textContent="";options.replaceChildren();
    mode("busy");report("Abriendo comprobante…");
    let ReadError;
    try{
      const reader=await import("./receiptReader.js?v=25");
      ReadError=reader.ReadError;
      if(!valid())return;
      const data=await reader.readReceipt(file,{signal:ac.signal,report,page,turn,today:todayISO(),currency:state.settings.currency});
      if(valid())review(data);
    }catch(e){
      fail(ReadError&&e instanceof ReadError?e.message:"No pude leerlo. Probá otra foto o cargalo a mano.");
    }finally{
      clearTimeout(timer);
      if(controller===ac)controller=null;
    }
  }
  for(const [button,selector] of [["[data-camera]","[data-lens]"],["[data-file]","[data-upload]"],["[data-pdf]","[data-doc]"]]){
    const input=el(selector);
    el(button).onclick=()=>input.click();
    input.onchange=()=>{
      const file=input.files?.[0];input.value="";
      if(file)read(file);
    };
  }
  el("[data-cancel]").onclick=el("[data-reset]").onclick=restore;
  el("[data-turn]").onclick=()=>read(source,1,(turn+1)%4);
  el("[data-prev]").onclick=()=>read(source,page-1);
  el("[data-next]").onclick=()=>read(source,page+1);
  view.onclick=()=>{image.hidden=!image.hidden;view.setAttribute("aria-expanded",String(!image.hidden));view.textContent=image.hidden?"Ver original":"Ocultar original";};
  form.addEventListener("input",event=>{
    if(!reviewing())return;
    if(event.target===f.amount&&f.amount.value){options.replaceChildren();message.textContent="";}
    warning();
  });
  form.addEventListener("submit",event=>{
    if(controller||!form.isConnected||(duplicate()&&!confirm("Ya hay un gasto por ese monto en esa fecha. ¿Guardar otro igual?"))){
      event.preventDefault();event.stopImmediatePropagation();
    }
  });
  return ()=>{stop();source=null;image.removeAttribute("src");};
}
