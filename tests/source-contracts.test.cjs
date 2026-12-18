const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const LINEAS = require('./lineas-fuente');
const APP = require('./app-fuente');
const API = require('./api-fuente');   // ClientApi.gs + src/api/*.gs (fase 6.3)

const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');
/** La prueba tests/<nombre>.test.js corre con npm test: existe y npm test la encuentra sola (tools/pruebas/correr.js). */
const corre = (nombre) => {
  assert.ok(fs.existsSync(path.join(root, 'tests', nombre + '.test.js')), 'falta tests/' + nombre + '.test.js');
  assert.match(JSON.parse(read('package.json')).scripts['test:comportamiento'], /node tools\/pruebas\/correr\.js/);
};

/** La regla de "¿Qué pasó?" (LineasAcciones.gs) con los dobles de prueba de cada test. */
function cargarAcciones(Repo, Datos, LineasUtil, Resguardos) {
  return new Function('LineasRepo', 'LineasDatos', 'LineasUtil', 'LineasResguardos', read('src/services/lineas/LineasAcciones.gs') + '; return LineasAcciones;')(
    // Los estatus de la reunión (LineasRepo.CATALOGO), aunque el doble del test traiga otros
    Object.assign({}, Repo || {}, { CATALOGO: { estatusEquipo: ['USO', 'RESGUARDO', 'PARA VENTA', 'PARA DESECHO', 'VENDIDO', 'DONADO', 'DESECHADO', 'EXTRAVIO-ROBO'],
      estatusLinea: ['USO', 'DISPONIBLE', 'EN PROCESO DE CANCELACION', 'CANCELADA'] } }),
    Datos || {}, LineasUtil || {}, Resguardos || { enPanel: () => false });
}

function filesBelow(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? filesBelow(full) : [full];
  });
}

test('todos los bloques JavaScript y Apps Script tienen sintaxis válida', () => {
  const files = filesBelow(path.join(root, 'src')).filter((file) => /\.(gs|html)$/.test(file));
  let scripts = 0;
  files.forEach((file) => {
    const source = fs.readFileSync(file, 'utf8');
    if (file.endsWith('.gs')) {
      assert.doesNotThrow(() => new Function(source), path.relative(root, file));
      scripts++;
      return;
    }
    for (const match of source.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)) {
      assert.doesNotThrow(() => new Function(match[1]), path.relative(root, file));
      scripts++;
    }
  });
  assert.ok(scripts >= 20, `se esperaban al menos 20 scripts y se validaron ${scripts}`);
});

test('la versión de Lucide contiene card-sim', () => {
  const index = read('src/html/Index.html');
  const version = /lucide@(\d+)\.(\d+)\.(\d+)/.exec(index);
  assert.ok(version, 'Lucide debe estar fijado a una versión explícita');
  const [, major, minor] = version.map(Number);
  assert.ok(major > 0 || minor >= 513, `card-sim requiere Lucide >= 0.513.0; actual ${version[0]}`);
});

test('el login acepta hash y conserva compatibilidad con la hoja histórica', () => {
  // Desde el 23-oct la contraseña la revisa Credenciales.gs (huella v2; acepta texto plano y v1 y los pasa a v2 al
  // entrar). El comportamiento lo prueba tests/credenciales.test.cjs.
  const auth = read('src/Auth.gs');
  assert.match(auth, /Credenciales\.verificar\(found, password\)/);
  assert.match(auth, /if \(revisada\.migrar\)/);
  const cred = read('src/services/Credenciales.gs');
  assert.match(cred, /PLANA: 'CONTRASEÑA'/);
  assert.match(cred, /fila\[COL\.SAL\]/, 'v1: SALT + PASSWORD_HASH');
});

test('Telefonía muestra sus módulos en orden y Gestión de Activos queda fuera del grupo', () => {
  const app = APP;
  // Solo el bloque del grupo Líneas (con master hay más grupos después)
  const inicioLineas = app.indexOf("id: 'lineas'");
  const lineas = app.slice(inicioLineas, app.indexOf('\n    },', inicioLineas));
  // Un solo inventario de accesorios: el de Líneas (el general de jorge se retiró el 1-oct)
  assert.equal((lineas.match(/Inventario de accesorios/g) || []).length, 1);
  assert.doesNotMatch(app, /vista: 'accesorios'/);
  // Panorama primero (29-sep). Fuera del menú (líneas comentadas) pero sus vistas se siguen montando: Reactivación
  // (29-sep) y Reasignaciones, Solicitud, Control de Cambios y Bitácora de Desechos (reunión con Líneas, 30-sep)
  // Correcciones de Líneas: módulo temporal (30-sep), después de Resguardos; se quita cuando Líneas termine
  // sistemas-lineas: accesos a sistemas externos (jorge, 2-oct), al final del grupo
  // facturas-lineas (7-dic): qué facturas y adendums faltan, junto a Firmas pendientes (otra bandeja de seguimiento)
  const orden = ['panorama-lineas', 'lineas-telefonicas', 'resguardos-lineas', 'firmas-lineas', 'facturas-lineas', 'correcciones-lineas', 'accesorios-lineas', 'sistemas-lineas'];
  const ocultos = ['cambios-lineas'];
  const retirados = ['reactivacion-lineas', 'reasignaciones-lineas', 'solicitud-lineas', 'bitacora-desechos'];
  const sinComentarios = lineas.split(/\r?\n/).filter((l) => !/^\s*\/\//.test(l)).join('\n');
  assert.deepEqual([...sinComentarios.matchAll(/vista: '([^']+)'/g)].map((m) => m[1]), orden);
  ocultos.forEach((v) => assert.match(lineas, new RegExp(`// \{ vista: '${v}'`), `${v} debe seguir comentado`));
  assert.doesNotMatch(read('src/html/views/dashboard.html'), /data-view="cambios-lineas"/);
  // Retirados con sus pestañas (30-sep): ni ruta, ni módulo, ni menú
  retirados.forEach((v) => {
    assert.doesNotMatch(app, new RegExp(`'${v}'`), v);
    assert.doesNotMatch(read('src/config/Modulos.gs'), new RegExp(`id: '${v}'`), v);
  });
  // Acceso directo debajo del desplegable de Líneas
  assert.match(app, /\{ id: 'gestion-activos', vista: 'gestion-activos', icono: 'contact', etiqueta: 'Gestión de activos', requiere: 'gestion-activos'[^}]*\}/);
  assert.match(app, /grupo\.vista \? `/);
  orden.concat('gestion-activos', ocultos)
    .forEach((route) => assert.match(app, new RegExp(`vista: '${route}'[^\\n]*plantilla: 'tpl-`), `falta montar ${route}`));
  // Retirados: Post Venta (ya no existe) y Detalles (ahora es la vista de tarjetas de Líneas Telefónicas)
  ['lineas-post-venta', 'detalles-lineas-telefonicas'].forEach((retirado) => {
    assert.doesNotMatch(app, new RegExp(retirado));
    assert.doesNotMatch(read('src/config/Modulos.gs'), new RegExp(`id: '${retirado}'`));
  });
  assert.ok(!fs.existsSync(path.join(root, 'src/html/views/lineas/lineas-detalles.html')));
  assert.doesNotMatch(read('src/html/Index.html'), /lineas-detalles/);
});

test('Reactivación, Solicitud, Reasignaciones y Desechos se retiraron con sus pestañas (30-sep)', () => {
  const repo = read('src/services/lineas/LineasRepo.gs');
  assert.doesNotMatch(repo, /POST_VENTA|POST VENTA/);
  assert.doesNotMatch(repo, /VISTAS_OPERATIVAS|function vistaOperativa/);
  assert.ok(!fs.existsSync(path.join(root, 'src/services/lineas/LineasOperativas.gs')));
  assert.ok(!fs.existsSync(path.join(root, 'src/html/views/lineas/lineas-operativa.html')));
  assert.doesNotMatch(API + read('src/services/TelefoniaService.gs'), /VistaOperativa|FormularioOperativa|LineasOperativas/);
  assert.doesNotMatch(LINEAS, /POST_VENTA|initPostVenta|initOperativa|abrirAltaAppSheet|initReactivacion|initDesechos/);
  // Ya no se escribe HISTORIAL_REASIGNACIONES; lo migrado se lee de APP_MOVIMIENTOS (TIPO HISTORICO)
  assert.doesNotMatch(repo, /LineasDatos\.agregarFilas\(TAB\.REASIG/);
  assert.match(repo, /const HOJAS_MIGRADAS = \[TAB\.REASIG, TAB\.DESECHO, TAB\.REACTIVACION\];/);
  // Exportar: sin los módulos retirados
  assert.doesNotMatch(read('src/services/lineas/LineasExportar.gs'), /REASIGNACIONES: \[|DESECHOS: \[|REACTIVACION: \[|SOLICITUD: \[/);
  // Las herramientas de editor de la migración ya corridas se quitaron (21-oct): retiro de pestañas y pruebas del 4-oct
  const admin = read('src/services/lineas/LineasAdmin.gs');
  assert.doesNotMatch(admin, /retirarHojasLineas_|HOJAS_RETIRADAS_|pruebas4oct_|lineasPintarPestanas/);
  assert.doesNotMatch(admin.slice(admin.indexOf('function pestanasLineas_'), admin.indexOf('function diferenciasHojaLineas_')), /return \[[^\]]*(REASIG|DESECHO|REACTIVACION|SOLICITUD)/);
});

test('Líneas Telefónicas ofrece la vista de tarjetas con los mismos filtros de la tabla', () => {
  const lineas = LINEAS;
  const vista = read('src/html/views/lineas/lineas-telefonicas.html');
  const tabla = read('src/html/js/componentes/datatable.html');
  assert.match(vista, /id="ln-modo-vista"/);
  assert.match(vista, /data-modo="tabla"/);
  assert.match(vista, /data-modo="tarjetas"/);
  assert.match(vista, /id="ln-tarjetas-equipos"/);
  assert.match(vista, /id="ln-tarjetas-lineas"/);
  assert.match(tabla, /getFiltradas: \(\) =>/);
  assert.match(lineas, /tablas\[modulo\]\.getFiltradas\(\)/);
  assert.match(lineas, /new MutationObserver/);
  assert.match(lineas, /localStorage\.setItem\('lineas\.modoVista'/);
  // Con "Tarjetas" recordado la carga inicial ya usa estas constantes: deben declararse antes (zona muerta de const).
  // tablaHistorial vive en su parte (fase 6.2b): se declara al montarla, antes de la carga inicial (Detalles ya no existe, 22-oct)
  const tel = read('src/html/js/lineas-telefonicas.html');
  const inicio = tel.indexOf('// ---- Carga inicial ----');
  ['const PASO_TARJETAS', 'const tarjetasVisibles', 'T.montar({'].forEach((decl) => {
    assert.ok(tel.indexOf(decl) > 0 && tel.indexOf(decl) < inicio, decl + ' debe ir antes de la carga inicial');
  });
  assert.match(read('src/html/js/lineas-telefonicas-historial.html'), /\n      let tablaHistorial = /);
  const gestion = read('src/html/views/lineas/lineas-gestion-activos.html');
  assert.match(gestion, /id="lnga-grid" class="ln-cuadros-grid"/);
  assert.match(lineas, /function tarjetaColaborador/);
});

test('la ficha ya no tiene la pestaña Detalles: cada tarjeta de General se copia (usuario, 22-oct)', () => {
  const lineas = LINEAS;
  const repo = read('src/services/lineas/LineasRepo.gs');
  const servicio = read('src/services/TelefoniaService.gs');
  assert.doesNotMatch(servicio, /detalles/);
  assert.match(repo, /return \{ id: id, tipo: tipo, nuco: nuco, equipo: equipo, linea: linea \};/);
  assert.doesNotMatch(lineas, /textoDetalles|tarjetaDetallesCopiar|data-ln-copiar-detalles|detallesFicha/);
  assert.doesNotMatch(lineas, /id: 'detalles'/);
  assert.doesNotMatch(read('src/html/lineas-estilos.html'), /ln-copiar-cabecera|ln-detalle-entrada|ln-copiar-texto/);
  // La sección del permiso se quitó del catálogo con la pestaña
  const modulos = read('src/config/Modulos.gs');
  const telefonicas = modulos.slice(modulos.indexOf("id: 'lineas-telefonicas'"), modulos.indexOf("id: 'lineas-telefonicas'") + 1500);
  assert.doesNotMatch(telefonicas, /id: 'detalles'/);
  assert.match(lineas, /function copiarTexto\(texto\)/);
});

test('el historial es una lista filtrable por movimiento y exportable a Excel', () => {
  const lineas = LINEAS;
  const src = read('src/services/lineas/LineasRepo.gs');
  const Repo = new Function('LineasUtil', 'LineasDatos', 'Utilities', src + '\nreturn LineasRepo;')({}, {}, {});
  const casos = {
    RESPONSABLE: 'Reasignación', 'SEGUNDO RESPONSABLE': 'Reasignación', 'ESTATUS LINEA': 'Cambio de estatus', 'ESTATUS EQUIPO': 'Cambio de estatus',
    'NUMERO TELEFONO': 'Cambio de línea', 'COMPAÑIA': 'Cambio de línea', 'FIN PLAN': 'Cambio de plan', 'COSTO PLAN': 'Cambio de plan',
    EQUIPO: 'Cambio de equipo', IMEI: 'Cambio de equipo', 'OFICINA / DESARROLLO': 'Cambio de área o ubicación', AREA: 'Cambio de área o ubicación',
    'PIN WHATSAPP': 'Cambio de accesos', 'CUENTA GOOGLE': 'Cambio de accesos', 'CONTRASEÑA MODEM': 'Cambio de accesos', COMENTARIOS: 'Otros cambios',
  };
  Object.keys(casos).forEach((campo) => assert.equal(Repo.movimientoDeCampo(campo), casos[campo], campo));
  // Fuentes del historial: bitácora, reasignaciones, desechos, reactivaciones, inspecciones, responsivas y el sistema nuevo
  const cuerpo = src.slice(src.indexOf('function historialDeRegistro'), src.indexOf('// ---------------- Bitácoras'));
  ['TAB.CAMBIOS', 'TAB.REASIG', 'TAB.DESECHO', 'TAB.APP_MOV', 'TAB.REACTIVACION', 'evidenciasDeRegistro(id)'].forEach((fuente) => assert.ok(cuerpo.includes(fuente), fuente));
  assert.match(cuerpo, /return \{ eventos: eventos, total: eventos\.length \};/);
  // La edición marca su reasignación para no duplicarla
  assert.match(read('src/services/lineas/LineasRegistros.gs'), /idsReasignacion: guardado\.idReasignacion \? \[guardado\.idReasignacion\] : \[\]/);
  // Cliente: DataTable con selector de movimiento y Excel
  assert.match(lineas, /id="ln-historial-mov"/);
  assert.match(lineas, /tabla\.setFiltro\('movimiento', select\.value \? \{ valores: \[select\.value\] \} : null\)/);
  assert.match(lineas, /exportar: \{ nombreArchivo: 'Historial ' \+ nombre, nombreHoja: 'Historial' \}/);
  assert.match(lineas, /tablaHistorial\.destruir\(\)/);
});

test('no se descargan CSV y los botones usan los mismos nombres y medidas', () => {
  const archivos = filesBelow(path.join(root, 'src/html')).filter((f) => /lineas|views[\\/]lineas/.test(f));
  const todo = archivos.map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  assert.doesNotMatch(todo, /text\/csv|\.csv'|exportarCsv/);
  assert.doesNotMatch(todo, /Exportar vista|Descargar|Bajar Excel|Agregar NUCO|Nuevo registro ·|Nuevo artículo|'Abrir PDF'|'Carpeta en Drive'/);
  const lineas = LINEAS;
  assert.match(lineas, /\(id \? ' Guardar cambios' : ' ' \+ agregar\)/);
  // Acciones de la ficha con color (botón principal, sin .secondary)
  const botones = lineas.slice(lineas.indexOf('function botonesFicha'), lineas.indexOf('function copiarConAviso('));
  assert.doesNotMatch(botones, /secondary/);
  assert.match(lineas, /'<a class="externo ln-boton"/);
  const estilos = read('src/html/lineas-estilos.html');
  assert.match(estilos, /Botones: mismo tamaño y mismos colores en todo Líneas/);
  assert.doesNotMatch(estilos, /\.ln-detalle-botones button \{ padding/);
});

test('las capturas canceladas tienen un flujo completo de limpieza', () => {
  assert.match(API, /apiLineasCancelarEvidencia/);
  assert.match(read('src/services/TelefoniaService.gs'), /cancelarEvidencia/);
  assert.match(read('src/services/lineas/LineasEvidencias.gs'), /cancelarCarpetaEvidencia/);
  assert.match(LINEAS, /apiLineasCancelarEvidencia/);
});

test('el alta y edición de LINEAS TELEFONICAS sigue LINEAS TELEFONICAS_Form del AppSheet', () => {
  const api = API;
  const reg = read('src/services/lineas/LineasRegistros.gs');
  assert.match(api, /apiLineasFormularioRegistro/);
  assert.match(api, /apiLineasCrearRegistro/);
  assert.match(api, /apiLineasEditarRegistro/);
  // LINEAS TELEFONICAS ya no se toca: ni COLOR se le agrega (7.13)
  assert.doesNotMatch(reg, /asegurarPestana\(LineasRepo\.TAB\.LINEAS|asegurarEsquema_/);
  // Editar y Agregar (usuario, 4-oct): pestañas por parte; FOLIO, NUCO y TIPO fijos; el TIPO se asigna solo
  assert.doesNotMatch(reg, /'archivo'|guardarComoAppSheet|subirArchivos_|responsableExtra|ESTATUS_GENERAL'|'FECHA INSPECCION'/);
  const LineasUtil = new Function('LineasDatos', 'LineasArchivos', read('src/services/lineas/LineasUtil.gs') + '; return LineasUtil;')({}, {});
  const Reg = new Function('LineasRepo', 'CacheService', 'Utilities', 'SpreadsheetApp', 'Config', 'LineasUtil',
    reg + '; return LineasRegistros;')(
    { CATALOGO: { tipos: ['EQUIPO', 'LINEA'], estatusLinea: ['USO', 'DISPONIBLE'], estatusEquipo: ['USO'] }, TIPOS_CON_EQUIPO: { 'EQUIPO': 'CELULAR', 'EQUIPO + SIM': 'CELULAR', 'MODEM': 'MODEM', 'BANDA ANCHA': 'BANDA_ANCHA', 'CAMARA': 'CAMARA' } },
    { getScriptCache: () => ({ get: () => '', put: () => {} }) },
    { formatDate: () => '2026-09-24' }, {}, {}, LineasUtil);
  const titulos = (els) => els.filter((e) => e.tipo === 'titulo').map((e) => e.texto);
  const campo0 = (els, c) => els.filter((e) => e.columna === c)[0];
  const ctx = { nuevo: true, nucoRepetido: () => false, telefonoRepetido: () => false };
  const altaEquipo = Reg._elementos({}, {}, { correo: 'x@y.z' }, Object.assign({}, ctx, { parte: 'EQUIPO' }));
  // Responsables adicionales (6-oct): un bloque por cada uno y una sección sin título con «Agregar responsable»
  assert.deepEqual(titulos(altaEquipo), ['EQUIPO', 'RESPONSABLE', 'RESPONSABLE 2', 'RESPONSABLE 3', 'RESPONSABLE 4', 'RESPONSABLE 5', '', 'LÍNEA', 'ADENDUM', 'ACCESORIOS Y ACCESOS']);
  const altaLinea = Reg._elementos({}, {}, { correo: 'x@y.z' }, Object.assign({}, ctx, { parte: 'LINEA' }));
  // La línea sola ya no tiene accesos: el PIN de WhatsApp es del equipo (usuario, 8-oct)
  assert.deepEqual(titulos(altaLinea), ['LÍNEA', 'RESPONSABLE', 'RESPONSABLE 2', 'RESPONSABLE 3', 'RESPONSABLE 4', 'RESPONSABLE 5', '', 'ADENDUM']);
  assert.ok(!campo0(altaLinea, 'PIN WHATSAPP') && campo0(altaEquipo, 'PIN WHATSAPP'));
  const campo = (els, c) => els.filter((e) => e.columna === c)[0];
  assert.ok(!campo(altaLinea, 'EQUIPO') && !campo(altaLinea, 'ACCESORIOS') && !campo(altaLinea, 'NUCO'));
  // En el alta de un equipo el NUCO se captura; el TIPO no se elige
  assert.equal(campo(altaEquipo, 'NUCO').control, 'numero');
  assert.equal(campo(altaEquipo, 'TIPO').control, 'calculado');
  assert.equal(campo(altaEquipo, 'TIPO').formula, 'TIPO_EQUIPO');
  const r = Reg._resolver(altaEquipo, {}, { NUCO: '12', EQUIPO: 'A15', RESPONSABLE: 'juan', 'ESTATUS EQUIPO': 'USO' }, ctx);
  assert.ok(r.errores.some((e) => /Nombre: ESCRIBIR EN MAYUSCULAS/.test(e)));
  // En la edición NUCO es fijo; el NUCO, a 4 dígitos. El TIPO calculado deja su lugar al tipo de equipo, que se corrige
  // (usuario, 30-nov): CELULAR, MODEM o CAMARA; en blanco toma el que dice su TIPO
  const edicion = Reg._elementos({ TIPO: 'EQUIPO', NUCO: 5 }, {}, { correo: 'x@y.z' }, { nuevo: false });
  assert.equal(campo(edicion, 'NUCO').valor, '0005');
  assert.ok(campo(edicion, 'NUCO').soloLectura && campo(edicion, 'FOLIO').soloLectura && !campo(edicion, 'TIPO'));
  // 1-dic: «solo deben salir» los cinco TIPOS; una CAMARA que ya existe conserva el suyo
  assert.equal(campo(edicion, '_TIPO').control, 'lista');
  assert.deepEqual([...campo(edicion, '_TIPO').opciones], ['EQUIPO', 'EQUIPO + SIM', 'EQUIPO + SIM BASICO', 'BANDA ANCHA', 'MODEM']);
  assert.equal(campo(edicion, '_TIPO').valor, 'EQUIPO');
  assert.equal(campo(Reg._elementos({ TIPO: 'BANDA ANCHA', NUCO: 5 }, {}, { correo: 'x@y.z' }, { nuevo: false }), '_TIPO').valor, 'BANDA ANCHA');
  assert.deepEqual([...campo(Reg._elementos({ TIPO: 'CAMARA', NUCO: 5 }, {}, { correo: 'x@y.z' }, { nuevo: false }), '_TIPO').opciones].pop(), 'CAMARA');
  assert.ok(!campo(edicion, 'TIPO DE EQUIPO'));
  assert.deepEqual(campo(edicion, 'CONTRASEÑA MODEM').mostrar, { o: [{ campo: '_TIPO', igual: 'MODEM' }, { campo: '_TIPO', igual: 'BANDA ANCHA' }] });
  // Al guardar: al tipo de equipo y al de su línea; lo imposible truena
  const TC = Reg._tipoCorregido;
  const conL = { TIPO: 'EQUIPO + SIM', 'NUMERO TELEFONO': '4421090805', 'TIPO DE LINEA': 'PLAN', 'ESTATUS LINEA': 'USO' };
  assert.deepEqual(TC('EQUIPO + SIM', conL, {}), {});
  assert.deepEqual(TC('EQUIPO + SIM BASICO', conL, {}), { 'TIPO DE LINEA': 'SIM BASICO' });
  assert.deepEqual(TC('BANDA ANCHA', conL, {}), { 'TIPO DE EQUIPO': 'MODEM', 'TIPO DE LINEA': 'BANDA ANCHA' });
  assert.deepEqual(TC('MODEM', conL, {}), { 'TIPO DE EQUIPO': 'MODEM' });
  assert.deepEqual(TC('EQUIPO + SIM', { TIPO: 'BANDA ANCHA', 'NUMERO TELEFONO': '1', 'TIPO DE LINEA': 'BANDA ANCHA' }, {}), { 'TIPO DE EQUIPO': 'CELULAR', 'TIPO DE LINEA': 'PLAN' });
  assert.throws(() => TC('EQUIPO', conL, {}), /EQUIPO es sin línea/);
  const sinL = { TIPO: 'EQUIPO' };
  assert.deepEqual(TC('MODEM', sinL, {}), { 'TIPO DE EQUIPO': 'MODEM' });
  assert.throws(() => TC('EQUIPO + SIM', sinL, {}), /lleva línea/);
  assert.deepEqual(TC('EQUIPO + SIM BASICO', sinL, { 'NUMERO TELEFONO': '4420000000' }), { 'TIPO DE LINEA': 'SIM BASICO' });
  // El alta no lo trae: el TIPO sigue calculado
  assert.ok(!campo(altaEquipo, '_TIPO'));
  // La línea de un módem también puede ser BANDA ANCHA; la de un celular, no
  const lineaModem = { TIPO: 'MODEM', 'NUMERO TELEFONO': '4421090805', 'TIPO DE LINEA': 'PLAN' };
  assert.ok(campo(Reg._elementos(lineaModem, {}, { correo: 'x@y.z' }, Reg._contextoEdicion(lineaModem, 'LINEA')), 'TIPO DE LINEA').opciones.indexOf('BANDA ANCHA') >= 0);
  const lineaCel = { TIPO: 'EQUIPO + SIM', 'NUMERO TELEFONO': '4421090805', 'TIPO DE LINEA': 'PLAN' };
  assert.ok(campo(Reg._elementos(lineaCel, {}, { correo: 'x@y.z' }, Reg._contextoEdicion(lineaCel, 'LINEA')), 'TIPO DE LINEA').opciones.indexOf('BANDA ANCHA') < 0);
  // A la hoja EQUIPOS, en su columna
  assert.match(read('src/services/lineas/LineasEscritura.gs'), /'TIPO DE EQUIPO': 'TIPO DE EQUIPO' \};/);
  // Un equipo sin línea puede recibir una (número con sugerencias de las líneas); con línea, el número es texto
  assert.equal(campo(edicion, 'NUMERO TELEFONO').control, 'listaAbierta');
  assert.equal(campo(edicion, 'NUMERO TELEFONO').sugerencias, 'NUMEROS');
  // Un equipo con línea se edita sin la línea (Editar línea aparte, 8-oct); en Editar línea el número es texto
  const conLinea = { TIPO: 'EQUIPO + SIM', 'NUMERO TELEFONO': '4421090805' };
  assert.ok(!campo(Reg._elementos(conLinea, {}, { correo: 'x@y.z' }, { nuevo: false }), 'NUMERO TELEFONO'));
  assert.equal(campo(Reg._elementos(conLinea, {}, { correo: 'x@y.z' }, Reg._contextoEdicion(conLinea, 'LINEA')), 'NUMERO TELEFONO').control, 'texto');
  // TIPO automático
  const T = Reg._tipoAutomatico;
  assert.equal(T('EQUIPO', {}, ''), 'EQUIPO');
  assert.equal(T('EQUIPO', { 'NUMERO TELEFONO': '4420000001', 'TIPO DE LINEA': 'PLAN' }, ''), 'EQUIPO + SIM');
  assert.equal(T('EQUIPO', { 'NUMERO TELEFONO': '4420000001', 'TIPO DE LINEA': 'SIM BASICO' }, ''), 'EQUIPO + SIM BASICO');
  assert.equal(T('EQUIPO', { 'NUMERO TELEFONO': '4420000001', 'ESTATUS LINEA': 'CANCELADA' }, ''), 'EQUIPO');
  assert.equal(T('LINEA', { 'NUMERO TELEFONO': '4420000001' }, ''), 'LINEA');
  assert.equal(T('LINEA', { 'TIPO DE LINEA': 'SIM BASICO' }, ''), 'SIM BASICO');
  assert.equal(T('EQUIPO', { 'NUMERO TELEFONO': '4420000001' }, 'MODEM'), 'MODEM'); // histórico: se queda
  assert.match(reg, /const valores = homologarNuco_\(aHoja_\(elementos, r\.valores\)\);/);
  // El historial no registra "5 → 0005" como un cambio (LineasEscritura, desde que la hoja vieja no se escribe)
  assert.match(read('src/services/lineas/LineasEscritura.gs'), /c === 'NUCO' \? \(LineasUtil\.nucoVisible\(antes\) \|\| ''\) === \(LineasUtil\.nucoVisible\(despues\) \|\| ''\)/);
});

test('las firmas nuevas no se almacenan como archivos de Drive', () => {
  const captura = read('src/services/lineas/LineasCaptura.gs');
  assert.match(captura, /firmaInspectorBase64/);
  assert.match(captura, /firmaCiBase64/);
  assert.match(captura, /'FIRMA RESPONSABLE': '', 'FIRMA INSPECTOR': ''/);
  assert.match(captura, /'NOMBRE CI': usuario\.nombre, 'FIRMA RESPONSABLE': '', 'FIRMA CI': ''/);
});

test('los formularios de inspección y responsiva siguen el orden y las etiquetas del AppSheet', () => {
  const captura = read('src/services/lineas/LineasCaptura.gs');
  const orden = (desde, hasta) => [...captura.slice(captura.indexOf(desde), captura.indexOf(hasta)).matchAll(/(?:campo_|ro|ed|deLinea)\('([^']+)'/g)].map((m) => m[1]);
  // Inspección (usuario, 3-oct): Datos en tres partes, equipo, línea y responsable; la fecha pasa a la de firmas
  assert.deepEqual(orden('function formularioInspeccion_', 'const agregarSeccion'), ['ID', 'ID LINEA', 'NUCO', 'TIPO', 'MODELO', 'IMEI', 'COLOR',
    'No TELEFONO', 'SIM', 'COMPAÑIA', 'PLAN', 'RAZON SOCIAL']);
  // Los datos del responsable, los mismos en las dos (19-oct, pendiente 2.54): camposResponsable_, revisado con los
  // formularios armados en lineas-responsable-homologado.test.cjs
  assert.match(captura, /\]\.concat\(camposResponsable_\(catalogos, persona, \{ soloProcesos: !!enAccion \}\),/);
  assert.match(captura, /campo_\('FECHA DE REGISTRO', 'Fecha de la inspección'/);
  // Responsiva (usuario, 4-oct): ordenada como la inspección; una sola fecha (DIA, MES y AÑO salen de ella al guardar)
  // La línea sin equipo (pendiente 2.45) empieza con su línea, fija; el resto es el de siempre
  assert.deepEqual(orden('function formularioResponsiva_', 'function ocultarSecretos_').filter((c) => c !== 'columna'), [
    'ID', 'ID LINEA', 'No TELEFONO', 'SIM', 'COMPAÑIA', 'RAZON SOCIAL',
    'ID', 'ID LINEA', 'NUCO',
    // Accesorios y accesos se declaran antes del responsable (la línea sin equipo no los lleva) y se pintan después de él
    'MODELO', 'IMEI', 'COLOR', 'No TELEFONO', 'SIM', 'COMPAÑIA', 'RAZON SOCIAL', 'ACCESORIOS', 'PIN WHATSAPP', 'PIN EQUIPO', 'CONTRASEÑA',
    // La persona (camposResponsable_), con su identificación
    'IDENTIFICACION',
    'FECHA RESPONSIVA', 'TICKET', 'COMENTARIO', 'FIRMA RESPONSABLE', 'NOMBRE CI', 'FIRMA CI']);
  assert.match(captura, /conIdentificacionAdicional_\(LineasRegistros\.camposAdicionales\([^\n]*\), accesos, \[/);
  assert.match(captura, /valores\['MES'\] = MESES\[/);
  assert.match(captura, /'Septiembre'/);
  // Parte 6 (usuario, 6-oct): la responsiva lleva al director (como el AppSheet) y el comentario va en COMENTARIO
  assert.match(captura, /lista\('DIRECTOR', 'Director', catalogos\.directores\),/);
  assert.match(captura, /camposResponsable_\(catalogos, persona, \{ personaFija: conLinea, identificacion: \[/);
  // Un solo COMENTARIO (plan §5.2): se guarda en COMENTARIO, la columna que imprime el PDF, y es obligatorio
  // Un solo comentario por acción (usuario, 4-oct): en la inspección no es obligatorio si la acción ya pidió el suyo (resguardo)
  assert.match(captura, /campo_\('COMENTARIO', 'Comentario', 'area', \{ valor: deResp\('COMENTARIO', ''\), requerido: enAccion \|\| resp \? 'NUNCA' : 'SIEMPRE', valida: 'COMENTARIOS' \}\)/);
  assert.match(captura, /campo_\('COMENTARIO', 'Comentario', 'area', \{ valor: '', requerido: 'SIEMPRE', valida: 'COMENTARIOS' \}\)/);
  assert.match(captura, /e\.valida === 'COMENTARIOS' && valor\.length <= 3/);
  assert.match(LINEAS, /campo\('_MOTIVO', 'Comentario', 'area', \{ requerido: 'SIEMPRE', valor: corregir && equipos\.length === 1 && equipos\[0\]\.actual \? equipos\[0\]\.actual\.COMENTARIO : '',\s+valida: 'COMENTARIOS' \}\)/);
  assert.doesNotMatch(captura, /'OBSERVACIONES'/);
  // Accesorios y accesos empiezan con los del equipo (la Responsiva, 16-oct; Reasignar los dejaba vacíos)
  assert.match(captura, /const acceso = \(c\) => v\(c\);/);
  assert.match(captura, /const IDENTIFICACIONES = \['INE', 'LICENCIA DE CONDUCIR'\]/);
  // La captura no cambia el estatus (lo hace la acción, LineasAcciones.responsiva); solo lo lee para saber si hay persona (16-oct)
  assert.doesNotMatch(captura, /'ESTATUS EQUIPO':/);
  assert.doesNotMatch(captura, /'RESPONSIVA': urlArchivo_/);
});

test('la inspección replica el bot ACTUALIZAR DESDE INSPECCION', () => {
  const captura = read('src/services/lineas/LineasCaptura.gs');
  const copia = captura.slice(captura.indexOf('const COPIA_INSPECCION_A_LINEA'), captura.indexOf('function guardarInspeccion'));
  assert.deepEqual([...copia.matchAll(/\['([^']+)', '([^']+)'\]/g)].map((m) => m[1]), ['RESPONSABLE', 'DEPARTAMENTO', 'AREA', 'SEDE',
    'OFICINA / DESARROLLO', 'PUESTO', 'JEFE DIRECTO', 'NO EMPLEADO', 'DIRECTOR', 'CUENTA GOOGLE', 'PIN WHATSAPP', 'PIN EQUIPO', 'PATRON', 'CONTRASEÑA MODEM']);
  assert.match(captura, /'FECHA INSPECCION': new Date\(/);
  // Con las hojas nuevas (reestructura) lo que no tiene dónde guardarse se ignora: tolerante
  assert.match(captura, /LineasRepo\.guardarCambiosRegistro\(obj\.fila, copia, usuario, ahora, \{ tolerante: true \}\)/);
});

test('el checklist replica Show_If, orden de secciones y la CALIFICACION del AppSheet', () => {
  const Checklist = new Function(read('src/services/lineas/LineasChecklist.gs') + '; return LineasChecklist;')();
  assert.deepEqual(Checklist.secciones().map((s) => s.seccion), ['DOCUMENTACIÓN / ACCESORIOS', 'SISTEMA', 'CONECTIVIDAD',
    'ESTADO FÍSICO GENERAL', 'DESEMPEÑO', 'APPS INSTALADAS']);
  const visibles = (tipo) => Checklist.seccionesVisibles(tipo).reduce((l, s) => l.concat(s.puntos.map((p) => p.columna)), []);
  assert.deepEqual(visibles('LINEA'), ['IDENTIFICACION', 'RED MOVIL', 'USO DATOS', 'LINEA DE VOZ']);
  // Sin CUBO, CABLE, FUNDA ni MICA (usuario, 22-oct): los accesorios van en la lista ACCESORIOS (LineasCaptura)
  assert.deepEqual(visibles('MODEM'), ['IDENTIFICACION', 'RED MOVIL', 'USO DATOS', 'BOTON ENCENDIDO', 'CUERPO EQUIPO',
    'PUERTO CARGA', 'TEMPERATURA', 'DESEMPEÑO']);
  assert.equal(visibles('EQUIPO').indexOf('RED MOVIL'), -1);
  assert.equal(visibles('EQUIPO + SIM').length, 32);
  ['CUBO', 'CABLE', 'FUNDA', 'MICA', 'CUBO 2', 'CABLE 2'].forEach((c) => assert.ok(!visibles('EQUIPO + SIM').includes(c), c));
  // Fórmula: SI de 11 puntos + BUENO/REGULAR/MALO, entre los contestados (N/A, conectividad y accesorios no cuentan)
  assert.equal(Checklist.calificacion({}), 0);
  assert.equal(Checklist.calificacion({ IDENTIFICACION: 'N/A', PANTALLA: 'SI', WIFI: 'NO', SO: 'NO' }), 1);
  assert.equal(Checklist.calificacion({ PANTALLA: 'SI', CAMARA: 'NO', 'DURACION BATERIA': 'REGULAR', TEMPERATURA: 'MALO' }), 1.5 / 4);
  assert.equal(Checklist.calificacion({ PANTALLA: 'SI', CUBO: 'NO', CABLE: 'NO', FUNDA: 'NO', MICA: 'NO' }), 1);
  // La de la pantalla (en vivo) es la misma
  assert.match(LINEAS, /const CALIFICACION_SI = \['IDENTIFICACION', 'PANTALLA', 'BOTONES VOLUMEN',/);
  assert.equal(Checklist.calificacionTexto(0.9444444), '94.44%');
});

test('el patrón conserva su proporción y cabe completo en las plantillas PDF', () => {
  const pdf = read('src/services/lineas/LineasPdf.gs');
  assert.match(pdf, /\^\(PATRON\|CONTRASEÑA\)\$/);
  assert.match(pdf, /Math\.min\(1, maxAncho \/ ancho, maxAlto \/ alto\)/);
  assert.match(pdf, /setAlignment\(DocumentApp\.HorizontalAlignment\.CENTER\)/);
});

test('cada inspección inicia limpia y no modifica accesorios desde el checklist', () => {
  const cliente = LINEAS;
  const captura = read('src/services/lineas/LineasCaptura.gs');
  assert.match(captura, /valor: '', checklist: true/);
  assert.doesNotMatch(cliente, /cap-actualizar-accesorios/);
  assert.doesNotMatch(captura, /actualizarAccesorios/);
});

test('el patrón usa fondo azul en inspección y blanco en responsiva solo al exportar', () => {
  const cliente = LINEAS;
  assert.match(cliente, /controlPatron\.base64\('#ddebf7'\)/);
  assert.match(cliente, /controlPatron\.base64\('#ffffff'\)/);
  assert.match(cliente, /x\.fillStyle = fondoPdf \|\| '#ffffff'/);
});

test('los movimientos rechazan artículos inexistentes', () => {
  const accesorios = read('src/services/lineas/LineasAccesorios.gs');
  assert.match(accesorios, /if \(!actual\) throw new Error\('El artículo seleccionado ya no existe/);
});

test('el shell es el de master y Líneas es uno de sus grupos', () => {
  const index = read('src/html/Index.html');
  const app = APP;
  assert.match(index, /include\('html\/js\/componentes\/datatable'\)/);
  assert.ok(index.indexOf("include('html/js/componentes/datatable')") < index.indexOf("include('html/js/lineas')"),
    'lineas.html debe cargarse después de la librería de componentes');
  const grupos = /const NAV_GRUPOS = \[([\s\S]*?)\n  \];/.exec(app)[1];
  // Desde la unión con master (1-oct) el menú trae los módulos de todos; Líneas es un grupo más
  assert.ok([...grupos.matchAll(/^      id: '([^']+)'/gm)].map((m) => m[1]).includes('lineas'));
});

test('nada que corre al cargar usa algo de un archivo que carga después (orden de Index.html)', () => {
  // Los <script> comparten el espacio global en el orden de los include. Una función que se llama después lo ve todo;
  // lo que corre al cargar (fuera de funciones, o en una que se llama ahí mismo) solo lo de su archivo y los anteriores.
  // Sin esto, mover algo a un archivo posterior (p. ej. al partir app.html, fase 6.1) trona la pantalla en blanco.
  const { revisarOrdenDeCarga } = require('./orden-de-carga');
  assert.deepEqual(revisarOrdenDeCarga(), [], 'mover la declaración a un archivo anterior, o usarla dentro de una función');
});

test('app.html es la base; Vehículos, Incidencias, Uber y Tickets viven en su archivo (fase 6.1)', () => {
  // tools/app/partir.js lo partió (19-oct): solo movió, sin cambiar código. Cada rama lo corre sobre su propio app.html.
  const lista = /const ARCHIVOS = \[([^\]]+)\]/.exec(read('tests/app-fuente.js'))[1];
  const ARCHIVOS = [...lista.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const index = read('src/html/Index.html');
  const seguidos = ARCHIVOS.map((a) => "  <?!= include('html/js/" + a + "'); ?>").join('\n');
  assert.ok(index.replace(/\r\n/g, '\n').includes(seguidos), 'Index.html incluye las pantallas justo después de app, en el orden de app-fuente.js');
  const base = read('src/html/js/app.html');
  assert.doesNotMatch(base, /(async )?function (initVehiculos|initIncidencias|initUber|initTickets)\(|const (CAMPOS_VEHICULO|CAMPOS_TICKET) = /,
    'las pantallas viven en su archivo');
  [['app-vehiculos', 'initVehiculos'], ['app-incidencias', 'initIncidencias'], ['app-uber', 'initUber'], ['app-tickets', 'initTickets']]
    .forEach(([a, init]) => assert.match(read('src/html/js/' + a + '.html'), new RegExp('^  (async )?function ' + init + '\\(', 'm'), a + ' trae ' + init));
  // Lo genérico se queda en la base (lo usan Arqueos, Caja Chica, Sensores, Permisos…)
  ['function slugCampo(', 'function leerArchivoBase64(', 'function fechaParaInput(', 'function pestanaFicha(', 'function crearTablaInteractiva(']
    .forEach((f) => assert.ok(base.includes(f) || base.includes(f.replace('function ', 'const ').replace('(', ' =')), f + ' en app.html'));
});

test('Líneas: la base y una pantalla por archivo, unidas solo por Lineas.comun (fase 6.2)', () => {
  // lineas.html era una sola función de 7,132 líneas; tools/lineas/partir.js la partió (19-oct). Las pantallas no
  // comparten variables: lo de la base sale de Lineas.comun y cada una publica su init… con Object.assign(Lineas, …).
  const lista = /const ARCHIVOS = \[([^\]]+)\]/.exec(read('tests/lineas-fuente.js'))[1];
  const ARCHIVOS = [...lista.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const index = read('src/html/Index.html');
  const enIndex = [...index.matchAll(/include\('html\/js\/(lineas[a-z-]*)'\)/g)].map((m) => m[1]).filter((a) => ARCHIVOS.includes(a));
  assert.deepEqual(enIndex, ARCHIVOS, 'tests/lineas-fuente.js lista las pantallas en el orden de Index.html');
  assert.ok(index.indexOf("include('html/js/lineas-bitacora')") < index.indexOf("include('html/js/lineas-correcciones')"),
    'las pantallas van antes de los módulos que usan Lineas');
  const base = read('src/html/js/lineas.html');
  assert.match(base, /const Lineas = \(function \(\) \{/);
  assert.match(base, /const montaje = \{ n: 0 \};/);
  assert.match(base, /const panelActual = \(\) => panelAbierto;/);
  assert.doesNotMatch(base, /function init(Telefonicas|Panorama|GestionActivos|AccesoriosLineas|Resguardos|Bitacora)\(/,
    'las pantallas viven en su archivo, no en la base');
  ARCHIVOS.slice(1).forEach((a) => {
    const js = read('src/html/js/' + a + '.html');
    assert.match(js, /^  \(function \(\) \{\r?\n    'use strict';\r?\n    const \{ [^}]+ \} = Lineas\.comun;/m, a + ': toma la base de Lineas.comun');
    // Las pantallas se publican en Lineas; las partes de Telefónicas se registran para que initTelefonicas las monte
    const parte = /^lineas-telefonicas-(\w+)$/.exec(a);
    if (parte) assert.match(js, new RegExp("\\n    Lineas\\.telefonicas\\.registrar\\('" + parte[1] + "', \\(T\\) => \\{"), a + ': se registra con Lineas.telefonicas.registrar');
    else assert.match(js, /\n    Object\.assign\(Lineas, \{/, a + ': se publica con Object.assign(Lineas, …)');
    // Una copia de un let de la base se quedaría con su valor al cargar
    assert.doesNotMatch(js, /\blet montaje\b|\bmontaje = |\+\+montaje(?!\.n)|\bpanelAbierto\b/, a + ': montaje.n y panelActual()');
  });
});

test('Líneas Telefónicas: initTelefonicas monta sus partes; entre partes solo T y T.de (fase 6.2b)', () => {
  // initTelefonicas era una función de 3,161 líneas; tools/lineas/partir-telefonicas.js la abrió (19-oct). Cada parte
  // (lineas-telefonicas-<parte>.html) es (T) => {…}: lo del arranque sale de T, lo de otra parte de T.de('parte') y un let
  // que usan varias lo publica su dueña con get/set en T. Una parte no declara lo que otra ya tiene.
  const tel = read('src/html/js/lineas-telefonicas.html');
  assert.match(tel, /Lineas\.telefonicas = Object\.assign\(Partes\.crear\('Líneas Telefónicas'\), \{/, 'el mecanismo es el componente Partes');
  assert.match(tel, /const T = Lineas\.telefonicas\.contexto\(\);/);
  assert.match(tel, /\n      T\.montar\(\{/);
  assert.ok(tel.indexOf('T.montar({') < tel.indexOf('Tabs.iniciar('), 'se monta antes del cableado de eventos');
  const partes = [...read('src/html/Index.html').matchAll(/include\('html\/js\/lineas-telefonicas-(\w+)'\)/g)].map((m) => m[1]);
  assert.deepEqual(partes, ['ficha', 'documentos', 'acciones', 'captura', 'historial', 'paginas']);
  const declarados = {};
  partes.forEach((p) => {
    const js = read('src/html/js/lineas-telefonicas-' + p + '.html');
    // Lo de otra parte llega por T.de: nunca se toma la otra parte entera ni se busca en Lineas.telefonicas
    assert.doesNotMatch(js, /T\.de\('[a-z]+'\)\./, p + ': de otra parte se toman nombres, no el objeto');
    [...js.matchAll(/^      (?:async )?function (\w+)\(|^      (?:const|let) (\w+) =/gm)].forEach((m) => {
      const n = m[1] || m[2];
      assert.ok(!declarados[n], n + ' está en ' + declarados[n] + ' y en ' + p);
      declarados[n] = p;
    });
    // Un let que usan varias partes lo publica su dueña: las demás lo leen con T.
    [...js.matchAll(/Object\.defineProperty\(T, '(\w+)'/g)].forEach((m) => assert.match(js, new RegExp('\\n      let ' + m[1] + ' = '), p + ': ' + m[1] + ' es suyo'));
  });
});

test('Vehículos: initVehiculos monta sus partes con Partes; lo que una pide con T.de, la otra lo publica (fase 6.1b)', () => {
  // initVehiculos era una función de 2,044 líneas; tools/app/partir-vehiculos.js la abrió (22-oct) con el motor de
  // tools/partir/en-partes.js. Cada parte (app-vehiculos-<parte>.html) es Vehiculos.registrar('parte', (T) => {…}).
  const veh = read('src/html/js/app-vehiculos.html').replace(/\r\n/g, '\n');
  assert.match(veh, /\n  const Vehiculos = Partes\.crear\('Vehículos'\);/);
  const init = veh.slice(veh.indexOf('async function initVehiculos('));
  assert.match(init, /^async function initVehiculos\(\) \{\n(    \/\/[^\n]*\n)?    const T = Vehiculos\.contexto\(\);/, 'el contexto es lo primero');
  assert.ok(init.indexOf('T.montar({') > 0 && init.indexOf('T.montar({') < init.indexOf("getElementById('veh-detalle').addEventListener("),
    'se monta antes del cableado de eventos');
  const partes = [...read('src/html/Index.html').matchAll(/include\('html\/js\/app-vehiculos-(\w+)'\)/g)].map((m) => m[1]);
  assert.deepEqual(partes.slice(0, 4), ['ficha', 'registros', 'capturas', 'documentos']);
  const declarados = {};
  const publica = {};
  const pedidos = [];
  partes.forEach((p) => {
    const js = read('src/html/js/app-vehiculos-' + p + '.html').replace(/\r\n/g, '\n');
    assert.match(js, new RegExp("\\n  Vehiculos\\.registrar\\('" + p + "', \\(T\\) => \\{\\n"), p + ': se registra con Vehiculos.registrar');
    assert.doesNotMatch(js, /T\.de\('[a-z]+'\)\./, p + ': de otra parte se toman nombres, no el objeto');
    [...js.matchAll(/^    (?:async )?function (\w+)\(|^    (?:const|let) (\w+) =/gm)].forEach((m) => {
      const n = m[1] || m[2];
      assert.ok(!declarados[n], n + ' está en ' + declarados[n] + ' y en ' + p);
      declarados[n] = p;
    });
    publica[p] = [...(/\n    return \{\n([\s\S]*?)\n    \};\n  \}\);/.exec(js) || ['', ''])[1].matchAll(/(\w+): \1/g)].map((m) => m[1]);
    [...js.matchAll(/const \{ ([^}]+) \} = T\.de\('(\w+)'\);/g)].forEach((m) => m[1].split(',').forEach((n) => pedidos.push([p, m[2], n.trim()])));
  });
  [...veh.matchAll(/const \{ ([^}]+) \} = T\.de\('(\w+)'\);/g)].forEach((m) => m[1].split(',').forEach((n) => pedidos.push(['principal', m[2], n.trim()])));
  assert.ok(pedidos.length > 30, pedidos.length + ' nombres pedidos con T.de');
  const faltan = pedidos.filter(([, de, n]) => de !== 'principal' && !(publica[de] || []).includes(n)).map(([p, de, n]) => p + ' pide ' + n + ' de ' + de);
  assert.deepEqual(faltan, [], 'lo que una parte pide con T.de, la otra lo publica');
  // El mecanismo (T.de con Proxy) vive solo en el componente: ninguna pantalla lleva otra copia
  const conProxy = filesBelow(path.join(root, 'src/html')).filter((f) => f.endsWith('.html') && /new Proxy\(/.test(fs.readFileSync(f, 'utf8')))
    .map((f) => path.relative(root, f).replace(/\\/g, '/'));
  assert.deepEqual(conProxy, ['src/html/js/componentes/partes.html']);
});

test('cada api… vive en src/api/<Módulo>.gs, el de su módulo, y se llama con su nombre; la base es ClientApi.gs (fase 6.3)', () => {
  // tools/api/partir.js partió ClientApi.gs (22-oct): solo movió. Una api… nueva va en el archivo de su módulo (módulo
  // nuevo = archivo nuevo) y lleva el nombre del módulo: así se encuentra sin buscar y nadie edita el archivo de otro.
  const acorn = require('acorn');
  const gs = filesBelow(path.join(root, 'src')).filter((f) => f.endsWith('.gs')).map((f) => path.relative(root, f).replace(/\\/g, '/'));
  const donde = {};
  gs.forEach((f) => [...read(f).matchAll(/^function (api[A-Z]\w*)\(/gm)].forEach((m) => {
    assert.ok(!donde[m[1]], m[1] + ' está en ' + donde[m[1]] + ' y en ' + f);
    donde[m[1]] = f;
  }));
  // Correcciones de Líneas trae sus api… a propósito: aislado para poder borrarlo entero
  const fuera = Object.entries(donde).filter(([, f]) => f !== 'src/ClientApi.gs' && !f.startsWith('src/api/') &&
    f !== 'src/services/lineas/LineasCorrecciones.gs').map(([n, f]) => n + ' (' + f + ')');
  assert.deepEqual(fuera, [], 'toda api… vive en ClientApi.gs o src/api/');
  assert.ok(Object.keys(donde).length >= 250, Object.keys(donde).length + ' api…');
  // En src/api/ solo funciones y literales de primer nivel: así no hay orden de carga entre archivos
  const PALABRA = {
    Vehiculos: /Vehicul/, Uber: /Uber/, Tickets: /Ticket/, Helpdesk: /Helpdesk/, CajaChica: /CajaChica|CajasChicas/,
    CambiosMonto: /CambiosMonto|CambioMonto/, Reasignaciones: /Reasignacion/, Responsiva: /Responsiva/, Adquisicion: /Adquisicion/,
    SolicitudCompra: /SolicitudCompra|SolicitudesCompra/, Adherente: /Adherente/, FirmaRemota: /FirmaRemota/, Arqueos: /Arqueo/,
    Listas: /^apiListar/, Lineas: /^apiLineas/, Incidencias: /Incidencia/, Verificaciones: /Verificacion/, Sensores: /Sensor|Geotab/,
    Hologramas: /Holograma/, Permisos: /Permisos/, Inspecciones: /Inspecci/, Relaciones: /DatosConectados|Relaciones|Salud/,
    CapitalHumano: /CapitalHumano|Colaboradores/, Temporada: /Temporada|Ofrenda/, Accesorios: /Accesorio/,
  };
  // Los de antes de la regla que no llevan su módulo (solo puede encoger)
  const CONGELADOS = ['apiDevolverPrestamoVehicular', 'apiListarAuditItems'];
  const sinModulo = [];
  gs.filter((f) => f.startsWith('src/api/')).forEach((f) => {
    const modulo = path.basename(f, '.gs');
    acorn.parse(read(f), { ecmaVersion: 2022 }).body.forEach((st) => {
      const ok = st.type === 'FunctionDeclaration' || (st.type === 'VariableDeclaration' && st.declarations.every((d) =>
        d.init && /^(Literal|ArrayExpression|ObjectExpression|ArrowFunctionExpression|FunctionExpression)$/.test(d.init.type)));
      assert.ok(ok, f + ': solo funciones y literales de primer nivel');
    });
    // Un módulo nuevo: api<Módulo>…
    const palabra = PALABRA[modulo] || new RegExp('^api' + modulo);
    [...read(f).matchAll(/^function (api\w+)\(/gm)].forEach((m) => { if (!palabra.test(m[1]) && !CONGELADOS.includes(m[1])) sinModulo.push(m[1] + ' (' + f + ')'); });
  });
  assert.deepEqual(sinModulo, [], 'una api… nueva lleva el nombre de su módulo (api<Módulo><Qué>)');
  // La base: solo lo de todos
  const base = read('src/ClientApi.gs');
  ['apiFichaVehiculo', 'apiLineasPanorama', 'apiArqueosPorIdCch', 'apiVerificacionesPorFolio', 'apiOfrenda', 'apiListarSedes']
    .forEach((n) => assert.doesNotMatch(base, new RegExp('^function ' + n + '\\(', 'm'), n + ' vive en su módulo, no en la base'));
  ['apiPing', 'apiListaConHuella', 'apiResumenInicio', 'apiLogin', 'apiNotificaciones', 'apiQueImpideBorrar', 'partesDeFicha_']
    .forEach((n) => assert.match(base, new RegExp('^function ' + n + '\\(', 'm'), n + ' es de todos: en la base'));
});

test('reducir una foto en el navegador es Imagen (componentes/imagen.html), sin otra copia', () => {
  // 22-oct: había 5 copias; en el celular abrir fotos de cámara completas (y varias a la vez) dejaba la pantalla en
  // blanco. Imagen las abre con poca memoria y de una en una. Una copia nueva no tendría eso.
  const QUEDAN = {
    'src/html/js/lineas.html': 'una PÁGINA de PDF dibujada con pdf.js y firmaAchicada (una firma ya dibujada de 600 px, ' +
      'hasta que quepa en la caché; Emmanuel, 22-oct): ninguna abre una foto de cámara',
  };
  const con = filesBelow(path.join(root, 'src/html')).filter((f) => f.endsWith('.html'))
    .map((f) => path.relative(root, f).replace(/\\/g, '/'))
    .filter((f) => f !== 'src/html/js/componentes/imagen.html' && /toDataURL\('image\/jpeg'|createImageBitmap/.test(read(f)));
  assert.deepEqual(con.filter((f) => !QUEDAN[f]), [], 'usar Imagen.reducir');
  assert.deepEqual(Object.keys(QUEDAN).filter((f) => !con.includes(f)), [], 'esta ya no tiene copia: quitarla de QUEDAN');
  assert.equal((read('src/html/js/lineas.html').match(/toDataURL\('image\/jpeg'/g) || []).length, 2, 'en lineas.html solo la página del PDF y firmaAchicada');
  assert.match(read('src/html/js/componentes/firma.html'), /Imagen\.reducir\(elegido, \{ ancho: 1200, calidad: 0\.85 \}\)/);
  assert.match(read('src/html/js/lineas.html'), /Imagen\.reducir\(archivo, \{ lado: maxDim, calidad: 0\.82 \}\)/);
});

test('lo que repetían los servicios de una hoja vive en HojaServicio, no en otra copia', () => {
  // Leer/escribir una hoja con su permiso, caché, fechas y archivos: src/utils/HojaServicio.gs.
  // Líneas (services/lineas/) todavía tiene su propia capa (LineasDatos) y queda fuera.
  const dir = path.join(root, 'src/services');
  const servicios = fs.readdirSync(dir).filter((a) => a.endsWith('.gs'));
  const PROHIBIDO = [
    [/function fechaISO_\(/, 'su propio fechaISO_ (HojaServicio.fechaISO)'],
    [/function fechaDesdeInput_\(/, 'su propio fechaDesdeInput_ (HojaServicio.fechaObligatoria)'],
    [/function renombrar\w*_\(/, 'su propio renombrar*_ (HojaServicio.renombrarArchivo / renombrarRuta, o `archivos` en la definición)'],
    [/function subirArchivoEn_\(|Utilities\.base64Decode\(base64Data\)/, 'su propia subida a Drive (HojaServicio.subirArchivo)'],
    [/SheetUtils\.remove\(/, 'SheetUtils.remove a mano (HojaServicio.eliminar, que además respeta Relaciones)'],
  ];
  // ListasService guarda catálogos (no la lista de un módulo) con su propio tiempo de vida,
  // CapitalHumano el de colaboradores (una persona por nombre+departamento, sin permiso de módulo)
  // y PermisosService las reglas y personas que revisa en cada llamada (no es un módulo: es el permiso);
  // DatosConectados, lo conectado desde la pantalla, que Relaciones lee en cada propagación (es configuración);
  // AdquisicionVehicularService, el índice propio de Adquisición Vehicular (AdquisicionVehicularIndice.gs lo
  // llena) -- no es la lista de un módulo, es una búsqueda por serie; y TemporadaService la ofrenda de Día
  // de Muertos (no es un módulo: cualquiera con sesión enciende su vela); Marcas, la marca de cada módulo (MODULOS) y de
  // cada persona (CI / Flotillas, 4-nov): es configuración de lo que se ve, no la lista de un módulo
  const CON_CACHE_PROPIA = ['ListasService.gs', 'CapitalHumano.gs', 'PermisosService.gs', 'DatosConectados.gs', 'AdquisicionVehicularService.gs', 'TemporadaService.gs', 'Marcas.gs'];
  const problemas = [];
  servicios.forEach((a) => {
    const texto = read('src/services/' + a);
    PROHIBIDO.forEach(([re, que]) => { if (re.test(texto)) problemas.push(a + ': ' + que); });
    if (/CacheHojas\.recordar\(/.test(texto) && !CON_CACHE_PROPIA.includes(a)) problemas.push(a + ': CacheHojas.recordar a mano (HojaServicio.listar)');
  });
  assert.deepEqual(problemas, []);
  // HojaServicio corre en el servidor: lo carga Apps Script solo, pero sus pruebas tienen que estar en npm test
  corre('hoja-servicio');
});

test('toda escritura de una hoja pasa por SheetUtils (sus primitivas: ahí se conecta la bitácora)', () => {
  // 28-oct (homologación 8): agregarFilas, cambiarCeldas, borrarFilas, reemplazarFilas, cambiarColumna, asegurarPestana…
  // avisan a la caché y al enganche de la bitácora (Bitacora.anotar). Escribir a mano se salta las dos cosas.
  // Scripts que corre un editor (no la app): las migraciones, el arranque y la lectura de INE (solo en un DEV,
  // pestañas de análisis que se rehacen completas)
  const EDITOR = /^src\/((Migracion\w*|SetupInicial)\.gs|services\/lineas\/LineasIne(Lectura|Nucos)\.gs)$/;
  // Ya no queda ninguno (10-nov): Help Desk, Inspecciones y Vehículos se pasaron al integrar la rama de Jorge
  const QUEDAN = {};   // solo puede encoger
  const ESCRIBE = /\.(setValues?|appendRow|insertRows?(After|Before)?|deleteRows?|deleteColumns?|clearContents?|insertSheet|deleteSheet)\(|\.getRangeList\([^)]*\)\.setValue|Sheets\.Spreadsheets\.Values\.(update|batchUpdate|append|clear|batchClear)\(|sheetsApi\(['"]\/values:batchUpdate/;
  // Un renglón con «// fuera del sistema» escribe en un libro que NO es del sistema (la lista privada de temporales,
  // con contraseñas): a propósito no pasa por SheetUtils ni por la bitácora
  const sinComentarios = (s) => s.replace(/^.*\/\/ fuera del sistema.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  // Bitacora.gs escribe SU libro (la bitácora no se anota a sí misma): el único otro lugar que escribe hojas
  const con = filesBelow(path.join(root, 'src')).filter((f) => f.endsWith('.gs'))
    .map((f) => path.relative(root, f).replace(/\\/g, '/'))
    .filter((f) => f !== 'src/utils/SheetUtils.gs' && f !== 'src/services/Bitacora.gs' && !EDITOR.test(f) && ESCRIBE.test(sinComentarios(read(f))));
  assert.deepEqual(con.filter((f) => !QUEDAN[f]), [],
    'escribe con SheetUtils (tabla + agregarFilas / cambiarCeldas / borrarFilas / reemplazarFilas / cambiarColumna / asegurarPestana…): ahí se conecta la bitácora');
  assert.deepEqual(Object.keys(QUEDAN).filter((f) => !con.includes(f)), [], 'este ya escribe por SheetUtils: quitarlo de QUEDAN');
  corre('sheet-utils-primitivas');
});

test('toda escritura en Drive pasa por DriveUtils (sus primitivas avisan a la bitácora)', () => {
  // 28-oct: crearArchivo, crearCarpeta, mover, renombrar, copiar, aPapelera, cambiarContenido y las de la API
  // (crearConApi, copiarConApi, reemplazarConApi). Lo temporal (copias de plantillas y de OCR) va con { temporal: true }.
  const EDITOR = /^src\/((Migracion\w*|SetupInicial)\.gs|services\/lineas\/LineasIne(Lectura|Nucos)\.gs)$/;
  // Ya no queda ninguno (10-nov): Adherente, Arqueos y Responsiva vehicular se pasaron al integrar la rama de Jorge
  const QUEDAN = {};   // solo puede encoger
  const ESCRIBE = /\.(createFile|makeCopy|setTrashed|moveTo|createFolder|setContent)\(|Drive\.Files\.(create|update|copy|remove|delete|insert)\(/;
  const sinComentarios = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const con = filesBelow(path.join(root, 'src')).filter((f) => f.endsWith('.gs'))
    .map((f) => path.relative(root, f).replace(/\\/g, '/'))
    .filter((f) => f !== 'src/utils/DriveUtils.gs' && f !== 'src/services/Bitacora.gs' && !EDITOR.test(f) && ESCRIBE.test(sinComentarios(read(f))));
  assert.deepEqual(con.filter((f) => !QUEDAN[f]), [],
    'escribe en Drive con DriveUtils (crearArchivo / crearCarpeta / mover / renombrar / copiar / aPapelera…): ahí se conecta la bitácora');
  assert.deepEqual(Object.keys(QUEDAN).filter((f) => !con.includes(f)), [], 'este ya escribe por DriveUtils: quitarlo de QUEDAN');
});

test('el candado del script se pide solo con Candado.con (reentrante), y SheetUtils escribe solo lo que cambia', () => {
  // waitLock() no es reentrante: un getScriptLock suelto no sabe que su hilo ya tiene el candado, y lo que llama
  // adentro (SheetUtils.update, HojaServicio.actualizar…) se colgaba hasta el timeout (docs/homologacion-codigo.md, fase 1)
  const sueltos = filesBelow(path.join(root, 'src'))
    .filter((f) => f.endsWith('.gs') && !f.replace(/\\/g, '/').endsWith('utils/Candado.gs'))
    .filter((f) => /LockService\.get(Script|Document|User)Lock\(/.test(fs.readFileSync(f, 'utf8').replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, '')))
    .map((f) => path.relative(root, f).replace(/\\/g, '/'));
  assert.deepEqual(sueltos, [], 'Usa Candado.con(() => { … }) (src/utils/Candado.gs)');
  corre('candado');

  // update: busca el renglón bajo el candado y escribe solo las columnas del cambio (no el renglón completo, que
  // pisaba lo que otro cambió y convertía fórmulas en valores)
  const su = read('src/utils/SheetUtils.gs');
  const funcion = (nombre) => new RegExp('function ' + nombre + '\\([\\s\\S]*?\\r?\\n  }\\r?\\n').exec(su)[0];
  assert.match(funcion('update'), /Candado\.con\(/);
  // 28-oct: escribe con la primitiva cambiarCeldas (la de todos), que escribe por tramos solo las celdas del cambio
  assert.match(funcion('update'), /cambiarCeldas\(/);
  assert.doesNotMatch(funcion('update'), /objectToRow_\(|setValues\(\[row\]\)/);
  assert.match(funcion('escribirConHoja_'), /escribirColumnas_\(/);
  assert.doesNotMatch(funcion('cambiarCeldas'), /objectToRow_\(/);
  assert.match(funcion('remove'), /Candado\.con\(/);
});

test('la pantalla escribe fechas, montos y texto seguro con Formato (componentes/formato.html), sin otra copia', () => {
  // Había ~20 copias de esc y una forma de fecha por módulo (docs/homologacion-codigo.md, fase 2). Un formato nuevo
  // va en formato.html (con su prueba en tests/formato.test.js); en el módulo, a lo más un alias: const esc = Formato.esc
  const COPIAS = [
    [/['"]&amp;['"]/, 'escapar HTML a mano → Formato.esc'],
    [/\.normalize\(['"]NFD['"]\)/, 'quitar acentos a mano → Formato.normal / normalAlineado'],
    [/\.toLocale(Date|Time)?String\(/, 'fecha o número con toLocale… → Formato.fecha / fechaHora / hora / fechaTexto / moneda / miles'],
    [/padStart\(2, ['"]0['"]\)/, 'armar una fecha a mano → Formato.dia / fecha / hora'],
  ];
  const fuera = [];
  filesBelow(path.join(root, 'src', 'html')).filter((f) => f.endsWith('.html'))
    .filter((f) => !f.replace(/\\/g, '/').endsWith('componentes/formato.html'))
    .forEach((f) => {
      const texto = fs.readFileSync(f, 'utf8');
      for (const m of texto.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)) {
        m[1].split('\n').forEach((linea, i) => COPIAS.forEach(([re, porque]) => {
          if (re.test(linea)) fuera.push(path.relative(root, f).replace(/\\/g, '/') + ': ' + linea.trim().slice(0, 90) + '  (' + porque + ')');
        }));
      }
    });
  assert.deepEqual(fuera, []);

  const index = read('src/html/Index.html');
  const pos = (archivo) => index.indexOf("include('html/js/" + archivo + "')");
  assert.ok(pos('componentes/formato') > 0, 'Index.html incluye componentes/formato');
  ['api', 'componentes/pantalla', 'app', 'componentes/datatable'].forEach((a) =>
    assert.ok(pos('componentes/formato') < pos(a), 'formato va antes que ' + a));
  assert.ok(pos('componentes/formato') < index.indexOf("include('html/notificaciones')"), 'formato va antes que notificaciones');
  corre('formato');
});

test('letra, esquinas y colores de la pantalla salen de la escala de styles.html (--texto-*, --radio-*, --tono-*)', () => {
  // Había 27 tamaños de letra y 19 radios distintos, y los colores de estatus escritos en el JS no se aclaraban en
  // modo oscuro (docs/homologacion-codigo.md, fase 3). Lo decorativo sí puede ir en px: letra de 36px o más
  // (números de portada) y esquinas de 2px o menos (y 999px / 50%, píldoras y círculos).
  const css = read('src/html/styles.html');
  ['2xs', 'xs', 's', 'm', 'l', 'xl', '2xl', '3xl'].forEach((p) => assert.match(css, new RegExp('--texto-' + p + ': ')));
  ['xs', 's', 'm', 'l', 'xl', '2xl'].forEach((p) => assert.match(css, new RegExp('--radio-' + p + ': ')));
  const tonos = [...css.matchAll(/--tono-([a-z-]+): #/g)].map((m) => m[1]);
  const claro = tonos.slice(0, tonos.length / 2);
  assert.deepEqual(tonos.slice(tonos.length / 2), claro, 'cada --tono- tiene su color para modo oscuro');

  const PAGINA_APARTE = ['FirmaExterna.html'];   // no incluye styles.html
  // Colores que no son de la pantalla: gráficas (Chart.js no lee variables), tinta de los lienzos, la firma sobre
  // blanco, la herramienta de medir y la ventana nueva que abre Líneas mientras busca un documento
  const COLOR_FIJO = ['app-panorama-cajachica.html', 'app-panorama-vehiculos.html', 'app-panorama-uber.html', 'componentes/lienzo.html',
    'modulos/inspecciones.html', 'componentes/campos-hoja.html', 'lineas-medidor.html'];
  const COLOR = /(?:^|[\s;"'{])(color|background(?:-color)?|border(?:-color)?)\s*:\s*['"]?#[0-9a-f]{3,8}\b/i;
  const fuera = [];
  filesBelow(path.join(root, 'src', 'html')).filter((f) => f.endsWith('.html'))
    .filter((f) => !PAGINA_APARTE.includes(path.basename(f)))
    .forEach((f) => {
      const rel = path.relative(path.join(root, 'src', 'html'), f).replace(/\\/g, '/');
      const texto = fs.readFileSync(f, 'utf8');
      for (const m of texto.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)) {
        if (Number(m[1]) < 36) fuera.push(rel + ': font-size ' + m[1] + 'px → var(--texto-…)');
      }
      for (const m of texto.matchAll(/border(?:-(?:top|bottom)-(?:left|right))?-radius:\s*([^;"'`}\n]+)/g)) {
        if (/calc\(/.test(m[1])) continue;
        for (const px of m[1].matchAll(/(\d+(?:\.\d+)?)px/g)) {
          if (Number(px[1]) > 2 && Number(px[1]) < 999) fuera.push(rel + ': border-radius ' + px[1] + 'px → var(--radio-…)');
        }
      }
      if (COLOR_FIJO.some((c) => rel.endsWith(c))) return;
      for (const s of texto.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)) {
        s[1].split('\n').forEach((linea) => {
          if (COLOR.test(linea) && !/ventana\.document/.test(linea)) fuera.push(rel + ': ' + linea.trim().slice(0, 80) + ' → var(--tono-…)');
        });
      }
    });
  assert.deepEqual(fuera, []);
});

test('la página de un registro se arma con Ficha (migas y encabezado) y Tabs, en todos los módulos', () => {
  // Vehículos, Caja Chica, Usuarios y permisos y Líneas armaban cada uno su encabezado con las clases de Líneas
  // (ln-detalle-header, ln-migas, ln-resumen-rapido) y su CSS vivía en lineas-estilos.html (fase 4b)
  const fuera = [];
  filesBelow(path.join(root, 'src', 'html')).filter((f) => f.endsWith('.html'))
    .filter((f) => !f.replace(/\\/g, '/').endsWith('componentes/ficha.html'))
    .forEach((f) => fs.readFileSync(f, 'utf8').split('\n').forEach((linea) => {
      if (/ln-detalle-(header|icono|titulo|botones|sub)\b|ln-migas|ln-miga-|ln-resumen-rapido|ficha-encabezado"|class="ficha-migas/.test(linea)) {
        fuera.push(path.relative(root, f).replace(/\\/g, '/') + ': ' + linea.trim().slice(0, 80));
      }
    }));
  assert.deepEqual(fuera, [], 'Usa Ficha.migas / Ficha.encabezado (componentes/ficha.html)');
  const usa = (archivo, n) => assert.ok((read(archivo).match(/Ficha\.encabezado\(/g) || []).length >= n, archivo + ' usa Ficha.encabezado');
  usa('src/html/js/app-vehiculos-ficha.html', 1);
  usa('src/html/js/app-cajachica.html', 1);
  usa('src/html/js/app-permisos.html', 3);
  usa('src/html/js/lineas-telefonicas-ficha.html', 1);
  corre('ficha');
  const index = read('src/html/Index.html');
  assert.ok(index.indexOf("include('html/js/componentes/tabs')") < index.indexOf("include('html/js/componentes/ficha')"));
});

test('el índice de Líneas es una lista como las demás: copia sin PIN, huella y vigía (fase 5.2b)', () => {
  const lineas = LINEAS;
  // Por la caché común, nunca por su cuenta en localStorage
  assert.match(lineas, /callServerListaCacheada\('apiLineasIndice', state\.token\)/);
  assert.doesNotMatch(lineas, /localStorage\.(get|set)Item\(LLAVE_INDICE|llamar\('apiLineasIndice'/);
  // La copia guardada va sin los PIN (tests/listas-cliente.test.js prueba que no quedan en el navegador)
  assert.match(lineas, /guardarListaLimpia\('apiLineasIndice', sinSecretos_\);/);
  assert.match(read('src/html/js/api.html'), /const guardable = limpiar \? limpiar\(valor\) : valor;/);
  // La huella: el servidor la da aunque responda de su caché, y apiListaConHuella acepta el índice
  const repo = read('src/services/lineas/LineasRepo.gs');
  assert.match(repo, /function indice\(forzar\) \{\s+const inicio = Date\.now\(\);\s+huellaIndice_\(\);/);
  assert.match(read('src/ClientApi.gs'), /LISTAS_CON_HUELLA_ = [^\n]*\|LineasIndice[|)]/);
  // Lo que llega distinto se vuelve a armar antes de repintar
  assert.match(lineas, /ev\.detail\.fn === 'apiLineasIndice' && memoria\.indice\) pedirIndice_\(\)/);
});

test('el filtro rápido por tipo / clase / estatus es el componente FiltroTipo', () => {
  // Estaba copiado 5 veces (Incidencias, Vehículos, Uber, Caja Chica y Líneas), cada una con su pintar y su marcar (fase 4c)
  const fuera = filesBelow(path.join(root, 'src', 'html')).filter((f) => f.endsWith('.html'))
    .filter((f) => !f.replace(/\\/g, '/').endsWith('componentes/filtro-tipo.html'))
    .filter((f) => /class="filtro-tipo-(item|panel)|\.filtro-tipo-item'|\.filtro-tipo[\w-]*\s*\{/.test(fs.readFileSync(f, 'utf8')))
    .map((f) => path.relative(root, f).replace(/\\/g, '/'));
  assert.deepEqual(fuera.filter((f) => !f.endsWith('lineas-estilos.html')), [], 'Usa FiltroTipo.crear (componentes/filtro-tipo.html)');
  ['src/html/js/app-vehiculos.html', 'src/html/js/app-cajachica.html', 'src/html/js/lineas-telefonicas.html'].forEach((a) => assert.match(read(a), /FiltroTipo\.crear\(/, a));
  corre('filtro-tipo');
});

test('las pestañas son una sola implementación: Tabs (componentes/tabs.html)', () => {
  // Había tres (wireTabsSimple de las vistas, Tabs con otra clase de activa y fichaEnPestanas en app.html y en Líneas),
  // cada una con su marcado (docs/homologacion-codigo.md, fase 4). Ahora: grupo data-tabs, .tabs-lista, .tab-btn[data-tab]
  // con .activa y paneles [data-tab-panel]; una ficha se arma con Tabs.html y se cambia con Tabs.mostrar.
  const VIEJO = [
    [/tabs-simple/, 'tabs-simple → tabs-lista'],
    [/data-ficha-(tab|panel|num)\b/, 'data-ficha-tab/panel → data-tab/data-tab-panel (Tabs.html)'],
    [/\sdata-panel="/, 'data-panel → data-tab-panel'],
    [/wireTabsSimple|fichaEnPestanas/, 'Tabs.iniciar / Tabs.html'],
    [/dataset\.tabPanel/, 'cambiar paneles a mano → Tabs.mostrar'],
    [/tab-btn[^'"]*\bactive\b|\.tab-btn\.active/, 'la pestaña activa es .activa'],
  ];
  const fuera = [];
  filesBelow(path.join(root, 'src', 'html')).filter((f) => f.endsWith('.html'))
    .filter((f) => !f.replace(/\\/g, '/').endsWith('componentes/tabs.html'))
    .forEach((f) => fs.readFileSync(f, 'utf8').split('\n').forEach((linea) => VIEJO.forEach(([re, porque]) => {
      if (re.test(linea)) fuera.push(path.relative(root, f).replace(/\\/g, '/') + ': ' + linea.trim().slice(0, 80) + '  (' + porque + ')');
    })));
  assert.deepEqual(fuera, []);
  corre('tabs');
  const index = read('src/html/Index.html');
  assert.ok(index.indexOf("include('html/js/componentes/formato')") < index.indexOf("include('html/js/componentes/tabs')"));
  // montarVista suelta las pestañas de la vista anterior (Tabs.iniciar sobre #view-container)
  assert.match(APP, /container\.removeAttribute\('data-tabs'\);/);
});

test('cada vista es una sola entrada (NAV_GRUPOS / VISTAS_FUERA_DEL_MENU) y todo lo que nombra existe', () => {
  const app = APP;
  const index = read('src/html/Index.html');
  const arreglo = (nombre) => new Function('return ' + new RegExp(`const ${nombre} = (\\[[\\s\\S]*?\\n  \\]);`).exec(app)[1])();
  const entradas = [];
  arreglo('NAV_GRUPOS').forEach((g) => (g.items || [g]).forEach((e) => entradas.push(e)));
  const fuera = arreglo('VISTAS_FUERA_DEL_MENU');
  entradas.push(...fuera);
  const vistas = entradas.map((e) => e.vista).filter(Boolean);
  assert.deepEqual(vistas.filter((v, i) => vistas.indexOf(v) !== i), [], 'vistas repetidas');

  const plantillas = [...index.matchAll(/include\('(html\/[^']+)'\)/g)].map((m) => read('src/' + m[1] + '.html')).join('\n');
  const js = filesBelow(path.join(root, 'src/html')).filter((f) => f.endsWith('.html')).map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  // El catálogo de verdad (Modulos.gs): todos los nodos (módulos y secciones) y los módulos solos
  const catalogo = {};
  require('vm').runInNewContext(read('src/config/Modulos.gs') + '\n;this.M = Modulos;', catalogo);
  const modulos = catalogo.M.ids();
  const raices = catalogo.M.todos().map((m) => m.id);
  const problemas = [];
  entradas.filter((e) => e.vista).forEach((e) => {
    const quien = e.vista + ': ';
    if (!e.plantilla || !plantillas.includes(`<template id="${e.plantilla}"`)) problemas.push(quien + 'plantilla ' + e.plantilla + ' no está en un archivo incluido en Index.html');
    const init = /=>\s*(?:(\w+)\.)?(\w+)\(/.exec(String(e.init || ''));
    if (!init) problemas.push(quien + 'sin init');
    else {
      if (init[1] && !new RegExp(`(const|let|var) ${init[1]}\\b`).test(js)) problemas.push(quien + init[1] + ' no existe');
      if (!new RegExp(`function ${init[2]}\\(|\\b${init[2]}: `).test(js)) problemas.push(quien + init[2] + ' no existe');
    }
    if (e.requiere && !modulos.includes(e.requiere)) problemas.push(quien + 'requiere ' + e.requiere + ', que no está en Modulos.gs');
    if (!fuera.includes(e) && !e.requiere && !e.libre) problemas.push(quien + 'en el menú sin requiere ni libre');
  });
  // Y al revés: cada MÓDULO de Modulos.gs tiene por dónde entrar (su vista). Las secciones viven
  // dentro de la vista de su módulo (las pestañas de una ficha, Exportar…): no necesitan una propia
  raices.forEach((m) => {
    if (!entradas.some((e) => e.requiere === m)) problemas.push(m + ': módulo sin vista');
  });
  // Cada entrada del menú tiene su propio permiso (14-oct): dos no comparten módulo, salvo las que
  // son parte de otro a propósito. Y `libre` (sin permiso) solo en Help Desk
  // (Cambios de monto y Registrados del Help Desk eran las excepciones: hoy son secciones con su id)
  const COMPARTEN = {};
  entradas.filter((e) => e.vista && e.requiere && !COMPARTEN[e.vista]).forEach((e, _, todas) => {
    const otras = todas.filter((x) => x !== e && x.requiere === e.requiere).map((x) => x.vista);
    if (otras.length) problemas.push(e.vista + ': comparte el permiso ' + e.requiere + ' con ' + otras.join(', '));
  });
  entradas.filter((e) => e.libre && !/^helpdesk/.test(e.vista || e.id || '')).forEach((e) => problemas.push((e.vista || e.id) + ': libre (sin permiso) fuera de Help Desk'));
  assert.deepEqual(problemas, []);

  // navegarA busca la entrada; no vuelve la cadena de if por vista
  const navegar = app.slice(app.indexOf('function navegarA('), app.indexOf('function mostrarSinAcceso('));
  assert.match(navegar, /const destino = vistaDe\(vista\);/);
  assert.doesNotMatch(navegar, /vista === '/);
  assert.doesNotMatch(app, /function moduloDeVista\(/);
});

test('el JS de los .html no tiene "//" dentro de strings (Apps Script lo corta como comentario)', () => {
  const html = filesBelow(path.join(root, 'src')).filter((file) => file.endsWith('.html'));
  const hallazgos = [];
  html.forEach((file) => {
    const source = fs.readFileSync(file, 'utf8');
    for (const match of source.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)) {
      match[1].split('\n').forEach((linea) => {
        const t = linea.trim();
        if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
        if (/['"`][^'"`]*:\/\//.test(linea)) hallazgos.push(path.relative(root, file) + ': ' + t.slice(0, 90));
      });
    }
  });
  assert.deepEqual(hallazgos, []);
});

test('las tablas de Líneas usan el DataTable del sistema con KPIs que filtran', () => {
  const cliente = LINEAS;
  const api = API;
  assert.match(cliente, /DataTable\.crear\(contenedor/);
  assert.equal((cliente.match(/tablaLineas\(\$\('#(ln-tabla-' \+ modulo|lac-tabla|ln-bit-tabla)'?/g) || []).length >= 3, true);
  assert.doesNotMatch(cliente, /class="ln-tabla"><thead id=/);
  assert.match(cliente, /function tilesKpi\(/);
  assert.match(api, /function apiLineasBitacoraTabla[\s\S]*?JSON\.stringify/);
  assert.match(read('src/services/lineas/LineasRepo.gs'), /const MAX_FILAS_TABLA = 5000;/);
  for (const vista of ['lineas-telefonicas', 'lineas-bitacora', 'lineas-accesorios']) {
    const html = read(`src/html/views/lineas/${vista}.html`);
    assert.match(html, /class="page-header"/, vista);
    assert.match(html, /class="stat-row"/, vista);
  }
});

test('las reglas de formato y los íconos son los del AppSheet (flechas, colores y estilos)', () => {
  const lineas = LINEAS;
  const reglas = lineas.slice(lineas.indexOf('const REGLAS_FORMATO'), lineas.indexOf('function estiloAppSheet'));
  // HISTORIAL_REASIGNACIONES: Entrada (verde, fa-angle-double-up) y Salida (rojo, fa-angle-double-down)
  assert.match(reglas, /'Responsable Entrante': \{ '\*': \{ color: 'green', icono: 'chevrons-up', fondo: true \} \}/);
  assert.match(reglas, /'Responsable Saliente': \{ '\*': \{ color: 'red', icono: 'chevrons-down', fondo: true \} \}/);
  // CAMBIOS: ANTES / DESPUES con fa-caret-circle-down / up y negritas
  assert.match(reglas, /'ANTES': \{ '\*': \{ color: 'var\(--tono-cobre\)', icono: 'circle-chevron-down', bold: true, fondo: true \} \}/);
  // en modo claro, el mismo color del AppSheet (styles.html)
  assert.match(read('src/html/styles.html'), /--tono-azul-petroleo: #006699;[\s\S]*--tono-cobre: #b78360;/);
  assert.match(reglas, /'DESPUES': \{ '\*': \{ color: 'themeMainColor', icono: 'circle-chevron-up', bold: true, fondo: true \} \}/);
  // RETRO DE SOLICITUD y SOLICITUD van en cursiva (no negrita); TIPO en negrita y cursiva
  assert.match(reglas, /'SUSPENSION DE LINEA': \{ color: 'orange', tam: 0\.9, italic: true, fondo: true \}/);
  assert.match(reglas, /'FINALIZADO': \{ color: 'green', tam: 0\.9, italic: true, fondo: true \}/);
  assert.match(reglas, /'MODEM': \{ color: 'themeMainColor', icono: 'hard-drive', bold: true, italic: true, fondo: true \}/);
  assert.match(reglas, /'Cargadores': \{ color: 'var\(--tono-azul-petroleo\)', bold: true, italic: true \}/);
  // ESTATUS TEMPORAL (13 días) y View Ref (fa-chevron-circle-right)
  assert.match(lineas, /function usoTemporalVencido\(l\)/);
  assert.match(lineas, /13 \* 24/);
  // (View Ref "Ver línea" era de Reactivación, retirada el 30-sep)
  // Menú con los íconos de las vistas del AppSheet
  const app = APP;
  [['lineas-telefonicas', 'smartphone'], ['accesorios-lineas', 'boxes'], ['cambios-lineas', 'eye']].forEach(([vista, icono]) => {
    assert.match(app, new RegExp(`vista: '${vista}', etiqueta: '[^']+', icono: '${icono}'`), vista);
  });
});

test('los campos de texto libre del AppSheet ahora tienen lista desplegable', () => {
  const reg = read('src/services/lineas/LineasRegistros.gs');
  const cap = read('src/services/lineas/LineasCaptura.gs');
  const repo = read('src/services/lineas/LineasRepo.gs');
  const lineas = LINEAS;
  const control = (src, columna) => {
    const c = columna.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    if (new RegExp(`listaCH\\('${c}'`).test(src)) return 'listaAbierta';   // datos del responsable: listas de Capital Humano
    return (new RegExp(`(?:campo_|\\bed)\\('${c}', '[^']+', '([a-zA-Z]+)'`).exec(src) || [])[1];
  };
  ['NO EMPLEADO', 'RESPONSABLE', 'PUESTO', 'DIRECTOR', 'COLOR'].forEach((c) => assert.equal(control(reg, c), 'listaAbierta', 'LINEAS ' + c));
  // Responsables adicionales (6-oct): número de empleado y nombre, de Capital Humano
  assert.match(reg, /campo\(num, 'No\. de empleado', 'listaAbierta'/);
  assert.match(reg, /campo\(nom, 'Nombre', 'listaAbierta'/);
  assert.doesNotMatch(reg, /RESPONSABLE USA EL EQUIPO|'Quien lo usa'/);
  // Inspección (usuario, 3-oct): el equipo y la línea vienen del registro (fijos); en la responsiva siguen con lista
  const resp = cap.slice(cap.indexOf('function formularioResponsiva_'));
  // Los datos del responsable de la inspección y la responsiva: listas de CH en camposResponsable_ (19-oct)
  ['RESPONSABLE', 'PUESTO', 'DEPARTAMENTO', 'AREA', 'SEDE', 'OFICINA / DESARROLLO', 'JEFE DIRECTO', 'DIRECTOR']
    .forEach((c) => assert.ok(cap.includes("lista('" + c + "', '"), 'responsable ' + c));
  assert.equal(control(cap, 'OTRA'), 'texto', 'inspección OTRA: texto libre (usuario, 4-oct)');
  ['MODELO', 'COMPAÑIA', 'RAZON SOCIAL', 'TIPO'].forEach((c) => assert.equal(control(cap, c), 'texto', 'inspección (fijo) ' + c));
  // Responsiva: modelo e IMEI se corrigen y pasan a la ficha (usuario, 16-oct, L2; del 4 al 16-oct fijos); la línea, fija
  assert.match(resp, /ed\('MODELO', 'Modelo', 'texto', v\('EQUIPO'\)\)/);
  assert.match(resp, /ed\('IMEI', 'IMEI', 'texto', v\('IMEI'\), \{ literal: true \}\)/);
  ['COMPAÑIA', 'RAZON SOCIAL'].forEach((c) => assert.match(resp, new RegExp("deLinea\\('" + c + "'")));
  assert.match(resp, /const deLinea = \(columna, etiqueta, valor\) => ro\(columna, etiqueta, valor\);/);
  assert.equal(control(resp, 'IDENTIFICACION'), 'listaAbierta', 'responsiva IDENTIFICACION: sugiere INE y licencia y se puede escribir (usuario, 4-oct)');
  assert.match(resp, /'IDENTIFICACION', 'Identificación', 'listaAbierta', \{ valor: '', requerido: 'SIEMPRE', opciones: IDENTIFICACIONES \}/);
  // Responsiva: una sola fecha como la inspección (usuario, 4-oct); DIA, MES y AÑO ya no se capturan
  assert.equal(control(resp, 'FECHA RESPONSIVA'), 'fechaHora', 'responsiva FECHA RESPONSIVA');
  ['DIA', 'MES', 'AÑO'].forEach((c) => assert.equal(control(resp, c), undefined, 'responsiva sin ' + c));
  assert.match(repo, /catalogos_telefonia_v9/);
  // Reestructura (§3): los datos del responsable salen solo de Capital Humano (personas activas)
  ['sedes', 'areas', 'oficinas', 'puestos', 'jefes', 'directores'].forEach((k) => assert.match(repo, new RegExp(k + ": unicos\\(ch, '")));
  assert.match(repo, /CapitalHumano\.conBajasRecientes\(\)/);
  assert.match(repo, /indice_colaboradores_v8/);
  // "Agregar 'x'": lo tecleado sin elegirlo no se guarda, y solo en los datos del responsable
  const cbx = read('src/html/js/componentes/combobox.html');
  assert.match(cbx, /agregar: false/);
  assert.match(cbx, /Agregar “/);
  assert.match(cbx, /function revisarAlSalir\(\)/);
  assert.match(lineas, /agregar: e\.control === 'listaAbierta' && !e\.soloLista,/);
  // Autollenado con lo que dice CH (correo empresarial a la cuenta de Google)
  assert.match(reg, /'CUENTA GOOGLE': 'correo'/);
  assert.match(cap, /'JEFE DIRECTO': 'jefe', 'DIRECTOR': 'director', 'CORREO': 'correo'/);
  // Abreviaturas confirmadas: se guarda como CH y se muestra completo
  const util = read('src/services/lineas/LineasUtil.gs');
  assert.match(util, /'QRO': 'QUERETARO', 'SLP': 'SAN LUIS POTOSI', 'EDO\. MEXICO': 'ESTADO DE MEXICO'/);
  // En oficinas la abreviatura va dentro del nombre ("CARRANZA SLP"); las claves como CMSLP no se tocan (3-oct)
  assert.match(util, /'OFICINA\/DESARROLLO': \{ 'AGS': 'AGUASCALIENTES', 'MTY': 'MONTERREY', 'SLP': 'SAN LUIS POTOSI' \}/);
  const U = new Function(util + '; return LineasUtil;')();
  assert.equal(U.mostrarCH('OFICINA / DESARROLLO', 'CARRANZA SLP'), 'CARRANZA SAN LUIS POTOSI');
  assert.equal(U.mostrarCH('OFICINA/DESARROLLO', 'CALZADA DEL VALLE - MTY'), 'CALZADA DEL VALLE - MONTERREY');
  assert.equal(U.mostrarCH('OFICINA/DESARROLLO', 'AGS'), 'AGUASCALIENTES');
  ['CMSLP', 'CDMAGS.OC5', 'TX.MTY', 'CMSLP.OC3'].forEach((v) => assert.equal(U.mostrarCH('OFICINA/DESARROLLO', v), v));
  assert.equal(U.guardarCH('OFICINA / DESARROLLO', 'CARRANZA SAN LUIS POTOSI'), 'CARRANZA SLP');
  assert.equal(U.guardarCH('SEDE', 'QUERETARO'), 'QRO');
  assert.equal(U.mostrarCH('DEPARTAMENTO', 'ADMINISTRACION DE OFICINAS'), 'ADMINISTRACION DE OFICINAS');
  assert.match(read('src/services/lineas/LineasDatos.gs'), /LineasUtil\.mostrarCH\(h, v\)/);
  ['colores', 'puestos', 'jefes', 'directores', 'otrasApps', 'identificaciones', 'motivosDesecho'].forEach((k) => assert.match(repo, new RegExp(k + ': ')));
  // El navegador completa personas / números y copia los datos de la persona elegida
  assert.match(lineas, /function opcionesSugeridas\(tipo\)/);
  assert.match(lineas, /if \(e\.autollenar && opcion && opcion\.datos\)/);
  assert.match(lineas, /activarCombosEn\(cuerpo, captura\.contexto\.formulario\);/);
  // Accesorios: listas en el alta y sin duplicados
  assert.match(lineas, /Combobox\.crear\(\$\('#lac-marca', raiz\)/);
  assert.match(read('src/services/lineas/LineasAccesorios.gs'), /Ese artículo ya existe/);
});

test('todos los módulos tienen KPIs con línea lateral', () => {
  const lineas = LINEAS;
  const estilos = read('src/html/lineas-estilos.html');
  // La franja de color la da el .stat-tile global (styles.html); Líneas ya no trae la suya (jorge, 25-sep)
  assert.doesNotMatch(estilos, /\.ln-modulo \.stat-tile::before \{/);
  assert.match(read('src/html/styles.html'), /\.stat-tile-ok \{ border-left-color: var\(--color-success\); \}/);
  assert.match(read('src/html/views/lineas/lineas-gestion-activos.html'), /id="lnga-kpis"/);
  assert.match(lineas, /etiqueta: 'Sin activos'/);
  assert.match(lineas, /etiqueta: 'Sin stock'/);
  assert.match(lineas, /etiqueta: 'Cambios de estatus'/);
  assert.doesNotMatch(lineas, /Detalles para copiar|se escriben aquí antes de copiar/);
});

test('experiencia de uso: menú en celular, ficha en pestañas y formularios por pasos', () => {
  const index = read('src/html/Index.html');
  const movil = read('src/html/shell-movil.html');
  const lineas = LINEAS;
  const estilos = read('src/html/lineas-estilos.html');
  // Menú en celular y tableta: archivo aparte, incluido al final, con los cortes del sistema (Pantalla)
  assert.match(index, /include\('html\/shell-movil'\)/);
  assert.match(movil, /@media \(max-width: 1024px\)/);
  assert.match(movil, /Pantalla\.alCambiar\(/);
  assert.match(movil, /shell-menu-abierto/);
  // Panel cerrado = fuera del foco del teclado
  assert.match(movil, /sidebar\.inert = Pantalla\.esAngosta\(\) && !abierto\(\)/);
  // Tema, color, letra y la temporada: un solo engrane en la barra (componentes/apariencia.html),
  // también en celular; ya no hay sol/luna en la barra ni la flor de la temporada
  assert.match(index, /class="ap-boton"/);
  assert.ok(index.indexOf("include('html/js/componentes/pantalla')") < index.indexOf("include('html/js/componentes/apariencia')"), 'Apariencia va después de Pantalla');
  assert.ok(index.indexOf("include('html/js/componentes/apariencia')") < index.indexOf("include('html/js/app')"), 'Apariencia va antes de app');
  assert.doesNotMatch(index, /topbar-theme-toggle/);
  assert.doesNotMatch(movil, /shell-tema-panel/);
  assert.doesNotMatch(read('src/html/temporada.html'), /dm-interruptor/);
  // La temporada: un núcleo (cuál abrió el ADMIN, el engrane) y cada una en su archivo, registrada en él
  const nucleo = read('src/html/temporada.html');
  assert.match(nucleo, /return \{ registrar, servidor: actual, aplicarCuerpo, aplicar, opciones, mensajesCarga, pedirLetra \};/);
  ['muertos', 'navidad'].forEach((t) => {
    const f = read('src/html/temporada-' + t + '.html');
    assert.match(f, new RegExp("Temporada\\.registrar\\('" + t + "', \\{"), t + ' se registra en el núcleo');
    assert.doesNotMatch(f, /new MutationObserver\(\(registros\) => \{ revisarExitos/, t + ': la página la observa el núcleo, no cada temporada');
    assert.doesNotMatch(f, /apiTemporadaGuardar/, t + ': abrirla para todos es del núcleo');
    assert.ok(index.indexOf("include('html/temporada')") < index.indexOf("include('html/temporada-" + t + "')"), 'el núcleo va antes de ' + t);
    assert.match(read('src/services/TemporadaService.gs'), new RegExp("VALIDAS = \\[[^\\]]*'" + t + "'"), t + ' es una temporada válida en el servidor');
  });
  // El usuario y salir, al pie del menú lateral (13-oct): lleva a Mi perfil; ya no en la barra de arriba
  const pie = index.slice(index.indexOf('<nav id="sidebar"'), index.indexOf('</nav>'));
  assert.match(pie, /class="nav-item sidebar-usuario-tarjeta" data-view="mi-perfil"/);
  assert.match(pie, /id="user-avatar"/);
  assert.match(pie, /id="btn-logout"/);
  assert.doesNotMatch(index, /topbar-user-menu/);
  assert.ok(index.indexOf("include('html/js/app-perfil')") < index.indexOf("include('html/js/app')"), 'app-perfil antes de app: render() pinta el puesto');
  // Mi perfil es de quien entró: nunca regresa SALT ni PASSWORD_HASH, y no se adivina entre homónimos
  const usuarios = read('src/services/UsuariosService.gs');
  const perfil = usuarios.slice(usuarios.indexOf('function miPerfil('), usuarios.indexOf('return { listar'));
  assert.doesNotMatch(perfil, /SALT|PASSWORD_HASH|\.\.\.usuario/);
  assert.match(perfil, /porNombre\.length === 1 \? porNombre\[0\] : null/);
  // Ficha: resumen rápido + pestañas; Documentos con indicadores y tabla, como Historial
  assert.match(lineas, /function pestanasFicha\(general, conDocumentos\) \{[\s\S]*?return Tabs\.html\(\[/);
  assert.match(lineas, /return Ficha\.encabezado\(\{ icono: ico, tituloHtml: titulo/);
  assert.match(lineas, /function pintarDocumentos\(cont, inspecciones, responsivas, id, vista\)/);
  // Formularios por pasos con el mismo marcado del componente Formulario
  const pasos = lineas.slice(lineas.indexOf('const PASOS_FORMULARIO'), lineas.indexOf('function repartirEnPasos'));
  ['INSPECCION', 'RESPONSIVA', 'REGISTRO_EQUIPO', 'REGISTRO_LINEA', 'SOLICITUD'].forEach((k) => assert.ok(pasos.includes(k + ': ['), k));
  // El indicador y la navegación son el componente Pasos, igual que en Formulario (fase 5.6)
  assert.match(lineas, /Pasos\.htmlChips\(pasos\.map\(\(p\) => esc\(p\.titulo\)\)\)/);
  assert.match(lineas, /const nav = Pasos\.navegar\(\{/);
  assert.match(lineas, /Formulario\.marcarError\(campo, x\.msg\)/);
  assert.match(lineas, /function activarPasos\(cont, cfg\)/);
  assert.match(lineas, /function marcarErroresEn\(cuerpo, errores\)/);
  assert.match(lineas, /libre: !!id/);
  // Repartir en pasos conserva el orden del AppSheet
  const cuerpo = lineas.slice(lineas.indexOf('function repartirEnPasos'), lineas.indexOf('/** Indicador de pasos'));
  const repartir = new Function(cuerpo + '\nreturn repartirEnPasos;')();
  const grupos = repartir([{ tipo: 'campo', columna: 'A' }, { tipo: 'campo', columna: 'B' }, { tipo: 'titulo', texto: 'S' }, { tipo: 'campo', columna: 'C' }],
    [{ desde: 'A' }, { desde: 'titulo:S' }]);
  assert.deepEqual(grupos.map((g) => g.map((e) => e.columna || e.texto)), [['A', 'B'], ['C']]);
  // En celular el modal ocupa la pantalla y el formulario desplaza con el pie a la vista
  assert.match(estilos, /height: 100dvh/);
  assert.match(estilos, /\.ln-captura-modal \.modal-form-scroll, #ln-op-modal \.modal-form-scroll \{ max-height: none; flex: 1 1 auto; min-height: 0; overflow-y: auto; \}/);
  assert.match(lineas, /Pantalla\.esCelular\(\) \? 'tarjetas' : 'tabla'/);
});

test('inspección y responsiva: bloqueo en lista, firmas del sistema, acomodo, fotos y estatus', () => {
  const lineas = LINEAS;
  const app = APP;
  // Bloqueo: una lista decide PIN / patrón / contraseña y el valor sigue yendo en PIN EQUIPO
  assert.match(lineas, /const OPCIONES_BLOQUEO = \['PIN', 'PATRÓN', 'CONTRASEÑA', 'SIN BLOQUEO'\];/);
  assert.match(lineas, /if \(t === 'PATRÓN'\) input\.value = 'PATRON';/);
  assert.match(lineas, /el\.hasAttribute\('data-virtual'\)/);
  // Firmas: componente Firma del sistema, con el nombre de quien firma y ajuste al mostrarse el paso
  assert.match(lineas, /Firma\.crear\(contenedor, \{ nombre: nombre \|\| '', marca: 'Firma aquí con el dedo' \}\)/);
  assert.match(lineas, /'FIRMA RESPONSABLE': 'RESPONSABLE'/);
  assert.match(lineas, /alMostrar: \(\) => Object\.keys\(captura\.firmas\)/);
  assert.doesNotMatch(lineas, /function activarFirma\(/);
  assert.match(lineas, /\{ acomodar: true \}/);
  // Fotos: opcionales, cámara o galería, y también después de guardar la inspección
  assert.match(lineas, /function htmlSubirFotos\(prefijo, nota\)/);
  assert.match(lineas, /apiLineasFotosInspeccion', id, 'preparar'/);
  // `externa`: inspección de NUCOS (solo lectura) cuyas fotos nuevas van a una carpeta de la app (30-sep)
  assert.match(read('src/services/lineas/LineasCaptura.gs'), /function fotosInspeccion\(id, accion, correo, externa\)/);
  // La carpeta de Drive se crea al subir la primera foto o al guardar, no al abrir
  assert.match(lineas, /function asegurarCarpeta\(\)/);
  assert.doesNotMatch(lineas, /Promise\.all\(\[pedirContexto, llamar\('apiLineasPrepararEvidencia'/);
  // Sin «¿Qué pasó?» ni «Cambiar estatus» (usuario, 4-oct): los estatus se cambian en Editar
  assert.doesNotMatch(lineas, /abrirQuePaso|abrirCambioEstatus|texto: 'Cambiar estatus'/);
  assert.doesNotMatch(read('src/services/lineas/LineasRegistros.gs'), /function cambiarEstatus\(/);
  assert.doesNotMatch(API, /apiLineasCambiarEstatus/);
  // Velocidad: sin esperas fijas largas y con datos en memoria
  assert.match(app, /\}, 180\);/);
  assert.doesNotMatch(app, /\}, 2500\);/);
  assert.match(lineas, /memoria\.tablas\[clave\] = texto;/);
  // Los catálogos de Líneas como los de todos (fase 5.2a): callServerCacheado, sin su propia memoria con vigencia
  assert.match(lineas, /const cargarCatalogos = \(forzar\) => catalogoLineas_\('apiLineasCatalogos', forzar\);/);
  assert.match(lineas, /return callServerCacheado\(fn, state\.token, \.\.\.version\);/);
  assert.doesNotMatch(lineas, /VIGENCIA_CATALOGO_MS|catalogosPendientes|colaboradoresPendientes|accesoriosPendientes/);
  // PDF: toda firma recortada cabe en 90 × 40 (usuario, 9-nov: el punto medio de 115 × 50 y 65 × 30, para todas)
  assert.match(read('src/services/lineas/LineasPdf.gs'), /Math\.min\(1, FIRMA_ANCHO \/ ancho, FIRMA_ALTO \/ alto\)/);
});

test('la sección de fotos de la inspección no se oculta con las condiciones del AppSheet', () => {
  const lineas = LINEAS;
  assert.doesNotMatch(lineas, /\.ln-af-seccion'\)\.forEach\(/);
  assert.match(lineas, /#ln-captura-cuerpo \.ln-af-seccion:not\(\.ln-af-extra\)'\)\.forEach\(/);
});

test('Exportar a Excel descarga la base completa del módulo, no solo lo que se ve', () => {
  const lineas = LINEAS;
  // Todas las tablas de módulo usan la base completa; el historial de una ficha sigue exportando lo filtrado
  assert.match(lineas, /exportar: exportarBase\('INVENTARIO', /);
  assert.match(lineas, /exportar: exportarBase\('ACCESORIOS', /);
  assert.equal((lineas.match(/exportar: exportarBase\(tipo, cfg\.titulo\)/g) || []).length, 1);
  assert.doesNotMatch(lineas, /exportar: \{ nombreArchivo: (cfg\.|'Inventario)/);
  assert.match(lineas, /DecompressionStream\('gzip'\)/);
  const dt = read('src/html/js/componentes/datatable.html');
  assert.match(dt, /if \(typeof cfg\.exportar\.descargar === 'function'\) return exportarConDescarga\(boton\);/);
  const xl = read('src/html/js/componentes/exportar-excel.html');
  assert.match(xl, /return \{ descargar, descargarLibro[,\s\w]*\};/);
  assert.match(API, /function apiLineasExportarBase\(token, modulo, comprimir\)/);

  // Servidor: todas las filas y columnas, tipos para Excel y secretos ocultos si no es ADMIN
  const fecha = (s) => new Date(s);
  const valores = [
    ['A1', 350000000000001, 'PIN EQUIPO', '1234', '5678', fecha('2026-09-24T00:00:00'), fecha('2026-09-24T10:30:00'), 3],
    ['', '', '', '', '', '', '', ''],
    ['A2', 350000000000002, 'RESPONSABLE', 'ANA', 'LUIS', fecha('2026-09-25T00:00:00'), fecha('2026-09-25T08:05:00'), 7],
  ];
  const encabezados = ['ID', 'IMEI', 'CAMPO', 'ANTES', 'DESPUES', 'FECHA', 'FECHA ACTUALIZACION', 'CANTIDAD'];
  const hoja = { getLastRow: () => valores.length + 1, getRange: () => ({ getValues: () => valores }) };
  const LineasDatos = { existeTabla: () => true, zona: () => 'X', tablaFresca: () => ({ encabezados, hoja }) };
  const pad = (n) => String(n).padStart(2, '0');
  const Utilities = {
    formatDate: (d, z, f) => f
      .replace('yyyy', d.getFullYear()).replace('MM', pad(d.getMonth() + 1)).replace('dd', pad(d.getDate()))
      .replace('HH', pad(d.getHours())).replace('mm', pad(d.getMinutes())).replace('ss', pad(d.getSeconds())).replace(/'/g, ''),
  };
  const LineasRepo = { TAB: { LINEAS: 'L', CAMBIOS: 'C', REASIG: 'R', DESECHO: 'D', REACTIVACION: 'RA', SOLICITUD: 'S' } };
  const LineasUtil = { nucoVisible: (v) => String(v).trim().padStart(4, '0') };
  const mod = new Function('LineasDatos', 'Utilities', 'LineasRepo', 'LineasUtil', read('src/services/lineas/LineasExportar.gs') + '\nreturn LineasExportar;')(LineasDatos, Utilities, LineasRepo, LineasUtil);
  const operador = mod.baseCompleta('CAMBIOS', false).hojas[0];
  assert.deepEqual(operador.columnas.map((c) => c.tipo), ['texto', 'texto', 'texto', 'texto', 'texto', 'fecha', 'fechaHora', 'numero']);
  assert.equal(operador.filas.length, 2);   // la fila vacía no se exporta
  assert.deepEqual(operador.filas[0], ['A1', '350000000000001', 'PIN EQUIPO', '••••', '••••', '2026-09-24', '2026-09-24T10:30:00', 3]);
  assert.deepEqual(operador.filas[1].slice(3, 5), ['ANA', 'LUIS']);
  assert.deepEqual(mod.baseCompleta('CAMBIOS', true).hojas[0].filas[0].slice(3, 5), ['1234', '5678']);
  assert.equal(mod.baseCompleta('ACCESORIOS', false).hojas.length, 2);
  assert.throws(() => mod.baseCompleta('OTRO', false), /desconocido/);

  // Inventario (9-oct): una sola hoja como el panel (vista del AppSheet), no LINEAS / EQUIPOS / ASIGNACIONES / ADENDUMS
  LineasRepo.vistaCompleta = () => ({
    columnas: ['NUMERO TELEFONO', 'NUCO', 'PIN EQUIPO', 'COSTO PLAN', 'FIN PLAN'],
    filas: [['4421090805', '0012', '1234', 299, fecha('2027-01-15T00:00:00')], [null, '13', null, null, null]],
  });
  const inventario = mod.baseCompleta('INVENTARIO', false).hojas;
  assert.equal(inventario.length, 1);
  assert.equal(inventario[0].nombre, 'L');
  assert.deepEqual(inventario[0].columnas.map((c) => c.tipo), ['texto', 'texto', 'texto', 'numero', 'fecha']);
  assert.deepEqual(inventario[0].filas, [['4421090805', '0012', '••••', 299, '2027-01-15'], ['', '0013', '', '', '']]);
  const repo = read('src/services/lineas/LineasRepo.gs');
  // ID primero, como en la hoja vieja: el del AppSheet (el reporte y la conciliación ligan con él)
  assert.match(repo, /function vistaCompleta\(\) \{[\s\S]*?\[txt\(col\(f, LineasDatos\.COL_ID_APPSHEET\)\) \|\| r\.id\]\.concat\(filaVista_\(f, r\)\.slice\(1\)\)[\s\S]*?columnas: \['ID'\]\.concat\(COLS_VISTA_LINEAS\)/);
});

test('Líneas usa la BD de pruebas del equipo y ninguna carpeta personal de pruebas', () => {
  const admin = read('src/services/lineas/LineasAdmin.gs');
  assert.match(admin, /const LINEAS_DEV_SPREADSHEET_ID = '1fC77Uu1ePVUySNvhgWXMHqWpLhGhBMTZZMEblU2nUhI';/);
  // Si faltan pestañas no cambia nada: el error sale antes de setProperties; la carpeta personal se borra
  const f = admin.slice(admin.indexOf('function configurarLineasDev'));
  assert.ok(f.indexOf("throw new Error('No se cambió nada") < f.indexOf('setProperties('));
  assert.match(f, /props\.deleteProperty\('LINEAS_DRIVE_CARPETA_RAIZ'\);/);
  // Ninguna conexión a la carpeta de pruebas personal (1ZNI2…), al inventario JSON ni a la copia vieja del AppSheet
  const codigo = filesBelow(path.join(root, 'src')).filter((x) => /\.(gs|html)$/.test(x)).map((x) => fs.readFileSync(x, 'utf8')).join('\n');
  assert.doesNotMatch(codigo, /1ZNI2tVANe3qBglcQ5sisCctGBe4Qetmk|1_47fd5nCcg4M6Qnsxmk14r9aTJG2bCPSW86ig_r2478|inventario_NUCOS_|getProperty\('LINEAS_DRIVE_CARPETA_RAIZ'\)/);
  // Las cachés de Líneas llevan el ID de la hoja: al cambiar de hoja no se mezclan datos
  assert.match(read('src/services/lineas/LineasDatos.gs'), /return 'ln_' \+ clave \+ '_' \+ id\(\)\.slice\(0, 10\);/);
});

test('Gestión de Activos abre al colaborador en el panel lateral, no al final de la página', () => {
  const lineas = LINEAS;
  assert.match(lineas, /function abrirPanelLateral\(titulo, subtitulo, opciones\)/);
  assert.match(lineas, /elemento\.className = 'dt-panel ln-panel' \+ \(o\.noModal \? ' ln-panel-nomodal' : ''\);/);   // mismo panel que el detalle de DataTable
  const gestion = lineas.slice(lineas.indexOf('function initGestionActivos'), lineas.indexOf('function pintarCuadros'));
  assert.match(gestion, /const panel = abrirPanelLateral\(/);
  assert.doesNotMatch(gestion, /scrollIntoView|lnga-resultado/);
  assert.doesNotMatch(read('src/html/views/lineas/lineas-gestion-activos.html'), /lnga-resultado/);
});

test('Drive: carpeta de la app con sus rutas; inspecciones y responsivas con NUCO se guardan en NUCOS', () => {
  // Servidor: resuelve "TABLA_Files_/archivo" caminando desde la carpeta de la app y guarda con el nombre del AppSheet
  const creados = [];
  const carpeta = (id, sub, archivos) => ({
    getId: () => id,
    getFoldersByName: (n) => { const c = (sub || {})[n]; return { hasNext: () => !!c, next: () => c }; },
    getFilesByName: (n) => { const f = (archivos || {})[n]; return { hasNext: () => !!f, next: () => f }; },
    createFolder: (n) => { const c = carpeta('NUEVA-' + n); (sub || {})[n] = c; return c; },
    createFile: (blob) => { creados.push({ carpeta: id, nombre: blob.nombre, mime: blob.mime }); return { getId: () => 'F' + creados.length, setSharing: () => {} }; },
  });
  const archivo = { getId: () => 'ARCH1', getName: () => 'a1.EVIDENCIA.1.jpg', getUrl: () => 'https://drive.google.com/file/d/ARCH1/view' };
  const raiz = carpeta('RAIZ', { 'BITACORA DE DESECHO_Files_': carpeta('DES', {}, { 'a1.EVIDENCIA.1.jpg': archivo }) });
  const memoria = {};
  const globales = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => null }) },
    leerConfig_: () => null,   // config/Entornos.gs: sin configuración, se usan las carpetas que trae el código
    CacheService: { getScriptCache: () => ({ get: (k) => memoria[k] || null, put: (k, v) => { memoria[k] = v; } }) },
    Utilities: {
      base64EncodeWebSafe: (b) => String(b), computeDigest: (a, t) => t, DigestAlgorithm: {}, Charset: {},
      base64Decode: () => [1, 2, 3], newBlob: (bytes, mime, nombre) => ({ mime, nombre }), formatDate: () => '101530',
    },
    DriveApp: { getFolderById: () => raiz, searchFiles: () => ({ hasNext: () => false }), Access: { DOMAIN: 'DOMAIN' }, Permission: { VIEW: 'VIEW' } },
    // quién lo subió: aquí no importa; la carpeta por nombre en la raíz: su nombre hace de ID
    DriveUtils: { ...require('./drive-utils-real')(), marcarAutor: (a) => a, carpetaEnRaiz: (n) => ({ getId: () => 'RAIZ/' + n }) },
  };
  const LA = new Function(...Object.keys(globales), read('src/utils/Expediente.gs') + '\n' + read('src/services/lineas/LineasArchivos.gs') + '\nreturn LineasArchivos;')(...Object.values(globales));
  assert.equal(LA.resolver('BITACORA DE DESECHO_Files_/a1.EVIDENCIA.1.jpg', false).id, 'ARCH1');
  assert.equal(LA.resolver('BITACORA DE DESECHO_Files_/no-existe.jpg', false), null);
  assert.equal(LA.resolver('https://www.appsheet.com/template/gettablefileurl?appName=X&tableName=Y&fileName=BITACORA%20DE%20DESECHO_Files_%2Fa1.EVIDENCIA.1.jpg', false).id, 'ARCH1');
  assert.equal(LA.resolver('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view', false).id, '1AbCdEfGhIjKlMnOpQrStUvWxYz');
  assert.throws(() => LA.resolver('LINEAS TELEFONICAS_Images/x.PATRON.1.png', false), /administrador/);
  assert.equal(LA.resolver('../otra/x.jpg', true), null);
  assert.equal(LA.guardarComoAppSheet('BITACORA DE DESECHO_Files_', 'd9f2', 'EVIDENCIA', 'image/jpeg', 'AAA'), 'BITACORA DE DESECHO_Files_/d9f2.EVIDENCIA.101530.jpg');
  assert.deepEqual(creados[0], { carpeta: 'DES', nombre: 'd9f2.EVIDENCIA.101530.jpg', mime: 'image/jpeg' });
  assert.throws(() => LA.guardarComoAppSheet('X_Files_', 'k', 'C', 'text/html', 'AAA'), /no permitido/);
  // Sin configuración: la carpeta de la app de pruebas ("PruebasCONTROLVEHICYTELEF-172665033") y una NUCOS de pruebas en
  // la raíz del proyecto. Hasta el 15-oct caía a NUCOS de producción (fase 5.7): un DEV escribía ahí
  assert.equal(LA.carpetaAppSheetId(), '1FsC5mloJNhi_TR7pBX1KMEjUZfN_M9OM');
  assert.equal(LA.carpetaNucosId(), 'RAIZ/NUCOS TELEFONICOS');
  assert.equal(typeof LA.escribeEnProduccion, 'undefined');

  // Rutas del AppSheet al guardar: PDF (acciones GUARDAR de sus bots), desechos y archivos de LINEAS
  const captura = read('src/services/lineas/LineasCaptura.gs');
  assert.match(captura, /carpeta: 'INSPECCIONES_Files_', nombre: \(id\) => 'INSPECCION - ' \+ id \+ '\.pdf', columna: 'FORMATO INSPECCIONES LINEAS'/);
  assert.match(captura, /carpeta: 'Files', nombre: \(id\) => 'RESPONSIVA' \+ id \+ '\.pdf', columna: 'FORMATO RESPONSIVA'/);
  // Con NUCO, el PDF va a NUCOS ("INSP DD MM" / "RESP DD MM") y la hoja guarda su enlace de Drive; sin NUCO, la ruta del AppSheet
  assert.match(captura, /const ruta = d\.enNucos \? 'https:\/\/drive\.google\.com\/file\/d\/' \+ pdf\.id \+ '\/view' : destino\.carpeta \+ '\/' \+ nombre;/);
  assert.match(captura, /ligarPdf_\(tabla, destino\.columna, ids, pdf, ruta\)/);
  const arch = read('src/services/lineas/LineasArchivos.gs');
  // La estructura de NUCOS TELEFONICOS vive en el motor de expedientes (Expediente.gs, tipo 'equipo', 6-nov)
  const motor = read('src/utils/Expediente.gs');
  assert.match(motor, /return \['INSPECCIONES', fecha_\(f, ZONA_LINEAS, 'yyyy'\), CUATRIMESTRES\[Math\.floor\(\(mes - 1\) \/ 4\)\], MESES\[mes - 1\]\];/);
  assert.match(motor, /RESPONSIVA: \(f\) => \['CARTA RESPONSIVA', fecha_\(f, ZONA_LINEAS, 'yyyy'\)\],/);
  assert.match(motor, /delDia: \{ INSPECCION: \{ prefijo: 'INSP ', fotos: 'FOTOS' \}, RESPONSIVA: \{ prefijo: 'RESP ' \} \},/);
  assert.match(arch, /const d = Expediente\.carpetaDelDia\('equipo', nuco, tipo, f\);/);
  assert.match(arch, /nombrePdf: \(tipo === 'INSPECCION' \? 'INSP ' : 'RESP '\) \+ n4 \+ ' ' \+ d\.ddmm \+ '\.pdf'/);
  // Solo se escribe en la carpeta de la app o en NUCOS
  assert.match(arch, /if \(!carpetaId \|\| !\(estaDentroDe\(carpetaId, carpetaAppSheetId\(\)\) \|\| enNucos\(carpetaId\) \|\| enLineas\(carpetaId\)\)\)/);
  // Fotos de inspección: en NUCOS si hay NUCO, si no en la carpeta de la app; cancelar solo borra la carpeta que creó el mismo usuario
  const ev = read('src/services/lineas/LineasEvidencias.gs');
  assert.match(ev, /const CARPETA_FOTOS = 'INSPECCIONES LINEAS_Images';/);
  assert.match(ev, /c = LineasArchivos\.carpetaEvidenciaNuco\('INSPECCION', nuco, fecha \|\| new Date\(\)\);/);
  assert.match(ev, /carpetaUnica_\(LineasArchivos\.carpetaDeApp\(CARPETA_FOTOS\), 'FOTOS ' \+ id\)/);
  assert.match(ev, /if \(!carpetaId \|\| !cache\.get\(claveBorrador_\(correo, carpetaId\)\)\) return \{ ok: false \};/);
  assert.match(read('src/services/lineas/LineasUtil.gs'), /try \{ return LineasArchivos\.carpetasNucos\(\); \}/);
  assert.match(API, /function apiLineasArchivo\(token, ruta\)/);

  // Cliente: Última responsiva / inspección de NUCOS solo en el ⋮ de la ficha (usuario, 30-sep). El patrón volvió a
  // General el 5-oct, dibujado o con la imagen del AppSheet, no como archivo (lineas-patron-consulta.test.cjs)
  const lineas = LINEAS;
  assert.doesNotMatch(lineas, /\['Patrón', botonArchivo/);
  assert.doesNotMatch(lineas, /\['Última responsiva', botonUltimoNucos/);
  assert.match(lineas, /texto: 'Ver última responsiva', alHacer: \(\) => abrirUltimoDesdeMenu\('RESPONSIVA', id\)/);
  // Sin la tarjeta "Registro en la hoja" (ID, folio, fila, estatus general, fechas, comentarios); Tipo en Equipo o Línea
  assert.doesNotMatch(lineas, /tarjetaRegistro|Registro en la hoja|ln-solo-escritorio/);
  assert.match(lineas, /\['Tipo', tipoRegistro\(e\.legado\), true\],/);
  assert.match(lineas, /\['Tipo', l\.tipoLinea \|\| tipoRegistro\(l\.legado\), !l\.tipoLinea\],/);
  // La página de la responsiva (apiLineasResponsiva, usuario 6-oct) usa los PDF de NUCOS y del sistema, nunca pdfRuta
  assert.doesNotMatch(lineas, /d\.pdfRuta|responsivaRuta|formatoInspeccionRuta|apiLineasDocumentosNuco|ln-docs-nucos|totalRotaciones/);
  const servicio = read('src/services/TelefoniaService.gs');
  assert.doesNotMatch(servicio, /pdfRuta|totalRotaciones|LineasArchivos\.imagen\(insp/);
  // Documentos: indicadores que filtran por tipo y una tabla con acciones por fila
  assert.match(lineas, /contarEnPestana\('documentos', filas\.length\);/);
  assert.match(lineas, /etiqueta: 'Inspecciones', titulo: 'Mostrar solo inspecciones',\s+filtros: \{ documento: \{ valores: \['Inspección'\] \} \}/);
  // Solo con edición (operar): antes se veía y el servidor lo negaba (permisos en árbol, 14-oct)
  // (y no mientras su PDF se está generando, pendiente 2.63)
  assert.match(lineas, /doc\('file-plus', 'Generar PDF', 'pdf', true, \(d\) => operar && !!d\.pdfPendiente && !pdfsEnCurso\[d\.id\],/);
  // Sin Excel; doble clic abre la inspección (o el PDF de la responsiva)
  assert.match(lineas, /idTabla: 'lineas-documentos-v1',\s+exportar: false,/);
  assert.match(lineas, /\$\('\.ln-docs-tabla', cont\)\.addEventListener\('dblclick'/);
  assert.match(lineas, /const ORIGEN_DOCUMENTO = \{ APPSHEET: 'AppSheet', SISTEMA: 'Sistema nuevo', DRIVE: 'Carpeta NUCOS' \};/);
});

test('Documentos: inspecciones y responsivas de la hoja y de la carpeta del NUCO en NUCOS', () => {
  const grupos = [
    { carpetaId: 'r1', ruta: 'CARTA RESPONSIVA/2026/RESP 02 01', tipo: 'RESPONSIVA', fecha: '2026-01-02T12:00:00', archivos: [
      { id: 'ine', nombre: 'INE 0005.pdf', mime: 'application/pdf', fecha: '2026-02-16' },
      { id: 'resp', nombre: 'RESP 0005 02 01.pdf', mime: 'application/pdf', fecha: '2026-01-11' },
    ] },
    { carpetaId: 'i1', ruta: 'INSPECCIONES/2026/ENERO/INSP 02 01', tipo: 'INSPECCION', fecha: '2026-01-02T12:00:00', archivos: [
      { id: 'insp', nombre: 'INSP 0005 02 01.pdf', mime: 'application/pdf' }] },
    { carpetaId: 'f1', ruta: 'INSPECCIONES/2026/ENERO/INSP 02 01/FOTOS', tipo: 'INSPECCION', fecha: '2026-01-02T12:00:00', archivos: [
      { id: 'a', nombre: 'a.jpg', mime: 'image/jpeg' }, { id: 'b', nombre: 'b.jpg', mime: 'image/jpeg' }] },
    { carpetaId: 'f0', ruta: 'INSPECCIONES/2025/DICIEMBRE/INSP 10 12/FOTOS', tipo: 'INSPECCION', fecha: '2025-12-10T12:00:00', archivos: [
      { id: 'c', nombre: 'c.jpg', mime: 'image/jpeg' }] },
  ];
  const hoja = {
    // Inspección del AppSheet del 10-dic (sin carpeta): toma la carpeta de NUCOS de ese día en vez de repetirse
    inspecciones: [{ _id: 'AP1', origen: 'APPSHEET', fecha: new Date(2025, 11, 10, 9), calificacion: 1, snapshot: { responsable: 'R' } }],
    responsivas: [],
  };
  const globales = {
    Auth: { validarSesion: () => ({ rol: 'OPERADOR' }) },
    Permisos: { EDICION: 'EDICION', puedeLeerAlguno: () => ({ rol: 'OPERADOR', permisos: {} }), puedeLeer: () => ({ rol: 'OPERADOR', permisos: {} }), puedeEditar: () => ({ rol: 'OPERADOR', permisos: {} }) },
    Config: { ROLES: { ADMIN: 'ADMIN', OPERADOR: 'OPERADOR' } },
    LineasRepo: { leerRegistroPorId: () => ({ NUCO: 5 }), evidenciasDeRegistro: () => hoja },
    LineasDG: { esFila: () => false, esRegistro: () => false, exigirAdmin: () => {} },
    LineasUtil: { nuco4: (v) => ('0000' + v).slice(-4), col: (f, c) => f[c], paraCliente: (o) => JSON.parse(JSON.stringify(o)) },
    LineasDatos: { cacheLeer: () => null, cacheGuardar: () => {}, ZONA_APP: 'X' },
    LineasArchivos: { archivosNuco: () => ({ carpetaId: 'raiz', grupos: grupos }) },
    Utilities: { formatDate: (d) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-') },
  };
  const S = new Function(...Object.keys(globales), read('src/services/TelefoniaService.gs') + '\nreturn TelefoniaService;')(...Object.values(globales));
  const r = S.evidencias('t', 'x');
  assert.deepEqual(r.inspecciones.map((i) => [i.id, i.origen, i.pdfId, i.fotos, i.carpetaId]), [
    ['drive_i1', 'DRIVE', 'insp', 2, 'i1'],
    ['AP1', 'APPSHEET', null, 1, 'f0'],
  ]);
  assert.deepEqual(r.responsivas.map((i) => [i.id, i.pdfId]), [['drive_r1', 'resp']]);
  // La inspección y la responsiva (su página, 6-oct) se leen de la hoja o, si solo están en NUCOS, de su carpeta
  assert.match(read('src/services/TelefoniaService.gs'), /\(esInspeccion \? LineasRepo\.leerInspeccion\(id\) : LineasRepo\.leerResponsiva\(id\)\) \|\|\s+\(\/\^drive_\/\.test\(id\) \? documentoNucos_\(id\.slice\(6\), tipo\) : null\)/);
  assert.match(read('src/services/TelefoniaService.gs'), /if \(!LineasArchivos\.estaDentroDe\(carpetaId, LineasArchivos\.carpetaNucosId\(\)\)\) return null;/);
});

test('los .html de Líneas no llevan "//" fuera de comentarios (Apps Script corta lo que sigue)', () => {
  const archivos = filesBelow(path.join(root, 'src/html')).filter((f) => /lineas|views[\\/]lineas|componentes/.test(f));
  archivos.forEach((f) => {
    const texto = fs.readFileSync(f, 'utf8');
    assert.equal(texto.indexOf('\\//'), -1, path.relative(root, f));
  });
});

test('la tabla de Líneas Telefónicas tiene las columnas de siempre y agrega las de la vista del AppSheet', () => {
  // ViewDefinition.ColumnOrder de la vista LINEAS TELEFONICAS (sin ID, oculta; "No EMPLEADO" = "NO EMPLEADO")
  const appsheet = ['NUMERO TELEFONO', 'NUCO', 'TIPO', 'ESTATUS GENERAL', 'NO EMPLEADO', 'RESPONSABLE', 'PUESTO',
    'NOMBRE RESPONSABLES 2', 'PUESTO RESPONSABLES 2', 'EQUIPO', 'IMEI', 'NUMERO SIM', 'ACCESORIOS', 'SEDE', 'OFICINA / DESARROLLO',
    'DEPARTAMENTO', 'AREA', 'JEFE DIRECTO', 'DIRECTOR', 'FOLIO', 'RAZON SOCIAL', 'PIN WHATSAPP', 'PIN EQUIPO', 'CUENTA GOOGLE',
    'COMPAÑIA', 'COSTO PLAN', 'FECHA REGISTRO', 'INICIO PLAN', 'FIN PLAN', 'ESTATUS LINEA', 'FECHA CAMBIO TEMPORAL',
    'EMAIL USUARIO', 'ESTATUS EQUIPO', 'RESPONSIVA', 'COMENTARIOS', 'FECHA INSPECCION', 'FORMATO INSPECCION'];
  // Menos ESTATUS GENERAL (usuario, 21-oct): combinaba el estatus del equipo y el de la línea; ya no existe en ninguna parte
  const sistema = appsheet.filter((c) => c !== 'ESTATUS GENERAL');
  ['src/services/lineas/LineasRepo.gs', 'src/services/lineas/LineasLectura.gs', 'src/services/lineas/LineasRegistros.gs', 'src/html/js/lineas.html']
    .forEach((f) => assert.doesNotMatch(read(f), /'ESTATUS GENERAL'|ESTATUS_GENERAL|estatusGeneral|idDG|PERSONAL DG/, f));
  const repo = read('src/services/lineas/LineasRepo.gs');
  const servidor = repo.slice(repo.indexOf('const COLS_VISTA_LINEAS'), repo.indexOf('];', repo.indexOf('const COLS_VISTA_LINEAS')));
  assert.deepEqual([...servidor.matchAll(/'([^']+)'/g)].map((m) => m[1]), sistema);
  const lineas = LINEAS;
  const cliente = lineas.slice(lineas.indexOf('const COLUMNAS_VISTA_LINEAS'), lineas.indexOf('function columnasVistaLineas'));
  assert.deepEqual([...cliente.matchAll(/\['([^']+)', '[^']+'/g)].map((m) => m[1]), sistema);
  // DisplayName del AppSheet; RESPONSIVA y FORMATO INSPECCION = la última de NUCOS; PIN solo para ADMIN
  assert.match(cliente, /\['NOMBRE RESPONSABLES 2', 'Nombre colaborador\/es'\]/);
  assert.match(cliente, /\['RESPONSIVA', 'Última responsiva', 'ultimo'\]/);
  assert.match(cliente, /\['FORMATO INSPECCION', 'Última inspección', 'ultimo'\]/);
  // Las columnas de antes a la vista; las del AppSheet que faltaban, ocultas (se agregan desde "Vista")
  assert.match(lineas, /const c = \{ campo: campo, titulo: titulo, tipo: 'texto', visible: false \};/);
  assert.match(lineas, /\{ campo: 'nuco', titulo: 'NUCO', tipo: 'texto', fijada: true,/);
  assert.match(lineas, /\{ campo: 'numero', titulo: 'Número', tipo: 'texto', fijada: true,/);
  assert.doesNotMatch(lineas, /ordenInicial: \{ campo: 'TIPO'/);
  assert.match(lineas, /idTabla: 'lineas-' \+ modulo \+ '-v4',/);
  // Se pide antes del clic y se guarda 9 min (30-sep): el clic usa la misma promesa
  assert.match(lineas, /const promesa = llamar\('apiLineasUltimoDocumentoNuco', id, tipo\);/);
  assert.match(lineas, /const r = await ultimoNucos\(boton\.dataset\.id, boton\.dataset\.lnUltimo\);/);
  assert.match(API, /function apiLineasUltimoDocumentoNuco\(token, id, tipo\)/);
  assert.match(read('src/services/TelefoniaService.gs'), /posiciones\.forEach\(\(i\) => \{ if \(copia\[i\]\) copia\[i\] = '••••'; \}\);/);
  assert.match(repo, /if \(c === 'FOLIO'\) return legado\.folio \|\| null;/);
});

test('detalle de la inspección: mismo diseño que la ficha, sin revisión del activo, firmas ni registro completo', () => {
  const servicio = read('src/services/TelefoniaService.gs');
  const lineas = LINEAS;
  assert.doesNotMatch(servicio, /DETALLE_RESPONSIVA|DETALLE_INSPECCION|registroDetalle_|checklist: LineasChecklist\.secciones\(\)|firmas: puedeVerSecretos_/);
  // Firmas y patrón no se listan como fotos; PIN y patrón ocultos para quien no es ADMIN
  assert.ok(servicio.includes("const esFotoDeInspeccion_ = (nombre, mime) => /^(image|video)\\//.test(mime) && !/^(FIRMA|PATRON)/i.test(nombre);"), 'las firmas y el patrón no son fotos de la inspección');
  assert.match(servicio, /doc\.pinEquipo = doc\.pinEquipo \? '••••' : null;/);
  // Una inspección o responsiva de la hoja sin carpeta toma la de NUCOS del mismo día
  assert.match(servicio, /x\.tipo === tipo && dia_\(x\.doc\.fecha\) === dia_\(doc\.fecha\)/);
  // pintarInspeccion es lo último de su parte (fase 6.2b: lineas-telefonicas-paginas.html)
  const paginas = read('src/html/js/lineas-telefonicas-paginas.html');
  const detalle = paginas.slice(paginas.indexOf('function pintarInspeccion('), paginas.lastIndexOf('\n      return {'));
  assert.doesNotMatch(detalle, /Registro completo|Firmas de validación|Revisión del activo|ln-secciones-nav/);
  assert.match(detalle, /tarjeta\(icono\('images'\) \+ ' Fotografías \('/);
});

test('NUCO siempre a 4 dígitos (tabla, ficha, bitácoras, historial y Excel)', () => {
  const Util = new Function('LineasDatos', 'LineasArchivos', read('src/services/lineas/LineasUtil.gs') + '\nreturn LineasUtil;')({}, {});
  assert.equal(Util.nucoVisible(234), '0234');
  assert.equal(Util.nucoVisible('5'), '0005');
  assert.equal(Util.nucoVisible(' 0234 '), '0234');
  assert.equal(Util.nucoVisible(12345), '12345');
  assert.equal(Util.nucoVisible('N/A'), 'N/A');
  assert.equal(Util.nucoVisible(''), null);
  assert.equal(Util.nucoVisible(null), null);
  const repo = read('src/services/lineas/LineasRepo.gs');
  assert.match(repo, /if \(c === 'NUCO'\) return LineasUtil\.nucoVisible\(v\);/);
  assert.match(repo, /nuco: txt\(col\(f, 'NUCO'\)\) === null \? null : LineasUtil\.nucoVisible\(col\(f, 'NUCO'\)\),/);
  assert.match(repo, /const CLAVE_INDICE = 'indice_telefonia_v16';/);
  assert.match(read('src/services/lineas/LineasExportar.gs'), /return LineasUtil\.nucoVisible\(valor\);/);
});

test('"Última responsiva" / "Última inspección" abren la más reciente de la carpeta del NUCO en NUCOS', () => {
  const grupos = [
    { carpetaId: 'f1', ruta: 'INSPECCIONES/2026/INSP 12 08/FOTOS', tipo: 'INSPECCION', fecha: '2026-08-12T12:00:00', archivos: [{ nombre: 'a.jpg', mime: 'image/jpeg', enlace: 'u-foto' }] },
    { carpetaId: 'i1', ruta: 'INSPECCIONES/2026/INSP 12 08', tipo: 'INSPECCION', fecha: '2026-08-12T12:00:00', archivos: [{ nombre: 'INSP 0234 12 08.pdf', mime: 'application/pdf', enlace: 'u-insp', fecha: '2026-08-12' }] },
    { carpetaId: 'r2', ruta: 'CARTA RESPONSIVA/2026/RESP 03 09', tipo: 'RESPONSIVA', fecha: '2026-09-03T12:00:00', archivos: [{ nombre: 'FIRMA.png', mime: 'image/png', enlace: 'u-firma' }] },
    { carpetaId: 'i0', ruta: 'INSPECCIONES/2025/INSP 02 10', tipo: 'INSPECCION', fecha: '2025-10-02T12:00:00', archivos: [{ nombre: 'vieja.pdf', mime: 'application/pdf', enlace: 'u-vieja' }] },
  ];
  const rol = { rol: 'ADMIN' };
  const globales = {
    Auth: { validarSesion: () => rol },
    Permisos: { EDICION: 'EDICION', puedeLeerAlguno: () => Object.assign({ permisos: {} }, rol), puedeLeer: () => Object.assign({ permisos: {} }, rol), puedeEditar: () => Object.assign({ permisos: {} }, rol) },
    Config: { ROLES: { ADMIN: 'ADMIN', OPERADOR: 'OPERADOR' } },
    LineasRepo: { leerRegistroPorId: (id) => (id === 'sin' ? { NUCO: '' } : { NUCO: 234 }) },
    LineasUtil: {
      nuco4: (v) => (String(v || '').replace(/\D/g, '') ? ('0000' + String(v)).slice(-4) : null),
      col: (f, c) => f[c], paraCliente: (o) => JSON.parse(JSON.stringify(o)),
    },
    LineasDatos: { cacheLeer: () => null, cacheGuardar: () => {} },
    LineasDG: { esFila: () => false, esRegistro: () => false, exigirAdmin: () => {} },
    LineasArchivos: { archivosNuco: () => ({ carpetaId: 'raiz', grupos: grupos }) },
  };
  const S = new Function(...Object.keys(globales), read('src/services/TelefoniaService.gs') + '\nreturn TelefoniaService;')(...Object.values(globales));
  // Inspección: la carpeta más reciente, su PDF (no el de 2025)
  assert.deepEqual(S.ultimoDocumentoNuco('t', 'x', 'INSPECCION'), { nuco: '0234', fecha: '2026-08-12T12:00:00', nombre: 'INSP 0234 12 08.pdf', url: 'u-insp', carpeta: false });
  // Responsiva sin PDF: se abre su carpeta
  const resp = S.ultimoDocumentoNuco('t', 'x', 'RESPONSIVA');
  assert.equal(resp.carpeta, true);
  assert.equal(resp.url, 'https://drive.google.com/drive/folders/r2');
  // Con varios PDF en la carpeta, el formato de la responsiva (no la INE, aunque sea más reciente)
  grupos.unshift({ carpetaId: 'r3', ruta: 'CARTA RESPONSIVA/2026/RESP 20 09', tipo: 'RESPONSIVA', fecha: '2026-09-20T12:00:00', archivos: [
    { nombre: 'INE 0234.pdf', mime: 'application/pdf', enlace: 'u-ine', fecha: '2026-09-21' },
    { nombre: 'RESP 0234 20 09.pdf', mime: 'application/pdf', enlace: 'u-resp', fecha: '2026-09-20' },
  ] });
  assert.equal(S.ultimoDocumentoNuco('t', 'x', 'RESPONSIVA').url, 'u-resp');
  grupos.shift();
  assert.throws(() => S.ultimoDocumentoNuco('t', 'sin', 'RESPONSIVA'), /no tiene NUCO/);
  assert.throws(() => S.ultimoDocumentoNuco('t', 'x', 'OTRO'), /inválido/);
  // Sin responsiva visible para el rol (solo había una firma): mensaje claro
  rol.rol = 'OPERADOR';
  assert.throws(() => S.ultimoDocumentoNuco('t', 'x', 'RESPONSIVA'), /No hay responsiva en la carpeta NUCOS del NUCO 0234/);
});

/** LineasDatos de mentira sobre { pestaña: [filas] }, con las mismas búsquedas por ID que el real. */
function datosDePrueba_(hojas) {
  Object.keys(hojas).forEach((h) => hojas[h].forEach((f, i) => { f._fila = i + 2; }));
  const buscarFilas = (h, c, v, parcial) => (hojas[h] || []).filter((f) => (parcial ? String(f[c] || '').includes(v) : String(f[c]).toLowerCase() === String(v).toLowerCase())).map((f) => f._fila);
  return {
    COLS_ID_ANTERIOR: ['ID ANTERIOR', 'ID APPSHEET'], COL_ID_APPSHEET: 'ID APPSHEET',
    existeTabla: () => true,
    buscarFilas: buscarFilas,
    buscarFilasVarios: (h, c, valores, parcial) => [...new Set([].concat(...valores.map((v) => buscarFilas(h, c, v, parcial))))].sort((a, b) => a - b),
    buscarFilasPorId: (h, id) => { for (const c of ['ID', 'ID ANTERIOR', 'ID APPSHEET']) { const f = buscarFilas(h, c, id); if (f.length) return f; } return []; },
    idsDeFila: (f) => [...new Set([f.ID, f['ID ANTERIOR'], f['ID APPSHEET']].filter(Boolean).map(String))],
    leerTabla: (h) => hojas[h] || [],
    leerFilas: (pets) => pets.map((p) => p.filas.map((n) => hojas[p.tabla][n - 2])),
    cacheLeer: () => null, cacheGuardar: () => {}, tiempo: () => {},
  };
}

test('Historial: números que ha tenido un NUCO y NUCOs por los que pasó un número, desde la bitácora', () => {
  const Util = new Function('LineasDatos', 'LineasArchivos', read('src/services/lineas/LineasUtil.gs') + '\nreturn LineasUtil;')({}, {});
  const d = (s) => new Date(s + 'T12:00:00');
  const hojas = {
    'LINEAS TELEFONICAS': [
      { ID: 'A', NUCO: 1556, 'NUMERO TELEFONO': '4420000002', TIPO: 'EQUIPO + SIM', 'FECHA REGISTRO': d('2025-01-01') },
      { ID: 'B', NUCO: '200', 'NUMERO TELEFONO': '4420000001', TIPO: 'EQUIPO + SIM', 'FECHA REGISTRO': d('2025-01-01') },
    ],
    'CAMBIOS LINEAS TELEFONICAS': [
      { ID_CAMBIO: 'c1', ID_LINEA: 'A', NUCO: '1556', CAMPO: 'NUMERO TELEFONO', ANTES: '4420000001', DESPUES: '4420000002', 'ACTUALIZADO POR': 'ANA', 'FECHA ACTUALIZACION': d('2025-03-01') },
      { ID_CAMBIO: 'c2', ID_LINEA: 'B', NUCO: '200', CAMPO: 'NUMERO TELEFONO', ANTES: 'NO APLICA', DESPUES: '4420000001', 'ACTUALIZADO POR': 'LUIS', 'FECHA ACTUALIZACION': d('2025-03-02') },
      { ID_CAMBIO: 'c3', ID_LINEA: 'B', NUCO: '200', CAMPO: 'COMENTARIOS', ANTES: '1556', DESPUES: 'x', 'ACTUALIZADO POR': 'LUIS', 'FECHA ACTUALIZACION': d('2025-03-03') },
    ],
    APP_MOVIMIENTOS: [{ ID: 'm1', REFS: ',B,', MOTIVO: 'Cambio de equipo por daño', TICKET: '', DETALLE_JSON: JSON.stringify({ idsCambios: ['c2'] }) }],
    'REACTIVACION DE LINEAS': [],
  };
  const LineasDatos = Object.assign(datosDePrueba_(hojas), {
    cacheLeer: (k) => (k === 'ids_lineas_v1' ? null : {
      equipos: { columnas: ['id', 'nuco'], filas: [['A', '1556'], ['B', '0200']] },
      lineas: { columnas: ['id', 'numero'], filas: [['A', '4420000002'], ['B', '4420000001']] },
    }),
  });
  const Repo = new Function('LineasUtil', 'LineasDatos', 'Utilities', read('src/services/lineas/LineasRepo.gs') + '\nreturn LineasRepo;')(Util, LineasDatos, {});

  // NUCO 1556: tuvo el 4420000001 desde el alta y el 4420000002 desde el 01/03 (el COMENTARIOS "1556" de B no cuenta)
  const eq = Repo.asignacionesDeRegistro('A', 'equipo');
  assert.equal(eq.clave, '1556');
  assert.deepEqual(eq.periodos.map((p) => [p.numero, p.vigente, p.irId]), [['4420000002', true, 'A'], ['4420000001', false, 'B']]);
  assert.equal(eq.periodos[0].usuario, 'ANA');
  assert.equal(eq.periodos[0].origen, 'AppSheet');
  assert.equal(+eq.periodos[1].desde, +d('2025-01-01'));
  assert.equal(eq.periodos[1].motivo, 'Alta del registro');

  // Número 4420000001: estuvo en el 1556 y desde el 02/03 en el 0200, con el motivo capturado en el sistema nuevo
  const ln = Repo.asignacionesDeRegistro('B', 'linea');
  assert.deepEqual(ln.periodos.map((p) => [p.nuco, p.vigente, p.irId]), [['0200', true, 'B'], ['1556', false, 'A']]);
  assert.equal(ln.periodos[0].motivo, 'Cambio de equipo por daño');
  assert.equal(ln.periodos[0].origen, 'Nuevo sistema');
  assert.equal(+ln.periodos[1].hasta, +d('2025-03-01'));

  // La edición pide siempre su comentario (antes, solo al cambiar el número o el NUCO; etapa 3 paso 2), y el historial
  // ofrece el movimiento
  assert.match(read('src/services/lineas/LineasRegistros.gs'), /const motivo = comentarioObligatorio_\(datos, 'qué se corrigió y por qué'\);/);
  // El campo del comentario no es un campo del AppSheet: aplicarReglasEn busca .ln-af-req en cada .ln-af-campo (29-sep)
  // El comentario y el ticket van en otra ventana, al aceptar los cambios (usuario, 4-oct)
  assert.match(LINEAS, /pedirDatos\('Comentario', \$\('#ln-captura-subtitulo', raiz\)\.textContent/);
  assert.doesNotMatch(LINEAS, /id="cap-motivo"/);
  // Una hoja sin las pestañas APP_*: leerFilas no abre una pestaña de la que no se pide ninguna fila
  assert.match(read('src/services/lineas/LineasDatos.gs'), /if \(peticiones\.some\(\(p\) => !p\.filas\.length\)\) \{\s*const leidas = leerFilas\(peticiones\.filter\(\(p\) => p\.filas\.length\)\);/);
  const cliente = LINEAS;
  assert.match(cliente, /llamar\('apiLineasAsignaciones', id, vista\)/);
  assert.match(cliente, /equipo: 'Números que ha tenido', linea: 'Equipos en los que ha estado'/);
  // Número / NUCO / IMEI como botón visible que abre la ficha (asignaciones y cambios de línea o equipo)
  assert.match(cliente, /function botonIr\(tipo, id, texto\) \{\s*return '<a href="#" class="ln-ir-chip" data-ln-ir="' \+ tipo/);
  assert.match(cliente, /porNuco && p\.irId \? botonIr\('linea', p\.irId, v\)/);
  assert.match(cliente, /valorCambio\('ANTES'\)\(c\.antes, c\) \+ ' → ' \+ valorCambio\('DESPUES'\)\(c\.despues, c\)/);
  assert.match(cliente, /if \(c === 'IMEI'\)/);
  // Los "Sin línea" se pueden ocultar con el filtro, sin quitarlos de los datos
  assert.match(cliente, /return \(a\.periodos \|\| \[\]\)\.filter\(\(p\) => !ocultarSinAsignar \|\| p\[campo\]\)/);
  assert.doesNotMatch(cliente, /el motivo solo existe si se capturó/);
  // Filtro Movimiento agrupado y en orden fijo, con las asignaciones arriba
  assert.match(cliente, /<optgroup label="Historial de asignaciones">/);
  assert.match(cliente, /\['Documentos', \['Inspección', 'Responsiva', 'PDF firmado', 'PDF regenerado'\]\]/);
});

test('INICIO / FIN PLAN solo se capturan en el alta de la línea; después no se pueden cambiar (29-sep; usuario 4-oct)', () => {
  const reg = read('src/services/lineas/LineasRegistros.gs');
  const LineasUtil = new Function('LineasDatos', 'LineasArchivos', read('src/services/lineas/LineasUtil.gs') + '; return LineasUtil;')({}, {});
  const Reg = new Function('LineasRepo', 'CacheService', 'Utilities', 'SpreadsheetApp', 'Config', 'LineasUtil',
    reg + '; return LineasRegistros;')(
    { CATALOGO: { tipos: ['EQUIPO + SIM', 'LINEA'], estatusLinea: ['USO'], estatusEquipo: ['USO'] }, TIPOS_CON_EQUIPO: { 'EQUIPO': 'CELULAR', 'EQUIPO + SIM': 'CELULAR' } },
    { getScriptCache: () => ({ get: () => '', put: () => {} }) },
    { formatDate: () => '2026-09-29' }, {}, {}, LineasUtil);
  const ctx = { nuevo: false, nucoRepetido: () => false, telefonoRepetido: () => false };
  const base = { TIPO: 'LINEA', 'NUMERO TELEFONO': '4420000001', 'INICIO PLAN': '2025-01-01', 'FIN PLAN': '2027-01-01', 'NUMERO SIM': '111' };
  const els = Reg._elementos(base, {}, { correo: 'x@y.z' }, ctx);
  const r = Reg._resolver(els, base, Object.assign({}, base, { 'INICIO PLAN': '2026-09-01', 'FIN PLAN': '2030-01-01', 'NUMERO SIM': '222' }), ctx);
  assert.equal(r.valores['FIN PLAN'], '2027-01-01');
  assert.equal(r.valores['INICIO PLAN'], '2025-01-01');
  assert.equal(r.valores['NUMERO SIM'], '222'); // lo demás sí se corrige
  // En el alta de una línea sí se toman y son obligatorias
  const altaCtx = Object.assign({}, ctx, { nuevo: true, parte: 'LINEA' });
  const alta = Reg._elementos({}, {}, { correo: 'x@y.z' }, altaCtx);
  const ra = Reg._resolver(alta, {}, { 'NUMERO TELEFONO': '4420000009', 'FIN PLAN': '2028-05-01' }, altaCtx);
  assert.equal(ra.valores['FIN PLAN'], '2028-05-01');
  assert.ok(ra.errores.some((e) => /^Inicio es obligatorio/.test(e)));
  // Un SIM BASICO no tiene adendum: no se pide y lo capturado se borra (usuario, 8-oct)
  const rb = Reg._resolver(alta, {}, { 'NUMERO TELEFONO': '4420000009', 'TIPO DE LINEA': 'SIM BASICO', 'FIN PLAN': '2028-05-01' }, altaCtx);
  assert.ok(!rb.errores.some((e) => /^(Inicio|Fin) es obligatorio/.test(e)));
  assert.equal(rb.valores['FIN PLAN'], '');
  // A un equipo sin línea se le puede poner una con sus fechas (es el alta de esa línea)
  const sinLinea = Reg._elementos({ TIPO: 'EQUIPO' }, {}, { correo: 'x@y.z' }, ctx);
  assert.equal(sinLinea.filter((e) => e.columna === 'FIN PLAN')[0].editable, 'SIEMPRE');
});

test('Notificaciones: adendum por vencer una semana antes, sin las ya vencidas ni SIM básicos', () => {
  const LineasUtil = new Function('LineasDatos', 'LineasArchivos', read('src/services/lineas/LineasUtil.gs') + '; return LineasUtil;')({ normCol: (c) => String(c).toUpperCase().trim() }, {});
  const Ntf = new Function('LineasUtil', 'LineasDatos', 'Utilities', read('src/services/lineas/LineasNotificaciones.gs') + '; return LineasNotificaciones;')(
    LineasUtil, { ZONA_APP: 'America/Mexico_City' },
    { formatDate: (d) => d.toISOString().slice(0, 10) });
  const d = (s) => new Date(s + 'T12:00:00Z');
  const fila = (id, tipo, estatus, fin, numero) => ({ ID: id, TIPO: tipo, 'ESTATUS LINEA': estatus, 'FIN PLAN': fin, 'NUMERO TELEFONO': numero || '44200000' + id.padStart(2, '0'), NUCO: 7 });
  const filas = [
    fila('1', 'EQUIPO + SIM', 'USO', d('2026-10-06')),          // vence en 7 días → sí
    fila('2', 'LINEA', 'RESGUARDO', d('2026-09-30')),           // mañana → sí
    fila('3', 'EQUIPO + SIM', 'USO', d('2026-10-07')),          // en 8 días → todavía no
    fila('4', 'EQUIPO + SIM', 'USO', d('2026-08-01')),          // ya vencida antes de activar avisos → no
    fila('5', 'EQUIPO + SIM BASICO', 'USO', d('2026-10-01')),   // SIM básico: sin adendum → no
    fila('6', 'LINEA', 'CANCELADA', d('2026-10-01')),           // cancelada → no
    fila('7', 'EQUIPO', 'SIN LINEA', d('2026-10-01'), 'NO APLICA'), // sin línea → no
    fila('8', 'MODEM', 'USO', '00/01/1900'),                    // fecha basura → no
    fila('9', 'LINEA', 'USO', '2026-10-02'),                    // fecha como texto → sí
  ];
  const p = Ntf._pendientes(filas, '2026-09-29', '2026-09-29');
  assert.deepEqual(p.map((x) => [x.refId, x.dias]), [['1', 7], ['2', 1], ['9', 3]]);
  assert.equal(p[0].clave, 'ADENDUM|1|2026-10-06');
  assert.equal(p[0].nuco, '0007');
  // Vencida después de activar los avisos (nadie abrió el sistema esa semana): sí se avisa
  assert.deepEqual(Ntf._pendientes([fila('4', 'LINEA', 'USO', d('2026-10-01'))], '2026-10-03', '2026-09-29').map((x) => x.dias), [-2]);
  assert.equal(Ntf.DIAS_AVISO, 7);
  // Enganches: API, alta que pide revisar, campana en el shell y vista
  // La campana pide todos los módulos en una llamada; Líneas es una fuente de NotificacionesService (fase 5.5)
  // Auth.automatica(): la campanita se revisa sola y no cuenta como actividad de la sesión (23-oct)
  assert.match(API, /function apiNotificaciones\(token, limite\) \{\s+(Auth\.automatica\(\);[^\n]*\s+)?return NotificacionesService\.campana\(token, limite\);/);
  assert.match(read('src/services/NotificacionesService.gs'), /lineas: \(token, limite\) => TelefoniaService\.notificaciones\(token, limite\)/);
  assert.doesNotMatch(read('src/html/notificaciones.html'), /apiLineasNotificaciones|apiNotificacionesPendientes/);
  // Sus avisos dan huella (el vigía ve un aviso nuevo o uno marcado como leído)
  assert.match(read('src/services/lineas/LineasNotificaciones.gs'), /CacheHojas\.versiones\(\[\[LineasDatos\.id\(\), TAB\]\]\)/);
  assert.match(read('src/services/lineas/LineasRegistros.gs'), /LineasNotificaciones\.revisarPronto\(\);/);
  assert.match(read('src/html/Index.html'), /include\('html\/notificaciones'\)/);
  assert.match(APP, /vista: 'notificaciones'[^\n]*plantilla: 'tpl-notificaciones', init: \(\) => Notificaciones\.initVista\(\)/);
  assert.match(LINEAS, /irARegistro: irARegistro/);
});

test('Acciones masivas de equipos: reasignar deja en USO; la línea solo pasa a USO si estaba DISPONIBLE', () => {
  const reg = read('src/services/lineas/LineasRegistros.gs');
  const LineasUtil = new Function('LineasDatos', 'LineasArchivos', read('src/services/lineas/LineasUtil.gs') + '; return LineasUtil;')({ normCol: (c) => String(c).toUpperCase().trim() }, {});
  const hoja = [
    { _fila: 2, ID: 'a', NUCO: '0001', TIPO: 'EQUIPO + SIM', RESPONSABLE: 'ANA', 'ESTATUS EQUIPO': 'USO', 'ESTATUS LINEA': 'USO', 'NUMERO TELEFONO': '4420000001', 'RESPONSABLE USA EL EQUIPO': 'SI' },
    { _fila: 3, ID: 'b', NUCO: '0002', TIPO: 'EQUIPO', RESPONSABLE: 'LUIS', 'ESTATUS EQUIPO': 'RESGUARDO', 'ESTATUS LINEA': 'SIN LINEA', 'NUMERO TELEFONO': 'NO APLICA' },
    { _fila: 4, ID: 'c', NUCO: '', TIPO: 'LINEA', RESPONSABLE: 'EVA', 'ESTATUS LINEA': 'USO', 'NUMERO TELEFONO': '4420000003' },
    { _fila: 5, ID: 'd', NUCO: '0004', TIPO: 'EQUIPO + SIM', RESPONSABLE: '', 'ESTATUS EQUIPO': 'RESGUARDO', 'ESTATUS LINEA': 'DISPONIBLE', 'NUMERO TELEFONO': '4420000004' },
  ];
  const guardados = [];
  const movimientos = [];
  const Repo = {
    CATALOGO: { tipos: ['EQUIPO', 'EQUIPO + SIM', 'LINEA'], estatusLinea: ['USO', 'SIN LINEA'], estatusEquipo: ['USO', 'RESGUARDO', 'CANCELADO'] },
    TAB: { LINEAS: 'LINEAS TELEFONICAS' }, TIPOS_CON_EQUIPO: { 'EQUIPO': 'CELULAR', 'EQUIPO + SIM': 'CELULAR' },
    catalogos: () => ({ departamentos: ['VENTAS', 'SISTEMAS'] }),
    guardarCambiosRegistro: (f, cambios) => {
      guardados.push([f.ID, cambios]);
      const campos = Object.keys(cambios).filter((c) => String(f[c] || '') !== String(cambios[c])).map((c) => ({ campo: c, antes: f[c] || '', despues: cambios[c] }));
      return { idsCambios: campos.map((_, i) => f.ID + i), idReasignacion: null, campos: campos };
    },
    registrarMovimiento: (tipo, datos, u, ahora, extra) => movimientos.push([tipo, datos.motivo, extra.refs]),
    indice: () => ({}), refrescarIndice: () => ({}),
  };
  const Datos = { leerTabla: () => hoja, conCandado: (fn) => fn(), idsDeFila: (f) => [f.ID] };
  const Acciones = cargarAcciones(Repo, Datos, LineasUtil);
  const Reg = new Function('LineasRepo', 'CacheService', 'Utilities', 'SpreadsheetApp', 'Config', 'LineasUtil', 'LineasDatos', 'LineasAcciones',
    reg + '; return LineasRegistros;')(Repo, { getScriptCache: () => ({ get: () => '', put: () => {} }) }, { formatDate: () => '2026-09-29' }, {}, {}, LineasUtil, Datos, Acciones);
  const u = { correo: 'x@y.z', nombre: 'X' };

  // "c" no es equipo → se omite sin error; la línea no se toca
  const r = Reg.accionMasiva('REASIGNAR', ['a', 'c'], { valores: { RESPONSABLE: 'MARIA', _MOTIVO: 'CIERRE DE OFICINA' } }, u);
  assert.deepEqual(r.hechos.map((h) => h.id), ['a']);
  assert.deepEqual(r.omitidos.map((o) => o.id), ['c']);
  assert.ok(guardados.every(([, c]) => !('ESTATUS LINEA' in c) && !('NUMERO TELEFONO' in c)));
  // Movimiento con nombre (etapa 3, paso 2): REASIGNACION, ya no EDICION
  // El comentario va solo: la acción ya va en su columna (paso 3)
  assert.deepEqual(movimientos[0], ['REASIGNACION', 'CIERRE DE OFICINA', ['a']]);
  // "Mandar a resguardo" ya no es acción masiva genérica: tiene su propio flujo (LineasResguardos)
  assert.throws(() => Reg.accionMasiva('RESGUARDO', ['a', 'b'], { valores: { _MOTIVO: 'CIERRE DE OFICINA' } }, u), /desconocida/);

  // Reasignar: responsable obligatorio; "quien usa" ya no copia al responsable (solo se guarda si es otra persona, §3.7)
  assert.throws(() => Reg.accionMasiva('REASIGNAR', ['a', 'b'], { valores: { _MOTIVO: 'CAMBIO DE AREA' } }, u), /RESPONSABLE es obligatorio/);
  guardados.length = 0;
  // Desde cualquier estatus (sin regla de estatus, usuario 4-oct): "b" está en RESGUARDO y también se reasigna; la
  // línea DISPONIBLE de "d" pasa a USO con su equipo (plan §5.3)
  const r2 = Reg.accionMasiva('REASIGNAR', ['a', 'b', 'd'], { valores: { RESPONSABLE: 'PEDRO PEREZ', 'NO EMPLEADO': '123', PUESTO: 'GERENTE', _MOTIVO: 'CAMBIO DE AREA' } }, u);
  assert.deepEqual(guardados, [
    ['a', { 'ESTATUS EQUIPO': 'USO', 'NO EMPLEADO': '123', RESPONSABLE: 'PEDRO PEREZ', PUESTO: 'GERENTE' }],
    ['b', { 'ESTATUS EQUIPO': 'USO', 'NO EMPLEADO': '123', RESPONSABLE: 'PEDRO PEREZ', PUESTO: 'GERENTE' }],
    ['d', { 'ESTATUS EQUIPO': 'USO', 'NO EMPLEADO': '123', RESPONSABLE: 'PEDRO PEREZ', PUESTO: 'GERENTE', 'ESTATUS LINEA': 'USO' }]]);
  assert.deepEqual(r2.omitidos, []);
  // Entregar ya no existe (se quitó con «¿Qué pasó?», usuario 4-oct)
  assert.throws(() => Reg.accionMasiva('ENTREGAR', ['b'], { valores: { RESPONSABLE: 'PEDRO PEREZ', _MOTIVO: 'ENTREGA' } }, u), /desconocida/);
  // El estatus no se elige al reasignar: siempre USO (D5.1, 3-oct; antes RESGUARDO), aunque llegue otro
  assert.ok(!Reg._elementosMasivos('REASIGNAR', {}, u).some((e) => e.columna === 'ESTATUS EQUIPO'));
  guardados.length = 0;
  Reg.accionMasiva('REASIGNAR', ['a'], { valores: { RESPONSABLE: 'PEDRO PEREZ', 'ESTATUS EQUIPO': 'RESGUARDO', _MOTIVO: 'CAMBIO DE AREA' } }, u);
  assert.ok(guardados.every(([, c]) => c['ESTATUS EQUIPO'] === 'USO'));

  // Con uno solo o sin motivo, error
  // Desde el 30-sep se puede reasignar un solo equipo (barra de selección tipo Drive); sin ninguno, error
  assert.throws(() => Reg.accionMasiva('REASIGNAR', [], { valores: { RESPONSABLE: 'ANA', _MOTIVO: 'CIERRE DE OFICINA' } }, u), /al menos un equipo/);
  assert.throws(() => Reg.accionMasiva('REASIGNAR', ['a', 'b'], { valores: { RESPONSABLE: 'ANA' } }, u), /COMENTARIO/);
  // "Cancelar equipos" ya no existe (30-sep): los equipos no se cancelan, solo las líneas
  guardados.length = 0;
  assert.throws(() => Reg.accionMasiva('CANCELAR', ['a', 'b'], { valores: { _MOTIVO: 'EQUIPOS OBSOLETOS' } }, u));
  assert.equal(guardados.length, 0);
  assert.doesNotMatch(LINEAS, /clave: 'CANCELAR'/);

  // Cliente (estilo Drive, 30-sep): las acciones salen de accionesSeleccionDe(modulo); Reasignar ya desde 1
  const cliente = LINEAS;
  assert.match(cliente, /accionesSeleccion: accionesSeleccionDe\(modulo\),/);
  // La Responsiva en lugar de Reasignar (pendiente 2.49, 16-oct); el formulario masivo se queda para cuando regresen las masivas
  assert.match(cliente, /alHacer: \(f\) => abrirResponsiva\('equipo', f\[0\]\)/);
  assert.match(cliente, /clave: 'RESGUARDO', texto: 'Mandar a resguardo', icono: 'archive', minimo: 1, propia: true/);
  assert.match(cliente, /llamar\('apiLineasAccionMasiva', accion\.clave, ids, datos\)/);
  assert.match(read('src/html/js/componentes/datatable.html'), /b\.hidden = nSel < \(\(accionesSeleccion\[Number\(b\.dataset\.accionSel\)\] \|\| \{\}\)\.minimo \|\| 1\)/);
  assert.match(API, /function apiLineasAccionMasiva\(token, accion, ids, datos\)/);
});

test('Reasignar uno por uno: cada equipo con su responsable; los que no cambian no se tocan', () => {
  const reg = read('src/services/lineas/LineasRegistros.gs');
  const LineasUtil = new Function('LineasDatos', 'LineasArchivos', read('src/services/lineas/LineasUtil.gs') + '; return LineasUtil;')({ normCol: (c) => String(c).toUpperCase().trim() }, {});
  const hoja = [
    { _fila: 2, ID: 'a', NUCO: '0001', TIPO: 'EQUIPO', RESPONSABLE: 'ANA', PUESTO: 'AUXILIAR', 'ESTATUS EQUIPO': 'USO', 'RESPONSABLE USA EL EQUIPO': 'SI' },
    { _fila: 3, ID: 'b', NUCO: '0002', TIPO: 'EQUIPO', RESPONSABLE: 'LUIS', PUESTO: 'GERENTE', 'ESTATUS EQUIPO': 'USO' },
    { _fila: 4, ID: 'c', NUCO: '0003', TIPO: 'EQUIPO', RESPONSABLE: 'EVA', 'ESTATUS EQUIPO': 'USO' },
  ];
  const guardados = [];
  const Repo = {
    CATALOGO: { tipos: ['EQUIPO'], estatusLinea: ['USO'], estatusEquipo: ['USO', 'RESGUARDO'] },
    TAB: { LINEAS: 'LINEAS TELEFONICAS' }, TIPOS_CON_EQUIPO: { 'EQUIPO': 'CELULAR' },
    catalogos: () => ({ departamentos: ['VENTAS'] }),
    guardarCambiosRegistro: (f, cambios) => {
      guardados.push([f.ID, cambios]);
      return { idsCambios: [], idReasignacion: null, campos: Object.keys(cambios).filter((c) => String(f[c] || '') !== String(cambios[c])).map((c) => ({ campo: c })) };
    },
    registrarMovimiento: () => {}, indice: () => ({}), refrescarIndice: () => ({}),
  };
  const Reg = new Function('LineasRepo', 'CacheService', 'Utilities', 'SpreadsheetApp', 'Config', 'LineasUtil', 'LineasDatos', 'LineasAcciones', reg + '; return LineasRegistros;')(
    Repo, { getScriptCache: () => ({ get: () => '', put: () => {} }) }, { formatDate: () => '2026-09-29' }, {}, {}, LineasUtil,
    { leerTabla: () => hoja, conCandado: (fn) => fn(), idsDeFila: (f) => [f.ID] }, cargarAcciones(Repo, {}, LineasUtil));
  const u = { correo: 'x@y.z', nombre: 'X' };
  assert.deepEqual(Reg.formularioMasivo('REASIGNAR', u).columnasResponsable, ['NO EMPLEADO', 'RESPONSABLE', 'PUESTO', 'DEPARTAMENTO']);

  // "a" cambia de responsable, "b" solo de puesto, "c" no viene (sin cambios); no pide el responsable común
  const r = Reg.accionMasiva('REASIGNAR', ['a', 'b', 'c'], {
    modo: 'INDIVIDUAL', valores: { _MOTIVO: 'AJUSTE DE PLANTILLA' },
    porEquipo: { a: { RESPONSABLE: 'PEDRO', PUESTO: 'SUPERVISOR' }, b: { RESPONSABLE: 'LUIS', PUESTO: 'DIRECTOR' } },
  }, u);
  assert.deepEqual(guardados, [
    ['a', { 'ESTATUS EQUIPO': 'USO', RESPONSABLE: 'PEDRO', PUESTO: 'SUPERVISOR' }],
    ['b', { 'ESTATUS EQUIPO': 'USO', RESPONSABLE: 'LUIS', PUESTO: 'DIRECTOR' }],
  ]);
  assert.deepEqual(r.omitidos.map((o) => [o.id, o.motivo]), [['c', 'Sin cambios']]);
  // Validaciones por equipo (mayúsculas) con el NUCO en el mensaje; sin ningún cambio, error
  assert.throws(() => Reg.accionMasiva('REASIGNAR', ['a', 'b'], { modo: 'INDIVIDUAL', valores: { _MOTIVO: 'AJUSTE' }, porEquipo: { a: { RESPONSABLE: 'pedro', _ETIQUETA: 'NUCO 0001' } } }, u), /NUCO 0001 · RESPONSABLE: ESCRIBIR EN MAYUSCULAS/);
  assert.throws(() => Reg.accionMasiva('REASIGNAR', ['a', 'b'], { modo: 'INDIVIDUAL', valores: { _MOTIVO: 'AJUSTE' }, porEquipo: {} }, u), /al menos un equipo/);

  const cliente = LINEAS;
  assert.match(cliente, /data-modo="INDIVIDUAL"[^>]*>' \+ icono\('list'\) \+ ' Uno por uno/);
  assert.match(cliente, /const columnaFila = \(id, c\) => 'FILA\|' \+ id \+ '\|' \+ c;/);
});

test('Panorama: estatus al cierre de cada mes reconstruido hacia atrás con la bitácora (también con el ID viejo)', () => {
  const P = new Function('LineasDatos', 'LineasRepo', 'LineasUtil', 'Utilities',
    read('src/services/lineas/LineasPanorama.gs') + '; return LineasPanorama;')(
    { ZONA_APP: 'America/Mexico_City' }, {}, {},
    { parseDate: (s) => new Date(s.replace(' ', 'T') + '-06:00'), formatDate: () => '' });
  assert.deepEqual(P._mesesEntre('2025-11', '2026-02'), ['2025-11', '2025-12', '2026-01', '2026-02']);
  const t = (s) => new Date(s + 'T12:00:00-06:00').getTime();
  const meses = ['2026-01', '2026-02', '2026-03'];
  const regs = [
    // Hoy VENDIDO; en feb pasó de USO a RESGUARDO y en mar de RESGUARDO a VENDIDO (bitácora con el ID viejo "x1")
    { ids: ['LIN-1', 'x1'], actual: 'VENDIDO', alta: null },
    // Dado de alta en marzo: no cuenta en enero ni febrero
    { ids: ['LIN-2'], actual: 'USO', alta: t('2026-03-05') },
    // Sin cambios: el mismo estatus hacia atrás
    { ids: ['LIN-3'], actual: 'USO', alta: null },
  ];
  const eventos = { x1: [{ t: t('2026-02-10'), antes: 'USO' }, { t: t('2026-03-02'), antes: 'RESGUARDO' }] };
  const h = P._historico(regs, eventos, meses, t('2026-03-20'));
  assert.deepEqual(h.USO, [2, 1, 2]);
  assert.deepEqual(h.RESGUARDO, [0, 1, 0]);
  assert.deepEqual(h.VENDIDO, [0, 0, 1]);

  // Panorama nuevo (30-sep): el estatus de cada registro por mes, para calcular la portada del mes que se elija
  const R = P._registros({
    lineas: regs.map((r, i) => Object.assign({}, r, { cuenta: ['AT&T', 'TELCEL GPH', ''][i], basico: i === 2, depto: i ? 'POST VENTA' : 'DISPONIBLE', costo: 299, fin: '2027-01-31', carta: [1, 0, undefined][i] })),
    equipos: [Object.assign({}, regs[0], { depto: 'DISPONIBLE' })],
  }, eventos, meses);
  // Va en columnas y el estatus por mes en corridas: un número si nunca cambió, o [código, meses, código, meses…]
  const corridas = (s) => {
    if (typeof s === 'number') return meses.map(() => s);
    const out = [];
    for (let i = 0; i < s.length; i += 2) for (let j = 0; j < s[i + 1]; j++) out.push(s[i]);
    return out;
  };
  const estados = (s) => corridas(s).map((k) => (k < 0 ? null : R.dic[k]));
  assert.deepEqual(estados(R.lineas.s[0]), ['USO', 'RESGUARDO', 'VENDIDO']);
  assert.deepEqual(estados(R.lineas.s[1]), [null, null, 'USO']); // todavía no existía
  assert.equal(typeof R.lineas.s[2], 'number'); // sin cambios: un solo número
  assert.deepEqual([R.lineas.b[2], R.cuentas[R.lineas.c[2]], R.deps[R.lineas.d[1]], R.fechas[R.lineas.f[0]]], [1, '', 'POST VENTA', '2027-01-31']);
  assert.deepEqual(estados(R.equipos.s[0]), ['USO', 'RESGUARDO', 'VENDIDO']);
  // Carta de cancelación (30-oct): 1 sí, 0 no, -1 sin el dato; la portada separa las canceladas con y sin carta
  assert.deepEqual(R.lineas.k, [1, 0, -1]);
  assert.match(LINEAS, /if \(g === 'cancelada'\) \{ b\.canceladas\+\+; b\[l\.k === 1 \? 'conCarta' : l\.k === 0 \? 'sinCarta' : 'sinDato'\]\+\+; \}/);
  // La interfaz lo desempaca a un objeto por registro y guarda la última copia para pintar al instante
  const cli = LINEAS;
  assert.match(cli, /function expandirRegistros\(R\)/);
  assert.match(cli, /registros: expandirRegistros\(Object\.assign\(\{ mesesTotal: r\.meses\.length \}, r\.registros\)\)/);
  assert.match(cli, /const copia = !forzar && !est\.datos \? leerCopiaPanorama\(\) : null;/);
  // La bitácora se lee solo en sus 4 columnas
  assert.match(read('src/services/lineas/LineasPanorama.gs'), /const COLS_CAMBIOS = \['CAMPO', 'FECHA ACTUALIZACION', 'ID_LINEA', 'ANTES'\];/);
  // Cuenta: AT&T factura todo a FRO; Telcel se separa por razón social
  assert.equal(P._cuentaDe('AT&T', 'GPH SERVICIOS CONDOMINALES'), 'AT&T');
  assert.equal(P._cuentaDe('TELCEL', 'GPH SERVICIOS CONDOMINALES'), 'TELCEL GPH');
  assert.equal(P._cuentaDe('Telcel', 'FRACCIONADORA LA ROMITA SA DE CV'), 'TELCEL FRO');
  assert.equal(P._cuentaDe('', ''), '');
  // Portada: líneas activas = no canceladas ni sin línea; RESGUARDO cuenta como disponible (mapeo M6); SIM básicos aparte
  const lineas = LINEAS;
  assert.match(lineas, /'DISPONIBLE': 'disponible', 'RESGUARDO': 'disponible',/);
  assert.match(lineas, /if \(g === 'cancelada' \|\| g === 'sin'\) return;/);
  assert.match(lineas, /if \(l\.b\) \{ r\.basicos\+\+; return; \} \/\/ los SIM básicos no tienen adendum/);
  assert.match(read('src/html/views/lineas/lineas-panorama.html'), /<select id="lnp-mes" disabled>/);
  // Menú: Panorama primero; Reactivación se retiró con su pestaña (30-sep)
  const app = APP;
  assert.match(app, /\{ vista: 'panorama-lineas', etiqueta: 'Panorama', icono: 'layout-dashboard', requiere: 'panorama-lineas'[^\n]*\},\s*\{ vista: 'lineas-telefonicas'/);
  assert.doesNotMatch(app, /'reactivacion-lineas'/);
  assert.match(app, /plantilla: 'tpl-lineas-panorama', init: \(\) => Lineas\.initPanorama\(\)/);
  assert.match(read('src/html/Index.html'), /include\('html\/views\/lineas\/lineas-panorama'\)/);
  assert.match(API, /function apiLineasPanorama\(token, forzar\)/);
});

test('Panorama contra la factura: facturado por mes y cuenta, y las activas de hoy contra la última factura (29-oct)', () => {
  const d = (s) => new Date(s + 'T12:00:00-06:00');
  // FACTURAS: NUMERO EN FACTURA, FECHA DE CORTE, COMPAÑIA, CUENTA PADRE, TOTAL CON IVA, ARCHIVO
  const filas = [
    ['4420000001', d('2026-08-15'), 'AT&T', '507727479', 269.78, 'Factura AT&T · agosto 2026'],
    ['4420000001', d('2026-09-15'), 'AT&T', '507727479', 269.78, 'Factura AT&T · septiembre 2026'],
    ['4420000002', d('2026-08-15'), 'AT&T', '507727479', 269.78, 'Factura AT&T · agosto 2026'], // dejó de cobrarse en sep
    ['4420000003', d('2026-09-15'), 'AT&T', '507727479', 120, 'Factura AT&T · septiembre 2026'], // cancelada: su último cobro
    ['5510000004', '27/09/2026', 'TELCEL', '62637313', 269, 'Estado de cuenta Telcel · septiembre 2026'], // corte como texto; GPH por CUENTAS
    ['5510000005', d('2026-09-27'), 'TELCEL', '99999999', 229, 'Estado de cuenta Telcel FRO · septiembre 2026'], // cuenta sin CUENTAS: FRO por el archivo
    ['', d('2026-09-15'), 'AT&T', '507727479', -100, 'Factura AT&T · septiembre 2026'], // ajuste: suma, no es línea
  ];
  const hoja = { getLastRow: () => filas.length + 1, getRange: (f, c, n) => ({ getValues: () => filas.slice(f - 2, f - 2 + n) }) };
  const LineasDatos = {
    ZONA_APP: 'America/Mexico_City', existeTabla: () => true, tabla: () => ({ hoja }), colIndice: (t, c) => ['NUMERO EN FACTURA', 'FECHA DE CORTE', 'COMPAÑIA', 'CUENTA PADRE', 'TOTAL CON IVA', 'ARCHIVO'].indexOf(c),
    leerTabla: () => [{ 'CUENTA PADRE': '62637313', 'RAZON SOCIAL': 'GPH SERVICIOS CONDOMINALES SC' }],
  };
  const P = new Function('LineasDatos', 'LineasRepo', 'LineasUtil', 'Utilities',
    read('src/services/lineas/LineasPanorama.gs') + '; return LineasPanorama;')(
    LineasDatos, {}, { col: (f, c) => f[c] },
    { formatDate: (x) => x.toISOString().slice(0, 7) });
  const f = P._factura([
    { numero: '4420000001', estatus: 'USO', cuenta: 'AT&T', basico: false },
    { numero: '4420000002', estatus: 'USO', cuenta: 'AT&T', basico: false }, // activa sin cobro en sep
    { numero: '4420000003', estatus: 'CANCELADA', cuenta: 'AT&T', basico: false },
    { numero: '5510000004', estatus: 'DISPONIBLE', cuenta: 'TELCEL GPH', basico: false },
    { numero: '6660000006', estatus: 'USO', cuenta: 'TELCEL FRO', basico: false }, // nunca cobrada
  ]);
  assert.deepEqual(f.meses.map((m) => [m.ym, m.total, m.lineas]), [['2026-08', 539.56, 2], ['2026-09', 787.78, 4]]);
  assert.deepEqual(f.meses[1].cuentas['TELCEL GPH'], { monto: 269, lineas: 1 });
  assert.deepEqual(f.meses[1].cuentas['TELCEL FRO'], { monto: 229, lineas: 1 });
  const c = f.comparacion;
  assert.deepEqual([c.ultimo, c.activas, c.cobradas, c.activasCobradas, c.totalActivasSinCobro, c.totalCobradasNoActivas], ['2026-09', 4, 4, 2, 2, 2]);
  assert.deepEqual(c.activasSinCobro, [['4420000002', 'USO', 'AT&T', '2026-08'], ['6660000006', 'USO', 'TELCEL FRO', '']]);
  assert.deepEqual(c.cobradasNoActivas, [['5510000005', 'NO ESTÁ EN EL INVENTARIO', 'TELCEL FRO', 229], ['4420000003', 'CANCELADA', 'AT&T', 120]]);
  assert.deepEqual(c.porCuenta['AT&T'], { activas: 2, cobradas: 2, activasCobradas: 1, activasSinCobro: 1, cobradasNoActivas: 1 });
  // Montos y números solo con la sección de facturación; el navegador no guarda las listas con números
  assert.match(read('src/services/TelefoniaService.gs'), /return veFacturacion_\(sesion\) \|\| !r\.factura \? r : Object\.assign\(\{\}, r, \{ factura: null \}\);/);
  assert.match(LINEAS, /comparacion: Object\.assign\(\{\}, r\.factura\.comparacion, \{ activasSinCobro: \[\], cobradasNoActivas: \[\] \}\)/);
});

test('Vista rápida en Líneas Telefónicas, responsiva editable y calificación en vivo de la inspección', () => {
  const captura = read('src/services/lineas/LineasCaptura.gs');
  const resp = captura.slice(captura.indexOf('function formularioResponsiva_'), captura.indexOf('function ocultarSecretos_'));
  // Fijos: ID, ID LINEA, NUCO, la línea (deLinea) y NOMBRE CI; modelo e IMEI se corrigen (usuario, 16-oct, L2); el
  // responsable se puede corregir, salvo en Vincular o Cambiar línea (la persona que ya lo tiene, 16-oct).
  // La línea sin equipo (pendiente 2.45, 15-oct): ID, ID LINEA y su línea, fija, sin equipo
  const fijos = [...resp.matchAll(/ro\('([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(fijos, ['ID', 'ID LINEA', 'No TELEFONO', 'SIM', 'COMPAÑIA', 'RAZON SOCIAL', 'ID', 'ID LINEA', 'NUCO', 'NOMBRE CI']);
  // El responsable, fijo solo en Vincular o Cambiar línea (camposResponsable_, personaFija)
  assert.match(captura, /const noEmpleado = o\.personaFija \? fijo\('No EMPLEADO', 'No\. de empleado'\)/);
  assert.match(captura, /const nombre = o\.personaFija \? fijo\('RESPONSABLE', 'Nombre'\)/);
  assert.match(resp, /campo_\('ACCESORIOS', 'Accesorios entregados', 'multi', listaAccesorios_\(acceso\('ACCESORIOS'\)\)\)/);
  const cliente = LINEAS;
  // Sin columna de Acciones (30-sep): clic = vista rápida, doble clic = ficha; la vista rápida trae "Abrir ficha completa"
  assert.doesNotMatch(cliente, /titulo: 'Vista rápida', alHacer/);
  assert.match(cliente, /data-vr-ficha>' \+ icono\('maximize-2'\) \+ ' Abrir ficha completa/);
  assert.match(cliente, /function vistaRapida\(tipo, r, opciones\) \{/);
  assert.match(cliente, /if \(captura\.tipo === 'INSPECCION'\) pintarCalificacionVivo\(\);/);
  assert.match(read('src/html/views/lineas/lineas-telefonicas.html'), /id="ln-calif-vivo" role="status" aria-live="polite" hidden/);
});

test('Navegación de la ficha: migas por lo que es cada nivel, pestaña recordada, clic = vista rápida, fotos en NUCOS y tema marcado', () => {
  const cliente = LINEAS;
  // La línea se nombra por su número (antes decía el NUCO de su equipo) y la inspección por su fecha
  assert.match(cliente, /pila\[pila\.length - 1\]\.etiqueta = 'Línea ' \+ \(l\.numero \|\| '—'\);/);
  assert.doesNotMatch(cliente, /etiqueta = e \? 'NUCO ' \+ \(e\.nuco \|\| '—'\) : 'Línea '/);
  assert.match(cliente, /pila\[pila\.length - 1\]\.etiqueta = 'Inspección' \+ \(fecha\(i\.fecha\)/);
  assert.match(cliente, /actual: pila\.length \? etiquetaMiga\(pila\[pila\.length - 1\]\) : '',/);
  assert.match(cliente, /volver: \{ texto: 'Volver a ' \+ etiquetaMiga\(anterior\)/);
  assert.match(read('src/html/js/componentes/ficha.html'), /'<span class="ficha-miga-actual" aria-current="page">'/);
  // Pestaña recordada al regresar
  assert.match(cliente, /if \(pila\.length\) pila\[pila\.length - 1\]\.pestana = nombre;/);
  assert.match(cliente, /\], \{ activa: \(pila\[pila\.length - 1\] \|\| \{\}\)\.pestana \}\);/);
  // Estilo Drive (30-sep): el clic selecciona; doble clic = ficha completa; con el dedo, tocar = vista rápida
  assert.match(cliente, /alAbrirFila: \(r\) => abrir\(cfg\.detalle, r\.id\),/);
  assert.match(cliente, /alTocarFila: \(r\) => vistaRapida\(cfg\.detalle, r\),/);
  assert.doesNotMatch(cliente, /clicPendiente/);
  // Fotos también en inspecciones de NUCOS y sin la advertencia
  assert.doesNotMatch(cliente, /Esta inspección está en la carpeta NUCOS de Drive/);
  assert.match(cliente, /\(r\.puedeOperar \? '<div class="ln-fotos-despues">/);
  const tel = read('src/services/TelefoniaService.gs');
  assert.match(tel, /const externa = \/\^drive_\/\.test\(String\(id\)\) \? inspeccionNucos_\(String\(id\)\.slice\(6\)\) : null;/);
  assert.match(tel, /function carpetaFotosExtra_\(id\)/);
  assert.match(read('src/services/lineas/LineasCaptura.gs'), /'ORIGEN': externa \? 'NUCOS_FOTOS'/);
  // Tema: el botón del modo actual se marca también al entrar con la sesión guardada
  const app = APP;
  assert.match(app, /function marcarTemaActual\(\)/);
  assert.match(app, /marcarTemaActual\(\); \/\/ entrar con la sesión guardada/);
});

test('Tablas con modo selección, gestos Atrás/Adelante, vista rápida conectada y "Última …" más rápida', () => {
  const dt = read('src/html/js/componentes/datatable.html');
  // Modo selección opcional (no cambia las tablas que no lo piden)
  assert.match(dt, /\$\{cfg\.seleccionable && cfg\.modoSeleccion && !cfg\.seleccionDrive \? `<button type="button" class="secondary dt-btn-modo-seleccion"/);
  assert.match(dt, /\.dt\.dt-con-modo-seleccion:not\(\.dt-modo-seleccion\) \.dt-col-check \{ display: none; \}/);
  assert.match(dt, /if \(!st\.modoSeleccion && \(ev\.ctrlKey \|\| ev\.metaKey\)\) \{ setModoSeleccion\(true\);/);
  assert.match(dt, /tbody\.addEventListener\('pointermove', \(ev\) => \{\s*if \(!arrastre\.inicio/);
  assert.match(dt, /setModoSeleccion, enModoSeleccion: \(\) => st\.modoSeleccion,/);
  const lineas = LINEAS;
  assert.match(lineas, /seleccionable: true, modoSeleccion: true, seleccionDrive: true, accionesDeTabla: false,/);
  // Historial del navegador
  const hist = read('src/html/historial-navegador.html');
  assert.match(hist, /google\.script\.history/);
  assert.match(hist, /api\(\)\.setChangeHandler\(alCambiar\)/);
  assert.match(APP, /if \(typeof HistorialApp !== 'undefined'\) HistorialApp\.alNavegar\(vista, etiqueta\);/);
  assert.match(read('src/html/Index.html'), /include\('html\/historial-navegador'\)/);
  assert.match(lineas, /if \(!sinHistorial\) pasoHistorial\(\);/);
  assert.match(lineas, /HistorialApp\.registrar\('lineas-telefonicas'/);
  // Vista rápida conectada: equipo ↔ línea
  assert.match(lineas, /if \(b\.dataset\.vrIr === 'linea' && suLinea\) vistaRapida\('linea', suLinea, opciones\);/);
  // "Última …": el servidor solo recorre la rama del tipo
  assert.match(read('src/services/lineas/LineasArchivos.gs'), /function archivosNuco\(nuco, soloTipo\)/);
  assert.match(read('src/services/TelefoniaService.gs'), /const r = carpetaNucoDe_\(id, sesion, tipo\);/);
});

test('IDs estandarizados (LIN-…): la ficha encuentra lo que las demás pestañas citan con el ID del AppSheet', () => {
  const normCol = (h) => String(h || '').toUpperCase().replace(/\s+/g, ' ').trim();
  const Util = new Function('LineasDatos', 'LineasArchivos', read('src/services/lineas/LineasUtil.gs') + '\nreturn LineasUtil;')({ normCol: normCol }, {});
  const d = (s) => new Date(s + 'T12:00:00');
  // Como quedó la hoja de pruebas el 29-sep: el padre ya migró y los hijos siguen con el ID viejo
  const hojas = {
    'LINEAS TELEFONICAS': [
      { ID: 'LIN-00000000AAAAAA', 'ID APPSHEET': 'a1b2c3d4', NUCO: '0234', 'NUMERO TELEFONO': '4420000009', TIPO: 'EQUIPO + SIM', 'FECHA REGISTRO': d('2025-01-01') },
      { ID: 'LIN-00000001BBBBBB', 'ID APPSHEET': 'DG001', NUCO: '0900', TIPO: 'EQUIPO + SIM', 'ESTATUS LINEA': 'USO' },
    ],
    'CAMBIOS LINEAS TELEFONICAS': [
      { ID: 'CLI-00000000CCCCCC', 'ID APPSHEET': 'e1', ID_LINEA: 'a1b2c3d4', NUCO: '0234', CAMPO: 'ESTATUS EQUIPO', ANTES: 'RESGUARDO', DESPUES: 'USO', 'FECHA ACTUALIZACION': d('2025-04-22') },
      { ID: 'CLI-00000001DDDDDD', 'ID APPSHEET': 'e2', ID_LINEA: 'a1b2c3d4', NUCO: '0234', CAMPO: 'COMENTARIOS', ANTES: '', DESPUES: 'x', 'FECHA ACTUALIZACION': d('2025-04-23') },
    ],
    HISTORIAL_REASIGNACIONES: [{ ID: 'HIS-00000000EEEEEE', 'ID Historial': 'h1', 'ID Linea': 'a1b2c3d4', 'Fecha de Reasignacion': d('2025-05-01'), 'Responsable Entrante': 'ANA' }],
    'BITACORA DE DESECHO': [],
    'INSPECCIONES LINEAS': [{ ID: 'ILI-00000000FFFFFF', 'ID APPSHEET': '97eb2ad7', 'ID LINEA': 'a1b2c3d4', NUCO: '0234', 'FECHA DE REGISTRO': d('2025-06-01') }],
    'RESPONSIVAS LINEAS': [],
    APP_EVIDENCIAS: [{ ID: 'a6d54e23', TIPO: 'INSPECCION', ORIGEN: 'APPSHEET', ID_REGISTRO: '97eb2ad7', ID_LINEA: 'a1b2c3d4', CARPETA_ID: 'carp1', PDFS_JSON: '[{"id":"pdf1"}]' }],
    // Un movimiento del sistema nuevo registrado antes de migrar: oculta su fila de la bitácora por el ID viejo (e2)
    APP_MOVIMIENTOS: [{ ID: 'd45f50e1', TIPO: 'EDICION', REFS: ',a1b2c3d4,', MOTIVO: 'Prueba', DETALLE_JSON: JSON.stringify({ idsCambios: ['e2'], cambios: [{ campo: 'COMENTARIOS', antes: '', despues: 'x' }] }) }],
    'REACTIVACION DE LINEAS': [],
  };
  const LineasDatos = datosDePrueba_(hojas);
  const Chk = { puntos: () => [] };
  const Repo = new Function('LineasUtil', 'LineasDatos', 'LineasChecklist', 'Utilities', read('src/services/lineas/LineasRepo.gs') + '\nreturn LineasRepo;')(
    Util, LineasDatos, Chk, { formatDate: (f) => f.toISOString().slice(0, 10) });

  // El ID viejo lleva al vigente, y el vigente a los dos
  assert.equal(Repo.idActual('a1b2c3d4'), 'LIN-00000000AAAAAA');
  assert.deepEqual(Repo.idsDeRegistro('LIN-00000000AAAAAA'), ['LIN-00000000AAAAAA', 'a1b2c3d4']);
  assert.equal(Repo.leerRegistroPorId('a1b2c3d4').NUCO, '0234');

  // Historial con el ID nuevo: bitácora, reasignación, inspección con su PDF; el cambio del sistema nuevo no se repite
  const h = Repo.historialDeRegistro('LIN-00000000AAAAAA', true).eventos;
  // Un renglón por acción (paso 3): la edición del sistema nuevo trae su cambio y la de la bitácora ya no sale
  assert.deepEqual(h.map((e) => e.movimiento).sort(), ['Cambio de estatus', 'Edición', 'Inspección', 'Reasignación']);
  assert.equal(h.filter((e) => e.cambios.some((c) => c.campo === 'COMENTARIOS')).length, 1);
  const insp = h.filter((e) => e.movimiento === 'Inspección')[0];
  assert.equal(insp.refId, 'ILI-00000000FFFFFF');
  assert.equal(insp.pdfId, 'pdf1');
  // La inspección apunta a la línea con su ID vigente, no con el del AppSheet
  assert.equal(Repo.evidenciasDeRegistro('LIN-00000000AAAAAA').inspecciones[0].registroId, 'LIN-00000000AAAAAA');


  // Lo nuevo nace con el prefijo de su hoja; la bitácora lleva el mismo ID en ID e ID_CAMBIO
  const datos = read('src/services/lineas/LineasDatos.gs');
  assert.match(datos, /if \(tieneId && !o\['ID'\]\) o\['ID'\] = nuevoId\(nombre\);/);
  assert.match(datos, /return Ids\.nuevo\(Entidades\.prefijo\(nombre\)\);/);
  // Los encabezados en blanco de CAMBIOS se ubican por la columna vecina, no por posición
  assert.match(datos, /'CAMBIOS LINEAS TELEFONICAS': \[\{ vecina: 'ID_LINEA', lado: -1, nombre: 'ID_CAMBIO' \}, \{ vecina: 'ID_LINEA', lado: 1, nombre: 'NUCO' \}\]/);
  const repo = read('src/services/lineas/LineasRepo.gs');
  // La bitácora CAMBIOS ya no se escribe (7.13): solo se lee en el historial
  assert.doesNotMatch(repo, /agregarFilas\(TAB\.CAMBIOS|idCambio_/);
  assert.doesNotMatch(read('src/services/lineas/LineasRegistros.gs') + read('src/services/lineas/LineasCaptura.gs') + read('src/services/lineas/LineasNotificaciones.gs'), /\['ID'\]: LineasDatos\.nuevoIdCorto\(\)|'ID': LineasDatos\.nuevoIdCorto\(\)|const id = LineasDatos\.nuevoIdCorto\(\)/);
  assert.match(read('src/config/Entidades.gs'), /'APP_NOTIFICACIONES': \{ prefijo: 'NTF'/);
});

test('Segunda corrida de IDs (30-sep): ID nuevo, el LIN- de ayer en ID ANTERIOR y el del AppSheet en ID APPSHEET', () => {
  const normCol = (h) => String(h || '').toUpperCase().replace(/\s+/g, ' ').trim();
  const Util = new Function('LineasDatos', 'LineasArchivos', read('src/services/lineas/LineasUtil.gs') + '\nreturn LineasUtil;')({ normCol: normCol }, {});
  const d = (s) => new Date(s + 'T12:00:00');
  // Como quedó la hoja de pruebas el 30-sep en la noche: los hijos citan con el ID del AppSheet o con el de ayer
  const hojas = {
    'LINEAS TELEFONICAS': [
      { ID: 'LIN-000000006SRC6J', 'ID ANTERIOR': 'LIN-000000WRXDPR1F', 'ID APPSHEET': 'a1b2c3d4', NUCO: '0234', TIPO: 'EQUIPO + SIM', 'FECHA REGISTRO': d('2025-01-01') },
      // Alta del sistema nuevo del 29-sep: nunca tuvo ID del AppSheet
      { ID: 'LIN-00000001EPD2BY', 'ID ANTERIOR': 'LIN-00000123K4H0WE', 'ID APPSHEET': '', NUCO: '0439', TIPO: 'EQUIPO' },
      { ID: 'LIN-00000002ZZZZZZ', 'ID ANTERIOR': 'LIN-00000002YYYYYY', 'ID APPSHEET': 'DG001', NUCO: '0900', TIPO: 'EQUIPO + SIM', 'ESTATUS LINEA': 'USO' },
    ],
    'CAMBIOS LINEAS TELEFONICAS': [],
    HISTORIAL_REASIGNACIONES: [], 'BITACORA DE DESECHO': [], 'REACTIVACION DE LINEAS': [],
    'INSPECCIONES LINEAS': [
      { ID: 'ILI-000000008P2V9H', 'ID ANTERIOR': 'ILI-00000000T0DCX2', 'ID APPSHEET': '97eb2ad7', 'ID LINEA': 'a1b2c3d4', NUCO: '0234', 'FECHA DE REGISTRO': d('2025-06-01') },
      // Capturada en el sistema el 30-sep en la mañana: cita a la línea con el LIN- de ayer
      { ID: 'ILI-00000001DMY45Y', 'ID ANTERIOR': 'ILI-66A6A2KYHQ9TKB', 'ID APPSHEET': '', 'ID LINEA': 'LIN-000000WRXDPR1F', NUCO: '0234', 'FECHA DE REGISTRO': d('2026-09-30') },
    ],
    'RESPONSIVAS LINEAS': [],
    APP_EVIDENCIAS: [{ ID: 'EVI-66A6HZFFKCYZ89', TIPO: 'INSPECCION', ORIGEN: 'SISTEMA', ID_REGISTRO: 'ILI-66A6A2KYHQ9TKB', ID_LINEA: 'LIN-000000WRXDPR1F', PDFS_JSON: '[{"id":"pdf2"}]' }],
    APP_MOVIMIENTOS: [{ ID: 'm1', TIPO: 'ALTA', REFS: ',LIN-00000123K4H0WE,', MOTIVO: 'Alta de registro', DETALLE_JSON: '{}' }],
  };
  const LineasDatos = datosDePrueba_(hojas);
  const Repo = new Function('LineasUtil', 'LineasDatos', 'LineasChecklist', 'Utilities', read('src/services/lineas/LineasRepo.gs') + '\nreturn LineasRepo;')(
    Util, LineasDatos, { puntos: () => [] }, { formatDate: (f) => f.toISOString().slice(0, 10) });

  // Cualquiera de los tres IDs lleva al vigente, y el vigente a los tres
  assert.equal(Repo.idActual('a1b2c3d4'), 'LIN-000000006SRC6J');
  assert.equal(Repo.idActual('LIN-000000WRXDPR1F'), 'LIN-000000006SRC6J');
  assert.deepEqual(Repo.idsDeRegistro('LIN-000000006SRC6J'), ['LIN-000000006SRC6J', 'LIN-000000WRXDPR1F', 'a1b2c3d4']);
  assert.deepEqual(Repo.idsDeRegistro('LIN-00000123K4H0WE'), ['LIN-00000001EPD2BY', 'LIN-00000123K4H0WE']);
  assert.equal(Repo.leerRegistroPorId('LIN-000000WRXDPR1F').NUCO, '0234');

  // Las dos inspecciones aparecen: la del AppSheet y la del sistema (con su PDF, citado con el ILI- de ayer)
  const insp = Repo.evidenciasDeRegistro('LIN-000000006SRC6J').inspecciones;
  assert.equal(insp.length, 2);
  assert.ok(insp.every((i) => i.registroId === 'LIN-000000006SRC6J'));
  // El alta del 29-sep sigue en el historial aunque su REFS tenga el LIN- de ayer
  assert.ok(Repo.historialDeRegistro('LIN-00000001EPD2BY', true).eventos.length >= 1);
});

test('Selección como en los equipos Apple: cuadro con el mouse, Shift+clic, Ctrl/Cmd+A y un Esc para salir', () => {
  const dt = read('src/html/js/componentes/datatable.html');
  // Cuadro (Finder): solo con mouse y solo en tablas con modoSeleccion (las de los compañeros no cambian)
  assert.match(dt, /scrollTabla\.addEventListener\('pointerdown', \(ev\) => \{\s*if \(!cfg\.modoSeleccion \|\| ev\.pointerType !== 'mouse'/);
  assert.match(dt, /modo: ev\.ctrlKey \|\| ev\.metaKey \? 'alternar' : \(ev\.shiftKey \? 'agregar' : 'reemplazar'\)/);
  assert.match(dt, /const UMBRAL_MARCO = 6;/);
  // La tabla no brinca al aparecer la barra de seleccionados, y el clic de soltar no abre la vista rápida
  assert.match(dt, /function mantenerTablaQuieta_\(\)/);
  assert.match(dt, /raiz\.addEventListener\('click', \(ev\) => \{\s*if \(!arrastre\.ignorarClic[\s\S]*?ev\.stopPropagation\(\);/);
  // El arrastre por filas queda para el dedo (desde las casillas)
  assert.match(dt, /if \(!st\.modoSeleccion \|\| ev\.button !== 0 \|\| ev\.shiftKey \|\| ev\.pointerType === 'mouse'\) return;/);
  // Shift+clic fuera del modo: rango desde la última fila tocada (Mail)
  assert.match(dt, /if \(!st\.modoSeleccion && ev\.shiftKey\) \{/);
  // Ctrl/Cmd+A marca las filas filtradas; un Esc quita la selección y sale del modo
  assert.match(dt, /if \(tecla === 'a' && cfg\.modoSeleccion && !cfg\.seleccionUnica && !ev\.shiftKey\)/);
  assert.match(dt, /if \(!panel && !st\.editando && st\.modoSeleccion && enEsta\) setModoSeleccion\(false\);/);
});


test('Estatus del 30-sep: listas nuevas, línea sin estatus en blanco, valores viejos y departamento DISPONIBLE', () => {
  const repoSrc = read('src/services/lineas/LineasRepo.gs');
  // Listas acordadas con Líneas (sin acentos, como el AppSheet)
  // PARA VENTA CON DETALLE, de resguardo (usuario, 13-oct)
  assert.match(repoSrc, /estatusEquipo: \['USO', 'RESGUARDO', 'PARA VENTA', 'PARA VENTA CON DETALLE', 'PARA DESECHO', 'VENDIDO', 'DONADO', 'DESECHADO', 'EXTRAVIO-ROBO'\]/);
  assert.match(repoSrc, /estatusLinea: \['USO', 'DISPONIBLE', 'EN PROCESO DE CANCELACION', 'CANCELADA'\]/);
  // Quitar la línea deja ESTATUS LINEA en blanco (antes "SIN LINEA")
  assert.match(repoSrc, /'FIN PLAN': '', 'ESTATUS LINEA': '', 'FECHA CAMBIO TEMPORAL'/);
  // DISPONIBLE se agrega a la lista de departamentos; CONTROL INTERNO no se quita
  assert.match(repoSrc, /departamentos: juntar\(\[DEPARTAMENTO_DISPONIBLE\], unicos\(ch, 'DEPARTAMENTO'\)\)/);
  assert.match(repoSrc, /const DEPARTAMENTO_DISPONIBLE = 'DISPONIBLE';/);

  const LineasUtil = new Function('LineasDatos', 'LineasArchivos', read('src/services/lineas/LineasUtil.gs') + '; return LineasUtil;')({ normCol: (c) => String(c).toUpperCase().trim() }, {});
  const Repo = {
    CATALOGO: {
      tipos: ['EQUIPO', 'EQUIPO + SIM', 'LINEA'],
      estatusEquipo: ['USO', 'RESGUARDO', 'PARA VENTA', 'PARA DESECHO', 'VENDIDO', 'DONADO', 'DESECHADO', 'EXTRAVIO-ROBO'],
      estatusLinea: ['USO', 'DISPONIBLE', 'EN PROCESO DE CANCELACION', 'CANCELADA'],
    },
    ESTATUS_EN_BLANCO: { 'ESTATUS LINEA': ['SIN LINEA'], 'ESTATUS EQUIPO': ['N/A'] },
    TAB: { LINEAS: 'LINEAS TELEFONICAS' }, TIPOS_CON_EQUIPO: { 'EQUIPO': 'CELULAR', 'EQUIPO + SIM': 'CELULAR' },
  };
  const Reg = new Function('LineasRepo', 'CacheService', 'Utilities', 'SpreadsheetApp', 'Config', 'LineasUtil', 'LineasDatos',
    read('src/services/lineas/LineasRegistros.gs') + '; return LineasRegistros;')(Repo, { getScriptCache: () => ({ get: () => '', put: () => {} }) }, {}, {}, {}, LineasUtil, {});
  const u = { correo: 'x@y.z', nombre: 'X' };
  const cat = { departamentos: ['CONTROL INTERNO', 'DISPONIBLE', 'VENTAS'] };
  const campo = (els, c) => els.filter((e) => e.columna === c)[0];

  // "SIN LINEA" y "N/A" viejos se muestran en blanco; otro valor viejo se conserva para que el formulario lo marque
  const base = { TIPO: 'EQUIPO', 'ESTATUS LINEA': 'SIN LINEA', 'ESTATUS EQUIPO': 'FUERA DE INVENTARIO', DEPARTAMENTO: 'CONTROL INTERNO' };
  const els = Reg._elementos(base, cat, u, { nuevo: false });
  assert.equal(campo(els, 'ESTATUS LINEA').valor, '');
  assert.equal(campo(els, 'ESTATUS EQUIPO').valor, 'FUERA DE INVENTARIO');
  // Corregir equipo: USO, los de almacén (PARA VENTA CON DETALLE 20-nov; PARA VENTA y PARA DESECHO 25-nov) y los finales
  // (usuario, 21-oct; pendiente 2.55); el alta, todos
  assert.deepEqual(campo(els, 'ESTATUS EQUIPO').opciones, Repo.CATALOGO.estatusEquipo.filter((x) => ['USO', 'RESGUARDO', 'PARA VENTA', 'PARA VENTA CON DETALLE', 'PARA DESECHO', 'VENDIDO', 'DONADO', 'DESECHADO', 'EXTRAVIO-ROBO'].indexOf(x) >= 0));
  assert.deepEqual(campo(Reg._elementos({}, cat, u, { nuevo: true, parte: 'EQUIPO' }), 'ESTATUS EQUIPO').opciones, Repo.CATALOGO.estatusEquipo);
  // Corregir equipo sin la pestaña Responsable (usuario, 16-oct; pendiente 2.50); en el alta sí
  assert.ok(!els.some((e) => ['RESPONSABLE', 'NO EMPLEADO', 'DEPARTAMENTO'].indexOf(e.columna) >= 0));
  const alta = Reg._elementos(base, cat, u, { nuevo: true, parte: 'EQUIPO' });
  assert.ok(campo(alta, 'DEPARTAMENTO').opciones.indexOf('DISPONIBLE') >= 0 && campo(alta, 'DEPARTAMENTO').opciones.indexOf('CONTROL INTERNO') >= 0);
  assert.equal(Reg._elementos({ TIPO: 'EQUIPO', 'ESTATUS EQUIPO': 'N/A' }, cat, u, { nuevo: false }).filter((e) => e.columna === 'ESTATUS EQUIPO')[0].valor, '');
  assert.ok(!Reg._elementos({ TIPO: 'LINEA' }, cat, u, { nuevo: false }).some((e) => e.columna === 'ESTATUS EQUIPO')); // una línea sola no tiene equipo

  // Los estatus se cambian en Editar (sin «Cambiar estatus», usuario 4-oct); el valor viejo sin tocar no bloquea otros
  // cambios; uno fuera de la lista se rechaza
  const soloEstatus = els.filter((e) => e.tipo !== 'campo' || ['ESTATUS LINEA', 'ESTATUS EQUIPO'].indexOf(e.columna) >= 0);
  const sinTocar = Reg._resolver(soloEstatus, base, { 'ESTATUS EQUIPO': 'FUERA DE INVENTARIO', 'ESTATUS LINEA': '' }, { nuevo: false });
  assert.deepEqual(sinTocar.errores, []);
  const cambia = Reg._resolver(soloEstatus, base, { 'ESTATUS EQUIPO': 'VENDIDO', 'ESTATUS LINEA': '' }, { nuevo: false });
  assert.equal(cambia.valores['ESTATUS EQUIPO'], 'VENDIDO');
  assert.match(Reg._resolver(soloEstatus, base, { 'ESTATUS EQUIPO': 'CANCELADO' }, { nuevo: false }).errores.join(' | '), /Estatus del equipo: VALOR NO ENCONTRADO EN LA LISTA/);
  // La persona de la línea sola se corrige en Corregir (usuario, 4-oct): siempre editable; en blanco solo con Mandar a
  // resguardo. La del equipo, solo con la Responsiva (usuario, 16-oct; pendiente 2.50)
  assert.equal(campo(Reg._elementos({ TIPO: 'LINEA', RESPONSABLE: 'ANA' }, cat, u, { nuevo: false }), 'RESPONSABLE').editable, 'SIEMPRE');
  assert.ok(!Reg._elementos({ TIPO: 'EQUIPO', RESPONSABLE: 'ANA' }, cat, u, { nuevo: false }).some((e) => e.columna === 'RESPONSABLE'));

  // Colores de los estatus nuevos
  const cliente = LINEAS;
  ['DISPONIBLE', 'PARA VENTA', 'PARA DESECHO', 'EXTRAVIO-ROBO'].forEach((e) => assert.match(cliente, new RegExp(`'${e}': '(azul|ambar|rojo)'`), e));
});

test('Historial con las pestañas retiradas: lee lo migrado a APP_MOVIMIENTOS y no repite si la pestaña aún existe', () => {
  const normCol = (h) => String(h || '').toUpperCase().replace(/\s+/g, ' ').trim();
  const Util = new Function('LineasDatos', 'LineasArchivos', read('src/services/lineas/LineasUtil.gs') + '\nreturn LineasUtil;')({ normCol: normCol }, {});
  const d = (s) => new Date(s + 'T12:00:00');
  const reasig = { ID: 'HIS-00000000EEEEEE', 'ID Historial': 'h1', 'ID Linea': 'a1b2c3d4', 'Fecha de Reasignacion': d('2025-05-01'),
    'Responsable Saliente': 'LUIS', 'Responsable Entrante': 'ANA', 'Departamento Saliente': 'VENTAS', 'Departamento Entrante': 'COBRANZA' };
  const desecho = { ID: 'DES-00000000GGGGGG', ID_DESECHO: 'x1', ID_EQUIPO: 'a1b2c3d4', 'FOLIO DESECHO': 'DR0007', MOTIVO: 'PANTALLA ROTA', 'FECHA DE DESECHO': d('2025-07-01') };
  const migrado = (hoja, fila) => ({ ID: 'MOV-' + fila.ID, TIPO: 'HISTORICO', REFS: ',a1b2c3d4,', FECHA: d('2025-05-01'),
    DETALLE_JSON: JSON.stringify({ hojaAnterior: hoja, fila: fila }) });
  const base = () => ({
    'LINEAS TELEFONICAS': [{ ID: 'LIN-00000000AAAAAA', 'ID APPSHEET': 'a1b2c3d4', NUCO: '0234', TIPO: 'EQUIPO', 'FECHA REGISTRO': d('2025-01-01') }],
    'CAMBIOS LINEAS TELEFONICAS': [],
    'INSPECCIONES LINEAS': [], 'RESPONSIVAS LINEAS': [], APP_EVIDENCIAS: [],
    APP_MOVIMIENTOS: [migrado('HISTORIAL_REASIGNACIONES', reasig), migrado('BITACORA DE DESECHO', desecho)],
  });
  const repoCon = (hojas) => new Function('LineasUtil', 'LineasDatos', 'LineasChecklist', 'Utilities', read('src/services/lineas/LineasRepo.gs') + '\nreturn LineasRepo;')(
    Util, datosDePrueba_(hojas), { puntos: () => [] }, { formatDate: (f) => f.toISOString().slice(0, 10) });

  // Sin las pestañas (así queda la BD de pruebas): la reasignación y el desecho salen de APP_MOVIMIENTOS
  const h = repoCon(base()).historialDeRegistro('LIN-00000000AAAAAA', true).eventos;
  const reas = h.filter((e) => e.movimiento === 'Reasignación');
  assert.equal(reas.length, 1);
  assert.deepEqual(reas[0].cambios, [{ campo: 'RESPONSABLE', antes: 'LUIS', despues: 'ANA' }, { campo: 'DEPARTAMENTO', antes: 'VENTAS', despues: 'COBRANZA' }]);
  assert.match(reas[0].cambiosTexto, /DEPARTAMENTO: VENTAS → COBRANZA/);
  assert.equal(reas[0].fecha.getTime(), d('2025-05-01').getTime()); // la fecha vuelve a ser Date
  const desechado = h.filter((e) => e.movimiento === 'Desecho')[0];
  assert.equal(desechado.comentario, 'PANTALLA ROTA');
  assert.match(desechado.detalle, /Folio DR0007/);
  // El movimiento migrado no sale además como movimiento del sistema nuevo
  assert.equal(h.length, 2);

  // Con la pestaña todavía presente (antes de borrarla, o producción): no se repite
  const conHoja = base();
  conHoja.HISTORIAL_REASIGNACIONES = [reasig];
  conHoja['BITACORA DE DESECHO'] = [desecho];
  const h2 = repoCon(conHoja).historialDeRegistro('LIN-00000000AAAAAA', true).eventos;
  assert.equal(h2.filter((e) => e.movimiento === 'Reasignación').length, 1);
  assert.equal(h2.filter((e) => e.movimiento === 'Desecho').length, 1);
});

test('Mandar a resguardo (30-sep): persona en blanco, línea según el adendum, asesor y bandeja de Pau', () => {
  const src = read('src/services/lineas/LineasResguardos.gs');
  const Util = new Function('LineasDatos', 'LineasArchivos', read('src/services/lineas/LineasUtil.gs') + '\nreturn LineasUtil;')({ normCol: (c) => String(c).toUpperCase().trim() }, {});
  const Notif = { _diaFinPlan: (v) => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(v || '')); return m ? m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2) : ''; } };
  const R = new Function('LineasUtil', 'LineasNotificaciones', 'LineasDatos', 'LineasRepo', 'LineasRegistros', 'Utilities',
    src + '\nreturn LineasResguardos;')(Util, Notif, { ZONA_APP: 'America/Mexico_City' }, {}, {}, {});

  // Datos de la persona en blanco (eran N/A; usuario, 4-oct); PIN y cuenta solo si tenían algo (NO APLICA se respeta);
  // el patrón se borra
  const fila = { RESPONSABLE: 'ANA', PUESTO: 'GERENTE', 'JEFE DIRECTO': 'LUIS', DIRECTOR: 'EVA', 'PIN WHATSAPP': '123456', 'PIN EQUIPO': 'NO APLICA',
    'CUENTA GOOGLE': '', PATRON: '1-2-3', 'NOMBRE SEGUNDO RESPONSABLE': 'LUIS' };
  const pedido = { DEPARTAMENTO: 'DISPONIBLE', SEDE: 'QUERETARO', 'OFICINA / DESARROLLO': 'JARDINES', 'ESTATUS EQUIPO': 'RESGUARDO', 'ESTATUS LINEA': 'DISPONIBLE', COMENTARIO: 'baja por renuncia' };
  const c = R._cambiosResguardo(fila, pedido, true);
  ['RESPONSABLE', 'PUESTO', 'JEFE DIRECTO', 'DIRECTOR', 'PIN WHATSAPP', 'NOMBRE SEGUNDO RESPONSABLE'].forEach((k) => assert.equal(c[k], '', k));
  assert.ok(!('NOMBRE QUIEN USA' in c), '«quien lo usa» se quitó (6-oct)');
  assert.ok(!Object.keys(c).some((k) => c[k] === 'N/A'));
  assert.equal(R._cambiosResguardo(Object.assign({}, fila, { 'CUENTA GOOGLE': 'N/A' }), pedido, true)['CUENTA GOOGLE'], ''); // un N/A viejo también
  assert.ok(!('PIN EQUIPO' in c) && !('CUENTA GOOGLE' in c));
  assert.equal(c.PATRON, '');
  assert.equal(c.DEPARTAMENTO, 'DISPONIBLE');
  assert.equal(c['ESTATUS LINEA'], 'DISPONIBLE');
  assert.equal(c.COMENTARIOS, 'BAJA POR RENUNCIA');
  assert.ok(!('ESTATUS LINEA' in R._cambiosResguardo(fila, pedido, false))); // sin línea no se toca su estatus
  // Equipo, IMEI, SIM, accesorios, razón social, compañía y costo del plan se conservan
  ['EQUIPO', 'IMEI', 'NUMERO SIM', 'ACCESORIOS', 'RAZON SOCIAL', 'COMPAÑIA', 'COSTO PLAN', 'NUMERO TELEFONO'].forEach((k) => assert.ok(!(k in c), k));

  // Línea: vencido → cancelación; vigente, sin fecha o SIM básico → disponible
  assert.equal(R._propuestaLinea('EQUIPO + SIM', R._vigencia('01/01/2025', '2026-09-30')), 'EN PROCESO DE CANCELACION');
  assert.equal(R._propuestaLinea('EQUIPO + SIM', R._vigencia('28/11/2026', '2026-09-30')), 'DISPONIBLE');
  assert.equal(R._propuestaLinea('EQUIPO + SIM', R._vigencia('', '2026-09-30')), 'DISPONIBLE');
  assert.equal(R._propuestaLinea('EQUIPO + SIM BASICO', R._vigencia('01/01/2025', '2026-09-30')), 'DISPONIBLE');
  assert.deepEqual(R._vigencia('28/11/2026', '2026-09-30'), { fin: '28/11/2026', vigencia: 'vigente' });

  // Asesor por compañía y razón social (hoja de Bren)
  assert.equal(R.asesorPara('AT&T', 'FRACCIONADORA LA ROMITA SA DE CV'), 'KARLA');
  assert.equal(R.asesorPara('TELCEL', 'FRACCIONADORA LA ROMITA SA DE CV'), 'WILBERTO');
  assert.equal(R.asesorPara('TELCEL', 'GPH SERVICIOS CONDOMINALES'), 'ALFREDO');

  // Quién aprueba: quien edita Resguardos y cancelaciones (Pau por correo, y ADMIN); el área de Líneas solo la ve y
  // manda desde Líneas telefónicas, con el permiso de ese módulo (usuario, 12-oct)
  assert.equal(R.puedeAprobar({ correo: 'pau@ciudadmaderas.com', puedeAprobar: true }), true);
  assert.equal(R.puedeAprobar({ correo: 'otro@ciudadmaderas.com' }), false);
  const tel = read('src/services/TelefoniaService.gs');
  assert.match(tel, /puedeAprobar: permisos\[MODULO_RESGUARDOS\] === Permisos\.EDICION/);
  ['formularioResguardo', 'mandarResguardo', 'mandarCancelacion'].forEach((f) =>
    assert.match(tel, new RegExp('function ' + f + '\\(token[^)]*\\) \\{\\s+const sesion = operar_\\(token\\);'), f + ' pide editar Líneas telefónicas'));
  assert.doesNotMatch(read('src/config/Entornos.gs'), /LINEAS_APROBADORES_RESGUARDO/);
  assert.deepEqual(R.ESTATUS_EQUIPO_RESGUARDO, ['RESGUARDO', 'PARA VENTA', 'PARA VENTA CON DETALLE', 'PARA DESECHO']);

  // Confirmar la cancelación: línea CANCELADA y TIPO sin línea, esté donde esté la línea (pendiente 3.12)
  assert.match(src, /Object\.assign\(\{\}, LineasRepo\.VALORES_SIN_LINEA, \{ 'ESTATUS LINEA': 'CANCELADA' \}\)/);
  assert.match(src, /cambios\['TIPO'\] = LineasRepo\.tipoSinLinea/);
  assert.match(src, /'CANCELACION_LINEA', usuario, porId, true\);/);
  // Aviso solo para quien aprueba
  const notif = read('src/services/lineas/LineasNotificaciones.gs');
  assert.match(notif, /return !para \|\| \(para === PARA_APROBADORES && esAprobador\);/);
  // Cliente: Mandar a resguardo desde 1, con su propio formulario; vista de la bandeja
  const cliente = LINEAS;
  assert.match(cliente, /async function abrirResguardo\(filas, opciones\)/);
  assert.match(cliente, /llamar\('apiLineasMandarResguardo', equipos\.map\(\(q\) => q\.id\),\s+Object\.assign\(\{ comentario: valores\._MOTIVO, ticket: valores\._TICKET, porEquipo: porEquipo, corregir: corregir \}, extra\)\)/);
  // La inspección de cada equipo que viene de una persona, dentro de la acción (pendiente 2.6; usuario, 3-oct)
  assert.match(cliente, /const hechas = await inspeccionesEnFlujo\(deUnaPersona, 'al mandarlo a resguardo', \{/);
  assert.match(src, /LineasCaptura\.exigirInspeccion\(\(d\.inspecciones \|\| \{\}\)\[id\], LineasDatos\.idsDeFila\(f\),/);
  assert.match(cliente, /function initResguardos\(\)/);
  assert.match(APP, /vista: 'resguardos-lineas'[^\n]*plantilla: 'tpl-lineas-resguardos', init: \(\) => Lineas\.initResguardos\(\)/);
  assert.match(read('src/config/Entidades.gs'), /'APP_RESGUARDOS': \{ prefijo: 'RSG'/);
  // En el historial se leen con nombre (no RESGUARDO / CANCELACION_LINEA)
  assert.match(read('src/services/lineas/LineasRepo.gs'), /RESGUARDO: 'Resguardo', CANCELACION_LINEA: 'Cancelación de línea', VENTA: 'Venta'/);
});

test('PARA VENTA y PARA DESECHO siguen la lógica de Mandar a resguardo (usuario, 30-sep)', () => {
  const reg = read('src/services/lineas/LineasRegistros.gs');
  const resg = read('src/services/lineas/LineasResguardos.gs');
  const cliente = LINEAS;
  // Sin el aviso confirmado el servidor no deja llegar a esos estatus por la edición directa
  assert.match(reg, /function exigirFormularioResguardo_\(tipo, estatusAntes, estatusNuevo\)/);
  assert.match(reg, /LineasResguardos\.ESTATUS_EQUIPO_RESGUARDO\.indexOf\(nuevo\)/);
  assert.equal((reg.match(/exigirFormularioResguardo_\(/g) || []).length, 2, 'definición + editar');
  // Editar ya no abre el formulario de resguardo (usuario, 8-oct): avisa que no entra al panel y se guarda con sinPanel
  assert.match(cliente, /cambiaA\('ESTATUS EQUIPO', ESTATUS_EQUIPO_RESGUARDO\)/);
  // Sin regla de estatus (usuario, 4-oct): cada equipo ofrece la lista completa; el que ya está en el panel se corrige,
  // sin restricciones (pendiente 3.12; sustituye al estatus fijo del 20-oct; lo prueba lineas-resguardo-cancelacion)
  assert.match(cliente, /const posibles = q\.opcionesEstatus \|\| form\.estatusEquipo;/);
  assert.doesNotMatch(cliente, /estatusFijo|ln-pastilla-fija/);
  assert.doesNotMatch(resg, /LineasAcciones\.hayCamino|estatusPosibles/);
  // Con su renglón abierto se corrige (Corregir resguardo, pendiente 3.12); sin renglón abierto, Pau lo recibe
  assert.match(resg, /if \(!corregir && abierto\) \{ omitidos\.push/);
  assert.match(resg, /LineasDatos\.actualizarFila\(TAB, abierto\._fila,/);
  assert.match(resg, /'ESTADO': ESTADO\.PENDIENTE, 'RECIBIO': '',/);
});

test('Selección como en Google Drive y "Mandar a cancelación" (usuario, 30-sep)', () => {
  const dt = read('src/html/js/componentes/datatable.html');
  // Clic = seleccionar esa fila; Ctrl alterna; Shift rango; sin reescribir las filas (el doble clic sigue llegando)
  assert.match(dt, /function clicDrive\(id, teclasOriginales\)/);
  // Como en Drive: la fila se marca al instante y solo la barra entra después (con doble clic no se asoma)
  assert.match(dt, /\.dt-barra-sel:not\(\[hidden\]\) \{ animation: dt-barra-entra 90ms ease-out 100ms both; \}/);
  assert.match(dt, /if \(ev\.detail >= 2\) return;   \/\/ segundo clic de un doble clic/);
  assert.doesNotMatch(dt, /ESPERA_DOBLE_CLIC|clicDriveConEspera/);
  assert.match(dt, /else st\.seleccion = new Set\(\[id\]\);/);
  assert.match(dt, /function pintarSeleccion\(\)/);
  // Barra con lo más usado y ⋮ con el resto; clic derecho y ⋮ de la fila con todas
  assert.match(dt, /<div class="dt-barra-sel" role="toolbar"/);
  assert.match(dt, /accionesEnBarra = aplican\.filter\(\(a\) => a\.enBarra\);/);
  assert.match(dt, /tbody\.addEventListener\('contextmenu'/);
  assert.match(dt, /celdaMas\(botonIcono\('dt-btn-mas', 'ellipsis-vertical'/);
  // El cuadro solo empieza fuera de las filas, y queda espacio vacío abajo para arrastrarlo
  assert.match(dt, /if \(cfg\.seleccionDrive && ev\.target\.closest\('tbody tr\[data-id\]'\)\) return;/);
  assert.match(dt, /\.dt\.dt-drive \.dt-scroll table \{ margin-bottom: 56px; \}/);
  // Con el dedo: tocar abre, mantener presionado entra al modo selección
  assert.match(dt, /if \(fila && cfg\.alTocarFila\) cfg\.alTocarFila\(fila\);/);
  assert.match(dt, /setModoSeleccion\(true\);\s*if \(navigator\.vibrate\)/);
  // Líneas: sin botón "Seleccionar"; Detalles sigue a la selección en un panel sin fondo
  const lineas = LINEAS;
  assert.match(lineas, /function accionesSeleccionDe\(modulo\)/);
  assert.match(lineas, /if \(detallesAbiertos && filas\.length === 1 && modulo === memoria\.modulo && vigente\(\)\) mostrarDetalles/);
  assert.match(lineas, /if \(o\.noModal\) document\.body\.append\(elemento\); else document\.body\.append\(fondo, elemento\);/);
  // Ficha: solo Nueva inspección y Nueva responsiva a la vista, el resto en ⋮; la línea también (con equipo sin capturas)
  assert.match(lineas, /data-ln-ficha-mas="' \+ esc\(tipo\)/);
  assert.doesNotMatch(lineas, /data-ln-estatus=|data-ln-editar=/);
  // "Ver carpeta en Drive" del equipo va en el ⋮, sola (fuera de Documentos); mismo nombre en la tabla Documentos
  assert.match(lineas, /botonesFicha\('data-equipo-id', id, 'equipo', operarEquipo && conDocumentos\('equipo', e\.estatus, filaDelIndice\('equipo', id\)\.panel\), '', true\)/);
  assert.match(lineas, /texto: 'Ver carpeta en Drive', separador: true,/);
  assert.match(lineas, /\.concat\(documentos, drive, operar \? editar\.concat\(vinculo\) : \[\], historial\)/);
  assert.doesNotMatch(lineas, /Abrir carpeta/);
  assert.match(lineas, /botonesFicha\('data-linea-id', id, 'linea', puedeOperarLinea && !e && conDocumentos\('linea', l\.estatus\),/);
  assert.match(lineas, /function abrirMenuFicha\(boton\)/);
  // Mandar a cancelación: cliente, API y servidor; la pestaña Resguardos solo muestra renglones con equipo
  assert.match(lineas, /llamar\('apiLineasMandarCancelacion', conNumero\.map\(\(x\) => x\.id\)/);
  assert.match(lineas, /vista === 'RESGUARDOS' \? todas\.filter\(\(f\) => f\.ESTADO\)/);
  assert.match(API, /function apiLineasMandarCancelacion\(token, ids, datos\)/);
  const resg = read('src/services/lineas/LineasResguardos.gs');
  assert.match(resg, /function mandarCancelacion\(ids, datos, usuario, opciones\)/);
  assert.match(resg, /'SOLICITO_CORREO': usuario\.correo, 'SOLICITO_NOMBRE': usuario\.nombre, 'ESTADO': '',/);
  // Con cualquiera de los IDs del registro: la bandeja guarda el que tenía al mandarlo (reestructura, etapa 3)
  assert.match(resg, /if \(enCancelacion_\(cancelando, f\)\)/);
  assert.match(resg, /const ids = \[txt\(LineasUtil\.col\(f, 'ID LINEA'\)\)\]\.concat\(LineasDatos\.idsDeFila\(f\)\)\.filter\(Boolean\);/);
  // Una línea suelta conserva su número al confirmar la cancelación
  assert.match(resg, /if \(!LineasRepo\.TIPOS_CON_EQUIPO\[tipo\]\) return \{ 'ESTATUS LINEA': 'CANCELADA' \};/);
});

test('Ajustes a la selección estilo Drive: contador simple, clic fuera, sin Copiar/Exportar/Abrir ficha, documentos separados', () => {
  const dt = read('src/html/js/componentes/datatable.html');
  assert.match(dt, /const cuenta = `\$\{filas\.length\} \$\{plural\(filas\.length, 'seleccionado'\)\}`;/);
  assert.doesNotMatch(dt, /1 seleccionado · \$\{etiquetaDe/);
  assert.match(dt, /document\.addEventListener\('pointerdown', alPresionarFuera\);/);
  assert.match(dt, /cfg\.accionesDeTabla === false \? \[\] : \[accionCopiar\]/);
  assert.match(dt, /class="dt-menu-titulo">\$\{esc\(a\.tituloGrupo\)\}/);
  const lineas = LINEAS;
  assert.doesNotMatch(lineas, /texto: 'Abrir ficha'/);
  // Inspección en documentos, junto a la Responsiva (pendientes 2.49 y 2.50, 16-oct); Ver la última, solo en la ficha (12-oct)
  assert.match(lineas, /texto: 'Inspección', maximo: 1, enBarra: false, grupo: 'documentos',\s+visible: \(f\) => operar\(f\) && conDocumentos\('equipo', f\[0\]\.estatus, f\[0\]\.panel\),/);
  assert.doesNotMatch(lineas, /Nueva inspección/);
  assert.doesNotMatch(lineas, /texto: 'Nueva responsiva'/);
  assert.doesNotMatch(lineas, /texto: 'Ver última inspección', maximo: 1/);
  assert.match(lineas, /conservarSeleccion: \(el\) => !!el\.closest\('#ln-listado \.ln-cuadro, #ln-modal-captura, \.ln-menu-flotante'\)/);
  // Documentos, historial, bandeja…: sin columna de Acciones; sus botones van a la barra y al clic derecho
  assert.match(dt, /const hayAccionesFila = accionesFila\.length > 0 && !\(cfg\.seleccionDrive && cfg\.seleccionable\);/);
  assert.match(dt, /visible: \(filas\) => !a\.visible \|\| a\.visible\(filas\[0\]\), alHacer: \(filas\) => a\.alHacer\(filas\[0\]\),/);
  // Documentos e Historial: una fila a la vez (no hay acciones masivas)
  assert.match(dt, /const teclas = cfg\.seleccionUnica \? \{\} : teclasOriginales;/);
  assert.match(dt, /if \(cfg\.seleccionUnica\) return;   \/\/ sin selección de varias, no hay cuadro/);
  assert.equal((lineas.match(/seleccionUnica: true,/g) || []).length, 2);
});

test('Correcciones de Líneas: evidencia en Drive con enlace directo a la línea (1-oct)', () => {
  const Cor = new Function(read('src/services/lineas/LineasCorrecciones.gs') + '\nreturn LineasCorrecciones;')();
  const archivos = {
    'FACTURA.pdf': { id: 'pdf1', hoja: false },
    'R 4461446462 - FACTURA.jpg': { id: 'rec1', hoja: false },
    'BARRIDO.xls': { id: 'hoja1', hoja: true, gids: { Sheet0: 0, 'CANCELACIÓN DE LÍNEAS': 77 } },
  };
  const e = Cor.enlacesDe([
    { etiqueta: 'Factura AT&T cta 643495915', archivo: 'FACTURA.pdf', recorte: 'R 4461446462 - FACTURA.jpg', paginas: [2, 4] },
    { etiqueta: 'Barrido AT&T', archivo: 'BARRIDO.xls', hoja: 'Sheet0', fila: 234, columnas: 12 },
    { etiqueta: 'Hoja de Bren', archivo: 'BARRIDO.xls', hoja: 'CANCELACIÓN DE LÍNEAS', fila: 177, columnas: 28 },
    { etiqueta: 'Venta', archivo: 'NO-SUBIDO.pdf' }, // lo que no está en Drive no aparece
  ], archivos);
  assert.equal(e.length, 3);
  // PDF: el recorte con la línea marcada (Drive no abre un PDF en una página) y el documento con sus páginas
  assert.deepEqual(e[0].linea, { url: 'https://drive.google.com/file/d/rec1/view', texto: 'Ver la línea marcada' });
  assert.equal(e[0].original.texto, 'Abrir el documento completo (págs. 2, 4)');
  // Hoja de Google (el Excel convertido): directo al renglón
  assert.equal(e[1].linea.url, 'https://docs.google.com/spreadsheets/d/hoja1/edit#gid=0&range=A234:L234');
  assert.equal(e[1].linea.texto, 'Ver el renglón 234');
  assert.equal(e[2].linea.url, 'https://docs.google.com/spreadsheets/d/hoja1/edit#gid=77&range=A177:AB177');
  // Sin recorte subido: solo el documento
  assert.equal(Cor.enlacesDe([{ etiqueta: 'X', archivo: 'FACTURA.pdf', recorte: 'falta.jpg' }], archivos)[0].linea, null);
  // Subir: solo ADMIN y solo los tipos de la carpeta de evidencias
  assert.throws(() => Cor.subirEvidencia({ esAdmin: false }, 'a.pdf', 'application/pdf', ''), /Solo ADMIN/);
  assert.throws(() => Cor.subirEvidencia({ esAdmin: true }, 'script.gs', 'text/plain', ''), /no permitido/);
  assert.throws(() => Cor.subirEvidencia({ esAdmin: true }, '../a.pdf', 'application/pdf', ''), /no permitido/);
  const cli = read('src/html/js/lineas-correcciones.html');
  assert.match(cli, /C\.llamar\('apiLineasCorreccionesSubirEvidencia', f\.name, f\.type \|\| '', await leerBase64\(f\)\)/);
  assert.match(cli, /for \(const f of manifiesto\) await una\(f\);/); // evidencias.json al final
  assert.match(read('src/services/lineas/LineasCorrecciones.gs'), /function apiLineasCorreccionesSubirEvidencia\(token, nombre, mime, base64\) \{\r?\n  const sesion = Auth\.requiereRol\(token, \[Config\.ROLES\.ADMIN\]\);/);
});

test('Correcciones de Líneas (módulo temporal, 30-sep): cargas que conservan, reabren y verifican', () => {
  const Cor = new Function(read('src/services/lineas/LineasCorrecciones.gs') + '\nreturn LineasCorrecciones;')();
  let n = 0;
  const nuevoId = () => 'COR-' + (++n);
  const caso = (llave, extra) => Object.assign({ llave: llave, clave: 'B1', categoria: 'Fuera de inventario', prioridad: 2, nuco: '3', idAppsheet: 'a1', numero: '', tipo: 'EQUIPO', campo: 'ESTATUS EQUIPO', inventario: 'FUERA DE INVENTARIO', evidencia: '', quePasa: 'q', sugerencia: 's', fuente: 'f' }, extra);
  const auto = { nuco: '1', idAppsheet: 'x', tipo: 'EQUIPO', campo: 'ESTATUS LINEA', antes: 'SIN LINEA', despues: '', regla: 'M1', queHace: 'SIN LINEA en blanco', quien: 'SISTEMA (mapeo)', evidencia: 'Inventario' };
  const d1 = new Date(2026, 8, 30, 21);

  // Primera carga: todo nace PENDIENTE y lo aplicado solo como AL MIGRAR
  const c1 = Cor.combinar([], { carga: '2026-09-30T20:00:00', fechaInventario: '2026-09-28', casos: [caso('B1|3|E'), caso('B4|9|E'), caso('B13|5|P')], automaticos: [auto] }, d1, nuevoId);
  assert.deepEqual(c1.resumen, { nuevos: 3, siguen: 0, reabiertos: 0, verificados: 0, quitados: 0, automaticos: 1 });
  assert.deepEqual(c1.filas.map((f) => f.ESTADO), ['PENDIENTE', 'PENDIENTE', 'PENDIENTE', 'AL MIGRAR']);

  // Líneas atiende: B1 corregido, B13 no aplica
  const hoja = c1.filas.map((f) => Object.assign({}, f));
  Object.assign(hoja[0], { ESTADO: 'CORREGIDO', ATENDIDO_EN: new Date(2026, 9, 2, 10) });
  Object.assign(hoja[2], { ESTADO: 'NO APLICA', COMENTARIO: 'No se limpian', ATENDIDO_EN: new Date(2026, 9, 2, 10) });

  // Misma foto del inventario, cambió una regla (B4 ya no sale): lo no tocado se quita; lo atendido se conserva
  const c2 = Cor.combinar(hoja, { carga: '2026-10-01T09:00:00', fechaInventario: '2026-09-28', casos: [caso('B1|3|E'), caso('B13|5|P')], automaticos: [] }, d1, nuevoId);
  assert.deepEqual(c2.resumen, { nuevos: 0, siguen: 2, reabiertos: 0, verificados: 0, quitados: 1, automaticos: 0 });
  assert.equal(c2.filas.find((f) => f.LLAVE === 'B1|3|E').ESTADO, 'CORREGIDO');

  // Inventario POSTERIOR a cuando se marcó: lo corregido que sigue apareciendo se reabre; lo que ya no aparece se verifica
  const c3 = Cor.combinar(hoja, { carga: '2026-10-10T09:00:00', fechaInventario: '2026-10-09', casos: [caso('B1|3|E')], automaticos: [auto] }, d1, nuevoId);
  const por = (k) => c3.filas.find((f) => f.LLAVE === k);
  assert.equal(por('B1|3|E').ESTADO, 'PENDIENTE');
  assert.match(por('B1|3|E').COMENTARIO, /Reabierto: sigue en la conciliación con el inventario del 2026-10-09/);
  assert.equal(por('B4|9|E').ESTADO, 'VERIFICADO');
  assert.equal(por('B13|5|P').ESTADO, 'NO APLICA');   // "no aplica" no se toca
  assert.equal(c3.filas.filter((f) => f.TIPO === 'AUTOMATICO').length, 1);   // lo aplicado solo se reemplaza

  // Aislado para poder borrarlo: API en su archivo, semilla fuera de git, una línea en cada lugar compartido
  assert.match(read('.gitignore'), /src\/services\/lineas\/LineasCorreccionesSemilla\.gs/);
  assert.match(read('src/services/lineas/LineasCorrecciones.gs'), /function apiLineasCorreccionesMarcar\(token, accion, ids, comentario\)/);
  assert.doesNotMatch(API, /Correcciones/);
  assert.match(APP, /vista: 'correcciones-lineas'[^\n]*plantilla: 'tpl-lineas-correcciones', init: \(\) => LineasCorrecciones\.init\(\)/);
  assert.match(read('src/config/Entidades.gs'), /'APP_CORRECCIONES': \{ prefijo: 'COR'/);
  assert.match(read('package.json'), /"correcciones:semilla": "node tools\/correcciones-semilla\.cjs"/);
});

test('Notificaciones de seguimiento (30-sep): equipos sin recibir, cancelaciones sin confirmar y líneas disponibles vencidas', () => {
  const LineasUtil = new Function('LineasDatos', 'LineasArchivos', read('src/services/lineas/LineasUtil.gs') + '; return LineasUtil;')({ normCol: (c) => String(c).toUpperCase().trim() }, {});
  const Ntf = new Function('LineasUtil', 'LineasDatos', 'Utilities', read('src/services/lineas/LineasNotificaciones.gs') + '; return LineasNotificaciones;')(
    LineasUtil, { ZONA_APP: 'America/Mexico_City' },
    { formatDate: (d) => d.toISOString().slice(0, 10) });
  const d = (s) => new Date(s + 'T12:00:00Z');
  const firmar = (ids) => ids.slice().sort().join('+');
  // El aviso es uno por semana: el lunes de la semana del 30-sep-2026 (miércoles) es el 28
  assert.equal(Ntf._semana('2026-09-30'), '2026-09-28');
  assert.equal(Ntf._semana('2026-09-28'), '2026-09-28');
  const resguardos = [
    { ID: 'RSG-1', NUCO: '0101', ESTADO: 'PENDIENTE DE RECEPCION', FECHA: d('2026-09-26') },   // 4 días: sí
    { ID: 'RSG-2', NUCO: '0102', ESTADO: 'PENDIENTE DE RECEPCION', FECHA: d('2026-09-29') },   // 1 día: todavía no
    { ID: 'RSG-3', NUCO: '0103', ESTADO: 'EN RESGUARDO', FECHA: d('2026-09-01') },             // ya recibido
    { ID: 'RSG-4', NUMERO: '4421110000', CANCELACION: 'CARTA ENVIADA', FECHA: d('2026-08-20'), CARTA_ENVIADA_EN: d('2026-09-10') }, // 20 días: sí
    { ID: 'RSG-5', NUMERO: '4421110001', CANCELACION: 'CARTA ENVIADA', FECHA: d('2026-09-20'), CARTA_ENVIADA_EN: d('2026-09-25') }, // 5 días: no
    { ID: 'RSG-6', NUMERO: '4421110002', CANCELACION: 'POR FIRMAR', FECHA: d('2026-09-20') },  // 10 días por firmar: sí
    { ID: 'RSG-7', NUMERO: '4421110003', CANCELACION: 'CANCELADA', FECHA: d('2026-08-01') },   // ya cancelada
  ];
  const linea = (id, estatus, fin, tipo) => ({ ID: id, TIPO: tipo || 'EQUIPO + SIM', 'ESTATUS LINEA': estatus, 'FIN PLAN': fin, 'NUMERO TELEFONO': '44200000' + id });
  const lineas = [
    linea('11', 'DISPONIBLE', d('2026-04-08')),                 // vencida y guardada: se sigue pagando
    linea('12', 'RESGUARDO', d('2026-01-31')),                  // valor viejo de "disponible": también
    linea('13', 'DISPONIBLE', d('2027-01-31')),                 // vigente: no
    linea('14', 'USO', d('2026-01-31')),                        // en uso: no (la usa alguien)
    linea('15', 'DISPONIBLE', d('2026-01-31'), 'EQUIPO + SIM BASICO'), // SIM básico: sin adendum
  ];
  const a = Ntf._seguimiento(lineas, resguardos, '2026-09-30', firmar);
  const por = (t) => a.filter((x) => x.tipo === t)[0];
  assert.deepEqual(a.map((x) => x.tipo), ['SIN_RECIBIR', 'CANCELACION_PENDIENTE', 'DISPONIBLE_VENCIDA']);
  assert.equal(por('SIN_RECIBIR').clave, 'SIN_RECIBIR|2026-09-28|RSG-1');
  assert.match(por('SIN_RECIBIR').mensaje, /NUCO 0101\.$/);
  assert.equal(por('SIN_RECIBIR').para, Ntf.PARA_APROBADORES);
  assert.equal(por('CANCELACION_PENDIENTE').clave, 'CANCELACION_PENDIENTE|2026-09-28|RSG-4+RSG-6');
  assert.match(por('CANCELACION_PENDIENTE').mensaje, /1 con la carta enviada hace 15 días o más.*1 por firmar desde hace 7 días o más: 4421110000 y 4421110002\./);
  assert.equal(por('DISPONIBLE_VENCIDA').clave, 'DISPONIBLE_VENCIDA|2026-09-28|11+12');
  assert.equal(por('DISPONIBLE_VENCIDA').para, ''); // lo ve todo el equipo de Líneas
  assert.match(por('DISPONIBLE_VENCIDA').titulo, /· 2$/);
  // Sin nada que avisar: ningún aviso vacío
  assert.deepEqual(Ntf._seguimiento([], [], '2026-09-30', firmar), []);
  // Las líneas para cancelar ya tienen su tipo; la vista sabe a dónde lleva cada uno
  assert.equal((read('src/services/lineas/LineasResguardos.gs').match(/avisar_\('CANCELACION', 'Líneas para cancelar · '/g) || []).length, 2);
  const vista = read('src/html/notificaciones.html');
  assert.match(vista, /DISPONIBLE_VENCIDA: \{ grupo: 'pagos', icono: 'banknote', color: 'vencida', accion: 'Ver líneas disponibles', estatus: \['lineas', \['DISPONIBLE', 'RESGUARDO'\]\]/);
  assert.match(LINEAS, /valores: Array\.isArray\(f\.estatus\) \? f\.estatus : \[f\.estatus\]/);
  assert.match(vista, /const AGRUPAR_DESDE = 3;/);
  assert.match(LINEAS, /irConEstatus: irConEstatus, \/\/ desde Notificaciones/);
});

test('la etiqueta "auto" y el par Folio/Nucco solo viven en sus componentes', () => {
  // Cada motor de formularios ponía (o se le olvidaba poner) su propia etiqueta "auto": la
  // regla es declararlo (data-auto, CampoAuto.llenar, Formulario.sugerir/setSoloLectura)
  // y que componentes/campo-auto.html la pinte. Lo mismo con el par Folio/Nucco.
  const html = filesBelow(path.join(root, 'src', 'html')).filter((f) => f.endsWith('.html'));
  const fuera = (patron, permitidos) => html
    .filter((f) => !permitidos.some((p) => f.endsWith(p)))
    .filter((f) => patron.test(fs.readFileSync(f, 'utf8')))
    .map((f) => path.relative(root, f));
  assert.deepEqual(fuera(/auto-tag/, ['styles.html', path.join('componentes', 'campo-auto.html')]), [],
    'usa data-auto o CampoAuto en vez de escribir <span class="auto-tag">');
  assert.deepEqual(fuera(/function wireFolioYNucco_|vehiculosPorFolioONucco/, []), [],
    'usa FolioNucco.ligar en vez de otra copia del par Folio/Nucco');
  // El Nucco es lo que más se usa (oct-2026): donde se pide un vehículo por folio, también por Nucco.
  // Formulario: buscar.nucco. Escrito a mano: FolioNucco.ligar / FolioNucco.montar con su campo Nucco.
  const piden = html.filter((f) => /Folio del veh[ií]culo/.test(fs.readFileSync(f, 'utf8')));
  assert.deepEqual(piden.filter((f) => !/nucco/i.test(fs.readFileSync(f, 'utf8'))).map((f) => path.relative(root, f)), [],
    'este formulario pide el folio del vehículo pero no ofrece el Nucco');
  html.forEach((f) => {
    const src = fs.readFileSync(f, 'utf8');
    for (const m of src.matchAll(/buscar: \{\s*campo: 'FOLIO'[\s\S]*?\n {8}\},/g)) {
      assert.match(m[0], /nucco: \{ vehiculos:/, path.relative(root, f) + ': el Formulario busca por folio sin buscar.nucco');
    }
  });
  // Ya no hay campos Nucco escritos a mano fuera del formulario (los reemplazó buscar.nucco)
  assert.doesNotMatch(read('src/html/views/verificaciones.html') + read('src/html/views/sensores.html'), /id="(ver|sen)-nucco"/);
  const index = read('src/html/Index.html');
  const pos = (n) => index.indexOf("componentes/" + n + "'");
  assert.ok(pos('campo-auto') > 0 && pos('campo-auto') < pos('folio-nucco') && pos('folio-nucco') < pos('formulario'),
    'campo-auto y folio-nucco se incluyen antes de formulario (que los usa)');
});

test('lo que está cargando se pinta con Carga (el esqueleto), no con otro "Cargando…" a mano', () => {
  // 5-nov-2026: había ~40 "Cargando…" escritos a mano (spinner + texto) y tres esqueletos propios (DataTable, Help
  // Desk, Líneas). Ahora: Carga.html(forma) o data-carga en una vista (componentes/carga.html). Lo que sí se queda:
  // el aviso de una acción (toastCargando('Guardando…')), un botón ocupado (btn….innerHTML), un <option> de un select
  // y una nota junto a datos que ya se ven (un <span>). FirmaExterna.html es una página aparte, sin los componentes.
  const exentos = [path.join('componentes', 'carga.html'), 'FirmaExterna.html'];
  const html = filesBelow(path.join(root, 'src', 'html')).filter((f) => f.endsWith('.html') && !exentos.some((e) => f.endsWith(e)));
  const malos = [];
  html.forEach((f) => {
    fs.readFileSync(f, 'utf8').split('\n').forEach((linea, i) => {
      if (/\b(btn|boton)\w*\.innerHTML\s*=/.test(linea)) return;
      if (/spinner"><\/span>\s*Cargando|>\s*Cargando[^<'"]*…\s*<\/(p|div)>|class="(dt-skel|hd-esqueleto)"/.test(linea)) {
        malos.push(path.relative(root, f) + ':' + (i + 1));
      }
    });
  });
  assert.deepEqual(malos, [], 'usa Carga.html(forma) o <div data-carga="forma"> (componentes/carga.html)');
  // Carga va justo después de Formato: los componentes y los módulos ya lo pueden usar al pintar
  const index = read('src/html/Index.html');
  const pos = (n) => index.indexOf("componentes/" + n + "'");
  assert.ok(pos('formato') > 0 && pos('carga') > pos('formato') && pos('carga') < pos('datatable'), 'carga se incluye después de formato y antes de datatable');
});

test('los formularios por columnas usan un solo motor (CamposHoja)', () => {
  // Vehículos, Caja Chica y Arqueos traían cada uno su copia de pintar/leer/llenar campos
  // (y tres copias de llenarSelect). Ahora delegan en componentes/campos-hoja.html.
  // (Las fichas de solo lectura, seccionesFicha*, son otra cosa: muestran, no capturan.)
  const modulos = { 'src/html/js/app-vehiculos.html': 'VEHICULO', 'src/html/js/app-cajachica.html': 'CAJACHICA', 'src/html/js/app-arqueos.html': 'ARQUEO' };
  Object.keys(modulos).forEach((m) => {
    const src = read(m);
    const lista = 'CAMPOS_' + modulos[m];
    ['html', 'recolectar', 'poblar'].forEach((metodo) => {
      assert.match(src, new RegExp('CamposHoja\\.' + metodo + '\\(' + lista + '\\b'), m + ': ' + metodo + ' delega en CamposHoja');
    });
    assert.doesNotMatch(src, /function llenarSelect\(id, valores\) \{\s*\n/, m + ': llenarSelect delega en CamposHoja.llenarOpciones');
    assert.doesNotMatch(src, /\.normalize\('NFD'\)\.replace/, m + ': slugCampo delega en CamposHoja.slug');
  });
  const index = read('src/html/Index.html');
  assert.ok(index.indexOf("componentes/campos-hoja'") > 0 && index.indexOf("componentes/campos-hoja'") < index.indexOf("include('html/js/app')"),
    'campos-hoja se incluye antes de app.html (slugCampo delega en él)');
});

test('los formularios que antes iban escritos a mano también se declaran en CamposHoja', () => {
  // Uber, Tickets, Incidencias, Reasignaciones y Cambios de Monto tenían sus campos escritos
  // a mano en la vista (dos veces cuando había Editar) y su propio recolectar/poblar.
  // Ahora la vista solo deja el contenedor y el módulo declara la lista.
  const casos = [
    ['uber', 'src/html/js/app-uber.html', 'CAMPOS_UBER', ['form-uber', 'form-editar-uber']],
    ['tickets', 'src/html/js/app-tickets.html', 'CAMPOS_TICKET', ['form-ticket', 'form-editar-ticket']],
    ['incidencias', 'src/html/js/app-incidencias.html', 'CAMPOS_INCIDENCIA', ['form-incidencia', 'form-editar-incidencia', 'form-cerrar-incidencia']],
    ['reasignaciones-vehiculares', 'src/html/js/app-reasignaciones.html', 'CAMPOS_REASIGNACION', ['form-reasignacion-vehicular']],
    ['cambios-monto-cch', 'src/html/js/app-cajachica.html', 'CAMPOS_CAMBIO_MONTO', ['form-cambio-monto']],
  ];
  casos.forEach(([vista, modulo, lista, formularios]) => {
    const html = read('src/html/views/' + vista + '.html');
    formularios.forEach((id) => {
      const desde = html.indexOf('<form id="' + id + '"');
      assert.ok(desde > 0, vista + ': existe ' + id);
      const form = html.slice(desde, html.indexOf('</form>', desde));
      assert.doesNotMatch(form, /class="field"/, vista + ': ' + id + ' no trae campos escritos a mano');
      assert.match(form, new RegExp('id="campos-' + id + '"'), vista + ': ' + id + ' tiene su contenedor');
    });
    const src = read(modulo);
    assert.match(src, new RegExp('CamposHoja\\.html\\(' + lista + '\\b'), modulo + ': pinta ' + lista + ' con CamposHoja');
    assert.match(src, new RegExp('CamposHoja\\.recolectar\\(' + lista + '\\b'), modulo + ': lee ' + lista + ' con CamposHoja');
  });
  assert.doesNotMatch(APP, /function (recolectar|poblar)(Uber|Ticket)\(/, 'sin recolectar/poblar propios de Uber y Tickets');
});

test('formularios por pasos: el indicador y la navegación son el componente Pasos (fase 5.6)', () => {
  // Cada formulario por pasos traía su copia de "Paso x de y / Atrás / Siguiente". Formulario y Líneas ya usan Pasos;
  // lo que falta migrar está aquí y esta lista SOLO SE ACHICA: al migrar una pantalla, baja su número (o quítala).
  // Inspecciones se queda aparte por ahora: su "Siguiente" es asíncrono (busca el vehículo y carga el checklist), los
  // pasos cambian al elegir la unidad y "completo" sale de las respuestas; Pasos todavía no hace nada de eso.
  const PENDIENTES = {
    'src/html/js/modulos/inspecciones.html': 1,
  };
  const encontrado = {};
  filesBelow(path.join(root, 'src')).filter((f) => f.endsWith('.html')).forEach((file) => {
    const rel = path.relative(root, file).replace(/\\/g, '/');
    if (rel.endsWith('componentes/pasos.html')) return;
    const n = (fs.readFileSync(file, 'utf8').match(/class="form-paso-chip/g) || []).length;
    if (n) encontrado[rel] = n;
  });
  assert.deepEqual(encontrado, PENDIENTES, 'Un formulario por pasos usa Pasos.htmlChips y Pasos.navegar (componentes/pasos.html)');
  const formulario = read('src/html/js/componentes/formulario.html');
  assert.match(formulario, /Pasos\.htmlChips\(/);
  assert.match(formulario, /const nav = pasos \? Pasos\.navegar\(\{/);
  assert.match(formulario, /if \(caja\) marcarError\(caja, mensaje\);/);
  const index = read('src/html/Index.html');
  assert.ok(index.indexOf("include('html/js/componentes/pasos')") < index.indexOf("include('html/js/componentes/formulario')"), 'Pasos antes de Formulario');
});

test('responsivo: solo los cortes del sistema (640 / 1024) y matchMedia solo en Pantalla', () => {
  // Los dos cortes viven en componentes/pantalla.html (ver su encabezado). Cada archivo usaba
  // el suyo (520, 600, 700, 760, 900…) y la misma pantalla era celular para un módulo y
  // escritorio para otro. Un @media de ancho solo puede usar estos; hover/pointer/prefers-* sí.
  const PERMITIDOS = new Set(['(max-width: 640px)', '(max-width: 1024px)', '(min-width: 641px)', '(min-width: 1025px)']);
  // Lo que falta migrar (plan de diseño responsivo, oct-2026). Esta lista SOLO SE ACHICA: un
  // archivo nuevo no puede entrar, y al migrar uno hay que bajar su número aquí (si no, falla).
  const PENDIENTES = {
    'src/html/views/relaciones.html': { cortes: 1, matchMedia: 0 },
  };
  const encontrado = {};
  filesBelow(path.join(root, 'src')).filter((f) => f.endsWith('.html')).forEach((file) => {
    const rel = path.relative(root, file).replace(/\\/g, '/');
    const src = fs.readFileSync(file, 'utf8');
    let cortes = 0;
    for (const m of src.matchAll(/@media([^{]*)\{/g)) {
      for (const w of m[1].matchAll(/\((?:max|min)-width:\s*[^)]*\)/g)) {
        if (!PERMITIDOS.has(w[0].replace(/\s+/g, ' '))) cortes++;
      }
    }
    const matchMedia = rel.endsWith('componentes/pantalla.html') ? 0 : (src.match(/matchMedia\s*\(/g) || []).length;
    if (cortes || matchMedia) encontrado[rel] = { cortes, matchMedia };
  });
  assert.deepEqual(encontrado, PENDIENTES,
    'Un @media de ancho usa (max-width: 640px) o (max-width: 1024px), y "¿es celular?" se pregunta con Pantalla.* ' +
    '(componentes/pantalla.html). Si migraste un archivo, baja su número en PENDIENTES (o quítalo).');
  // Rejillas de campos: .form-rejilla + data-columnas (se acomodan solas en tableta y celular),
  // nunca columnas fijas en línea, que en celular dejaban 3 campos de 100px y cortaban el último
  const enLinea = filesBelow(path.join(root, 'src/html/views')).filter((f) => f.endsWith('.html'))
    .filter((f) => /style="[^"]*grid-template-columns/.test(fs.readFileSync(f, 'utf8')))
    .map((f) => path.relative(root, f).replace(/\\/g, '/'));
  assert.deepEqual(enLinea, [], 'Usa class="form-rejilla" data-columnas="N" (styles.html) en vez de grid-template-columns en línea');
  // Pantalla se carga antes que todo lo que la usa
  const index = read('src/html/Index.html');
  const pos = (nombre) => index.indexOf("include('html/" + nombre + "')");
  assert.ok(pos('js/componentes/pantalla') > 0, 'Index.html incluye Pantalla');
  ['notificaciones', 'js/app', 'js/lineas', 'shell-movil'].forEach((n) =>
    assert.ok(pos('js/componentes/pantalla') < pos(n), 'Pantalla va antes de ' + n));
});

test('Mandar a resguardo: formulario intermedio informativo y la persona solo queda en blanco ahí (usuario, 4-oct)', () => {
  const cliente = LINEAS;
  // El formulario lo arma formularioResguardo, que también abre el panel de Pau (21-oct)
  assert.match(cliente, /const fr = formularioResguardo\(form, \{ corregir: corregir, estatus: estatusInicial \}\);/);
  const resg = cliente.slice(cliente.indexOf('function formularioResguardo('), cliente.indexOf('// Resguardos y cancelaciones (bandeja de Pau'));
  // Equipo, línea y adendum informativos (como la inspección); solo se captura destino, comentario y ticket
  ["titulo(q, 'EQUIPO'", "titulo(q, 'LÍNEA'", "titulo(q, 'ADENDUM'", "titulo(q, 'DESTINO'"].forEach((t) => assert.ok(resg.includes(t), t));
  assert.match(resg, /soloLectura: true, editable: 'NUNCA'/);
  ["'INICIO PLAN', 'Inicio'", "'FIN PLAN', 'Fin'", "'COSTO PLAN', 'Costo del plan'", "'VIGENCIA', 'Vigencia'"].forEach((t) => assert.ok(resg.includes(t), t));
  assert.doesNotMatch(resg, /RESPONSABLE|Mismos datos para todos|ln-nota'>|class="ln-nota">' \+ icono\('info'|COMENTARIO DE ESTE EQUIPO/);
  assert.match(resg, /campo\('_MOTIVO', 'Comentario', 'area'/);
  const servidor = read('src/services/lineas/LineasResguardos.gs');
  assert.match(servidor, /inicioPlan: linea \? inicio : '', costoPlan: linea \? txt\(LineasUtil\.col\(f, 'COSTO PLAN'\)\) : '',/);
  assert.doesNotMatch(servidor, /const NA = 'N\/A'/);
  // Editar no deja en blanco los datos de la persona: solo «Mandar a resguardo»
  const reg = read('src/services/lineas/LineasRegistros.gs');
  assert.match(reg, /const PERSONA_SOLO_RESGUARDO = \['NO EMPLEADO', 'RESPONSABLE', 'PUESTO', 'JEFE DIRECTO', 'DIRECTOR', 'PIN WHATSAPP', 'PIN EQUIPO', 'CUENTA GOOGLE'\]\s+\.concat\(ORDEN_ADICIONALES/);
  assert.match(reg, /solo «Mandar a resguardo» lo deja en blanco/);
  const enBlanco = new Function('texto_', "return (v) => ['', 'N/A', 'NA', 'N / A', '-'].indexOf(texto_(v).trim().toUpperCase()) >= 0;")((v) => (v == null ? '' : String(v)));
  assert.ok(reg.includes("const enBlanco_ = (v) => ['', 'N/A', 'NA', 'N / A', '-'].indexOf(texto_(v).trim().toUpperCase()) >= 0;"));
  assert.ok(enBlanco('') && enBlanco('n/a') && !enBlanco('NO APLICA') && !enBlanco('ANA'));
});

test('Mandar a resguardo: estatus con su significado, línea vencida a cancelación, sin confirmación y procesos en la inspección (usuario, 4-oct)', () => {
  const cliente = LINEAS;
  const resg = cliente.slice(cliente.indexOf('function formularioResguardo('), cliente.indexOf('// Resguardos y cancelaciones (bandeja de Pau')) +
    cliente.slice(cliente.indexOf('async function abrirResguardo('), cliente.indexOf('async function abrirCancelacion('));
  // Significado de cada estatus al pasar el ratón: chips, botones del resguardo y opciones de Cambiar estatus
  assert.match(cliente, /const SIGNIFICADO_ESTATUS = \{/);
  ['USO', 'RESGUARDO', 'PARA VENTA', 'PARA DESECHO', 'DISPONIBLE', 'EN PROCESO DE CANCELACION'].forEach((e) => assert.ok(cliente.includes("'" + e + "': '"), e));
  assert.match(cliente, /' title="' \+ esc\(ayudas\[v\]\) \+ '"'/);
  assert.match(cliente, /\(ayuda \? ' title="' \+ esc\(ayuda\) \+ '"' : ''\)/);
  // Adendum vencido: la línea va a cancelación y se elige panel o CANCELADA directo (usuario, 16-oct; pendiente 2.50);
  // vigente o sin fecha, se elige DISPONIBLE o cancelación
  assert.match(resg, /const vencido = q\.propuestaLinea === 'EN PROCESO DE CANCELACION';/);
  assert.match(resg, /const opciones = vencido && !corregir \? \[q\.propuestaLinea, LINEA_SIN_PANEL\] : form\.estatusLinea;[\s\S]{0,200}valor: opciones\.indexOf\(actual\['ESTATUS LINEA'\]\) >= 0 \? actual\['ESTATUS LINEA'\] : \(vencido \? '' : q\.propuestaLinea\),[\s\S]{0,120}notas: \{ \[LINEA_SIN_PANEL\]: NOTA_SIN_PANEL \}/);
  assert.match(read('src/services/lineas/LineasResguardos.gs'), /if \(vencida \|\| \(corregir && pedido\.directa\)\) pedido\['ESTATUS LINEA'\] = pedido\.directa \? LINEA_SIN_PANEL : LINEA_CANCELACION;/);
  // Sin ventana de confirmación
  assert.doesNotMatch(resg, /Confirmar\.pedir/);
  // Inspección dentro del resguardo: responsable en blanco, solo las personas de procesos, y no se copia la persona
  const captura = read('src/services/lineas/LineasCaptura.gs');
  assert.match(captura, /const PERSONAS_PROCESOS = \['DAFNE DONIS GARCIA', 'GAMALIEL JAIR MORA GONZALEZ', 'YOVANNI NAVA PERALTA'\];/);
  assert.match(captura, /const persona = \(c\) => \(enAccion \? '' : \(resp \? deResp\(c, ''\) : v\(columnaFicha_\(c\)\)\)\);/);
  assert.match(captura, /lista\('RESPONSABLE', 'Nombre', o\.soloProcesos \? PERSONAS_PROCESOS : \[\]/);
  assert.match(captura, /o\.soloProcesos \? \{ soloLista: true \} : \{\}/);
  assert.match(captura, /if \(\(e\.control === 'lista' \|\| e\.soloLista\) && e\.opciones/);
  assert.match(captura, /else if \(!datos\.enAccion\) COPIA_INSPECCION_A_LINEA/);
  assert.match(cliente, /cbx\.setOpciones\(e\.soloLista \? unirOpciones\(ops\.filter/);
});

test('Historial único (paso 3): MOVIMIENTOS un renglón por acción, ediciones del AppSheet juntas y responsable y estatus de ese momento', () => {
  const normCol = (h) => String(h || '').toUpperCase().replace(/\s+/g, ' ').trim();
  const Util = new Function('LineasDatos', 'LineasArchivos', read('src/services/lineas/LineasUtil.gs') + '\nreturn LineasUtil;')({ normCol: normCol }, {});
  const d = (s) => new Date(s);
  const hojas = {
    'LINEAS TELEFONICAS': [{ ID: 'EQU-00000000AAAAAA', NUCO: '0234', TIPO: 'EQUIPO + SIM', RESPONSABLE: '', 'ESTATUS EQUIPO': 'RESGUARDO', 'ESTATUS LINEA': 'DISPONIBLE' }],
    // Una edición del AppSheet: dos campos con un minuto de diferencia, la misma persona
    'CAMBIOS LINEAS TELEFONICAS': [
      { ID: 'CLI-1', ID_LINEA: 'EQU-00000000AAAAAA', CAMPO: 'ESTATUS EQUIPO', ANTES: 'RESGUARDO', DESPUES: 'USO', 'ACTUALIZADO POR': 'BREN', 'FECHA ACTUALIZACION': d('2025-04-22T10:00:00') },
      { ID: 'CLI-2', ID_LINEA: 'EQU-00000000AAAAAA', CAMPO: 'IMEI', ANTES: '1', DESPUES: '2', 'ACTUALIZADO POR': 'BREN', 'FECHA ACTUALIZACION': d('2025-04-22T10:01:00') },
    ],
    'INSPECCIONES LINEAS': [], 'RESPONSIVAS LINEAS': [], APP_EVIDENCIAS: [], APP_MOVIMIENTOS: [],
    MOVIMIENTOS: [
      { ID: 'MVT-1', FECHA: d('2026-10-01T09:00:00'), ACCION: 'REASIGNACION', 'ID EQUIPO': 'EQU-00000000AAAAAA', 'ID LINEA': 'LIN-00000000BBBBBB',
        COMENTARIO: 'CAMBIO DE AREA', TICKET: '101751', CAMBIOS: JSON.stringify([{ campo: 'RESPONSABLE', antes: 'LUIS', despues: 'ANA' }]), QUIEN: 'EMMANUEL · e@x.mx', ORIGEN: 'A MANO' },
      { ID: 'MVT-2', FECHA: d('2026-10-04T09:00:00'), ACCION: 'RESGUARDO', 'ID EQUIPO': 'EQU-00000000AAAAAA', 'ID LINEA': 'LIN-00000000BBBBBB',
        COMENTARIO: 'BAJA', TICKET: '', QUIEN: 'EMMANUEL · e@x.mx', ORIGEN: 'A MANO',
        CAMBIOS: JSON.stringify([{ campo: 'ESTATUS EQUIPO', antes: 'USO', despues: 'RESGUARDO' }, { campo: 'ESTATUS LINEA', antes: 'USO', despues: 'DISPONIBLE' }, { campo: 'RESPONSABLE', antes: 'ANA', despues: '' }]) },
      // De otro equipo: no sale
      { ID: 'MVT-3', FECHA: d('2026-10-04T10:00:00'), ACCION: 'EDICION', 'ID EQUIPO': 'EQU-00000001CCCCCC', COMENTARIO: 'X', CAMBIOS: '' },
    ],
  };
  const NucoVinculo = new Function(read('src/services/lineas/LineasNucoVinculo.gs') + '\nreturn LineasNucoVinculo;')();
  const Repo = new Function('LineasUtil', 'LineasDatos', 'LineasChecklist', 'Utilities', 'LineasNucoVinculo', read('src/services/lineas/LineasRepo.gs') + '\nreturn LineasRepo;')(
    Util, datosDePrueba_(hojas), { puntos: () => [] }, { formatDate: (f) => f.toISOString().slice(0, 10) }, NucoVinculo);
  const h = Repo.historialDeRegistro('EQU-00000000AAAAAA', true).eventos;
  assert.deepEqual(h.map((e) => e.movimiento), ['Resguardo', 'Reasignación', 'Cambio de estatus']);
  // De ese momento: después del resguardo, sin persona; después de la reasignación, ANA en USO; después de la edición, LUIS
  assert.deepEqual(h.map((e) => [e.responsable, e.estatusEquipo, e.estatusLinea]), [['', 'RESGUARDO', 'DISPONIBLE'], ['ANA', 'USO', 'USO'], ['LUIS', 'USO', 'USO']]);
  assert.equal(h[1].comentario, 'CAMBIO DE AREA');
  assert.equal(h[1].ticket, '101751');
  assert.equal(h[1].usuario, 'EMMANUEL');
  assert.equal(h[1].origen, 'Nuevo sistema');
  assert.equal(h[2].cambios.length, 2);
  assert.equal(h[2].origen, 'AppSheet');

  // Con las hojas nuevas, registrarMovimiento escribe en MOVIMIENTOS (sin el nombre de la acción en el comentario)
  const src = read('src/services/lineas/LineasRepo.gs');
  assert.match(src, /MOVIMIENTOS: \['ID', 'FECHA', 'ACCION', 'ID EQUIPO', 'ID LINEA', 'ID ASIGNACION', 'COMENTARIO', 'TICKET', 'DOCUMENTO', 'CAMBIOS', 'QUIEN', 'ORIGEN'\]/);
  assert.match(src, /function registrarMovimiento\(tipo, datos, usuario, ahora, extra\) \{\s*return registrarEnMovimientos_\(/);
  assert.doesNotMatch(src, /agregarFilas\(TAB\.APP_MOV/);
  const escritas = [];
  const datosMov = { existeTabla: () => true, normCol: normCol, agregarFilas: (t, filas) => { escritas.push([t, filas[0]]); return [2]; } };
  const Repo2 = new Function('LineasUtil', 'LineasDatos', 'LineasChecklist', 'Utilities', 'LineasLectura', 'LineasEscritura', 'Ids', src + '\nreturn LineasRepo;')(
    Util, datosMov, { puntos: () => [] }, {}, { activo: () => true, filas: () => [] },
    { hojasEnMemoria: () => ({ EQUIPOS: [{ ID: 'EQU-1' }], LINEAS: [{ ID: 'LIN-1' }], ASIGNACIONES: [{ ID: 'ASG-1' }, { ID: 'ASG-2' }], ADENDUMS: [] }) },
    { nuevo: (p) => p + '-NUEVO' });
  Repo2.registrarMovimiento('RESGUARDO', { motivo: 'BAJA', ticket: '' }, { nombre: 'EMMANUEL', correo: 'e@x.mx' }, d('2026-10-04T09:00:00'), {
    refs: ['EQU-1', 'EQU-1', 'LIN-1', 'ASG-1', 'ASG-2'], detalle: { cambios: [{ campo: 'ESTATUS EQUIPO', antes: 'USO', despues: 'RESGUARDO' }] } });
  assert.equal(escritas[0][0], 'MOVIMIENTOS');
  const fila = escritas[0][1];
  assert.equal(fila.ID, 'MVT-NUEVO');
  assert.equal(fila.ACCION, 'RESGUARDO');
  assert.equal(fila['ID EQUIPO'], 'EQU-1');
  assert.equal(fila['ID LINEA'], 'LIN-1');
  assert.equal(fila['ID ASIGNACION'], 'ASG-1, ASG-2');
  assert.equal(fila.COMENTARIO, 'BAJA');
  assert.equal(fila.QUIEN, 'EMMANUEL · e@x.mx');
  assert.equal(fila.ORIGEN, 'A MANO');
  assert.deepEqual(JSON.parse(fila.CAMBIOS), [{ campo: 'ESTATUS EQUIPO', antes: 'USO', despues: 'RESGUARDO' }]);
  // Las acciones guardan solo el comentario
  ['LineasAcciones', 'LineasCaptura', 'LineasRegistros', 'LineasResguardos'].forEach((f) => {
    assert.doesNotMatch(read('src/services/lineas/' + f + '.gs'), /motivo: '(Reasignar|Inspección|Responsiva|Alta de registro|Corrección|Mandar a cancelación): '/, f);
  });
});

test('Mandar a cancelación: textos técnicos y espera desde el clic (prueba del 4-oct)', () => {
  const cliente = LINEAS;
  const cuerpo = cliente.slice(cliente.indexOf('async function abrirCancelacion'), cliente.indexOf('// ---- Alta y edición directa del inventario'));
  assert.match(cuerpo, /espera: 'Mandando a cancelación',\s*alConfirmar: \(datos\) => llamar\('apiLineasMandarCancelacion'/);
  assert.doesNotMatch(cuerpo, /queda en el historial|\(opcional\)|Quedan EN PROCESO/);
  // pedirDatos se queda con la espera hasta que termina y, si falla, "Volver" regresa a lo capturado
  assert.match(cliente, /pintarEspera\(o\.espera \|\| 'Guardando', 'No cierres esta ventana\.'\);/);
  assert.match(cliente, /pintarEspera\('No se pudo guardar', mensajeError\(e\), true\);/);
});

test('el calentador (Calentador.gs) solo llama lo que cada servicio expone', () => {
  const calentador = read('src/Calentador.gs');
  const llamadas = [...calentador.matchAll(/\(\) => (\w+)\.(\w+)\(/g)].map((m) => [m[1], m[2]]);
  assert.ok(llamadas.length >= 10, 'el calentador tiene sus pasos');
  const servicios = filesBelow(path.join(root, 'src/services')).filter((f) => f.endsWith('.gs')).map((f) => fs.readFileSync(f, 'utf8'));
  const faltan = llamadas.filter(([obj, fn]) => {
    const archivo = servicios.find((t) => t.includes('const ' + obj + ' = (function'));
    return !archivo || !new RegExp('\\b' + fn + '\\b\\s*[:,]').test(archivo.slice(archivo.lastIndexOf('return {')));
  }).map((x) => x.join('.'));
  assert.deepEqual(faltan, []);
  // Es una función de nivel superior: con candado, para que nadie la dispare desde el navegador
  assert.match(calentador, /function calentarCaches\(e\) \{\s*soloEditor_\(e\);/);   // con su evento: el candado revisa el triggerUid (23-oct)
});

test('la sección de sensor de Vehículos: la pantalla y el servidor bloquean los mismos campos', () => {
  const app = APP;
  const enPantalla = app.split(/\r?\n/).filter((l) => l.includes('...DE_SENSORES') || /opciones: \['SI', 'NO'\], \.\.\.DE_SENSORES/.test(l))
    .map((l) => (/clave: '([^']+)'/.exec(l) || [])[1]).filter(Boolean);
  // LLAVE DUPLICADA ocupa dos renglones: su clave va en el renglón de arriba
  if (/clave: 'LLAVE DUPLICADA'[\s\S]{0,200}\.\.\.DE_SENSORES/.test(app)) enPantalla.push('LLAVE DUPLICADA');
  const servidor = JSON.parse(/deOtroModulo: \{ 'instalacion-sensores': (\[[^\]]+\]) \}/.exec(read('src/services/VehiculosService.gs'))[1].replace(/'/g, '"'));
  assert.deepEqual([...new Set(enPantalla)].sort(), servidor.slice().sort());
});

test('las fichas van en una llamada y piden lo de otro módulo solo si la persona lo puede ver', () => {
  // Cada ficha: su función en el cliente y su función del servidor. El cliente pide UNA cosa
  // (callServerListaCacheada) y nada suelto; el servidor arma cada pestaña con parte('modulo', …),
  // que la deja en null sin permiso (su pestaña no aparece), y la anota en FICHAS_GUARDADAS para
  // que un guardado borre su copia.
  const FICHAS = [
    { archivo: 'src/html/js/app-vehiculos-ficha.html', funcion: 'abrirFichaVehiculo', servidor: 'apiFichaVehiculo' },
    { archivo: 'src/html/js/app-cajachica.html', funcion: 'abrirFichaCajaChica', servidor: 'apiFichaCajaChica' },
  ];
  const api = API;
  const guardadas = /const FICHAS_GUARDADAS = \[([^\]]*)\]/.exec(read('src/html/js/api.html'))[1];
  FICHAS.forEach((f) => {
    const i = api.indexOf('function ' + f.servidor + '(');
    assert.ok(i >= 0, f.servidor + ' existe');
    const cuerpo = api.slice(i, api.indexOf('\n}', i));
    const sueltas = cuerpo.split(/\r?\n/).filter((l) => /Service\.listarPor\w+\(/.test(l) && !/parte\('[a-z.-]+'/.test(l));
    assert.deepEqual(sueltas, [], f.servidor + ': cada pestaña va con parte(modulo, …)');
    const texto = read(f.archivo);
    const desde = texto.indexOf('async function ' + f.funcion + '(');
    const funcion = texto.slice(desde, texto.indexOf('\n    }\n', desde) > 0 ? texto.indexOf('\n    }\n', desde) : texto.indexOf('\n    }\r\n', desde));
    assert.match(funcion, new RegExp("callServerListaCacheada\\('" + f.servidor + "'"), f.funcion + ' pide ' + f.servidor);
    assert.doesNotMatch(funcion, /callServer\('api/, f.funcion + ': nada más suelto');
    assert.ok(guardadas.includes("'" + f.servidor + "'"), f.servidor + ' está en FICHAS_GUARDADAS (api.html)');
  });
});

test('lo que el catálogo de módulos dice que implica un permiso es lo que hace el servidor', () => {
  // Modulos.gs (referencia / editaEn) lo usa la pantalla de permisos para explicarlo; el servidor
  // lo hace con referencia: true / puedeLeerFamilia y deOtroModulo. Si uno cambia sin el otro, la
  // pantalla explicaría algo que no pasa (o callaría algo que sí).
  const ctx = {};
  require('vm').runInNewContext(read('src/config/Modulos.gs') + '\n;this.G = Modulos.GRUPOS;', ctx);
  const catalogo = ctx.G.reduce((t, g) => t.concat(g.modulos), []);
  const servicios = filesBelow(path.join(root, 'src/services')).filter((f) => f.endsWith('.gs')).map((f) => fs.readFileSync(f, 'utf8'));
  const moduloDe = (texto) => (/modulo:\s*'([a-z-]+)'/.exec(texto) || [])[1];

  const referenciasCatalogo = catalogo.filter((m) => m.referencia).map((m) => m.id).sort();
  const referenciasServidor = new Set();
  servicios.forEach((t) => {
    if (/referencia: true/.test(t)) referenciasServidor.add(moduloDe(t));
    [...t.matchAll(/puedeLeerFamilia\(token, '([a-z-]+)'\)/g)].forEach((m) => referenciasServidor.add(m[1]));
  });
  assert.deepEqual([...referenciasServidor].sort(), referenciasCatalogo, 'referencia en Modulos.gs = referencia: true / puedeLeerFamilia en el servidor');

  const editaCatalogo = catalogo.reduce((t, m) => t.concat((m.editaEn || []).map((e) => m.id + ' → ' + e.modulo)), []).sort();
  const editaServidor = [];
  servicios.forEach((t) => {
    [...t.matchAll(/deOtroModulo: \{([^}]*)\}/g)].forEach((m) => {
      [...m[1].matchAll(/'([a-z-]+)':/g)].forEach((x) => editaServidor.push(x[1] + ' → ' + moduloDe(t)));
    });
  });
  assert.deepEqual(editaServidor.sort(), editaCatalogo, 'editaEn en Modulos.gs = deOtroModulo en el servidor');
});

test('revisarEntorno revisa cada libro y carpeta que la app lee de Entornos.gs', () => {
  // Una carpeta nueva en Config.gs que no esté en la revisión puede apuntar a donde sea sin que
  // nada avise antes de desplegar (6-oct: REPORTES en pruebas, las fotos de inspección en la raíz)
  const config = read('src/config/Config.gs');
  const diag = read('src/Diagnostico.gs');
  const claves = [...new Set([...config.matchAll(/(?:required|leerConfig_)\('((?:SS_ID|DRIVE_FOLDER_ID)_\w+)'\)/g)].map((m) => m[1]))];
  const revisadas = /const REVISION_LIBROS = \[([^\]]*)\]/.exec(diag)[1] + /const REVISION_CARPETAS = \{([\s\S]*?)\n\};/.exec(diag)[1];
  assert.deepEqual(claves.filter((k) => !new RegExp('\\b' + k + '\\b').test(revisadas)), []);
  assert.match(read('src/Code.gs'), /revisar === 'entorno'/, 'doGet contesta la revisión que pide subir.js');
  assert.match(read('tools/subir/subir.js'), /entorno\.revisar\(/, 'subir.js revisa el entorno antes de desplegar');
});

test('revisarEntorno revisa que la cuenta que despliega pueda copiar cada plantilla de PDF', () => {
  // La app corre con la cuenta que despliega: si no puede copiar una plantilla, ese PDF no sale para nadie
  // (8-oct: inspecciones sin PDF). Cada servicio con una plantilla fija la exporta y revisionPlantillas_ la pide.
  const revision = /function revisionPlantillas_\(\) \{([\s\S]*?)\n\}/.exec(read('src/Diagnostico.gs'))[1];
  const faltan = [];
  filesBelow(path.join(root, 'src/services')).filter((f) => f.endsWith('.gs')).forEach((f) => {
    const texto = fs.readFileSync(f, 'utf8');
    if (!/const PLANTILLA\w* = '[\w-]{25,}'/.test(texto) && !/const PLANTILLAS = \{/.test(texto)) return;
    const servicio = /^const (\w+) = \(function/m.exec(texto)[1];
    if (!new RegExp('\\b' + servicio + '\\.PLANTILLAS?\\b').test(revision)) faltan.push(servicio);
  });
  assert.deepEqual(faltan, [], 'servicios con plantilla que no están en revisionPlantillas_ (Diagnostico.gs)');
  assert.match(revision, /InspeccionesService\.plantillas\(\)/, 'las plantillas de MODELOS INSPECCION');
  assert.match(read('tools/subir/subir.js'), /GITHUB_ACTIONS/, 'a prod se despliega solo desde la Action');
});

test('cada archivo que la gente sube o genera dice quién lo subió (DriveUtils.marcarAutor)', () => {
  // La app corre como quien la desplegó: sin la nota, Drive dice que todo es de esa cuenta.
  // Fuera: herramientas del editor (respaldos, correcciones, configuración inicial).
  const HERRAMIENTAS = ['LineasAdmin.gs', 'LineasCorrecciones.gs', 'SetupInicial.gs'];
  const sinAutor = [];
  filesBelow(path.join(root, 'src')).filter((f) => f.endsWith('.gs') && !HERRAMIENTAS.includes(path.basename(f))).forEach((f) => {
    fs.readFileSync(f, 'utf8').split('\n').forEach((linea, i) => {
      if (/\.createFile\(/.test(linea) && !/marcarAutor\(/.test(linea)) sinAutor.push(path.basename(f) + ':' + (i + 1));
    });
  });
  assert.deepEqual(sinAutor, []);
});

test('NUCOS de Líneas: un DEV nunca escribe en la de producción; una sola "subcarpeta" (fase 5.7)', () => {
  const archivos = read('src/services/lineas/LineasArchivos.gs');
  // Sin la clave de producción, una de pruebas en la raíz del proyecto (como ExpedienteNuco), nunca el ID de producción
  // (desde el 6-nov la raíz la resuelve el motor de expedientes, tipo 'equipo')
  assert.match(archivos, /function carpetaNucosId\(\) \{ return Expediente\.raiz\('equipo'\); \}/);
  assert.match(read('src/utils/Expediente.gs'), /raiz: \(\) => leerConfig_\('LINEAS_DRIVE_NUCOS'\) \|\| DriveUtils\.carpetaEnRaiz\('NUCOS TELEFONICOS'\)\.getId\(\),/);
  assert.doesNotMatch(archivos, /12SRBi1nZlIzfNx0d2y1fAtzOydA2QrT-/);
  // configurarLineasDev ya no le da a un DEV la de producción (ahí se escribe desde el 2-oct)
  const admin = read('src/services/lineas/LineasAdmin.gs');
  const configurar = admin.slice(admin.indexOf('function configurarLineasDev'), admin.indexOf('\n}\n', admin.indexOf('function configurarLineasDev')));
  assert.doesNotMatch(configurar, /LINEAS_DRIVE_NUCOS: /);
  assert.match(configurar, /props\.deleteProperty\('LINEAS_DRIVE_NUCOS'\);/);
  // revisarEntorno avisa si un DEV apunta a una carpeta de producción
  assert.match(read('src/Diagnostico.gs'), /!esProd && !regla\.soloLee && x\.id === carpetaDeProduccion_\(clave\)/);
  // "La subcarpeta, o la crea" es una sola (DriveUtils.subcarpeta, reconoce espacios y acentos): nadie más la escribe
  const copias = filesBelow(path.join(root, 'src')).filter((f) => f.endsWith('.gs') && !f.endsWith('DriveUtils.gs'))
    .filter((f) => /getFoldersByName\([^)]*\);\s*return [^;]*hasNext\(\) \? [^;]*createFolder\(/.test(fs.readFileSync(f, 'utf8')))
    .map((f) => path.basename(f));
  assert.deepEqual(copias, [], 'usa DriveUtils.subcarpeta');
  ['src/utils/ExpedienteNuco.gs', 'src/services/PdfService.gs', 'src/services/lineas/LineasArchivos.gs'].forEach((f) =>
    assert.match(read(f), /DriveUtils\.subcarpeta\(/, f));
});

test('las carpetas de los servicios se buscan por nombre en la raíz, no con un ID fijo', () => {
  // Un ID fijo no cambia por proyecto: los DEV escribían en producción, y uno que apuntaba a la
  // copia de pruebas hacía que producción escribiera en pruebas (FIRMA EXTERNA de Arqueos, 6-oct).
  const servicios = filesBelow(path.join(root, 'src/services')).filter((f) => f.endsWith('.gs'));
  const fijos = [];
  const nombres = new Set();
  servicios.forEach((f) => {
    const texto = fs.readFileSync(f, 'utf8');
    for (const m of texto.matchAll(/const (\w*(?:CARPETA|FOLDER)\w*) = '([\w-]{25,})'/g)) fijos.push(path.basename(f) + ' ' + m[1]);
    for (const m of texto.matchAll(/carpetaEnRaiz\('([^']+)'\)/g)) nombres.add(m[1]);
    // const CARPETA_X = 'NOMBRE' que luego se pasa a carpetaEnRaiz(CARPETA_X)
    for (const m of texto.matchAll(/const (CARPETA_\w+) = '([^']+)'/g)) {
      if (new RegExp('carpetaEnRaiz\\([^\\n]*\\b' + m[1] + '\\b').test(texto)) nombres.add(m[2]);
    }
  });
  assert.deepEqual(fijos, [], 'carpetas con ID fijo (usa DriveUtils.carpetaEnRaiz)');
  // Y revisarEntorno sabe de cada una: en producción tienen que existir antes de desplegar
  const revisadas = /const REVISION_EN_RAIZ = \[([\s\S]*?)\];/.exec(read('src/Diagnostico.gs'))[1];
  assert.deepEqual([...nombres].filter((n) => !revisadas.includes("'" + n + "'")), [], 'en REVISION_EN_RAIZ (Diagnostico.gs)');
  // 7 desde el 8-oct-2026: Responsiva y Adherente ya guardan en el expediente del NUCO (ExpedienteNuco), no en la raíz
  assert.ok(nombres.size >= 7, 'encontró las carpetas que se usan (' + [...nombres].join(', ') + ')');
});

test('una vista que se puede apagar por proyecto (MODULOS_APAGADOS) se apaga también en el servidor', () => {
  // El menú solo esconde: si una llamada del módulo no revisa Config.exigirEncendido, se usa desde la consola
  const api = API;
  const llamadas = [...api.matchAll(/function (apiHelpdesk\w+)\([^)]*\) \{([^}]*)\}/g)];
  assert.ok(llamadas.length >= 9, 'encontró las llamadas de Help Desk (' + llamadas.length + ')');
  // Directo o con exigirHelpdesk_ (api/Helpdesk.gs, 4-dic: además se le niega a un CLIENT), que lo revisa primero
  assert.match(api, /function exigirHelpdesk_\(token\) \{\s+Config\.exigirEncendido\('helpdesk'\);/);
  const sinRevisar = llamadas
    .filter((m) => !m[2].includes("Config.exigirEncendido('helpdesk')") && !m[2].includes('exigirHelpdesk_(token)')).map((m) => m[1]);
  assert.deepEqual(sinRevisar, [], 'llamadas de Help Desk sin Config.exigirEncendido');
  assert.match(read('src/html/Index.html'), /<body data-apagados="<\?= apagados \?>"[ >]/, 'Index.html pasa la lista al menú');
  assert.ok(read('src/Router.gs').includes('template.apagados = JSON.stringify(Config.apagados())'), 'Router llena la lista');
});

test('los documentos del vehículo se guardan en el expediente de su NUCO (ExpedienteNuco), no en carpetas sueltas', () => {
  // 8-oct-2026: NUCOS VEHICULOS quedó ordenada (docs/nucos-expediente.md). Si un servicio vuelve a guardar en una carpeta
  // de la raíz, lo nuevo se desordena otra vez.
  const veh = read('src/services/VehiculosService.gs');
  const campos = /const CAMPOS_ARCHIVO = \[([^\]]*)\]/.exec(veh)[1].match(/'[^']+'/g).map((x) => x.slice(1, -1));
  const doc = /const DOCUMENTO_DE = \{([\s\S]*?)\};/.exec(veh)[1];
  assert.deepEqual(campos.filter((c) => !doc.includes("'" + c + "'")), [], 'cada columna de archivo de Vehículos tiene su documento');
  assert.match(veh, /despues: \(registro, ctx\) => \{\s*archivarEnExpediente_\(/, 'Vehículos archiva al guardar (crear y actualizar)');
  for (const f of ['ResponsivaVehicularService.gs', 'AdherenteVehicularService.gs']) {
    const s = read('src/services/' + f);
    assert.match(s, /ExpedienteNuco\.carpeta\(/, f + ' genera el PDF en el expediente');
    assert.match(s, /ExpedienteNuco\.archivar\(/, f + ' le pone su nombre y aparta el vigente');
    assert.doesNotMatch(s, /RESPONSIVAS_VEHICULARES'|'ADHERENTES VEHICULAR'/, f + ' ya no usa la carpeta vieja');
  }
});

test('cada documento del vehículo es campo de archivo en la ficha, con su nombre y su carpeta del NUCO', () => {
  // 9-oct-2026: Factura, Tarjeta de circulación y Alta de placas se suben como la póliza y la tenencia (liga de Drive)
  const veh = read('src/services/VehiculosService.gs');
  const lista = (re) => re.exec(veh)[1].match(/'[^']+'/g).map((x) => x.slice(1, -1));
  const archivos = lista(/const CAMPOS_ARCHIVO = \[([^\]]*)\]/);
  const nuevas = lista(/const COLUMNAS_DOCUMENTO_NUEVAS = \[([^\]]*)\]/);
  const etiquetas = /const ETIQUETA_ARCHIVO = \{([\s\S]*?)\};/.exec(veh)[1];
  const app = APP;
  for (const c of archivos) {
    assert.match(etiquetas, new RegExp("'" + c + "':"), c + ' tiene su etiqueta para el nombre del archivo');
    assert.match(app, new RegExp("clave: '" + c + "'[^}]*tipo: 'file'"), c + ' es campo de archivo en CAMPOS_VEHICULO');
  }
  assert.deepEqual(nuevas.filter((c) => !archivos.includes(c)), [], 'las columnas que se agregan solas son de archivo');
  assert.match(veh, /alCrear: \(fila, ctx\) => \{\s*asegurarColumnasDocumento_\(fila\);/, 'al crear se asegura la columna');
  assert.match(veh, /alActualizar: \(cambios, ctx\) => \{\s*asegurarColumnasDocumento_\(cambios\);/, 'al editar también');
});

test('cada grupo de CAMPOS_VEHICULO está en VEH_GRUPOS_PASO (si no, ese campo nunca se ve en Registrar/Editar)', () => {
  // 15-oct-2026: un grupo nuevo se agregó a CAMPOS_VEHICULO pero no a VEH_GRUPOS_PASO
  // (renderCamposVehiculo solo pinta los pasos de esa lista) -- la sección quedó invisible en el
  // formulario aunque sí existiera en seccionesFichaVehiculo (esa sí deriva los grupos solita).
  const app = APP;
  const bloqueCampos = /const CAMPOS_VEHICULO = \[([\s\S]*?)\n  \];/.exec(app)[1];
  const gruposUsados = [...new Set([...bloqueCampos.matchAll(/grupo: '([^']+)'/g)].map((m) => m[1]))];
  const pasos = /const VEH_GRUPOS_PASO = \[([^\]]*)\];/.exec(app)[1].match(/'[^']+'/g).map((x) => x.slice(1, -1));
  assert.deepEqual(gruposUsados.filter((g) => !pasos.includes(g)), [], 'grupo en CAMPOS_VEHICULO sin su paso en VEH_GRUPOS_PASO');
  assert.deepEqual(pasos.filter((g) => !gruposUsados.includes(g)), [], 'paso en VEH_GRUPOS_PASO sin ningún campo que lo use');
});

test('Menú lateral (usuario, 12-oct): se abre al pasar el cursor, sin botón de colapsar, etiquetas en oración', () => {
  const index = read('src/html/Index.html');
  const app = APP;
  const css = read('src/html/styles.html');
  assert.match(index, /<nav id="sidebar" class="collapsed">/);
  assert.doesNotMatch(index + app + read('src/html/shell-movil.html'), /sidebar-collapse-btn|sidebarColapsado|data-tooltip/);
  assert.match(app, /sidebar\.addEventListener\('mouseenter', \(\) => cambiar\(true, 400\)\);/);
  assert.match(app, /sidebar\.addEventListener\('mouseleave', \(\) => cambiar\(false, 300\)\);/);
  // El panel de tipos de las tablas de Líneas también tarda 400 ms en abrirse con el cursor
  assert.match(read('src/html/lineas-estilos.html'), /\.ln-modulo \.filtro-tipo:hover \.filtro-tipo-panel \{ transition-delay: \.4s; \}/);
  // Abierto mide 308px (caben «Resguardos y cancelaciones» y «Reasignaciones vehiculares») pero ocupa 92px: queda
  // encima del contenido, por debajo de los modales. En celular y tableta, el mismo ancho
  assert.match(css, /#sidebar \{\s*width: 308px;/);
  assert.match(css, /position: relative; z-index: 450; margin-right: -216px;/);
  assert.match(read('src/html/shell-movil.html'), /z-index: 900; width: 308px; max-width: 86vw;/);
  assert.match(css, /#sidebar\.collapsed \{ width: 92px; margin-right: 0; box-shadow: none; \}/);
  // El subitem se desliza sin que su contenedor le corte la esquina; los módulos sueltos llevan la placa del ícono
  assert.match(css, /padding: 2px 4px 2px 16px; margin-left: 24px;/);
  assert.match(css, /\.nav-item \.nav-icon \{\s*width: 30px; height: 30px; border-radius: var\(--radio-m\);/);
  // Solo la primera letra en mayúscula
  const etiquetas = [...app.slice(app.indexOf('const NAV_GRUPOS'), app.indexOf('function vistaDe')).matchAll(/etiqueta: '([^']+)'/g)].map((m) => m[1]);
  assert.ok(etiquetas.includes('Líneas telefónicas') && etiquetas.includes('Gestión de activos') && etiquetas.includes('Help desk'));
  etiquetas.forEach((e) => assert.doesNotMatch(e.replace(/ - Líneas$/, ''), /\s\p{Lu}/u, e));
});

test('Correcciones de líneas y Sistemas de Líneas apagados en producción y en el DEV de Emmanuel (12-oct)', () => {
  const entornos = read('src/config/Entornos.gs');
  const bloque = (id) => entornos.slice(entornos.indexOf("'" + id + "'"), entornos.indexOf('\n  },', entornos.indexOf("'" + id + "'")));
  [bloque('1NbOczw_H8UJ7adxRP4h_jl9VlfyvxM3mANYsaz12U5uo8Gj0BmfIYN3k'), bloque('1rpvvay1hBTFfm5paVyvy6-Thmx-CQ6uUWVef20Jr8VmHQxkCWZ7UmeOa')]
    .forEach((b) => ['correcciones-lineas', 'sistemas-lineas'].forEach((v) => assert.match(b, new RegExp("MODULOS_APAGADOS: '[^']*" + v))));
});

test('los botones de una celda (Ver, PDF, Fotos, Carpeta) salen de TablaFicha.boton, no hechos a mano', () => {
  const dir = path.join(__dirname, '..', 'src', 'html', 'js');
  const malos = [];
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.html') && !/^lineas/.test(n))) {
    const txt = fs.readFileSync(path.join(dir, f), 'utf8');
    if (/>Ver<\/a>/.test(txt)) malos.push(f + ': <a …>Ver</a>');
    if (/class="secondary" data-archivo=/.test(txt)) malos.push(f + ': botón de archivo con class="secondary"');
    if (/ficha-tabla-wrap/.test(txt)) malos.push(f + ': tabla de ficha hecha a mano (usa TablaFicha.html)');
  }
  assert.deepEqual(malos, []);
});

test('la ficha y las altas de Vehículos ligan por el ID del vehículo, nunca por folio', () => {
  // 12-oct-2026: "serie o NUCO, jamás folio" (el folio se reasigna; 152 verificaciones quedaron en otro vehículo).
  const api = API;
  const i = api.indexOf('function apiFichaVehiculo(');
  const ficha = api.slice(i, api.indexOf('\n}', i));
  assert.match(ficha, /VehiculosService\.buscar\(token/, 'la ficha busca el vehículo por su ID');
  const porFolio = ficha.split(/\r?\n/).filter((l) => /listarPorFolio\(/.test(l) && !/HologramasService/.test(l));
  assert.deepEqual(porFolio, [], 'cada pestaña de la ficha (salvo Hologramas, aparte) se pide con listarPorVehiculo');
  assert.match(APP, /callServerListaCacheada\('apiFichaVehiculo', state\.token, vResumen\.ID_VEHICULO/);
  // Cada alta resuelve el vehículo con lo que manda el formulario: primero su ID
  [
    ['src/services/VerificacionesService.gs', /datos\.ID_VEHICULO \|\| datos\.FOLIO/],
    ['src/services/SensoresService.gs', /datos\.ID_VEHICULO \|\| datos\.FOLIO/],
    ['src/services/IncidenciasService.gs', /ctx\.datos\.ID_VEHICULO/],
    ['src/services/InspeccionesService.gs', /p\.ID_VEHICULO/],
    ['src/services/ReasignacionesVehicularesService.gs', /datos\['ID VEHICULO'\] \|\| datos\['Folio Vehiculo'\]/],
    ['src/services/ResponsivaVehicularService.gs', /\['ID VEHICULO'\] \|\| \(datos \|\| \{\}\)\['FOLIO VEHICULO'\]/],
    ['src/services/AdherenteVehicularService.gs', /\['ID VEHICULO'\] \|\| \(datos \|\| \{\}\)\['FOLIO VEHICULO'\]/],
  ].forEach(([archivo, patron]) => assert.match(read(archivo), patron, archivo + ': el vehículo por su ID'));
  // Y ninguna busca el vehículo directo por folio para ligar
  ['ReasignacionesVehicularesService', 'ResponsivaVehicularService', 'AdherenteVehicularService'].forEach((s) => {
    assert.doesNotMatch(read('src/services/' + s + '.gs'), /VehiculosService\.buscarPorFolio\(/, s);
  });
});

test('lo nuevo de Vehículos (inspección, verificación, responsiva de sensor, firmas) se guarda en el expediente del NUCO', () => {
  // 12-oct-2026, plan "Vehículos: todo por NUCO", fase 2: la hoja guarda la liga; las carpetas sueltas solo para un vehículo sin NUCCO
  const casos = [
    ['InspeccionesService.gs', /ExpedienteNuco\.carpetaInspeccion\(/],
    ['InspeccionesService.gs', /ExpedienteNuco\.FIRMAS_Y_DIAGRAMAS/],
    ['VerificacionesService.gs', /ExpedienteNuco\.carpetaVerificacion\(/],
    ['SensoresService.gs', /ExpedienteNuco\.SENSORES/],
    ['ResponsivaVehicularService.gs', /ExpedienteNuco\.FIRMAS\]/],
    ['AdherenteVehicularService.gs', /ExpedienteNuco\.FIRMAS\]/],
  ];
  casos.forEach(([f, re]) => assert.match(read('src/services/' + f), re, f));
  ['InspeccionesService.gs', 'VerificacionesService.gs', 'SensoresService.gs'].forEach((f) => {
    const s = read('src/services/' + f);
    assert.match(s, /ExpedienteNuco\.tieneNuco\(/, f + ': la carpeta de antes, solo sin NUCCO');
    assert.match(s, /ExpedienteNuco\.guardar\(/, f + ': guarda con ExpedienteNuco.guardar (nombre, autor, copia)');
  });
  // Los lectores aceptan la liga (lo nuevo) y la ruta (lo viejo)
  assert.match(read('src/utils/DriveUtils.gs'), /function archivoDeRuta\(ruta, carpetasIds\) \{\s*const porLiga = archivoDeLiga_\(ruta\);/);
  assert.match(read('src/utils/DriveUtils.gs'), /function archivoDeRutaProfunda\(ruta, raizId\) \{\s*const porLiga = archivoDeLiga_\(ruta\);/);
});

test('Personas: solo CapitalHumano.gs lee la lista de Capital Humano y PERSONAS (docs/personas-unificar.md)', () => {
  // 12-oct-2026: había cuatro formas de leer personas (CapitalHumano, Líneas con su propia lectura de CH y su respaldo a
  // COLABORADORES, la revisión de INE). Desde ahora todo pasa por CapitalHumano (activos, idPara, conPersona, filasCH).
  // La carga del libro de pruebas de Líneas y su diagnóstico (LineasReestructura, LineasRevisionBD) se quitaron el 21-oct.
  const PERMITIDOS = ['src/services/CapitalHumano.gs'];
  const malos = [];
  const recorrer = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return recorrer(p);
    if (!/\.(gs|html)$/.test(e.name)) return;
    const rel = path.relative(path.join(__dirname, '..'), p).split(path.sep).join('/');
    if (PERMITIDOS.includes(rel)) return;
    const s = fs.readFileSync(p, 'utf8');
    if (/getSheetByName\(\s*(['"](COLABORADORES ACTUALIZADO|PERSONAS|COLABORADORES)['"]|CapitalHumano\.HOJA_(CH|PERSONAS))/.test(s) ||
        /leerTabla\(\s*['"]COLABORADORES/.test(s) || /\bTAB\.COLAB\b/.test(s)) malos.push(rel);
  });
  recorrer(path.join(__dirname, '..', 'src'));
  assert.deepEqual(malos, [], 'leen personas por su cuenta (usar CapitalHumano)');
  // Y cada servicio que captura una persona calcula su ID PERSONA
  const ch = read('src/services/CapitalHumano.gs');
  ['VEHICULOS', 'CAJAS CHICAS', 'ASIGNACIONES', 'RESPONSIVA VEHICULAR', 'ADHERENTE VEHICULAR', 'REASIGNACIONES_VEHICULOS',
    'INSPECCION VEHICULAR', 'UBER', 'ARQUEOS', 'TICKETS'].forEach((h) => assert.match(ch, new RegExp("hoja: '" + h + "'"), 'liga de ' + h));
  [['VehiculosService.gs', /persona: true/], ['CajasChicasService.gs', /persona: true/], ['UberService.gs', /persona: true/],
    ['TicketsService.gs', /persona: true/], ['ArqueosService.gs', /persona: true/],
    ['ResponsivaVehicularService.gs', /CapitalHumano\.conPersona\('RESPONSIVA VEHICULAR'/],
    ['AdherenteVehicularService.gs', /CapitalHumano\.conPersona\('ADHERENTE VEHICULAR'/],
    ['ReasignacionesVehicularesService.gs', /CapitalHumano\.conPersona\('REASIGNACIONES_VEHICULOS'/],
    ['InspeccionesService.gs', /CapitalHumano\.conPersona\('INSPECCION VEHICULAR'/]]
    .forEach(([f, re]) => assert.match(read('src/services/' + f), re, f));
  // Ya no hay copias del cálculo
  ['VehiculosService.gs', 'CajasChicasService.gs'].forEach((f) => assert.doesNotMatch(read('src/services/' + f), /function conPersona_/, f));
  // Del Excel de CH solo entran las columnas PERMITIDAS (lista de permitidas, no de prohibidas: el 12-oct el Excel trajo
  // CLABE, CURP, domicilio… y la cuenta con otro nombre). La del navegador y la del servidor, iguales; y nunca la cuenta,
  // la CLABE, el CURP ni el RFC (el teléfono sí: usuario, 12-oct-2026)
  const permitidas = (s) => {
    const m = /const PERMITIDAS = (\[[^\]]*\]);/.exec(s);
    assert.ok(m, 'falta const PERMITIDAS');
    return JSON.parse(m[1].replace(/'/g, '"'));
  };
  const enNavegador = permitidas(read('src/html/js/app-capital-humano.html'));
  assert.deepEqual(enNavegador, permitidas(read('src/services/CapitalHumano.gs')), 'PERMITIDAS: navegador y servidor distintos');
  ['NÚMERO DE CUENTA', 'NUMERO DE CUENTA', 'CLABE', 'BANCO', 'CURP', 'RFC', 'IMSS', 'INE', 'CALLE/NUMERO']
    .forEach((c) => assert.ok(enNavegador.indexOf(c) === -1, c + ' no debe entrar al libro'));
  assert.ok(enNavegador.indexOf('TELEFONO') !== -1, 'el teléfono sí entra (usuario, 12-oct-2026)');
  assert.doesNotMatch(read('src/services/CapitalHumano.gs') + read('src/html/js/app-capital-humano.html'), /const SENSIBLES\b/,
    'la lista de prohibidas ya no existe: es de permitidas');
});

test('lo que un módulo le pide a ExportarExcel existe (prod: «ExportarExcel.cargarLibreria is not a function», 13-oct)', () => {
  const comp = read('src/html/js/componentes/exportar-excel.html');
  const exporta = /return \{([^}]*)\};\s*\}\)\(\);/.exec(comp)[1].split(',').map((s) => s.trim());
  const usados = new Set();
  filesBelow(path.join(root, 'src')).filter((f) => /\.html$/.test(f)).forEach((f) => {
    for (const m of fs.readFileSync(f, 'utf8').matchAll(/ExportarExcel\.(\w+)/g)) usados.add(m[1]);
  });
  const faltan = [...usados].filter((u) => exporta.indexOf(u) === -1);
  assert.deepEqual(faltan, [], 'ExportarExcel no exporta: ' + faltan.join(', '));
});

test('Pestaña General (usuario, 13-oct): Línea, Cuenta, Plan con su vida y Facturación del proveedor', () => {
  const html = LINEAS;
  const css = read('src/html/lineas-estilos.html');
  // Ficha de la línea: las cuatro tarjetas del proveedor, sin «Números de esta línea»; ficha del equipo: la línea resumida
  // Facturación, con su sección lineas-telefonicas.facturacion (permisos en árbol, 14-oct)
  // Plan y Facturación, los dos con la sección (un CLIENT no la tiene, 14-oct)
  assert.match(html, /tarjetaCuenta\(l, r\.corte\) \+\s*\(veSeccion\('facturacion'\) \? tarjetaPlan\(l, false, r\.facturas\) \+ tarjetaFacturacion\(l, r\.facturas\) : ''\)/);
  // Ficha del equipo (usuario, 22-oct): sin Facturación; la tarjeta Línea trae la SIM y la cuenta
  assert.match(html, /\(l && veSeccion\('facturacion'\) \? tarjetaPlan\(l, true, r\.facturas\) : ''\)/);
  const equipo = html.slice(html.indexOf('      function pintarEquipo('), html.indexOf('      function pintarLinea('));
  assert.doesNotMatch(equipo, /tarjetaFacturacion/);
  assert.match(equipo, /\['SIM', l\.sim \?/);
  assert.match(equipo, /\['Cuenta padre', l\.cuentaPadre \?/);
  assert.match(equipo, /l\.cuenta \? \['Cuenta', /);
  assert.match(html, /function vidaPlan\(l\)/);
  assert.match(html, /'Vencido hace ' \+ n/);
  // Los periodos se nombran por mes (usuario, 13-oct) y la diferencia dice cuánto
  assert.match(html, /function mesDe\(iso\)/);
  assert.match(html, /\(d > 0 \? ' de más' : ' de menos'\)/);
  // Últimos 3 meses: se abren al pasar el cursor o al tocarlos
  assert.match(css, /\.ln-meses:hover \.ln-meses-cuerpo, \.ln-meses:focus-within \.ln-meses-cuerpo \{ display: block; \}/);
  // Servidor: facturas de la línea y el día de corte de su cuenta
  const servicio = read('src/services/TelefoniaService.gs');
  // Lo del proveedor, solo con la sección lineas-telefonicas.facturacion (permisos en árbol, 14-oct)
  assert.match(servicio, /facturas: veFacturacion_\(sesion\) \? LineasRepo\.facturasDeLinea\(r\.linea, 3\) : null,/);
  assert.match(servicio, /corte: veFacturacion_\(sesion\) \? LineasRepo\.diaDeCorte\(r\.linea\.cuentaPadre\) : null,/);
});

test('Facturación sin «Motivo» (usuario, 14-oct): una palabra sacada de los conceptos no se entendía', () => {
  const repo = read('src/services/lineas/LineasRepo.gs');
  assert.doesNotMatch(repo, /motivoFactura/);
  const facturas = repo.slice(repo.indexOf('  function facturasDeLinea('), repo.indexOf('  /** Día de corte de una cuenta padre'));
  assert.doesNotMatch(facturas, /motivo/);
  const cliente = LINEAS;
  const tarjeta = cliente.slice(cliente.indexOf('      function tarjetaFacturacion('), cliente.indexOf('      function tarjetaResponsable('));
  assert.ok(tarjeta.length > 100);
  assert.doesNotMatch(tarjeta, /motivo|Motivo/);
});

test('SIM básico: la renta sale de su último mes completo facturado (usuario, 14-oct)', () => {
  const html = LINEAS;
  const ini = html.indexOf('      const rentaSimBasico = ');
  const renta = new Function('return ' + html.slice(ini, html.indexOf('\n', ini)).replace('      const rentaSimBasico = ', '').replace(/;\s*$/, ''))();
  assert.strictEqual(renta([{ cobrado: -7.74 }, { cobrado: 12, parcial: true }, { cobrado: 29, origen: 'x' }]).cobrado, 29);
  assert.strictEqual(renta([{ cobrado: 0 }]), null);
  assert.match(html, /\['Renta', dinero\(f\.cobrado, true\) \+ ' al mes'\], datosPlan\(facturas\), \['Plazo', 'Sin plazo forzoso'\]/);
  assert.match(read('src/services/lineas/LineasRepo.gs'), /parcial: \/CARGO DEL \.\+ AL \/\.test\(sinAcentos_\(x\['CONCEPTOS'\]\)\)/);
});

test('Líneas: «Recargar datos» también vacía las hojas que la lectura guarda 30 min (carga del proveedor, 14-oct)', () => {
  const svc = read('src/services/TelefoniaService.gs');
  const cuerpo = svc.slice(svc.indexOf('  function recargarDatos(token) {'), svc.indexOf('  // ---------------- Captura: inspección y responsiva nuevas'));
  // limpiarCaches: las de LineasRepo, toca las hojas y también vacía los encabezados guardados 1 h (pendiente 2.51)
  assert.match(cuerpo, /LineasLectura\.limpiarCaches\(\);/);
  const lectura = read('src/services/lineas/LineasLectura.gs');
  const limpiar = lectura.slice(lectura.indexOf('  function limpiarCaches() {'), lectura.indexOf('  return {', lectura.indexOf('  function limpiarCaches() {')));
  assert.match(limpiar, /LineasRepo\.borrarCaches\(\);/);
  assert.match(limpiar, /nuevas\.map\(\(n\) => 'enc_' \+ n\)/);
  // FACTURAS y CUENTAS también (7-dic): cargar.py las escribe con la API de Sheets y el sistema no se entera (Facturas y
  // adendums, el cobro de Resguardos)
  assert.match(limpiar, /LineasDatos\.tocar\(\[HOJAS\.LINEAS, HOJAS\.EQUIPOS, HOJAS\.ASIGNACIONES, HOJAS\.ADENDUMS, 'FACTURAS', 'CUENTAS'\]\);/);
  assert.match(lectura, /const nombres = \[HOJAS\.LINEAS, HOJAS\.EQUIPOS, HOJAS\.ASIGNACIONES, HOJAS\.ADENDUMS\];/,
    'si la lectura guarda otra hoja, «Recargar datos» también debe tocarla');
});

test('Líneas: un importe negativo se escribe «-$7.74», no «$-7.74» (nota de crédito, prueba en /dev del 14-oct)', () => {
  const html = LINEAS;
  const linea = html.split('\n').find((l) => l.includes('const dinero = (n, centavos) =>'));
  assert.ok(linea, 'el dinero de Facturación sale de Formato.moneda');
  const dinero = new Function(require('./formato-fuente') + linea + '\nreturn dinero;')();
  assert.strictEqual(dinero(-7.74, true), '-$7.74');
  assert.strictEqual(dinero(269.78, true), '$269.78');
  assert.strictEqual(dinero(1049), '$1,049');
  assert.strictEqual(dinero(''), '');
});

test('Facturación: la parcialidad del equipo se ve y la diferencia contra la renta es sin ella (usuario, 14-oct)', () => {
  const repo = read('src/services/lineas/LineasRepo.gs');
  assert.match(repo, /const cargoEquipo = LineasUtil\.numero\(x\['CARGO EQUIPO'\]\) \|\| 0;/);
  assert.match(repo, /equipo: cargoEquipo \? \{ nombre: txt\(x\['EQUIPO FACTURADO'\]\) \|\| '', parcialidad: txt\(x\['PARCIALIDAD'\]\) \|\| '', cargo: cargoEquipo \} : null,/);
  assert.match(LINEAS, /f\.equipo \? \['Equipo', esc\('Parcialidad ' \+ f\.equipo\.parcialidad \+ ' · ' \+ f\.equipo\.nombre \+ ' · ' \+ dinero\(f\.equipo\.cargo, true\)\), true\] : null,/);
});

test('Plan de la línea: los gigas del plan, de la factura más reciente que los trae (usuario, 27-oct)', () => {
  const repo = read('src/services/lineas/LineasRepo.gs');
  assert.match(repo, /gbPlan: LineasUtil\.numero\(x\['GB PLAN'\]\),/);
  const inicio = LINEAS.indexOf('      function datosPlan(');
  const datosPlan = new Function('Formato', LINEAS.slice(inicio, LINEAS.indexOf('      function tarjetaPlan(')) + '\nreturn datosPlan;')(
    new Function(require('./formato-fuente') + '\nreturn Formato;')());
  assert.deepEqual(datosPlan([{ gbPlan: null }, { gbPlan: 18.5 }, { gbPlan: 4 }]), ['Datos', '18.5 GB']);
  assert.deepEqual(datosPlan([{ gbPlan: 9 }]), ['Datos', '9 GB']);
  assert.strictEqual(datosPlan([{ gbPlan: null }]), null, 'sin gigas en los archivos no sale el renglón');
  assert.strictEqual(datosPlan(undefined), null);
  const plan = LINEAS.slice(LINEAS.indexOf('      function tarjetaPlan('), LINEAS.indexOf('      function tarjetaFacturacion('));
  assert.equal((plan.match(/datosPlan\(facturas\)/g) || []).length, 2, 'en el plan y en el SIM básico');
});

test('Cobro habitual (usuario, 14-oct; pendiente 1.17): la diferencia es contra lo que la línea paga normalmente', () => {
  const repo = read('src/services/lineas/LineasRepo.gs');
  const cuerpo = repo.slice(repo.indexOf('  function cobroHabitual('), repo.indexOf('  /** Día de corte de una cuenta padre'));
  const habitual = new Function(cuerpo + '\nreturn cobroHabitual;')();
  const m = (cobrado, parcial) => ({ cobrado: cobrado, parcial: !!parcial });
  assert.strictEqual(habitual([]), null, 'sin meses anteriores no hay habitual');
  assert.strictEqual(habitual([m(269.78), m(269.78), m(299)]), 269.78, 'lo que más se repite');
  assert.strictEqual(habitual([m(1049), m(1249), m(1049)]), 1049);
  assert.strictEqual(habitual([m(300), m(280), m(260)]), 300, 'si nada se repite, el mes anterior');
  assert.strictEqual(habitual([m(120, true), m(-45), m(269.78)]), 269.78, 'sin meses parciales ni notas de crédito');
  assert.strictEqual(habitual([m(1), m(2), m(3), m(1)]), 1, 'solo los 3 meses anteriores');
  assert.match(repo, /f\.habitual = cobroHabitual\(todas\.slice\(i \+ 1\)\);/);
  const cliente = LINEAS;
  assert.match(cliente, /conHabitual\(f\) \? \['Habitual', dinero\(f\.habitual, true\)\] : null,/);
  assert.doesNotMatch(cliente.slice(cliente.indexOf('      function tarjetaFacturacion('), cliente.indexOf('      function tarjetaResponsable(')), /f\.renta/);
});

test('apiListaConHuella solo despacha listas, y cada lista que la pantalla pide así está permitida', () => {
  // Antes despachaba cualquier api… con el token (14-oct): ahora una lista blanca por nombre
  const api = read('src/ClientApi.gs');
  const m = /const LISTAS_CON_HUELLA_ = (\/.+\/);/.exec(api);
  assert.ok(m, 'ClientApi.gs declara LISTAS_CON_HUELLA_');
  const permitidas = new Function('return ' + m[1])();
  const js = filesBelow(path.join(root, 'src/html')).filter((f) => f.endsWith('.html')).map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  const pedidas = [...new Set([...js.matchAll(/callServerListaCacheada\('(api\w+)'/g)].map((x) => x[1]))];
  assert.ok(pedidas.length >= 10, pedidas.length + ' listas');
  assert.deepEqual(pedidas.filter((f) => !permitidas.test(f)), [], 'listas que la pantalla pide y el servidor no despacharía');
  ['apiFirmaRemotaCompletar', 'apiPermisosGuardar', 'apiLogin', 'apiListaConHuella'].forEach((f) => assert.ok(!permitidas.test(f), f + ' no se despacha'));
});

test('cada permiso que se pide (pantalla y servidor) existe en el catálogo en árbol', () => {
  // Un id mal escrito ('vehiculo.documentos') no truena: deja la pestaña escondida para todos o al servidor negando
  // siempre. Aquí se junta cada id escrito tal cual en una pregunta de permiso y se busca en Modulos.gs
  const catalogo = {};
  require('vm').runInNewContext(read('src/config/Modulos.gs') + '\n;this.M = Modulos;', catalogo);
  const ids = new Set(catalogo.M.ids());
  const fuentes = filesBelow(path.join(root, 'src')).filter((f) => /\.(gs|html)$/.test(f)).map((f) => [path.relative(root, f), fs.readFileSync(f, 'utf8')]);
  const pregunta = /\b(?:permisoDe|puede|puedeEditarModulo|deModulo|parte|veSeccion|Permisos\.(?:puedeLeer|puedeEditar|exigir|puedeLeerFamilia))\((?:token, )?'([a-z][a-z.-]*)'/g;
  const faltan = [];
  let n = 0;
  fuentes.forEach(([archivo, texto]) => {
    for (const m of texto.matchAll(pregunta)) {
      if (m[1].endsWith('.')) continue;   // se completa al correr ('lineas-telefonicas.' + seccion)
      n++;
      // veSeccion (lineas.html) pregunta por una sección de Líneas Telefónicas
      const id = /veSeccion\(/.test(m[0]) ? 'lineas-telefonicas.' + m[1] : m[1];
      if (!ids.has(id)) faltan.push(archivo + ': ' + id);
    }
  });
  assert.ok(n >= 80, n + ' preguntas de permiso');
  assert.deepEqual([...new Set(faltan)], [], 'ids que no están en Modulos.gs');
  // Y los nodos escritos como texto en los servicios de Líneas (SECCION, EXPORTA)
  const tel = read('src/services/TelefoniaService.gs');
  [...tel.matchAll(/'((?:lineas-telefonicas|cambios-lineas|accesorios-lineas)\.[a-z-]+)'/g)].forEach((m) => assert.ok(ids.has(m[1]), m[1]));
});

test('Exportar es la sección exportar del módulo de la pantalla', () => {
  const dt = read('src/html/js/componentes/datatable.html');
  assert.match(dt, /if \(cfg\.exportar && typeof puedeExportarAqui === 'function' && !puedeExportarAqui\(\)\) cfg\.exportar = false;/);
  const app = APP;
  assert.match(app, /function puedeExportarAqui\(\) \{[\s\S]*?return !modulo \|\| puede\(modulo \+ '\.exportar'\);/);
});

test('ninguna api… nueva corre sin sesión: las que no piden token son una lista cerrada, cada una con su razón (23-oct)', () => {
  // La web app está abierta a cualquier cuenta de Google ("access": "ANYONE"): una api… sin token la puede llamar
  // cualquiera desde la consola. Agregar una aquí exige decir qué la protege en lugar de la sesión.
  const SIN_TOKEN = {
    apiPing: 'solo regresa la hora (medir el piso de Apps Script)',
    apiLogin: 'el login; límite de 5 intentos por correo (Auth.login)',
    apiIdentidadGoogle: 'solo dice si la cuenta de Google del dominio existe; fuera del dominio no hay correo',
    apiLoginConGoogle: 'Session.getActiveUser del dominio; luego el código por correo (Verificacion)',
    apiFirmaRemotaObtener: 'el token de la liga de firma (UUID, vence, un solo uso)',
    apiFirmaRemotaVistaPrevia: 'el token de la liga de firma',
    apiFirmaRemotaCompletar: 'el token de la liga de firma',
    apiLineasFirmaRemotaObtener: 'el token de la liga de firma de Líneas (UUID, vence, un solo uso)',
    apiLineasFirmaRemotaVistaPrevia: 'el token de la liga de firma de Líneas',
    apiLineasFirmaRemotaCompletar: 'el token de la liga de firma de Líneas',
    apiSeguridadCambiarInicial: 'el reto del login (UUID de 10 min, de un solo correo y paso)',
    apiSeguridadVerificarCodigo: 'el reto del código (5 intentos)',
    apiSeguridadReenviarCodigo: 'el reto del código (3 reenvíos, 60 s entre cada uno)',
    apiSeguridadRecuperarPedir: 'siempre la misma respuesta; 3 por correo por hora (Recuperacion.gs)',
    apiSeguridadRecuperarEstado: 'el enlace del correo (huella, 30 min, un uso)',
    apiSeguridadRecuperarCambiar: 'el enlace del correo (huella, 30 min, un uso)',
  };
  const gs = filesBelow(path.join(root, 'src')).filter((f) => f.endsWith('.gs')).map((f) => path.relative(root, f).replace(/\\/g, '/'))
    .filter((f) => f === 'src/ClientApi.gs' || f.startsWith('src/api/'));
  const sinToken = [];
  gs.forEach((f) => [...read(f).matchAll(/^function (api\w+)\(([^)]*)\)/gm)].forEach((m) => {
    if (m[2].split(',')[0].trim() !== 'token') sinToken.push(m[1]);
  }));
  assert.deepEqual(sinToken.filter((n) => !SIN_TOKEN[n]), [], 'sin token y sin razón en la lista');
  assert.deepEqual(Object.keys(SIN_TOKEN).filter((n) => !sinToken.includes(n)), [], 'en la lista pero ya no existe (o ya pide token): quitarla');
});

test('el primer render espera a que cargue toda la página: el login usa Seguridad, que carga después de app (23-oct)', () => {
  const app = read('src/html/js/app.html');
  const sinComentarios = app.replace(/^\s*\/\/.*$/gm, '');
  assert.ok(!/^ {2}render\(\);/m.test(sinComentarios),   // nivel superior del <script> (dos espacios)
    'app.html llama render() directo al cargar: initLogin usaría Seguridad (app-seguridad.html) antes de que exista');
  assert.match(app, /addEventListener\('DOMContentLoaded', render/);
  const index = read('src/html/Index.html');
  assert.ok(index.indexOf("include('html/js/app-seguridad')") > index.indexOf("include('html/js/app')"),
    'si app-seguridad pasa antes que app, este contrato ya no hace falta: revísalo');
});
