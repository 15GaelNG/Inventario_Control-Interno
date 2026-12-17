/**
 * LineasCancelacionSueltas.gs
 * La línea suelta que ya está EN PROCESO DE CANCELACION y conserva a su último responsable (Líneas, 17-dic). Hasta ese
 * día, «Mandar a cancelación» de una suelta con persona le dejaba su asignación con persona: la cancelación «sigue a su
 * equipo» y la suelta no tiene equipo. Desde el 17-dic queda en resguardo, sin persona y en
 * LineasResguardos.UBICACION_CANCELACION (LineasEscritura.guardar y mandarCancelacion); esto corrige las de antes:
 *
 *   - su asignación con persona se cierra y abre una de resguardo con la ubicación de la cancelación (DEPARTAMENTO
 *     DISPONIBLE, SEDE QUERETARO, OFICINA GALINDAS): el responsable, su número de empleado, puesto, área, jefe y director
 *     quedan en blanco. Los datos de la línea (número, SIM, compañía, plan, adendum) no se tocan;
 *   - su historial recibe una EDICION (ORIGEN CORRECCION) con lo que cambió;
 *   - su renglón en Cancelaciones toma la misma ubicación (su fase no cambia).
 * Todo pasa por LineasRepo / LineasDatos: la bitácora (LOGS) lo anota.
 *
 *   lineasCancelacionSueltasRevisar()               → solo lee: cuáles son y qué tienen
 *   lineasCancelacionSueltasAplicar('SI, EN PROD')  → lo aplica (en un DEV no pide la confirmación)
 */

function lineasCancelacionSueltasRevisar() {
  soloEditor_();
  return lineasCancelacionSueltas_(false);
}

function lineasCancelacionSueltasAplicar(confirmacion) {
  soloEditor_();
  if (String(Config.ENTORNO || '').toUpperCase() === 'PROD' && confirmacion !== 'SI, EN PROD') {
    throw new Error("En producción pide la confirmación: lineasCancelacionSueltasAplicar('SI, EN PROD'). Primero lineasCancelacionSueltasRevisar.");
  }
  return lineasCancelacionSueltas_(true);
}

/** Las sueltas EN PROCESO DE CANCELACION con persona: renglones de LINEAS TELEFONICAS (LineasLectura). */
function lineasCancelacionSueltasLista_() {
  const txt = (v) => (v === null || v === undefined ? '' : String(v).trim());
  return LineasDatos.leerTabla(LineasRepo.TAB.LINEAS).filter((f) => !txt(f['ID EQUIPO']) && txt(f['ID LINEA']) &&
    txt(LineasUtil.col(f, 'ESTATUS LINEA')).toUpperCase() === 'EN PROCESO DE CANCELACION' &&
    (txt(f['TIPO ASIGNACION']).toUpperCase() === 'PERSONA' || txt(LineasUtil.col(f, 'RESPONSABLE')) !== ''));
}

function lineasCancelacionSueltas_(aplicar) {
  const txt = (v) => (v === null || v === undefined ? '' : String(v).trim());
  const correo = Session.getActiveUser().getEmail();
  // Desde el editor no hay sesión: quien lo corre (y se anota en QUIEN). Con acceso al editor de prod ya es admin.
  const usuario = { correo: correo, nombre: correo + ' (editor, línea suelta en cancelación sin responsable)', esAdmin: true };
  const ubicacion = LineasResguardos.UBICACION_CANCELACION;
  const lineas = [];
  const tocados = [];
  LineasDatos.conCandado(() => {
    lineasCancelacionSueltasLista_().forEach((f) => {
      const numero = txt(LineasUtil.col(f, 'NUMERO TELEFONO'));
      lineas.push(numero + ' · ' + (txt(LineasUtil.col(f, 'RESPONSABLE')) || '(sin nombre)') + ' · ' +
        [LineasUtil.col(f, 'DEPARTAMENTO'), LineasUtil.col(f, 'SEDE'), LineasUtil.col(f, 'OFICINA / DESARROLLO')].map(txt).join(' / '));
      if (!aplicar) return;
      const ahora = new Date();
      const guardado = LineasRepo.guardarCambiosRegistro(f, Object.assign({}, ubicacion), usuario, ahora);
      LineasRepo.registrarMovimiento('EDICION', {
        motivo: 'Línea suelta en cancelación: se quitan los datos de su último responsable y queda ' +
          [ubicacion['DEPARTAMENTO'], ubicacion['SEDE'], ubicacion['OFICINA / DESARROLLO']].join(' · ') + ' (Líneas, 17-dic).', ticket: '',
      }, usuario, ahora, {
        refs: [txt(f['ID'])].concat(guardado.refs || []), numero: numero, origen: 'CORRECCION',
        detalle: { idsCambios: guardado.idsCambios, idsReasignacion: [], cambios: guardado.campos },
      });
      const r = LineasResguardos.cancelacionDe(f);
      if (r && r._fila) {
        LineasDatos.actualizarFila(LineasResguardos.TAB, r._fila, {
          'DEPARTAMENTO': ubicacion['DEPARTAMENTO'], 'SEDE': ubicacion['SEDE'], 'OFICINA': ubicacion['OFICINA / DESARROLLO'], 'ACTUALIZADO_EN': ahora,
        });
      }
      tocados.push(txt(f['ID']));
    });
  });
  if (tocados.length) {
    if (typeof LineasLectura !== 'undefined') LineasLectura.olvidar();
    LineasRepo.refrescarIndice(tocados);
  }
  const resumen = (aplicar ? 'APLICADO' : 'REVISIÓN (no se cambió nada)') + ' · ' + lineas.length + ' línea(s) suelta(s) en cancelación con responsable' +
    (lineas.length ? ':\n' + lineas.join('\n') : '');
  Logger.log(resumen);
  return resumen;
}
