# Compras y pagos

Siempre sobre la sociedad elegida arriba a la derecha.

- **Proveedores**: datos fiscales, plazo de pago, cuenta de gasto que se propone en sus facturas y si se le retiene Ganancias.
- **Facturas recibidas**: *Cargar factura* pide proveedor, número, fecha, neto, IVA (propone 21 %), percepciones y no gravado. El vencimiento, si se deja vacío, es la fecha más el plazo del proveedor. Arriba se ve cuánto hay a pagar y cuánto está vencido. Se contabilizan solas.
- **Pagos**: lo transferido, desde qué cuenta, las retenciones que practicamos y qué facturas cancela (*Elegir todas* propone el saldo de cada una). Se contabiliza: Proveedores contra el banco y Retenciones a depositar.
- **Cuenta corriente**: lo que le debemos a cada proveedor, movimiento por movimiento.
- **IVA compras** y **Retenciones practicadas**: por período, descargables para el contador.

## Retención de Ganancias automática
En cada proveedor al que se le retiene, se indica el **concepto** (código de régimen de la RG 830: servicios, profesionales, bienes, etc.), si está **inscripto** y, si presentó certificado, hasta cuándo está **excluido**.

Al registrar un pago, la app calcula la retención sola: toma lo que se paga sin IVA, lo suma a lo pagado en el mes a ese proveedor por el mismo concepto, descuenta el mínimo no sujeto, aplica la alícuota o la escala y resta lo ya retenido en el mes. Muestra el cálculo y propone lo que hay que transferir. El cálculo queda guardado en el pago.

Las tablas de la RG 830 se revisan todos los meses contra ARCA y el Boletín Oficial; si cambian, se agregan con su nueva vigencia y te llega un aviso.

## Pasar los proveedores desde APPLYSYS
En APPLYSYS: Compras → Proveedor → Exportaciones de Proveedores → "Proveedores. Cartera" → Exportar. En la app: Proveedores → *Importar desde APPLYSYS* y elegir ese Excel. Se toma condición de IVA, inscripción en Ganancias y concepto (Servicios = 94, Bienes = 78, Honorarios = 119, Alquileres = 31). A monotributistas, exentos y del exterior no se les retiene. Al final muestra (y deja descargar) la lista de los que conviene revisar.
