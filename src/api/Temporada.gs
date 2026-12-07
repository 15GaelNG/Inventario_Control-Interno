/**
 * api/Temporada.gs — la temporada, la ofrenda y el árbol de Apariencia (TemporadaService).
 * Parte de la superficie de google.script.run (ver ClientApi.gs): wrappers delgados hacia su servicio.
 */

// --- Temporada (Apariencia) ---
// Decoración de temporada (Día de Muertos, Navidad): solo ADMIN
function apiTemporadaGuardar(token, valor) {
  return TemporadaService.guardar(token, valor);
}
// La ofrenda colectiva del Inicio (Día de Muertos): cualquiera con sesión; quitar, la propia o ADMIN
function apiOfrenda(token) {
  return TemporadaService.ofrenda(token);
}
function apiOfrendaEncender(token, memoria) {
  return TemporadaService.encender(token, memoria);
}
function apiOfrendaApagar(token, id) {
  return TemporadaService.apagar(token, id);
}
// El árbol de buenos deseos del Inicio (Navidad): cualquiera con sesión; quitar, la propia o ADMIN
function apiTemporadaArbol(token) {
  return TemporadaService.arbol(token);
}
function apiTemporadaArbolColgar(token, deseo, color) {
  return TemporadaService.colgar(token, deseo, color);
}
function apiTemporadaArbolQuitar(token, id) {
  return TemporadaService.quitarEsfera(token, id);
}
