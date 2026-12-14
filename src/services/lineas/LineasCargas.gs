/**
 * LineasCargas.gs
 * «Facturas y adendums» (usuario, 7-dic): qué documentos del proveedor ya están en el sistema y cuáles faltan, por cuenta
 * y por periodo. Solo consulta: lo carga tools/lineas-proveedor/cargar.py. Sirve a Líneas (qué pedirle al proveedor y
 * desde cuándo) y a quien carga (qué llegó y no está).
 *
 * Lo que se espera sale del catálogo CUENTAS (CUENTA PADRE, COMPAÑIA, RAZON SOCIAL, DIA DE CORTE, TIPO), agrupado por
 * compañía, razón social y tipo; una cuenta nueva aparece sola. Cada grupo espera, por cada corte:
 *   - su estado de cuenta (Telcel) o factura (AT&T) de CADA cuenta: FACTURAS con esa CUENTA PADRE en el mes del corte;
 *   - un adendum (salvo SIM básicos, que el sistema no lleva con plazo): un ARCHIVO de ADENDUMS de una cuenta del grupo,
 *     que va al último corte en o antes de su FECHA DEL ARCHIVO (el de GPH del 3-nov es del corte del 27-oct).
 * Columnas = los meses (el corte de cada grupo en ese mes), del más viejo al que corre.
 *
 *   estado(forzar)      → lo de la pantalla, guardado 30 min (por día; forzar: lo rehace con lo que hay en las hojas)
 *   armar_(datos, hoy)  → puro (tests/lineas-facturas-estado.test.cjs)
 *   sinMontos(r)        → la misma respuesta sin totales: TelefoniaService.facturasEstado la usa sin la sección de facturación
 */
const LineasCargas = (function () {
  // Desde cuándo se espera cada cosa: antes no se cargaba (las facturas, desde junio; los adendums, desde septiembre)
  const DESDE = { factura: '2026-06', adendum: '2026-09' };
  // Días después del corte en que todavía se ve «En camino» y no «Falta» (lo que suele tardar en llegar)
  const GRACIA = { TELCEL: 7, 'AT&T': 20 };
  const GRACIA_OTRA = 10;
  const MESES = 7; // columnas: el mes en curso y los 6 anteriores
  const SIN_ADENDUM = /SIM\s*B[AÁ]SICOS?/i; // el tipo de cuenta que no lleva adendum
  const DEL_CUADRE = /AGREGADO POR CUADRE/i; // lo reconstruido del reporte de Líneas (29-oct), no la factura

  const COLS_CUENTAS = ['CUENTA PADRE', 'COMPAÑIA', 'RAZON SOCIAL', 'RFC', 'DIA DE CORTE', 'TIPO'];
  const COLS_FACTURAS = ['CUENTA PADRE', 'FECHA DE CORTE', 'TOTAL CON IVA', 'ARCHIVO', 'FECHA DE CARGA'];
  const COLS_ADENDUMS = ['CUENTA PADRE', 'ARCHIVO', 'FECHA DEL ARCHIVO', 'FECHA DE CARGA'];
  const MES_CORTO = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

  const txt = (v) => (v === null || v === undefined ? '' : String(v).trim());
  const cuenta = (v) => txt(v).replace(/\D/g, '').replace(/^0+/, '');
  const dos = (n) => ('0' + n).slice(-2);
  const ymd = (d) => d.getFullYear() + '-' + dos(d.getMonth() + 1) + '-' + dos(d.getDate());
  const redondo = (n) => Math.round(n * 100) / 100;

  /** Una celda de fecha → 'yyyy-MM-dd' (Date, texto dd/mm/aaaa o número de serie de Sheets); '' si no es fecha */
  function dia(v) {
    if (v instanceof Date) return isNaN(v.getTime()) ? '' : ymd(v);
    if (typeof v === 'number' && v > 20000 && v < 80000) return ymd(new Date(1899, 11, 30 + Math.floor(v)));
    const s = txt(v);
    let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) return m[3] + '-' + dos(Number(m[2])) + '-' + dos(Number(m[1]));
    m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? m[1] + '-' + m[2] + '-' + m[3] : '';
  }

  /** El corte de un mes ('yyyy-MM') con ese día (un 31 en febrero cae en su último día) → 'yyyy-MM-dd' */
  function corteDe(mes, diaCorte) {
    const a = Number(mes.slice(0, 4));
    const m = Number(mes.slice(5, 7));
    const ultimo = new Date(a, m, 0).getDate();
    return mes + '-' + dos(Math.min(diaCorte, ultimo));
  }
  function mesMas(mes, n) {
    const d = new Date(Number(mes.slice(0, 4)), Number(mes.slice(5, 7)) - 1 + n, 1);
    return d.getFullYear() + '-' + dos(d.getMonth() + 1);
  }
  const diasEntre = (a, b) => Math.round((Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10)) -
    Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10))) / 86400000);
  /** El día siguiente de un 'yyyy-MM-dd' */
  function diaDespues(d) {
    const x = new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10) + 1);
    return ymd(x);
  }
  const etiquetaMes = (mes) => MES_CORTO[Number(mes.slice(5, 7)) - 1] + ' ' + mes.slice(0, 4);

  /** Nombre corto de una razón social: su primera palabra si es una sigla (GPH); si no, lo de su RFC (FRO) */
  function razonCorta(razon, rfc) {
    const primera = txt(razon).split(/\s+/)[0] || '';
    if (primera && primera.length <= 4) return primera.toUpperCase();
    const r = txt(rfc).toUpperCase().match(/^[A-ZÑ&]{3}/);
    return r ? r[0] : primera.slice(0, 4).toUpperCase();
  }
  /** TELCEL → Telcel; AT&T se queda */
  const nombreCompania = (c) => (/^TELCEL$/i.test(c) ? 'Telcel' : c);

  /**
   * Puro. datos: { cuentas: [[padre, compañía, razón, rfc, día, tipo]], facturas: [[padre, corte, total, archivo, carga]],
   * adendums: [[padre, archivo, fecha del archivo, carga]] }; hoy: 'yyyy-MM-dd'.
   */
  function armar_(datos, hoy) {
    const mesHoy = hoy.slice(0, 7);
    const meses = [];
    for (let i = MESES - 1; i >= 0; i--) meses.push(mesMas(mesHoy, -i));

    // ---- Grupos (compañía · razón · tipo) desde CUENTAS
    const grupos = [];
    const grupoDe = {}; // padre → grupo
    (datos.cuentas || []).forEach((c) => {
      const padre = cuenta(c[0]);
      const compania = txt(c[1]).toUpperCase();
      if (!padre || !compania) return;
      const tipo = txt(c[5]).toUpperCase();
      const clave = [compania, txt(c[2]).toUpperCase(), tipo].join('|');
      let g = grupos.filter((x) => x.clave === clave)[0];
      if (!g) {
        g = { clave: clave, compania: compania, proveedor: nombreCompania(compania), razon: txt(c[2]), razonCorta: razonCorta(c[2], c[3]),
          tipo: tipo, sinAdendum: SIN_ADENDUM.test(tipo), diaCorte: Number(c[4]) || 0, cuentas: [] };
        grupos.push(g);
      }
      if (!g.diaCorte) g.diaCorte = Number(c[4]) || 0;
      if (g.cuentas.indexOf(padre) === -1) g.cuentas.push(padre);
      grupoDe[padre] = g;
    });

    // ---- Facturas: por cuenta y mes del corte
    const fac = {}; // padre|mes → { renglones, total, carga, archivo, cuadre }
    let ultimaCarga = null;
    (datos.facturas || []).forEach((f) => {
      const padre = cuenta(f[0]);
      const corte = dia(f[1]);
      if (!padre || !corte) return;
      const k = padre + '|' + corte.slice(0, 7);
      const x = fac[k] = fac[k] || { renglones: 0, total: 0, carga: '', archivo: '', cuadre: true, corte: corte };
      x.renglones++;
      x.total += Number(f[2]) || 0;
      const archivo = txt(f[3]);
      if (archivo && !x.archivo) x.archivo = archivo;
      if (!DEL_CUADRE.test(archivo)) x.cuadre = false;
      const carga = dia(f[4]);
      if (carga > x.carga) x.carga = carga;
      if (carga && grupoDe[padre] && (!ultimaCarga || carga > ultimaCarga.carga)) ultimaCarga = { carga: carga, clave: grupoDe[padre].clave, clase: 'factura', mes: corte.slice(0, 7) };
    });

    // ---- Adendums: un ARCHIVO por grupo, en el último corte en o antes de su fecha
    const ade = {}; // clave del grupo|mes → { archivo, fecha, carga, lineas, cuentas }
    const porArchivo = {};
    (datos.adendums || []).forEach((a) => {
      const g = grupoDe[cuenta(a[0])];
      const archivo = txt(a[1]);
      const fecha = dia(a[2]);
      if (!g || !archivo || !fecha || g.sinAdendum || !g.diaCorte) return;
      const k = g.clave + '|' + archivo;
      const x = porArchivo[k] = porArchivo[k] || { g: g, archivo: archivo, fecha: fecha, carga: '', lineas: 0, cuentas: {} };
      if (fecha < x.fecha) x.fecha = fecha;
      const carga = dia(a[3]);
      if (carga > x.carga) x.carga = carga;
      x.lineas++;
      x.cuentas[cuenta(a[0])] = true;
    });
    Object.keys(porArchivo).forEach((k) => {
      const x = porArchivo[k];
      let mes = x.fecha.slice(0, 7);
      if (corteDe(mes, x.g.diaCorte) > x.fecha) mes = mesMas(mes, -1);
      const kk = x.g.clave + '|' + mes;
      // Dos archivos en el mismo periodo: se queda el más reciente
      if (!ade[kk] || x.fecha > ade[kk].fecha) ade[kk] = { archivo: x.archivo, fecha: x.fecha, carga: x.carga, lineas: x.lineas, cuentas: Object.keys(x.cuentas).length };
      if (x.carga && (!ultimaCarga || x.carga > ultimaCarga.carga)) ultimaCarga = { carga: x.carga, clave: x.g.clave, clase: 'adendum', mes: mes };
    });

    // ---- Celdas
    const pendientes = [];
    const filas = [];
    function estadoDe(clase, corte, completas, total) {
      if (completas >= total) return 'cargado';
      if (corte > hoy) return 'proximo';
      return completas > 0 ? 'incompleto' : 'falta';
    }
    grupos.forEach((g) => {
      if (!g.diaCorte) return;
      const gracia = GRACIA[g.compania] !== undefined ? GRACIA[g.compania] : GRACIA_OTRA;
      const clases = g.sinAdendum ? ['factura'] : ['factura', 'adendum'];
      clases.forEach((clase) => {
        const fila = { grupo: g.clave, clase: clase, celdas: [] };
        meses.forEach((mes) => {
          const corte = corteDe(mes, g.diaCorte);
          const inicio = diaDespues(corteDe(mesMas(mes, -1), g.diaCorte));
          const celda = { mes: mes, corte: corte, inicio: inicio };
          if (mes < DESDE[clase]) { celda.estado = 'na'; fila.celdas.push(celda); return; }
          if (clase === 'factura') {
            const detalle = g.cuentas.map((p) => {
              const x = fac[p + '|' + mes];
              return x ? { cuenta: p, esta: true, renglones: x.renglones, total: redondo(x.total), carga: x.carga, archivo: x.archivo, cuadre: x.cuadre }
                : { cuenta: p, esta: false };
            });
            const estan = detalle.filter((d) => d.esta);
            celda.estado = estadoDe(clase, corte, estan.length, detalle.length);
            celda.esperadas = detalle.length;
            celda.estan = estan.length;
            celda.cuentas = detalle;
            celda.renglones = estan.reduce((s, d) => s + d.renglones, 0);
            celda.total = redondo(estan.reduce((s, d) => s + d.total, 0));
            celda.carga = estan.reduce((m, d) => (d.carga > m ? d.carga : m), '');
            celda.cuadre = estan.length > 0 && estan.every((d) => d.cuadre);
          } else {
            const x = ade[g.clave + '|' + mes];
            celda.estado = estadoDe(clase, corte, x ? 1 : 0, 1);
            celda.esperadas = 1;
            celda.estan = x ? 1 : 0;
            if (x) Object.assign(celda, { archivo: x.archivo, fecha: x.fecha, carga: x.carga, lineas: x.lineas });
          }
          // Lo que no ha llegado: con los días de gracia aún «En camino»
          if (celda.estado === 'falta' || celda.estado === 'incompleto') {
            celda.dias = diasEntre(corte, hoy);
            celda.enCamino = celda.dias <= gracia;
            pendientes.push({
              grupo: g.clave, clase: clase, mes: mes, corte: corte, inicio: inicio, dias: celda.dias, enCamino: celda.enCamino,
              estado: celda.estado, esperadas: celda.esperadas, estan: celda.estan,
              faltan: clase === 'factura' ? celda.cuentas.filter((d) => !d.esta).map((d) => d.cuenta) : [],
            });
          }
          fila.celdas.push(celda);
        });
        filas.push(fila);
      });
    });

    // Lo más atrasado primero; lo que está en camino al final
    pendientes.sort((a, b) => (a.enCamino - b.enCamino) || (b.dias - a.dias) || (a.grupo < b.grupo ? -1 : 1));

    // «Al día»: cada documento (fila) cuyo último corte ya vencido (pasada la gracia) está completo
    let alDia = 0;
    filas.forEach((f) => {
      const g = grupos.filter((x) => x.clave === f.grupo)[0];
      const gracia = GRACIA[g.compania] !== undefined ? GRACIA[g.compania] : GRACIA_OTRA;
      const vencidas = f.celdas.filter((c) => c.estado !== 'na' && c.estado !== 'proximo' && diasEntre(c.corte, hoy) > gracia);
      const ultima = vencidas[vencidas.length - 1];
      if (!ultima || ultima.estado === 'cargado') alDia++;
    });

    return {
      hoy: hoy,
      meses: meses.map((m) => ({ mes: m, etiqueta: etiquetaMes(m) })),
      grupos: grupos.filter((g) => g.diaCorte).map((g) => ({
        clave: g.clave, proveedor: g.proveedor, compania: g.compania, razon: g.razon, razonCorta: g.razonCorta, tipo: g.tipo,
        sinAdendum: g.sinAdendum, diaCorte: g.diaCorte, cuentas: g.cuentas.slice(),
        gracia: GRACIA[g.compania] !== undefined ? GRACIA[g.compania] : GRACIA_OTRA,
      })),
      filas: filas,
      pendientes: pendientes,
      resumen: {
        faltan: pendientes.filter((p) => !p.enCamino).length,
        enCamino: pendientes.filter((p) => p.enCamino).length,
        alDia: alDia,
        documentos: filas.length,
        ultimaCarga: ultimaCarga,
      },
      desde: DESDE,
    };
  }

  /** Las columnas pedidas de una pestaña, en una sola lectura del rango que las cubre ([] sin la pestaña o sin columnas) */
  function columnas_(nombre, cols, obligatorias) {
    if (!LineasDatos.existeTabla(nombre)) return [];
    const t = LineasDatos.tabla(nombre);
    const ix = cols.map((c) => LineasDatos.colIndice(t, c));
    if (ix.slice(0, obligatorias).some((i) => i < 0)) return [];
    const ultima = t.hoja.getLastRow();
    if (ultima < 2) return [];
    const usadas = ix.filter((i) => i >= 0);
    const desde = Math.min.apply(null, usadas);
    const hasta = Math.max.apply(null, usadas);
    return t.hoja.getRange(2, desde + 1, ultima - 1, hasta - desde + 1).getValues()
      .map((v) => ix.map((i) => (i < 0 ? '' : v[i - desde])));
  }

  /**
   * Lo de la pantalla, guardado 30 min por día (los estados dependen de hoy). cargar.py escribe con la API de Sheets y el
   * sistema no se entera: por eso no se guarda más, y «Actualizar» (forzar) lo rehace con lo que tienen las hojas ahora.
   */
  function estado(forzar) {
    const hoy = Utilities.formatDate(new Date(), LineasDatos.zona(), 'yyyy-MM-dd');
    return LineasDatos.recordar('facturas_estado_v1_' + hoy, ['FACTURAS', 'ADENDUMS', 'CUENTAS'], () => armar_({
      cuentas: columnas_('CUENTAS', COLS_CUENTAS, 1),
      facturas: columnas_('FACTURAS', COLS_FACTURAS, 2),
      adendums: columnas_('ADENDUMS', COLS_ADENDUMS, 3),
    }, hoy), 1800, !!forzar);
  }

  /** Sin la sección de facturación: sin totales (la caché es de todos, así que se copia) */
  function sinMontos(r) {
    const copia = JSON.parse(JSON.stringify(r));
    copia.filas.forEach((f) => f.celdas.forEach((c) => {
      delete c.total;
      (c.cuentas || []).forEach((d) => { delete d.total; });
    }));
    copia.sinMontos = true;
    return copia;
  }

  return { estado: estado, sinMontos: sinMontos, armar_: armar_, dia: dia, razonCorta: razonCorta };
})();
