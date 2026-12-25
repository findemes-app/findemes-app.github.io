# FindeMes 2.0

Ayudar a decidir cuánto gastar hasta el próximo cobro, cuándo comprar y qué beneficios aprovechar en Argentina.

## Desarrollo

- Trabajar en findemes-v2. Preservar main hasta validar los cambios.
- Costo cero, sin pagos automáticos ni dependencia de IA externa.
- Mantener datos personales fuera del repositorio. Verificar respaldos antes de migrar.
- Automatizar la actualización de promociones y revisar excepciones semanalmente.

## Orden de trabajo y pruebas

1. Verificar aislamiento de usuarios y sincronización sin sobrescribir cambios de otro dispositivo.
2. Separar gastos fijos, extraordinarios y variables. Un alquiler de $400.000 pagado el 2 de diciembre debe contar una sola vez al proyectar el día 5.
3. Incorporar fechas de cobro, cierres, vencimientos y cuotas. Simular compras sin alterar el saldo.
4. Probar el radar con una fuente autorizada. Guardar vigencia, condiciones, tope, enlace y última verificación. Ocultar promociones vencidas o incompletas.
5. Generar un piloto automático de ahorro semanal sobre compras previstas. Separar ahorro potencial y confirmado. Contar cada reintegro una sola vez y descontar devoluciones.
6. Validar en celular y escritorio, con y sin conexión, antes de publicar.
