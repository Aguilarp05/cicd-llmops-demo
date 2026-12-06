// Cliente mínimo para GitHub Models + validación estricta de la respuesta del LLM.
// Usa el GITHUB_TOKEN que GitHub Actions ya trae (permiso models: read).

export const MODEL = process.env.LLM_MODEL ?? 'openai/gpt-4o-mini';
const ENDPOINT = 'https://models.github.ai/inference/chat/completions';

export const SYSTEM_PROMPT = `Eres un revisor de código senior para un proyecto JavaScript (Vite + Vitest + ESLint).
Recibes el diff de un Pull Request. Responde SOLO con un objeto JSON con esta forma exacta:
{
  "summary": "resumen del PR en 1-3 oraciones, en español",
  "risk": "low" | "medium" | "high",
  "score": entero del 1 al 10 (10 = listo para merge),
  "issues": [
    { "file": "ruta", "line": entero o null, "severity": "info" | "warning" | "error", "message": "problema concreto y cómo arreglarlo" }
  ]
}
Reglas: no inventes archivos que no estén en el diff; si no hay problemas, "issues" es []; 
marca "error" para bugs lógicos, variables sin usar, comparaciones con == o pruebas que van a fallar.`;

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

export async function revisarDiff(diff, { intentos = 3, token = process.env.GITHUB_TOKEN } = {}) {
  if (!token) throw new LLMUnavailable('No hay GITHUB_TOKEN');
  const recortado = diff.length > 60000 ? diff.slice(0, 60000) + '\n[diff recortado]' : diff;
  let ultimoError = '';
  for (let i = 1; i <= intentos; i++) {
    const t0 = Date.now();
    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
        },
        body: JSON.stringify({
          model: MODEL,
          temperature: 0,
          max_tokens: 1200,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: `Diff del PR:\n\n${recortado}` },
          ],
        }),
        signal: AbortSignal.timeout(60000),
      });
      if (res.status === 429 || res.status >= 500) {
        ultimoError = `HTTP ${res.status}`;
        await new Promise((r) => setTimeout(r, 2000 * i));
        continue;
      }
      if (!res.ok) throw new LLMUnavailable(`HTTP ${res.status}: ${await res.text()}`);
      const data = await res.json();
      const revision = JSON.parse(data.choices[0].message.content);
      const errs = validarRevision(revision);
      if (errs.length) {
        ultimoError = `respuesta inválida: ${errs.join('; ')}`;
        continue;
      }
      return { revision, ms: Date.now() - t0, usage: data.usage ?? {}, intento: i };
    } catch (e) {
      if (e instanceof LLMUnavailable) throw e;
      ultimoError = e.message;
    }
  }
  throw new LLMUnavailable(`Sin respuesta válida después de ${intentos} intentos (${ultimoError})`);
}
