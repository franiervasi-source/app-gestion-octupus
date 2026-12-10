import Decimal from 'decimal.js';

/**
 * Recursos humanos: antigüedad, vacaciones (Ley de Contrato de Trabajo), licencias por período
 * y sueldo vigente. Fechas como texto AAAA-MM-DD.
 */

const aFecha = (iso: string) => new Date(`${iso}T12:00:00Z`);

/** Días corridos entre dos fechas, contando las dos. */
export function diasCorridos(desde: string, hasta: string): number {
  return Math.round((aFecha(hasta).getTime() - aFecha(desde).getTime()) / 864e5) + 1;
}

/** Años completos de antigüedad a una fecha. */
export function antiguedadAnios(fechaIngreso: string, aFechaDe: string): number {
  const i = aFecha(fechaIngreso);
  const f = aFecha(aFechaDe);
  let a = f.getUTCFullYear() - i.getUTCFullYear();
  if (f.getUTCMonth() < i.getUTCMonth() || (f.getUTCMonth() === i.getUTCMonth() && f.getUTCDate() < i.getUTCDate())) a--;
  return Math.max(0, a);
}

/**
 * Días de vacaciones que corresponden por el año (LCT art. 150): la antigüedad se computa al 31 de diciembre.
 * Hasta 5 años: 14 días corridos; más de 5 y hasta 10: 21; más de 10 y hasta 20: 28; más de 20: 35.
 * Si en el año trabajó menos de la mitad de los días hábiles (art. 153), corresponde 1 día cada 20 trabajados;
 * se estiman los días hábiles como 5 de cada 7 corridos.
 */
export function diasVacaciones(fechaIngreso: string, anio: number): number {
  const fin = `${anio}-12-31`;
  if (fechaIngreso > fin) return 0;
  const inicioComputo = fechaIngreso > `${anio}-01-01` ? fechaIngreso : `${anio}-01-01`;
  const corridos = diasCorridos(inicioComputo, fin);
  const habiles = Math.floor((corridos * 5) / 7);
  const habilesAnio = Math.floor((diasCorridos(`${anio}-01-01`, fin) * 5) / 7);
  if (habiles < habilesAnio / 2) return Math.floor(habiles / 20);
  // "No exceda de 5 años" incluye los 5 años justos; 5 años y un día ya es "mayor de 5"
  const supera = (n: number) => fechaIngreso < `${anio - n}-12-31`;
  if (supera(20)) return 35;
  if (supera(10)) return 28;
  if (supera(5)) return 21;
  return 14;
}

export interface LicenciaPeriodo {
  tipo: string;
  desde: string;
  hasta: string;
  estado: string;
}

/** Días de una licencia que caen dentro de un período AAAA-MM. */
export function diasEnPeriodo(l: { desde: string; hasta: string }, periodo: string): number {
  const ini = `${periodo}-01`;
  const d = aFecha(ini);
  d.setUTCMonth(d.getUTCMonth() + 1);
  d.setUTCDate(0);
  const fin = d.toISOString().slice(0, 10);
  const desde = l.desde > ini ? l.desde : ini;
  const hasta = l.hasta < fin ? l.hasta : fin;
  return desde > hasta ? 0 : diasCorridos(desde, hasta);
}

/** Días del período AAAA-MM. */
export function diasDelPeriodo(periodo: string): number {
  return diasEnPeriodo({ desde: `${periodo}-01`, hasta: `${periodo}-31` }, periodo);
}

/** Saldo de vacaciones de un año: lo que corresponde menos lo tomado (licencias de vacaciones aprobadas de ese año). */
export function saldoVacaciones(fechaIngreso: string, anio: number, licencias: { tipo: string; estado: string; anio: number | null; desde: string; hasta: string }[]) {
  const corresponde = diasVacaciones(fechaIngreso, anio);
  const tomados = licencias.filter((l) => l.tipo === 'vacaciones' && l.estado === 'aprobada' && (l.anio ?? Number(l.desde.slice(0, 4))) === anio).reduce((a, l) => a + diasCorridos(l.desde, l.hasta), 0);
  return { corresponde, tomados, saldo: corresponde - tomados };
}

/** Sueldo vigente a una fecha: el último con vigencia anterior o igual. */
export function sueldoVigente<T extends { vigenteDesde: string; bruto: Decimal.Value }>(historial: T[], fecha: string): T | null {
  return [...historial].filter((s) => s.vigenteDesde <= fecha).sort((a, b) => b.vigenteDesde.localeCompare(a.vigenteDesde))[0] ?? null;
}

/** Valida un CUIL/CUIT (11 dígitos y dígito verificador). Acepta guiones. */
export function cuilValido(cuil: string): boolean {
  const d = cuil.replace(/\D/g, '');
  if (d.length !== 11) return false;
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = pesos.reduce((a, p, i) => a + p * Number(d[i]), 0);
  let v = 11 - (suma % 11);
  if (v === 11) v = 0;
  if (v === 10) v = 9;
  return v === Number(d[10]);
}

/**
 * Del historial mensual de sueldos (por ejemplo, el Excel de payroll) arma las vigencias:
 * solo registra un cambio cuando el bruto es distinto al del mes anterior.
 */
export function vigenciasDeSueldo(meses: { periodo: string; bruto: Decimal.Value }[]): { vigenteDesde: string; bruto: string }[] {
  const ordenados = [...meses].filter((m) => new Decimal(m.bruto).gt(0)).sort((a, b) => a.periodo.localeCompare(b.periodo));
  const out: { vigenteDesde: string; bruto: string }[] = [];
  for (const m of ordenados) {
    const b = new Decimal(m.bruto).toFixed(2);
    if (out.at(-1)?.bruto !== b) out.push({ vigenteDesde: `${m.periodo}-01`, bruto: b });
  }
  return out;
}
