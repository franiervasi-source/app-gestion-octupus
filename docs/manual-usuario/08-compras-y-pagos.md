# Compras y pagos

Siempre sobre la sociedad elegida arriba a la derecha.

- **Proveedores**: datos fiscales, plazo de pago, cuenta de gasto que se propone en sus facturas y si se le retiene Ganancias.
- **Facturas recibidas**: *Cargar factura* abre *Agregar factura de compras*, con la misma lógica que APPLYSYS:
  - **Encabezado**: proveedor, comprobante (Factura A, B o C; factura en dólares; Factura E; notas de crédito A, B o C; nota de débito A), prefijo y número (se completan con ceros), fecha, **fecha DDJJ** (el período del libro IVA en que se declara; si queda vacía, vale la fecha de la factura), vencimiento (vacío: la fecha más el plazo del proveedor) y cotización si es en dólares. Una nota de crédito o débito pide a qué factura ajusta.
  - **Cuentas**: una línea por cuenta contable, con tasa de IVA (21 %, 10,5 %, 27 %, 5 %, 2,5 %, 0 %, exento o no gravado), importe, importe IVA, departamento y comentario. Si cargás el importe, el IVA sale solo; si cargás el IVA, sale el importe. La primera línea propone la cuenta del proveedor y cada línea nueva copia la cuenta y la tasa de la anterior. En las facturas B, C y E la línea entra como no gravada.
  - **Percepciones**: IIBB con su provincia, o IVA.
  - Abajo se ven neto gravado, no gravado, IVA, percepciones y total. *Grabar* la contabiliza: cada cuenta de las líneas al debe, IVA crédito fiscal y percepciones, contra Proveedores.
  - Al abrir una factura se ven sus líneas y percepciones. Arriba de la lista se ve cuánto hay a pagar y cuánto está vencido. Las facturas cargadas antes de este cambio quedaron con una línea con su cuenta de gasto.
- **Pagos**: la cuenta de la que sale la plata (obligatoria, se elige de la lista de Caja y bancos), el número de orden de pago (vacío: el que sigue, OP-00000001, OP-00000002…), lo transferido, las retenciones que practicamos y qué facturas cancela (*Elegir todas* propone el saldo de cada una). Se contabiliza: Proveedores contra el banco y Retenciones a depositar.
- **Cuenta corriente**: lo que le debemos a cada proveedor, movimiento por movimiento.
- **IVA compras** y **Retenciones practicadas**: por período, descargables para el contador.

## Retención de Ganancias automática
En cada proveedor al que se le retiene, se indica el **concepto** (código de régimen de la RG 830: servicios, profesionales, bienes, etc.), si está **inscripto** y, si presentó certificado, hasta cuándo está **excluido**.

Al registrar un pago, la app calcula la retención sola: toma lo que se paga sin IVA, lo suma a lo pagado en el mes a ese proveedor por el mismo concepto, descuenta el mínimo no sujeto, aplica la alícuota o la escala y resta lo ya retenido en el mes. Muestra el cálculo y propone lo que hay que transferir. El cálculo queda guardado en el pago.

Las tablas de la RG 830 se revisan todos los meses contra ARCA y el Boletín Oficial; si cambian, se agregan con su nueva vigencia y te llega un aviso.

## Pasar los proveedores desde APPLYSYS
En APPLYSYS: Compras → Proveedor → Exportaciones de Proveedores → "Proveedores. Cartera" → Exportar. En la app: Proveedores → *Importar desde APPLYSYS* y elegir ese Excel. Se toma condición de IVA, inscripción en Ganancias y concepto (Servicios = 94, Bienes = 78, Honorarios = 119, Alquileres = 31). A monotributistas, exentos y del exterior no se les retiene. Al final muestra (y deja descargar) la lista de los que conviene revisar.
