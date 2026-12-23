/**
 * Vincular sin responsiva nueva (usuario, 23-dic: NUCO 0583, 1594 y 1696). Si la línea suelta en USO ya es de quien tiene
 * el equipo (o el equipo no tiene a nadie), se vincula con la responsiva más reciente: solo cambia cómo está guardado.
 * Corre LineasAcciones.vincular de verdad, con el repositorio de mentira.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

const EQUIPO = (responsable) => ({ ID: 'EQU-5', TIPO: 'EQUIPO', NUCO: '1696', 'ESTATUS EQUIPO': 'USO', RESPONSABLE: responsable });
const LINEA = (extra) => Object.assign({ ID: 'LIN-C', TIPO: 'LINEA', 'NUMERO TELEFONO': '5610501521', 'NUMERO SIM': '8952', 'ESTATUS LINEA': 'USO',
  RESPONSABLE: 'SAMUEL LÓPEZ ITURBIDE', 'NO EMPLEADO': 'VALLE02584', PUESTO: 'ESPECIALISTA', DEPARTAMENTO: 'COMERCIALIZACION', SEDE: 'EDO. MEXICO',
  'ID PERSONA': 'PER-1' }, extra || {});

function entorno(registros) {
  const hecho = { guardados: [], movimientos: [], responsivas: 0 };
  const ctx = vm.createContext({
    console,
    LineasCaptura: { guardarResponsiva: () => { hecho.responsivas++; return { id: 'RESP-1' }; } },
    LineasRepo: {
      TIPOS_CON_EQUIPO: { EQUIPO: true, 'EQUIPO + SIM': true },
      leerRegistroObligatorio: (id) => {
        if (!registros[id]) throw new Error('No existe ' + id);
        return registros[id];
      },
      guardarCambiosRegistro: (f, cambios) => { hecho.guardados.push({ id: f.ID, cambios }); return { campos: [], refs: [] }; },
      registrarMovimiento: (accion, nota, usuario, ahora, extra) => { hecho.movimientos.push({ accion, nota, extra }); },
      refrescarIndice: (ids) => ids,
    },
    LineasUtil: {
      col: (f, c) => (f && f[c] !== undefined ? f[c] : ''),
      nucoVisible: (n) => n,
    },
    LineasDatos: { conCandado: (fn) => fn() },
    LineasResguardos: { porRecibirEnPanel: () => false, exigirSinCancelacion: () => {}, cancelacionDe: () => null, mandarCancelacion: () => {} },
    LineasNucoVinculo: { cambio: (linea, antes, despues) => ({ campo: 'NUCO', linea, antes, despues }) },
    LineasEscritura: { separarLinea: () => { throw new Error('no se separa nada'); } },
  });
  vm.runInContext(read('src/services/lineas/LineasAcciones.gs') + '\nthis.A = LineasAcciones;', ctx);
  return { A: ctx.A, hecho };
}

const datos = (extra) => Object.assign({ equipoId: 'EQU-5', lineaId: 'LIN-C', sinResponsiva: true, comentario: 'YA ERA SUYA' }, extra || {});

test('equipo sin nadie (NUCO 1696): sin responsiva nueva, la línea y la persona de la línea pasan al equipo', () => {
  const { A, hecho } = entorno({ 'EQU-5': EQUIPO(''), 'LIN-C': LINEA() });
  A.vincular(datos(), { nombre: 'PRUEBA' }, false);
  assert.equal(hecho.responsivas, 0);
  assert.equal(hecho.guardados.length, 1);
  const c = hecho.guardados[0].cambios;
  assert.equal(c['NUMERO TELEFONO'], '5610501521');
  assert.equal(c['RESPONSABLE'], 'SAMUEL LÓPEZ ITURBIDE');
  assert.equal(c['NO EMPLEADO'], 'VALLE02584');
  assert.equal(c['ID PERSONA'], 'PER-1');
  assert.equal(c['SEDE'], 'EDO. MEXICO');
  assert.equal(hecho.movimientos[0].accion, 'ASIGNAR_LINEA');
  assert.equal(hecho.movimientos[0].extra.detalle.sinResponsiva, true);
  assert.equal(hecho.movimientos[0].nota.motivo, 'YA ERA SUYA');
});

test('equipo de la misma persona (sin acentos): sin responsiva nueva, solo el número; la persona del equipo no se toca', () => {
  const { A, hecho } = entorno({ 'EQU-5': EQUIPO('SAMUEL LOPEZ ITURBIDE'), 'LIN-C': LINEA() });
  A.vincular(datos(), { nombre: 'PRUEBA' }, false);
  assert.equal(hecho.responsivas, 0);
  assert.deepEqual(Object.keys(hecho.guardados[0].cambios).sort(), ['NUMERO SIM', 'NUMERO TELEFONO']);
});

test('sin responsiva nueva no pasa si la línea es de otra persona, está DISPONIBLE o es de otro equipo', () => {
  const casos = [
    [EQUIPO('LUIS PEREZ'), LINEA()],
    [EQUIPO(''), LINEA({ 'ESTATUS LINEA': 'DISPONIBLE', RESPONSABLE: '' })],
    [EQUIPO(''), LINEA({ RESPONSABLE: '' })],
    [EQUIPO(''), LINEA({ TIPO: 'EQUIPO + SIM' })],
  ];
  casos.forEach(([e, l]) => {
    const { A, hecho } = entorno({ 'EQU-5': e, 'LIN-C': l });
    assert.throws(() => A.vincular(datos(), { nombre: 'PRUEBA' }, false), /Sin responsiva nueva solo se vincula/);
    assert.equal(hecho.guardados.length, 0, 'no escribe nada');
  });
});

test('sin pedirlo, la responsiva sigue siendo obligatoria con el equipo en USO', () => {
  const { A } = entorno({ 'EQU-5': EQUIPO(''), 'LIN-C': LINEA() });
  assert.throws(() => A.vincular(datos({ sinResponsiva: false }), { nombre: 'PRUEBA' }, false), /Falta la responsiva/);
});

test('la pantalla ofrece la responsiva más reciente con la misma regla', () => {
  const html = read('src/html/js/lineas-telefonicas-acciones.html');
  assert.match(html, /campo\('_RESPONSIVA', 'Responsiva', 'lista', \{ opciones: \[RESPONSIVA_NUEVA, RESPONSIVA_RECIENTE\],\s+valor: suyas\.length \? RESPONSIVA_RECIENTE : RESPONSIVA_NUEVA \}\)/);
  // Si la persona del equipo ya tiene su línea suelta en USO, solo se ofrece esa (y sola, ya elegida)
  assert.match(html, /const suyas = conDueno && !elegido\.linea \? vinculables\.filter\(\(l\) => lineaYaEsDelEquipo\(l, equipoActual\)\) : \[\];/);
  assert.match(html, /const lineasLibres = suyas\.length \? suyas : vinculables;/);
  assert.match(html, /valor: elegido\.linea \|\| \(suyas\.length === 1 \? String\(suyas\[0\]\.numero\) : ''\)/);
  assert.match(html, /if \(!lineaYaEsDelEquipo\(linea, equipo\)\) \{/);
  assert.match(html, /datos\.sinResponsiva = true;\s+conResponsiva = false;/);
});
