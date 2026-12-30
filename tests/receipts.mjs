// Ejecutar con Node 22.7 o superior: node --test tests/receipts.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {parseReceipt} from "../receiptParser.js?v=1";

const parse=(t,c)=>parseReceipt(t,"2026-12-30",c);
const samples=[
  ["Supermercado\nSubtotal $50.000\nDescuento -$ 5.000\nIVA incluido 7.809,92\nTOTAL $45.000\nEfectivo 50.000\nVuelto 5.000",4500000],
  ["Monto total: $ 1.250.000,50",125000050],
  ["Importe total\n$ 9.001,07",900107],
  ["T O T A L    $ 4020,5",402050],
  ["TOTAL: 985.77",98577],
  ["Total $ 0,01",1],
  ["Total ARS 1,250,345.98",125034598],
  ["Importe neto gravado $ 10.000\nIVA 21% $2.100\nIMPORTE TOTAL $ 12.100",1210000],
  ["Subtotal 10.000\nDescuento 2.000\nIVA 21% 1.680\nTotal 9.680",968000],
  ["Importe anterior 55.000\nTotal del período $27.000\nTotal a pagar: $82.000,45",8200045],
  ["Saldo anterior $8.000\nFactura de gas\nMonto a abonar $13.000,63",1300063],
  ["Total 19500\nTotal 19.500,00",1950000],
  ["TOTAL 25.000\nTotal items 9\nTotal impuestos 400\nTotal ahorro 1.500",2500000],
  ["T0TAL $ 15.700,00",1570000],
  ["Transferencia realizada\n$ 16.000,06\nNro. de operación 8400085520013",1600006],
  ["Comprobante de transferencia\nImporte 5730,42\nComisión 5,00\nSaldo disponible $59.900",573042],
  ["Transferencia recibida\n$ 21.000",null],
  ["Transferencia pendiente\nMonto $7.800",null],
  ["Nota de crédito\nTOTAL $90.000",null],
  ["Total -$1.000,00",null],
  ["TOTAL $0,00\nEfectivo $2.500",null],
  ["TOTAL $ 7.600\nEfectivo 10.000\nVuelto 2.100",null],
  ["Subtotal 800\nDescuento 300\nTotal 980",null],
  ["TOTAL $17.000,50\nTOTAL $17.900,00",null],
  ["TOTAL $24.000,40  $34.500,00",null],
  ["Saldo anterior $8.000\nTOTAL 1.900",null],
  ["Importe neto 4.200,00\nIVA 1.500,00\nPago mínimo 128\nCUIT 30-65555253-9",null],
  ["Subtotal $40.000\nTotal IVA contenido $6.400\nTotal descuentos 136",null],
  ["Total precio sin impuestos $9900",null],
  ["TOTAL U$S 1,234.56",null],
  ["TOTAL USD 1.000",null],
  ["TOTAL $ 9O0,00",null],
  ["TOTAL $ 120,00-",null],
  ["TOTAL $ 123,45 −",null],
  ["TOTAL $ 2.500,90\nTOTAL $ 9O0,00",null],
  ["Total sin promociones 8800",null],
  ["TOTAL $ 0,00\nImporte total 3.210,15",null],
  ["TOTAL $ 200.500,999",null],
  ["TOTAL 12/12/2026",null],
  ["Total artículos 47\nTotal unidades 18\nTotal de productos $400",null],
  ["Importe total de percepciones $4.000",null],
  ["Factura B\nPrimer vencimiento 12/02/2026 $ 50.000\nSegundo vencimiento 15/02/2026 $53.000",null],
  ["Efectivo $ 10000\nVuelto $ 1500",null],
  ["Fecha de emisión 27/12/2026\nPunto de venta: 40523\nCAE 1254789456312",null],
  ["",null]
];
for(const [text,expected] of samples)test(text.replaceAll("\n"," · "),()=>assert.equal(parse(text).cents,expected));

test("Solo elegir entre los totales, sin arrastrar subtotales ni el efectivo",()=>{
  assert.deepEqual(parse("Subtotal 1500\nTotal 1000\nTOTAL 1100\nEfectivo 2500").options,[100000,110000]);
});
test("No autocompletar números de baja confianza o en otra moneda",()=>{
  assert.equal(parse([{text:"TOTAL 9899",quality:30}]).cents,null);
  assert.equal(parse("Total $199","USD").cents,null);
});
test("Conservar la fecha de emisión, nunca el vencimiento",()=>{
  assert.equal(parse("Emisión 16/12/26\nVence 25/12/2026").date,"2026-12-16");
  for(const d of ["31/02/2026","29/02/26","Vto. 01/02/26","2027-01-01","CAE Vencimiento 01/01/26"])assert.equal(parse(d).date,"");
  assert.equal(parse("2024-02-29").date,"2024-02-29");
  assert.equal(parse("Martes 22 de diciembre de 2026").date,"2026-12-22");
});
test("Reconocer comercio, rubro y medio",()=>{
  for(const [name,category] of [["COTO","Supermercado"],["EDESUR","Servicios"],["YPF","Transporte"],["Farmacity","Salud"],["Restaurante Sur","Comida"]]){
    const r=parse(name+"\nTotal a pagar 5000\nVISA DÉBITO");
    assert.equal(r.category,category);assert.equal(r.method,"Debito");
  }
  const mp=parse("Comprobante de transferencia\nMercado Pago\n$ 17.000\nPara\nFarmacia Central");
  assert.equal(mp.description,"Farmacia Central");
  assert.equal(mp.method,"Transferencia");
  assert.equal(mp.category,"Salud");
});
test("Excluir etiquetas y números privados de la descripción sugerida",()=>{
  const r=parse("Factura B\nCUIT 20-00000000-1\n<script>ejemplo</script>\nTOTAL $145,55");
  assert.doesNotMatch(r.description,/[<>"'&]|\d{6}/);
});
test("Repetir el cálculo en centavos con distintas magnitudes",()=>{
  for(let i=1;i<150;i++){
    const price=i*163701,disc=i*1264,cents=price-disc;
    const money=n=>(n/100).toLocaleString("es-AR",{minimumFractionDigits:2,maximumFractionDigits:2});
    const input="Subtotal $ "+money(price)+"\nDescuento -$ "+money(disc)+"\nTotal a pagar $ "+money(cents);
    assert.equal(parse(input).cents,cents);
  }
});
