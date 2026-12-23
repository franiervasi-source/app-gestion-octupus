# Ventas y cobranzas

Reemplaza al Tablero de facturación. Se entra desde el inicio con **Plan de facturación**, **Comprobantes**, **Cobros y cuenta corriente**, **Cobranza proyectada** o **Clientes**.

## Plan de facturación
Una fila por cliente y servicio y una columna por mes. Cada celda es una cuota, con su color:

| Color | Significa |
| --- | --- |
| Rojo | Facturada y vencida |
| Naranja | Pendiente de facturar (el mes ya llegó) |
| Violeta | Facturada, a cobrar |
| Blanco | Por facturar (mes futuro) |
| Verde | Cobrada |

Los recuadros de arriba suman cada estado; tocar uno filtra la grilla. Con ‹ y › se ven otros meses.

**Nuevo contrato**: el plan se arma desde la app. Elegí el cliente (o *+ Cliente nuevo*), el servicio (o *+ Servicio nuevo*), la moneda, el neto de cada cuota, la alícuota de IVA, el primer y el último mes y la frecuencia (mensual, bimestral, trimestral, cuatrimestral, semestral o anual). Antes de crear, la app muestra cuántas cuotas va a generar y el total del contrato.

**Cambiar una cuota**: tocá la celda. Ahí podés *Cambiar monto*, *Cambiar mes* (mover la cuota a otro mes), *Sumar cuotas al servicio* (por ejemplo, una renovación) o *Borrar cuota* si todavía no tiene facturas. Todo queda en la auditoría.

**Importar el Gantt** (solo para la carga inicial): botón *Importar Gantt* y elegir el Excel. Crea los clientes y servicios nuevos y actualiza los montos. Se puede repetir cada vez que cambie el Excel: no duplica.

**Tocar una celda** muestra sus facturas y permite registrar la factura de esa cuota, asignarle una ya cargada, quitarla o cambiar el monto.

Arriba aparecen avisos cuando hay algo que resolver: facturas cobradas con diferencia de cambio sin nota de débito, cobros parciales o facturas sin cuota.

## Comprobantes
Facturas, notas de crédito y de débito con su saldo y estado. *Nuevo comprobante* pide cliente, número, fecha, moneda e importes; en dólares propone el tipo de cambio BNA del día anterior. El vencimiento, si se deja vacío, es la fecha más el plazo de pago del cliente. Una nota de crédito o débito indica a qué factura ajusta.

**Factura de Crédito Electrónica MiPyME (FCE):** en las facturas A en pesos o dólares de Pizquiz, la app propone si va como FCE o como factura común y dice por qué. Propone FCE cuando el cliente está marcado como gran empresa que la recibe y el total en pesos llega al mínimo de ARCA ($ 5.549.862 desde el 14/04/2026). Se puede cambiar a mano; la app muestra qué proponía. En la lista, las FCE llevan la marca *FCE*.

**Leyenda del tipo de cambio:** en dólares, si se usa el BNA propuesto, el detalle lleva solo `TC BNA DIVISA VENTA $1629.00| 11/12/2026` (la cotización del día hábil anterior).

Anular un comprobante requiere el permiso *Aprobar y cerrar*.

## Cobros
*Registrar cobro*: cliente, fecha, número de recibo (si se deja vacío, la app pone el siguiente al último, siguiendo la numeración de APPLYSYS), **las formas de cobro** y las retenciones. Como en el recibo de APPLYSYS, un mismo cobro puede tener varias formas: **transferencia** o **efectivo** (se elige la cuenta de Caja y bancos donde entró) y **cheque de terceros** (número, fecha de pago y banco; queda en la cartera de cheques de Caja y bancos y el asiento lo manda a Valores a depositar). Abajo se listan las facturas con saldo para aplicar el cobro; *Repartir lo cobrado* lo distribuye de la más vieja a la más nueva. Si entró más que lo facturado (subió el dólar), la factura queda "Falta ND por diferencia de cambio" hasta que se cargue la nota de débito. Al cargar el cobro, la app muestra el importe de esa nota de débito (o de crédito, si bajó el dólar): neto e IVA 21 %, listo para emitir.

*Ver recibo* (en el detalle del cobro) abre el recibo para imprimir o guardar en PDF: datos de la sociedad (razón social, domicilio, CUIT e Ingresos Brutos, que se cargan en Administración › Sociedades), cliente, comprobantes que cancela, formas de pago y retenciones. Anular un cobro anula también los cheques que seguían en la cartera.

## Históricos APPLYSYS
Las facturas que emitimos y los recibos de 2026 copiados de APPLYSYS, de solo consulta (si algo está mal, se corrige en APPLYSYS y se vuelve a copiar). Tienen la marca APPLYSYS también en Comprobantes y Cobros.

## Cuenta corriente
Todos los movimientos de un cliente en pesos con el saldo acumulado.

## Cobranza proyectada
Cuándo debería entrar la plata, por mes: facturas con saldo a su vencimiento y cuotas sin facturar según el plazo de pago del cliente. Lo atrasado aparece primero.

## Retenciones sufridas
Las retenciones de los cobros entre dos fechas, con CUIT del cliente. *Descargar para el contador* genera un archivo que se abre en Excel.

## Clientes
Datos fiscales, plazo de pago, moneda de facturación y servicios de cada cliente. La marca *Gran empresa: recibe FCE* define si se le propone FCE; si el cliente pide factura común por sus impuestos, se escribe el motivo y la app deja de proponerle FCE.
