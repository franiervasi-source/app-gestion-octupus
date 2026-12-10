/**
 * Anexo VIII de la RG 830 (ARCA): regímenes y escalas para la retención de Ganancias.
 * La tarea programada mensual revisa ARCA y el Boletín Oficial y, si cambian, agrega
 * filas con la nueva fecha de vigencia (nunca pisa las anteriores: los pagos viejos
 * se recalculan con lo que regía en su fecha).
 * Fuentes: biblioteca.afip.gob.ar, Anexo VIII según RG 4525/2019 y RG 5423/2023.
 */
export const FUENTE_4525 = 'Anexo VIII RG 830 según RG 4525/2019 (biblioteca.afip.gob.ar/pdfp/RG4525anexo_1.pdf)';
export const FUENTE_5423 = 'Anexo VIII RG 830 según RG 5423/2023 (biblioteca.afip.gob.ar, A8_RG5423.pdf)';

export const REGIMENES_RG830 = [
  { codigo: 78, concepto: 'Enajenación de bienes muebles y bienes de cambio', alicuotaInscripto: '0.02', escala: null, alicuotaNoInscripto: '0.10', minimoNoSujeto: '224000', vigenteDesde: '2019-08-01', fuente: FUENTE_4525, verificado: true },
  { codigo: 94, concepto: 'Locaciones de obra y/o servicios no ejecutados en relación de dependencia', alicuotaInscripto: '0.02', escala: null, alicuotaNoInscripto: '0.28', minimoNoSujeto: '67170', vigenteDesde: '2019-08-01', fuente: FUENTE_4525, verificado: true },
  { codigo: 116, concepto: 'Honorarios de director de S.A., síndico, fiduciario, consejero, socio administrador', alicuotaInscripto: null, escala: 'general', alicuotaNoInscripto: '0.28', minimoNoSujeto: '67170', vigenteDesde: '2019-08-01', fuente: FUENTE_4525, verificado: true },
  { codigo: 116, concepto: 'Albacea, mandatario, gestor de negocio', alicuotaInscripto: null, escala: 'general', alicuotaNoInscripto: '0.28', minimoNoSujeto: '16830', vigenteDesde: '2023-10-01', fuente: FUENTE_5423, verificado: true },
  { codigo: 119, concepto: 'Profesiones liberales y oficios', alicuotaInscripto: null, escala: 'profesionales', alicuotaNoInscripto: '0.28', minimoNoSujeto: '160000', vigenteDesde: '2023-10-01', fuente: FUENTE_5423, verificado: true },
  { codigo: 25, concepto: 'Comisiones de comisionistas, rematadores, consignatarios', alicuotaInscripto: null, escala: 'general', alicuotaNoInscripto: '0.28', minimoNoSujeto: '16830', vigenteDesde: '2019-08-01', fuente: FUENTE_4525, verificado: true },
  { codigo: 95, concepto: 'Transporte de carga nacional e internacional', alicuotaInscripto: '0.0025', escala: null, alicuotaNoInscripto: '0.28', minimoNoSujeto: '67170', vigenteDesde: '2019-08-01', fuente: FUENTE_4525, verificado: true },
  // Alquileres: el anexo extraído no permitió confirmar alícuota y mínimo. No se usa hasta verificarlo.
  { codigo: 31, concepto: 'Alquileres de bienes inmuebles urbanos', alicuotaInscripto: '0.06', escala: null, alicuotaNoInscripto: '0.28', minimoNoSujeto: '11200', retencionMinimaNoInscripto: '1020', vigenteDesde: '2019-08-01', fuente: `${FUENTE_4525} — a verificar`, verificado: false },
];

const tramos = (t: [number, number | null, number, number][]) => t.map(([desde, hasta, fijo, porcentaje]) => ({ desde: String(desde), hasta: hasta === null ? null : String(hasta), fijo: String(fijo), porcentaje: String(porcentaje) }));
export const ESCALAS_RG830 = [
  {
    escala: 'general',
    vigenteDesde: '2019-08-01',
    fuente: FUENTE_4525,
    tramos: tramos([[0, 8000, 0, 0.05], [8000, 16000, 400, 0.09], [16000, 24000, 1120, 0.12], [24000, 32000, 2080, 0.15], [32000, 48000, 3280, 0.19], [48000, 64000, 6320, 0.23], [64000, 96000, 10000, 0.27], [96000, null, 18640, 0.31]]),
  },
  {
    escala: 'profesionales',
    vigenteDesde: '2023-10-01',
    fuente: FUENTE_5423,
    tramos: tramos([[0, 71000, 0, 0.05], [71000, 142000, 3550, 0.09], [142000, 213000, 9940, 0.12], [213000, 284000, 18460, 0.15], [284000, 426000, 29110, 0.19], [426000, 568000, 56090, 0.23], [568000, 852000, 88750, 0.27], [852000, null, 165430, 0.31]]),
  },
];
