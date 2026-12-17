# Datos del ERP (APPLYSYS)

Contabilidad → **Datos del ERP**. Siempre sobre la sociedad elegida arriba a la derecha.

## Qué se sube
Los Excel que se exportan de APPLYSYS, todas las veces que haga falta (por ejemplo, una vez por semana o al cerrar el mes):
- **Libro Diario** (Contabilidad → Libro Diario → Excel): alimenta el EERR contable.
- **IVA Ventas** e **IVA Compras**: quedan guardados y se ven por mes.
- El **Mayor de cuentas** no hace falta: la misma información viene en el diario.

Se pueden elegir varios archivos a la vez. Antes de importar, la pantalla muestra qué reconoció en cada uno, el período y si el diario cuadra. Cada archivo **reemplaza** lo que había entre su primera y su última fecha: volver a subir enero a noviembre no duplica nada.

## Copiar APPLYSYS a la contabilidad
Hasta el pase del 01/01/2027, la contabilidad de la app es una copia de la de APPLYSYS: el libro diario y los comprobantes como históricos. Se repite cada vez que haga falta; la última, el 31/12 con todo cerrado en APPLYSYS. La hace quien tiene permiso para aprobar en Contabilidad.

1. **Libro diario**: en APPLYSYS, Libro Diario Desde 01/01/2026 Hasta hoy, Excel. Subilo arriba en *Subir archivos* e importalo (tiene que decir que cuadra).
2. **Comprobantes a Pagar** (obligatorio): en APPLYSYS, Proveedores → Comprobantes a Pagar, Desde dos años atrás (el máximo que deja) Hasta hoy, Excel. Al subirlo, la app muestra cuántos comprobantes y el total: tiene que ser igual al pie de la grilla de APPLYSYS.
3. **Cartera de proveedores** (opcional): completa CUIT, razón social, condición de IVA, plazo e inscripción en Ganancias de los proveedores que todavía no los tienen. No cambia si se les retiene.
4. Tildá *Reemplaza la copia anterior* y tocá **Copiar a la contabilidad**. Al terminar muestra los asientos, el debe y el haber (comparalos con el total del Libro Diario de APPLYSYS) y cuántos comprobantes copió.

Si aparecen "clientes nuevos", fijate que no sean uno que ya existe con otro nombre. Después del pase la app hace sus propios asientos y la copia ya no se puede repetir.

## EERR contable
Gestión → EERR → **Contabilidad del ERP (devengado)**. Al lado está el EERR de **Bancos** (lo cobrado y pagado). Los dos se pueden ver en pesos o en dólares (BNA vendedor promedio de cada mes) y descargar.

- Usa solo las cuentas de resultado (las que empiezan con 4, 5 y 6).
- Deja afuera los asientos de apertura, cierre y refundición.
- Cada cuenta va a una categoría (RRHH, Oficinas, Sistemas y tecnología, Bancos…) y a un renglón. Viene sugerido y se cambia en la tabla **Cómo se agrupan las cuentas en el EERR**; los cambios se ven enseguida.
