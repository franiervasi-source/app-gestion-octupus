# Reglas de negocio

Criterios aprobados y pendientes. Cada regla nueva se agrega con su fecha y quién la confirmó.

## Confirmadas

| Regla | Fuente | Fecha |
| --- | --- | --- |
| Ejercicio = año calendario | Pedido inicial | 2026-12-09 |
| La app arranca a usarse el 01/01/2027 | Pedido inicial | 2026-12-09 |
| Un usuario por persona, 2FA obligatorio | Pedido inicial | 2026-12-09 |
| Tipo de cambio: serie histórica, se puede actualizar y ver su evolución | Pedido inicial | 2026-12-09 |
| Sueldos visibles solo con el permiso `rrhh:ver_sueldos` | Pedido inicial | 2026-12-09 |

## Tomadas por defecto (a confirmar)

| Regla | Por qué | Cómo cambiarla |
| --- | --- | --- |
| Monedas ARS, USD, MXN y COP | México registra en MXN; Colombia en COP | Tabla `monedas` |
| Tipos de cotización: BNA vendedor, BNA comprador, CCL, DOF y "TC de gestión" | Las planillas usan los tres primeros | Tabla `tipos_cotizacion` |
| Cotización vigente = la última con fecha anterior o igual | Para días sin cotización (fines de semana) | `packages/dominio/src/moneda.ts` |
| Ingreso con usuario y clave propios + 2FA | Falta saber si todos tienen Microsoft 365 | ADR 0004 |

## Costo hora teórico (pendiente: pregunta 11)

Implementado en `packages/dominio/src/costo-hora.ts`, con todos los parámetros configurables:

    sueldo proyectado = sueldo bruto × (1 + inflación mensual) ^ meses de proyección
    costo mensual     = sueldo proyectado × (1 + % costos RR.HH.) + adicional fijo RR.HH.
    horas útiles      = días hábiles × horas por día × (1 − días de vacaciones ÷ días hábiles del año) × ocupación
    costo hora        = costo mensual ÷ horas útiles

Con 22 días, 8 h, 15 días de vacaciones y 90 % da 149,4 h. El pedido dice ≈ 152 h y el Excel HH Eng usa 176 × 0,9 ÷ 1,0435 = 151,8 h más un adicional fijo de $100.000. Hay que confirmar cuál es la fórmula oficial.

## Preguntas abiertas

Ver el documento de propuesta. Las que bloquean módulos:
1. Emisión de facturas cuando se apague APPLYSYS (portal de ARCA + importar PDF, o emisión directa).
2. Qué necesita el estudio contable y en qué formato.
3. Tipo de cambio oficial de gestión.
4. Ingreso con Microsoft.
