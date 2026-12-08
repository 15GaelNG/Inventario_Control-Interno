/**
 * LineasResguardosCarga.gs
 * Pasar al panel de Resguardos y cancelaciones los equipos que ya estaban en RESGUARDO antes de que el panel existiera
 * (Jorge y Abi, 8-dic): sin su renglón, Pau no los ve y no puede darles «Entregar a líneas». Entran ya EN RESGUARDO
 * (están en el almacén; no se vuelven a recibir) y el ÁREA que les quedó de su última persona se deja en blanco. La
 * lógica vive en LineasResguardos.cargarGuardados.
 *
 *   lineasResguardosCargaRevisar()               → solo lee: qué equipos entrarían y a cuáles se les borra el área
 *   lineasResguardosCargaAplicar('SI, EN PROD')  → lo aplica (en un DEV no pide la confirmación)
 *
 * Desde el botón Ejecutar (sin argumentos), la confirmación sale de la propiedad del script
 * LINEAS_RESGUARDOS_CONFIRMACION = SI, EN PROD, y se borra al aplicar. Se puede correr otra vez: lo que ya está en el
 * panel se salta.
 */

function lineasResguardosCargaRevisar() {
  soloEditor_();
  return lineasResguardosCarga_(false);
}

function lineasResguardosCargaAplicar(confirmacion) {
  soloEditor_();
  const props = PropertiesService.getScriptProperties();
  const conf = typeof confirmacion === 'string' ? confirmacion : props.getProperty('LINEAS_RESGUARDOS_CONFIRMACION');
  if (String(Config.ENTORNO || '').toUpperCase() === 'PROD' && conf !== 'SI, EN PROD') {
    throw new Error("En producción pide la confirmación: lineasResguardosCargaAplicar('SI, EN PROD'), o la propiedad del script " +
      'LINEAS_RESGUARDOS_CONFIRMACION = SI, EN PROD. Primero lineasResguardosCargaRevisar.');
  }
  props.deleteProperty('LINEAS_RESGUARDOS_CONFIRMACION');
  return lineasResguardosCarga_(true);
}

function lineasResguardosCarga_(aplicar) {
  const correo = Session.getActiveUser().getEmail();
  // Desde el editor no hay sesión: quien lo corre (y se anota en QUIEN). Con acceso al editor de prod ya es admin.
  const usuario = { correo: correo, nombre: correo + ' (editor, carga de resguardos)', esAdmin: true };
  const r = LineasResguardos.cargarGuardados(aplicar, usuario);
  const otros = Object.keys(r.otros).map((k) => r.otros[k] + ' ' + k).join(', ');
  const resumen = (aplicar ? 'APLICADO' : 'REVISIÓN (no se cambió nada)') + ' · ' + r.agregados + (aplicar ? ' equipos al panel' : ' equipos entrarían al panel') +
    ' · ' + r.areas + (aplicar ? ' áreas en blanco' : ' áreas quedarían en blanco') +
    (r.entregados ? ' · ' + r.entregados + ' ya entregados a Líneas (no vuelven a entrar)' : '') +
    (otros ? ' · sin renglón y con otro estatus (no se tocan): ' + otros : '');
  Logger.log(resumen + '\n' + r.lineas.join('\n'));
  return resumen;
}
