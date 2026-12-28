import { icon } from "./icons.js?v=15";
import { filterMovements, money } from "./calculations.js?v=15";
import { formatDate, todayISO } from "./dateUtils.js?v=15";

export const MovementsList = ({ state }) => {
  const { movements, settings, filters } = state;
  const filtered = filterMovements(movements, filters);
  return `
    <section class="page-head">
      <div>
        <span class="eyebrow">${icon("list")} Historial</span>
        <h1>Movimientos</h1>
      </div>
      <button class="ghost-btn small" data-action="import-statement">${icon("upload")} Importar</button>
    </section>


    <section class="card filter-card">
      <div class="segmented">
        ${[
          ["all", "Todo"],
          ["today", "Hoy"],
          ["week", "Semana"],
          ["month", "Mes"],
          ["custom", "Rango"]
        ]
          .map(([value, label]) => `<button data-filter-period="${value}" class="${filters.period === value ? "active" : ""}">${label}</button>`)
          .join("")}
      </div>
      <div class="two-col ${filters.period === "custom" ? "" : "hidden"}">
        <label>Desde <input data-filter="from" type="date" value="${filters.from || todayISO()}" /></label>
        <label>Hasta <input data-filter="to" type="date" value="${filters.to || todayISO()}" /></label>
      </div>
      <details ${filters.category||filters.paymentMethod?"open":""}><summary>Más filtros</summary><div class="two-col">
        <label>Categoría
          <select data-filter="category">
            <option value="">Todas</option>
            ${settings.categories.map((category) => `<option value="${category}" ${filters.category === category ? "selected" : ""}>${category}</option>`).join("")}
          </select>
        </label>
        <label>Medio
          <select data-filter="paymentMethod">
            <option value="">Todos</option>
            ${settings.paymentMethods.map((method) => `<option value="${method}" ${filters.paymentMethod === method ? "selected" : ""}>${method}</option>`).join("")}
          </select>
        </label>
      </div></details>
    </section>

    <section class="movement-list">
      ${
        filtered.length
          ? filtered.map((item) => movementItem(item, settings.currency)).join("")
          : `<div class="empty">${icon("wallet")}<h3>No hay movimientos</h3><p>Probá con otro período o agregá un gasto.</p></div>`
      }
    </section>
  `;
};

const movementItem = (item, currency) => {
  const isExpense = item.type === "expense";
  return `
    <article class="movement ${isExpense ? "expense" : "income"}">
      <div class="movement-main">
        <span class="movement-icon">${icon(isExpense ? "arrowUp" : "arrowDown")}</span>
        <div>
          <strong>${item.description || item.category || "Movimiento"}</strong>
          <span>${formatDate(item.date)}${item.category ? ` · ${item.category}` : ""}${item.paymentMethod ? ` · ${item.paymentMethod}` : ""}</span>
          ${item.recurring?.enabled ? `<small>${icon("repeat")} ${item.recurring.paused ? "Recurrente pausado" : `Recurrente ${frequencyLabel(item.recurring.frequency)}`}</small>` : ""}
          ${item.note ? `<small>${icon("note")} ${item.note}</small>` : ""}
        </div>
      </div>
      <div class="movement-side">
        <strong>${isExpense ? "-" : "+"}${money(item.amount, currency)}</strong>
        <div class="icon-row">
          <button class="icon-btn small" data-action="open-note" data-id="${item.id}" aria-label="Nota">${icon("note")}</button>
          <button class="icon-btn small" data-action="edit-movement" data-id="${item.id}" aria-label="Editar">${icon("edit")}</button>
          <button class="icon-btn small danger" data-action="confirm-delete" data-id="${item.id}" aria-label="Eliminar">${icon("trash")}</button>
        </div>
      </div>
    </article>
  `;
};

const frequencyLabel = (value) => ({ daily: "diario", weekly: "semanal", monthly: "mensual" }[value] || "mensual");

// Lectura local de extractos. Ningún archivo se envía al servidor.
const canon=v=>String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
const safe=v=>String(v).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
function table(text,sep){
  const rows=[];let row=[],s="",quoted=false;
  for(let i=0;i<=text.length;i++){
    const c=text[i]??"\n";
    if(c==='"'&&(quoted||!s.trim())){
      if(quoted&&text[i+1]==='"'){s+='"';i++;}else quoted=!quoted;
    }else if(!quoted&&(c===sep||c==="\n"||c==="\r")){
      row.push(s.trim());s="";
      if(c!==sep){if(row.some(Boolean))rows.push(row);row=[];}
    }else s+=c;
    if(rows.length>5000||row.length>200)throw Error("Dividí el archivo en períodos más cortos.");
  }
  if(quoted)throw Error("Revisá las comillas del archivo.");
  return rows;
}
async function excel(bytes){
  const v=new DataView(bytes.buffer),u=i=>v.getUint16(i,true),n=i=>v.getUint32(i,true),decode=a=>new TextDecoder().decode(a);
  let end=bytes.length-22;
  while(end>=0&&n(end)!==0x06054b50)end--;
  if(end<0||u(end+10)>500)throw Error("Excel dañado o protegido.");
  const files=new Map();
  for(let i=0,p=n(end+16);i<u(end+10);i++){
    if(n(p)!==0x02014b50)throw Error("Excel no compatible.");
    files.set(decode(bytes.slice(p+46,p+46+u(p+28))),[n(p+42),n(p+20),u(p+10)]);
    p+=46+u(p+28)+u(p+30)+u(p+32);
  }
  let budget=12000000;
  async function xml(path){
    const [p,len,method]=files.get(path);
    const start=p+30+u(p+26)+u(p+28);
    let stream=new Blob([bytes.slice(start,start+len)]).stream();
    if(method===8)stream=stream.pipeThrough(new DecompressionStream("deflate-raw"));
    else if(method!==0)throw Error("Compresión no compatible.");
    const reader=stream.getReader(),parts=[];
    while(true){
      const {done,value}=await reader.read();if(done)break;
      if((budget-=value.length)<0){reader.cancel();throw Error("Excel demasiado grande.");}
      parts.push(value);
    }
    const str=await new Blob(parts).text();
    if(/<!DOCTYPE|<!ENTITY/i.test(str))throw Error("Formato no compatible.");
    const doc=new DOMParser().parseFromString(str,"application/xml");
    if(doc.querySelector("parsererror"))throw Error("Excel inválido.");
    return doc;
  }
  const strings=files.has("xl/sharedStrings.xml")?Array.from((await xml("xl/sharedStrings.xml")).querySelectorAll("si"),e=>e.textContent):[];
  if(files.has("xl/workbook.xml")&&["1","true"].includes((await xml("xl/workbook.xml")).querySelector("workbookPr")?.getAttribute("date1904")))throw Error("Exportá las fechas de esta planilla a CSV.");
  const sheet=(await xml("xl/worksheets/sheet1.xml")).querySelectorAll("sheetData row");
  if(sheet.length>5000)throw Error("Dividí la planilla en archivos más chicos.");
  return Array.from(sheet,r=>{
    const row=[];
    for(const c of r.querySelectorAll("c")){
      const col=(c.getAttribute("r")||"").match(/^[A-Z]+/)?.[0]||"";
      const index=[...col].reduce((v,a)=>v*26+a.charCodeAt(0)-64,0)-1;
      if(index<0||index>199)continue;
      const t=c.getAttribute("t"),val=c.querySelector("v")?.textContent||"";
      row[index]=String(t==="s"?strings[Number(val)]||"":t==="inlineStr"?c.querySelector("is")?.textContent||"":val).trim();
    }
    return Array.from(row,s=>s||"");
  }).filter(r=>r.some(Boolean));
}
const headers={
  date:/^(fecha( de)?( operacion| compra| consumo| movimiento| pago| transaccion| contable| valor)?|date|f operacion|fecha dd mm aaaa)$/,
  desc:/^(descripcion|concepto|detalle|establecimiento|comercio|movimiento|operacion|referencia|leyenda|description|memo|nombre|consumo)( del? (movimiento|operacion|consumo|comercio|la operacion))?$/,
  amount:/^(monto|importe|amount|valor|pesos|ars|consumos pesos)( en)?( pesos| ars)?$/,
  debit:/^(debito|debitos|egreso|egresos|debe|retiros|cargo|cargos)( pesos| ars)?$/,
  credit:/^(credito|creditos|ingreso|ingresos|haber|depositos|abono|abonos)( pesos| ars)?$/,
  kind:/^(tipo|tipo de movimiento|type|debito credito)$/,currency:/^(moneda|currency|divisa)$/,cat:/^categoria$/,method:/^(medio|medio de pago)$/,usd:/^(usd|dolares|importe en dolares|u s s|u s)$/
};
function columns(rows){
  for(let i=0;i<Math.min(rows.length,40);i++){
    const keys=rows[i].map(canon),cols=Object.fromEntries(Object.entries(headers).map(([k,re])=>[k,keys.findIndex(v=>re.test(v))]));
    if(cols.date>=0&&cols.desc>=0&&(cols.amount>=0||cols.debit>=0||cols.credit>=0))return {cols,rows:rows.slice(i+1),width:keys.length,labels:keys};
  }
}
async function statement(file){
  if(!file.size||file.size>4000000)throw Error("Elegí un archivo de hasta 4 MB.");
  const bytes=new Uint8Array(await file.arrayBuffer());
  if(/\.xlsx$/i.test(file.name))return columns(await excel(bytes));
  let text=new TextDecoder().decode(bytes);
  if(text.includes("�"))text=new TextDecoder("windows-1252").decode(bytes);
  if(/<OFX>/i.test(text)){
    const field=(s,k)=>s.match(new RegExp("<"+k+">([^<\\r\\n]*)","i"))?.[1]?.trim()||"";
    const cur=field(text,"CURDEF");
    const entries=text.split(/<STMTTRN>/i).slice(1).map(block=>{
      const s=block.split(/<\/STMTTRN>/i)[0],d=field(s,"DTPOSTED");
      return [d.slice(0,4)+"-"+d.slice(4,6)+"-"+d.slice(6,8),field(s,"NAME")||field(s,"MEMO"),field(s,"TRNAMT"),cur];
    });
    return {...columns([["fecha","detalle","importe","moneda"],...entries]),ofx:true};
  }
  for(const sep of [";",",","\t","|"]){
    let data;try{data=columns(table(text,sep));}catch{continue;}
    if(data)return data;
  }
}
function cents(v){
  let s=String(v||"").replace(/ARS|USD|\$|\s/gi,"");
  if(!s||s==="-")return 0;
  const neg=/^\(.*\)$|^-|-$/.test(s);
  s=s.replace(/^\((.*)\)$/,"$1").replace(/^[+-]|-$/g,"");
  if(/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s))s=s.replaceAll(".","");
  else if(/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s))s=s.replaceAll(",","");
  if(!/^\d{1,11}([,.]\d{1,2})?$/.test(s))return NaN;
  return Math.round(Number(s.replace(",","."))*100)*(neg?-1:1);
}
function bankDate(v){
  let raw=String(v||"").split(/[ T]/)[0];
  if(/^\d{5}(\.\d+)?$/.test(raw))raw=new Date((Math.floor(Number(raw))-25569)*86400000).toISOString().slice(0,10);
  const parts=raw.split(/[.\/-]/);
  if(parts.length!==3||parts.some(x=>!/^\d{1,4}$/.test(x)))return "";
  let [y,m,d]=parts[0].length===4?parts:parts.reverse();
  if(y.length===2)y="20"+y;
  const iso=[y,m.padStart(2,"0"),d.padStart(2,"0")].join("-");
  return +y>=1990&&iso<=todayISO()&&new Date(Date.UTC(+y,+m-1,+d)).toISOString().slice(0,10)===iso?iso:"";
}
function preview(data,mode,state){
  const {settings:s,movements}=state,card=mode!=="bank",list=[],seen=new Set(),past=new Map();
  const key=m=>m.date+"|"+Math.round(m.amount*100);
  for(const m of movements){
    seen.add(key(m));
    if(m.type==="expense"&&m.description&&!past.has(canon(m.description)))past.set(canon(m.description),m.category);
  }
  const rules=[["Supermercado",/supermercado|coto|carrefour|changomas|jumbo|disco|dia online/],["Delivery",/pedidos ?ya|rappi/],["Transporte",/\b(ypf|shell|uber|didi|cabify|sube|axion|nafta|peaje|gnc)\b/],["Salud",/farmac|medic|osde/],["Entretenimiento",/spotify|netflix|disney|cine|youtube/],["Servicios",/edenor|edesur|aysa|metrogas|personal flow|telecom|movistar|internet/],["Comida",/cafe|restaurante|pizza|burger|panaderia|mc donald/],["Gimnasio",/gym|gimnasio/],["Impuestos",/impuesto|arba|afip|arca /]];
  const {cols:c,labels}=data;
  const uncertain=!data.ofx&&!card&&c.kind<0&&c.debit<0&&c.credit<0&&!data.rows.some(row=>cents(row[c.amount])<0);
  let skipped=0;
  for(const row of data.rows){
    const date=bankDate(row[c.date]);
    const description=String(row[c.desc]||"").replace(/[<>"&\x00-\x1f]/g," ").replace(/\s+/g," ").trim().slice(0,150);
    const name=canon(description);
    const currency=canon(row[c.currency]).replace(/^(peso argentino|pesos|pesos argentinos)$/,"ars").replace(/^(dolar|dolares|u s)$/,"usd");
    const debit=cents(row[c.debit]),credit=cents(row[c.credit]),single=cents(row[c.amount]);
    const split=c.debit>=0||c.credit>=0;
    const value=split?(debit?-Math.abs(debit):credit):single;
    const explicit=canon(row[c.kind]);
    const declared=[c.amount,c.debit,c.credit].map(i=>labels[i]+" "+row[i]).join(" ");
    if(!date||!name||/^[=+@-]/.test(description)||/^(saldo inicial|saldo anterior|saldo final|saldo al|total|subtotal)\b/.test(name)||!value||
       (split&&(!Number.isFinite(debit+credit)||debit&&credit))||row.length>data.width&&row.slice(data.width).some(Boolean)||
       (currency&&currency!==canon(s.currency))||cents(row[c.usd])!==0||
       (/usd|u\$s/i.test(declared)&&s.currency!=="USD")||(/\b(ars|pesos)\b/i.test(declared)&&s.currency!=="ARS")){
      skipped++;continue;
    }
    const type=split||data.ofx?(value<0?"expense":"income"):
      /^(d|debito|gasto|egreso|expense|debit|compra)$/.test(explicit)?"expense":
      /^(c|credito|ingreso|income|credit)$/.test(explicit)?"income":
      (mode==="card"?value>0:value<0)?"expense":"income";
    const candidate=row[c.cat]||past.get(name)||rules.find(([,re])=>re.test(name))?.[0];
    const category=type==="income"?"":s.categories.find(v=>canon(v)===canon(candidate))||s.categories.find(v=>canon(v)==="otros")||"";
    const paymentMethod=s.paymentMethods.includes(row[c.method])?row[c.method]:card?"Credito":/transfer/.test(name)?"Transferencia":"Banco";
    const m={date,description,amount:Math.abs(value)/100,type,category,paymentMethod};
    const duplicate=seen.has(key(m));seen.add(key(m));
    const risk=duplicate?"Posible duplicado":uncertain?"¿Es un ingreso?":/\b(pago (de )?(tarjeta|visa|mastercard)|pago resumen|su pago|pago recibido|cuota[s]?|transferencia|transf|traspaso|reintegro|devolucion|anulacion)\b/.test(name)||/\d+\s*\/\s*\d+/.test(description)||card&&type==="income"?"Revisar":"";
    list.push({m,risk,selected:!risk&&!!(category||type==="income")});
  }
  return {list,skipped};
}

export function importStatement(state,commit){
  const dlg=document.createElement("dialog");
  dlg.style.cssText="border:0;padding:0;background:transparent;width:min(96vw,600px);max-width:96vw;color:inherit";
  dlg.innerHTML=`<div class="modal-card form-stack" style="max-height:86dvh;overflow:auto">
    <div class="section-head"><h2>Importar movimientos</h2><button class="icon-btn" aria-label="Cerrar" data-close>×</button></div>
    <label>Origen · ${safe(state.settings.currency)}<select id="source"><option value="bank">Banco · gastos negativos</option><option value="card">Tarjeta · consumos positivos</option><option value="negative">Tarjeta · consumos negativos</option></select></label>
    <label>CSV, Excel (.xlsx, primera hoja) u OFX<input type="file" accept=".csv,.tsv,.txt,.xlsx,.ofx,.qfx" id="statement"></label>
    <small>Fecha, descripción e importe o débito y crédito. Usá solo ${safe(state.settings.currency)}.</small>
    <div role="status"></div><div id="review"></div>
    <div style="position:sticky;bottom:0;background:var(--surface,#fff);padding:8px;border-radius:14px" id="confirm-box" hidden>
      <div id="sum" style="font-size:.85rem;margin-bottom:6px"></div><button class="primary-btn wide" id="confirm-import"></button>
    </div></div>`;
  document.body.append(dlg);
  const q=selector=>dlg.querySelector(selector),file=q("#statement"),source=q("#source"),out=q("#review"),status=q("[role=status]"),confirm=q("#confirm-import"),box=q("#confirm-box");
  let data,list=[],busy=false;
  const display=new Intl.NumberFormat("es-AR",{style:"currency",currency:state.settings.currency,minimumFractionDigits:2,maximumFractionDigits:2});
  const moneyOf=n=>display.format(n);
  q("[data-close]").onclick=()=>{if(!busy)dlg.close();};
  dlg.oncancel=e=>{if(busy)e.preventDefault();};
  dlg.onclose=()=>dlg.remove();
  function sum(){
    const selected=list.filter(x=>x.selected);
    const total=type=>selected.reduce((v,x)=>v+(x.m.type===type?Math.round(x.m.amount*100):0),0)/100;
    q("#sum").textContent="Gastos "+moneyOf(total("expense"))+" · Ingresos "+moneyOf(total("income"));
    confirm.disabled=!selected.length||selected.some(x=>x.m.type==="expense"&&!x.m.category);
    confirm.textContent="Importar "+selected.length+" de "+list.length;
  }
  function draw(){
    if(!data)return;
    const result=preview(data,source.value,state);
    list=result.list;
    if(list.length>500){status.textContent="Máximo 500 movimientos por vez. Dividí el archivo.";list=[];return;}
    box.hidden=!list.length;
    const risk=list.filter(x=>x.risk).length;
    status.textContent=[list.length?"Revisá antes de confirmar":"Sin movimientos compatibles",risk?risk+" sin marcar para revisar":"",result.skipped?result.skipped+(result.skipped===1?" fila omitida":" filas omitidas")+" por fecha, moneda o datos inválidos":""].filter(Boolean).join(" · ");
    out.innerHTML=list.map(({m,risk,selected},i)=>`<div style="border-top:1px solid #8884;padding:12px 0;display:grid;gap:8px">
      <label style="display:flex;align-items:center;gap:10px;overflow-wrap:anywhere"><input style="width:21px;min-height:21px;flex:none" type="checkbox" data-i="${i}" ${selected?"checked":""}>
      <span>${safe(m.description)}<br><small>${formatDate(m.date)} · ${m.type==="income"?"+":"−"}${moneyOf(m.amount)} ${risk?" · "+risk:""}</small></span></label>
      ${m.type==="expense"?`<select aria-label="Categoría del gasto ${i+1}" data-i="${i}"><option value="">Elegí categoría</option>${state.settings.categories.map(v=>`<option ${v===m.category?"selected":""}>${safe(v)}</option>`).join("")}</select>`:""}
      </div>`).join("");
    sum();
  }
  source.onchange=draw;
  out.onchange=e=>{
    const x=list[e.target.dataset.i];if(!x)return;
    if(e.target.type==="checkbox")x.selected=e.target.checked;else x.m.category=e.target.value;
    sum();
  };
  file.onchange=async()=>{
    if(!file.files.length)return;
    data=null;list=[];out.innerHTML="";box.hidden=true;file.disabled=true;status.textContent="Leyendo…";
    try{
      data=await statement(file.files[0]);
      if(!data)throw Error("No reconocí los encabezados. Probá con Fecha, Descripción e Importe.");
      draw();
    }catch(e){status.textContent=e.constructor===Error?e.message:"No se pudo leer el archivo. Probá con CSV.";}
    finally{file.disabled=false;file.value="";}
  };
  confirm.onclick=async()=>{
    if(busy||confirm.disabled)return;
    busy=true;dlg.querySelectorAll("input,button,select").forEach(el=>el.disabled=true);
    confirm.textContent="Guardando…";
    try{await commit(list.filter(x=>x.selected).map(x=>x.m));dlg.close();}
    catch{
      busy=false;dlg.querySelectorAll("input,button,select").forEach(el=>el.disabled=false);
      sum();status.textContent="No se pudo confirmar el guardado. Volvé a entrar y revisá tus movimientos antes de reintentar.";status.scrollIntoView();
    }
  };
  dlg.showModal();
}
