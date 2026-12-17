# Compras y pagos

Siempre sobre la sociedad elegida arriba a la derecha.

- **Proveedores**: datos fiscales, plazo de pago, cuenta de gasto que se propone en sus facturas y si se le retiene Ganancias.
- **Facturas recibidas**: *Cargar factura* abre *Agregar factura de compras*, con la misma lógica que APPLYSYS:
  - **Encabezado**: proveedor, comprobante (Factura A, B o C; factura en dólares; Factura E; notas de crédito A, B o C; nota de débito A), prefijo y número (se completan con ceros), fecha, **fecha DDJJ** (el período del libro IVA en que se declara; si queda vacía, vale la fecha de la factura), vencimiento (vacío: la fecha más el plazo del proveedor) y cotización si es en dólares. Una nota de crédito o débito pide a qué factura ajusta.
  - **Cuentas**: una línea por cuenta contable, con tasa de IVA (21 %, 10,5 %, 27 %, 5 %, 2,5 %, 0 %, exento o no gravado), importe, importe IVA, departamento y comentario. Si cargás el importe, el IVA sale solo; si cargás el IVA, sale el importe. La primera línea propone la cuenta del proveedor y cada línea nueva copia la cuenta y la tasa de la anterior. En las facturas B, C y E la línea entra como no gravada.
  - **Percepciones**: IIBB con su provincia, o IVA.
  - Abajo se ven neto gravado, no gravado, IVA, percepciones y total. *Grabar* la contabiliza: cada cuenta de las líneas al debe, IVA crédito fiscal y percepciones, contra Proveedores.
  - Al abrir una factura se ven sus líneas y percepciones. Arriba de la lista se ve cuánto hay a pagar y cuánto está vencido. Las facturas cargadas antes de este cambio quedaron con una línea con su cuenta de gasto.
- **Órdenes de pago**: ver abajo.
- **Sueldos**: ver abajo.
- **Cuenta corriente**: lo que le debemos a cada proveedor, movimiento por movimiento.
- **IVA compras** y **Retenciones practicadas**: por período, descargables para el contador.
- **Históricos APPLYSYS**: las facturas de compra y las órdenes de pago de 2026 copiadas de APPLYSYS, de solo consulta.

## Órdenes de pago
Como en APPLYSYS. La lista tiene una columna por forma de pago (Transferencia, Cheque, Cheque 3ro, Efectivo; solo las que se usan) y los comprobantes que cancela cada orden.

*Nueva orden de pago*:
1. **Proveedor, emisión y número** (vacío: el que sigue). Arriba aparece si al proveedor **se le retiene o no**, con el motivo, quién lo definió y cuándo. Si nadie lo definió todavía, avisa; con *Definir* o *Cambiar* se marca ahí mismo, con el motivo, y vale para todas las órdenes siguientes y para todos.
2. **Comprobantes a aplicar**: tildá las facturas (o *Marcar todos*); el importe propone el saldo y se puede cambiar para un pago parcial.
3. **Retenciones**: la de Ganancias se calcula sola (ver abajo); IVA, IIBB y SUSS se cargan.
4. **Formas de pago**: una o varias (transferencia, cheque propio, cheque de terceros, efectivo), cada una con la cuenta de la que sale, el importe, la fecha de acreditación y un comentario ("Orden de pago a proveedor"). **Agregar total** completa lo que falta, como dejar el importe en 0 en APPLYSYS. *Otra forma de pago* suma un renglón.
5. Abajo se ven A aplicar, Retenciones, Pagado y **Diferencia**: tiene que dar cero para grabar (en rojo si no). Sin comprobantes elegidos queda como pago a cuenta.

Se contabiliza: Proveedores contra cada cuenta por lo que salió de ella y Retenciones a depositar.

## Sueldos
Sueldos (SUELDOSPQ), cargas sociales (CARGAS SOCIALES PQ) y retenciones de Ganancias (AFIP RET GCIAS PQ) son **proveedores**, igual que en APPLYSYS: el Billing Report o la factura de AFIP es la deuda y la orden de pago la cancela. Están en Proveedores, Facturas recibidas y Órdenes de pago como cualquier otro, y además juntos en la pestaña **Sueldos** (también en el menú, en Finanzas): lo que se le debe a cada uno, el enlace a su cuenta corriente, y sus facturas y órdenes con los filtros de siempre. Para sumar otro proveedor a esa pestaña, en su ficha tildá *Es de sueldos*.

## Retención de Ganancias automática
En cada proveedor al que se le retiene, se indica el **concepto** (código de régimen de la RG 830: servicios, profesionales, bienes, etc.), si está **inscripto** y, si presentó certificado, hasta cuándo está **excluido**.

Al registrar un pago, la app calcula la retención sola: toma lo que se paga sin IVA, lo suma a lo pagado en el mes a ese proveedor por el mismo concepto, descuenta el mínimo no sujeto, aplica la alícuota o la escala y resta lo ya retenido en el mes. Muestra el cálculo y propone lo que hay que transferir. El cálculo queda guardado en el pago.

Las tablas de la RG 830 se revisan todos los meses contra ARCA y el Boletín Oficial; si cambian, se agregan con su nueva vigencia y te llega un aviso.

## Pasar los proveedores desde APPLYSYS
En APPLYSYS: Compras → Proveedor → Exportaciones de Proveedores → "Proveedores. Cartera" → Exportar. En la app: Proveedores → *Importar desde APPLYSYS* y elegir ese Excel. Se toma condición de IVA, inscripción en Ganancias y concepto (Servicios = 94, Bienes = 78, Honorarios = 119, Alquileres = 31). A monotributistas, exentos y del exterior no se les retiene. Al final muestra (y deja descargar) la lista de los que conviene revisar.
