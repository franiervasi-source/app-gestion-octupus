# Caja, bancos y EERR de gestión

## Caja y bancos
Arriba, el saldo de cada banco y caja; tocar una filtra los movimientos.

**Importar extracto**: sirve la hoja "Movimientos" del Excel de EERR (Banco, Fecha, Concepto, Crédito, Débito, Detalle, Categoría, Subcategoría) o el Excel que se descarga del banco (si no dice de qué banco es, elegí la cuenta antes). Lo que ya estaba no se duplica.

Los movimientos que se parecen a otros ya clasificados (por ejemplo "IMPUESTO LEY", sueldos, transferencias de un mismo cliente) se clasifican solos. Los demás quedan resaltados como **sin rubro** y no cuentan en el EERR hasta clasificarlos:
- *Aceptar* usa la sugerencia de la app.
- Marcando varios, *Clasificar* les asigna un rubro de una vez; con *Clasificar así los próximos* se crea una regla.

**Cuentas**: nombre, tipo, moneda, cuenta contable y **saldo inicial** (el saldo a la fecha del primer movimiento cargado). Sin saldo inicial, la vista de accionistas no muestra la caja.

**Rubros y reglas**: las filas del EERR. Los de "Pagos" y "Transferencias" no suman al resultado.

## EERR de gestión
Ingresos, egresos y resultado por mes, en pesos o en dólares (BNA vendedor promedio del mes), con gráfico. Tocar una categoría la abre. Sin sociedad elegida muestra el consolidado en dólares. *Descargar* lo abre en Excel.

## Vista de accionistas
El año en dólares en una pantalla: ingresos, resultado y margen, caja y bancos, lo que hay por cobrar (y lo atrasado), principales clientes, en qué se gasta y la cobranza de los próximos meses. Se ve bien en el celular.

## Cheques
Recibidos (de clientes) y emitidos (a proveedores), físicos o e-cheq. Arriba: lo que hay en cartera, lo depositado sin acreditar, lo emitido sin debitar y lo que vence en los próximos 7 días (resaltado).

Acciones de un cheque recibido:
- **Depositar**: se elige el banco y la fecha; pasa a "Depositado".
- **Marcar acreditado**: entra el dinero en ese banco (se crea el movimiento solo).
- **Endosar**: se indica a quién se entrega; sale de la cartera.
- **Marcar rechazado**: si ya estaba acreditado, se revierte el movimiento del banco.

Un cheque emitido se carga contra un banco; al **marcarlo debitado** sale el dinero de ese banco. También se puede **anular**.

## Fondos de inversión
Cada fondo con sus cuotapartes, el último valor de la cuotaparte, lo invertido, el valor actual y el rendimiento.
- **Suscribir o rescatar**: importe, cuotapartes y banco. Mueve el banco y la cuenta del fondo; no cuenta como ingreso ni gasto en el EERR. No deja rescatar más cuotapartes de las que hay.
- **Cargar valor cuotaparte**: el valor del día, para ver cuánto vale hoy la tenencia.
