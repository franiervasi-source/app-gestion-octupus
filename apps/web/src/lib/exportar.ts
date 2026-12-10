/** Descarga una tabla como CSV que Excel abre bien en castellano (separador ; y BOM UTF-8). */
export function descargarCsv(nombre: string, filas: (string | number | null | undefined)[][]) {
  const texto = filas.map((l) => l.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + texto], { type: 'text/csv;charset=utf-8' }));
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Importe con coma decimal para el CSV (Excel en castellano). */
export const csvNumero = (v: string | number) => String(v).replace('.', ',');
