const CACHE_NAME = "findemes-v33";
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "advisor.js?v=251",
  "statement.js?v=25",
  "agenda.js?v=25",
  "notebook.js?v=25",
  "payments.js?v=25",
  "control.js?v=251",
  "main.js?v=251",
  "App.js?v=251",
  "finance.js?v=23",
  "planTools.js?v=25",
  "receipt.js?v=25",
  "receiptReader.js?v=25",
  "receiptParser.js?v=25",
  "amounts.js?v=1",
  "cloud.js?v=15",
  "styles.css?v=29",
  "icons.js?v=15",
  "AuthPanel.js?v=15",
  "Dashboard.js?v=251",
  "IndependentModePanel.js?v=21",
  "AddExpenseModal.js?v=251",
  "AddIncomeModal.js?v=251",
  "MovementsList.js?v=15",
  "BudgetPanel.js?v=25",
  "PredictionPanel.js?v=25",
  "MonthlyHistoryPanel.js?v=21",
  "CalculatorModal.js?v=22",
  "SettingsPanel.js?v=15",
  "CategoryManager.js?v=15",
  "RecurringExpensesPanel.js?v=15",
  "charts.js?v=15",
  "storage.js?v=15",
  "dateUtils.js?v=15",
  "calculations.js?v=21",
  "prediction.js?v=25",
  "overview.js?v=25",
  "budgetUtils.js?v=25",
  "independentMode.js?v=21",
  "./fd-192.png",
  "./fd-512.png",
  "./fd-180.png",
  "./icon.png"
];

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache=await caches.open(CACHE_NAME);
    await cache.addAll(APP_SHELL.map(url=>new Request(url,{cache:"reload"})));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async()=>{
    const keys=await caches.keys();
    await Promise.all(keys.filter(k=>k.startsWith("findemes-") && k!==CACHE_NAME).map(k=>caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event=>{
  const req=event.request;
  if(req.method!=="GET" || new URL(req.url).origin!==self.location.origin) return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE_NAME);
    try {
      const response=await fetch(req,{cache:"no-cache"});
      if(response.ok && await cache.match(req)) await cache.put(req,response.clone());
      return response;
    } catch {
      return await cache.match(req) || (req.mode==="navigate" ? await cache.match("./index.html") : Response.error());
    }
  })());
});

self.addEventListener("message",e=>{
  if(e.data==="fd-v24")e.ports[0]?.postMessage("ready");
  if(e.data==="pulse-check")e.ports[0]?.postMessage("pulse-ready");
});
// Una posición por día del ciclo. Cada variante ocupa el mismo día en los tres
// grupos, para que cambiar de contexto no repita el chiste de ayer.
const noon251=[
  "Antes elegía el restaurante por la comida. Ahora por el banco con el que trabaja.",
  "Hoy traje vianda. No por saludable, por económicamente responsable.",
  "Me encanta cuando el supermercado me dice cuánto ahorré. Lástima que abajo dice cuánto gasté.",
  "Para dividir la cuenta somos todos buenísimos en matemática. Hasta que hay que acordarse quién pidió el vino.",
  "Mi vieja siempre decía que había comida en casa. Recién ahora que la compro yo entiendo el tono.",
  ["Hay que reconocerle algo al arroz. Te banca hasta que cobrás y encima sobra para mañana.",
   "Me alcanzaba para el postre. Lo pedí. Después me enteré de que los otros tres querían «probar».",
   "¿Viste cuando el mozo dice «es para compartir»? A mí me sirve más si me dice entre cuántos como yo."],
  "En la oficina hay dos tipos de personas. Las que traen vianda y las que preguntan «¿vas a comer todo eso?».",
  "El del súper me preguntó si quería redondear. Le dije que para abajo. Parece que no era una opción.",
  "Hoy pagué el almuerzo con puntos. El secreto es no calcular cuánto gasté para juntar los puntos.",
  ["El menú decía «sugerencia del chef». Yo fui por la sugerencia del que paga, que soy yo.",
   "Hoy invité a comer a mi viejo. Igual preguntó cuánto salió, para ver si me habían afanado.",
   "Uno pide una ensalada para comer liviano y termina pagando extra por cada cosa que tiene gusto."],
  "En el grupo del laburo estamos hace media hora buscando una promo. Por suerte el tiempo lo paga la empresa.",
  "Mi abuela me mandó comida para dos. Le voy a tener que avisar que el otro no llegó a probarla.",
  "«Por un poquito más te llevás el grande». Me vine a comprar un café y ya me estaban financiando el desayuno.",
  "Pedimos una docena entre tres. Uno avisó que comía dos. Todavía estamos investigando quién se comió seis.",
  ["Fui a la rotisería por medio pollo. Pregunté por el entero y ya tengo resuelta la cena.",
   "Hoy me di el gusto de pedir la milanesa napolitana. La ensalada vino porque estaba incluida, seamos honestos.",
   "La panera es gratis hasta que ves que te cobraron el derecho a estar sentado al lado."],
  "El reintegro era por persona. Nunca vi a mi familia tan predispuesta a hacer filas separadas.",
  "El tostado venía con café incluido. El café solo también salía lo mismo. No me dejaron alternativa.",
  "De chico pensaba que los grandes tomaban café para despertarse. Ahora sé que es para salir cinco minutos de la oficina.",
  "Me compré una botella para dejar de gastar en agua. Ya tengo tres. Hoy me olvidé las tres.",
  ["Almorcé en lo de mi vieja. Cuando me preguntó si quería llevarme un poco, ya tenía el táper abierto.",
   "Llegué a la caja con descuento y encima tenía saldo a favor. Me fui antes de que alguien revisara bien.",
   "El mozo dijo «¿agua con gas o sin gas?». Mi amigo dijo «de la canilla». Alguien tenía que animarse."],
  "Me anoté en el club de descuentos del súper. Ahora sé que el martes no se compra lo que se puede comprar el miércoles.",
  "Ayer hice comida para toda la semana. Subestimé bastante lo que como cuando tengo comida hecha.",
  "Uno se ríe de los que llevan una conservadora a la playa hasta que pregunta cuánto sale una gaseosa ahí.",
  "Yo quería un sánguche. El de la fiambrería me preguntó si cien gramos más estaba bien. Ahora tengo para un cumpleaños.",
  ["Lo más lindo de ir a comer a lo de tus viejos es cuando te dicen «llevate esto que acá se va a arruinar».",
   "Invité yo el café. Era importante hacerlo antes de que alguien propusiera ir a almorzar.",
   "Pedí un cortado chico. Me trajeron la muestra y, por lo que cobraron, entendí que era eso."],
  "Compré verduras para comer más sano. Ahora le pongo dos hojas de lechuga al sánguche de milanesa.",
  "Para que te den el descuento del súper tenés que tener la app, la clave y, sobre todo, señal adentro del súper.",
  "Me preguntaron dónde conviene almorzar por la zona. Les pasé la dirección del compañero que cumple años.",
  ["Compré la marca que estaba de oferta. Me gustó. Por las dudas no voy a mirar cuánto sale normalmente.",
   "Pude elegir el plato que quería sin mirar el precio. Después lo miré igual, por formación familiar.",
   "El desayuno del hotel estaba incluido. Jamás en mi casa desayuné con tanta responsabilidad."],
  "Lo de comprar al por mayor me funciona bárbaro. Salvo con los alfajores, que me duran lo mismo.",
  "Le pedí al carnicero algo bueno y barato. Me preguntó cuánta gente venía y a cuántos quería de verdad.",
  "Al final la diferencia entre una picada y un almuerzo es si cuando llega la cuenta alguien sigue con hambre.",
  "Mi viejo me enseñó a no gastar plata que no tengo. Después el banco me ofreció una tarjeta de crédito.",
  "Antes los viernes salía a tomar algo. Ahora salgo los jueves porque tengo reintegro.",
  "El débito automático tiene más constancia que yo en el gimnasio.",
  "Antes ahorraba para viajar. Ahora viajo al supermercado y trato de ahorrar."
];
const night251=[
  "Mi estabilidad económica depende bastante de no entrar a Mercado Libre aburrido.",
  "El domingo hago planes para ahorrar. El viernes hago excepciones.",
  "El problema no es darse un gusto. Es tener gustos todos los días.",
  "Tengo tantas suscripciones que, si dejo de trabajar, varias empresas entran en crisis.",
  "Hay gente que organiza sus vacaciones según el clima. Yo según la fecha de cierre de la tarjeta.",
  "Mi sueldo aumentó. Mis gastos se enteraron antes que yo.",
  ["El que propuso «cada uno lleva algo» a la juntada se ganó el derecho a elegir la música.",
   "Me quedó plata de la salida del sábado. Volver con el mismo abrigo también fue un logro.",
   "En el grupo todos dicen «algo tranqui». El peligro es cuando uno manda un link con pileta."],
  "Cancelé una suscripción que no usaba hace ocho meses. Me llevó treinta segundos ahorrar lo que desperdicié durante todo un año.",
  "El problema de comprar en cuotas es que las decisiones de diciembre las sigue pagando tu versión de junio.",
  "Nada más peligroso que un «me lo merezco» después de un mal día.",
  ["Si me pagan todos los que me dijeron «ahora te transfiero», mañana invito yo de nuevo.",
   "Hoy miré el resumen y me acordaba de todas las compras. No sé si felicitarme por las cuentas o por la memoria.",
   "Te das cuenta de que creciste cuando te cancelan una salida y calculás enseguida cuánto te ahorraste."],
  "La prueba gratis dura siete días. Yo me acuerdo de cancelarla a los siete días y diez minutos.",
  "Pasé de buscar departamentos con balcón a buscar departamentos con las expensas incluidas en la foto.",
  "Mis amigos quieren hacer un viaje juntos. Yo todavía estoy tratando de que me paguen el hielo del último asado.",
  ["La salida más barata era ir al cine. Hasta que al de adelante se le ocurrió preguntar cuánto estaba el balde de pochoclos.",
   "Salí con efectivo para gastar solo eso. La parte importante fue dejar el celular sin batería.",
   "Sabés que la cita salió bien cuando pagás el estacionamiento y te sorprende la cantidad de horas."],
  "En casa hay cinco plataformas para ver películas y terminamos viendo en el celular qué película recomiendan.",
  "Dije que este año no cambiaba el teléfono. Por ahora vengo bien. Ya le cambié todo menos el teléfono.",
  "Seis cuotas sin interés. El interés lo perdí yo en la segunda y todavía me quedan cuatro.",
  "Qué rápido pasa el sueldo y qué lento pasa el mes.",
  ["Mi mejor decisión económica de la semana fue contestar «ya comí» y caer directo al truco.",
   "Hoy terminé de pagar el sillón. Por primera vez me siento y me relajo del todo.",
   "En un asado siempre hay uno que trae la ensalada y se va con carne para mañana. Lo respeto."],
  "Alquilé una cabaña para desconectar. Cada tanto me conecto para ver si ya me devolvieron el depósito.",
  "Mi truco para no comprar de más por internet es olvidarme la clave. Lo malo es que a veces me llega un código.",
  "Me ahorré la instalación mirando un tutorial. El técnico después me cobró instalación y desinstalación.",
  "Puse «ordenar por menor precio» y lo primero que apareció fue la funda de lo que quería comprar.",
  ["Hay dos maneras de volver temprano de una fiesta. Estar cansado o mirar cuánto sale el auto si esperás una hora más.",
   "El mejor mensaje del día fue «ya te transferí». Y esta vez era verdad.",
   "Cuando te dicen «la entrada es gratis», fijate cuánto sale el agua adentro."],
  "Mi hermana y yo dividimos el regalo de mamá. Yo lo compro y ella divide el pago en varios «mañana te paso».",
  "Lo de «última unidad disponible» me preocupó tanto que volví a mirar seis meses después. Ahí sigue.",
  "Una vez usé el gimnasio del hotel todos los días. Evidentemente lo que me faltaba para entrenar eran vacaciones.",
  ["Propuse mirar el partido en casa para gastar menos. Ahora estoy tratando de que sea en la casa de otro.",
   "Separé el ahorro apenas cobré. Me conozco desde hace años, era la única forma.",
   "Nunca sabés cuántos amigos tenés hasta que avisás que compraste una parrilla."],
  "A mi viejo le parecía una locura pagar por ver tele. Por suerte nunca le tuve que explicar que también pago para que no tenga publicidad.",
  "En el grupo de las vacaciones ya cambiamos tres veces el año del nombre. Nos falta elegir el destino.",
  "El casamiento era sin lista de regalos. Qué alivio, pensé, hasta que vi el alias.",
  "Dejé la compra para mañana. A la mañana ya no la quería. Resulta que necesitaba dormir.",
  "A los veinte elegía un bar por la música. Ahora me importa bastante si se puede estacionar gratis.",
  "Elegí retirar en el local para ahorrarme el envío. El estacionamiento salía el doble.",
  "El plan familiar salía más barato. Ahora tengo que organizar una cobranza todos los meses en el grupo de la familia."
];
const byMood251=lines=>[0,1,2].map(i=>lines.slice(0,32).map(x=>typeof x==="string"?x:x[i]));
const humor=[...byMood251(noon251),...byMood251(night251),noon251.slice(32),night251.slice(32)];
function messageFor({date,hour,mood,kind}){
  if(hour===13||hour===21){
    const pos=Math.floor(Date.parse(date)/86400000)%36;
    const night=hour===21?1:0;
    return pos>=32?humor[6+night][pos-32]:humor[3*night+([0,1,2].includes(mood)?mood:2)][pos];
  }
  return ({
    due:"Abrí Mi mes para ver tus pagos.",
    pulse:"Tu semana en números ya está lista. Mirá qué cambió.",
    promo:"Hay una promo para tu medio de pago. Revisá las condiciones antes de comprar.",
    pace:"Tus gastos puntuales subieron esta semana. Revisá los últimos movimientos.",
    saving:"Bajaron tus gastos puntuales esta semana. ¿Apartamos la diferencia?"
  })[kind]||"Tenés una novedad en tu resumen. Abrí Fin de Mes para verla.";
}

// Adapt an existing push instead of scheduling extra messages or using timers.
const NOTICE_CACHE="fd-reminders-v1";
self.addEventListener("message",e=>{
  if(!e.data||typeof e.data!=="object"||!("agenda22" in e.data))return;
  e.waitUntil((async()=>{
    if(!e.data.agenda22){await caches.delete(NOTICE_CACHE);return;}
    const cache=await caches.open(NOTICE_CACHE);
    await cache.put("./__reminders",new Response(JSON.stringify(e.data.agenda22)));
  })());
});
async function reminder22(info){
  const cache=await caches.open(NOTICE_CACHE);
  const data=await (await cache.match("./__reminders"))?.json();
  if(!data)return;
  const date=new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Argentina/Buenos_Aires"}).format(new Date());
  const sent=await (await cache.match("./__last"))?.json()||{};
  const all=data.notices?.[date]||[];
  const dues=all.filter(item=>!item.refresh);
  const list=dues.length?dues:all;
  const messages={near:"Tu sueldo está en tiempo de descuento. Cuidá la reserva.",risk:"Se vienen pagos que podrían tocar tu reserva. Revisá Mi mes.",
    used:"Empezaste a usar tu reserva. Mirá cuánto queda.",half:"Tu reserva pidió un tiempo. Ya usaste la mitad o más."};
  const key=data.cycle+":"+data.alert;
  let body;
  if(list.length&&sent.date!==date){
    const item=list[0],when=item.advance?"Mañana":"Hoy";
    body=item.refresh?"¿Ya te llegó el resumen? Actualizá tu tarjeta en Mi mes.":
      list.length>1?"Tenés "+list.length+" vencimientos próximos. Revisá las fechas en Mi mes.":
      item.approx?"Por estas fechas suele vencer "+item.subject+". ¿Ya te llegó la factura?":
      when+" vence "+item.subject+". "+(item.advance?"No te duermas.":"¿Ya pagaste?");
    sent.date=date;
  }else if(!data.quiet&&data.alert&&sent.key!==key&&data.asOf===date){
    body=messages[data.alert];sent.key=key;
  }else if(info.kind==="due"){
    body="¿Cómo viene tu mes? Tenés el resumen en Mi mes.";
  }
  if(body){
    await cache.put("./__last",new Response(JSON.stringify(sent)));
    return body;
  }
}
self.addEventListener("push",event=>{
  let info={};
  try{info=event.data?.json()||{};}catch{}
  event.waitUntil((async()=>{
    const special=await reminder22(info).catch(()=>null);
    const view=special?"month":info.kind==="promo"?"radar":info.kind==="due"?"month":info.hour===18?"movements":"dashboard";
    await self.registration.showNotification("Fin de Mes",{
      body:special||messageFor(info),data:{view},tag:"fd-"+(info.hour||9),icon:"./fd-192.png"
    });
  })());
});
self.addEventListener("notificationclick",event=>{
  event.notification.close();
  event.waitUntil((async()=>{
    const view=event.notification.data?.view||"dashboard";
    const url=new URL("./#"+view,self.registration.scope);
    const windows=await self.clients.matchAll({type:"window"});
    const app=windows.find(w=>new URL(w.url).pathname===url.pathname);
    if(!app)return self.clients.openWindow(url.href);
    await app.focus();
    app.postMessage({fdView:view});
  })());
});
