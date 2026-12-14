import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import { asientoDeFacturaCompra } from './contabilidad';
import { errorDeLinea, gastoPorCuenta, importeDeIva, ivaDeImporte, totalesFactura, type LineaCompra } from './facturas-compra';

// La factura de Dalia (FC A 0002-00004152) que se cargó en APPLYSYS el 14/12/2026
const dalia: LineaCompra[] = [
  { cuentaId: 'libreria', tipoIva: 'gravado', alicuota: 21, importe: 46942.15, iva: 9857.85 },
  { cuentaId: 'comestibles', tipoIva: 'gravado', alicuota: 10.5, importe: 33726.19, iva: 3541.25 },
];

describe('facturas de compra con líneas', () => {
  it('calcula el IVA desde el importe y el importe desde el IVA, como APPLYSYS', () => {
    expect(ivaDeImporte(46942.15, 21).toNumber()).toBe(9857.85);
    expect(importeDeIva(3541.25, 10.5).toNumber()).toBe(33726.19);
    expect(importeDeIva(100, 0).toNumber()).toBe(0);
  });

  it('valida cada línea', () => {
    expect(dalia.map(errorDeLinea)).toEqual([null, null]);
    expect(errorDeLinea({ ...dalia[0], iva: 9000 })).toMatch(/debería ser 9857.85/);
    expect(errorDeLinea({ ...dalia[0], iva: 9858.5 })).toBeNull(); // redondeo del proveedor, dentro de $ 1
    expect(errorDeLinea({ ...dalia[0], alicuota: 19 })).toMatch(/Alícuota/);
    expect(errorDeLinea({ cuentaId: 'x', tipoIva: 'exento', alicuota: 0, importe: 100, iva: 21 })).toMatch(/no lleva IVA/);
    expect(errorDeLinea({ ...dalia[0], importe: 0 })).toMatch(/mayor a cero/);
  });

  it('suma la factura por tipo de IVA, alícuota y percepciones', () => {
    const t = totalesFactura([...dalia, { cuentaId: 'x', tipoIva: 'no_gravado', alicuota: 0, importe: 500, iva: 0 }], [{ tipo: 'iibb', jurisdiccion: 'Buenos Aires', importe: 1200 }, { tipo: 'iva', importe: 300 }]);
    expect(t.neto.toNumber()).toBe(80668.34);
    expect(t.noGravado.toNumber()).toBe(500);
    expect(t.iva.toNumber()).toBe(13399.1);
    expect(t.percepcionIibb.toNumber()).toBe(1200);
    expect(t.total.toNumber()).toBe(80668.34 + 500 + 13399.1 + 1200 + 300);
    expect(t.porAlicuota.get(10.5)?.iva.toNumber()).toBe(3541.25);
  });

  it('reparte el gasto entre las cuentas y el asiento cierra', () => {
    expect(gastoPorCuenta(dalia, 80668.34).map((g) => [g.cuentaId, g.importe.toNumber()])).toEqual([['libreria', 46942.15], ['comestibles', 33726.19]]);
    // En dólares el reparto proporcional deja el redondeo en la cuenta más grande
    const g = gastoPorCuenta([{ cuentaId: 'a', importe: 1 }, { cuentaId: 'b', importe: 1 }, { cuentaId: 'c', importe: 1 }], 100);
    expect(g.reduce((a, x) => a.plus(x.importe), new Decimal(0)).toNumber()).toBe(100);
    const t = totalesFactura(dalia);
    const asiento = asientoDeFacturaCompra(
      { tipo: 'FC', tipoCambio: 1, iva: t.iva, percepcionIva: 0, percepcionIibb: 0, totalLocal: t.total, numero: '0002-00004152', proveedor: 'Dalia', cuentaGastoId: 'otra', lineas: dalia },
      { proveedores: 'prov', iva_credito: 'ivac', percepcion_iva: 'piva', percepcion_iibb: 'piibb' },
    );
    expect(asiento.map((l) => [l.cuentaId, l.debe, l.haber])).toEqual([
      ['libreria', '46942.15', '0'],
      ['comestibles', '33726.19', '0'],
      ['ivac', '13399.10', '0'],
      ['prov', '0', '94067.44'],
    ]);
  });
});
