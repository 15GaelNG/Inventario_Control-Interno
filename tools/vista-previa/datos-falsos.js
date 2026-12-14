/* Servidor falso de la vista previa (ver construir.js). Todo aquí es de mentira. */
(function () {
  // ---------- sesión ya iniciada, con permiso de edición en todo ----------
  sessionStorage.setItem('token', 'vista-previa');
  sessionStorage.setItem('sesion', JSON.stringify({ token: 'vista-previa', nombre: 'AYRTON SEPULVEDA CHOWEL', correo: 'prueba@ciudadmaderas.com' }));
  const tema = /tema=oscuro/.test(location.hash) ? 'dark' : 'light';
  try { localStorage.setItem('apariencia', JSON.stringify({ modo: tema })); } catch (e) { /* no-op */ }

  // Los mismos grupos que src/config/Modulos.gs (Líneas desde la homologación, 15-oct: escena `lineas`)
  const MODULOS = [
    ['servicios-vehiculares', 'Servicios Vehiculares', 'car', [
      ['incidencias', 'Incidencias'], ['vehiculos', 'Vehículos'], ['cambios-vehiculos', 'Cambios Vehículos'],
      ['reasignaciones-vehiculares', 'Reasignaciones Vehiculares'], ['verificaciones', 'Verificaciones'],
      ['inspeccion-vehicular', 'Inspección Vehicular'], ['instalacion-sensores', 'Instalación de Sensores'], ['hologramas', 'Hologramas']]],
    ['arqueos', 'Arqueos', 'wallet', [['arqueos', 'Arqueos'], ['caja-chica', 'Caja Chica']]],
    ['uber', 'Uber', 'car-taxi-front', [['uber', 'Uber'], ['tickets', 'Tickets']]],
    ['lineas', 'Líneas', 'smartphone', [['lineas-telefonicas', 'Líneas Telefónicas']]],
    ['administracion', 'Administración', 'settings', [['usuarios', 'Usuarios y permisos'], ['relaciones', 'Datos conectados'], ['salud', 'Salud'], ['capital-humano', 'Capital humano']]],
  ];
  // Los de Modulos.gs (construir.js los pone en window.__GRUPOS), solo de los grupos que tienen escenas
  const conEscenas = MODULOS.map((g) => g[0]);
  const grupos = (window.__GRUPOS || []).filter((g) => conEscenas.indexOf(g.id) !== -1)
    .map((g) => Object.assign({}, g, { modulos: g.modulos.map((m) => ({ id: m.id, etiqueta: m.etiqueta, icono: m.icono || '', referencia: m.referencia || '', editaEn: m.editaEn || [],
      // Sus secciones, como las manda Permisos.panel
      secciones: (window.__NODOS || []).filter((n) => n.padre === m.id).map((n) => ({ id: n.id, etiqueta: n.etiqueta, icono: n.icono || '', hereda: n.hereda })) })) }));
  const permisos = {};
  grupos.forEach((g) => g.modulos.forEach((m) => { permisos[m.id] = 'EDICION'; }));
  // Gestión de activos va sola en el menú (no en un grupo): su escena la necesita igual
  permisos['gestion-activos'] = 'EDICION';
  // Y sus secciones (vehiculos.documentos, …): el servidor manda el mapa ya resuelto
  (window.__NODOS || []).forEach((n) => { if (n.padre && permisos[n.padre]) permisos[n.id] = permisos[n.padre]; });

  const hace = (dias) => new Date(Date.now() - dias * 864e5).toISOString();
  const VEHICULO = {
    FOLIO: 'AUT0024', PLACA: 'GGY886F', MARCA: 'CHEVROLET', 'LINEA VEHICULO': 'BEAT', MODELO: 2019,
    'RESPONSABLE VEHICULO': 'JUAN MANUEL FULGENCIO HERNANDEZ', DEPARTAMENTO: 'TI', SEDE: 'QUERETARO',
    'SERIE VEHICULO': 'MA6CA6CD4KT046623', ESTATUS: 'UTILITARIO',
  };
  const opciones = ['BUENO', 'REGULAR', 'MALO', 'N/A'];
  const seccion = (titulo, peso, piezas, ops) => ({ titulo, peso, campos: piezas.map((p) => ({ campo: p, opciones: ops || opciones })) });
  // Un dibujo simple para los diagramas (SVG → dataURL no sirve: el servidor manda base64 de PNG)
  const DIBUJO = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==';


  // ---------- Relaciones entre hojas ----------
  // El mapa es la salida real de Relaciones.describir(); la revisión es de mentira.
  const REL_MAPA = {"duenos":[{"hoja":"CAJAS CHICAS","etiqueta":{"nombre":"Caja Chica","uno":"caja chica","varios":"cajas chicas","familia":"Caja Chica"},"llaveDeNegocio":"ID CCH","copias":[{"nombre":"ARQUEOS","etiqueta":{"nombre":"Arqueos","uno":"arqueo","varios":"arqueos","familia":"Caja Chica"},"tipo":"bitacora","llaveForanea":"ID CAJA CHICA","claveOrigen":"ID CCH","clave":"ID CCH","columnas":[{"origen":"RESPONSABLE DE CAJA CHICA","destino":"RESPONSABLE","calculada":false},{"origen":"PUESTO DE RESPONSABLE","destino":"PUESTO","calculada":false},{"origen":"DEPARTAMENTO","destino":"AREA / DEPARTAMENTO","calculada":false},{"origen":"EMPRESA ORIGEN","destino":"RAZON SOCIAL","calculada":false},{"origen":"METODO DE REEMBOLSO","destino":"METODO REEMBOLSO","calculada":false},{"origen":"MONTO ACTUAL","destino":"MONTO CAJA","calculada":false}],"campoEnDueno":"ID","sinDueno":null,"nota":"","notaColumnas":null,"huerfanaEsperada":""},{"nombre":"INCREMENTOS","etiqueta":{"nombre":"Cambios de Monto","uno":"cambio de monto","varios":"cambios de monto","familia":"Caja Chica"},"tipo":"bitacora","llaveForanea":"ID CAJA CHICA","claveOrigen":"ID CCH","clave":"ID CCH","columnas":[],"campoEnDueno":"ID","sinDueno":null,"nota":"","notaColumnas":null,"huerfanaEsperada":""}]},{"hoja":"VEHICULOS","etiqueta":{"nombre":"Vehículos","uno":"vehículo","varios":"vehículos","familia":"Vehículos"},"llaveDeNegocio":"FOLIO","copias":[{"nombre":"INSTALACION DE SENSORES","etiqueta":{"nombre":"Instalación de Sensores","uno":"sensor","varios":"sensores","familia":"Vehículos"},"tipo":"cache","llaveForanea":"ID VEHICULO","claveOrigen":"SERIE VEHICULO","clave":"SERIE VEHICULO","columnas":[{"origen":"FOLIO","destino":"FOLIO","calculada":false},{"origen":"PLACA","destino":"PLACA","calculada":false},{"origen":"MARCA","destino":"MARCA","calculada":false},{"origen":"CLASE","destino":"CLASE","calculada":false},{"origen":"LINEA VEHICULO","destino":"LINEA VEHICULO","calculada":false},{"origen":"MODELO","destino":"MODELO","calculada":false},{"origen":"COLOR","destino":"COLOR","calculada":false},{"origen":"CAPACIDAD COMBUSTIBLE (LTS)","destino":"CAPACIDAD DE COMBUSTIBLE","calculada":false},{"origen":"RAZON SOCIAL","destino":"RAZON SOCIAL","calculada":false},{"origen":"DEPARTAMENTO","destino":"DEPARTAMENTO","calculada":false},{"origen":"SEDE","destino":"SEDE","calculada":false},{"origen":"OFICINA / DESARROLLO","destino":"OFICINA / DESARROLLO","calculada":false},{"origen":"RESPONSABLE VEHICULO","destino":"RESPONSABLE","calculada":false}],"campoEnDueno":"ID","sinDueno":null,"nota":"","notaColumnas":null,"huerfanaEsperada":""},{"nombre":"VERIFICACIONES","etiqueta":{"nombre":"Verificaciones","uno":"verificación","varios":"verificaciones","familia":"Vehículos"},"tipo":"cache","llaveForanea":"ID VEHICULO","claveOrigen":"FOLIO","clave":"FOLIO VEHICULO","columnas":[{"origen":"PLACA","destino":"PLACA","calculada":false}],"campoEnDueno":"ID","sinDueno":null,"nota":"","notaColumnas":null,"huerfanaEsperada":""},{"nombre":"HOLOGRAMAS","etiqueta":{"nombre":"Hologramas","uno":"holograma","varios":"hologramas","familia":"Vehículos"},"tipo":"cache","llaveForanea":"ID VEHICULO","claveOrigen":"SERIE VEHICULO","clave":"SERIE VEHICULO","columnas":[{"origen":"PLACA","destino":"PLACA","calculada":false},{"origen":"MARCA","destino":"MARCA","calculada":false},{"origen":"LINEA VEHICULO","destino":"LINEA VEHICULO","calculada":false},{"origen":"MODELO","destino":"MODELO","calculada":false},{"origen":"RESPONSABLE VEHICULO","destino":"RESPONSABLE","calculada":false},{"origen":"DEPARTAMENTO","destino":"DEPARTAMENTO","calculada":false},{"origen":"CAPACIDAD COMBUSTIBLE (LTS)","destino":"CAPACIDAD DEL TANQUE","calculada":false}],"campoEnDueno":"ID","sinDueno":null,"nota":"","notaColumnas":null,"huerfanaEsperada":"vehículos personales"},{"nombre":"INSPECCION VEHICULAR","etiqueta":{"nombre":"Inspección Vehicular","uno":"inspección","varios":"inspecciones","familia":"Vehículos"},"tipo":"bitacora","llaveForanea":"ID VEHICULO","claveOrigen":"SERIE VEHICULO","clave":"NO SERIE","columnas":[{"origen":"DEPARTAMENTO","destino":"DEPARTAMENTO","calculada":false},{"origen":"SEDE","destino":"SEDE","calculada":false},{"origen":"OFICINA / DESARROLLO","destino":"OFICINA / DESARROLLO","calculada":false},{"origen":"RESPONSABLE VEHICULO","destino":"RESPONSABLE","calculada":false}],"campoEnDueno":"ID","sinDueno":null,"nota":"","notaColumnas":null,"huerfanaEsperada":""},{"nombre":"INCIDENCIAS","etiqueta":{"nombre":"Incidencias","uno":"incidencia","varios":"incidencias","familia":"Vehículos"},"tipo":"bitacora","llaveForanea":"ID VEHICULO","claveOrigen":"FOLIO","clave":"FOLIO","columnas":[{"origen":"DEPARTAMENTO","destino":"DEPARTAMENTO","calculada":false},{"origen":"MODELO","destino":"MODELO","calculada":false}],"campoEnDueno":"ID","sinDueno":null,"nota":"","notaColumnas":null,"huerfanaEsperada":""}]},{"hoja":"LINEAS TELEFONICAS","etiqueta":{"nombre":"Líneas Telefónicas","uno":"línea","varios":"líneas","familia":"Líneas"},"llaveDeNegocio":"NUCO","copias":[{"nombre":"INSPECCIONES LINEAS","etiqueta":{"nombre":"Inspecciones de Líneas","uno":"inspección","varios":"inspecciones","familia":"Líneas"},"tipo":"bitacora","llaveForanea":"ID LINEA","claveOrigen":"NUCO","clave":"NUCO","columnas":[{"origen":"NUMERO TELEFONO","destino":"No TELEFONO","calculada":false},{"origen":"NUMERO SIM","destino":"SIM","calculada":false},{"origen":"EQUIPO","destino":"MODELO","calculada":false},{"origen":"IMEI","destino":"IMEI","calculada":false},{"origen":"TIPO","destino":"TIPO","calculada":false},{"origen":"COMPAÑIA","destino":"COMPAÑIA","calculada":false},{"origen":"RAZON SOCIAL","destino":"RAZON SOCIAL","calculada":false},{"origen":"RESPONSABLE","destino":"RESPONSABLE","calculada":false},{"origen":"PUESTO","destino":"PUESTO","calculada":false},{"origen":"DEPARTAMENTO","destino":"DEPARTAMENTO","calculada":false},{"origen":"AREA","destino":"AREA","calculada":false},{"origen":"SEDE","destino":"SEDE","calculada":false},{"origen":"OFICINA / DESARROLLO","destino":"OFICINA / DESARROLLO","calculada":false},{"origen":"JEFE DIRECTO","destino":"JEFE DIRECTO","calculada":false},{"origen":"CUENTA GOOGLE","destino":"CORREO","calculada":false}],"campoEnDueno":"ID","sinDueno":null,"nota":"Al guardar una inspección, la línea toma de ella el responsable, su puesto, área, sede y jefe. La línea queda con lo de la última inspección, y cada inspección conserva lo de su día.","notaColumnas":["RESPONSABLE","DEPARTAMENTO","AREA","SEDE","OFICINA / DESARROLLO","PUESTO","JEFE DIRECTO","CUENTA GOOGLE"],"huerfanaEsperada":""},{"nombre":"RESPONSIVAS LINEAS","etiqueta":{"nombre":"Responsivas de Líneas","uno":"responsiva","varios":"responsivas","familia":"Líneas"},"tipo":"bitacora","llaveForanea":"ID LINEA","claveOrigen":"NUCO","clave":"NUCO","columnas":[{"origen":"NUMERO TELEFONO","destino":"No TELEFONO","calculada":false},{"origen":"NUMERO SIM","destino":"SIM","calculada":false},{"origen":"EQUIPO","destino":"MODELO","calculada":false},{"origen":"IMEI","destino":"IMEI","calculada":false},{"origen":"COMPAÑIA","destino":"COMPAÑIA","calculada":false},{"origen":"RAZON SOCIAL","destino":"RAZON SOCIAL","calculada":false},{"origen":"NO EMPLEADO","destino":"No EMPLEADO","calculada":false},{"origen":"RESPONSABLE","destino":"RESPONSABLE","calculada":false},{"origen":"PUESTO","destino":"PUESTO","calculada":false},{"origen":"DEPARTAMENTO","destino":"DEPARTAMENTO","calculada":false},{"origen":"AREA","destino":"AREA","calculada":false},{"origen":"SEDE","destino":"SEDE","calculada":false},{"origen":"OFICINA / DESARROLLO","destino":"OFICINA / DESARROLLO","calculada":false},{"origen":"DIRECTOR","destino":"DIRECTOR","calculada":false},{"origen":"CUENTA GOOGLE","destino":"CORREO","calculada":false}],"campoEnDueno":"ID","sinDueno":null,"nota":"","notaColumnas":null,"huerfanaEsperada":""},{"nombre":"CAMBIOS LINEAS TELEFONICAS","etiqueta":{"nombre":"Control de Cambios - Líneas","uno":"cambio","varios":"cambios","familia":"Líneas"},"tipo":"bitacora","llaveForanea":"ID_LINEA","claveOrigen":"NUCO","clave":"NUCO","columnas":[{"origen":"NUCO","destino":"NUCO","calculada":false},{"origen":"IMEI","destino":"IMEI","calculada":false}],"campoEnDueno":"ID","sinDueno":null,"nota":"","notaColumnas":null,"huerfanaEsperada":""}]},{"hoja":"ACCESORIOS CELULARES","etiqueta":{"nombre":"Inventario de Accesorios (Líneas)","uno":"artículo","varios":"artículos","familia":"Líneas"},"llaveDeNegocio":"Nombre del Articulo","copias":[{"nombre":"MOVIMIENTOS_ACCESORIOS","etiqueta":{"nombre":"Movimientos de Accesorios","uno":"movimiento","varios":"movimientos","familia":"Líneas"},"tipo":"bitacora","llaveForanea":"ID ACCESORIO","claveOrigen":"ID ANTERIOR","clave":"ID_Accesorio","columnas":[],"campoEnDueno":"ID","sinDueno":null,"nota":"","notaColumnas":null,"huerfanaEsperada":""}]},{"hoja":"INSTALACION DE SENSORES","etiqueta":{"nombre":"Instalación de Sensores","uno":"sensor","varios":"sensores","familia":"Vehículos"},"llaveDeNegocio":"FOLIO","copias":[{"nombre":"VEHICULOS","etiqueta":{"nombre":"Vehículos","uno":"vehículo","varios":"vehículos","familia":"Vehículos"},"tipo":"cache","llaveForanea":"ID","claveOrigen":"SERIE VEHICULO","clave":"SERIE VEHICULO","columnas":[{"origen":"SERIE SENSOR","destino":"SERIE SENSOR","calculada":true},{"origen":"ESTATUS SENSOR","destino":"SENSOR","calculada":true}],"campoEnDueno":"ID VEHICULO","sinDueno":{"SERIE SENSOR":"","SENSOR":"NO TIENE SENSOR"},"nota":"Si el vehículo tiene un sensor activo, aquí aparece su serie y dice SI TIENE SENSOR. Si el sensor se dio de baja, o el vehículo nunca tuvo uno, la serie queda vacía y dice NO TIENE SENSOR. Cambia solo al registrar, editar, mover o borrar un sensor; desde Vehículos no se puede editar.","notaColumnas":null,"huerfanaEsperada":""}]},{"hoja":"PERSONAS","etiqueta":{"nombre":"Capital Humano","uno":"persona","varios":"personas","familia":"Capital Humano"},"llaveDeNegocio":"NOMBRE COMPLETO","copias":[{"nombre":"VEHICULOS (persona)","etiqueta":{"nombre":"Vehículos","uno":"vehículo","varios":"vehículos","familia":"Vehículos"},"tipo":"cache","llaveForanea":"ID PERSONA","campoEnDueno":"ID PERSONA","claveOrigen":"NOMBRE COMPLETO","clave":"RESPONSABLE VEHICULO / NO EMPLEADO","columnas":[{"origen":"ID PERSONA","destino":"ID PERSONA","calculada":true}],"llaveRegistro":"FOLIO","sinDueno":null,"notaColumnas":null,"huerfanaEsperada":"un responsable que no es persona (BAJA VEHICULAR, DONACIÓN, un código de desarrollo…)","nota":"Se calcula del responsable que está escrito (RESPONSABLE VEHICULO, NO EMPLEADO): primero por correo, luego por nombre, y el número de empleado solo desempata a dos personas que se llaman igual. Nunca cambia el nombre que alguien escribió; si el responsable cambia, su persona se actualiza."},{"nombre":"CAJAS CHICAS (persona)","etiqueta":{"nombre":"Caja Chica","uno":"caja chica","varios":"cajas chicas","familia":"Caja Chica"},"tipo":"cache","llaveForanea":"ID PERSONA","campoEnDueno":"ID PERSONA","claveOrigen":"NOMBRE COMPLETO","clave":"CORREO ELECTRONICO DE RESPONSABLE / RESPONSABLE DE CAJA CHICA","columnas":[{"origen":"ID PERSONA","destino":"ID PERSONA","calculada":true}],"llaveRegistro":"ID CCH","sinDueno":null,"notaColumnas":null,"huerfanaEsperada":"un responsable que no es persona (BAJA VEHICULAR, DONACIÓN, un código de desarrollo…)","nota":"Se calcula del responsable que está escrito (CORREO ELECTRONICO DE RESPONSABLE, RESPONSABLE DE CAJA CHICA): primero por correo, luego por nombre, y el número de empleado solo desempata a dos personas que se llaman igual. Nunca cambia el nombre que alguien escribió; si el responsable cambia, su persona se actualiza."},{"nombre":"LINEAS TELEFONICAS (persona)","etiqueta":{"nombre":"Líneas Telefónicas","uno":"línea","varios":"líneas","familia":"Líneas"},"tipo":"cache","llaveForanea":"ID PERSONA","campoEnDueno":"ID PERSONA","claveOrigen":"NOMBRE COMPLETO","clave":"EMAIL USUARIO / RESPONSABLE / NO EMPLEADO","columnas":[{"origen":"ID PERSONA","destino":"ID PERSONA","calculada":true}],"llaveRegistro":"NUCO","sinDueno":null,"notaColumnas":null,"huerfanaEsperada":"un responsable que no es persona (BAJA VEHICULAR, DONACIÓN, un código de desarrollo…)","nota":"Se calcula del responsable que está escrito (EMAIL USUARIO, RESPONSABLE, NO EMPLEADO): primero por correo, luego por nombre, y el número de empleado solo desempata a dos personas que se llaman igual. Nunca cambia el nombre que alguien escribió; si el responsable cambia, su persona se actualiza."}]}],"centinelas":{"*":["BAJA VEHICULAR","FUERA DE SERVICIO","NUCO SIN INFORMACION","SIN ESPECIFICAR"],"PLACA":["SIN PLACA","BAJA DE PLACA"]}};
  const relE = (tipo, fila, dueno, columna, tenia, quedo) => ({ tipo, hoja: '', fila, clave: dueno, dueno, columna, tenia, quedo });
  const relHoja = (nombre, tipo, cifras, entradas) => Object.assign({ nombre, tipo, revisadas: 0, diferencias: 0, huerfanos: 0,
    clavesDuplicadasOmitidas: 0, centinelasOmitidos: 0, vaciosOmitidos: 0, diferenciasHistoricas: 0,
    emparejadasPorId: 0, emparejadasPorClave: 0, corregido: false, entradas: entradas || [] }, cifras);
  const relMal = (fila, serie) => Object.assign(relE('HUERFANO', fila, serie, 'SERIE VEHICULO', '', ''), { malEscrita: true });
  const REL_REVISION = [
    relHoja('ARQUEOS', 'bitacora', { revisadas: 145, diferenciasHistoricas: 11, emparejadasPorId: 145 },
      [relE('DIFERENCIA_HISTORICA', 12, '7', 'MONTO CAJA', 3000, 5000), relE('DIFERENCIA_HISTORICA', 40, '12', 'PUESTO', 'AUXILIAR', 'COORDINADOR')]),
    relHoja('INCREMENTOS', 'bitacora', { revisadas: 9, emparejadasPorId: 9 }),
    relHoja('INSTALACION DE SENSORES', 'cache', { revisadas: 207, diferencias: 1, huerfanos: 2, centinelasOmitidos: 2, emparejadasPorId: 205 },
      [relE('DIFERENCIA', 15, 'AUT0024', 'DEPARTAMENTO', 'POST VENTA', 'TI'),
       relE('HUERFANO', 208, 'JM1BN1V39J1192551', 'SERIE VEHICULO', '', ''), relE('HUERFANO', 171, 'VEH-0000009ZZ1QQ0A', 'ID VEHICULO', 'VEH-0000009ZZ1QQ0A', ''),
       relE('OMITIDO_CENTINELA', 140, 'MOT0002', 'OFICINA / DESARROLLO', 'CONSTRUCCION', 'BAJA VEHICULAR'),
       relE('OMITIDO_CENTINELA', 141, 'CON0618', 'DEPARTAMENTO', '', 'BAJA VEHICULAR')]),
    relHoja('VERIFICACIONES', 'cache', { revisadas: 426, emparejadasPorId: 426 }),
    relHoja('HOLOGRAMAS', 'cache', { revisadas: 255, huerfanos: 3, sinDuenoEsperado: 2, emparejadasPorId: 146 },
      [relMal(6, '_VR3EC9HP2MJ503983'), relMal(9, 'IN4AL3AP6FN318778'), relMal(30, '123456789'),
       relE('SIN_DUENO_ESPERADO', 11, '3G1SF21X58S113728', 'SERIE VEHICULO', '', ''),
       relE('SIN_DUENO_ESPERADO', 12, '3N1CK3CD6GL227863', 'SERIE VEHICULO', '', '')]),
    relHoja('INSPECCION VEHICULAR', 'bitacora', { revisadas: 302, diferenciasHistoricas: 166, emparejadasPorId: 301 },
      [relE('DIFERENCIA_HISTORICA', 22, 'AUT0024', 'DEPARTAMENTO', 'VENTAS', 'TI')]),
    relHoja('INCIDENCIAS', 'bitacora', { revisadas: 1, diferenciasHistoricas: 3, emparejadasPorId: 1 },
      [relE('DIFERENCIA_HISTORICA', 2, 'AUT0010', 'MODELO', '2019', '2020')]),
    relHoja('INSPECCIONES LINEAS', 'bitacora', { revisadas: 1432, diferenciasHistoricas: 6412, huerfanos: 3, emparejadasPorId: 1429 },
      [relE('DIFERENCIA_HISTORICA', 40, '451', 'RESPONSABLE', 'JUAN PEREZ', 'ANA LOPEZ'), relE('HUERFANO', 951, 'EEBA06A3', 'ID LINEA', 'eeba06a3', '')]),
    relHoja('RESPONSIVAS LINEAS', 'bitacora', { revisadas: 743, diferenciasHistoricas: 2200, huerfanos: 4, emparejadasPorId: 739 },
      [relE('DIFERENCIA_HISTORICA', 12, '451', 'PUESTO', 'AUXILIAR', 'COORDINADOR'), relE('HUERFANO', 378, 'EEBA06A3', 'ID LINEA', 'eeba06a3', '')]),
    relHoja('CAMBIOS LINEAS TELEFONICAS', 'bitacora', { revisadas: 33664, diferenciasHistoricas: 140, huerfanos: 114, emparejadasPorId: 33550 },
      [relE('DIFERENCIA_HISTORICA', 2, '451', 'NUCO', '450', '451'), relE('HUERFANO', 2, 'DV1SD13', 'ID_LINEA', 'dv1sd13', '')]),
    relHoja('MOVIMIENTOS_ACCESORIOS', 'bitacora', { revisadas: 228, huerfanos: 3, emparejadasPorId: 224 },
      [relE('HUERFANO', 40, '07F1B94D', 'ID_Accesorio', '', '')]),
    relHoja('VEHICULOS (persona)', 'cache', { revisadas: 653, diferencias: 382, huerfanos: 132, sinDuenoEsperado: 139 },
      [Object.assign(relE('DIFERENCIA', 15, 'AUT0024', 'ID PERSONA', '', 'JUAN MANUEL FULGENCIO HERNANDEZ · HA00241'), { tenia: '' }),
       Object.assign(relE('HUERFANO', 40, 'CTA0101', 'ID PERSONA', 'FERNANDO FUENTES ALMAZAN / JULIO CESAR MACIAS', ''), { motivo: 'trae varias personas en la misma celda' }),
       Object.assign(relE('HUERFANO', 41, 'CTA0102', 'ID PERSONA', 'HECTOR VAZQUEZ FONSECA', ''), { motivo: 'no está en la lista de Capital Humano' }),
       Object.assign(relE('SIN_DUENO_ESPERADO', 50, 'CTA0200', 'ID PERSONA', 'BAJA VEHICULAR', ''), { motivo: 'dice «BAJA VEHICULAR», que no es una persona' })]),
    relHoja('CAJAS CHICAS (persona)', 'cache', { revisadas: 285, diferencias: 282, huerfanos: 3 },
      [relE('DIFERENCIA', 2, '1', 'ID PERSONA', '', 'ANA ISABEL CHI BUENFIL · CIB01347'),
       Object.assign(relE('HUERFANO', 90, '88', 'ID PERSONA', 'PRUEBA PRUEBA PRUEBA', ''), { motivo: 'no está en la lista de Capital Humano' })]),
    relHoja('LINEAS TELEFONICAS (persona)', 'cache', { revisadas: 1615, diferencias: 766, huerfanos: 130, sinDuenoEsperado: 719 },
      [relE('DIFERENCIA', 3, '451', 'ID PERSONA', '', 'MARIA LOPEZ · AC00101'),
       Object.assign(relE('HUERFANO', 9, '460', 'ID PERSONA', 'ANA / LUIS', ''), { motivo: 'trae varias personas en la misma celda' }),
       Object.assign(relE('SIN_DUENO_ESPERADO', 12, '470', 'ID PERSONA', 'DS0054', ''), { motivo: 'dice «DS0054», que no es una persona' })]),
    relHoja('VEHICULOS', 'cache', { revisadas: 648, diferencias: 4, clavesDuplicadasOmitidas: 1, emparejadasPorId: 208 },
      [relE('DIFERENCIA', 30, 'AUT0029', 'SERIE SENSOR', 'G90EU60FC9P2', ''), relE('DIFERENCIA', 30, 'AUT0029', 'SENSOR', 'SI TIENE SENSOR', 'NO TIENE SENSOR'),
       relE('DIFERENCIA', 296, 'CTA0295', 'SERIE SENSOR', 'G95Z0ZTP77A1', ''), relE('DIFERENCIA', 410, 'CTA0350', 'SENSOR', 'CANCELADO', 'NO TIENE SENSOR'),
       relE('CLAVE_DUPLICADA_EN_ORIGEN', 25, 'AUT0025', 'ID', '', '')]),
  ];

  // ---------- Listas de los módulos (suficientes filas para ver la tabla y las tarjetas llenas) ----------
  const filas = (n, f) => Array.from({ length: n }, (_, i) => f(i));
  const de = (lista, i) => lista[i % lista.length];
  const PERSONAS = ['JUAN MANUEL FULGENCIO HERNANDEZ', 'ANA ISABEL CHI BUENFIL', 'JORGE LUIS AVECILLA', 'MOISÉS MALDONADO RUIZ', 'MARÍA FERNANDA LÓPEZ'];
  const DEPTOS = ['TI', 'POST VENTA', 'CONSTRUCCIÓN', 'COMERCIAL', 'ADMINISTRACIÓN'];
  const SEDES = ['QUERETARO', 'LEON', 'SAN LUIS POTOSI', 'MERIDA'];
  const VEHICULOS = filas(14, (i) => ({
    ID_VEHICULO: 'VEH-' + (i + 1), FOLIO: 'AUT' + String(24 + i).padStart(4, '0'), NUCCO: String(24 + i),
    DEPARTAMENTO: de(DEPTOS, i), CLASE: de(['AUTOMOVIL', 'CAMIONETA', 'CAMION', 'MOTOCARRO'], i),
    MARCA: de(['CHEVROLET', 'NISSAN', 'MITSUBISHI', 'RAM', 'HONDA'], i), LINEA_VEHICULO: de(['BEAT', 'NP300', 'L200', '700', '150XR'], i),
    MODELO: 2017 + (i % 8), PLACA: 'GG' + String.fromCharCode(65 + i) + (880 + i) + 'F', ESTATUS: de(['UTILITARIO', 'UTILITARIO', 'PERSONAL', 'BAJA VEHICULAR'], i),
    NO_ECONOMICO: 'E-' + (100 + i), COLOR: de(['BLANCO', 'GRIS', 'ROJO'], i), SEDE: de(SEDES, i), FECHA_REGISTRO: hace(30 * i + 3),
    SERIE_VEHICULO: 'MA6CA6CD4KT' + String(46600 + i * 37), RESPONSABLE_VEHICULO: de(PERSONAS, i),
  }));
  // Volcado "crudo" de la hoja (columnasCompletas, botón "Vista"): encabezados reales, con
  // espacios -- para probar que no se duplica una columna que ya existe con otra clave
  // (ver normCampo_ en datatable.html).
  const apiVehiculosCompleto = VEHICULOS.map((v) => ({
    'ID': v.ID_VEHICULO, 'FOLIO': v.FOLIO, 'NUCCO': v.NUCCO, 'SERIE VEHICULO': v.SERIE_VEHICULO,
    'RAZON SOCIAL': de(['FRO', 'IID', 'CIB'], 0),
  }));
  const LISTAS = {
    apiListarVehiculosResumen: JSON.stringify(VEHICULOS),
    apiVehiculosCompleto: JSON.stringify(apiVehiculosCompleto),
    apiListarIncidencias: filas(9, (i) => ({
      ID: 'INC-' + (i + 1), FECHA_REGISTRO: hace(4 * i + 1), FOLIO: VEHICULOS[i].FOLIO, DEPARTAMENTO: de(DEPTOS, i),
      ESTADO: de(['ABIERTA', 'EN TALLER', 'CERRADA'], i), MODELO: VEHICULOS[i].MODELO, ANIO: VEHICULOS[i].MODELO, KILOMETRAJE: 48000 + i * 3100,
      TICKET: 'TK-' + (900 + i), DESCRIPCION_TRABAJO: de(['Cambio de balatas delanteras', 'Afinación mayor y cambio de aceite', 'Revisión de suspensión'], i),
      MECANICO: de(['TALLER LÓPEZ', 'AGENCIA NISSAN'], i), SEGURO_AUTO: 'VIGENTE',
    })),
    apiListarCambiosVehiculos: JSON.stringify(filas(10, (i) => ({
      ID: 'CV-' + (i + 1), FECHA: hace(2 * i + 1), FOLIO: VEHICULOS[i].FOLIO, CAMPO: de(['RESPONSABLE VEHICULO', 'DEPARTAMENTO', 'ESTATUS', 'PLACA'], i),
      ANTES: de(PERSONAS, i), DESPUES: de(PERSONAS, i + 1), ACTUALIZADO_POR: 'prueba@ciudadmaderas.com',
    }))),
    apiListarReasignacionesVehiculares: filas(8, (i) => ({
      ID: 'RV-' + (i + 1), FECHA: hace(6 * i + 2), FOLIO_VEHICULO: VEHICULOS[i].FOLIO, NUCO: VEHICULOS[i].NUCCO,
      RESPONSABLE_SALIENTE: de(PERSONAS, i), DEPARTAMENTO_SALIENTE: de(DEPTOS, i),
      RESPONSABLE_ENTRANTE: de(PERSONAS, i + 2), DEPARTAMENTO_ENTRANTE: de(DEPTOS, i + 1), QUIEN_REGISTRO: 'AYRTON SEPULVEDA',
    })),
    apiListarUberResumen: filas(9, (i) => ({
      ID: 'UB-' + (i + 1), NOMBRE_COMPLETO: de(PERSONAS, i), RAZON_SOCIAL: 'CIUDAD MADERAS', ROL: de(['USUARIO', 'ADMINISTRADOR'], i),
      DEPARTAMENTO: de(DEPTOS, i), PUESTO: de(['COORDINADOR', 'AUXILIAR', 'GERENTE'], i), ESTATUS: de(['ACTIVO', 'ACTIVO', 'BAJA'], i),
      'CORREO ELECTRONICO': 'persona' + i + '@ciudadmaderas.com', 'NUMERO TELEFONO': '442 555 01' + String(i).padStart(2, '0'), SEDE: de(SEDES, i),
    })),
    apiListarTicketsResumen: filas(9, (i) => ({
      ID: 'TK-' + (i + 1), TICKET: 'TK-' + (900 + i), FECHA: hace(3 * i + 1), DEPARTAMENTO: de(DEPTOS, i), SOLICITANTE: de(PERSONAS, i),
      'TIPO ATENCION': de(['VIAJE PROGRAMADO', 'URGENTE'], i), 'QUIEN ATENDIO': 'AYRTON SEPULVEDA',
    })),
    apiListarCajasChicasResumen: filas(10, (i) => ({
      ID: String(i + 1), 'ID CCH': String(i + 1), ESTATUS: de(['VIGENTE', 'VIGENTE', 'EN PROCESO DE CIERRE', 'CERRADA'], i),
      RESPONSABLE: de(PERSONAS, i), 'RESPONSABLE DE CAJA CHICA': de(PERSONAS, i), DEPARTAMENTO: de(DEPTOS, i), OFICINA: de(['CORPORATIVO', 'DESARROLLO NORTE'], i),
      SEDE: de(SEDES, i), 'MONTO ACTUAL': 3000 + 1000 * (i % 4), 'EMPRESA ORIGEN': 'CIUDAD MADERAS', 'FECHA DE APERTURA': hace(60 * i + 10),
    })),
    apiListarCambiosMontoCCH: filas(6, (i) => ({
      ID: 'CM-' + (i + 1), FECHA: hace(9 * i + 1), ID_CCH: String(i + 1), RESPONSABLE: de(PERSONAS, i), TIPO: de(['INCREMENTO', 'DECREMENTO'], i),
      CANTIDAD: 500 * (i + 1), CANTIDAD_ANTERIOR: 3000, CANTIDAD_ACTUALIZADA: 3000 + 500 * (i + 1), QUIEN_REALIZO: 'AYRTON SEPULVEDA',
    })),
    apiListarArqueosResumen: filas(10, (i) => ({
      ID: 'ARQ-' + (145 - i), ID_CCH: String(i + 1), RESPONSABLE: de(PERSONAS, i), TIPO_ARQUEO: de(['ORDINARIO', 'SORPRESA'], i),
      FECHA_INICIO: hace(7 * i + 1), TOTAL_GENERAL: 2900 + i * 37, DIFERENCIA: de([0, 0, -120, 35], i), CALIFICACION: de([100, 95, 80], i),
      ESTADO_PDF: de(['LISTO', 'PENDIENTE'], i),
    })),
    apiResumenInicio: JSON.stringify({
      vehiculos: { activos: 512, baja: 41, total: 653 },
      ticketsIncidencias: { incidenciasAbiertas: 7, incidenciasTotal: 63, ticketsRecientes: 18 },
      cajasChicas: { vigentes: 214, enProcesoCierre: 9, total: 285 },
      alertas: { verificaciones: { vencidas: 12, porVencer: 30, total: 426 }, inspecciones: { atrasadas: 22, total: 302 } },
      actividad: filas(6, (i) => ({ icono: de(['car', 'wallet', 'ticket'], i), tipo: de(['Vehículo actualizado', 'Arqueo registrado', 'Ticket nuevo'], i), texto: VEHICULOS[i].FOLIO + ' · ' + de(PERSONAS, i), fecha: hace(i * 0.3) })),
    }),
  };

  // ---------- Panorama de Uber (UberPanorama.gs): viajes de la hoja externa, de mentira ----------
  const UBER_CATEGORIAS = ['EVENTOS', 'SIN CATEGORÍA', 'VIATICOS EN OTRA SEDE', 'APOYO TRANSPORTE', 'BANCO', 'NOTARIA', 'COMPRAS', 'REUNIONES'];
  const UBER_MESES = ['JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE'];
  const UBER_ESTATUS = ['JUSTIFICADO', 'JUSTIFICADO', 'JUSTIFICADO', 'SIN ESTATUS', 'REVISAR', 'COBRADO/DEVUELTO'];
  const UBER_AUTORIZACION = ['SÍ', 'SÍ', 'SÍ', 'SIN DATO', 'AUTORIZADO POR DA', 'NO'];
  const UBER_PANORAMA = {
    generadoEn: hace(0.1), total: 90,
    filas: filas(90, (i) => ({
      CLAVE: de(DEPTOS, i) + ' ' + de(SEDES, i), DEPARTAMENTO: de(DEPTOS, i), SEDE: de(SEDES, i),
      NOMBRE_COMPLETO: de(PERSONAS, i), CATEGORIA: de(UBER_CATEGORIAS, i), ESTATUS: de(UBER_ESTATUS, i),
      AUTORIZACION: de(UBER_AUTORIZACION, i), MES: de(UBER_MESES, Math.floor(i / 6)), SEMANA: 'SEM ' + (28 + Math.floor(i / 3)),
      MONTO: 60 + (i * 37 % 280), VEHICULO_DISPONIBLE: de(['SI', 'NO', 'NO'], i), CANTIDAD_VEHICULOS: de([0, 1, 2, 3], i),
      FECHA_PEDIDO: hace(90 - i),
    })),
  };

  // ---------- Fichas (Vehículo, Caja Chica): lo que piden al abrir un registro ----------
  const CAJA = Object.assign({}, LISTAS.apiListarCajasChicasResumen[0], {
    'PUESTO DE RESPONSABLE': 'COORDINADOR', 'JEFE INMEDIATO DEL REPSONSABLE': PERSONAS[3], 'ADMINISTRADA POR': 'CONTROL INTERNO',
    'CAPTURISTA DE CAJA CHICA': PERSONAS[1], 'METODO DE REEMBOLSO': 'TRANSFERENCIA', 'CORREO ELECTRONICO DE RESPONSABLE': 'persona0@ciudadmaderas.com',
    'TELEFONO DE RESPONSABLE': '442 555 0100', OBSERVACIONES: 'Sin observaciones',
  });
  const FICHAS = {
    apiBuscarCajaChicaPorId: CAJA,
    apiArqueosPorIdCch: JSON.stringify(LISTAS.apiListarArqueosResumen.slice(0, 3)),
    apiCambiosMontoPorIdCch: JSON.stringify(LISTAS.apiListarCambiosMontoCCH.slice(0, 2)),
    // Cada una regresa JSON.stringify (ver abrirFichaVehiculo en app.html)
    apiListarCambiosVehiculosPorFolio: JSON.stringify(JSON.parse(LISTAS.apiListarCambiosVehiculos).slice(0, 3)),
    apiListarReasignacionesVehicularesPorFolio: LISTAS.apiListarReasignacionesVehiculares.slice(0, 2),
    apiVerificacionesPorFolio: '[]', apiInspeccionesPorFolio: '[]', apiSensoresPorFolio: '[]', apiHologramasPorFolio: '[]',
    apiIncidenciasPorFolio: JSON.stringify(LISTAS.apiListarIncidencias.slice(0, 2)),
  };

  // ---------- Usuarios y permisos (app-permisos.html: cargar(respuesta)) ----------
  const AREAS = ['TI', 'CONTROL INTERNO', 'POST VENTA', 'ANALISIS DE DATOS', 'CAPITAL HUMANO', 'TESORERIA'];
  const PERMISOS_PANEL = {
    grupos,
    areas: AREAS.map((nombre) => ({ nombre })),
    personas: PERSONAS.concat(['ROBERTO SÁNCHEZ', 'LUCÍA HERNÁNDEZ']).map((nombre, i) => ({
      correo: 'persona' + i + '@ciudadmaderas.com', nombre, area: de(AREAS, i), rol: de(['USER', 'USER', 'VIEWER', 'ADMIN'], i),
      activo: i !== 4, coordinacion: 'OPERACIONES', oficina: 'CORPORATIVO', sede: de(SEDES, i), noEmpleado: 'CI0' + (100 + i),
      // Una bloqueada por seguridad (Credenciales.gs): el aviso de su ficha y la insignia de la lista
      bloqueo: i === 2 ? '2026-10-23 10:40 | admin@ciudadmaderas.com | le llegaron correos de cambio que no pidió' : '',
    })),
    reglas: [
      { quien: 'TI', modulo: 'vehiculos', permiso: 'EDICION' }, { quien: 'TI', modulo: 'verificaciones', permiso: 'LECTURA' },
      { quien: 'CONTROL INTERNO', modulo: 'arqueos', permiso: 'EDICION' }, { quien: 'CONTROL INTERNO', modulo: 'caja-chica', permiso: 'EDICION' },
      { quien: 'persona1@ciudadmaderas.com', modulo: 'hologramas', permiso: 'EDICION' },
      { quien: 'POST VENTA', modulo: 'vehiculos', permiso: 'LECTURA' }, { quien: 'POST VENTA', modulo: 'incidencias', permiso: 'EDICION' },
      { quien: 'ANALISIS DE DATOS', modulo: 'vehiculos', permiso: 'LECTURA' }, { quien: 'ANALISIS DE DATOS', modulo: 'verificaciones', permiso: 'LECTURA' },
      { quien: 'ANALISIS DE DATOS', modulo: 'hologramas', permiso: 'LECTURA' }, { quien: 'TESORERIA', modulo: 'caja-chica', permiso: 'LECTURA' },
      { quien: 'TESORERIA', modulo: 'arqueos', permiso: 'LECTURA' }, { quien: 'CAPITAL HUMANO', modulo: 'uber', permiso: 'EDICION' },
      // Una sección que corta la herencia de su módulo (permisos en árbol): TI ve Vehículos pero no exporta
      { quien: 'TI', modulo: 'vehiculos.exportar', permiso: 'NINGUNO' },
    ],
    // Perfiles (fase 2): un paquete con nombre asignado a un área (Capital Humano recibe lo de Flotilla - consulta)
    perfiles: [{ nombre: 'Flotilla - consulta', reglas: [{ modulo: 'vehiculos', permiso: 'LECTURA' }, { modulo: 'verificaciones', permiso: 'LECTURA' },
      { modulo: 'vehiculos.exportar', permiso: 'NINGUNO' }], areas: ['CAPITAL HUMANO'] }],
    // Lo que anota PERMISOS_HISTORIAL, del más reciente al más viejo
    historial: [
      ['2026-10-06T18:20:00Z', 'TI', 'verificaciones', 'EDICION', 'LECTURA'], ['2026-10-06T18:20:00Z', 'TI', 'vehiculos', 'LECTURA', 'EDICION'],
      ['2026-10-05T16:05:00Z', 'persona1@ciudadmaderas.com', 'hologramas', '', 'EDICION'], ['2026-10-04T22:40:00Z', 'CONTROL INTERNO', 'arqueos', '', 'EDICION'],
      ['2026-10-03T15:12:00Z', 'persona0@ciudadmaderas.com', 'uber', 'NINGUNO', ''],
    ].map(([fecha, quien, modulo, antes, despues]) => ({ fecha, correo: 'admin@ciudadmaderas.com', nombre: 'AYRTON ADMIN', quien, modulo, antes, despues })),

  };

  const respuestas = {
    // La ofrenda de Día de Muertos (TemporadaService): 23 velas, una propia
    apiOfrenda: () => ({
      total: 23, encendida: true, moderar: true, mia: { id: 'v1', memoria: 'Mi abuela Carmen' },
      memorias: ['Mi abuela Carmen', 'Don Ramiro, mi papá', 'Tía Lupe', 'Rocío M.', 'El Güero de Obra', 'Abuelito Chema', 'Mi hermano Luis', 'Doña Toña']
        .map((m, i) => ({ id: 'v' + (i + 1), memoria: m, mia: i === 0 })),
    }),
    apiOfrendaEncender: () => respuestas.apiOfrenda(),
    apiOfrendaApagar: () => respuestas.apiOfrenda(),
    // El árbol de Navidad (TemporadaService): 31 esferas, una propia
    apiTemporadaArbol: () => {
      const deseos = ['Que el 2027 nos traiga salud', 'Gracias por la paciencia de todo el año', '', 'Más días de campo y menos pendientes',
        'Que lleguen todas las facturas a tiempo', '', 'Paz y unión para sus familias', '', 'Un año con menos tráfico en la autopista', 'Abrazos a todo el equipo de Flotillas'];
      const colores = ['rojo', 'oro', 'verde', 'azul', 'plata', 'rosa'];
      const esferas = Array.from({ length: 31 }, (_, i) => ({ id: 'e' + i, deseo: deseos[i % deseos.length], color: colores[(i * 5) % 6], mia: i === 7 }));
      esferas[7].deseo = 'Que nunca falte el ponche en la oficina';
      return { total: esferas.length, esferas, mia: { id: 'e7', deseo: esferas[7].deseo, color: esferas[7].color }, moderar: true, abierto: true };
    },
    apiTemporadaArbolColgar: () => respuestas.apiTemporadaArbol(),
    apiTemporadaArbolQuitar: () => respuestas.apiTemporadaArbol(),
    ...LISTAS,
    ...FICHAS,
    apiUberPanorama: UBER_PANORAMA,
    apiPermisosPanel: PERMISOS_PANEL,
    apiRelacionesMapa: JSON.stringify(REL_MAPA),
    // Datos conectados: el mismo mapa (sin Capital Humano, que se calcula aparte) con COLOR → HOLOGRAMAS puesto desde la pantalla
    apiDatosConectados: JSON.stringify((() => {
      const mapa = JSON.parse(JSON.stringify(REL_MAPA));
      mapa.duenos = mapa.duenos.filter((d) => d.hoja !== 'PERSONAS');
      const holo = mapa.duenos.find((d) => d.hoja === 'VEHICULOS').copias.find((c) => c.nombre === 'HOLOGRAMAS');
      holo.columnas.push({ origen: 'COLOR', destino: 'COLOR', calculada: false, pantalla: true });
      const hojas = [];
      mapa.duenos.forEach((d) => [d].concat(d.copias.map((c) => ({ hoja: c.nombre, etiqueta: c.etiqueta })))
        .forEach((h) => { if (!hojas.some((x) => x.hoja === h.hoja)) hojas.push({ hoja: h.hoja, familia: h.etiqueta.familia, etiqueta: h.etiqueta }); }));
      return { mapa, hojas, puedeEditar: true, quien: 'prueba@ciudadmaderas.com', alReves: [
        { desde: 'RESPONSIVA VEHICULAR', hacia: 'VEHICULOS', donde: 'ResponsivaVehicularService.gs',
          cuando: 'Al dar de alta una responsiva con un responsable distinto al actual',
          columnas: [['RESPONSABLE', 'RESPONSABLE VEHICULO'], ['NO EMPLEADO', 'NO EMPLEADO'], ['DEPARTAMENTO', 'DEPARTAMENTO']],
          etiquetaDesde: { nombre: 'Responsiva Vehicular', familia: 'Vehículos' }, etiquetaHacia: { nombre: 'Vehículos', familia: 'Vehículos' } },
      ] };
    })()),
    apiDatosConectadosVistaPrevia: JSON.stringify({ tipo: 'cache', registros: 212, encontradas: 207, sinLlave: 3, sinDueno: 2,
      duplicadasEnDueno: 0, etiquetaDueno: { nombre: 'Vehículos' }, etiquetaCopia: { nombre: 'Hologramas', varios: 'hologramas' },
      columnas: [
        { dueno: 'PLACA', copia: 'PLACA', diferencias: 0, ejemplos: [] },
        { dueno: 'COLOR', copia: 'COLOR', diferencias: 3, ejemplos: [
          { clave: '3N1CK3CD5KL227451', enCopia: 'ROJO', enDueno: 'BLANCO' },
          { clave: 'MR0HA3CD8L0012345', enCopia: '', enDueno: 'GRIS' },
        ] },
      ] }),
    apiDatosConectadosColumnas: JSON.stringify({ hoja: 'VEHICULOS', etiqueta: { nombre: 'Vehículos' }, registros: 648, columnas: [
      { nombre: 'ID', ejemplos: ['VEH-000000…'], secreto: false, esId: true },
      { nombre: 'FOLIO', ejemplos: ['AUT0024', 'CTA0018'], secreto: false, esId: false },
      { nombre: 'SERIE VEHICULO', ejemplos: ['3N1CK3CD5KL227451'], secreto: false, esId: false },
      { nombre: 'PLACA', ejemplos: ['GGY886F', 'UNE342E'], secreto: false, esId: false },
      { nombre: 'COLOR', ejemplos: ['BLANCO', 'GRIS', 'ROJO'], secreto: false, esId: false },
      { nombre: 'KILOMETRAJE', ejemplos: ['120500', '43000'], secreto: false, esId: false },
    ] }),
    apiDatosConectadosSugerir: JSON.stringify({ llaves: [
      { dueno: 'SERIE VEHICULO', copia: 'SERIE VEHICULO', encontradas: 207, deCopia: 212, conValor: 209, duplicadasEnDueno: 0 },
      { dueno: 'FOLIO', copia: 'FOLIO', encontradas: 198, deCopia: 212, conValor: 205, duplicadasEnDueno: 0 },
    ], datos: [['PLACA', 'PLACA'], ['COLOR', 'COLOR']] }),
    apiSaludRevisar: JSON.stringify({ mapa: REL_MAPA, reporte: REL_REVISION }),
    apiCapitalHumanoResumen: { renglones: 15254, activos: 3233, sinId: 0, tieneColumna: true, sensibles: ['NÚMERO DE CUENTA'] },
    apiCapitalHumanoHistorial: [{ FECHA: '12/10/2026 15:10', QUIEN: 'prueba@ciudadmaderas.com', RENGLONES: '15254', NUEVOS: '28', CAMBIAN: '311',
      FALTAN: '0', EMPLEOS_NUEVOS: '28', PERSONAS_NUEVAS: '26', AVISOS: '' }],
    apiMisPermisos: { correo: 'prueba@ciudadmaderas.com', permisos, grupos },
    apiMiPerfil: {
      correo: 'prueba@ciudadmaderas.com', nombre: 'AYRTON SEPULVEDA CHOWEL', rol: 'ADMIN', area: 'CONTROL INTERNO', activo: true,
      ch: { idPersona: 'P-00412', noEmpleado: 'CIB02110', puesto: 'ESPECIALISTA DE ANALISIS DE DATOS', departamento: 'CONTROL INTERNO',
        area: 'CONTROL INTERNO', sede: 'MÉRIDA', oficina: 'CORPORATIVO', jefeDirecto: 'GABRIELA CHAVEZ RIVERA' },
      grupos: grupos.map((g) => ({ etiqueta: g.etiqueta, icono: g.icono,
        modulos: g.modulos.map((m, i) => ({ id: m.id, etiqueta: m.etiqueta, nivel: i % 3 === 2 ? 'LECTURA' : 'EDICION' })) })),
    },
    apiListarVehiculosBasico: [{ FOLIO: 'AUT0024', NUCO: '24', PLACA: 'GGY886F', MARCA: 'CHEVROLET', LINEA_VEHICULO: 'BEAT' },
      { FOLIO: 'AUT0100', NUCO: '100', PLACA: 'ABC123A', MARCA: 'MITSUBISHI', LINEA_VEHICULO: 'L200' }],
    apiBuscarVehiculoPorFolio: VEHICULO,
    apiFichaCajaChica: () => JSON.stringify({
      completo: FICHAS.apiBuscarCajaChicaPorId,
      cambios: permisos['caja-chica.cambios-monto'] ? JSON.parse(FICHAS.apiCambiosMontoPorIdCch) : null,
      arqueos: permisos.arqueos ? JSON.parse(FICHAS.apiArqueosPorIdCch) : null,
    }),
    // Se muta en el mismo objeto (no se reasigna) para que apiFichaCajaChica y
    // apiBuscarCajaChicaPorId, que lo referencian, vean el cambio sin recargar -- es justo lo
    // que prueba la escena 'caja-chica-cerrar' (usuario, 20-oct).
    apiActualizarCajaChica: (token, id, datos) => { if (datos && datos.ESTATUS) CAJA.ESTATUS = datos.ESTATUS; },
    // Como el servidor: cada pestaña con el permiso de su módulo (null sin él; quitarPermisos lo quita)
    apiFichaVehiculo: () => {
      const parte = (modulo, valor) => (permisos[modulo] ? (typeof valor === 'string' ? JSON.parse(valor) : valor) : null);
      return JSON.stringify({
        completo: VEHICULO,
        cambios: parte('cambios-vehiculos', FICHAS.apiListarCambiosVehiculosPorFolio),
        reasignaciones: parte('reasignaciones-vehiculares', FICHAS.apiListarReasignacionesVehicularesPorFolio),
        verificaciones: parte('verificaciones', '[]'), inspecciones: parte('inspeccion-vehicular', [{ ID: '2026_24_292', FOLIO: 'AUT0024', TIPO: 'RIFTER', FECHA: hace(1), PUNTAJE: 96.3, INSPECTOR: 'AYRTON SEPULVEDA', PDF: 'x.pdf' }]),
        sensores: parte('instalacion-sensores', '[]'), hologramas: parte('hologramas', '[]'),
        incidencias: parte('incidencias', FICHAS.apiIncidenciasPorFolio),
        responsivas: parte('vehiculos.responsiva', '[]'), adherentes: parte('vehiculos.adherente', '[]'),
      });
    },
    // Inspecciones del expediente del NUCO (ExpedienteNuco.inspecciones): carpetas con sus secciones y fotos
    apiFotosInspeccion: (token, nucco, id) => JSON.stringify({ secciones: (JSON.parse(respuestas.apiInspeccionesExpediente()).find((x) => x.id === id) || { secciones: [] }).secciones }),
    apiInspeccionesExpediente: () => {
      const colores = ['#9bb7c4', '#c9b48f', '#8fa88f', '#b49bb7', '#c4a29b', '#9ba4c4'];
      const mini = (n) => 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http:' + '//www.w3.org/2000/svg" width="220" height="220"><rect width="220" height="220" fill="' + colores[n % colores.length] + '"/><text x="110" y="120" font-size="28" text-anchor="middle" fill="#fff">' + n + '</text></svg>');
      let k = 0;
      const sec = (nombre, n) => ({ nombre, fotos: Array.from({ length: n }, () => ({ id: 'ph' + (++k), nombre: 'IMG_' + (1000 + k) + '.jpg', mime: 'image/jpeg', miniatura: mini(k), enlace: 'https:\/\/drive.google.com/file/d/x' })) });
      const insp = (id, anio, nombre, fecha, secciones) => ({ id, anio, nombre, fecha, url: 'https:\/\/drive.google.com/drive/folders/x',
        pdfs: fecha ? [{ id: 'p' + id, nombre: 'INSPECCION-0024 ' + fecha + '.pdf', url: 'https:\/\/drive.google.com/file/d/x' }] : [],
        secciones, fotos: secciones.reduce((n, x) => n + x.fotos.length, 0) });
      const ocho = () => [sec('CRISTALERIA', 4), sec('DOCUMENTACION', 2), sec('INTERIORES', 5), sec('LATONERIA Y PINTURA', 6), sec('NEUMATICOS', 4), sec('OTROS ELEMENTOS', 1), sec('SISTEMA ELECTRICO', 2), sec('SISTEMA MECANICO', 3)];
      const d1 = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
      return JSON.stringify([
        insp('i1', d1.slice(0, 4), '4TO TRIMESTRE', d1, ocho()),
        insp('i2', '2025', 'POR BAJA 2025-06-23', '2025-06-23', [sec('LATONERIA Y PINTURA', 5), sec('NEUMATICOS', 2)]),
        insp('i3', '2025', '3ER BIMESTRE', '2025-05-20', ocho()),
        insp('i4', '2023', 'SIN PERIODO - 1ER INSPECCION 2023', '', [sec('SIN SECCIÓN', 7)]),
      ]);
    },
    // Documentos: lo que hay en la carpeta del NUCO (ExpedienteNuco.listar), con las fechas de ejemplo
    apiDocumentosVehiculo: () => {
      const ar = (nombre, dias, mime) => ({ id: 'f' + nombre.length + dias, nombre, url: 'https:\/\/drive.google.com/file/d/x', mime: mime || 'application/pdf', fecha: hace(dias) });
      const g = (grupo, archivos) => ({ grupo, raiz: grupo.split(' / ')[0], archivos });
      const doc = (clave, titulo, vigentes, anteriores) => ({ clave, titulo, url: 'https:\/\/drive.google.com/drive/folders/x', vigentes, anteriores: anteriores || [] });
      return JSON.stringify({
        existe: true, nuco: '100', url: 'https:\/\/drive.google.com/drive/folders/x',
        carpetas: ['1.-DOCUMENTACIÓN', '2.-SERVICIOS', '3.-VERIFICACIONES', '4.-INSPECCIONES'].map((nombre) => ({ nombre, url: 'https:\/\/drive.google.com/drive/folders/x' })),
        documentos: [
          doc('FACTURA', 'Factura', [ar('FACTURA-0100.pdf', 900), ar('FACTURA-0100.xml', 900, 'text/xml')]),
          doc('SEGURO', 'Póliza de seguro', [ar('SEGURO-0100.pdf', 20)], [g('SEGUROS ANTERIORES', [ar('SEGURO-0100 2025-03-01.pdf', 385), ar('SEGURO-0100 2024-03-01.pdf', 750)])]),
          doc('ALTA', 'Alta de placas', [ar('ALTA DE PLACAS-0100.pdf', 880)]),
          Object.assign(doc('TARJETA', 'Tarjeta de circulación', []), { relleno: 'NO APLICA' }),
          doc('TENENCIA', 'Tenencia', [], [g('TENENCIAS ANTERIORES', [ar('TENENCIA-0100 2025.pdf', 280), ar('TENENCIA-0100 2024.pdf', 640)])]),
        ],
        otros: [g('ANTERIORES / OXXO GAS', [ar('TARJETA OXXO GAS.jpg', 700, 'image/jpeg')])],
      });
    },
    apiListarInspecciones: [
      { ID: '2026_24_292', FOLIO: 'AUT0024', TIPO: 'RIFTER', FECHA: hace(1), PLACAS: 'GGY886F', PUNTAJE: 96.3, RESPONSABLE: 'JUAN MANUEL FULGENCIO', INSPECTOR: 'AYRTON SEPULVEDA', PDF: 'x.pdf' },
      { ID: '2026_25_291', FOLIO: 'AUT0025', TIPO: 'HONDA 150XR', FECHA: hace(3), PLACAS: 'GGR658F', PUNTAJE: 84.5, RESPONSABLE: 'JORGE LUIS AVECILLA', INSPECTOR: 'AYRTON SEPULVEDA', PDF: '' },
      { ID: '2026_30_290', FOLIO: 'AUT0030', TIPO: 'L200', FECHA: hace(40), PLACAS: 'UNK093H', PUNTAJE: 71, RESPONSABLE: 'MOISÉS MALDONADO', INSPECTOR: 'J. ENRIQUE MORA', PDF: 'x.pdf' },
    ],
    // Pestaña "Pendientes" (vista de Kike, punto C): mezcla de sin cargar/cargados y urgente/no urgente
    apiListarPendientesInspeccion: [
      { ID: 'PDI-1', FECHA: hace(6), VEHICULO: 'HONDA 150XR', PLACAS: 'GGR658F', RESPONSABLE: 'JORGE LUIS AVECILLA',
        ASUNTO: '2026_25_291 - Reparación de faro delantero', 'FAMILIA O GRUPO A REPORTAR': 'ELECTRICO Y LUCES', PRIORIDAD: 'URGENTE',
        ESTATUS: 'SIN CARGAR EN HELPDESK', 'ID TICKET HELPDESK': '', 'ESTATUS HELPDESK': '', 'FECHA CARGADO': '', 'ULTIMO RECORDATORIO': '' },
      { ID: 'PDI-2', FECHA: hace(6), VEHICULO: 'HONDA 150XR', PLACAS: 'GGR658F', RESPONSABLE: 'JORGE LUIS AVECILLA',
        ASUNTO: '2026_25_291 - Cambio de amortiguador trasero', 'FAMILIA O GRUPO A REPORTAR': 'MECANICA', PRIORIDAD: 'NO URGENTE',
        ESTATUS: 'SIN CARGAR EN HELPDESK', 'ID TICKET HELPDESK': '', 'ESTATUS HELPDESK': '', 'FECHA CARGADO': '', 'ULTIMO RECORDATORIO': hace(1) },
      { ID: 'PDI-3', FECHA: hace(20), VEHICULO: 'RIFTER', PLACAS: 'GGY886F', RESPONSABLE: 'JUAN MANUEL FULGENCIO',
        ASUNTO: '2026_24_292 - Golpe en la puerta del piloto', 'FAMILIA O GRUPO A REPORTAR': 'HOJALATERIA Y PINTURA', PRIORIDAD: 'URGENTE',
        ESTATUS: 'CARGADO EN HELPDESK', 'ID TICKET HELPDESK': 61802, 'ESTATUS HELPDESK': 'Abierto', 'FECHA CARGADO': hace(18), 'ULTIMO RECORDATORIO': '' },
      { ID: 'PDI-4', FECHA: hace(25), VEHICULO: 'KWID', PLACAS: 'GGZ120F', RESPONSABLE: 'ANA LUCIA REYES',
        ASUNTO: '2026_24_190 - Fuga de aceite en el motor', 'FAMILIA O GRUPO A REPORTAR': 'MECANICA', PRIORIDAD: 'URGENTE',
        ESTATUS: 'CARGADO EN HELPDESK', 'ID TICKET HELPDESK': 61790, 'ESTATUS HELPDESK': 'Resuelto', 'FECHA CARGADO': hace(23), 'ULTIMO RECORDATORIO': '' },
    ],
    apiInspeccionEnviarRecordatorioPendiente: { enviado: true, correo: 'juan.fulgencio@ejemplo.com' },
    apiInspeccionVincularTicketHelpdesk: { vinculado: true, idTicketHelpdesk: 61850, estatusHelpdesk: 'Abierto' },
    // Un folio AUT… solo ofrece KWID y AUTOS (TIPOS_POR_PREFIJO_FOLIO en modulos/inspecciones.html)
    apiTiposInspeccion: [{ tipo: 'AUTOS', listo: true }, { tipo: 'KWID', listo: true }, { tipo: 'L200', listo: true }, { tipo: 'PIPA', listo: true }],
    apiEstructuraInspeccion: {
      tipo: 'BEAT', carpeta: 'INSPECCIONES BEAT',
      secciones: [
        seccion('Documentación', 5, ['GAFETTE', 'TARJETA DE CIRCULACION', 'LICENCIA'], ['PRESENTA', 'NO PRESENTA', 'N/A']),
        seccion('Cristalería', 10, ['PARABRISAS', 'MEDALLON', 'CRISTALES PUERTAS']),
        seccion('Neumáticos', 15, ['RINES', 'TAPONES']),
        seccion('Interiores', 5, ['ASIENTO DE CONDUCTOR', 'TABLERO']),
        seccion('Latonería y pintura', 5, ['COFRE', 'PUERTA PILOTO']),
        seccion('Sistema mecánico', 15, ['FRENOS DELANTEROS', 'FRENOS TRASEROS']),
        seccion('Niveles', 10, ['ACEITE DE MOTOR']),
        seccion('Batería', 5, ['TERMINALES CON SARRO', 'BATERIA INFLADA'], ['SI', 'NO']),
      ],
      llantas: [{ campo: 'LLANTA DD', etiqueta: 'Delantera derecha' }, { campo: 'LLANTA DI', etiqueta: 'Delantera izquierda' }],
      diagramas: [
        { campo: 'INS FRONTAL', etiqueta: 'Frontal', ruta: 'MODELOS INSPECCION/BEAT/FRONTAL.png' },
        { campo: 'INS TRASERA', etiqueta: 'Trasera', ruta: 'MODELOS INSPECCION/BEAT/TRASERA.png' },
      ],
      piezas: 17,
    },
    apiDetalleInspeccion: {
      ID: '2026_24_292', FOLIO: 'AUT0024', PUNTAJE: 84.5, piezasRevisadas: 95,
      conProblema: [{ pieza: 'COFRE', estado: 'REGULAR' }, { pieza: 'FRENOS TRASEROS', estado: 'MALO' }],
      llantas: [{ campo: 'LLANTA DD', etiqueta: 'Delantera derecha', valor: 4 }, { campo: 'LLANTA DI', etiqueta: 'Delantera izquierda', valor: 5 }],
      puntuaciones: [{ campo: 'P1', etiqueta: 'Documentación', valor: 5 }, { campo: 'P2', etiqueta: 'Cristalería', valor: 10 }, { campo: 'P3', etiqueta: 'Neumáticos', valor: 11.25 }],
      imagenes: [{ campo: 'INS FRONTAL', etiqueta: 'Frontal', valor: 'MODELOS INSPECCION/BEAT/FRONTAL.png' }, { campo: 'FIRMA INSPECTOR', etiqueta: 'Firma del inspector', valor: 'x.png' }],
      checklist: [], 
    },
    apiPrevisualizarImagenInspeccion: { base64: DIBUJO, mimeType: 'image/png' },
    apiListarVerificaciones: [
      { ID: 'v1', FOLIO: 'AUT0024', PLACA: 'GGY886F', PERIODO: '2DO SEMESTRE 2026', FECHA: hace(10), ESTATUS: 'VERIFICADO' },
      { ID: 'v2', FOLIO: 'AUT0025', PLACA: 'GGR658F', PERIODO: '2DO SEMESTRE 2026', FECHA: hace(2), ESTATUS: 'PENDIENTE' },
    ],
    apiListarSensores: [
      { ID: 's1', FOLIO: 'AUT0024', PLACA: 'GGY886F', SERIE_SENSOR: 'G9HT5CEWRJV7', ESTATUS: 'ACTIVO', FECHA_INSTALACION: hace(30) },
    ],
    apiEstadoEnVivoSensores: { disponible: false, estados: {} },
    apiDatosVehiculoParaSensor: {
      copiados: { PLACA: 'GGY886F', MARCA: 'CHEVROLET', 'LINEA VEHICULO': 'BEAT', MODELO: 2019, DEPARTAMENTO: 'TI', RESPONSABLE: 'JUAN MANUEL FULGENCIO' },
      combustibles: ['MAGNA', 'PREMIUM'], sensoresActivos: [], estatusVehiculo: 'UTILITARIO', serieSensorSugerida: '',
    },
    apiListarHologramas: [
      { ID: 'h1', FOLIO: 'AUT0024', PLACA: 'GGY886F', PROVEEDOR: 'EDENRED', ESTATUS_EOX: 'HABILITADO', FECHA: hace(5) },
    ],
    apiCatalogosHologramas: {
      proveedores: ['EOX', 'EDENRED', 'N/A'], estatusEox: ['HABILITADO', 'DESHABILITADO'], combustibles: ['MAGNA', 'PREMIUM', 'DIESEL'],
      estatusVehiculo: ['UTILITARIO', 'PERSONAL'], razonesSociales: ['CIUDAD MADERAS', 'OTRA'],
    },
    apiDatosVehiculoParaHolograma: {
      PLACA: 'GGY886F', MARCA: 'CHEVROLET', LINEA: 'BEAT', MODELO: 2019, RESPONSABLE: 'JUAN MANUEL FULGENCIO',
      DEPARTAMENTO: 'TI', SERIE_VEHICULO: 'MA6CA6CD4KT046623', CAPACIDAD: 35, RAZON_SOCIAL: 'CIUDAD MADERAS',
      estatusVehiculoCatalogo: 'UTILITARIO', tipoCombustibleVehiculo: 'MAGNA',
    },
    // Help Desk (tickets inventados, con la forma de los reales)
    // Sin fotos en la vista previa (no hay red): los avatares salen con iniciales
    apiFotosPerfil: {},
    apiHelpdeskEstado: { conectado: true, nombre: 'Persona de Prueba', rol: 'Agente Sr.', vence: new Date(Date.now() + 20 * 3600e3).toISOString() },
    apiHelpdeskFiltros: {
      estatus: [{ id: 1, nombre: 'Abierto', color: '#4caf50' }, { id: 2, nombre: 'Pendiente', color: '#2196f3' }, { id: 3, nombre: 'Resuelto', color: '#4caf50' },
        { id: 4, nombre: 'Cerrado', color: '#f44336' }, { id: 7, nombre: 'Abierto sin asignación', color: '#4caf50' }, { id: 8, nombre: 'Reabierto', color: '#4caf50' }],
      prioridades: [{ id: 1, nombre: 'Baja', color: '#A0D76A' }, { id: 2, nombre: 'Media', color: '#4DA1FF' }, { id: 3, nombre: 'Alta', color: '#FFD012' }, { id: 4, nombre: 'Urgente', color: '#FF5959' }],
      formularios: [{ id: 148, nombre: 'Incidencia | Solicitud - Sensores' }, { id: 137, nombre: 'Solicitud - Alta de Conceptos CXP' }],
      grupos: [{ id: 226, nombre: 'Sensores' }, { id: 9, nombre: 'Análisis de Datos' }],
      agentes: [{ id: 7, nombre: 'Agente de Prueba' }, { id: 2, nombre: 'Otra Agente' }],
      departamentos: [{ id: 2, nombre: 'COMPRAS' }, { id: 3, nombre: 'CONTROL INTERNO' }],
    },
    apiHelpdeskTickets: JSON.stringify({
      total: 41,
      tickets: filas(12, (i) => ({
        ID: 103700 - i * 7, TITULO: ['RIFTER UNU794H | Alertas en tablero', 'Alta de nueva oficina CHMGTO', 'Solicitud nuevo sensor', 'Desactivar alarma del GPS'][i % 4],
        DESCRIPCION: 'Texto de prueba', ESTATUS: ['Abierto', 'Pendiente', 'Cerrado', 'Resuelto'][i % 4], ID_ESTATUS: [1, 2, 4, 3][i % 4],
        // Cada tercero es de NIP (se registra en Tickets): "En Tickets" / "Falta registrar" y "Por registrar"
        PRIORIDAD: ['Baja', 'Media', 'Alta', 'Urgente'][i % 4],
        FORMULARIO: i % 3 === 1 ? 'NIP PARA COMBUSTIBLES' : i % 2 ? 'Solicitud - Alta de Conceptos CXP' : 'Incidencia | Solicitud - Sensores',
        ID_FORMULARIO: i % 3 === 1 ? 317 : i % 2 ? 137 : 148,
        GRUPO: i % 2 ? 'Análisis de Datos' : 'Sensores', SOLICITANTE: ['ISAMAR JUAREZ', 'MARILY AVILA', 'DAVID MALDONADO', 'JAVIER ORDUÑA'][i % 4],
        CORREO_SOLICITANTE: 'persona@ejemplo.com', AREA_SOLICITANTE: 'SUMINISTROS', DEPARTAMENTO_SOLICITANTE: 'COMPRAS', AGENTE: 'Agente de Prueba',
        AREA_DESTINO: i % 2 ? 'ANÁLISIS DE DATOS' : 'SENSORES', DEPARTAMENTO_DESTINO: 'CONTROL INTERNO',
        FECHA_CREACION: hace(i * 2).slice(0, 10), FECHA_CIERRE: i % 4 === 2 ? hace(i) : '', ULTIMA_RESPUESTA: 'Respuesta hace ' + (i + 1) + ' horas.',
        SIN_LEER: i % 3, ABIERTO: i % 4 !== 2,
        // Tiempo sin respuesta (lo da el helpdesk): de 40 min a 3 días, meta de 2 h
        MIN_SIN_RESPUESTA: [40, 300, 4400][i % 3], META_RESPUESTA_MIN: 120, MEDIDO_EN: new Date().toISOString(),
      })),
      siguiente: 103623,
      consultado: new Date().toISOString(),
    }),
    apiHelpdeskDetalle: JSON.stringify({
      ID: 103700, TITULO: 'RIFTER UNU794H | Alertas en tablero', ESTATUS: 'Abierto', PRIORIDAD: 'Baja', FORMULARIO: 'Incidencia | Solicitud - Sensores',
      GRUPO: 'Sensores', SOLICITANTE: 'ISAMAR JUAREZ', CORREO_SOLICITANTE: 'persona@ejemplo.com', AREA_SOLICITANTE: 'SUMINISTROS',
      DEPARTAMENTO_SOLICITANTE: 'COMPRAS', AGENTE: 'Agente de Prueba', AREA_DESTINO: 'SENSORES', FECHA_CREACION: hace(2).slice(0, 10), FECHA_CIERRE: '',
      DURACION_DIAS: 2, SIN_LEER: 1, ABIERTO: true, ID_ESTATUS: 1,
      MIN_SIN_RESPUESTA: 300, META_RESPUESTA_MIN: 120, MEDIDO_EN: new Date().toISOString(),
      DESCRIPCION: 'Buen día equipo\n\nLa unidad muestra alertas en el tablero desde la entrega. ¿Nos ayudan a revisarla?',
      MENSAJES: [
        { ID: 1, AUTOR: 'ISAMAR JUAREZ', CORREO: 'persona@ejemplo.com', FECHA: hace(2), TEXTO: 'Buen día equipo\nAdjunto fotos del tablero.', PRIVADO: false, ADJUNTOS: [],
          ARCHIVOS: [{ RUTA: 'tickets/103700/conversation1/file1', NOMBRE: 'Imagen 1', IMAGEN: true }] },
        { ID: 2, AUTOR: 'Agente de Prueba', CORREO: 'agente@ejemplo.com', FECHA: hace(1), TEXTO: 'Hola, lo revisamos en el taller esta semana (ver https://ejemplo.com/guia).', PRIVADO: false, ADJUNTOS: [] },
        { ID: 3, AUTOR: 'Agente de Prueba', CORREO: 'agente@ejemplo.com', FECHA: hace(1), TEXTO: 'Nota interna: pedir cita con el proveedor.', PRIVADO: true, ADJUNTOS: [] },
      ],
      INVOLUCRADOS: [{ NOMBRE: 'ISAMAR JUAREZ', CORREO: 'persona@ejemplo.com' }, { NOMBRE: 'Agente de Prueba', CORREO: 'agente@ejemplo.com' }],
    }),
    apiHelpdeskArchivo: { tipo: 'image/png', base64: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' },
    // De los de NIP, el primero y el tercero ya están en Tickets
    apiHelpdeskRegistrados: (token, ids) => Object.fromEntries((ids || []).filter((id, i) => i % 2 === 0).map((id) => [id, 'TCK-' + id])),
    apiHelpdeskFormulario: { FORMULARIO: 'Incidencia | Solicitud - Sensores', CAMPOS: [
      { ID: 1083, ETIQUETA: 'Departamento Solicitante', TIPO: 'select', VALOR: 'POST VENTA' },
      { ID: 1084, ETIQUETA: 'Oficina / Desarrollo', TIPO: 'select', VALOR: 'JARDINES' },
      { ID: 421, ETIQUETA: 'Tipo', TIPO: 'select', VALOR: 'Reportar Incidencia' },
      { ID: 420, ETIQUETA: 'No. de Serie Vehículo', TIPO: 'text', VALOR: '93Y1R5F52RJ649008' },
      { ID: 424, ETIQUETA: 'Fecha de Incidencia', TIPO: 'date', VALOR: '2026-10-06T13:37' }] },
    apiHelpdeskCatalogo: [
      { id: 148, nombre: 'Incidencia | Solicitud - Sensores', modulo: 'instalacion-sensores', moduloEtiqueta: 'Instalación de Sensores', campos: [
        { id: 1083, etiqueta: 'Departamento Solicitante', tipo: 'select', opciones: [] },
        { id: 421, etiqueta: 'Tipo', tipo: 'select', opciones: ['Reportar Incidencia', 'Solicitud de Sensor'] },
        { id: 420, etiqueta: 'No. de Serie Vehículo', tipo: 'text', opciones: [] },
        { id: 424, etiqueta: 'Fecha de Incidencia | Solicitud', tipo: 'date', opciones: [] }] },
      { id: 317, nombre: 'NIP PARA COMBUSTIBLES', modulo: 'tickets', moduloEtiqueta: 'Tickets', campos: [
        { id: 1647, etiqueta: '¿Qué servicio de combustible se requiere?', tipo: 'select', opciones: ['EOX', 'Edenred'] },
        { id: 1646, etiqueta: 'Placa, Nuco o VIN', tipo: 'text', opciones: [] }] },
      { id: 63, nombre: 'Solicitud - Análisis de Datos', modulo: '', moduloEtiqueta: '', campos: [] }],
    apiHelpdeskGuardados: JSON.stringify([]),
    // ---------- Líneas Telefónicas (fase 0 de la homologación: Líneas no tenía escenas) ----------
    // Facturas y adendums (7-dic): el cálculo real (construir.js pone window.__LineasCargas) con cuentas inventadas al 7-dic.
    // Telcel EMPRESA UNO al día hasta octubre (jun–ago del cuadre); FRACCIONADORA DOS con octubre a medias; AT&T plan sin
    // adendum de octubre ni noviembre; SIM sin adendum
    apiLineasFacturasEstado: () => {
      const cuentas = [['11100001', 'TELCEL', 'EMPRESA UNO SERVICIOS SC', 'EUS050620AB1', '27', 'PLANES'],
        ['11100002', 'TELCEL', 'EMPRESA UNO SERVICIOS SC', 'EUS050620AB1', '27', 'PLANES'], ['11100003', 'TELCEL', 'EMPRESA UNO SERVICIOS SC', 'EUS050620AB1', '27', 'PLANES'],
        ['22200001', 'TELCEL', 'FRACCIONADORA DOS SA DE CV', 'FDO910430AB1', '27', 'PLANES'], ['22200002', 'TELCEL', 'FRACCIONADORA DOS SA DE CV', 'FDO910430AB1', '27', 'PLANES'],
        ['333000111', 'AT&T', 'FRACCIONADORA DOS SA DE CV', 'FDO910430AB1', '15', 'PLANES'], ['333000222', 'AT&T', 'FRACCIONADORA DOS SA DE CV', 'FDO910430AB1', '15', 'PLANES'],
        ['444000333', 'AT&T', 'FRACCIONADORA DOS SA DE CV', 'FDO910430AB1', '11', 'SIM BASICOS']];
      const f = [];
      const add = (c, d, n, t, a, carga) => { for (let i = 0; i < n; i++) f.push([c, d, t / n, a, carga]); };
      ['06', '07', '08', '09', '10'].forEach((m) => ['11100001', '11100002', '11100003'].forEach((c, i) => add(c, '27/' + m + '/2026', [180, 4, 2][i], [52000, 1200, 650][i],
        m < '09' ? 'Estado de cuenta Telcel EUS · AGREGADO POR CUADRE (REPORTE LÍNEAS, 29/10/2026)' : 'Estado de cuenta Telcel EUS · ' + m + '/2026', m < '09' ? '29/10/2026' : '26/11/2026')));
      ['06', '07', '08', '09'].forEach((m) => ['22200001', '22200002'].forEach((c, i) => add(c, '27/' + m + '/2026', [120, 12][i], [33000, 3100][i], 'Estado de cuenta Telcel FDO · ' + m + '/2026', '26/11/2026')));
      add('22200001', '27/10/2026', 118, 32500, 'Estado de cuenta Telcel FDO · octubre 2026', '26/11/2026');
      ['06', '07', '08', '09', '10', '11'].forEach((m) => ['333000111', '333000222'].forEach((c, i) => add(c, '15/' + m + '/2026', [10, 415][i], [2500, 118000][i],
        'Factura AT&T · ' + m + '/2026', m === '11' ? '07/12/2026' : '26/11/2026')));
      ['06', '07', '08', '09', '10', '11'].forEach((m) => add('444000333', '11/' + m + '/2026', 70, 1800, 'Factura AT&T SIM básicos · ' + m + '/2026', '26/11/2026'));
      const a = [['11100001', 'Adendum Telcel EUS · septiembre 2026', '28/09/2026', '26/11/2026'], ['11100001', 'Adendum Telcel EUS · noviembre 2026', '03/11/2026', '26/11/2026'],
        ['22200001', 'Adendum Telcel FDO · septiembre 2026', '29/09/2026', '26/11/2026'], ['22200001', 'Adendum Telcel FDO · octubre 2026', '30/10/2026', '26/11/2026'],
        ['333000111', 'Barrido AT&T · septiembre 2026', '18/09/2026', '26/11/2026']];
      return window.__LineasCargas.armar_({ cuentas: cuentas, facturas: f, adendums: a }, '2026-12-07');
    },
    // El Panorama (LineasPanorama.panorama): registros en columnas y la comparación contra la factura (29-oct)
    apiLineasPanorama: (() => {
      const meses = ['2025-11', '2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10'];
      const dic = ['USO', 'DISPONIBLE', 'EN PROCESO DE CANCELACION', 'CANCELADA', 'VENDIDO', 'RESGUARDO'];
      const cuentas = ['AT&T', 'TELCEL GPH', 'TELCEL FRO'];
      // k: si el número viene en una carta de cancelación (30-oct): la mitad de las canceladas sí, una en proceso no, y una
      // activa con carta (para que se vean las alertas)
      const L = { c: [], b: [], d: [], p: [], f: [], k: [], s: [] };
      for (let i = 0; i < 120; i++) {
        L.c.push(i % 3); L.b.push(i % 9 === 0 ? 1 : 0); L.d.push(i % 4); L.p.push([299, 229, 269][i % 3]); L.f.push(i % 2);
        const s = i % 11 === 0 ? 3 : i % 13 === 0 ? 2 : i % 7 === 0 ? 1 : 0;
        L.s.push(s);
        L.k.push(s === 3 ? (i % 22 === 0 ? 1 : 0) : s === 2 ? (i === 26 ? 0 : 1) : i === 1 ? 1 : 0);
      }
      const E = { d: [], s: [] };
      for (let i = 0; i < 90; i++) { E.d.push(i % 4); E.s.push(i % 6 === 0 ? 4 : i % 5 === 0 ? 5 : 0); }
      const cuenta = (lista) => lista.reduce((o, s) => (o[dic[s]] = (o[dic[s]] || 0) + 1, o), {});
      const hist = (lista) => { const a = cuenta(lista); const h = {}; Object.keys(a).forEach((k) => { h[k] = meses.map(() => a[k]); }); return h; };
      const facturado = (m, k) => ({ ym: m, total: 280000 + k * 1500, lineas: 1000 + k * 5,
        cuentas: { 'AT&T': { monto: 140000 + k * 900, lineas: 480 + k }, 'TELCEL GPH': { monto: 90000 + k * 400, lineas: 300 }, 'TELCEL FRO': { monto: 50000 + k * 200, lineas: 140 } } });
      return {
        generadoEn: hace(0), desde: '2025-04-22T12:00:00.000Z', cambiosDeEstatus: 5063, meses, conCartas: true,
        // Los equipos que ya salieron (LineasPanorama → bajasEquipos_): solo conteos
        equiposBajas: {
          ventas: { total: 30, sinDato: 4, sinFecha: 5, conRecibo: 18,
            porMes: { '2025-10': 6, '2026-01': 9, '2026-07': 4, '2026-08': 2 },
            porComprador: { 'RICARDO SANCHEZ RESENDIZ': 14, 'Colaboradores (venta individual)': 4, 'RICARDO (sin recibo en el sistema)': 5, 'Sin comprador en el sistema': 3 },
            recibos: [{ recibo: 'Primera venta', fecha: '2025-10-08', comprador: 'Sin comprador en el sistema', equipos: 3 },
              { recibo: 'R1-05', fecha: '2026-01-05', comprador: 'RICARDO SANCHEZ RESENDIZ', equipos: 9 },
              { recibo: 'R1-08', fecha: '2026-01-05', comprador: 'Colaboradores (venta individual)', equipos: 1 },
              { recibo: 'V09', fecha: '2026-07-23', comprador: 'RICARDO SANCHEZ RESENDIZ', equipos: 5 }] },
          donaciones: { total: 20, sinDato: 6, sinFecha: 2, porMes: { '2025-12': 12 }, porDestino: { 'Fundación Merced': 14 }, facturas: { 'DONO/2025/00073': 12 } },
          desechos: { total: 12, sinDato: 0, sinFecha: 3, porMes: { '2026-04': 9 }, depositos: [{ fecha: '2026-04-08', monto: 3700, equipos: 9 }] },
          extravios: { total: 8, sinDato: 6, conCobro: 1 },
        },
        // La hoja VENTAS (LineasPanorama → ventasRegistradas_): tal cual el reporte, con los equipos ligados de cada una
        ventas: {
          equipos: 49, importe: 35400, ligados: 41, vendidos: 52, vendidosSinVenta: 11,
          ventas: [
            { id: 'VTA-1', referencia: 'C-08OCT', fecha: '2025-10-08', mes: '2025-11', comprador: 'COMPRADOR MAYORISTA', equipos: 20, importe: 10400, ligados: 20, evidencia: '' },
            { id: 'VTA-2', referencia: 'R1-05', fecha: '2026-01-05', comprador: 'COMPRADOR MAYORISTA', mes: '2026-01', equipos: 9, importe: 6000, ligados: 9, evidencia: '' },
            { id: 'VTA-3', referencia: 'R1-08', fecha: '2026-01-05', comprador: 'Colaboradores (venta individual)', mes: '2026-01', equipos: 1, importe: 700, ligados: 0, evidencia: '' },
            { id: 'VTA-4', referencia: 'A1', fecha: '2026-04-01', comprador: 'COMPRADOR MAYORISTA', mes: '2026-04', equipos: 12, importe: 9800, ligados: 11, evidencia: 'https://drive.google.com/file/d/ejemplo/view' },
            { id: 'VTA-5', referencia: 'V09', fecha: '2026-07-23', comprador: 'COMPRADOR MAYORISTA', mes: '2026-07', equipos: 7, importe: 8500, ligados: 1, evidencia: 'https://drive.google.com/file/d/ejemplo2/view' },
          ],
        },
        lineas: { total: 120, actual: cuenta(L.s), historico: hist(L.s) }, equipos: { total: 90, actual: cuenta(E.s), historico: hist(E.s) },
        registros: { dic, deps: ['VENTAS', 'COMPRAS', 'POST VENTA', 'CONTROL INTERNO'], cuentas, fechas: ['2027-01-31', ''], lineas: L, equipos: E },
        factura: {
          meses: meses.slice(0, 11).map(facturado),
          comparacion: { ultimo: '2026-09', activas: 908, cobradas: 1051, activasCobradas: 891, totalActivasSinCobro: 17, totalCobradasNoActivas: 160, recortadas: false,
            basicos: { activas: 69, cobradas: 69 },
            porCuenta: { 'AT&T': { activas: 492, cobradas: 611, activasCobradas: 479, activasSinCobro: 13, cobradasNoActivas: 132 }, 'TELCEL GPH': { activas: 279, cobradas: 300, activasCobradas: 276, activasSinCobro: 3, cobradasNoActivas: 24 }, 'TELCEL FRO': { activas: 137, cobradas: 140, activasCobradas: 136, activasSinCobro: 1, cobradasNoActivas: 4 } },
            activasSinCobro: [['4443578949', 'USO', 'AT&T', '2025-11'], ['4422866518', 'USO', 'TELCEL FRO', ''], ['4448194355', 'USO', 'TELCEL GPH', '']],
            cobradasNoActivas: [['4425926793', 'NO ESTÁ EN EL INVENTARIO', 'TELCEL FRO', 269], ['4445169930', 'CANCELADA', 'AT&T', 269.78]] },
        },
      };
    })(),
    // Capital Humano para Líneas (LineasRepo.indiceColaboradores): activos y una baja reciente que todavía tiene algo
    apiLineasColaboradores: {
      columnas: ['noEmpleado', 'nombre', 'puesto', 'departamento', 'area', 'sede', 'oficina', 'estatus', 'director', 'jefe', 'correo', 'idPersona'],
      filas: PERSONAS.map((n, i) => ['CIB0' + (1000 + i), n.normalize('NFD').replace(/[̀-ͯ]/g, ''), de(['COORDINADOR', 'AUXILIAR', 'GERENTE'], i),
        de(DEPTOS, i), de(DEPTOS, i), de(SEDES, i), 'CORPORATIVO', i === 4 ? 'BAJA' : 'ACTIVO', '', '', 'persona' + i + '@ciudadmaderas.com', 'PER-' + i])
        .concat([['CIB09999', 'PEDRO SIN ACTIVOS RUIZ', 'AUXILIAR', 'TI', 'TI', 'QUERETARO', 'CORPORATIVO', 'ACTIVO', '', '', '', 'PER-99']]),
      generadoEn: new Date().toISOString(),
    },
    // El índice (LineasRepo.indice): equipos y líneas en columnas + las columnas de la vista de tabla del AppSheet
    apiLineasIndice: (() => {
      const GENTE = [['JUAN MANUEL FULGENCIO HERNANDEZ', 'VENTAS', 'CANCUN'], ['ANA ISABEL CHI BUENFIL', 'COMPRAS', 'MERIDA'],
        ['JORGE LUIS AVECILLA', 'CONTROL INTERNO', 'MERIDA'], ['MARIA FERNANDA LOPEZ', 'POST VENTA', 'QUERETARO'],
        ['MOISES MALDONADO RUIZ', 'SISTEMAS', 'MERIDA'], ['', '', '']];
      const MODELOS = ['GALAXY A15', 'GALAXY A25', 'MOTO G24', 'REDMI 13C', 'IPHONE 13', 'GALAXY A05'];
      const ESTATUS = ['USO', 'USO', 'USO', 'USO', 'DISPONIBLE', 'RESGUARDO'];
      const equipos = [];
      const lineas = [];
      const vista = [];
      for (let i = 0; i < 18; i++) {
        const [resp, depto, sede] = GENTE[i % GENTE.length];
        const nuco = ('0000' + (400 + i * 7)).slice(-4);
        const numero = '55' + String(12345678 + i * 1111).slice(0, 8);
        const conLinea = i % 5 !== 4;
        const estatus = resp ? ESTATUS[i % 4] : ESTATUS[4 + (i % 2)];
        const tipo = conLinea ? 'EQUIPO + SIM' : 'EQUIPO';
        equipos.push(['EQU-' + i, nuco, tipo, MODELOS[i % MODELOS.length], '35' + String(1234567890123 + i).slice(0, 13), estatus, resp, depto, sede,
          conLinea ? 'LIN-' + i : '', conLinea ? numero : '', conLinea ? (i % 3 ? 'TELCEL' : 'AT&T') : '', conLinea ? 'USO' : '', tipo, null, false,
          // Sin línea: la compañía de la última que tuvo (5-nov); una sin historia
          conLinea || i === 4 ? null : (i % 2 ? 'TELCEL' : 'AT&T')]);
        if (conLinea) {
          lineas.push(['LIN-' + i, numero, '8952' + String(100000 + i), i % 3 ? 'TELCEL' : 'AT&T', 'USO', 'EQU-' + i, nuco, resp, depto, false, 'LINEA', []]);
        }
        vista.push(['EQU-' + i, conLinea ? numero : '', nuco, tipo, estatus, resp, depto, sede, MODELOS[i % MODELOS.length]]);
      }
      return {
        equipos: { columnas: ['id', 'nuco', 'tipo', 'modelo', 'imei', 'estatus', 'responsable', 'departamento', 'sede', 'lineaId', 'numero', 'compania', 'estatusLinea', 'tipoHoja', 'panel', 'dg', 'ultimaCompania', 'noEmpleado', 'idPersona'], filas: equipos, generadoEn: hace(0) },
        lineas: { columnas: ['id', 'numero', 'sim', 'compania', 'estatus', 'equipoId', 'nucoEquipo', 'responsable', 'departamento', 'suelta', 'tipoHoja', 'numerosAnteriores'], filas: lineas },
        vista: { columnas: ['NUMERO TELEFONO', 'NUCO', 'TIPO', 'ESTATUS GENERAL', 'RESPONSABLE', 'DEPARTAMENTO', 'SEDE', 'EQUIPO'], secretas: [], filas: vista },
      };
    })(),
    // Resguardos y cancelaciones (escena `lineas-cancelaciones`, 11-nov): la bandeja con líneas POR FIRMAR de dos
    // proveedores y razones sociales inventadas, una ya enviada con su carta y una de otra compañía
    apiLineasBandejaResguardos: (() => {
      const r = (id, numero, compania, razon, asesor, fase, extra) => Object.assign({ ID: id, FECHA: hace(3), NUCO: '0' + (400 + Number(id.slice(1))),
        NUMERO: numero, COMPANIA: compania, RAZON_SOCIAL: razon, ASESOR: asesor, CANCELACION: fase, ESTADO: '', ORIGEN: 'SISTEMA',
        REGION: numero.slice(0, 2) === '99' ? '8' : '6', CUENTA_PADRE: compania === 'TELCEL' ? '11122233' : '507000111',
        CUENTA_HIJA: compania === 'TELCEL' ? '1.2' + numero.slice(-6) : '', CARTA: '', CARTAS: '' }, extra || {});
      return JSON.stringify({ puedeAprobar: true, puedeOperar: true, operaPanel: false, filas: [
        r('C1', '4420000001', 'TELCEL', 'EMPRESA UNO SERVICIOS SC', 'ALFREDO', 'POR FIRMAR'),
        r('C2', '4420000002', 'TELCEL', 'EMPRESA UNO SERVICIOS SC', 'ALFREDO', 'POR FIRMAR'),
        r('C3', '9990000003', 'TELCEL', 'EMPRESA DOS SA DE CV', 'WILBERTO', 'CARTA FIRMADA'),
        r('C4', '4420000004', 'AT&T', 'EMPRESA DOS SA DE CV', 'KARLA', 'POR FIRMAR'),
        r('C5', '4420000005', 'AT&T', 'EMPRESA DOS SA DE CV', 'KARLA', 'POR FIRMAR'),
        r('C6', '4420000006', 'MOVISTAR', 'EMPRESA UNO SERVICIOS SC', '', 'POR FIRMAR'),
        r('C7', '4420000007', 'TELCEL', 'EMPRESA UNO SERVICIOS SC', 'ALFREDO', 'CARTA ENVIADA', { CARTA: 'https:\/\/drive.google.com/file/d/X/view', CARTAS: 'https:\/\/drive.google.com/file/d/X/view',
          COBRO: { estado: 'SE_COBRA', monto: 199.5, corte: '2026-11-12', mes: '2026-11' } }),
        // La factura (13-nov): una que ya no aparece (lista para confirmar) y una que espera el siguiente corte
        r('C8', '4420000008', 'AT&T', 'EMPRESA DOS SA DE CV', 'KARLA', 'CARTA ENVIADA', { CARTA: 'https:\/\/drive.google.com/file/d/Y/view', CARTAS: 'https:\/\/drive.google.com/file/d/Y/view',
          COBRO: { estado: 'YA_NO', corte: '2026-11-05', mes: '2026-11' } }),
        r('C9', '4420000009', 'TELCEL', 'EMPRESA UNO SERVICIOS SC', 'ALFREDO', 'CARTA ENVIADA', { CARTA: 'https:\/\/drive.google.com/file/d/Z/view', CARTAS: 'https:\/\/drive.google.com/file/d/Z/view',
          COBRO: { estado: 'SIN_CORTE', corte: '2026-10-12', mes: '2026-10' } }),
        // Resguardos (escena `lineas-resguardos`, 20-nov): uno ya entregado a Líneas que después se asignó con otra línea
        // (el trámite dice RESGUARDO y «Sin línea»; lo de hoy, ASIGNADO con su línea) y uno que sigue en resguardo
        { ID: 'R1', FECHA: hace(6), NUCO: '0982', ESTADO: 'ENTREGADO A LINEAS', MODELO: 'GALAXY A15', IMEI: '350000000000982', ESTATUS_EQUIPO: 'RESGUARDO',
          NUMERO: '', ESTATUS_LINEA: '', COMPANIA: '', SEDE: 'QUERETARO', OFICINA: 'JARDINES DE LA HACIENDA', SOLICITO_NOMBRE: 'LÍNEAS PRUEBA',
          RECIBIDO_EN: hace(5), ESTATUS_EQUIPO_HOY: 'ASIGNADO', NUMERO_HOY: '4420000982', ESTATUS_LINEA_HOY: 'USO' },
        { ID: 'R2', FECHA: hace(2), NUCO: '0388', ESTADO: 'EN RESGUARDO', MODELO: 'MOTO G24', IMEI: '350000000000388', ESTATUS_EQUIPO: 'RESGUARDO',
          NUMERO: '4420000388', ESTATUS_LINEA: 'DISPONIBLE', COMPANIA: 'TELCEL', SEDE: 'QUERETARO', OFICINA: 'JARDINES DE LA HACIENDA', SOLICITO_NOMBRE: 'LÍNEAS PRUEBA',
          RECIBIDO_EN: hace(1), ESTATUS_EQUIPO_HOY: 'RESGUARDO', NUMERO_HOY: '4420000388', ESTATUS_LINEA_HOY: 'DISPONIBLE' },
      ], firmanteCarta: 'NOMBRE DE PRUEBA APODERADA' });
    })(),
    // «Preparar carta»: un PDF de una hoja que solo dice que es de prueba (el de verdad lo arma PdfHtml en el servidor)
    apiLineasPrepararCarta: (token, ids, fecha) => {
      const pdf = (texto) => {
        const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
          '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
          null, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
        const flujo = 'BT /F1 18 Tf 72 700 Td (' + texto + ') Tj ET';
        objs[3] = '<< /Length ' + flujo.length + ' >>\nstream\n' + flujo + '\nendstream';
        let s = '%PDF-1.4\n';
        const pos = objs.map((o, i) => { const p = s.length; s += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; return p; });
        const xref = s.length;
        s += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + pos.map((p) => ('000000000' + p).slice(-10) + ' 00000 n \n').join('') +
          'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF';
        return btoa(s);
      };
      const telcel = ids.filter((i) => ['C1', 'C2'].indexOf(i) >= 0);
      const dos = ids.filter((i) => i === 'C3');
      const att = ids.filter((i) => ['C4', 'C5'].indexOf(i) >= 0);
      const carta = (proveedor, razon, lista, asesor) => ({ nombre: 'CARTA CANCELACION ' + proveedor.replace('&', '') + ' ' + razon + ' ' + fecha + '.pdf',
        proveedor: proveedor, razon: razon, lineas: lista.length, asesores: [asesor], numeros: lista,
        tabla: lista.map((id) => ({ REGION: '6', CUENTA: proveedor === 'TELCEL' ? '11122233' : '507000111', HIJA: proveedor === 'TELCEL' ? '1.20000' + ('0' + id.slice(1)).slice(-2) : '', NUMERO: '44200000' + ('0' + id.slice(1)).slice(-2), RAZON: razon, ASESOR: asesor })), base64: pdf('Borrador de prueba - ' + proveedor + ' - ' + razon) });
      return { fecha: fecha, sinFirmante: false, omitidas: ids.indexOf('C6') >= 0 ? [{ numero: '4420000006', motivo: 'La carta es solo para TELCEL y AT&T (MOVISTAR)' }] : [],
        cartas: [].concat(telcel.length ? [carta('TELCEL', 'EMPRESA UNO SERVICIOS SC', telcel, 'ALFREDO')] : [], dos.length ? [carta('TELCEL', 'EMPRESA DOS SA DE CV', dos, 'WILBERTO')] : [],
          att.length ? [carta('AT&T', 'EMPRESA DOS SA DE CV', att, 'KARLA')] : []) };
    },
    apiLineasLeerCarta: (token, nombre) => ({ archivoId: 'ARCH-1', nombre: nombre, huella: 'abc', fecha: '2026-11-12', proveedor: 'TELCEL', sinTexto: false, duplicada: null,
      numeros: [
        { numero: '4420000001', estado: 'AVANZA', id: 'C1', fase: 'POR FIRMAR', compania: 'TELCEL', razon: 'EMPRESA UNO SERVICIOS SC', nuco: '0401', avisos: [] },
        { numero: '4420000002', estado: 'AVANZA', id: 'C2', fase: 'POR FIRMAR', compania: 'TELCEL', razon: 'EMPRESA UNO SERVICIOS SC', nuco: '0402', avisos: [] },
        { numero: '4420000007', estado: 'YA', id: 'C7', fase: 'CARTA ENVIADA', compania: 'TELCEL', razon: 'EMPRESA UNO SERVICIOS SC', nuco: '0407', conCarta: true, avisos: [] },
        { numero: '5550000000', estado: 'NO_INVENTARIO' },
      ] }),
    apiLineasAplicarCarta: (token, archivoId, ids) => ({ hechos: ids.map((id) => ({ id: id })), omitidos: [], nombre: 'CARTA CANCELACION TELCEL EMPRESA UNO SERVICIOS SC 2026-11-12.pdf' }),
    // Agregar equipo (LineasRegistros.formulario): los elementos en el orden del AppSheet, con sus condiciones como datos
    apiLineasFormularioRegistro: (token, id, parte) => {
      const t = (texto) => ({ tipo: 'titulo', texto });
      const c = (columna, etiqueta, control, extra) => Object.assign({ tipo: 'campo', columna, etiqueta, control, requerido: 'NUNCA', mostrar: 'SIEMPRE', editable: 'SIEMPRE', valor: '' }, extra || {});
      return { nuevo: !id, parte: parte || 'EQUIPO', tipo: '', elementos: [
        t('EQUIPO'),
        c('NUCO', 'NUCO', 'texto', { requerido: 'SIEMPRE', valida: 'NUCO' }),
        c('EQUIPO', 'MODELO', 'listaAbierta', { requerido: 'SIEMPRE', opciones: ['GALAXY A15', 'GALAXY A25', 'MOTO G24'] }),
        c('IMEI', 'IMEI', 'texto', { requerido: 'SIEMPRE' }),
        c('ESTATUS EQUIPO', 'ESTATUS DEL EQUIPO', 'lista', { requerido: 'SIEMPRE', opciones: ['USO', 'DISPONIBLE', 'RESGUARDO'], valor: 'USO' }),
        c('RAZON SOCIAL', 'RAZÓN SOCIAL', 'lista', { opciones: ['CIUDAD MADERAS', 'MADERAS OCCIDENTE'] }),
        t('RESPONSABLE'),
        c('RESPONSABLE', 'RESPONSABLE', 'listaAbierta', { requerido: 'SIEMPRE', opciones: [] }),
        c('PUESTO', 'PUESTO', 'listaAbierta', { opciones: [] }),
        c('DEPARTAMENTO', 'DEPARTAMENTO', 'listaAbierta', { opciones: [] }),
        c('SEDE', 'SEDE', 'lista', { opciones: ['MERIDA', 'CANCUN', 'QUERETARO'] }),
        t('ACCESORIOS Y ACCESOS'),
        c('ACCESORIOS', 'ACCESORIOS', 'multi', { opciones: ['CARGADOR', 'FUNDA', 'MICA', 'TARJETA SD', 'NINGUNO'] }),
        c('PIN WHATSAPP', 'PIN DE WHATSAPP', 'texto', { mostrar: 'NO_EQUIPO' }),
        c('CUENTA GOOGLE', 'CUENTA DE GOOGLE', 'texto'),
        c('COMENTARIOS', 'COMENTARIOS', 'area'),
      ] };
    },
    // La campana (NotificacionesService.campana): los avisos de cada módulo con la misma forma
    apiNotificaciones: (token, limite) => {
      const lineas = [
        { id: 'N1', modulo: 'lineas', tipo: 'ADENDUM', refId: 'LIN-1', titulo: 'Adendum por vencer · 5512345678', mensaje: 'El adendum de la línea 5512345678 vence el 20/10/2026. NUCO 0412 · TELCEL.', dias: 4, fecha: hace(0), leida: false },
        { id: 'N2', modulo: 'lineas', tipo: 'SIN_RECIBIR', titulo: 'Equipos sin recibir · 2', mensaje: '2 equipo(s) se mandaron a resguardo hace 3 días o más y no se han recibido: NUCO 0412 y 0388.', dias: null, fecha: hace(1), leida: false },
        { id: 'N3', modulo: 'lineas', tipo: 'RESGUARDO', titulo: 'Equipo mandado a resguardo', mensaje: 'NUCO 0388 · GALAXY A15.', dias: null, fecha: hace(9), leida: true },
      ];
      return {
        lineas: { noLeidas: 2, total: 3, items: limite ? lineas.slice(0, limite) : lineas },
        vehiculos: { items: [
          { id: 'veh-seguro-AUT0024', modulo: 'vehiculos', tipo: 'VEH_SEGURO', folio: 'AUT0024', titulo: 'Seguro · Nucco 0024 (AUT0024)', mensaje: 'Seguro vence en 12 día(s)', dias: 12, severidad: 'porVencer', fecha: null },
          { id: 'veh-verificacion-AUT0031', modulo: 'vehiculos', tipo: 'VEH_VERIFICACION', folio: 'AUT0031', titulo: 'Verificación · Nucco 0031 (AUT0031)', mensaje: 'Verificación vencida hace 40 día(s)', dias: -40, severidad: 'vencida', fecha: null },
        ] },
      };
    },
    // El panel "En Control Interno" del ticket (HelpdeskService.contexto)
    apiHelpdeskContexto: (token, q) => JSON.stringify({
      persona: { NOMBRE: q.nombre, PUESTO: 'ANALISTA DE COMPRAS', NUMEROS: ['HA00100'], JEFE_DIRECTO: 'JEFA DE PRUEBA', DEPARTAMENTO: 'COMPRAS' },
      vehiculos: {
        mencionados: [{ FOLIO: 'AUT0024', PLACA: 'UNU794H', MARCA: 'PEUGEOT', LINEA: 'RIFTER', MODELO: 2023, POR: 'placa' }],
        aCargo: [{ FOLIO: 'AUT0024', PLACA: 'UNU794H', MARCA: 'PEUGEOT', LINEA: 'RIFTER', MODELO: 2023, POR: 'responsable' },
          { FOLIO: 'AUT0031', PLACA: 'GGY886F', MARCA: 'CHEVROLET', LINEA: 'BEAT', MODELO: 2019, POR: 'responsable' }],
      },
      cajas: [{ ID_CCH: 12, RESPONSABLE: q.nombre, ESTATUS: 'VIGENTE', MONTO_ACTUAL: 5000 }],
      lineas: {
        mencionados: [],
        aCargo: [{ ID: 'EQU-1', TIPO: 'equipo', NUCO: '30412', NUMERO: '5512345678', COMPANIA: 'TELCEL', MODELO: 'GALAXY A15', TIPO_EQUIPO: 'CELULAR', ESTATUS: 'ASIGNADO', POR: 'responsable' }],
      },
      otrosTickets: { total: 3, abiertos: 1, ultimos: [
        { ID: 103512, TITULO: 'NIP para la unidad nueva', ESTATUS: 'Abierto', FECHA: hace(5).slice(0, 10) },
        { ID: 102877, TITULO: 'Incremento de combustible septiembre', ESTATUS: 'Cerrado', FECHA: hace(22).slice(0, 10) },
        { ID: 101004, TITULO: 'Alta de holograma', ESTATUS: 'Resuelto', FECHA: hace(60).slice(0, 10) }] },
    }),
  };

  // ---------- google.script.run de mentira ----------
  function corredor() {
    let exito = () => {};
    let falla = () => {};
    const api = new Proxy({}, {
      get(_, nombre) {
        if (nombre === 'withSuccessHandler') return (f) => { exito = f; return api; };
        if (nombre === 'withFailureHandler') return (f) => { falla = f; return api; };
        return (...args) => {
          // Una respuesta puede ser una función: la arma con los argumentos y los permisos de la escena
          const responder = (n, a) => (typeof respuestas[n] === 'function' ? respuestas[n](...a) : respuestas[n]);
          // Las listas llegan envueltas con su huella (apiListaConHuella en ClientApi.gs; el vigía de api.html)
          if (nombre === 'apiListaConHuella') {
            const v = responder(args[1], [args[0]].concat(args[2] || []));
            setTimeout(() => exito({ v: v === undefined ? (/^apiListar/.test(args[1]) ? [] : null) : JSON.parse(JSON.stringify(v)), huella: {} }), 120);
            return;
          }
          if (nombre === 'apiHuellasVigentes') { setTimeout(() => exito({}), 120); return; }
          const r = responder(nombre, args);
          setTimeout(() => (r === undefined ? exito(/^apiListar/.test(nombre) ? [] : null) : exito(JSON.parse(JSON.stringify(r)))), 120);
        };
      },
    });
    return api;
  }
  window.google = { script: { get run() { return corredor(); } } };

  // ---------- escenas: #escena=<nombre> ----------
  const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
  const $ = (s) => document.querySelector(s);
  const evento = (el, tipo) => el.dispatchEvent(new Event(tipo, { bubbles: true }));
  async function hasta(selector, max) {
    for (let t = 0; t < (max || 60); t++) { const el = $(selector); if (el) return el; await esperar(100); }
    throw new Error('No apareció ' + selector);
  }
  async function abrir(modulo, pestana) {
    await hasta('.nav-subitem');
    navegarA(modulo);
    await esperar(900);
    if (pestana) { (await hasta(`.tab-btn[data-tab="${pestana}"]`)).click(); await esperar(600); }
  }
  /** La pantalla Datos conectados recuerda la vista; cada escena dice cuál quiere. */
  async function vistaSalud(tecnica) {
    const t = await hasta('#salud-tecnico-toggle');
    if (t.checked !== tecnica) { t.checked = tecnica; evento(t, 'change'); }
    await esperar(300);
  }
  // Datos conectados ya no tiene vista técnica (9-oct): solo se espera a que carguen las pestañas
  async function vistaRelaciones() {
    await hasta('#rel-s-tabs-lista .tab-btn');
    await esperar(300);
  }
  async function elegirVehiculo(selector, valor) {
    const campo = await hasta(selector);
    campo.value = valor || 'AUT0024';
    evento(campo, 'input');
    evento(campo, 'change');
    evento(campo, 'blur');
    await esperar(800);
  }
  /** Nueva inspección con vehículo y tipo elegidos: sin tipo de unidad el paso 1 no deja avanzar */
  async function iniciarInspeccion() {
    await abrir('inspeccion-vehicular', 'nueva');
    await elegirVehiculo('#ins-folio');
    const tipo = await hasta('#ins-tipo option[value="AUTOS"]').then(() => $('#ins-tipo'));
    if (!tipo.value) { tipo.value = 'AUTOS'; evento(tipo, 'change'); await esperar(800); }
  }
  /** Abre la primera fila de la tabla (las tablas estilo Drive ya no traen botón "Ver": doble clic) */
  async function abrirPrimeraFila() {
    const fila = await hasta('.dt tbody tr[data-id]');
    fila.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await esperar(900);
  }
  const firmar = (canvas) => {
    const r = canvas.getBoundingClientRect();
    const p = (tipo, x, y) => canvas.dispatchEvent(new PointerEvent(tipo, { clientX: r.left + x, clientY: r.top + y, bubbles: true, pointerId: 1, pointerType: 'mouse' }));
    p('pointerdown', 60, 120);
    [[90, 100], [130, 130], [170, 90], [210, 120], [260, 110], [320, 125]].forEach(([x, y]) => p('pointermove', x, y));
    p('pointerup', 320, 125);
  };

  /** La persona de la escena no tiene estos módulos (lo que decide qué se ve es state.permisos) */
  function quitarPermisos(...modulos) {
    // De los dos lados: lo que ya tiene la app y lo que contesta apiMisPermisos si llega después
    modulos.forEach((m) => { delete permisos[m]; });
    state.permisos = Object.assign({}, state.permisos);
    modulos.forEach((m) => { delete state.permisos[m]; });
  }

  /** Una temporada (html/temporada-*.html; Día de Muertos si no se dice) abierta, vista por un ADMIN (o por cualquiera: rol) */
  function temporada(rol, cual) {
    state.sesion.rol = rol || 'ADMIN';
    Temporada.aplicar(cual || 'muertos');
  }

  /** Lo que contestan las api… de Seguridad en las escenas de Mi perfil */
  function seguridadDeEjemplo() {
    respuestas.apiSeguridadEstado = { tieneContrasena: true, minimo: 8, cambiada: '02/10/2026', dosPasos: true };
    respuestas.apiSeguridadMisDispositivos = [
      { id: 'a', nombre: 'Chrome en Windows', creado: '01/10/2026 09:12', ultimoUso: '23/10/2026 08:40', esEste: true },
      { id: 'b', nombre: 'Safari en iPhone o iPad', creado: '12/09/2026 18:03', ultimoUso: '20/10/2026 21:15', esEste: false },
      { id: 'c', nombre: 'Edge en Windows', creado: '30/08/2026 10:20', ultimoUso: '02/10/2026 17:51', esEste: false },
    ];
    respuestas.apiSeguridadActividad = [
      { fecha: '23/10/2026 08:40', metodo: 'google', resultado: 'entro', dispositivo: 'Chrome en Windows' },
      { fecha: '22/10/2026 19:02', metodo: 'contrasena', resultado: 'codigo-bueno', dispositivo: 'Safari en iPhone o iPad' },
      { fecha: '22/10/2026 19:01', metodo: 'contrasena', resultado: 'codigo-enviado', dispositivo: 'Safari en iPhone o iPad' },
      { fecha: '21/10/2026 23:14', metodo: 'contrasena', resultado: 'contrasena-mala', dispositivo: 'Firefox en Linux' },
      { fecha: '20/10/2026 21:15', metodo: 'contrasena', resultado: 'entro', dispositivo: 'Safari en iPhone o iPad' },
    ];
  }
  async function abrirPerfil() {
    Temporada.aplicar(''); await abrir('dashboard'); (await hasta('.sidebar-usuario-tarjeta')).click(); await hasta('.perfil-grupo');
  }

  const ESCENAS = {
    'muertos-inicio': async () => { temporada(); await abrir('dashboard'); await hasta('.dm-banner'); await esperar(400); },
    'muertos-login': async () => { temporada(); state.token = null; render(); await hasta('.dm-login'); await esperar(900); },
    'muertos-carga': async () => {
      temporada();
      montarVista('tpl-loading', null, document.getElementById('loading-screen-container'));
      await hasta('.dm-velas-carga');
      document.querySelectorAll('.loading-icon').forEach((el, i) => { if (i < 2) el.classList.add('active'); });
      document.getElementById('loading-bar-fill').style.width = '55%';
      document.getElementById('loading-message').textContent = 'Poniendo el cempasúchil…';
      await esperar(700);
    },
    'muertos-ofrenda': async () => { temporada(); await abrir('dashboard'); (await hasta('.dm-banner-ofrenda')).click(); await hasta('.dm-memoria'); await esperar(900); },
    // El menú abierto (en escritorio se abre al pasar el cursor; en celular, con el botón: capturar con --ancho=390)
    'muertos-menu': async () => {
      temporada(); await abrir('vehiculos');
      const menu = document.getElementById('sidebar');
      const grupo = document.querySelector('.nav-subitem.active');
      if (grupo) grupo.closest('.nav-group').classList.add('expanded');
      if (Pantalla.esAngosta()) (await hasta('.shell-menu-btn')).click();
      else menu.classList.remove('collapsed');
      await esperar(500);
      const opcion = menu.querySelector('.nav-subitem.active') || menu.querySelector('.nav-item.active');
      if (opcion) opcion.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      await esperar(500);
    },
    // El engrane (componentes/apariencia.html) con la sección de la temporada: lo de cada quien
    // (sin la parte de administración) y el del ADMIN
    'muertos-panel': async () => { temporada('USUARIO'); await abrir('dashboard'); (await hasta('.ap-boton')).click(); await hasta('#ap-temporada:not([hidden]) .dm-panel-opciones'); await esperar(400); },
    'muertos-panel-admin': async () => { temporada(); await abrir('dashboard'); (await hasta('.ap-boton')).click(); await hasta('[data-tp-elegir]'); await esperar(400); },
    // Navidad e invierno (html/temporada-navidad.html)
    'navidad-inicio': async () => { temporada(null, 'navidad'); await abrir('dashboard'); await hasta('.nv-banner .nv-foco'); await esperar(900); },
    'navidad-login': async () => { temporada(null, 'navidad'); state.token = null; render(); await hasta('.nv-login .nv-foco'); await esperar(1200); },
    'navidad-carga': async () => {
      temporada(null, 'navidad');
      montarVista('tpl-loading', null, document.getElementById('loading-screen-container'));
      await hasta('.nv-arbolito');
      document.querySelectorAll('.loading-icon').forEach((el, i) => { if (i < 2) el.classList.add('active'); });
      document.getElementById('loading-bar-fill').style.width = '55%';
      document.getElementById('loading-message').textContent = 'Colgando las esferas…';
      await esperar(900);
    },
    'navidad-arbol': async () => { temporada(null, 'navidad'); await abrir('dashboard'); (await hasta('.nv-banner-arbol')).click(); await hasta('.nv-deseo'); await esperar(1200); },
    'navidad-menu': async () => {
      temporada(null, 'navidad'); await abrir('vehiculos');
      const menu = document.getElementById('sidebar');
      const grupo = document.querySelector('.nav-subitem.active');
      if (grupo) grupo.closest('.nav-group').classList.add('expanded');
      if (Pantalla.esAngosta()) (await hasta('.shell-menu-btn')).click();
      else menu.classList.remove('collapsed');
      await esperar(700);
    },
    // El interruptor de las luces del menú, después de un clic (Aleatorias → En cascada)
    'navidad-interruptor': async () => {
      localStorage.removeItem('nv-preferencias');
      temporada(null, 'navidad'); await abrir('vehiculos');
      const menu = document.getElementById('sidebar');
      if (Pantalla.esAngosta()) (await hasta('.shell-menu-btn')).click();
      else menu.classList.remove('collapsed');
      await esperar(600);
      (await hasta('.nv-interruptor')).click();
      await esperar(500);
    },
    'navidad-panel': async () => { temporada('USUARIO', 'navidad'); await abrir('dashboard'); (await hasta('.ap-boton')).click(); await hasta('#ap-temporada:not([hidden]) .nv-segmento'); await esperar(400); },
    'navidad-panel-admin': async () => { temporada(null, 'navidad'); await abrir('dashboard'); (await hasta('.ap-boton')).click(); (await hasta('[data-tp-elegir]')).scrollIntoView(); await esperar(400); },
    // Mi perfil (el usuario al pie del menú) y el menú abierto con el usuario abajo
    'mi-perfil': async () => { Temporada.aplicar(''); await abrir('dashboard'); (await hasta('.sidebar-usuario-tarjeta')).click(); await hasta('.perfil-grupo'); await esperar(400); },
    // Seguridad (js/app-seguridad.html, 23-oct): los pasos del login y "Contraseña y seguridad" de Mi perfil
    'login-codigo': async () => {
      Temporada.aplicar(''); state.token = null; render();
      respuestas.apiLogin = () => ({ pendiente: 'codigo', reto: 'r', correoOculto: 'a•••a@gph.com', motivo: 'nuevo' });
      (await hasta('#login-correo')).value = 'ana@gph.com';
      document.getElementById('login-password').value = 'x';
      document.getElementById('btn-login').click();
      await hasta('#seg-codigo'); await esperar(400);
    },
    'login': async () => { Temporada.aplicar(''); state.token = null; render(); await hasta('#login-olvide'); await esperar(400); },
    // "¿Olvidaste tu contraseña?" (23-oct): pedir el enlace, y llegar desde el correo (?recuperar=…)
    'login-olvide': async () => {
      Temporada.aplicar(''); state.token = null; render();
      respuestas.apiSeguridadRecuperarPedir = { ok: true, mensaje: 'Si el correo está registrado, te mandamos un enlace para crear una contraseña nueva. Revisa tu bandeja (y el spam).' };
      (await hasta('#login-olvide')).click();
      (await hasta('#seg-olvide-correo')).value = 'ana.lopez@gph.com';
      document.getElementById('seg-olvide-mandar').click();
      await esperar(600);
    },
    'login-recuperar': async () => {
      Temporada.aplicar('');
      window.google.script.url = { getLocation: (cb) => cb({ parameter: { recuperar: 'a'.repeat(64) } }) };
      window.google.script.history = { replace: () => {} };
      respuestas.apiSeguridadRecuperarEstado = { correo: 'ana.lopez@gph.com', minimo: 8 };
      state.token = null; render();
      (await hasta('#seg-nueva')).value = 'Mar1pos';
      document.getElementById('seg-nueva').dispatchEvent(new Event('input'));
      await esperar(400);
    },
    // Pedir cambio a todos (26-oct): con la contraseña vieja, primero el código (sin recordar el dispositivo) y luego la nueva
    'login-confirmar': async () => {
      Temporada.aplicar(''); state.token = null; render();
      respuestas.apiLogin = () => ({ pendiente: 'codigo', reto: 'r', correoOculto: 'a•••a@gph.com', motivo: 'confirmar', recordable: false });
      (await hasta('#login-correo')).value = 'ana@gph.com';
      document.getElementById('login-password').value = 'x';
      document.getElementById('btn-login').click();
      await hasta('#seg-codigo'); await esperar(400);
    },
    'login-contrasena-vieja': async () => {
      Temporada.aplicar(''); state.token = null; render();
      respuestas.apiLogin = () => ({ pendiente: 'cambiar', reto: 'r', minimo: 8, motivo: 'vieja' });
      (await hasta('#login-correo')).value = 'ana@gph.com';
      document.getElementById('login-password').value = 'x';
      document.getElementById('btn-login').click();
      await hasta('#seg-nueva'); await esperar(400);
    },
    'login-contrasena-nueva': async () => {
      Temporada.aplicar(''); state.token = null; render();
      respuestas.apiLogin = () => ({ pendiente: 'cambiar', reto: 'r', minimo: 8 });
      (await hasta('#login-correo')).value = 'ana@gph.com';
      document.getElementById('login-password').value = 'x';
      document.getElementById('btn-login').click();
      await hasta('#seg-nueva'); await esperar(400);
    },
    // Mi perfil, pestañas de la cuenta (23-oct): Contraseña, Dispositivos y Actividad
    'perfil-contrasena': async () => {
      seguridadDeEjemplo();
      await abrirPerfil();
      (await hasta('[data-perfil-seguridad]')).click(); await hasta('#seg-mia');
      document.getElementById('seg-mia').value = 'Una frase larga';
      document.getElementById('seg-mia').dispatchEvent(new Event('input'));
      await esperar(400);
    },
    'perfil-dispositivos': async () => {
      seguridadDeEjemplo();
      await abrirPerfil();
      (await hasta('.tab-btn[data-tab="dispositivos"]')).click(); await hasta('[data-quitar]'); await esperar(400);
    },
    'perfil-actividad': async () => {
      seguridadDeEjemplo();
      await abrirPerfil();
      (await hasta('.tab-btn[data-tab="actividad"]')).click(); await hasta('[data-seg="actividad"] .seg-fila'); await esperar(400);
    },
    'menu-usuario': async () => {
      Temporada.aplicar(''); await abrir('dashboard');
      if (Pantalla.esAngosta()) (await hasta('.shell-menu-btn')).click();
      else document.getElementById('sidebar').classList.remove('collapsed');
      await esperar(500);
    },
    // El engrane sin temporada: modo, color, ancho y letra
    'apariencia': async () => { Temporada.aplicar(''); state.sesion.rol = 'USUARIO'; await abrir('dashboard'); (await hasta('.ap-boton')).click(); await hasta('#ap-panel.ap-visible'); await esperar(400); },
    'muertos-vacio': async () => {
      temporada(); await abrir('vehiculos');
      const buscar = await hasta('.dt-buscar'); buscar.value = 'nada-que-coincida'; evento(buscar, 'input');
      await hasta('.dt-vacio'); await esperar(500);
    },
    // RESPONSABLE_VEHICULO está oculta por default: confirma que el buscador general igual la
    // encuentra (usuario, 21-oct: antes ni siquiera era una columna declarada en esta tabla).
    'vehiculos-buscar-responsable': async () => {
      await abrir('vehiculos');
      const buscar = await hasta('.dt-buscar'); buscar.value = 'fulgencio'; evento(buscar, 'input');
      await hasta('tbody tr[data-id]'); await esperar(400);
    },
    'relaciones': async () => { await abrir('relaciones'); await vistaRelaciones(false); await hasta('.dc-tarjeta'); await esperar(300); },
    'relaciones-familia': async () => { await abrir('relaciones'); await vistaRelaciones(false); (await hasta('.tab-btn[data-tab="familia-0"]')).click(); await hasta('.rel-s-tabla'); await esperar(300); },
    'relaciones-revisar': async () => { await abrir('relaciones'); await vistaRelaciones(false); (await hasta('.dc-tarjeta [data-dc-accion="revisar"]')).click(); (await hasta('.dc-vista')).scrollIntoView({ block: 'center' }); await esperar(300); },
    'relaciones-cajachica': async () => { await abrir('relaciones'); await vistaRelaciones(false); (await hasta('[data-dc-familia="Caja Chica"]')).click(); await esperar(300); },
    'relaciones-reves': async () => { await abrir('relaciones'); await vistaRelaciones(false); (await hasta('.dc-seccion')).scrollIntoView({ block: 'center' }); await esperar(300); },
    'relaciones-nueva': async () => { await abrir('relaciones'); await vistaRelaciones(false); (await hasta('[data-dc-accion="nueva"]')).click();
      const sel = (n) => document.querySelector('[data-dc-nueva="' + n + '"]'); sel('dueno').value = 'VEHICULOS'; sel('copia').value = 'HOLOGRAMAS';
      document.querySelector('[data-dc-accion="sugerir"]').click(); await hasta('.dc-elegir'); await esperar(300); },
    'relaciones-lineas': async () => { await abrir('relaciones'); await vistaRelaciones(false); (await hasta('.tab-btn[data-tab="familia-1"]')).click(); await esperar(400); },
    'capital-humano': async () => { await abrir('capital-humano'); await hasta('#ch-historial table'); await esperar(300); },
    // El ensayo de una carga (como en la captura del usuario del 12-oct): las cifras, los avisos y Aplicar
    'capital-humano-ensayo': async () => {
      await abrir('capital-humano'); await hasta('#ch-historial table');
      const nombre = document.getElementById('ch-archivo-nombre'); nombre.textContent = 'BASE RELOJ CHECADOR ABRIL 2026.xlsx'; nombre.classList.remove('vacio');
      CapitalHumanoVista.pintarEnsayo(document.getElementById('ch-ensayo'), { renglones: 15254, nuevos: 30, cambian: 15224, faltan: 5, personasNuevas: 26,
        quitadas: ['NÚMERO DE CUENTA'], conflictos: [], avisos: ['No vino en el archivo: CIB00001 ANA PEREZ (se queda)', 'No vino en el archivo: CIB00002 LUIS SOTO (se queda)'] }, false);
      await esperar(300);
    },
    'salud': async () => { await abrir('salud'); await vistaSalud(false); await hasta('.rel-s-pend'); await esperar(300); },
    'salud-lineas': async () => { await abrir('salud'); await vistaSalud(false); (await hasta('#salud-tabs .tab-btn[data-tab="familia-1"]')).click(); await esperar(400); },
    'salud-detalle-seleccion': async () => { await abrir('salud'); await vistaSalud(false); (await hasta('[data-s-ver]')).click(); await esperar(700); const cajas = document.querySelectorAll('#salud-tabla tbody input[type="checkbox"]'); if (cajas[0]) cajas[0].click(); await esperar(400); },
    'salud-tecnica': async () => { await abrir('salud'); await vistaSalud(true); await hasta('.rel-tarjeta'); await esperar(300); },
    'salud-capital': async () => { await abrir('salud'); await vistaSalud(false); const b = [...document.querySelectorAll('#salud-tabs .tab-btn')].find((x) => /Capital/.test(x.textContent)); b.click(); await esperar(500); },
    'relaciones-capital': async () => { await abrir('relaciones'); await vistaRelaciones(false); const b = [...document.querySelectorAll('#rel-s-tabs .tab-btn')].find((x) => /Capital/.test(x.textContent)); b.click(); await esperar(400); },
    'helpdesk-conectar': async () => { respuestas.apiHelpdeskEstado = { conectado: false }; await abrir('helpdesk-conexion'); await hasta('#hd-conectar:not([hidden])'); await esperar(300); },
    'helpdesk-conexion': async () => { await abrir('helpdesk-conexion'); await hasta('#hd-conectado:not([hidden])'); await esperar(300); },
    'helpdesk-lista': async () => { await abrir('helpdesk'); await hasta('#hd-filas .hd-fila'); await esperar(300); },
    'helpdesk-detalle': async () => { await abrir('helpdesk'); (await hasta('#hd-filas .hd-fila')).click(); await hasta('.hd-msj .hd-msj-texto'); (await hasta('#hd-btn-formulario')).click(); await hasta('.hd-respuestas'); await esperar(400); },
    'helpdesk-registrar': async () => { await abrir('helpdesk'); (await hasta('#hd-filas .hd-fila')).click(); (await hasta('#hd-btn-registrar:not([hidden])')).click(); await hasta('#hd-modal-registrar:not([hidden])'); await esperar(500); },
    'helpdesk-formularios': async () => { await abrir('helpdesk-formularios'); await hasta('.hd-form-campo'); await esperar(300); },
    'helpdesk-por-registrar': async () => { await abrir('helpdesk'); (await hasta('[data-bandeja="por-registrar"]')).click(); await hasta('#hd-filas .hd-fila .hd-reg'); await esperar(300); },
    'helpdesk-registrados': async () => { await abrir('helpdesk-registrados'); await esperar(800); },
    'inspecciones-detalle': async () => { await abrir('inspeccion-vehicular'); await abrirPrimeraFila(); },
    'sensores-detalle': async () => { await abrir('instalacion-sensores'); await abrirPrimeraFila(); },
    'hologramas-detalle': async () => { await abrir('hologramas'); await abrirPrimeraFila(); },
    'verificaciones-detalle': async () => { await abrir('verificaciones'); await abrirPrimeraFila(); },
    // El botón de menú solo se ve en pantalla angosta (shell-movil.html): capturar con --ancho=390 o --matriz
    'menu-abierto': async () => { await abrir('inspeccion-vehicular'); (await hasta('.shell-menu-btn')).click(); await esperar(400); },
    // ---- Módulos de la base (Inicio, Vehículos, Caja Chica, Uber, Administración) ----
    'lineas': async () => { await abrir('lineas-telefonicas'); await hasta('#ln-listado .ln-cuadro, #ln-listado tbody tr'); await esperar(500); },
    // Cada pantalla de Líneas en su archivo (fase 6.2): que cargue sin errores con lo que toma de Lineas.comun
    // La ficha y el menú del clic derecho pasan por las partes de Telefónicas (fase 6.2b: T.de); sin datos de la ficha
    // en la vista previa, lo que importa es que no truene JavaScript
    'lineas-ficha': async () => {
      await abrir('lineas-telefonicas'); await hasta('#ln-listado tbody tr[data-id]');
      $('#ln-listado tbody tr[data-id]').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); await esperar(1200);
    },
    'lineas-menu': async () => {
      await abrir('lineas-telefonicas'); const fila = await hasta('#ln-listado tbody tr[data-id]');
      const r = fila.getBoundingClientRect();
      fila.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: r.left + 80, clientY: r.top + 10 })); await esperar(600);
    },
    'lineas-panorama': async () => { await abrir('panorama-lineas'); await esperar(800); },
    // Facturas y adendums (7-dic): la pantalla y el detalle de una celda que falta
    'lineas-facturas': async () => { await abrir('facturas-lineas'); await hasta('.ln-fac-celda'); await esperar(500); },
    'lineas-facturas-calendario': async () => {
      await abrir('facturas-lineas'); (await hasta('.ln-fac-calendario .ln-fac-celda')); await esperar(400);
      document.querySelector('.ln-fac-calendario').scrollIntoView({ block: 'start' }); await esperar(400);
    },
    'lineas-facturas-detalle': async () => {
      await abrir('facturas-lineas'); (await hasta('.ln-fac-celda.ln-fac-e-falta')).click(); await esperar(700);
    },
    // Las pestañas del Panorama (30-oct): una escena por tema
    ...Object.fromEntries(['lineas', 'factura', 'equipos', 'ventas'].map((t) => ['lineas-panorama-' + t, async () => {
      await abrir('panorama-lineas'); await esperar(800);
      const b = document.querySelector('#lnp-pestanas .tab-btn[data-tab="' + t + '"]');
      if (b) b.click();
      await esperar(500);
    }])),
    'lineas-activos': async () => { await abrir('gestion-activos'); await esperar(800); },
    // El panel de una persona: lo vigente en cada tarjeta y lo que ya no cuenta, plegado (usuario, 12-nov)
    'lineas-activos-panel': async () => {
      await abrir('gestion-activos'); await esperar(800);
      (await hasta('.ln-cuadro-colaborador.con-activos')).click(); await esperar(500);
      const h = document.querySelectorAll('.ln-activos-historial');
      h.forEach((d) => { d.open = true; });
      if (h.length) h[h.length - 1].scrollIntoView({ block: 'center' });
      await esperar(200);
    },
    'lineas-accesorios': async () => { await abrir('accesorios-lineas'); await esperar(800); },
    'lineas-resguardos': async () => { await abrir('resguardos-lineas'); await esperar(800); },
    // Cancelaciones con «Preparar carta» y «Subir carta» (11-nov); la ventana de lo que va en cada carta, y las cartas listas
    'lineas-cancelaciones': async () => {
      await abrir('resguardos-lineas'); await esperar(800);
      (await hasta('[data-lnr-vista="CANCELACIONES"]')).click(); await esperar(600);
    },
    'lineas-preparar-carta': async () => {
      await abrir('resguardos-lineas'); await esperar(800);
      (await hasta('[data-lnr-vista="CANCELACIONES"]')).click(); await esperar(600);
      (await hasta('[data-guia="preparar"]')).click(); await esperar(500);
    },
    'lineas-cartas-listas': async () => {
      await abrir('resguardos-lineas'); await esperar(800);
      (await hasta('[data-lnr-vista="CANCELACIONES"]')).click(); await esperar(600);
      (await hasta('[data-guia="preparar"]')).click(); await esperar(500);
      (await hasta('.modal-backdrop [data-ok]')).click(); await esperar(900);
    },
    // «Subir carta» (13-nov): dos PDF a la vez; la primera ventana con lo que leyó el servidor
    'lineas-subir-carta': async () => {
      await abrir('resguardos-lineas'); await esperar(800);
      (await hasta('[data-lnr-vista="CANCELACIONES"]')).click(); await esperar(600);
      const entrada = document.querySelector('#ln-resguardos input[type="file"]');
      const dt = new DataTransfer();
      ['CARTA OCTUBRE.pdf', 'CARTA AT&T.pdf'].forEach((n) => dt.items.add(new File(['%PDF-1.4 prueba'], n, { type: 'application/pdf' })));
      entrada.files = dt.files;
      entrada.dispatchEvent(new Event('change'));
      await esperar(900);
    },
    // La columna Factura y el paso 4 (lo que se sigue cobrando), con el filtro puesto
    'lineas-cartas-factura': async () => {
      await abrir('resguardos-lineas'); await esperar(800);
      (await hasta('[data-lnr-vista="CANCELACIONES"]')).click(); await esperar(600);
      (await hasta('[data-guia="cobran"]')).click(); await esperar(600);
    },
    'lineas-cambios': async () => { await abrir('cambios-lineas'); await esperar(800); },
    // Agregar equipo: la captura por pasos de Líneas (Pasos, fase 5.6); con un paso avanzado y un error marcado
    'lineas-agregar': async () => {
      await abrir('lineas-telefonicas'); (await hasta('#ln-nuevo-equipo')).click();
      await hasta('.form-paso-chip'); await esperar(500);
      (await hasta('[data-paso-siguiente]')).click(); await esperar(400);
    },
    // El paso 1 lleno: avanza al 2, el 1 queda completado
    'lineas-agregar-paso2': async () => {
      await abrir('lineas-telefonicas'); (await hasta('#ln-nuevo-equipo')).click();
      await hasta('.form-paso-chip'); await esperar(500);
      [['NUCO', '0612'], ['EQUIPO', 'GALAXY A15'], ['IMEI', '351234567890999']].forEach(([col, v]) => {
        const el = document.querySelector('[data-columna="' + col + '"]'); el.value = v; evento(el, 'input'); evento(el, 'change');
      });
      (await hasta('[data-paso-siguiente]')).click(); await esperar(500);
    },
    'campana': async () => { await abrir('dashboard'); (await hasta('.ntf-campana')).click(); await hasta('.ntf-panel:not([hidden]) .ntf-item'); await esperar(400); },
    'notificaciones': async () => { await abrir('notificaciones'); await hasta('#ntf-lista .ntf-item'); await esperar(400); },
    'inicio': async () => { await abrir('dashboard'); await hasta('#dash-actividad .historial-item'); await esperar(300); },
    // Botón "Actualizar" de la topbar (usuario, 20-oct): remonta la vista actual con todo fresco,
    // sin recargar el navegador -- aquí solo se confirma que no truena y repinta bien la MISMA
    // pantalla (la prueba de que de verdad trae datos frescos va en gestion-activos-conteo /
    // caja-chica-cerrar, con mocks con estado; este botón solo compone funciones ya probadas).
    'vehiculos-refrescar': async () => {
      await abrir('vehiculos');
      (await hasta('#btn-refrescar-vista')).click();
      await esperar(700);
    },
    'vehiculos': () => abrir('vehiculos'),
    'vehiculos-ficha': async () => { await abrir('vehiculos'); await abrirPrimeraFila(); },
    'vehiculos-inspecciones': async () => {
      await abrir('vehiculos'); await abrirPrimeraFila();
      (await hasta('.ficha-pestanas [data-tab="inspecciones"]')).click();
      await hasta('[data-insp-fotos]'); await esperar(300);
    },
    'vehiculos-inspeccion-fotos': async () => {
      await abrir('vehiculos'); await abrirPrimeraFila();
      (await hasta('.ficha-pestanas [data-tab="inspecciones"]')).click();
      (await hasta('[data-insp-fotos]')).click();
      await hasta('.galeria-mini'); await esperar(400);
    },
    'vehiculos-inspeccion-visor': async () => {
      await abrir('vehiculos'); await abrirPrimeraFila();
      (await hasta('.ficha-pestanas [data-tab="inspecciones"]')).click();
      (await hasta('[data-insp-fotos]')).click();
      (await hasta('.galeria-mini')).click();
      await hasta('.galeria-visor'); await esperar(300);
    },
    'vehiculos-documentos-relleno': async () => {
      await abrir('vehiculos'); await abrirPrimeraFila();
      (await hasta('.ficha-pestanas [data-tab="documentos"]')).click();
      (await hasta('.docs-veh-relleno')).scrollIntoView({ block: 'center' }); await esperar(300);
    },
    'vehiculos-documentos': async () => {
      await abrir('vehiculos'); await abrirPrimeraFila();
      (await hasta('.ficha-pestanas [data-tab="documentos"]')).click();
      await hasta('.docs-veh-seccion'); await esperar(300);
    },
    // Como un CLIENT (POST VENTA): sin vehiculos.carpetas, Documentos sin la cabecera ni los botones "Carpeta"
    'vehiculos-documentos-sin-carpetas': async () => {
      quitarPermisos('vehiculos.carpetas');
      await abrir('vehiculos'); await abrirPrimeraFila();
      (await hasta('.ficha-pestanas [data-tab="documentos"]')).click();
      await hasta('.docs-veh-seccion'); await esperar(300);
    },
    // Alguien con Vehículos pero sin Instalación de Sensores ni Cambios de vehículos: esas
    // pestañas no aparecen y la sección de sensor del formulario sale bloqueada
    'vehiculos-ficha-sin-sensores': async () => {
      quitarPermisos('instalacion-sensores', 'cambios-vehiculos');
      await abrir('vehiculos'); await abrirPrimeraFila();
    },
    'modal-editar-vehiculo-sin-sensores': async () => {
      quitarPermisos('instalacion-sensores', 'cambios-vehiculos');
      await abrir('vehiculos');
      (await hasta('#modal-editar-vehiculo')).hidden = false;
      await esperar(400);
      // Hasta la sección de sensor, que es la que cambia
      const bloqueado = document.querySelector('#modal-editar-vehiculo [data-sin-permiso]');
      if (bloqueado) bloqueado.scrollIntoView({ block: 'center' });
      await esperar(200);
    },
    'panorama-vehiculos': async () => { await abrir('panorama-vehiculos'); await esperar(700); },
    'incidencias': () => abrir('incidencias'),
    'incidencias-detalle': async () => { await abrir('incidencias'); await abrirPrimeraFila(); },
    'cambios-vehiculos': () => abrir('cambios-vehiculos'),
    'reasignaciones': () => abrir('reasignaciones-vehiculares'),
    'panorama-uber': async () => { await abrir('panorama-uber'); await esperar(700); },
    'uber': () => abrir('uber'),
    'uber-detalle': async () => { await abrir('uber'); await abrirPrimeraFila(); },
    'tickets': () => abrir('tickets'),
    'caja-chica': () => abrir('caja-chica'),
    'caja-chica-ficha': async () => { await abrir('caja-chica'); await abrirPrimeraFila(); },
    // Confirma que al cerrar una caja desde la ficha (botón Editar), su encabezado se repinta
    // con el estatus fresco sin recargar la página (usuario, 20-oct)
    'caja-chica-cerrar': async () => {
      await abrir('caja-chica');
      await abrirPrimeraFila();
      (await hasta('#cch-btn-editar-ficha')).click();
      await esperar(400);
      const estatus = await hasta('#editar-cajachica-estatus');
      estatus.value = 'CERRADA';
      estatus.dispatchEvent(new Event('change', { bubbles: true }));
      (await hasta('#btn-guardar-editar-cajachica')).click();
      await esperar(700);
    },
    'panorama-cajachica': async () => { await abrir('panorama-cajachica'); await esperar(700); },
    'cambios-monto': () => abrir('cambios-monto-cch'),
    'arqueos': () => abrir('arqueos'),
    'arqueos-detalle': async () => { await abrir('arqueos'); await abrirPrimeraFila(); },
    'sistemas': () => abrir('sistemas-vehiculos'),
    'usuarios': async () => { await abrir('usuarios'); await hasta('.dt tbody tr[data-id]'); },
    'usuarios-ficha': async () => { await abrir('usuarios'); await abrirPrimeraFila(); },
    'usuarios-matriz': async () => {
      await abrir('usuarios', 'matriz');
      // Dos celdas cambiadas sin guardar: se ve el contorno dorado y la barra con la cuenta
      (await hasta('[data-celda-area="TESORERIA"][data-celda-modulo="vehiculos"]')).click();
      (await hasta('[data-celda-area="TI"][data-celda-modulo="hologramas"]')).click();
      await esperar(300);
    },
    'usuarios-historial': () => abrir('usuarios', 'historial'),
    // Bloqueo por seguridad: la ficha con su aviso y la ventana de Restablecer con la casilla marcada
    'usuarios-ficha-bloqueada': async () => {
      await abrir('usuarios'); await hasta('.dt tbody tr[data-id] .seg-insignia');
      document.querySelector('.dt tbody tr[data-id] .seg-insignia').closest('tr').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      await hasta('.seg-bloqueo'); await esperar(300);
    },
    'usuarios-restablecer': async () => {
      await abrir('usuarios'); await abrirPrimeraFila();
      (await hasta('[data-usr-contrasena]')).click();
      const casilla = await hasta('[data-bloquear]');
      casilla.click();
      document.querySelector('[data-motivo] textarea').value = 'Le llegaron correos de cambio que no pidió';
      await esperar(300);
    },
    // Perfiles (fase 2): la lista y la ficha de uno
    'usuarios-perfiles': async () => { await abrir('usuarios', 'perfiles'); await hasta('#usr-tabla-perfiles .dt tbody tr[data-id]'); },
    'usuarios-perfil-ficha': async () => {
      await abrir('usuarios', 'perfiles'); await hasta('#usr-tabla-perfiles .dt tbody tr[data-id]');
      (await hasta('#usr-tabla-perfiles .dt tbody tr[data-id]')).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      await hasta('#usr-detalle:not([hidden]) .ficha-encabezado'); await esperar(300);
    },
    'usuarios-editar-permisos': async () => {
      await abrir('usuarios'); await abrirPrimeraFila();
      (await hasta('[data-usr-editar]')).click();
      await esperar(400);
    },
    // ---- Formularios de alta (rejilla de campos .form-rejilla y componente Formulario) ----
    'vehiculos-registrar': () => abrir('vehiculos', 'registrar'),
    'vehiculos-registrar-docs': async () => { await abrir('vehiculos', 'registrar'); await esperar(600);
      const paso = [...document.querySelectorAll('button')].find((x) => /Documentación y seguro/.test(x.textContent)); if (paso) paso.click(); await esperar(500); const l = [...document.querySelectorAll('label, .campo-etiqueta, span')].find((x) => x.textContent.trim().startsWith('Tarjeta de circulación'));
      if (l) l.scrollIntoView({ block: 'center' }); await esperar(300); },
    'incidencias-registrar': () => abrir('incidencias', 'registrar'),
    'uber-registrar': () => abrir('uber', 'registrar'),
    'caja-chica-registrar': () => abrir('caja-chica', 'registrar'),
    'arqueos-registrar': () => abrir('arqueos', 'registrar'),
    // ---- Ventanas (styles.html, sección Modal): chica = hoja abajo en celular; ancha = pantalla completa ----
    'modal-confirmar': async () => {
      await abrir('vehiculos');
      Confirmar.pedir({ titulo: '¿Eliminar 3 vehículos?', mensaje: 'Esta acción no se puede deshacer.', detalle: ['AUT0024', 'AUT0025', 'AUT0026'], textoConfirmar: 'Eliminar', peligro: true, palabraClave: 'ELIMINAR' });
      await esperar(400);
    },
    // Los dos avisos del sistema: el de la app (arriba) y el de Notificar (abajo)
    'avisos': async () => {
      await abrir('vehiculos');
      toastExito('Actualizado exitosamente');
      Notificar.info('Se copiaron 3 registros: pégalos en Excel');
      await esperar(500);
    },
    'modal-editar-vehiculo': async () => {
      await abrir('vehiculos');
      // Se abre igual que el ⋮ → Editar, pero sin depender del menú de la fila
      (await hasta('#modal-editar-vehiculo')).hidden = false;
      await esperar(400);
    },
    'verificaciones': () => abrir('verificaciones'),
    'verificaciones-form': async () => { await abrir('verificaciones', 'nuevo'); await elegirVehiculo('#ver-form #f-FOLIO'); },
    // Por Nucco (buscar.nucco): escribir el Nucco llena el folio y trae la ficha
    'verificaciones-nucco': async () => { await abrir('verificaciones', 'nuevo'); await elegirVehiculo('#ver-form [data-nucco-de] input', '24'); await esperar(500); },
    'inspecciones-nucco': async () => { await abrir('inspeccion-vehicular', 'nueva'); await elegirVehiculo('#ins-nucco', '24'); },
    'sensores': () => abrir('instalacion-sensores'),
    'sensores-form': async () => { await abrir('instalacion-sensores', 'nuevo'); await elegirVehiculo('#sen-form #f-FOLIO'); },
    'hologramas': () => abrir('hologramas'),
    'hologramas-form': async () => { await abrir('hologramas', 'nuevo'); },
    'inspecciones': () => abrir('inspeccion-vehicular'),
    'pendientes-inspeccion': async () => { await abrir('pendientes-inspeccion'); await hasta('#pdi-tabla table, #pdi-tabla .dt-vacio'); await esperar(300); },
    'pendientes-inspeccion-urgentes': async () => {
      await abrir('pendientes-inspeccion');
      await hasta('#pdi-tabla table, #pdi-tabla .dt-vacio');
      (await hasta('#pdi-kpi-urgentes')).click();
      await esperar(300);
    },
    'pendientes-inspeccion-recordatorio': async () => {
      await abrir('pendientes-inspeccion');
      await hasta('#pdi-tabla table, #pdi-tabla .dt-vacio');
      (await hasta('#pdi-tabla .dt-acciones-fila button[title^="Enviar recordatorio"]')).click();
      await esperar(300);
    },
    'pendientes-inspeccion-vincular': async () => {
      await abrir('pendientes-inspeccion');
      await hasta('#pdi-tabla table, #pdi-tabla .dt-vacio');
      (await hasta('#pdi-tabla .dt-acciones-fila button[title^="Vincular a un ticket de Help Desk"]')).click();
      await esperar(300);
    },
    'pendientes-inspeccion-resueltos': async () => {
      await abrir('pendientes-inspeccion');
      await hasta('#pdi-tabla table, #pdi-tabla .dt-vacio');
      (await hasta('#pdi-kpi-resueltos')).click();
      await esperar(300);
    },
    'inspecciones-form': async () => { await abrir('inspeccion-vehicular', 'nueva'); await elegirVehiculo('#ins-folio'); },
    'inspecciones-checklist': async () => {
      await iniciarInspeccion();
      $('#ins-siguiente').click(); await esperar(500);
    },
    'inspecciones-danos': async () => {
      await iniciarInspeccion();
      for (let i = 0; i < 5; i++) { $('#ins-siguiente').click(); await esperar(300); }
    },
    'inspecciones-firmas': async () => {
      await iniciarInspeccion();
      // Avanza hasta el paso de firmas (cuántos pasos hay depende del tipo de unidad)
      for (let i = 0; i < 12 && !$('[data-firma="FIRMA INSPECTOR"] canvas'); i++) { $('#ins-siguiente').click(); await esperar(300); }
      await esperar(300);
      firmar(await hasta('[data-firma="FIRMA INSPECTOR"] canvas'));
      const f = $('.ins-firmas'); if (f) f.scrollIntoView({ block: 'end' });
    },
    'inspecciones-correos': async () => {
      await iniciarInspeccion();
      // Las secciones de todos los pasos ya existen en el DOM (ocultas) en cuanto carga la
      // estructura: hay que esperar a que la de "Revisar" quede visible, no solo a que exista
      const visible = (el) => el && el.offsetParent !== null;
      for (let i = 0; i < 15 && !visible($('#ins-correo-responsable')); i++) { $('#ins-siguiente').click(); await esperar(400); }
      await esperar(400);
      const f = $('#ins-correo-agregar'); if (f) f.scrollIntoView({ block: 'center' });
    },
    'inspecciones-tickets-a-generar': async () => {
      await iniciarInspeccion();
      const visible = (el) => el && el.offsetParent !== null;
      for (let i = 0; i < 15 && !visible($('#ins-ticket-agregar')); i++) { $('#ins-siguiente').click(); await esperar(400); }
      await esperar(400);
      $('#ins-ticket-agregar').click();
      $('#ins-ticket-agregar').click();
      await esperar(200);
      const filas = document.querySelectorAll('.ins-ticket-extra-fila');
      filas[0].querySelector('.ins-ticket-asunto').value = 'Reparación de faro delantero';
      filas[0].querySelector('.ins-ticket-familia').value = 'HOJALATERIA Y PINTURA';
      filas[0].querySelector('.ins-ticket-prioridad').value = 'URGENTE';
      filas[1].querySelector('.ins-ticket-asunto').value = 'Cambio de llanta trasera';
      const tit = Array.from(document.querySelectorAll('.ins-revision-titulo')).find((h) => /Tickets a generar/.test(h.textContent));
      if (tit) tit.scrollIntoView({ block: 'start' });
    },
  };

  window.addEventListener('load', async () => {
    const m = /escena=([\w-]+)/.exec(location.hash);
    if (!m || !ESCENAS[m[1]]) return;
    try { await ESCENAS[m[1]](); } catch (err) { console.error('Escena:', err); }
    document.title = 'LISTO';
  });
  window.__ESCENAS = Object.keys(ESCENAS);
})();
