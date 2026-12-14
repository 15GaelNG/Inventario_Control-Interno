/**
 * api/GestionActivos.gs — Gestión de Activos: lo que su pantalla lee de TODAS las áreas (Modulos.gs: alcance 'todas').
 * Parte de la superficie de google.script.run (ver ClientApi.gs): wrappers delgados hacia su servicio.
 *
 * Desde el 4-dic la tiene también un CLIENT (Capital Humano revisa los activos de toda la empresa). Las mismas listas
 * que piden Líneas y Vehículos le llegarían filtradas a su departamento, así que esta pantalla pide las suyas, cada una
 * con el permiso de Gestión de Activos (Permisos.verTodoEn). Hologramas, Uber y Cajas chicas no filtran por
 * departamento: se piden como siempre (su leenTambien ya incluye gestion-activos).
 */

// El índice de equipos y líneas (va por apiListaConHuella, como el de Líneas: se pinta con la copia del navegador)
function apiGestionActivosIndice(token) {
  return TelefoniaService.indiceGestionActivos(token);
}
// El directorio de Capital Humano, con las bajas recientes
function apiGestionActivosColaboradores(token) {
  return TelefoniaService.colaboradoresGestionActivos(token);
}
// El resumen de Vehículos (JSON.stringify por las fechas, como apiListarVehiculosResumen)
function apiGestionActivosVehiculos(token) {
  return JSON.stringify(VehiculosService.resumenGestionActivos(token));
}
