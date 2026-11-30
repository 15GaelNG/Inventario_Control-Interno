/**
 * Pruebas de LineasFirmaRemota.gs (firma a distancia de la Responsiva y la Inspección de Líneas,
 * varios firmantes): guardar con 0/1/varios roles diferidos, completar en cualquier orden, el PDF
 * se genera hasta que el ÚLTIMO pendiente se completa, token vencido/reusado y el resguardo de no
 * cerrar si falta leer una imagen temp. Con Apps Script simulado (Drive y la hoja de RESPONSIVAS
 * LINEAS en memoria). Las pruebas usan el documento RESPONSIVA; `lineas-firma-remota-inspeccion`
 * (si existe) cubre que el mismo motor también sirva a INSPECCIONES LINEAS.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

/** Entorno de Apps Script simulado: una tabla RESPONSIVAS LINEAS en memoria y un "Drive" de archivos. */
function entorno(filasIniciales, filasInsp) {
  const filas = (filasIniciales || []).map((f, i) => Object.assign({ _fila: i + 2 }, f));
  const drive = new Map(); // id -> { bytes: Buffer, mimeType }
  let siguienteId = 1;
  const llamadasGenerarPdf = [];
  const pdfsHtml = [];
  const correos = [];

  const archivo = (id) => {
    const a = drive.get(id);
    if (!a) throw new Error('Archivo no encontrado: ' + id);
    return { getId: () => id, getBlob: () => ({ getBytes: () => a.bytes }), setTrashed: () => drive.delete(id) };
  };

  const ctx = vm.createContext({
    console, Date: Date,
    LineasUtil: { nucoVisible: (v) => (v ? String(v).padStart(4, '0') : '') },
    Utilities: {
      getUuid: () => 'tok-' + (siguienteId++),
      base64Encode: (bytes) => Buffer.from(bytes).toString('base64'),
      base64Decode: (b64) => Buffer.from(b64, 'base64'),
      newBlob: (bytes, mimeType, nombre) => ({ bytes: bytes, mimeType: mimeType, nombre: nombre }),
    },
    DriveApp: {
      getFileById: (id) => archivo(id),
    },
    DriveUtils: {
      carpetaEnRaiz: (nombre) => ({ nombre: nombre }),
      crearArchivo: (carpeta, blob) => {
        const id = 'drv-' + (siguienteId++);
        drive.set(id, { bytes: Buffer.from(blob.bytes), mimeType: blob.mimeType });
        return { getId: () => id };
      },
      aPapelera: (archivoObj) => archivoObj.setTrashed(),
    },
    Config: { urlFirmaPublica: () => 'https://firma.publica/exec' },
    ScriptApp: { getService: () => ({ getUrl: () => 'https://dev.exec' }) },
    Session: { getActiveUser: () => ({ getEmail: () => 'quien-firma@x.com' }) },
    Permisos: { puedeEditar: () => ({ nombre: 'OPERADOR' }) },
    MailApp: { sendEmail: (m) => correos.push(m) },
    Correos: {
      esc: (t) => String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
      mensaje: (para, asunto, o) => ({ to: para, subject: asunto, o: o }),
    },
    LineasRepo: { TAB: { RESP: 'RESPONSIVAS LINEAS', INSP: 'INSPECCIONES LINEAS' } },
    LineasDatos: {
      leerTabla: (nombre) => { if (nombre === 'INSPECCIONES LINEAS' && filasInsp) return filasInsp; if (nombre !== 'RESPONSIVAS LINEAS') throw new Error('tabla inesperada'); return filas; },
      actualizarFila: (nombre, numFila, cambios) => {
        const fila = filas.find((f) => f._fila === numFila);
        if (!fila) throw new Error('fila no encontrada: ' + numFila);
        Object.assign(fila, cambios);
      },
      asegurarColumnas: () => [],
      conCandado: (fn) => fn(),
      buscarFilasPorId: (nombre, id) => { const f = filas.find((x) => x.ID === id); return f ? [f._fila] : []; },
      leerFilas: (peticiones) => peticiones.map((p) => p.filas.map((n) => filas.find((f) => f._fila === n))),
    },
    LineasPdf: {
      PLANTILLAS: { RESPONSIVA_CELULAR: 'plantilla-resp' },
      plantillaInspeccion: () => 'plantilla-insp',
      generarPdfDesdePlantilla: (plantillaId, registro, imagenes, carpeta, nombre) => {
        const id = 'pdf-' + (siguienteId++);
        drive.set(id, { bytes: Buffer.from('PDF-FALSO'), mimeType: 'application/pdf' });
        return { id: id, nombre: nombre, url: 'https://drive/' + id };
      },
      // DEV y producción desde el 10-nov: la plantilla HTML (PdfHtml encendido)
      generarPdfHtml: (documento, datos, imagenes, carpeta, nombre) => {
        const id = 'pdf-' + (siguienteId++);
        pdfsHtml.push({ documento: documento, datos: datos, imagenes: imagenes });
        drive.set(id, { bytes: Buffer.from('PDF-FALSO'), mimeType: 'application/pdf' });
        return { id: id, nombre: nombre, url: 'https://drive/' + id };
      },
    },
    PdfHtml: { encendido: () => true },
    LineasCaptura: {
      _registroPlantilla: (fila) => Object.assign({}, fila),
      _documentoHtml: (fila, esInspeccion) => (esInspeccion ? 'inspeccion-celular' : 'responsiva-celular'),
      _patronPdf: (fila, esInspeccion) => {
        const ruta = fila[esInspeccion ? 'PATRON' : 'CONTRASEÑA'];
        return { marcador: esInspeccion ? 'PATRON' : 'CONTRASEÑA', blob: ruta ? { patronDe: ruta } : null };
      },
      datosHtml: (fila) => Object.assign({ _de: 'responsiva' }, fila),
      datosInspeccionHtml: (fila) => Object.assign({ _de: 'inspeccion' }, fila),
      generarPdf: (tipo, id, forzar, usuario, firmasNuevas) => {
        llamadasGenerarPdf.push({ tipo: tipo, id: id, forzar: forzar, firmasNuevas: firmasNuevas });
        return { url: 'https://drive/pdf-final-' + id };
      },
    },
  });
  vm.runInContext(read('src/services/lineas/LineasFirmaRemota.gs') + '\nthis.F = LineasFirmaRemota;', ctx);
  return { F: ctx.F, DOC: ctx.F.DOCUMENTOS.RESPONSIVA, filas: filas, drive: drive, llamadasGenerarPdf: llamadasGenerarPdf, correos: correos, ctx: ctx, pdfsHtml: pdfsHtml };
}

test('generarPendientes_: sin diferir nada no hay nada que hacer (0 roles)', () => {
  const { F, DOC } = entorno([]);
  const cambios = F.generarPendientes_(DOC, [], { CI: 'base64-ci' });
  assert.equal(cambios['ESTADO FIRMA'], 'PENDIENTE');
  // CI siempre se guarda en TEMP aunque no se difiera nada más (igual que Vehicular guarda FIRMA CI TEMP)
  assert.ok(cambios['FIRMA CI TEMP']);
  assert.ok(!cambios['TOKEN FIRMA']);
});

test('generarPendientes_: 1 rol diferido (PRINCIPAL) genera su token y dura 15 días', () => {
  const { F, DOC } = entorno([]);
  const cambios = F.generarPendientes_(DOC, ['PRINCIPAL'], { CI: 'base64-ci' });
  assert.ok(cambios['TOKEN FIRMA']);
  assert.ok(cambios['TOKEN FIRMA EXPIRA'] instanceof Date);
  const dias = (cambios['TOKEN FIRMA EXPIRA'].getTime() - Date.now()) / 86400000;
  assert.ok(dias > 14.9 && dias < 15.1, 'vence en ~15 días');
  assert.equal(cambios['TOKEN FIRMA SEGUNDO'], undefined);
});

test('generarPendientes_: varios roles diferidos (PRINCIPAL, SEGUNDO, TERCER) generan un token cada uno', () => {
  const { F, DOC } = entorno([]);
  const cambios = F.generarPendientes_(DOC, ['PRINCIPAL', 'SEGUNDO', 'TERCER'], { CI: 'ci64' });
  ['TOKEN FIRMA', 'TOKEN FIRMA SEGUNDO', 'TOKEN FIRMA TERCER'].forEach((c) => assert.ok(cambios[c], c));
  assert.notEqual(cambios['TOKEN FIRMA'], cambios['TOKEN FIRMA SEGUNDO']);
  assert.equal(cambios['TOKEN FIRMA CUARTO'], undefined);
});

test('buscarPorToken_ encuentra la fila y el rol correctos; ninguno si el token no existe', () => {
  const { F, DOC } = entorno([
    { ID: 'RES-1', 'TOKEN FIRMA': 'tok-a', 'TOKEN FIRMA SEGUNDO': 'tok-b' },
    { ID: 'RES-2', 'TOKEN FIRMA TERCER': 'tok-c' },
  ]);
  assert.deepEqual([F._buscarPorToken(DOC, 'tok-a').fila.ID, F._buscarPorToken(DOC, 'tok-a').rol], ['RES-1', 'PRINCIPAL']);
  assert.deepEqual([F._buscarPorToken(DOC, 'tok-b').fila.ID, F._buscarPorToken(DOC, 'tok-b').rol], ['RES-1', 'SEGUNDO']);
  assert.deepEqual([F._buscarPorToken(DOC, 'tok-c').fila.ID, F._buscarPorToken(DOC, 'tok-c').rol], ['RES-2', 'TERCER']);
  assert.equal(F._buscarPorToken(DOC, 'no-existe'), null);
});

test('obtenerPendientePorToken: liga vigente trae nombre y detalles; vencida o inexistente avisa el motivo', () => {
  const vence = new Date(Date.now() + 15 * 86400000);
  const vencio = new Date(Date.now() - 1000);
  const { F, DOC } = entorno([
    { ID: 'RES-1', RESPONSABLE: 'ANA TORRES', 'No TELEFONO': '4421234567', MODELO: 'MOTO G', NUCO: '12', 'TOKEN FIRMA': 'tok-a', 'TOKEN FIRMA EXPIRA': vence },
    { ID: 'RES-2', 'NOMBRE SEGUNDO RESPONSABLE': 'LUIS', 'TOKEN FIRMA SEGUNDO': 'tok-b', 'TOKEN FIRMA SEGUNDO EXPIRA': vencio },
  ]);
  const a = F.obtenerPendientePorToken(DOC, 'tok-a');
  assert.equal(a.vigente, true);
  assert.equal(a.nombre, 'ANA TORRES');
  assert.equal(a.documento, DOC.documento);
  assert.ok(Array.isArray(a.detalles));
  assert.ok(a.detalles.some((d) => d.etiqueta === 'Número' && d.valor === '4421234567'));
  const b = F.obtenerPendientePorToken(DOC, 'tok-b');
  assert.equal(b.vigente, false);
  assert.equal(b.motivo, 'vencido');
  const c = F.obtenerPendientePorToken(DOC, 'nada');
  assert.equal(c.vigente, false);
  assert.equal(c.motivo, 'no-existe');
});

test('completarFirma: con 2 pendientes, completar el primero solo guarda y espera -- no genera PDF', () => {
  const vence = new Date(Date.now() + 86400000);
  const { F, DOC, llamadasGenerarPdf } = entorno([
    { ID: 'RES-1', 'ESTADO FIRMA': 'PENDIENTE', 'TOKEN FIRMA': 'tok-a', 'TOKEN FIRMA EXPIRA': vence,
      'TOKEN FIRMA SEGUNDO': 'tok-b', 'TOKEN FIRMA SEGUNDO EXPIRA': vence, 'FIRMA CI TEMP': '' },
  ]);
  const r = F.completarFirma(DOC, 'tok-a', 'base64-firma-principal');
  assert.equal(r.pendiente, true);
  assert.equal(llamadasGenerarPdf.length, 0, 'todavía falta SEGUNDO: no se genera el PDF');
  assert.equal(F.obtenerPendientePorToken(DOC, 'tok-a').motivo, 'no-existe', 'el token ya se limpió, no se puede reusar');
  // El segundo (el que sigue pendiente) debe seguir encontrándose
  assert.equal(F._buscarPorToken(DOC, 'tok-b').rol, 'SEGUNDO');
});

test('_base64DeImagen: acepta el string plano de Líneas y el { base64, mimeType } de FirmaExterna.html/Vehicular', () => {
  const { F } = entorno([]);
  assert.equal(F._base64DeImagen('abc123'), 'abc123');
  assert.equal(F._base64DeImagen({ base64: 'abc123', mimeType: 'image/png' }), 'abc123');
  assert.equal(F._base64DeImagen(null), null);
});

test('completarFirma: bug real (6-nov) -- FirmaExterna.html manda { base64, mimeType } (como Vehicular), no un string plano', () => {
  const vence = new Date(Date.now() + 86400000);
  const { F, DOC, drive } = entorno([
    { ID: 'RES-1', 'ESTADO FIRMA': 'PENDIENTE', 'TOKEN FIRMA': 'tok-a', 'TOKEN FIRMA EXPIRA': vence,
      'TOKEN FIRMA SEGUNDO': 'tok-b', 'TOKEN FIRMA SEGUNDO EXPIRA': vence, 'FIRMA CI TEMP': '' },
  ]);
  const trazo = (texto) => Buffer.from(texto).toString('base64');
  const r = F.completarFirma(DOC, 'tok-a', { base64: trazo('trazo-de-verdad'), mimeType: 'image/png' });
  assert.equal(r.pendiente, true);
  // Antes del arreglo esto guardaba Utilities.base64Decode("[object Object]") -- bytes que no son una
  // imagen real pero que no truenan al guardarse, solo hasta que algo intenta insertarlas en el PDF
  const guardado = [...drive.values()][0];
  assert.ok(guardado, 'se guardó un archivo en el Drive de mentira');
  assert.equal(guardado.bytes.toString('utf8'), 'trazo-de-verdad', 'son los bytes reales del trazo, no "[object Object]"');
});

test('completarFirma: al completar el ÚLTIMO pendiente, se arma firmasNuevas y se genera el PDF una sola vez', () => {
  const { F, DOC, llamadasGenerarPdf, filas } = entorno([]);
  const trazo = (texto) => Buffer.from(texto).toString('base64'); // un "trazo" cualquiera, como base64 válido
  // CI firmó en vivo al guardar (como siempre): su imagen ya quedó en TEMP por generarPendientes_
  const cambiosIniciales = F.generarPendientes_(DOC, ['PRINCIPAL', 'SEGUNDO'], { CI: trazo('trazo-ci') });
  filas.push(Object.assign({ _fila: 2, ID: 'RES-1', 'ESTADO FIRMA': 'PENDIENTE' }, cambiosIniciales));

  const r1 = F.completarFirma(DOC, cambiosIniciales['TOKEN FIRMA'], trazo('trazo-principal'));
  assert.equal(r1.pendiente, true);
  assert.equal(llamadasGenerarPdf.length, 0);

  const r2 = F.completarFirma(DOC, cambiosIniciales['TOKEN FIRMA SEGUNDO'], trazo('trazo-segundo'));
  assert.equal(r2.pendiente, false);
  assert.equal(llamadasGenerarPdf.length, 1);
  const llamada = llamadasGenerarPdf[0];
  assert.equal(llamada.tipo, 'RESPONSIVA');
  assert.equal(llamada.id, 'RES-1');
  assert.equal(llamada.forzar, false);
  // Las 3 firmas (CI la que ya traía, principal y segundo las que llegaron por liga) llegan como base64 plano
  assert.equal(Buffer.from(llamada.firmasNuevas.ci, 'base64').toString(), 'trazo-ci');
  assert.equal(Buffer.from(llamada.firmasNuevas.responsable, 'base64').toString(), 'trazo-principal');
  assert.equal(Buffer.from(llamada.firmasNuevas.segundo, 'base64').toString(), 'trazo-segundo');
  // El documento queda FIRMADO y los archivos temporales se borraron (no se guardan como archivo permanente, 18-sep)
  const fila = filas.find((f) => f.ID === 'RES-1');
  assert.equal(fila['ESTADO FIRMA'], 'FIRMADO');
  ['FIRMA RESPONSABLE TEMP', 'FIRMA SEGUNDO RESPONSABLE TEMP', 'FIRMA CI TEMP'].forEach((c) => assert.equal(fila[c], ''));
});

test('completarFirma: token vencido o ya usado truena, sin tocar nada', () => {
  const { F, DOC } = entorno([
    { ID: 'RES-1', 'TOKEN FIRMA': 'tok-vencido', 'TOKEN FIRMA EXPIRA': new Date(Date.now() - 1000) },
  ]);
  assert.throws(() => F.completarFirma(DOC, 'tok-vencido', 'firma'), /venció/);
  assert.throws(() => F.completarFirma(DOC, 'no-existe', 'firma'), /no es válida/);
  assert.throws(() => F.completarFirma(DOC, 'tok-a', ''), /Falta la firma/);
});

test('completarFirma: si una TEMP ya guardada no se puede leer (archivo borrado), NO cierra el documento', () => {
  const { F, DOC, llamadasGenerarPdf, filas, drive } = entorno([]);
  const cambiosIniciales = F.generarPendientes_(DOC, ['PRINCIPAL'], { CI: 'ci-base64' });
  filas.push(Object.assign({ _fila: 2, ID: 'RES-1', 'ESTADO FIRMA': 'PENDIENTE' }, cambiosIniciales));
  // El archivo de CI "se perdió" en Drive antes de que el principal complete su liga
  const idCi = JSON.parse(cambiosIniciales['FIRMA CI TEMP']).archivoId;
  drive.delete(idCi);

  const r = F.completarFirma(DOC, cambiosIniciales['TOKEN FIRMA'], 'firma-principal-base64');
  assert.equal(r.pendiente, true);
  assert.match(r.aviso, /no se pudo leer otra firma/);
  assert.equal(llamadasGenerarPdf.length, 0, 'no se cierra el documento con una firma ilegible');
  const fila = filas.find((f) => f.ID === 'RES-1');
  assert.equal(fila['ESTADO FIRMA'], 'PENDIENTE', 'se queda pendiente para reintentar, no FIRMADO a medias');
});

test('vistaPrevia: arma un PDF con lo que ya hay, sin guardar nada (se tira enseguida)', () => {
  const vence = new Date(Date.now() + 86400000);
  const { F, DOC, drive, pdfsHtml } = entorno([
    { ID: 'RES-1', COMENTARIO: 'un comentario', 'TOKEN FIRMA': 'tok-a', 'TOKEN FIRMA EXPIRA': vence },
  ]);
  const antes = drive.size;
  const pdf = F.vistaPrevia(DOC, 'tok-a');
  assert.equal(pdf.mimeType, 'application/pdf');
  // El mismo camino que el PDF final: la plantilla HTML de la responsiva, con el aviso en el comentario
  assert.equal(pdfsHtml.length, 1);
  assert.equal(pdfsHtml[0].documento, 'responsiva-celular');
  assert.equal(pdfsHtml[0].datos._de, 'responsiva');
  assert.match(pdfsHtml[0].datos.COMENTARIO, /^un comentario \(VISTA PREVIA/);
  assert.ok(pdf.base64);
  assert.equal(drive.size, antes, 'el PDF de la vista previa se tira enseguida, no queda en Drive');
  assert.equal(pdfsHtml[0].imagenes['CONTRASEÑA'], undefined, 'sin patrón en la fila, la casilla queda vacía');
  assert.throws(() => F.vistaPrevia(DOC, 'no-existe'), /no es válida/);
});

test('vistaPrevia: lleva el patrón del equipo, igual que el PDF final (usuario, 30-nov)', () => {
  const vence = new Date(Date.now() + 86400000);
  const { F, DOC, pdfsHtml } = entorno([
    { ID: 'RES-1', CONTRASEÑA: '1-5-9', 'PIN EQUIPO': 'PATRON', 'TOKEN FIRMA': 'tok-a', 'TOKEN FIRMA EXPIRA': vence },
  ]);
  F.vistaPrevia(DOC, 'tok-a');
  assert.equal(pdfsHtml[0].imagenes['CONTRASEÑA'].patronDe, '1-5-9');
  const fuente = read('src/services/lineas/LineasFirmaRemota.gs');
  assert.match(fuente, /const patron = LineasCaptura\._patronPdf\(fila, esInspeccion\);/, 'el mismo cálculo que generarPdf');
});

test('regenerarLiga: solo si ese rol tenía liga (no presencial) y el documento sigue PENDIENTE', () => {
  const vence = new Date(Date.now() + 86400000);
  const { F, DOC, filas } = entorno([
    { ID: 'RES-1', 'ESTADO FIRMA': 'PENDIENTE', 'TOKEN FIRMA': 'tok-viejo', 'TOKEN FIRMA EXPIRA': vence },
    { ID: 'RES-2', 'ESTADO FIRMA': 'FIRMADO' },
    { ID: 'RES-3', 'ESTADO FIRMA': 'PENDIENTE' }, // SEGUNDO nunca tuvo liga (firmó presencial)
  ]);
  const ligaNueva = F.regenerarLiga(DOC, 'tok-ses', 'RES-1', 'PRINCIPAL');
  assert.match(ligaNueva, /tipo=lineas-responsiva/);
  assert.notEqual(filas[0]['TOKEN FIRMA'], 'tok-viejo', 'el token viejo ya no sirve');
  assert.throws(() => F.regenerarLiga(DOC, 'tok-ses', 'RES-2', 'PRINCIPAL'), /ya quedó firmado/);
  assert.throws(() => F.regenerarLiga(DOC, 'tok-ses', 'RES-3', 'SEGUNDO'), /firmó presencial/);
  assert.throws(() => F.regenerarLiga(DOC, 'tok-ses', 'RES-1', 'CI'), /Rol inválido/);
});

test('copiarLiga: la liga siempre se arma en el servidor (Config.urlFirmaPublica), nunca en el navegador', () => {
  const vence = new Date(Date.now() + 86400000);
  const { F, DOC } = entorno([{ ID: 'RES-1', 'TOKEN FIRMA SEGUNDO': 'tok-b', 'TOKEN FIRMA SEGUNDO EXPIRA': vence }]);
  const liga = F.copiarLiga(DOC, 'tok-ses', 'RES-1', 'SEGUNDO');
  assert.equal(liga, 'https://firma.publica/exec?firmar=1&tipo=lineas-responsiva&token=tok-b');
  assert.throws(() => F.copiarLiga(DOC, 'tok-ses', 'RES-404', 'SEGUNDO'), /No se encontró/);
});

// Usuario, 6-nov: "Ver ligas de firma" en Documentos -- con el nombre de cada quien (no "Responsable (segundo)"),
// para volver a copiar o regenerar una liga después de cerrar el recuadro que aparece al guardar.
test('estadoLigas: el nombre y el estado de cada rol que SÍ se difirió; el que firmó presencial no sale', () => {
  const vence = new Date(Date.now() + 86400000);
  const { F, DOC } = entorno([{
    ID: 'RES-1', RESPONSABLE: 'ANA PEREZ', 'TOKEN FIRMA': 'tok-a', 'TOKEN FIRMA EXPIRA': vence,
    'NOMBRE SEGUNDO RESPONSABLE': 'AYRTON SEPULVEDA', 'FIRMADO POR SEGUNDO': 'ayrton@x.com', // ya firmó por su liga
    'NOMBRE TERCER RESPONSABLE': 'EMMANUEL CHAVEZ', // nunca tuvo liga: firmó presencial
  }]);
  const estados = JSON.parse(JSON.stringify(F.estadoLigas(DOC, 'tok-ses', 'RES-1')));
  assert.deepEqual(estados, [
    { rol: 'PRINCIPAL', nombre: 'ANA PEREZ', estado: 'PENDIENTE', liga: 'https://firma.publica/exec?firmar=1&tipo=lineas-responsiva&token=tok-a', vencida: false },
    { rol: 'SEGUNDO', nombre: 'AYRTON SEPULVEDA', estado: 'FIRMADO', liga: '', vencida: false },
  ]);
  assert.throws(() => F.estadoLigas(DOC, 'tok-ses', 'RES-404'), /No se encontró/);
});

// Usuario, 9-nov: si pasan los 15 días, la tabla de Documentos ofrece "Nueva liga" en vez de copiar la que ya no sirve.
test('estadoLigas: la liga que pasó sus días sale vencida (y la que no tiene fecha también)', () => {
  const ayer = new Date(Date.now() - 86400000);
  const { F, DOC } = entorno([{
    ID: 'RES-1', RESPONSABLE: 'ANA PEREZ', 'TOKEN FIRMA': 'tok-a', 'TOKEN FIRMA EXPIRA': ayer,
    'NOMBRE SEGUNDO RESPONSABLE': 'AYRTON SEPULVEDA', 'TOKEN FIRMA SEGUNDO': 'tok-b', // sin fecha de vencimiento
  }]);
  const estados = JSON.parse(JSON.stringify(F.estadoLigas(DOC, 'tok-ses', 'RES-1')));
  assert.deepEqual(estados.map((e) => [e.rol, e.estado, e.vencida]), [['PRINCIPAL', 'PENDIENTE', true], ['SEGUNDO', 'PENDIENTE', true]]);
});

test('ligasDeDocumentos: las de varios documentos de una vez, por ID; el que no existe no sale', () => {
  const vence = new Date(Date.now() + 86400000);
  const { F } = entorno([
    { ID: 'RES-1', RESPONSABLE: 'ANA PEREZ', 'TOKEN FIRMA': 'tok-a', 'TOKEN FIRMA EXPIRA': vence },
    { ID: 'RES-2', RESPONSABLE: 'LUIS GARCIA', 'TOKEN FIRMA': 'tok-c', 'TOKEN FIRMA EXPIRA': vence },
  ]);
  const ligas = JSON.parse(JSON.stringify(F.ligasDeDocumentos('RESPONSIVA', ['RES-2', 'RES-404', 'RES-1'])));
  assert.deepEqual(Object.keys(ligas).sort(), ['RES-1', 'RES-2']);
  assert.equal(ligas['RES-1'][0].nombre, 'ANA PEREZ');
  assert.equal(ligas['RES-2'][0].liga, 'https://firma.publica/exec?firmar=1&tipo=lineas-responsiva&token=tok-c');
  assert.deepEqual(JSON.parse(JSON.stringify(F.ligasDeDocumentos('RESPONSIVA', []))), {});
});

test('DOCUMENTOS.INSPECCION: su rol CI usa NOMBRE INSPECTOR/FIRMA INSPECTOR y la clave "inspector" para generarPdf', () => {
  const { F } = entorno([]);
  const DOC_INSP = F.DOCUMENTOS.INSPECCION;
  assert.equal(DOC_INSP.tipoPdf, 'INSPECCION');
  assert.equal(DOC_INSP.tipoLiga, 'lineas-inspeccion');
  assert.equal(DOC_INSP.colNombreCI, 'NOMBRE INSPECTOR');
  assert.equal(DOC_INSP.marcadorCI, 'FIRMA INSPECTOR');
  const cambios = F.generarPendientes_(DOC_INSP, ['PRINCIPAL'], { CI: 'base64-inspector' });
  assert.ok(cambios['FIRMA INSPECTOR TEMP'], 'CI de Inspección se guarda en su propia columna TEMP');
});

// ---------------------------------------------------------------------------------------------
// La integración dentro de LineasCaptura.gs (guardarResponsiva/guardarResponsivaEnCandado_ y
// guardarInspeccion): sin simular todo su entorno (identificaciones, Drive, catálogos…), se
// revisa en el código fuente -- mismo estilo que tests/lineas-responsiva-unica.test.cjs.
test('guardarResponsiva/guardarResponsivaEnCandado_: diferir no afecta el camino de hoy; CI sigue obligatorio', () => {
  const cap = read('src/services/lineas/LineasCaptura.gs');
  // CI nunca se agrega a diferir (sigue firmando presencial, como antes) y su firma sigue obligatoria
  assert.match(cap, /if \(!datos\.firmaCiBase64\) throw new Error\('FIRMA RESPONSABLE DE ' \+ MARCA_LINEAS_\(\) \+ ' es obligatorio'\);/);
  const rolesFn = cap.slice(cap.indexOf('function rolesADiferir_('), cap.indexOf('function guardarResponsiva('));
  assert.match(rolesFn, /LineasFirmaRemota\.ROLES_DIFERIBLES\.filter/);
  // Compartida por Responsiva e Inspección: PRINCIPAL se ignora igual que un adicional sin nombre
  assert.match(rolesFn, /valores\[rol === 'PRINCIPAL' \? 'RESPONSABLE' : \('NOMBRE ' \+ rol \+ ' RESPONSABLE'\)\]/);
  const candado = cap.slice(cap.indexOf('function guardarResponsivaEnCandado_('), cap.indexOf('function exigirInspeccion('));
  // El insert de la fila (contrato de lineas-responsiva-unica.test.cjs) no cambió: el parche de firma va DESPUÉS
  assert.match(candado, /LineasDatos\.agregarFilas\(LineasRepo\.TAB\.RESP, \[fila\]\);\s*\/\/ Firma a distancia/);
  assert.match(candado, /if \(diferir && diferir\.length\) \{/);
  assert.match(candado, /LineasFirmaRemota\.generarPendientes_\(DOC, diferir, imagenesYaCapturadas, usuario && usuario\.correo\)/);
  assert.match(candado, /LineasDatos\.asegurarColumnas\(LineasRepo\.TAB\.RESP, LineasFirmaRemota\.columnasNuevas_\(DOC\)\)/);
  assert.match(candado, /ligas = LineasFirmaRemota\.ligasDe_\(DOC, cambiosFirma\)/);
  assert.match(candado, /return \{ obj: obj, hecho: hecho, ligas: ligas \};/);
});

test('guardarInspeccion: mismo mecanismo de diferir que la Responsiva (usuario, 6-nov)', () => {
  const cap = read('src/services/lineas/LineasCaptura.gs');
  const fn = cap.slice(cap.indexOf('function guardarInspeccion('), cap.indexOf('function rolesADiferir_('));
  assert.match(fn, /const diferir = rolesADiferir_\(datos, datos\.valores \|\| \{\}\);/);
  assert.match(fn, /LineasFirmaRemota\.DOCUMENTOS\.INSPECCION/);
  assert.match(fn, /LineasFirmaRemota\.generarPendientes_\(DOC, diferir, imagenesYaCapturadas, usuario && usuario\.correo\)/);
  assert.match(fn, /if \(diferir\.length\) \{[\s\S]*?return \{ id: id, pendiente: true, ligas: res\.ligas \|\| \{\}, filas: filas \};/);
  // El camino de siempre (nada diferido) sigue exactamente igual
  assert.match(fn, /firmasCache_\('INSPECCION', id, \{ inspector: datos\.firmaInspectorBase64, responsable: datos\.firmaResponsableBase64 \|\| null, patron: datos\.patronBase64 \|\| null,/);
});

test('firmarPresencial ("Firmar aquí", 9-nov): firma sin la liga, aunque haya vencido, y con la última genera el PDF', () => {
  const { F, DOC, llamadasGenerarPdf, filas } = entorno([]);
  const trazo = (texto) => Buffer.from(texto).toString('base64');
  const cambiosIniciales = F.generarPendientes_(DOC, ['PRINCIPAL', 'SEGUNDO'], { CI: trazo('trazo-ci') });
  // La liga del principal ya venció: presencial sí puede firmar (la persona está ahí)
  cambiosIniciales['TOKEN FIRMA EXPIRA'] = new Date(Date.now() - 1000);
  filas.push(Object.assign({ _fila: 2, ID: 'RES-1', 'ESTADO FIRMA': 'PENDIENTE' }, cambiosIniciales));

  const r1 = F.firmarPresencial(DOC, 'sesion', 'RES-1', 'PRINCIPAL', trazo('trazo-principal'));
  assert.equal(r1.pendiente, true);
  const fila = filas.find((f) => f.ID === 'RES-1');
  assert.equal(fila['TOKEN FIRMA'], '', 'su liga deja de servir');
  assert.equal(fila['FIRMADO POR'], 'PRESENCIAL: OPERADOR');
  assert.equal(llamadasGenerarPdf.length, 0);
  // Ya firmó: ni otra vez presencial ni por la liga vieja
  assert.throws(() => F.firmarPresencial(DOC, 'sesion', 'RES-1', 'PRINCIPAL', trazo('otra')), /ya firmó/);
  assert.throws(() => F.completarFirma(DOC, cambiosIniciales['TOKEN FIRMA'], trazo('otra')), /no es válida/);

  // La última (SEGUNDO) cierra el documento igual que por liga
  const r2 = F.firmarPresencial(DOC, 'sesion', 'RES-1', 'SEGUNDO', { base64: trazo('trazo-segundo'), mimeType: 'image/png' });
  assert.equal(r2.pendiente, false);
  assert.equal(llamadasGenerarPdf.length, 1);
  assert.equal(Buffer.from(llamadasGenerarPdf[0].firmasNuevas.responsable, 'base64').toString(), 'trazo-principal');
  assert.equal(Buffer.from(llamadasGenerarPdf[0].firmasNuevas.segundo, 'base64').toString(), 'trazo-segundo');
  assert.equal(fila['ESTADO FIRMA'], 'FIRMADO');
  assert.throws(() => F.firmarPresencial(DOC, 'sesion', 'RES-1', 'SEGUNDO', trazo('x')), /ya quedó firmado/);
});

test('firmarPresencial: rol inválido, sin firma o documento inexistente truenan sin tocar nada', () => {
  const { F, DOC } = entorno([{ ID: 'RES-1', 'ESTADO FIRMA': 'PENDIENTE', 'TOKEN FIRMA': 'tok-a' }]);
  assert.throws(() => F.firmarPresencial(DOC, 'sesion', 'RES-1', 'CI', 'x'), /Rol inválido/);
  assert.throws(() => F.firmarPresencial(DOC, 'sesion', 'RES-1', 'PRINCIPAL', ''), /Falta la firma/);
  assert.throws(() => F.firmarPresencial(DOC, 'sesion', 'RES-9', 'PRINCIPAL', 'eA=='), /No se encontró/);
});

test('aviso por correo (usuario, 10-nov): cuando ya firmaron todos, a quien capturó y mandó a firmar, con el PDF', () => {
  const { F, DOC, filas, correos } = entorno([]);
  const trazo = (texto) => Buffer.from(texto).toString('base64');
  const cambios = F.generarPendientes_(DOC, ['PRINCIPAL', 'SEGUNDO'], { CI: trazo('ci') }, ' Ejecutivo@CiudadMaderas.com ');
  assert.equal(cambios[F.COL_ENVIADO_POR], 'ejecutivo@ciudadmaderas.com');
  assert.ok(F.columnasNuevas_(DOC).indexOf(F.COL_ENVIADO_POR) >= 0, 'asegurarColumnas la crea');
  filas.push(Object.assign({ _fila: 2, ID: 'RES-1', NUCO: 669, RESPONSABLE: 'ANDREA <LOPEZ>', 'NOMBRE SEGUNDO RESPONSABLE': 'AYRTON',
    'ESTADO FIRMA': 'PENDIENTE' }, cambios));

  // Falta alguien: no sale nada
  F.completarFirma(DOC, cambios['TOKEN FIRMA'], trazo('p'));
  assert.equal(correos.length, 0);
  // La última firma: un correo, a quien capturó
  F.completarFirma(DOC, cambios['TOKEN FIRMA SEGUNDO'], trazo('s'));
  assert.equal(correos.length, 1);
  const m = correos[0];
  assert.equal(m.to, 'ejecutivo@ciudadmaderas.com');
  assert.match(m.subject, /responsiva del NUCO 0669 ya está firmada/);
  assert.equal(m.o.boton.url, 'https://drive/pdf-final-RES-1');
  assert.match(m.o.parrafos[0], /ANDREA &lt;LOPEZ&gt;/, 'el nombre va escapado');
  const detalle = Object.fromEntries(m.o.detalle);
  assert.equal(detalle['Firmaron a distancia'], 'ANDREA <LOPEZ>, AYRTON');
  assert.equal(detalle.Folio, 'RES-1');
});

test('aviso por correo: no sale sin quién capturó (documentos de antes), ni si la última firma la recibió esa persona; si el correo falla, la firma queda', () => {
  const trazo = (texto) => Buffer.from(texto).toString('base64');
  // Antes de la columna: nada
  const a = entorno([]);
  const c1 = a.F.generarPendientes_(a.DOC, ['PRINCIPAL'], { CI: trazo('ci') });
  a.filas.push(Object.assign({ _fila: 2, ID: 'RES-1', 'ESTADO FIRMA': 'PENDIENTE' }, c1));
  assert.equal(a.F.completarFirma(a.DOC, c1['TOKEN FIRMA'], trazo('p')).pendiente, false);
  assert.equal(a.correos.length, 0);

  // "Firmar aquí" con la sesión de quien capturó: ya lo ve en su pantalla
  const b = entorno([]);
  b.ctx.Permisos.puedeEditar = () => ({ correo: 'ejecutivo@x.com', nombre: 'EJECUTIVO' });
  const c2 = b.F.generarPendientes_(b.DOC, ['PRINCIPAL'], { CI: trazo('ci') }, 'ejecutivo@x.com');
  b.filas.push(Object.assign({ _fila: 2, ID: 'RES-1', 'ESTADO FIRMA': 'PENDIENTE' }, c2));
  b.F.firmarPresencial(b.DOC, 'sesion', 'RES-1', 'PRINCIPAL', trazo('p'));
  assert.equal(b.correos.length, 0);

  // "Firmar aquí" con otra sesión: sí le avisa
  const d = entorno([]);
  const c3 = d.F.generarPendientes_(d.DOC, ['PRINCIPAL'], { CI: trazo('ci') }, 'ejecutivo@x.com');
  d.filas.push(Object.assign({ _fila: 2, ID: 'RES-1', 'ESTADO FIRMA': 'PENDIENTE' }, c3));
  d.F.firmarPresencial(d.DOC, 'sesion', 'RES-1', 'PRINCIPAL', trazo('p'));
  assert.equal(d.correos.length, 1);

  // Sin cuota de correo: la firma y el PDF quedan igual
  const e = entorno([]);
  e.ctx.MailApp.sendEmail = () => { throw new Error('Service invoked too many times: email'); };
  const c4 = e.F.generarPendientes_(e.DOC, ['PRINCIPAL'], { CI: trazo('ci') }, 'ejecutivo@x.com');
  e.filas.push(Object.assign({ _fila: 2, ID: 'RES-1', 'ESTADO FIRMA': 'PENDIENTE' }, c4));
  const r = e.F.completarFirma(e.DOC, c4['TOKEN FIRMA'], trazo('p'));
  assert.equal(r.pendiente, false);
  assert.equal(e.filas[0]['ESTADO FIRMA'], 'FIRMADO');
});

test('pendientes (panel "Firmas pendientes", 10-nov): una fila por documento con quienes faltan y los días de cada liga, sin el token', () => {
  const DIA = 86400000, ahora = Date.now();
  const pedidos = [];
  const { F, ctx } = entorno([
    { ID: 'RES-1', NUCO: 669, RESPONSABLE: 'ANDREA', 'NOMBRE SEGUNDO RESPONSABLE': 'AYRTON', 'NOMBRE TERCER RESPONSABLE': 'TERE',
      'ESTADO FIRMA': 'PENDIENTE', 'TOKEN FIRMA': 'tok-a', 'TOKEN FIRMA EXPIRA': new Date(ahora + 10 * DIA + 1000),
      'TOKEN FIRMA SEGUNDO': '', 'FIRMADO POR SEGUNDO': 'ayrton@x.com', 'ENVIADO A FIRMA POR': 'eje@x.com',
      'TOKEN FIRMA TERCER': 'tok-t', 'TOKEN FIRMA TERCER EXPIRA': new Date(ahora + 12 * DIA),
      'FECHA RESPONSIVA': new Date('2026-11-01T10:00:00'), 'ID LINEA': 'IMEI-1' },
    { ID: 'RES-2', RESPONSABLE: 'BETO', 'ESTADO FIRMA': 'PENDIENTE', 'TOKEN FIRMA': 'tok-b', 'TOKEN FIRMA EXPIRA': new Date(ahora + 2 * DIA) },
    { ID: 'RES-3', RESPONSABLE: 'CARLA', 'ESTADO FIRMA': 'PENDIENTE', 'TOKEN FIRMA': 'tok-c', 'TOKEN FIRMA EXPIRA': new Date(ahora - 3 * DIA) },
    { ID: 'RES-4', RESPONSABLE: 'YA FIRMÓ', 'ESTADO FIRMA': 'FIRMADO' },
    { ID: 'RES-5', RESPONSABLE: 'NUNCA SE DIFIRIÓ' },
  ], [
    { ID: 'INS-1', NUCO: 12, RESPONSABLE: 'DANI', 'ESTADO FIRMA': 'PENDIENTE', 'TOKEN FIRMA': 'tok-d', 'TOKEN FIRMA EXPIRA': new Date(ahora + 5 * DIA),
      'FECHA DE REGISTRO': new Date('2026-11-02T09:00:00'), 'ID LINEA': 'LIN-9' },
  ]);
  ctx.Permisos.puedeLeer = (token, modulo) => { pedidos.push(modulo); return {}; };
  // Quién lo mandó, por su nombre de USUARIOS (11-nov), guardado mientras la hoja no cambie
  const recordados = [];
  ctx.Config.SPREADSHEET_IDS = { USUARIOS: () => 'ss-usuarios' };
  ctx.CacheHojas = { recordar: (clave, hojas, fn) => { recordados.push([clave, hojas]); return fn(); } };
  ctx.SheetUtils = { getAll: () => [{ CORREO: ' Eje@X.com ', NOMBRE: 'EJECUTIVO TELEFONIA' }, { CORREO: 'otro@x.com', NOMBRE: '' }] };
  const r = F.pendientes('sesion');
  assert.deepEqual(pedidos, ['firmas-lineas']);
  assert.equal(r.diasVigencia, 15);
  assert.deepEqual([...r.filas.map((f) => f._clave)], ['RESPONSIVA|RES-3', 'RESPONSIVA|RES-2', 'INSPECCION|INS-1', 'RESPONSIVA|RES-1'],
    'agrupadas por documento, la que vence primero arriba; lo firmado y lo que nunca se difirió no sale');
  const porId = Object.fromEntries(r.filas.map((f) => [f._id, f]));
  assert.equal(porId['RES-1']['DIAS RESTANTES'], 11);
  assert.equal(porId['RES-1'].ESTADO, 'VIGENTE');
  assert.equal(porId['RES-1'].FIRMAS, '1 de 3', 'AYRTON ya firmó; faltan ANDREA y TERE');
  assert.equal(porId['RES-1']['FALTA FIRMAR'], 'ANDREA, TERE');
  const personas = JSON.parse(JSON.stringify(porId['RES-1']._pendientes));
  assert.deepEqual(personas.map((p) => [p.rol, p.nombre, p.dias, p.estado]), [['PRINCIPAL', 'ANDREA', 11, 'VIGENTE'], ['TERCER', 'TERE', 12, 'VIGENTE']]);
  assert.equal(porId['RES-1'].NUCO, '0669');
  assert.equal(porId['RES-1']['ENVIADO POR'], 'EJECUTIVO TELEFONIA');
  assert.equal(porId['RES-2']['ENVIADO POR'], '', 'sin quién lo mandó (de antes), vacío');
  assert.equal(JSON.stringify(recordados), JSON.stringify([['lineas_firmas_nombres_v1', [['ss-usuarios', 'USUARIOS']]]]));
  assert.equal(porId['RES-1']._idLinea, 'IMEI-1');
  assert.equal(porId['RES-2'].ESTADO, 'POR VENCER');
  assert.equal(porId['RES-2']['DIAS RESTANTES'], 2);
  assert.equal(porId['RES-3'].ESTADO, 'VENCIDA');
  assert.equal(porId['RES-3']['DIAS RESTANTES'], 0);
  assert.equal(porId['INS-1'].DOCUMENTO, 'Inspección');
  assert.equal(porId['INS-1'].FECHA, new Date('2026-11-02T09:00:00').toISOString());
  assert.doesNotMatch(JSON.stringify(r), /tok-/, 'el token (la liga) nunca va en la lista');
});

test('panel "Firmas pendientes": su módulo, su vista en el menú y su pantalla', () => {
  assert.match(read('src/config/Modulos.gs'), /\{ id: 'firmas-lineas', etiqueta: 'Firmas pendientes' \}/);
  assert.match(read('src/html/js/app.html'), /vista: 'firmas-lineas'[^\n]*requiere: 'firmas-lineas'[^\n]*plantilla: 'tpl-lineas-firmas'[^\n]*Lineas\.initFirmas\(\)/);
  assert.match(read('src/api/LineasFirmaRemota.gs'), /function apiLineasFirmaRemotaPendientes\(token\) \{\s+return LineasFirmaRemota\.pendientes\(token\);/);
  const js = read('src/html/js/lineas-firmas.html');
  assert.match(js, /llamar\('apiLineasFirmaRemotaPendientes'\)/);
  assert.match(js, /llamar\('apiLineasFirmaRemotaLiga', f\._tipo, f\._id, p\.rol\)/);
  assert.match(js, /llamar\('apiLineasFirmaRemotaRegenerarLiga', f\._tipo, f\._id, p\.rol\)/);
  assert.match(js, /if \(!opera \|\| !tabla\) return/, 'copiar y regenerar solo con EDICIÓN en Líneas Telefónicas');
});

test('las carpetas de espera de la firma a distancia se revisan antes de desplegar (en prod no se crean solas)', () => {
  const { F } = entorno([]);
  const revisadas = /const REVISION_EN_RAIZ = \[([\s\S]*?)\];/.exec(read('src/Diagnostico.gs'))[1];
  Object.keys(F.DOCUMENTOS).forEach((k) => {
    const carpeta = F.DOCUMENTOS[k].carpetaTemp;
    assert.ok(carpeta && revisadas.includes("'" + carpeta + "'"), k + ': ' + carpeta + ' en REVISION_EN_RAIZ (Diagnostico.gs)');
  });
});

test('cerrarConPdfSubido (usuario, 11-nov): el PDF firmado que se sube cierra el documento; las ligas que faltaban dejan de servir', () => {
  const { F, DOC, ctx, filas, drive } = entorno([], []);
  const trazo = (texto) => Buffer.from(texto).toString('base64');
  const cambios = F.generarPendientes_(DOC, ['PRINCIPAL', 'SEGUNDO'], { CI: trazo('trazo-ci') }, 'capturista@x.com');
  filas.push(Object.assign({ _fila: 2, ID: 'RES-9', 'ESTADO FIRMA': 'PENDIENTE' }, cambios));
  // El SEGUNDO ya firmó por su liga; falta el principal
  F.completarFirma(DOC, cambios['TOKEN FIRMA SEGUNDO'], trazo('trazo-segundo'));
  const fila = filas.find((f) => f.ID === 'RES-9');
  const temps = [fila['FIRMA CI TEMP'], fila['FIRMA SEGUNDO RESPONSABLE TEMP']].map((v) => JSON.parse(v).archivoId);
  const llamadas = [];
  ctx.LineasCaptura.generarPdf = (tipo, id, forzar, usuario, firmasNuevas) => {
    llamadas.push({ tipo, id, forzar, usuario, firmasNuevas });
    return { id: 'pdf-oficial', url: 'https://drive/pdf-oficial' };
  };

  const r = F.cerrarConPdfSubido('RESPONSIVA', 'RES-9', { nombre: 'OPERADOR', correo: 'Opera@X.com' });
  assert.equal(r.id, 'pdf-oficial');
  // Su PDF se genera con lo que ya estaba firmado (va a su carpeta y queda ligado: LineasCaptura.generarPdf)
  assert.equal(llamadas.length, 1);
  assert.equal(llamadas[0].tipo, 'RESPONSIVA');
  assert.equal(Buffer.from(llamadas[0].firmasNuevas.ci, 'base64').toString(), 'trazo-ci');
  assert.equal(Buffer.from(llamadas[0].firmasNuevas.segundo, 'base64').toString(), 'trazo-segundo');
  assert.equal(fila['ESTADO FIRMA'], 'FIRMADO');
  assert.equal(fila['TOKEN FIRMA'], '');
  assert.equal(fila['FIRMADO POR'], 'PDF FIRMADO: opera@x.com');
  assert.equal(fila['FIRMADO POR SEGUNDO'], 'quien-firma@x.com', 'quien ya firmó por liga se queda así');
  assert.equal(fila['FIRMA CI TEMP'], '');
  temps.forEach((id) => assert.ok(!drive.has(id), 'las firmas temporales se tiran'));
  // La liga que faltaba ya no sirve y sale del panel de pendientes
  assert.throws(() => F.completarFirma(DOC, cambios['TOKEN FIRMA'], trazo('tarde')), /no es válida/);
  ctx.Permisos.puedeLeer = () => ({});
  assert.equal(F.pendientes('sesion').filas.length, 0);
  // Ya cerrado: no se vuelve a generar nada
  assert.equal(F.cerrarConPdfSubido('RESPONSIVA', 'RES-9', {}), null);
  assert.equal(llamadas.length, 1);
});

test('cerrarConPdfSubido: si no se pudo generar el PDF, el documento sigue pendiente con sus ligas', () => {
  const { F, DOC, ctx, filas } = entorno([]);
  const cambios = F.generarPendientes_(DOC, ['PRINCIPAL'], { CI: Buffer.from('ci').toString('base64') });
  filas.push(Object.assign({ _fila: 2, ID: 'RES-8', 'ESTADO FIRMA': 'PENDIENTE' }, cambios));
  ctx.LineasCaptura.generarPdf = () => ({ faltanFirmas: true });
  assert.throws(() => F.cerrarConPdfSubido('RESPONSIVA', 'RES-8', {}), /No se pudo preparar el PDF/);
  const fila = filas.find((f) => f.ID === 'RES-8');
  assert.equal(fila['ESTADO FIRMA'], 'PENDIENTE');
  assert.equal(fila['TOKEN FIRMA'], cambios['TOKEN FIRMA']);
});

test('pdfParaFirmar ("PDF para firmar", 11-nov): el PDF con lo que ya hay, sin la marca de vista previa ni guardar nada', () => {
  const { F, DOC, ctx, filas, drive, pdfsHtml } = entorno([]);
  ctx.LineasUtil.nuco4 = (v) => (v ? String(v).padStart(4, '0') : '');
  const cambios = F.generarPendientes_(DOC, ['PRINCIPAL'], { CI: Buffer.from('ci').toString('base64') });
  filas.push(Object.assign({ _fila: 2, ID: 'RES-7', NUCO: 83, COMENTARIO: 'CAMBIO DE LINEA', 'ESTADO FIRMA': 'PENDIENTE' }, cambios));
  const antes = drive.size;
  const r = F.pdfParaFirmar(DOC, 'sesion', 'RES-7');
  assert.equal(r.mimeType, 'application/pdf');
  assert.equal(r.nombre, 'RESP 0083 para firmar.pdf');
  assert.equal(pdfsHtml[0].datos.COMENTARIO, 'CAMBIO DE LINEA');
  assert.ok(pdfsHtml[0].imagenes['FIRMA CI'], 'con la firma que ya está');
  assert.ok(!pdfsHtml[0].imagenes['FIRMA RESPONSABLE'], 'la del responsable, en blanco');
  assert.equal(drive.size, antes, 'el PDF temporal se tira');
  assert.equal(filas[0]['ESTADO FIRMA'], 'PENDIENTE');
  filas[0]['ESTADO FIRMA'] = 'FIRMADO';
  assert.throws(() => F.pdfParaFirmar(DOC, 'sesion', 'RES-7'), /ya quedó firmado/);
});

test('Subir PDF firmado de un documento pendiente: el servidor lo cierra y la pantalla lo ofrece con aviso', () => {
  const captura = read('src/services/lineas/LineasCaptura.gs');
  assert.match(captura, /if \(doc\.estadoFirma === 'PENDIENTE'\) \{\s*const cerrado = LineasFirmaRemota\.cerrarConPdfSubido\(doc\.tipo, doc\.id, usuario\);/);
  assert.match(read('src/services/TelefoniaService.gs'), /carpetaId: doc\.carpetaId, estadoFirma: doc\.estadoFirma,/);
  const docs = read('src/html/js/lineas-telefonicas-documentos.html');
  assert.match(docs, /'Subir PDF firmado', 'pdf', true, \(d\) => operar && \(!!d\.pdfId \|\| d\.origen !== 'SISTEMA' \|\| d\.estadoFirma === 'PENDIENTE'\)/);
  assert.match(docs, /'PDF para firmar', 'pdf', false, \(d\) => operar && d\.estadoFirma === 'PENDIENTE'/);
  assert.match(docs, /las ligas que faltan dejan de servir/);
  const paginas = read('src/html/js/lineas-telefonicas-paginas.html');
  assert.match(paginas, /estadoFirma: d\.estadoFirma \|\| null/);
  assert.match(paginas, /x\.estadoFirma === 'PENDIENTE'\)\s*\? '<button type="button" class="ln-btn-icono" data-ln-doc-subir>/);
  assert.match(read('src/api/LineasFirmaRemota.gs'), /function apiLineasFirmaRemotaPdfParaFirmar\(token, tipoDoc, documentoId\)/);
});

test('Firmas pendientes: si el correo no está en USUARIOS o no se pudo leer la hoja, sale el correo', () => {
  const { F, ctx } = entorno([{ ID: 'RES-1', RESPONSABLE: 'A', 'ESTADO FIRMA': 'PENDIENTE', 'TOKEN FIRMA': 't', 'TOKEN FIRMA EXPIRA': new Date(Date.now() + 86400000),
    'ENVIADO A FIRMA POR': 'nadie@x.com' }], []);
  ctx.Permisos.puedeLeer = () => ({});
  ctx.Config.SPREADSHEET_IDS = { USUARIOS: () => 'ss' };
  ctx.CacheHojas = { recordar: (c, h, fn) => fn() };
  ctx.SheetUtils = { getAll: () => [{ CORREO: 'eje@x.com', NOMBRE: 'EJE' }] };
  assert.equal(F.pendientes('s').filas[0]['ENVIADO POR'], 'nadie@x.com');
  ctx.SheetUtils = { getAll: () => { throw new Error('sin acceso'); } };
  const errores = [];
  ctx.console = { error: (m) => errores.push(m) };
  assert.equal(F.pendientes('s').filas[0]['ENVIADO POR'], 'nadie@x.com');
});

// La página de la liga (usuario, 12-nov): «: EMMA NOEMI…», «Tu firma ()» y «Firmar como» sin texto. Líneas no tiene
// «otro» firmante (QUIEN_OTRO vacío) y una liga sin «quien» contaba como él; ahora es el principal, «Colaborador»
test('FirmaExterna: la liga de Líneas firma como el colaborador, sin etiquetas vacías', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'src/html/FirmaExterna.html'), 'utf8');
  const js = html.slice(html.indexOf('const tipo = '), html.indexOf('const token = '));
  const quien = (tipo, dato) => new Function('document', js + '\nreturn quien;')({ body: { dataset: { tipo: tipo, quien: dato } } });
  assert.equal(quien('lineas-responsiva', ''), 'principal');
  assert.equal(quien('lineas-inspeccion', ''), 'principal');
  // Vehicular y Arqueos, como antes
  assert.equal(quien('responsiva', 'jefe'), 'jefe');
  assert.equal(quien('responsiva', ''), 'principal');
  assert.equal(quien('arqueo', 'asistente'), 'asistente');
  assert.match(html, /'lineas-responsiva': 'Colaborador', 'lineas-inspeccion': 'Colaborador' \};/);
});

test('cancelar ("Cancelar documento", 26-nov): el mandado a firmar por error deja de esperar firmas, sus ligas no sirven y queda en el historial', () => {
  const { F, DOC, ctx, filas, drive } = entorno([], []);
  const trazo = (texto) => Buffer.from(texto).toString('base64');
  const cambios = F.generarPendientes_(DOC, ['PRINCIPAL', 'SEGUNDO'], { CI: trazo('trazo-ci') }, 'capturista@x.com');
  filas.push(Object.assign({ _fila: 2, ID: 'RES-5', 'ID LINEA': 'EQ-1', NUCO: 83, 'ESTADO FIRMA': 'PENDIENTE' }, cambios));
  F.completarFirma(DOC, cambios['TOKEN FIRMA SEGUNDO'], trazo('trazo-segundo'));
  const fila = filas.find((f) => f.ID === 'RES-5');
  const temps = [fila['FIRMA CI TEMP'], fila['FIRMA SEGUNDO RESPONSABLE TEMP']].map((v) => JSON.parse(v).archivoId);
  const movimientos = [];
  ctx.LineasRepo.registrarMovimiento = (...a) => movimientos.push(a);
  ctx.Permisos.puedeEditar = () => ({ correo: 'opera@x.com', nombre: 'OPERADOR' });

  // El motivo es obligatorio
  assert.throws(() => F.cancelar(DOC, 'sesion', 'RES-5', ' no '), /motivo/);
  assert.equal(fila['ESTADO FIRMA'], 'PENDIENTE');

  assert.equal(F.cancelar(DOC, 'sesion', 'RES-5', 'Número equivocado, se hizo otra').id, 'RES-5');
  assert.equal(fila['ESTADO FIRMA'], 'CANCELADO');
  assert.equal(fila['TOKEN FIRMA'], '');
  assert.equal(fila['TOKEN FIRMA EXPIRA'], '');
  assert.equal(fila['FIRMA CI TEMP'], '');
  temps.forEach((id) => assert.ok(!drive.has(id), 'las firmas que esperaban se tiran'));
  // Ningún PDF: no se cerró como firmado
  assert.equal(fila['FIRMADO POR'], undefined);
  // La liga deja de servir al momento y sale de Firmas pendientes
  assert.equal(F.obtenerPendientePorToken(DOC, cambios['TOKEN FIRMA']).motivo, 'no-existe');
  assert.throws(() => F.completarFirma(DOC, cambios['TOKEN FIRMA'], trazo('tarde')), /no es válida/);
  assert.throws(() => F.firmarPresencial(DOC, 'sesion', 'RES-5', 'PRINCIPAL', trazo('aqui')), /ya quedó firmado/);
  assert.throws(() => F.regenerarLiga(DOC, 'sesion', 'RES-5', 'PRINCIPAL'), /ya quedó firmado/);
  ctx.Permisos.puedeLeer = () => ({});
  assert.equal(F.pendientes('sesion').filas.length, 0);
  // En el historial de la línea, con el motivo y quién
  assert.equal(movimientos.length, 1);
  const [accion, datos, usuario, , extra] = movimientos[0];
  assert.equal(accion, 'FIRMA_CANCELADA');
  assert.equal(datos.motivo, 'Número equivocado, se hizo otra');
  assert.equal(usuario.correo, 'opera@x.com');
  assert.deepEqual([...extra.refs], ['EQ-1']);
  assert.equal(extra.detalle.responsivaId, 'RES-5');
  // Una vez cancelado (o ya firmado) no se vuelve a cancelar
  assert.throws(() => F.cancelar(DOC, 'sesion', 'RES-5', 'otra vez'), /ya estaba cancelado/);
  fila['ESTADO FIRMA'] = 'FIRMADO';
  assert.throws(() => F.cancelar(DOC, 'sesion', 'RES-5', 'otra vez'), /ya quedó firmado/);
  assert.equal(movimientos.length, 1);
});

test('Cancelar documento: su api, su nombre en el historial, sin PDF y el botón donde se ve un pendiente', () => {
  assert.match(read('src/api/LineasFirmaRemota.gs'), /function apiLineasFirmaRemotaCancelar\(token, tipoDoc, documentoId, motivo\) \{\s*return LineasFirmaRemota\.cancelar\(docDeTipoPdf_\(tipoDoc\), token, documentoId, motivo\);/);
  assert.match(read('src/services/lineas/LineasRepo.gs'), /FIRMA_CANCELADA: 'Documento cancelado',/);
  const captura = read('src/services/lineas/LineasCaptura.gs');
  assert.match(captura, /=== 'CANCELADO'\) \{\s*throw new Error\(\(esInspeccion \? 'Esta inspección' : 'Esta responsiva'\) \+ ' se canceló; no se le genera PDF\.'\);/);
  assert.match(captura, /if \(doc\.estadoFirma === 'CANCELADO'\) throw new Error\('Este documento se canceló; no se le sube PDF\.'\);/);
  assert.match(read('src/services/TelefoniaService.gs'), /pdfPendiente: d\.origen === 'SISTEMA' && !pdf && d\.estadoFirma !== 'CANCELADO',/);
  const base = read('src/html/js/lineas.html');
  assert.match(base, /llamar\('apiLineasFirmaRemotaCancelar', d\.tipoPdf, d\.id, datos\.motivo\)/);
  assert.match(base, /cancelarFirmaPendiente: cancelarFirmaPendiente,/);
  const docs = read('src/html/js/lineas-telefonicas-documentos.html');
  assert.match(docs, /doc\('ban', 'Cancelar documento', 'pdf', false, \(d\) => operar && d\.estadoFirma === 'PENDIENTE', \(d\) => cancelarDocumento\(d\)\)/);
  assert.match(docs, /CANCELADO: 'Cancelado'/);
  const paginas = read('src/html/js/lineas-telefonicas-paginas.html');
  assert.match(paginas, /operar && x\.estadoFirma === 'PENDIENTE' \? \{ icono: 'ban', texto: 'Cancelar documento', alHacer: \(\) => cancelarDocumento\(x\) \}/);
  assert.match(paginas, /operar && x\.estadoFirma !== 'CANCELADO' && x\.registroId && x\.origen === 'SISTEMA' && !x\.pdfId/);
  assert.match(read('src/html/js/lineas-firmas.html'), /\{ icono: 'ban', titulo: 'Cancelar documento', visible: \(\) => opera,/);
});
