import { describe, expect, it } from 'vitest';
import { mapearProveedorApplysys, normalizarCuit, unificarPorCuit } from './proveedores';

const base = { ProveedorCodigo: 'PROV0001', ProveedorRazonSocial: 'By Hard', RazonSocial1: 'Chiogna, Horacio s.', Cuit: '20-04025674-2', IvaCondicion: 'IVA RESPONSABLE INSCRIPTO', Ganancias: 'Si', Liberacion: 100, GananciaRetencionConcepto: 'Servicios', CUentaContable: 'Proveedores ', CondicionPago: 'CONTADO', Internet: 'info@by-hard.com.ar' };

describe('proveedores desde APPLYSYS', () => {
  it('CUIT: guiones y dígito verificador', () => {
    expect(normalizarCuit('30718694546')).toBe('30-71869454-6');
    expect(normalizarCuit('20-04025674-2')).toBe('20-04025674-2');
    expect(normalizarCuit('00-00000000-0')).toBeNull();
    expect(normalizarCuit('30-71869454-7')).toBeNull();
  });
  it('responsable inscripto de servicios: régimen 94, inscripto, sin observaciones', () => {
    expect(mapearProveedorApplysys(base)).toMatchObject({ sujetoRetencion: true, regimenGanancias: 94, inscriptoGanancias: true, condicionIva: 'Responsable inscripto', plazoPagoDias: 0, email: 'info@by-hard.com.ar', revisar: [] });
  });
  it('monotributista: no se le retiene', () => {
    expect(mapearProveedorApplysys({ ...base, IvaCondicion: 'RESPONSABLE MONOTRIBUTISTA', Ganancias: 'No' })).toMatchObject({ sujetoRetencion: false, regimenGanancias: null, revisar: [] });
  });
  it('honorarios de una empresa se corrige a servicios y se marca', () => {
    const p = mapearProveedorApplysys({ ...base, ProveedorRazonSocial: 'METRO GAS S.A.', RazonSocial1: 'METRO GAS S.A.', GananciaRetencionConcepto: 'Honorarios' })!;
    expect(p.regimenGanancias).toBe(94);
    expect(p.revisar[0]).toContain('Honorarios');
    expect(mapearProveedorApplysys({ ...base, ProveedorRazonSocial: 'Velazquez, Alejandra Vero', RazonSocial1: '', GananciaRetencionConcepto: 'Honorarios' })!.regimenGanancias).toBe(119);
  });
  it('marca no inscriptos, liberación 0 y sin CUIT; descarta impuestos y sueldos', () => {
    const p = mapearProveedorApplysys({ ...base, Ganancias: 'No', Liberacion: 0, Cuit: '' })!;
    expect(p.revisar.join(' ')).toMatch(/Sin CUIT.*no inscripto.*liberación 0/s);
    expect(mapearProveedorApplysys({ ...base, ProveedorCodigo: 'IMP0001', CUentaContable: 'Iva Saldo DDJJ a Pagar' })).toBeNull();
    expect(mapearProveedorApplysys({ ...base, CondicionPago: '30 DIAS FECHA FACTURA' })!.plazoPagoDias).toBe(30);
  });
  it('une repetidos por CUIT', () => {
    const a = mapearProveedorApplysys(base)!;
    const b = mapearProveedorApplysys({ ...base, ProveedorCodigo: 'PRPQ0009', GananciaRetencionConcepto: 'Bienes' })!;
    const u = unificarPorCuit([a, b]);
    expect(u).toHaveLength(1);
    expect(u[0].codigoAnterior).toBe('PROV0001, PRPQ0009');
    expect(u[0].revisar[0]).toContain('otro concepto');
  });
});
