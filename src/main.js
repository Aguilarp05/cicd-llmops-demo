import { dividirCuenta, formatearMoneda, propinaSugerida } from './cuenta.js';

const $ = (id) => document.getElementById(id);
const resultado = $('resultado');

function actualizar() {
  try {
    const r = dividirCuenta(
      Number($('total').value),
      Number($('propina').value),
      Number($('personas').value),
    );
    resultado.className = '';
    resultado.innerHTML = `
      Propina: <b>${formatearMoneda(r.propina)}</b><br>
      Total con propina: <b>${formatearMoneda(r.totalConPropina)}</b><br>
      Cada persona paga: <b>${formatearMoneda(r.porPersona)}</b>`;
  } catch (e) {
    resultado.className = 'error';
    resultado.textContent = e.message;
  }
}

$('servicio').addEventListener('change', (e) => {
  $('propina').value = propinaSugerida(e.target.value);
  actualizar();
});
$('form').addEventListener('input', actualizar);
actualizar();

const entorno = import.meta.env.VITE_APP_ENV ?? 'local';
const commit = (import.meta.env.VITE_COMMIT_SHA ?? 'dev').slice(0, 7);
$('version').textContent = `Entorno: ${entorno} · commit ${commit} · v1.1`;
