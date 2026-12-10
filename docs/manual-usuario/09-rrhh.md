# Recursos humanos

Siempre sobre la sociedad elegida arriba a la derecha. Los **sueldos** solo los ve quien tiene el permiso *Ver sueldos y liquidaciones*; para el resto la app no muestra ni envía ningún importe.

## Legajos
Cada persona con CUIL (se valida el dígito verificador), fecha de ingreso y de egreso, modalidad (relación de dependencia, autónomo o exterior), puesto, área, convenio, categoría, obra social, email y CBU.

**Sueldo bruto**: dentro del legajo, el historial con la fecha desde la que rige cada valor. *Agregar* registra un aumento (por paritaria, ascenso, etc.).

**Importar payroll**: el Excel de payroll con una hoja por mes ("NOVIEMBRE 2026", "JULIO 2026 mes"…). Se leen Nombre y Apellido, Fecha Ingreso y Sueldo Bruto Recibo; las hojas de vacaciones y SAC se ignoran. Crea los legajos que falten y un cambio de sueldo cada vez que el bruto del mes es distinto al anterior. Al terminar avisa quiénes no figuran en el último mes, para cargarles la fecha de egreso.

## Licencias y vacaciones
*Cargar licencia*: persona, tipo (vacaciones, enfermedad, examen, maternidad, paternidad, matrimonio, fallecimiento, sin goce u otra) y fechas. No se pueden superponer dos licencias de la misma persona. Las aprueba o rechaza quien tiene el permiso *Aprobar y cerrar*.

A la derecha, los días de vacaciones de cada persona por año: los que corresponden según la antigüedad, los tomados (aprobados) y el saldo.

## Novedades de sueldos
Una grilla por mes con lo que el estudio contable necesita para liquidar: sueldo básico vigente y si cambió en el mes, altas y bajas, licencias aprobadas del mes (aparecen solas), días trabajados, ausencias, horas extra al 50 % y al 100 %, bonos, comisiones, adelantos y observaciones.

- *Guardar cambios* guarda lo cargado.
- *Descargar para el estudio contable* genera el archivo para Excel con todo eso y el CUIL de cada persona.
- *Cerrar mes* (permiso *Aprobar y cerrar*) impide modificar las novedades una vez enviadas; *Reabrir mes* lo vuelve a habilitar.
