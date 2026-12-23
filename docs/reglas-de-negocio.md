# Reglas de negocio

Criterios aprobados y pendientes. Cada regla nueva se agrega con su fecha y quién la confirmó.

## Confirmadas

| Regla | Fuente | Fecha |
| --- | --- | --- |
| Ejercicio = año calendario | Pedido inicial | 2026-12-09 |
| La app arranca a usarse el 01/01/2027 | Pedido inicial | 2026-12-09 |
| Un usuario por persona, 2FA obligatorio | Pedido inicial | 2026-12-09 |
| Tipo de cambio: serie histórica, se puede actualizar y ver su evolución | Pedido inicial | 2026-12-09 |
| Los clientes del exterior (Paraguay, Ecuador, Uruguay) los factura otra sociedad del grupo desde afuera; Pizquiz nunca emitió factura E | Juan Ignacio | 2026-12-10 |
| Sueldos visibles solo con el permiso `rrhh:ver_sueldos` | Pedido inicial | 2026-12-09 |
| Cierre del ejercicio como APPLYSYS (opción B): asiento de cierre al 31/12 que cancela todas las cuentas y asiento de apertura al 01/01 que las reabre con el mismo saldo, incluidas las de resultado (sin refundición contra Resultado del ejercicio) | Francisco Iervasi | 2026-12-21 |
| La nota de débito por diferencia de cambio va a la cuenta de Diferencias de cambio (en APPLYSYS va a 411 Ventas; en la app se decidió separarla). El importe de la ND es lo cobrado en pesos (con retenciones) menos el total en pesos de la factura, IVA incluido | Francisco Iervasi | 2026-12-21 |

## Tomadas por defecto (a confirmar)

| Regla | Por qué | Cómo cambiarla |
| --- | --- | --- |
| Monedas ARS, USD, MXN y COP | México registra en MXN; Colombia en COP | Tabla `monedas` |
| Tipos de cotización: BNA vendedor, BNA comprador, CCL, DOF y "TC de gestión" | Las planillas usan los tres primeros | Tabla `tipos_cotizacion` |
| Cotización vigente = la última con fecha anterior o igual | Para días sin cotización (fines de semana) | `packages/dominio/src/moneda.ts` |
| Ingreso con usuario y clave propios + 2FA | Falta saber si todos tienen Microsoft 365 | ADR 0004 |

## Ventas y cobranzas (tomadas por defecto, a confirmar)

| Regla | Por qué | Dónde |
| --- | --- | --- |
| Los saldos de clientes se llevan en la moneda de la sociedad (pesos en Argentina) | Una factura en USD se emite a un tipo de cambio y se cobra en pesos a otro | `packages/dominio/src/ventas.ts` |
| Un cobro cancela lo recibido más las retenciones (IVA, Ganancias, SUSS, IIBB) | Las retenciones son pago a cuenta del cliente | `totalCancelado` |
| Diferencia menor a $1 = saldada | Redondeos de transferencias | `TOLERANCIA_SALDO` |
| Si se cobró más que lo facturado → falta emitir ND por diferencia de cambio; si se cobró menos → cobro parcial o falta NC | Igual que el Tablero de facturación | `facturasConSaldo` |
| Cuota sin factura del mes actual o anterior = pendiente de facturar; de un mes futuro = por facturar | Igual que el Tablero | `estadoCuota` |
| Vencimiento por defecto = fecha de emisión + plazo de pago del cliente (30 días si no se cargó) | El Tablero usaba "Plazos de pago.json" | `clientes.plazo_pago_dias` |
| Tipo de cambio propuesto en facturas en USD: BNA vendedor del día anterior a la emisión; en cobros, BNA vendedor del día anterior al pago (a confirmar: ¿billete o divisa?) | Regla de cobro confirmada; la cotización exacta, a confirmar | `FormComprobante.tsx`, `Cobros.tsx` |
| Cobranza proyectada: facturas a su vencimiento; cuotas sin facturar al 1.º del mes + plazo de pago | Igual que la pestaña Flujo del Tablero | `cobranzaProyectada` |
| Un servicio puede tener más de una cuota en el mismo mes | En el Gantt, Edenor tiene dos cuotas en nov-26 | `cuotas` sin índice único |
| Los avisos del tablero (falta ND, cobro parcial, factura sin cuota) son solo para lo cargado en la app: las facturas copiadas de APPLYSYS no avisan | Se gestionaron en APPLYSYS y sus notas y cobros históricos no siempre quedaron asociados a la misma factura (con los datos reales daba 17 "falta ND" y 152 "sin cuota" falsos) | `VentasService.tablero` |

## Contabilidad (tomadas por defecto, a validar con el estudio contable)

| Regla | Dónde |
| --- | --- |
| Plan de cuentas base argentino de 5 capítulos (activo, pasivo, patrimonio neto, resultados positivos y negativos), con rubros del EERR de gestión | `modulos/contabilidad/plan-base.ts` |
| Factura: Deudores por ventas (D) a Ventas de servicios + IVA débito fiscal (H), en pesos al tipo de cambio de la factura | `asientoDeComprobante` |
| Factura E: a Ventas de servicios al exterior, sin IVA | ídem |
| Nota de débito: al haber Diferencias de cambio positivas (se asume que las ND son por diferencia de cambio) | ídem |
| Nota de crédito: contraasiento de una factura (descuenta Ventas de servicios) | ídem |
| Cobro: Banco + cada retención sufrida a su cuenta (D) a Deudores por ventas (H). Banco por defecto: BBVA (hasta que exista el módulo de Caja y bancos) | `asientoDeCobro` |
| Numeración correlativa por sociedad y ejercicio (año calendario), sin huecos | `ContabilidadService.registrar` |
| Las líneas de un asiento no se modifican ni se borran: se anula con un contraasiento con fecha de hoy | trigger `asientos_lineas_inmutables` |
| Con la contabilidad cerrada hasta una fecha no se registran asientos, facturas ni cobros anteriores | `cierres_contables` |

## Caja, bancos y EERR de gestión (tomadas por defecto, a confirmar)

| Regla | Dónde |
| --- | --- |
| El EERR de gestión sale de los movimientos de bancos y cajas clasificados por rubro (criterio de caja, igual que la hoja Resultado del Excel) | `eerrDeGestion` |
| Los rubros de "Pagos" y "Transferencias" no suman al resultado | `rubros_gestion.excluir_del_resultado` |
| En dólares se convierte cada mes al BNA vendedor promedio del mes (DOF en México) | `CajaService.tcPromedioMensual` |
| Un extracto importado se clasifica solo cuando la confianza es de 90 % o más (reglas o al menos 3 movimientos iguales ya clasificados igual) | `sugerirRubro`, `CONFIANZA_AUTOMATICA` |

## Compras (tomadas por defecto, a validar con el estudio contable)

| Regla | Dónde |
| --- | --- |
| Factura recibida: Gasto (neto + no gravado) + IVA crédito + percepciones de IVA e IIBB (D) a Proveedores (H) | `asientoDeFacturaCompra` |
| Pago: Proveedores (D) a Banco (lo transferido) + Retenciones a depositar SICORE (las practicadas) | `asientoDePago` |
| Retención de Ganancias automática según RG 830 (Anexo VIII): pagos del mes al mismo proveedor y régimen acumulados, base sin IVA, menos mínimo no sujeto (no aplica a no inscriptos), alícuota o escala, menos lo retenido en el mes; no se retiene si es menor a la retención mínima ($240) | `calcularRetencionGanancias` |
| Las tablas de la RG 830 se guardan con vigencia; solo se usan las verificadas contra el anexo oficial. Alquileres (código 31) queda sin usar hasta verificarlo | `modulos/compras/rg830.ts` |
| El concepto de cada proveedor sale de APPLYSYS (existentes) o del padrón de ARCA (nuevos, cuando esté el certificado) | Juan Ignacio, 10/12 |

## Cheques y fondos (tomadas por defecto, a confirmar)

| Regla | Dónde |
| --- | --- |
| Un cheque recibido mueve el banco al acreditarse, no al depositarse; el emitido, al debitarse | `movimientoDeCheque` |
| Las suscripciones y rescates de fondos van al rubro Transferencias › Entre cuentas propias (no suman al resultado); la ganancia del fondo se ve en la pantalla de fondos, no en el EERR | `TesoreriaController.operar` |

## Recursos humanos (tomadas por defecto, a confirmar)

| Regla | Dónde |
| --- | --- |
| Vacaciones (LCT art. 150): antigüedad al 31/12; hasta 5 años (inclusive) 14 días corridos, más de 5 hasta 10 años 21, más de 10 hasta 20 años 28, más de 20 años 35 | `diasVacaciones` |
| Quien trabajó menos de la mitad de los días hábiles del año (art. 153): 1 día cada 20 trabajados; los días hábiles se estiman como 5 de cada 7 corridos | `diasVacaciones` |
| Las vacaciones tomadas se imputan al año indicado en la licencia | `saldoVacaciones` |
| Días trabajados vacíos en las novedades = mes completo | `Novedades.tsx` |
| Al importar el payroll se toma el "Sueldo Bruto Recibo" de cada hoja mensual (no las de VAC/SAC); si hay dos hojas del mismo mes, vale la última del archivo | `periodoDeHoja`, `ImportarPayroll` |
| El historial de sueldos queda en la auditoría con sus importes: la auditoría solo la ve Administración | migración 0015 |

## Comercial (tomadas por defecto, a confirmar)

| Regla | Dónde |
| --- | --- |
| Probabilidad por etapa si no se carga una: prospecto 10 %, calificada 25 %, propuesta 50 %, negociación 75 %, ganada 100 %, perdida 0 % | `PROBABILIDAD_ETAPA` |
| Margen bruto objetivo: servicios profesionales 55 % (editable en cada propuesta), suscripción 55 %, managed services 35 % (annuity del Costeo Preventa), producto 30 % | `MARGEN_POR_TIPO` |
| Precio = costo ÷ (1 − margen); un precio unitario cargado a mano manda sobre el margen | `calcularLinea` |
| Comisión de venta: 4 % de la contribución marginal (hoja PNL ARG); impuestos locales: % sobre ventas que se carga en el cotizador (0 por defecto) | `eerrDelDeal` |
| Costo hora del perfil = (salario × (1 + cargas) + adicional) ÷ horas del mes, convertido a la moneda de la propuesta con su tipo de cambio | `costoHoraPerfil` |
| Al aceptar una propuesta: monto mensual = (suscripción + managed) ÷ meses de la oportunidad (12 si no tiene); monto único = servicios profesionales + productos | `ComercialController.estado` |
| Forecast: el monto mensual arranca en el inicio estimado, o el mes siguiente al cierre si no hay inicio; el monto único cae en el primer mes; las ganadas suman al 100 % | `forecastMensual` |
| Al pasar a facturación, las cuotas llevan IVA 21 % y el monto único va en un servicio aparte con una sola cuota | `pasarAFacturacion` |

## Costo hora teórico (pendiente: pregunta 11)

Implementado en `packages/dominio/src/costo-hora.ts`, con todos los parámetros configurables:

    sueldo proyectado = sueldo bruto × (1 + inflación mensual) ^ meses de proyección
    costo mensual     = sueldo proyectado × (1 + % costos RR.HH.) + adicional fijo RR.HH.
    horas útiles      = días hábiles × horas por día × (1 − días de vacaciones ÷ días hábiles del año) × ocupación
    costo hora        = costo mensual ÷ horas útiles

Con 22 días, 8 h, 15 días de vacaciones y 90 % da 149,4 h. El pedido dice ≈ 152 h y el Excel HH Eng usa 176 × 0,9 ÷ 1,0435 = 151,8 h más un adicional fijo de $100.000. Hay que confirmar cuál es la fórmula oficial.

## Preguntas abiertas

Ver el documento de propuesta. Las que bloquean módulos:
1. Emisión de facturas: **decidido el 23/12/2026** que por ahora las facturas se emiten fuera de la app y se registran en ella con su CAE; la emisión directa (web service de ARCA) queda para más adelante.
2. Qué necesita el estudio contable y en qué formato.
3. Tipo de cambio oficial de gestión.
4. Ingreso con Microsoft.
6. **Estudio contable**: validar el plan de cuentas base y los asientos automáticos de la tabla de contabilidad; confirmar si las ND son siempre por diferencia de cambio.
5. **Sociedad del exterior**: nombre, país y moneda de la sociedad que factura a los clientes de Paraguay, Ecuador y Uruguay, para darla de alta. Mientras tanto la importación del Gantt no carga esas cuotas y lo avisa.

## Datos del ERP y EERR contable (tomadas por defecto, a confirmar)
- El EERR contable se arma con el libro diario exportado de APPLYSYS: haber − debe de las cuentas 4xxx (ingresos), 5xxx (gastos) y 6xxx (RECPAM), por fecha del asiento.
- **Pregunta 7 (confirmada por Juan Ignacio el 14/12/2026: son ventas de 2025 que se arrastraron a la apertura):** se excluyen los asientos con concepto "Asiento de Apertura", "Cierre" o "Refundición". El diario 2026 trae en la apertura del 01/01 **208 líneas de cuentas de resultado** (411 Ventas por $ 976.764.461, 421 Diferencia de cambio por $ 37.927.652, entre otras). Si en realidad son resultados de 2026 cargados en la apertura (por ejemplo, el saldo de una migración a APPLYSYS a mitad de año), hay que incluirlos. Con la exclusión, el resultado enero–10/12 es $ -168.223.176.
- Agrupación sugerida (editable por cuenta): 411 Ingresos; 42x, 522 (salvo directores), 6xx Resultados financieros; 511–513 y honorarios de directores RRHH; 514 y certificaciones contables Honorarios; 515 Viáticos; publicidad, marketing, comercial y exposiciones Comercial y marketing; seguros Seguros; resto de 516–518 Oficinas (IIBB a Impuestos); 523x Sistemas y tecnología (5230 Fletes a Otros egresos); 524 Impuestos (Ganancias aparte); 525 Bancos; 526 Amortizaciones.
- Cada importación reemplaza el rango de fechas del archivo (no se suman importaciones superpuestas).

## Saldos iniciales (tomadas por defecto, a confirmar)
- El saldo inicial de una cuenta es el saldo **al cierre** de su fecha, como figura en el extracto: el saldo de hoy suma solo los movimientos posteriores a esa fecha. Sin fecha, se suman todos.
- La tenencia de un fondo que ya existía se carga como "Tenencia inicial": registra las cuotapartes y el valor del extracto, fija el saldo de la cuenta del fondo y no mueve ningún banco ni cuenta como ingreso. Va una sola vez y antes de cualquier operación.
- Saldos al 30/11/2026 (extractos de noviembre): Galicia CC $ 544.167,56; BBVA CC $ 017-049550/7 22.547.754,88; BBVA CC $ 017-049551/4 698,00; BBVA CC U$S 017-401574/1 U$S 9,31; Fondos al 10/12/2026: FBA Money Market (BBVA) 81.851,49 cuotapartes a $ 204,625661 = $ 16.748.914,69; FIMA Premium (Galicia) $ 8.942.333,92 (falta la cantidad de cuotapartes). Faltan los saldos de Caja, Caja USD y Exterior.
- El fondo de BBVA figura como "FBA Renta Pesos" en el extracto de noviembre (327.375,01 cuotapartes, $ 66.532.237,83 al 30/11) y como "FBA Money Market" en la custodia: se toma como el mismo fondo, con rescates entre el 01/12 y el 10/12.
- **Pregunta 7 respondida:** el asiento de apertura del 01/01/2026 trae resultados de 2025; queda fuera del EERR contable de 2026.

## Caja y cuentas fuera de la app (confirmado 14/12/2026)
- Caja chica en pesos: $ 390.000 al 14/12/2026 (saldo informado por Juan Ignacio).
- La cuenta "Exterior" se lleva por fuera de la app por ahora.
- No hay caja chica en dólares: la cuenta "Caja USD" que creó la importación queda en cero al 14/12/2026 y dada de baja (conserva su movimiento histórico del 06/07/2026 para el EERR).

## Facturas de compra (14/12/2026)
- Se cargan como en APPLYSYS: una línea por cuenta contable con su tasa de IVA; el IVA se calcula del importe o el importe del IVA.
- El IVA cargado puede diferir hasta $ 1 del calculado (redondeo del proveedor); más que eso se rechaza.
- Las líneas exentas o no gravadas no llevan IVA. En las facturas B, C y E se proponen como no gravadas.
- La *fecha DDJJ* define en qué período del libro IVA compras entra la factura.
- Percepciones: IIBB por provincia (códigos del Convenio Multilateral) e IVA. Las de Ganancias no se cargan por ahora.

## Facturación de ventas en Argentina (confirmado 14/12/2026)
Observado en APPLYSYS con la FCE A 0007-00000266 (Claro) y la FCE A 0007-00000267 (Edenor), y confirmado por Juan Ignacio.
- **Tipo de cambio:** dólar divisa vendedor del Banco Nación del día hábil anterior a la factura (el 11/12 para una factura del lunes 14/12). Va como leyenda en la línea: `TC BNA DIVISA VENTA $1629.00| 11/12/2026`.
- **Comentarios de cada línea:** número de oferta u orden de compra del cliente y número de documento.
- **Asiento:** Deudores por ventas en pesos (1131) al debe; Ventas (411) por línea e IVA débito fiscal (21711) al haber.
- **Factura de Crédito Electrónica MiPyME (FCE):** siempre que se pueda, se factura como FCE (punto de venta 0007); si no, como Factura A común (punto de venta 0006). La app propone el tipo:
  - FCE cuando el cliente es gran empresa obligada a recibirla y el total en pesos llega al monto mínimo de ARCA ($ 5.549.862 desde el 14/04/2026, Resolución 1/2026 de la Secretaría de Industria). El monto mínimo es un parámetro con fecha de vigencia.
  - Factura A común cuando no se llega al mínimo, o cuando el cliente no acepta FCE por cuestiones impositivas propias (marca en el cliente, con comentario).
  - Con el certificado de ARCA, la app consulta a ARCA si el cliente está obligado y desde qué monto (servicio de FCE, consulta de monto obligado de recepción). Hasta entonces se usa la marca del cliente.
  - El usuario siempre puede cambiar el tipo propuesto; la app guarda el motivo.
- **Diferencia de cambio:** cuando el cliente paga en pesos a un dólar distinto del de la factura, se emite una nota de débito (o de crédito) por la diferencia. La app la calcula al cargar el cobro.
- **Vista previa:** la de APPLYSYS muestra mal el desglose de IVA; la de la app tiene que mostrar los mismos importes que la factura emitida.

## Asistente IA (14/12/2026)
- Tope de 4 USD por mes, pagado aparte a Anthropic (no suma al presupuesto de AWS). Se retoma más adelante; no se construye todavía.

## Copia de 2026 desde APPLYSYS (decidido 16/12/2026)
Juan Ignacio pidió ver lo mismo en la app y en APPLYSYS: libro diario desde el 01/01/2026 y todos los comprobantes, como históricos.
- **Plan de cuentas:** la app usa el de APPLYSYS (350 cuentas con rubros, mismos códigos y nombres). El plan base de la app queda desactivado.
- **Diario:** cada asiento de APPLYSYS se copia separado por comprobante (asiento de APPLYSYS + fecha + razón social), con origen "applysys" y el número de asiento de APPLYSYS en la descripción.
- **Comprobantes históricos:** facturas/NC/ND y recibos de ventas, facturas de compra y órdenes de pago se arman del mismo diario, en pesos. No generan asiento (ya está el copiado) y no se anulan en la app: se corrigen en APPLYSYS y se vuelve a copiar.
- **Deuda con proveedores:** todo pasivo 21 que APPLYSYS lleva por proveedor (21111, tarjetas, cargas sociales, sueldos, impuestos a pagar); quedan afuera 213x (préstamos, accionistas, provisiones), 2114, 2119, 21711 y 21713.
- **Saldos al 31/12/2025:** APPLYSYS los trae consolidados en la apertura. Clientes: el "Saldo Anterior" del Resumen de Cuenta de cada cliente al 01/01/2026 (Claro $ 14.672.871,40, Redoo $ 13.352.740,21, Urbano $ 18.216.694,60; suman la apertura de Deudores por Ventas). Proveedores: se calcula para que cada cuenta corriente termine igual que "Comprobantes a Pagar" de APPLYSYS.
- **Aplicación de cobros y pagos:** por antigüedad (la factura más vieja primero), descontando antes las notas de crédito.
- La copia se puede repetir hasta el pase (reemplaza la anterior). Deja de poder hacerse cuando la contabilidad de la app tiene asientos propios.

## Órdenes de pago (como en APPLYSYS)
- Una orden de pago puede tener varias formas de pago: transferencias, cheques propios, cheques de terceros y efectivo. Cada una sale de una cuenta de tesorería, con su importe y fecha de acreditación. Lo pagado es la suma de las formas de pago, y el asiento acredita cada cuenta por lo que salió de ella.
- El botón "Agregar total" completa lo que falta para cubrir los comprobantes elegidos menos las retenciones (en APPLYSYS se hacía dejando el importe en 0). El comentario por defecto es "Orden de pago a proveedor".
- La orden se graba solo con diferencia cero (a aplicar = retenciones + pagado). Sin comprobantes elegidos queda como pago a cuenta.
- Si al proveedor se le retiene o no se marca una vez, con el motivo, desde la misma orden o desde la ficha del proveedor. Queda quién lo decidió y cuándo, y todos lo ven en las órdenes siguientes. Los proveedores que nadie definió aparecen avisados.

## Históricos de APPLYSYS
- En Ventas y en Compras hay una pestaña "Históricos APPLYSYS" con las facturas emitidas y los recibos, y con las facturas de compra y las órdenes de pago copiadas de APPLYSYS. Los saldos al 31/12/2025 no se listan ahí (están en la cuenta corriente).

## Inicio de cada usuario
- El menú lateral muestra los módulos agrupados como en el inicio anterior, solo los que el usuario puede ver.
- "Tus módulos": quien no ve todo, ve todos los suyos. Quien ve todos, ve los 8 que más usa (cada entrada a una pantalla suma una visita); "Ver todos los módulos" muestra el catálogo completo.
- "Pendientes": cada usuario anota lo que tiene que hacer, con prioridad (alta, media, baja) y fecha opcional, y lo marca como hecho. Son personales: nadie más los ve.
- "Lo último que hiciste": las últimas 8 cosas que el usuario creó, modificó, anuló o borró, sacadas de la auditoría, con el enlace a la pantalla.
- Colores y tipografía de octupus.com: azul petróleo #316074, azul noche #021E31, celeste #4DA3D9; títulos en Montserrat.

## Filtros de búsqueda
- Las listas (comprobantes, cobros, facturas recibidas, órdenes de pago, históricos) y el libro diario tienen la misma barra: texto libre (cada palabra tiene que aparecer, sin importar tildes ni mayúsculas), período (este mes, mes anterior, este año, entre fechas) y los filtros propios (tipo, estado, cuenta, origen).
- En el libro diario el texto busca en la descripción (incluida la razón social de APPLYSYS), el detalle, la cuenta, el número y el importe, escrito con o sin puntos.

## Sueldos como proveedores (como en APPLYSYS)
- SUELDOSPQ (cuenta 21611), CARGAS SOCIALES PQ (2141) y AFIP RET GCIAS PQ (21713) son proveedores comunes: el Billing Report o la factura de AFIP es la deuda y la orden de pago la cancela. Aparecen en Proveedores, Facturas recibidas y Órdenes de pago, y además juntos en la pestaña Compras › Sueldos (saldo de cada uno, facturas y órdenes con filtros).
- La marca "Es de sueldos" está en la ficha del proveedor; se puede poner a cualquier otro.
- En la copia de APPLYSYS, para estos tres la factura es lo acreditado en su cuenta y el pago lo debitado. Las facturas de AFIP debitan y acreditan 21713 por lo mismo: pasan al proveedor AFIP las retenciones practicadas en las órdenes de pago. Las retenciones de las órdenes a otros proveedores siguen siendo retenciones, no deuda con AFIP.
- Saldos al 31/12/2025: Sueldos 34.209.404,95 y Cargas sociales 19.358.277,80 (iguales a la apertura de APPLYSYS); AFIP Ret. Ganancias 368.527,04.

## Copia de APPLYSYS desde la app
- Contabilidad › Datos del ERP › "Copiar APPLYSYS a la contabilidad": usa el libro diario importado, el Excel de "Comprobantes a Pagar" (obligatorio) y la cartera de proveedores (opcional). Solo quien tiene contabilidad:aprobar.
- Cada cliente guarda su nombre de APPLYSYS (por ejemplo AMX (CLARO)PQ es Claro): la copia lo reconoce aunque se lo renombre en la app.
- Al repetir la copia se reusan el plan de cuentas completo y los saldos de los clientes al 31/12/2025 de la copia anterior.
- La cartera completa solo proveedores sin CUIT (no pisa lo cargado a mano) y no cambia si se les retiene: la columna Ganancias de APPLYSYS dice si está inscripto, no si se le retiene.

## Cierre del ejercicio (decidido 21/12/2026: opción B, como APPLYSYS)
- Se eligió entre A (cierre normal: refundición de las cuentas de resultado contra la 332 y apertura solo con cuentas patrimoniales) y B (como APPLYSYS). Francisco Iervasi eligió **B**.
- Contabilidad › Configuración y cierre › "Cierre del ejercicio": arma el asiento de cierre al 31/12 (cancela el saldo de todas las cuentas con saldo, también dadas de baja) y el de apertura al 01/01 del año siguiente (las reabre con el mismo saldo; es el N.º 1 del ejercicio nuevo si todavía no hay otros). Después cierra la contabilidad hasta el 31/12.
- Los dos asientos suman cero en el mayor: el saldo de cada cuenta no cambia. Las sumas y saldos se muestran sin el asiento de cierre; las de un período que empieza el 01/01 incluyen la apertura.
- Las cuentas de ingresos y gastos arrancan el año nuevo con el saldo acumulado: el EERR deja afuera los asientos de apertura, cierre y refundición (pregunta 7).
- El cierre se deshace (borra los dos asientos y reabre la contabilidad) solo mientras el ejercicio nuevo no tenga otros asientos. La copia de APPLYSYS no corre con un ejercicio cerrado: primero se deshace el cierre.
- Orden para el 31/12/2026: última copia de APPLYSYS con todo cerrado allá, y después "Cerrar ejercicio 2026". Si el libro diario de APPLYSYS ya trae su propio asiento de cierre al 31/12, no se cierra otra vez en la app.

## Recibos como APPLYSYS (23/12/2026)
- Ejemplo: recibo 163398 de Urbano (30/06/2026): transferencia al BBVA + cheque de terceros a Valores a depositar (1115) + retención de Ganancias.
- Un cobro tiene una o más formas: transferencia o efectivo a una cuenta de Caja y bancos (asiento a su cuenta contable) y cheque de terceros (queda en la cartera de cheques; asiento a la cuenta automática **Valores a depositar**, 1115 en el plan de APPLYSYS). Recibido = suma de las formas.
- Número de recibo: si no se carga, el siguiente al mayor número de recibo de la sociedad (sigue la numeración de APPLYSYS, hoy 163409).
- El recibo impreso lleva razón social, domicilio, CUIT e Ingresos Brutos de la sociedad. Domicilio de Pizquiz: **Arias 3751, CABA** (Francisco Iervasi, 23/12/2026); Ingresos Brutos 1248689-02, del recibo de APPLYSYS.
- Al depositar o acreditar el cheque en Caja y bancos se mueve el banco; el pase contable de Valores a depositar al banco queda para el asiento manual (a validar con el estudio contable).
