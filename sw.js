const CACHE_NAME = "findemes-v32";
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "advisor.js?v=25",
  "statement.js?v=25",
  "agenda.js?v=25",
  "notebook.js?v=25",
  "payments.js?v=25",
  "control.js?v=25",
  "main.js?v=25",
  "App.js?v=25",
  "finance.js?v=23",
  "planTools.js?v=25",
  "receipt.js?v=25",
  "receiptReader.js?v=25",
  "receiptParser.js?v=25",
  "amounts.js?v=1",
  "cloud.js?v=15",
  "styles.css?v=28",
  "icons.js?v=15",
  "AuthPanel.js?v=15",
  "Dashboard.js?v=25",
  "IndependentModePanel.js?v=21",
  "AddExpenseModal.js?v=25",
  "AddIncomeModal.js?v=25",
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
const humor=[
 [
  "El menú ejecutivo viene sin el sueldo ejecutivo. Raro.",
  "Hoy el plato del día es lo que haya en el táper.",
  "El delivery cobra envío. Mi heladera queda a tres pasos.",
  "El almuerzo de ayer acaba de renovar por una temporada.",
  "A esta altura, el pan de la panera ya es entrada y guarnición.",
  "La milanesa de ayer volvió en formato sándwich. Cine.",
  "El tenedor libre nos vio llegar y llamó al contador.",
  "Hoy hacemos cocina de autor. El autor es el que dejó arroz.",
  "El combo agrandado agranda todo menos el mes.",
  "Si le ponemos perejil, nadie nota que es la tercera vez que comemos esto.",
  "Mi táper tiene más kilómetros que el 60.",
  "Hoy cocinamos a fuego lento. Hasta que aparezca una promo.",
  "El queso rallado ya pide reunión de consorcio antes de salir.",
  "La vianda vino en envase de helado. Doble decepción.",
  "El menú degustación consiste en probar si quedó algo.",
  "Ese café viene con escritura o es solo la taza.",
  "El postre de hoy es mirar la carta y hacer comentarios.",
  "Le puse nombre francés a las sobras y ahora tengo un bistró.",
  "El almuerzo incluye bebida. Se llama canilla y es de la casa.",
  "Hoy el chef recomienda no abrir la app de delivery con hambre.",
  "La docena de empanadas se está negociando por unidad.",
  "Si el almuerzo es de trabajo, que lo pague el trabajo.",
  "El huevo frito llegó a gerente de proteínas.",
  "La guarnición pidió pasar a plato principal. Aprobado.",
  "El plato de hoy se llama «había que usarlo».",
  "El freezer acaba de revelar un plazo fijo de tuco.",
  "La promo para dos y yo estamos buscando socio.",
  "Con lo que sale la ensalada, espero que venga con la quinta.",
  "El pan de ayer entró a la tostadora y salió con trabajo nuevo.",
  "A la pizza de anoche le tocó doble turno.",
  "Hoy el barista es el que sabe dónde está el café instantáneo.",
  "El almuerzo viene con espectáculo. Yo calculando el total."
 ],
 [
  "La vianda hoy se ganó un día de home office.",
  "Un almuerzo tranquilo. Casi da para pedir la carta sin ir a la columna derecha.",
  "Hay margen para el postre. No para comprar la confitería.",
  "El táper está orgulloso de lo lejos que llegamos.",
  "Se puede agregar palta sin convocar una asamblea.",
  "Hoy el café podría venir con medialuna y sin debate parlamentario.",
  "La calculadora pidió un recreo para almorzar.",
  "El menú del día nos saluda de igual a igual.",
  "El almuerzo viene bien. El mozo ya nos ofreció el sector con mantel.",
  "Qué elegancia mirar primero los ingredientes.",
  "El flan mixto presentó una propuesta bastante razonable.",
  "Hoy se puede decir «con papas» sin mirar al horizonte.",
  "El presupuesto y el almuerzo se están llevando sospechosamente bien.",
  "El sánguche de miga nos trata de usted.",
  "Se respira estabilidad. O es la panadería de la esquina.",
  "El directorio autorizó una aceituna extra en la pizza.",
  "La vianda cumplió objetivos. Se merece un tenedor de metal.",
  "Hoy la cuenta de la mesa no tiene música de suspenso.",
  "Con esta organización, hasta el mozo te pide consejos.",
  "La sobremesa viene sin Excel. Hermoso.",
  "El almuerzo está bajo control. El mostrador de tortas, en observación.",
  "Mirá esa tranquilidad para elegir la salsa.",
  "El menú ejecutivo por fin encontró a su ejecutivo.",
  "El café de hoy tiene aroma a decisiones bastante decentes.",
  "El postre quiere saber si sigue abierta la inscripción.",
  "La billetera está tan relajada que pidió mesa afuera.",
  "Hoy hay aire para almorzar sin hacer una división larga.",
  "El pan vino calentito y las cuentas, bastante ordenadas. Qué país.",
  "Se ve que alguien hizo los deberes antes de pedir el menú.",
  "Hasta el ticket parece más simpático después de organizarse.",
  "El ministro de Economía de la mesa se merece un aplauso.",
  "La pausa del almuerzo viene con paz mental de guarnición."
 ],
 [
  "¿Quién puso una panadería justo donde paso con hambre?",
  "Un almuerzo de cinco minutos y cuarenta eligiendo qué pedir.",
  "El hambre nunca fue buena administradora del carrito.",
  "La ensalada de frutas siempre termina siendo una reunión de manzanas.",
  "La mitad de la jornada y ya llevamos tres debates sobre empanadas.",
  "La promo dice «para compartir». No aclara con quién.",
  "El verdadero amigo te avisa que la guarnición viene aparte.",
  "¿A partir de cuántos mates cuenta como almuerzo?",
  "El grupo para pedir comida acaba de entrar en cuarto intermedio.",
  "Una cosa es tener hambre y otra leer «envío gratis».",
  "La foto del combo fue tomada en circunstancias irrepetibles.",
  "La carta es un QR. La indecisión sigue siendo artesanal.",
  "El mozo pregunta si ya elegimos. Ni siquiera elegimos quién arranca.",
  "El café después de comer es el botón de reinicio del adulto.",
  "¿La docena surtida viene con mapa o jugamos a la ruleta?",
  "La milanesa a caballo sigue sin incluir el caballo.",
  "El almuerzo se enfría mientras averiguamos quién tiene descuento.",
  "¿El sánguche de la estación suma puntos para viajar?",
  "El cubierto se cobra aparte. La mano la traje de casa.",
  "El precio por kilo está escrito para gente con telescopio.",
  "El delivery ya dobló la esquina. Según el mapa, hace veinte minutos.",
  "Pedir «lo de siempre» es tener una suscripción sin contraseña.",
  "El que organiza el pedido grupal merece vacaciones pagas.",
  "La servilleta del bar distribuye la grasa con una precisión increíble.",
  "La heladera tiene luz. Ideas todavía no.",
  "El almuerzo de oficina siempre incluye una investigación sobre un tenedor.",
  "Si el café viene en frasco, preparate para la explicación del precio.",
  "El tomate del sándwich se acaba de bajar dos paradas antes.",
  "¿Quién inventó la porción individual y por qué tenía tan poca hambre?",
  "Hay dos tipos de personas. Las que traen táper y las que preguntan qué trajiste.",
  "El pancho completo tiene más trámites que una escritura.",
  "El ticket del súper ya se puede leer por capítulos."
 ],
 [
  "Este mes vino con tiempo suplementario y penales.",
  "La billetera pidió que la saquen del grupo de las salidas.",
  "La tarjeta mandó «tenemos que hablar» y apagó el celular.",
  "Estamos haciendo equilibrio y encima venden pochoclos abajo.",
  "El sueldo se fue sin despedirse. Muy de él.",
  "El resumen de la tarjeta ya califica como thriller argentino.",
  "Esta noche hacemos turismo interno. Del sillón a la cocina.",
  "El presupuesto está estirando como si mañana corriera una maratón.",
  "El mes se está haciendo el largo. Ya entendimos el personaje.",
  "La salida de hoy es cerrar sesión en el carrito.",
  "Estamos en modo ahorro de energía. También de otras cosas.",
  "Las cuotas se organizaron y vinieron todas al cumpleaños.",
  "El presupuesto necesita que el mes colabore un poquito.",
  "Hoy el lujo es poner «seguir viendo» sin alquilar otra película.",
  "El calendario está cobrando por minuto.",
  "A la billetera le vendría bien un fin de semana largo de descanso.",
  "El saldo y yo estamos negociando una tregua hasta mañana.",
  "Esta serie tiene demasiados capítulos. Hablo del mes.",
  "El carrito quedó en favoritos. Ahí no paga alquiler.",
  "Hoy la única ronda que invitamos es de mate.",
  "El antojo nocturno fue derivado a la comisión de mañana.",
  "El mes tiene menos cintura que un arquero de metegol.",
  "La billetera salió a tomar aire y volvió con un cupón.",
  "Se nos achicó la cancha. Jugamos cortito y al pie.",
  "Por hoy cerramos la caja y abrimos una serie.",
  "El calendario podría saltear la intro hasta el día de cobro.",
  "El mes está para defender el empate con línea de cinco.",
  "Las cuentas se pusieron dramáticas. Bajemos la música de fondo.",
  "El próximo gasto tiene que traer dos referencias y garantía propietaria.",
  "Mañana seguimos remando. Hoy estacionamos el kayak.",
  "El presupuesto pidió una noche sin efectos especiales.",
  "El mes vino picante. Por suerte el agua de la canilla no tiene cuotas."
 ],
 [
  "Terminamos el día con margen. No le avisen a Mercado Libre.",
  "La billetera quiere saber quién sos y qué hiciste con su dueño.",
  "Cerramos bastante prolijos. El contador imaginario se emocionó.",
  "Las cuentas se acomodaron y ahora no sé de qué quejarme.",
  "Esta noche el Excel duerme de corrido.",
  "La tarjeta se quedó esperando su escena y ya pasaron los créditos.",
  "El presupuesto te puso en mejores amigos.",
  "Qué bien se te da esto de llegar a la noche sin plot twist.",
  "El mes viene ordenado. Guardemos captura por si preguntan.",
  "La alcancía pidió que la llamemos fondo de inversión.",
  "Aplausos para la gerencia de este monoambiente financiero.",
  "El resumen de hoy se puede mirar con la luz apagada.",
  "Hay margen. El carrito ya está ensayando su discurso.",
  "La billetera cerró el día sin pedir cambio de técnico.",
  "Esta administración merece una placa en la heladera.",
  "La tranquilidad financiera combina bastante bien con el pijama.",
  "Hoy las cuentas se fueron a dormir antes que vos.",
  "Estás para dar una charla TED en el grupo familiar.",
  "Hasta las cuotas te saludan con respeto.",
  "El cierre del día se ganó un fueguito en Instagram.",
  "El presupuesto tuvo una jornada tan tranquila que aprendió a tejer.",
  "Hay cierta elegancia en no pelearse con la calculadora.",
  "La economía doméstica acaba de clasificar a la Libertadores.",
  "El saldo está cómodo. Que no se entere el algoritmo de ofertas.",
  "Qué lindo cerrar el día sin convocar al gabinete.",
  "La cuenta del mes te dejaría cinco estrellas.",
  "Esta noche dormimos con las cuentas peinadas para la foto.",
  "El presupuesto te pidió la rutina de entrenamiento.",
  "El control remoto y las cuentas están en su lugar. Milagro doble.",
  "El comité de gastos levantó la sesión entre aplausos.",
  "La organización te queda bien. Casi no te reconocemos.",
  "Se terminó el día y todavía tenemos plan. Qué nivel."
 ],
 [
  "Comprar desde la cama sigue contando como salir de compras.",
  "El carrito de madrugada tendría que pedir dos testigos.",
  "¿Quién decidió que una serie necesita cuatro plataformas?",
  "La suscripción que ibas a cancelar te desea muy buenas noches.",
  "El sillón tiene un imán para los pedidos de helado.",
  "La cuota uno siempre es muy simpática. Después trae amigos.",
  "El envío gratis acaba de pedir que agregues tres cosas más.",
  "El algoritmo sabe que querés zapatillas antes que tus pies.",
  "Hoy fui a mirar precios. Los precios también me miraron.",
  "¿La luz de la heladera se paga por consulta?",
  "El botón «comprar ahora» tiene una urgencia que yo no comparto.",
  "Todo entra en doce cuotas, menos la paciencia.",
  "El paquete llega mañana. El misterio es qué pedimos.",
  "El descuento termina en diez minutos. Mañana vuelve con otro peinado.",
  "El resumen de la tarjeta tiene mejor memoria que el grupo de amigos.",
  "Una vuelta por el shopping también cuenta como deporte de riesgo.",
  "Antes de dormir, un minuto de silencio por las pruebas gratis que vencieron.",
  "La cena está lista. Falta decidir quién lava la inversión.",
  "El grupo dijo «algo tranqui» y ya están mirando cabañas.",
  "El historial de compras es una autobiografía sin filtro.",
  "Los gastos hormiga hoy tuvieron reunión de consorcio.",
  "¿El delivery de helado tiene tarifa nocturna o detecta desesperación?",
  "En mi casa la caja de galletitas administra el fondo de costura.",
  "El carrito se guarda solo. Ojalá la ropa hiciera lo mismo.",
  "Esa promo de almohadas sabe demasiado de mis horarios.",
  "El control de gastos empieza por encontrar el ticket en el lavarropas.",
  "La última compra del día siempre se anuncia como la última.",
  "El despertador de mañana y el carrito de hoy piden cinco minutos más.",
  "La cena para dos incluye una discusión sobre qué mirar.",
  "Qué fácil sería ahorrar si las ofertas también se fueran a dormir.",
  "La billetera digital también merece que la pongan a cargar.",
  "El cierre de caja se demora porque alguien perdió el lápiz."
 ],
 [
  "Mediodía de gala. El táper vino con la tapa que le corresponde.",
  "Hoy la pregunta del millón es quién se terminó la mayonesa.",
  "El menú dice «precio de mercado». ¿De qué mercado estamos hablando?",
  "Alguien abrió un paquete de papas y ahora somos una cooperativa."
 ],
 [
  "Se hizo de noche y todavía nadie sabe quién pagó la última ronda.",
  "Mañana arranca la dieta del carrito. Hoy ya se lavó los dientes.",
  "El partido terminó. Las cuotas van por el primer tiempo.",
  "El pijama tiene bolsillos. Una invitación al gasto innecesario."
 ]
];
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
