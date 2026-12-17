/**
 * Corre todas las pruebas `tests/*.test.js` (17-dic). Antes eran una cadena de 64 `node tests/… &&` en package.json:
 * una prueba nueva que nadie anotaba ahí nunca corría. Ahora se encuentran solas.
 *
 *   node tools/pruebas/correr.js            → todas, varias a la vez (npm run test:comportamiento)
 *   node tools/pruebas/correr.js lineas     → solo las que tengan «lineas» en el nombre
 *
 * Cada prueba es un proceso aparte (como antes) que termina con código 0 si pasó. De la que pasa se ve una línea; de
 * la que falla, toda su salida. Sale con 1 si alguna falló. Las `*.test.cjs` las corre `node --test` (test:contratos).
 */
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const RAIZ = path.join(__dirname, '..', '..');
const filtro = process.argv[2] || '';
const archivos = fs.readdirSync(path.join(RAIZ, 'tests')).filter((f) => f.endsWith('.test.js') && f.includes(filtro)).sort()
  .map((f) => 'tests/' + f);
const VARIAS = Math.max(1, Math.min(6, os.cpus().length - 1));

function correr(archivo) {
  return new Promise((resolve) => {
    const inicio = Date.now();
    const p = spawn(process.execPath, [archivo], { cwd: RAIZ, env: process.env });
    let salida = '';
    p.stdout.on('data', (d) => { salida += d; });
    p.stderr.on('data', (d) => { salida += d; });
    p.on('close', (codigo) => resolve({ archivo, codigo, salida, ms: Date.now() - inicio }));
  });
}

(async () => {
  if (!archivos.length) { console.error('No hay pruebas' + (filtro ? ' con «' + filtro + '»' : '') + ' en tests/*.test.js'); process.exit(1); }
  const inicio = Date.now();
  const resultados = [];
  let siguiente = 0;
  await Promise.all(Array.from({ length: VARIAS }, async () => {
    while (siguiente < archivos.length) {
      const r = await correr(archivos[siguiente++]);
      resultados.push(r);
      console.log((r.codigo === 0 ? '✔ ' : '✘ ') + r.archivo + ' (' + (r.ms / 1000).toFixed(1) + ' s)');
    }
  }));
  const fallas = resultados.filter((r) => r.codigo !== 0);
  fallas.forEach((r) => console.log('\n──── ' + r.archivo + ' (salió con ' + r.codigo + ') ────\n' + r.salida.trimEnd()));
  console.log('\n' + (resultados.length - fallas.length) + ' de ' + resultados.length + ' archivos pasan' +
    (fallas.length ? ' · fallan: ' + fallas.map((r) => r.archivo).join(', ') : '') + ' · ' + ((Date.now() - inicio) / 1000).toFixed(1) + ' s');
  process.exit(fallas.length ? 1 : 0);
})();
