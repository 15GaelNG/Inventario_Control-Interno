/**
 * TemporadaService.gs
 * Decoración de temporada: Día de Muertos ('muertos') y Navidad e invierno ('navidad'). La abre
 * (una a la vez) o la cierra un ADMIN desde el engrane de Apariencia; vale para todos y se guarda en
 * la propiedad del proyecto TEMPORADA. Abierta, cada quien la puede apagar en su pantalla y elegir
 * pétalos o nieve, velocidad, luces… (eso vive en su navegador, no aquí). Router.gs la pone en
 * <body data-temporada="…"> al servir la página, así que el login ya sale decorado sin otra llamada.
 * Lo que se ve está en src/html/temporada*.html.
 *
 * Lo colectivo de cada temporada (un renglón por persona y por temporada, en una pestaña del libro
 * de USUARIOS que se crea sola):
 *   - Día de Muertos, "Nuestra ofrenda" (hoja OFRENDA): cada persona enciende UNA vela, con el
 *     nombre de quien recuerda si quiere.
 *   - Navidad, "Nuestro árbol" (hoja ARBOL DE DESEOS): cada persona cuelga UNA esfera, de un color y
 *     con un buen deseo para el equipo si quiere.
 * A los demás solo se les enseña el texto, nunca quién lo escribió; el correo queda en la hoja para
 * moderar. Quita un renglón quien lo escribió o un ADMIN.
 */

const TemporadaService = (function () {
  const CLAVE = 'TEMPORADA';
  const VALIDAS = ['muertos', 'navidad'];
  const MAX_TEXTO = 80;
  const COLECTIVOS = {
    muertos: { hoja: 'OFRENDA', texto: 'EN MEMORIA DE', encabezados: ['ID', 'FECHA', 'AÑO', 'CORREO', 'NOMBRE', 'EN MEMORIA DE'] },
    navidad: { hoja: 'ARBOL DE DESEOS', texto: 'DESEO', encabezados: ['ID', 'FECHA', 'AÑO', 'CORREO', 'NOMBRE', 'DESEO', 'COLOR'] },
  };
  // Los colores de las esferas (los dibuja html/temporada-navidad.html)
  const COLORES_ESFERA = ['rojo', 'oro', 'verde', 'azul', 'plata', 'rosa'];

  /** La temporada encendida en este proyecto, o '' si no hay ninguna */
  function actual() {
    try {
      const valor = PropertiesService.getScriptProperties().getProperty(CLAVE) || '';
      return VALIDAS.indexOf(valor) === -1 ? '' : valor;
    } catch (e) {
      return '';   // sin propiedades la app abre igual, solo sin decorar
    }
  }

  /** Solo ADMIN. valor '' la apaga. Devuelve cómo quedó. */
  function guardar(token, valor) {
    Auth.requiereRol(token, [Config.ROLES.ADMIN]);
    const props = PropertiesService.getScriptProperties();
    if (!valor) props.deleteProperty(CLAVE);
    else if (VALIDAS.indexOf(valor) === -1) throw new Error('Temporada desconocida: ' + valor);
    else props.setProperty(CLAVE, valor);
    return actual();
  }

  // ---------- Lo colectivo (ofrenda, árbol) ----------

  const ssId_ = () => Config.SPREADSHEET_IDS.USUARIOS();
  const correo_ = (v) => String(v || '').trim().toLowerCase();
  const limpio_ = (v) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXTO);

  /** El año de la temporada: la Navidad sigue en enero (hasta Reyes), y ese enero es del año anterior */
  function anio_(tipo) {
    const hoy = new Date();
    return tipo === 'navidad' && hoy.getMonth() === 0 ? hoy.getFullYear() - 1 : hoy.getFullYear();
  }

  /** Los renglones del año, como están en la hoja ([] si la hoja aún no existe) */
  function registros_(tipo) {
    const c = COLECTIVOS[tipo];
    const anio = anio_(tipo);
    return CacheHojas.recordar(tipo + '_colectivo_v1_' + anio, [[ssId_(), c.hoja]], () => {
      try {
        SheetUtils.getSheet(ssId_(), c.hoja);
      } catch (e) {
        if (String(e.message).indexOf('No existe la hoja') === -1) throw e;
        return [];
      }
      return SheetUtils.getAll(ssId_(), c.hoja)
        .filter((f) => f['ID'] && Number(f['AÑO']) === anio)
        .map((f) => ({ id: String(f['ID']), correo: correo_(f['CORREO']), texto: String(f[c.texto] || '').trim(), color: String(f['COLOR'] || '') }));
    });
  }

  /** Lo que ve una persona: los textos (sin autor), cuántos hay y el suyo */
  function vista_(tipo, sesion) {
    const yo = correo_(sesion.correo);
    const regs = registros_(tipo);
    const mio = regs.find((r) => r.correo === yo) || null;
    const moderar = sesion.rol === Config.ROLES.ADMIN;
    if (tipo === 'muertos') {
      return {
        total: regs.length,
        // Las más nuevas primero; sin nombre cuentan en el total pero no salen en la lista
        memorias: regs.filter((v) => v.texto).reverse().map((v) => ({ id: v.id, memoria: v.texto, mia: v.correo === yo })),
        mia: mio ? { id: mio.id, memoria: mio.texto } : null,
        moderar,
        encendida: actual() === 'muertos',
      };
    }
    return {
      total: regs.length,
      // Todas, en el orden en que se colgaron (así cada esfera conserva su lugar en el árbol)
      esferas: regs.map((r) => ({ id: r.id, deseo: r.texto, color: colorEsfera_(r.color), mia: r.correo === yo })),
      mia: mio ? { id: mio.id, deseo: mio.texto, color: colorEsfera_(mio.color) } : null,
      moderar,
      abierto: actual() === 'navidad',
    };
  }

  const colorEsfera_ = (c) => (COLORES_ESFERA.indexOf(c) === -1 ? COLORES_ESFERA[0] : c);

  /** La pestaña, lista para escribir (SheetUtils: ahí se conecta la bitácora) */
  function tabla_(tipo) {
    const c = COLECTIVOS[tipo];
    const hoja = SheetUtils.asegurarPestana(ssId_(), c.hoja, c.encabezados, { soloCrear: true });
    return SheetUtils.tabla(hoja, { encabezados: c.encabezados });
  }

  /** Renglón (1 = encabezados) del registro con ese ID, o 0 */
  function renglonDe_(hoja, id) {
    const n = hoja.getLastRow() - 1;
    if (n < 1) return 0;
    const ids = hoja.getRange(2, 1, n, 1).getValues();
    for (let i = 0; i < n; i++) if (String(ids[i][0]) === String(id)) return i + 2;
    return 0;
  }

  /** Escribe el de quien llama, o se lo cambia si ya tenía uno este año */
  function escribir_(tipo, token, texto, color) {
    const sesion = Auth.validarSesion(token);
    if (actual() !== tipo) throw new Error(tipo === 'navidad' ? 'El árbol no está abierto.' : 'La ofrenda no está abierta.');
    const c = COLECTIVOS[tipo];
    Candado.con(() => {
      const t = tabla_(tipo);
      const mio = registros_(tipo).find((r) => r.correo === correo_(sesion.correo));
      const renglon = mio ? renglonDe_(t.hoja, mio.id) : 0;
      if (renglon) {
        const cambios = { [c.texto]: texto };
        if (color) cambios['COLOR'] = color;
        SheetUtils.cambiarCeldas(t, [{ fila: renglon, cambios }]);
      } else {
        const fila = [Utilities.getUuid().slice(0, 8), new Date(), anio_(tipo), sesion.correo || '', sesion.nombre || '', texto];
        if (color) fila.push(color);
        SheetUtils.agregarFilas(t, [fila]);
      }
    });
    return vista_(tipo, sesion);
  }

  /** Quita un registro: el propio, o cualquiera si es ADMIN (moderación) */
  function quitar_(tipo, token, id) {
    const sesion = Auth.validarSesion(token);
    const reg = registros_(tipo).find((r) => r.id === String(id));
    if (!reg) return vista_(tipo, sesion);
    if (reg.correo !== correo_(sesion.correo) && sesion.rol !== Config.ROLES.ADMIN) {
      throw new Error(tipo === 'navidad' ? 'Solo quien colgó la esfera (o un administrador) la puede quitar.'
        : 'Solo quien encendió la vela (o un administrador) la puede quitar.');
    }
    Candado.con(() => {
      const t = tabla_(tipo);
      const renglon = renglonDe_(t.hoja, id);
      if (renglon) SheetUtils.borrarFilas(t, [renglon]);
    });
    return vista_(tipo, sesion);
  }

  // Día de Muertos: la ofrenda
  const ofrenda = (token) => vista_('muertos', Auth.validarSesion(token));
  const encender = (token, memoria) => escribir_('muertos', token, limpio_(memoria), '');
  const apagar = (token, id) => quitar_('muertos', token, id);

  // Navidad: el árbol de buenos deseos
  const arbol = (token) => vista_('navidad', Auth.validarSesion(token));
  const colgar = (token, deseo, color) => escribir_('navidad', token, limpio_(deseo), colorEsfera_(String(color || '')));
  const quitarEsfera = (token, id) => quitar_('navidad', token, id);

  return { actual, guardar, ofrenda, encender, apagar, arbol, colgar, quitarEsfera };
})();
