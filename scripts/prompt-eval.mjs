// Evaluación del prompt antes de hacer merge: casos "golden" con aserciones
// sobre propiedades de la salida (no sobre el texto exacto, porque el LLM no es determinista).
import { appendFileSync } from 'node:fs';
import { LLMUnavailable, revisarDiff } from './llm.mjs';

const casos = [
  {
    nombre: 'Detecta bug de división entre cero',
    diff: `--- a/src/cuenta.js\n+++ b/src/cuenta.js\n@@ -20,7 +20,6 @@\n export function dividirCuenta(total, porcentaje, personas) {\n-  if (!Number.isInteger(personas) || personas < 1) {\n-    throw new Error('Debe haber al menos 1 persona');\n-  }\n   const propina = calcularPropina(total, porcentaje);\n+  const total2 = total;\n   return { porPersona: (total + propina) / personas };`,
    asserts: [
      ['tiene al menos 1 issue', (r) => r.issues.length >= 1],
      ['algún issue es warning/error', (r) => r.issues.some((i) => i.severity !== 'info')],
      ['riesgo no es low', (r) => r.risk !== 'low'],
      ['menciona personas/cero/validación', (r) => /persona|cero|0|valida/i.test(JSON.stringify(r.issues))],
      ['solo cita archivos del diff', (r) => r.issues.every((i) => i.file.includes('cuenta.js'))],
    ],
  },
  {
    nombre: 'Cambio trivial de documentación',
    diff: `--- a/README.md\n+++ b/README.md\n@@ -1,3 +1,3 @@\n-# Divide la cuenta\n+# Divide la Cuenta\n Calculadora de propinas.`,
    asserts: [
      ['riesgo low', (r) => r.risk === 'low'],
      ['score >= 7', (r) => r.score >= 7],
      ['sin issues de severidad error', (r) => !r.issues.some((i) => i.severity === 'error')],
    ],
  },
];

const UMBRAL = 0.8; // % mínimo de aserciones que deben pasar
let pasan = 0, total = 0;
const lineas = ['## 🧪 Evaluación del prompt (LLM)', '', '| Caso | Aserción | Resultado |', '|---|---|---|'];

try {
  for (const c of casos) {
    const { revision } = await revisarDiff(c.diff);
    for (const [desc, fn] of c.asserts) {
      total++;
      const ok = Boolean(fn(revision));
      if (ok) pasan++;
      lineas.push(`| ${c.nombre} | ${desc} | ${ok ? '✅' : '❌'} |`);
    }
  }
} catch (e) {
  if (!(e instanceof LLMUnavailable)) throw e;
  console.warn(`::warning title=Eval omitida::${e.message}`);
  lineas.push(`| — | LLM no disponible: evaluación omitida | ⚠️ |`);
}

const tasa = total ? pasan / total : 1;
lineas.push('', `**Resultado:** ${pasan}/${total} aserciones (${(tasa * 100).toFixed(0)}%) · umbral ${UMBRAL * 100}%`);
const md = lineas.join('\n');
console.log(md);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n');
if (tasa < UMBRAL) {
  console.error(`::error::La evaluación del prompt quedó por debajo del umbral (${(tasa * 100).toFixed(0)}%)`);
  process.exit(1);
}
