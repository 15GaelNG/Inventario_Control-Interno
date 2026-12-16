const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

// El NUCO en el historial de una línea (usuario, 16-dic): «se desvinculó de tal NUCO». Vincular, Desvincular, Cambiar
// línea y Cambiar de equipo escriben de qué NUCO salió y a cuál llegó cada línea; lo de antes se deduce del orden de los IDs

const cargarModulo = () => new Function(read('src/services/lineas/LineasNucoVinculo.gs') + '; return LineasNucoVinculo;')();

test('deducir: la forma de cada acción (validada con producción y el DEV el 16-dic)', () => {
  const N = cargarModulo();
  assert.deepEqual(N.deducir('RETIRAR_LINEA', 'EQU-1', 'LIN-1'), { 'LIN-1': ['EQU-1', ''] });
  assert.deepEqual(N.deducir('ASIGNAR_LINEA', 'EQU-1', 'LIN-1'), { 'LIN-1': ['', 'EQU-1'] });
  // Cambiar línea: primero la que se separó, luego la que llegó
  assert.deepEqual(N.deducir('CAMBIO_LINEA', 'EQU-1', 'LIN-VIEJA, LIN-NUEVA'), { 'LIN-VIEJA': ['EQU-1', ''], 'LIN-NUEVA': ['', 'EQU-1'] });
  // Cambiar de equipo: primero el equipo que la recibe, luego el que la deja; la segunda línea es la que tenía el que recibe
  assert.deepEqual(N.deducir('CAMBIO_EQUIPO', 'EQU-B, EQU-A', 'LIN-X'), { 'LIN-X': ['EQU-A', 'EQU-B'] });
  assert.deepEqual(N.deducir('CAMBIO_EQUIPO', 'EQU-B, EQU-A', 'LIN-X, LIN-Y'), { 'LIN-X': ['EQU-A', 'EQU-B'], 'LIN-Y': ['EQU-B', ''] });
  // Otra acción o sin IDs: nada
  assert.deepEqual(N.deducir('EDICION', 'EQU-1', 'LIN-1'), {});
  assert.deepEqual(N.deducir('RETIRAR_LINEA', '', 'LIN-1'), {});
  assert.deepEqual(N.deducir('CAMBIO_EQUIPO', 'EQU-B', 'LIN-X'), {});
});

test('paraVista: un renglón viejo enseña el NUCO solo en la ficha de su línea, primero, y del índice', () => {
  const N = cargarModulo();
  const pedidos = [];
  const nucoDe = (id) => { pedidos.push(id); return { 'EQU-1': '0123' }[id] || ''; };
  const cambios = [{ campo: 'NUMERO TELEFONO', antes: '4421139052', despues: '' }, { campo: 'ESTATUS LINEA', antes: 'USO', despues: 'DISPONIBLE' }];
  // Ficha de la línea (la captura del 16-dic): «NUCO 0123 → —» arriba de lo demás
  assert.deepEqual(N.paraVista('RETIRAR_LINEA', 'EQU-1', 'LIN-1', cambios, ['LIN-1'], nucoDe),
    [{ campo: 'NUCO', antes: '0123', despues: '' }].concat(cambios));
  // Ficha del equipo: sin el NUCO (es el suyo) y sin preguntar al índice
  pedidos.length = 0;
  assert.deepEqual(N.paraVista('RETIRAR_LINEA', 'EQU-1', 'LIN-1', cambios, ['EQU-1', 'APS-VIEJO'], nucoDe), cambios);
  assert.deepEqual(pedidos, []);
  // Vincular: «— → 0123»
  assert.deepEqual(N.paraVista('ASIGNAR_LINEA', 'EQU-1', 'LIN-1', [], ['LIN-1'], nucoDe), [{ campo: 'NUCO', antes: '', despues: '0123' }]);
  // Un equipo que el índice no conoce: su ID (no un «—» que diría que estaba suelta)
  assert.deepEqual(N.paraVista('RETIRAR_LINEA', 'EQU-9', 'LIN-1', [], ['LIN-1'], nucoDe), [{ campo: 'NUCO', antes: 'EQU-9', despues: '' }]);
  // Otras acciones no cambian
  assert.deepEqual(N.paraVista('EDICION', 'EQU-1', 'LIN-1', cambios, ['LIN-1'], nucoDe), cambios);
});

test('paraVista: con el NUCO escrito no deduce; cada línea ve el suyo y el equipo ninguno', () => {
  const N = cargarModulo();
  const nucoDe = () => { throw new Error('no debe preguntar al índice'); };
  const escritos = [N.cambio('LIN-X', '0001', '0002'), N.cambio('LIN-Y', '0002', ''), { campo: 'NUMERO TELEFONO', antes: '1', despues: '2' }];
  assert.deepEqual(N.paraVista('CAMBIO_EQUIPO', 'EQU-B, EQU-A', 'LIN-X, LIN-Y', escritos, ['LIN-X'], nucoDe),
    [{ campo: 'NUCO', antes: '0001', despues: '0002' }, { campo: 'NUMERO TELEFONO', antes: '1', despues: '2' }]);
  assert.deepEqual(N.paraVista('CAMBIO_EQUIPO', 'EQU-B, EQU-A', 'LIN-X, LIN-Y', escritos, ['LIN-Y'], nucoDe),
    [{ campo: 'NUCO', antes: '0002', despues: '' }, { campo: 'NUMERO TELEFONO', antes: '1', despues: '2' }]);
  assert.deepEqual(N.paraVista('CAMBIO_EQUIPO', 'EQU-B, EQU-A', 'LIN-X, LIN-Y', escritos, ['EQU-B'], nucoDe),
    [{ campo: 'NUMERO TELEFONO', antes: '1', despues: '2' }]);
  // Un cambio de NUCO sin `linea` (Editar el NUCO del equipo) es un cambio normal: se queda
  const editar = [{ campo: 'NUCO', antes: '0001', despues: '0005' }];
  assert.deepEqual(N.paraVista('EDICION', 'EQU-1', '', editar, ['EQU-1'], nucoDe), editar);
});

// ---------------- La escritura: aplicarVinculo_ con las hojas simuladas ----------------

/**
 * LineasAcciones con lo que usa aplicarVinculo_ simulado. `registros`: { ID: fila de LINEAS TELEFONICAS }. Regresa
 * { A, movimientos } (lo que llegó a registrarMovimiento).
 */
function cargarAcciones(registros) {
  const movimientos = [];
  const LineasRepo = {
    TIPOS_CON_EQUIPO: { 'EQUIPO + SIM': 'CELULAR', 'EQUIPO': 'CELULAR' },
    leerRegistroObligatorio: (id) => { if (!registros[id]) throw new Error('No existe ' + id); return registros[id]; },
    guardarCambiosRegistro: (f, cambios) => ({ campos: [{ campo: 'NUMERO TELEFONO', antes: '', despues: cambios['NUMERO TELEFONO'] }], refs: [] }),
    registrarMovimiento: (accion, datos, usuario, ahora, extra) => { movimientos.push({ accion, extra }); return 'MVT-1'; },
  };
  const LineasEscritura = {
    // Como la real: la línea del registro queda suelta con su propio ID
    separarLinea: (f) => ({ idLinea: f['ID LINEA'], campos: [{ campo: 'NUMERO TELEFONO', antes: f['NUMERO TELEFONO'], despues: '' }], refs: [f['ID EQUIPO'], f['ID LINEA']] }),
  };
  const LineasResguardos = { porRecibirEnPanel: () => false, exigirSinCancelacion: () => {}, cancelacionDe: () => null };
  const LineasUtil = { col: (f, c) => f[c], nucoVisible: (v) => String(v || '').padStart(4, '0') };
  const N = cargarModulo();
  const A = new Function('LineasRepo', 'LineasEscritura', 'LineasResguardos', 'LineasUtil', 'LineasNucoVinculo', 'LineasDatos', 'LineasCaptura',
    read('src/services/lineas/LineasAcciones.gs') + '; return LineasAcciones;')(LineasRepo, LineasEscritura, LineasResguardos, LineasUtil, N, {}, {});
  return { A, N, movimientos };
}

const equipo = (id, nuco, linea, numero) => ({ ID: id, TIPO: 'EQUIPO + SIM', NUCO: nuco, 'ESTATUS EQUIPO': 'USO', 'ID EQUIPO': id,
  'ID LINEA': linea || '', 'NUMERO TELEFONO': numero || '', 'ESTATUS LINEA': numero ? 'USO' : '' });
const suelta = (id, numero) => ({ ID: id, TIPO: 'LINEA', 'ID EQUIPO': '', 'ID LINEA': id, 'NUMERO TELEFONO': numero, 'ESTATUS LINEA': 'DISPONIBLE' });
const nucosDe = (m) => m.extra.detalle.cambios.filter((c) => c.campo === 'NUCO');

test('Desvincular escribe de qué NUCO salió la línea', () => {
  const { A, movimientos } = cargarAcciones({ 'EQU-1': equipo('EQU-1', '123', 'LIN-1', '4421139052') });
  A.aplicarVinculo('EQU-1', '', '', 'se desvincula', '', {}, new Date());
  assert.equal(movimientos[0].accion, 'RETIRAR_LINEA');
  assert.deepEqual(nucosDe(movimientos[0]), [{ campo: 'NUCO', antes: '0123', despues: '', linea: 'LIN-1' }]);
});

test('Vincular escribe a qué NUCO llegó la línea suelta', () => {
  const { A, movimientos } = cargarAcciones({ 'EQU-1': equipo('EQU-1', '123'), 'LIN-2': suelta('LIN-2', '4420000002') });
  A.aplicarVinculo('EQU-1', 'LIN-2', '', 'se vincula', '', {}, new Date());
  assert.equal(movimientos[0].accion, 'ASIGNAR_LINEA');
  assert.deepEqual(nucosDe(movimientos[0]), [{ campo: 'NUCO', antes: '', despues: '0123', linea: 'LIN-2' }]);
});

test('Cambiar línea: la vieja sale del NUCO y la nueva llega', () => {
  const { A, movimientos } = cargarAcciones({ 'EQU-1': equipo('EQU-1', '123', 'LIN-1', '4421139052'), 'LIN-2': suelta('LIN-2', '4420000002') });
  A.aplicarVinculo('EQU-1', 'LIN-2', '', 'cambio', '', {}, new Date());
  assert.equal(movimientos[0].accion, 'CAMBIO_LINEA');
  assert.deepEqual(nucosDe(movimientos[0]), [
    { campo: 'NUCO', antes: '0123', despues: '', linea: 'LIN-1' },
    { campo: 'NUCO', antes: '', despues: '0123', linea: 'LIN-2' }]);
});

test('Cambiar de equipo: la línea pasa de un NUCO a otro y la que tenía el que la recibe queda suelta', () => {
  const { A, N, movimientos } = cargarAcciones({ 'EQU-B': equipo('EQU-B', '2', 'LIN-Y', '4420000009'), 'EQU-A': equipo('EQU-A', '1', 'LIN-X', '4420000001') });
  A.aplicarVinculo('EQU-B', 'EQU-A', '', 'cambio de equipo', '', {}, new Date());
  const m = movimientos[0];
  assert.equal(m.accion, 'CAMBIO_EQUIPO');
  assert.deepEqual(nucosDe(m), [
    { campo: 'NUCO', antes: '0002', despues: '', linea: 'LIN-Y' },
    { campo: 'NUCO', antes: '0001', despues: '0002', linea: 'LIN-X' }]);
  // Y así se ve en cada ficha
  const ver = (ids) => N.paraVista(m.accion, '', '', m.extra.detalle.cambios, ids, () => '').filter((c) => c.campo === 'NUCO');
  assert.deepEqual(ver(['LIN-X']), [{ campo: 'NUCO', antes: '0001', despues: '0002' }]);
  assert.deepEqual(ver(['LIN-Y']), [{ campo: 'NUCO', antes: '0002', despues: '' }]);
  assert.deepEqual(ver(['EQU-B']), []);
});

test('el movimiento guarda la línea de cada cambio y el historial lo lee con paraVista', () => {
  const repo = read('src/services/lineas/LineasRepo.gs');
  const reg = repo.slice(repo.indexOf('function registrarEnMovimientos_('), repo.indexOf('const PREFIJO_MOVIMIENTOS'));
  assert.match(reg, /c\.linea \? \{ linea: String\(c\.linea\) \} : \{\}/);
  const hist = repo.slice(repo.indexOf('function historialDeRegistro('), repo.indexOf('de(TAB.APP_MOV).forEach'));
  assert.match(hist, /cambios: LineasNucoVinculo\.paraVista\(accion, f\['ID EQUIPO'\], f\['ID LINEA'\], json\(f\['CAMBIOS'\], \[\]\), ids, nucoDe\)/);
  // El índice se lee solo si un renglón viejo lo necesita
  assert.match(hist, /let nucosIndice = null;[\s\S]*if \(!nucosIndice\) \{/);
});
