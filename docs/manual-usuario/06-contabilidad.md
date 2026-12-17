# Contabilidad

Siempre trabaja sobre la sociedad elegida arriba a la derecha. Se entra desde el menú de la izquierda (Finanzas) con **Libro diario**, **Sumas y saldos**, **Libro IVA Ventas** o **Plan de cuentas**.

## Libro diario
Los asientos en orden, numerados por ejercicio. Las facturas, notas y cobros de Ventas generan su asiento solos al guardarse. *Contabilizar comprobantes pendientes* genera los asientos de lo cargado antes de activar la contabilidad.

Para buscar, como en APPLYSYS: el texto encuentra por descripción (incluida la razón social), detalle, cuenta, número de asiento o importe (escrito con o sin puntos: 91512,30 o 91.512,30); además se filtra por cuenta y por origen (Ventas, Cobro, Compras, Pago, Manual, APPLYSYS). Van de a 100 asientos por página.

*Nuevo asiento*: fecha, descripción y líneas (cuenta, debe o haber, detalle). Solo se puede guardar cuando el debe es igual al haber.

Un asiento no se borra ni se edita: *Anular con contraasiento* registra el asiento inverso con fecha de hoy. Los asientos de ventas se anulan anulando la factura o el cobro.

## Mayor
Movimientos de una cuenta con saldo anterior y acumulado.

## Sumas y saldos
Balance de comprobación del período y resultado. Tocar una cuenta abre su mayor.

## Libro IVA Ventas
Comprobantes del período en pesos, separados en neto gravado, exportación e IVA. Las notas de crédito restan.

## Plan de cuentas
Las cuentas en negrita agrupan; los asientos van a las de detalle. Se pueden agregar cuentas, renombrarlas, asignarles el rubro del EERR de gestión o desactivarlas.

## Configuración y cierre
A qué cuentas van los asientos automáticos y hasta qué fecha está cerrada la contabilidad. Con un período cerrado no se pueden cargar asientos, facturas ni cobros con fecha anterior. Requiere el permiso *Aprobar y cerrar*.

## Para el estudio contable
El rol **Estudio contable** ve y descarga: libro diario, mayor, sumas y saldos, IVA ventas, retenciones sufridas, ventas, compras, caja y los datos de RRHH (sueldos incluidos) para liquidar. Todas las descargas abren en Excel.
