const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

// LineasUnirNumero.gs (8-dic): el número anterior que el cuadre dejó suelto como CANCELADA se junta con la línea actual:
// sus facturas pasan a ella, queda su CAMBIO_NUMERO y el registro suelto se borra. Hojas en memoria.
const fuente = fs.readFileSync(path.join(__dirname, '../src/services/lineas/LineasUnirNumero.gs'), 'utf8');

function cargar(extra) {
  const hojas = Object.assign({
    LINEAS: [
      { 'ID': 'LIN-V', 'NUMERO TELEFONO': '4420000001', 'ESTATUS LINEA': 'CANCELADA' },
      { 'ID': 'LIN-N', 'NUMERO TELEFONO': '4420000002', 'ESTATUS LINEA': 'EN PROCESO DE CANCELACION' },
    ],
    FACTURAS: [
      { 'ID LINEA': 'LIN-V', 'NUMERO EN FACTURA': '4420000001', 'PERIODO': '28/05/2026 - 27/06/2026', 'PLAN': 'TPLUS 1.5', 'TOTAL CON IVA': '269.01', 'CUENTA PADRE': '637', 'CONCEPTOS': 'Cargo de equipo 25 de 28 $83.67' },
      { 'ID LINEA': 'LIN-N', 'NUMERO EN FACTURA': '4420000001', 'PERIODO': '28/06/2026 - 27/07/2026', 'PLAN': 'TPLUS 1.5', 'TOTAL CON IVA': '269.00', 'CUENTA PADRE': '637', 'CONCEPTOS': 'Cargo de equipo 26 de 28 $83.67' },
      { 'ID LINEA': 'LIN-N', 'NUMERO EN FACTURA': '4420000002', 'PERIODO': '28/07/2026 - 27/08/2026', 'PLAN': 'TPLUS 1.5', 'TOTAL CON IVA': '269.00', 'CUENTA PADRE': '637', 'CONCEPTOS': 'Cargo de equipo 27 de 28 $83.67' },
    ],
    MOVIMIENTOS: [{ 'ID': 'MVT-1', 'ACCION': 'ALTA', 'ORIGEN': 'CUADRE', 'ID LINEA': 'LIN-V' }],
    ASIGNACIONES: [], ADENDUMS: [], APP_RESGUARDOS: [],
  }, extra || {});
  const hechos = { movimientos: [], borradas: [], indice: [] };
  const conFila = (n, f, i) => Object.assign({ _fila: i + 2 }, f);
  const LineasDatos = {
    ZONA_APP: 'America/Mexico_City',
    existeTabla: (n) => !!hojas[n],
    leerTabla: (n) => hojas[n].map((f, i) => conFila(n, f, i)),
    buscarFilas: (n, c, v, parcial) => hojas[n].map((f, i) => ((parcial ? String(f[c] || '').indexOf(v) >= 0 : String(f[c]) === v) ? i + 2 : 0)).filter(Boolean),
    leerFilas: (ps) => ps.map((p) => p.filas.map((x) => conFila(p.tabla, hojas[p.tabla][x - 2], x - 2))),
    actualizarFilas: (n, lista) => lista.forEach((x) => Object.assign(hojas[n][x.fila - 2], x.cambios)),
    eliminarFilas: (n, filas) => { filas.slice().sort((a, b) => b - a).forEach((f) => { hechos.borradas.push(hojas[n][f - 2]['ID']); hojas[n].splice(f - 2, 1); }); },
    conCandado: (fn) => fn(),
  };
  const LineasRepo = {
    TAB: { MOV: 'MOVIMIENTOS' }, ACCION_CAMBIO_NUMERO: 'CAMBIO_NUMERO',
    registrarMovimiento: (tipo, datos, usuario, ahora, extra) => hechos.movimientos.push({ tipo, datos, ahora, extra }),
    refrescarIndice: (ids) => hechos.indice.push(ids),
  };
  const props = {};
  const PropertiesService = { getScriptProperties: () => ({ getProperty: (k) => props[k] || null, deleteProperty: (k) => { delete props[k]; } }) };
  const ctx = {
    LineasDatos, LineasRepo, PropertiesService, LineasUtil: { fecha: (v) => (v instanceof Date ? v : null) }, LineasResguardos: { TAB: 'APP_RESGUARDOS' }, LineasLectura: { olvidar: () => {}, filas: () => hojas.REGISTROS || hojas.LINEAS.map((l) => ({ 'ID': l['ID'], 'ID LINEA': l['ID'] })) },
    Session: { getActiveUser: () => ({ getEmail: () => 'admin@x' }) }, Config: { ENTORNO: 'PROD' }, soloEditor_: () => {},
    Logger: { log: () => {} }, Utilities: { formatDate: (d) => d.toISOString().slice(0, 10) },
  };
  const f = new Function(...Object.keys(ctx), fuente + '; return { lineasUnirNumeroRevisar, lineasUnirNumeroAplicar };')(...Object.values(ctx));
  return Object.assign(f, { hojas, hechos, props });
}

test('revisar no escribe y muestra la evidencia de los cobros', () => {
  const t = cargar();
  const r = t.lineasUnirNumeroRevisar('4420000001', '4420000002');
  // La de junio ya estaba en la línea actual (la carga del proveedor): pasa solo la de mayo, y la fecha sale del número
  assert.match(r, /REVISIÓN.*1 facturas pasarían/);
  assert.equal(t.hojas.LINEAS.length, 2);
  assert.equal(t.hechos.movimientos.length, 0);
});

test('aplicar junta: facturas, CAMBIO_NUMERO con la fecha del primer cobro del actual y sin el registro suelto', () => {
  const t = cargar();
  assert.throws(() => t.lineasUnirNumeroAplicar(undefined, '4420000001', '4420000002'), /SI, EN PROD/);
  const r = t.lineasUnirNumeroAplicar('SI, EN PROD', '4420000001', '4420000002');
  assert.match(r, /APLICADO/);
  assert.ok(t.hojas.FACTURAS.every((f) => f['ID LINEA'] === 'LIN-N'));
  assert.deepEqual(t.hechos.borradas, ['LIN-V']);
  const m = t.hechos.movimientos[0];
  assert.equal(m.tipo, 'CAMBIO_NUMERO');
  assert.deepEqual(m.extra.refs, ['LIN-N']);
  assert.deepEqual(m.extra.detalle.cambios, [{ campo: 'NUMERO TELEFONO', antes: '4420000001', despues: '4420000002' }]);
  assert.equal(m.ahora.getMonth(), 6);
  assert.equal(m.ahora.getDate(), 28);
  assert.match(m.datos.motivo, /26 de 28/);
  assert.deepEqual(t.hechos.indice[0], ['LIN-V', 'LIN-N']);
  // Otra vez: ya no hay número anterior
  assert.throws(() => t.lineasUnirNumeroRevisar('4420000001', '4420000002'), /no hay línea con ese número/);
});

test('no junta lo que no dio de alta el cuadre, ni lo que tiene algo colgado, ni cobros con hueco', () => {
  const sinCuadre = cargar({ MOVIMIENTOS: [{ 'ACCION': 'ALTA', 'ORIGEN': 'A MANO', 'ID LINEA': 'LIN-V' }] });
  assert.throws(() => sinCuadre.lineasUnirNumeroRevisar('4420000001', '4420000002'), /alta del cuadre/);
  const conAsig = cargar({ ASIGNACIONES: [{ 'ID LINEA': 'LIN-V' }] });
  assert.throws(() => conAsig.lineasUnirNumeroRevisar('4420000001', '4420000002'), /ASIGNACIONES/);
  const hueco = cargar();
  hueco.hojas.FACTURAS[2]['PERIODO'] = '28/10/2026 - 27/11/2026';
  assert.match(hueco.lineasUnirNumeroRevisar('4420000001', '4420000002'), /no son seguidos/);
  assert.throws(() => hueco.lineasUnirNumeroAplicar('SI, EN PROD', '4420000001', '4420000002'), /no son seguidos/);
  assert.equal(hueco.hojas.LINEAS.length, 2);
});

/** El anterior quedó en USO y el actual todavía no tiene cobros, pero su cambio ya está en el historial con esa `accion`. */
function yaRegistrado(accion) {
  return cargar({
    LINEAS: [{ 'ID': 'LIN-V', 'NUMERO TELEFONO': '4420000001', 'ESTATUS LINEA': 'USO' }, { 'ID': 'LIN-N', 'NUMERO TELEFONO': '4420000002', 'ESTATUS LINEA': 'USO' }],
    FACTURAS: [
      { 'ID LINEA': 'LIN-V', 'NUMERO EN FACTURA': '4420000001', 'PERIODO': '28/04/2026 - 27/05/2026' },
      { 'ID LINEA': 'LIN-N', 'NUMERO EN FACTURA': '4420000001', 'PERIODO': '28/08/2026 - 27/09/2026' },
    ],
    MOVIMIENTOS: [
      { 'ACCION': 'ALTA', 'ORIGEN': 'CUADRE', 'ID LINEA': 'LIN-V' },
      { 'ACCION': accion, 'ORIGEN': 'A MANO', 'ID LINEA': 'LIN-N', 'FECHA': new Date(2026, 9, 7), 'TICKET': '55',
        'CAMBIOS': '[{"campo":"NUMERO TELEFONO","antes":"4420000001","despues":"4420000002"}]' },
    ],
  });
}

test('cambio ya en el historial como edición: acepta USO y deja su CAMBIO_NUMERO con esa fecha y el comentario', () => {
  const t = yaRegistrado('EDICION');
  assert.match(t.lineasUnirNumeroRevisar('4420000001', '4420000002', 'CORREO X'), /REVISIÓN.*suelto USO.*EDICION.*CORREO X/);
  assert.equal(t.hechos.movimientos.length, 0);
  t.lineasUnirNumeroAplicar('SI, EN PROD', '4420000001', '4420000002', 'CORREO X');
  assert.ok(t.hojas.FACTURAS.every((f) => f['ID LINEA'] === 'LIN-N'));
  assert.deepEqual(t.hechos.borradas, ['LIN-V']);
  assert.equal(t.hechos.movimientos.length, 1);
  const m = t.hechos.movimientos[0];
  assert.equal(m.tipo, 'CAMBIO_NUMERO');
  assert.deepEqual(m.datos, { motivo: 'CORREO X', ticket: '55' });
  assert.equal(m.ahora.getDate(), 7);
  // En un equipo, el movimiento va con el ID del registro (el del equipo); sin registro, no se toca nada
  const enEquipo = yaRegistrado('EDICION');
  enEquipo.hojas.REGISTROS = [{ 'ID': 'EQU-1', 'ID LINEA': 'LIN-N' }];
  enEquipo.lineasUnirNumeroAplicar('SI, EN PROD', '4420000001', '4420000002');
  assert.deepEqual(enEquipo.hechos.movimientos[0].extra.refs, ['EQU-1']);
  assert.deepEqual(enEquipo.hechos.indice[0], ['LIN-V', 'EQU-1']);
  const sinRegistro = yaRegistrado('EDICION');
  sinRegistro.hojas.REGISTROS = [];
  assert.throws(() => sinRegistro.lineasUnirNumeroAplicar('SI, EN PROD', '4420000001', '4420000002'), /no se encontró su registro/);
  assert.equal(sinRegistro.hojas.FACTURAS[0]['ID LINEA'], 'LIN-V');
});

test('cambio ya en el historial como CAMBIO_NUMERO: no se repite, solo se agrega el comentario', () => {
  const t = yaRegistrado('CAMBIO_NUMERO');
  t.lineasUnirNumeroAplicar('SI, EN PROD', '4420000001', '4420000002', 'CORREO Y');
  assert.deepEqual(t.hechos.movimientos.map((m) => [m.tipo, m.datos.motivo]), [['NOTA', 'CORREO Y']]);
  const sinNota = yaRegistrado('CAMBIO_NUMERO');
  sinNota.lineasUnirNumeroAplicar('SI, EN PROD', '4420000001', '4420000002');
  assert.equal(sinNota.hechos.movimientos.length, 0);
});

test('en USO sin el cambio en el historial, o con el mismo periodo cobrado en las dos, no se junta', () => {
  const sin = yaRegistrado('EDICION');
  sin.hojas.MOVIMIENTOS.pop();
  assert.throws(() => sin.lineasUnirNumeroRevisar('4420000001', '4420000002'), /no CANCELADA/);
  const doble = yaRegistrado('EDICION');
  doble.hojas.FACTURAS[1]['PERIODO'] = doble.hojas.FACTURAS[0]['PERIODO'];
  assert.throws(() => doble.lineasUnirNumeroAplicar('SI, EN PROD', '4420000001', '4420000002'), /ya tiene cobro/);
  assert.equal(doble.hojas.LINEAS.length, 2);
});
