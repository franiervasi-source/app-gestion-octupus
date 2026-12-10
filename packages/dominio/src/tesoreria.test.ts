import { describe, expect, it } from 'vitest';
import { accionesCheque, movimientoDeCheque, tenenciaFondo, transicionCheque, validarRescate } from './tesoreria';

describe('fondos de inversión', () => {
  const ops = [
    { tipo: 'suscripcion' as const, importe: 40000000, cuotapartes: 1000 },
    { tipo: 'suscripcion' as const, importe: 10000000, cuotapartes: 200 },
    { tipo: 'rescate' as const, importe: 15000000, cuotapartes: 300 },
  ];
  it('tenencia, valor y ganancia', () => {
    const t = tenenciaFondo(ops, 52000);
    expect(t.cuotapartes.toNumber()).toBe(900);
    expect(t.valorActual!.toNumber()).toBe(46800000);
    expect(t.ganancia!.toNumber()).toBe(46800000 + 15000000 - 50000000);
    expect(t.rendimiento!.toNumber()).toBeCloseTo(0.236);
    expect(tenenciaFondo(ops, null).valorActual).toBeNull();
  });
  it('no deja rescatar más de lo que hay', () => {
    expect(validarRescate(ops, 900)).toBeNull();
    expect(validarRescate(ops, 901)).toContain('no se pueden rescatar');
  });
});

describe('cheques', () => {
  it('un recibido se deposita, se acredita y puede rechazarse', () => {
    expect(transicionCheque('recibido', 'en_cartera', 'depositar')).toEqual({ estado: 'depositado' });
    expect(transicionCheque('recibido', 'depositado', 'acreditar')).toEqual({ estado: 'acreditado' });
    expect(transicionCheque('recibido', 'acreditado', 'rechazar')).toEqual({ estado: 'rechazado' });
    expect(transicionCheque('recibido', 'endosado', 'depositar')).toHaveProperty('error');
    expect(transicionCheque('emitido', 'emitido', 'depositar')).toHaveProperty('error');
    expect(accionesCheque('recibido', 'en_cartera')).toEqual(['depositar', 'endosar', 'rechazar']);
  });
  it('movimientos bancarios: entra al acreditar, sale al debitar y el rechazo revierte', () => {
    expect(movimientoDeCheque('recibido', 'en_cartera', 'depositar', 100)).toBeNull();
    expect(movimientoDeCheque('recibido', 'depositado', 'acreditar', 100)!.toNumber()).toBe(100);
    expect(movimientoDeCheque('recibido', 'acreditado', 'rechazar', 100)!.toNumber()).toBe(-100);
    expect(movimientoDeCheque('recibido', 'depositado', 'rechazar', 100)).toBeNull();
    expect(movimientoDeCheque('emitido', 'emitido', 'debitar', 100)!.toNumber()).toBe(-100);
  });

  it('la tenencia inicial suma cuotapartes como una suscripción', () => {
    const t = tenenciaFondo([{ tipo: 'saldo_inicial', importe: 66532237.83, cuotapartes: 327375.01 }], 66532237.83 / 327375.01);
    expect(t.cuotapartes.toNumber()).toBe(327375.01);
    expect(t.valorActual!.toNumber()).toBe(66532237.83);
    expect(t.ganancia!.toNumber()).toBe(0);
  });
});
