/**
 * LineasAcciones.gs
 * Las acciones que guardan junto con su documento: la Responsiva (pendiente 2.49, usuario 16-oct: una sola acción en
 * lugar de Reasignar, también para la línea sin equipo) y Vincular / Cambiar línea / Cambiar de equipo / Desvincular
 * (etapa 3, 8-oct), con responsiva si el equipo queda en uso.
 *
 * "¿Qué pasó?" y la regla de acciones por estatus se quitaron (usuario, 4-oct): las acciones del menú ya no dependen
 * del estatus y el servidor no las rechaza por él; el estatus se cambia en Editar (desde el 4-oct, sin «Cambiar estatus»).
 * Se fueron con ella el cambio de equipo, el cambio de línea, el cierre y Entregar (quedan en git, commit 60cf5d4).
 */
const LineasAcciones = (function () {
  const txt = (v) => (v === null || v === undefined ? '' : String(v).trim());
  const may = (v) => txt(v).toUpperCase();

  // ---------------- Responsiva (antes Reasignar) ----------------

  /** Datos de la persona en la responsiva → columnas del inventario (con el jefe directo desde el 19-oct, pendiente 2.54). */
  const PERSONA_DE_RESPONSIVA = [
    ['NO EMPLEADO', 'No EMPLEADO'], ['RESPONSABLE', 'RESPONSABLE'], ['PUESTO', 'PUESTO'], ['DEPARTAMENTO', 'DEPARTAMENTO'], ['AREA', 'AREA'],
    ['SEDE', 'SEDE'], ['OFICINA / DESARROLLO', 'OFICINA / DESARROLLO'], ['JEFE DIRECTO', 'JEFE DIRECTO'], ['DIRECTOR', 'DIRECTOR'], ['CUENTA GOOGLE', 'CORREO'],
  ].concat(['SEGUNDO', 'TERCER', 'CUARTO', 'QUINTO'].reduce((a, n) => a.concat([['NO EMPLEADO ' + n + ' RESPONSABLE', 'NO EMPLEADO ' + n + ' RESPONSABLE'],
    ['NOMBRE ' + n + ' RESPONSABLE', 'NOMBRE ' + n + ' RESPONSABLE']]), []));

  /**
   * Lo que ya no se entrega (usuario, 16-oct) ni se inspecciona (21-oct; pendiente 2.55): la pantalla no muestra los
   * botones. El equipo vuelve a USO con «Corregir», que abre la Responsiva (desdeCorregir).
   */
  const ESTATUS_SIN_RESPONSIVA = {
    equipo: ['VENDIDO', 'DONADO', 'DESECHADO', 'EXTRAVIO-ROBO', 'EXTRAVIADO', 'ROBADO', 'ROBO'],
    linea: ['CANCELADA', 'EN PROCESO DE CANCELACION'],
  };
  const sinAcentos_ = (v) => may(v).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ');

  /** «NUCO 0012» o «La línea 4421234567». */
  function nombreRegistro_(f, esEquipo) {
    return esEquipo ? 'NUCO ' + (LineasUtil.nucoVisible(LineasUtil.col(f, 'NUCO')) || '') : 'La línea ' + (txt(LineasUtil.col(f, 'NUMERO TELEFONO')) || txt(LineasUtil.col(f, 'NUMERO SIM')));
  }

  /**
   * El estatus del registro (el del equipo, o el de la línea sin equipo), o error si ya no se entrega. desdeCorregir: la
   * Responsiva que abre «Corregir equipo» al pasarlo a USO sí acepta el estatus final (usuario, 21-oct; pendiente 2.55).
   */
  function exigirEstatusParaResponsiva(f, esEquipo, desdeCorregir) {
    const estatus = may(LineasUtil.col(f, esEquipo ? 'ESTATUS EQUIPO' : 'ESTATUS LINEA'));
    if (!(esEquipo && desdeCorregir) && ESTATUS_SIN_RESPONSIVA[esEquipo ? 'equipo' : 'linea'].indexOf(estatus) >= 0) {
      throw new Error(nombreRegistro_(f, esEquipo) + ' está ' + estatus + '.');
    }
    // En el panel de Pau tampoco (pendiente 3.15): sale con Quitar del panel o, ya recibido, con Entregar a líneas
    if (esEquipo && LineasResguardos.enPanel(f)) throw new Error(nombreRegistro_(f, true) + ' está en Resguardos y cancelaciones.');
    return estatus;
  }

  /**
   * ¿Firma la misma persona que lo tiene hoy? Solo en USO y con el mismo nombre (sin acentos). Si no, es reasignación:
   * otra persona, o el registro estaba en resguardo o DISPONIBLE (usuario, 16-oct). La pantalla pregunta lo mismo
   * (mismaPersonaResponsiva en lineas.html) para saber si pide la inspección.
   */
  function esRenovacion(estatus, responsableActual, responsableNuevo) {
    const antes = sinAcentos_(responsableActual);
    return may(estatus) === 'USO' && !!antes && antes === sinAcentos_(responsableNuevo);
  }

  /**
   * Responsiva (pendiente 2.49, usuario 16-oct: «una reasignación es lo mismo que una responsiva»), del equipo o de la
   * línea sin equipo. Equipo y línea van fijos; la persona se elige en la responsiva y su COMENTARIO es el de la acción.
   *   - Firma la misma persona que lo tiene: renovación. Solo se genera el documento y lo de la responsiva pasa a la ficha
   *     en la misma asignación (LineasCaptura.guardarResponsivaEnCandado_). Sin inspección.
   *   - Otra persona, o el registro estaba en resguardo o DISPONIBLE: reasignación. Se cierra la asignación vigente y se
   *     abre otra con la persona de la responsiva; queda en USO (D5.1) y, en un equipo, su línea DISPONIBLE pasa a USO con
   *     él (L1). En un equipo la inspección es obligatoria (usuario, 5-oct y 16-oct): se captura antes, dentro de la acción,
   *     y llega como `inspeccionId` (del mismo equipo y de hoy, LineasCaptura.exigirInspeccion). La línea sin equipo no
   *     lleva inspección.
   * Primero se revisa la responsiva; si está completa, se reasigna y la responsiva queda guardada, todo junto.
   */
  function responsiva(datos, usuario, puedeVerSecretos) {
    const d = datos || {};
    const ref = txt(d.equipoId) ? { equipoId: txt(d.equipoId) } : { lineaId: txt(d.lineaId) };
    if (!ref.equipoId && !ref.lineaId) throw new Error('Elige el equipo o la línea.');
    const inspeccionId = txt(d.inspeccionId);
    const r = LineasCaptura.guardarResponsiva(d, usuario, puedeVerSecretos, {
      ref: ref, modo: 'RESPONSIVA',
      aplicar: (ahora, valores) => aplicarResponsiva_(ref, valores, inspeccionId, usuario, ahora, !!d.desdeCorregir),
    });
    // Firma a distancia (LineasFirmaRemota.gs): si algo quedó pendiente, se avisa tal cual -- sin esto, el cliente
    // nunca se entera de las ligas y pide el PDF de una vez (usuario, 6-nov)
    if (r.pendiente) return { id: r.id, registroId: r.registroId, pendiente: true, ligas: r.ligas || {}, filas: r.filas };
    return { id: r.id, registroId: r.registroId, pdfPendiente: true, filas: r.filas, reasignado: !!(r.hecho && r.hecho.reasignado) };
  }

  /** Dentro del candado de la responsiva: si es reasignación, cambia a la persona y el estatus (ver responsiva). */
  function aplicarResponsiva_(ref, valores, inspeccionId, usuario, ahora, desdeCorregir) {
    const esEquipo = !!ref.equipoId;
    const id = ref.equipoId || ref.lineaId;
    const f = LineasRepo.leerRegistroObligatorio(id, esEquipo ? 'el equipo' : 'la línea');
    const estatus = exigirEstatusParaResponsiva(f, esEquipo, desdeCorregir);
    const comentario = txt(valores['COMENTARIO']);
    if (comentario.length <= 3) throw new Error('Escribe el comentario (queda en el historial).');
    const antes = txt(LineasUtil.col(f, 'RESPONSABLE'));
    if (esRenovacion(estatus, antes, valores['RESPONSABLE'])) return { id: id, reasignado: false };
    if (esEquipo) LineasCaptura.exigirInspeccion(inspeccionId, LineasDatos.idsDeFila(f), nombreRegistro_(f, true));
    const cambios = {};
    // El jefe directo también es de la responsiva (usuario, 19-oct; pendiente 2.54): del 6 al 19-oct salía de la
    // inspección o de Capital Humano, porque la responsiva no lo pedía
    PERSONA_DE_RESPONSIVA.forEach(([destino, origen]) => { cambios[destino] = txt(valores[origen]); });
    if (esEquipo) {
      cambios['ESTATUS EQUIPO'] = 'USO';
      if (may(LineasUtil.col(f, 'ESTATUS LINEA')) === 'DISPONIBLE') cambios['ESTATUS LINEA'] = 'USO';
    } else {
      cambios['ESTATUS LINEA'] = 'USO';
    }
    const g = LineasRepo.guardarCambiosRegistro(f, cambios, usuario, ahora, { tolerante: true });
    LineasRepo.registrarMovimiento('REASIGNACION', { motivo: comentario, ticket: txt(valores['TICKET']) }, usuario, ahora, {
      refs: [id].concat(g.refs || []), nuco: esEquipo ? LineasUtil.col(f, 'NUCO') : null, numero: LineasUtil.col(f, 'NUMERO TELEFONO'),
      antes: { estatus: estatus, responsable: { nombre: antes } },
      despues: { estatus: 'USO', responsable: { nombre: txt(valores['RESPONSABLE']) } },
      detalle: { accion: 'RESPONSIVA', inspeccionId: esEquipo ? inspeccionId : undefined, idsCambios: g.idsCambios,
        idsReasignacion: g.idReasignacion ? [g.idReasignacion] : [], cambios: g.campos },
    });
    return { id: id, reasignado: true };
  }

  // ---------------- Vincular, cambiar y desvincular línea y equipo (etapa 3, usuario 8-oct; pendiente 2.24) ----------------

  /** Equipos a los que se les pone o se les cambia la línea (como «¿Se vincula a un equipo?» del alta). */
  const ESTATUS_VINCULABLE = ['USO', 'RESGUARDO'];

  /**
   * Una acción para las cuatro (usuario, 8-oct). datos = { equipoId, lineaId, anterior, comentario, ticket, responsiva }:
   *   - Vincular línea: el equipo no tiene línea y lineaId es una línea suelta DISPONIBLE (solo esas, usuario 8-oct).
   *   - Cambiar línea: el equipo tiene línea; la suya queda suelta DISPONIBLE o va a la bandeja de cancelaciones
   *     (anterior = 'CANCELACION') y la nueva se le pone.
   *   - Cambiar de equipo: lineaId es la línea de otro equipo; se separa de él y se le pone a este.
   *   - Desvincular: sin lineaId; la línea queda suelta DISPONIBLE o va a cancelación.
   * La línea que se pone sigue al equipo (opción A): USO si está en uso, DISPONIBLE si está guardado. La responsiva es
   * obligatoria cuando el equipo queda con su responsable y otra línea (en USO; usuario, 8-oct, como D5.2): se captura
   * antes y se guarda junto con el cambio, como en Reasignar; su COMENTARIO es el de la acción. Sin responsiva, el
   * comentario viene en datos.comentario. datos.sinResponsiva (usuario, 23-dic): la línea ya es de quien tiene el equipo
   * (o el equipo no tiene a nadie) y sigue valiendo la responsiva más reciente; solo se acomoda cómo está guardado
   * (lineaYaEsSuya_). Regresa { id, responsivaId, equipoId, filas }.
   */
  function vincular(datos, usuario, puedeVerSecretos) {
    const d = datos || {};
    const equipoId = txt(d.equipoId);
    if (!equipoId) throw new Error('Elige el equipo.');
    const lineaId = txt(d.lineaId);
    const fE = LineasRepo.leerRegistroObligatorio(equipoId, 'el equipo');
    const conResponsiva = !!lineaId && may(LineasUtil.col(fE, 'ESTATUS EQUIPO')) === 'USO';
    let hecho = null;
    let responsivaId = null;
    let responsivaPendiente = false;
    let responsivaLigas = {};
    let comentario = '';
    let ticket = '';
    const sinResponsiva = conResponsiva && !!d.sinResponsiva;
    if (conResponsiva && !sinResponsiva) {
      if (!d.responsiva) throw new Error('Falta la responsiva: el equipo queda con su responsable y otra línea.');
      const r = LineasCaptura.guardarResponsiva(d.responsiva, usuario, puedeVerSecretos, {
        ref: { equipoId: equipoId }, modo: 'LINEA', lineaFila: LineasRepo.leerRegistroObligatorio(lineaId, 'la línea'),
        aplicar: (ahora, valores) => {
          comentario = txt(valores['COMENTARIO']);
          ticket = txt(valores['TICKET']);
          if (comentario.length <= 3) throw new Error('Escribe el comentario (queda en el historial).');
          hecho = aplicarVinculo_(equipoId, lineaId, d.anterior, comentario, ticket, usuario, ahora, { firma: valores['RESPONSABLE'] });
          return { id: equipoId };
        },
      });
      responsivaId = r.id;
      // Firma a distancia (LineasFirmaRemota.gs): igual que en responsiva() -- sin esto se pierde al pasar por Vincular
      responsivaPendiente = !!r.pendiente;
      responsivaLigas = r.ligas || {};
    } else {
      comentario = txt(d.comentario);
      ticket = txt(d.ticket);
      if (comentario.length <= 3) throw new Error('Escribe el comentario (queda en el historial).');
      LineasDatos.conCandado(() => { hecho = aplicarVinculo_(equipoId, lineaId, d.anterior, comentario, ticket, usuario, new Date(), { sinResponsiva: sinResponsiva }); });
    }
    // La línea que deja el equipo y va a cancelación entra a la bandeja de Pau, como con «Mandar a cancelación»; su motivo
    // sale del adendum (13-oct)
    if (hecho.anteriorACancelar) {
      LineasResguardos.mandarCancelacion([hecho.anteriorACancelar], { comentario: comentario, ticket: ticket }, usuario,
        { motivoDelAdendum: true, nucos: { [hecho.anteriorACancelar]: hecho.nuco } });
    }
    const filas = LineasRepo.refrescarIndice([equipoId].concat(hecho.tocados));
    if (responsivaPendiente) return { id: responsivaId, responsivaId: responsivaId, equipoId: equipoId, pendiente: true, ligas: responsivaLigas, filas: filas };
    return { id: responsivaId || equipoId, responsivaId: responsivaId, equipoId: equipoId, pdfPendiente: !!responsivaId, filas: filas };
  }

  /**
   * ¿Se le pone esta línea suelta al equipo? DISPONIBLE, siempre. En USO, solo si quien firma la responsiva es la misma
   * persona que ya la tiene (usuario, 23-dic: NUCO 1696 y su 5610501521, de Samuel López; antes había que quitarle el
   * responsable en Corregir). La pantalla pregunta lo mismo (LineasVinculos.lineaVinculable).
   */
  function lineaSueltaVinculable_(lineaFila, firma) {
    const estatus = may(LineasUtil.col(lineaFila, 'ESTATUS LINEA'));
    if (estatus === 'DISPONIBLE') return true;
    const suya = sinAcentos_(LineasUtil.col(lineaFila, 'RESPONSABLE'));
    return estatus === 'USO' && !!suya && suya === sinAcentos_(firma);
  }

  /**
   * ¿Se vincula sin responsiva nueva? (usuario, 23-dic: NUCO 0583, 1594 y 1696). Solo una línea suelta en USO cuya persona
   * es la que tiene el equipo, o el equipo no tiene a nadie: lo que la persona tiene no cambia y su responsiva más reciente
   * sigue valiendo. Regresa su responsable o lanza el error.
   */
  function lineaYaEsSuya_(lineaFila, fE) {
    const suya = txt(LineasUtil.col(lineaFila, 'RESPONSABLE'));
    const delEquipo = sinAcentos_(LineasUtil.col(fE, 'RESPONSABLE'));
    if (LineasRepo.TIPOS_CON_EQUIPO[may(LineasUtil.col(lineaFila, 'TIPO'))] || may(LineasUtil.col(lineaFila, 'ESTATUS LINEA')) !== 'USO' || !suya ||
      (delEquipo && delEquipo !== sinAcentos_(suya))) {
      throw new Error('Sin responsiva nueva solo se vincula una línea suelta en USO de la misma persona que tiene el equipo: firma la responsiva.');
    }
    return suya;
  }

  /**
   * El cambio en sí (dentro del candado): separa lo que haga falta, pone la línea y deja un movimiento. opciones.firma:
   * quien firma la responsiva (lineaSueltaVinculable_); opciones.sinResponsiva: lineaYaEsSuya_ (si el equipo no tiene a
   * nadie, la persona de la línea pasa a la asignación de los dos).
   */
  function aplicarVinculo_(equipoId, lineaId, anterior, comentario, ticket, usuario, ahora, opciones) {
    const col = LineasUtil.col;
    const fE = LineasRepo.leerRegistroObligatorio(equipoId, 'el equipo');
    const nuco = LineasUtil.nucoVisible(col(fE, 'NUCO')) || '';
    const nombre = 'NUCO ' + nuco;
    if (!LineasRepo.TIPOS_CON_EQUIPO[may(col(fE, 'TIPO'))]) throw new Error('Elige un equipo (NUCO).');
    if (ESTATUS_VINCULABLE.indexOf(may(col(fE, 'ESTATUS EQUIPO'))) < 0) {
      throw new Error(nombre + ' está en ' + may(col(fE, 'ESTATUS EQUIPO')) + ': la línea se pone o se cambia en un equipo en USO o en RESGUARDO.');
    }
    // En el panel de Pau, por recibir, no se le cambia la línea (usuario, 22-oct): sale con Quitar del panel. Ya recibido sí
    // (usuario, 28-oct: Líneas guarda ahí sus líneas sueltas; LineasResguardos.porRecibirEnPanel)
    if (LineasResguardos.porRecibirEnPanel(fE)) throw new Error(nombre + ' está por recibir en Resguardos y cancelaciones.');
    const tieneLinea = !!(txt(col(fE, 'NUMERO TELEFONO')) || txt(col(fE, 'NUMERO SIM'))) && may(col(fE, 'ESTATUS LINEA')) !== 'CANCELADA';
    if (!lineaId && !tieneLinea) throw new Error(nombre + ' no tiene línea.');
    const campos = [];
    const refs = [equipoId];
    const tocados = [];
    const lineaFila = lineaId ? LineasRepo.leerRegistroObligatorio(lineaId, 'la línea') : null;
    // Una línea en Cancelaciones no pasa a otro equipo ni a DISPONIBLE: avisa su fase (pendiente 3.12). Se revisa antes de
    // escribir nada. La del equipo que ya está ahí solo sale «a cancelación» (sigue en su renglón, sin otro)
    if (lineaFila) LineasResguardos.exigirSinCancelacion(lineaFila);
    const anteriorEnCurso = tieneLinea ? LineasResguardos.cancelacionDe(fE) : null;
    if (anteriorEnCurso && may(anterior) !== 'CANCELACION') LineasResguardos.exigirSinCancelacion(fE);
    let numeroNuevo = '';
    let desde = '';
    // De qué NUCO salió y a cuál llegó cada línea que se mueve: lo enseña el historial de la línea (usuario, 16-dic)
    const nucos = [];
    const sinResponsiva = !!(opciones && opciones.sinResponsiva);
    if (sinResponsiva && !lineaFila) throw new Error('Elige la línea.');
    const firma = sinResponsiva ? lineaYaEsSuya_(lineaFila, fE) : opciones && opciones.firma;
    let lineaQueLlega = lineaFila ? txt(col(lineaFila, 'ID LINEA')) || txt(lineaFila['ID']) : '';
    let nucoDeDonde = '';
    if (lineaFila) {
      if (txt(lineaFila['ID']) === txt(fE['ID'])) throw new Error('La línea ya está en ' + nombre + '.');
      numeroNuevo = txt(col(lineaFila, 'NUMERO TELEFONO'));
      if (!numeroNuevo) throw new Error('La línea no tiene número: se vincula por su número.');
      if (LineasRepo.TIPOS_CON_EQUIPO[may(col(lineaFila, 'TIPO'))]) {
        // Cambiar de equipo: la línea deja su equipo (no si ese equipo está por recibir en el panel de Pau; usuario, 22 y 28-oct)
        nucoDeDonde = LineasUtil.nucoVisible(col(lineaFila, 'NUCO')) || '';
        desde = 'NUCO ' + nucoDeDonde;
        if (LineasResguardos.porRecibirEnPanel(lineaFila)) throw new Error(desde + ' está por recibir en Resguardos y cancelaciones: su línea no se pasa a otro equipo.');
        const s = LineasEscritura.separarLinea(lineaFila, ahora);
        s.campos.forEach((c) => campos.push(c));
        s.refs.forEach((x) => refs.push(x));
        tocados.push(txt(lineaFila['ID']), s.idLinea);
        lineaQueLlega = s.idLinea;
      } else if (!lineaSueltaVinculable_(lineaFila, firma)) {
        const estatusLinea = may(col(lineaFila, 'ESTATUS LINEA'));
        const suya = txt(col(lineaFila, 'RESPONSABLE'));
        throw new Error(estatusLinea === 'USO' && suya
          ? 'La línea ' + numeroNuevo + ' es de ' + suya + ': se vincula si la responsiva la firma esa persona (o quítale el responsable en Corregir).'
          : 'La línea ' + numeroNuevo + ' está en ' + (estatusLinea || 'blanco') + ': solo se vinculan líneas DISPONIBLE o en USO de quien firma la responsiva.');
      }
    }
    let numeroAnterior = '';
    let anteriorACancelar = null;
    if (tieneLinea) {
      numeroAnterior = txt(col(fE, 'NUMERO TELEFONO'));
      const s = LineasEscritura.separarLinea(fE, ahora, anteriorEnCurso ? { estatus: 'EN PROCESO DE CANCELACION' } : null);
      s.campos.forEach((c) => campos.push(c));
      s.refs.forEach((x) => refs.push(x));
      tocados.push(s.idLinea);
      nucos.push(LineasNucoVinculo.cambio(s.idLinea, nuco, ''));
      if (may(anterior) === 'CANCELACION' && !anteriorEnCurso) anteriorACancelar = s.idLinea;
    }
    if (lineaFila) nucos.push(LineasNucoVinculo.cambio(lineaQueLlega, nucoDeDonde, nuco));
    if (lineaFila) {
      // La misma escritura que ponerle línea a un equipo en Editar (LineasEscritura.lineaParaEquipo_): la encuentra por
      // su número, cierra su asignación de suelta y queda en la del equipo, con el estatus que le toca
      const f2 = LineasRepo.leerRegistroObligatorio(equipoId, 'el equipo');
      const cambiosEquipo = { 'NUMERO TELEFONO': numeroNuevo, 'NUMERO SIM': txt(col(lineaFila, 'NUMERO SIM')) };
      // Sin responsiva y el equipo sin nadie: la persona (y su ubicación) son las de la línea, que ya era suya
      if (sinResponsiva && !txt(col(f2, 'RESPONSABLE'))) {
        ['ID PERSONA'].concat(PERSONA_DE_RESPONSIVA.map(([destino]) => destino)).forEach((c) => {
          const v = txt(col(lineaFila, c));
          if (v) cambiosEquipo[c] = v;
        });
      }
      const g = LineasRepo.guardarCambiosRegistro(f2, cambiosEquipo, usuario, ahora);
      (g.campos || []).forEach((c) => campos.push(c));
      (g.refs || []).forEach((x) => refs.push(x));
    }
    const accion = lineaFila ? (desde ? 'CAMBIO_EQUIPO' : (tieneLinea ? 'CAMBIO_LINEA' : 'ASIGNAR_LINEA')) : 'RETIRAR_LINEA';
    LineasRepo.registrarMovimiento(accion, { motivo: comentario, ticket: ticket }, usuario, ahora, {
      refs: refs, nuco: nuco, numero: numeroNuevo || numeroAnterior,
      antes: { numero: numeroAnterior }, despues: { numero: numeroNuevo },
      detalle: { cambios: nucos.concat(campos), desde: desde || undefined, anteriorACancelacion: !!anteriorACancelar || undefined,
        sinResponsiva: sinResponsiva || undefined },
    });
    return { tocados: tocados, anteriorACancelar: anteriorACancelar, nuco: nuco };
  }

  // aplicarVinculo: también para Agregar equipo con una línea que ya existe (LineasRegistros.crear, 13-oct), dentro de su candado
  return { responsiva, vincular, aplicarVinculo: aplicarVinculo_, PERSONA_DE_RESPONSIVA, ESTATUS_SIN_RESPONSIVA, esRenovacion, exigirEstatusParaResponsiva,
    nombreRegistro: nombreRegistro_ };
})();
