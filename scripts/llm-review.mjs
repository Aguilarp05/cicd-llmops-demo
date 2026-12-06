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
    // Los modelos chicos se pierden con diffs grandes: se revisa un archivo a la vez y se juntan los resultados.
    const bloques = diff.split(/^(?=diff --git )/m).filter((b) => /\.(m?js|ts|html)\b/.test(b.split('\n')[0]));
    const orden = { low: 0, medium: 1, high: 2 };
    const r = { summary: '', risk: 'low', score: 10, issues: [] };
    const usage = { prompt_tokens: 0, completion_tokens: 0 };
    const resumenes = [];
    let ms = 0;
    let intento = 0;
    for (const bloque of bloques.length ? bloques : [diff]) {
      const archivo = (bloque.match(/^diff --git a\/(\S+)/) ?? [])[1] ?? 'diff';
      const x = await revisarDiff(bloque);
      ms += x.ms;
      intento = Math.max(intento, x.intento);
      usage.prompt_tokens += x.usage.prompt_tokens ?? 0;
      usage.completion_tokens += x.usage.completion_tokens ?? 0;
      resumenes.push(`\`${archivo}\`: ${x.revision.summary}`);
      if (orden[x.revision.risk] > orden[r.risk]) r.risk = x.revision.risk;
      r.score = Math.min(r.score, x.revision.score);
      r.issues.push(...x.revision.issues.map((i) => ({ ...i, file: i.file || archivo })));
    }
    r.summary = resumenes.join('<br>');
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
