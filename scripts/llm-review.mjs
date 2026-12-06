// Paso LLMOps del pipeline: revisa el diff del PR y genera review.md.
// Fail-safe: si el LLM no está disponible NO bloquea el pipeline (sale con 0 y lo reporta).
// Si LLM_BLOCK_ON_HIGH_RISK=true y el modelo marca riesgo alto, sí falla el job.
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { LLMUnavailable, MODEL, revisarDiff } from './llm.mjs';

const diff = readFileSync(process.argv[2] ?? 'pr.diff', 'utf8');
const icono = { info: 'ℹ️', warning: '⚠️', error: '❌' };
let md;
let exitCode = 0;

if (!diff.trim()) {
  md = '## 🤖 Revisión automática (LLM)\n\nEl PR no tiene cambios de código.';
} else {
  try {
    const { revision: r, ms, usage, intento } = await revisarDiff(diff);
    const filas = r.issues.length
      ? r.issues.map((i) => `| ${icono[i.severity]} ${i.severity} | \`${i.file}${i.line ? `:${i.line}` : ''}\` | ${i.message.replace(/\|/g, '\\|')} |`).join('\n')
      : '| ✅ | — | No se encontraron problemas |';
    md = `## 🤖 Revisión automática (LLM)

**Resumen:** ${r.summary}

**Riesgo:** \`${r.risk}\` · **Calificación:** ${r.score}/10

| Severidad | Archivo | Comentario |
|---|---|---|
${filas}

<sub>Modelo: ${MODEL} · latencia ${ms} ms · tokens: ${usage.prompt_tokens ?? '?'} entrada / ${usage.completion_tokens ?? '?'} salida · intento ${intento} · JSON validado ✔</sub>`;
    console.log(JSON.stringify({ ...r, ms, usage }, null, 2));
    if (process.env.LLM_BLOCK_ON_HIGH_RISK === 'true' && r.risk === 'high') {
      console.error('El LLM marcó riesgo alto y LLM_BLOCK_ON_HIGH_RISK=true');
      exitCode = 1;
    }
  } catch (e) {
    if (!(e instanceof LLMUnavailable)) throw e;
    console.warn(`::warning title=LLM no disponible::${e.message}`);
    md = `## 🤖 Revisión automática (LLM)\n\n⚠️ El servicio de LLM no respondió (${e.message}). El pipeline continúa sin esta revisión (fallback).`;
  }
}

writeFileSync('review.md', md);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n');
console.log(md);
process.exit(exitCode);
