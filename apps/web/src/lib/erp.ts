/** Lectura de los Excel que exporta el ERP (APPLYSYS): Libro Diario, IVA Ventas e IVA Compras. */

export interface LineaDiario { fecha: string; asiento: number; cuenta: string; descripcion: string; debe: number; haber: number; tipo: string | null; concepto: string | null; comprobante: string | null; numero: string | null; departamento: string | null; razonSocial: string | null }
export interface FilaIva { fecha: string; comprobante: string | null; letra: string | null; numero: string | null; razonSocial: string | null; condicionIva: string | null; cuit: string | null; gravado: number; noGravado: number; iva: number; retIva: number; percIva: number; otros: number; total: number }

export type ArchivoErp =
  | { tipo: 'diario'; archivo: string; lineas: LineaDiario[]; desde: string; hasta: string; debe: number; haber: number }
  | { tipo: 'iva'; libro: 'ventas' | 'compras'; archivo: string; filas: FilaIva[]; desde: string; hasta: string; total: number }
  | { tipo: 'mayor'; archivo: string }
  | { tipo: 'desconocido'; archivo: string };

/** Agrupaciones del EERR contable (las mismas que sugiere la API). */
export const CATEGORIAS_ERP = ['Ingresos', 'RRHH', 'Honorarios', 'Oficinas', 'Sistemas y tecnología', 'Viáticos y representación', 'Comercial y marketing', 'Seguros', 'Impuestos', 'Bancos', 'Amortizaciones', 'Otros egresos', 'Resultados financieros', 'Impuesto a las ganancias'];

const normal = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');

/** Fecha del Excel (Date, número de serie o texto dd/mm/aaaa o aaaa-mm-dd) a AAAA-MM-DD. */
export function aFecha(v: unknown): string | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  if (typeof v === 'number' && v > 20000 && v < 80000) return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10);
  const s = String(v ?? '').trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null;
}

/** Importe del Excel: número, o texto con formato argentino (1.234,56). */
export function aNumero(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  const s = String(v ?? '').trim();
  if (!s) return 0;
  const n = Number(/,\d{1,2}$/.test(s) ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
}

const texto = (v: unknown) => {
  const s = String(v ?? '').trim();
  return s ? s : null;
};

/** Busca la fila de encabezados (la primera que tenga "Fecha") y devuelve el índice de cada columna. Repetidas: nombre, nombre2… */
function encabezados(filas: unknown[][]) {
  for (let r = 0; r < Math.min(filas.length, 15); r++) {
    const nombres = filas[r].map(normal);
    if (!nombres.includes('fecha')) continue;
    const idx: Record<string, number> = {};
    nombres.forEach((n, i) => {
      if (!n) return;
      let k = n;
      for (let j = 2; k in idx; j++) k = `${n}${j}`;
      idx[k] = i;
    });
    return { fila: r, idx };
  }
  return null;
}

const rango = (fechas: string[]) => {
  const o = [...fechas].sort();
  return { desde: o[0] ?? '', hasta: o.at(-1) ?? '' };
};

/** Reconoce el archivo por sus columnas y lo lee. */
export function leerArchivoErp(nombre: string, filas: unknown[][]): ArchivoErp {
  const e = encabezados(filas);
  if (!e) return { tipo: 'desconocido', archivo: nombre };
  const { idx } = e;
  const datos = filas.slice(e.fila + 1);
  const c = (f: unknown[], k: string) => (idx[k] === undefined ? undefined : f[idx[k]]);

  if ('codigo' in idx && 'debe' in idx && 'haber' in idx && 'asiento' in idx) {
    const lineas: LineaDiario[] = [];
    for (const f of datos) {
      const fecha = aFecha(c(f, 'fecha'));
      const cuenta = texto(c(f, 'codigo'));
      if (!fecha || !cuenta) continue;
      lineas.push({
        fecha,
        asiento: Math.trunc(aNumero(c(f, 'asiento'))),
        cuenta,
        descripcion: texto(c(f, 'descripcion')) ?? '',
        debe: aNumero(c(f, 'debe')),
        haber: aNumero(c(f, 'haber')),
        tipo: texto(c(f, 'tipo')),
        concepto: texto(c(f, 'concepto')),
        comprobante: texto(c(f, 'comprobante')),
        numero: texto(c(f, 'numero')),
        departamento: texto(c(f, 'departamento')),
        razonSocial: texto(c(f, 'razonsocial')),
      });
    }
    const r2 = (n: number) => Math.round(n * 100) / 100;
    return { tipo: 'diario', archivo: nombre, lineas, ...rango(lineas.map((l) => l.fecha)), debe: r2(lineas.reduce((a, l) => a + l.debe, 0)), haber: r2(lineas.reduce((a, l) => a + l.haber, 0)) };
  }
  if ('cuenta' in idx && 'debe' in idx && 'saldo' in idx) return { tipo: 'mayor', archivo: nombre };
  if ('gravado' in idx && 'total' in idx) {
    // La columna "IVA" (condición) aparece antes que "Iva" (importe): quedan como iva e iva2
    const importeIva = 'iva2' in idx ? 'iva2' : 'iva';
    const condicion = 'iva2' in idx ? 'iva' : undefined;
    const libro: 'ventas' | 'compras' = 'ddjj' in idx || /compra/i.test(nombre) ? 'compras' : 'ventas';
    const filasIva: FilaIva[] = [];
    for (const f of datos) {
      const fecha = aFecha(c(f, 'fecha'));
      if (!fecha) continue;
      filasIva.push({
        fecha,
        comprobante: texto(c(f, 'compr')),
        letra: texto(c(f, 'letra')),
        numero: texto(c(f, 'numero')),
        razonSocial: texto(c(f, 'razonsocial')),
        condicionIva: condicion ? texto(c(f, condicion)) : null,
        cuit: texto(c(f, 'cuit')),
        gravado: aNumero(c(f, 'gravado')),
        noGravado: aNumero(c(f, 'nogravado')),
        iva: aNumero(c(f, importeIva)),
        retIva: aNumero(c(f, 'retiva')),
        percIva: aNumero(c(f, 'perciva')),
        otros: aNumero(c(f, 'otrasimpuestos') ?? c(f, 'otrosimpuestos')),
        total: aNumero(c(f, 'total')),
      });
    }
    return { tipo: 'iva', libro, archivo: nombre, filas: filasIva, ...rango(filasIva.map((x) => x.fecha)), total: Math.round(filasIva.reduce((a, x) => a + x.total, 0) * 100) / 100 };
  }
  return { tipo: 'desconocido', archivo: nombre };
}

// ───────────── Copia de APPLYSYS: "Comprobantes a Pagar" y cartera de proveedores ─────────────

const textoCelda = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim();
const filaDeTitulos = (filas: unknown[][], ...titulos: RegExp[]) => filas.findIndex((f) => titulos.every((t) => f.some((c) => t.test(textoCelda(c)))));
const columna = (titulos: unknown[], t: RegExp) => titulos.findIndex((c) => t.test(textoCelda(c)));

/**
 * Lee el Excel de "Comprobantes a Pagar" de APPLYSYS (botón de Excel de esa grilla) y suma lo que se le debe hoy a
 * cada proveedor. El proveedor viene como "CODIGO - NOMBRE"; se usa el nombre, que es como figura en el diario.
 */
export function leerComprobantesAPagar(filas: unknown[][]): { porProveedor: { razonSocial: string; importe: number }[]; comprobantes: number; total: number } {
  const i = filaDeTitulos(filas, /^proveedor$/i, /importe a pagar/i);
  if (i < 0) throw new Error('No parece el Excel de "Comprobantes a Pagar": faltan las columnas Proveedor e Importe a Pagar.');
  const cProv = columna(filas[i], /^proveedor$/i);
  const cImp = columna(filas[i], /importe a pagar/i);
  const suma = new Map<string, number>();
  let comprobantes = 0;
  for (const f of filas.slice(i + 1)) {
    const prov = textoCelda(f[cProv]).replace(/^\S+\s+-\s+/, '');
    if (!prov) continue; // fila de totales del pie o vacía
    const imp = aNumero(f[cImp]);
    suma.set(prov, Math.round(((suma.get(prov) ?? 0) + imp) * 100) / 100);
    comprobantes++;
  }
  const porProveedor = [...suma].map(([razonSocial, importe]) => ({ razonSocial, importe }));
  return { porProveedor, comprobantes, total: Math.round(porProveedor.reduce((a, x) => a + x.importe, 0) * 100) / 100 };
}

const IVA_APPLYSYS: Record<string, string> = {
  'IVA RESPONSABLE INSCRIPTO': 'Responsable inscripto',
  'RESPONSABLE MONOTRIBUTISTA': 'Monotributo',
  'IVA EXENTO': 'Exento',
  LIBERADO: 'Exento',
  'CLIENTE DEL EXTERIOR': 'Proveedor del exterior',
};

/** CUIT con guiones; vacío o 00-00000000-0 queda sin CUIT. */
export function cuitApplysys(v: unknown): string | null {
  const d = String(v ?? '').replace(/\D/g, '');
  if (d.length !== 11 || /^0+$/.test(d)) return null;
  return `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}`;
}

/** Lee el Excel de la cartera de proveedores de APPLYSYS: CUIT, razón social, IVA, plazo de pago y si está inscripto en Ganancias. */
export function leerCarteraProveedores(filas: unknown[][]) {
  const i = filaDeTitulos(filas, /^ProveedorRazonSocial$/i, /^Cuit$/i);
  if (i < 0) throw new Error('No parece el Excel de la cartera de proveedores: faltan las columnas ProveedorRazonSocial y Cuit.');
  const t = filas[i];
  const c = (n: RegExp) => columna(t, n);
  const [cNom, cLegal, cCuit, cIva, cPago, cGan, cWeb] = [c(/^ProveedorRazonSocial$/i), c(/^RazonSocial1$/i), c(/^Cuit$/i), c(/^IvaCondicion$/i), c(/^CondicionPago$/i), c(/^Ganancias$/i), c(/^Internet$/i)];
  return filas
    .slice(i + 1)
    .map((f) => {
      const pago = textoCelda(f[cPago]).toUpperCase();
      const dias = /CONTADO/.test(pago) ? 0 : Number(pago.match(/(\d+)\s*DIAS/)?.[1] ?? NaN);
      const web = textoCelda(f[cWeb]);
      const gan = textoCelda(f[cGan]).toLowerCase();
      return {
        razonSocial: textoCelda(f[cNom]),
        razonSocialLegal: textoCelda(f[cLegal]) || null,
        cuit: cuitApplysys(f[cCuit]),
        condicionIva: IVA_APPLYSYS[textoCelda(f[cIva]).toUpperCase()] ?? null,
        plazoPagoDias: Number.isFinite(dias) && dias <= 365 ? dias : null,
        inscriptoGanancias: gan === 'si' ? true : gan === 'no' ? false : null,
        email: /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(web) ? web : null,
      };
    })
    .filter((x) => x.razonSocial && x.razonSocial.toLowerCase() !== 'unico');
}
