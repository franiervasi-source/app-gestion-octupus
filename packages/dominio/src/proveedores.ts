/**
 * Pasaje de proveedores desde APPLYSYS (export "Proveedores. Cartera").
 * Traduce la condición frente al IVA, la inscripción en Ganancias y el concepto de retención
 * de APPLYSYS al régimen de la RG 830, y marca lo que conviene revisar.
 */

export interface FilaApplysys {
  ProveedorCodigo: string;
  ProveedorRazonSocial: string;
  RazonSocial1?: string | null;
  Cuit?: string | null;
  IvaCondicion?: string | null;
  Ganancias?: string | null; // Si / No
  Liberacion?: number | string | null;
  GananciaRetencionConcepto?: string | null; // Servicios, Bienes, Honorarios, Alquileres
  CUentaContable?: string | null;
  CondicionPago?: string | null;
  Internet?: string | null;
}

export interface ProveedorMapeado {
  codigoAnterior: string;
  nombre: string;
  razonSocial: string | null;
  identificacionFiscal: string | null;
  condicionIva: string;
  plazoPagoDias: number;
  sujetoRetencion: boolean;
  regimenGanancias: number | null;
  inscriptoGanancias: boolean;
  email: string | null;
  /** Por qué conviene que alguien lo mire antes de pagarle. */
  revisar: string[];
}

/** CUIT con guiones (20-12345678-9) si tiene 11 dígitos y el dígito verificador es válido; si no, null. */
export function normalizarCuit(v: string | null | undefined): string | null {
  const d = String(v ?? '').replace(/\D/g, '');
  if (d.length !== 11 || /^0+$/.test(d)) return null;
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const s = pesos.reduce((a, p, i) => a + p * Number(d[i]), 0);
  let dv = 11 - (s % 11);
  if (dv === 11) dv = 0;
  if (dv === 10) dv = 9;
  if (dv !== Number(d[10])) return null;
  return `${d.slice(0, 2)}-${d.slice(2, 10)}-${d[10]}`;
}

const CONDICION: Record<string, string> = {
  'IVA RESPONSABLE INSCRIPTO': 'Responsable inscripto',
  'RESPONSABLE MONOTRIBUTISTA': 'Monotributo',
  'IVA EXENTO': 'Exento',
  'LIBERADO': 'Exento',
  'IVA NO ALCANZADO': 'Exento',
  'CLIENTE DEL EXTERIOR': 'Proveedor del exterior',
  'IVA EXENTO OPERACION DE EXPORTACION': 'Proveedor del exterior',
  'IVA RESPONSABLE NO INSCRIPTO': 'Responsable no inscripto',
};
const REGIMEN: Record<string, number> = { servicios: 94, bienes: 78, honorarios: 119, alquileres: 31 };
const esEmpresa = (nombre: string) => /\b(S\.?\s?A\.?|S\.?\s?R\.?\s?L\.?|SAS|S\.?\s?A\.?\s?S\.?|SOC(IEDAD)?|S\.?\s?H\.?|COOP)\b|\bSA$/i.test(nombre);

/** Devuelve null si la fila no es un proveedor (impuestos, sueldos, tesorería, fila de ejemplo). */
export function mapearProveedorApplysys(f: FilaApplysys): ProveedorMapeado | null {
  const cuenta = String(f.CUentaContable ?? '').trim().toLowerCase();
  if (cuenta !== 'proveedores' || /^(unico|imp|sue|tes)/i.test(f.ProveedorCodigo)) return null;
  const revisar: string[] = [];
  const nombre = String(f.ProveedorRazonSocial ?? '').trim().replace(/\s+/g, ' ');
  const razon = String(f.RazonSocial1 ?? '').trim().replace(/\s+/g, ' ') || null;
  const cuit = normalizarCuit(f.Cuit);
  if (!cuit) revisar.push(f.Cuit && !/^0+[-0]*$/.test(String(f.Cuit).replace(/-/g, '')) ? `CUIT inválido (${f.Cuit})` : 'Sin CUIT');
  const condicionIva = CONDICION[String(f.IvaCondicion ?? '').trim().toUpperCase()] ?? 'Responsable inscripto';
  const dias = /(\d+)\s*DIAS/i.exec(String(f.CondicionPago ?? ''));

  // A monotributistas, exentos y proveedores del exterior no se les practica la retención del régimen general
  let sujeto = condicionIva === 'Responsable inscripto' || condicionIva === 'Responsable no inscripto';
  let regimen: number | null = REGIMEN[String(f.GananciaRetencionConcepto ?? '').trim().toLowerCase()] ?? null;
  const inscripto = String(f.Ganancias ?? '').trim().toLowerCase() === 'si';
  if (sujeto) {
    if (regimen === 119 && esEmpresa(`${nombre} ${razon ?? ''}`)) {
      regimen = 94;
      revisar.push('En APPLYSYS figura "Honorarios" pero es una empresa: se tomó Servicios (94)');
    }
    if (regimen === 31) revisar.push('Alquileres: la alícuota del régimen 31 todavía no está verificada; no se calculará la retención');
    if (regimen === null) {
      regimen = 94;
      revisar.push('Sin concepto en APPLYSYS: se tomó Servicios (94)');
    }
    if (!inscripto) revisar.push('En APPLYSYS figura como no inscripto en Ganancias: se le retendría 28 %. Confirmar en ARCA');
    if (Number(f.Liberacion) === 0) {
      revisar.push('En APPLYSYS tiene liberación 0: puede tener certificado de exclusión. Cargar su vigencia');
    }
  } else regimen = null;
  if (!sujeto) sujeto = false;

  return {
    codigoAnterior: f.ProveedorCodigo,
    nombre: nombre || razon || f.ProveedorCodigo,
    razonSocial: razon,
    identificacionFiscal: cuit,
    condicionIva,
    plazoPagoDias: dias ? Number(dias[1]) : 0,
    sujetoRetencion: sujeto,
    regimenGanancias: regimen,
    inscriptoGanancias: inscripto || !sujeto,
    email: /@/.test(String(f.Internet ?? '')) ? String(f.Internet).trim() : null,
    revisar,
  };
}

/** Une los proveedores repetidos (mismo CUIT): se queda con el primero y anota los códigos de los demás. */
export function unificarPorCuit(ps: ProveedorMapeado[]): ProveedorMapeado[] {
  const porCuit = new Map<string, ProveedorMapeado>();
  const out: ProveedorMapeado[] = [];
  for (const p of ps) {
    if (!p.identificacionFiscal) {
      out.push(p);
      continue;
    }
    const ya = porCuit.get(p.identificacionFiscal);
    if (!ya) {
      porCuit.set(p.identificacionFiscal, p);
      out.push(p);
    } else {
      ya.codigoAnterior += `, ${p.codigoAnterior}`;
      if (ya.regimenGanancias !== p.regimenGanancias && p.regimenGanancias !== null) ya.revisar.push(`Repetido en APPLYSYS con otro concepto (${p.codigoAnterior}: régimen ${p.regimenGanancias})`);
    }
  }
  return out;
}
