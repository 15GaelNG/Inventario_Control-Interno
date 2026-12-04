/**
 * PermisosService.gs
 * Quién puede entrar a qué módulo y qué puede hacer ahí.
 *
 * Dos niveles y nada más:
 *   LECTURA  — ve el módulo y puede exportar
 *   EDICION  — además captura, corrige y elimina
 * (sin permiso, el módulo no existe para esa persona: ni en el menú ni en el servidor)
 *
 * Dónde vive la configuración: la hoja "PERMISOS" del libro de USUARIOS, un renglón por
 * regla. La hoja USUARIOS no se toca (AppSheet la sigue usando):
 *
 *      QUIEN                  | MODULO       | PERMISO  | NOTA
 *      CI                     | vehiculos    | EDICION  | AppSheet: VEHICULOS
 *      ANALISIS DE DATOS      | verificaciones | LECTURA |
 *      alguien@ciudadmaderas… | arqueos      | NINGUNO  | excepción de una persona
 *
 * QUIEN es un AREA (la columna AREA de USUARIOS) o un correo. Así se resuelve:
 *   1. Inactivo o no registrado: nada.
 *   2. ROL ADMIN: edición en todo. ROL SUPER: edición en todo menos Usuarios y permisos.
 *      Va en código, no en la hoja, para que un error en la hoja no deje fuera a quien la arregla.
 *   3. Las filas de su AREA son la base (si un módulo se repite, gana el nivel más alto).
 *   4. Las filas de su correo reemplazan a la base, módulo por módulo: sirven para dar y
 *      para quitar (NINGUNO).
 *   5. ROL VIEWER: todo se topa en LECTURA.
 *   6. ROL CLIENT: como VIEWER, y además solo ve los renglones de sus departamentos (su
 *      ALCANCE: DPTOS PERMITIDOS separado por comas o, si está vacío, su AREA). Lo aplican los
 *      servicios que lo declaran (`alcance` en HojaServicio, TelefoniaService) sobre lo que
 *      regresan, nunca sobre la caché compartida. Hoy: Vehículos y Líneas (POST VENTA, 14-oct).
 *
 * Sin la hoja PERMISOS se usa PERMISOS_SEMILLA (config/PermisosSemilla.gs): las mismas
 * reglas, traducidas de AppSheet. `permisosCrearHoja()` la crea con esa semilla.
 *
 * Los permisos se leen por petición con caché corto: cambiar un permiso aplica en
 * minutos, sin que la persona tenga que cerrar sesión.
 *
 * Cada cambio hecho desde la pantalla deja un renglón en PERMISOS_HISTORIAL (mismo libro):
 * cuándo, quién lo hizo, a quién (área o correo), el módulo y el nivel antes y después.
 * '' en ANTES / DESPUES = sin regla (la persona tiene lo de su área; el área, sin acceso).
 */

const Permisos = (function () {
  const HOJA_PERMISOS = 'PERMISOS';
  const HOJA_USUARIOS = 'USUARIOS';
  const ENCABEZADOS = ['QUIEN', 'MODULO', 'PERMISO', 'NOTA'];
  const SEGUNDOS_CACHE = 300;   // 5 minutos
  const HOJA_HISTORIAL = 'PERMISOS_HISTORIAL';
  const ENCABEZADOS_HISTORIAL = ['FECHA', 'CORREO', 'NOMBRE', 'QUIEN', 'MODULO', 'ANTES', 'DESPUES'];
  /** Lo que la pantalla recibe del historial: los más recientes (la hoja guarda todo) */
  const HISTORIAL_EN_PANTALLA = 1000;

  const NINGUNO = 'NINGUNO';
  const LECTURA = 'LECTURA';
  const EDICION = 'EDICION';
  const NIVEL = { NINGUNO: 0, LECTURA: 1, EDICION: 2 };

  /** Módulo de administración: solo ADMIN */
  const MODULO_USUARIOS = 'usuarios';
  /** Ve solo lo de sus departamentos y nunca edita (punto 6 de arriba) */
  const ROL_CLIENTE = 'CLIENT';

  /**
   * PERFILES (fase 2, 14-oct-2026): un paquete de reglas con nombre que se asigna a áreas. Viven en la misma hoja
   * PERMISOS, para tener una sola caché, un solo guardar y un solo historial:
   *   QUIEN = "perfil:Nombre" | MODULO = nodo     | PERMISO = nivel      → una regla del perfil
   *   QUIEN = AREA            | MODULO = "perfil:Nombre" | PERMISO = ASIGNADO → el área tiene ese perfil
   * Una versión de antes los ignora sin tronar (QUIEN no es un área real; ASIGNADO no es un nivel).
   */
  const PREFIJO_PERFIL = 'perfil:';
  const ASIGNADO = 'ASIGNADO';
  /**
   * ALCANCE de un perfil (fase 3, 14-oct-2026): QUIEN = "perfil:Nombre" | MODULO = "@alcance" | PERMISO = "AREA" → quien
   * tiene ese perfil solo ve lo de su área (DPTOS PERMITIDOS o su AREA; ver alcance_). Basta con que UN perfil de su
   * área limite para que la persona quede limitada (lo más seguro). Sin el renglón, el perfil no limita.
   */
  const MODULO_ALCANCE = '@alcance';
  const ALCANCE_AREA = 'AREA';
  const esPerfil_ = (texto) => /^perfil:/i.test(limpiar_(texto));
  const nombrePerfil_ = (texto) => limpiar_(texto).replace(/^perfil:\s*/i, '');
  const clavePerfil_ = (texto) => area_(nombrePerfil_(texto));

  const limpiar_ = (v) => String(v == null ? '' : v).trim();
  const clave_ = (v) => limpiar_(v).toUpperCase();
  /** Para comparar áreas: sin acentos, mayúsculas y un solo espacio ("Análisis  de datos" = "ANALISIS DE DATOS") */
  const area_ = (v) => clave_(v).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ');
  const esCorreo_ = (quien) => limpiar_(quien).indexOf('@') !== -1;
  /**
   * En la hoja se puede escribir el id ("hologramas") o el nombre del menú
   * ("Control de Cambios - Líneas"); Modulos.resolver los lleva al mismo id.
   * Lo que no corresponda a ningún módulo se conserva tal cual para que
   * revisarCatalogo() lo pueda reportar en vez de tragárselo en silencio.
   */
  const idModulo_ = (v) => (esPerfil_(v) ? PREFIJO_PERFIL + nombrePerfil_(v) : esAlcance_(v) ? MODULO_ALCANCE
    : Modulos.resolver(v) || limpiar_(v).toLowerCase().replace(/\s+/g, '-'));
  const nivelValido_ = (v) => (NIVEL[clave_(v)] === undefined ? null : clave_(v));
  /** Un nivel, o ASIGNADO (la asignación de un perfil a un área) */
  const permisoValido_ = (v) => (clave_(v) === ASIGNADO ? ASIGNADO : clave_(v) === ALCANCE_AREA ? ALCANCE_AREA : nivelValido_(v));
  const esAlcance_ = (modulo) => limpiar_(modulo).toLowerCase() === MODULO_ALCANCE;
  const mayor_ = (a, b) => (NIVEL[a] >= NIVEL[b] ? a : b);
  /** Una regla es la misma si es del mismo área (o correo, o perfil) y módulo, se escriba como se escriba */
  const llaveRegla_ = (quien, modulo) => (esCorreo_(quien) ? clave_(quien) : esPerfil_(quien) ? PREFIJO_PERFIL + clavePerfil_(quien) : area_(quien)) +
    '|' + (esPerfil_(modulo) ? PREFIJO_PERFIL + clavePerfil_(modulo) : idModulo_(modulo));
  /**
   * ¿Un NINGUNO en esta regla dice algo? En un correo, sí (le quita a la persona lo de su área). En una sección, sí:
   * corta la herencia de su módulo. En un módulo, de un área solo si tiene perfiles (fase 2: les quita lo que dan);
   * sin perfiles es lo mismo que no tener regla, y así la hoja no se llena de renglones que no dicen nada. En un
   * perfil, nunca en un módulo (un perfil no le quita nada a otro). `reglas`: las de la hoja, para saber qué áreas
   * tienen perfiles.
   */
  function ningunoCuenta_(quien, modulo, reglas) {
    if (esCorreo_(quien) || Modulos.padre(idModulo_(modulo))) return true;
    if (esPerfil_(quien)) return false;
    return (reglas || []).some((r) => tipoRegla_(r) === 'asignacion' && area_(r[0]) === area_(quien) && clave_(r[2]) === ASIGNADO);
  }
  /** El tipo de un renglón de PERMISOS: 'correo' | 'area' | 'perfil' (regla de un perfil) | 'alcance' (de un perfil) | 'asignacion' */
  const tipoRegla_ = (r) => (esPerfil_(r[0]) ? (esAlcance_(r[1]) ? 'alcance' : 'perfil') : esCorreo_(r[0]) ? 'correo'
    : esPerfil_(r[1]) ? 'asignacion' : 'area');
  /** Las claves de los perfiles asignados a esa área (normalizada con area_) */
  const perfilesDelArea_ = (reglas, area) => (reglas || [])
    .filter((r) => area && tipoRegla_(r) === 'asignacion' && area_(r[0]) === area && clave_(r[2]) === ASIGNADO).map((r) => clavePerfil_(r[1]));
  /** ¿Algún perfil de esa área limita a lo de su área? */
  const limitaPorPerfil_ = (reglas, area) => {
    const suyos = perfilesDelArea_(reglas, area);
    return suyos.length > 0 && (reglas || []).some((r) => tipoRegla_(r) === 'alcance' && clave_(r[2]) === ALCANCE_AREA &&
      suyos.indexOf(clavePerfil_(r[0])) !== -1);
  };

  function ssId() {
    return Config.SPREADSHEET_IDS.USUARIOS();
  }

  /**
   * Las reglas como [QUIEN, MODULO, PERMISO]: de la hoja PERMISOS, o de la semilla si no existe.
   * Guardadas (CacheHojas) mientras la hoja no cambie: cada llamada de la app revisa permisos y,
   * al vencer los 5 min de deCorreo, leía la hoja entera otra vez. `fresco` (al guardar) lee la
   * hoja sí o sí: lo que se reescribe no puede salir de una copia.
   */
  function reglas_(fresco) {
    if (fresco) return reglasDeLaHoja_();
    return CacheHojas.recordar('permisos_reglas_v1', [[ssId(), HOJA_PERMISOS]], reglasDeLaHoja_);
  }

  function reglasDeLaHoja_() {
    try {
      SheetUtils.getSheet(ssId(), HOJA_PERMISOS);
    } catch (e) {
      // Solo la hoja faltante cae a la semilla; un libro que no abre debe tronar, no esconderse
      if (String(e.message).indexOf('No existe la hoja') === -1) throw e;
      return { fuente: 'semilla', filas: semilla_() };
    }
    const filas = SheetUtils.getAll(ssId(), HOJA_PERMISOS)
      .map((f) => [f['QUIEN'], f['MODULO'], f['PERMISO'], f['NOTA']]);
    return { fuente: 'hoja', filas: filas };
  }

  /**
   * Permisos de una persona: { nodo: 'LECTURA' | 'EDICION' }, con cada módulo y cada sección del
   * catálogo (Modulos.gs) ya resueltos: la pantalla pregunta permisoDe('vehiculos.documentos') sin
   * saber de herencias. Función pura respecto a las hojas (recibe ya leídos usuario y reglas)
   * para poder probarla sin Sheets. Por nodo, padre antes que hijo:
   *   1. su regla: la de su correo y, si no hay, la de su área;
   *   1b. si no hay, lo de los PERFILES de su área (si alguno dice algo de ese nodo): cada perfil se resuelve
   *       solo, con su propia herencia, y gana el más alto (un perfil nunca le quita a otro);
   *   2. sin nada de eso, una sección hereda el nivel de su módulo (con hereda: false, nada);
   *   3. nunca más que su módulo (sin ver Vehículos no se ven sus Documentos);
   *   4. VIEWER y CLIENT, como mucho LECTURA;
   *   5. quien tiene alcance (CLIENT, o un perfil de su área que limita: alcance_) solo los nodos que lo respetan
   *      (Modulos.respetaAlcance); los demás, Sin acceso.
   * ADMIN: todo. SUPER: todo menos Usuarios y permisos (y sus secciones).
   */
  function resolver_(usuario, reglas, modulosConocidos) {
    if (!usuario || clave_(usuario['ACTIVO']) !== 'TRUE') return {};
    const rol = clave_(usuario['ROL']);
    const conocidos = (modulosConocidos || []).map(idModulo_);

    if (rol === 'ADMIN' || rol === 'SUPER') {
      const todo = {};
      conocidos.forEach((m) => {
        if (rol === 'ADMIN' || Modulos.raiz(m) !== MODULO_USUARIOS) todo[m] = EDICION;
      });
      if (rol === 'ADMIN') todo[MODULO_USUARIOS] = EDICION;
      return todo;
    }

    const area = area_(usuario['AREA']);
    const correo = clave_(usuario['CORREO']);
    const base = {};
    const propias = {};
    const suyos = [];          // claves de los perfiles asignados a su área
    const deLosPerfiles = {};  // clave del perfil → { nodo: nivel } (sus reglas)
    (reglas || []).forEach((r) => {
      if (!limpiar_(r[0])) return;
      const tipo = tipoRegla_(r);
      if (tipo === 'asignacion') {
        if (area && area_(r[0]) === area && clave_(r[2]) === ASIGNADO) suyos.push(clavePerfil_(r[1]));
        return;
      }
      if (tipo === 'alcance') return;
      const modulo = idModulo_(r[1]);
      const permiso = nivelValido_(r[2]);
      if (!modulo || !permiso) return;
      if (tipo === 'perfil') {
        const p = deLosPerfiles[clavePerfil_(r[0])] || (deLosPerfiles[clavePerfil_(r[0])] = {});
        p[modulo] = mayor_(permiso, p[modulo] || NINGUNO);
      } else if (tipo === 'correo') {
        if (clave_(r[0]) === correo) propias[modulo] = mayor_(permiso, propias[modulo] || NINGUNO);
      } else if (area && area_(r[0]) === area) {
        base[modulo] = mayor_(permiso, base[modulo] || NINGUNO);
      }
    });
    const perfiles = suyos.filter((k, i) => suyos.indexOf(k) === i).map((k) => deLosPerfiles[k] || {});

    // Por nodo, la regla del correo reemplaza a la del área
    const explicito = Object.assign(base, propias);
    const soloConsulta = rol === 'VIEWER' || rol === ROL_CLIENTE;
    const limitado = alcance_(usuario, reglas) !== null;
    // Padres antes que hijos (el orden del catálogo); lo que no está en el catálogo, al final tal cual
    const extra = Object.keys(explicito).concat(...perfiles.map((p) => Object.keys(p)));
    const orden = conocidos.concat(extra.filter((m, i) => conocidos.indexOf(m) === -1 && extra.indexOf(m) === i));
    const nivel = {};
    const mapa = {};
    // Cada perfil, resuelto solo (con su herencia, sin tope: el tope se aplica una vez, abajo)
    const enPerfil = perfiles.map(() => ({}));
    orden.forEach((m) => {
      const n = Modulos.nodo(m);
      const padre = n && n.padre;
      perfiles.forEach((p, i) => {
        enPerfil[i][m] = p[m] !== undefined ? p[m] : (padre && n.hereda ? enPerfil[i][padre] || NINGUNO : NINGUNO);
      });
      const loDiceUnPerfil = perfiles.some((p) => p[m] !== undefined);
      let v;
      if (explicito[m] !== undefined) v = explicito[m];
      else if (loDiceUnPerfil) v = enPerfil.reduce((mx, e) => mayor_(e[m], mx), NINGUNO);
      else v = padre && n.hereda ? nivel[padre] || NINGUNO : NINGUNO;
      if (padre && NIVEL[v] > NIVEL[nivel[padre] || NINGUNO]) v = nivel[padre] || NINGUNO;
      if (soloConsulta && v === EDICION) v = LECTURA;
      if (limitado && !Modulos.respetaAlcance(m)) v = NINGUNO;
      nivel[m] = v;
      // NINGUNO no se guarda: un nodo sin permiso simplemente no aparece
      if (v !== NINGUNO) mapa[m] = v;
    });
    return mapa;
  }

  /**
   * Las personas de USUARIOS, solo con lo que usan los permisos y la pantalla de permisos: sin
   * contraseña, hash ni sal (esto se guarda en CacheService). Guardadas mientras la hoja no
   * cambie; lo que se edite a mano en la hoja se ve a más tardar en 10 min.
   */
  const COLUMNAS_USUARIO = ['CORREO', 'NOMBRE', 'AREA', 'ROL', 'ACTIVO', 'NO_EMPLEADO', 'OFICINA', 'SEDE', 'DPTOS PERMITIDOS', 'BLOQUEO SEGURIDAD'];
  function usuarios_() {
    return CacheHojas.recordar('permisos_usuarios_v1', [[ssId(), HOJA_USUARIOS]], () =>
      SheetUtils.getAll(ssId(), HOJA_USUARIOS).map((u) => {
        const r = {};
        COLUMNAS_USUARIO.forEach((c) => { r[c] = u[c] === undefined || u[c] === null ? '' : u[c]; });
        return r;
      }));
  }

  /** Permisos de un correo, con caché corto para no leer las hojas en cada petición */
  function deCorreo(correo, modulosConocidos) {
    const clave = 'permisos_' + clave_(correo);
    const guardado = CacheService.getScriptCache().get(clave);
    if (guardado) {
      try { return JSON.parse(guardado); } catch (e) { /* recargar */ }
    }
    const usuario = usuarios_().find((u) => clave_(u['CORREO']) === clave_(correo));
    const mapa = resolver_(usuario, reglas_().filas, modulosConocidos || Modulos.ids());
    try { CacheService.getScriptCache().put(clave, JSON.stringify(mapa), SEGUNDOS_CACHE); } catch (e) { /* no-op */ }
    return mapa;
  }

  /**
   * Los departamentos cuyos renglones puede ver alguien: null = sin límite. Queda limitado el rol CLIENT y (fase 3)
   * quien tiene en su área un perfil que limita (`reglas`: las de PERMISOS). Limitado ve DPTOS PERMITIDOS (separado
   * por comas) o, si está vacío, su AREA, normalizados como area_; sin ninguno → [] (no ve nada). Función pura.
   * ADMIN y SUPER nunca quedan limitados.
   */
  function alcance_(usuario, reglas) {
    if (!usuario) return null;
    const rol = clave_(usuario['ROL']);
    if (rol === 'ADMIN' || rol === 'SUPER') return null;
    if (rol !== ROL_CLIENTE && !limitaPorPerfil_(reglas, area_(usuario['AREA']))) return null;
    const lista = limpiar_(usuario['DPTOS PERMITIDOS']).split(',').map(area_).filter(Boolean);
    if (lista.length) return lista;
    const area = area_(usuario['AREA']);
    return area ? [area] : [];
  }

  /** ¿Un renglón de este departamento está dentro del alcance? (null = sin límite) */
  function dentroDeAlcance(alcance, departamento) {
    return !alcance || alcance.indexOf(area_(departamento)) !== -1;
  }

  /** El alcance de un correo (alcance_), con el mismo caché corto que deCorreo */
  function alcanceDe(correo) {
    const clave = 'alcance_' + clave_(correo);
    const guardado = CacheService.getScriptCache().get(clave);
    if (guardado) {
      try { return JSON.parse(guardado).a; } catch (e) { /* recargar */ }
    }
    const alcance = alcance_(usuarios_().find((u) => clave_(u['CORREO']) === clave_(correo)), reglas_().filas);
    try { CacheService.getScriptCache().put(clave, JSON.stringify({ a: alcance }), SEGUNDOS_CACHE); } catch (e) { /* no-op */ }
    return alcance;
  }

  /** La sesión con lo que se revisó: sus permisos y su alcance (lo que se lee en el servidor) */
  const conPermisos_ = (sesion, permisos) =>
    Object.assign({}, sesion, { permisos: permisos, alcance: alcanceDe(sesion.correo) });

  /** Olvida lo cacheado de alguien (al cambiarle permisos, para que aplique de inmediato) */
  function olvidar(correo) {
    CacheService.getScriptCache().removeAll(['permisos_' + clave_(correo), 'alcance_' + clave_(correo)]);
  }

  /**
   * Exige un permiso. Es la única forma de proteger de verdad: esconder el menú no sirve,
   * porque cualquiera puede llamar al servidor desde la consola del navegador.
   * @return {Object} la sesión, para no tener que validarla dos veces
   */
  function exigir(token, modulo, nivel) {
    const sesion = Auth.validarSesion(token);
    const permisos = deCorreo(sesion.correo);
    const tiene = permisos[idModulo_(modulo)] || NINGUNO;
    if (NIVEL[tiene] < NIVEL[nivelValido_(nivel) || EDICION]) {
      // Un intento sin permiso queda en la bitácora (salvo lo que se pide a propósito por si acaso: sinAnotar)
      if (!silencio_ && typeof Bitacora !== 'undefined') {
        Bitacora.evento('DENEGADO', { quien: sesion.correo, detalle: idModulo_(modulo) + ' · pidió ' + (nivelValido_(nivel) || EDICION) + ', tiene ' + tiene });
      }
      throw new Error(nivel === LECTURA
        ? 'No tienes acceso a este módulo. Pídeselo a quien administra los permisos.'
        : 'Solo puedes consultar este módulo, no modificarlo.');
    }
    return conPermisos_(sesion, permisos);
  }

  /**
   * Una huella corta de los módulos que alguien puede ver: dos personas con la misma huella
   * ven exactamente lo mismo en lo que se arma de varios módulos (el Inicio, la campanita),
   * así que pueden compartir lo ya calculado (CacheHojas.calculo).
   */
  function firmaDeLectura(correo) {
    // Con su alcance: un CLIENT no comparte el Inicio con quien ve los mismos módulos sin límite
    const alcance = alcanceDe(correo);
    const texto = Object.keys(deCorreo(correo)).sort().join(',') + (alcance ? '|' + alcance.slice().sort().join(',') : '');
    let h = 5381;
    for (let i = 0; i < texto.length; i++) h = ((h * 33) ^ texto.charCodeAt(i)) >>> 0;
    return h.toString(36);
  }

  /**
   * Lo que se pide por si acaso (una pestaña de la ficha, una sección del Inicio o de la campanita) y, sin permiso,
   * simplemente no se muestra: ese "sin permiso" no es un intento indebido y no va a la bitácora.
   */
  let silencio_ = 0;
  function sinAnotar(fn) {
    silencio_++;
    try { return fn(); } finally { silencio_--; }
  }

  /** ¿El error es porque no tiene permiso? (eso no cambia de una vez a otra; un error pasajero sí) */
  const esFaltaDePermiso = (err) => /No tienes acceso a este módulo|Solo puedes consultar este módulo/.test(String((err && err.message) || err));

  const puedeLeer = (token, modulo) => exigir(token, modulo, LECTURA);
  const puedeEditar = (token, modulo) => exigir(token, modulo, EDICION);

  /**
   * Leer TODAS las áreas en un módulo que el catálogo marca alcance: 'todas' (Gestión de Activos, 4-dic): su permiso
   * de lectura y la sesión sin alcance, también para un CLIENT. Solo para las lecturas propias de esa pantalla.
   */
  function verTodoEn(token, modulo) {
    if ((Modulos.nodo(modulo) || {}).alcance !== 'todas') throw new Error('Ese módulo no se ve completo: ' + modulo);
    return Object.assign({}, puedeLeer(token, modulo), { alcance: null });
  }

  /**
   * Datos de REFERENCIA de un módulo (no su pantalla): los puede leer quien tenga cualquier
   * módulo de su familia (Modulos.familia). P. ej. quien solo tiene Sensores necesita el
   * catálogo de vehículos para elegir la unidad. La pantalla del módulo sigue pidiendo su
   * propio permiso; esto es solo para las lecturas marcadas como referencia. `ademas`: otros módulos que
   * también la leen (los leenTambien de HojaServicio: la lista de cajas para Gestión de Activos).
   */
  function puedeLeerFamilia(token, modulo, ademas) {
    return puedeLeerAlguno(token, Modulos.familia(idModulo_(modulo)).concat(ademas || []));
  }

  /** Para datos que comparten varios módulos (el índice de Líneas): basta con ver uno */
  function puedeLeerAlguno(token, modulos) {
    const sesion = Auth.validarSesion(token);
    const permisos = deCorreo(sesion.correo);
    if (!modulos.some((m) => permisos[idModulo_(m)])) {
      throw new Error('No tienes acceso a este módulo. Pídeselo a quien administra los permisos.');
    }
    return conPermisos_(sesion, permisos);
  }

  /** Lo que la app necesita para armar el menú y decidir qué botones mostrar */
  function mios(token) {
    const sesion = Auth.validarSesion(token);
    const permisos = deCorreo(sesion.correo);
    const grupos = Modulos.GRUPOS
      .map((g) => Object.assign({}, g, { modulos: g.modulos.filter((m) => permisos[m.id]) }))
      .filter((g) => g.modulos.length);
    // La marca (Marcas.gs, 4-nov): la de la persona y la de cada módulo. La de la persona es la de su sesión (se leyó de
    // USUARIOS al entrar, como su rol y su área: un cambio de DEPARTAMENTO se ve al volver a entrar); la de USUARIOS en
    // caché solo para las sesiones de antes de la marca: si no, una caché de hasta 10 min pisaría la recién leída.
    // Si falla, la pantalla se queda con la de su sesión; los permisos no esperan por esto
    let marca = null;
    try {
      marca = Object.assign({ persona: sesion.marca || Marcas.deCorreo(sesion.correo) }, Marcas.paraPantalla());
    } catch (e) {
      console.warn('Marcas: ' + e.message);
    }
    return { correo: sesion.correo, permisos: permisos, grupos: grupos, marca: marca };
  }

  /**
   * Revisa las reglas: un módulo mal escrito, un permiso que no existe o un QUIEN que no es
   * ni un área ni un correo de USUARIOS dejan a alguien sin permiso y nadie se entera.
   * Se corre desde el editor (Diagnóstico) o desde el módulo de Usuarios.
   */
  function revisarCatalogo() {
    const reglas = reglas_();
    const usuarios = usuarios_();
    const areas = new Set(usuarios.map((u) => area_(u['AREA'])).filter(Boolean));
    const correos = new Set(usuarios.map((u) => clave_(u['CORREO'])));
    const problemas = [];
    const perfiles = new Set(reglas.filas.filter((r) => tipoRegla_(r) === 'perfil').map((r) => clavePerfil_(r[0])));
    reglas.filas.forEach((r, i) => {
      const donde = (reglas.fuente === 'hoja' ? 'renglón ' + (i + 2) : 'semilla #' + (i + 1)) + ' (' + limpiar_(r[0]) + ')';
      const tipo = tipoRegla_(r);
      if (tipo === 'asignacion') {
        if (!perfiles.has(clavePerfil_(r[1]))) problemas.push(donde + ': el perfil "' + nombrePerfil_(r[1]) + '" no tiene ninguna regla');
        if (clave_(r[2]) !== ASIGNADO) problemas.push(donde + ': una asignación de perfil lleva ' + ASIGNADO + ' en PERMISO');
      } else if (tipo === 'alcance') {
        if (clave_(r[2]) !== ALCANCE_AREA) problemas.push(donde + ': el alcance de un perfil lleva ' + ALCANCE_AREA + ' en PERMISO');
      } else {
        if (!Modulos.existe(r[1])) problemas.push(donde + ': el módulo "' + limpiar_(r[1]) + '" no existe');
        if (!nivelValido_(r[2])) problemas.push(donde + ': el permiso "' + limpiar_(r[2]) + '" no es LECTURA, EDICION ni NINGUNO');
      }
      if (tipo === 'perfil') { if (!nombrePerfil_(r[0])) problemas.push(donde + ': perfil sin nombre'); }
      else if (esCorreo_(r[0]) ? !correos.has(clave_(r[0])) : !areas.has(area_(r[0]))) {
        problemas.push(donde + ': "' + limpiar_(r[0]) + '" no es ' + (esCorreo_(r[0]) ? 'un correo' : 'un AREA') + ' de USUARIOS');
      }
    });
    return {
      fuente: reglas.fuente,
      reglas: reglas.filas.length,
      problemas: problemas,
      mensaje: (reglas.fuente === 'hoja'
        ? 'Hoja PERMISOS: ' : 'No existe la hoja PERMISOS; se usa la semilla del código: ') +
        reglas.filas.length + ' reglas. ' +
        (problemas.length ? problemas.length + ' problema(s):\n  - ' + problemas.join('\n  - ') : 'Sin problemas.'),
    };
  }

  /** Crea la hoja PERMISOS con la semilla. Si ya existe, no la toca. */
  function crearHoja() {
    const ss = SpreadsheetApp.openById(ssId());
    if (ss.getSheetByName(HOJA_PERMISOS)) {
      return 'La hoja PERMISOS ya existe en "' + ss.getName() + '": no se tocó.';
    }
    const reglas = semilla_();
    escribirHoja_(hojaPermisos_(ss), reglas);
    return 'Hoja PERMISOS creada en "' + ss.getName() + '" con ' + reglas.length + ' reglas.';
  }

  /** La hoja PERMISOS (se crea con sus encabezados si falta) */
  function hojaPermisos_(ss) {
    return SheetUtils.asegurarPestana(ss, HOJA_PERMISOS, ENCABEZADOS, { soloCrear: true });
  }

  /**
   * Reemplaza el contenido de la hoja PERMISOS por estas reglas ([QUIEN, MODULO, PERMISO, NOTA]), por SheetUtils
   * (avisa a la caché: las reglas guardadas, reglas_, se vuelven a leer ya; y a la bitácora)
   */
  function escribirHoja_(hoja, reglas) {
    SheetUtils.reemplazarFilas(SheetUtils.tabla(hoja, { encabezados: ENCABEZADOS }),
      reglas.map((r) => [0, 1, 2, 3].map((i) => (r[i] == null ? '' : r[i]))));
    hoja.setFrozenRows(1);
    hoja.getRange(1, 1, 1, ENCABEZADOS.length).setFontWeight('bold');
  }

  // ------------------------------------------------------------ pantalla de administración

  /**
   * Todo lo que necesita la pantalla "Usuarios y permisos": el catálogo de módulos (sin
   * Usuarios y permisos, que es de ADMIN por código), las áreas y personas de USUARIOS, y las
   * reglas. Solo ADMIN. Las contraseñas no salen de aquí.
   */
  function panel(token) {
    puedeEditar(token, MODULO_USUARIOS);
    const usuarios = usuarios_();
    const porArea = {};
    usuarios.forEach((u) => {
      const a = limpiar_(u['AREA']);
      if (a) porArea[area_(a)] = porArea[area_(a)] || { nombre: a, personas: 0 };
      if (a && clave_(u['ACTIVO']) === 'TRUE') porArea[area_(a)].personas++;
    });
    const reglas = reglas_();
    return {
      fuente: reglas.fuente,
      grupos: Modulos.GRUPOS.map((g) => ({
        id: g.id, etiqueta: g.etiqueta, icono: g.icono,
        // referencia / editaEn: lo que el permiso implica fuera de su pantalla (Modulos.gs)
        modulos: g.modulos.filter((m) => m.id !== MODULO_USUARIOS)
          .map((m) => ({ id: m.id, etiqueta: m.etiqueta, icono: m.icono || '', referencia: m.referencia || '', editaEn: m.editaEn || [],
            // Sus secciones (pestañas, exportar…): heredan del módulo salvo regla propia (resolver_)
            // alcance: lo puede tener quien está limitado a lo de su área (fase 3; la pantalla resuelve igual)
            alcance: Modulos.respetaAlcance(m.id),
            secciones: Modulos.secciones(m.id).map((n) => ({ id: n.id, etiqueta: n.etiqueta, icono: n.icono || '', hereda: n.hereda,
              alcance: Modulos.respetaAlcance(n.id) })) })),
      })).filter((g) => g.modulos.length),
      areas: Object.keys(porArea).sort().map((k) => porArea[k]),
      // Campo por campo, a propósito: CONTRASEÑA (y SALT/PASSWORD_HASH) nunca salen de aquí
      personas: usuarios.filter((u) => limpiar_(u['CORREO'])).map((u) => ({
        correo: limpiar_(u['CORREO']), nombre: limpiar_(u['NOMBRE']).replace(/\s+/g, ' '), area: limpiar_(u['AREA']),
        rol: clave_(u['ROL']) || 'USER', activo: clave_(u['ACTIVO']) === 'TRUE',
        noEmpleado: limpiar_(u['NO_EMPLEADO']), oficina: limpiar_(u['OFICINA']), sede: limpiar_(u['SEDE']),
        coordinacion: limpiar_(u['COORDINACION']), dptosPermitidos: limpiar_(u['DPTOS PERMITIDOS']),
        // Bloqueo por seguridad (Credenciales.gs): 'fecha | quién | motivo', o ''
        bloqueo: limpiar_(u['BLOQUEO SEGURIDAD']),
      })),
      // Las reglas de áreas y de personas; las de los perfiles van en perfiles
      reglas: reglas.filas
        .filter((r) => limpiar_(r[0]) && nivelValido_(r[2]) && (tipoRegla_(r) === 'area' || tipoRegla_(r) === 'correo'))
        .map((r) => ({ quien: limpiar_(r[0]), modulo: idModulo_(r[1]), permiso: nivelValido_(r[2]), nota: limpiar_(r[3]) })),
      perfiles: perfilesDelPanel_(reglas.filas),
      historial: historial_(),
    };
  }

  /**
   * Los perfiles como los pinta la pantalla: [{ nombre, reglas: [{ modulo, permiso }], areas: [área] }], por nombre.
   * Un perfil existe mientras tenga reglas (crearlo es darle su primera regla; borrarlo, quitarle todas).
   */
  function perfilesDelPanel_(filas) {
    const porClave = {};
    const de = (texto) => porClave[clavePerfil_(texto)] ||
      (porClave[clavePerfil_(texto)] = { nombre: nombrePerfil_(texto), reglas: [], areas: [] });
    filas.forEach((r) => {
      const tipo = tipoRegla_(r);
      if (tipo === 'perfil' && nivelValido_(r[2])) de(r[0]).reglas.push({ modulo: idModulo_(r[1]), permiso: nivelValido_(r[2]) });
    });
    // Su alcance (fase 3): 'AREA' = solo lo de su área; '' = sin límite
    filas.forEach((r) => {
      if (tipoRegla_(r) === 'alcance' && clave_(r[2]) === ALCANCE_AREA && porClave[clavePerfil_(r[0])]) porClave[clavePerfil_(r[0])].alcance = ALCANCE_AREA;
    });
    Object.keys(porClave).forEach((k) => { porClave[k].alcance = porClave[k].alcance || ''; });
    filas.forEach((r) => {
      if (tipoRegla_(r) === 'asignacion' && clave_(r[2]) === ASIGNADO && porClave[clavePerfil_(r[1])]) porClave[clavePerfil_(r[1])].areas.push(limpiar_(r[0]));
    });
    return Object.keys(porClave).sort().map((k) => porClave[k]);
  }

  /**
   * Aplica cambios a las reglas, sin tocar Sheets (para poder probarlo). Cada cambio es
   * { quien, modulo, permiso }: permiso null borra la regla (la persona vuelve a lo de su área;
   * el área, a no tener acceso). Para un área, NINGUNO también la borra: es lo mismo que no
   * tener regla, y así la hoja no se llena de renglones que no dicen nada.
   */
  function aplicarCambios_(reglas, cambios, nota) {
    const resultado = reglas.map((r) => r.slice(0, 4));
    cambios.forEach((c) => {
      const k = llaveRegla_(c.quien, c.modulo);
      for (let i = resultado.length - 1; i >= 0; i--) {
        if (llaveRegla_(resultado[i][0], resultado[i][1]) === k) resultado.splice(i, 1);
      }
      const permiso = c.permiso == null ? null : permisoValido_(c.permiso);
      if (!permiso || (permiso === NINGUNO && !ningunoCuenta_(c.quien, c.modulo, resultado))) return;
      resultado.push([esPerfil_(c.quien) ? PREFIJO_PERFIL + nombrePerfil_(c.quien) : limpiar_(c.quien), idModulo_(c.modulo), permiso, nota]);
    });
    return resultado;
  }

  /**
   * Lo que cambia de verdad con estos cambios, regla por regla (sin tocar Sheets, para probarlo):
   * [{ quien, modulo, antes, despues }] con '' = sin regla. Un cambio que deja lo mismo no cuenta.
   */
  function diferencias_(reglas, cambios) {
    /** El nivel de esa regla en estas reglas ('' sin regla; NINGUNO de un área en un módulo es lo mismo) */
    const nivelEn = (lista, quien, modulo) => {
      const k = llaveRegla_(quien, modulo);
      const nivel = lista.reduce((n, r) => {
        const p = permisoValido_(r[2]);
        if (!p || llaveRegla_(r[0], r[1]) !== k) return n;
        return p === ASIGNADO || p === ALCANCE_AREA || !n ? p : mayor_(p, n);
      }, '');
      return nivel === NINGUNO && !ningunoCuenta_(quien, modulo, lista) ? '' : nivel;
    };
    const nuevas = aplicarCambios_(reglas, cambios, '');
    const vistas = {};
    return cambios
      .filter((c) => !vistas[llaveRegla_(c.quien, c.modulo)] && (vistas[llaveRegla_(c.quien, c.modulo)] = true))
      .map((c) => ({
        quien: limpiar_(c.quien), modulo: idModulo_(c.modulo),
        antes: nivelEn(reglas, c.quien, c.modulo), despues: nivelEn(nuevas, c.quien, c.modulo),
      }))
      .filter((d) => d.antes !== d.despues);
  }

  /** Agrega los cambios al final de PERMISOS_HISTORIAL (la crea si falta) */
  function anotarHistorial_(ss, sesion, difs) {
    if (!difs.length) return;
    const hoja = SheetUtils.asegurarPestana(ss, HOJA_HISTORIAL, ENCABEZADOS_HISTORIAL, { soloCrear: true });
    const ahora = new Date();
    SheetUtils.agregarFilas(SheetUtils.tabla(hoja, { encabezados: ENCABEZADOS_HISTORIAL }),
      difs.map((d) => [ahora, sesion.correo || '', sesion.nombre || '', d.quien, d.modulo, d.antes, d.despues]));
  }

  /** Los cambios más recientes primero, para la pantalla ([] si la hoja aún no existe) */
  function historial_() {
    return CacheHojas.recordar('permisos_historial_v1', [[ssId(), HOJA_HISTORIAL]], () => {
      try {
        SheetUtils.getSheet(ssId(), HOJA_HISTORIAL);
      } catch (e) {
        if (String(e.message).indexOf('No existe la hoja') === -1) throw e;
        return [];
      }
      return SheetUtils.getAll(ssId(), HOJA_HISTORIAL).slice(-HISTORIAL_EN_PANTALLA).reverse().map((f) => ({
        fecha: HojaServicio.fechaISO(f['FECHA']), correo: limpiar_(f['CORREO']), nombre: limpiar_(f['NOMBRE']),
        quien: limpiar_(f['QUIEN']), modulo: idModulo_(f['MODULO']), antes: permisoValido_(f['ANTES']) || '', despues: permisoValido_(f['DESPUES']) || '',
      }));
    });
  }

  /** Guarda los cambios de la pantalla en la hoja PERMISOS (la crea con la semilla si falta) */
  function guardar(token, cambios) {
    const sesion = puedeEditar(token, MODULO_USUARIOS);
    if (!Array.isArray(cambios) || !cambios.length) throw new Error('No hay cambios que guardar.');
    const usuarios = usuarios_();
    const areas = new Set(usuarios.map((u) => area_(u['AREA'])).filter(Boolean));
    const correos = new Set(usuarios.map((u) => clave_(u['CORREO'])));
    cambios.forEach((c) => {
      // El alcance de un perfil: { quien: 'perfil:Nombre', modulo: '@alcance', permiso: 'AREA' | null }
      if (esAlcance_(c.modulo)) {
        if (!esPerfil_(c.quien) || !nombrePerfil_(c.quien)) throw new Error('El alcance es de un perfil.');
        if (c.permiso != null && clave_(c.permiso) !== ALCANCE_AREA) throw new Error('El alcance de un perfil es ' + ALCANCE_AREA + ' o nada.');
        return;
      }
      // Asignar (o quitar) un perfil a un área: { quien: AREA, modulo: 'perfil:Nombre', permiso: 'ASIGNADO' | null }
      if (esPerfil_(c.modulo)) {
        if (!nombrePerfil_(c.modulo)) throw new Error('Falta el nombre del perfil.');
        if (c.permiso != null && clave_(c.permiso) !== ASIGNADO) throw new Error('Una asignación de perfil es ' + ASIGNADO + ' o nada.');
        if (esCorreo_(c.quien) || esPerfil_(c.quien) || !areas.has(area_(c.quien))) throw new Error('Un perfil se asigna a un área de USUARIOS.');
        return;
      }
      if (!Modulos.existe(c.modulo) || Modulos.raiz(idModulo_(c.modulo)) === MODULO_USUARIOS) {
        throw new Error('El módulo "' + c.modulo + '" no se puede asignar.');
      }
      if (c.permiso != null && !nivelValido_(c.permiso)) throw new Error('Permiso inválido: ' + c.permiso);
      if (esPerfil_(c.quien)) { if (!nombrePerfil_(c.quien)) throw new Error('Falta el nombre del perfil.'); return; }
      if (esCorreo_(c.quien) ? !correos.has(clave_(c.quien)) : !areas.has(area_(c.quien))) {
        throw new Error('"' + c.quien + '" no es un área, un correo ni un perfil.');
      }
    });

    Candado.con(() => {
      // Primero las reglas vigentes: si la hoja no existe son las de la semilla, y se crea con ellas
      const vigentes = reglas_(true).filas;
      const ss = SpreadsheetApp.openById(ssId());
      const hoja = hojaPermisos_(ss);
      const nota = 'Cambiado por ' + (sesion.nombre || sesion.correo) + ' el ' +
        Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd/MM/yyyy HH:mm');
      escribirHoja_(hoja, aplicarCambios_(vigentes, cambios, nota));
      anotarHistorial_(ss, sesion, diferencias_(vigentes, cambios));
      SpreadsheetApp.flush();
    });
    // Que el cambio aplique ya, no en 5 minutos
    CacheService.getScriptCache().removeAll([].concat.apply([], usuarios.map((u) =>
      ['permisos_' + clave_(u['CORREO']), 'alcance_' + clave_(u['CORREO'])])));
    return panel(token);
  }

  // ---------------------------------------------------------------- un módulo por entrada del menú (14-oct-2026)

  /**
   * Las entradas del menú que antes colgaban de otro permiso (los panoramas) o no pedían ninguno
   * (Sistemas, Encuestas) y ahora tienen su propio módulo. Para que nadie perdiera nada, se copian
   * los permisos de entonces (separacion_):
   *   de         quien tenía uno de estos módulos recibe el nuevo (y un NINGUNO por correo, también);
   *              yaExistia: el módulo ya estaba (Adquisición), pero una parte suya colgaba de otro
   *   familiaDe  quien tenía algún módulo de la familia de este (Sistemas solo salía en un grupo del
   *              menú con algo que ver)
   *   todos      todas las áreas de USUARIOS y, sin área, la persona (Encuestas lo veía cualquiera con sesión)
   * Salvo el rol CLIENT: sus áreas y correos no reciben nada (solo ven lo que se les dio a propósito).
   */
  const SEPARADOS = [
    { nuevo: 'panorama-vehiculos', de: ['vehiculos'] },
    // La pestaña Adquisición de la ficha colgaba de Vehículos (también el apartado, antes del 14-oct)
    { nuevo: 'adquisicion-vehicular', de: ['vehiculos'], yaExistia: true },
    { nuevo: 'panorama-cajachica', de: ['caja-chica'] },
    { nuevo: 'sistemas-vehiculos', familiaDe: 'vehiculos' },
    { nuevo: 'sistemas-lineas', familiaDe: 'lineas-telefonicas' },
    { nuevo: 'sistemas-arqueos', familiaDe: 'arqueos' },
    { nuevo: 'encuestas-solicitudes', todos: true },
  ];

  /** Las reglas que faltan para que cada quien conserve lo que veía ({ quien, modulo, permiso }). Función pura. */
  function separacion_(reglas, usuarios) {
    const activos = (usuarios || []).filter((u) => clave_(u['ACTIVO']) === 'TRUE');
    const esCliente = (quien) => {
      const suyos = esCorreo_(quien)
        ? activos.filter((u) => clave_(u['CORREO']) === clave_(quien))
        : activos.filter((u) => area_(u['AREA']) === area_(quien));
      return suyos.length > 0 && suyos.every((u) => clave_(u['ROL']) === ROL_CLIENTE);
    };
    const existentes = new Set((reglas || []).map((r) => llaveRegla_(r[0], r[1])));
    const cambios = [];
    const dar = (quien, modulo, permiso) => {
      const llave = llaveRegla_(quien, modulo);
      if (!limpiar_(quien) || existentes.has(llave) || esCliente(quien)) return;
      existentes.add(llave);
      cambios.push({ quien: limpiar_(quien), modulo: modulo, permiso: permiso });
    };
    SEPARADOS.forEach((s) => {
      if (s.todos) {
        // Por su área; quien no tiene área, por su correo
        activos.forEach((u) => dar(limpiar_(u['AREA']) ? u['AREA'] : u['CORREO'], s.nuevo, LECTURA));
        return;
      }
      // Cuenta como "tenía algo de la familia" todo módulo que ya existía (no los que nacen aquí)
      const origen = s.de || Modulos.familia(s.familiaDe).filter((m) => !SEPARADOS.some((x) => x.nuevo === m && !x.yaExistia));
      (reglas || []).forEach((r) => {
        const nivel = nivelValido_(r[2]);
        if (!nivel || origen.indexOf(idModulo_(r[1])) === -1) return;
        if (nivel !== NINGUNO) dar(r[0], s.nuevo, LECTURA);
        // A quien se le quitó el módulo de origen por correo, tampoco le llega el nuevo por su área
        else if (s.de && esCorreo_(r[0])) dar(r[0], s.nuevo, NINGUNO);
      });
    });
    return cambios;
  }

  /** La semilla (sin hoja PERMISOS) con los módulos separados, como si hubiera pasado por separarModulos */
  function semilla_() {
    let usuarios = [];
    try { usuarios = usuarios_(); } catch (e) { /* sin USUARIOS: solo lo que sale de las reglas */ }
    return aplicarCambios_(PERMISOS_SEMILLA, separacion_(PERMISOS_SEMILLA, usuarios), 'Separar módulos (14-oct-2026)');
  }

  /**
   * Las reglas como quedan en el catálogo en árbol (14-oct-2026), sin tocar Sheets: con lo que falta
   * de separacion_ y cada MODULO escrito con su id canónico (un id viejo como "responsiva-vehicular"
   * pasa a "vehiculos.responsiva"; lo que no está en el catálogo se deja como está para que
   * revisarCatalogo lo reporte). { reglas, agregadas, renombradas }
   */
  function migracion_(vigentes, usuarios) {
    const agregadas = separacion_(vigentes, usuarios);
    const nota = 'Separar módulos (14-oct-2026)';
    let renombradas = 0;
    const reglas = aplicarCambios_(vigentes, agregadas, nota).map((r) => {
      const canonico = Modulos.resolver(r[1]);
      if (!canonico || canonico === limpiar_(r[1])) return r;
      renombradas++;
      return [r[0], canonico, r[2], r[3]];
    });
    return { reglas: reglas, agregadas: agregadas, renombradas: renombradas };
  }

  /**
   * Deja PERMISOS como el catálogo en árbol la necesita (migracion_) y lo anota en el historial. Se puede
   * correr las veces que sea: lo que ya está no se toca. Lo corre permisosMigrarCatalogo() desde el editor.
   */
  function migrarCatalogo(quienCorre) {
    let m;
    const salida = Candado.con(() => {
      const vigentes = reglas_(true).filas;
      m = migracion_(vigentes, usuarios_());
      if (!m.agregadas.length && !m.renombradas) return 'No faltaba nada: PERMISOS ya estaba como el catálogo en árbol.';
      const ss = SpreadsheetApp.openById(ssId());
      const hoja = hojaPermisos_(ss);
      escribirHoja_(hoja, m.reglas);
      anotarHistorial_(ss, { correo: quienCorre || '', nombre: 'Migrar catálogo' }, diferencias_(vigentes, m.agregadas));
      SpreadsheetApp.flush();
    });
    if (salida !== undefined) return salida;
    CacheService.getScriptCache().removeAll(usuarios_().map((u) => 'permisos_' + clave_(u['CORREO'])));
    const porModulo = {};
    m.agregadas.forEach((c) => { porModulo[c.modulo] = (porModulo[c.modulo] || 0) + 1; });
    return 'Se agregaron ' + m.agregadas.length + ' reglas' +
      (m.agregadas.length ? ' (' + Object.keys(porModulo).map((x) => x + ' ' + porModulo[x]).join(', ') + ')' : '') +
      ' y se renombraron ' + m.renombradas + ' a su id del catálogo. Lo agregado quedó en PERMISOS_HISTORIAL.';
  }

  // ---------------------------------------------------------------- perfiles desde las áreas (fase 2, 14-oct-2026)

  /**
   * Las reglas de cada área pasan a un perfil con el nombre del área, asignado a ella, sin cambiar lo que nadie
   * ve (las reglas por correo se quedan). Un área que ya tiene un perfil con su nombre se salta. Función pura:
   * { reglas, perfiles: [nombre] }. Después, en la pantalla, se juntan áreas en perfiles comunes.
   */
  function perfilesDesdeAreas_(vigentes) {
    const yaHay = new Set(vigentes.filter((r) => tipoRegla_(r) === 'perfil').map((r) => clavePerfil_(r[0])));
    const nombres = {};
    vigentes.forEach((r) => {
      if (tipoRegla_(r) !== 'area' || !limpiar_(r[0]) || !nivelValido_(r[2])) return;
      if (!yaHay.has(area_(r[0])) && !nombres[area_(r[0])]) nombres[area_(r[0])] = limpiar_(r[0]);
    });
    const nota = 'Perfiles desde las áreas (14-oct-2026)';
    const reglas = [];
    vigentes.forEach((r) => {
      const nombre = tipoRegla_(r) === 'area' && limpiar_(r[0]) ? nombres[area_(r[0])] : null;
      if (nombre && nivelValido_(r[2])) reglas.push([PREFIJO_PERFIL + nombre, idModulo_(r[1]), nivelValido_(r[2]), nota]);
      else if (!nombre) reglas.push(r.slice(0, 4));
    });
    Object.keys(nombres).forEach((k) => reglas.push([nombres[k], PREFIJO_PERFIL + nombres[k], ASIGNADO, nota]));
    return { reglas: reglas, perfiles: Object.keys(nombres).map((k) => nombres[k]) };
  }

  /** Corre perfilesDesdeAreas_ sobre PERMISOS y lo anota en el historial. Lo corre permisosCrearPerfiles() */
  function crearPerfilesDesdeAreas(quienCorre) {
    let r;
    const salida = Candado.con(() => {
      const vigentes = reglas_(true).filas;
      r = perfilesDesdeAreas_(vigentes);
      if (!r.perfiles.length) return 'No faltaba nada: ninguna área tiene reglas fuera de un perfil.';
      const ss = SpreadsheetApp.openById(ssId());
      escribirHoja_(hojaPermisos_(ss), r.reglas);
      // En el historial: cada perfil nuevo y su asignación (las reglas del área pasan tal cual al perfil)
      anotarHistorial_(ss, { correo: quienCorre || '', nombre: 'Perfiles desde las áreas' },
        r.perfiles.map((p) => ({ quien: p, modulo: PREFIJO_PERFIL + p, antes: '', despues: ASIGNADO })));
      SpreadsheetApp.flush();
    });
    if (salida !== undefined) return salida;
    CacheService.getScriptCache().removeAll(usuarios_().map((u) => 'permisos_' + clave_(u['CORREO'])));
    return 'Se crearon ' + r.perfiles.length + ' perfiles (uno por área, con sus mismas reglas): ' + r.perfiles.join(', ') + '.';
  }

  // ---------------------------------------------------------------- alcance desde el rol CLIENT (fase 3, 14-oct-2026)

  /**
   * Los perfiles de las áreas cuya gente activa es toda CLIENT (hoy POST VENTA) se marcan "solo lo de su área", para que
   * el límite se vea en la pantalla y no dependa solo del rol. No cambia lo que nadie ve: un CLIENT ya estaba limitado.
   * Función pura: { reglas, perfiles: [nombre] }. Se salta un perfil que también tienen áreas que no son de CLIENT.
   */
  function alcanceDesdeClientes_(vigentes, usuarios) {
    const activos = (usuarios || []).filter((u) => clave_(u['ACTIVO']) === 'TRUE');
    const deClientes = (area) => {
      const suyos = activos.filter((u) => area_(u['AREA']) === area);
      return suyos.length > 0 && suyos.every((u) => clave_(u['ROL']) === ROL_CLIENTE);
    };
    const yaLimita = new Set(vigentes.filter((r) => tipoRegla_(r) === 'alcance' && clave_(r[2]) === ALCANCE_AREA).map((r) => clavePerfil_(r[0])));
    const areasDe = {};
    const nombres = {};
    vigentes.forEach((r) => {
      if (tipoRegla_(r) !== 'asignacion' || clave_(r[2]) !== ASIGNADO) return;
      const k = clavePerfil_(r[1]);
      (areasDe[k] = areasDe[k] || []).push(area_(r[0]));
      nombres[k] = nombrePerfil_(r[1]);
    });
    const perfiles = Object.keys(areasDe).filter((k) => !yaLimita.has(k) && areasDe[k].every(deClientes)).map((k) => nombres[k]);
    const nota = 'Alcance desde el rol CLIENT (14-oct-2026)';
    return { reglas: vigentes.map((r) => r.slice(0, 4)).concat(perfiles.map((n) => [PREFIJO_PERFIL + n, MODULO_ALCANCE, ALCANCE_AREA, nota])), perfiles: perfiles };
  }

  /** Corre alcanceDesdeClientes_ sobre PERMISOS y lo anota en el historial. Lo corre permisosAlcanceDesdeClientes() */
  function alcanceDesdeClientes(quienCorre) {
    let r;
    const salida = Candado.con(() => {
      const vigentes = reglas_(true).filas;
      r = alcanceDesdeClientes_(vigentes, usuarios_());
      if (!r.perfiles.length) return 'No faltaba nada: ningún perfil de un área de CLIENT está sin su alcance.';
      const ss = SpreadsheetApp.openById(ssId());
      escribirHoja_(hojaPermisos_(ss), r.reglas);
      anotarHistorial_(ss, { correo: quienCorre || '', nombre: 'Alcance desde CLIENT' },
        r.perfiles.map((p) => ({ quien: PREFIJO_PERFIL + p, modulo: MODULO_ALCANCE, antes: '', despues: ALCANCE_AREA })));
      SpreadsheetApp.flush();
    });
    if (salida !== undefined) return salida;
    CacheService.getScriptCache().removeAll([].concat.apply([], usuarios_().map((u) =>
      ['permisos_' + clave_(u['CORREO']), 'alcance_' + clave_(u['CORREO'])])));
    return 'Quedaron con "solo lo de su área" ' + r.perfiles.length + ' perfiles: ' + r.perfiles.join(', ') + '.';
  }

  return {
    LECTURA, EDICION, NINGUNO, MODULO_USUARIOS, PREFIJO_PERFIL, ASIGNADO, MODULO_ALCANCE, ALCANCE_AREA,
    deCorreo, olvidar, exigir, puedeLeer, puedeEditar, puedeLeerAlguno, puedeLeerFamilia, verTodoEn, mios, revisarCatalogo, crearHoja,
    firmaDeLectura, esFaltaDePermiso, sinAnotar, alcanceDe, dentroDeAlcance, ROL_CLIENTE,
    panel, guardar, migrarCatalogo, crearPerfilesDesdeAreas, alcanceDesdeClientes,
    resolver_, alcance_, separacion_, migracion_, perfilesDesdeAreas_, perfilesDelPanel_, alcanceDesdeClientes_, aplicarCambios_, diferencias_,   // expuestas para las pruebas
  };
})();

/**
 * Crea la hoja PERMISOS en el libro de USUARIOS, con la traducción de AppSheet
 * (config/PermisosSemilla.gs). Correr desde el editor: no hace nada si ya existe.
 */
function permisosCrearHoja() {
  soloEditor_();
  const mensaje = Permisos.crearHoja();
  Logger.log(mensaje);
  return mensaje;
}

/**
 * Una vez por proyecto, justo después de desplegar el catálogo en árbol (14-oct-2026): da los módulos
 * nuevos (panoramas, Sistemas, Encuestas, Adquisición) a quien ya los veía para que nadie pierda nada, y
 * reescribe los ids viejos de PERMISOS a su id del catálogo (Permisos.migrarCatalogo). Correr desde el
 * editor; se puede repetir sin problema.
 */
function permisosMigrarCatalogo() {
  soloEditor_();
  const mensaje = Permisos.migrarCatalogo(Session.getActiveUser().getEmail());
  Logger.log(mensaje);
  return mensaje;
}

/**
 * Fase 2 de permisos (perfiles, 14-oct-2026), una vez por proyecto y después de desplegarla: las reglas de cada área
 * pasan a un perfil con su nombre, asignado a ella, sin cambiar lo que nadie ve (Permisos.crearPerfilesDesdeAreas).
 * Correr desde el editor; se puede repetir sin problema. ANTES de desplegar NO: la versión de antes no lee perfiles.
 */
function permisosCrearPerfiles() {
  soloEditor_();
  const mensaje = Permisos.crearPerfilesDesdeAreas(Session.getActiveUser().getEmail());
  Logger.log(mensaje);
  return mensaje;
}

/**
 * Fase 3 de permisos (alcance del perfil, 14-oct-2026), después de permisosCrearPerfiles: los perfiles de las áreas
 * cuya gente es toda CLIENT (POST VENTA) quedan "solo lo de su área" (Permisos.alcanceDesdeClientes). No cambia lo que
 * nadie ve. Correr desde el editor; se puede repetir sin problema.
 */
function permisosAlcanceDesdeClientes() {
  soloEditor_();
  const mensaje = Permisos.alcanceDesdeClientes(Session.getActiveUser().getEmail());
  Logger.log(mensaje);
  return mensaje;
}

/** El nombre de antes (14-oct): hace lo mismo que permisosMigrarCatalogo */
function permisosSepararModulos() {
  soloEditor_();
  return permisosMigrarCatalogo();
}
