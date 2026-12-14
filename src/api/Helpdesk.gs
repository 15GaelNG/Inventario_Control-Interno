/**
 * api/Helpdesk.gs — Help Desk de TI (HelpdeskApi, HelpdeskService); cada llamada revisa exigirHelpdesk_.
 * Parte de la superficie de google.script.run (ver ClientApi.gs): wrappers delgados hacia su servicio.
 */

/**
 * Help Desk: encendido en este proyecto (Config.exigirEncendido) y nunca para un rol CLIENT, la gente de fuera de
 * Control Interno y Flotillas (POST VENTA, Capital Humano; usuario, 4-dic). El menú tampoco se los pinta (app.html).
 */
function exigirHelpdesk_(token) {
  Config.exigirEncendido('helpdesk');
  if (Auth.validarSesion(token).rol === Config.ROLES.CLIENTE) throw new Error('No tienes acceso a este módulo.');
}

// --- Help Desk (helpdesk de TI) ---
// Todos los demás que tienen sesión; cada quien ve lo que SU token ve allá. Lo que habla con el
// helpdesk es HelpdeskApi (con sus límites); la copia y el registro en Tickets, HelpdeskService.
function apiHelpdeskEstado(token) {
  exigirHelpdesk_(token);
  return HelpdeskApi.estado(token);
}
function apiHelpdeskConectar(token, tokenHelpdesk) {
  exigirHelpdesk_(token);
  return HelpdeskApi.conectar(token, tokenHelpdesk);
}
function apiHelpdeskDesconectar(token) {
  exigirHelpdesk_(token);
  return HelpdeskApi.desconectar(token);
}
function apiHelpdeskFiltros(token) {
  exigirHelpdesk_(token);
  return HelpdeskApi.filtros(token);
}
function apiHelpdeskTickets(token, filtros, forzar) {
  exigirHelpdesk_(token);
  return JSON.stringify(HelpdeskApi.listarTickets(token, filtros, forzar));
}
function apiHelpdeskDetalle(token, idTicket) {
  exigirHelpdesk_(token);
  return JSON.stringify(HelpdeskApi.detalle(token, idTicket));
}
function apiHelpdeskFormulario(token, idTicket, idForm) {
  exigirHelpdesk_(token);
  return HelpdeskApi.formulario(token, idTicket, idForm);
}
function apiHelpdeskCatalogo(token) {
  exigirHelpdesk_(token);
  return HelpdeskService.catalogo(token);
}
function apiHelpdeskArchivo(token, idTicket, ruta) {
  exigirHelpdesk_(token);
  return HelpdeskApi.archivo(token, idTicket, ruta);
}
function apiHelpdeskRegistrados(token, idsTicket) {
  exigirHelpdesk_(token);
  return HelpdeskService.registrados(token, idsTicket);
}
function apiHelpdeskRegistrarEnTickets(token, idTicket, datos) {
  exigirHelpdesk_(token);
  return HelpdeskService.registrarEnTickets(token, idTicket, datos);
}
function apiHelpdeskContexto(token, consulta) {
  exigirHelpdesk_(token);
  return JSON.stringify(HelpdeskService.contexto(token, consulta));
}
function apiHelpdeskGuardados(token) {
  exigirHelpdesk_(token);
  return JSON.stringify(HelpdeskService.listarGuardados(token));
}
