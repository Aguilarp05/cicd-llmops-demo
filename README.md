# Divide la Cuenta — CI/CD + LLMOps

**Producción:** https://cicd-llmops-demo.vercel.app

Calculadora de propinas en Vite, desplegada en Vercel con un pipeline de GitHub Actions:

1. **quality**: ESLint + Vitest + build en cada push y PR.
2. **llm-review** (solo PRs): Ollama corre `qwen2.5-coder:3b` dentro del runner, revisa el diff archivo por archivo, responde JSON validado con un JSON Schema, comenta en el PR y corre una evaluación del prompt con casos golden.
3. **deploy** (push a `main` con todo en verde): `vercel build` + `vercel deploy --prod`, y smoke test.

```bash
npm ci && npm run lint && npm test && npm run build
```
