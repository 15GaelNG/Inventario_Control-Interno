/**
 * LineasNucoVinculo.gs
 * El NUCO en el historial de una línea (usuario, 16-dic: «se desvinculó de tal NUCO»). Vincular, Desvincular, Cambiar
 * línea y Cambiar de equipo dejan en CAMBIOS de MOVIMIENTOS, por cada línea que movieron, de qué NUCO salió y a cuál
 * llegó: { campo: 'NUCO', antes, despues, linea } ('' = suelta). `linea` dice de qué línea habla: el historial lo
 * enseña solo en la ficha de esa línea (en la del equipo el NUCO es el suyo y el cambio de número ya lo cuenta).
 *
 * Los movimientos de antes no lo traen: se deduce del orden en que la escritura anota los IDs (deducir) y del NUCO que
 * tiene hoy ese equipo. Validado el 16-dic contra las ASIGNACIONES que anotó cada movimiento: 85 de 85 en producción y
 * 28 de 28 en el DEV (Desvincular, Vincular y Cambiar línea; Cambiar de equipo no se había usado).
 *
 * Una acción nueva que mueva una línea de equipo escribe su cambio con `cambio(...)`; si hubo renglones antes de
 * escribirlo, su forma va en `deducir`.
 */
const LineasNucoVinculo = (function () {
  const CAMPO = 'NUCO';
  const ACCIONES = { ASIGNAR_LINEA: true, RETIRAR_LINEA: true, CAMBIO_LINEA: true, CAMBIO_EQUIPO: true };
  const txt = (v) => (v === null || v === undefined ? '' : String(v).trim());
  const lista = (v) => txt(v).split(',').map((x) => x.trim()).filter(Boolean);
  const esDeLinea = (c) => !!c && txt(c.campo).toUpperCase() === CAMPO && !!txt(c.linea);

  /** El cambio que se escribe: la línea `lineaId` pasó del NUCO `antes` al `despues` ('' = suelta). */
  function cambio(lineaId, antes, despues) {
    return { campo: CAMPO, antes: txt(antes), despues: txt(despues), linea: txt(lineaId) };
  }

  /**
   * Un renglón escrito antes de que se guardara el NUCO: { ID de la línea: [equipo de antes, equipo de después] } ('' =
   * suelta). El orden es el de LineasAcciones.aplicarVinculo_ (refs → partesDeRefs_): en ID EQUIPO primero el equipo de
   * la acción y luego el que dejó la línea; en ID LINEA primero la que se separó y luego la que llegó.
   */
  function deducir(accion, idsEquipo, idsLinea) {
    const E = lista(idsEquipo);
    const L = lista(idsLinea);
    const salida = {};
    if (!ACCIONES[accion] || !E.length || !L.length) return salida;
    if (accion === 'RETIRAR_LINEA') L.forEach((l) => { salida[l] = [E[0], '']; });
    if (accion === 'ASIGNAR_LINEA') salida[L[0]] = ['', E[0]];
    if (accion === 'CAMBIO_LINEA') {
      salida[L[0]] = [E[0], ''];
      if (L[1]) salida[L[1]] = ['', E[0]];
    }
    if (accion === 'CAMBIO_EQUIPO' && E[1]) {
      salida[L[0]] = [E[1], E[0]];
      if (L[1]) salida[L[1]] = [E[0], ''];
    }
    return salida;
  }

  /**
   * Los cambios de un renglón de MOVIMIENTOS como se ven en la ficha abierta (`idsVista`: sus IDs, el de hoy y los de
   * antes): primero el NUCO de la línea abierta, luego lo demás; el NUCO de otra línea no sale. `nucoDe(idEquipo)` da el
   * NUCO de un equipo y solo se llama con un renglón viejo (sin el NUCO escrito) que sí se ve aquí.
   */
  function paraVista(accion, idsEquipo, idsLinea, cambios, idsVista, nucoDe) {
    const todos = Array.isArray(cambios) ? cambios : [];
    const aqui = {};
    (idsVista || []).forEach((k) => { if (txt(k)) aqui[txt(k)] = true; });
    const resto = todos.filter((c) => !esDeLinea(c));
    let nucos;
    if (todos.some(esDeLinea)) {
      nucos = todos.filter((c) => esDeLinea(c) && aqui[txt(c.linea)]).map((c) => ({ campo: CAMPO, antes: txt(c.antes), despues: txt(c.despues) }));
    } else {
      const d = deducir(accion, idsEquipo, idsLinea);
      const nuco = (id) => (id ? txt(nucoDe(id)) || id : '');
      nucos = Object.keys(d).filter((l) => aqui[l]).map((l) => ({ campo: CAMPO, antes: nuco(d[l][0]), despues: nuco(d[l][1]) }));
    }
    return nucos.filter((c) => c.antes || c.despues).concat(resto);
  }

  return { CAMPO, cambio, deducir, paraVista };
})();
