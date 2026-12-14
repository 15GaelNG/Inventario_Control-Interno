const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

// «Facturas y adendums» de Líneas (7-dic, LineasCargas.gs): lo que se espera de cada cuenta contra lo cargado. Cuentas,
// razones sociales y montos inventados, con la forma de los reales (Telcel corta el 27, AT&T plan el 15 y SIM el 11).
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const C = new Function('LineasDatos', 'Utilities', read('src/services/lineas/LineasCargas.gs') + '\nreturn LineasCargas;')({}, {});

const cuentas = [
  ['1110001', 'TELCEL', 'ALFA SERVICIOS SC', 'XAS050620AB1', '27', 'PLANES'],
  ['1110002', 'TELCEL', 'ALFA SERVICIOS SC', 'XAS050620AB1', '27', 'PLANES'],
  ['2220001', 'TELCEL', 'FRACCIONADORA EJEMPLO SA DE CV', 'FEJ910430AB1', '27', 'PLANES'],
  ['2220002', 'TELCEL', 'FRACCIONADORA EJEMPLO SA DE CV', 'FEJ910430AB1', '27', 'PLANES'],
  ['333000111', 'AT&T', 'FRACCIONADORA EJEMPLO SA DE CV', 'FEJ910430AB1', '15', 'PLANES'],
  ['444000222', 'AT&T', 'FRACCIONADORA EJEMPLO SA DE CV', 'FEJ910430AB1', '11', 'SIM BASICOS'],
];
const serie = (a, m, d) => (Date.UTC(a, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000; // como lo escribe cargar.py
const facturas = [];
const telcel = (cuenta, mes, archivo) => facturas.push([cuenta, `27/${mes}/2026`, 100, archivo || `Estado de cuenta Telcel · ${mes}`, serie(2026, 11, 26) + 0.5]);
['06', '07', '08', '09', '10'].forEach((m) => { telcel('1110001', m); telcel('1110002', m); });
['06', '07', '08', '09'].forEach((m) => { telcel('2220001', m); telcel('2220002', m); });
telcel('2220001', '05', 'Estado de cuenta Telcel · mayo 2026 · AGREGADO POR CUADRE (REPORTE LÍNEAS, 29/10/2026)');
// AT&T plan: hasta noviembre, la de noviembre cargada el 7-dic (con la fecha como Date y dos renglones)
['06', '07', '08', '09', '10'].forEach((m) => facturas.push(['333000111', `15/${m}/2026`, 50, 'Factura AT&T', serie(2026, 11, 26)]));
facturas.push(['333000111', new Date(2026, 10, 15), 40.5, 'Factura AT&T · noviembre 2026', new Date(2026, 11, 7, 8, 35)]);
facturas.push(['333000111', new Date(2026, 10, 15), 9.5, 'Factura AT&T · noviembre 2026', new Date(2026, 11, 7, 8, 35)]);
['06', '07', '08', '09', '10', '11'].forEach((m) => facturas.push(['444000222', `11/${m}/2026`, 20, 'Factura AT&T SIM básicos', serie(2026, 11, 26)]));

const adendums = [
  ['1110001', 'Adendum Telcel ALFA · septiembre 2026', '28/09/2026', '26/11/2026'],
  ['1110002', 'Adendum Telcel ALFA · septiembre 2026', '28/09/2026', '26/11/2026'],
  ['1110001', 'Adendum Telcel ALFA · noviembre 2026', '03/11/2026', '26/11/2026'], // del corte del 27-oct
  ['2220001', 'Adendum Telcel FEJ · septiembre 2026', '29/09/2026', '26/11/2026'],
  ['2220002', 'Adendum Telcel FEJ · octubre 2026', '30/10/2026', '26/11/2026'],
  ['333000111', 'Barrido AT&T · septiembre 2026', '18/09/2026', '26/11/2026'], // del corte del 15-sep
  ['', '', '', ''], // inventario sin confirmar: no cuenta
];

const r = C.armar_({ cuentas, facturas, adendums }, '2026-12-07');
const grupo = (re) => r.grupos.find((g) => re.test(g.razon) && (re.sim ? g.tipo === 'SIM BASICOS' : true));
const celda = (g, clase, mes) => r.filas.find((f) => f.grupo === g.clave && f.clase === clase).celdas.find((c) => c.mes === mes);
const alfa = r.grupos.find((g) => /ALFA/.test(g.razon));
const fej = r.grupos.find((g) => /EJEMPLO/.test(g.razon) && g.compania === 'TELCEL');
const att = r.grupos.find((g) => g.compania === 'AT&T' && g.tipo === 'PLANES');
const sim = r.grupos.find((g) => g.tipo === 'SIM BASICOS');

test('grupos desde CUENTAS: compañía, razón social (corta) y tipo; SIM básicos sin adendum', () => {
  assert.equal(r.grupos.length, 4);
  assert.equal(alfa.razonCorta, 'ALFA');
  assert.equal(fej.razonCorta, 'FEJ'); // de su RFC: la primera palabra no es sigla
  assert.equal(alfa.proveedor, 'Telcel');
  assert.deepEqual(alfa.cuentas, ['1110001', '1110002']);
  assert.equal(sim.sinAdendum, true);
  assert.equal(r.filas.length, 7); // 4 de facturas + 3 adendums
  assert.deepEqual(r.meses.map((m) => m.mes), ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
});

test('facturas: completas, la que falta (pasada la gracia), la próxima y lo de antes de cargar', () => {
  assert.equal(celda(alfa, 'factura', '2026-10').estado, 'cargado');
  assert.equal(celda(alfa, 'factura', '2026-10').estan, 2);
  const octFej = celda(fej, 'factura', '2026-10');
  assert.equal(octFej.estado, 'falta');
  assert.equal(octFej.dias, 41);
  assert.equal(octFej.enCamino, false);
  assert.equal(octFej.inicio, '2026-09-28');
  const nov = celda(alfa, 'factura', '2026-11');
  assert.equal(nov.estado, 'falta'); // 27-nov + 7 días de gracia ya pasaron el 7-dic
  assert.equal(celda(alfa, 'factura', '2026-12').estado, 'proximo');
  // AT&T plan de noviembre: dos renglones, cargada el 7-dic
  const attNov = celda(att, 'factura', '2026-11');
  assert.equal(attNov.estado, 'cargado');
  assert.equal(attNov.renglones, 2);
  assert.equal(attNov.total, 50);
  assert.equal(attNov.carga, '2026-12-07');
  // AT&T diciembre (corte 15-dic) aún no llega; SIM de diciembre (11-dic) tampoco
  assert.equal(celda(att, 'factura', '2026-12').estado, 'proximo');
  assert.equal(celda(sim, 'factura', '2026-12').estado, 'proximo');
});

test('incompleta: algunas cuentas sí y otras no, con cuáles faltan', () => {
  const r2 = C.armar_({ cuentas, facturas: facturas.concat([['2220001', '27/10/2026', 80, 'x', '']]), adendums }, '2026-12-07');
  const fej2 = r2.grupos.find((g) => /EJEMPLO/.test(g.razon) && g.compania === 'TELCEL');
  const c = r2.filas.find((f) => f.grupo === fej2.clave && f.clase === 'factura').celdas.find((x) => x.mes === '2026-10');
  assert.equal(c.estado, 'incompleto');
  assert.equal(c.estan, 1);
  const p = r2.pendientes.find((x) => x.grupo === fej2.clave && x.mes === '2026-10');
  assert.deepEqual(p.faltan, ['2220002']);
});

test('en camino: dentro de los días de gracia todavía no es «falta»', () => {
  const r3 = C.armar_({ cuentas, facturas, adendums }, '2026-11-30'); // 3 días después del corte de Telcel
  const p = r3.pendientes.find((x) => x.grupo === alfa.clave && x.clase === 'factura' && x.mes === '2026-11');
  assert.equal(p.enCamino, true);
  assert.equal(p.dias, 3);
  // Lo en camino va al final de la lista
  assert.equal(r3.pendientes[r3.pendientes.length - 1].enCamino, true);
});

test('adendums: cada uno al corte que le toca; el de AT&T plan falta en octubre y noviembre', () => {
  assert.equal(celda(alfa, 'adendum', '2026-09').estado, 'cargado');
  assert.equal(celda(alfa, 'adendum', '2026-10').estado, 'cargado'); // el del 3-nov es del corte del 27-oct
  assert.equal(celda(alfa, 'adendum', '2026-10').archivo, 'Adendum Telcel ALFA · noviembre 2026');
  assert.equal(celda(alfa, 'adendum', '2026-11').estado, 'falta');
  assert.equal(celda(fej, 'adendum', '2026-10').estado, 'cargado');
  assert.equal(celda(att, 'adendum', '2026-09').estado, 'cargado'); // barrido del 18-sep → corte 15-sep
  assert.equal(celda(att, 'adendum', '2026-10').estado, 'falta');
  assert.equal(celda(att, 'adendum', '2026-11').estado, 'falta');
  assert.equal(celda(alfa, 'adendum', '2026-08').estado, 'na'); // antes de septiembre no se esperaban
  assert.ok(!r.filas.some((f) => f.grupo === sim.clave && f.clase === 'adendum'));
});

test('del cuadre: lo reconstruido del reporte queda marcado; resumen y última carga', () => {
  const r4 = C.armar_({ cuentas, facturas, adendums }, '2026-06-20');
  // En junio la columna de mayo se ve: no se esperaba (antes de DESDE) aunque traiga lo del cuadre
  assert.equal(r4.filas.find((f) => f.grupo === fej.clave && f.clase === 'factura').celdas.find((c) => c.mes === '2026-05').estado, 'na');
  const fac = C.armar_({ cuentas: cuentas.slice(2, 4), facturas: [['2220001', '27/06/2026', 1, 'Estado · AGREGADO POR CUADRE (x)', ''], ['2220002', '27/06/2026', 1, 'Estado · AGREGADO POR CUADRE (x)', '']], adendums: [] }, '2026-07-01');
  assert.equal(fac.filas[0].celdas.find((c) => c.mes === '2026-06').cuadre, true);
  assert.equal(r.resumen.ultimaCarga.carga, '2026-12-07');
  assert.equal(r.resumen.ultimaCarga.clave, att.clave);
  assert.ok(r.resumen.faltan >= 5);
  assert.equal(r.resumen.documentos, 7);
});

test('sin la sección de facturación no van los totales', () => {
  const s = C.sinMontos(r);
  assert.equal(s.sinMontos, true);
  assert.ok(s.filas.every((f) => f.celdas.every((c) => c.total === undefined && (c.cuentas || []).every((d) => d.total === undefined))));
  assert.equal(celda(att, 'factura', '2026-11').total, 50); // el original (la caché) no se toca
});

test('la pantalla y el permiso: módulo propio, en el menú de Líneas, sin alcance', () => {
  assert.match(read('src/config/Modulos.gs'), /\{ id: 'facturas-lineas', etiqueta: 'Facturas y adendums' \}/);
  assert.match(read('src/html/js/app.html'), /vista: 'facturas-lineas'[^\n]*requiere: 'facturas-lineas'[^\n]*plantilla: 'tpl-lineas-facturas'[^\n]*Lineas\.initFacturas\(\)/);
  assert.match(read('src/services/TelefoniaService.gs'), /function facturasEstado\(token, forzar\) \{\s+const sesion = sinAlcance_\(Permisos\.puedeLeer\(token, 'facturas-lineas'\)\);/);
});
