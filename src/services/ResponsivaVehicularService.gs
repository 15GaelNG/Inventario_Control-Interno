/**
 * ResponsivaVehicularService.gs
 * Responsiva vehicular firmada (formato F-CI01-045) — hoja propia `RESPONSIVA VEHICULAR`,
 * separada de VEHICULOS: la mayoría de sus columnas (Tarjeta de circulación, Licencia, INE,
 * Área, Lugar de resguardo, accesorios entregados…) son propias del documento y no existen
 * en el catálogo de vehículos.
 *
 * Es un registro de solo alta (no se edita, como ReasignacionesVehicularesService): cambiar a
 * mano una responsiva ya firmada desincronizaría el documento del historial real. Sí se puede
 * eliminar (solo ADMIN) para corregir un error de captura.
 *
 * Dar de alta una responsiva con un RESPONSABLE distinto al actual del vehículo también
 * actualiza RESPONSABLE VEHICULO / NO EMPLEADO / DEPARTAMENTO en la misma operación (bajo
 * candado) vía VehiculosService.actualizar(), que de paso ya deja su propio rastro en Cambios
 * Vehículos — mismo patrón que ReasignacionesVehicularesService, sin duplicar esa lógica aquí.
 * Esto corre siempre al CREAR el renglón (presencial o a distancia) y nunca al completar una
 * firma a distancia: VehiculosService.actualizar exige una sesión con permiso, y quien completa
 * una firma a distancia no necesariamente tiene una — la reasignación ya quedó decidida por
 * quien capturó, la firma solo falta para el papel.
 *
 * Las firmas (Responsable, Jefe Directo, Entrega/CI) NO se guardan en la hoja: llegan como
 * { base64, mimeType } por campo, se insertan directo en el PDF (PdfService.generar, mismo
 * motor que Inspección) y, aparte, se respaldan como imagen suelta en CARPETA_IMAGENES (sin
 * ligarlas desde la hoja — decisión del usuario, 06-oct-2026). Si el PDF o el respaldo de una
 * firma fallan, la responsiva ya quedó guardada — se avisa en vez de perder la captura.
 *
 * Firma a distancia (opciones.remoto / opciones.remotoJefe en crear): el responsable y el jefe
 * pueden firmar cada quien por SU PROPIA liga, independiente uno del otro -- no es la misma
 * página ni hace falta que coincidan en tiempo o dispositivo. Cada uno tiene su propio token de
 * un solo uso (TOKEN FIRMA / TOKEN FIRMA JEFE) y, si no está presente, el renglón se guarda sin
 * su firma, en ESTADO FIRMA="PENDIENTE". Quien entrega (CI) siempre firma al capturar -- nunca
 * se difiere -- así que en cuanto se difiere CUALQUIERA de los otros dos, su firma (y la del que
 * sí firmó presencial, si solo se difirió uno) se guarda temporalmente (columnas …TEMP, como
 * JSON) hasta que la ÚLTIMA liga pendiente se complete: ESE es el momento en que de verdad se
 * junta todo y se genera el PDF (intentarFinalizar_). completarFirma()/completarFirmaJefe() no
 * piden `token` de sesión ni pasan por Permisos -- el TOKEN FIRMA de la liga ya es la credencial
 * de esa llamada (quien firma puede no tener usuario en el sistema).
 */

const ResponsivaVehicularService = (function () {
  const SHEET = 'RESPONSIVA VEHICULAR';
  const ID_COLUMN = 'ID';
  const MODULO = 'vehiculos.responsiva';
  const ZONA = 'America/Mexico_City';
  const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

  // Doc de Google con los marcadores <<CAMPO>> (formato F-CI01-045, corregido por el área).
  const PLANTILLA = '1JCbmKTFkSQlY5mXG0RFi54K3d7rSyuO_lb4oVCHjmHc';
  // La misma responsiva en HTML (src/html/pdf/responsiva-vehicular.html, PdfHtml.gs): la usa cuando está encendida
  const DOCUMENTO_HTML = 'responsiva-vehicular';

  // Carpetas de Drive dedicadas a esta responsiva (decisión del usuario, 06-oct-2026) --
  // no la carpeta general de REPORTES que usan los demás módulos.
  // Por nombre dentro de la raíz de la app (DriveUtils.carpetaEnRaiz): cada proyecto usa las suyas
  const CARPETA_IMAGENES = 'RESPONSIVAS VEHICULARES_Images';
  // El PDF (y la copia temporal de la vista previa) va al expediente del vehículo en su NUCO (ExpedienteNuco,
  // 08-oct-2026): la carpeta RESPONSIVAS_VEHICULARES de la raíz ya no se usa.

  // Caja de las firmas en el PDF: la misma que usa InspeccionesService (150 × 60 pt).
  const FIRMA_PDF = { ancho: 150, alto: 60 };

  // Firma a distancia: cuánto dura cada liga antes de que haya que mandar una nueva. Empezó en 5
  // días; a 15 días a petición del usuario (15-oct-2026, mismo plazo que ya se le puso a Arqueos).
  const FIRMA_REMOTA_DIAS_VIGENCIA = 15;

  // [campo del PDF, columna …TEMP en la hoja] de las tres firmas -- una sola lista para
  // imagenesDesdeTemp_, regenerarLiga y completarFirma/completarFirmaJefe (migrarFirmaTempLegacySiHaceFalta_).
  const CAMPOS_FIRMA_ = [['FIRMA RESPONSABLE', 'FIRMA RESPONSABLE TEMP'], ['FIRMA JEFE', 'FIRMA JEFE TEMP'], ['FIRMA CI', 'FIRMA CI TEMP']];

  // El vehículo se entrega con... (SI/NO cada uno; columna = <<IF([CLAVE]="SI",...)>> en la plantilla)
  const ACCESORIOS = [
    'GATO HIDRAULICO', 'GATO MECANICO', 'LLAVE CRUZ', 'MANERAL', 'LLANTA REFACCION',
    'KIT SEGURIDAD', 'PARASOL', 'TAPETES RUDO', 'TAPETES ALFOMBRA', 'CUBRE VOLANTE',
    'CUBRE ASIENTOS', 'BED LINER', 'CUBIERTA BATEA',
  ];

  const COLUMNAS_RESUMEN = [
    ID_COLUMN, 'FECHA', 'ID VEHICULO', 'FOLIO VEHICULO', 'NUCCO', 'RESPONSABLE', 'DEPARTAMENTO', 'ESTADO FIRMA',
    'TOKEN FIRMA', 'TOKEN FIRMA JEFE', 'FIRMADO POR', 'FIRMADO POR JEFE', 'PDF', 'REGISTRADO POR',
    'TIPO RESPONSIVA', 'FECHA FIN PRESTAMO', 'ESTATUS PRESTAMO', 'RESPONSABLE ANTERIOR',
  ];

  // Valores válidos de TIPO RESPONSIVA / ESTATUS PRESTAMO (Préstamo Vehicular).
  const TIPO_DEFINITIVA = 'DEFINITIVA';
  const TIPO_PRESTAMO = 'PRESTAMO';
  const PRESTAMO_EN_CURSO = 'EN PRESTAMO';
  const PRESTAMO_DEVUELTO = 'DEVUELTO';

  function ssId() {
    return Config.SPREADSHEET_IDS.VEHICULOS();
  }

  function hoja_() {
    return SheetUtils.getSheet(ssId(), SHEET);
  }

  function filaAResumen_(datos, i) {
    return {
      ID: datos[ID_COLUMN][i],
      FECHA: HojaServicio.fechaISO(datos['FECHA'][i]),
      ID_VEHICULO: datos['ID VEHICULO'][i] || '',
      FOLIO_VEHICULO: datos['FOLIO VEHICULO'][i] || '',
      NUCCO: datos['NUCCO'][i] || '',
      RESPONSABLE: datos['RESPONSABLE'][i] || '',
      DEPARTAMENTO: datos['DEPARTAMENTO'][i] || '',
      // En blanco (renglones de antes de esta función) = ya estaba firmado presencial
      ESTADO_FIRMA: datos['ESTADO FIRMA'][i] || 'FIRMADO',
      TOKEN_FIRMA: datos['TOKEN FIRMA'][i] || '',
      TOKEN_FIRMA_JEFE: datos['TOKEN FIRMA JEFE'][i] || '',
      // Esa parte ya firmó a distancia -- aunque la otra siga pendiente y el token ya esté
      // vacío. Lo usa "Generar nueva liga" para saber si hay algo de esa parte que regenerar.
      FIRMADO_POR: datos['FIRMADO POR'][i] || '',
      FIRMADO_POR_JEFE: datos['FIRMADO POR JEFE'][i] || '',
      PDF: datos['PDF'][i] || '',
      REGISTRADO_POR: datos['REGISTRADO POR'][i] || '',
      // En blanco (renglones de antes de Préstamo Vehicular) = responsiva definitiva de siempre.
      TIPO_RESPONSIVA: datos['TIPO RESPONSIVA'][i] || TIPO_DEFINITIVA,
      FECHA_FIN_PRESTAMO: HojaServicio.fechaISO(datos['FECHA FIN PRESTAMO'][i]) || '',
      ESTATUS_PRESTAMO: datos['ESTATUS PRESTAMO'][i] || '',
      RESPONSABLE_ANTERIOR: datos['RESPONSABLE ANTERIOR'][i] || '',
    };
  }

  /** Un registro completo por ID (para "Ver completo" en la ficha de Vehículos). */
  function buscarPorId(token, id) {
    Permisos.puedeLeer(token, MODULO);
    const found = SheetUtils.findById(ssId(), SHEET, id, ID_COLUMN);
    return found ? found.data : null;
  }

  /** Responsivas de UN vehículo (para la ficha de Vehículos), por su ID, más recientes primero. */
  function listarPorVehiculo(token, id) {
    return listarPor_(token, 'ID VEHICULO', id);
  }
  function listarPorFolio(token, folio) {
    return listarPor_(token, 'FOLIO VEHICULO', folio);
  }

  /** Todas las responsivas de tipo Préstamo (cualquier vehículo), más recientes primero -- EN
   *  PRESTAMO y DEVUELTO juntas, la pantalla filtra por estatus (panel "Préstamos" de la lista
   *  de Vehículos: el KPI "En préstamo" abre esto, nunca filtra la tabla de vehículos -- el
   *  ESTATUS del vehículo y el de su préstamo son cosas distintas, a propósito). */
  function listarPrestamos(token) {
    Permisos.puedeLeer(token, MODULO);
    const sheet = hoja_();
    const { filas, datos } = SheetUtils.leerColumnasDeHoja(sheet, COLUMNAS_RESUMEN);
    const resultado = [];
    for (let i = filas - 1; i >= 0; i--) {
      if (!datos[ID_COLUMN][i]) continue;
      if (String(datos['TIPO RESPONSIVA'][i] || '').trim().toUpperCase() !== TIPO_PRESTAMO) continue;
      resultado.push(filaAResumen_(datos, i));
    }
    return resultado;
  }

  function listarPor_(token, columna, valor) {
    Permisos.puedeLeer(token, MODULO);
    if (!valor) return [];
    const sheet = hoja_();
    const { filas, datos } = SheetUtils.leerColumnasDeHoja(sheet, COLUMNAS_RESUMEN);
    const resultado = [];
    for (let i = filas - 1; i >= 0; i--) {
      if (!datos[ID_COLUMN][i]) continue;
      if (String(datos[columna][i] || '') !== String(valor)) continue;
      resultado.push(filaAResumen_(datos, i));
    }
    return resultado;
  }

  /** La liga que se manda a quien tiene que firmar a distancia (responsable o jefe, cada uno
   *  con la suya -- ver el comentario del archivo). Usa el despliegue público si ya está
   *  configurado (Config.urlFirmaPublica) -- así la puede abrir alguien sin cuenta de dominio;
   *  si no, cae al despliegue normal de siempre (igual que antes). */
  function construirLiga_(tokenFirma, quien) {
    const base = Config.urlFirmaPublica() || ScriptApp.getService().getUrl();
    return base + '?firmar=1&tipo=responsiva' +
      (quien === 'jefe' ? '&quien=jefe' : '') + '&token=' + encodeURIComponent(tokenFirma);
  }

  /**
   * "Copiar liga de nuevo" desde la pestaña: SIEMPRE se arma aquí, nunca en el navegador --
   * dentro de la app, location.origin es el sandbox de Apps Script
   * (…-script.googleusercontent.com/userCodeAppPanel), no la URL real, así que una liga
   * armada del lado del cliente no abre para nadie más (8-oct, confirmado con el usuario).
   */
  function ligaDeToken(token, tokenFirma, quien) {
    Permisos.puedeLeer(token, MODULO);
    return construirLiga_(tokenFirma, quien);
  }

  /** "Generar nueva liga" (botón manual, ficha de Vehículos): token nuevo para una liga
   *  PENDIENTE que venció, se perdió, o YA SE USÓ PERO FIRMARON MAL y la otra parte todavía no
   *  completa (el documento sigue sin cerrarse) -- sin crear otro registro. El link viejo deja
   *  de servir solo: buscarPorToken_ ya no lo encuentra en ninguna fila en cuanto se sobrescribe.
   *  Si esa parte ya había firmado, se borra su firma anterior (Drive incluido, igual que al
   *  eliminar el registro) para que no se use por accidente si la otra parte completa antes de
   *  que ésta vuelva a firmar. */
  function regenerarLiga(token, id, quien) {
    Permisos.puedeEditar(token, MODULO);
    const encontrado = SheetUtils.findById(ssId(), SHEET, id, ID_COLUMN);
    if (!encontrado) throw new Error('No se encontró el registro.');
    const fila = encontrado.data;
    if (String(fila['ESTADO FIRMA'] || '') !== 'PENDIENTE') {
      throw new Error('Esta firma ya se completó; no se puede generar una liga nueva.');
    }
    const columnaToken = quien === 'jefe' ? 'TOKEN FIRMA JEFE' : 'TOKEN FIRMA';
    const columnaExpira = quien === 'jefe' ? 'TOKEN FIRMA JEFE EXPIRA' : 'TOKEN FIRMA EXPIRA';
    const columnaTemp = quien === 'jefe' ? 'FIRMA JEFE TEMP' : 'FIRMA RESPONSABLE TEMP';
    const columnaFirmadoPor = quien === 'jefe' ? 'FIRMADO POR JEFE' : 'FIRMADO POR';
    // Si esta parte nunca tuvo liga (ni pendiente ni ya usada) es que firmó presencial al crear
    // el registro -- no hay nada que regenerar, y borrar su TEMP tiraría una firma de verdad.
    if (!fila[columnaToken] && !fila[columnaFirmadoPor]) {
      throw new Error('Esta parte firmó presencial, no a distancia; no hay liga que regenerar.');
    }
    borrarFirmaTempSiHay_(fila[columnaTemp]);
    const tokenNuevo = Utilities.getUuid();
    const cambios = {};
    cambios[columnaToken] = tokenNuevo;
    cambios[columnaExpira] = new Date(Date.now() + FIRMA_REMOTA_DIAS_VIGENCIA * 24 * 60 * 60 * 1000);
    cambios[columnaTemp] = '';
    cambios[columnaFirmadoPor] = '';
    // SheetUtils.update reescribe el RENGLÓN COMPLETO, no solo las columnas de `cambios`: si
    // otra …TEMP se quedó con el base64 crudo de antes del arreglo del 9-oct, reescribir el
    // renglón para cambiar nomás el token puede tronar "excede el máximo de 50000 caracteres"
    // por un campo que ni se estaba tocando (bug real, 14-oct-2026).
    Object.assign(cambios, migrarOtrasFirmasTempSiHaceFalta_(fila, columnaTemp));
    SheetUtils.update(ssId(), SHEET, id, cambios, ID_COLUMN);
    return construirLiga_(tokenNuevo, quien);
  }

  /** El renglón completo (todas sus columnas) por el token vigente de la columna dada;
   *  null si no hay match. */
  function buscarPorToken_(tokenFirma, columna) {
    const limpio = String(tokenFirma || '').trim();
    if (!limpio) return null;
    return SheetUtils.getAll(ssId(), hoja_().getName()).find((f) => String(f[columna] || '') === limpio) || null;
  }

  /** ¿Ya no falta ninguna liga pendiente? (ni la del responsable ni la del jefe). Se evalúa
   *  sobre la fila YA actualizada en memoria (con el token que se acaba de limpiar). */
  function listoParaFinalizar_(fila) {
    return !fila['TOKEN FIRMA'] && !fila['TOKEN FIRMA JEFE'];
  }

  /**
   * Una columna …TEMP nunca guarda el base64 directo: Sheets no deja más de 50,000 caracteres
   * por celda y una firma por FOTO (no por trazo) fácil lo rebasa -- el JPEG de hasta 1200 px
   * que arma componentes/firma.html puede pesar 100-300 KB, 130,000-400,000 caracteres en
   * base64 (bug real, 9-oct: "límite de 50000" al mandar una liga con firma por foto). Se
   * guarda como archivo chico en la misma carpeta que ya usan las firmas finales
   * (CARPETA_IMAGENES) y en la celda solo va su ID -- un puñado de caracteres, sin importar
   * qué tan pesada sea la foto.
   */
  function guardarFirmaTemp_(campo, imagen) {
    const nombreImagen = PdfService.nombreArchivo([campo, 'temp', Utilities.getUuid()]) + (imagen.mimeType === 'image/jpeg' ? '.jpg' : '.png');
    const blob = Utilities.newBlob(Utilities.base64Decode(imagen.base64), imagen.mimeType || 'image/png', nombreImagen);
    const archivo = DriveUtils.crearArchivo(DriveUtils.carpetaEnRaiz(CARPETA_IMAGENES), blob);
    return JSON.stringify({ archivoId: archivo.getId(), mimeType: imagen.mimeType || 'image/png' });
  }

  /** Si una columna …TEMP todavía tiene el base64 crudo de una liga de antes del arreglo del
   *  9-oct (leerFirmaTemp_ la sigue sabiendo leer así), la pasa a archivo de Drive como si fuera
   *  una captura nueva (guardarFirmaTemp_) y regresa el JSON chico que hay que guardar en su
   *  lugar. null si no había nada que migrar (vacía, o ya es la forma nueva con archivoId) --
   *  regenerarLiga lo usa para que el renglón no vuelva a cargar con un valor que puede exceder
   *  el límite de la celda la próxima vez que algo tenga que reescribir el renglón completo. */
  function migrarFirmaTempLegacySiHaceFalta_(valor, campo) {
    if (!valor) return null;
    let datos;
    try { datos = JSON.parse(valor); } catch (e) { return null; }
    if (!datos || !datos.base64 || datos.archivoId) return null;
    return guardarFirmaTemp_(campo, datos);
  }

  /** Lo que hay que agregar a un `cambios` de SheetUtils.update para que ninguna columna …TEMP
   *  DISTINTA a `columnaExcluir` (la que ya se está escribiendo aparte) se quede con el base64
   *  crudo de antes del 9-oct -- completarFirma/completarFirmaJefe/regenerarLiga lo usan antes
   *  de cada escritura parcial. Nació porque SheetUtils.update reescribía el renglón completo y reenviar una
   *  columna vieja podía tronar el límite de 50,000 por celda (14-oct); desde el 15-oct solo escribe lo que cambia,
   *  así que ya no truena: se queda porque de paso migra la firma vieja. */
  function migrarOtrasFirmasTempSiHaceFalta_(fila, columnaExcluir) {
    const cambios = {};
    CAMPOS_FIRMA_.filter(([, columna]) => columna !== columnaExcluir).forEach(([campo, columna]) => {
      const migrado = migrarFirmaTempLegacySiHaceFalta_(fila[columna], campo);
      if (migrado !== null) cambios[columna] = migrado;
    });
    return cambios;
  }

  /**
   * Lee lo que haya en una columna …TEMP: un archivo de Drive (guardarFirmaTemp_, lo normal
   * desde este arreglo) o, al revés, el base64 directo que dejó una liga creada ANTES de este
   * arreglo y que seguía pendiente al momento de desplegarlo -- sin esto, esa firma se perdía
   * en silencio (ni error ni aviso, solo faltaba del PDF) en cuanto alguien la completaba.
   * null si no hay nada o el archivo ya no existe.
   */
  function leerFirmaTemp_(valor) {
    if (!valor) return null;
    let datos;
    try { datos = JSON.parse(valor); } catch (e) { return null; }
    if (!datos) return null;
    if (datos.archivoId) {
      const archivo = DriveApp.getFileById(datos.archivoId);
      return { base64: Utilities.base64Encode(archivo.getBlob().getBytes()), mimeType: datos.mimeType || 'image/png' };
    }
    if (datos.base64) return { base64: datos.base64, mimeType: datos.mimeType || 'image/png' };
    return null;
  }

  /** Borra de Drive el archivo temporal de una columna …TEMP ya junta con las demás (el PDF
   *  final ya tiene su propio respaldo en Drive, aparte -- este solo servía para esperar). */
  function borrarFirmaTempSiHay_(valor) {
    if (!valor) return;
    try {
      const datos = JSON.parse(valor);
      if (datos && datos.archivoId) DriveUtils.aPapelera(DriveApp.getFileById(datos.archivoId));
    } catch (e) { /* no-op: si no se pudo borrar, queda un archivo suelto en Drive, nada más */ }
  }

  /** Las firmas que ya se tienen guardadas en las columnas TEMP, listas para el PDF. */
  function imagenesDesdeTemp_(fila) {
    const imagenesPdf = {};
    CAMPOS_FIRMA_.forEach(([campo, columna]) => {
      const guardada = fila[columna];
      if (!guardada) return;
      try {
        const datos = leerFirmaTemp_(guardada);
        if (datos) imagenesPdf[campo] = Object.assign({}, datos, FIRMA_PDF);
      } catch (e) { /* se ignora, sin esa firma */ }
    });
    return imagenesPdf;
  }

  /**
   * Respalda cada firma como imagen suelta en Drive, genera el PDF y guarda su URL -- lo
   * mismo sin importar si las firmas se capturaron en persona (crear) o llegaron por una o dos
   * ligas (completarFirma/completarFirmaJefe). Si algo de esto falla, el renglón ya estaba
   * guardado desde antes: se regresa el aviso en vez de perder la captura.
   *
   * Antes de cerrar el documento como FIRMADO, revisa que CADA …TEMP que sí tiene algo guardado
   * haya llegado a `imagenesPdf` -- si a alguna no se le pudo leer la imagen (imagenesDesdeTemp_
   * la salta en silencio si el archivo de Drive ya no existe o no se pudo leer), NO se cierra el
   * documento: generaría un PDF incompleto marcado como Firmado, sin ningún aviso, y ya no se
   * podría volver a mandar una liga (bug real, visto en producción 14-oct-2026 con una firma de
   * adherente que nunca se guardó). Se persiste el estado actual de `fila` tal cual lo dejó quien
   * llamó (su propia firma recién completada incluida -- nunca queda huérfana) y se avisa,
   * dejando el documento PENDIENTE para poder reintentar.
   */
  function generarPdfYGuardar_(id, fila, imagenesPdf, ahora, camposExtra, cronoDe) {
    // Cuánto tarda cada paso (Ejecuciones, [tiempo] responsiva …): el PDF es solo uno (10-nov: 59 s en un DEV, 4 del PDF)
    const crono = cronoDe || Cronometro.iniciar('responsiva ' + id);
    const marcar = (paso) => crono.marcar(paso);
    const faltantes = CAMPOS_FIRMA_.filter(([campo, columna]) => fila[columna] && !imagenesPdf[campo]).map(([campo]) => campo);
    if (faltantes.length) {
      const cambiosParciales = {};
      CAMPOS_FIRMA_.forEach(([, columna]) => { cambiosParciales[columna] = fila[columna]; });
      ['TOKEN FIRMA', 'TOKEN FIRMA EXPIRA', 'TOKEN FIRMA JEFE', 'TOKEN FIRMA JEFE EXPIRA', 'FIRMADO POR', 'FIRMADO POR JEFE']
        .forEach((columna) => { cambiosParciales[columna] = fila[columna]; });
      try {
        SheetUtils.update(ssId(), hoja_().getName(), id, cambiosParciales, ID_COLUMN);
      } catch (e) { /* mejor esfuerzo: si ni esto se guarda, se avisa igual */ }
      return {
        ID: id, PDF: null, pendiente: true,
        aviso: 'No se pudo leer ' + (faltantes.length > 1 ? 'las firmas de ' : 'la firma de ') + faltantes.join(' y ') +
          '. Lo demás quedó guardado, pero el documento sigue pendiente -- avisa a soporte para recuperar esa firma.',
      };
    }
    const avisos = [];
    const esPrestamo = String(fila['TIPO RESPONSIVA'] || '').trim().toUpperCase() === TIPO_PRESTAMO;
    let pdf = null;
    try {
      Object.keys(imagenesPdf).forEach((campo) => {
        try {
          const img = imagenesPdf[campo];
          const nombreImagen = PdfService.nombreArchivo([
            campo, fila['RESPONSABLE'], fila['PLACA'] || fila['FOLIO VEHICULO'], PdfService.fechaParaNombre(ahora),
          ]) + '.png';
          const blob = Utilities.newBlob(Utilities.base64Decode(img.base64), img.mimeType || 'image/png', nombreImagen);
          // En el expediente del NUCO (12-oct-2026): 5.-RESPONSIVA/FIRMAS/FIRMA …-0088 <fecha>.png; sin NUCCO, donde siempre
          const archivo = ExpedienteNuco.tieneNuco(fila['NUCCO'])
            ? ExpedienteNuco.guardar(blob, ExpedienteNuco.carpeta(fila['NUCCO'], 'RESPONSIVA', [ExpedienteNuco.FIRMAS]),
              '' + campo, fila['NUCCO'], ahora, img.mimeType === 'image/jpeg' ? '.jpg' : '.png')
            : DriveUtils.crearArchivo(DriveUtils.carpetaEnRaiz(CARPETA_IMAGENES), blob);
          DriveUtils.compartirLoMasAmplioPosible(archivo);
        } catch (e) {
          avisos.push('No se pudo respaldar ' + campo.toLowerCase() + ' en Drive: ' + e.message);
        }
        marcar('respaldar ' + campo.toLowerCase());
      });

      const datosPdf = Object.assign({}, fila, {
        'DIA': Utilities.formatDate(ahora, ZONA, 'd'),
        'MES': MESES[Number(Utilities.formatDate(ahora, ZONA, 'M')) - 1],
        'AÑO': Utilities.formatDate(ahora, ZONA, 'yyyy'),
      });
      const carpetaPdf = ExpedienteNuco.carpeta(fila['NUCCO'], 'RESPONSIVA', esPrestamo ? [ExpedienteNuco.PRESTAMOS] : undefined).getId();
      marcar('carpeta del expediente');
      pdf = PdfService.generar({
        plantillaId: PLANTILLA,
        // En HTML cuando el documento ya está encendido para este entorno (PdfHtml.DOCUMENTOS); si no, el Doc de siempre
        html: PdfHtml.encendido(DOCUMENTO_HTML) ? DOCUMENTO_HTML : undefined,
        datos: datosPdf,
        imagenes: imagenesPdf,
        // Directo en el expediente del vehículo (NUCOS VEHICULOS/<NUCO>/1.-DOCUMENTACIÓN/5.-RESPONSIVA; un préstamo,
        // en 5.-RESPONSIVA/PRESTAMOS: no es la responsiva del dueño y no la desplaza)
        carpetaId: carpetaPdf,
        nombre: PdfService.nombreArchivo([
          'RESPONSIVA VEHICULAR', fila['RESPONSABLE'], fila['PLACA'] || fila['FOLIO VEHICULO'], PdfService.fechaParaNombre(ahora),
        ]),
      });
      // Su nombre en el expediente (RESPONSIVA-0088.pdf) y, si es responsiva, la vigente pasa a RESPONSIVAS ANTERIORES.
      // Si esto falla el PDF ya existe y queda ligado: solo se avisa.
      try {
        marcar('pdf');
        ExpedienteNuco.archivar(DriveApp.getFileById(pdf.fileId), fila['NUCCO'], 'RESPONSIVA', { prestamo: esPrestamo });
      } catch (e) {
        avisos.push('El PDF se generó, pero no se pudo acomodar en el expediente del NUCO: ' + e.message);
      }
      marcar('archivar en el expediente');
      SheetUtils.update(ssId(), hoja_().getName(), id, Object.assign({
        'PDF': pdf.url, 'ESTADO FIRMA': 'FIRMADO',
        'TOKEN FIRMA': '', 'TOKEN FIRMA EXPIRA': '', 'TOKEN FIRMA JEFE': '', 'TOKEN FIRMA JEFE EXPIRA': '',
        'FIRMA RESPONSABLE TEMP': '', 'FIRMA JEFE TEMP': '', 'FIRMA CI TEMP': '',
      }, camposExtra || {}), ID_COLUMN);
      // Los archivos temporales de Drive (guardarFirmaTemp_) ya sirvieron: el PDF ya quedó con
      // su propia firma respaldada arriba. Si alguno no se pudo borrar, queda un archivo suelto
      // en Drive -- no afecta nada más.
      ['FIRMA RESPONSABLE TEMP', 'FIRMA JEFE TEMP', 'FIRMA CI TEMP'].forEach((columna) => borrarFirmaTempSiHay_(fila[columna]));
      marcar('ligar y limpiar');
    } catch (e) {
      avisos.push('Se guardó, pero no se pudo generar el PDF: ' + e.message);
    }
    crono.anotar();
    return { ID: id, PDF: pdf ? pdf.url : null, aviso: avisos.join(' ') };
  }

  /**
   * Registra una responsiva y, si el responsable es distinto al actual del vehículo, actualiza
   * el vehículo en la misma operación (candado) -- sin importar si las firmas son presenciales
   * o a distancia: la reasignación ya la decidió quien captura, aquí y ahora, con su sesión.
   *
   * opciones.remoto: no exige la firma del responsable, le genera su propia liga.
   * opciones.remotoJefe: le genera al jefe su propia liga (independiente de la del responsable);
   *   la firma del jefe NUNCA es obligatoria -- esto es solo para pedirla a distancia en vez de
   *   dejarla en blanco. Los dos se pueden usar juntos o por separado.
   * Si ninguna de las dos aplica: exige lo que corresponda y genera el PDF de una vez, como
   * siempre. Si cualquiera aplica, el PDF se genera hasta que TODAS las ligas que se hayan
   * mandado se completen (ver completarFirma/completarFirmaJefe/listoParaFinalizar_).
   *
   * @param {Object} datos      { 'FOLIO VEHICULO', 'RESPONSABLE', ... las demás columnas de captura manual }
   * @param {Object} imagenes   { 'FIRMA RESPONSABLE': {base64,mimeType}, 'FIRMA JEFE': ..., 'FIRMA CI': ... }
   */
  function crear(token, datos, imagenes, opciones) {
    const sesion = Permisos.puedeEditar(token, MODULO);
    const remoto = !!(opciones && opciones.remoto);
    const remotoJefe = !!(opciones && opciones.remotoJefe);
    // El vehículo es su ID ('ID VEHICULO'); el folio solo llega de una página abierta antes del cambio
    const folio = String((datos || {})['ID VEHICULO'] || (datos || {})['FOLIO VEHICULO'] || '').trim();
    if (!folio) throw new Error('Selecciona el vehículo (Folio).');
    const responsable = String((datos || {})['RESPONSABLE'] || '').trim();
    if (!responsable) throw new Error('Captura el responsable.');
    if (!remoto && (!imagenes || !imagenes['FIRMA RESPONSABLE'] || !imagenes['FIRMA RESPONSABLE'].base64)) {
      throw new Error('Falta la firma del responsable.');
    }
    // Quien entrega SIEMPRE firma al capturar, presencial o a distancia -- a diferencia del
    // responsable y del jefe (cada quien puede firmar después por su propia liga), quien
    // entrega es quien está armando este renglón ahora mismo, así que no hay "después" para él.
    if (!imagenes || !imagenes['FIRMA CI'] || !imagenes['FIRMA CI'].base64) {
      throw new Error('Falta la firma de quien entrega.');
    }

    const crono = Cronometro.iniciar('responsiva crear ' + folio);
    return Candado.con(() => {
      crono.marcar('candado');
      const vehiculo = VehiculosService.buscar(token, folio);
      crono.marcar('buscar vehículo');
      if (!vehiculo) throw new Error('No se encontró el vehículo ' + folio);
      const idVehiculo = vehiculo['ID'];
      if (!idVehiculo) throw new Error('El vehículo ' + folio + ' no tiene ID.');

      const ahora = datos['FECHA'] ? new Date(datos['FECHA']) : new Date();
      const id = Ids.nuevo(Entidades.prefijo(SHEET));

      const fila = {
        [ID_COLUMN]: id,
        'FECHA': ahora,
        'FOLIO VEHICULO': vehiculo['FOLIO'] || '',
        'ID VEHICULO': idVehiculo,
        'NUCCO': vehiculo['NUCCO'] || '',
        'MARCA': vehiculo['MARCA'] || '',
        'CLASE': vehiculo['CLASE'] || '',
        'MODELO': vehiculo['MODELO'] || '',
        'COLOR': vehiculo['COLOR'] || '',
        'SERIE VEHICULO': vehiculo['SERIE VEHICULO'] || '',
        'PLACA': vehiculo['PLACA'] || '',
        'RAZON SOCIAL': vehiculo['RAZON SOCIAL'] || '',
        'LUGAR DE RESGUARDO': datos['LUGAR DE RESGUARDO'] || '',
        'ESTADO DE ENTREGA': datos['ESTADO DE ENTREGA'] || '',
        'RESPONSABLE': responsable,
        'NO EMPLEADO': datos['NO EMPLEADO'] || vehiculo['NO EMPLEADO'] || '',
        'DEPARTAMENTO': datos['DEPARTAMENTO'] || vehiculo['DEPARTAMENTO'] || '',
        'AREA': datos['AREA'] || '',
        'PUESTO': datos['PUESTO'] || '',
        'SEDE': datos['SEDE'] || vehiculo['SEDE'] || '',
        'OFICINA / DESARROLLO': datos['OFICINA / DESARROLLO'] || vehiculo['OFICINA / DESARROLLO'] || '',
        'TARJETA DE CIRCULACION': datos['TARJETA DE CIRCULACION'] || '',
        'LICENCIA': datos['LICENCIA'] || '',
        'VIGENCIA LICENCIA': datos['VIGENCIA LICENCIA'] || '',
        'INE': datos['INE'] || '',
        'NO DE INVENTARIO': datos['NO DE INVENTARIO'] || '',
        'POLIZA DE SEGURO': datos['POLIZA DE SEGURO'] || '',
        'VIGENCIA POLIZA': datos['VIGENCIA POLIZA'] || '',
        'OTROS': datos['OTROS'] || '',
        'OBSERVACIONES': datos['OBSERVACIONES'] || '',
        'NOMBRE JEFE': datos['NOMBRE JEFE'] || '',
        'NOMBRE CI': datos['NOMBRE CI'] || sesion.nombre,
        'PDF': '',
        'ESTADO FIRMA': (remoto || remotoJefe) ? 'PENDIENTE' : 'FIRMADO',
        'TOKEN FIRMA': '',
        'TOKEN FIRMA EXPIRA': '',
        'TOKEN FIRMA JEFE': '',
        'TOKEN FIRMA JEFE EXPIRA': '',
        'FIRMA RESPONSABLE TEMP': '',
        'FIRMA JEFE TEMP': '',
        'FIRMA CI TEMP': '',
        'FIRMADO POR': '',
        'FIRMADO POR JEFE': '',
        'REGISTRADO POR': sesion.nombre,
        'FECHA REGISTRO': new Date(),
        'TIPO RESPONSIVA': TIPO_DEFINITIVA,
        'FECHA FIN PRESTAMO': '',
        'ESTATUS PRESTAMO': '',
        'RESPONSABLE ANTERIOR': '',
        'NO EMPLEADO ANTERIOR': '',
        'DEPARTAMENTO ANTERIOR': '',
      };
      ACCESORIOS.forEach((clave) => {
        fila[clave] = String(datos[clave] || '').trim().toUpperCase() === 'SI' ? 'SI' : 'NO';
      });

      let liga = '';
      let ligaJefe = '';
      if (remoto || remotoJefe) {
        // Todo lo que YA se tiene (CI siempre; responsable y/o jefe si no son ellos los que
        // se están difiriendo) se guarda en TEMP hasta que la última liga pendiente complete.
        fila['FIRMA CI TEMP'] = guardarFirmaTemp_('FIRMA CI', imagenes['FIRMA CI']);
        if (!remoto && imagenes['FIRMA RESPONSABLE'] && imagenes['FIRMA RESPONSABLE'].base64) {
          fila['FIRMA RESPONSABLE TEMP'] = guardarFirmaTemp_('FIRMA RESPONSABLE', imagenes['FIRMA RESPONSABLE']);
        }
        if (!remotoJefe && imagenes['FIRMA JEFE'] && imagenes['FIRMA JEFE'].base64) {
          fila['FIRMA JEFE TEMP'] = guardarFirmaTemp_('FIRMA JEFE', imagenes['FIRMA JEFE']);
        }
        if (remoto) {
          const tokenFirma = Utilities.getUuid();
          fila['TOKEN FIRMA'] = tokenFirma;
          fila['TOKEN FIRMA EXPIRA'] = new Date(Date.now() + FIRMA_REMOTA_DIAS_VIGENCIA * 24 * 60 * 60 * 1000);
          liga = construirLiga_(tokenFirma, 'responsable');
        }
        if (remotoJefe) {
          const tokenFirmaJefe = Utilities.getUuid();
          fila['TOKEN FIRMA JEFE'] = tokenFirmaJefe;
          fila['TOKEN FIRMA JEFE EXPIRA'] = new Date(Date.now() + FIRMA_REMOTA_DIAS_VIGENCIA * 24 * 60 * 60 * 1000);
          ligaJefe = construirLiga_(tokenFirmaJefe, 'jefe');
        }
      }

      // Préstamo Vehicular: la misma responsiva, solo que temporal -- mientras dura, el
      // vehículo SÍ se reasigna al que lo recibe (abajo, igual que una definitiva), pero antes
      // se respalda a quién tenía el vehículo justo antes, para poder regresárselo con un clic
      // (devolverPrestamo) sin pedirle que vuelva a firmar: su responsiva de antes nunca dejó
      // de ser válida. FECHA FIN PRESTAMO es solo informativa (no dispara nada solo) y, como el
      // formulario la oculta si no es préstamo, aquí tampoco se confía en que venga vacía sola.
      const tipoResponsiva = String(datos['TIPO RESPONSIVA'] || '').trim().toUpperCase() === TIPO_PRESTAMO
        ? TIPO_PRESTAMO : TIPO_DEFINITIVA;
      fila['TIPO RESPONSIVA'] = tipoResponsiva;
      if (tipoResponsiva === TIPO_PRESTAMO) {
        fila['FECHA FIN PRESTAMO'] = datos['FECHA FIN PRESTAMO'] ? new Date(datos['FECHA FIN PRESTAMO']) : '';
        fila['ESTATUS PRESTAMO'] = PRESTAMO_EN_CURSO;
        fila['RESPONSABLE ANTERIOR'] = vehiculo['RESPONSABLE VEHICULO'] || '';
        fila['NO EMPLEADO ANTERIOR'] = vehiculo['NO EMPLEADO'] || '';
        fila['DEPARTAMENTO ANTERIOR'] = vehiculo['DEPARTAMENTO'] || '';
      }

      // ID PERSONA de la persona capturada, calculado de su nombre (CapitalHumano.LIGAS)
      if (typeof CapitalHumano !== 'undefined') CapitalHumano.conPersona('RESPONSIVA VEHICULAR', fila, fila);
      crono.marcar('persona');
      SheetUtils.insert(ssId(), hoja_().getName(), fila);
      crono.marcar('guardar renglón');

      // Enganche con reasignación: si el responsable que firma es distinto al actual del
      // vehículo, se actualiza en la misma operación. Corre siempre aquí (presencial o a
      // distancia, definitiva o préstamo): es la única sesión con permiso que esta operación
      // va a tener.
      const actual = String(vehiculo['RESPONSABLE VEHICULO'] || '').trim().toUpperCase();
      if (responsable.toUpperCase() !== actual) {
        VehiculosService.actualizar(token, idVehiculo, {
          'RESPONSABLE VEHICULO': responsable,
          'NO EMPLEADO': fila['NO EMPLEADO'],
          'DEPARTAMENTO': fila['DEPARTAMENTO'] || vehiculo['DEPARTAMENTO'],
        });
        crono.marcar('reasignar vehículo');
      }

      if (remoto || remotoJefe) {
        crono.anotar();
        const resultado = { ID: id };
        if (liga) resultado.liga = liga;
        if (ligaJefe) resultado.ligaJefe = ligaJefe;
        return resultado;
      }

      const imagenesPdf = {};
      ['FIRMA RESPONSABLE', 'FIRMA JEFE', 'FIRMA CI'].forEach((campo) => {
        const img = imagenes[campo];
        // FIRMA_PDF: misma caja que usa Inspección (150 × 60 pt) -- sin esto, PdfService
        // no tiene de dónde más sacar un tope y la firma se estira a lo ancho de la celda.
        if (img && img.base64) imagenesPdf[campo] = Object.assign({}, img, FIRMA_PDF);
      });
      return generarPdfYGuardar_(id, fila, imagenesPdf, ahora, {}, crono);
    });
  }

  /** Lo mínimo para pintar la página de firma a distancia del RESPONSABLE (nunca el renglón
   *  completo). */
  function obtenerPendientePorToken(tokenFirma) {
    const fila = buscarPorToken_(tokenFirma, 'TOKEN FIRMA');
    if (!fila) return { vigente: false, motivo: 'no-existe' };
    if (String(fila['ESTADO FIRMA'] || '') !== 'PENDIENTE' || !fila['TOKEN FIRMA']) return { vigente: false, motivo: 'ya-firmado' };
    const expira = fila['TOKEN FIRMA EXPIRA'] ? new Date(fila['TOKEN FIRMA EXPIRA']) : null;
    if (!expira || isNaN(expira.getTime()) || expira.getTime() < Date.now()) return { vigente: false, motivo: 'vencido' };
    return {
      vigente: true,
      documento: 'Responsiva Vehicular',
      nombre: fila['RESPONSABLE'] || '',
      folio: fila['FOLIO VEHICULO'] || '',
      placa: fila['PLACA'] || '',
      marca: fila['MARCA'] || '',
      modelo: fila['MODELO'] || '',
    };
  }

  /** Lo mínimo para pintar la página de firma a distancia del JEFE. */
  function obtenerPendienteJefePorToken(tokenFirmaJefe) {
    const fila = buscarPorToken_(tokenFirmaJefe, 'TOKEN FIRMA JEFE');
    if (!fila) return { vigente: false, motivo: 'no-existe' };
    if (String(fila['ESTADO FIRMA'] || '') !== 'PENDIENTE' || !fila['TOKEN FIRMA JEFE']) return { vigente: false, motivo: 'ya-firmado' };
    const expira = fila['TOKEN FIRMA JEFE EXPIRA'] ? new Date(fila['TOKEN FIRMA JEFE EXPIRA']) : null;
    if (!expira || isNaN(expira.getTime()) || expira.getTime() < Date.now()) return { vigente: false, motivo: 'vencido' };
    return {
      vigente: true,
      documento: 'Responsiva Vehicular',
      // A quién pertenece la responsiva (el jefe firma como jefe DE alguien, no por sí mismo)
      nombre: fila['RESPONSABLE'] || '',
      folio: fila['FOLIO VEHICULO'] || '',
      placa: fila['PLACA'] || '',
      marca: fila['MARCA'] || '',
      modelo: fila['MODELO'] || '',
    };
  }

  /** El PDF tal como va a quedar hasta ahora, con un aviso de "VISTA PREVIA" -- sin guardar
   *  nada en Drive. Para que quien va a firmar (responsable o jefe, por su propia liga) vea el
   *  documento antes de decidir. */
  function vistaPrevia(tokenFirma, quien) {
    const columna = quien === 'jefe' ? 'TOKEN FIRMA JEFE' : 'TOKEN FIRMA';
    const columnaExpira = quien === 'jefe' ? 'TOKEN FIRMA JEFE EXPIRA' : 'TOKEN FIRMA EXPIRA';
    const fila = buscarPorToken_(tokenFirma, columna);
    if (!fila) throw new Error('Esta liga no es válida.');
    if (String(fila['ESTADO FIRMA'] || '') !== 'PENDIENTE') throw new Error('Esta liga ya se usó.');
    const expira = fila[columnaExpira] ? new Date(fila[columnaExpira]) : null;
    if (!expira || isNaN(expira.getTime()) || expira.getTime() < Date.now()) {
      throw new Error('Esta liga ya venció -- pide que te manden una nueva.');
    }
    const ahora = new Date();
    const datosPdf = Object.assign({}, fila, {
      'DIA': Utilities.formatDate(ahora, ZONA, 'd'),
      'MES': MESES[Number(Utilities.formatDate(ahora, ZONA, 'M')) - 1],
      'AÑO': Utilities.formatDate(ahora, ZONA, 'yyyy'),
    });
    return PdfService.generarVistaPrevia({
      plantillaId: PLANTILLA, html: PdfHtml.encendido(DOCUMENTO_HTML) ? DOCUMENTO_HTML : undefined,
      datos: datosPdf, imagenes: imagenesDesdeTemp_(fila), carpetaId: ExpedienteNuco.carpeta(fila['NUCCO'], 'RESPONSIVA').getId(),
    });
  }

  /**
   * Completa la firma del RESPONSABLE que llegó por su liga. Si la del jefe también está
   * pendiente (tiene su propio token todavía), solo se guarda y se espera -- el PDF se genera
   * hasta que la última liga pendiente se complete. Sin `token` de sesión (ver el comentario
   * del archivo).
   */
  function completarFirma(tokenFirma, imagen) {
    if (!imagen || !imagen.base64) throw new Error('Falta la firma.');

    return Candado.con(() => {
      const fila = buscarPorToken_(tokenFirma, 'TOKEN FIRMA');
      if (!fila) throw new Error('Esta liga no es válida.');
      if (String(fila['ESTADO FIRMA'] || '') !== 'PENDIENTE' || !fila['TOKEN FIRMA']) throw new Error('Esta liga ya se usó.');
      const expira = fila['TOKEN FIRMA EXPIRA'] ? new Date(fila['TOKEN FIRMA EXPIRA']) : null;
      if (!expira || isNaN(expira.getTime()) || expira.getTime() < Date.now()) {
        throw new Error('Esta liga ya venció -- pide que te manden una nueva.');
      }

      fila['FIRMA RESPONSABLE TEMP'] = guardarFirmaTemp_('FIRMA RESPONSABLE', imagen);
      fila['TOKEN FIRMA'] = '';
      fila['TOKEN FIRMA EXPIRA'] = '';
      fila['FIRMADO POR'] = Session.getActiveUser().getEmail() || '';

      if (!listoParaFinalizar_(fila)) {
        // De paso: si FIRMA JEFE/CI TEMP se quedó con
        // base64 crudo de antes del 9-oct, se migra junto (mismo motivo que en regenerarLiga).
        SheetUtils.update(ssId(), hoja_().getName(), fila['ID'], Object.assign({
          'FIRMA RESPONSABLE TEMP': fila['FIRMA RESPONSABLE TEMP'],
          'TOKEN FIRMA': '', 'TOKEN FIRMA EXPIRA': '', 'FIRMADO POR': fila['FIRMADO POR'],
        }, migrarOtrasFirmasTempSiHaceFalta_(fila, 'FIRMA RESPONSABLE TEMP')), ID_COLUMN);
        return { ID: fila['ID'], PDF: null, pendiente: true, aviso: 'Tu firma quedó registrada. Falta la firma del jefe directo para generar el documento.' };
      }

      return generarPdfYGuardar_(fila['ID'], fila, imagenesDesdeTemp_(fila), new Date(), { 'FIRMADO POR': fila['FIRMADO POR'] });
    });
  }

  /**
   * Completa la firma del JEFE que llegó por su liga -- gemela de completarFirma, del otro
   * lado. Si la del responsable todavía está pendiente, solo se guarda y se espera.
   */
  function completarFirmaJefe(tokenFirmaJefe, imagenJefe) {
    if (!imagenJefe || !imagenJefe.base64) throw new Error('Falta la firma.');

    return Candado.con(() => {
      const fila = buscarPorToken_(tokenFirmaJefe, 'TOKEN FIRMA JEFE');
      if (!fila) throw new Error('Esta liga no es válida.');
      if (String(fila['ESTADO FIRMA'] || '') !== 'PENDIENTE' || !fila['TOKEN FIRMA JEFE']) throw new Error('Esta liga ya se usó.');
      const expira = fila['TOKEN FIRMA JEFE EXPIRA'] ? new Date(fila['TOKEN FIRMA JEFE EXPIRA']) : null;
      if (!expira || isNaN(expira.getTime()) || expira.getTime() < Date.now()) {
        throw new Error('Esta liga ya venció -- pide que te manden una nueva.');
      }

      fila['FIRMA JEFE TEMP'] = guardarFirmaTemp_('FIRMA JEFE', imagenJefe);
      fila['TOKEN FIRMA JEFE'] = '';
      fila['TOKEN FIRMA JEFE EXPIRA'] = '';
      fila['FIRMADO POR JEFE'] = Session.getActiveUser().getEmail() || '';

      if (!listoParaFinalizar_(fila)) {
        // De paso: si FIRMA RESPONSABLE/CI TEMP se
        // quedó con base64 crudo de antes del 9-oct, se migra junto (mismo motivo que arriba).
        SheetUtils.update(ssId(), hoja_().getName(), fila['ID'], Object.assign({
          'FIRMA JEFE TEMP': fila['FIRMA JEFE TEMP'],
          'TOKEN FIRMA JEFE': '', 'TOKEN FIRMA JEFE EXPIRA': '', 'FIRMADO POR JEFE': fila['FIRMADO POR JEFE'],
        }, migrarOtrasFirmasTempSiHaceFalta_(fila, 'FIRMA JEFE TEMP')), ID_COLUMN);
        return { ID: fila['ID'], PDF: null, pendiente: true, aviso: 'Tu firma quedó registrada. Falta la firma del responsable para generar el documento.' };
      }

      return generarPdfYGuardar_(fila['ID'], fila, imagenesDesdeTemp_(fila), new Date(), { 'FIRMADO POR JEFE': fila['FIRMADO POR JEFE'] });
    });
  }

  /**
   * Cierra un Préstamo Vehicular: regresa el vehículo a quien lo tenía antes (RESPONSABLE
   * ANTERIOR, respaldado al crear el préstamo) y marca ESTATUS PRESTAMO = DEVUELTO. A
   * propósito NO genera PDF ni pide firma -- la responsiva de quien lo recibe de vuelta nunca
   * dejó de ser válida, esto solo actualiza quién lo trae hoy. Truena si el registro no es un
   * préstamo o si ya se devolvió (de un solo uso, como las ligas de firma).
   */
  function devolverPrestamo(token, id) {
    Permisos.puedeEditar(token, MODULO);
    return Candado.con(() => {
      const encontrado = SheetUtils.findById(ssId(), SHEET, id, ID_COLUMN);
      if (!encontrado) throw new Error('No se encontró la responsiva ' + id);
      const fila = encontrado.data;
      if (String(fila['TIPO RESPONSIVA'] || '').trim().toUpperCase() !== TIPO_PRESTAMO) {
        throw new Error('Esta responsiva no es un préstamo.');
      }
      if (String(fila['ESTATUS PRESTAMO'] || '').trim().toUpperCase() !== PRESTAMO_EN_CURSO) {
        throw new Error('Este préstamo ya se devolvió.');
      }
      const idVehiculo = fila['ID VEHICULO'];
      if (idVehiculo) {
        VehiculosService.actualizar(token, idVehiculo, {
          'RESPONSABLE VEHICULO': fila['RESPONSABLE ANTERIOR'] || '',
          'NO EMPLEADO': fila['NO EMPLEADO ANTERIOR'] || '',
          'DEPARTAMENTO': fila['DEPARTAMENTO ANTERIOR'] || '',
        });
      }
      // Este préstamo puede seguir PENDIENTE de firma cuando se devuelve (se entrega antes de
      // que se termine el papeleo): si alguna …TEMP se quedó con el base64 crudo de antes del
      // 9-oct, se migra de paso (mismo motivo que en regenerarLiga).
      SheetUtils.update(ssId(), hoja_().getName(), id,
        Object.assign({ 'ESTATUS PRESTAMO': PRESTAMO_DEVUELTO }, migrarOtrasFirmasTempSiHaceFalta_(fila, null)), ID_COLUMN);
      return { ID: id, ESTATUS_PRESTAMO: PRESTAMO_DEVUELTO };
    });
  }

  /** La hoja, para HojaServicio.eliminar (que además respeta Relaciones) */
  const HOJA = { modulo: MODULO, libro: ssId, hoja: SHEET, columnas: COLUMNAS_RESUMEN };

  function eliminar(token, id) {
    return HojaServicio.eliminar(HOJA, token, id);
  }

  /** Campos que SÍ se pueden corregir después de capturada: datos administrativos/de contacto
   *  y los accesorios entregados. Nunca el responsable (dispara reasignación al crear, no aquí),
   *  el vehículo, el tipo/préstamo, ni nada de lo que ya se generó (PDF, firmas, tokens) --
   *  mismo criterio que noEditables en HojaServicio (lo "fotografiado" al capturar no se toca). */
  const CAMPOS_EDITABLES = [
    'NO EMPLEADO', 'DEPARTAMENTO', 'AREA', 'PUESTO', 'SEDE', 'OFICINA / DESARROLLO',
    'LUGAR DE RESGUARDO', 'ESTADO DE ENTREGA', 'TARJETA DE CIRCULACION', 'LICENCIA',
    'VIGENCIA LICENCIA', 'INE', 'NO DE INVENTARIO', 'POLIZA DE SEGURO', 'VIGENCIA POLIZA',
    'OTROS', 'OBSERVACIONES', 'NOMBRE JEFE', 'NOMBRE CI',
  ].concat(ACCESORIOS);

  /**
   * Corrige datos de una responsiva que TODAVÍA no se firmó del todo (ESTADO FIRMA=PENDIENTE --
   * alguna liga sigue sin completarse). En cuanto se complete la última firma,
   * generarPdfYGuardar_ usa lo que haya en ESE momento en la hoja (lee el renglón de nuevo, ver
   * completarFirma/completarFirmaJefe) -- así que corregir aquí no necesita regenerar nada, el
   * PDF va a salir ya con el dato corregido. Una vez firmada (PDF generado) ya no se puede
   * editar: el documento ya quedó impreso con esos datos -- el comentario del archivo explica
   * por qué una responsiva FIRMADA es de solo alta; ese riesgo de desincronizar el documento del
   * historial real solo existe DESPUÉS de firmar, nunca antes (usuario, 15-oct-2026).
   */
  function actualizar(token, id, datos) {
    Permisos.puedeEditar(token, MODULO);
    const encontrado = SheetUtils.findById(ssId(), hoja_().getName(), id, ID_COLUMN);
    if (!encontrado) throw new Error('No se encontró el registro.');
    if (String(encontrado.data['ESTADO FIRMA'] || '') !== 'PENDIENTE') {
      throw new Error('Esta responsiva ya quedó firmada; ya no se puede editar.');
    }
    const cambios = {};
    CAMPOS_EDITABLES.forEach((clave) => {
      if ((datos || {})[clave] === undefined) return;
      cambios[clave] = ACCESORIOS.indexOf(clave) !== -1
        ? (String(datos[clave] || '').trim().toUpperCase() === 'SI' ? 'SI' : 'NO')
        : datos[clave];
    });
    SheetUtils.update(ssId(), hoja_().getName(), id, cambios, ID_COLUMN);
    return { ID: id };
  }

  return {
    listarPorFolio, listarPorVehiculo, listarPrestamos, buscarPorId, crear, actualizar, eliminar, ligaDeToken, regenerarLiga,
    obtenerPendientePorToken, obtenerPendienteJefePorToken, vistaPrevia, completarFirma, completarFirmaJefe,
    devolverPrestamo,
    PLANTILLA,
  };
})();
