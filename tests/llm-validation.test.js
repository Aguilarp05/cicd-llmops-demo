import { describe, expect, it } from 'vitest';
import { validarRevision } from '../scripts/llm.mjs';

const valida = { summary: 'Agrega validación al cálculo de la cuenta.', risk: 'low', score: 9, issues: [] };

describe('validarRevision (contrato de la salida del LLM)', () => {
  it('acepta una respuesta bien formada', () => {
    expect(validarRevision(valida)).toEqual([]);
  });
  it('rechaza riesgo fuera del enum', () => {
    expect(validarRevision({ ...valida, risk: 'critico' })).toHaveLength(1);
  });
  it('rechaza score fuera de rango', () => {
    expect(validarRevision({ ...valida, score: 11 })).toHaveLength(1);
  });
  it('rechaza issues mal formados', () => {
    expect(validarRevision({ ...valida, issues: [{ file: 'a.js', severity: 'grave' }] }).length).toBeGreaterThan(0);
  });
});
