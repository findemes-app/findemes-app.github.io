// Extractor local. Sólo devuelve los campos que la persona puede revisar.
// En caso de conflicto deja el campo vacío. Nunca elige por tamaño del número.
const dollar=/\b(?:usd|dolares?|u\.?s\.?d\.?)\b|u\s*\$\s*s|us\s*\$/i;
const pesos=/\b(?:ars|pesos?)\b|\$/i;
const other=/\b(?:eur|euros?|brl|reales|uyu|clp)\b|€/i;
const label=/\b(?:total (?:del? (?:tu )?resumen|a (?:pagar|abonar)|en (?:pesos|dolares)|del periodo a pagar)|saldo (?:actual|del resumen|a (?:pagar|abonar)|total)|importe (?:total(?: a pagar)?|a (?:pagar|abonar))|pago total|monto total a pagar|total resumen|pagar el total)\b/;
const skip=/\b(?:anterior|minimo|minima|intereses?|consumos?|cuotas?|limites?|vencido|deuda anterior|credito disponible|a favor|financiad[oa]|parcial|subtotal|disponible|pagos recibidos|descuento|pagado|pesos por dolar|impuestos?)\b/;
const minimum=/\b(?:pago|importe|monto)?\s*minim[oa]\b/;
const one=xs=>new Set(xs).size===1?xs[0]:null;

function dates(lines,calendar,readDate){
  const dates={closing:[],due:[],nextClosing:[],nextDue:[]};
  const re=/\b(?:(proxim[oa]|prox|siguiente|anterior|ultimo|ult|ant)\.?\s+)?(cierre|cierra|vencimiento|vto|venc|vence|fecha limite|pagar hasta)\b/g;
  for(let i=0;i<lines.length;i++){
    const row=lines[i];
    if(/cae|cai|segundo|2do|posterior|interes|limite de compra|vencido/.test(row))continue;
    const tags=[...row.matchAll(re)];
    if(!tags.length)continue;
    const dateValues=str=>[...str.matchAll(calendar)].map(m=>readDate(m[0]));
    let values=dateValues(row);
    if(!values.length&&lines[i+1]&&!lines[i+1].match(re))values=dateValues(lines[i+1]);
    if(tags.length!==values.length)continue;
    tags.forEach(([_,prefix,what],idx)=>{
      const d=values[idx];
      if(!d||/^ant|^ult/.test(prefix))return;
      const next=!!prefix;
      dates[/^ci/.test(what)?(next?"nextClosing":"closing"):(next?"nextDue":"due")].push(d);
    });
  }
  const closing=one(dates.closing)||"",due=one(dates.due)||"";
  const nextClosing=one(dates.nextClosing),nextDue=one(dates.nextDue);
  return {closing:closing&&closing>=due&&due?"":closing,due,
    ...(nextClosing&&nextClosing>closing?{nextClosing}:{}),...(nextDue&&nextDue>due?{nextDue}:{})};
}

export function statementFields(rows,currency,{calendar,readDate,amounts}){
  const lines=rows.map(r=>r.line.replace(/\b(\d{1,2})[- /]?(ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)[- /]?(\d{2}|\d{4})\b/g,
    (_,day,m,y)=>day+" "+m+" "+(y.length===2?"20"+y:y)));
  const totals={ARS:[],USD:[]},quotas=[];
  const foreign=lines.some(s=>dollar.test(s)||other.test(s));
  for(let i=0;i<lines.length;i++){
    let line=lines[i];
    if(/(?:[x•*]{3,}|(?:\d{4}[ -]?){3}\d{4})/.test(line))continue;
    const quota=line.match(/\b(?:cuota|c\.?)\s*(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})\b/);
    if(quota&&+quota[1]>0&&+quota[1]<+quota[2]&&!other.test(line)&&!dollar.test(line)&&currency==="ARS"){
      const hits=amounts(line.slice(quota.index+quota[0].length)).filter(x=>x.marked&&!x.negative);
      if(hits.length===1&&hits[0].cents>0&&(!foreign||pesos.test(line)))quotas.push({number:+quota[1],count:+quota[2],cents:hits[0].cents});
    }
    const tag=line.match(label);
    if(!tag||other.test(line))continue;
    let rest=line.slice(tag.index);
    // Una fila puede tener columnas «Saldo actual» y «Pago mínimo».
    let hits=amounts(rest);
    if(minimum.test(line)){
      const min=line.search(minimum);
      if(!hits.length&&lines[i+1]){
        const next=amounts(lines[i+1]);
        if(next.length===2&&!dollar.test(lines[i+1]+line)&&!other.test(lines[i+1])&&next.every(x=>x.marked&&!x.negative)&&!foreign)
          totals.ARS.push(next[min<tag.index?1:0].cents);
        continue;
      }
      if(min>tag.index)rest=line.slice(tag.index,min);
      else if(!amounts(line.slice(0,tag.index)).length)continue;
      line=rest;
    }
    if(skip.test(line)||/saldo previo/.test(line))continue;
    if(!amounts(rest).length){
      const next=lines[i+1]||"";
      if(skip.test(next)||label.test(next)||other.test(next)||!/^(?:ars|pesos?|usd|u\$s|us\$|\$|\d)/.test(next)||/(\d{4} ){2}/.test(next))continue;
      rest+=" "+next;
    }
    hits=amounts(rest);
    if(!hits.length||hits.length>2||hits.some(h=>h.negative))continue;
    const marks=[...rest.matchAll(/us\s*\$|u\s*\$\s*s|\busd\b|\bdolares?\b|\bars\b|\bpesos?\b|\$/gi)].map(m=>dollar.test(m[0])?"USD":"ARS");
    if(hits.length===2){
      // Aceptar pares sólo con dos monedas identificables, también en encabezados.
      if(marks.length!==2||marks[0]===marks[1])continue;
      hits.forEach((h,k)=>totals[marks[k]].push(h.cents));
      continue;
    }
    const unit=one(marks);
    if(marks.length&&!unit)continue;
    if(!unit&&(foreign||!hits[0].marked))continue;
    // «Saldo actual» sin desglose en un resumen mixto no prueba el importe en pesos.
    if(foreign&&unit==="ARS"&&/^saldo actual\b/.test(rest)&&!/\b(ars|pesos)\b/.test(rest)&&
       !lines.some(l=>dollar.test(l)&&label.test(l)))continue;
    totals[unit||"ARS"].push(hits[0].cents);
  }
  const ars=one(totals.ARS),usd=one(totals.USD);
  const cents=currency==="ARS"?ars:currency==="USD"?usd:null;
  return {...dates(lines,calendar,readDate),cents:cents||null,quotas:quotas.slice(0,25),
    ...(foreign?{foreign:true,usd,ars}:{}),...(new Set(totals[currency]).size>1?{ambiguous:true}:{})};
}
