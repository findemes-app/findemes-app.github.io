// No inferir un total por el tamaño del número. Importes en centavos hasta el formulario.
const fold = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/\s+/g," ").trim();
const uniq = list => [...new Set(list)];
const months = "ene feb mar abr may jun jul ago sep oct nov dic".split(" ");
const calendar = /\b(?:(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})|(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d\d)|(\d{1,2}) (?:de )?([a-z]{3,10}) (?:de )?(\d{4}))\b/g;

function receiptDate(rows, today) {
  const dates=[];
  for(const {line} of rows){
    for(const m of line.matchAll(calendar)){
      const before=line.slice(0,m.index);
      if(/\b(venc\w*|vto|periodo|desde|hasta|cae|cai|proxim\w*|saldo anterior)\b/.test(before)) continue;
      const y=Number(m[1]||m[6]||m[9]),month=Number(m[2]||m[5]||months.indexOf(m[8]?.slice(0,3))+1),day=Number(m[3]||m[4]||m[7]);
      const date=[y<100?2000+y:y,month,day].map(n=>String(n).padStart(2,"0")).join("-");
      if(y<1||month<1||month>12||day<1||day>31||date<"2000-01-01"||date>today||
        new Date(date+"T12:00Z").toISOString().slice(0,10)!==date)continue;
      dates.push({date,labeled:/\b(fecha|emision|pago|operacion|compra)\b/.test(before)});
    }
  }
  const best=uniq(dates.filter(d=>d.labeled||!dates.some(t=>t.labeled)).map(d=>d.date));
  return best.length===1?best[0]:"";
}

const merchants=[
  ["Supermercado",/\b(carrefour|coto|chango ?mas|jumbo|disco|vea|supermercados? dia|dia(?= %| sa\b| argentina)|la anonima|makro|vital|yaguar|diarco|cencosud|dorinka)\b/],
  ["Servicios",/\b(edenor|edesur|edelap|aysa|metrogas|naturgy|camuzzi|ecogas|movistar|claro|telecom|personal flow|fibertel|telecentro|iplan|directv)\b/],
  ["Transporte",/\b(ypf|axion|shell|puma energy|sube|uber|cabify|didi|autopistas del sol)\b/],
  ["Salud",/\b(farmacity|osde|swiss medical|galeno)\b/],
  ["Delivery",/\b(pedidos ?ya|rappi)\b/],
  ["Entretenimiento",/\b(netflix|spotify|disney plus|cinemark)\b/],
  ["Impuestos",/\b(arba|agip|monotributo)\b/]
];
const categories=[
  ["Supermercado",/\b(supermercados?|hipermercado|mayorista|autoservicio|almacen|minimercado)\b/],
  ["Transporte",/\b(estacion de servicio|combustibles?|nafta|gasoil|gnc|peaje|viaje en auto|taxi|estacionamiento)\b/],
  ["Salud",/\b(farmacias?|drogueria|clinica|sanatorio|prepaga|odontologia)\b/],
  ["Servicios",/\b(energia electrica|electricidad|gas natural|gas envasado|agua potable|internet|telefonia|wifi|expensas|kwh|servicio de luz)\b/],
  ["Comida",/\b(cafeteria|cafe|restaurante?|pizzeria|bar|panaderia|carniceria|heladeria|rotiseria|parrilla)\b/],
  ["Ropa",/\b(indumentaria|calzado|zapatillas)\b/],["Mascotas",/\b(veterinaria|pet shop)\b/],
  ["Alquiler",/\balquiler\b/],["Gimnasio",/\b(gimnasio|gym)\b/]
];

function metadata(rows,transfer) {
  const lines=rows.map(r=>r.line),text=lines.join(" ");
  const target=lines.findIndex(l=>/^(?:para|destinatario|beneficiario|comercio|razon social)\b/.test(l));
  const receiver=target<0?"":rows[target].raw.replace(/^(?:para|destinatario|beneficiario|comercio|raz[oó]n social)\s*[:.-]?\s*/i,"")||rows[target+1]?.raw||"";
  const header=lines.slice(0,6).join(" ");
  const source=transfer?fold(receiver):header;
  const known=merchants.find(([,re])=>re.test(source));
  const category=known?.[0]||categories.find(([,re])=>re.test(source))?.[0]||
    (!transfer&&categories.find(([,re])=>re.test(text))?.[0])||"";
  const clean=s=>s.replace(/[^a-záéíóúüñ0-9 .-]/gi," ").replace(/\s+/g," ").trim().slice(0,56);
  const suitable=s=>s&&/[a-z]{3}/i.test(fold(s))&&!/(\d{5}|@|\$|\b(factura|ticket|total|fecha|direccion|cuit|dni|cbu|cvu|caja|iva|ingresos|pago|comprobante|cliente|domicilio|operacion|telefono|tarjeta|consumidor|inicio|www|https?|transferencia|copia|original|recibo|documento|banco|sucursal)\b)/.test(fold(s));
  let shop=known?.[1].exec(source)?.[0];
  if(shop)shop=shop.length<=4?shop.toUpperCase():shop.replace(/(^| )\w/g,s=>s.toUpperCase());
  const description=clean(shop||(suitable(receiver)&&receiver)||(!transfer&&rows.slice(0,3).find(r=>suitable(r.raw))?.raw)||(transfer?"Transferencia":""));
  const methods=[
    ["Debito",/\bdebito\b/],["Credito",/\bcredito\b/],["Visa",/\bvisa\b/],
    ["Mastercard",/\bmaster ?card\b/],["Amex",/\b(amex|american express)\b/],
    ["Billetera",/\b(mercado ?pago|cuenta dni|billetera)\b/],["Transferencia",/\btransferencia\b/],
    ["Efectivo",/\b(efectivo|contado)\b/]
  ];
  const paid=lines.filter(l=>!/\b(promocion|adherite|podes|medios de pago disponibles|aceptamos|pagar con)\b/.test(l)).join(" ");
  let method=methods.find(([,re])=>re.test(paid))?.[0]||"";
  if(transfer)method="Transferencia";
  else if(/\b(factura|facturacion)\b/.test(text)&&!/\b(medio de pago|forma de pago|pagado con|abonado con|pago con)\b/.test(text))method="";
  else if(/\b(efectivo|contado)\b/.test(paid)&&method!=="Efectivo")method="";
  return {category,description,method};
}

// Aceptar 12.345,60 y 12345.60 sin corregir letras dudosas dentro del monto.
function moneyToken(s) {
  if(/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(s))s=s.replaceAll(".","");
  else if(/^\d{1,3}(?:,\d{3})+\.\d{1,2}$/.test(s))s=s.replaceAll(",","");
  if(!/^\d{1,11}(?:[.,]\d{1,2})?$/.test(s))return null;
  const [whole,frac=""]=s.split(/[.,]/);
  return Number(whole)*100+Number(frac.padEnd(2,"0"));
}

function amounts(value){
  const line=value.replace(calendar," ").replace(/\b\d{1,2}:\d\d(?::\d\d)?\b/g," ")
    .replace(/\b\d+(?:[.,]\d+)?\s*%/g," ").replace(/(\d) *([,.]) *(?=\d)/g,"$1$2")
    .replace(/\b(\d{1,3}) ((?:\d{3} )*\d{3},\d\d)\b/g,(_,a,b)=>a+b.replaceAll(" ",""));
  const hits=[];
  for(const m of line.matchAll(/\d+(?:[.,]\d+)*/g)){
    const before=line.slice(0,m.index),after=line.slice(m.index+m[0].length);
    if(/[a-z0-9/.,]$/.test(before)||/^[a-z0-9/]|^[,.]\d/.test(after)||/^\s*%/.test(after))continue;
    const cents=moneyToken(m[0]);
    if(cents===null)continue;
    const symbol=/(?:\$|\bars|\bpesos)\s*$/.test(before);
    const negative=/[-−(]\s*(?:\$|ars)?\s*$/.test(before)||/^\s*[-−)]/.test(after);
    hits.push({cents,negative,marked:symbol||/[.,]/.test(m[0]),before});
  }
  return hits;
}

const reject=/\b(sub ?total|neto|gravado|exento|impuestos?|tributos?|percepciones?|retenciones?|iva|i\.v\.a|iibb|descuentos?|dto|bonificaci\w*|ahorro|promoci\w*|propina|cambio|vuelto|entregado|recibido|efectivo|anterior\w*|deuda|credito fiscal|minimo|minima|cuotas?|interes\w*|parcial|sin imp\w*|saldo a favor|cargos|consumos?|articulos?|unidades|cantidad|puntos|productos?|comision|recargos?|base imponible|saldos? previos?|periodo anterior|sin descuento|antes de|sugerido|promocional|financiad[oa]|disponible|resumen|items?|costo financiero|valor unitario|importe unitario|no gravado|saldo pendiente anterior|montos? anteriores|saldo previo|total sin|solicitud|cajero|ticket nro|cbu|cuit|dni|numero de operacion|reintegro|pago a cuenta|a favor|acumulad[oa]|limite|pago parcial|a devolver|percepcion|vencida|facturas? anteriores|sub[-.]total|importe de referencia|desgravado|pago minimo)\b/;
function kindFor(label,transfer) {
  const bare=label.replace(/\((?:iva|impuestos?) incluid[oa]s?\)/g,"");
  if(/\b(sub ?total|importe neto gravado|neto gravado)\b/.test(bare))return "base";
  if(/\b(descuentos?|dto|bonificacion)\b/.test(bare))return "discount";
  if(/\b(iva|i\.v\.a)\b/.test(bare))return /\b(incluido|contenido|informativo)\b/.test(bare)?"":"tax";
  if(/\b(vuelto|cambio)\b/.test(bare))return "change";
  if(/\b(efectivo|entregado)\b/.test(bare)&&!/\btotal (?:pagado|abonado)\b/.test(bare))return "cash";
  if(reject.test(bare))return "";
  if(/\b(vto|vencimiento)\b/.test(bare)&&!/\b(a pagar|a abonar)\b/.test(bare))return "due";
  if(/\btotal (?:del )?(?:mes|periodo|servicio|parcial|corriente)\b/.test(bare))return "period";
  if(/\b(total|importe|monto|saldo|valor)\b.{0,26}\b(a pagar|a abonar|final|cobrado|abonado|pagado|de la factura|facturado|transferido|enviado|de la compra|de la operacion)\b/.test(bare)||
    /\b(importe total|monto total|total factura|gran total|total general|total|a pagar|a abonar|pagaste|abonaste|transferiste|enviaste)\b/.test(bare))return "total";
  if(/\b(importe|monto|valor)\b/.test(bare))return transfer?"total":"maybe";
  return "";
}

const asRows=input=>(typeof input==="string"?input.split(/\r?\n/):input).slice(0,1600)
  .map(item=>{
    const raw=String(item.text??item).slice(0,600).replace(/\s+/g," ").trim();
    return {raw,line:fold(raw).replace(/\bt[0o]ta[l1]\b|\bt o t a l\b/g,"total"),quality:item.quality??100};
  }).filter(row=>row.line);

export function parseReceipt(input,today,currency="ARS"){
  const rows=asRows(input),text=rows.map(r=>r.line).join(" ");
  const transfer=/\b(transferencia|transferiste|enviaste dinero|dinero enviado|comprobante de envio)\b/.test(text)&&!/\b(factura|ticket)\b/.test(text);
  const info=metadata(rows,transfer);
  const kind=transfer?"Transferencia":/\b(factura|facturacion)\b/.test(text)?"Factura":/\b(recibo|comprobante)\b/.test(text)?"Comprobante":"Ticket";
  const result={...info,kind,date:receiptDate(rows,today),cents:null,options:[],reason:""};
  if(/\b(nota de credito|transferencia recibida|recibiste|ingreso de dinero|pago rechazado|operacion cancelada|reintegro recibido|anulad[oa]|devolucion de dinero|pago pendiente|transferencia pendiente|operacion rechazada|operacion fallida|transferencia rechazada|pago cancelado|transferencia cancelada|dinero recibido|acreditacion recibida|reembolso)\b/.test(text))
    return {...result,reason:"No parece un gasto confirmado.",blocked:true};
  if(currency!=="ARS"||/\b(usd|dolares|eur|euros)\b|u\$s|us\$|€/.test(text))
    return {...result,reason:"Revisá la moneda y cargá el monto a mano.",foreign:true};
  const candidates=[],part={base:[],tax:[],discount:[],cash:[],change:[]};
  let invalid=false;
  for(let i=0;i<rows.length;i++){
    const row=rows[i],line=row.line;
    let hits=amounts(line),quality=row.quality;
    const next=rows[i+1];
    if(!hits.length&&!/\d/.test(line)&&next&&kindFor(line,transfer)&&/^(?:ars|\$|pesos)?\s*[\d-]+[.,\d ]*(?:ars|pesos)?$/.test(next.line)){
      hits=amounts(next.line);
      quality=Math.min(quality,next.quality);
      i++;
    }
    let kind=kindFor(line,transfer);
    if(!kind&&transfer&&hits.length===1&&/^(?:ars\s*)?\$\s*\d[.,\d]*$/.test(line))kind="total";
    if(!kind)continue;
    const multiple=hits.length>1;
    if(hits.some(h=>h.marked))hits=hits.filter(h=>h.marked);
    if(Object.hasOwn(part,kind)){
      if(hits.length===1)part[kind].push(hits[0].cents);
      continue;
    }
    if(kind==="total"&&/\d[oli]\d|\d[oli][.,]|\d+ [.,] [oli]/.test(line)){invalid=true;continue;}
    for(const h of hits){
      if(h.negative||!h.cents){if(kind==="total")invalid=true;continue;}
      if(kind==="maybe"&&!h.marked&&!/^(importe|monto)\s*:?/.test(line))continue;
      candidates.push({...h,kind,quality,uncertain:multiple||/[\d][a-z]|[ol]\d|\d [\d]{3}\b/.test(line.replace(calendar," "))});
    }
  }
  const totals=candidates.filter(c=>c.kind==="total"||c.kind==="due");
  const pool=totals.length?totals:candidates;
  const options=uniq(pool.map(c=>c.cents));
  if(invalid||!options.length||options.length>5)return {...result,reason:"No pude confirmar el total. Ingresalo a mano."};
  result.options=options;
  if(options.length!==1)return {...result,reason:"Hay varios importes. ¿Cuál pagaste?"};
  const chosen=pool.find(c=>c.kind==="total")||pool[0];
  const {base,tax,discount,cash,change}=part;
  const sum=a=>a.reduce((s,n)=>s+n,0);
  const mismatch=(cash.length===1&&change.length===1&&cash[0]-change[0]!==chosen.cents)||
    (base.length===1&&
      ![base[0]-sum(discount),base[0]-sum(discount)+sum(tax)].includes(chosen.cents));
  const previous=/\b(saldo|deuda) anterior\b/.test(text)&&!pool.some(h=>/\b(a pagar|a abonar|pagado|abonado)\b/.test(h.before));
  if(mismatch||previous||chosen.uncertain||chosen.quality<60||chosen.kind!=="total")
    return {...result,reason:mismatch?"Las cuentas no coinciden. Revisá el total.":"¿Este es el monto que pagaste?"};
  return {...result,cents:chosen.cents,options:[]};
}

// Retornar solo campos que el formulario necesita. Nunca devolver texto crudo de tarjeta.
export function documentFields(input,mode,today,currency="ARS"){
  const rows=asRows(input).filter(r=>r.quality>=50);
  const text=rows.map(r=>r.line).join("\n");
  const receipt=parseReceipt(input,today,currency);
  const findDate=re=>{
    const dates=[];
    for(let i=0;i<rows.length;i++){
      const line=rows[i].line;
      if(!re.test(line)||/\b(anterior|segundo|2do|2°|posterior|cae|cai|ultimo cierre)\b/.test(line))continue;
      const matches=[...line.matchAll(calendar)];
      const candidate=matches.length?line:rows[i+1]?.line||"";
      const found=[...candidate.matchAll(calendar)];
      if(found.length===1&&!/\b(cae|cai)\b/.test(candidate)){
        const d=receiptDate([{line:found[0][0]}],"2099-12-31");
        if(d)dates.push(d);
      }
    }
    return uniq(dates).length===1?dates[0]:"";
  };
  const due=findDate(/\b(vencimiento|vence|venc|vto|pagar hasta|fecha limite)\b/);
  const closing=findDate(/\b(cierre|cierra)\b/);
  const service=text.match(/\b(edenor|edesur|edelap|aysa|metrogas|naturgy|camuzzi|ecogas|movistar|claro|telecom|personal flow|fibertel|telecentro|iplan|directv|monotributo|agip|arba|epec|edemsa)\b/)?.[0];
  const safeLabel=re=>{
    const raw=rows.map(r=>r.line).find(l=>re.test(l));
    return (raw?.replace(re,"")||"").replace(/[^a-zñ ]/g," ").replace(/\s+/g," ").trim().slice(0,40);
  };
  const title=v=>v.replace(/\b[a-z]/g,s=>s.toUpperCase());
  if(mode==="card"){
    const brand=text.match(/\b(visa|master ?card|amex|american express|cabal|naranja x)\b/)?.[0];
    const bank=text.match(/\b(macro|galicia|santander|provincia|nacion|bbva|ciudad|icbc|supervielle|patagonia|brubank|hsbc|credicoop|comafi|hipotecario)\b/)?.[0];
    const ends=new Set();
    for(const line of rows.map(r=>r.line)){
      for(const m of line.matchAll(/(?:[x•*]{3,}|terminada en|ultimos (?:4|cuatro)|\b(?:\d{4}[ -]?){3})\s*(\d{4})\b/g))ends.add(m[1]);
    }
    const totals=[],quotas=[];
    for(const {line} of rows){
      if(/\b(minimo|anterior|parcial|cuota|vencido|interes|limite|subtotal|disponible|credito|a favor)\b/.test(line))continue;
      if(!/\b(total a pagar|total del resumen|saldo (?:actual|del resumen|a pagar)|importe a pagar|total en pesos)\b/.test(line))continue;
      const hits=amounts(line).filter(x=>!x.negative&&x.marked);
      if(hits.length===1)totals.push(hits[0].cents);
    }
    for(const {line} of rows){
      const m=line.match(/\b(?:cuota|c\.?)\s*(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})\b/);
      if(!m||+m[1]>+m[2]||!+m[1]||/usd|dolar|u\$s|us\$/.test(line))continue;
      const hits=amounts(line).filter(x=>x.marked&&!x.negative);
      if(hits.length===1)quotas.push({number:+m[1],count:+m[2],cents:hits[0].cents});
    }
    return {name:title([brand,bank].filter(Boolean).join(" ")),last4:ends.size===1?[...ends][0]:"",
      closing,due,cents:!receipt.foreign&&uniq(totals).length===1?totals[0]:null,quotas:receipt.foreign?[]:quotas.slice(0,25)};
  }
  const recipient=mode==="income"?safeLabel(/^(?:cliente|receptor|razon social del receptor|facturado a)\s*[:\-]?\s*/):
    safeLabel(/^(?:destinatario|beneficiario|transferido a)\s*[:\-]?\s*/);
  const name=service?title(service):title(recipient)||receipt.description;
  return {name,due,cents:receipt.blocked||receipt.foreign?null:receipt.cents,date:receipt.date,
    period:text.match(/periodo\s*[:\-]?\s*(\d{2}[\/-]\d{4})\b/)?.[1]||"",
    service:!!service,category:receipt.category,transfer:receipt.kind==="Transferencia"};
}
