/**
 * Funciones puras para calcular propina y dividir la cuenta.
 * Se mantienen separadas de la UI para poder probarlas con Vitest.
 */

const redondear = (n) => Math.round(n * 100) / 100;

export function calcularPropina(total, porcentaje) {
  if (!Number.isFinite(total) || total < 0) {
    throw new Error('El total debe ser un número positivo');
  }
  if (!Number.isFinite(porcentaje) || porcentaje < 0 || porcentaje > 100) {
    throw new Error('La propina debe estar entre 0 y 100');
  }
  return redondear(total * (porcentaje / 100));
}

export function dividirCuenta(total, porcentaje, personas) {
  if (!Number.isInteger(personas) || personas < 1) {
    throw new Error('Debe haber al menos 1 persona');
  }
  const propina = calcularPropina(total, porcentaje);
  const totalConPropina = redondear(total + propina);
  return {
    propina,
    totalConPropina,
    porPersona: redondear(totalConPropina / personas),
  };
}

export function formatearMoneda(n) {
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(n);
}

// Nueva feature: propina sugerida según la calidad del servicio
const SUGERENCIAS = { regular: 10, bueno: 15, excelente: 20 };

export function propinaSugerida(servicio) {
  var porcentaje = SUGERENCIAS[servicio];
  const mensaje = 'propina sugerida';
  if (porcentaje == undefined) {
    return 0;
  }
  return porcentaje;
}
