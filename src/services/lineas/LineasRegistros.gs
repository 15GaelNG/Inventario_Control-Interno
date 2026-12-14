/**
 * LineasRegistros.gs
 * Alta y edición de LINEAS TELEFONICAS, réplica de LINEAS TELEFONICAS_Form del AppSheet (v1.001924):
 * orden de campos, display names, listas y su orden, valores iniciales, Show_If, Required_If,
 * Editable_If, Reset_If y Valid_If con sus mensajes. Al final van los campos que agregó el sistema
 * nuevo (COLOR persistente, patrón de 9 puntos y CONTRASEÑA MODEM, que el formulario del AppSheet no tiene).
 *
 * Condiciones (mismo formato que evalúa lineas.html):
 *   'SIEMPRE' | 'NUNCA' | { tipoLleno: true } | { tipoEn: [...] } | { tipoNoEn: [...] } |
 *   { campo, igual } | { lleno: campo } | { nuevo: true } | { y: [cond, ...] }
 * Validaciones (Valid_If; solo se evalúan con valor, como en el AppSheet):
 *   MAYUS · TELEFONO · NUCO · EQUIPO · PIN_WA · PIN_EQ · CUENTA · COMENTARIOS · ACCESORIOS · LISTA
 */
const LineasRegistros = (function () {
  const ZONA = 'America/Mexico_City';
  const NO_APLICA = 'NO APLICA';
  // "TARJETA SD" en lugar de "SD" (usuario, 4-oct); SD de antes sigue siendo válido. CARGADOR ya no se ofrece: si llega,
  // se guarda como CABLE y CUBO (usuario, 22-oct; LineasUtil.sinCargador)
  const ACCESORIOS = ['CAJA', 'CABLE', 'CUBO', 'FUNDA', 'MICA', 'TARJETA SD', 'NINGUNO'];
  const ACCESORIOS_VALIDOS = ['CAJA', 'CARGADOR', 'FUNDA', 'MICA', 'CABLE', 'CUBO', 'TARJETA SD', 'SD', 'NINGUNO'];
  /** Ya no se asignan (usuario, 4-oct): los registros que los tienen se quedan así. */
  const TIPOS_HISTORICOS = ['MODEM', 'BANDA ANCHA', 'CAMARA'];
  const TIPOS_DE_LINEA = ['PLAN', 'SIM BASICO'];
  /**
   * Lo que el equipo ES (columna TIPO DE EQUIPO de EQUIPOS), que se corrige en Corregir equipo (usuario, 30-nov). «Celular
   * básico» y «Banda ancha» no son otro aparato: son su línea (SIM BASICO / BANDA ANCHA en el tipo de línea).
   */
  const TIPOS_DE_EQUIPO = ['CELULAR', 'MODEM', 'CAMARA'];
  /** El tipo de equipo de un registro: el de su columna o, si está en blanco, el que dice su TIPO. */
  function tipoEquipoDe_(base) {
    const te = texto_(base['TIPO DE EQUIPO']).toUpperCase();
    if (TIPOS_DE_EQUIPO.indexOf(te) >= 0) return te;
    return { 'MODEM': 'MODEM', 'BANDA ANCHA': 'MODEM', 'CAMARA': 'CAMARA' }[texto_(base['TIPO']).toUpperCase()] || 'CELULAR';
  }
  /**
   * Los tipos que se eligen en Corregir equipo (usuario, 1-dic: «solo deben salir» estos cinco, no CELULAR/MODEM/CAMARA). El
   * TIPO sigue saliendo de EQUIPOS y LINEAS (LineasLectura.tipoViejo_): al guardar, el elegido se escribe como el tipo de
   * equipo y el tipo de su línea (tipoCorregido_). Un registro que ya es CAMARA la conserva como opción.
   */
  const TIPO_CORREGIR = '_TIPO';
  const TIPOS_CORREGIR = ['EQUIPO', 'EQUIPO + SIM', 'EQUIPO + SIM BASICO', 'BANDA ANCHA', 'MODEM'];
  const TIPOS_CON_LINEA = ['EQUIPO + SIM', 'EQUIPO + SIM BASICO', 'BANDA ANCHA'];
  /**
   * Lo que cambia en las hojas al elegir otro TIPO en Corregir equipo: { 'TIPO DE EQUIPO'?, 'TIPO DE LINEA'? }. `valores`
   * es lo del formulario (trae la línea solo si el equipo no tenía: se le puede poner una ahí mismo). Truena si el tipo
   * pide línea y no hay, o si es EQUIPO (sin línea) y sí hay.
   */
  function tipoCorregido_(tipo, base, valores) {
    const t = texto_(tipo).toUpperCase();
    const actual = texto_(base['TIPO']).toUpperCase();
    if (!t || t === actual) return {};
    const de = (c) => texto_(c in valores ? valores[c] : base[c]);
    const conLinea = !!(LineasUtil.txt(de('NUMERO TELEFONO')) || LineasUtil.txt(de('NUMERO SIM'))) && de('ESTATUS LINEA').toUpperCase() !== 'CANCELADA';
    if (TIPOS_CON_LINEA.indexOf(t) >= 0 && !conLinea) {
      throw new Error(t + ' lleva línea y este equipo no tiene: escribe su número en la sección Línea, o elige EQUIPO o MODEM.');
    }
    if (t === 'EQUIPO' && conLinea) {
      throw new Error('EQUIPO es sin línea y este equipo tiene la ' + (de('NUMERO TELEFONO') || de('NUMERO SIM')) +
        ': desvincúlala primero o elige EQUIPO + SIM.');
    }
    const cambios = {};
    const te = { 'MODEM': 'MODEM', 'BANDA ANCHA': 'MODEM', 'CAMARA': 'CAMARA' }[t] || 'CELULAR';
    if (te !== tipoEquipoDe_(base)) cambios['TIPO DE EQUIPO'] = te;
    if (conLinea) {
      const tl = de('TIPO DE LINEA').toUpperCase();
      const especial = tl === 'SIM BASICO' || tl === 'BANDA ANCHA';
      const nueva = { 'EQUIPO + SIM BASICO': 'SIM BASICO', 'BANDA ANCHA': 'BANDA ANCHA' }[t] || (especial ? 'PLAN' : '');
      if (nueva && nueva !== tl) cambios['TIPO DE LINEA'] = nueva;
    }
    return cambios;
  }
  // Agregar línea (usuario, 8-oct): campos que no son columnas (empiezan con «_»: no se escriben en la hoja)
  const VINCULAR = '_VINCULAR';
  const NUCO_VINCULAR = '_NUCO';
  // Agregar equipo (usuario, 13-oct; pendiente 2.43): lo mismo al revés, una línea suelta DISPONIBLE que ya existe
  const VINCULAR_LINEA = '_VINCULAR_LINEA';
  const LINEA_VINCULAR = '_LINEA';
  /** Lo que no se captura al vincular una línea que ya existe: lo trae la línea (y su adendum). */
  const COLUMNAS_LINEA_NUEVA = ['NUMERO TELEFONO', 'NUMERO SIM', 'TIPO DE LINEA', 'COMPAÑIA', 'RAZON SOCIAL', 'ESTATUS LINEA', 'COSTO PLAN', 'INICIO PLAN', 'FIN PLAN'];
  // Editar línea (usuario, 8-oct; pendiente 2.23): por qué cambia el número y «Quitar responsable» de la línea sola
  const CAMBIO_NUMERO = '_CAMBIO_NUMERO';
  const MOTIVO_CAMBIO_NUMERO = 'CAMBIO DE NUMERO';
  const MOTIVOS_NUMERO = [MOTIVO_CAMBIO_NUMERO, 'CORRECCION DE CAPTURA'];
  const QUITAR_RESPONSABLE = '_QUITAR_RESPONSABLE';
  /** Estatus de la línea que en Editar se aceptan solo con el aviso confirmado (no entran a la bandeja de Pau). */
  const ESTATUS_LINEA_PANEL = ['EN PROCESO DE CANCELACION', 'CANCELADA'];
  /** El equipo que sale del inventario (usuario, 16-oct; pendiente 2.50): su línea en USO no se va con él. */
  const ESTATUS_EQUIPO_FINAL = ['VENDIDO', 'DONADO', 'DESECHADO', 'EXTRAVIO-ROBO'];
  /** Los que se eligen en Corregir equipo (usuario, 21-oct; pendiente 2.55); los demás del panel, con «Mandar a resguardo». */
  // PARA VENTA CON DETALLE también (usuario, 20-nov), con el mismo aviso que RESGUARDO: no entra al panel de Pau.
  // PARA VENTA y PARA DESECHO también (Líneas, 25-nov: la lista estandarizada), con ese mismo aviso. POR RECIBIR no: lo
  // pone «Mandar a resguardo» mientras Pau no lo recibe y sin su renglón del panel se quedaría así para siempre
  const ESTATUS_EQUIPO_CORREGIR = ['USO', 'RESGUARDO', 'PARA VENTA', 'PARA VENTA CON DETALLE', 'PARA DESECHO'].concat(ESTATUS_EQUIPO_FINAL);
  /** Cómo va a cancelación la línea con el adendum vencido: lo elige quien captura (usuario, 16-oct; pendiente 2.50). */
  const CANCELACION_PANEL = 'PANEL';
  const CANCELACION_DIRECTA = 'DIRECTO';
  /** Equipos a los que se les puede vincular una línea: en uso o en resguardo, y sin línea. */
  const ESTATUS_VINCULABLE = ['USO', 'RESGUARDO'];
  const MENSAJES = {
    MAYUS: 'ESCRIBIR EN MAYUSCULAS Y SIN ACENTOS',
    TELEFONO: 'ESTE VALOR DEBE SER UNICO',
    NUCO: 'ESTE CAMPO DEBE SER NUMEROS Y NO SE DEBE REPETIR',
    EQUIPO: 'DEBE ESCRIBIR EN MAYUSCULAS SIN ACENTOS Y EL NOMBRE DEBE ESTAR EN LA LISTA AUTORIZADA',
    PIN_WA: 'INGRESE UN VALOR VALIDO, Y NO MAYOR A 13 CARACTERES',
    PIN_EQ: 'INGRESE UN VALOR VALIDO, Y NO MAYOR A 6 CARACTERES',
    CUENTA: 'INGRESE UN VALOR VALIDO',
    COMENTARIOS: 'ESCRIBE MÁS DE 3 CARACTERES',
    ACCESORIOS: 'SELECCIONA UN VALOR PERMITIDO',
    LISTA: 'VALOR NO ENCONTRADO EN LA LISTA',
  };

  function texto_(v) { return v === null || v === undefined ? '' : String(v).trim(); }

  // ---------------- Condiciones ----------------

  function cumple_(cond, valores, ctx) {
    if (cond === 'SIEMPRE' || cond === undefined || cond === null) return true;
    if (cond === 'NUNCA') return false;
    const tipo = texto_(valores['TIPO']).toUpperCase();
    if (cond.y) return cond.y.every((c) => cumple_(c, valores, ctx));
    if (cond.o) return cond.o.some((c) => cumple_(c, valores, ctx));
    if (cond.tipoLleno) return !!tipo;
    if (cond.tipoEn) return cond.tipoEn.indexOf(tipo) >= 0;
    if (cond.tipoNoEn) return cond.tipoNoEn.indexOf(tipo) < 0;
    if (cond.nuevo) return !!ctx.nuevo;
    if (cond.campo && cond.distinto !== undefined) return texto_(valores[cond.campo]).toUpperCase() !== String(cond.distinto).toUpperCase();
    if (cond.campo) return texto_(valores[cond.campo]).toUpperCase() === String(cond.igual).toUpperCase();
    if (cond.lleno) return !!texto_(valores[cond.lleno]);
    if (cond.cuantos) return cuantosCumple_(cond, valores[cond.cuantos]);
    // { cambio: COLUMNA }: el valor ya no es el que tenía el registro (ctx.base)
    if (cond.cambio) return texto_(valores[cond.cambio]) !== texto_(((ctx && ctx.base) || {})[cond.cambio]);
    return true;
  }
  /** { cuantos: COLUMNA, alMenos: n } o { cuantos: COLUMNA, menos: n }: compara el número que guarda COLUMNA. */
  function cuantosCumple_(cond, valor) {
    const k = Number(texto_(valor)) || 0;
    return cond.alMenos !== undefined ? k >= cond.alMenos : k < cond.menos;
  }

  /**
   * Responsables adicionales (usuario, 6-oct): reemplazan «¿El responsable usa el equipo?» y «Quien lo usa». Hasta cuatro
   * más (como el AppSheet: segundo…quinto), cada uno con su número de empleado y su nombre de Capital Humano, en su propio
   * bloque («RESPONSABLE 2», con «Quitar») y un botón «Agregar responsable» al final. Cuántos hay lo lleva
   * RESPONSABLES ADICIONALES (no se guarda): los bloques de más se borran al guardar.
   */
  const ORDEN_ADICIONALES = ['SEGUNDO', 'TERCER', 'CUARTO', 'QUINTO'];
  const CUENTA_ADICIONALES = 'RESPONSABLES ADICIONALES';
  function cuantosAdicionales(valorDe) {
    let k = 0;
    ORDEN_ADICIONALES.forEach((n, i) => { if (texto_(valorDe('NOMBRE ' + n + ' RESPONSABLE')) || texto_(valorDe('NO EMPLEADO ' + n + ' RESPONSABLE'))) k = i + 1; });
    return k;
  }
  function camposAdicionales(campo, valorDe) {
    const k = cuantosAdicionales(valorDe);
    const titulo = (i) => ({ tipo: 'titulo', texto: 'RESPONSABLE ' + (i + 2), icono: 'user-plus', quitarAdicional: i });
    return ORDEN_ADICIONALES.reduce((a, n, i) => {
      const mostrar = { cuantos: CUENTA_ADICIONALES, alMenos: i + 1 };
      const reset = { cuando: { cuantos: CUENTA_ADICIONALES, menos: i + 1 }, valor: '' };
      const num = 'NO EMPLEADO ' + n + ' RESPONSABLE';
      const nom = 'NOMBRE ' + n + ' RESPONSABLE';
      return a.concat([
        titulo(i),
        campo(num, 'No. de empleado', 'listaAbierta', { valor: valorDe(num), mostrar: mostrar, sugerencias: 'NO_EMPLEADO', autollenar: { [nom]: 'nombre' }, reset: reset }),
        campo(nom, 'Nombre', 'listaAbierta', { valor: valorDe(nom), mostrar: mostrar, sugerencias: 'PERSONAS', autollenar: { [num]: 'noEmpleado' }, reset: reset }),
      ]);
    }, []).concat([
      // Sección sin título: el botón queda debajo del último responsable
      { tipo: 'titulo', texto: '', sinTexto: true },
      campo(CUENTA_ADICIONALES, 'Agregar responsable', 'adicionales', { valor: String(k), mostrar: { cuantos: CUENTA_ADICIONALES, menos: ORDEN_ADICIONALES.length } }),
    ]);
  }

  const campo_ = (columna, etiqueta, control, extra) => Object.assign({
    tipo: 'campo', columna: columna, etiqueta: etiqueta, control: control, requerido: 'NUNCA', mostrar: 'SIEMPRE', editable: 'SIEMPRE', soloLectura: false,
  }, extra || {});

  /** Coordinación del usuario en USUARIOS (AppSheet la usa en Valid_If de SEDE, EQUIPO…). Caché 1 h. */
  function coordinacion_(correo) {
    const clave = 'ln_coord_' + String(correo || '').toLowerCase();
    const cache = CacheService.getScriptCache();
    const guardada = cache.get(clave);
    if (guardada !== null) return guardada;
    let valor = '';
    try {
      const hoja = SpreadsheetApp.openById(Config.SPREADSHEET_IDS.USUARIOS()).getSheetByName('USUARIOS');
      const datos = hoja.getDataRange().getValues();
      const h = datos[0].map((x) => String(x).trim().toUpperCase());
      const iCorreo = h.indexOf('CORREO');
      const iCoord = h.indexOf('COORDINACION');
      const fila = datos.slice(1).filter((f) => String(f[iCorreo]).trim().toLowerCase() === String(correo || '').toLowerCase())[0];
      valor = fila && iCoord >= 0 ? String(fila[iCoord] || '').trim().toUpperCase() : '';
    } catch (e) { console.warn('coordinacion_: ' + e.message); }
    cache.put(clave, valor, 3600);
    return valor;
  }

  // ---------------- Definición del formulario (LINEAS TELEFONICAS_Form) ----------------

  /**
   * `base`: valores actuales de la fila (edición) o valores iniciales (alta). `usuario` trae correo y nombre.
   * Las listas de SEDE / OFICINA / DEPARTAMENTO / AREA / JEFE / DIRECTOR traen los valores de Capital Humano.
   */
  function elementos_(base, catalogos, usuario, ctx) {
    const coord = coordinacion_(usuario.correo);
    const excepcionEquipo = coord === 'AUDITORIAS Y CALIDAD' || String(usuario.correo || '').toLowerCase() === 'auxiliartelefonia1.ci@ciudadmaderas.com';
    const v = (c) => (base[c] === undefined || base[c] === null ? '' : base[c]);
    const enBlanco = (c) => (((LineasRepo.ESTATUS_EN_BLANCO || {})[c] || []).indexOf(String(v(c)).trim().toUpperCase()) >= 0 ? '' : v(c));
    // Datos del responsable: lista con los valores de Capital Humano (COLABORADORES); lo que no esté se agrega
    // eligiendo "Agregar 'x'" y se queda solo en este registro (PLAN_REESTRUCTURA_LINEAS.md §3.6)
    const listaCH = (columna, etiqueta, opciones) => campo_(columna, etiqueta, 'listaAbierta', { valor: v(columna), opciones: opciones });
    // Al elegir a la persona se llenan sus datos con lo que dice CH (el correo empresarial va a CUENTA GOOGLE)
    const datosCH = { 'PUESTO': 'puesto', 'DEPARTAMENTO': 'departamento', 'AREA': 'area', 'SEDE': 'sede', 'OFICINA / DESARROLLO': 'oficina',
      'JEFE DIRECTO': 'jefe', 'DIRECTOR': 'director', 'CUENTA GOOGLE': 'correo' };
    const puestos = catalogos.puestos || [];
    const nuevo = !!(ctx && ctx.nuevo);
    // Editar y Agregar (usuario, 4-oct): todo lo guardado se edita, en pestañas; FOLIO, NUCO y TIPO no. El registro es un
    // EQUIPO (con o sin línea) o una LINEA sola: en el alta lo dice el botón (Agregar equipo / Agregar línea) y en la
    // edición, lo que ya es. El TIPO se asigna solo con eso y con la línea (tipoAutomatico); MODEM, BANDA ANCHA y CAMARA
    // se quedan como están (histórico), ya no se asignan.
    const tipoActual = texto_(v('TIPO')).toUpperCase();
    const parte = parteDe_(ctx, tipoActual);
    const conEquipo = parte === 'EQUIPO';
    const historico = TIPOS_HISTORICOS.indexOf(tipoActual) >= 0;
    const tieneLinea = !nuevo && !!(LineasUtil.txt(v('NUMERO TELEFONO')) || LineasUtil.txt(v('NUMERO SIM')));
    // Editar línea y Editar equipo por separado (usuario, 8-oct): la línea de un NUCO se edita sola (su responsable es el
    // del equipo: se ve, no se cambia) y el equipo con línea se edita sin la línea ni el adendum
    const lineaEnEquipo = !!(ctx && ctx.lineaEnEquipo);
    const equipoConLinea = conEquipo && tieneLinea;
    const lineaSola = !nuevo && !conEquipo && !lineaEnEquipo;
    // Sin la línea en el formulario, el TIPO no se puede calcular en pantalla: se muestra el que tiene
    const tipoFijo = historico || lineaEnEquipo || equipoConLinea;
    const corregirTipoEquipo = conEquipo && !nuevo;
    const fijo = (columna, etiqueta, valor, extra) => campo_(columna, etiqueta, 'calculado', Object.assign({ valor: valor, soloLectura: true, fijo: true }, extra || {}));
    const ed = (columna, etiqueta, control, extra) => campo_(columna, etiqueta, control, Object.assign({ valor: v(columna) }, extra || {}));
    const titulo = (texto, icono) => ({ tipo: 'titulo', texto: texto, icono: icono });
    // Una línea sola no tiene NUCO (si trae uno viejo, para sus documentos, se muestra)
    const identificacion = [
      fijo('FOLIO', 'Folio', v('FOLIO'), { formula: 'FOLIO' }),
      // El NUCO se propone (pendiente 2.59) y se puede cambiar: «auto» hasta que lo escriban
      conEquipo && nuevo ? ed('NUCO', 'NUCO', 'numero', { valor: (ctx && ctx.nucoSiguiente) || '', sugerido: !!(ctx && ctx.nucoSiguiente), requerido: 'SIEMPRE', valida: 'NUCO' })
        : (conEquipo || LineasUtil.nucoVisible(v('NUCO')) ? fijo('NUCO', 'NUCO', LineasUtil.nucoVisible(v('NUCO')) || '') : null),
      // Corregir equipo (usuario, 30-nov y 1-dic): el TIPO se elige de los cinco; al guardar pasa al tipo de equipo y al de
      // su línea (tipoCorregido_), y el TIPO del registro vuelve a salir de ahí (LineasLectura)
      corregirTipoEquipo ? campo_(TIPO_CORREGIR, 'Tipo', 'lista', { valor: tipoActual,
        opciones: TIPOS_CORREGIR.concat(tipoActual && TIPOS_CORREGIR.indexOf(tipoActual) < 0 ? [tipoActual] : []),
        requerido: 'SIEMPRE', valida: 'LISTA', validaSiCambia: true })
        : fijo('TIPO', 'Tipo', tipoFijo ? tipoActual : (nuevo ? '' : tipoActual), tipoFijo ? {} : { formula: 'TIPO_' + parte }),
      lineaEnEquipo ? fijo('_RESPONSABLE_EQUIPO', 'Responsable (del equipo)', v('RESPONSABLE') || '—') : null,
    ].filter(Boolean);
    const equipo = !conEquipo ? [] : [
      titulo('EQUIPO', 'smartphone'),
    ].concat(identificacion, [
      ed('EQUIPO', 'Modelo', 'listaAbierta', { opciones: catalogos.modelos || [], valida: excepcionEquipo ? null : 'EQUIPO', requerido: 'SIEMPRE' }),
      ed('IMEI', 'IMEI', 'texto'),
      ed('COLOR', 'Color', 'listaAbierta', { opciones: catalogos.colores || [] }),
      // Los estatus se cambian aquí (sin «Cambiar estatus», usuario 4-oct). RESGUARDO, PARA VENTA y PARA DESECHO, con un
      // aviso confirmado: no entran al panel de Pau, solo al historial (usuario, 8-oct; ver editar)
      // Corregir equipo (usuario, 21-oct; pendiente 2.55): USO (sin responsable vigente lo hace la Responsiva, ver editar),
      // RESGUARDO y los finales, más el que ya tiene; PARA VENTA y PARA DESECHO, con «Mandar a resguardo». El alta, todos.
      // En el panel de Pau no se cambia (pendiente 3.15): lo sacan el panel, Quitar del panel o Corregir resguardo
      ctx && ctx.enPanel ? fijo('ESTATUS EQUIPO', 'Estatus del equipo', v('ESTATUS EQUIPO')) : ed('ESTATUS EQUIPO', 'Estatus del equipo', 'lista', { valor: enBlanco('ESTATUS EQUIPO'),
        opciones: nuevo ? LineasRepo.CATALOGO.estatusEquipo : LineasRepo.CATALOGO.estatusEquipo.filter((x) => ESTATUS_EQUIPO_CORREGIR.indexOf(x) >= 0 ||
          x === texto_(v('ESTATUS EQUIPO')).toUpperCase()),
        requerido: 'SIEMPRE', valida: 'LISTA', validaSiCambia: true }),
    ]); // Sin «Fecha de alta»: el alta está en el historial (usuario, 16-oct; pendiente 2.51)
    const responsable = [
      titulo('RESPONSABLE', 'user'),
      ed('NO EMPLEADO', 'No. de empleado', 'listaAbierta', { valida: 'MAYUS', sugerencias: 'NO_EMPLEADO', autollenar: Object.assign({ 'RESPONSABLE': 'nombre' }, datosCH) }),
      ed('RESPONSABLE', 'Nombre', 'listaAbierta', { valida: 'MAYUS', sugerencias: 'PERSONAS', autollenar: Object.assign({ 'NO EMPLEADO': 'noEmpleado' }, datosCH) }),
      ed('PUESTO', 'Puesto', 'listaAbierta', { valida: 'MAYUS', opciones: puestos, sugerencias: 'PUESTOS' }),
      listaCH('DEPARTAMENTO', 'Departamento', catalogos.departamentos || []),
      listaCH('AREA', 'Área', catalogos.areas || []),
      listaCH('SEDE', 'Sede', catalogos.sedes || []),
      listaCH('OFICINA / DESARROLLO', 'Oficina o desarrollo', catalogos.oficinas || []),
      listaCH('JEFE DIRECTO', 'Jefe directo', catalogos.jefes || []),
      listaCH('DIRECTOR', 'Director', catalogos.directores || []),
      ed('CUENTA GOOGLE', 'Correo', 'texto', { literal: true }),
    ].concat(camposAdicionales((columna, etiqueta, control, extra) => campo_(columna, etiqueta, control, extra), v));
    // Agregar línea (usuario, 8-oct): primero se pregunta si va en un equipo. Sí → se elige un NUCO sin línea y el
    // responsable es el del equipo (no se captura); no → el responsable se escribe a mano y es opcional
    const altaLinea = nuevo && !conEquipo;
    if (altaLinea) {
      const sinEquipo = { campo: VINCULAR, igual: 'FALSE' };
      const conNuco = { campo: VINCULAR, igual: 'TRUE' };
      responsable.forEach((e) => {
        if (e.tipo !== 'campo') return;
        e.mostrar = e.mostrar === 'SIEMPRE' ? sinEquipo : { y: [sinEquipo, e.mostrar] };
      });
      responsable.splice(1, 0,
        campo_(VINCULAR, '¿Se vincula a un equipo?', 'siNo', { valor: 'FALSE', requerido: 'SIEMPRE' }),
        campo_(NUCO_VINCULAR, 'NUCO', 'listaAbierta', { valor: '', opciones: (ctx && ctx.equiposSinLinea) || [], soloLista: true,
          sugerencias: 'EQUIPOS_SIN_LINEA', mostrar: conNuco, requerido: conNuco, mensaje: 'ELIGE UN NUCO SIN LÍNEA' }),
        campo_('_RESPONSABLE_EQUIPO', 'Responsable', 'calculado', { valor: '', soloLectura: true, formula: 'RESPONSABLE_EQUIPO', mostrar: conNuco }));
    }
    // Línea sola con responsable (usuario, 8-oct): «Quitar responsable» la deja DISPONIBLE (ver editar)
    if (lineaSola && texto_(v('RESPONSABLE'))) {
      const conPersona = { campo: QUITAR_RESPONSABLE, igual: 'FALSE' };
      responsable.forEach((e) => {
        if (e.tipo !== 'campo') return;
        e.mostrar = e.mostrar === 'SIEMPRE' ? conPersona : { y: [conPersona, e.mostrar] };
      });
      responsable.splice(1, 0, campo_(QUITAR_RESPONSABLE, 'Quitar responsable', 'siNo', { valor: 'FALSE' }));
    }
    // Línea: obligatoria en una línea sola; opcional en un equipo. A un equipo sin línea se le puede poner una: un número
    // nuevo o una línea sola que ya existe (se elige de la lista y se llenan sus datos)
    // La línea de un equipo, como en el formulario del equipo: sin obligatorios (hay registros viejos sin compañía)
    const lineaReq = conEquipo || lineaEnEquipo ? 'NUNCA' : 'SIEMPRE';
    const enlazar = conEquipo && !nuevo && !tieneLinea;
    // La línea de un módem también puede ser BANDA ANCHA (usuario, 30-nov: así se llega a los cinco tipos de equipo)
    const deModem = (conEquipo || lineaEnEquipo) && !nuevo && tipoEquipoDe_(base) === 'MODEM';
    const tiposLinea = TIPOS_DE_LINEA.concat(deModem ? ['BANDA ANCHA'] : [], texto_(v('TIPO DE LINEA')) ? [texto_(v('TIPO DE LINEA')).toUpperCase()] : [])
      .filter((x, i, a) => a.indexOf(x) === i);
    const linea = [
      titulo('LÍNEA', 'card-sim'),
    ].concat(conEquipo ? [] : identificacion, [
      enlazar
        ? ed('NUMERO TELEFONO', 'Número', 'listaAbierta', { valida: 'TELEFONO', literal: true, sugerencias: 'NUMEROS',
          autollenar: { 'NUMERO SIM': 'sim', 'COMPAÑIA': 'compania', 'RAZON SOCIAL': 'razonSocial' } })
        : ed('NUMERO TELEFONO', 'Número', 'texto', { valida: 'TELEFONO', literal: true, requerido: lineaReq }),
    ], !nuevo && !conEquipo && texto_(v('NUMERO TELEFONO')) ? [
      // Al cambiar el número se dice si la línea ahora tiene otro (va a «Números de esta línea») o si estaba mal capturado
      campo_(CAMBIO_NUMERO, 'Motivo del cambio de número', 'lista', { valor: '', opciones: MOTIVOS_NUMERO,
        mostrar: { cambio: 'NUMERO TELEFONO' }, requerido: { cambio: 'NUMERO TELEFONO' } }),
    ] : [], [
      ed('NUMERO SIM', 'SIM', 'texto', { literal: true }),
      ed('TIPO DE LINEA', 'Tipo de línea', 'lista', { valor: v('TIPO DE LINEA') || (nuevo ? 'PLAN' : ''), opciones: tiposLinea }),
      ed('COMPAÑIA', 'Compañía', 'listaAbierta', { opciones: ['TELCEL', 'AT&T', 'BAIT'], valida: 'MAYUS', requerido: lineaReq }),
      // La razón social es de la línea (la del contrato), no del responsable (§3.3)
      ed('RAZON SOCIAL', 'Razón social', 'lista', { opciones: catalogos.razonesSociales || [], valida: 'LISTA', validaSiCambia: true }),
    ], altaLinea ? [
      // Estatus solo (usuario, 8-oct): USO con equipo en uso o con responsable; DISPONIBLE si no. La cancelación ya no se
      // elige en el alta: se hace en Editar o con «Mandar a cancelación». El servidor hace la misma cuenta (estatusAltaLinea_)
      campo_('ESTATUS LINEA', 'Estatus de la línea', 'calculado', { valor: '', soloLectura: true, formula: 'ESTATUS_LINEA_ALTA' }),
    ] : [
      // La línea de un equipo sigue al equipo (USO o DISPONIBLE); aquí solo se manda a cancelación o se cancela. Con el
      // equipo en el panel de Pau, no (auditoría del 23-oct; ver equipoEnPanel_)
      lineaEnEquipo && ctx && ctx.enPanel ? fijo('ESTATUS LINEA', 'Estatus de la línea', v('ESTATUS LINEA')) : ed('ESTATUS LINEA', 'Estatus de la línea', 'lista', { valor: enBlanco('ESTATUS LINEA'),
        opciones: lineaEnEquipo ? [enBlanco('ESTATUS LINEA')].concat(ESTATUS_LINEA_PANEL).filter((x, i, a) => x && a.indexOf(x) === i)
          : LineasRepo.CATALOGO.estatusLinea,
        requerido: lineaReq, valida: 'LISTA', validaSiCambia: true }),
    ]);
    // Agregar equipo (usuario, 13-oct; pendiente 2.43): primero se pregunta si se le vincula una línea que ya existe. Sí → se
    // elige una línea suelta DISPONIBLE (trae su número, SIM, compañía y adendum: no se capturan); no → como siempre, un
    // número nuevo opcional
    const altaEquipo = nuevo && conEquipo;
    const sinLineaVinculada = { campo: VINCULAR_LINEA, igual: 'FALSE' };
    const conLineaVinculada = { campo: VINCULAR_LINEA, igual: 'TRUE' };
    const soloSinVincular = (e) => {
      if (e.tipo !== 'campo') return;
      e.mostrar = e.mostrar === 'SIEMPRE' || e.mostrar === undefined ? sinLineaVinculada : { y: [sinLineaVinculada, e.mostrar] };
    };
    if (altaEquipo) {
      linea.forEach(soloSinVincular);
      linea.splice(1, 0,
        campo_(VINCULAR_LINEA, '¿Se vincula una línea?', 'siNo', { valor: 'FALSE', requerido: 'SIEMPRE' }),
        campo_(LINEA_VINCULAR, 'Línea', 'listaAbierta', { valor: '', opciones: (ctx && ctx.lineasSueltas) || [], soloLista: true,
          sugerencias: 'LINEAS_DISPONIBLES', mostrar: conLineaVinculada, requerido: conLineaVinculada, mensaje: 'ELIGE UNA LÍNEA DISPONIBLE' }));
    }
    // INICIO y FIN del adendum: solo al dar de alta la línea (pedido del área, 29-sep; confirmado por el usuario el 4-oct)
    const fechas = nuevo || !tieneLinea ? 'SIEMPRE' : 'NUNCA';
    // En el alta no se muestra con SIM BASICO: no tiene adendum y no se le pide (usuario, 8-oct; plan §4.3)
    const conPlan = { campo: 'TIPO DE LINEA', distinto: 'SIM BASICO' };
    // Al editar también se esconde con SIM BASICO, y al cambiarla a SIM BASICO el adendum se borra (usuario, 12-oct;
    // pendiente 2.33). Un SIM BASICO que ya traía datos de adendum los sigue enseñando y no se borran al editar otra cosa
    const conAdendum = ['COSTO PLAN', 'INICIO PLAN', 'FIN PLAN'].some((c) => texto_(v(c)));
    const yaBasicoConAdendum = conAdendum && texto_(v('TIPO DE LINEA')).toUpperCase() === 'SIM BASICO';
    const soloPlan = nuevo ? { mostrar: conPlan, reset: { cuando: { campo: 'TIPO DE LINEA', igual: 'SIM BASICO' }, valor: '' } }
      : { mostrar: yaBasicoConAdendum ? 'SIEMPRE' : conPlan,
        reset: { cuando: { y: [{ campo: 'TIPO DE LINEA', igual: 'SIM BASICO' }, { cambio: 'TIPO DE LINEA' }] }, valor: '' } };
    const adendum = [
      titulo('ADENDUM', 'file-text'),
      ed('COSTO PLAN', 'Costo del plan', 'numero', soloPlan),
      ed('INICIO PLAN', 'Inicio', 'fecha', Object.assign({ editable: fechas, requerido: altaLinea ? conPlan : 'NUNCA' }, soloPlan)),
      ed('FIN PLAN', 'Fin', 'fecha', Object.assign({ editable: fechas, requerido: altaLinea ? conPlan : 'NUNCA' }, soloPlan)),
    ];
    // Con una línea vinculada, el adendum es el suyo: no se pide
    if (altaEquipo) adendum.forEach(soloSinVincular);
    // PIN de WhatsApp: del equipo, no de la línea sola (usuario, 8-oct; pendiente 2.25)
    const accesos = [
      titulo(conEquipo ? 'ACCESORIOS Y ACCESOS' : 'ACCESOS', 'key-round'),
    ].concat(conEquipo ? [
      ed('ACCESORIOS', 'Accesorios', 'multi', { opciones: ACCESORIOS, valida: 'ACCESORIOS' }),
      // Sin línea no hay PIN de WhatsApp: en el alta y en un equipo sin línea aparece al escribir el número
      ed('PIN WHATSAPP', 'PIN de WhatsApp', 'texto', { valida: 'PIN_WA', literal: true, secreto: true,
        mostrar: equipoConLinea ? 'SIEMPRE' : (altaEquipo ? { o: [{ lleno: 'NUMERO TELEFONO' }, conLineaVinculada] } : { lleno: 'NUMERO TELEFONO' }) }),
    ] : [], conEquipo ? [
      ed('PIN EQUIPO', 'PIN EQUIPO', 'texto', { valida: 'PIN_EQ', literal: true, secreto: true }),
      ed('PATRON', 'Patrón', 'patron', { secreto: true }),
    ] : [], corregirTipoEquipo ? [
      // Aparece en cuanto el equipo es MODEM (usuario, 30-nov: el tipo de equipo ya se corrige aquí mismo)
      ed('CONTRASEÑA MODEM', 'Contraseña del módem', 'texto', { literal: true, secreto: true,
        mostrar: { o: [{ campo: TIPO_CORREGIR, igual: 'MODEM' }, { campo: TIPO_CORREGIR, igual: 'BANDA ANCHA' }] } }),
    ] : ['MODEM', 'BANDA ANCHA'].indexOf(tipoActual) >= 0 ? [
      ed('CONTRASEÑA MODEM', 'Contraseña del módem', 'texto', { literal: true, secreto: true }),
    ] : []);
    const conAccesos = accesos.length > 1 ? accesos : [];
    // Corregir equipo sin Responsable (usuario, 16-oct; pendiente 2.50): la persona solo cambia con la Responsiva
    const persona = conEquipo && !nuevo ? [] : responsable;
    if (lineaEnEquipo) return linea.concat(adendum);
    if (equipoConLinea) return equipo.concat(persona, conAccesos); // su línea, con «Corregir» de la línea
    return conEquipo ? equipo.concat(persona, linea, adendum, conAccesos) : linea.concat(responsable, adendum, conAccesos);
  }

  /**
   * Equipos sin línea (o con su línea CANCELADA) en USO o RESGUARDO: los que se pueden elegir en «¿Se vincula a un
   * equipo?». Regresa [{ id, nuco, fila }].
   */
  /**
   * El NUCO que se propone en Agregar equipo (usuario, 21-oct; pendiente 2.59): el más alto de la serie normal (hasta 4
   * dígitos) + 1, sin rellenar huecos. Los bloques de 5 dígitos (10001-10100 y 11001-11011, Dirección General) no
   * cuentan, ni los 9000-9999: son los equipos de prueba del DEV (9043, 9251, 9713) y proponían 9714 en vez del
   * siguiente de la serie (usuario, 22-oct; en producción el más alto es 1712). Al guardar se revisa que no esté
   * repetido, como siempre.
   */
  function nucoSiguiente_(filas) {
    const alto = filas.reduce((m, f) => {
      const n = texto_(LineasUtil.col(f, 'NUCO'));
      return /^\d{1,4}$/.test(n) && Number(n) < 9000 ? Math.max(m, Number(n)) : m;
    }, 0);
    return alto < 8999 ? LineasUtil.nuco4(alto + 1) : '';
  }

  function equiposSinLinea_(filas) {
    return (filas || LineasDatos.leerTabla(LineasRepo.TAB.LINEAS)).filter((f) => {
      if (!LineasRepo.TIPOS_CON_EQUIPO[texto_(LineasUtil.col(f, 'TIPO')).toUpperCase()]) return false;
      if (!LineasUtil.nucoVisible(LineasUtil.col(f, 'NUCO'))) return false;
      if (ESTATUS_VINCULABLE.indexOf(texto_(LineasUtil.col(f, 'ESTATUS EQUIPO')).toUpperCase()) < 0) return false;
      const conLinea = !!(LineasUtil.txt(LineasUtil.col(f, 'NUMERO TELEFONO')) || LineasUtil.txt(LineasUtil.col(f, 'NUMERO SIM')));
      return !conLinea || texto_(LineasUtil.col(f, 'ESTATUS LINEA')).toUpperCase() === 'CANCELADA';
    }).map((f) => ({ id: texto_(f['ID']), nuco: LineasUtil.nucoVisible(LineasUtil.col(f, 'NUCO')), fila: f }));
  }

  /**
   * Líneas sueltas (sin equipo) y DISPONIBLE: las que se pueden elegir en «¿Se vincula una línea?» de Agregar equipo,
   * las mismas que acepta «Vincular línea» (LineasAcciones.vincular). Regresa [{ id, numero, fila }].
   */
  function lineasSueltas_(filas) {
    return (filas || LineasDatos.leerTabla(LineasRepo.TAB.LINEAS)).filter((f) =>
      !LineasRepo.TIPOS_CON_EQUIPO[texto_(LineasUtil.col(f, 'TIPO')).toUpperCase()] &&
      !!LineasUtil.txt(LineasUtil.col(f, 'NUMERO TELEFONO')) &&
      texto_(LineasUtil.col(f, 'ESTATUS LINEA')).toUpperCase() === 'DISPONIBLE')
      .map((f) => ({ id: texto_(f['ID']), numero: LineasUtil.txt(LineasUtil.col(f, 'NUMERO TELEFONO')), fila: f }));
  }

  /**
   * Estatus de una línea nueva (usuario, 8-oct): con equipo, la del equipo (USO si está en uso; DISPONIBLE si está
   * guardado: opción A); sola, USO con responsable y DISPONIBLE sin él. La pantalla hace la misma cuenta
   * (formulaRegistro, ESTATUS_LINEA_ALTA).
   */
  function estatusAltaLinea_(valores, equipo) {
    if (equipo) return texto_(LineasUtil.col(equipo, 'ESTATUS EQUIPO')).toUpperCase() === 'USO' ? 'USO' : 'DISPONIBLE';
    return texto_(valores['RESPONSABLE']) ? 'USO' : 'DISPONIBLE';
  }

  /** EQUIPO o LINEA: lo que dice el botón en el alta o lo que ya es el registro. */
  function parteDe_(ctx, tipoActual) {
    if (ctx && ctx.parte) return String(ctx.parte).toUpperCase() === 'LINEA' ? 'LINEA' : 'EQUIPO';
    return LineasRepo.TIPOS_CON_EQUIPO[String(tipoActual || '').toUpperCase()] ? 'EQUIPO' : 'LINEA';
  }

  /**
   * TIPO asignado solo (usuario, 4-oct): un equipo sin línea es EQUIPO; con línea, EQUIPO + SIM, o EQUIPO + SIM BASICO si
   * la línea es básica; una línea sola, LINEA o SIM BASICO. Una línea CANCELADA ya no cuenta. MODEM, BANDA ANCHA y
   * CAMARA se quedan (histórico). La pantalla hace la misma cuenta (tipoAutomatico) para mostrarlo en vivo.
   */
  function tipoAutomatico_(parte, valores, tipoActual) {
    const actual = String(tipoActual || '').toUpperCase();
    if (TIPOS_HISTORICOS.indexOf(actual) >= 0) return actual;
    const conLinea = !!(LineasUtil.txt(valores['NUMERO TELEFONO']) || LineasUtil.txt(valores['NUMERO SIM'])) &&
      texto_(valores['ESTATUS LINEA']).toUpperCase() !== 'CANCELADA';
    const basica = texto_(valores['TIPO DE LINEA']).toUpperCase() === 'SIM BASICO';
    if (parte === 'EQUIPO') return !conLinea ? 'EQUIPO' : (basica ? 'EQUIPO + SIM BASICO' : 'EQUIPO + SIM');
    return basica ? 'SIM BASICO' : 'LINEA';
  }

  /** Valores de la fila como texto/fecha ISO local para el formulario. */
  function baseDeFila_(fila) {
    const base = {};
    Object.keys(fila || {}).forEach((k) => {
      if (k === '_fila') return;
      const v = fila[k];
      base[k] = v instanceof Date
        ? (/INICIO PLAN|FIN PLAN|FECHA INSPECCION/.test(k) ? Utilities.formatDate(v, ZONA, 'yyyy-MM-dd') : Utilities.formatDate(v, ZONA, 'dd/MM/yyyy HH:mm'))
        : (v === null || v === undefined ? '' : String(v));
    });
    // Un equipo con su TIPO DE EQUIPO en blanco toma el que dice su TIPO: así no sale como cambio ni como obligatorio vacío
    if (LineasRepo.TIPOS_CON_EQUIPO[texto_(base['TIPO']).toUpperCase()]) base['TIPO DE EQUIPO'] = tipoEquipoDe_(base);
    return base;
  }

  /** Valores iniciales de un alta (Initial value del AppSheet, que dependen de TIPO: se aplican al guardar). */
  function baseNueva_() {
    return { 'FECHA REGISTRO': Utilities.formatDate(new Date(), ZONA, 'dd/MM/yyyy HH:mm') };
  }

  function ocultarSecretos_(elementos, puedeVerSecretos) {
    if (puedeVerSecretos) return elementos;
    return elementos.map((e) => (e.secreto && e.valor ? Object.assign({}, e, { valor: '', valorOculto: true }) : e));
  }

  /**
   * Contexto de una edición: `parte` 'LINEA' edita solo la línea del registro (Editar línea, 8-oct); si no, lo que es el
   * registro (equipo o línea sola). lineaEnEquipo: la línea está en un NUCO.
   */
  function contextoEdicion_(base, parte, enPanel) {
    const conLinea = !!(LineasUtil.txt(base['NUMERO TELEFONO']) || LineasUtil.txt(base['NUMERO SIM']));
    const deEquipo = !!LineasRepo.TIPOS_CON_EQUIPO[texto_(base['TIPO']).toUpperCase()];
    const soloLinea = String(parte || '').toUpperCase() === 'LINEA' && conLinea;
    return { nuevo: false, parte: soloLinea ? 'LINEA' : null, lineaEnEquipo: soloLinea && deEquipo, base: base, enPanel: !!enPanel };
  }

  /**
   * Corregir equipo o Corregir línea de un equipo con su renglón abierto en el panel de Pau (pendiente 3.15): su estatus lo
   * cambia el panel. Corregir línea también (auditoría del 23-oct: la línea del equipo en el panel se mandaba a cancelación
   * por fuera del panel), como Vincular, Cambiar y Desvincular (cambio 39).
   */
  function equipoEnPanel_(fila, base) {
    if (!LineasRepo.TIPOS_CON_EQUIPO[texto_(base['TIPO']).toUpperCase()]) return false;
    return LineasResguardos.enPanel(fila);
  }

  /** Formulario para el cliente: alta (id vacío) o edición. */
  function formulario(id, usuario, puedeVerSecretos, parte) {
    const fila = id ? LineasRepo.leerRegistroObligatorio(id, 'el registro') : null;
    const base = fila ? baseDeFila_(fila) : baseNueva_();
    const ctx = fila ? contextoEdicion_(base, parte, equipoEnPanel_(fila, base)) : { nuevo: true, parte: parte };
    // Agregar línea: los NUCO a los que se le puede vincular (se leen solo aquí; al guardar se revisan otra vez)
    if (!fila && parteDe_(ctx, '') === 'LINEA') ctx.equiposSinLinea = equiposSinLinea_().map((x) => x.nuco);
    // Agregar equipo: las líneas sueltas DISPONIBLE que se le pueden vincular (al guardar se revisan otra vez)
    if (!fila && parteDe_(ctx, '') === 'EQUIPO') {
      const filas = LineasDatos.leerTabla(LineasRepo.TAB.LINEAS);
      ctx.lineasSueltas = lineasSueltas_(filas).map((x) => x.numero);
      ctx.nucoSiguiente = nucoSiguiente_(filas);
    }
    const tipo = texto_(base['TIPO']).toUpperCase();
    // La línea en USO del equipo con el adendum vencido: si el equipo sale del inventario, se pregunta cómo se cancela
    const lineaVencida = !!fila && !ctx.parte && texto_(base['ESTATUS LINEA']).toUpperCase() === 'USO' && LineasResguardos.lineaVencida(fila);
    return { nuevo: ctx.nuevo, parte: parteDe_(ctx, tipo), tipo: tipo, lineaVencida: lineaVencida, historico: TIPOS_HISTORICOS.indexOf(tipo) >= 0 || !!ctx.lineaEnEquipo ||
      (!ctx.nuevo && !ctx.parte && !!LineasRepo.TIPOS_CON_EQUIPO[tipo] && !!(LineasUtil.txt(base['NUMERO TELEFONO']) || LineasUtil.txt(base['NUMERO SIM']))), estatusLinea: texto_(base['ESTATUS LINEA']).toUpperCase(),
      // A USO sin responsable vigente, la pantalla abre la Responsiva al guardar (pendiente 2.55)
      conResponsable: !!fila && responsableVigente_(base),
      elementos: ocultarSecretos_(elementos_(base, LineasRepo.catalogos(), usuario, ctx), puedeVerSecretos) };
  }

  // ---------------- Valid_If ----------------

  const mayusSinAcentos_ = (v) => v === v.toUpperCase() && !/[ÁÉÍÓÚ]/.test(v);

  function valida_(codigo, valor, valores, e, ctx) {
    switch (codigo) {
      case 'MAYUS': return mayusSinAcentos_(valor);
      case 'NUCO': return /^\d+$/.test(valor) && !ctx.nucoRepetido(valor);
      // Sin TIPO que elegir (se asigna solo, 4-oct): lo vacío o "NO APLICA" ya no se pide por TIPO; se guarda en blanco
      case 'TELEFONO': return valor === NO_APLICA || !ctx.telefonoRepetido(valor);
      case 'EQUIPO': return valor !== NO_APLICA;
      case 'PIN_WA': return valor === NO_APLICA || valor.length <= 13;
      case 'PIN_EQ': return valor === NO_APLICA || valor.length <= 6;
      case 'CUENTA': return true;
      case 'COMENTARIOS': return valor.length > 3;
      case 'ACCESORIOS': return valor.split(',').map((x) => x.trim().toUpperCase()).filter(Boolean).every((x) => ACCESORIOS_VALIDOS.indexOf(x) >= 0);
      case 'LISTA': return (e.opciones || []).map((o) => String(o).toUpperCase()).indexOf(valor.toUpperCase()) >= 0;
      default: return true;
    }
  }

  /**
   * Aplica Editable_If, Reset_If e Initial value y valida como el AppSheet.
   * Regresa { valores (por columna), errores }.
   */
  function resolver_(elementos, base, enviados, ctx) {
    const valores = Object.assign({}, base);
    // 1) TIPO primero (casi todo depende de él); luego el resto en orden del formulario
    const orden = elementos.filter((e) => e.tipo === 'campo');
    const tomar = (e) => {
      if (e.soloLectura || e.control === 'calculado') return;
      if (e.valorOculto && !texto_(enviados[e.columna])) return; // secreto sin permiso: se conserva
      if (!cumple_(e.editable, valores, ctx)) return;
      if (Object.prototype.hasOwnProperty.call(enviados, e.columna)) valores[e.columna] = texto_(enviados[e.columna]);
    };
    const campoTipo = orden.filter((e) => e.columna === 'TIPO')[0];
    if (campoTipo) tomar(campoTipo); // las acciones masivas no traen TIPO
    // Una pestaña abierta antes del 12-oct todavía manda LINEA BASICA: ahora se llama SIM BASICO (pendiente 2.35)
    if (texto_(valores['TIPO']).toUpperCase() === 'LINEA BASICA') valores['TIPO'] = 'SIM BASICO';
    const tipo = texto_(valores['TIPO']).toUpperCase();
    orden.forEach((e) => { if (e.columna !== 'TIPO') tomar(e); });
    // 2) Reset_If
    const tipoCambio = ctx.nuevo || texto_(base['TIPO']).toUpperCase() !== tipo;
    orden.forEach((e) => {
      if (!e.reset || !cumple_(e.reset.cuando, valores, ctx)) return;
      if (e.reset.soloCambioTipo && !tipoCambio) return;
      valores[e.columna] = e.reset.copiar ? texto_(valores[e.reset.copiar]) : e.reset.valor;
    });
    // 3) Obligatorios visibles y Valid_If (solo con valor)
    const errores = [];
    orden.forEach((e) => {
      if (e.soloLectura || e.control === 'calculado' || e.valorOculto) return;
      if (!cumple_(e.mostrar, valores, ctx)) return;
      const valor = texto_(valores[e.columna]);
      if (!valor) { if (cumple_(e.requerido, valores, ctx)) errores.push(e.etiqueta + ' es obligatorio'); return; }
      if (e.control === 'lista' && !e.valida && e.opciones && e.opciones.map((o) => String(o).toUpperCase()).indexOf(valor.toUpperCase()) < 0) {
        errores.push(e.etiqueta + ': ' + MENSAJES.LISTA);
        return;
      }
      // Un valor viejo que no se tocó no se vuelve a validar (p. ej. un estatus de antes del 30-sep en una edición)
      if (e.validaSiCambia && valor.toUpperCase() === texto_(base[e.columna]).toUpperCase()) return;
      if (e.valida && !valida_(e.valida, valor, valores, e, ctx)) errores.push(e.etiqueta + ': ' + MENSAJES[e.valida]);
    });
    return { valores: valores, errores: errores };
  }

  // ---------------- Guardar ----------------

  /** Columnas que se escriben en la hoja (las del formulario, sin las calculadas). */
  function columnasEscribibles_(elementos) {
    return elementos.filter((e) => e.tipo === 'campo' && e.control !== 'calculado' && e.control !== 'adicionales' && !e.soloLectura &&
      e.columna.charAt(0) !== '_').map((e) => e.columna);
  }

  function contextoValidacion_(id, nuevo, permitirLineaSola) {
    const filas = LineasDatos.leerTabla(LineasRepo.TAB.LINEAS);
    const otros = filas.filter((f) => texto_(f['ID']) !== texto_(id));
    const esLineaSola = (f) => !LineasRepo.TIPOS_CON_EQUIPO[texto_(LineasUtil.col(f, 'TIPO')).toUpperCase()];
    return {
      nuevo: nuevo,
      nucoRepetido: (nuco) => otros.some((f) => texto_(LineasUtil.col(f, 'NUCO')).replace(/^0+/, '') === String(nuco).replace(/^0+/, '')),
      // Una línea CANCELADA no aparta su número (en la hoja vieja se borraba al cancelar; en las nuevas lo conserva). Al
      // ponerle línea a un equipo, una línea sola con ese número no cuenta: es la que se le pone
      telefonoRepetido: (num) => otros.some((f) => texto_(LineasUtil.col(f, 'NUMERO TELEFONO')) === num &&
        texto_(LineasUtil.col(f, 'ESTATUS LINEA')).toUpperCase() !== 'CANCELADA' && !(permitirLineaSola && esLineaSola(f))),
    };
  }

  /** Convierte a los tipos de la hoja (Date, número) los valores del formulario. */
  function aHoja_(elementos, valores) {
    const salida = {};
    columnasEscribibles_(elementos).forEach((c) => {
      const e = elementos.filter((x) => x.columna === c)[0];
      let v = valores[c] === undefined ? '' : valores[c];
      if (e.control === 'fecha' && v) { const d = new Date(v + 'T12:00:00'); v = isNaN(d) ? v : new Date(d.getFullYear(), d.getMonth(), d.getDate()); }
      if ((e.control === 'numero') && v !== '' && !isNaN(Number(v))) v = Number(v);
      if (e.control === 'multi') v = String(v).split(',').map((x) => x.trim()).filter(Boolean).join(' , ');
      salida[c] = v;
    });
    return salida;
  }

  /** NUCO homologado: siempre a 4 dígitos ("5" → "0005"). */
  function homologarNuco_(valores) {
    if (valores.NUCO !== undefined && valores.NUCO !== null && valores.NUCO !== '') valores.NUCO = LineasUtil.nucoVisible(valores.NUCO);
    return valores;
  }

  /**
   * Datos de la persona que solo «Mandar a resguardo» deja en blanco (usuario, 4-oct; LineasResguardos.CAMPOS_PERSONA).
   * "NO APLICA" no cuenta como blanco: lo pone el TIPO (módem, banda ancha, línea).
   */
  const PERSONA_SOLO_RESGUARDO = ['NO EMPLEADO', 'RESPONSABLE', 'PUESTO', 'JEFE DIRECTO', 'DIRECTOR', 'PIN WHATSAPP', 'PIN EQUIPO', 'CUENTA GOOGLE']
    .concat(ORDEN_ADICIONALES.reduce((a, n) => a.concat(['NO EMPLEADO ' + n + ' RESPONSABLE', 'NOMBRE ' + n + ' RESPONSABLE']), []));
  const enBlanco_ = (v) => ['', 'N/A', 'NA', 'N / A', '-'].indexOf(texto_(v).trim().toUpperCase()) >= 0;
  /**
   * Lo que era la pestaña Responsable: Corregir equipo ya no lo trae ni lo acepta (usuario, 16-oct; pendiente 2.50). La
   * persona del equipo solo cambia con la Responsiva (LineasAcciones.responsiva) y su ubicación al guardarlo, con Mandar a
   * resguardo.
   */
  const PERSONA_SOLO_RESPONSIVA = ['NO EMPLEADO', 'RESPONSABLE', 'PUESTO', 'DEPARTAMENTO', 'AREA', 'SEDE', 'OFICINA / DESARROLLO', 'JEFE DIRECTO',
    'DIRECTOR', 'CUENTA GOOGLE'].concat(ORDEN_ADICIONALES.reduce((a, n) => a.concat(['NO EMPLEADO ' + n + ' RESPONSABLE', 'NOMBRE ' + n + ' RESPONSABLE']), []));

  /** Responsable vigente: la asignación es de una persona y tiene RESPONSABLE (usuario, 21-oct; pendiente 2.55). */
  const responsableVigente_ = (base) => texto_(base['TIPO ASIGNACION']).toUpperCase() === 'PERSONA' && !enBlanco_(base['RESPONSABLE']);

  /**
   * Corregir equipo: truena si llega otra persona (una pestaña abierta antes del 16-oct la manda). Regresa true si pide
   * USO para un equipo sin responsable vigente (usuario, 21-oct; pendiente 2.55): el estatus no cambia aquí, lo pasa a
   * USO la Responsiva obligatoria que la pantalla abre al guardar. Con responsable vigente, a USO se guarda directo.
   */
  function exigirSinPersona_(base, enviados) {
    const cambia = PERSONA_SOLO_RESPONSIVA.filter((c) => Object.prototype.hasOwnProperty.call(enviados, c) &&
      texto_(enviados[c]).toUpperCase() !== texto_(base[c]).toUpperCase());
    if (cambia.length) throw new Error(cambia.join(', ') + ': la persona se cambia con «Responsiva».');
    const estatus = texto_(enviados['ESTATUS EQUIPO']).toUpperCase();
    return estatus === 'USO' && texto_(base['ESTATUS EQUIPO']).toUpperCase() !== 'USO' && !responsableVigente_(base);
  }

  /** Un solo COMENTARIO obligatorio en cada acción (plan §5.2): el del alta o el de la corrección. */
  function comentarioObligatorio_(datos, que) {
    const c = texto_(datos && (datos.comentario || datos.motivo));
    if (c.length <= 3) throw new Error('Escribe el comentario: ' + que + ' (queda en el historial).');
    return c;
  }

  function crear(datos, usuario) {
    const comentario = comentarioObligatorio_(datos, 'de dónde sale este registro');
    LineasUtil.exigirPinEquipo(datos);
    const enviados = (datos && datos.valores) || datos || {};
    // Agregar equipo o Agregar línea (usuario, 4-oct): el TIPO no se elige, se asigna solo
    const parte = parteDe_({ parte: (datos && datos.parte) || 'EQUIPO' }, '');
    const ctx = Object.assign(contextoValidacion_(null, true), { parte: parte });
    const elementos = elementos_(baseNueva_(), LineasRepo.catalogos(), usuario, ctx);
    const r = resolver_(elementos, baseNueva_(), enviados, ctx);
    if (r.errores.length) throw new Error(r.errores.slice(0, 8).join(' · '));
    const valores = homologarNuco_(aHoja_(elementos, r.valores));
    if (parte === 'LINEA' && !LineasUtil.txt(valores['NUMERO TELEFONO']) && !LineasUtil.txt(valores['NUMERO SIM'])) {
      throw new Error('Escribe el número o la SIM de la línea.');
    }
    if (parte === 'LINEA') {
      // Agregar línea (usuario, 8-oct): en un equipo, se le pone al equipo; sola, su estatus sale de lo capturado
      if (texto_(r.valores[VINCULAR]).toUpperCase() === 'TRUE') return crearLineaEnEquipo_(r.valores, valores, comentario, datos, usuario);
      valores['ESTATUS LINEA'] = estatusAltaLinea_(r.valores, null);
    }
    // Agregar equipo con una línea que ya existe (usuario, 13-oct): el equipo se da de alta sin línea y luego se le vincula
    // como con «Vincular línea» (antes de escribir se revisa que se pueda)
    const vinculada = parte === 'EQUIPO' && texto_(r.valores[VINCULAR_LINEA]).toUpperCase() === 'TRUE'
      ? lineaParaVincular_(r.valores[LINEA_VINCULAR], valores) : null;
    if (vinculada) COLUMNAS_LINEA_NUEVA.forEach((c) => { valores[c] = ''; });
    valores.TIPO = tipoAutomatico_(parte, valores, '');
    // El ID del registro lo pone agregarRegistro (el del equipo o el de la línea)
    const ahora = new Date();
    valores.ID = '';
    valores['FECHA REGISTRO'] = ahora;
    let tocados = [];
    LineasDatos.conCandado(() => {
      const alta = LineasRepo.agregarRegistro(valores);
      // El bot CAMBIOS TELEFONIA es UPDATES_ONLY: un alta no deja filas en la bitácora del AppSheet
      LineasRepo.registrarMovimiento('ALTA', { motivo: comentario, ticket: texto_(datos && datos.ticket) }, usuario, ahora, {
        refs: [valores.ID].concat((alta && alta.refs) || []), nuco: valores.NUCO, numero: valores['NUMERO TELEFONO'], antes: {}, despues: valores, detalle: {},
      });
      // La línea elegida, con la misma escritura y el mismo movimiento que «Vincular línea» (ASIGNAR_LINEA)
      if (vinculada) tocados = LineasAcciones.aplicarVinculo(valores.ID, vinculada.id, '', comentario, texto_(datos && datos.ticket), usuario, ahora).tocados;
    });
    LineasNotificaciones.revisarPronto(); // si el adendum ya vence esta semana, el aviso sale en la siguiente consulta
    return { id: valores.ID, filas: LineasRepo.refrescarIndice([valores.ID].concat(tocados, vinculada ? [vinculada.id] : [])) };
  }

  /**
   * La línea suelta DISPONIBLE que se le vincula a un equipo nuevo, por su número; el equipo tiene que quedar en USO o en
   * RESGUARDO, como en «Vincular línea». Truena antes de escribir si no se puede.
   */
  function lineaParaVincular_(numero, valores) {
    const num = LineasUtil.txt(numero);
    const l = lineasSueltas_().filter((x) => LineasUtil.digitos(x.numero) === LineasUtil.digitos(num))[0];
    if (!num || !l) throw new Error('Línea ' + (num || '—') + ': elige una línea suelta y DISPONIBLE.');
    const estatus = texto_(valores['ESTATUS EQUIPO']).toUpperCase();
    if (ESTATUS_VINCULABLE.indexOf(estatus) < 0) {
      throw new Error('El equipo queda en ' + (estatus || 'blanco') + ': la línea se vincula a un equipo en USO o en RESGUARDO.');
    }
    return l;
  }

  /** Columnas de la línea y de su adendum que se le ponen al equipo al vincularla en el alta. */
  const COLUMNAS_LINEA_ALTA = ['NUMERO TELEFONO', 'NUMERO SIM', 'TIPO DE LINEA', 'COMPAÑIA', 'RAZON SOCIAL', 'COSTO PLAN', 'INICIO PLAN', 'FIN PLAN'];

  /**
   * Agregar línea vinculada a un equipo (usuario, 8-oct): la línea se crea y queda con el equipo, en su asignación (la
   * misma escritura que ponerle línea a un equipo en Editar: LineasEscritura.lineaParaEquipo_). El responsable es el del
   * equipo y su estatus lo sigue: USO si está en uso, DISPONIBLE si está guardado (opción A; lo pone la escritura).
   * Regresa { id: el del equipo, filas }.
   */
  function crearLineaEnEquipo_(enviados, valores, comentario, datos, usuario) {
    const nuco = LineasUtil.nucoVisible(enviados[NUCO_VINCULAR]) || '';
    const ahora = new Date();
    let id = null;
    LineasDatos.conCandado(() => {
      const eq = equiposSinLinea_().filter((x) => x.nuco === nuco)[0];
      if (!eq) throw new Error('NUCO ' + (nuco || '—') + ': elige un equipo en uso o en resguardo y sin línea.');
      const fila = LineasRepo.leerRegistroObligatorio(eq.id, 'el equipo');
      const cambios = {};
      COLUMNAS_LINEA_ALTA.forEach((c) => { if (valores[c] !== undefined && valores[c] !== null && valores[c] !== '') cambios[c] = valores[c]; });
      const guardado = LineasRepo.guardarCambiosRegistro(fila, cambios, usuario, ahora);
      id = eq.id;
      LineasRepo.registrarMovimiento('ALTA', { motivo: comentario, ticket: texto_(datos && datos.ticket) }, usuario, ahora, {
        refs: [id].concat(guardado.refs || []), nuco: nuco, numero: cambios['NUMERO TELEFONO'] || '', antes: {}, despues: cambios,
        detalle: { vinculadaA: 'NUCO ' + nuco, cambios: guardado.campos },
      });
    });
    LineasNotificaciones.revisarPronto();
    return { id: id, filas: LineasRepo.refrescarIndice([id]) };
  }

  function editar(id, datos, usuario, puedeVerSecretos) {
    LineasUtil.exigirPinEquipo(datos);
    const enviados = (datos && datos.valores) || datos || {};
    const resultado = LineasDatos.conCandado(() => {
      const fila = LineasRepo.leerRegistroObligatorio(id, 'el registro');
      const base = baseDeFila_(fila);
      // Editar línea (datos.parte = 'LINEA') o lo que es el registro
      const edicion = contextoEdicion_(base, datos && datos.parte, equipoEnPanel_(fila, base));
      const parte = parteDe_(edicion, base['TIPO']);
      // En el panel de Pau el estatus no se corrige aquí (pendiente 3.15); los demás datos sí
      if (edicion.enPanel && Object.prototype.hasOwnProperty.call(enviados, 'ESTATUS EQUIPO') &&
        texto_(enviados['ESTATUS EQUIPO']).toUpperCase() !== texto_(base['ESTATUS EQUIPO']).toUpperCase()) {
        throw new Error('NUCO ' + (LineasUtil.nucoVisible(base['NUCO']) || '') + ' está en Resguardos y cancelaciones: su estatus lo cambia el panel.');
      }
      // Ni el de su línea (Corregir línea; auditoría del 23-oct)
      if (edicion.enPanel && Object.prototype.hasOwnProperty.call(enviados, 'ESTATUS LINEA') &&
        texto_(enviados['ESTATUS LINEA']).toUpperCase() !== texto_(base['ESTATUS LINEA']).toUpperCase()) {
        throw new Error('NUCO ' + (LineasUtil.nucoVisible(base['NUCO']) || '') + ' está en Resguardos y cancelaciones: el estatus de su línea lo cambia el panel.');
      }
      // A USO sin responsable: se guardan las demás correcciones y el estatus se queda (lo cambia la Responsiva)
      const pideResponsiva = parte === 'EQUIPO' && exigirSinPersona_(base, enviados);
      const pedidos = pideResponsiva ? Object.assign({}, enviados) : enviados;
      if (pideResponsiva) delete pedidos['ESTATUS EQUIPO'];
      // A un equipo sin línea se le puede poner una línea sola que ya existe: su número no cuenta como repetido
      const sinLinea = parte === 'EQUIPO' && !LineasUtil.txt(base['NUMERO TELEFONO']) && !LineasUtil.txt(base['NUMERO SIM']);
      const ctx = Object.assign(contextoValidacion_(id, false, sinLinea), edicion, { parte: parte });
      const elementos = elementos_(base, LineasRepo.catalogos(), usuario, ctx)
        .map((e) => (e.secreto && !puedeVerSecretos ? Object.assign({}, e, { valorOculto: true }) : e));
      const r = resolver_(elementos, base, pedidos, ctx);
      if (r.errores.length) throw new Error(r.errores.slice(0, 8).join(' · '));
      const valores = homologarNuco_(aHoja_(elementos, r.valores));
      if (LineasUtil.bloqueoSinPatron(datos) && 'PATRON' in valores) valores['PATRON'] = '';
      // Solo lo que cambió (las fechas sin cambio se comparan por texto para no reescribirlas)
      const cambios = {};
      Object.keys(valores).forEach((c) => {
        const antes = base[c] === undefined ? '' : base[c];
        const despues = valores[c] instanceof Date ? Utilities.formatDate(valores[c], ZONA, 'yyyy-MM-dd') : texto_(valores[c]);
        if (texto_(antes) !== despues) cambios[c] = valores[c];
      });
      // Un equipo con TIPO DE EQUIPO en blanco muestra el que dice su TIPO: si se queda igual, no es un cambio
      if ('TIPO DE EQUIPO' in cambios && texto_(cambios['TIPO DE EQUIPO']).toUpperCase() === tipoEquipoDe_(base)) delete cambios['TIPO DE EQUIPO'];
      // El TIPO elegido en Corregir equipo: al tipo de equipo y al de su línea (usuario, 1-dic)
      if (parte === 'EQUIPO' && TIPO_CORREGIR in r.valores) Object.assign(cambios, tipoCorregido_(r.valores[TIPO_CORREGIR], base, valores));
      // Los datos de la persona solo quedan en blanco al mandar a resguardo (usuario, 4-oct): aquí no se vacían
      const vacios = PERSONA_SOLO_RESGUARDO.filter((c) => !enBlanco_(base[c]) && c in cambios && enBlanco_(valores[c]));
      if (vacios.length) throw new Error(vacios.join(', ') + ': no se deja en blanco al corregir; solo «Mandar a resguardo» lo deja en blanco.');
      // Solo pedía USO: no hay nada que guardar aquí
      if (pideResponsiva && !Object.keys(cambios).length) return { guardado: { campos: [] }, lineaAlPanel: null, responsiva: true };
      // Editar es corregir un dato mal capturado: siempre con su comentario (qué se corrigió y por qué), §5.2
      const motivo = comentarioObligatorio_(datos, 'qué se corrigió y por qué');
      // RESGUARDO, PARA VENTA y PARA DESECHO del equipo, y EN PROCESO DE CANCELACION y CANCELADA de la línea (usuario,
      // 8-oct): se cambian aquí si la pantalla avisó que no entran al panel de Resguardos y cancelaciones y se confirmó
      // (datos.sinPanel); quedan en el historial. Al panel se llega con «Mandar a resguardo» y «Mandar a cancelación»
      const sinPanel = !!(datos && datos.sinPanel);
      const estatusEquipo = texto_(valores['ESTATUS EQUIPO']).toUpperCase();
      const estatusLinea = texto_(valores['ESTATUS LINEA']).toUpperCase();
      if (!sinPanel) {
        if ('ESTATUS EQUIPO' in cambios) exigirFormularioResguardo_(base.TIPO, base['ESTATUS EQUIPO'], valores['ESTATUS EQUIPO']);
        if ('ESTATUS LINEA' in cambios && ESTATUS_LINEA_PANEL.indexOf(estatusLinea) >= 0) {
          throw new Error('La línea a ' + estatusLinea + ': confirma el aviso (no entra a Resguardos y cancelaciones) o usa «Mandar a cancelación».');
        }
      }
      // El equipo que se guarda (sin persona) se lleva su línea en uso: queda DISPONIBLE, como en el alta (opción A)
      const aGuardado = 'ESTATUS EQUIPO' in cambios && LineasResguardos.ESTATUS_EQUIPO_RESGUARDO.indexOf(estatusEquipo) >= 0;
      if (sinPanel && aGuardado && !('ESTATUS LINEA' in cambios) && texto_(base['ESTATUS LINEA']).toUpperCase() === 'USO') {
        cambios['ESTATUS LINEA'] = 'DISPONIBLE';
      }
      // Y al revés (usuario, 13-oct): el equipo guardado que pasa a USO se lleva su línea DISPONIBLE, que queda en USO.
      // Antes la línea se quedaba en la asignación de resguardo y se separaba del equipo
      const aUso = 'ESTATUS EQUIPO' in cambios && estatusEquipo === 'USO';
      const lineaConEquipo = parte === 'EQUIPO' && !!texto_(base['NUMERO TELEFONO']);
      // El equipo que sale del inventario (usuario, 16-oct; pendiente 2.50): su línea en USO queda DISPONIBLE, sola; con el
      // adendum vencido va a cancelación y quien captura eligió si pasa por el panel de Resguardos y cancelaciones
      const lineaSale = lineaSaleDelEquipo_(parte === 'EQUIPO' && 'ESTATUS EQUIPO' in cambios && ESTATUS_EQUIPO_FINAL.indexOf(estatusEquipo) >= 0 &&
        lineaConEquipo && !('ESTATUS LINEA' in cambios) && texto_(base['ESTATUS LINEA']).toUpperCase() === 'USO', fila, datos);
      if (lineaSale) cambios['ESTATUS LINEA'] = lineaSale.estatus;
      if (aUso && lineaConEquipo && !('ESTATUS LINEA' in cambios) && ['DISPONIBLE', 'RESGUARDO'].indexOf(texto_(base['ESTATUS LINEA']).toUpperCase()) >= 0) {
        cambios['ESTATUS LINEA'] = 'USO';
      }
      // Línea sola (usuario, 8-oct): «Quitar responsable» la deja DISPONIBLE; con un responsable nuevo pasa a USO; en USO
      // lleva responsable
      const lineaSola = parte === 'LINEA' && !edicion.lineaEnEquipo;
      const quitar = lineaSola && texto_(r.valores[QUITAR_RESPONSABLE]).toUpperCase() === 'TRUE';
      if (lineaSola && ESTATUS_LINEA_PANEL.indexOf(estatusLinea) < 0) {
        if (quitar) cambios['ESTATUS LINEA'] = 'DISPONIBLE';
        else if (!texto_(base['RESPONSABLE']) && texto_(valores['RESPONSABLE']) && estatusLinea === 'DISPONIBLE') cambios['ESTATUS LINEA'] = 'USO';
        const final = texto_('ESTATUS LINEA' in cambios ? cambios['ESTATUS LINEA'] : base['ESTATUS LINEA']).toUpperCase();
        if (final === 'USO' && !quitar && !texto_(valores['RESPONSABLE'])) {
          throw new Error('Una línea en USO lleva responsable: escríbelo o pon la línea DISPONIBLE.');
        }
      }
      // Cambio de número (usuario, 8-oct): CAMBIO DE NUMERO es otro número de la misma línea («Números de esta línea»);
      // CORRECCION DE CAPTURA, un dato mal escrito (solo Edición en el historial)
      const cambioDeNumero = 'NUMERO TELEFONO' in cambios && !!texto_(base['NUMERO TELEFONO']) &&
        texto_(r.valores[CAMBIO_NUMERO]).toUpperCase() === MOTIVO_CAMBIO_NUMERO;
      // Una línea en Cancelaciones no cambia de estatus aquí: la retira Pau (pendiente 3.12)
      if ('ESTATUS LINEA' in cambios) LineasResguardos.exigirSinCancelacion(fila);
      const antes = LineasRepo.convertirRegistro(fila);
      // corregir: cambiar a la persona aquí es corregir el dato en la misma asignación (usuario, 4-oct); pasar el equipo a
      // otra persona es la Responsiva (pendiente 2.49)
      const guardado = LineasRepo.guardarCambiosRegistro(fila, cambios, usuario, new Date(), { corregir: true });
      LineasRepo.registrarMovimiento(cambioDeNumero ? LineasRepo.ACCION_CAMBIO_NUMERO : 'EDICION', { motivo: motivo, ticket: texto_(datos && datos.ticket) }, usuario, new Date(), {
        refs: [id].concat(guardado.refs || []), nuco: valores.NUCO, numero: valores['NUMERO TELEFONO'], antes: antes, despues: cambios,
        detalle: { idsCambios: guardado.idsCambios, idsReasignacion: guardado.idReasignacion ? [guardado.idReasignacion] : [], cambios: guardado.campos,
          sinPanel: sinPanel || undefined },
      });
      // La línea nueva que se le puso al equipo sin línea: su alta en el historial (sin columna FECHA DE ALTA; pendiente 2.51)
      (guardado.altas || []).forEach((idLinea) => {
        const despues = {};
        COLUMNAS_LINEA_ALTA.forEach((c) => { if (c in cambios) despues[c] = cambios[c]; });
        LineasRepo.registrarMovimiento('ALTA', { motivo: motivo, ticket: texto_(datos && datos.ticket) }, usuario, new Date(), {
          refs: [idLinea], nuco: valores.NUCO, numero: valores['NUMERO TELEFONO'], antes: {}, despues: despues,
          detalle: { vinculadaA: 'NUCO ' + (LineasUtil.nucoVisible(base['NUCO']) || '') },
        });
      });
      // CANCELADA directo: queda en el historial como cancelación (usuario, 16-oct; pendiente 2.50)
      if (lineaSale && lineaSale.estatus === LineasResguardos.LINEA_SIN_PANEL) {
        LineasResguardos.registrarCancelacionDirecta(fila, texto_(base['ID LINEA']), motivo, texto_(datos && datos.ticket), usuario, new Date());
      }
      return { guardado: guardado, lineaAlPanel: lineaSale && lineaSale.alPanel ? texto_(base['ID LINEA']) : null, motivo: motivo,
        nuco: LineasUtil.nucoVisible(base['NUCO']) || '', responsiva: pideResponsiva };
    });
    // La línea que va al panel ya quedó sola: entra a la bandeja como con «Mandar a cancelación», desde su propio registro
    if (resultado.lineaAlPanel) {
      LineasResguardos.mandarCancelacion([resultado.lineaAlPanel], { comentario: resultado.motivo, ticket: texto_(datos && datos.ticket) }, usuario,
        { motivoDelAdendum: true, nucos: { [resultado.lineaAlPanel]: resultado.nuco } });
    }
    // responsiva: la pantalla abre la Responsiva obligatoria, que pasa el equipo a USO (pendiente 2.55)
    return { id: id, cambios: resultado.guardado.campos, responsiva: !!resultado.responsiva,
      filas: LineasRepo.refrescarIndice([id].concat(resultado.lineaAlPanel ? [resultado.lineaAlPanel] : [])) };
  }

  /**
   * Estatus de la línea en USO del equipo que sale del inventario: DISPONIBLE; con el adendum vencido, a cancelación. Al
   * panel: DISPONIBLE aquí y luego «Mandar a cancelación» con su registro ya suelto (así la bandeja la encuentra al
   * confirmarla); directo: LineasResguardos.LINEA_SIN_PANEL. Regresa null si no aplica, o { estatus, alPanel }.
   */
  function lineaSaleDelEquipo_(aplica, fila, datos) {
    if (!aplica) return null;
    if (!LineasResguardos.lineaVencida(fila)) return { estatus: 'DISPONIBLE', alPanel: false };
    const como = texto_(datos && datos.cancelacionLinea).toUpperCase();
    if (como === CANCELACION_PANEL) return { estatus: 'DISPONIBLE', alPanel: true };
    if (como === CANCELACION_DIRECTA) return { estatus: LineasResguardos.LINEA_SIN_PANEL, alPanel: false };
    throw new Error('Línea ' + texto_(LineasUtil.col(fila, 'NUMERO TELEFONO')) + ': su adendum venció; elige si va al panel de Resguardos y cancelaciones.');
  }

  /**
   * RESGUARDO, PARA VENTA y PARA DESECHO siguen la lógica de "Mandar a resguardo" (pedido del
   * usuario, 30-sep): los datos de la persona quedan en blanco y se eligen departamento, sede, oficina y el estatus de la
   * línea. Por eso un equipo no llega a esos estatus por el cambio rápido ni por la edición directa: la ficha abre el
   * formulario de resguardo (LineasResguardos).
   */
  function exigirFormularioResguardo_(tipo, estatusAntes, estatusNuevo) {
    const nuevo = texto_(estatusNuevo).trim().toUpperCase();
    if (!LineasRepo.TIPOS_CON_EQUIPO[texto_(tipo).trim().toUpperCase()]) return;
    if (LineasResguardos.ESTATUS_EQUIPO_RESGUARDO.indexOf(nuevo) < 0 || nuevo === texto_(estatusAntes).trim().toUpperCase()) return;
    throw new Error('Para pasar el equipo a ' + nuevo + ' usa «Mandar a resguardo»: ' +
      'ese formulario cierra la asignación de la persona y pide departamento, sede y oficina.');
  }

  // «Cambiar estatus» se quitó (usuario, 4-oct): los estatus se cambian en Editar (ver editar y la pantalla)

  // ---------------- Acciones masivas de equipos (pedido del área, 29-sep) ----------------
  //
  // Uno o varios equipos: reasignar. Cada equipo deja su movimiento REASIGNACION con el comentario. Sin acciones
  // masivas en la pantalla (usuario, 4-oct; sigue apagada el 16-oct, pendiente 2.49): de uno en uno es la Responsiva
  // (LineasAcciones.responsiva).

  const MASIVAS = {
    // "Mandar a resguardo" vive en LineasResguardos (datos por NUCO, persona en blanco y bandeja de Pau), 30-sep
    // Al reasignar, el equipo queda en USO: el estatus no se elige (decisión del usuario D5.1, 3-oct; el 29-sep era
    // RESGUARDO). Si su línea estaba DISPONIBLE, también pasa a USO: se entrega con el equipo (plan §5.3)
    REASIGNAR: { titulo: 'Reasignar equipos', texto: 'Reasignar', estatusEquipo: 'USO', lineaDisponibleAUso: true, movimiento: 'REASIGNACION' },
    // "Cancelar equipos" se quitó el 30-sep: los equipos no se cancelan, solo las líneas (reunión con Líneas)
  };
  const MASIVA_MINIMO = 1; // Reasignar también con un solo equipo (barra de selección tipo Drive, 30-sep)
  const MASIVA_MAXIMO = 150; // cada equipo son ~4 escrituras: que quepa en el límite de 6 min de Apps Script
  const COLS_REASIGNAR = ['NO EMPLEADO', 'RESPONSABLE', 'PUESTO', 'DEPARTAMENTO'];
  /** Reasignar pide a la persona. */
  const conResponsable_ = (clave) => clave === 'REASIGNAR';

  function masiva_(accion) {
    const cfg = MASIVAS[String(accion || '').toUpperCase()];
    if (!cfg) throw new Error('Acción masiva desconocida: ' + accion);
    return cfg;
  }

  /**
   * Campos del formulario de la acción. Reasignar usa los mismos campos, listas y autollenado del colaborador que
   * "Editar equipo" (se toman de elementos_), editables siempre porque aquí no hay TIPO.
   */
  function elementosMasivos_(accion, catalogos, usuario) {
    const salida = [];
    if (conResponsable_(accion)) {
      const base = elementos_({}, catalogos, usuario, { nuevo: false });
      const de = (c) => Object.assign({}, base.filter((e) => e.columna === c)[0], { etiqueta: c, editable: 'SIEMPRE', valor: '' });
      salida.push({ tipo: 'titulo', texto: 'NUEVO RESPONSABLE', icono: 'user-round-check' });
      COLS_REASIGNAR.forEach((c) => salida.push(Object.assign(de(c), c === 'RESPONSABLE' ? { requerido: 'SIEMPRE' } : {})));
    }
    // Un solo COMENTARIO obligatorio y el TICKET opcional en cada acción (plan §5.2 y D-I2)
    salida.push({ tipo: 'titulo', texto: 'COMENTARIO', icono: 'message-square-text' });
    salida.push(campo_('_MOTIVO', 'COMENTARIO (queda en el historial de cada uno)', 'area', { requerido: 'SIEMPRE', valida: 'COMENTARIOS' }));
    salida.push(campo_('_TICKET', 'TICKET O ASUNTO DEL CORREO (opcional)', 'texto', { literal: true }));
    return salida;
  }

  function formularioMasivo(accion, usuario) {
    const cfg = masiva_(accion);
    const clave = String(accion).toUpperCase();
    return {
      accion: clave, titulo: cfg.titulo, minimo: MASIVA_MINIMO, maximo: MASIVA_MAXIMO, elementos: elementosMasivos_(clave, LineasRepo.catalogos(), usuario),
      columnasResponsable: conResponsable_(clave) ? COLS_REASIGNAR : [],
    };
  }

  /**
   * Reasignar "uno por uno": cada equipo trae sus datos de responsable (porEquipo = { id: { RESPONSABLE, … } }).
   * Se validan con los mismos campos del formulario; un equipo sin RESPONSABLE se deja como está.
   * Regresa { id: cambios }.
   */
  function reasignacionIndividual_(elementos, porEquipo, ids) {
    const campos = elementos.filter((e) => COLS_REASIGNAR.indexOf(e.columna) >= 0);
    const errores = [];
    const salida = {};
    ids.forEach((id) => {
      const vals = (porEquipo || {})[id] || {};
      if (!texto_(vals.RESPONSABLE)) return;
      const r = resolver_(campos, {}, vals, { nuevo: false });
      r.errores.forEach((e) => errores.push((vals._ETIQUETA ? vals._ETIQUETA + ' · ' : '') + e));
      const cambios = {};
      COLS_REASIGNAR.forEach((c) => { if (texto_(r.valores[c])) cambios[c] = texto_(r.valores[c]); });
      salida[id] = cambios;
    });
    if (errores.length) throw new Error(errores.slice(0, 6).join(' · '));
    if (!Object.keys(salida).length) throw new Error('Escribe el responsable de al menos un equipo.');
    return salida;
  }

  /**
   * Aplica la acción a los equipos `ids`. Regresa { hechos: [{ id, nuco, campos }], omitidos: [{ id, nuco, motivo }] }.
   * Se omiten (sin error) los que ya no existen, los que no son equipo y los que ya tenían esos datos.
   */
  function accionMasiva(accion, ids, datos, usuario) {
    const cfg = masiva_(accion);
    const clave = String(accion).toUpperCase();
    const lista = (Array.isArray(ids) ? ids : []).map(texto_).filter(Boolean).filter((x, i, a) => a.indexOf(x) === i);
    if (lista.length < MASIVA_MINIMO) throw new Error('Selecciona al menos un' + (cfg.parte === 'linea' ? 'a línea.' : ' equipo.'));
    if (lista.length > MASIVA_MAXIMO) throw new Error('Son ' + lista.length + ' equipos; el máximo por operación es ' + MASIVA_MAXIMO + '. Divide la selección.');

    const elementos = elementosMasivos_(clave, LineasRepo.catalogos(), usuario);
    // Reasignar uno por uno: los datos del responsable vienen por equipo; aquí solo estatus y motivo (comunes)
    const individual = conResponsable_(clave) && datos && datos.modo === 'INDIVIDUAL';
    const comunes = individual ? elementos.filter((e) => e.tipo !== 'campo' || COLS_REASIGNAR.indexOf(e.columna) < 0) : elementos;
    const r = resolver_(comunes, {}, (datos && datos.valores) || {}, { nuevo: false });
    if (r.errores.length) throw new Error(r.errores.slice(0, 6).join(' · '));
    const motivo = texto_(r.valores._MOTIVO);
    const ticket = texto_(r.valores._TICKET);
    const porEquipo = individual ? reasignacionIndividual_(elementos, datos.porEquipo, lista) : null;

    const pedidos = {};
    if (cfg.estatusEquipo) pedidos['ESTATUS EQUIPO'] = cfg.estatusEquipo;
    if (cfg.estatusLinea) pedidos['ESTATUS LINEA'] = cfg.estatusLinea;
    if (conResponsable_(clave) && !individual) COLS_REASIGNAR.forEach((c) => { if (texto_(r.valores[c])) pedidos[c] = texto_(r.valores[c]); });

    const hechos = [];
    const omitidos = [];
    LineasDatos.conCandado(() => {
      const porId = {};
      LineasDatos.leerTabla(LineasRepo.TAB.LINEAS).forEach((f) => { LineasDatos.idsDeFila(f).forEach((k) => { porId[k] = f; }); });
      lista.forEach((id) => {
        const f = porId[id];
        const nuco = f ? LineasUtil.nucoVisible(LineasUtil.col(f, 'NUCO')) || '' : '';
        if (!f) { omitidos.push({ id: id, nuco: nuco, motivo: 'Ya no existe en la hoja' }); return; }
        const tipo = texto_(LineasUtil.col(f, 'TIPO')).toUpperCase();
        const conEquipo = !!LineasRepo.TIPOS_CON_EQUIPO[tipo];
        if (cfg.parte === 'linea' ? conEquipo : !conEquipo) {
          omitidos.push({ id: id, nuco: nuco, numero: texto_(LineasUtil.col(f, 'NUMERO TELEFONO')),
            motivo: cfg.parte === 'linea' ? 'Está en un equipo: se entrega con su equipo' : 'No es un equipo (TIPO ' + (tipo || 'vacío') + ')' });
          return;
        }
        if (porEquipo && !porEquipo[id]) { omitidos.push({ id: id, nuco: nuco, motivo: 'Sin cambios' }); return; }
        // La misma regla que la Responsiva (pendiente 2.49, usuario 16-oct): lo que ya no se entrega se deja; la misma
        // persona se actualiza en su asignación y otra abre una nueva (guardarCambiosRegistro)
        if (clave === 'REASIGNAR') {
          try { LineasAcciones.exigirEstatusParaResponsiva(f, conEquipo); } catch (e) { omitidos.push({ id: id, nuco: nuco, motivo: e.message }); return; }
        }
        const estatusAntes = texto_(LineasUtil.col(f, cfg.parte === 'linea' ? 'ESTATUS LINEA' : 'ESTATUS EQUIPO')).toUpperCase();
        const cambios = Object.assign({}, pedidos, porEquipo ? porEquipo[id] : {});
        if (cfg.lineaDisponibleAUso && texto_(LineasUtil.col(f, 'ESTATUS LINEA')).toUpperCase() === 'DISPONIBLE') cambios['ESTATUS LINEA'] = 'USO';
        // Ya no se copia el responsable a "quien usa" (lo hacía el AppSheet): solo se guarda si es otra persona (§3.7)
        const ahora = new Date();
        const guardado = LineasRepo.guardarCambiosRegistro(f, cambios, usuario, ahora);
        if (!guardado.campos.length) { omitidos.push({ id: id, nuco: nuco, motivo: 'Ya tenía esos datos' }); return; }
        const nombreAntes = texto_(LineasUtil.col(f, 'RESPONSABLE'));
        LineasRepo.registrarMovimiento(cfg.movimiento, { motivo: motivo, ticket: ticket }, usuario, ahora, {
          refs: [id].concat(guardado.refs || []), nuco: LineasUtil.col(f, 'NUCO'), numero: LineasUtil.col(f, 'NUMERO TELEFONO'),
          antes: { estatus: estatusAntes, responsable: { nombre: nombreAntes } },
          despues: { estatus: cfg.estatusEquipo || cfg.estatusLinea, responsable: { nombre: cambios.RESPONSABLE || nombreAntes } },
          detalle: {
            masiva: clave, individual: !!individual, total: lista.length, idsCambios: guardado.idsCambios,
            idsReasignacion: guardado.idReasignacion ? [guardado.idReasignacion] : [], cambios: guardado.campos,
          },
        });
        hechos.push({ id: id, nuco: nuco, campos: guardado.campos });
      });
    });
    // Solo los registros tocados (y los que aparecen por el cambio): rearmar el índice completo tardaba ~4 s
    const indice = hechos.length ? LineasRepo.refrescarIndice(hechos.map((h) => h.id)) : null;
    return { accion: clave, titulo: cfg.titulo, hechos: hechos, omitidos: omitidos, indice: indice };
  }

  return {
    formulario, crear, editar, formularioMasivo, accionMasiva, camposAdicionales, cuantosAdicionales, CUENTA_ADICIONALES,
    _elementos: elementos_, _resolver: resolver_, _cumple: cumple_, _elementosMasivos: elementosMasivos_, _tipoAutomatico: tipoAutomatico_,
    _estatusAltaLinea: estatusAltaLinea_, _equiposSinLinea: equiposSinLinea_, _lineasSueltas: lineasSueltas_, _contextoEdicion: contextoEdicion_, _tipoCorregido: tipoCorregido_, ESTATUS_LINEA_PANEL,
    ESTATUS_EQUIPO_FINAL, CANCELACION_PANEL, CANCELACION_DIRECTA, _lineaSaleDelEquipo: lineaSaleDelEquipo_, _exigirSinPersona: exigirSinPersona_,
  };
})();
