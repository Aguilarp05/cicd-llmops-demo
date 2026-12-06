import { describe, expect, it } from 'vitest';
import { calcularPropina, dividirCuenta, formatearMoneda, propinaSugerida } from '../src/cuenta.js';

describe('calcularPropina', () => {
  it('calcula el 15% de 850', () => {
    expect(calcularPropina(850, 15)).toBe(127.5);
  });
  it('redondea a 2 decimales', () => {
    expect(calcularPropina(99.99, 12.5)).toBe(12.5);
  });
  it('rechaza totales negativos', () => {
    expect(() => calcularPropina(-10, 15)).toThrow();
  });
  it('rechaza propina mayor a 100', () => {
    expect(() => calcularPropina(100, 150)).toThrow();
  });
});

describe('dividirCuenta', () => {
  it('divide entre 4 personas', () => {
    expect(dividirCuenta(850, 15, 4)).toEqual({
      propina: 127.5,
      totalConPropina: 977.5,
      porPersona: 244.38,
    });
  });
  it('no permite 0 personas', () => {
    expect(() => dividirCuenta(100, 10, 0)).toThrow('al menos 1 persona');
  });
});

describe('formatearMoneda', () => {
  it('usa formato de pesos mexicanos', () => {
    expect(formatearMoneda(1234.5)).toContain('1,234.50');
  });
});

describe('propinaSugerida', () => {
  it('sugiere 20% para servicio excelente', () => {
    expect(propinaSugerida('excelente')).toBe(20);
  });
  it('lanza error si el servicio no existe', () => {
    expect(() => propinaSugerida('malo')).toThrow('Servicio no válido');
  });
});
