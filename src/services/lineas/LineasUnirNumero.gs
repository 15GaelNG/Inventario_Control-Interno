/**
 * LineasUnirNumero.gs
 * Juntar en una sola línea un número anterior que quedó suelto como CANCELADA (8-dic). El cuadre con REPORTE LÍNEAS
 * (29-oct) dio de alta como CANCELADA el número viejo de una línea a la que el proveedor solo le cambió el número: en el
 * AppSheet se editó el número en el mismo registro sin anotarlo como cambio de número, y el cuadre lo tomó como una línea
 * que dejó de cobrarse. La evidencia está en FACTURAS: el viejo deja de cobrarse el periodo en que empieza el nuevo, en
 * la misma cuenta y con el mismo plan (en Telcel, la parcialidad del equipo sigue: 26 de 28 → 27 de 28).
 *
 * Qué hace, con el número anterior (el CANCELADA) y el actual:
 *   1. Sus facturas pasan a la línea actual (ID LINEA), así su historial de cobros queda junto.
 *   2. La línea actual recibe su movimiento CAMBIO_NUMERO (anterior → actual) con la fecha del primer cobro del actual:
 *      el número viejo sale abajo del número («Antes …») y en el historial, como el «Cambio de número» de Editar línea.
 *   3. El registro suelto del número anterior se borra de LINEAS (su alta del cuadre se queda en MOVIMIENTOS).
 * Todo pasa por LineasDatos: la bitácora (LOGS) lo anota.
 *
 * Solo se junta lo que el cuadre dio de alta: el anterior debe estar CANCELADA, con su alta de ORIGEN CUADRE y sin
 * asignaciones, adendums ni renglones en Resguardos y cancelaciones (si los tiene, se revisa a mano).
 *
 * Cuando el cambio YA está en el historial de la línea actual (18-dic: un movimiento suyo con NUMERO TELEFONO anterior →
 * actual), esa es la evidencia: se acepta también el anterior en USO (el cuadre dejó así los que se cobraron hasta
 * septiembre) y no hace falta que el actual ya tenga cobros. El cambio no se repite: si quedó como «Edición» se agrega su
 * CAMBIO_NUMERO con la misma fecha (sin él no sale «Antes …»); si ya era CAMBIO_NUMERO, solo se agrega el comentario
 * (una NOTA), si lo hay. El comentario es opcional: LINEAS_UNIR_COMENTARIO o el último argumento.
 *
 *   lineasUnirNumeroRevisar()               → solo lee: qué haría y la evidencia de los cobros
 *   lineasUnirNumeroAplicar('SI, EN PROD')  → lo aplica (en un DEV no pide la confirmación)
 *
 * Los números NO van en el código (el repo es público): se leen de las propiedades del script LINEAS_UNIR_ANTERIOR y
 * LINEAS_UNIR_ACTUAL (o se pasan como argumentos). Desde el botón Ejecutar, la confirmación sale de
 * LINEAS_UNIR_CONFIRMACION = SI, EN PROD, y se borra al aplicar.
 */

function lineasUnirNumeroRevisar(anterior, actual, comentario) {
  soloEditor_();
  return lineasUnirNumero_(anterior, actual, false, comentario);
}

function lineasUnirNumeroAplicar(confirmacion, anterior, actual, comentario) {
  soloEditor_();
  const props = PropertiesService.getScriptProperties();
  const conf = typeof confirmacion === 'string' ? confirmacion : props.getProperty('LINEAS_UNIR_CONFIRMACION');
  if (String(Config.ENTORNO || '').toUpperCase() === 'PROD' && conf !== 'SI, EN PROD') {
    throw new Error("En producción pide la confirmación: lineasUnirNumeroAplicar('SI, EN PROD'), o la propiedad del script " +
      'LINEAS_UNIR_CONFIRMACION = SI, EN PROD. Primero lineasUnirNumeroRevisar.');
  }
  props.deleteProperty('LINEAS_UNIR_CONFIRMACION');
  return lineasUnirNumero_(anterior, actual, true, comentario);
}

/** Lo que se va a juntar, revisado: { viejo, nuevo, facturas: [{ fila, periodo }], fecha, evidencia: [] } o truena. */
function lineasUnirNumeroPlan_(numAnterior, numActual) {
  const dig = (v) => String(v === null || v === undefined ? '' : v).replace(/\D/g, '').slice(-10);
  const txt = (v) => (v === null || v === undefined ? '' : String(v).trim());
  const viejoNum = dig(numAnterior);
  const nuevoNum = dig(numActual);
  if (viejoNum.length !== 10 || nuevoNum.length !== 10 || viejoNum === nuevoNum) {
    throw new Error('Faltan los dos números (10 dígitos, distintos): propiedades LINEAS_UNIR_ANTERIOR y LINEAS_UNIR_ACTUAL.');
  }
  const lineas = LineasDatos.leerTabla('LINEAS');
  const conNum = (n) => lineas.filter((l) => dig(l['NUMERO TELEFONO']) === n);
  const viejos = conNum(viejoNum);
  const nuevos = conNum(nuevoNum).filter((l) => txt(l['ESTATUS LINEA']).toUpperCase() !== 'CANCELADA');
  if (viejos.length !== 1) throw new Error(viejoNum + ': ' + (viejos.length ? viejos.length + ' líneas con ese número; revisar a mano' : 'no hay línea con ese número (¿ya se juntó?)'));
  if (nuevos.length !== 1) throw new Error(nuevoNum + ': ' + (nuevos.length ? nuevos.length + ' líneas con ese número; revisar a mano' : 'no hay línea con ese número'));
  const viejo = viejos[0];
  const nuevo = nuevos[0];
  const idViejo = txt(viejo['ID']);
  const registrado = lineasUnirNumeroRegistrado_(txt(nuevo['ID']), viejoNum, nuevoNum);
  const estatus = txt(viejo['ESTATUS LINEA']).toUpperCase();
  if (estatus !== 'CANCELADA' && !(registrado && estatus === 'USO')) throw new Error(viejoNum + ' está ' + txt(viejo['ESTATUS LINEA']) + ', no CANCELADA: no se junta.');

  // Solo lo que dio de alta el cuadre, sin nada más colgado (lo demás se revisa a mano)
  const movs = LineasDatos.buscarFilas(LineasRepo.TAB.MOV, 'ID LINEA', idViejo, true);
  const suyos = movs.length ? LineasDatos.leerFilas([{ tabla: LineasRepo.TAB.MOV, filas: movs }])[0] : [];
  if (!suyos.some((m) => txt(m['ACCION']) === 'ALTA' && txt(m['ORIGEN']) === 'CUADRE')) {
    throw new Error(viejoNum + ' no tiene su alta del cuadre (ORIGEN CUADRE): no se junta.');
  }
  const otros = suyos.filter((m) => !(txt(m['ACCION']) === 'ALTA' && txt(m['ORIGEN']) === 'CUADRE'));
  if (otros.length) throw new Error(viejoNum + ' tiene otros movimientos (' + otros.map((m) => txt(m['ACCION'])).join(', ') + '): revisar a mano.');
  [['ASIGNACIONES', 'ID LINEA'], ['ADENDUMS', 'ID LINEA'], [LineasResguardos.TAB, 'ID_LINEA'], [LineasResguardos.TAB, 'ID_LINEA_AL_MANDAR']].forEach((x) => {
    if (LineasDatos.existeTabla(x[0]) && LineasDatos.buscarFilas(x[0], x[1], idViejo).length) {
      throw new Error(viejoNum + ' aparece en ' + x[0] + ' (' + x[1] + '): revisar a mano.');
    }
  });

  // Los cobros de los dos números, para la evidencia y la fecha del cambio
  const inicio = (p) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(txt(p)); return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null; };
  const cobros = (id) => {
    const filas = LineasDatos.buscarFilas('FACTURAS', 'ID LINEA', id);
    return (filas.length ? LineasDatos.leerFilas([{ tabla: 'FACTURAS', filas: filas }])[0] : []).map((f, i) => Object.assign({ _fila: filas[i] }, f))
      .filter((f) => inicio(f['PERIODO'])).sort((a, b) => inicio(a['PERIODO']) - inicio(b['PERIODO']));
  };
  const fv = cobros(idViejo);
  // Por el número que trae cada factura (la carga del proveedor pudo ligar algunas del número viejo a la línea actual)
  const todas = fv.concat(cobros(txt(nuevo['ID']))).sort((x, y) => inicio(x['PERIODO']) - inicio(y['PERIODO']));
  const delViejo = todas.filter((f) => dig(f['NUMERO EN FACTURA']) === viejoNum);
  if (!fv.length || !delViejo.length) throw new Error(viejoNum + ' no tiene facturas: no hay evidencia para juntarlo.');
  const ultimo = delViejo[delViejo.length - 1];
  if (registrado) {
    const ajenas = fv.filter((f) => dig(f['NUMERO EN FACTURA']) !== viejoNum);
    if (ajenas.length) throw new Error(viejoNum + ' tiene facturas de otro número: revisar a mano.');
    const yaCobrados = {};
    todas.filter((f) => fv.indexOf(f) < 0).forEach((f) => { yaCobrados[txt(f['PERIODO'])] = true; });
    const repetidos = fv.map((f) => txt(f['PERIODO'])).filter((x) => yaCobrados[x]);
    if (repetidos.length) throw new Error(nuevoNum + ' ya tiene cobro de ' + repetidos.join(', ') + ': revisar a mano.');
    return { viejoNum, nuevoNum, viejo, nuevo, estatus, facturas: fv, fecha: registrado.fecha, registrado, seguido: true, evidencia: [
      'Cambio ya registrado en la línea actual: ' + registrado.accion + ' del ' +
        Utilities.formatDate(registrado.fecha, LineasDatos.ZONA_APP, 'dd/MM/yyyy') + (registrado.ticket ? ' · ticket ' + registrado.ticket : ''),
      'Facturas que pasan: ' + fv.map((f) => txt(f['PERIODO'])).join(', '),
    ] };
  }
  const primero = todas.filter((f) => dig(f['NUMERO EN FACTURA']) === nuevoNum && inicio(f['PERIODO']) > inicio(ultimo['PERIODO']))[0];
  if (!primero) throw new Error(nuevoNum + ' no tiene cobros después del último de ' + viejoNum + ': no hay evidencia para juntarlos.');
  const parc = (f) => (/Cargo de equipo (\d+ de \d+)/.exec(txt(f['CONCEPTOS'])) || [])[1] || '';
  const dias = Math.round((inicio(primero['PERIODO']) - inicio(ultimo['PERIODO'])) / 86400000);
  const evidencia = [
    'Último cobro de ' + viejoNum + ': ' + txt(ultimo['PERIODO']) + ' · ' + txt(ultimo['PLAN']) + ' · $' + txt(ultimo['TOTAL CON IVA']) +
      (parc(ultimo) ? ' · equipo ' + parc(ultimo) : '') + ' · cuenta padre ' + txt(ultimo['CUENTA PADRE']),
    'Primer cobro de ' + nuevoNum + ': ' + txt(primero['PERIODO']) + ' · ' + txt(primero['PLAN']) + ' · $' + txt(primero['TOTAL CON IVA']) +
      (parc(primero) ? ' · equipo ' + parc(primero) : '') + ' · cuenta padre ' + txt(primero['CUENTA PADRE']),
    'Seguido: ' + (dias >= 25 && dias <= 35 ? 'sí' : 'NO') + ' (' + dias + ' días entre periodos) · misma cuenta padre: ' +
      (txt(ultimo['CUENTA PADRE']) === txt(primero['CUENTA PADRE']) ? 'sí' : 'NO') + ' · mismo plan: ' + (txt(ultimo['PLAN']) === txt(primero['PLAN']) ? 'sí' : 'NO'),
  ];
  return { viejoNum, nuevoNum, viejo, nuevo, estatus, facturas: fv, registrado: null, fecha: inicio(primero['PERIODO']), evidencia, seguido: dias >= 25 && dias <= 35 };
}

/**
 * El cambio anterior → actual que ya está en el historial de la línea actual: { accion, fecha, ticket } o null. Si está como
 * CAMBIO_NUMERO gana ese (ya no se agrega otro); si no, la edición que cambió el número.
 */
function lineasUnirNumeroRegistrado_(idNuevo, viejoNum, nuevoNum) {
  const dig = (v) => String(v === null || v === undefined ? '' : v).replace(/\D/g, '').slice(-10);
  const filas = LineasDatos.buscarFilas(LineasRepo.TAB.MOV, 'ID LINEA', idNuevo, true);
  if (!filas.length) return null;
  const suyos = LineasDatos.leerFilas([{ tabla: LineasRepo.TAB.MOV, filas: filas }])[0].filter((m) => {
    let cambios = [];
    try { cambios = JSON.parse(m['CAMBIOS'] || '[]'); } catch (e) { cambios = []; }
    return LineasUtil.fecha(m['FECHA']) && cambios.some((c) => c.campo === 'NUMERO TELEFONO' && dig(c.antes) === viejoNum && dig(c.despues) === nuevoNum);
  });
  const m = suyos.filter((x) => String(x['ACCION']).trim() === LineasRepo.ACCION_CAMBIO_NUMERO)[0] || suyos[0];
  return m ? { accion: String(m['ACCION']).trim(), fecha: LineasUtil.fecha(m['FECHA']), ticket: String(m['TICKET'] || '').trim() } : null;
}

function lineasUnirNumero_(anterior, actual, aplicar, comentario) {
  const props = PropertiesService.getScriptProperties();
  const a = typeof anterior === 'string' && anterior ? anterior : props.getProperty('LINEAS_UNIR_ANTERIOR');
  const b = typeof actual === 'string' && actual ? actual : props.getProperty('LINEAS_UNIR_ACTUAL');
  const nota = String((typeof comentario === 'string' && comentario) || props.getProperty('LINEAS_UNIR_COMENTARIO') || '').trim();
  const correo = Session.getActiveUser().getEmail();
  // Desde el editor no hay sesión: quien lo corre (y se anota en QUIEN). Con acceso al editor de prod ya es admin.
  const usuario = { correo: correo, nombre: correo + ' (editor, unir número anterior)', esAdmin: true };
  let p = null;
  let refs = [];
  LineasDatos.conCandado(() => {
    p = lineasUnirNumeroPlan_(a, b);
    if (!aplicar) return;
    if (!p.seguido) throw new Error('Los cobros no son seguidos: no se junta sin revisarlo a mano.');
    const idNuevo = String(p.nuevo['ID']);
    // El historial reconoce el ID del REGISTRO: en una línea que está en un equipo es el del equipo, no el de la línea (con
    // el de la línea el movimiento se guardaba sin dueño y no salía en la ficha, 18-dic)
    const registro = LineasLectura.filas().filter((f) => String(f['ID LINEA'] || '') === idNuevo)[0];
    if (!registro) throw new Error(p.nuevoNum + ': no se encontró su registro para el historial; no se cambió nada.');
    refs = [String(registro['ID'])];
    LineasDatos.actualizarFilas('FACTURAS', p.facturas.map((f) => ({ fila: f._fila, cambios: { 'ID LINEA': idNuevo } })));
    const motivo = p.registrado ? nota || 'Cambio de número que estaba en el historial como edición.'
      : (nota ? nota + '\n' : '') + 'Cambio de número del proveedor que no se registró en su momento (el cuadre del 29-oct dio de alta ' +
        p.viejoNum + ' como CANCELADA). ' + p.evidencia.join(' · ');
    if (p.registrado && p.registrado.accion === LineasRepo.ACCION_CAMBIO_NUMERO) {
      // El cambio ya está en el historial: solo el comentario
      if (nota) LineasRepo.registrarMovimiento('NOTA', { motivo: nota, ticket: '' }, usuario, new Date(), { refs: refs, origen: 'CORRECCION' });
    } else LineasRepo.registrarMovimiento(LineasRepo.ACCION_CAMBIO_NUMERO, {
      motivo: motivo, ticket: p.registrado ? p.registrado.ticket : '',
    }, usuario, p.fecha, {
      refs: refs, numero: p.nuevoNum, antes: { numero: p.viejoNum }, despues: { numero: p.nuevoNum }, origen: 'CORRECCION',
      detalle: { cambios: [{ campo: 'NUMERO TELEFONO', antes: p.viejoNum, despues: p.nuevoNum }] },
    });
    LineasDatos.eliminarFilas('LINEAS', [p.viejo._fila]);
  });
  if (aplicar) {
    LineasLectura.olvidar();
    LineasRepo.refrescarIndice([String(p.viejo['ID'])].concat(refs));
  }
  const resumen = (aplicar ? 'APLICADO' : 'REVISIÓN (no se cambió nada)') + ' · ' + p.viejoNum + ' → ' + p.nuevoNum + ' · ' +
    p.facturas.length + (aplicar ? ' facturas pasaron' : ' facturas pasarían') + ' a la línea actual · cambio de número con fecha ' +
    Utilities.formatDate(p.fecha, LineasDatos.ZONA_APP, 'dd/MM/yyyy') + ' · ' + (aplicar ? 'se borró' : 'se borraría') + ' el registro suelto ' + p.estatus +
    (p.registrado ? ' · el cambio ya estaba en el historial (' + p.registrado.accion + ')' : '') + (nota ? ' · comentario: ' + nota : '') +
    (!p.seguido ? ' · OJO: los cobros no son seguidos; Aplicar no lo hace' : '');
  Logger.log(resumen + '\n' + p.evidencia.join('\n'));
  return resumen;
}
