const nf = (dec: number) => new Intl.NumberFormat('es-AR', { minimumFractionDigits: dec, maximumFractionDigits: dec });

/** 1234567.8 → "1.234.567,80" */
export const numero = (v: number | string | null | undefined, decimales = 2) => (v === null || v === undefined || v === '' ? '' : nf(decimales).format(Number(v)));

export const moneda = (v: number | string | null | undefined, codigo = 'ARS', decimales = 2) => {
  if (v === null || v === undefined || v === '') return '';
  const simbolo: Record<string, string> = { ARS: '$', USD: 'US$', MXN: 'MX$', COP: 'COL$' };
  return `${simbolo[codigo] ?? codigo} ${numero(v, decimales)}`;
};

export const porcentaje = (v: number | string, decimales = 1) => `${numero(Number(v) * 100, decimales)} %`;

/** "2026-12-05" → "05/12/2026" sin correr por zona horaria. */
export const fecha = (iso: string | null | undefined) => {
  if (!iso) return '';
  const [a, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${a}`;
};

export const fechaHora = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Argentina/Buenos_Aires' }) : '';

export const hoyIso = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
