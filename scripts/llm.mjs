// Cliente mínimo para Ollama (corre dentro del runner de GitHub Actions) + validación estricta.
// Nota: antes usaba GitHub Models, pero se retiró el 30/07/2026 y su endpoint responde "200 OK"
// en texto plano; por eso también se valida que la respuesta sea JSON real.

export const MODEL = process.env.LLM_MODEL ?? 'qwen2.5-coder:3b';
const BASE_URL = process.env.LLM_BASE_URL ?? 'http://localhost:11434';

// JSON Schema que Ollama usa para forzar la estructura de la salida (structured outputs).
const SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    risk: { type: 'string', enum: ['low', 'medium', 'high'] },
    score: { type: 'integer', minimum: 1, maximum: 10 },
    issues: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          file: { type: 'string' },
          line: { type: ['integer', 'null'] },
          severity: { type: 'string', enum: ['info', 'warning', 'error'] },
          message: { type: 'string' },
        },
        required: ['file', 'severity', 'message'],
      },
    },
  },
  required: ['summary', 'risk', 'score', 'issues'],
};

export const SYSTEM_PROMPT = `Eres un revisor de código senior para un proyecto JavaScript (Vite + Vitest + ESLint).
Recibes el diff de un Pull Request. Las líneas con "+" se agregaron y las líneas con "-" se borraron.

Revisa CADA línea agregada o borrada con esta lista:
1. Variables declaradas que nunca se usan -> "error".
2. Comparaciones con == o != en lugar de === o !== -> "error".
3. Uso de var en lugar de const/let -> "warning".
4. Validaciones o checks de errores que se BORRARON (líneas "-" con if/throw) -> "error", explica qué entrada inválida ya no se rechaza (por ejemplo dividir entre 0).
5. Pruebas que esperan un comportamiento distinto al del código (por ejemplo esperan un throw que el código no lanza) -> "error".
6. Bugs de lógica -> "error".

Responde SOLO con JSON: summary (1-3 oraciones en español), risk ("low" si solo hay docs o cambios sin problemas,
"medium" si hay warnings, "high" si hay algún error), score (1-10, 10 = listo para merge) e issues
(file, line, severity, message). No inventes archivos que no estén en el diff. Si no hay problemas, issues = [].`;

const RISKS = ['low', 'medium', 'high'];
const SEVERITIES = ['info', 'warning', 'error'];

/** Valida la estructura del JSON del LLM. Devuelve lista de errores (vacía = válido). */
export function validarRevision(r) {
  const errs = [];
  if (typeof r !== 'object' || r === null) return ['la respuesta no es un objeto'];
  if (typeof r.summary !== 'string' || r.summary.trim().length < 10) errs.push('summary vacío o muy corto');
  if (!RISKS.includes(r.risk)) errs.push(`risk inválido: ${r.risk}`);
  if (!Number.isInteger(r.score) || r.score < 1 || r.score > 10) errs.push(`score fuera de rango: ${r.score}`);
  if (!Array.isArray(r.issues)) errs.push('issues no es arreglo');
  else r.issues.forEach((i, n) => {
    if (typeof i.file !== 'string') errs.push(`issues[${n}].file inválido`);
    if (!SEVERITIES.includes(i.severity)) errs.push(`issues[${n}].severity inválido`);
    if (typeof i.message !== 'string' || !i.message) errs.push(`issues[${n}].message vacío`);
  });
  return errs;
}

/**
 * Llama al modelo con temperatura 0 y JSON mode. Reintenta si la respuesta no pasa
 * la validación o si hay 429/5xx (con backoff). Lanza LLMUnavailable si no se logra.
 */
export class LLMUnavailable extends Error {}

export async function revisarDiff(diff, { intentos = 3 } = {}) {
  const recortado = diff.length > 20000 ? diff.slice(0, 20000) + '\n[diff recortado]' : diff;
  let ultimoError = '';
  for (let i = 1; i <= intentos; i++) {
    const t0 = Date.now();
    try {
      const res = await fetch(`${BASE_URL}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: MODEL,
          stream: false,
          format: SCHEMA,
          options: { temperature: 0, seed: 42, num_ctx: 8192 },
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: `Diff del PR:\n\n${recortado}` },
          ],
        }),
        signal: AbortSignal.timeout(180000),
      });
      if (res.status === 429 || res.status >= 500) {
        ultimoError = `HTTP ${res.status}`;
        await new Promise((r) => setTimeout(r, 2000 * i));
        continue;
      }
      if (!res.ok) throw new LLMUnavailable(`HTTP ${res.status}: ${await res.text()}`);
      if (!(res.headers.get('content-type') ?? '').includes('json')) {
        throw new LLMUnavailable(`respuesta no es JSON (${res.headers.get('content-type')})`);
      }
      const data = await res.json();
      const revision = JSON.parse(data.message.content);
      const errs = validarRevision(revision);
      if (errs.length) {
        ultimoError = `respuesta inválida: ${errs.join('; ')}`;
        continue;
      }
      const usage = { prompt_tokens: data.prompt_eval_count, completion_tokens: data.eval_count };
      return { revision, ms: Date.now() - t0, usage, intento: i };
    } catch (e) {
      if (e instanceof LLMUnavailable) throw e;
      ultimoError = e.cause?.code ?? e.message;
    }
  }
  throw new LLMUnavailable(`Sin respuesta válida después de ${intentos} intentos (${ultimoError})`);
}
